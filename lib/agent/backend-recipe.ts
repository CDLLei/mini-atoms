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

const VULN_POOL: BackendRiskRule[] = [
  { level: '严重', title: 'Log4Shell 远程代码执行', ref: 'CVE-2021-44228', detail: '资产 {item} 使用的 Log4j 组件存在 JNDI 注入，可被远程执行任意代码', suggestion: '升级 Log4j 至 2.17.1+，临时可移除 JndiLookup 类' },
  { level: '严重', title: 'SQL 注入漏洞', ref: 'CWE-89', detail: '资产 {item} 的查询参数未做参数化处理，存在 SQL 注入风险', suggestion: '改用预编译参数化查询，增加输入白名单校验' },
  { level: '严重', title: '越权访问（IDOR）', ref: 'CWE-639', detail: '资产 {item} 的对象接口缺少归属校验，可通过遍历 ID 读取他人数据', suggestion: '在服务端校验资源归属与当前登录身份' },
  { level: '高危', title: '存储型 XSS 漏洞', ref: 'CWE-79', detail: '资产 {item} 的评论输入未做转义直接渲染，存在存储型 XSS', suggestion: '输出编码并对富文本做白名单过滤' },
  { level: '高危', title: '未授权访问管理接口', ref: 'CWE-306', detail: '资产 {item} 的 /admin 路径缺少鉴权，可直接访问后台功能', suggestion: '接入统一认证网关并校验角色权限' },
  { level: '高危', title: '弱口令风险', ref: 'CWE-521', detail: '资产 {item} 存在默认/弱口令账号，易被暴力破解', suggestion: '强制口令复杂度并开启登录失败锁定' },
  { level: '高危', title: '组件版本过旧', ref: 'CWE-1104', detail: '资产 {item} 使用的中间件版本长期未更新，存在已知漏洞', suggestion: '制定升级计划，升级至官方维护版本' },
  { level: '中危', title: '敏感信息泄露', ref: 'CWE-200', detail: '资产 {item} 的错误响应中返回堆栈与配置信息', suggestion: '生产环境关闭调试信息，统一错误页' },
  { level: '中危', title: '不安全 CORS 配置', ref: 'CWE-942', detail: '资产 {item} 允许任意来源跨域携带凭证访问', suggestion: '收敛 Access-Control-Allow-Origin 至可信域名白名单' },
  { level: '低危', title: '缺少安全响应头', ref: 'CWE-693', detail: '资产 {item} 未设置 CSP、X-Frame-Options 等安全响应头', suggestion: '在网关或应用层补充安全响应头' },
  { level: '低危', title: 'Cookie 未设置安全属性', ref: 'CWE-614', detail: '资产 {item} 的会话 Cookie 未设置 Secure / HttpOnly 属性', suggestion: '为会话 Cookie 增加 Secure、HttpOnly、SameSite 属性' },
];

