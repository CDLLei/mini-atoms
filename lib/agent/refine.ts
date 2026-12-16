// 需求澄清流程：AI 判断类型 → 场景 → 功能要素 → 方案确认（3 步），确认后带入模板生成
// 协议：后端无状态，flow 随 SSE reply 返回，前端在下一次请求带回
import { buildIntent, truncatePrompt } from './intent.ts';
import type { Intent, TemplateKind } from './intent.ts';
import { cleanSpecIds, extractSpec, specLabels } from './spec.ts';

/** 用户显式要求跳过交互时的选项文案 */
export const DEFAULT_OPTION = '直接按默认生成';
/** 方案确认步骤的“开始生成”选项 */
export const CONFIRM_OPTION = '确认需求，开始生成';

export type FlowKind = TemplateKind | 'custom';

export interface FlowState {
  kind: FlowKind;
  step: 'scene' | 'features' | 'plan';
  scene?: string;
  feature?: string;
  /** 已确认的功能要素 id（模板）/ 已选标签（自由创作），可多选 */
  features?: string[];
  /** 已确认的增强项 id（模板）/ 已确认增强（自由创作），可多选 */
  addons?: string[];
  /** ---- 以下为自由创作（kind='custom'）随 flow 往返的 AI 分析结果 ---- */
  title?: string;
  brief?: string;
  understanding?: string;
  sceneQ?: string;
  scenes?: string[];
  featureQ?: string;
  featureOptions?: string[];
  addonOptions?: string[];
  autoFill?: string[];
}

export interface RefineSpec {
  /** AI 对这类需求的核心判断（展示在澄清问题里，体现 AI 理解） */
  understand: string;
  /** 用户还没提供的关键信息（AI 主动指出） */
  missing: string[];
  sceneQ: string;
  scenes: string[];
  features: string[];
  /** AI 主动补全的常用项（用户未提但默认纳入） */
  autoFill: string[];
  /** AI 发散的可选增强（用户可点选加入，未选则本次不做） */
  addons: string[];
}

const KINDS: TemplateKind[] = ['todo', 'notes', 'kanban', 'form', 'dashboard', 'slides'];

const TITLE: Record<TemplateKind, string> = {
  todo: '待办清单',
  notes: '快速笔记',
  kanban: '任务看板',
  form: '报名表单',
  dashboard: '数据概览',
  slides: '演示文稿',
};

// 注意：scenes / features / addons 会被用户点选后作为输入回传，
// 选项文案必须避开「其它模板」的关键词，否则会被误判成改口换模板
export const REFINE: Record<TemplateKind, RefineSpec> = {
  todo: {
    understand: '核心链路是「记下事项 → 勾选完成 → 按状态回看」，适合用清单类模板起步',
    missing: ['主要给个人用还是团队用', '要不要按截止日期排优先级', '要不要搜索与导出'],
    sceneQ: '你打算在什么场景下用它？',
    scenes: ['个人每日待办', '团队任务跟进', '学习计划打卡', '购物采购清单'],
    features: ['截止日期与优先级', '按状态和标签筛选', '关键词搜索', '一键清空已完成'],
    autoFill: ['本地自动保存', '响应式布局', '空状态提示'],
    addons: ['加截止日期排序', '加文本导出', '加批量勾选'],
  },
  notes: {
    understand: '核心链路是「新建 → 自动保存 → 按标签或关键词找回」，适合用笔记类模板起步',
    missing: ['主要记哪类内容（会中 / 读书 / 日常）', '要不要标签与搜索', '要不要导出文本'],
    sceneQ: '你主要拿它来记什么？',
    scenes: ['会议纪要', '读书笔记', '灵感随笔', '每日日记'],
    features: ['自动保存草稿', '标签分类筛选', '关键词搜索', '一键导出文本'],
    autoFill: ['本地自动保存', '响应式布局', '自动聚焦输入'],
    addons: ['加全文搜索', '加文本导出', '加置顶收藏'],
  },
  kanban: {
    understand: '核心链路是「卡片建档 → 按阶段列排布 → 拖拽推进状态」，适合用看板类模板起步',
    missing: ['管理哪类工作流', '卡片要不要负责人与优先级', '要不要搜索过滤'],
    sceneQ: '你打算用它跟进哪类流程？',
    scenes: ['研发迭代排期', '内容发布排期', '个人项目规划', '招聘流程跟进'],
    features: ['卡片拖拽换列', '优先级标签与负责人', '列内计数与卡片数', '卡片搜索与筛选'],
    autoFill: ['本地自动保存', '响应式布局', '空列提示'],
    addons: ['加列内排序', '加卡片导出', '加负责人筛选'],
  },
  form: {
    understand: '核心链路是「填写校验 → 提交入库 → 回看已提交名单」，适合用表单类模板起步',
    missing: ['收集哪类信息', '哪些字段必填、手机号要不要校验', '提交后怎么看名单'],
    sceneQ: '这个表单用来做什么？',
    scenes: ['活动报名', '用户反馈收集', '需求登记', '满意度问卷'],
    features: ['手机号格式校验', '必填项提示', '提交后写入名单列表', '导出已提交名单'],
    autoFill: ['本地自动保存', '响应式布局', '提交成功提示'],
    addons: ['加提交时间列', '加手机号去重提示', '加文本导出'],
  },
  dashboard: {
    understand: '核心链路是「核心指标先行 → 图形对比趋势 → 可切换时间区间」，适合用数据概览模板起步',
    missing: ['看哪类业务的核心指标', '用哪些图形做对比', '要不要时间区间切换'],
    sceneQ: '这份概览主要看哪块业务？',
    scenes: ['销售业绩概览', '运营指标监控', '个人财务统计', '网站流量分析'],
    features: ['核心 KPI 卡片', '柱状图对比', '按 7 天 / 30 天切换', '实时刷新与导出数据'],
    autoFill: ['本地自动保存', '响应式布局', '空状态提示'],
    addons: ['加折线趋势', '加明细列表', '加 JSON 导出'],
  },
  slides: {
    understand: '核心链路是「一页一个要点 → 键盘或按钮翻页 → 页码提示进度」，适合用演示文稿模板起步',
    missing: ['用在哪类场合', '内容要不要自动分页', '用键盘翻页还是按钮'],
    sceneQ: '这份文稿用在什么场合？',
    scenes: ['工作汇报', '产品发布', '教学讲义', '项目路演'],
    features: ['每页要点自动分页', '键盘左右翻页', '页码与百分比提示', '深浅主题切换'],
    autoFill: ['本地自动保存', '响应式布局', '键盘翻页'],
    addons: ['加演讲备注', '加深色主题', '加全屏播放'],
  },
};

