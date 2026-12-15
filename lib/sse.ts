export interface SSEEvent {
  event: 'step' | 'delta' | 'reply_delta' | 'done' | 'error' | 'reply';
  data: unknown;
}

// 手写 SSE 编码：event: x\ndata: {json}\n\n —— 前端按空行切帧
export function encodeSSE({ event, data }: SSEEvent): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export const SSE_HEADERS: Record<string, string> = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no',
};
