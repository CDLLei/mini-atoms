/**
 * 后端项目模板配置（运维巡检平台 / 漏洞巡检平台）。
 * 生成器按 recipe 产出可导出的 Node + Express + SQLite 多文件项目；
 * 新增一个后端场景只需在此追加一份配置，无需改动生成模板。
 */

export interface BackendField {
  key: string;
  label: string;
  type?: 'text' | 'select';
  options?: string[];
  required?: boolean;
  placeholder?: string;
}

export interface BackendColumn {
  key: string;
  label: string;
  kind?: 'text' | 'mono' | 'bar' | 'badge' | 'score' | 'date';
}

export interface BackendKpi {
  key: string;
  label: string;
  hint?: string;
  suffix?: string;
}

export interface BackendRiskRule {
  level: string;
  title: string;
  ref?: string;
  detail: string;
  suggestion: string;
  /** 指标类规则：命中条件为 metric 值 >= threshold */
  metric?: string;
  threshold?: number;
  /** 主机基线检查项（SSH 实采时按检查结果命中） */
  check?: 'rootLogin' | 'passwordAuth' | 'firewallOff' | 'exposedPorts' | 'outdatedKernel' | 'weakPerm';
}

export interface BackendSeedItem {
  name: string;
  [key: string]: unknown;
}

export interface BackendSeedTask {
  name: string;
  type: string;
  scope: string;
  status: string;
  progress: number;
  found: number;
  created_at: string;
  finished_at?: string;
}

export interface BackendSeedRisk {
  item_name: string;
  level: string;
  title: string;
  ref?: string;
  detail: string;
  suggestion: string;
  status: string;
  created_at: string;
}

export interface BackendRecipe {
  id: 'ops' | 'vuln';
  slug: string;
  appTitle: string;
  tagline: string;
  itemLabel: string;
  itemPlural: string;
  itemIcon: string;
  taskVerb: string;
  fields: BackendField[];
  columns: BackendColumn[];
  defaults: Record<string, unknown>;
  simulation: 'metrics' | 'discover';
  taskLabel: string;
  taskPlural: string;
  taskTypes: string[];
  scopeLabel: string;
  riskLabel: string;
  riskPlural: string;
  riskLevels: string[];
  highLevels: string[];
  riskStatusFlow: { open: string; doing: string; done: string; ignored: string };
  riskActions: { start: string; finish: string; ignore: string; reopen: string };
  levelWeights: Record<string, number>;
  kpis: BackendKpi[];
  seed: {
    items: BackendSeedItem[];
    tasks: BackendSeedTask[];
    risks: BackendSeedRisk[];
  };
  riskPool: BackendRiskRule[];
  /** 是否支持 SSH 连接目标服务器执行采集命令（未配置凭证时自动降级为模拟执行） */
  remote?: boolean;
  /** 迭代修改时追加的需求变更记录 */
  changeNotes?: string[];
}

