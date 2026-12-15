import { htmlShell, embedJson } from './shell.ts';
import type { Intent } from '../agent/intent.ts';
import { hasCap } from '../agent/spec.ts';

const NOTE_SCENES: Record<string, { sub: string; titleHint: string; welcome: string }> = {
  '会议纪要': {
    sub: '左侧列表 + 右侧编辑，输入后自动保存（防抖 500ms）；适合记录会议结论与待办',
    titleHint: '笔记标题（如：周会纪要）',
    welcome: '会议主题：\n时间：\n参会人：\n结论：\n待办：',
  },
  '读书笔记': {
    sub: '左侧列表 + 右侧编辑，输入后自动保存（防抖 500ms）；适合摘录与读后感',
    titleHint: '笔记标题（如：《原则》第 2 章）',
    welcome: '书名 / 章节：\n核心观点：\n我的思考：\n可行动项：',
  },
  '灵感随笔': {
    sub: '左侧列表 + 右侧编辑，输入后自动保存（防抖 500ms）；随手记下灵感',
    titleHint: '笔记标题（如：一个产品点子）',
    welcome: '灵感：\n触发场景：\n可以怎么用：',
  },
  '每日日记': {
    sub: '左侧列表 + 右侧编辑，输入后自动保存（防抖 500ms）；记录今天',
    titleHint: '笔记标题（如：12 月 14 日）',
    welcome: '今天发生的事：\n感受：\n明天想做的事：',
  },
};

