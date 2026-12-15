import { htmlShell, embedJson } from './shell.ts';
import type { Intent } from '../agent/intent.ts';
import { hasCap } from '../agent/spec.ts';

/** 场景化的首屏引导（只在用户确认了场景且没传附件种子时使用，基线无场景输入保持原样） */
const SCENE_SEED: Record<string, string[]> = {
  '学习计划打卡': ['背 30 个英语单词', '复习数学第三章错题', '完成在线课程第 2 节'],
  '团队任务跟进': ['同步本周迭代进度', '确认接口联调负责人', '整理待评审的需求列表'],
  '购物采购清单': ['牛奶 × 2', '鸡蛋 × 1 盒', '抽纸 × 3 包'],
  '个人每日待办': ['整理今天的三件要事', '回复未读消息', '睡前复盘 5 分钟'],
};

export function todoTemplate(intent: Intent, storageKey: string, seed: string[] = []): string {
  const duePriority = hasCap(intent, 'duePriority');
  const tagFilter = hasCap(intent, 'tagFilter');
  const search = hasCap(intent, 'search');
  const dueSort = hasCap(intent, 'dueSort');
  const exportTxt = hasCap(intent, 'exportTxt');
  const batch = hasCap(intent, 'batch');
  const scene = intent.scene ?? '';
  const sceneSeed = scene && SCENE_SEED[scene] ? SCENE_SEED[scene] : [];
  const placeholder = scene ? `在「${scene}」里要做什么？回车或点「添加」` : '要做什么？回车或点「添加」';
  const sub = scene
    ? `场景：${scene} · 内容自动保存在当前浏览器，刷新不丢${duePriority ? '；可设置截止日期与优先级' : ''}`
    : '内容自动保存在当前浏览器，刷新不丢；支持回车快捷添加';

  const addExtra = [
    duePriority
      ? `<input id="due" type="date" title="截止日期" />
    <select id="prio" title="优先级">
      <option value="mid">中优先级</option>
      <option value="high">高优先级</option>
      <option value="low">低优先级</option>
    </select>`
      : '',
    tagFilter ? `<input id="tag" type="text" maxlength="16" placeholder="标签（可选，如 学习/工作）" />` : '',
  ]
    .filter(Boolean)
    .join('\n    ');
  const addRow = addExtra
    ? `<div class="row" id="addExtra" style="margin-top:8px">
    ${addExtra}
  </div>`
    : '';

  const toolBar = [
    search ? `<input id="search" type="text" placeholder="搜索关键词…" style="max-width:220px" />` : '',
    dueSort
      ? `<select id="sort" title="排序方式">
      <option value="new">默认顺序</option>
      <option value="due">按截止日期排序</option>
    </select>`
      : '',
    exportTxt ? `<button class="ghost" id="exportBtn" type="button">导出文本</button>` : '',
  ]
    .filter(Boolean)
    .join('\n    ');
  const tagChips = tagFilter ? `<div class="row" id="tags" style="margin-top:8px"></div>` : '';
  const batchBar = batch
    ? `<div class="row" id="batchBar" style="margin-top:8px">
    <label class="muted"><input type="checkbox" id="pickAll" /> 全选</label>
    <button class="ghost" id="batchDone" type="button">批量完成</button>
    <button class="ghost" id="batchDel" type="button">批量删除</button>
    <span class="muted" id="pickCount"></span>
  </div>`
    : '';
  const exportPanel = exportTxt
    ? `<div class="card" id="exportPanel" style="display:none">
    <div class="row"><strong>文本导出</strong><button class="ghost" id="copyBtn" type="button">复制文本</button><button class="ghost" id="closeExport" type="button">关闭</button></div>
    <textarea id="exportArea" rows="8" readonly style="margin-top:8px;width:100%"></textarea>
  </div>`
    : '';

  const body = `
<h1>${intent.title}</h1>
<p class="sub">${sub}</p>
<div class="card">
  <div class="row">
    <input id="txt" type="text" maxlength="120" placeholder="${placeholder}" />
    <button id="add">添加</button>
  </div>
  ${addRow}
  <div class="row" id="filters" style="margin-top:12px">
    <button class="ghost on" data-f="all">全部</button>
    <button class="ghost" data-f="active">未完成</button>
    <button class="ghost" data-f="done">已完成</button>
    <span class="muted" id="count" style="margin-left:auto"></span>
  </div>
  ${tagChips}
  ${toolBar ? `<div class="row" id="tools" style="margin-top:8px">${toolBar}</div>` : ''}
  ${batchBar}
  <ul id="list"></ul>
  <div class="row" style="margin-top:10px">
    <button class="danger" id="clear">清空已完成</button>
  </div>
</div>
${exportPanel}`;

  const css = `
#list{list-style:none;padding:0;margin:12px 0 0}
#list li{display:flex;align-items:flex-start;gap:10px;padding:10px 4px;border-bottom:1px solid var(--line);flex-wrap:wrap}
#list li:last-child{border-bottom:none}
#list .txt{flex:1;word-break:break-word;min-width:120px}
#list li.done .txt{color:var(--muted);text-decoration:line-through}
#list input[type=checkbox]{width:18px;height:18px;margin-top:2px;accent-color:var(--brand);cursor:pointer;flex:none}
#list button{border:none;background:transparent;color:#c0392b;padding:2px 6px;font-weight:500}
.badge{display:inline-block;font-size:12px;line-height:18px;padding:0 8px;border-radius:999px;margin-left:6px;vertical-align:middle}
.badge.p-high{background:#fdecea;color:#c0392b}
.badge.p-mid{background:#fff4e5;color:#b26a00}
.badge.p-low{background:#e8f5e9;color:#2e7d32}
.badge.due{background:#eef2ff;color:#3b4fd8}
.badge.overdue{background:#c0392b;color:#fff}
.badge.tag{background:#f0f1f5;color:#4b5563}
#tags button,#tools select,#addExtra select,#addExtra input{font-size:13px}
#exportArea{font-family:inherit;border:1px solid var(--line);border-radius:8px;padding:8px;background:#fafbfc}
`;

  const flags = embedJson({
    duePriority,
    tagFilter,
    search,
    dueSort,
    exportTxt,
    batch,
  });
  const seedSource = seed.length ? seed : sceneSeed;

  const script = `
var CFG = ${flags};
var SEED = ${embedJson(seedSource)};
var items = MA.load(SEED.map(function(t, i){
  return { id: 'seed' + i, text: t, done: false, createdAt: 0, due: '', priority: 'mid', tag: '' };
}));
var filter = 'all';
var tag = '';
var keyword = '';
var picked = {};
var txtEl = document.getElementById('txt');
var listEl = document.getElementById('list');
var countEl = document.getElementById('count');

function norm(it){
  return {
    id: it.id,
    text: it.text,
    done: !!it.done,
    createdAt: it.createdAt || 0,
    due: it.due || '',
    priority: it.priority || 'mid',
    tag: it.tag || ''
  };
}
items = (Array.isArray(items) ? items : []).map(norm);

function persist(){ MA.save(items); }

function escapeText(s){
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

function todayStr(){
  var d = new Date();
  var m = String(d.getMonth() + 1); if (m.length < 2) m = '0' + m;
  var day = String(d.getDate()); if (day.length < 2) day = '0' + day;
  return d.getFullYear() + '-' + m + '-' + day;
}

function visible(){
  var view = items.filter(function(it){
    if (filter === 'active' && it.done) return false;
    if (filter === 'done' && !it.done) return false;
    if (CFG.tagFilter && tag && (it.tag || '') !== tag) return false;
    if (CFG.search && keyword){
      var hay = (it.text + ' ' + (it.tag || '')).toLowerCase();
      if (hay.indexOf(keyword.toLowerCase()) < 0) return false;
    }
    return true;
  });
  if (CFG.dueSort && sortMode === 'due'){
    view = view.slice().sort(function(a, b){
      if (!a.due && !b.due) return 0;
      if (!a.due) return 1;
      if (!b.due) return -1;
      return a.due < b.due ? -1 : a.due > b.due ? 1 : 0;
    });
  }
  return view;
}

var sortMode = 'new';
var PRIO_LABEL = { high: '高', mid: '中', low: '低' };

function renderTags(){
  if (!CFG.tagFilter) return;
  var box = document.getElementById('tags');
  if (!box) return;
  var list = [];
  items.forEach(function(it){
    if (it.tag && list.indexOf(it.tag) < 0) list.push(it.tag);
  });
  box.innerHTML = ['<button class="ghost' + (tag === '' ? ' on' : '') + '" data-tag="">全部标签</button>']
    .concat(list.map(function(t){
      return '<button class="ghost' + (tag === t ? ' on' : '') + '" data-tag="' + escapeText(t) + '">#' + escapeText(t) + '</button>';
    })).join('');
}

function render(){
  var view = visible();
  if (!view.length){
    listEl.innerHTML = '<div class="empty">还没有内容，先添加一条试试</div>';
  } else {
    var today = todayStr();
    listEl.innerHTML = view.map(function(it){
      var badges = '';
      if (CFG.duePriority){
        badges += '<span class="badge p-' + (it.priority || 'mid') + '">' + (PRIO_LABEL[it.priority || 'mid'] || '中') + '优先级</span>';
        if (it.due){
          var od = it.due < today && !it.done;
          badges += '<span class="badge ' + (od ? 'overdue' : 'due') + '">' + (od ? '已逾期 ' : '截止 ') + escapeText(it.due) + '</span>';
        }
      }
      if (CFG.tagFilter && it.tag) badges += '<span class="badge tag">#' + escapeText(it.tag) + '</span>';
      var pick = CFG.batch
        ? '<input type="checkbox" data-act="pick"' + (picked[it.id] ? ' checked' : '') + ' title="批量选择" />'
        : '';
      return '<li class="' + (it.done ? 'done' : '') + '" data-id="' + it.id + '">' +
        pick +
        '<input type="checkbox" data-act="toggle"' + (it.done ? ' checked' : '') + ' />' +
        '<span class="txt">' + escapeText(it.text) + badges + '</span>' +
        '<button data-act="del">删除</button></li>';
    }).join('');
  }
  var left = items.filter(function(it){ return !it.done; }).length;
  countEl.textContent = '共 ' + items.length + ' 条 · 未完成 ' + left;
  renderTags();
  if (CFG.batch) updatePick();
}

function updatePick(){
  var n = Object.keys(picked).filter(function(k){ return picked[k]; }).length;
  var el = document.getElementById('pickCount');
  if (el) el.textContent = n ? ('已选 ' + n + ' 条') : '';
}

function addItem(){
  var v = txtEl.value.trim();
  if (!v) return;
  var dueEl = document.getElementById('due');
  var prioEl = document.getElementById('prio');
  var tagEl = document.getElementById('tag');
  items.unshift({
    id: 'i' + Date.now(),
    text: v,
    done: false,
    createdAt: Date.now(),
    due: CFG.duePriority && dueEl ? dueEl.value : '',
    priority: CFG.duePriority && prioEl ? prioEl.value : 'mid',
    tag: CFG.tagFilter && tagEl ? tagEl.value.trim().replace(/^#/, '') : ''
  });
  txtEl.value = '';
  if (dueEl) dueEl.value = '';
  if (tagEl) tagEl.value = '';
  if (prioEl) prioEl.value = 'mid';
  persist(); render();
}

document.getElementById('add').addEventListener('click', addItem);
txtEl.addEventListener('keydown', function(e){ if (e.key === 'Enter') addItem(); });

document.getElementById('filters').addEventListener('click', function(e){
  var b = e.target.closest('button[data-f]');
  if (!b) return;
  filter = b.getAttribute('data-f');
  Array.prototype.forEach.call(this.querySelectorAll('button'), function(x){ x.classList.remove('on'); });
  b.classList.add('on');
  render();
});

listEl.addEventListener('click', function(e){
  var li = e.target.closest('li[data-id]');
  if (!li) return;
  var id = li.getAttribute('data-id');
  var act = e.target.getAttribute('data-act');
  if (act === 'toggle'){
    items = items.map(function(it){ return it.id === id ? Object.assign({}, it, { done: !it.done }) : it; });
    persist(); render();
  }
  if (act === 'pick'){
    picked[id] = !picked[id];
    updatePick();
  }
  if (act === 'del'){
    items = items.filter(function(it){ return it.id !== id; });
    delete picked[id];
    persist(); render();
  }
});

document.getElementById('clear').addEventListener('click', function(){
  items = items.filter(function(it){ return !it.done; });
  persist(); render();
});

if (CFG.tagFilter){
  var tagsEl = document.getElementById('tags');
  tagsEl.addEventListener('click', function(e){
    var b = e.target.closest('button[data-tag]');
    if (!b) return;
    tag = b.getAttribute('data-tag') || '';
    render();
  });
}

if (CFG.search){
  var searchEl = document.getElementById('search');
  searchEl.addEventListener('input', function(){ keyword = searchEl.value.trim(); render(); });
}

if (CFG.dueSort){
  var sortEl = document.getElementById('sort');
  sortEl.addEventListener('change', function(){ sortMode = sortEl.value; render(); });
}

if (CFG.batch){
  document.getElementById('pickAll').addEventListener('change', function(){
    var on = this.checked;
    picked = {};
    if (on) items.forEach(function(it){ picked[it.id] = true; });
    render();
  });
  document.getElementById('batchDone').addEventListener('click', function(){
    items = items.map(function(it){ return picked[it.id] ? Object.assign({}, it, { done: true }) : it; });
    picked = {};
    persist(); render();
  });
  document.getElementById('batchDel').addEventListener('click', function(){
    items = items.filter(function(it){ return !picked[it.id]; });
    picked = {};
    persist(); render();
  });
}

if (CFG.exportTxt){
  var panel = document.getElementById('exportPanel');
  var area = document.getElementById('exportArea');
  function exportText(){
    return items.map(function(it){
      var flags = (it.done ? '[x]' : '[ ]');
      var extra = '';
      if (CFG.duePriority){
        extra += ' [' + (PRIO_LABEL[it.priority || 'mid'] || '中') + ']';
        if (it.due) extra += ' 截止:' + it.due;
      }
      if (CFG.tagFilter && it.tag) extra += ' #' + it.tag;
      return flags + ' ' + it.text + extra;
    }).join('\\n');
  }
  document.getElementById('exportBtn').addEventListener('click', function(){
    area.value = exportText();
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    if (panel.style.display === 'block'){ area.focus(); area.select(); }
  });
  document.getElementById('closeExport').addEventListener('click', function(){ panel.style.display = 'none'; });
  document.getElementById('copyBtn').addEventListener('click', function(){
    area.focus(); area.select();
    try { document.execCommand('copy'); } catch (e) {}
  });
}

render();
`;

  return htmlShell({ title: intent.title, theme: intent.theme, storageKey, body, script, css });
}
