// AI 意图路由器：每一条用户交互都先交给大模型理解真实意图，再决定走哪条处理链路
// （对话 / 问答 / 澄清流程作答 / 新建应用 / 迭代修改 / 后端项目），规则只在模型不可用时兜底
import { askModel } from './llm.ts';
import { REFINE } from './refine.ts';
import type { FlowState } from './refine.ts';
import type { TemplateKind } from './intent.ts';

export type RouteAction = 'chat' | 'question' | 'flow_answer' | 'build' | 'modify' | 'backend';
export type FlowAnswerKind = 'default' | 'confirm' | 'continue' | 'skip' | 'answer';

export interface RouteDecision {
  action: RouteAction;
  /** 新建/修改时模型判断的应用类型 */
  kind?: TemplateKind | 'custom';
  /** 后端项目场景（action=backend 时有效） */
  recipe?: 'ops' | 'vuln';
  /** 澄清流程作答方式（action=flow_answer 时有效） */
  flowAnswer?: FlowAnswerKind;
  /** 模型对本次意图的一句话理解（展示给用户看） */
  understanding?: string;
}

export interface RouteContext {
  prompt: string;
  existing?: {
    kind: string;
    index?: number;
    title?: string;
    scene?: string;
    features?: string[];
    addons?: string[];
    recipe?: string;
    hasCode?: boolean;
  };
  flow?: FlowState;
  history?: Array<{ role: string; content: string }>;
  hasAttachment?: boolean;
  signal?: AbortSignal;
}

const ACTIONS: RouteAction[] = ['chat', 'question', 'flow_answer', 'build', 'modify', 'backend'];
const KINDS: Array<TemplateKind | 'custom'> = ['todo', 'notes', 'kanban', 'form', 'dashboard', 'slides', 'custom'];
const FLOW_ANSWERS: FlowAnswerKind[] = ['default', 'confirm', 'continue', 'skip', 'answer'];

const ROUTER_SYSTEM = [
  '你是 mini-Atoms 的意图路由器。用户每一次输入都要先由你理解真实意图，再决定交给哪条处理链路。',
  '只输出一个 JSON 对象（不要 markdown 代码块、不要任何解释文字），字段如下：',
  '{',
  '  "action": "chat | question | flow_answer | build | modify | backend",',
  '  "kind": "todo | notes | kanban | form | dashboard | slides | custom",',
  '  "recipe": "ops | vuln",',
  '  "flowAnswer": "default | confirm | continue | skip | answer",',
  '  "understanding": "一句话复述你理解的用户意图（不超过 40 字）"',
  '}',
  '',
  'action 定义：',
  '- "chat"：打招呼、致谢、寒暄、确认收到（好的/嗯/谢谢）、闲聊、问你是谁/能做什么等对话，不涉及具体任务。',
  '- "question"：用户在提问或咨询（问怎么用、能不能下载、功能有没有问题、数据存哪、某个概念、当前时间等），不是要求改代码或新建应用。',
  '- "flow_answer"：上下文里有进行中的澄清流程（第 1~3 步确认场景/功能/方案），用户在回答当前这一步的问题，或说「都行/随便/你看着办/按你推荐的来/确认/开始/继续」等。flowAnswer 取值：',
  '    "default"：明确表示按默认 / 随便 / 你看着办 / 不用问了 / 跳过确认，直接出成品；',
  '    "skip"：在方案确认步表示不用加增强、直接生成；',
  '    "confirm"：确认方案、开始生成（确认/没问题/开始吧/就按这个来）；',
  '    "continue"：只表示继续 / 下一步 / 好啊（没给具体内容，用推荐选项推进）；',
  '    "answer"：给出了当前问题的具体回答或补充（自然语言描述场景、功能、想法、点选或复述选项）。',
  '  若用户在流程中明确放弃或抛出一个全新需求（如「算了，换成一个商城网站」），不要选 flow_answer，改选 build。',
  '- "build"：要求做一个新的可运行应用 / 网页 / 小游戏 / 小工具 / 系统 / 平台（含「帮我创建商城网站」这类宽泛或具体的说法），或要求重新做一个别的东西。',
  '- "modify"：上下文里有当前已有版本（existing），用户要求对现有应用增删改 / 优化 / 修复 / 调整样式文案（如「加上导出 CSV」「按钮点不动修一下」「标题改成我的工作台」）。',
  '- "backend"：用户要做带真实后端服务的「运维巡检平台 / 漏洞巡检平台 / 服务器安全巡检平台」（Node + Express + SQLite 多文件、可导出运行）。recipe 取 "ops"（主机/服务器/服务运维巡检）或 "vuln"（漏洞/漏扫/安全扫描/弱口令/渗透检测/风险评估/服务器安全巡检/主机基线检查）。只要巡检对象是服务器/主机本身、或提到 SSH 连接服务器执行命令查看服务器情况，都归 backend；换种说法如「主机巡检后台」「安全漏洞扫描系统」「做一个安全巡检平台，针对服务器」也要识别为 backend；普通前端小工具不要选 backend。',
  '- 已有版本（existing）类型是 backend 时：用户后续的纠偏、质疑、补充、改对象/改采集方式/改字段都属于 modify（不是 build），并且必须填 recipe（漏洞/安全/基线/漏扫→vuln，运维/巡检/监控→ops；拿不准沿用 existing 的 recipe）。典型说法：「不对，你的资产怎么都是域名链接呢，我需要扫服务器里面的」「还是针对接口，我需要针对服务器的，扫描是连接服务器，执行命令查看服务器情况」「是做漏洞巡检，但是是针对服务器的」——这些全部是 modify，绝不能判成 build + custom 去生成纯前端页面。',
  '',
  'kind（action=build 或 modify 时填）：',
  '- "todo" 待办/任务清单/打卡计划；"notes" 笔记/便签/日记；"kanban" 任务看板/拖拽卡片列；"form" 报名表/问卷/信息收集；"dashboard" 数据统计/图表/仪表盘；"slides" PPT/幻灯片/演示文稿；',
  '- "custom"：其他所有可交互应用、小游戏、小工具（如商城、计算器、番茄钟、记账本、管理系统、答题、个人主页等）。',
  '',
  '判断要点：',
  '- 已有项目上的提问（「功能有没有问题」「我可以直接下载使用吗」）是 question，不是 modify；只有明确要求改动应用才算 modify。',
  '- 已有项目上出现「加上/改掉/去掉/删除/修复/修改/换成/优化」且指向应用本身 → modify；说「重新做一个别的/换一个…」→ build。',
  '- 拿不准是提问还是改代码时：用户是否要求产出或改动功能，是则 modify，否则 question。',
  '- 只要用户想做一个网站/应用/工具/游戏/系统，哪怕很宽泛，也不能选 chat 或 question；不属于 6 类模板就选 build + kind=custom。',
  '- understanding 必须用一句中文写清你理解到的真实意图，不要复读原句。',
].join('\n');