export const RECIPE_OPS: BackendRecipe = {
  id: 'ops',
  slug: 'ops-inspect',
  appTitle: '运维巡检平台',
  tagline: '主机资产纳管 · 巡检任务调度 · 告警闭环处理',
  itemLabel: '主机',
  itemPlural: '主机管理',
  itemIcon: '🖥',
  taskVerb: '巡检',
  fields: [
    { key: 'name', label: '主机名', required: true, placeholder: '如 web-prod-03' },
    { key: 'ip', label: 'IP 地址', required: true, placeholder: '如 10.0.1.23' },
    { key: 'env', label: '环境', type: 'select', options: ['生产', '预发', '测试'] },
    { key: 'os', label: '操作系统', placeholder: '如 Ubuntu 22.04' },
    { key: 'owner', label: '负责人', placeholder: '如 李雷' },
  ],
  columns: [
    { key: 'name', label: '主机名' },
    { key: 'ip', label: 'IP 地址', kind: 'mono' },
    { key: 'env', label: '环境' },
    { key: 'cpu', label: 'CPU', kind: 'bar' },
    { key: 'mem', label: '内存', kind: 'bar' },
    { key: 'disk', label: '磁盘', kind: 'bar' },
    { key: 'status', label: '状态', kind: 'badge' },
    { key: 'last_check', label: '最近巡检', kind: 'date' },
  ],
  defaults: { cpu: 0, mem: 0, disk: 0, status: '在线', last_check: '—' },
  simulation: 'metrics',
  taskLabel: '巡检任务',
  taskPlural: '巡检任务',
  taskTypes: ['基础巡检', '全量巡检', '应急巡检'],
  scopeLabel: '巡检范围',
  riskLabel: '告警',
  riskPlural: '告警中心',
  riskLevels: ['严重', '警告', '提示'],
  highLevels: ['严重'],
  riskStatusFlow: { open: '待处理', doing: '处理中', done: '已处理', ignored: '已忽略' },
  riskActions: { start: '开始处理', finish: '标记已处理', ignore: '忽略', reopen: '重新打开' },
  levelWeights: { 严重: 20, 警告: 8, 提示: 2 },
  kpis: [
    { key: 'itemsTotal', label: '主机总数', hint: '已纳管主机' },
    { key: 'onlineRate', label: '在线率', suffix: '%', hint: '在线 / 总数' },
    { key: 'risksOpen', label: '待处理告警', hint: '未闭环告警' },
    { key: 'tasksTotal', label: '累计巡检', hint: '巡检任务数' },
  ],
  seed: {
    items: [
      { name: 'web-prod-01', ip: '10.0.1.11', env: '生产', os: 'Ubuntu 22.04', owner: '李雷', cpu: 42, mem: 63, disk: 58, status: '在线', last_check: '2026-12-15 09:20:00' },
      { name: 'web-prod-02', ip: '10.0.1.12', env: '生产', os: 'Ubuntu 22.04', owner: '李雷', cpu: 38, mem: 57, disk: 61, status: '在线', last_check: '2026-12-15 09:20:00' },
      { name: 'api-prod-01', ip: '10.0.1.21', env: '生产', os: 'CentOS 7.9', owner: '韩梅梅', cpu: 91, mem: 74, disk: 52, status: '告警', last_check: '2026-12-15 09:20:00' },
      { name: 'db-prod-01', ip: '10.0.1.31', env: '生产', os: 'Rocky Linux 9', owner: '韩梅梅', cpu: 55, mem: 88, disk: 93, status: '告警', last_check: '2026-12-15 09:20:00' },
      { name: 'cache-prod-01', ip: '10.0.1.41', env: '生产', os: 'Ubuntu 22.04', owner: '王强', cpu: 27, mem: 71, disk: 44, status: '在线', last_check: '2026-12-15 09:20:00' },
      { name: 'mq-prod-01', ip: '10.0.1.51', env: '生产', os: 'Ubuntu 22.04', owner: '王强', cpu: 33, mem: 62, disk: 76, status: '在线', last_check: '2026-12-15 09:20:00' },
      { name: 'web-stg-01', ip: '10.0.2.11', env: '预发', os: 'Ubuntu 20.04', owner: '李雷', cpu: 19, mem: 41, disk: 39, status: '在线', last_check: '2026-12-15 09:20:00' },
      { name: 'api-test-01', ip: '10.0.3.21', env: '测试', os: 'Ubuntu 20.04', owner: '韩梅梅', cpu: 12, mem: 33, disk: 47, status: '在线', last_check: '2026-12-15 09:20:00' },
      { name: 'log-prod-01', ip: '10.0.1.61', env: '生产', os: 'CentOS 7.9', owner: '王强', cpu: 64, mem: 77, disk: 84, status: '在线', last_check: '2026-12-15 09:20:00' },
      { name: 'legacy-test-02', ip: '10.0.3.22', env: '测试', os: 'CentOS 7.6', owner: '李雷', cpu: 0, mem: 0, disk: 0, status: '离线', last_check: '2026-12-14 18:00:00' },
    ],
    tasks: [
      { name: '每日基础巡检', type: '基础巡检', scope: 'all', status: '已完成', progress: 100, found: 2, created_at: '2026-12-15 09:00:00', finished_at: '2026-12-15 09:02:15' },
      { name: '生产全量巡检', type: '全量巡检', scope: 'all', status: '已完成', progress: 100, found: 3, created_at: '2026-12-14 21:00:00', finished_at: '2026-12-14 21:04:40' },
      { name: 'db-prod-01 应急巡检', type: '应急巡检', scope: '4', status: '已完成', progress: 100, found: 1, created_at: '2026-12-14 15:30:00', finished_at: '2026-12-14 15:31:05' },
    ],
    risks: [
      { item_name: 'api-prod-01', level: '严重', title: 'CPU 使用率过高', detail: '主机 {item} 的 CPU 使用率达到 {value}%，超过严重阈值 90%', suggestion: '排查高负载进程（top -Hp），必要时扩容或限流', status: '待处理', created_at: '2026-12-15 09:20:00' },
      { item_name: 'db-prod-01', level: '严重', title: '磁盘空间不足', detail: '主机 {item} 的磁盘使用率达到 {value}%，存在写满风险', suggestion: '清理历史日志与备份文件，评估磁盘扩容', status: '处理中', created_at: '2026-12-15 09:20:00' },
      { item_name: 'db-prod-01', level: '警告', title: '内存使用率偏高', detail: '主机 {item} 的内存使用率达到 {value}%，建议关注', suggestion: '检查连接数与缓存占用，确认是否有内存泄漏', status: '待处理', created_at: '2026-12-15 09:20:00' },
      { item_name: 'log-prod-01', level: '提示', title: '磁盘水位上涨', detail: '主机 {item} 的磁盘使用率达到 {value}%，水位持续上涨', suggestion: '安排日志轮转策略，清理过期归档', status: '已处理', created_at: '2026-12-14 21:04:00' },
    ],
  },
  riskPool: [
    { metric: 'cpu', threshold: 90, level: '严重', title: 'CPU 使用率过高', detail: '主机 {item} 的 CPU 使用率达到 {value}%，超过严重阈值 90%', suggestion: '排查高负载进程（top -Hp），必要时扩容或限流' },
    { metric: 'disk', threshold: 90, level: '严重', title: '磁盘空间不足', detail: '主机 {item} 的磁盘使用率达到 {value}%，存在写满风险', suggestion: '清理历史日志与备份文件，评估磁盘扩容' },
    { metric: 'mem', threshold: 92, level: '严重', title: '内存趋于耗尽', detail: '主机 {item} 的内存使用率达到 {value}%，接近耗尽', suggestion: '立即检查 OOM 风险进程并释放内存' },
    { metric: 'mem', threshold: 85, level: '警告', title: '内存使用率偏高', detail: '主机 {item} 的内存使用率达到 {value}%，建议关注', suggestion: '检查连接数与缓存占用，确认是否有内存泄漏' },
    { metric: 'disk', threshold: 80, level: '警告', title: '磁盘使用率偏高', detail: '主机 {item} 的磁盘使用率达到 {value}%', suggestion: '清理临时文件与历史日志' },
    { metric: 'cpu', threshold: 80, level: '警告', title: 'CPU 负载偏高', detail: '主机 {item} 的 CPU 使用率达到 {value}%', suggestion: '观察负载趋势，定位热点进程' },
    { metric: 'disk', threshold: 70, level: '提示', title: '磁盘水位上涨', detail: '主机 {item} 的磁盘使用率达到 {value}%，水位持续上涨', suggestion: '安排日志轮转策略，清理过期归档' },
  ],
};