function cleanLabels(raw: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const s = truncatePrompt(item, maxLen);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** 服务端白名单校验 flow，非法字段丢弃、超长截断 */
export function normalizeFlow(raw: unknown): FlowState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const isCustom = o.kind === 'custom';
  if (typeof o.kind !== 'string' || (!isCustom && !KINDS.includes(o.kind as TemplateKind))) return undefined;
  const step = o.step === 'scene' || o.step === 'features' || o.step === 'plan' ? o.step : null;
  if (!step) return undefined;
  const scene = typeof o.scene === 'string' ? truncatePrompt(o.scene, 160) : '';
  const feature = typeof o.feature === 'string' ? truncatePrompt(o.feature, 160) : '';
  if (isCustom) {
    const title = typeof o.title === 'string' ? truncatePrompt(o.title, 24) : '';
    const brief = typeof o.brief === 'string' ? truncatePrompt(o.brief, 400) : '';
    const understanding = typeof o.understanding === 'string' ? truncatePrompt(o.understanding, 120) : '';
    const sceneQ = typeof o.sceneQ === 'string' ? truncatePrompt(o.sceneQ, 60) : '';
    const featureQ = typeof o.featureQ === 'string' ? truncatePrompt(o.featureQ, 60) : '';
    const scenes = cleanLabels(o.scenes, 6, 40);
    const featureOptions = cleanLabels(o.featureOptions, 6, 40);
    const addonOptions = cleanLabels(o.addonOptions, 6, 40);
    const autoFill = cleanLabels(o.autoFill, 6, 40);
    const addons = cleanLabels(o.addons, 8, 200);
    return {
      kind: 'custom',
      step,
      ...(scene ? { scene } : {}),
      ...(feature ? { feature } : {}),
      ...(title ? { title } : {}),
      ...(brief ? { brief } : {}),
      ...(understanding ? { understanding } : {}),
      ...(sceneQ ? { sceneQ } : {}),
      ...(featureQ ? { featureQ } : {}),
      ...(scenes.length ? { scenes } : {}),
      ...(featureOptions.length ? { featureOptions } : {}),
      ...(addonOptions.length ? { addonOptions } : {}),
      ...(autoFill.length ? { autoFill } : {}),
      ...(addons.length ? { addons } : {}),
    };
  }
  const kind = o.kind as TemplateKind;
  const features = cleanSpecIds(kind, o.features, 'features');
  const addons = cleanSpecIds(kind, o.addons, 'addons');
  return {
    kind,
    step,
    ...(scene ? { scene } : {}),
    ...(feature ? { feature } : {}),
    ...(features.length ? { features } : {}),
    ...(addons.length ? { addons } : {}),
  };
}