export const RECIPE_VULN: BackendRecipe = {
  id: 'vuln',
  slug: 'vuln-scan',
  appTitle: '漏洞巡检平台',
  tagline: '资产统一纳管 · 扫描任务调度 · 漏洞修复闭环',
  itemLabel: '资产',
  itemPlural: '资产管理',
  itemIcon: '🛡',
  taskVerb: '扫描',
  fields: [
    { key: 'name', label: '资产名称', required: true, placeholder: '如 官网门户' },
    { key: 'url', label: '访问地址', required: true, placeholder: '如 https://portal.example.com' },
    { key: 'type', label: '资产类型', type: 'select', options: ['Web 应用', 'API 服务', '数据库', '中间件'] },
    { key: 'env', label: '环境', type: 'select', options: ['生产', '预发', '测试'] },
    { key: 'owner', label: '负责人', placeholder: '如 李雷' },
  ],
  columns: [
    { key: 'name', label: '资产名称' },
    { key: 'url', label: '访问地址', kind: 'mono' },
    { key: 'type', label: '类型' },
    { key: 'env', label: '环境' },
    { key: 'owner', label: '负责人' },
    { key: 'risk_score', label: '风险评分', kind: 'score' },
    { key: 'last_scan', label: '最近扫描', kind: 'date' },
  ],
  defaults: { risk_score: 0, last_scan: '—' },
  simulation: 'discover',
  taskLabel: '扫描任务',
  taskPlural: '扫描任务',
  taskTypes: ['全量扫描', '定向扫描', '复扫'],
  scopeLabel: '扫描范围',
  riskLabel: '漏洞',
  riskPlural: '漏洞中心',
  riskLevels: ['严重', '高危', '中危', '低危'],
  highLevels: ['严重', '高危'],
  riskStatusFlow: { open: '待修复', doing: '修复中', done: '已修复', ignored: '已忽略' },
  riskActions: { start: '开始修复', finish: '标记已修复', ignore: '忽略', reopen: '重新打开' },
  levelWeights: { 严重: 25, 高危: 16, 中危: 8, 低危: 3 },
  kpis: [
    { key: 'itemsTotal', label: '纳管资产', hint: '在管资产总数' },
    { key: 'risksOpen', label: '待修复漏洞', hint: '未闭环漏洞' },
    { key: 'highRisk', label: '高危及以上', hint: '严重 + 高危' },
    { key: 'tasksTotal', label: '累计扫描', hint: '扫描任务数' },
  ],
  seed: {
    items: [
      { name: '官网门户', url: 'https://portal.example.com', type: 'Web 应用', env: '生产', owner: '李雷', risk_score: 41, last_scan: '2026-12-15 10:00:00' },
      { name: '用户中心', url: 'https://uc.example.com', type: 'Web 应用', env: '生产', owner: '李雷', risk_score: 62, last_scan: '2026-12-15 10:00:00' },
      { name: '订单 API', url: 'https://api.example.com/orders', type: 'API 服务', env: '生产', owner: '韩梅梅', risk_score: 78, last_scan: '2026-12-15 10:00:00' },
      { name: '支付网关', url: 'https://pay.example.com', type: 'API 服务', env: '生产', owner: '韩梅梅', risk_score: 33, last_scan: '2026-12-15 10:00:00' },
      { name: '管理后台', url: 'https://admin.example.com', type: 'Web 应用', env: '生产', owner: '王强', risk_score: 70, last_scan: '2026-12-15 10:00:00' },
      { name: '对象存储', url: 'https://oss.example.com', type: '中间件', env: '生产', owner: '王强', risk_score: 12, last_scan: '2026-12-14 20:00:00' },
      { name: '订单库', url: 'mysql://10.0.1.31:3306/orders', type: '数据库', env: '生产', owner: '韩梅梅', risk_score: 25, last_scan: '2026-12-14 20:00:00' },
      { name: '会话缓存', url: 'redis://10.0.1.41:6379', type: '中间件', env: '生产', owner: '王强', risk_score: 8, last_scan: '2026-12-14 20:00:00' },
      { name: '测试站点', url: 'https://test.example.com', type: 'Web 应用', env: '测试', owner: '李雷', risk_score: 18, last_scan: '2026-12-14 14:00:00' },
      { name: '预发环境', url: 'https://stg.example.com', type: 'Web 应用', env: '预发', owner: '李雷', risk_score: 21, last_scan: '2026-12-14 11:00:00' },
    ],
    tasks: [
      { name: '每日全量扫描', type: '全量扫描', scope: 'all', status: '已完成', progress: 100, found: 4, created_at: '2026-12-15 10:00:00', finished_at: '2026-12-15 10:03:20' },
      { name: '订单 API 定向扫描', type: '定向扫描', scope: '3', status: '已完成', progress: 100, found: 2, created_at: '2026-12-14 16:00:00', finished_at: '2026-12-14 16:01:10' },
      { name: '漏洞修复复扫', type: '复扫', scope: 'all', status: '已完成', progress: 100, found: 1, created_at: '2026-12-14 09:30:00', finished_at: '2026-12-14 09:32:45' },
    ],
    risks: [
      { item_name: '用户中心', level: '严重', title: 'SQL 注入漏洞', ref: 'CWE-89', detail: '资产 {item} 的查询参数未做参数化处理，存在 SQL 注入风险', suggestion: '改用预编译参数化查询，增加输入白名单校验', status: '待修复', created_at: '2026-12-15 10:03:00' },
      { item_name: '订单 API', level: '严重', title: '越权访问（IDOR）', ref: 'CWE-639', detail: '资产 {item} 的对象接口缺少归属校验，可通过遍历 ID 读取他人数据', suggestion: '在服务端校验资源归属与当前登录身份', status: '修复中', created_at: '2026-12-15 10:03:00' },
      { item_name: '管理后台', level: '高危', title: '未授权访问管理接口', ref: 'CWE-306', detail: '资产 {item} 的 /admin 路径缺少鉴权，可直接访问后台功能', suggestion: '接入统一认证网关并校验角色权限', status: '待修复', created_at: '2026-12-15 10:03:00' },
      { item_name: '官网门户', level: '高危', title: '存储型 XSS 漏洞', ref: 'CWE-79', detail: '资产 {item} 的评论输入未做转义直接渲染，存在存储型 XSS', suggestion: '输出编码并对富文本做白名单过滤', status: '待修复', created_at: '2026-12-15 10:03:00' },
      { item_name: '支付网关', level: '中危', title: '不安全 CORS 配置', ref: 'CWE-942', detail: '资产 {item} 允许任意来源跨域携带凭证访问', suggestion: '收敛 Access-Control-Allow-Origin 至可信域名白名单', status: '待修复', created_at: '2026-12-14 20:00:00' },
      { item_name: '测试站点', level: '中危', title: '敏感信息泄露', ref: 'CWE-200', detail: '资产 {item} 的错误响应中返回堆栈与配置信息', suggestion: '生产环境关闭调试信息，统一错误页', status: '已修复', created_at: '2026-12-14 14:00:00' },
      { item_name: '会话缓存', level: '低危', title: '缺少安全响应头', ref: 'CWE-693', detail: '资产 {item} 未设置 CSP、X-Frame-Options 等安全响应头', suggestion: '在网关或应用层补充安全响应头', status: '已忽略', created_at: '2026-12-14 09:32:00' },
    ],
  },
  riskPool: VULN_POOL,
};
