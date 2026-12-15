export type TemplateKind = 'todo' | 'notes' | 'kanban' | 'form' | 'dashboard' | 'slides';

export interface Intent {
  kind: TemplateKind;
  title: string;
  keywords: string[];
  theme: string;
  summary: string;
  prompt: string;
  /** 是否真正命中规则（正文或附件线索）；false 表示未命中任何模板 */
  matched: boolean;
  /** 澄清确认的场景（自由文本原样保存） */
  scene?: string;
  /** 已确认的功能要素 id（见 spec.ts FEATURES），模板据此真实渲染 */
  features?: string[];
  /** 已确认的增强项 id（见 spec.ts ADDONS） */
  addons?: string[];
}

interface Rule {
  kind: TemplateKind;
  words: string[];
  title: string;
  theme: string;
  summary: string;
}

const RULES: Rule[] = [
  {
    kind: 'todo',
    words: ['待办', '清单', 'todo', '任务列表', '打卡', '计划'],
    title: '待办清单',
    theme: '#4a68f0',
    summary: '新增 / 勾选完成 / 删除 / 按状态筛选',
  },
  {
    kind: 'notes',
    words: ['笔记', '记录', '便签', '备忘', '日记', '文档'],
    title: '快速笔记',
    theme: '#0f9d8f',
    summary: '新建 / 编辑自动保存 / 搜索 / 删除',
  },
  {
    kind: 'kanban',
    words: ['看板', 'kanban', '进度', '任务板', '迭代', '泳道'],
    title: '任务看板',
    theme: '#7c5cf0',
    summary: '新建卡片 / 拖拽换列 / 删除 / 列内计数',
  },
  {
    kind: 'form',
    words: ['表单', '报名', '收集', '问卷', '反馈', '登记', '申请'],
    title: '报名表单',
    theme: '#e06b3c',
    summary: '必填校验 / 手机号校验 / 提交入列 / 删除记录',
  },
  {
    kind: 'dashboard',
    words: ['数据', '统计', '报表', '图表', '大屏', '仪表盘', '指标'],
    title: '数据概览',
    theme: '#2f7ef0',
    summary: 'KPI 卡 / 柱状图 / 7 天与 30 天区间切换',
  },
  {
    kind: 'slides',
    words: ['ppt', '幻灯片', '演示文稿', '演示', '路演', 'deck', 'slide', 'slides', '讲义'],
    title: '演示文稿',
    theme: '#d9486b',
    summary: '内容自动分页 / 上一页下一页 / 键盘 ←→ 翻页 / 页码与进度条',
  },
];

export const MAX_PROMPT = 500;

export function truncatePrompt(raw: string, max = MAX_PROMPT): string {
  return (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * 去掉否定片段，避免「不是数据概览，不需要图表」被关键词误命中 dashboard
 * 仅用于意图匹配，不改动原始 prompt
 */
function stripNegations(text: string): string {
  return text.replace(/(?:不是|并非|不要|不需要|无需|不用|别做|别)[^，。,.；;！!？?\n]*/g, ' ');
}

/**
 * @param hint 附件线索（文件名 + 摘要 + 种子数据），仅当需求正文没命中关键词时才用
 */
export function analyzeIntent(raw: string, hint?: string): Intent {
  const prompt = truncatePrompt(raw);
  const lower = prompt.toLowerCase();
  const positive = stripNegations(lower);
  const match = (text: string) => RULES.find((r) => r.words.some((w) => text.includes(w)));
  const bodyHit = match(positive);
  const hintHit = bodyHit ? undefined : hint ? match(hint.toLowerCase()) : undefined;
  const hit = bodyHit ?? hintHit ?? RULES.find((r) => r.kind === 'todo') ?? RULES[0];
  return {
    kind: hit.kind,
    title: hit.title,
    keywords: hit.words.filter((w) => positive.includes(w)),
    theme: hit.theme,
    summary: hit.summary,
    prompt,
    matched: Boolean(bodyHit ?? hintHit),
  };
}

/** 按模板类型直接构造 Intent（需求澄清流程确认后使用），不依赖关键词命中 */
export function buildIntent(kind: TemplateKind, raw: string): Intent {
  const hit = RULES.find((r) => r.kind === kind) ?? RULES[0];
  return {
    kind: hit.kind,
    title: hit.title,
    keywords: [],
    theme: hit.theme,
    summary: hit.summary,
    prompt: truncatePrompt(raw),
    matched: true,
  };
}

export const TEMPLATE_LIST = RULES.map((r) => ({
  kind: r.kind,
  title: r.title,
  theme: r.theme,
  hint: r.words[0],
}));