export function notesTemplate(intent: Intent, storageKey: string, seed: string[] = []): string {
  const tagFilter = hasCap(intent, 'tagFilter');
  const fullSearch = hasCap(intent, 'fullSearch');
  const pin = hasCap(intent, 'pin');
  const exportTxt = hasCap(intent, 'exportTxt');
  const sceneCfg = intent.scene && NOTE_SCENES[intent.scene] ? NOTE_SCENES[intent.scene] : null;
  const sub = sceneCfg ? sceneCfg.sub : '左侧列表 + 右侧编辑，输入后自动保存（防抖 500ms）';
  const titleHint = sceneCfg ? sceneCfg.titleHint : '笔记标题';
  const welcome = sceneCfg
    ? sceneCfg.welcome
    : '这是你的第一篇笔记，直接修改内容，500ms 后自动保存。';

  const tagEditorInput = tagFilter
    ? `<input id="tagInput" type="text" maxlength="16" placeholder="标签（可选，如 会议/灵感）" />`
    : '';
  const tagChips = tagFilter ? `<div class="row" id="tagbar" style="margin-top:8px"></div>` : '';
  const exportBtn = exportTxt ? `<button class="ghost" id="exportBtn" type="button">导出文本</button>` : '';
  const pinBtn = pin ? `<button class="ghost" id="pinBtn" type="button">置顶</button>` : '';
  const exportPanel = exportTxt
    ? `<div class="card" id="exportPanel" style="display:none;margin-top:12px">
  <div class="row"><strong>文本导出</strong><button class="ghost" id="copyBtn" type="button">复制文本</button><button class="ghost" id="closeExport" type="button">关闭</button></div>
  <textarea id="exportArea" rows="8" readonly style="margin-top:8px;width:100%"></textarea>
</div>`
    : '';

  const body = `
<h1>${intent.title}</h1>
<p class="sub">${sub}</p>
<div class="cols">
  <div class="card">
    <input id="q" type="search" placeholder="${fullSearch ? '全文搜索标题/正文/标签' : '搜索标题或内容'}" />
    ${tagChips}
    <div class="row" style="margin-top:10px">
      <button id="new">新建笔记</button>
      <span class="muted" id="cnt" style="margin-left:auto"></span>
    </div>
    <ul id="list"></ul>
  </div>
  <div class="card">
    <input id="title" type="text" maxlength="60" placeholder="${titleHint}" />
    ${tagEditorInput}
    <textarea id="body" rows="10" placeholder="在这里写点什么…"></textarea>
    <div class="row" style="margin-top:10px">
      <span class="muted" id="status">—</span>
      ${exportBtn}
      ${pinBtn}
      <button class="danger" id="del" style="margin-left:auto">删除这篇</button>
    </div>
  </div>
</div>
${exportPanel}`;

  const css = `
.cols{display:grid;grid-template-columns:260px 1fr;gap:12px;align-items:start}
#list{list-style:none;padding:0;margin:10px 0 0;max-height:420px;overflow:auto}
#list li{padding:9px 8px;border-radius:9px;cursor:pointer;border:1px solid transparent}
#list li:hover{background:#f4f6fc}
#list li.on{background:#eef2ff;border-color:#cdd8ff}
#list .t{font-size:14px;font-weight:600;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#list .d{font-size:12px;color:var(--muted);display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#list .tag{font-size:11px;color:#3b4fd8;background:#eef2ff;border-radius:999px;padding:0 6px;margin-left:4px}
#list .pin{font-size:11px;color:#b26a00;background:#fff4e5;border-radius:999px;padding:0 6px;margin-right:4px}
#body{width:100%;margin-top:10px;resize:vertical}
#tagInput{width:100%;margin-top:10px}
#del.confirming{background:#fdecec;border-color:#e07474}
#tagbar button{font-size:12px;padding:3px 10px}
#exportArea{font-family:inherit;border:1px solid var(--line);border-radius:8px;padding:8px;background:#fafbfc}
@media(max-width:640px){.cols{grid-template-columns:1fr}}
`;

  const script = `
var CFG = ${embedJson({ tagFilter, fullSearch, pin, exportTxt })};
var SEED = ${embedJson(seed)};
var WELCOME = ${embedJson(welcome)};
var notes = MA.load(SEED.map(function(t, i){
  return { id: 'seed' + i, title: t.slice(0, 24), body: t, updatedAt: 0, tag: '', pinned: false };
}));
notes = (Array.isArray(notes) ? notes : []).map(function(n){
  return {
    id: n.id,
    title: n.title || '',
    body: n.body || '',
    updatedAt: n.updatedAt || 0,
    tag: n.tag || '',
    pinned: !!n.pinned
  };
});
var currentId = notes.length ? notes[0].id : null;
var activeTag = '';
var listEl = document.getElementById('list');
var qEl = document.getElementById('q');
var tEl = document.getElementById('title');
var bEl = document.getElementById('body');
var stEl = document.getElementById('status');
var delBtn = document.getElementById('del');
var tagInput = document.getElementById('tagInput');
var pinBtn = document.getElementById('pinBtn');
var timer = null;
var delTimer = null;

function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

function find(id){ for (var i=0;i<notes.length;i++){ if (notes[i].id === id) return notes[i]; } return null; }

function stamp(ts){
  var d = new Date(ts);
  function p(n){ return (n < 10 ? '0' : '') + n; }
  return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

function snippet(text, q){
  if (!q || !text) return '';
  var low = text.toLowerCase();
  var at = low.indexOf(q);
  if (at < 0) return '';
  var start = Math.max(0, at - 12);
  return (start > 0 ? '…' : '') + text.slice(start, start + 36).replace(/\\n/g, ' ') + '…';
}

function renderTagbar(){
  if (!CFG.tagFilter) return;
  var box = document.getElementById('tagbar');
  if (!box) return;
  var tags = [];
  notes.forEach(function(n){ if (n.tag && tags.indexOf(n.tag) < 0) tags.push(n.tag); });
  box.innerHTML = ['<button class="ghost' + (activeTag === '' ? ' on' : '') + '" data-tag="">全部</button>']
    .concat(tags.map(function(t){
      return '<button class="ghost' + (activeTag === t ? ' on' : '') + '" data-tag="' + esc(t) + '">#' + esc(t) + '</button>';
    })).join('');
}

function renderList(){
  var q = qEl.value.trim().toLowerCase();
  var view = notes.filter(function(n){
    if (CFG.tagFilter && activeTag && n.tag !== activeTag) return false;
    if (!q) return true;
    var hay = n.title + ' ' + n.body + (CFG.fullSearch ? ' ' + n.tag : '');
    return hay.toLowerCase().indexOf(q) >= 0;
  });
  if (CFG.pin){
    view = view.slice().sort(function(a, b){
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
      return 0;
    });
  }
  listEl.innerHTML = view.length ? view.map(function(n){
    var snip = CFG.fullSearch ? snippet(n.title + ' ' + n.body, q) : '';
    return '<li data-id="' + n.id + '" class="' + (n.id === currentId ? 'on' : '') + '">' +
      '<span class="t">' + (CFG.pin && n.pinned ? '<span class="pin">置顶</span>' : '') + esc(n.title || '(无标题)') + '</span>' +
      '<span class="d">' + stamp(n.updatedAt) + (CFG.tagFilter && n.tag ? '<span class="tag">#' + esc(n.tag) + '</span>' : '') + '</span>' +
      (snip ? '<span class="d">' + esc(snip) + '</span>' : '') + '</li>';
  }).join('') : '<div class="empty">没有匹配的笔记</div>';
  document.getElementById('cnt').textContent = '共 ' + notes.length + ' 篇';
  renderTagbar();
}

function renderEditor(){
  var n = find(currentId);
  if (!n){ tEl.value = ''; bEl.value = ''; stEl.textContent = '还没有笔记，点「新建笔记」'; if (tagInput) tagInput.value = ''; return; }
  tEl.value = n.title;
  bEl.value = n.body;
  if (tagInput) tagInput.value = n.tag || '';
  if (pinBtn) pinBtn.textContent = n.pinned ? '取消置顶' : '置顶';
  stEl.textContent = '最后保存 ' + stamp(n.updatedAt);
}

function resetDel(){
  if (delTimer){ clearTimeout(delTimer); delTimer = null; }
  delBtn.textContent = '删除这篇';
  delBtn.classList.remove('confirming');
}

function select(id){
  resetDel();
  currentId = id;
  renderList();
  renderEditor();
}

document.getElementById('new').addEventListener('click', function(){
  var n = { id: 'n' + Date.now(), title: '未命名笔记', body: '', updatedAt: Date.now(), tag: '', pinned: false };
  notes.unshift(n);
  MA.save(notes);
  select(n.id);
  tEl.focus();
  tEl.select();
});

function scheduleSave(){
  stEl.textContent = '输入中…';
  clearTimeout(timer);
  timer = setTimeout(function(){
    var n = find(currentId);
    if (!n) return;
    n.title = tEl.value.trim();
    n.body = bEl.value;
    if (tagInput) n.tag = tagInput.value.trim().replace(/^#/, '');
    n.updatedAt = Date.now();
    MA.save(notes);
    stEl.textContent = '已保存 ' + stamp(n.updatedAt);
    renderList();
  }, 500);
}

tEl.addEventListener('input', scheduleSave);
bEl.addEventListener('input', scheduleSave);
if (tagInput) tagInput.addEventListener('input', scheduleSave);

qEl.addEventListener('input', renderList);

listEl.addEventListener('click', function(e){
  var li = e.target.closest('li[data-id]');
  if (li) select(li.getAttribute('data-id'));
});

if (CFG.tagFilter){
  var tagbar = document.getElementById('tagbar');
  tagbar.addEventListener('click', function(e){
    var b = e.target.closest('button[data-tag]');
    if (!b) return;
    activeTag = b.getAttribute('data-tag') || '';
    renderList();
  });
}

if (pinBtn){
  pinBtn.addEventListener('click', function(){
    var n = find(currentId);
    if (!n) return;
    n.pinned = !n.pinned;
    n.updatedAt = Date.now();
    MA.save(notes);
    renderEditor();
    renderList();
  });
}

if (CFG.exportTxt){
  var exBtn = document.getElementById('exportBtn');
  var exPanel = document.getElementById('exportPanel');
  var exArea = document.getElementById('exportArea');
  exBtn.addEventListener('click', function(){
    exArea.value = notes.map(function(n){
      var head = (n.pinned ? '[置顶] ' : '') + (n.title || '(无标题)') + (CFG.tagFilter && n.tag ? ' #' + n.tag : '');
      return head + '\\n' + n.body + '\\n';
    }).join('\\n----------\\n');
    exPanel.style.display = exPanel.style.display === 'none' ? 'block' : 'none';
    if (exPanel.style.display === 'block'){ exArea.focus(); exArea.select(); }
  });
  document.getElementById('closeExport').addEventListener('click', function(){ exPanel.style.display = 'none'; });
  document.getElementById('copyBtn').addEventListener('click', function(){
    exArea.focus(); exArea.select();
    try { document.execCommand('copy'); } catch (e) {}
  });
}

delBtn.addEventListener('click', function(){
  var n = find(currentId);
  if (!n) return;
  // 预览运行在 sandbox iframe 中，confirm() 会被拦截，改用按钮二次确认
  if (!delBtn.classList.contains('confirming')){
    delBtn.classList.add('confirming');
    delBtn.textContent = '再点一次确认删除';
    delTimer = setTimeout(resetDel, 3000);
    return;
  }
  resetDel();
  notes = notes.filter(function(x){ return x.id !== n.id; });
  MA.save(notes);
  select(notes.length ? notes[0].id : null);
  renderList();
});

if (!notes.length){
  var firstTitle = '欢迎使用笔记';
  if (WELCOME && WELCOME !== '这是你的第一篇笔记，直接修改内容，500ms 后自动保存。'){
    firstTitle = '新建笔记';
  }
  notes = [{ id: 'n' + Date.now(), title: firstTitle, body: WELCOME, updatedAt: Date.now(), tag: '', pinned: false }];
  currentId = notes[0].id;
  MA.save(notes);
}

renderList();
renderEditor();
`;

  return htmlShell({ title: intent.title, theme: intent.theme, storageKey, body, script, css });
}
