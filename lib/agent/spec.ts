// 需求规格：把澄清选择 / 用户自由文本里的功能诉求解析成模板可执行的规格（features / addons / scene）
import type { Intent, TemplateKind } from './intent.ts';

export interface CapabilityDef {
  id: string;
  /** 与 REFINE 选项一致的展示文案 */
  label: string;
  /** 自由文本识别词（命中任意一个即认为需要该能力） */
  words: string[];
}

const FEATURES: Record<TemplateKind, CapabilityDef[]> = {
  todo: [
    { id: 'duePriority', label: '截止日期与优先级', words: ['截止日期', '截止', '到期', '期限', '日期', '时间', '优先级', '优先', '紧急', '重要程度'] },
    { id: 'tagFilter', label: '按状态和标签筛选', words: ['标签', '分类', '分组'] },
    { id: 'search', label: '关键词搜索', words: ['搜索', '查找', '关键词'] },
    { id: 'clearDone', label: '一键清空已完成', words: ['清空已完成', '一键清空', '清空'] },
  ],
  notes: [
    { id: 'autosave', label: '自动保存草稿', words: ['自动保存', '自动保存草稿'] },
    { id: 'tagFilter', label: '标签分类筛选', words: ['标签', '分类', '标签分类'] },
    { id: 'search', label: '关键词搜索', words: ['关键词搜索', '搜索'] },
    { id: 'exportTxt', label: '一键导出文本', words: ['导出文本', '文本导出', '导出'] },
  ],
  kanban: [
    { id: 'dragMove', label: '卡片拖拽换列', words: ['拖拽', '拖动'] },
    { id: 'priorityOwner', label: '优先级标签与负责人', words: ['优先级', '负责人', '指派', '标签', '时间', '截止'] },
    { id: 'counts', label: '列内计数与卡片数', words: ['列内计数', '计数', '卡片数'] },
    { id: 'search', label: '卡片搜索与筛选', words: ['搜索', '筛选', '过滤'] },
  ],
  form: [
    { id: 'phoneCheck', label: '手机号格式校验', words: ['手机号', '手机', '电话'] },
    { id: 'requiredHint', label: '必填项提示', words: ['必填', '必填项'] },
    { id: 'records', label: '提交后写入名单列表', words: ['名单', '记录', '列表'] },
    { id: 'exportList', label: '导出已提交名单', words: ['导出', '名单导出'] },
  ],
  dashboard: [
    { id: 'kpi', label: '核心 KPI 卡片', words: ['kpi', '核心指标', '指标卡', '指标'] },
    { id: 'bar', label: '柱状图对比', words: ['柱状图', '柱图', '对比'] },
    { id: 'range', label: '按 7 天 / 30 天切换', words: ['7 天', '30 天', '时间区间', '切换'] },
    { id: 'refreshExport', label: '实时刷新与导出数据', words: ['刷新', '实时', '导出'] },
  ],
  slides: [
    { id: 'autoPaginate', label: '每页要点自动分页', words: ['分页', '自动分页', '要点'] },
    { id: 'keyNav', label: '键盘左右翻页', words: ['键盘', '翻页', '左右'] },
    { id: 'progress', label: '页码与百分比提示', words: ['页码', '百分比', '进度'] },
    { id: 'themeToggle', label: '深浅主题切换', words: ['主题切换', '深浅主题', '主题'] },
  ],
};

const ADDONS: Record<TemplateKind, CapabilityDef[]> = {
  todo: [
    { id: 'dueSort', label: '加截止日期排序', words: ['截止日期排序', '按截止日期', '按时间排序', '排序', '时间排序'] },
    { id: 'exportTxt', label: '加文本导出', words: ['文本导出', '导出', 'txt'] },
    { id: 'batch', label: '加批量勾选', words: ['批量勾选', '批量', '多选', '批量选择'] },
  ],
  notes: [
    { id: 'fullSearch', label: '加全文搜索', words: ['全文搜索', '全文'] },
    { id: 'exportTxt', label: '加文本导出', words: ['文本导出', '导出', 'txt'] },
    { id: 'pin', label: '加置顶收藏', words: ['置顶', '收藏'] },
  ],
  kanban: [
    { id: 'sortInCol', label: '加列内排序', words: ['列内排序', '排序'] },
    { id: 'exportTxt', label: '加卡片导出', words: ['卡片导出', '导出', 'txt'] },
    { id: 'ownerFilter', label: '加负责人筛选', words: ['负责人筛选', '按负责人'] },
  ],
  form: [
    { id: 'timeCol', label: '加提交时间列', words: ['提交时间', '时间列', '时间'] },
    { id: 'phoneDedup', label: '加手机号去重提示', words: ['去重', '重复'] },
    { id: 'exportTxt', label: '加文本导出', words: ['文本导出', '导出', 'txt'] },
  ],
  dashboard: [
    { id: 'lineTrend', label: '加折线趋势', words: ['折线', '趋势'] },
    { id: 'detailTable', label: '加明细列表', words: ['明细', '列表', '表格'] },
    { id: 'jsonExport', label: '加 JSON 导出', words: ['json', '导出'] },
  ],
  slides: [
    { id: 'notes', label: '加演讲备注', words: ['演讲备注', '备注'] },
    { id: 'darkTheme', label: '加深色主题', words: ['深色主题', '深色'] },
    { id: 'fullscreen', label: '加全屏播放', words: ['全屏播放', '全屏'] },
  ],
};

