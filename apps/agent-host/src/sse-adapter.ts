/**
 * SSE Adapter —— 事件流出口。
 *
 * GET /api/v1/sessions/:id/events
 * - 携带 Last-Event-ID 时，先从事件日志回放该序号之后的事件（断线续传）
 * - 随后实时扇出；15s 心跳注释帧保持连接
 * - 无第三方 SSE 依赖，直接接管 Fastify 底层响应
 */
import type { FastifyInstance } from 'fastify';
import type { StreamEvent } from '@coding-agent/contracts';
import type { SessionRegistry } from './session-registry';

const HEARTBEAT_MS = 15_000;

function formatSSE(se: StreamEvent): string {
  return `id: ${se.seq}\nevent: ${se.event.type}\ndata: ${JSON.stringify(se)}\n\n`;
}

export function registerSSE(app: FastifyInstance, registry: SessionRegistry): void {
  app.get<{ Querystring: { since?: string } }>('/api/v1/sessions/:id/events', async (req, reply) => {
    const { id } = req.params as { id: string };
    const rt = await registry.get(id);
    if (!rt) {
      return reply.code(404).send({ error: 'session not found' });
    }

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    // 1. 回放：Last-Event-ID（断线续传）或 ?since=（一次性补齐历史）
    const lastIdHeader = req.headers['last-event-id'];
    const fromHeader = typeof lastIdHeader === 'string' ? (Number.parseInt(lastIdHeader, 10) || 0) : 0;
    const since = req.query.since !== undefined ? (Number.parseInt(req.query.since, 10) || 0) : undefined;
    const from = since ?? fromHeader;

    raw.write('retry: 3000\n\n');
    for (const se of await rt.replayAfter(from)) {
      raw.write(formatSSE(se));
    }

    // 2. 一次性回放模式（Web 挂载时补齐历史）：回放完即关闭
    if (since !== undefined) {
      raw.end();
      return;
    }

    // 3. 实时事件
    const unsubscribe = rt.subscribe((se) => raw.write(formatSSE(se)));

    // 4. 心跳
    const heartbeat = setInterval(() => {
      raw.write(': ping\n\n');
    }, HEARTBEAT_MS);

    req.raw.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });
}