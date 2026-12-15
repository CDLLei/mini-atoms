import { htmlShell, embedJson } from './shell.ts';
import type { Intent } from '../agent/intent.ts';
import { hasCap } from '../agent/spec.ts';

const FORM_SCENES: Record<string, { sub: string; noteHint: string; heading: string }> = {
  '活动报名': { sub: '填写报名信息，提交后可在下方名单中查看；记录保存在本机浏览器', noteHint: '如：是否需要午餐 / 同行人数', heading: '填写报名信息' },
  '用户反馈收集': { sub: '欢迎留下你的反馈，提交后写入反馈列表；记录保存在本机浏览器', noteHint: '请描述你的建议或遇到的问题', heading: '填写你的反馈' },
  '需求登记': { sub: '登记你的需求，提交后可回看登记列表；记录保存在本机浏览器', noteHint: '需求背景与期望效果', heading: '登记需求信息' },
  '满意度问卷': { sub: '花 1 分钟填写满意度问卷，提交后写入统计名单；记录保存在本机浏览器', noteHint: '其他意见或建议（选填）', heading: '满意度问卷' },
};

export function formTemplate(intent: Intent, storageKey: string): string {
  const phoneCheck = hasCap(intent, 'phoneCheck');
  const requiredHint = hasCap(intent, 'requiredHint');
  const exportList = hasCap(intent, 'exportList');
  const timeCol = hasCap(intent, 'timeCol');
  const phoneDedup = hasCap(intent, 'phoneDedup');
  const exportTxt = hasCap(intent, 'exportTxt');
  const sceneCfg = intent.scene && FORM_SCENES[intent.scene] ? FORM_SCENES[intent.scene] : null;
  const sub = sceneCfg ? sceneCfg.sub : '带必填校验与手机号格式校验；提交记录保存在本机浏览器';
  const heading = sceneCfg ? sceneCfg.heading : '填写信息';
  const noteHint = sceneCfg ? sceneCfg.noteHint : '选填，最多 200 字';
  const phoneHint = phoneCheck
    ? `<span class="muted" style="display:block;margin-top:4px;font-size:12px">提交时校验 11 位手机号（1 开头）</span>`
    : '';
  const recordTitle = hasCap(intent, 'records') ? '已提交名单' : '提交记录';
  const exportBtn = exportList || exportTxt ? '<button class="ghost" id="exportBtn" type="button" style="margin-left:auto">导出名单文本</button>' : '';
  const exportPanel =
    exportList || exportTxt
      ? `<div class="card" id="exportPanel" style="display:none;margin-top:12px">
  <div class="row"><strong>名单文本导出</strong><button class="ghost" id="copyBtn" type="button">复制文本</button><button class="ghost" id="closeExport" type="button">关闭</button></div>
  <textarea id="exportArea" rows="7" readonly style="margin-top:8px;width:100%"></textarea>
</div>`
      : '';
  const body = `
<h1>${intent.title}</h1>
<p class="sub">${sub}</p>
<div class="card">
  <h2>${heading}</h2>
  <label class="fld"><span>姓名 <i>*</i></span><input id="name" type="text" maxlength="30" placeholder="请输入姓名" />${requiredHint ? '<span class="err" id="nameErr">请填写姓名</span>' : ''}</label>
  <label class="fld"><span>手机号 <i>*</i></span><input id="phone" type="tel" maxlength="11" placeholder="11 位手机号" />${phoneHint}${requiredHint ? '<span class="err" id="phoneErr">请填写正确的 11 位手机号</span>' : ''}</label>
  <label class="fld"><span>备注</span><textarea id="note" rows="3" maxlength="200" placeholder="${noteHint}"></textarea></label>
  <div class="row" style="margin-top:6px">
    <button id="submit">提交</button>
    <span class="muted" id="msg"></span>
  </div>
</div>
<div class="card" style="margin-top:12px">
  <h2 style="display:flex;align-items:center">${recordTitle} <span class="muted" id="cnt"></span>${exportBtn}</h2>
  <div id="records"></div>
</div>
${exportPanel}`;

  const css = `
.fld{display:block;margin:0 0 12px}
.fld span{display:block;font-size:13px;color:var(--muted);margin-bottom:5px}
.fld i{color:#c0392b;font-style:normal}
.fld.bad input,.fld.bad textarea{border-color:#e07474;background:#fdf5f5}
.fld .err{display:none;color:#c0392b;font-size:12px;margin-top:4px}
.fld.bad .err{display:block}
.rec{display:flex;gap:10px;align-items:flex-start;padding:10px 2px;border-bottom:1px solid var(--line);font-size:14px}
.rec:last-child{border-bottom:none}
.rec .main{flex:1;word-break:break-word}
.rec .who{font-weight:600}
.rec .meta{color:var(--muted);font-size:12px}
.rec .col{font-size:12px;color:var(--muted)}
.rec button{border:none;background:transparent;color:#c0392b;font-weight:500;padding:0 4px}
#exportArea{font-family:inherit;border:1px solid var(--line);border-radius:8px;padding:8px;background:#fafbfc}
`;

  const script = `
var CFG = ${embedJson({ phoneCheck, requiredHint, timeCol, phoneDedup, exportTxt: exportList || exportTxt })};
var records = MA.load([]);
var nameEl = document.getElementById('name');
var phoneEl = document.getElementById('phone');
var noteEl = document.getElementById('note');
var msgEl = document.getElementById('msg');

function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

function stamp(ts){
  var d = new Date(ts);
  function p(n){ return (n < 10 ? '0' : '') + n; }
  return d.getFullYear() + '-' + p(d.getMonth()+1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function render(){
  var box = document.getElementById('records');
  document.getElementById('cnt').textContent = '（' + records.length + ' 条）';
  if (!records.length){
    box.innerHTML = '<div class="empty">还没有提交记录</div>';
    return;
  }
  box.innerHTML = records.map(function(r){
    return '<div class="rec"><div class="main">' +
      '<div class="who">' + esc(r.name) + ' · ' + esc(r.phone) + '</div>' +
      (r.note ? '<div>' + esc(r.note) + '</div>' : '') +
      '<div class="meta">' + (CFG.timeCol ? '提交时间：' : '') + stamp(r.createdAt) + '</div></div>' +
      '<button data-del="' + r.id + '">删除</button></div>';
  }).join('');
}

function mark(el, bad){
  var fld = el.closest('.fld');
  if (fld) fld.classList.toggle('bad', !!bad);
}

document.getElementById('submit').addEventListener('click', function(){
  var name = nameEl.value.trim();
  var phone = phoneEl.value.trim();
  var note = noteEl.value.trim();
  mark(nameEl, false); mark(phoneEl, false);

  if (!name){ mark(nameEl, true); msgEl.textContent = '请填写姓名'; nameEl.focus(); return; }
  if (!/^1[3-9]\\d{9}$/.test(phone)){ mark(phoneEl, true); msgEl.textContent = '手机号格式不正确（11 位，1 开头）'; phoneEl.focus(); return; }
  if (CFG.phoneDedup){
    var dup = records.some(function(r){ return r.phone === phone; });
    if (dup){ mark(phoneEl, true); msgEl.textContent = '该手机号已提交过，请勿重复提交'; phoneEl.focus(); return; }
  }

  records.unshift({ id: 'r' + Date.now(), name: name, phone: phone, note: note, createdAt: Date.now() });
  MA.save(records);
  nameEl.value = ''; phoneEl.value = ''; noteEl.value = '';
  msgEl.textContent = '提交成功';
  setTimeout(function(){ msgEl.textContent = ''; }, 1800);
  render();
});

document.getElementById('records').addEventListener('click', function(e){
  var btn = e.target.closest('[data-del]');
  if (!btn) return;
  var id = btn.getAttribute('data-del');
  records = records.filter(function(r){ return r.id !== id; });
  MA.save(records); render();
});

if (CFG.exportTxt){
  var exBtn = document.getElementById('exportBtn');
  var exPanel = document.getElementById('exportPanel');
  var exArea = document.getElementById('exportArea');
  if (exBtn && exPanel && exArea){
    exBtn.addEventListener('click', function(){
      exArea.value = records.map(function(r, i){
        return (i + 1) + '. ' + r.name + ' | ' + r.phone + (r.note ? ' | ' + r.note : '') + ' | ' + stamp(r.createdAt);
      }).join('\\n');
      exPanel.style.display = exPanel.style.display === 'none' ? 'block' : 'none';
      if (exPanel.style.display === 'block'){ exArea.focus(); exArea.select(); }
    });
    document.getElementById('closeExport').addEventListener('click', function(){ exPanel.style.display = 'none'; });
    document.getElementById('copyBtn').addEventListener('click', function(){
      exArea.focus(); exArea.select();
      try { document.execCommand('copy'); } catch (e) {}
    });
  }
}

render();
`;

  return htmlShell({ title: intent.title, theme: intent.theme, storageKey, body, script, css });
}
