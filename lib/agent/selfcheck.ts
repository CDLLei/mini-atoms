export interface SelfCheckItem {
  /** 检查项名称，如「doctype 声明」 */
  name: string;
  ok: boolean;
  /** 未通过时的原因；通过时为「xxx 通过」 */
  detail: string;
}

export interface SelfCheckResult {
  ok: boolean;
  reasons: string[];
  /** 逐项结果，供 Agent 决策轨迹展示 */
  checks: SelfCheckItem[];
}

const MIN_LENGTH = 600;

// 生成结果的硬门槛：任何一条不满足就判定不可交付
export function selfCheck(html: string): SelfCheckResult {
  const text = typeof html === 'string' ? html : '';
  const checks: SelfCheckItem[] = [];

  const add = (name: string, ok: boolean, failDetail: string) => {
    checks.push({ name, ok, detail: ok ? `${name} 通过` : failDetail });
  };

  add('doctype 声明', /^\s*<!doctype html>/i.test(text), '缺少 <!doctype html> 开头');
  add('闭合标签', /<\/html>\s*$/i.test(text), '缺少闭合 </html>');
  add('localStorage 持久化', text.includes('localStorage'), '缺少 localStorage 持久化');
  add('错误钩子占位', text.includes('<!--MA_GUARD-->'), '缺少错误钩子占位 <!--MA_GUARD-->');

  const open = (text.match(/<script\b/gi) ?? []).length;
  const close = (text.match(/<\/script>/gi) ?? []).length;
  add('script 脚本', open > 0, '缺少 <script> 脚本');
  add('script 标签配对', open > 0 && open === close, `<script> 与 </script> 不配对（${open}/${close}）`);

  add('无外链', !/(?:src|href)\s*=\s*["']https?:\/\//i.test(text), '存在外链（src/href 指向 http(s)）');
  add('内容长度', text.length >= MIN_LENGTH, `内容过短（${text.length} < ${MIN_LENGTH}）`);

  const reasons = checks.filter((c) => !c.ok).map((c) => c.detail);
  return { ok: reasons.length === 0, reasons, checks };
}
