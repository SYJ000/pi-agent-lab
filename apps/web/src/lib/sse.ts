/**
 * SSE 连接器 —— 两个模式：
 *
 * 1. replay(sessionId, since)：一次性回放（?since=，服务端回放完即关流），
 *    挂载时补齐该会话的完整事件历史（事件是唯一事实来源，消息即派生视图）。
 * 2. connect(sessionId, onEvent)：实时订阅（原生 EventSource）。
 *    断线自动重连，重连时浏览器自动携带 Last-Event-ID（基于已收到的 id: 帧），
 *    与事件日志合起来实现零成本断线续传。
 */
import { AGENT_EVENT_TYPES, type StreamEvent } from '@coding-agent/contracts';

interface SSEFrame {
  event: string;
  data: string;
}

function parseFrames(buffer: string): SSEFrame[] {
  const frames: SSEFrame[] = [];
  const blocks = buffer.split('\n\n');
  for (const block of blocks) {
    if (!block.trim()) continue;
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
      else if (line.startsWith(':')) continue; // 心跳注释
    }
    if (dataLines.length > 0) frames.push({ event, data: dataLines.join('\n') });
  }
  return frames;
}

/** 一次性回放：拉取 seq > since 的全部已落盘事件 */
export async function replayEvents(sessionId: string, since: number): Promise<StreamEvent[]> {
  const res = await fetch(`/api/v1/sessions/${sessionId}/events?since=${since}`);
  if (!res.ok) throw new Error(`replay failed: ${res.status}`);
  const text = await res.text();
  return parseFrames(text)
    .map((f) => JSON.parse(f.data) as StreamEvent)
    .filter((se) => se && typeof se.seq === 'number');
}

/**
 * 实时订阅。返回清理函数。
 * onError 参数为断线可重试标志：EventSource 会自动重连，onError 仅用于 UI 提示。
 */
export function connectEvents(
  sessionId: string,
  onEvent: (se: StreamEvent) => void,
  onStatus: (connected: boolean) => void
): () => void {
  const source = new EventSource(`/api/v1/sessions/${sessionId}/events`);

  const handler = () => (e: Event) => {
    const msg = e as MessageEvent;
    try {
      onEvent(JSON.parse(msg.data) as StreamEvent);
    } catch {
      // 忽略无法解析的帧
    }
  };
  for (const t of AGENT_EVENT_TYPES) {
    source.addEventListener(t, handler());
  }
  source.onopen = () => onStatus(true);
  source.onerror = () => onStatus(false);

  return () => source.close();
}