/** 与 REFINE 选项一致的场景，附别名用于自由文本识别 */
const SCENE_ALIASES: Record<TemplateKind, Array<{ label: string; words: string[] }>> = {
  todo: [
    { label: '个人每日待办', words: ['个人', '每日', '日常'] },
    { label: '团队任务跟进', words: ['团队', '协作', '跟进'] },
    { label: '学习计划打卡', words: ['学习', '打卡', '课程', '复习', '备考'] },
    { label: '购物采购清单', words: ['购物', '采购', '买菜', '超市'] },
  ],
  notes: [
    { label: '会议纪要', words: ['会议', '纪要', '例会', '周会'] },
    { label: '读书笔记', words: ['读书', '看书', '书摘'] },
    { label: '灵感随笔', words: ['灵感', '随笔', '想法'] },
    { label: '每日日记', words: ['日记', '每日', '日常'] },
  ],
  kanban: [
    { label: '研发迭代排期', words: ['研发', '迭代', '开发'] },
    { label: '内容发布排期', words: ['内容', '发布', '社媒'] },
    { label: '个人项目规划', words: ['个人', '项目规划', '规划'] },
    { label: '招聘流程跟进', words: ['招聘', '面试', '候选人'] },
  ],
  form: [
    { label: '活动报名', words: ['活动', '报名'] },
    { label: '用户反馈收集', words: ['反馈', '意见'] },
    { label: '需求登记', words: ['需求', '登记'] },
    { label: '满意度问卷', words: ['满意度', '问卷', '调查'] },
  ],
  dashboard: [
    { label: '销售业绩概览', words: ['销售', '业绩', '营收', 'gmv'] },
    { label: '运营指标监控', words: ['运营', '指标', '监控', 'dau'] },
    { label: '个人财务统计', words: ['财务', '记账', '收支', '消费'] },
    { label: '网站流量分析', words: ['流量', '访问', '网站', 'pv'] },
  ],
  slides: [
    { label: '工作汇报', words: ['工作汇报', '汇报', '述职', '周报'] },
    { label: '产品发布', words: ['产品发布', '发布', '新品'] },
    { label: '教学讲义', words: ['教学', '讲义', '课程', '培训'] },
    { label: '项目路演', words: ['路演', '融资'] },
  ],
};

function uniq<T>(arr: T[]): T[] {
  return Array.from(new Set(arr));
}

function matchCapabilities(defs: CapabilityDef[], text: string): string[] {
  const t = text.toLowerCase();
  const ids: string[] = [];
  // 先按完整选项文案匹配（点选 chip / 方案里引用），再按关键词匹配
  for (const d of defs) {
    if (d.label && t.includes(d.label.toLowerCase())) ids.push(d.id);
  }
  for (const d of defs) {
    if (ids.includes(d.id)) continue;
    if (d.words.some((w) => t.includes(w.toLowerCase()))) ids.push(d.id);
  }
  return uniq(ids);
}

function matchScene(kind: TemplateKind, text: string): string {
  const t = text.toLowerCase();
  const list = SCENE_ALIASES[kind] ?? [];
  for (const s of list) {
    if (t.includes(s.label.toLowerCase())) return s.label;
  }
  for (const s of list) {
    if (s.words.some((w) => t.includes(w.toLowerCase()))) return s.label;
  }
  return '';
}

export interface ParsedSpec {
  scene?: string;
  features: string[];
  addons: string[];
}

