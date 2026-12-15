import { htmlShell, embedJson } from './shell.ts';
import type { Intent } from '../agent/intent.ts';
import { hasCap } from '../agent/spec.ts';

const COLUMNS: Array<{ key: string; label: string }> = [
  { key: 'todo', label: '待处理' },
  { key: 'doing', label: '进行中' },
  { key: 'done', label: '已完成' },
];

const KANBAN_SCENES: Record<string, { sub: string; seed: string[] }> = {
  '研发迭代排期': {
    sub: '按迭代排期推进需求；拖拽或点左右按钮换列，列内计数实时更新',
    seed: ['接口联调：用户中心', '修复登录页样式问题', '输出 v1.2 发布清单'],
  },
  '内容发布排期': {
    sub: '按发布节奏推进内容；拖拽或点左右按钮换列，列内计数实时更新',
    seed: ['撰写下周推文初稿', '设计封面图', '排期发布与复盘'],
  },
  '个人项目规划': {
    sub: '把个人项目拆成阶段推进；拖拽或点左右按钮换列，列内计数实时更新',
    seed: ['确定项目范围', '搭建最小可用版本', '整理演示材料'],
  },
  '招聘流程跟进': {
    sub: '跟进候选人流程；拖拽或点左右按钮换列，列内计数实时更新',
    seed: ['筛选简历 5 份', '安排一面面试', '发放录用沟通'],
  },
};