const DEFAULT_RE =
  /^(直接按默认(生成)?|按默认(生成)?|直接生成|直接做|直接开始|不用问|不用确认|跳过|都行|随便)$/i;
const CONFIRM_RE =
  /^(确认(需求)?(，|,)?(开始)?(生成|编码)?|开始生成|开始编码|就按这个来|按这个来|没问题)$/i;
// 用户只回「继续 / 好 / 下一步」等短确认语：推进到下一步（或按默认值继续），不再按「输入太短」拒绝
const CONTINUE_RE =
  /^(继续|继续(吧|生成|做|下一步|推进)?|接着|下一步|下一步吧|开始|开始吧|开始做|好|好的|好吧|可以|行|嗯|嗯嗯|ok|okay)$/i;

export function isDefaultOption(raw: string): boolean {
  return DEFAULT_RE.test(raw.trim());
}

export function isContinueOption(raw: string): boolean {
  return CONTINUE_RE.test(raw.trim().replace(/[。.!！~～\s]+$/g, ''));
}

export function isConfirmOption(raw: string): boolean {
  const t = raw.trim().replace(/[。.!！~～\s]+$/g, '');
  return CONFIRM_RE.test(t) || CONTINUE_RE.test(t);
}

const SKIP_RE = /(直接生成|不用问|不用确认|不用澄清|跳过澄清|按默认|直接开始|直接做)/;

/** 用户显式说「直接生成 / 按默认」时才跳过澄清；其余需求默认先交互 */
export function isExplicitSkip(raw: string): boolean {
  return SKIP_RE.test(raw.trim());
}

/** 需求已足够明确到可以跳过澄清：模板需求里已点明至少 3 项功能（或 2 功能 + 1 增强） */
export function isRequirementClear(kind: TemplateKind, rawPrompt: string): boolean {
  const parsed = extractSpec(kind, rawPrompt ?? '');
  return parsed.features.length >= 3 || (parsed.features.length >= 2 && parsed.addons.length >= 1);
}

/** 自由创作类需求是否已写得很细（足够长 + 多个子句）：满足则跳过多步澄清直接生成 */
export function isDetailedRequirement(rawPrompt: string): boolean {
  const t = (rawPrompt ?? '').trim();
  if (t.length < 32) return false;
  const clauses = t.split(/[，,。；;、\n]/).map((s) => s.trim()).filter((s) => s.length >= 2);
  return clauses.length >= 4;
}

function titleOf(kind: TemplateKind): string {
  return TITLE[kind];
}

