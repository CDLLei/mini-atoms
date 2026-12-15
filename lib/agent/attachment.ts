export type AttachmentKind = 'csv' | 'text' | 'md' | 'json' | 'image';

/** 用户在输入框里附加的文件摘要：前端解析后只把「结构化结果」传给后端，不上传原文件 */
export interface Attachment {
  name: string;
  kind: AttachmentKind;
  /** 文本类=字符数；图片类=字节数 */
  chars: number;
  /** 种子数据（≤20 条、每条 ≤80 字）：CSV 行 / 文本行 / 笔记段落 */
  seed?: string[];
  /** 图片主色（#rrggbb），用作生成应用的主题色 */
  color?: string;
  /** 前 160 字摘要，供决策轨迹展示 */
  summary?: string;
}

const KINDS: AttachmentKind[] = ['csv', 'text', 'md', 'json', 'image'];
const MAX_SEED = 20;
const MAX_SEED_ITEM = 80;
const MAX_SUMMARY = 160;

// 服务端只信任结构、不信任内容：逐字段裁剪，非法输入直接丢弃
export function normalizeAttachment(raw: unknown): Attachment | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name.trim().slice(0, 80) : '';
  const kind = typeof o.kind === 'string' && (KINDS as string[]).includes(o.kind) ? (o.kind as AttachmentKind) : null;
  if (!name || !kind) return null;

  const chars =
    typeof o.chars === 'number' && Number.isFinite(o.chars) && o.chars > 0 ? Math.floor(o.chars) : 0;

  const seed = Array.isArray(o.seed)
    ? o.seed
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.replace(/\s+/g, ' ').trim().slice(0, MAX_SEED_ITEM))
        .filter(Boolean)
        .slice(0, MAX_SEED)
    : [];

  const color = typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color.toLowerCase() : undefined;
  const summary =
    typeof o.summary === 'string' ? o.summary.replace(/\s+/g, ' ').trim().slice(0, MAX_SUMMARY) : undefined;

  return {
    name,
    kind,
    chars,
    ...(seed.length ? { seed } : {}),
    ...(color ? { color } : {}),
    ...(summary ? { summary } : {}),
  };
}

const KIND_LABEL: Record<AttachmentKind, string> = {
  csv: 'CSV 表格',
  text: '文本文件',
  md: 'Markdown 文档',
  json: 'JSON 数据',
  image: '图片',
};

/** 决策轨迹里展示的一行说明，例如：CSV 表格「tasks.csv」· 32 行 → 取前 20 行作种子数据 */
export function describeAttachment(a: Attachment): string {
  const label = KIND_LABEL[a.kind];
  if (a.kind === 'image') {
    return `${label}「${a.name}」· 主色 ${a.color ?? '未采样到'}，将作为应用主题色`;
  }
  const rows = a.seed?.length ?? 0;
  const size = a.chars ? `${a.chars} 字符` : '空文件';
  return rows
    ? `${label}「${a.name}」· ${size} → 解析出 ${rows} 条种子数据`
    : `${label}「${a.name}」· ${size} → 未解析出结构化数据，仅用于意图判断`;
}