const HOST_VULN_POOL: BackendRiskRule[] = [
  { metric: 'cpu', threshold: 90, level: '严重', title: 'CPU 使用率过高', detail: '服务器 {item} 的 CPU 使用率达到 {value}%，超过严重阈值 90%', suggestion: '登录服务器执行 top -Hp 定位高负载进程，评估扩容或限流' },
  { metric: 'disk', threshold: 90, level: '严重', title: '磁盘空间不足', detail: '服务器 {item} 的根分区使用率达到 {value}%，存在写满风险', suggestion: '执行 df -h / du -sh /* 排查大文件，清理日志或扩容磁盘' },
  { metric: 'mem', threshold: 92, level: '严重', title: '内存趋于耗尽', detail: '服务器 {item} 的内存使用率达到 {value}%，接近耗尽', suggestion: '执行 free -m / ps aux --sort=-%mem 检查高内存进程，排查 OOM' },
  { check: 'rootLogin', level: '严重', title: 'SSH 允许 root 直接登录', ref: 'CIS-5.2.8', detail: '服务器 {item} 的 sshd_config 中 PermitRootLogin 未禁用，攻击者可直接暴力破解 root 口令', suggestion: '将 /etc/ssh/sshd_config 中 PermitRootLogin 设为 no，改用普通账号 + sudo 提权' },
  { check: 'passwordAuth', level: '高危', title: 'SSH 开启口令登录', ref: 'CIS-5.2.10', detail: '服务器 {item} 的 sshd_config 中 PasswordAuthentication 为 yes，存在口令爆破风险', suggestion: '关闭口令登录，改用 SSH 公钥认证并限制来源网段' },
  { check: 'firewallOff', level: '高危', title: '主机防火墙未开启', detail: '服务器 {item} 的 firewalld / ufw 均未处于运行状态，暴露端口缺少访问控制', suggestion: '启用 firewalld 或 ufw，仅放行必要业务端口与运维网段' },
  { check: 'exposedPorts', level: '高危', title: '高危端口对外暴露', detail: '服务器 {item} 对外监听了高风险端口：{value}', suggestion: '关闭非必要监听端口，数据库/缓存类端口仅绑定 127.0.0.1 或通过安全组限制来源' },
  { check: 'outdatedKernel', level: '中危', title: '内核版本过旧', detail: '服务器 {item} 当前内核版本为 {value}，可能存在已公开的本地提权漏洞', suggestion: '评估业务窗口后升级内核至发行版官方维护版本，并安排重启' },
  { check: 'weakPerm', level: '中危', title: '敏感文件权限过宽', detail: '服务器 {item} 的敏感文件权限不符合最小权限要求：{value}', suggestion: '执行 chmod 600 /etc/shadow、chmod 644 /etc/passwd 收敛权限' },
  { metric: 'mem', threshold: 85, level: '警告', title: '内存使用率偏高', detail: '服务器 {item} 的内存使用率达到 {value}%，建议关注', suggestion: '检查进程内存占用与缓存策略，确认是否存在内存泄漏' },
  { metric: 'disk', threshold: 80, level: '警告', title: '磁盘使用率偏高', detail: '服务器 {item} 的磁盘使用率达到 {value}%', suggestion: '清理临时文件与历史日志，配置 logrotate' },
  { metric: 'cpu', threshold: 80, level: '警告', title: 'CPU 负载偏高', detail: '服务器 {item} 的 CPU 使用率达到 {value}%', suggestion: '观察负载趋势，定位热点进程' },
  { metric: 'disk', threshold: 70, level: '提示', title: '磁盘水位上涨', detail: '服务器 {item} 的磁盘使用率达到 {value}%，水位持续上涨', suggestion: '安排日志轮转策略，清理过期归档' },
];

