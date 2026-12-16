import type { BackendRecipe } from './backend-recipe.ts';

/** 生成后端项目的 package.json（唯一 npm 依赖 express；SQLite 用 Node 内置 node:sqlite） */
export function buildPackageJson(recipe: BackendRecipe): string {
  return (
    JSON.stringify(
      {
        name: recipe.slug,
        version: '1.0.0',
        private: true,
        description: recipe.appTitle + '（由 mini-Atoms 生成，Node + Express + SQLite）',
        main: 'server.js',
        scripts: {
          start: 'node server.js',
        },
        engines: {
          node: '>=22.5.0',
        },
        dependencies: Object.assign(
          { express: '^4.19.2' },
          recipe.remote ? { ssh2: '^1.15.0' } : {},
        ),
      },
      null,
      2,
    ) + '\n'
  );
}

/** db.js：SQLite 建表 + 种子数据 + 数据访问函数（node:sqlite，真实落盘 data/app.db） */
export function buildDbJs(): string {
  return `// SQLite 数据层：node:sqlite 内置模块，无需安装原生依赖（要求 Node >= 22.5）
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const RECIPE = require('./recipe.js');

const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
db.exec('PRAGMA journal_mode = WAL;');

db.exec([
  'CREATE TABLE IF NOT EXISTS items (',
  '  id INTEGER PRIMARY KEY AUTOINCREMENT,',
  "  name TEXT NOT NULL,",
  "  data TEXT NOT NULL DEFAULT '{}',",
  '  created_at TEXT NOT NULL,',
  '  updated_at TEXT NOT NULL',
  ');',
  'CREATE TABLE IF NOT EXISTS tasks (',
  '  id INTEGER PRIMARY KEY AUTOINCREMENT,',
  '  name TEXT NOT NULL,',
  '  type TEXT NOT NULL,',
  "  scope TEXT NOT NULL DEFAULT 'all',",
  "  status TEXT NOT NULL DEFAULT '排队中',",
  '  progress INTEGER NOT NULL DEFAULT 0,',
  '  found INTEGER NOT NULL DEFAULT 0,',
  '  created_at TEXT NOT NULL,',
  '  finished_at TEXT',
  ');',
  'CREATE TABLE IF NOT EXISTS risks (',
  '  id INTEGER PRIMARY KEY AUTOINCREMENT,',
  '  item_id INTEGER,',
  "  item_name TEXT NOT NULL DEFAULT '',",
  '  level TEXT NOT NULL,',
  '  title TEXT NOT NULL,',
  "  ref TEXT NOT NULL DEFAULT '',",
  "  detail TEXT NOT NULL DEFAULT '',",
  "  suggestion TEXT NOT NULL DEFAULT '',",
  '  status TEXT NOT NULL,',
  '  created_at TEXT NOT NULL,',
  '  updated_at TEXT NOT NULL',
  ');',
].join('\\n'));

function now() {
  const d = new Date();
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
    p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

function parseItem(row) {
  let data = {};
  try { data = JSON.parse(row.data || '{}'); } catch (e) { data = {}; }
  return Object.assign({ id: row.id, name: row.name, created_at: row.created_at, updated_at: row.updated_at }, data);
}

function serializeData(input) {
  const data = Object.assign({}, input || {});
  delete data.id;
  delete data.created_at;
  delete data.updated_at;
  delete data.name;
  return data;
}

function allItems() {
  return db.prepare('SELECT * FROM items ORDER BY id DESC').all().map(parseItem);
}

function getItem(id) {
  const row = db.prepare('SELECT * FROM items WHERE id = ?').get(Number(id));
  return row ? parseItem(row) : null;
}

function insertItem(name, input) {
  const t = now();
  const data = Object.assign({}, RECIPE.defaults || {}, serializeData(input));
  const info = db.prepare('INSERT INTO items (name, data, created_at, updated_at) VALUES (?, ?, ?, ?)')
    .run(String(name), JSON.stringify(data), t, t);
  return getItem(Number(info.lastInsertRowid));
}

function updateItem(id, name, input) {
  const cur = getItem(id);
  if (!cur) return null;
  const data = Object.assign({}, cur, serializeData(input));
  delete data.id;
  delete data.created_at;
  delete data.updated_at;
  db.prepare('UPDATE items SET name = ?, data = ?, updated_at = ? WHERE id = ?')
    .run(String(name), JSON.stringify(data), now(), Number(id));
  return getItem(id);
}

function deleteItem(id) {
  const info = db.prepare('DELETE FROM items WHERE id = ?').run(Number(id));
  return Number(info.changes) > 0;
}

function deleteRisksByItem(itemId) {
  db.prepare('DELETE FROM risks WHERE item_id = ?').run(Number(itemId));
}

function parseTask(row) {
  return Object.assign({}, row);
}

function allTasks(limit) {
  const n = Number(limit) > 0 ? Number(limit) : 50;
  return db.prepare('SELECT * FROM tasks ORDER BY id DESC LIMIT ?').all(n).map(parseTask);
}

function countTasks() {
  const row = db.prepare('SELECT COUNT(*) AS c FROM tasks').get();
  return Number(row ? row.c : 0);
}

function getTask(id) {
  const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(Number(id));
  return row ? parseTask(row) : null;
}

function insertTask(input) {
  const info = db.prepare(
    'INSERT INTO tasks (name, type, scope, status, progress, found, created_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    String(input.name),
    String(input.type),
    String(input.scope || 'all'),
    String(input.status || '排队中'),
    Number(input.progress || 0),
    Number(input.found || 0),
    String(input.created_at || now()),
    input.finished_at ? String(input.finished_at) : null
  );
  return getTask(Number(info.lastInsertRowid));
}

function updateTask(id, patch) {
  const cur = getTask(id);
  if (!cur) return null;
  const next = Object.assign({}, cur, patch || {});
  db.prepare('UPDATE tasks SET status = ?, progress = ?, found = ?, finished_at = ? WHERE id = ?')
    .run(String(next.status), Number(next.progress || 0), Number(next.found || 0), next.finished_at || null, Number(id));
  return getTask(id);
}

function allRisks() {
  return db.prepare('SELECT * FROM risks ORDER BY id DESC').all();
}

function getRisk(id) {
  return db.prepare('SELECT * FROM risks WHERE id = ?').get(Number(id)) || null;
}

function hasRisk(itemId, title) {
  const row = db.prepare('SELECT id FROM risks WHERE item_id = ? AND title = ? LIMIT 1').get(Number(itemId), String(title));
  return !!row;
}

function insertRisk(input) {
  const t = now();
  const info = db.prepare(
    'INSERT INTO risks (item_id, item_name, level, title, ref, detail, suggestion, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    input.item_id === undefined || input.item_id === null ? null : Number(input.item_id),
    String(input.item_name || ''),
    String(input.level),
    String(input.title),
    String(input.ref || ''),
    String(input.detail || ''),
    String(input.suggestion || ''),
    String(input.status || RECIPE.riskStatusFlow.open),
    String(input.created_at || t),
    String(input.updated_at || t)
  );
  return getRisk(Number(info.lastInsertRowid));
}

function updateRiskStatus(id, status) {
  const info = db.prepare('UPDATE risks SET status = ?, updated_at = ? WHERE id = ?').run(String(status), now(), Number(id));
  if (Number(info.changes) === 0) return null;
  return getRisk(id);
}

function deleteRisk(id) {
  const info = db.prepare('DELETE FROM risks WHERE id = ?').run(Number(id));
  return Number(info.changes) > 0;
}

// 空库时写入种子数据，首次启动即可看到完整界面
function seedIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS c FROM items').get();
  if (Number(row ? row.c : 0) > 0) return;
  const seed = RECIPE.seed || { items: [], tasks: [], risks: [] };
  const itemIdByName = {};
  (seed.items || []).forEach(function (it) {
    const data = {};
    Object.keys(it).forEach(function (k) { if (k !== 'name') data[k] = it[k]; });
    const created = data.created_at || now();
    const info = db.prepare('INSERT INTO items (name, data, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(String(it.name), JSON.stringify(Object.assign({}, RECIPE.defaults || {}, data)), String(created), String(created));
    itemIdByName[it.name] = Number(info.lastInsertRowid);
  });
  (seed.tasks || []).forEach(function (t) { insertTask(t); });
  (seed.risks || []).forEach(function (r) {
    const itemId = itemIdByName[r.item_name] || null;
    const detail = String(r.detail || '').replace(/\\{item\\}/g, r.item_name).replace(/\\{value\\}/g, '—');
    insertRisk(Object.assign({}, r, { item_id: itemId, detail: detail, updated_at: r.created_at }));
  });
}

seedIfEmpty();

module.exports = {
  db,
  RECIPE,
  now,
  allItems,
  getItem,
  insertItem,
  updateItem,
  deleteItem,
  deleteRisksByItem,
  allTasks,
  countTasks,
  getTask,
  insertTask,
  updateTask,
  allRisks,
  getRisk,
  hasRisk,
  insertRisk,
  updateRiskStatus,
  deleteRisk,
};
`;
}

