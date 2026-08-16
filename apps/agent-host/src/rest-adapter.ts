/**
 * REST Command Adapter —— 命令入口。
 * 全部端点无状态（状态都在 SessionRegistry / SessionRuntime），仅做参数校验与分发。
 */
import type { FastifyInstance } from 'fastify';
import { readWorkspaceTree } from '@coding-agent/runtime';
import type { SessionRegistry } from './session-registry';
import type { HostConfig } from './config';

const chatBodySchema = {
  type: 'object',
  required: ['content'],
  properties: { content: { type: 'string', minLength: 1 } },
} as const;

const steerBodySchema = {
  type: 'object',
  required: ['input'],
  properties: { input: { type: 'string', minLength: 1 } },
} as const;

const confirmBodySchema = {
  type: 'object',
  required: ['approved'],
  properties: { approved: { type: 'boolean' }, reason: { type: 'string' } },
} as const;

export function registerREST(app: FastifyInstance, registry: SessionRegistry, config: HostConfig): void {
  app.get('/api/v1/health', async () => ({ status: 'ok' }));

  app.get('/api/v1/sessions/:id/workspace/tree', async (req, reply) => {
    const rt = await registry.get((req.params as { id: string }).id);
    if (!rt) return reply.code(404).send({ error: 'session not found' });
    return readWorkspaceTree(config.workspaceRoot);
  });

  app.post('/api/v1/sessions', async (_req, reply) => {
    const rt = await registry.create();
    return reply.code(201).send({ id: rt.id, createdAt: rt.storage.createdAt });
  });

  app.get('/api/v1/sessions', async () => registry.list());

  app.get('/api/v1/sessions/:id', async (req, reply) => {
    const rt = await registry.get((req.params as { id: string }).id);
    if (!rt) return reply.code(404).send({ error: 'session not found' });
    return rt.state();
  });

  app.delete('/api/v1/sessions/:id', async (req, reply) => {
    const ok = await registry.remove((req.params as { id: string }).id);
    if (!ok) return reply.code(404).send({ error: 'session not found' });
    return reply.code(204).send();
  });

  app.post<{ Body: { content: string } }>(
    '/api/v1/sessions/:id/chat',
    { schema: { body: chatBodySchema } },
    async (req, reply) => {
      const rt = await registry.get((req.params as { id: string }).id);
      if (!rt) return reply.code(404).send({ error: 'session not found' });

      if (rt.agent.getState().isStreaming) {
        return reply.code(409).send({ error: 'agent is already processing' });
      }

      rt.touch();
      // 202 承诺的是"run 已启动"：等到 agent_start 落地再返回，
      // 避免后续 status 轮询在 run 启动的微任务间隙读到 stale idle
      const started = rt.waitForEvent('agent_start');
      void rt.agent.prompt(req.body.content).catch((e) => app.log.error(e, 'agent prompt failed'));
      await started;
      return reply.code(202).send({ accepted: true });
    }
  );

  app.post<{ Body: { input: string } }>(
    '/api/v1/sessions/:id/steer',
    { schema: { body: steerBodySchema } },
    async (req, reply) => {
      const rt = await registry.get((req.params as { id: string }).id);
      if (!rt) return reply.code(404).send({ error: 'session not found' });

      if (!rt.agent.getState().isStreaming) {
        return reply.code(409).send({ error: 'agent is not streaming' });
      }

      rt.touch();
      rt.agent.steer(req.body.input);
      return reply.code(202).send({ accepted: true });
    }
  );

  app.post('/api/v1/sessions/:id/abort', async (req, reply) => {
    const rt = await registry.get((req.params as { id: string }).id);
    if (!rt) return reply.code(404).send({ error: 'session not found' });

    rt.agent.abort();
    rt.approvals.cancelAll();
    return reply.code(202).send({ accepted: true });
  });

  app.post<{ Body: { approved: boolean; reason?: string } }>(
    '/api/v1/sessions/:id/tool-calls/:toolCallId/confirm',
    { schema: { body: confirmBodySchema } },
    async (req, reply) => {
      const rt = await registry.get((req.params as { id: string }).id);
      if (!rt) return reply.code(404).send({ error: 'session not found' });

      const { toolCallId } = req.params as { toolCallId: string };
      if (!rt.approvals.has(toolCallId)) {
        return reply.code(404).send({ error: 'no pending approval for this tool call' });
      }
      rt.approvals.resolve(toolCallId, { approved: req.body.approved, reason: req.body.reason });
      return reply.code(202).send({ accepted: true });
    }
  );

  app.get('/api/v1/sessions/:id/messages', async (req, reply) => {
    const rt = await registry.get((req.params as { id: string }).id);
    if (!rt) return reply.code(404).send({ error: 'session not found' });

    const messages = await rt.storage.readMessages();
    return {
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
        toolCallId: m.toolCallId,
        toolName: m.toolName,
        toolCalls: m.toolCalls,
      })),
      lastSeq: await rt.storage.lastSeq(),
    };
  });

  app.get('/api/v1/sessions/:id/tools', async (req, reply) => {
    const rt = await registry.get((req.params as { id: string }).id);
    if (!rt) return reply.code(404).send({ error: 'session not found' });
    return rt.agent.getToolsInfo();
  });

  app.post('/api/v1/sessions/:id/tools/:name/toggle', async (req, reply) => {
    const rt = await registry.get((req.params as { id: string }).id);
    if (!rt) return reply.code(404).send({ error: 'session not found' });

    const { name } = req.params as { name: string };
    const next = !rt.agent.getToolsInfo().find((t) => t.name === name)?.enabled;
    const ok = rt.agent.setToolEnabled(name, next);
    if (!ok) return reply.code(404).send({ error: `unknown tool: ${name}` });
    return { name, enabled: next };
  });
}