export function kanbanTemplate(intent: Intent, storageKey: string, seed: string[] = []): string {
  const priorityOwner = hasCap(intent, 'priorityOwner');
  const search = hasCap(intent, 'search');
  const sortInCol = hasCap(intent, 'sortInCol');
  const exportTxt = hasCap(intent, 'exportTxt');
  const ownerFilter = hasCap(intent, 'ownerFilter');
  const sceneCfg = intent.scene && KANBAN_SCENES[intent.scene] ? KANBAN_SCENES[intent.scene] : null;
  const sub = sceneCfg ? sceneCfg.sub : '桌面端可直接拖拽换列；手机端用卡片上的 ← → 按钮换列，列内计数实时更新';
  const seedItems = seed.length ? seed : sceneCfg ? sceneCfg.seed : [];

  const cols = COLUMNS.map((c) => {
    const extra = priorityOwner
      ? `<div class="row" style="margin-top:6px">
          <select data-prio-add="${c.key}" title="新卡片优先级">
            <option value="mid">中</option>
            <option value="high">高</option>
            <option value="low">低</option>
          </select>
          <input type="text" data-owner-add="${c.key}" maxlength="16" placeholder="负责人" />
        </div>`
      : '';
    return `
    <div class="col card" data-col="${c.key}">
      <h2>${c.label} <span class="n" data-n="${c.key}">0</span></h2>
      <div class="cards" data-drop="${c.key}"></div>
      <div class="row" style="margin-top:8px">
        <input type="text" data-add="${c.key}" maxlength="80" placeholder="新增卡片" />
        <button data-addbtn="${c.key}">+</button>
      </div>
      ${extra}
    </div>`;
  }).join('');

  const toolItems = [
    search ? `<input id="search" type="search" placeholder="搜索卡片 / 负责人…" style="max-width:220px" />` : '',
    ownerFilter ? `<select id="ownerFilter" title="按负责人筛选"><option value="">全部负责人</option></select>` : '',
    sortInCol
      ? `<select id="sortSel" title="列内排序">
          <option value="new">默认顺序</option>
          <option value="prio">按优先级排序</option>
        </select>`
      : '',
    exportTxt ? `<button class="ghost" id="exportBtn" type="button">导出看板文本</button>` : '',
  ]
    .filter(Boolean)
    .join('');
  const toolbar = toolItems ? `<div class="row" id="toolbar" style="margin-bottom:10px">${toolItems}</div>` : '';
  const exportPanel = exportTxt
    ? `<div class="card" id="exportPanel" style="display:none;margin-top:12px">
  <div class="row"><strong>看板文本导出</strong><button class="ghost" id="copyBtn" type="button">复制文本</button><button class="ghost" id="closeExport" type="button">关闭</button></div>
  <textarea id="exportArea" rows="8" readonly style="margin-top:8px;width:100%"></textarea>
</div>`
    : '';

  const body = `
<h1>${intent.title}</h1>
<p class="sub">${sub}</p>
${toolbar}
<div class="board">${cols}</div>
${exportPanel}`;

  const css = `
.board{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;align-items:start}
.board .col{padding:12px}
.board h2{display:flex;align-items:center;justify-content:space-between;font-size:14px}
.board .n{background:#eef2ff;color:var(--brand);border-radius:999px;padding:1px 8px;font-size:12px;font-weight:600}
.cards{min-height:120px;display:flex;flex-direction:column;gap:8px;margin-top:8px}
.cards.over{outline:2px dashed var(--brand);outline-offset:2px;border-radius:10px}
.tcard{background:#fff;border:1px solid var(--line);border-radius:10px;padding:9px 10px;font-size:14px;cursor:grab;display:flex;gap:6px;align-items:center;box-shadow:0 1px 2px rgba(16,24,40,.04)}
.tcard.dragging{opacity:.45}
.tcard .tx{flex:1;min-width:0;word-break:break-word}
.tcard .meta{display:flex;gap:4px;flex-wrap:wrap;margin-top:3px}
.tcard .badge{font-size:11px;line-height:17px;padding:0 7px;border-radius:999px;border:none;cursor:pointer}
.tcard .badge.p-high{background:#fdecea;color:#c0392b}
.tcard .badge.p-mid{background:#fff4e5;color:#b26a00}
.tcard .badge.p-low{background:#e8f5e9;color:#2e7d32}
.tcard .badge.owner{background:#eef2ff;color:#3b4fd8;cursor:default}
.tcard .mv{display:flex;gap:2px;flex:0 0 auto}
.tcard .mv button{border:1px solid var(--line);background:#fff;color:var(--muted);border-radius:6px;padding:2px 7px;font-size:13px;line-height:1.3;font-weight:600;min-width:26px}
.tcard .mv button:not(:disabled):hover{border-color:var(--brand);color:var(--brand)}
.tcard .mv button:disabled{opacity:.3;cursor:not-allowed}
.tcard .del{border:none;background:transparent;color:#c0392b;padding:0 2px;font-weight:600;flex:0 0 auto}
#exportArea{font-family:inherit;border:1px solid var(--line);border-radius:8px;padding:8px;background:#fafbfc}
@media(max-width:760px){
  .board{grid-template-columns:1fr}
  .tcard .mv button{padding:6px 10px;font-size:15px;min-width:34px}
}
`;

  const script = `
var ORDER = ['todo', 'doing', 'done'];
var LABELS = { todo: '待处理', doing: '进行中', done: '已完成' };
var PRIO = { high: '高', mid: '中', low: '低' };
var PRIO_RANK = { high: 0, mid: 1, low: 2 };
var CFG = ${embedJson({ priorityOwner, search, sortInCol, exportTxt, ownerFilter })};
var SEED = ${embedJson(seedItems)};
var cards = MA.load(SEED.map(function(t, i){
  return { id: 'seed' + i, text: t, col: 'todo', createdAt: 0, priority: 'mid', owner: '' };
}));
cards = (Array.isArray(cards) ? cards : []).map(function(c){
  return {
    id: c.id,
    text: c.text,
    col: c.col,
    createdAt: c.createdAt || 0,
    priority: c.priority || 'mid',
    owner: c.owner || ''
  };
});
var dragging = null;
var keyword = '';
var ownerPick = '';
var sortMode = 'new';

function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

function visibleIn(col){
  var list = cards.filter(function(c){ return c.col === col; });
  if (CFG.search && keyword){
    var q = keyword.toLowerCase();
    list = list.filter(function(c){ return (c.text + ' ' + (c.owner || '')).toLowerCase().indexOf(q) >= 0; });
  }
  if (CFG.ownerFilter && ownerPick){
    list = list.filter(function(c){ return (c.owner || '') === ownerPick; });
  }
  if (CFG.sortInCol && sortMode === 'prio'){
    list = list.slice().sort(function(a, b){ return (PRIO_RANK[a.priority] || 1) - (PRIO_RANK[b.priority] || 1); });
  }
  return list;
}

function renderOwnerFilter(){
  if (!CFG.ownerFilter) return;
  var sel = document.getElementById('ownerFilter');
  if (!sel) return;
  var owners = [];
  cards.forEach(function(c){ if (c.owner && owners.indexOf(c.owner) < 0) owners.push(c.owner); });
  var cur = ownerPick;
  sel.innerHTML = '<option value="">全部负责人</option>' + owners.map(function(o){
    return '<option value="' + esc(o) + '"' + (o === cur ? ' selected' : '') + '>' + esc(o) + '</option>';
  }).join('');
}

function render(){
  ORDER.forEach(function(col, idx){
    var box = document.querySelector('[data-drop="' + col + '"]');
    var list = visibleIn(col);
    box.innerHTML = list.length ? list.map(function(c){
      var badges = '';
      if (CFG.priorityOwner){
        badges += '<button class="badge p-' + (c.priority || 'mid') + '" data-prio="' + c.id + '" title="点击切换优先级">' + (PRIO[c.priority] || '中') + '</button>';
        if (c.owner) badges += '<span class="badge owner">' + esc(c.owner) + '</span>';
      }
      return '<div class="tcard" draggable="true" data-id="' + c.id + '">' +
        '<div class="tx">' + esc(c.text) + (badges ? '<div class="meta">' + badges + '</div>' : '') + '</div>' +
        '<div class="mv">' +
          '<button data-move="' + c.id + '" data-dir="-1" title="移到上一列"' + (idx === 0 ? ' disabled' : '') + ' draggable="false">←</button>' +
          '<button data-move="' + c.id + '" data-dir="1" title="移到下一列"' + (idx === ORDER.length - 1 ? ' disabled' : '') + ' draggable="false">→</button>' +
        '</div>' +
        '<button class="del" data-del="' + c.id + '" title="删除">×</button></div>';
    }).join('') : '<div class="empty" style="padding:16px 4px">拖到这里</div>';
    document.querySelector('[data-n="' + col + '"]').textContent = list.length;
  });
  renderOwnerFilter();
}

function persist(){ MA.save(cards); }

document.querySelectorAll('[data-addbtn]').forEach(function(btn){
  btn.addEventListener('click', function(){
    var col = btn.getAttribute('data-addbtn');
    var input = document.querySelector('[data-add="' + col + '"]');
    var v = input.value.trim();
    if (!v) return;
    var prioEl = document.querySelector('[data-prio-add="' + col + '"]');
    var ownerEl = document.querySelector('[data-owner-add="' + col + '"]');
    cards.unshift({
      id: 'c' + Date.now() + Math.floor(Math.random() * 1000),
      text: v,
      col: col,
      createdAt: Date.now(),
      priority: prioEl ? prioEl.value : 'mid',
      owner: ownerEl ? ownerEl.value.trim() : ''
    });
    input.value = '';
    if (ownerEl) ownerEl.value = '';
    if (prioEl) prioEl.value = 'mid';
    persist(); render();
  });
});

document.querySelectorAll('[data-add]').forEach(function(input){
  input.addEventListener('keydown', function(e){
    if (e.key === 'Enter') input.parentNode.querySelector('[data-addbtn]').click();
  });
});

document.addEventListener('dragstart', function(e){
  var el = e.target.closest('.tcard');
  if (!el) return;
  dragging = el.getAttribute('data-id');
  el.classList.add('dragging');
  try { e.dataTransfer.setData('text/plain', dragging); } catch(err){}
});

document.addEventListener('dragend', function(e){
  var el = e.target.closest('.tcard');
  if (el) el.classList.remove('dragging');
  document.querySelectorAll('.cards').forEach(function(b){ b.classList.remove('over'); });
});

document.addEventListener('dragover', function(e){
  var box = e.target.closest('.cards');
  if (!box) return;
  e.preventDefault();
  document.querySelectorAll('.cards').forEach(function(b){ b.classList.remove('over'); });
  box.classList.add('over');
});

document.addEventListener('drop', function(e){
  var box = e.target.closest('.cards');
  if (!box) return;
  e.preventDefault();
  var col = box.getAttribute('data-drop');
  var id = dragging;
  try { id = e.dataTransfer.getData('text/plain') || dragging; } catch(err){}
  if (!id) return;
  cards = cards.map(function(c){
    return c.id === id ? { id: c.id, text: c.text, col: col, createdAt: c.createdAt, priority: c.priority, owner: c.owner } : c;
  });
  dragging = null;
  persist(); render();
});

document.addEventListener('click', function(e){
  var prio = e.target.closest('[data-prio]');
  if (prio){
    var pid = prio.getAttribute('data-prio');
    var cycle = { high: 'mid', mid: 'low', low: 'high' };
    cards = cards.map(function(c){
      return c.id === pid ? Object.assign({}, c, { priority: cycle[c.priority || 'mid'] || 'mid' }) : c;
    });
    persist(); render();
    return;
  }
  var mv = e.target.closest('[data-move]');
  if (mv){
    var mid = mv.getAttribute('data-move');
    var dir = Number(mv.getAttribute('data-dir'));
    var hit = null;
    for (var i = 0; i < cards.length; i += 1){ if (cards[i].id === mid) hit = cards[i]; }
    if (!hit) return;
    var next = ORDER.indexOf(hit.col) + dir;
    if (next < 0 || next >= ORDER.length) return;
    hit.col = ORDER[next];
    persist(); render();
    return;
  }
  var btn = e.target.closest('[data-del]');
  if (!btn) return;
  var id = btn.getAttribute('data-del');
  cards = cards.filter(function(c){ return c.id !== id; });
  persist(); render();
});

if (CFG.search){
  var sEl = document.getElementById('search');
  sEl.addEventListener('input', function(){ keyword = sEl.value.trim(); render(); });
}
if (CFG.ownerFilter){
  var oSel = document.getElementById('ownerFilter');
  oSel.addEventListener('change', function(){ ownerPick = oSel.value; render(); });
}
if (CFG.sortInCol){
  var srt = document.getElementById('sortSel');
  srt.addEventListener('change', function(){ sortMode = srt.value; render(); });
}
if (CFG.exportTxt){
  var exBtn = document.getElementById('exportBtn');
  var exPanel = document.getElementById('exportPanel');
  var exArea = document.getElementById('exportArea');
  exBtn.addEventListener('click', function(){
    exArea.value = ORDER.map(function(col){
      var list = visibleIn(col);
      return '【' + LABELS[col] + '】\\n' + (list.length ? list.map(function(c){
        var meta = CFG.priorityOwner
          ? ' [' + (PRIO[c.priority] || '中') + (c.owner ? ' · ' + c.owner : '') + ']'
          : '';
        return '- ' + c.text + meta;
      }).join('\\n') : '(空)');
    }).join('\\n\\n');
    exPanel.style.display = exPanel.style.display === 'none' ? 'block' : 'none';
    if (exPanel.style.display === 'block'){ exArea.focus(); exArea.select(); }
  });
  document.getElementById('closeExport').addEventListener('click', function(){ exPanel.style.display = 'none'; });
  document.getElementById('copyBtn').addEventListener('click', function(){
    exArea.focus(); exArea.select();
    try { document.execCommand('copy'); } catch (e) {}
  });
}

if (!cards.length){
  cards = [
    { id: 'c1', text: '一句话描述需求，生成第一版', col: 'done', createdAt: Date.now(), priority: 'mid', owner: '' },
    { id: 'c2', text: '点 ← → 或拖动我，换一列试试', col: 'todo', createdAt: Date.now(), priority: 'mid', owner: '' }
  ];
  persist();
}

render();
`;

  return htmlShell({ title: intent.title, theme: intent.theme, storageKey, body, script, css });
}