export const RECIPE_VULN: BackendRecipe = {
  id: 'vuln',
  slug: 'host-vuln-inspect',
  appTitle: '服务器漏洞巡检平台',
  tagline: '服务器主机纳管 · SSH 远程采集 · 漏洞与安全基线闭环',
  itemLabel: '服务器',
  itemPlural: '服务器资产',
  itemIcon: '🖥',
  taskVerb: '巡检',
  remote: true,
  fields: [
    { key: 'name', label: '主机名', required: true, placeholder: '如 web-prod-01' },
    { key: 'host', label: '服务器 IP / 主机名', required: true, placeholder: '如 10.0.1.11' },
    { key: 'env', label: '环境', type: 'select', options: ['生产', '预发', '测试'] },
    { key: 'os', label: '操作系统', placeholder: '如 Ubuntu 22.04' },
    { key: 'ssh_port', label: 'SSH 端口', placeholder: '默认 22' },
    { key: 'ssh_user', label: 'SSH 账号', placeholder: '填写后任务将连接服务器执行采集命令' },
    { key: 'ssh_password', label: 'SSH 密码', placeholder: '仅本地演示用，留空则模拟执行' },
    { key: 'owner', label: '负责人', placeholder: '如 李雷' },
  ],
  columns: [
    { key: 'name', label: '主机名' },
    { key: 'host', label: '服务器 IP', kind: 'mono' },
    { key: 'env', label: '环境' },
    { key: 'cpu', label: 'CPU', kind: 'bar' },
    { key: 'mem', label: '内存', kind: 'bar' },
    { key: 'disk', label: '磁盘', kind: 'bar' },
    { key: 'collect_mode', label: '采集方式', kind: 'badge' },
    { key: 'risk_score', label: '风险评分', kind: 'score' },
    { key: 'last_check', label: '最近巡检', kind: 'date' },
  ],
  defaults: { cpu: 0, mem: 0, disk: 0, collect_mode: '模拟', risk_score: 0, status: '在线', last_check: '—' },
  simulation: 'metrics',
  taskLabel: '巡检任务',
  taskPlural: '巡检任务',
  taskTypes: ['主机基线巡检', '全量漏洞巡检', '应急巡检', '复扫'],
  scopeLabel: '巡检范围',
  riskLabel: '漏洞 / 风险',
  riskPlural: '漏洞与风险中心',
  riskLevels: ['严重', '高危', '中危', '低危'],
  highLevels: ['严重', '高危'],
  riskStatusFlow: { open: '待修复', doing: '修复中', done: '已修复', ignored: '已忽略' },
  riskActions: { start: '开始修复', finish: '标记已修复', ignore: '忽略', reopen: '重新打开' },
  levelWeights: { 严重: 25, 高危: 16, 中危: 8, 低危: 3 },
  kpis: [
    { key: 'itemsTotal', label: '纳管服务器', hint: '在管服务器总数' },
    { key: 'risksOpen', label: '待修复风险', hint: '未闭环漏洞/基线风险' },
    { key: 'highRisk', label: '高危及以上', hint: '严重 + 高危' },
    { key: 'tasksTotal', label: '累计巡检', hint: '巡检任务数' },
  ],
  seed: {
    items: [
      { name: 'web-prod-01', host: '10.0.1.11', env: '生产', os: 'Ubuntu 22.04', ssh_port: 22, ssh_user: '', owner: '李雷', cpu: 42, mem: 63, disk: 58, collect_mode: '模拟', risk_score: 41, status: '在线', last_check: '2026-12-15 10:00:00' },
      { name: 'web-prod-02', host: '10.0.1.12', env: '生产', os: 'Ubuntu 22.04', ssh_port: 22, ssh_user: '', owner: '李雷', cpu: 38, mem: 57, disk: 61, collect_mode: '模拟', risk_score: 25, status: '在线', last_check: '2026-12-15 10:00:00' },
      { name: 'api-prod-01', host: '10.0.1.21', env: '生产', os: 'CentOS 7.9', ssh_port: 22, ssh_user: '', owner: '韩梅梅', cpu: 91, mem: 74, disk: 52, collect_mode: '模拟', risk_score: 78, status: '告警', last_check: '2026-12-15 10:00:00' },
      { name: 'db-prod-01', host: '10.0.1.31', env: '生产', os: 'Rocky Linux 9', ssh_port: 22, ssh_user: '', owner: '韩梅梅', cpu: 55, mem: 88, disk: 93, collect_mode: '模拟', risk_score: 62, status: '告警', last_check: '2026-12-15 10:00:00' },
      { name: 'cache-prod-01', host: '10.0.1.41', env: '生产', os: 'Ubuntu 22.04', ssh_port: 22, ssh_user: '', owner: '王强', cpu: 27, mem: 71, disk: 44, collect_mode: '模拟', risk_score: 16, status: '在线', last_check: '2026-12-15 10:00:00' },
      { name: 'log-prod-01', host: '10.0.1.61', env: '生产', os: 'CentOS 7.9', ssh_port: 22, ssh_user: '', owner: '王强', cpu: 64, mem: 77, disk: 84, collect_mode: '模拟', risk_score: 24, status: '在线', last_check: '2026-12-15 10:00:00' },
      { name: 'web-stg-01', host: '10.0.2.11', env: '预发', os: 'Ubuntu 20.04', ssh_port: 22, ssh_user: '', owner: '李雷', cpu: 19, mem: 41, disk: 39, collect_mode: '模拟', risk_score: 8, status: '在线', last_check: '2026-12-15 10:00:00' },
      { name: 'api-test-01', host: '10.0.3.21', env: '测试', os: 'Ubuntu 20.04', ssh_port: 22, ssh_user: '', owner: '韩梅梅', cpu: 12, mem: 33, disk: 47, collect_mode: '模拟', risk_score: 3, status: '在线', last_check: '2026-12-15 10:00:00' },
      { name: 'legacy-test-02', host: '10.0.3.22', env: '测试', os: 'CentOS 7.6', ssh_port: 22, ssh_user: '', owner: '李雷', cpu: 0, mem: 0, disk: 0, collect_mode: '模拟', risk_score: 0, status: '离线', last_check: '2026-12-14 18:00:00' },
    ],
    tasks: [
      { name: '生产主机基线巡检', type: '主机基线巡检', scope: 'all', status: '已完成', progress: 100, found: 3, created_at: '2026-12-15 10:00:00', finished_at: '2026-12-15 10:03:20' },
      { name: 'api-prod-01 应急巡检', type: '应急巡检', scope: '3', status: '已完成', progress: 100, found: 2, created_at: '2026-12-14 16:00:00', finished_at: '2026-12-14 16:01:10' },
      { name: '漏洞修复复扫', type: '复扫', scope: 'all', status: '已完成', progress: 100, found: 1, created_at: '2026-12-14 09:30:00', finished_at: '2026-12-14 09:32:45' },
    ],
    risks: [
      { item_name: 'web-prod-01', level: '严重', title: 'SSH 允许 root 直接登录', ref: 'CIS-5.2.8', detail: '服务器 web-prod-01 的 sshd_config 中 PermitRootLogin 未禁用，攻击者可直接暴力破解 root 口令', suggestion: '将 /etc/ssh/sshd_config 中 PermitRootLogin 设为 no，改用普通账号 + sudo 提权', status: '待修复', created_at: '2026-12-15 10:03:00' },
      { item_name: 'api-prod-01', level: '严重', title: 'CPU 使用率过高', detail: '服务器 api-prod-01 的 CPU 使用率达到 91%，超过严重阈值 90%', suggestion: '登录服务器执行 top -Hp 定位高负载进程，评估扩容或限流', status: '修复中', created_at: '2026-12-15 10:03:00' },
      { item_name: 'api-prod-01', level: '高危', title: '高危端口对外暴露', detail: '服务器 api-prod-01 对外监听了高风险端口：6379, 3306', suggestion: '关闭非必要监听端口，数据库/缓存类端口仅绑定 127.0.0.1 或通过安全组限制来源', status: '待修复', created_at: '2026-12-15 10:03:00' },
      { item_name: 'db-prod-01', level: '高危', title: '主机防火墙未开启', detail: '服务器 db-prod-01 的 firewalld / ufw 均未处于运行状态，暴露端口缺少访问控制', suggestion: '启用 firewalld 或 ufw，仅放行必要业务端口与运维网段', status: '待修复', created_at: '2026-12-14 16:00:00' },
      { item_name: 'log-prod-01', level: '中危', title: '内核版本过旧', detail: '服务器 log-prod-01 当前内核版本为 3.10.0-1160.el7.x86_64，可能存在已公开的本地提权漏洞', suggestion: '评估业务窗口后升级内核至发行版官方维护版本，并安排重启', status: '已修复', created_at: '2026-12-14 09:32:00' },
    ],
  },
  riskPool: HOST_VULN_POOL,
};


