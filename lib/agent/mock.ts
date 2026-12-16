import { analyzeIntent, buildIntent, truncatePrompt } from './intent.ts';
import type { Intent, TemplateKind } from './intent.ts';
import { describeAttachment } from './attachment.ts';
import type { Attachment } from './attachment.ts';
import { buildStorageKey, renderTemplate, fallbackTemplate } from '../templates/index.ts';
import { selfCheck } from './selfcheck.ts';
import type { SelfCheckResult } from './selfcheck.ts';
import {
  classifyChat,
  classifyQuestion,
  chatReply,
  qaReply,
  isBroadRequest,
  CLARIFY_TEXT,
  CLARIFY_CHOICES,
} from './converse.ts';
import {
  REFINE,
  normalizeFlow,
  isDefaultOption,
  isConfirmOption,
  isContinueOption,
  isExplicitSkip,
  isRequirementClear,
  refineSceneQuestion,
  refineFeatureQuestion,
  refinePlanQuestion,
  applyFlowToIntent,
} from './refine.ts';
import type { FlowState } from './refine.ts';
import {
  extractSpec,
  mergeSpec,
  applySpec,
  looksLikeModification,
  specLabels,
  specSummary,
  FEATURES,
  ADDONS,
} from './spec.ts';

/** team：多角色接力；engineer：单角色直出 */
export type AgentMode = 'team' | 'engineer';

export type MockEvent =
  | { event: 'step'; data: { id: string; text: string; ts: number; role?: string } }
  | { event: 'delta'; data: { seq: number; text: string; total: number } }
  | { event: 'reply_delta'; data: { seq: number; text: string } }
  | { event: 'reply'; data: { text: string; choices?: string[]; flow?: FlowState } }
  | {
      event: 'done';
      data: {
        code: string;
        kind: string;
        title: string;
        chars: number;
        selfCheck: SelfCheckResult;
        meta?: {
          scene?: string;
          features?: string[];
          addons?: string[];
          recipe?: string;
        };
        /** 后端项目由生成器直接给出多文件（前端 + Express + SQLite），不经过 HTML 拆分 */
        files?: import('../project-files.ts').ProjectFile[];
      };
    }
  | { event: 'error'; data: { stage: string; message: string; retryable: boolean } };

export interface GenerateMockOptions {
  projectId: string;
  prompt: string;
  signal?: AbortSignal;
  /** 缺省 team */
  mode?: AgentMode;
  /** 用户附加文件的解析结果（种子数据 / 主题色） */
  attachment?: Attachment;
  /** 需求澄清流程状态（前端随下一次请求带回） */
  flow?: FlowState;
  /** 已有版本上下文：用于把「不对呀，没有时间呀」这类反馈当作迭代修改处理 */
  existing?: {
    kind: import('./intent.ts').TemplateKind;
    index?: number;
    title?: string;
    scene?: string;
    features?: string[];
    addons?: string[];
  };
  /** 每帧字符数，缺省自动按总长度切成约 160 帧 */
  frameChars?: number;
  frameDelayMs?: number;
}

const DEFAULT_DELAY = 22;

const ROLE_LEAD = 'Mike · Team Leader';
const ROLE_PM = 'Emma · 产品经理';
const ROLE_ARCH = 'Bob · 架构师';
const ROLE_ENG = 'Alex · 工程师';
const ROLE_QA = 'QA · 自检';

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function assertAlive(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
}

// 把逐项自检压成一行，供决策轨迹展示
function checkLine(check: SelfCheckResult): string {
  const passed = check.checks.filter((c) => c.ok).length;
  const items = check.checks.map((c) => `${c.name}${c.ok ? '✓' : '✗'}`).join(' / ');
  return `${passed}/${check.checks.length} 项通过 · ${items}`;
}

