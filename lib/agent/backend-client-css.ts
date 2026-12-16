import type { BackendRecipe } from './backend-recipe.ts';

/** 生成前端页面样式（深色运维风，无外链资源/字体） */
export function buildBackendCss(): string {
  return `:root {
  --bg: #0b1220;
  --bg2: #111b2e;
  --card: #15213a;
  --card2: #1a2a47;
  --line: #27395c;
  --text: #e6edf7;
  --muted: #93a4c3;
  --accent: #4f8cff;
  --accent2: #35c2a0;
  --red: #ff6b6b;
  --amber: #ffb84d;
  --green: #3ddc97;
  --blue: #5aa7ff;
  --teal: #35c2a0;
  --gray: #8a9bb8;
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  background: radial-gradient(1200px 600px at 10% -10%, #1b2c4f 0%, transparent 60%), linear-gradient(160deg, #0b1220 0%, #0e1729 100%);
  color: var(--text);
  min-height: 100vh;
  font-size: 14px;
}
.app { max-width: 1240px; margin: 0 auto; padding: 22px 20px 48px; }
.top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.brand { display: flex; align-items: center; gap: 12px; }
.brand-icon { width: 42px; height: 42px; border-radius: 12px; background: linear-gradient(135deg, #24407a, #1b2c4f); display: flex; align-items: center; justify-content: center; font-size: 20px; border: 1px solid var(--line); }
.brand h1 { margin: 0; font-size: 19px; letter-spacing: 0.5px; }
.brand p { margin: 3px 0 0; color: var(--muted); font-size: 12px; }
.top-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.badge-mode { font-size: 12px; padding: 5px 10px; border-radius: 999px; border: 1px solid var(--line); background: #16233c; color: var(--muted); }
.badge-mode.live { color: var(--green); border-color: rgba(61, 220, 151, 0.45); background: rgba(61, 220, 151, 0.08); }
.btn { border: 1px solid var(--line); background: var(--card2); color: var(--text); padding: 8px 14px; border-radius: 9px; cursor: pointer; font-size: 13px; transition: all 0.15s ease; }
.btn:hover { border-color: var(--accent); transform: translateY(-1px); }
.btn.primary { background: linear-gradient(135deg, #3f7df5, #2f6ae0); border-color: #3f7df5; color: #fff; font-weight: 600; }
.btn.ghost { background: transparent; }
.btn.sm { padding: 5px 9px; font-size: 12px; border-radius: 7px; }
.btn.danger:hover { border-color: var(--red); color: var(--red); }
.banner { display: none; align-items: center; flex-wrap: wrap; gap: 6px; background: rgba(79, 140, 255, 0.1); border: 1px solid rgba(79, 140, 255, 0.35); color: #cfe0ff; border-radius: 10px; padding: 10px 14px; margin-bottom: 14px; font-size: 12.5px; line-height: 1.6; }
.banner.show { display: flex; }
.banner code { background: #0e1a30; padding: 2px 6px; border-radius: 5px; color: #9cc4ff; font-family: ui-monospace, Consolas, monospace; }
.tabs { display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid var(--line); margin-bottom: 18px; }
.tab { padding: 10px 16px; border: none; background: transparent; color: var(--muted); cursor: pointer; font-size: 14px; border-bottom: 2px solid transparent; margin-bottom: -1px; }
.tab:hover { color: var(--text); }
.tab.active { color: #fff; border-bottom-color: var(--accent); font-weight: 600; }
.kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin-bottom: 18px; }
.kpi { background: linear-gradient(160deg, var(--card), var(--card2)); border: 1px solid var(--line); border-radius: 14px; padding: 16px 18px; }
.kpi .k-label { color: var(--muted); font-size: 12px; }
.kpi .k-value { font-size: 28px; font-weight: 700; margin: 6px 0 2px; letter-spacing: 0.5px; }
.kpi .k-hint { color: var(--muted); font-size: 11.5px; }
.panel { background: linear-gradient(160deg, var(--card), var(--card2)); border: 1px solid var(--line); border-radius: 14px; padding: 16px 18px; margin-bottom: 16px; }
.panel-title { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.panel-title h2 { margin: 0; font-size: 15px; }
.panel-title span { color: var(--muted); font-size: 12px; }
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
@media (max-width: 860px) { .grid-2 { grid-template-columns: 1fr; } }
.dist-row { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.dist-label { width: 52px; font-size: 12px; color: var(--muted); flex: none; }
.dist-track { flex: 1; height: 8px; background: #0d1729; border-radius: 999px; overflow: hidden; }
.dist-fill { height: 100%; border-radius: 999px; }
.dist-num { width: 34px; text-align: right; font-size: 12px; color: var(--muted); }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-weight: 500; color: var(--muted); font-size: 12px; padding: 8px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
td { padding: 10px; border-bottom: 1px solid rgba(39, 57, 92, 0.55); font-size: 13px; vertical-align: middle; }
tr:last-child td { border-bottom: none; }
.tbl-wrap { overflow-x: auto; }
.mono { font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: #b8cdf0; }
.pill { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; border: 1px solid transparent; white-space: nowrap; }
.pill.green { color: var(--green); background: rgba(61, 220, 151, 0.1); border-color: rgba(61, 220, 151, 0.3); }
.pill.red { color: var(--red); background: rgba(255, 107, 107, 0.1); border-color: rgba(255, 107, 107, 0.32); }
.pill.amber { color: var(--amber); background: rgba(255, 184, 77, 0.1); border-color: rgba(255, 184, 77, 0.32); }
.pill.blue { color: var(--blue); background: rgba(90, 167, 255, 0.1); border-color: rgba(90, 167, 255, 0.32); }
.pill.teal { color: var(--teal); background: rgba(53, 194, 160, 0.1); border-color: rgba(53, 194, 160, 0.32); }
.pill.gray { color: var(--gray); background: rgba(138, 155, 184, 0.1); border-color: rgba(138, 155, 184, 0.3); }
.lvl-0 { color: var(--red); background: rgba(255, 107, 107, 0.12); border-color: rgba(255, 107, 107, 0.36); }
.lvl-1 { color: #ff8f5a; background: rgba(255, 143, 90, 0.12); border-color: rgba(255, 143, 90, 0.36); }
.lvl-2 { color: var(--amber); background: rgba(255, 184, 77, 0.12); border-color: rgba(255, 184, 77, 0.36); }
.lvl-3 { color: var(--green); background: rgba(61, 220, 151, 0.12); border-color: rgba(61, 220, 151, 0.36); }
.bar-wrap { display: flex; align-items: center; gap: 8px; min-width: 110px; }
.bar { flex: 1; height: 7px; background: #0d1729; border-radius: 999px; overflow: hidden; }
.bar > i { display: block; height: 100%; border-radius: 999px; background: var(--green); }
.bar.warm > i { background: var(--amber); }
.bar.hot > i { background: var(--red); }
.bar-num { width: 34px; font-size: 12px; color: var(--muted); text-align: right; }
.actions { display: flex; gap: 6px; flex-wrap: wrap; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
.chip { padding: 5px 12px; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: var(--muted); cursor: pointer; font-size: 12px; }
.chip.active { color: #fff; border-color: var(--accent); background: rgba(79, 140, 255, 0.14); }
.risk-card { border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; margin-bottom: 10px; background: #121d33; }
.risk-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 6px; }
.risk-title { font-weight: 600; font-size: 14px; }
.risk-meta { color: var(--muted); font-size: 12px; margin-bottom: 6px; }
.risk-detail { color: #c7d5ec; font-size: 13px; line-height: 1.65; margin-bottom: 6px; }
.risk-sug { color: var(--muted); font-size: 12.5px; line-height: 1.6; margin-bottom: 10px; }
.empty { color: var(--muted); text-align: center; padding: 26px 0; font-size: 13px; }
.modal-mask { position: fixed; inset: 0; background: rgba(4, 8, 16, 0.72); display: flex; align-items: center; justify-content: center; z-index: 50; padding: 16px; }
.modal { width: 100%; max-width: 460px; max-height: 88vh; overflow-y: auto; background: linear-gradient(160deg, #17243f, #131d33); border: 1px solid var(--line); border-radius: 14px; padding: 20px 20px 16px; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5); }
.modal h3 { margin: 0 0 14px; font-size: 16px; }
.field { margin-bottom: 12px; }
.field label { display: block; color: var(--muted); font-size: 12px; margin-bottom: 5px; }
.field input, .field select { width: 100%; background: #0e1729; border: 1px solid var(--line); color: var(--text); padding: 9px 11px; border-radius: 8px; font-size: 13px; outline: none; }
.field input:focus, .field select:focus { border-color: var(--accent); }
.modal-foot { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
.toast-root { position: fixed; right: 18px; bottom: 18px; display: flex; flex-direction: column; gap: 8px; z-index: 80; }
.toast { background: #1c2c49; border: 1px solid var(--line); color: var(--text); padding: 10px 14px; border-radius: 10px; font-size: 13px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4); max-width: 320px; }
.toast.ok { border-color: rgba(61, 220, 151, 0.5); }
.toast.err { border-color: rgba(255, 107, 107, 0.55); color: #ffc9c9; }
`;
}

/** 生成自包含 HTML 外壳（inline style + script，供预览；导出时由 splitProject 拆成多文件） */
export function buildBackendHtml(recipe: BackendRecipe, css: string, js: string): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${recipe.appTitle}</title>
<!--MA_GUARD-->
<style>
${css}
</style>
</head>
<body>
<div class="app">
  <div class="top">
    <div class="brand">
      <div class="brand-icon">${recipe.itemIcon}</div>
      <div>
        <h1>${recipe.appTitle}</h1>
        <p>${recipe.tagline}</p>
      </div>
    </div>
    <div class="top-actions">
      <span id="modeBadge" class="badge-mode">检测运行模式…</span>
      <button type="button" class="btn" data-act="new-item">+ 新增${recipe.itemLabel}</button>
      <button type="button" class="btn primary" data-act="new-task">发起${recipe.taskLabel}</button>
    </div>
  </div>
  <div id="banner" class="banner"></div>
  <div id="tabs" class="tabs"></div>
  <div id="view"></div>
</div>
<div id="modalRoot"></div>
<div id="toastRoot" class="toast-root"></div>
<script>
${js}
</script>
</body>
</html>
`;
}
