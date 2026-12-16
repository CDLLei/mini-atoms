/**
 * 多文件静态项目：把生成出的单文件 HTML 拆成可下载/可预览的项目目录。
 * 纯 TS 实现（浏览器与服务端通用）：不依赖任何第三方库。
 */

export type FileLanguage = 'html' | 'css' | 'js' | 'json' | 'markdown';

export interface ProjectFile {
  path: string;
  content: string;
  language: FileLanguage;
}

export interface SplitOptions {
  title?: string;
  projectId?: string;
  kind?: string;
  storageKey?: string;
}

const README_LANG = 'markdown';

function buildReadme(fileList: { path: string; desc: string }[], o: SplitOptions): string {
  const title = (o.title ?? '小应用').trim() || '小应用';
  const lines: string[] = [];
  lines.push(`# ${title}`);
  lines.push('');
  lines.push('由 mini-Atoms 生成的静态网页项目（纯 HTML / CSS / JS，无构建步骤、无外部依赖）。');
  lines.push('');
  lines.push('## 文件结构');
  lines.push('');
  for (const f of fileList) lines.push(`- \`${f.path}\` — ${f.desc}`);
  lines.push('');
  lines.push('## 运行方式');
  lines.push('');
  lines.push('直接双击打开 `index.html` 即可；也可以在当前目录启动任意静态服务：');
  lines.push('');
  lines.push('```bash');
  lines.push('npx serve .');
  lines.push('```');
  lines.push('');
  lines.push('## 说明');
  lines.push('');
  if (o.storageKey) {
    lines.push(`- 数据保存在浏览器 localStorage（键名 \`${o.storageKey}\`），刷新不丢失。`);
  } else {
    lines.push('- 数据保存在浏览器 localStorage，刷新不丢失。');
  }
  lines.push('- 预览与导出时系统会自动注入错误捕获钩子（对应 `index.html` 里的 `<!--MA_GUARD-->` 占位注释），不影响本地直接打开。');
  lines.push('');
  return lines.join('\n');
}

/**
 * 把单文件 HTML 拆分为 index.html + styles.css + app.js + README.md。
 * 拆分是保语义的：<style> 内容进 styles.css、内联 <script> 内容进 app.js，标签位置保持不变。
 * 输入不完整（如流式生成中途）也能安全返回，不抛异常。
 */
export function splitProject(html: string, opts: SplitOptions = {}): ProjectFile[] {
  const src = typeof html === 'string' ? html : '';
  if (!src.trim()) return [];

  const tagRe = /<(style|script)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  const cssParts: string[] = [];
  const jsParts: string[] = [];
  let firstInlineScriptInHead = false;
  let firstInlineScriptSeen = false;
  const headEnd = src.search(/<\/head>/i);

  const out = src.replace(tagRe, (whole, tag: string, attrs: string, content: string, offset: number) => {
    if (tag.toLowerCase() === 'style') {
      cssParts.push(content.trim());
      return cssParts.length === 1 ? '<link rel="stylesheet" href="styles.css" />' : '';
    }
    // 外链脚本（带 src）原样保留，不参与拆分
    if (/\bsrc\s*=/i.test(attrs)) return whole;
    jsParts.push(content.trim());
    if (!firstInlineScriptSeen) {
      firstInlineScriptSeen = true;
      // 首个内联脚本位于 <head> 内时用 defer，避免合并后在 DOM 尚未解析完成时执行
      firstInlineScriptInHead = headEnd > 0 && offset < headEnd;
    }
    if (jsParts.length === 1) {
      return firstInlineScriptInHead ? '<script src="app.js" defer></script>' : '<script src="app.js"></script>';
    }
    return '';
  });

  const files: ProjectFile[] = [];
  const readmeList: { path: string; desc: string }[] = [
    { path: 'index.html', desc: '页面结构与入口' },
  ];
  files.push({ path: 'index.html', content: out, language: 'html' });

  if (cssParts.length > 0) {
    files.push({ path: 'styles.css', content: `${cssParts.join('\n\n')}\n`, language: 'css' });
    readmeList.push({ path: 'styles.css', desc: '页面样式' });
  }
  if (jsParts.length > 0) {
    files.push({ path: 'app.js', content: `${jsParts.join('\n\n')}\n`, language: 'js' });
    readmeList.push({ path: 'app.js', desc: '交互逻辑与本地持久化' });
  }
  readmeList.push({ path: 'README.md', desc: '项目说明（本文件）' });
  files.push({
    path: 'README.md',
    content: buildReadme(readmeList, opts),
    language: README_LANG,
  });

  return files;
}

