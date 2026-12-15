import { htmlShell, embedJson } from './shell.ts';
import type { Intent } from '../agent/intent.ts';
import { hasCap } from '../agent/spec.ts';

const DASH_SCENES: Record<string, { sub: string; labels: string[]; scale: number }> = {
  '销售业绩概览': {
    sub: '销售业绩演示数据；切换区间后 KPI 与趋势同步重算',
    labels: ['区间销售额', '日均销售额', '单日峰值', '较前一日'],
    scale: 1500,
  },
  '运营指标监控': {
    sub: '运营核心指标演示数据；切换区间后 KPI 与趋势同步重算',
    labels: ['区间活跃量', '日均活跃', '单日峰值', '较前一日'],
    scale: 480,
  },
  '个人财务统计': {
    sub: '个人收支演示数据；切换区间后 KPI 与趋势同步重算',
    labels: ['区间支出', '日均支出', '单日峰值', '较前一日'],
    scale: 260,
  },
  '网站流量分析': {
    sub: '内置演示数据（无需后端）；切换区间后 KPI 与柱状图同步重算',
    labels: ['区间总访问', '日均访问', '单日峰值', '较前一日'],
    scale: 320,
  },
};

export function dashboardTemplate(intent: Intent, storageKey: string): string {
  const lineTrend = hasCap(intent, 'lineTrend');
  const detailTable = hasCap(intent, 'detailTable');
  const refreshExport = hasCap(intent, 'refreshExport');
  const jsonExport = hasCap(intent, 'jsonExport');
  const sceneCfg = intent.scene && DASH_SCENES[intent.scene] ? DASH_SCENES[intent.scene] : null;
  const sub = sceneCfg ? sceneCfg.sub : '内置演示数据（无需后端）；切换区间后 KPI 与柱状图同步重算';
  const exportBtn =
    refreshExport || jsonExport
      ? `<button class="ghost" id="exportBtn" type="button">导出数据</button>`
      : '';
  const refreshBtn = refreshExport ? `<button class="ghost" id="refreshBtn" type="button">刷新数据</button>` : '';
  const detailBox = detailTable
    ? `<div class="card" style="margin-top:12px"><h2>明细列表</h2><div id="detail"></div></div>`
    : '';
  const exportPanel =
    refreshExport || jsonExport
      ? `<div class="card" id="exportPanel" style="display:none;margin-top:12px">
  <div class="row"><strong>${jsonExport ? 'JSON 数据' : '数据导出'}</strong><button class="ghost" id="copyBtn" type="button">复制数据</button><button class="ghost" id="closeExport" type="button">关闭</button></div>
  <textarea id="exportArea" rows="8" readonly style="margin-top:8px;width:100%"></textarea>
</div>`
      : '';
  const body = `
<h1>${intent.title}</h1>
<p class="sub">${sub}</p>
<div class="kpis" id="kpis"></div>
<div class="card" style="margin-top:12px">
  <div class="row">
    <h2 style="margin:0">${lineTrend ? '访问趋势（柱状 + 折线）' : '访问趋势'}</h2>
    <div class="row" style="margin-left:auto">
      <button class="ghost on" data-r="7">近 7 天</button>
      <button class="ghost" data-r="30">近 30 天</button>
      ${refreshBtn}
      ${exportBtn}
    </div>
  </div>
  <div class="chart" id="chart"></div>
  <div class="muted" id="tip">点击任意柱体查看该日数值</div>
</div>
${detailBox}
${exportPanel}`;

  const css = `
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.kpi{background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.kpi .k{font-size:12px;color:var(--muted)}
.kpi .v{font-size:22px;font-weight:700;margin-top:4px}
.kpi .d{font-size:12px;margin-top:2px;color:#0f9d8f}
.chart{margin-top:10px;width:100%}
.chart svg{width:100%;height:220px;display:block}
.chart .bar{cursor:pointer}
.chart .bar:hover{opacity:.82}
.chart text{font-size:10px;fill:#9aa3b2}
#detail table{width:100%;border-collapse:collapse;font-size:13px}
#detail th,#detail td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}
#detail th{color:var(--muted);font-weight:500}
#exportArea{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;border:1px solid var(--line);border-radius:8px;padding:8px;background:#fafbfc}
@media(max-width:640px){.kpis{grid-template-columns:repeat(2,1fr)}}
`;

  const script = `
var range = 7;
var jitter = 0;
var CFG = ${embedJson({ lineTrend, detailTable, refreshExport, jsonExport, scene: intent.scene ?? '' })};
var SCALE = ${sceneCfg ? sceneCfg.scale : 320};
var LABELS = ${embedJson(sceneCfg ? sceneCfg.labels : ['区间总访问', '日均访问', '单日峰值', '较前一日'])};

function pseudo(i){
  var x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function seriesFor(days){
  var out = [];
  var now = new Date();
  for (var i = days - 1; i >= 0; i--){
    var d = new Date(now.getTime() - i * 86400000);
    var base = SCALE + Math.round(pseudo(days * 100 + i + jitter * 7) * SCALE * 0.82);
    if (i % 6 === 0) base = Math.round(base * 1.35);
    out.push({
      label: (d.getMonth() + 1) + '/' + d.getDate(),
      value: base,
      full: d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate()
    });
  }
  return out;
}

function fmt(n){ return n >= 10000 ? (n / 10000).toFixed(1) + ' 万' : String(n); }

function renderKpis(data){
  var total = data.reduce(function(s, d){ return s + d.value; }, 0);
  var avg = Math.round(total / data.length);
  var max = data.reduce(function(m, d){ return Math.max(m, d.value); }, 0);
  var last = data[data.length - 1].value;
  var prev = data[data.length - 2] ? data[data.length - 2].value : last;
  var delta = prev ? Math.round(((last - prev) / prev) * 1000) / 10 : 0;
  var items = [
    { k: LABELS[0], v: fmt(total), d: '近 ' + data.length + ' 天' },
    { k: LABELS[1], v: fmt(avg), d: '按区间平均' },
    { k: LABELS[2], v: fmt(max), d: '区间最高' },
    { k: LABELS[3], v: (delta >= 0 ? '+' : '') + delta + '%', d: '最新一天环比' }
  ];
  document.getElementById('kpis').innerHTML = items.map(function(it){
    return '<div class="kpi"><div class="k">' + it.k + '</div><div class="v">' + it.v + '</div><div class="d">' + it.d + '</div></div>';
  }).join('');
}

function renderChart(data){
  var W = 720, H = 220, padL = 8, padR = 8, padT = 12, padB = 26;
  var max = data.reduce(function(m, d){ return Math.max(m, d.value); }, 1);
  var innerW = W - padL - padR;
  var innerH = H - padT - padB;
  var step = innerW / data.length;
  var barW = Math.max(4, Math.min(28, step * 0.62));
  var bars = data.map(function(d, i){
    var h = Math.max(2, Math.round((d.value / max) * innerH));
    var x = padL + i * step + (step - barW) / 2;
    var y = padT + innerH - h;
    return '<rect class="bar" data-i="' + i + '" x="' + x.toFixed(1) + '" y="' + y + '" width="' + barW.toFixed(1) + '" height="' + h + '" rx="3" fill="var(--brand)" opacity="0.85"><title>' + d.full + '：' + d.value + '</title></rect>' +
      (data.length <= 10 ? '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + d.label + '</text>' : '');
  }).join('');
  var grid = '<line x1="0" y1="' + (padT + innerH) + '" x2="' + W + '" y2="' + (padT + innerH) + '" stroke="#e4e7ef" stroke-width="1" />';
  var line = '';
  if (CFG.lineTrend){
    var pts = data.map(function(d, i){
      var h = Math.max(2, Math.round((d.value / max) * innerH));
      var x = padL + i * step + step / 2;
      var y = padT + innerH - h;
      return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    line = '<polyline points="' + pts + '" fill="none" stroke="#f2994a" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />';
  }
  document.getElementById('chart').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' + grid + bars + line + '</svg>';
}

function renderDetail(data){
  var box = document.getElementById('detail');
  if (!box) return;
  box.innerHTML = '<table><thead><tr><th>日期</th><th>' + (CFG.scene === '销售业绩概览' ? '销售额' : CFG.scene === '个人财务统计' ? '支出' : '数值') + '</th></tr></thead><tbody>' +
    data.slice().reverse().map(function(d){
      return '<tr><td>' + d.full + '</td><td>' + d.value + '</td></tr>';
    }).join('') + '</tbody></table>';
}

function render(){
  var data = seriesFor(range);
  renderKpis(data);
  renderChart(data);
  renderDetail(data);
}

document.querySelectorAll('[data-r]').forEach(function(btn){
  btn.addEventListener('click', function(){
    range = Number(btn.getAttribute('data-r'));
    document.querySelectorAll('[data-r]').forEach(function(b){ b.classList.remove('on'); });
    btn.classList.add('on');
    render();
  });
});

document.getElementById('chart').addEventListener('click', function(e){
  var el = e.target.closest('.bar');
  if (!el) return;
  var data = seriesFor(range);
  var d = data[Number(el.getAttribute('data-i'))];
  document.getElementById('tip').textContent = d.full + ' 数值 ' + d.value + '（区间 ' + range + ' 天）';
});

if (CFG.refreshExport){
  var rfBtn = document.getElementById('refreshBtn');
  if (rfBtn) rfBtn.addEventListener('click', function(){ jitter += 1; render(); });
}

if (CFG.refreshExport || CFG.jsonExport){
  var exBtn = document.getElementById('exportBtn');
  var exPanel = document.getElementById('exportPanel');
  var exArea = document.getElementById('exportArea');
  if (exBtn && exPanel && exArea){
    exBtn.addEventListener('click', function(){
      var data = seriesFor(range);
      exArea.value = CFG.jsonExport
        ? JSON.stringify({ scene: CFG.scene || '', range: range, data: data }, null, 2)
        : data.map(function(d){ return d.full + ',' + d.value; }).join('\\n');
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