// mock provider：确定性模板拼装 + 流式分片，零外部依赖、零 API Key
// 两种模式共用同一套模板引擎，只改变「谁在决策、说了什么」，让过程可读
export async function* generateMock(opts: GenerateMockOptions): AsyncGenerator<MockEvent, void, unknown> {
  const { projectId, prompt, signal } = opts;
  const mode: AgentMode = opts.mode === 'engineer' ? 'engineer' : 'team';
  const delay = opts.frameDelayMs ?? DEFAULT_DELAY;
  // engineer 模式下前置澄清/判断步骤也由 Alex 承担，保持单角色
  const PM_ROLE = mode === 'team' ? ROLE_PM : ROLE_ENG;
  let stepNo = 0;
  const step = (text: string, role?: string): MockEvent => ({
    event: 'step',
    data: { id: `s${++stepNo}`, text, ts: Date.now(), role },
  });

  const input = truncatePrompt(prompt);
  const attachment = opts.attachment;

  // 问候 / 闲聊：不构建，直接自然语言回复（带附件时不走闲聊，按需求处理）
  const chat = attachment ? null : classifyChat(input);
  if (chat) {
    assertAlive(signal);
    const r = chatReply(chat);
    yield step('收到消息：识别为对话消息，不触发构建，直接回复', ROLE_ENG);
    await sleep(delay, signal);
    assertAlive(signal);
    yield { event: 'reply', data: r };
    return;
  }

  if (input.length < 3 && !isContinueOption(input)) {
    yield {
      event: 'error',
      data: { stage: 'analyze', message: '需求描述太短，请至少输入 3 个字', retryable: true },
    };
    return;
  }

  const existing = opts.existing;

  // 已有项目里只是提问（不是改代码）：不当作迭代修改，交给下方通用问答直接回答
  const askInExisting = Boolean(existing && !attachment && !normalizeFlow(opts.flow) && classifyQuestion(input));
  // 已有版本的迭代修改：把反馈理解为对现有应用的新增需求（不落到通用问答）
  let iterIntent: Intent | null = null;
  let iterText = '';
  if (existing && !attachment && !askInExisting && looksLikeModification(input)) {
    const existingFeatures = existing.features ?? [];
    const existingAddons = existing.addons ?? [];
    const parsed = extractSpec(existing.kind, input);
    const addF = parsed.features.filter((id) => !existingFeatures.includes(id));
    const addA = parsed.addons.filter((id) => !existingAddons.includes(id));
    const kindTitle = buildIntent(existing.kind, '').title;
    const verLabel = `v${existing.index ?? 1}`;

    if (!addF.length && !addA.length) {
      assertAlive(signal);
      const haveLabels = specLabels(existing.kind, [...existingFeatures, ...existingAddons]);
      const allDefs = [...FEATURES[existing.kind], ...ADDONS[existing.kind]];
      const remain = allDefs
        .filter((d) => !haveLabels.includes(d.label))
        .map((d) => d.label)
        .slice(0, 6);
      yield step(
        `收到修改反馈「${input}」：没识别到可直接新增的能力项，「${kindTitle}」${verLabel} 已启用「${haveLabels.join('、') || '模板默认功能'}」，列出可补充项等待选择`,
        ROLE_PM,
      );
      await sleep(delay, signal);
      assertAlive(signal);
      yield {
        event: 'reply',
        data: {
          text:
            `收到你的反馈「${truncatePrompt(input, 40)}」。当前 ${verLabel} 是「${kindTitle}」${existing.scene ? `（${existing.scene}）` : ''}，已启用：${haveLabels.join('、') || '模板默认功能'}。` +
            (remain.length
              ? '想继续补的话可以点下面的能力项，或用一句话说清（如「加上截止日期和优先级」「加导出」）：'
              : '这类应用的可选能力都已启用；可以直接说哪里显示不对或想调整的交互。'),
          choices: remain,
        },
      };
      return;
    }

    const merged = mergeSpec(
      { scene: existing.scene, features: existingFeatures, addons: existingAddons },
      parsed,
    );
    const base = buildIntent(existing.kind, input);
    const title = existing.title || base.title;
    const addedLabels = specLabels(existing.kind, [...addF, ...addA]);
    iterIntent = {
      ...base,
      title,
      summary: `${base.summary} + ${addedLabels.join(' / ')}`,
      matched: true,
      ...(merged.scene ? { scene: merged.scene } : {}),
      ...(merged.features.length ? { features: merged.features } : {}),
      ...(merged.addons.length ? { addons: merged.addons } : {}),
    };
    iterText = `基于 ${verLabel}「${title}」增量修改：理解反馈「${truncatePrompt(input, 30)}」→ 新增「${addedLabels.join('、')}」`;
  }

  assertAlive(signal);
  const hint = attachment
    ? [attachment.name, attachment.summary ?? '', (attachment.seed ?? []).join(' ')].join(' ')
    : undefined;
  const base = analyzeIntent(input, hint);

  // 提问 / 咨询（不是明确指令）：按问答回复，不触发构建
  if (!attachment && !iterIntent && classifyQuestion(input)) {
    assertAlive(signal);
    yield step('收到消息：像是一个问题/咨询，不触发构建，按问答回复', ROLE_ENG);
    await sleep(delay, signal);
    assertAlive(signal);
    yield { event: 'reply', data: qaReply(input) };
    return;
  }

  // 需求澄清流程：3 步（场景 → 功能要素 → 方案确认）；以「做一个…」改口换模板时放弃原流程，按新需求重新路由
  // mock provider 只处理模板流程；自由创作（kind='custom'）由 llm provider 接管
  const rf = attachment || iterIntent ? undefined : normalizeFlow(opts.flow);
  type TemplateFlow = FlowState & { kind: TemplateKind };
  let flow: TemplateFlow | undefined = rf && rf.kind !== 'custom' ? (rf as TemplateFlow) : undefined;
  if (
    flow &&
    flow.step === 'scene' &&
    base.matched &&
    base.kind !== flow.kind &&
    /(做一个|做个|帮我做|生成|创建|搭建|制作|写一个|来一份|来一个|来个|弄一个|搞一个)/.test(input)
  ) {
    flow = undefined;
  }
  let flowIntent: Intent | null = null;
  let flowText = '';
  const uniqIds = (a: string[], b: string[]) => Array.from(new Set([...a, ...b]));
  if (flow) {
    const kindTitle = buildIntent(flow.kind, '').title;
    if (flow.step === 'scene') {
      if (isDefaultOption(input)) {
        flowIntent = applySpec(buildIntent(flow.kind, input), {
          features: flow.features,
          addons: flow.addons,
        });
        flowText = '已通过澄清跳过确认，按模板默认生成';
        assertAlive(signal);
        yield step('需求澄清（1/3）：选择「直接按默认生成」，跳过场景、功能与方案确认', PM_ROLE);
        await sleep(delay, signal);
      } else {
        // 「继续 / 好」推进下一步：场景取模板推荐的第一个；多选或自定义文本完整保留
        const scene = isContinueOption(input)
          ? (REFINE[flow.kind].scenes[0] ?? '通用场景')
          : truncatePrompt(input, 160);
        const parsed = extractSpec(flow.kind, input);
        const features = uniqIds(flow.features ?? [], parsed.features);
        const addons = uniqIds(flow.addons ?? [], parsed.addons);
        assertAlive(signal);
        const got = specLabels(flow.kind, [...features, ...addons]);
        // 自适应：场景回答里已经给出 ≥2 项功能重点时，跳过单独选功能，直接给方案确认（2 步收口）
        if (features.length >= 2) {
          const featLabels2 = specLabels(flow.kind, features, 'features');
          const addonLabels2 = specLabels(flow.kind, addons, 'addons');
          yield step(
            `需求澄清（2/2）：AI 判定「${kindTitle}」→ 场景确认为「${scene}」，已给出功能重点（${featLabels2.join('、')}${addonLabels2.length ? `；增强：${addonLabels2.join('、')}` : ''}）→ 跳过单独选功能，直接输出方案卡`,
            PM_ROLE,
          );
          await sleep(delay, signal);
          assertAlive(signal);
          yield { event: 'reply', data: refinePlanQuestion(flow.kind, scene, '', { features, addons }) };
          return;
        }
        yield step(
          `需求澄清（1/3）：AI 判定「${kindTitle}」→ 场景确认为「${scene}」${got.length ? `，同步记下${got.join('、')}` : ''}，继续发散功能要素`,
          PM_ROLE,
        );
        await sleep(delay, signal);
        assertAlive(signal);
        yield { event: 'reply', data: refineFeatureQuestion(flow.kind, scene, features) };
        return;
      }
    } else if (flow.step === 'features') {
      const scene = flow.scene;
      if (isDefaultOption(input)) {
        flowIntent = applyFlowToIntent(flow.kind, scene, '', [scene ?? '', input].join(' '), undefined, {
          features: flow.features,
          addons: flow.addons,
        });
        flowText = `已通过澄清跳过方案确认：场景「${scene ?? '默认'}」+ 功能要素「模板默认」`;
        assertAlive(signal);
        yield step(`需求澄清（2/3）：选择「直接按默认生成」，保留场景「${scene ?? '默认'}」并跳过方案确认`, PM_ROLE);
        await sleep(delay, signal);
      } else {
        // 「继续 / 好」推进下一步：功能取模板推荐的第一项
        const feature = isContinueOption(input)
          ? (REFINE[flow.kind].features[0] ?? '核心功能')
          : truncatePrompt(input, 200);
        const parsed = extractSpec(flow.kind, input);
        const features = uniqIds(flow.features ?? [], parsed.features);
        const addons = uniqIds(flow.addons ?? [], parsed.addons);
        const featLabel = specLabels(flow.kind, features, 'features');
        const addonLabel = specLabels(flow.kind, addons, 'addons');
        assertAlive(signal);
        yield step(
          `需求澄清（2/3）：功能要素确认为「${feature}」` +
            `${featLabel.length ? `（已启用：${featLabel.join('、')}${addonLabel.length ? `；增强：${addonLabel.join('、')}` : ''}）` : ''}` +
            ' → AI 主动补全常用项，输出方案卡等待确认',
          PM_ROLE,
        );
        await sleep(delay, signal);
        assertAlive(signal);
        yield { event: 'reply', data: refinePlanQuestion(flow.kind, scene, feature, { features, addons }) };
        return;
      }
    } else {
      const scene = flow.scene;
      const feature = flow.feature;
      const extra = isDefaultOption(input) || isConfirmOption(input) ? '' : truncatePrompt(input, 200);
      const parsed = extractSpec(flow.kind, [scene ?? '', feature ?? '', extra].filter(Boolean).join(' '));
      const features = uniqIds(flow.features ?? [], parsed.features);
      const addons = uniqIds(flow.addons ?? [], parsed.addons);
      flowIntent = applyFlowToIntent(
        flow.kind,
        scene,
        feature,
        [scene ?? '', feature ?? '', extra].filter(Boolean).join(' ') || input,
        extra,
        { features, addons },
      );
      const activeLabels = specLabels(flow.kind, [...features, ...addons]);
      flowText =
        `已通过 3 步澄清确认：场景「${scene ?? '默认'}」+ 重点功能「${feature ?? '模板默认'}」` +
        `${extra ? ` + 增强「${extra}」` : ''}${activeLabels.length ? `；实际启用：${activeLabels.join('、')}` : ''}`;
      assertAlive(signal);
      yield step(
        `需求澄清（${feature ? '3/3' : '2/2'}）：方案确认 → 场景「${scene ?? '默认'}」+ 功能「${feature || '模板默认'}」${extra ? ` + 增强「${extra}」` : ''}，进入编码`,
        PM_ROLE,
      );
      await sleep(delay, signal);
    }
  }

  // 常规路由：未命中任何模板（正文与附件线索都没匹配上）→ 先聊清需求，不静默套默认模板
  if (!flowIntent && !iterIntent && !base.matched) {
    const broad = isBroadRequest(input);
    if (broad) {
      yield step(`检查需求：「${input}」范围偏宽泛且未命中模板关键词，先澄清方向再构建`, ROLE_ENG);
      await sleep(delay, signal);
      assertAlive(signal);
      yield { event: 'reply', data: { text: CLARIFY_TEXT, choices: CLARIFY_CHOICES } };
    } else {
      yield step(`检查需求：「${input}」需求还不明确，先按问答方式聊清目标`, ROLE_ENG);
      await sleep(delay, signal);
      assertAlive(signal);
      yield { event: 'reply', data: qaReply(input) };
    }
    return;
  }

  // 自适应：需求里已写清 ≥3 项功能重点（或 2 功能 + 增强）→ 不再多问，直接生成
  if (
    !flowIntent &&
    !iterIntent &&
    !attachment &&
    !isExplicitSkip(input) &&
    isRequirementClear(base.kind, input)
  ) {
    assertAlive(signal);
    yield step(
      `AI 判断：需求「${input}」已说清场景与多项功能重点 → 判定为「${base.title}」，跳过 3 步澄清直接编码`,
      PM_ROLE,
    );
    await sleep(delay, signal);
  } else if (!flowIntent && !iterIntent && !attachment && !isExplicitSkip(input)) {
    // 命中模板后默认先交互澄清（AI 判断 → 功能发散 → 方案确认），不带附件、没显式说「直接生成」就不直接开写
    assertAlive(signal);
    yield step(
      `AI 判断：需求「${input}」命中关键词「${base.keywords.join('、')}」→ 判定为「${base.title}」；场景、功能重点与方案还没说清 → 先做 3 步澄清（AI 判断 → 功能发散 → 方案确认），不直接开写`,
      PM_ROLE,
    );
    await sleep(delay, signal);
    assertAlive(signal);
    yield { event: 'reply', data: refineSceneQuestion(base.kind, input) };
    return;
  }

  // 用户显式说「直接生成 / 按默认」→ 跳过澄清直接开写，但仍把需求里的功能诉求落进规格
  if (!flowIntent && !attachment && !iterIntent && isExplicitSkip(input)) {
    assertAlive(signal);
    yield step(`检测到「直接生成」指令 → 跳过 3 步澄清，按判定类型「${base.title}」直接编码`, PM_ROLE);
    await sleep(delay, signal);
  }

  const directIntent = attachment ? base : applySpec(base, extractSpec(base.kind, input));
  // 图片主色优先作为主题色（只取颜色，不做语义理解）
  const intent: Intent = flowIntent
    ? flowIntent
    : iterIntent
      ? iterIntent
      : attachment?.color
        ? { ...directIntent, theme: attachment.color }
        : directIntent;
  const seed = attachment?.seed ?? [];
  const seedLine = attachment ? describeAttachment(attachment) : '';
  const storageKey = buildStorageKey(projectId, intent.kind);
  const keywordText = flowIntent
    ? flowText
    : iterIntent
      ? iterText
      : intent.keywords.length
        ? `命中关键词「${intent.keywords.join('、')}」`
        : attachment
          ? '正文未命中关键词，依据附件线索判定模板'
          : '未命中任何模板关键词，按默认模板处理';
  const seedNote =
    intent.kind === 'slides'
      ? `附件内容 ${seed.length} 条拆分写入幻灯片；`
      : `种子数据 ${seed.length} 条写入首屏初始值；`;
  const themeNote = attachment?.color ? `（主色取自附件图片 ${intent.theme}）` : `（主题 ${intent.theme}）`;

  const specNote = specSummary(intent);
  if (mode === 'team') {
    yield step(
      iterIntent
        ? `收到修改反馈，基于上一版做增量迭代：识别新增需求 → 更新方案 → 编码 → 自检交付`
        : `收到需求，拆解为「理解需求 → 技术方案 → 编码 → 自检交付」4 步`,
      ROLE_LEAD,
    );
    await sleep(delay, signal);

    assertAlive(signal);
    const targetTitle = flowIntent
      ? `${buildIntent(intent.kind, '').title} · ${intent.title}`
      : intent.title;
    yield step(
      `解析需求：${keywordText} → 判定为「${targetTitle}」${specNote ? `，已落规格（${specNote}）` : ''}`,
      ROLE_PM,
    );
    await sleep(delay, signal);

    if (attachment) {
      assertAlive(signal);
      yield step(`读取附件：${seedLine}`, ROLE_PM);
      await sleep(delay, signal);
    }

    assertAlive(signal);
    yield step(
      `技术方案：单文件 HTML + 内联 CSS${themeNote} + localStorage(key=${storageKey}) + 840px 响应式；` +
        (seed.length ? seedNote : '') +
        '理由：零外链可直接预览、刷新不丢数据',
      ROLE_ARCH,
    );
    await sleep(delay, signal);

    assertAlive(signal);
    yield step(
      specNote
        ? `按已确认规格编码：${specNote}；把每项能力真实写进页面交互（不是只改文案）`
        : `按「${intent.title}」模板拼装交互逻辑`,
      ROLE_ENG,
    );
  } else {
    yield step(`Engineer Mode：跳过团队编排，直接开工 —— 判定为「${intent.title}」（${keywordText}）`, ROLE_ENG);
    await sleep(delay, signal);

    if (attachment) {
      assertAlive(signal);
      yield step(`读取附件：${seedLine}`, ROLE_ENG);
      await sleep(delay, signal);
    }

    assertAlive(signal);
    yield step(
      `方案：单文件 HTML + 内联 CSS${themeNote} + localStorage(key=${storageKey}) + 响应式` +
        (seed.length ? `，种子数据 ${seed.length} 条` : ''),
      ROLE_ENG,
    );
    await sleep(delay, signal);

    assertAlive(signal);
    yield step(
      specNote ? `按已确认规格编码：${specNote}` : `按「${intent.title}」模板拼装交互逻辑`,
      ROLE_ENG,
    );
  }

  assertAlive(signal);
  let html = renderTemplate(intent, storageKey, seed);
  let check = selfCheck(html);
  yield step(`自检：${checkLine(check)}`, ROLE_QA);
  await sleep(delay, signal);

  if (!check.ok) {
    assertAlive(signal);
    const reason = check.reasons.join('；');
    yield step(`自检未通过（${reason}）→ 决策：切换兜底模板重写`, ROLE_LEAD);
    html = fallbackTemplate(storageKey, reason);
    check = selfCheck(html);
    await sleep(delay, signal);
    assertAlive(signal);
    yield step(`兜底模板重建完成，自检：${checkLine(check)}`, ROLE_QA);
    await sleep(delay, signal);
  }

  const charPerFrame = opts.frameChars ?? Math.max(60, Math.ceil(html.length / 160));
  const total = Math.ceil(html.length / charPerFrame);
  for (let seq = 1; seq <= total; seq += 1) {
    assertAlive(signal);
    const slice = html.slice((seq - 1) * charPerFrame, seq * charPerFrame);
    yield { event: 'delta', data: { seq, text: slice, total } };
    await sleep(delay, signal);
  }

  assertAlive(signal);
  if (mode === 'team') {
    yield step(`代码已流式输出 ${total} 帧 / ${html.length} 字符，交给保存环节落库`, ROLE_LEAD);
  }

  assertAlive(signal);
  yield step(
    `交付完成：可发布只读页 /p/${projectId}（复制发布链接即可分享）、导出单文件 HTML，或切换历史版本`,
    mode === 'team' ? ROLE_LEAD : ROLE_ENG,
  );

  yield {
    event: 'done',
    data: {
      code: html,
      kind: intent.kind,
      title: intent.title,
      chars: html.length,
      selfCheck: check,
      ...((intent.scene || intent.features?.length || intent.addons?.length)
        ? {
            meta: {
              ...(intent.scene ? { scene: intent.scene } : {}),
              ...(intent.features?.length ? { features: intent.features } : {}),
              ...(intent.addons?.length ? { addons: intent.addons } : {}),
            },
          }
        : {}),
    },
  };
}