/** 旧版本没有持久化 files 时的兜底：从 version.code 现算 */
export function filesOrSplit(
  version: { code: string; files?: ProjectFile[]; meta?: { kind?: string; title?: string } },
  project: { id?: string; title?: string },
): ProjectFile[] {
  if (Array.isArray(version.files) && version.files.length > 0) return version.files;
  const kind = version.meta?.kind ?? '';
  const storageKey =
    project.id && kind ? `ma:${project.id}:${kind}` : undefined;
  return splitProject(version.code, {
    title: version.meta?.title || project.title,
    projectId: project.id,
    kind,
    storageKey,
  });
}

export function findFile(files: ProjectFile[], relPath: string): ProjectFile | null {
  const normalized = relPath.replace(/^\/+/, '').replace(/\\/g, '/');
  const target = normalized === '' ? 'index.html' : normalized;
  return files.find((f) => f.path === target) ?? null;
}

export function contentTypeFor(path: string): string {
  const p = path.toLowerCase();
  if (p.endsWith('.html') || p.endsWith('.htm')) return 'text/html; charset=utf-8';
  if (p.endsWith('.css')) return 'text/css; charset=utf-8';
  if (p.endsWith('.js') || p.endsWith('.mjs')) return 'application/javascript; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json; charset=utf-8';
  if (p.endsWith('.svg')) return 'image/svg+xml';
  if (p.endsWith('.md')) return 'text/markdown; charset=utf-8';
  return 'text/plain; charset=utf-8';
}

// ---------------------------------------------------------------------------
// 零依赖 ZIP（STORE 不做压缩，标准 PKZIP 结构，UTF-8 文件名）
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZip(files: ProjectFile[]): Uint8Array {
  const enc = new TextEncoder();
  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(now.getFullYear(), 1980) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  const chunks: Uint8Array[] = [];
  let offset = 0;
  const push = (u: Uint8Array) => {
    chunks.push(u);
    offset += u.length;
  };
  const entries: { name: Uint8Array; size: number; crc: number; offset: number }[] = [];

  for (const f of files) {
    const name = enc.encode(f.path);
    const data = enc.encode(f.content);
    const crc = crc32(data);
    const start = offset;
    const header = new Uint8Array(30 + name.length);
    const dv = new DataView(header.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true); // UTF-8 文件名
    dv.setUint16(8, 0, true); // store
    dv.setUint16(10, dosTime, true);
    dv.setUint16(12, dosDate, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, data.length, true);
    dv.setUint32(22, data.length, true);
    dv.setUint16(26, name.length, true);
    dv.setUint16(28, 0, true);
    header.set(name, 30);
    push(header);
    push(data);
    entries.push({ name, size: data.length, crc, offset: start });
  }

  const cdStart = offset;
  for (const e of entries) {
    const cd = new Uint8Array(46 + e.name.length);
    const dv = new DataView(cd.buffer);
    dv.setUint32(0, 0x02014b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 20, true);
    dv.setUint16(8, 0x0800, true);
    dv.setUint16(10, 0, true);
    dv.setUint16(12, dosTime, true);
    dv.setUint16(14, dosDate, true);
    dv.setUint32(16, e.crc, true);
    dv.setUint32(20, e.size, true);
    dv.setUint32(24, e.size, true);
    dv.setUint16(28, e.name.length, true);
    dv.setUint32(42, e.offset, true);
    cd.set(e.name, 46);
    push(cd);
  }
  const cdSize = offset - cdStart;

  const eocd = new Uint8Array(22);
  const dv = new DataView(eocd.buffer);
  dv.setUint32(0, 0x06054b50, true);
  dv.setUint16(8, entries.length, true);
  dv.setUint16(10, entries.length, true);
  dv.setUint32(12, cdSize, true);
  dv.setUint32(16, cdStart, true);
  push(eocd);

  const out = new Uint8Array(offset);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}
