import type { BackendRecipe } from './backend-recipe.ts';

// 前端交互脚本：在线演示模式（浏览器本地模拟）与真实后端模式（同源 /api/*）共用同一套界面
const APP_JS_PART1 = `
(function () {
  'use strict';
  var LIVE = false;
  var state = { tab: 'overview', filterLevel: 'all', overview: null, items: [], tasks: [], risks: [], modal: null, pollTimer: null };
  var flow = CONFIG.riskStatusFlow;
  var demo = null;

  function el(id) { return document.getElementById(id); }
  function esc(v) {
    return String(v === undefined || v === null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function stamp() {
    var d = new Date();
    function p(n) { return String(n).padStart(2, '0'); }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }
  function req(path, opts) {
    return fetch(path, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data && data.error ? data.error : ('请求失败（' + res.status + '）'));
        return data;
      });
    });
  }
  function jsonReq(method, path, body) {
    return req(path, { method: method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  }
  function toast(msg, kind) {
    var root = el('toastRoot');
    var d = document.createElement('div');
    d.className = 'toast ' + (kind || 'ok');
    d.textContent = msg;
    root.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2800);
  }
  function isOpen(status) { return status !== flow.done && status !== flow.ignored; }
  function levelOrder(level) { var i = CONFIG.riskLevels.indexOf(level); return i < 0 ? 99 : i; }
  function fillTpl(tpl, itemName, val) {
    return String(tpl || '').replace(/\\{item\\}/g, itemName || '').replace(/\\{value\\}/g, val === undefined || val === null ? '—' : String(val));
  }

  // ---------- 在线演示模式：浏览器本地种子数据 + 模拟引擎 ----------
  function initDemo() {
    var seeds = CONFIG.seed || { items: [], tasks: [], risks: [] };
    var items = [];
    var nameToId = {};
    (seeds.items || []).forEach(function (it, idx) {
      var data = {};
      Object.keys(it).forEach(function (k) { if (k !== 'name') data[k] = it[k]; });
      var t = data.created_at || '2026-12-15 09:00:00';
      delete data.created_at;
      var obj = Object.assign({ id: idx + 1, name: it.name, created_at: t, updated_at: t }, CONFIG.defaults, data);
      nameToId[it.name] = obj.id;
      items.push(obj);
    });
    var risks = (seeds.risks || []).map(function (r, idx) {
      var obj = Object.assign({ id: idx + 1, item_id: nameToId[r.item_name] || null, ref: '', updated_at: r.created_at }, r);
      obj.detail = fillTpl(r.detail, r.item_name, '—');
      return obj;
    });
    var tasks = (seeds.tasks || []).map(function (t, idx) {
      return Object.assign({ id: idx + 1, finished_at: null }, t);
    });
    demo = { items: items, risks: risks, tasks: tasks, seqItem: items.length, seqRisk: risks.length, seqTask: tasks.length };
  }
  function demoOverview() {
    var items = demo.items;
    var risks = demo.risks;
    var offline = items.filter(function (i) { return i.status === '离线'; }).length;
    var alert = items.filter(function (i) { return i.status === '告警'; }).length;
    var online = items.length - offline;
    var openRisks = risks.filter(function (r) { return isOpen(r.status); });
    var byLevel = {};
    CONFIG.riskLevels.forEach(function (lv) { byLevel[lv] = 0; });
    openRisks.forEach(function (r) { byLevel[r.level] = (byLevel[r.level] || 0) + 1; });
    var tasks = demo.tasks.slice().sort(function (a, b) { return b.id - a.id; });
    var riskSorted = risks.slice().sort(function (a, b) { return b.id - a.id; });
    return {
      itemsTotal: items.length,
      itemsOnline: online,
      itemsAlert: alert,
      itemsOffline: offline,
      onlineRate: items.length ? Math.round((online / items.length) * 100) : 0,
      risksTotal: risks.length,
      risksOpen: openRisks.length,
      highRisk: openRisks.filter(function (r) { return CONFIG.highLevels.indexOf(r.level) >= 0; }).length,
      risksByLevel: byLevel,
      tasksTotal: tasks.length,
      tasksRunning: tasks.filter(function (t) { return t.status === '排队中' || t.status === '执行中'; }).length,
      recentTasks: tasks.slice(0, 5),
      recentRisks: riskSorted.slice(0, 6)
    };
  }
  function demoHitMetric(metric, value) {
    var rules = CONFIG.riskPool.filter(function (r) { return r.metric === metric && typeof r.threshold === 'number' && value >= r.threshold; })
      .sort(function (a, b) { return b.threshold - a.threshold; });
    return rules.length ? rules[0] : null;
  }
  function demoAddRisk(item, rule, value) {
    var nowStr = stamp();
    demo.risks.push({
      id: ++demo.seqRisk, item_id: item.id, item_name: item.name, level: rule.level, title: rule.title,
      ref: rule.ref || '', detail: fillTpl(rule.detail, item.name, value), suggestion: rule.suggestion,
      status: flow.open, created_at: nowStr, updated_at: nowStr
    });
  }
  function demoSimulateOne(item, taskId) {
    if (CONFIG.simulation === 'metrics') {
      var seed = Math.abs(item.id * 37 + taskId * 53 + 11);
      var vals = {
        cpu: Math.max(5, Math.min(99, 18 + (seed % 78))),
        mem: Math.max(5, Math.min(99, 22 + ((seed * 3) % 72))),
        disk: Math.max(5, Math.min(99, 28 + ((seed * 5) % 68)))
      };
      var hits = [];
      ['cpu', 'mem', 'disk'].forEach(function (m) {
        var rule = demoHitMetric(m, vals[m]);
        if (rule) hits.push({ value: vals[m], rule: rule });
      });
      hits.sort(function (a, b) { return levelOrder(a.rule.level) - levelOrder(b.rule.level); });
      item.cpu = vals.cpu; item.mem = vals.mem; item.disk = vals.disk;
      item.status = hits.length ? '告警' : '在线';
      item.last_check = stamp();
      if (!hits.length) return 0;
      demoAddRisk(item, hits[0].rule, hits[0].value);
      return 1;
    }
    var pool = CONFIG.riskPool;
    if (!pool.length) return 0;
    var count = 1 + ((item.id + taskId) % 2);
    var start = (item.id * 3 + taskId) % pool.length;
    var score = Number(item.risk_score) || 0;
    var added = 0;
    for (var i = 0; i < count; i++) {
      var rule2 = pool[(start + i) % pool.length];
      var dup = demo.risks.some(function (r) { return r.item_id === item.id && r.title === rule2.title; });
      if (dup) continue;
      demoAddRisk(item, rule2, undefined);
      score = Math.min(100, score + Number(CONFIG.levelWeights[rule2.level] || 0));
      added++;
    }
    item.risk_score = score;
    item.last_scan = stamp();
    return added;
  }
  function demoForceRisk(taskId, items) {
    if (!items.length) return 0;
    var item = items[0];
    if (CONFIG.simulation === 'metrics') {
      var metrics = CONFIG.riskPool.filter(function (r) { return r.metric && typeof r.threshold === 'number'; });
      if (!metrics.length) return 0;
      var rule = metrics[Math.abs(taskId) % metrics.length];
      var val = Math.max(5, Math.min(99, rule.threshold + 4));
      item[rule.metric] = val;
      item.status = '告警';
      item.last_check = stamp();
      demoAddRisk(item, rule, val);
      return 1;
    }
    var pool = CONFIG.riskPool;
    if (!pool.length) return 0;
    var rule2 = pool[(Math.abs(taskId) * 3) % pool.length];
    demoAddRisk(item, rule2, undefined);
    item.risk_score = Math.min(100, (Number(item.risk_score) || 0) + Number(CONFIG.levelWeights[rule2.level] || 0));
    item.last_scan = stamp();
    return 1;
  }
  function demoRunTask(taskId) {
    var task = demo.tasks.filter(function (t) { return t.id === taskId; })[0];
    if (!task) return;
    task.status = '执行中'; task.progress = 5;
    var items = task.scope === 'all' ? demo.items.slice() : demo.items.filter(function (i) { return String(i.id) === String(task.scope); });
    var steps = [22, 45, 68, 86];
    var half = Math.ceil(items.length / 2);
    var idx = 0, found = 0, second = false;
    var timer = setInterval(function () {
      if (idx === 1) { for (var i = 0; i < half; i++) found += demoSimulateOne(items[i], taskId); }
      if (idx >= steps.length) {
        if (!second) { second = true; for (var j = half; j < items.length; j++) found += demoSimulateOne(items[j], taskId); }
        if (found === 0) found += demoForceRisk(taskId, items);
        clearInterval(timer);
        task.status = '已完成'; task.progress = 100; task.found = found; task.finished_at = stamp();
        toast(CONFIG.taskLabel + '「' + task.name + '」已完成，发现 ' + found + ' 条' + CONFIG.riskLabel, 'ok');
        refresh();
        return;
      }
      task.progress = steps[idx]; task.found = found; idx++;
      if (state.tab === 'tasks' || state.tab === 'overview') refresh();
    }, 520);
  }
  // __PART2__
})();
`;

