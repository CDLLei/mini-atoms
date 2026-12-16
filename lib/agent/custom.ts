// 自由创作（非固定模板）通道：由模型分析实际需求 → 生成贴合需求的澄清选项 → 汇总方案 → 交给模型从零实现
import type { TemplateKind } from './intent.ts';
import { truncatePrompt } from './intent.ts';
import { CONFIRM_OPTION, DEFAULT_OPTION, isConfirmOption, isDefaultOption } from './refine.ts';
import type { FlowState } from './refine.ts';

export type AiKind = TemplateKind | 'custom' | 'none';

export interface AiAnalysis {
  kind: AiKind;
  title?: string;
  understanding?: string;
  sceneQ?: string;
  scenarios?: string[];
  featureQ?: string;
  features?: string[];
  addons?: string[];
  autoFill?: string[];
}

export interface CustomBrief {
  title: string;
  brief: string;
  understanding?: string;
  scene?: string;
  feature?: string;
  addons: string[];
  autoFill: string[];
}

const KINDS: AiKind[] = ['todo', 'notes', 'kanban', 'form', 'dashboard', 'slides', 'custom', 'none'];

const FALLBACK = {
  sceneQ: '你打算在什么场景下用它？',
  scenarios: ['个人日常使用', '团队协作使用', '公开演示分享', '学习练习使用'],
  featureQ: '它最核心的功能重点是什么？',
  features: ['核心功能完整可用', '操作反馈清晰', '数据本地保存', '适配手机屏幕'],
  addons: ['加音效或动效', '加导出或分享', '加深色模式'],
  autoFill: ['本地自动保存', '响应式布局', '空状态提示'],
};

const ANALYZE_SYSTEM = [
  '你是 mini-Atoms 的需求分析器。根据用户输入判断他们想做什么，并只输出一个 JSON 对象（不要 markdown 代码块、不要任何解释文字）。',
  '',
  'JSON 字段：',
  '{',
  '  "kind": "...",',
  '  "title": "...",',
  '  "understanding": "...",',
  '  "sceneQ": "...",',
  '  "scenarios": ["...", "...", "...", "..."],',
  '  "featureQ": "...",',
  '  "features": ["...", "...", "...", "..."],',
  '  "addons": ["...", "...", "..."],',
  '  "autoFill": ["...", "...", "..."]',
  '}',
  '',
  'kind 只能取以下值之一：',
  '- "todo"：待办清单 / 任务清单 / 打卡计划',
  '- "notes"：笔记 / 便签 / 日记 / 速记',
  '- "kanban"：任务看板 / 进度板 / 拖拽卡片列',
  '- "form"：报名表 / 问卷 / 信息收集表单',
  '- "dashboard"：数据统计 / 图表 / 报表 / 仪表盘 / 大屏',
  '- "slides"：PPT / 幻灯片 / 演示文稿',
  '- "custom"：用户明确要做一个可交互的网页应用、小游戏或小工具，但不属于上面 6 类（例如 2048/贪吃蛇/猜数字等游戏、计算器、番茄钟、倒计时、记账本、拼图、排班表、投票页、个人主页、答题练习、商城网站、管理系统等）',
  '- "none"：用户不是要做可运行的应用，而是纯内容生产或问答（例如写文章 / 播客节目 / 文案 / 诗 / 计划、知识问答、闲聊、能力咨询）',
  '',
  '判断要点：',
  '- 只要用户是想做一个网站 / 网页 / 应用 / 系统 / 平台 / 商城 / 工具 / 游戏等可运行产物，哪怕描述很宽泛、没说细节，也必须选 custom（细节由后续 3 步澄清补齐）。例如「帮我创建一个商城网站」「帮我做个网站」「做个记账系统」「设计一个汇报 PPT 模板」都应选 custom 或对应模板，绝不能选 none。',
  '- 主要看用户真正想获得的产物；只要需求明确指向一个可交互的应用/小游戏/小工具，且不属于 6 类模板，就选 custom；不要因为它出现「分数统计/记录/表单」等字眼就误判成 dashboard/notes/form（例如「2048 小游戏，支持方向键移动、分数统计和重新开始」必须选 custom）。',
  '- 「帮我生成播客节目」「写一篇公众号文章」这类纯内容生产选 none。',
  '',
  'custom 时必须基于用户的实际需求填写（必须具体、贴合，不要用通用占位词）：',
  '- title：作品名（不超过 16 字）',
  '- understanding：一句话复述你理解的核心需求与用途（不超过 60 字）',
  '- sceneQ：第 1 步澄清问题，问使用场景 / 给谁用（不超过 30 字，以问号结尾）',
  '- scenarios：4 个具体的使用场景或方向选项（每个不超过 16 字，能直接点选）',
  '- featureQ：第 2 步澄清问题，问最看重的功能（不超过 30 字，以问号结尾）',
  '- features：4 个具体的重点功能选项（每个不超过 16 字，能直接点选）',
  '- addons：3 个可选增强项（每个不超过 14 字，如「加音效」「加排行榜」「加深色模式」）',
  '- autoFill：3 个你会主动补全的常见项（每个不超过 12 字）',
  '',
  '非 custom 时也请填写 title 与 understanding，其余字段可省略。只输出 JSON。',
].join('\n');

function asStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function asList(v: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const item of v) {
    const s = asStr(item, maxLen);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

function parseAnalysis(raw: string | null): AiAnalysis | null {
  if (!raw) return null;
  let s = raw.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(s.slice(a, b + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const kind = asStr(o.kind, 12).toLowerCase() as AiKind;
  if (!KINDS.includes(kind)) return null;
  const title = asStr(o.title, 20);
  const understanding = asStr(o.understanding, 80);
  if (kind !== 'custom') return { kind, title, understanding };
  const scenarios = asList(o.scenarios, 4, 18);
  const features = asList(o.features, 4, 18);
  const addons = asList(o.addons, 3, 16);
  const autoFill = asList(o.autoFill, 3, 14);
  return {
    kind,
    title,
    understanding,
    sceneQ: asStr(o.sceneQ, 32) || FALLBACK.sceneQ,
    scenarios: scenarios.length >= 2 ? scenarios : FALLBACK.scenarios,
    featureQ: asStr(o.featureQ, 32) || FALLBACK.featureQ,
    features: features.length >= 2 ? features : FALLBACK.features,
    addons: addons.length >= 1 ? addons : FALLBACK.addons,
    autoFill: autoFill.length >= 1 ? autoFill : FALLBACK.autoFill,
  };
}

/** 调用模型做需求分析（分类 + 发散澄清选项）；模型不可用/解析失败返回 null 由调用方回退规则 */
export async function analyzeRequest(
  input: string,
  ctx: { ruleKind: TemplateKind; ruleMatched: boolean; freeBuild: boolean },
  ask: (system: string, user: string, maxTokens: number, timeoutMs: number, signal?: AbortSignal) => Promise<string | null>,
  signal?: AbortSignal,
): Promise<AiAnalysis | null> {
  const user = [
    `用户输入：${truncatePrompt(input, 400)}`,
    `规则初判：${ctx.ruleMatched ? ctx.ruleKind : '未命中模板'}${ctx.freeBuild ? '；含游戏/工具类关键词（倾向 custom）' : ''}`,
    '请按系统说明输出 JSON。',
  ].join('\n');
  const raw = await ask(ANALYZE_SYSTEM, user, 900, 25_000, signal);
  return parseAnalysis(raw);
}

/** 第 1 步：AI 分析 + 发散建议 + 场景选项 */
export function customClarifyReply(
  a: Partial<AiAnalysis>,
  input: string,
  title: string,
): { text: string; choices: string[]; flow: FlowState; stepText: string } {
  const understanding = a.understanding || `你要做的是「${title}」，这类需求不在固定模板里，按实际需求自由创作`;
  const scenes = a.scenarios?.length && a.scenarios.length >= 2 ? a.scenarios : FALLBACK.scenarios;
  const featureOptions = a.features?.length && a.features.length >= 2 ? a.features : FALLBACK.features;
  const addonOptions = a.addons?.length ? a.addons : FALLBACK.addons;
  const autoFill = a.autoFill?.length ? a.autoFill : FALLBACK.autoFill;
  const sceneQ = a.sceneQ || FALLBACK.sceneQ;
  const featureQ = a.featureQ || FALLBACK.featureQ;
  const text = [
    `【AI 分析】从你的需求「${truncatePrompt(input, 28)}」看，${understanding}；这次不套固定模板，按「${title}」由模型从零设计实现。`,
    `【发散建议】先确认 3 个关键点：使用场景、功能重点、交付方案；你没提到的部分我会主动补全（${autoFill.join('、')}）。`,
    `第 1/3 步：${sceneQ}可点选多个（也可只选一个），或直接说你的想法；想跳过确认直接出成品，选「${DEFAULT_OPTION}」。`,
  ].join('\n');
  return {
    text,
    choices: [...scenes, DEFAULT_OPTION],
    flow: {
      kind: 'custom',
      step: 'scene',
      title,
      brief: truncatePrompt(input, 400),
      understanding,
      sceneQ,
      scenes,
      featureQ,
      featureOptions,
      addonOptions,
      autoFill,
    },
    stepText: `AI 分析：判断这不是固定模板需求 → 自由创作「${title}」，进入需求确认（可多选 / 可直接写想法）`,
  };
}

/** 第 2 步：确认场景 → 问功能重点 */
export function customFeatureQuestion(
  flow: FlowState,
  scene: string,
): { text: string; choices: string[]; flow: FlowState; step: string } {
  const title = flow.title || '自由创作';
  const featureOptions = flow.featureOptions?.length ? flow.featureOptions : FALLBACK.features;
  const autoFill = flow.autoFill?.length ? flow.autoFill : FALLBACK.autoFill;
  const text = [
    `【AI 判断】场景已记下「${scene}」——「${title}」在这个场景下，先把核心流程做顺，再补细节体验。`,
    `【主动补充】你没提到的部分按常见做法补上：${autoFill.join('、')}。`,
    `第 2/3 步：${flow.featureQ || FALLBACK.featureQ}可多选（也可只选一个），或直接说你的要求；选「${DEFAULT_OPTION}」直接生成。`,
  ].join('\n');
  return {
    text,
    choices: [...featureOptions, DEFAULT_OPTION],
    flow: { ...flow, step: 'features', scene },
    step: `进入功能确认（${featureOptions.length} 个候选 + 直接生成）`,
  };
}

/** 第 3 步：确认功能 → 方案卡 */
export function customPlanQuestion(
  flow: FlowState,
  feature: string,
): { text: string; choices: string[]; flow: FlowState; step: string } {
  const title = flow.title || '自由创作';
  const addonOptions = flow.addonOptions?.length ? flow.addonOptions : FALLBACK.addons;
  const autoFill = flow.autoFill?.length ? flow.autoFill : FALLBACK.autoFill;
  const lines = [
    '【AI 方案确认】方案已经整理好：',
    `· 类型：自由创作 · ${title}`,
    ...(flow.understanding ? [`· 理解：${flow.understanding}`] : []),
    `· 场景：${flow.scene || '默认场景'}`,
    `· 重点功能：${feature}`,
    `· AI 主动补全：${autoFill.join('、')}`,
    `· 本次先不做（想加就点一下）：${addonOptions.join(' / ')}`,
    `点「${CONFIRM_OPTION}」确认后我就开始生成；也可以多选想加的增强项，或直接说别的想法。`,
  ];
  return {
    text: lines.join('\n'),
    choices: [CONFIRM_OPTION, ...addonOptions],
    flow: { ...flow, step: 'plan', feature },
    step: '输出方案确认卡（场景 + 重点功能 + 主动补全 + 可选增强）',
  };
}

/** 场景/功能回答里是否已说清 ≥2 项功能重点（多选或自由输入均可）：是则可跳过功能步直接出方案卡 */
export function customFeatureCovered(flow: FlowState, input: string): string | null {
  const options = flow.featureOptions ?? [];
  const matched = options.filter((o) => input.includes(o));
  if (matched.length >= 2) return matched.join('、');
  return null;
}

function makeBrief(flow: FlowState, over: Partial<CustomBrief>): CustomBrief {
  return {
    title: flow.title || '自由创作',
    brief: flow.brief || '',
    understanding: flow.understanding,
    scene: flow.scene,
    feature: flow.feature,
    addons: flow.addons ?? [],
    autoFill: flow.autoFill ?? [],
    ...over,
  };
}

/** 场景步选「直接按默认生成」：跳过后续确认直接出成品 */
export function customProceedFromDefaultScene(flow: FlowState): { brief: CustomBrief; stepText: string } {
  const b = makeBrief(flow, { scene: undefined, feature: undefined });
  return {
    brief: b,
    stepText: `需求澄清（1/3）：场景选择「${DEFAULT_OPTION}」→ 跳过后续确认，按自由创作「${b.title}」直接编码`,
  };
}

/** 功能步选「直接按默认生成」：保留已确认场景，直接出成品 */
export function customProceedFromDefaultFeature(flow: FlowState): { brief: CustomBrief; stepText: string } {
  const b = makeBrief(flow, { feature: undefined });
  return {
    brief: b,
    stepText: `需求澄清（2/3）：场景「${b.scene || '默认'}」+「${DEFAULT_OPTION}」→ 按自由创作「${b.title}」直接编码`,
  };
}

/** 方案步：确认 / 点增强项 / 补充想法 → 汇总最终需求 */
export function customPlanBrief(flow: FlowState, input: string): { brief: CustomBrief; stepText: string } {
  const extra = isDefaultOption(input) || isConfirmOption(input) ? '' : truncatePrompt(input, 200);
  const addons = Array.from(new Set([...(flow.addons ?? []), ...(extra ? [extra] : [])]));
  const b = makeBrief(flow, { addons });
  const parts = [
    b.scene ? `场景「${b.scene}」` : '',
    b.feature ? `重点功能「${b.feature}」` : '',
    extra ? `增强「${extra}」` : '',
  ].filter(Boolean);
  return {
    brief: b,
    stepText: `需求澄清（3/3）：方案确认 → 自由创作「${b.title}」${parts.length ? ' + ' + parts.join(' + ') : ''}，进入编码`,
  };
}

export function customSpecBlock(brief: CustomBrief, existingCode?: string): string {
  const lines = [
    '应用类型：自由创作（不限制固定模板，按用户需求从零设计并实现，不要套用待办/表单/看板等固定模板）',
    `标题：${brief.title}`,
    ...(brief.understanding ? [`需求理解：${brief.understanding}`] : []),
    ...(brief.brief ? [`用户原始需求：${brief.brief}`] : []),
    ...(brief.scene ? [`已确认使用场景：${brief.scene}`] : []),
    ...(brief.feature ? [`已确认重点功能：${brief.feature}`] : []),
    ...(brief.addons.length
      ? [`必须真实实现的功能 / 增强（要做成可交互功能，不是写进文案）：${brief.addons.join('、')}`]
      : []),
    ...(brief.autoFill.length ? [`按常见做法补全：${brief.autoFill.join('、')}`] : []),
  ];
  if (existingCode) {
    lines.push(
      `这是上一版代码，请在保留其已有功能可用的基础上按用户本次要求修改，输出修改后的完整单文件 HTML（不要省略原有内容）：\n${existingCode}`,
    );
  } else {
    lines.push(
      '创作要求：小游戏/互动应用要有完整玩法循环、规则说明、操作与得分/重置反馈；小工具要即开即用、反馈清晰；界面要有设计感与创意，让人眼前一亮。',
    );
  }
  lines.push('主题色：自由发挥（保持协调、美观）');
  return lines.join('\n');
}