function cleanTitle(raw: string): string {
  const s = raw
    .replace(/[<>&"']/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return s || '我的作品';
}

/** 第 1/3 步：AI 判断类型 + 指出未提供信息 + 场景选项 */
export function refineSceneQuestion(
  kind: TemplateKind,
  rawPrompt?: string,
): { text: string; choices: string[]; flow: FlowState } {
  const spec = REFINE[kind];
  const quote = rawPrompt ? `「${truncatePrompt(rawPrompt, 28)}」` : '';
  const parsed = rawPrompt ? extractSpec(kind, rawPrompt) : { features: [], addons: [] };
  const gotScene = parsed.scene;
  const gotFeat = specLabels(kind, parsed.features, 'features');
  const gotAddon = specLabels(kind, parsed.addons, 'addons');
  const got = [
    ...(gotScene ? [`场景「${gotScene}」`] : []),
    ...(gotFeat.length ? [`功能「${gotFeat.join('、')}」`] : []),
    ...(gotAddon.length ? [`增强「${gotAddon.join('、')}」`] : []),
  ];
  const missing = spec.missing.map((m, i) => `${i + 1}) ${m}`).join('；');
  const lines = [
    `【AI 判断】${quote ? `从你的需求${quote}看，` : ''}${spec.understand}；这次按「${titleOf(kind)}」来做。`,
  ];
  if (got.length) {
    lines.push(`【已从需求提取】${got.join('、')}，已记入本次方案，不会丢；还没说清的部分我继续问，也可以多选或直接用自己的话一次说全。`);
  } else {
    lines.push(`【发散建议】先确认几个关键点：场景（给谁用）、功能重点、交付方案。你还没提供：${missing}。`);
  }
  lines.push(`第 1/3 步：${spec.sceneQ}可点选多个（也可只选一个），或直接说你的想法；想跳过确认直接出成品，选「${DEFAULT_OPTION}」。`);
  return {
    text: lines.join('\n'),
    choices: [...spec.scenes, DEFAULT_OPTION],
    flow: {
      kind,
      step: 'scene',
      ...(parsed.features.length ? { features: parsed.features } : {}),
      ...(parsed.addons.length ? { addons: parsed.addons } : {}),
    },
  };
}

/** 第 2/3 步：复述场景 + AI 发散建议/主动补全 + 功能要素选项 */
export function refineFeatureQuestion(
  kind: TemplateKind,
  scene?: string,
  presetFeatures?: string[],
): { text: string; choices: string[]; flow: FlowState } {
  const spec = REFINE[kind];
  const title = titleOf(kind);
  const known = specLabels(kind, presetFeatures, 'features');
  const lines = [
    `【AI 判断】场景已记下「${scene ?? '默认场景'}」——${title}在这个场景下，先做「${spec.features[0]}」和「${spec.features[1]}」最实用。`,
  ];
  if (known.length) {
    lines.push(`【已确认功能】${known.join('、')}，会一并实现，也可以继续补充。`);
  }
  lines.push(
    `【主动补充】你没提到的部分按常见做法补上：${spec.autoFill.join('、')}；还可以再定功能重点和增强项。`,
    `第 2/3 步：这份「${title}」重点要哪些功能？可多选（也可只选一个），或直接说你的要求；选「${DEFAULT_OPTION}」直接生成。`,
  );
  return {
    text: lines.join('\n'),
    choices: [...spec.features, DEFAULT_OPTION],
    flow: {
      kind,
      step: 'features',
      ...(scene ? { scene } : {}),
      ...(presetFeatures?.length ? { features: presetFeatures } : {}),
    },
  };
}

/** 第 3/3 步：AI 需求方案卡（类型 / 场景 / 功能 / 主动补全 / 可选增强），确认后生成 */
export function refinePlanQuestion(
  kind: TemplateKind,
  scene?: string,
  feature?: string,
  opts?: { features?: string[]; addons?: string[] },
): { text: string; choices: string[]; flow: FlowState } {
  const spec = REFINE[kind];
  const featLabels = new Set<string>([...(feature ? [feature] : []), ...specLabels(kind, opts?.features, 'features')]);
  const addonLabels = specLabels(kind, opts?.addons, 'addons');
  const remainAddons = spec.addons.filter((a) => !addonLabels.includes(a));
  const lines = [
    '【AI 方案确认】方案已经整理好：',
    `· 类型：${titleOf(kind)}`,
    `· 场景：${scene || '默认场景'}`,
    `· 重点功能：${[...featLabels].join('、') || '模板默认功能'}`,
    `· AI 主动补全：${spec.autoFill.join('、')}`,
  ];
  if (addonLabels.length) lines.push(`· 已加增强：${addonLabels.join(' / ')}`);
  lines.push(
    `· 本次先不做（想加就点一下，可多选）：${remainAddons.join(' / ') || '暂无'}`,
    `点「${CONFIRM_OPTION}」确认后我就开始生成；也可以多选想加的增强项，或直接说别的想法。`,
  );
  return {
    text: lines.join('\n'),
    choices: [CONFIRM_OPTION, ...remainAddons],
    flow: {
      kind,
      step: 'plan',
      ...(scene ? { scene } : {}),
      ...(feature ? { feature } : {}),
      ...(opts?.features?.length ? { features: opts.features } : {}),
      ...(opts?.addons?.length ? { addons: opts.addons } : {}),
    },
  };
}

// 把澄清确认结果落到 Intent：标题取场景，摘要记录「已确认」，并把确认的功能/增强解析成模板可执行规格
export function applyFlowToIntent(
  kind: TemplateKind,
  scene: string | undefined,
  feature: string | undefined,
  rawPrompt: string,
  extra?: string,
  opts?: { features?: string[]; addons?: string[] },
): Intent {
  const base = buildIntent(kind, rawPrompt);
  const s = scene && !isDefaultOption(scene) ? truncatePrompt(scene, 120) : '';
  const f = feature && !isDefaultOption(feature) ? truncatePrompt(feature, 120) : '';
  const e = extra && !isDefaultOption(extra) && !isConfirmOption(extra) ? truncatePrompt(extra, 160) : '';
  const parts = [s, f, e].filter(Boolean);
  const parsed = extractSpec(kind, [rawPrompt, s, f, e].filter(Boolean).join(' '));
  const features = Array.from(new Set([...(opts?.features ?? []), ...parsed.features]));
  const addons = Array.from(new Set([...(opts?.addons ?? []), ...parsed.addons]));
  const sceneFinal = s || parsed.scene || '';
  return {
    ...base,
    title: s ? cleanTitle(s) : base.title,
    summary: parts.length ? `${base.summary}（已确认：${parts.join(' · ')}）` : base.summary,
    prompt: [s, f, e].filter(Boolean).join(' · ') || truncatePrompt(rawPrompt),
    matched: true,
    ...(sceneFinal ? { scene: sceneFinal } : {}),
    ...(features.length ? { features } : {}),
    ...(addons.length ? { addons } : {}),
  };
}