export function buildBackendJs(recipe: BackendRecipe): string {
  const json = JSON.stringify(recipe).replace(/</g, '\\u003c');
  const body = APP_JS_PART1.replace('// __PART2__', APP_JS_PART2);
  return `var CONFIG = ${json};\n${body}`;
}

const APP_JS_PART2 = `
  // ---------- 数据操作：LIVE 走真实 HTTP 接口，非 LIVE 走本地模拟 ----------
  function refresh() {
    var p;
    if (LIVE) {
      p = Promise.all([req('/api/overview'), req('/api/items'), req('/api/tasks'), req('/api/risks')]).then(function (r) {
        state.overview = r[0]; state.items = r[1]; state.tasks = r[2]; state.risks = r[3];
      });
    } else {
      state.overview = demoOverview();
      state.items = demo.items.slice();
      state.tasks = demo.tasks.slice().sort(function (a, b) { return b.id - a.id; });
      state.risks = demo.risks.slice().sort(function (a, b) { return b.id - a.id; });
      p = Promise.resolve();
    }
    return p.then(function () { render(); syncPoll(); });
  }
  function saveItem(id, payload) {
    if (LIVE) {
      return (id ? jsonReq('PUT', '/api/items/' + id, payload) : jsonReq('POST', '/api/items', payload)).then(refresh);
    }
    if (id) {
      var cur = demo.items.filter(function (x) { return String(x.id) === String(id); })[0];
      if (!cur) return Promise.resolve();
      Object.keys(payload).forEach(function (k) { cur[k] = payload[k]; });
      cur.updated_at = stamp();
    } else {
      var t = stamp();
      var obj = Object.assign({ id: ++demo.seqItem, name: payload.name, created_at: t, updated_at: t }, CONFIG.defaults, payload);
      demo.items.unshift(obj);
    }
    return refresh();
  }
  function removeItem(id) {
    if (LIVE) return jsonReq('DELETE', '/api/items/' + id).then(refresh);
    demo.items = demo.items.filter(function (x) { return String(x.id) !== String(id); });
    demo.risks = demo.risks.filter(function (r) { return String(r.item_id) !== String(id); });
    return refresh();
  }
  function createTask(payload) {
    if (LIVE) {
      return jsonReq('POST', '/api/tasks', payload).then(function (t) {
        toast('已创建' + CONFIG.taskLabel + '：' + t.name, 'ok');
        return refresh();
      });
    }
    var task = Object.assign({ id: ++demo.seqTask, status: '排队中', progress: 0, found: 0, created_at: stamp(), finished_at: null }, payload);
    demo.tasks.push(task);
    toast('已创建' + CONFIG.taskLabel + '：' + task.name, 'ok');
    setTimeout(function () { demoRunTask(task.id); }, 350);
    return refresh();
  }
  function changeRiskStatus(id, status) {
    if (LIVE) return jsonReq('PATCH', '/api/risks/' + id, { status: status }).then(refresh);
    var r = demo.risks.filter(function (x) { return String(x.id) === String(id); })[0];
    if (r) { r.status = status; r.updated_at = stamp(); }
    return refresh();
  }
  function removeRisk(id) {
    if (LIVE) return jsonReq('DELETE', '/api/risks/' + id).then(refresh);
    demo.risks = demo.risks.filter(function (x) { return String(x.id) !== String(id); });
    return refresh();
  }

  // ---------- 渲染 ----------
  var TABS = [
    { key: 'overview', label: '总览' },
    { key: 'items', label: CONFIG.itemPlural },
    { key: 'tasks', label: CONFIG.taskPlural },
    { key: 'risks', label: CONFIG.riskPlural }
  ];
  function render() { renderTabs(); renderView(); }
  function renderTabs() {
    el('tabs').innerHTML = TABS.map(function (t) {
      return '<button type="button" class="tab' + (state.tab === t.key ? ' active' : '') + '" data-act="tab" data-tab="' + t.key + '">' + esc(t.label) + '</button>';
    }).join('');
  }
  function itemStatusPill(v) {
    var c = v === '在线' ? 'green' : (v === '告警' ? 'red' : 'gray');
    return '<span class="pill ' + c + '">' + esc(v) + '</span>';
  }
  function riskStatusPill(s) {
    if (s === flow.open) return '<span class="pill amber">' + esc(s) + '</span>';
    if (s === flow.doing) return '<span class="pill blue">' + esc(s) + '</span>';
    if (s === flow.done) return '<span class="pill green">' + esc(s) + '</span>';
    return '<span class="pill gray">' + esc(s) + '</span>';
  }
  function taskStatusPill(s) {
    if (s === '已完成') return '<span class="pill green">' + esc(s) + '</span>';
    if (s === '执行中') return '<span class="pill blue">' + esc(s) + '</span>';
    return '<span class="pill gray">' + esc(s) + '</span>';
  }
  function levelPill(level) {
    var idx = CONFIG.riskLevels.indexOf(level);
    if (idx < 0) idx = 3;
    return '<span class="pill lvl-' + Math.min(idx, 3) + '">' + esc(level) + '</span>';
  }
  function levelColor(level) {
    var colors = ['var(--red)', '#ff8f5a', 'var(--amber)', 'var(--green)'];
    var idx = CONFIG.riskLevels.indexOf(level);
    return colors[idx < 0 ? 3 : Math.min(idx, 3)];
  }
  function renderOverview() {
    var o = state.overview || {};
    var kpis = CONFIG.kpis.map(function (k) {
      var v = o[k.key];
      if (v === undefined || v === null) v = 0;
      return '<div class="kpi"><div class="k-label">' + esc(k.label) + '</div><div class="k-value">' + esc(v)
        + (k.suffix ? '<span style="font-size:14px;color:var(--muted)">' + esc(k.suffix) + '</span>' : '')
        + '</div><div class="k-hint">' + esc(k.hint || '') + '</div></div>';
    }).join('');
    var byLevel = o.risksByLevel || {};
    var maxN = 1;
    CONFIG.riskLevels.forEach(function (lv) { maxN = Math.max(maxN, Number(byLevel[lv] || 0)); });
    var dist = CONFIG.riskLevels.map(function (lv) {
      var n = Number(byLevel[lv] || 0);
      var w = Math.round((n / maxN) * 100);
      return '<div class="dist-row"><span class="dist-label">' + esc(lv) + '</span><div class="dist-track"><div class="dist-fill" style="width:' + w + '%;background:' + levelColor(lv) + '"></div></div><span class="dist-num">' + n + '</span></div>';
    }).join('');
    var recentTasks = (o.recentTasks || []).map(function (t) {
      return '<tr><td>' + esc(t.name) + '</td><td>' + esc(t.type) + '</td><td>' + taskStatusPill(t.status) + '</td><td>' + Number(t.progress || 0) + '%</td></tr>';
    }).join('') || '<tr><td colspan="4" class="empty">暂无' + esc(CONFIG.taskLabel) + '</td></tr>';
    var recentRisks = (o.recentRisks || []).map(function (r) {
      return '<div class="risk-card"><div class="risk-head">' + levelPill(r.level) + riskStatusPill(r.status) + '<span class="risk-title">' + esc(r.title) + '</span></div>'
        + '<div class="risk-meta">' + esc(r.item_name) + (r.ref ? ' · ' + esc(r.ref) : '') + ' · ' + esc(r.created_at) + '</div>'
        + '<div class="risk-detail">' + esc(r.detail) + '</div></div>';
    }).join('') || '<div class="empty">暂无' + esc(CONFIG.riskLabel) + '</div>';
    return '<div class="kpi-grid">' + kpis + '</div>'
      + '<div class="grid-2">'
      + '<div class="panel"><div class="panel-title"><h2>' + esc(CONFIG.riskLabel) + '等级分布</h2><span>未闭环</span></div>' + dist + '</div>'
      + '<div class="panel"><div class="panel-title"><h2>最近' + esc(CONFIG.taskLabel) + '</h2><span>共 ' + Number(o.tasksTotal || 0) + ' 次</span></div><div class="tbl-wrap"><table><thead><tr><th>任务</th><th>类型</th><th>状态</th><th>进度</th></tr></thead><tbody>' + recentTasks + '</tbody></table></div></div>'
      + '</div>'
      + '<div class="panel"><div class="panel-title"><h2>最近' + esc(CONFIG.riskLabel) + '</h2><span>最新 6 条</span></div>' + recentRisks + '</div>';
  }
  function cellHtml(col, item) {
    var v = item[col.key];
    if (col.kind === 'mono') return '<td><span class="mono">' + esc(v) + '</span></td>';
    if (col.kind === 'bar') {
      var n = Math.max(0, Math.min(100, Number(v) || 0));
      var cls = n >= 90 ? ' hot' : (n >= 80 ? ' warm' : '');
      return '<td><div class="bar-wrap"><div class="bar' + cls + '"><i style="width:' + n + '%"></i></div><span class="bar-num">' + n + '%</span></div></td>';
    }
    if (col.kind === 'badge') return '<td>' + itemStatusPill(v) + '</td>';
    if (col.kind === 'score') {
      var s = Math.max(0, Math.min(100, Number(v) || 0));
      var c = s >= 70 ? 'var(--red)' : (s >= 40 ? 'var(--amber)' : 'var(--green)');
      return '<td><div class="bar-wrap"><div class="bar"><i style="width:' + s + '%;background:' + c + '"></i></div><span class="bar-num">' + s + '</span></div></td>';
    }
    if (col.kind === 'date') return '<td style="color:var(--muted)">' + esc(v || '—') + '</td>';
    return '<td>' + esc(v === undefined || v === null || v === '' ? '—' : v) + '</td>';
  }
  function renderItems() {
    var head = CONFIG.columns.map(function (c) { return '<th>' + esc(c.label) + '</th>'; }).join('') + '<th>操作</th>';
    var rows = state.items.map(function (it) {
      var cells = CONFIG.columns.map(function (c) { return cellHtml(c, it); }).join('');
      var ops = '<div class="actions">'
        + '<button type="button" class="btn sm" data-act="run-item" data-id="' + it.id + '">' + esc(CONFIG.taskVerb) + '</button>'
        + '<button type="button" class="btn sm" data-act="edit-item" data-id="' + it.id + '">编辑</button>'
        + '<button type="button" class="btn sm danger" data-act="del-item" data-id="' + it.id + '">删除</button>'
        + '</div>';
      return '<tr>' + cells + '<td>' + ops + '</td></tr>';
    }).join('') || '<tr><td colspan="' + (CONFIG.columns.length + 1) + '" class="empty">暂无' + esc(CONFIG.itemLabel) + '，点击右上角「+ 新增' + esc(CONFIG.itemLabel) + '」添加</td></tr>';
    return '<div class="panel"><div class="panel-title"><h2>' + esc(CONFIG.itemPlural) + '</h2><span>共 ' + state.items.length + ' 个' + esc(CONFIG.itemLabel) + '</span></div><div class="tbl-wrap"><table><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }
  function scopeText(scope) {
    if (!scope || scope === 'all') return '全部' + CONFIG.itemLabel;
    var it = state.items.filter(function (x) { return String(x.id) === String(scope); })[0];
    return it ? it.name : ('#' + scope);
  }
  function renderTasks() {
    var rows = state.tasks.map(function (t) {
      var n = Math.max(0, Math.min(100, Number(t.progress) || 0));
      var cls = t.status === '已完成' ? '' : ' warm';
      return '<tr><td>' + esc(t.name) + '</td><td>' + esc(t.type) + '</td><td>' + esc(scopeText(t.scope)) + '</td><td>' + taskStatusPill(t.status) + '</td>'
        + '<td><div class="bar-wrap"><div class="bar' + cls + '"><i style="width:' + n + '%"></i></div><span class="bar-num">' + n + '%</span></div></td>'
        + '<td>' + Number(t.found || 0) + '</td><td style="color:var(--muted)">' + esc(t.created_at) + '</td><td style="color:var(--muted)">' + esc(t.finished_at || '—') + '</td></tr>';
    }).join('') || '<tr><td colspan="8" class="empty">暂无' + esc(CONFIG.taskLabel) + '，点击右上角「发起' + esc(CONFIG.taskLabel) + '」创建</td></tr>';
    return '<div class="panel"><div class="panel-title"><h2>' + esc(CONFIG.taskPlural) + '</h2><span>共 ' + state.tasks.length + ' 个任务</span></div><div class="tbl-wrap"><table><thead><tr><th>任务名称</th><th>类型</th><th>' + esc(CONFIG.scopeLabel) + '</th><th>状态</th><th>进度</th><th>发现' + esc(CONFIG.riskLabel) + '</th><th>创建时间</th><th>完成时间</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }
  function riskActionBtn(r, target, label) {
    return '<button type="button" class="btn sm" data-act="risk-status" data-id="' + r.id + '" data-status="' + esc(target) + '">' + esc(label) + '</button>';
  }
  function renderRisks() {
    var chips = [{ lv: 'all', label: '全部' }].concat(CONFIG.riskLevels.map(function (lv) { return { lv: lv, label: lv }; })).map(function (c) {
      var count = c.lv === 'all' ? state.risks.length : state.risks.filter(function (r) { return r.level === c.lv; }).length;
      return '<button type="button" class="chip' + (state.filterLevel === c.lv ? ' active' : '') + '" data-act="filter-level" data-level="' + esc(c.lv) + '">' + esc(c.label) + ' ' + count + '</button>';
    }).join('');
    var list = state.risks.filter(function (r) { return state.filterLevel === 'all' || r.level === state.filterLevel; });
    var cards = list.map(function (r) {
      var btns = '';
      if (r.status === flow.open) btns += riskActionBtn(r, flow.doing, CONFIG.riskActions.start);
      if (r.status === flow.doing) btns += riskActionBtn(r, flow.done, CONFIG.riskActions.finish);
      if (r.status === flow.open || r.status === flow.doing) btns += riskActionBtn(r, flow.ignored, CONFIG.riskActions.ignore);
      if (r.status === flow.done || r.status === flow.ignored) btns += riskActionBtn(r, flow.open, CONFIG.riskActions.reopen);
      btns += '<button type="button" class="btn sm danger" data-act="del-risk" data-id="' + r.id + '">删除</button>';
      return '<div class="risk-card"><div class="risk-head">' + levelPill(r.level) + riskStatusPill(r.status) + '<span class="risk-title">' + esc(r.title) + '</span>'
        + (r.ref ? '<span class="pill gray">' + esc(r.ref) + '</span>' : '') + '</div>'
        + '<div class="risk-meta">' + esc(r.item_name) + ' · 发现于 ' + esc(r.created_at) + '</div>'
        + '<div class="risk-detail">' + esc(r.detail) + '</div>'
        + '<div class="risk-sug">建议：' + esc(r.suggestion || '—') + '</div>'
        + '<div class="actions">' + btns + '</div></div>';
    }).join('') || '<div class="empty">当前筛选下暂无' + esc(CONFIG.riskLabel) + '</div>';
    return '<div class="chips">' + chips + '</div>' + cards;
  }
  function renderView() {
    var v = el('view');
    if (state.tab === 'items') { v.innerHTML = renderItems(); return; }
    if (state.tab === 'tasks') { v.innerHTML = renderTasks(); return; }
    if (state.tab === 'risks') { v.innerHTML = renderRisks(); return; }
    v.innerHTML = renderOverview();
  }

  // ---------- 弹窗（独立挂载，轮询刷新不打断输入） ----------
  function openItemModal(item) {
    state.modal = { type: 'item', id: item ? item.id : null };
    var fields = CONFIG.fields.map(function (f) {
      var val = item && item[f.key] !== undefined && item[f.key] !== null ? item[f.key] : (f.type === 'select' && f.options && f.options.length ? f.options[0] : '');
      if (f.type === 'select') {
        var opts = (f.options || []).map(function (o) {
          return '<option value="' + esc(o) + '"' + (String(val) === String(o) ? ' selected' : '') + '>' + esc(o) + '</option>';
        }).join('');
        return '<div class="field"><label>' + esc(f.label) + '</label><select data-field="' + esc(f.key) + '">' + opts + '</select></div>';
      }
      return '<div class="field"><label>' + esc(f.label) + (f.required ? ' *' : '') + '</label><input data-field="' + esc(f.key) + '" value="' + esc(val) + '" placeholder="' + esc(f.placeholder || '') + '" /></div>';
    }).join('');
    el('modalRoot').innerHTML = '<div class="modal-mask"><div class="modal"><h3>' + (item ? '编辑' : '新增') + esc(CONFIG.itemLabel) + '</h3>' + fields
      + '<div class="modal-foot"><button type="button" class="btn ghost" data-act="modal-close">取消</button><button type="button" class="btn primary" data-act="modal-save">保存</button></div></div></div>';
  }
  function openTaskModal() {
    state.modal = { type: 'task' };
    var types = CONFIG.taskTypes.map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + '</option>'; }).join('');
    var scopes = '<option value="all">全部' + esc(CONFIG.itemLabel) + '（' + state.items.length + '）</option>' + state.items.map(function (it) {
      return '<option value="' + it.id + '">' + esc(it.name) + '</option>';
    }).join('');
    el('modalRoot').innerHTML = '<div class="modal-mask"><div class="modal"><h3>发起' + esc(CONFIG.taskLabel) + '</h3>'
      + '<div class="field"><label>任务名称（留空自动生成）</label><input data-field="name" placeholder="如 每日' + esc(CONFIG.taskVerb) + '" /></div>'
      + '<div class="field"><label>任务类型</label><select data-field="type">' + types + '</select></div>'
      + '<div class="field"><label>' + esc(CONFIG.scopeLabel) + '</label><select data-field="scope">' + scopes + '</select></div>'
      + '<div class="modal-foot"><button type="button" class="btn ghost" data-act="modal-close">取消</button><button type="button" class="btn primary" data-act="modal-save">开始' + esc(CONFIG.taskVerb) + '</button></div></div></div>';
  }
  function closeModal() {
    state.modal = null;
    el('modalRoot').innerHTML = '';
  }
  function collectFields() {
    var out = {};
    var nodes = el('modalRoot').querySelectorAll('[data-field]');
    for (var i = 0; i < nodes.length; i++) out[nodes[i].getAttribute('data-field')] = nodes[i].value;
    return out;
  }
  function saveModal() {
    if (!state.modal) return;
    var values = collectFields();
    if (state.modal.type === 'item') {
      var payload = {};
      Object.keys(values).forEach(function (k) { payload[k] = typeof values[k] === 'string' ? values[k].trim() : values[k]; });
      if (!payload.name) { toast(CONFIG.itemLabel + '名称不能为空', 'err'); return; }
      var missing = null;
      CONFIG.fields.forEach(function (f) { if (f.required && !payload[f.key]) missing = f.label; });
      if (missing) { toast(missing + '不能为空', 'err'); return; }
      var id = state.modal.id;
      closeModal();
      saveItem(id, payload).then(function () { toast(id ? '已保存修改' : '已新增' + CONFIG.itemLabel, 'ok'); }).catch(function (e) { toast(e.message, 'err'); });
      return;
    }
    var type = values.type || CONFIG.taskTypes[0];
    var taskPayload = { name: (values.name || '').trim(), type: type, scope: values.scope || 'all' };
    closeModal();
    createTask(taskPayload).then(function () { return refresh(); }).catch(function (e) { toast(e.message, 'err'); });
  }

  // ---------- 任务轮询：有排队中/执行中任务时定时刷新 ----------
  function syncPoll() {
    var running = state.tasks.some(function (t) { return t.status === '排队中' || t.status === '执行中'; });
    if (running && !state.pollTimer) {
      state.pollTimer = setInterval(function () { refresh().catch(function () {}); }, 1400);
    } else if (!running && state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  // ---------- 事件委托 ----------
  document.addEventListener('click', function (ev) {
    var node = ev.target;
    while (node && node !== document && !(node.getAttribute && node.getAttribute('data-act'))) node = node.parentNode;
    if (!node || node === document) return;
    var act = node.getAttribute('data-act');
    var id = node.getAttribute('data-id');
    if (act === 'tab') {
      state.tab = node.getAttribute('data-tab');
      try { localStorage.setItem('ma:backend:tab', state.tab); } catch (e) { /* 忽略存储不可用 */ }
      render();
    } else if (act === 'new-item') {
      openItemModal(null);
    } else if (act === 'edit-item') {
      var it = state.items.filter(function (x) { return String(x.id) === String(id); })[0];
      if (it) openItemModal(it);
    } else if (act === 'del-item') {
      removeItem(id).then(function () { toast('已删除' + CONFIG.itemLabel, 'ok'); }).catch(function (e) { toast(e.message, 'err'); });
    } else if (act === 'run-item') {
      var item = state.items.filter(function (x) { return String(x.id) === String(id); })[0];
      var singleType = CONFIG.taskTypes[CONFIG.taskTypes.length - 1] || CONFIG.taskTypes[0];
      var name = (item ? item.name + ' ' : '') + singleType;
      createTask({ name: name, type: singleType, scope: String(id) }).catch(function (e) { toast(e.message, 'err'); });
    } else if (act === 'new-task') {
      openTaskModal();
    } else if (act === 'risk-status') {
      changeRiskStatus(id, node.getAttribute('data-status')).then(function () { toast('状态已更新', 'ok'); }).catch(function (e) { toast(e.message, 'err'); });
    } else if (act === 'del-risk') {
      removeRisk(id).then(function () { toast('已删除' + CONFIG.riskLabel, 'ok'); }).catch(function (e) { toast(e.message, 'err'); });
    } else if (act === 'filter-level') {
      state.filterLevel = node.getAttribute('data-level');
      renderView();
    } else if (act === 'modal-close') {
      closeModal();
    } else if (act === 'modal-save') {
      saveModal();
    }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && state.modal) closeModal();
  });

  // ---------- 启动：先探测真实后端，再决定模式 ----------
  function boot() {
    var saved = 'overview';
    try { saved = localStorage.getItem('ma:backend:tab') || 'overview'; } catch (e1) { saved = 'overview'; }
    if (['overview', 'items', 'tasks', 'risks'].indexOf(saved) >= 0) state.tab = saved;
    req('/api/health').then(function (h) {
      LIVE = !!(h && h.backend === true);
    }).catch(function () { LIVE = false; }).then(function () {
      if (!LIVE) {
        initDemo();
        var banner = el('banner');
        banner.className = 'banner show';
        banner.innerHTML = '<span>当前为<b>在线演示模式</b>（内置种子数据 + 浏览器本地模拟，刷新后重置）。导出项目后在本地执行 <code>npm install</code> → <code>npm start</code>，访问 <code>localhost:4000</code> 即可连接真实后端（Express + SQLite 持久化）。</span>';
      }
      var badge = el('modeBadge');
      badge.className = 'badge-mode' + (LIVE ? ' live' : '');
      badge.textContent = LIVE ? '已连接真实后端' : '在线演示模式';
      return refresh();
    }).catch(function (e) { toast('加载失败：' + e.message, 'err'); });
  }
  boot();
`;

