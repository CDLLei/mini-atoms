// S2 · 环境预检（零依赖，只用 Node 内置模块）
// 用法：node scripts/preflight.mjs
// 退出码：0 = 全部通过（允许 WARN）；1 = 存在 FAIL，不允许开工

import os from 'node:os';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const MB = 1024 * 1024;
const GB = 1024 * MB;
const rows = [];
let failed = 0;

function record(level, name, detail) {
  if (level === 'FAIL') failed += 1;
  rows.push({ level, name, detail });
}

function semverGte(v, min) {
  const a = String(v).replace(/^v/, '').split('.').map(Number);
  const b = String(min).split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return true;
}

function freePort(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', (err) => resolve({ port, free: false, code: err.code }));
    srv.once('listening', () => srv.close(() => resolve({ port, free: true })));
    srv.listen(port, '127.0.0.1');
  });
}

// 1. 运行时
const nodeV = process.version;
if (semverGte(nodeV, '20.0.0')) record('PASS', 'Node 版本', `${nodeV}（要求 ≥ 20）`);
else record('FAIL', 'Node 版本', `${nodeV} 低于 20，请升级`);

let npmV = 'unknown';
try {
  const { execSync } = await import('node:child_process');
  npmV = execSync('npm -v', { encoding: 'utf8' }).trim();
  if (semverGte(npmV, '10.0.0')) record('PASS', 'npm 版本', `${npmV}（要求 ≥ 10）`);
  else record('WARN', 'npm 版本', `${npmV} 偏低，建议 ≥ 10`);
} catch (e) {
  record('WARN', 'npm 版本', `读取失败：${e.message}`);
}

// 2. 内存
const free = os.freemem();
const total = os.totalmem();
const freeGB = (free / GB).toFixed(2);
const totalGB = (total / GB).toFixed(1);
if (free >= 6 * GB) record('PASS', '可用内存', `${freeGB} GB / 共 ${totalGB} GB（目标 ≥ 6 GB）`);
else if (free >= 4 * GB) record('WARN', '可用内存', `${freeGB} GB / 共 ${totalGB} GB（≥4 GB 可开工，但建议腾到 6 GB 以上）`);
else record('FAIL', '可用内存', `${freeGB} GB / 共 ${totalGB} GB 不足 4 GB，请先关闭 Docker / 浏览器标签等`);

// 3. 磁盘
try {
  const st = fs.statfsSync(path.resolve('.'));
  const freeDisk = st.bsize * st.bavail;
  if (freeDisk >= 5 * GB) record('PASS', '磁盘可用', `${(freeDisk / GB).toFixed(1)} GB（要求 ≥ 5 GB）`);
  else record('FAIL', '磁盘可用', `${(freeDisk / GB).toFixed(1)} GB 不足 5 GB`);
} catch (e) {
  record('WARN', '磁盘可用', `无法读取（${e.message}），请自行确认 ≥ 5 GB`);
}

// 4. 目录可写
try {
  const probe = path.join(path.resolve('.'), '.write-probe');
  fs.writeFileSync(probe, 'ok');
  fs.unlinkSync(probe);
  record('PASS', '目录可写', path.resolve('.'));
} catch (e) {
  record('FAIL', '目录可写', e.message);
}

// 5. 端口
let chosenPort = 3000;
const p3000 = await freePort(3000);
const p3100 = await freePort(3100);
if (p3000.free) record('PASS', '端口 3000', '空闲，将使用 3000');
else {
  record('WARN', '端口 3000', `被占用（${p3000.code}），改用 3100`);
  chosenPort = 3100;
  if (p3100.free) record('PASS', '端口 3100', '空闲');
  else record('FAIL', '端口 3100', '也被占用，请手工释放或改用 3200');
}

// 6. npm registry
const registry = process.env.npm_config_registry || 'https://registry.npmjs.org';
try {
  const res = await fetch(`${registry.replace(/\/$/, '')}/-/ping`, { signal: AbortSignal.timeout(6000) });
  if (res.ok) record('PASS', 'npm registry', `${registry} 可达（${res.status}）`);
  else record('WARN', 'npm registry', `${registry} 返回 ${res.status}`);
} catch (e) {
  record('FAIL', 'npm registry', `${registry} 不可达：${e.message}（可换 https://registry.npmmirror.com）`);
}

// 7. git
try {
  const { execSync } = await import('node:child_process');
  const gv = execSync('git --version', { encoding: 'utf8' }).trim();
  record('PASS', 'git', gv);
} catch {
  record('WARN', 'git', '未检测到 git，源码版本管理将无法进行');
}

// 输出
const width = Math.max(...rows.map((r) => r.name.length)) + 2;
console.log('\n================ 环境预检 ================');
for (const r of rows) {
  console.log(`[${r.level}] ${r.name.padEnd(width, ' ')}${r.detail}`);
}
console.log('==========================================');
console.log(`选定端口：${chosenPort}`);
console.log(failed === 0 ? '结论：可以开工（S3 通过）' : `结论：有 ${failed} 项 FAIL，先处理再开工`);
process.exit(failed === 0 ? 0 : 1);
