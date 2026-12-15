const GUARD_MARK = '<!--MA_GUARD-->';

// 预览守护：把运行期错误通过 postMessage 上报父窗口，不改变存储里的原始代码
export function injectGuard(html: string, projectId: string): string {
  const script = `<script>
(function(){
var PID = ${JSON.stringify(projectId)};
function report(message, stack){
  try {
    parent.postMessage({ type: 'ma:error', projectId: PID, message: String(message || '未知错误'), stack: String(stack || ''), ts: Date.now() }, '*');
  } catch (e) {}
}
window.onerror = function(msg, src, line, col, err){ report(msg, err && err.stack); };
window.addEventListener('unhandledrejection', function(e){
  var r = e.reason;
  report(r && r.message ? r.message : '未处理的 Promise 拒绝', r && r.stack);
});
window.addEventListener('message', function(e){
  if (e.data && e.data.type === 'ma:selftest') throw new Error('手动注入的测试错误（用于验证错误捕获与一键修复）');
});
// 禁止原生表单提交导致 iframe 整页刷新、内存数据丢失（业务逻辑由页面脚本自行处理）
document.addEventListener('submit', function(e){ e.preventDefault(); }, true);
})();
</script>`;
  return html.includes(GUARD_MARK) ? html.replace(GUARD_MARK, script) : `${html}\n${script}`;
}

export const GUARD_PLACEHOLDER = GUARD_MARK;