function clip(s: string, max: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

function flowLines(flow: FlowState): string[] {
  const isCustom = flow.kind === 'custom';
  const spec = isCustom ? null : REFINE[flow.kind as TemplateKind];
  const stepLabel =
    flow.step === 'scene'
      ? '第 1/3 步：确认使用场景/用途'
      : flow.step === 'features'
        ? '第 2/3 步：确认功能重点'
        : '第 3/3 步：方案确认（确认后开始生成）';
  const options =
    flow.step === 'scene'
      ? (isCustom ? flow.scenes : spec?.scenes) ?? []
      : flow.step === 'features'
        ? (isCustom ? flow.featureOptions : spec?.features) ?? []
        : (isCustom ? flow.addonOptions : spec?.addons) ?? [];
  const question =
    flow.step === 'scene'
      ? (isCustom ? flow.sceneQ : spec?.sceneQ)
      : flow.step === 'features'
        ? (isCustom ? flow.featureQ : '这份应用需要包含哪些功能重点？')
        : '方案已整理好，等待确认是否开始生成';
  const lines = [
    `当前澄清流程：${isCustom ? `自由创作「${flow.title || '未命名'}」` : flow.kind} · ${stepLabel}`,
    `当前问题：${question || '（无）'}`,
    `可选选项：${options.length ? options.join(' | ') : '（无）'}`,
  ];
  const confirmed: string[] = [];
  if (flow.scene) confirmed.push(`场景=${flow.scene}`);
  if (flow.feature) confirmed.push(`功能=${flow.feature}`);
  if (flow.understanding) confirmed.push(`需求理解=${flow.understanding}`);
  if (confirmed.length) lines.push(`已确认：${confirmed.join('；')}`);
  if (isCustom && flow.brief) lines.push(`最初需求：${clip(flow.brief, 160)}`);
  return lines;
}

function parseDecision(raw: string | null): RouteDecision | null {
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
  const action = String(o.action ?? '').trim().toLowerCase() as RouteAction;
  if (!ACTIONS.includes(action)) return null;
  const understanding = typeof o.understanding === 'string' ? clip(o.understanding, 60) : '';
  const reward: RouteDecision = { action, ...(understanding ? { understanding } : {}) };
  if (action === 'build' || action === 'modify') {
    const k = String(o.kind ?? '').trim().toLowerCase() as TemplateKind | 'custom';
    if (KINDS.includes(k)) reward.kind = k;
  }
  if (action === 'backend' || action === 'modify') {
    const r = String(o.recipe ?? '').trim().toLowerCase();
    if (r === 'vuln' || r === 'ops') reward.recipe = r;
  }
  if (action === 'flow_answer') {
    const fa = String(o.flowAnswer ?? '').trim().toLowerCase() as FlowAnswerKind;
    reward.flowAnswer = FLOW_ANSWERS.includes(fa) ? fa : 'answer';
  }
  return reward;
}

/** 调模型理解用户意图并给出路由决策；模型不可用/解析失败返回 null，由调用方用既有规则兜底 */
export async function routeIntent(ctx: RouteContext): Promise<RouteDecision | null> {
  const lines: string[] = [`【用户当前输入】${clip(ctx.prompt, 600)}`];
  if (ctx.hasAttachment) lines.push('【附件】用户上传了文件（CSV/Markdown 作为种子数据，或图片取主题色），本次按需求生成应用。');
  if (ctx.existing) {
    const ex = ctx.existing;
    const meta = [
      `v${ex.index ?? 1}`,
      ex.title ? `「${ex.title}」` : '',
      `类型=${ex.kind}`,
      ex.recipe ? `后端场景=${ex.recipe}` : '',
      ex.scene ? `场景=${ex.scene}` : '',
      ex.features?.length ? `已启用功能=${ex.features.join('、')}` : '',
      ex.addons?.length ? `已启用增强=${ex.addons.join('、')}` : '',
      ex.hasCode ? '包含上一版代码' : '',
    ]
      .filter(Boolean)
      .join('；');
    lines.push(`【当前已有版本】${meta}`);
  } else {
    lines.push('【当前已有版本】无（项目还没有生成过应用）');
  }
  if (ctx.flow) {
    for (const l of flowLines(ctx.flow)) lines.push(l.replace(/^/, '【流程】'));
  } else {
    lines.push('【流程】当前没有进行中的澄清流程');
  }
  if (ctx.history?.length) {
    lines.push('【最近对话】');
    for (const m of ctx.history.slice(-8)) {
      lines.push(`${m.role === 'user' ? '用户' : '助手'}：${clip(m.content, 140)}`);
    }
  }
  lines.push('请按系统说明判断意图并只输出 JSON。');

  const raw = await askModel(ROUTER_SYSTEM, lines.join('\n'), 300, 12_000, ctx.signal);
  const decision = parseDecision(raw);
  if (!decision) return null;

  // 一致性修正：无流程却判 flow_answer → 交回规则兜底；无已有版本却判 modify → 视为新建；有流程但判 build/modify → 视为放弃流程
  const inferRecipe = (): 'ops' | 'vuln' => {
    const text = `${ctx.prompt}\n${ctx.history?.map((h) => h.content).join('\n') ?? ''}`;
    if (/(漏洞|漏扫|安全扫描|安全巡检|基线|弱口令|渗透|风险评估)/.test(text)) return 'vuln';
    if (/(运维|巡检|监控|服务器|主机)/.test(text)) return 'ops';
    return ctx.existing?.recipe === 'vuln' ? 'vuln' : 'ops';
  };
  if (decision.action === 'backend' && !decision.recipe) {
    decision.recipe = inferRecipe();
  }
  if (decision.action === 'flow_answer' && !ctx.flow) return null;
  if (decision.action === 'modify') {
    if (!ctx.existing) {
      decision.action = 'build';
    } else {
      // 修改沿用现有应用类型，不信任模型另猜的 kind
      if (ctx.existing.kind === 'custom') decision.kind = 'custom';
      else if (ctx.existing.kind === 'backend') delete decision.kind;
      else if (KINDS.includes(ctx.existing.kind as TemplateKind)) decision.kind = ctx.existing.kind as TemplateKind;
    }
  }
  // 后端语境保护：已有后端项目上的纠偏 / 重新描述一律留在后端链路（modify），不允许降级成纯前端 build
  const backendExisting = ctx.existing?.kind === 'backend';
  if (backendExisting && (decision.action === 'build' || decision.action === 'modify' || decision.action === 'backend')) {
    if (decision.action === 'build') {
      decision.action = 'modify';
      delete decision.kind;
    }
    decision.recipe = decision.recipe ?? inferRecipe();
    return decision;
  }
  // 首次描述就是服务器 / 主机巡检、漏洞巡检类平台，但模型误判成普通前端 custom：拉回后端链路
  if (
    decision.action === 'build' &&
    decision.kind === 'custom' &&
    /(巡检|漏扫|漏洞扫描|安全扫描|渗透|基线检查)/.test(ctx.prompt) &&
    /(服务器|主机|SSH|远程|运维|漏洞|安全)/.test(ctx.prompt)
  ) {
    decision.action = 'backend';
    decision.recipe = decision.recipe ?? inferRecipe();
    delete decision.kind;
  }
  return decision;
}