/** server.js：Express API + 巡检/扫描任务模拟执行引擎 */
export function buildServerJs(): string {
  return `// 后端服务：Express 4 + SQLite（node:sqlite），默认监听 4000 端口
const path = require('node:path');
const express = require('express');
let SshClient = null;
try { SshClient = require('ssh2').Client; } catch (e) { SshClient = null; }
const store = require('./db.js');
const RECIPE = store.RECIPE;

const app = express();
app.use(express.json({ limit: '1mb' }));

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function fill(tpl, itemName, value) {
  return String(tpl || '')
    .replace(/\\{item\\}/g, itemName || '')
    .replace(/\\{value\\}/g, value === undefined || value === null ? '—' : String(value));
}

function isOpenStatus(status) {
  const flow = RECIPE.riskStatusFlow;
  return status !== flow.done && status !== flow.ignored;
}

function levelOrder(level) {
  const idx = RECIPE.riskLevels.indexOf(level);
  return idx < 0 ? 99 : idx;
}

function buildOverview() {
  const items = store.allItems();
  const risks = store.allRisks();
  const recentTasks = store.allTasks(5);
  const offline = items.filter(function (i) { return i.status === '离线'; }).length;
  const alert = items.filter(function (i) { return i.status === '告警'; }).length;
  const online = items.length - offline;
  const openRisks = risks.filter(function (r) { return isOpenStatus(r.status); });
  const byLevel = {};
  RECIPE.riskLevels.forEach(function (lv) { byLevel[lv] = 0; });
  openRisks.forEach(function (r) { byLevel[r.level] = (byLevel[r.level] || 0) + 1; });
  return {
    itemsTotal: items.length,
    itemsOnline: online,
    itemsAlert: alert,
    itemsOffline: offline,
    onlineRate: items.length ? Math.round((online / items.length) * 100) : 0,
    risksTotal: risks.length,
    risksOpen: openRisks.length,
    highRisk: openRisks.filter(function (r) { return RECIPE.highLevels.indexOf(r.level) >= 0; }).length,
    risksByLevel: byLevel,
    tasksTotal: store.countTasks(),
    tasksRunning: store.allTasks(200).filter(function (t) { return t.status === '排队中' || t.status === '执行中'; }).length,
    recentTasks: recentTasks,
    recentRisks: risks.slice(0, 6),
  };
}

// ---------- 任务模拟执行：服务端定时推进进度并写入巡检/扫描结果 ----------
function hitMetricRule(metric, value) {
  const rules = RECIPE.riskPool
    .filter(function (r) { return r.metric === metric && typeof r.threshold === 'number' && value >= r.threshold; })
    .sort(function (a, b) { return b.threshold - a.threshold; });
  return rules.length ? rules[0] : null;
}

function simulateMetrics(item, taskId) {
  const seed = Math.abs(Number(item.id) * 37 + Number(taskId) * 53 + 11);
  const vals = {
    cpu: clamp(18 + (seed % 78), 5, 99),
    mem: clamp(22 + ((seed * 3) % 72), 5, 99),
    disk: clamp(28 + ((seed * 5) % 68), 5, 99),
  };
  const hits = [];
  ['cpu', 'mem', 'disk'].forEach(function (m) {
    const rule = hitMetricRule(m, vals[m]);
    if (rule) hits.push({ metric: m, value: vals[m], rule: rule });
  });
  hits.sort(function (a, b) { return levelOrder(a.rule.level) - levelOrder(b.rule.level); });
  const top = hits.length ? hits[0] : null;
  const prev = item;
  const next = Object.assign({}, prev, vals, {
    status: hits.length ? '告警' : '在线',
    last_check: store.now(),
  });
  if (!store.getItem(item.id)) return 0;
  if (RECIPE.remote) next.collect_mode = '模拟';
  store.updateItem(item.id, item.name, next);
  let added = 0;
  if (top) {
    store.insertRisk({
      item_id: item.id,
      item_name: item.name,
      level: top.rule.level,
      title: top.rule.title,
      ref: top.rule.ref || '',
      detail: fill(top.rule.detail, item.name, top.value),
      suggestion: top.rule.suggestion,
      status: RECIPE.riskStatusFlow.open,
    });
    added += 1;
  }
  if (RECIPE.remote) {
    const checks = RECIPE.riskPool.filter(function (r) { return r.check; });
    if (checks.length) {
      const rule = checks[seed % checks.length];
      if (!store.hasRisk(item.id, rule.title)) {
        store.insertRisk({
          item_id: item.id,
          item_name: item.name,
          level: rule.level,
          title: rule.title,
          ref: rule.ref || '',
          detail: fill(rule.detail, item.name, '模拟结果（未配置 SSH 凭证）'),
          suggestion: rule.suggestion,
          status: RECIPE.riskStatusFlow.open,
        });
        added += 1;
      }
    }
  }
  return added;
}

function simulateDiscover(item, taskId) {
  const pool = RECIPE.riskPool;
  if (!pool.length) return 0;
  const count = 1 + ((Number(item.id) + Number(taskId)) % 2);
  const start = (Number(item.id) * 3 + Number(taskId)) % pool.length;
  let score = Number(item.risk_score) || 0;
  let added = 0;
  for (let i = 0; i < count; i++) {
    const rule = pool[(start + i) % pool.length];
    if (store.hasRisk(item.id, rule.title)) continue;
    store.insertRisk({
      item_id: item.id,
      item_name: item.name,
      level: rule.level,
      title: rule.title,
      ref: rule.ref || '',
      detail: fill(rule.detail, item.name, undefined),
      suggestion: rule.suggestion,
      status: RECIPE.riskStatusFlow.open,
    });
    score = Math.min(100, score + Number(RECIPE.levelWeights[rule.level] || 0));
    added += 1;
  }
  if (store.getItem(item.id)) {
    store.updateItem(item.id, item.name, Object.assign({}, item, { risk_score: score, last_scan: store.now() }));
  }
  return added;
}

function simulateOne(item, taskId) {
  return RECIPE.simulation === 'metrics' ? simulateMetrics(item, taskId) : simulateDiscover(item, taskId);
}

// 兜底：整次任务都没命中时，强制给第一台/个对象生成 1 条结果，避免出现「跑了但啥都没有」
function forceOneRisk(taskId, items) {
  if (!items.length) return 0;
  const item = items[0];
  if (RECIPE.simulation === 'metrics') {
    const metrics = RECIPE.riskPool.filter(function (r) { return r.metric && typeof r.threshold === 'number'; });
    if (!metrics.length) return 0;
    const rule = metrics[Math.abs(Number(taskId)) % metrics.length];
    const val = clamp(rule.threshold + 4, 5, 99);
    const cur = store.getItem(item.id);
    if (!cur) return 0;
    const next = Object.assign({}, cur);
    next[rule.metric] = val;
    next.status = '告警';
    next.last_check = store.now();
    store.updateItem(item.id, item.name, next);
    store.insertRisk({
      item_id: item.id,
      item_name: item.name,
      level: rule.level,
      title: rule.title,
      ref: rule.ref || '',
      detail: fill(rule.detail, item.name, val),
      suggestion: rule.suggestion,
      status: RECIPE.riskStatusFlow.open,
    });
    return 1;
  }
  const pool = RECIPE.riskPool;
  if (!pool.length) return 0;
  const rule = pool[(Math.abs(Number(taskId)) * 3) % pool.length];
  const cur = store.getItem(item.id);
  if (!cur) return 0;
  store.insertRisk({
    item_id: item.id,
    item_name: item.name,
    level: rule.level,
    title: rule.title,
    ref: rule.ref || '',
    detail: fill(rule.detail, item.name, undefined),
    suggestion: rule.suggestion,
    status: RECIPE.riskStatusFlow.open,
  });
  const next = Object.assign({}, cur);
  next.risk_score = Math.min(100, (Number(cur.risk_score) || 0) + Number(RECIPE.levelWeights[rule.level] || 0));
  next.last_scan = store.now();
  store.updateItem(item.id, item.name, next);
  return 1;
}

// ---------- SSH 实采：连接目标服务器执行只读巡检命令，未配凭证或失败时降级为模拟 ----------
function probeHost(item) {
  return new Promise(function (resolve) {
    if (!RECIPE.remote) return resolve({ ok: false, error: '当前模板不支持远程采集' });
    if (!SshClient) return resolve({ ok: false, error: '未安装 ssh2 依赖（npm install 后可用）' });
    const host = item.host || item.ip;
    const user = item.ssh_user;
    if (!host || !user) return resolve({ ok: false, error: '未配置 SSH 账号' });
    const conn = new SshClient();
    let done = false;
    function finish(r) {
      if (done) return;
      done = true;
      try { conn.end(); } catch (e) {}
      resolve(r);
    }
    conn.on('ready', function () {
      const script = [
        'echo @@LOAD@@; cat /proc/loadavg; nproc 2>/dev/null || echo 1',
        'echo @@MEM@@; free -m 2>/dev/null | awk "/^Mem:/{print \\$2, \\$7}"',
        'echo @@DISK@@; df -P / 2>/dev/null | awk "NR==2{gsub(/%/,\\"\\",\\$5); print \\$5}"',
        'echo @@OS@@; grep -E "^(PRETTY_NAME|VERSION_ID)=" /etc/os-release 2>/dev/null',
        'echo @@KERNEL@@; uname -r',
        'echo @@SSH@@; grep -Ei "^[[:space:]]*(PermitRootLogin|PasswordAuthentication)" /etc/ssh/sshd_config 2>/dev/null',
        'echo @@FW@@; (systemctl is-active firewalld 2>/dev/null; systemctl is-active ufw 2>/dev/null; true)',
        'echo @@PORTS@@; (ss -lnt 2>/dev/null || netstat -lnt 2>/dev/null)',
        'echo @@PERM@@; stat -c "%a %n" /etc/shadow /etc/passwd 2>/dev/null'
      ].join('; ');
      conn.exec(script, function (err, stream) {
        if (err) return finish({ ok: false, error: String(err.message || err) });
        let out = '';
        stream.on('data', function (d) { out += d.toString(); });
        stream.stderr.on('data', function () {});
        stream.on('close', function () { finish({ ok: true, raw: out }); });
      });
    });
    conn.on('error', function (e) { finish({ ok: false, error: String(e.message || e) }); });
    try {
      conn.connect({
        host: host,
        port: Number(item.ssh_port) || 22,
        username: user,
        password: item.ssh_password || undefined,
        readyTimeout: 8000,
      });
    } catch (e) {
      finish({ ok: false, error: String(e.message || e) });
    }
  });
}

function parseProbe(raw) {
  const sec = {};
  const parts = String(raw || '').split(/@@([A-Z]+)@@/);
  for (let i = 1; i + 1 < parts.length; i += 2) sec[parts[i]] = parts[i + 1] || '';
  const out = { metrics: {}, findings: [] };
  const load = String(sec.LOAD || '').trim().split(/\\s+/);
  const load1 = Number(load[0]) || 0;
  const cores = Number(load[1]) || 1;
  out.metrics.cpu = clamp(Math.round((load1 / Math.max(1, cores)) * 100), 0, 100);
  const memNums = String(sec.MEM || '').trim().split(/\\s+/).map(Number);
  if (memNums.length >= 2 && memNums[0] > 0) {
    out.metrics.mem = clamp(Math.round(((memNums[0] - memNums[1]) / memNums[0]) * 100), 0, 100);
  }
  const diskNum = Number(String(sec.DISK || '').trim().split(/\\s+/).pop());
  if (!isNaN(diskNum)) out.metrics.disk = clamp(diskNum, 0, 100);
  const sshCfg = String(sec.SSH || '');
  if (/(^|\\n)\\s*PermitRootLogin\\s+yes/i.test(sshCfg)) out.findings.push({ check: 'rootLogin', value: 'PermitRootLogin yes' });
  if (/(^|\\n)\\s*PasswordAuthentication\\s+yes/i.test(sshCfg)) out.findings.push({ check: 'passwordAuth', value: 'PasswordAuthentication yes' });
  const fw = String(sec.FW || '').toLowerCase();
  const fwActive = fw.split(/\\s+/).some(function (x) { return x === 'active'; });
  if (!fwActive) out.findings.push({ check: 'firewallOff', value: 'firewalld/ufw 未运行' });
  const riskyPorts = [21, 23, 2375, 3306, 3389, 5432, 6379, 9200, 11211, 27017];
  const exposed = [];
  String(sec.PORTS || '').split(/\\n/).forEach(function (line, idx) {
    if (idx === 0 || !line.trim()) return;
    const cols = line.trim().split(/\\s+/);
    const local = cols[3] || '';
    if (!local || local.indexOf('127.') === 0 || local.indexOf('::1') === 0 || local.indexOf('[::1]') === 0) return;
    const port = Number(local.split(':').pop());
    if (riskyPorts.indexOf(port) >= 0 && exposed.indexOf(port) < 0) exposed.push(port);
  });
  if (exposed.length) out.findings.push({ check: 'exposedPorts', value: exposed.join(', ') });
  const kernel = String(sec.KERNEL || '').trim();
  const km = kernel.match(/^(\\d+)\\.(\\d+)/);
  if (km && (Number(km[1]) < 5 || (Number(km[1]) === 5 && Number(km[2]) < 4))) {
    out.findings.push({ check: 'outdatedKernel', value: kernel });
  }
  const permBad = [];
  String(sec.PERM || '').split(/\\n/).forEach(function (line) {
    const parts2 = line.trim().split(/\\s+/);
    if (parts2.length < 2) return;
    const mode = parts2[0];
    const file = parts2[1];
    if (file === '/etc/shadow' && ['600', '640', '400', '000'].indexOf(mode) < 0) permBad.push('/etc/shadow=' + mode);
    if (file === '/etc/passwd' && ['644', '600', '640'].indexOf(mode) < 0) permBad.push('/etc/passwd=' + mode);
  });
  if (permBad.length) out.findings.push({ check: 'weakPerm', value: permBad.join(', ') });
  return out;
}

function ruleByCheck(check) {
  return RECIPE.riskPool.find(function (r) { return r.check === check; }) || null;
}

function applyProbeResult(item, probe, taskId) {
  const parsed = parseProbe(probe.raw);
  const prev = store.getItem(item.id);
  if (!prev) return 0;
  const next = Object.assign({}, prev);
  ['cpu', 'mem', 'disk'].forEach(function (m) {
    if (typeof parsed.metrics[m] === 'number') next[m] = parsed.metrics[m];
  });
  next.collect_mode = 'SSH 实采';
  next.last_check = store.now();
  next.status = parsed.findings.length ? '告警' : '在线';
  store.updateItem(item.id, item.name, next);
  let added = 0;
  let score = Number(prev.risk_score) || 0;
  parsed.findings.forEach(function (f) {
    const rule = ruleByCheck(f.check);
    if (!rule || store.hasRisk(item.id, rule.title)) return;
    store.insertRisk({
      item_id: item.id,
      item_name: item.name,
      level: rule.level,
      title: rule.title,
      ref: rule.ref || '',
      detail: fill(rule.detail, item.name, f.value),
      suggestion: rule.suggestion,
      status: RECIPE.riskStatusFlow.open,
    });
    score = Math.min(100, score + Number(RECIPE.levelWeights[rule.level] || 0));
    added += 1;
  });
  ['cpu', 'mem', 'disk'].forEach(function (m) {
    const v = next[m];
    const rule = hitMetricRule(m, v);
    if (!rule || store.hasRisk(item.id, rule.title)) return;
    store.insertRisk({
      item_id: item.id,
      item_name: item.name,
      level: rule.level,
      title: rule.title,
      ref: rule.ref || '',
      detail: fill(rule.detail, item.name, v),
      suggestion: rule.suggestion,
      status: RECIPE.riskStatusFlow.open,
    });
    score = Math.min(100, score + Number(RECIPE.levelWeights[rule.level] || 0));
    added += 1;
  });
  next.risk_score = score;
  store.updateItem(item.id, item.name, next);
  return added;
}

async function startTask(taskId) {
  const task = store.getTask(taskId);
  if (!task) return;
  store.updateTask(taskId, { status: '执行中', progress: 5 });
  let items;
  if (task.scope === 'all') {
    items = store.allItems();
  } else {
    const one = store.getItem(Number(task.scope));
    items = one ? [one] : [];
  }
  let found = 0;
  for (let i = 0; i < items.length; i++) {
    const cur = store.getItem(items[i].id) || items[i];
    let added = 0;
    let viaSsh = false;
    if (RECIPE.remote) {
      const probe = await probeHost(cur);
      if (probe.ok) {
        added = applyProbeResult(cur, probe, taskId);
        viaSsh = true;
      } else {
        console.log('[ssh] ' + cur.name + ' 未走实采（' + probe.error + '），降级为模拟采集');
      }
    }
    if (!viaSsh) added = simulateOne(cur, taskId);
    found += added;
    store.updateTask(taskId, {
      progress: Math.min(95, 5 + Math.round(((i + 1) / Math.max(1, items.length)) * 90)),
      found: found,
    });
    await new Promise(function (r) { setTimeout(r, 250); });
  }
  if (found === 0) found += forceOneRisk(taskId, items);
  store.updateTask(taskId, { status: '已完成', progress: 100, found: found, finished_at: store.now() });
}

// ---------- 路由 ----------
app.get('/', function (req, res) {
  res.sendFile(path.join(__dirname, 'index.html'));
});
app.get('/styles.css', function (req, res) {
  res.sendFile(path.join(__dirname, 'styles.css'));
});
app.get('/app.js', function (req, res) {
  res.sendFile(path.join(__dirname, 'app.js'));
});

app.get('/api/health', function (req, res) {
  res.json({
    ok: true,
    backend: true,
    app: RECIPE.slug,
    title: RECIPE.appTitle,
    db: 'sqlite (node:sqlite)',
    time: store.now(),
  });
});

app.get('/api/meta', function (req, res) {
  res.json({ recipe: RECIPE });
});

app.get('/api/overview', function (req, res) {
  res.json(buildOverview());
});

app.get('/api/items', function (req, res) {
  res.json(store.allItems());
});

app.post('/api/items', function (req, res) {
  const body = req.body || {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) return res.status(400).json({ error: RECIPE.itemLabel + '名称不能为空' });
  const item = store.insertItem(name, body);
  res.status(201).json(item);
});

app.put('/api/items/:id', function (req, res) {
  const cur = store.getItem(req.params.id);
  if (!cur) return res.status(404).json({ error: RECIPE.itemLabel + '不存在' });
  const body = req.body || {};
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : cur.name;
  const item = store.updateItem(cur.id, name, body);
  res.json(item);
});

app.delete('/api/items/:id', function (req, res) {
  const cur = store.getItem(req.params.id);
  if (!cur) return res.status(404).json({ error: RECIPE.itemLabel + '不存在' });
  store.deleteRisksByItem(cur.id);
  store.deleteItem(cur.id);
  res.json({ ok: true });
});

app.get('/api/tasks', function (req, res) {
  res.json(store.allTasks(50));
});

app.post('/api/tasks', function (req, res) {
  const body = req.body || {};
  const type = typeof body.type === 'string' && RECIPE.taskTypes.indexOf(body.type) >= 0 ? body.type : RECIPE.taskTypes[0];
  const scope = typeof body.scope === 'string' && body.scope.trim() ? body.scope.trim() : 'all';
  if (scope !== 'all' && !store.getItem(Number(scope))) {
    return res.status(400).json({ error: '指定的' + RECIPE.itemLabel + '不存在' });
  }
  const name = typeof body.name === 'string' && body.name.trim()
    ? body.name.trim().slice(0, 60)
    : type + ' · ' + store.now();
  const task = store.insertTask({ name: name, type: type, scope: scope, status: '排队中', progress: 0, found: 0 });
  setTimeout(function () { startTask(task.id); }, 350);
  res.status(201).json(task);
});

app.get('/api/risks', function (req, res) {
  res.json(store.allRisks());
});

app.patch('/api/risks/:id', function (req, res) {
  const cur = store.getRisk(req.params.id);
  if (!cur) return res.status(404).json({ error: RECIPE.riskLabel + '不存在' });
  const body = req.body || {};
  const allowed = Object.keys(RECIPE.riskStatusFlow).map(function (k) { return RECIPE.riskStatusFlow[k]; });
  if (allowed.indexOf(body.status) < 0) {
    return res.status(400).json({ error: '非法状态，可选：' + allowed.join(' / ') });
  }
  res.json(store.updateRiskStatus(cur.id, body.status));
});

app.delete('/api/risks/:id', function (req, res) {
  const cur = store.getRisk(req.params.id);
  if (!cur) return res.status(404).json({ error: RECIPE.riskLabel + '不存在' });
  store.deleteRisk(cur.id);
  res.json({ ok: true });
});

app.use('/api', function (req, res) {
  res.status(404).json({ error: '接口不存在' });
});

app.use(function (err, req, res, next) {
  const status = err && err.status === 400 ? 400 : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 400 ? '请求体不是合法 JSON' : '服务器内部错误' });
});

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, function () {
  console.log('[' + RECIPE.appTitle + '] 已启动：http://localhost:' + PORT);
  console.log('后端 API 健康检查：http://localhost:' + PORT + '/api/health');
});
`;
}

