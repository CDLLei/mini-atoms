/** 附件解析（纯函数，无 DOM 依赖，便于 node 侧测试）：只做结构与种子数据提取 */

export const MAX_SEED = 20;
const MAX_ITEM = 80;

export function cleanCell(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_ITEM);
}

// 极简 CSV 解析：支持双引号包裹、"" 转义、字段内换行；不做类型推断
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** 第一行当表头，其余行拼成「列名: 值 · 列名: 值」，最多 20 条、每条 80 字 */
export function csvSeed(rows: string[][]): string[] {
  const table = rows.map((r) => r.map(cleanCell).filter(Boolean)).filter((r) => r.length > 0);
  if (table.length === 0) return [];
  const header = table[0];
  const body = table.length > 1 ? table.slice(1) : table;
  return body
    .slice(0, MAX_SEED)
    .map((r) => {
      if (r.length === 1) return r[0];
      if (r.length === header.length) return r.map((c, i) => `${header[i]}: ${c}`).join(' · ');
      return r.join(' · ');
    })
    .filter(Boolean);
}

export function textSeed(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map(cleanCell)
    .filter(Boolean)
    .slice(0, MAX_SEED);
}

export function jsonSeed(text: string): string[] {
  const data = JSON.parse(text) as unknown;
  const list = Array.isArray(data) ? data : [data];
  return list
    .slice(0, MAX_SEED)
    .map((item) => {
      if (item && typeof item === 'object') {
        return Object.entries(item as Record<string, unknown>)
          .slice(0, 4)
          .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
          .join(' · ');
      }
      return String(item);
    })
    .map(cleanCell)
    .filter(Boolean);
}