/** 从一段自由文本里解析出模板规格：匹配到多少就提取多少（支持一次说多个诉求） */
export function extractSpec(kind: TemplateKind, text: string): ParsedSpec {
  const t = (text ?? '').trim();
  if (!t) return { features: [], addons: [] };
  const scene = matchScene(kind, t);
  const features = matchCapabilities(FEATURES[kind], t);
  const addons = matchCapabilities(ADDONS[kind], t);
  return { ...(scene ? { scene } : {}), features, addons };
}

export function mergeSpec(
  a: { scene?: string; features?: string[]; addons?: string[] } | undefined,
  b: { scene?: string; features?: string[]; addons?: string[] } | undefined,
): { scene?: string; features: string[]; addons: string[] } {
  const scene = b?.scene || a?.scene || undefined;
  return {
    ...(scene ? { scene } : {}),
    features: uniq([...(a?.features ?? []), ...(b?.features ?? [])]),
    addons: uniq([...(a?.addons ?? []), ...(b?.addons ?? [])]),
  };
}

/** 规格 id -> 展示文案（features 优先，其次 addons） */
export function specLabels(
  kind: TemplateKind,
  ids: string[] | undefined,
  source: 'features' | 'addons' | 'any' = 'any',
): string[] {
  if (!ids || !ids.length) return [];
  const pool = [
    ...(source !== 'addons' ? FEATURES[kind] : []),
    ...(source !== 'features' ? ADDONS[kind] : []),
  ];
  const out: string[] = [];
  for (const id of ids) {
    const d = pool.find((x) => x.id === id);
    if (d && !out.includes(d.label)) out.push(d.label);
  }
  return out;
}

/** 模板里判断某能力是否启用（features 与 addons 合并判断，同名 id 通用） */
export function hasCap(intent: Intent, id: string): boolean {
  return Boolean(intent.features?.includes(id) || intent.addons?.includes(id));
}

/** 把规格写入 Intent（保留场景/标题） */
export function applySpec(
  intent: Intent,
  spec: { scene?: string; features?: string[]; addons?: string[] } | undefined,
): Intent {
  if (!spec) return intent;
  const features = spec.features?.length ? uniq(spec.features) : undefined;
  const addons = spec.addons?.length ? uniq(spec.addons) : undefined;
  const scene = spec.scene || intent.scene;
  return {
    ...intent,
    ...(scene ? { scene } : {}),
    ...(features ? { features } : {}),
    ...(addons ? { addons } : {}),
  };
}

/** 把 Intent 上已确认的规格序列化（用于版本 meta / LLM 提示词） */
export function specSummary(intent: Intent): string {
  const parts: string[] = [];
  if (intent.scene) parts.push(`场景：${intent.scene}`);
  const fs = specLabels(intent.kind, intent.features, 'features');
  if (fs.length) parts.push(`重点功能：${fs.join('、')}`);
  const as = specLabels(intent.kind, intent.addons, 'addons');
  if (as.length) parts.push(`增强项：${as.join('、')}`);
  return parts.join('；');
}

/** 仅保留该模板合法 id（normalizeFlow 白名单校验用） */
export function cleanSpecIds(kind: TemplateKind, raw: unknown, source: 'features' | 'addons'): string[] {
  if (!Array.isArray(raw)) return [];
  const pool = source === 'features' ? FEATURES[kind] : ADDONS[kind];
  const ids: string[] = [];
  for (const v of raw) {
    if (typeof v === 'string' && pool.some((d) => d.id === v) && !ids.includes(v)) ids.push(v);
  }
  return ids.slice(0, 8);
}

/** 判断一句话是不是「修改意见 / 补需求」（针对已有应用继续迭代） */
export function looksLikeModification(text: string): boolean {
  const t = (text ?? '').trim();
  if (!t) return false;
  if (/^(做一个|做个|帮我做|生成|创建|搭建|制作|写一个|来一份|来一个|来个|弄一个|搞一个)/.test(t)) return false;
  const feedback = /(不对|没有|少了|缺|漏|没看到|忘了|不对呀|不行|有问题|不显示|没显示)/;
  const request = /(加上?|加个|加一个|增加|再加|补充|需要|要|希望|支持|改成|换成|去掉|删掉|不要|应该有|能不能|可不可以|来个|来一个|弄个)/;
  return feedback.test(t) || request.test(t);
}

export { FEATURES, ADDONS, SCENE_ALIASES };