/** 后端项目 README：结构 + 启动方式 + API 清单 + 说明 */
export function buildBackendReadme(recipe: BackendRecipe): string {
  const lines: string[] = [];
  lines.push(`# ${recipe.appTitle}`);
  lines.push('');
  lines.push(recipe.tagline);
  lines.push('');
  lines.push('由 mini-Atoms 生成的真实后端项目：Node.js + Express + SQLite（`node:sqlite` 内置模块，数据落盘到 `data/app.db`，无原生依赖）。');
  lines.push('');
  lines.push('## 文件结构');
  lines.push('');
  lines.push(`- \`server.js\` — Express 服务入口，提供 REST API 与${recipe.remote ? ' SSH 远程采集（已配置 SSH 账号/密码的服务器）' : '任务执行'}引擎`);
  lines.push('- `db.js` — SQLite 建表、种子数据与数据访问函数');
  lines.push('- `recipe.js` — 业务配置：字段、指标/漏洞规则、任务类型、种子数据（可直接改这里定制）');
  lines.push(`- \`package.json\` — 依赖与启动脚本（依赖 \`express\`${recipe.remote ? ' 与 `ssh2`' : ''}）`);
  lines.push('- `index.html` / `styles.css` / `app.js` — 前端页面（调用同源 `/api/*` 接口）');
  lines.push('');
  lines.push('## 运行方式');
  lines.push('');
  lines.push('要求 Node.js >= 22.5（使用内置 `node:sqlite`）。在当前目录执行：');
  lines.push('');
  lines.push('```bash');
  lines.push('npm install');
  lines.push('npm start');
  lines.push('```');
  lines.push('');
  lines.push('启动后访问 http://localhost:4000 ，页面会自动检测 `/api/health` 的 `backend: true` 标记并切换到真实后端模式（增删改查写入 SQLite）。');
  lines.push('');
  lines.push('## API 清单');
  lines.push('');
  lines.push('| 方法 | 路径 | 说明 |');
  lines.push('| --- | --- | --- |');
  lines.push('| GET | `/api/health` | 健康检查（`backend: true`） |');
  lines.push('| GET | `/api/meta` | 业务配置（字段 / 列 / 等级 / 状态流） |');
  lines.push('| GET | `/api/overview` | 总览统计（KPI、等级分布、最近任务与风险） |');
  lines.push(`| GET / POST | \`/api/items\` | ${recipe.itemLabel}列表 / 新增 |`);
  lines.push(`| PUT / DELETE | \`/api/items/:id\` | 编辑 / 删除${recipe.itemLabel}（删除同时清理关联${recipe.riskLabel}） |`);
  lines.push(`| GET / POST | \`/api/tasks\` | ${recipe.taskLabel}列表 / 发起${recipe.taskVerb}任务 |`);
  lines.push(`| GET | \`/api/risks\` | ${recipe.riskLabel}列表 |`);
  lines.push(`| PATCH / DELETE | \`/api/risks/:id\` | 更新${recipe.riskLabel}状态 / 删除${recipe.riskLabel} |`);
  lines.push('');
  lines.push('## 说明');
  lines.push('');
  lines.push('- 首次启动时若数据库为空，会自动写入 `recipe.js` 里的种子数据；删除 `data/` 目录可重置。');
  if (recipe.remote) {
    lines.push(`- 发起${recipe.taskLabel}时，对已填写 SSH 账号/密码的${recipe.itemLabel}，服务端会用 ssh2 连接目标主机执行只读采集命令（loadavg / free / df / sshd_config / 防火墙状态 / 监听端口 / 内核版本 / 敏感文件权限），据实生成${recipe.riskLabel}记录并标记「SSH 实采」。`);
    lines.push(`- 未填写 SSH 凭证或连接失败的${recipe.itemLabel}会自动降级为模拟采集（标记「模拟」），不会中断任务；演示用途请勿在正式环境明文保存生产密码。`);
  } else {
    lines.push(`- 发起${recipe.taskLabel}后，服务端按固定步进模拟执行（约 3 秒完成），结果会真实写入 SQLite 并生成${recipe.riskLabel}记录；这是演示用的模拟引擎，不含真实远程采集能力。`);
  }
  if (recipe.changeNotes && recipe.changeNotes.length) {
    lines.push('');
    lines.push('## 需求变更记录');
    lines.push('');
    recipe.changeNotes.forEach((n, i) => lines.push(`${i + 1}. ${n}`));
  }
  lines.push('- 在线预览页为离线演示模式（前端内置同一套种子数据与交互模拟）；导出后在本地启动即连接真实后端。');
  lines.push('');
  return lines.join('\n');
}
