export interface ShellOptions {
  title: string;
  theme: string;
  storageKey: string;
  body: string;
  script: string;
  css?: string;
}

export function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// 把值安全嵌入 <script>：转义 < > & 与行分隔符，避免数据里出现 </script> 提前闭合标签
export function embedJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

// 统一外壳：内联 CSS（零外链）+ localStorage 助手 + 错误钩子占位
export function htmlShell(o: ShellOptions): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(o.title)}</title>
<style>
:root{--brand:${o.theme};--bg:#f6f7fb;--card:#fff;--line:#e4e7ef;--text:#141824;--muted:#6b7280;--radius:12px}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{font-family:system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;background:var(--bg);color:var(--text);font-size:15px;line-height:1.55;-webkit-font-smoothing:antialiased}
.wrap{max-width:840px;margin:0 auto;padding:20px 16px 40px}
h1{font-size:20px;margin:0 0 4px}
h2{font-size:15px;margin:0 0 10px}
.sub{color:var(--muted);font-size:13px;margin:0 0 16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:14px}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
input,textarea,select,button{font:inherit;color:inherit}
input[type=text],input[type=tel],input[type=search],textarea,select{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:9px;background:#fbfcfe;outline:none}
input:focus,textarea:focus,select:focus{border-color:var(--brand);box-shadow:0 0 0 3px rgba(74,104,240,.14)}
button{cursor:pointer;border:1px solid transparent;border-radius:9px;padding:9px 14px;background:var(--brand);color:#fff;font-weight:600}
button:active{transform:translateY(1px)}
button.ghost{background:#fff;border-color:var(--line);color:var(--text);font-weight:500}
button.ghost.on{background:var(--brand);border-color:var(--brand);color:#fff}
button.danger{background:#fff;border-color:#f0c6c6;color:#c0392b;font-weight:500}
.muted{color:var(--muted);font-size:13px}
.empty{color:var(--muted);text-align:center;padding:24px 8px;font-size:14px}
@media(max-width:520px){.wrap{padding:14px 12px 32px}}
${o.css ?? ''}
</style>
</head>
<body>
<div class="wrap">
${o.body}
</div>
<script>
(function(){
var STORE_KEY = ${JSON.stringify(o.storageKey)};
// 命名带 ma 前缀：避免被模板脚本里的同名 function 覆盖（曾因 kanban 定义 save() 造成无限递归）
function maLoad(def){
  try{ var raw = localStorage.getItem(STORE_KEY); return raw ? JSON.parse(raw) : def; }
  catch(e){ return def; }
}
function maSave(v){
  try{ localStorage.setItem(STORE_KEY, JSON.stringify(v)); }catch(e){}
}
window.MA = { load: maLoad, save: maSave };
${o.script}
})();
</script>
<!--MA_GUARD-->
</body>
</html>`;
}
