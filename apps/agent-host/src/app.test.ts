/**
 * Host 集成测试 —— 以 mock LLM 驱动完整链路：
 * REST 命令 + SSE 实时流 + Last-Event-ID 日志回放 + 审批流 + abort。
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, rm, readdir, mkdir, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import type { FastifyInstance } from 'fastify';
import type { StreamEvent, AssistantMessage, Message, Tool } from '@coding-agent/contracts';
import { createMockLLM, toolCall } from '@coding-agent/runtime/testing';
import { buildApp } from './app';
import type { HostConfig } from './config';

let dir: string;
let app: FastifyInstance;
let baseUrl: string;

function testConfig(overrides: Partial<HostConfig> = {}): HostConfig {
  return {
    host: '127.0.0.1',
    port: 0,
    sessionsDir: dir,
    workspaceRoot: dir,
    llm: { baseUrl: 'http://unused', apiKey: '', model: 'test-model' },
    maxTurns: 20,
    approvalTimeoutMs: 5_000,
    maxSessions: 10,
    approvalPolicy: (tc) => tc.name === 'bash',
    planMode: 'auto',
    ...overrides,
  };
}

const READ_SCRIPT = [
  { content: 'let me read', toolCalls: [toolCall('read', { path: '/nonexistent/xyz.txt' })] },
  { content: 'done reading xyz', toolCalls: [] },
];

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'host-test-'));
  app = buildApp({ config: testConfig(), llmClient: createMockLLM(READ_SCRIPT) });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const addr = app.server.address();
  baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
});

afterAll(async () => {
  await app.close();
  await rm(dir, { recursive: true, force: true });
});

// ===== SSE 读取助手（raw fetch，支持自定义请求头）=====
interface SSEFrame {
  id: number;
  event: string;
  data: StreamEvent;
}

async function readSSE(
  url: string,
  headers: Record<string, string>,
  onFrame: (frame: SSEFrame) => void,
  signal: AbortSignal
): Promise<void> {
  const res = await fetch(url, { headers, signal });
  if (!res.body) throw new Error('no body');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf('\n\n')) !== -1) {
      const frame = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const idLine = /^id: (\d+)$/m.exec(frame);
      const eventLine = /^event: (.+)$/m.exec(frame);
      const dataLine = /^data: (.+)$/m.exec(frame);
      if (!eventLine || !dataLine) continue; // 心跳注释帧
      onFrame({
        id: idLine ? Number(idLine[1]) : 0,
        event: eventLine[1]!,
        data: JSON.parse(dataLine[1]!) as StreamEvent,
      });
    }
  }
}

function collectUntil(
  url: string,
  headers: Record<string, string>,
  pred: (f: SSEFrame) => boolean,
  timeoutMs = 5_000
): Promise<SSEFrame[]> {
  return new Promise((resolve, reject) => {
    const controller = new AbortController();
    const collected: SSEFrame[] = [];
    const timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`SSE timeout: never saw ${pred.toString().slice(0, 60)}; got ${collected.length} frames`));
    }, timeoutMs);

    readSSE(url, headers, (f) => {
      const id = f.id || collected.length;
      collected.push({ ...f, id });
      if (pred(f)) {
        clearTimeout(timer);
        controller.abort();
        resolve(collected);
      }
    }, controller.signal).catch(() => {}); // abort 后的 read 中断属正常
  });
}

async function createSession(): Promise<string> {
  const res = await fetch(`${baseUrl}/api/v1/sessions`, { method: 'POST' });
  expect(res.status).toBe(201);
  return (await res.json()).id;
}

// ===== Tests =====

describe('Agent Host', () => {
  it('health + tools endpoints', async () => {
    const health = await fetch(`${baseUrl}/api/v1/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: 'ok' });

    const id = await createSession();
    const tools = await (await fetch(`${baseUrl}/api/v1/sessions/${id}/tools`)).json();
    expect(Array.isArray(tools)).toBe(true);
    const bash = tools.find((t: { name: string }) => t.name === 'bash');
    expect(bash.enabled).toBe(true);
    expect(bash.description).toBeTruthy();
  });

  it('chat 202 → SSE 事件流（工具执行 + agent_end）→ 409 并发 → messages 历史', async () => {
    const id = await createSession();

    // 先连 SSE 再发指令，避免丢帧
    const stream = collectUntil(
      `${baseUrl}/api/v1/sessions/${id}/events`,
      { 'Last-Event-ID': '0' },
      (f) => f.event === 'agent_end'
    );

    const chat = await fetch(`${baseUrl}/api/v1/sessions/${id}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'investigate xyz' }),
    });
    expect(chat.status).toBe(202);

    const frames = await stream;
    const types = frames.map((f) => f.data.event.type);
    expect(types).toContain('agent_start');
    expect(types).toContain('tool_execution_start');
    expect(types).toContain('tool_execution_end');
    expect(types).toContain('agent_end');
    const startIdx = types.indexOf('tool_execution_start');
    const endIdx = types.indexOf('tool_execution_end');
    expect(startIdx).toBeGreaterThan(-1);
    expect(endIdx).toBeGreaterThan(startIdx);
    // seq 单调
    const seqs = frames.map((f) => f.data.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);

    // 历史
    const history = await (await fetch(`${baseUrl}/api/v1/sessions/${id}/messages`)).json();
    expect(history.messages.length).toBeGreaterThanOrEqual(3);
    expect(history.lastSeq).toBeGreaterThan(0);
    // 已完成 → 再次 chat 应为 202
    const again = await fetch(`${baseUrl}/api/v1/sessions/${id}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'again' }),
    });
    expect(again.status).toBe(202);
  });

  it('409 while streaming', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const gatedLLM = async (): Promise<AssistantMessage> => {
      await gate;
      return { role: 'assistant', content: 'done', toolCalls: [] };
    };

    const dir2 = await mkdtemp(join(tmpdir(), 'host-409-'));
    const app2 = buildApp({ config: testConfig({ sessionsDir: dir2 }), llmClient: gatedLLM });
    await app2.listen({ host: '127.0.0.1', port: 0 });
    const addr = app2.server.address();
    const url = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;

    try {
      const id = await (await fetch(`${url}/api/v1/sessions`, { method: 'POST' })).json();
      const first = await fetch(`${url}/api/v1/sessions/${id.id}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'run' }),
      });
      expect(first.status).toBe(202);

      const second = await fetch(`${url}/api/v1/sessions/${id.id}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'run again' }),
      });
      expect(second.status).toBe(409);

      release();
      // 等 run 自然结束（轮询状态回 idle），再验证可再次 chat
      for (let i = 0; i < 50; i++) {
        const st = await (await fetch(`${url}/api/v1/sessions/${id.id}`)).json();
        if (st.status === 'idle') break;
        await new Promise((r) => setTimeout(r, 20));
      }
      const third = await fetch(`${url}/api/v1/sessions/${id.id}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'run again' }),
      });
      expect(third.status).toBe(202);
      // 等 run 结束，再清理会话文件（避免 run 中途删除导致重建）
      for (let i = 0; i < 50; i++) {
        const st = await (await fetch(`${url}/api/v1/sessions/${id.id}`)).json();
        if (st.status === 'idle') break;
        await new Promise((r) => setTimeout(r, 20));
      }
      const del = await fetch(`${url}/api/v1/sessions/${id.id}`, { method: 'DELETE' });
      expect(del.status).toBe(204);
    } finally {
      await app2.close();
      await rm(dir2, { recursive: true, force: true });
    }
  });

  it('Last-Event-ID 断线续传：从日志回放中间之后的全部事件', async () => {
    const id = await createSession();
    // 跑一次完整链路（读日志回放，不依赖实时订阅）
    const run1 = collectUntil(
      `${baseUrl}/api/v1/sessions/${id}/events`,
      {},
      (f) => f.event === 'agent_end'
    );
    const chat = await fetch(`${baseUrl}/api/v1/sessions/${id}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'replay me' }),
    });
    expect(chat.status).toBe(202);
    const run1Events = await run1;
    const agentStartSeq = run1Events.find((f) => f.event === 'agent_start')!.data.seq;

    // 断点续传：从 agent_start 的 seq 开始 → 应收到其后的全部事件（含 agent_end），且不含 agent_start
    const replay = await collectUntil(
      `${baseUrl}/api/v1/sessions/${id}/events`,
      { 'Last-Event-ID': String(agentStartSeq) },
      (f) => f.event === 'agent_end'
    );
    expect(replay.some((f) => f.event === 'agent_start')).toBe(false);
    expect(replay.some((f) => f.event === 'agent_end')).toBe(true);
    expect(replay[0]!.data.seq).toBeGreaterThan(agentStartSeq);

    // 全量回放（Last-Event-ID=0）应包含 agent_start
    const full = await collectUntil(
      `${baseUrl}/api/v1/sessions/${id}/events`,
      { 'Last-Event-ID': '0' },
      (f) => f.event === 'agent_end'
    );
    expect(full.some((f) => f.event === 'agent_start')).toBe(true);
  });

  it('审批流：bash 需要确认 → confirm 后执行；顺序 = confirmation → start → end', async () => {
    const dir2 = await mkdtemp(join(tmpdir(), 'host-appr-'));
    const script = [
      { content: 'i will run bash', toolCalls: [toolCall('bash', { command: 'echo hi' })] },
      { content: 'ran it', toolCalls: [] },
    ];
    const app2 = buildApp({ config: testConfig({ sessionsDir: dir2 }), llmClient: createMockLLM(script) });
    await app2.listen({ host: '127.0.0.1', port: 0 });
    const addr = app2.server.address();
    const url = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;

    try {
      const id = await (await fetch(`${url}/api/v1/sessions`, { method: 'POST' })).json();

      const stream = collectUntil(
        `${url}/api/v1/sessions/${id.id}/events`,
        {},
        (f) => f.event === 'tool_confirmation_required'
      );
      const chat = await fetch(`${url}/api/v1/sessions/${id.id}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'run bash' }),
      });
      expect(chat.status).toBe(202);

      const frames = await stream;
      expect(frames.some((f) => f.event === 'tool_confirmation_required')).toBe(true);
      const toolCallId = (frames[frames.length - 1]!.data.event as any).toolCallId;

      // 确认前不应有 tool_execution_start
      expect(frames.some((f) => f.event === 'tool_execution_start')).toBe(false);

      const confirm = await fetch(
        `${url}/api/v1/sessions/${id.id}/tool-calls/${toolCallId}/confirm`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ approved: true }),
        }
      );
      expect(confirm.status).toBe(202);

      // 继续收集到 agent_end
      const rest = await collectUntil(
        `${url}/api/v1/sessions/${id.id}/events`,
        {},
        (f) => f.event === 'agent_end'
      );
      const all = frames.concat(rest);
      const order = all.map((f) => f.event);
      expect(order.indexOf('tool_confirmation_required')).toBeLessThan(order.indexOf('tool_execution_start'));
      expect(order.indexOf('tool_execution_start')).toBeLessThan(order.indexOf('tool_execution_end'));
      expect(order.indexOf('tool_execution_end')).toBeLessThan(order.indexOf('agent_end'));
    } finally {
      await app2.close();
      await rm(dir2, { recursive: true, force: true });
    }
  });

  it('plan 审批链路：plan_confirmation_required → confirm → plan_updated → agent_end', async () => {
    const dir2 = await mkdtemp(join(tmpdir(), 'host-plan-'));
    const script = [
      {
        content: 'planning',
        toolCalls: [
          toolCall('update_plan', {
            steps: [{ id: '1', title: 'step one', status: 'in_progress' }],
          }),
        ],
      },
      { content: 'done', toolCalls: [] },
    ];
    const app2 = buildApp({ config: testConfig({ sessionsDir: dir2 }), llmClient: createMockLLM(script) });
    await app2.listen({ host: '127.0.0.1', port: 0 });
    const addr = app2.server.address();
    const url = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;

    try {
      const id = await (await fetch(`${url}/api/v1/sessions`, { method: 'POST' })).json();

      const stream = collectUntil(
        `${url}/api/v1/sessions/${id.id}/events`,
        {},
        (f) => f.event === 'plan_confirmation_required'
      );
      const chat = await fetch(`${url}/api/v1/sessions/${id.id}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'do multi-step task' }),
      });
      expect(chat.status).toBe(202);

      const frames = await stream;
      const planEv = frames[frames.length - 1]!.data.event as any;
      expect(planEv.plan.steps).toHaveLength(1);
      expect(planEv.plan.steps[0].title).toBe('step one');
      // 审批前不应有 plan_updated（计划未应用）
      expect(frames.some((f) => f.event === 'plan_updated')).toBe(false);

      const confirm = await fetch(
        `${url}/api/v1/sessions/${id.id}/tool-calls/${planEv.planId}/confirm`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ approved: true }),
        }
      );
      expect(confirm.status).toBe(202);

      // 继续收集到 agent_end
      const rest = await collectUntil(
        `${url}/api/v1/sessions/${id.id}/events`,
        {},
        (f) => f.event === 'agent_end'
      );
      const all = frames.concat(rest);
      const order = all.map((f) => f.event);
      expect(order.indexOf('plan_confirmation_required')).toBeLessThan(order.indexOf('plan_updated'));
      expect(order.indexOf('plan_updated')).toBeLessThan(order.indexOf('agent_end'));

      // 事件全序持久化：回放可见完整链路
      const replay = await (await fetch(`${url}/api/v1/sessions/${id.id}/events?since=0`)).text();
      expect(replay).toContain('plan_confirmation_required');
      expect(replay).toContain('plan_updated');
    } finally {
      await app2.close();
      await rm(dir2, { recursive: true, force: true });
    }
  });

  it('abort 挂起的审批：统一拒绝并结束会话', async () => {
    const dir2 = await mkdtemp(join(tmpdir(), 'host-abort-'));
    const script = [
      { content: 'i will run bash', toolCalls: [toolCall('bash', { command: 'echo hi' })] },
      { content: 'after', toolCalls: [] },
    ];
    const app2 = buildApp({ config: testConfig({ sessionsDir: dir2 }), llmClient: createMockLLM(script) });
    await app2.listen({ host: '127.0.0.1', port: 0 });
    const addr = app2.server.address();
    const url = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;

    try {
      const id = await (await fetch(`${url}/api/v1/sessions`, { method: 'POST' })).json();

      const chat = await fetch(`${url}/api/v1/sessions/${id.id}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'run bash' }),
      });
      expect(chat.status).toBe(202);

      await collectUntil(
        `${url}/api/v1/sessions/${id.id}/events`,
        {},
        (f) => f.event === 'tool_confirmation_required'
      );

      const abort = await fetch(`${url}/api/v1/sessions/${id.id}/abort`, { method: 'POST' });
      expect(abort.status).toBe(202);

      const done = await collectUntil(
        `${url}/api/v1/sessions/${id.id}/events`,
        {},
        (f) => f.event === 'agent_end'
      );
      const types = done.map((f) => f.data.event.type);
      expect(types).toContain('tool_execution_end');
      const blockEvent = done.find((f) => f.event === 'tool_execution_end')!.data.event as any;
      expect(blockEvent.isError).toBe(true);
      expect(blockEvent.result).toContain('Blocked');
      const end = done.find((f) => f.event === 'agent_end')!.data.event as any;
      expect(end.finalOutput).toBe('Agent was aborted');
    } finally {
      await app2.close();
      await rm(dir2, { recursive: true, force: true });
    }
  });

  it('?since= 一次性回放：补完历史后自动关闭', async () => {
    const id = await createSession();
    const run = collectUntil(
      `${baseUrl}/api/v1/sessions/${id}/events`,
      {},
      (f) => f.event === 'agent_end'
    );
    await fetch(`${baseUrl}/api/v1/sessions/${id}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'replay me' }),
    });
    const events = await run;
    const agentStartSeq = events.find((f) => f.event === 'agent_start')!.data.seq;

    // 一次性回放：连接应在回放完日志后主动关闭（而非挂起）
    const res = await fetch(`${baseUrl}/api/v1/sessions/${id}/events?since=${agentStartSeq}`);
    const text = await res.text();
    expect(res.headers.get('content-type') ?? '').toContain('text/event-stream');
    const frames = text + '\n\n';
    const parsed = [...frames.matchAll(/event: ([a-z_]+)\n/g)].map((m) => m[1]);
    expect(parsed.some((t) => t === 'agent_start')).toBe(false);
    expect(parsed.some((t) => t === 'agent_end')).toBe(true);
  });

  it('workspace tree：只读目录树', async () => {
    const wsDir = await mkdtemp(join(tmpdir(), 'host-ws-'));
    await writeFile(join(wsDir, 'a.txt'), 'hello', 'utf-8');
    await mkdir(join(wsDir, 'src'), { recursive: true });
    await writeFile(join(wsDir, 'src', 'main.ts'), 'export {}', 'utf-8');

    const app2 = buildApp({ config: testConfig({ sessionsDir: dir, workspaceRoot: wsDir }) });
    await app2.listen({ host: '127.0.0.1', port: 0 });
    const addr2 = app2.server.address();
    const url2 = `http://127.0.0.1:${typeof addr2 === 'object' && addr2 ? addr2.port : 0}`;

    try {
      const id = await (await fetch(`${url2}/api/v1/sessions`, { method: 'POST' })).json();
      const tree = await (await fetch(`${url2}/api/v1/sessions/${id.id}/workspace/tree`)).json();
      const names: string[] = [];
      const walk = (n: { name: string; children?: unknown[] }) => {
        names.push(n.name);
        for (const c of n.children ?? []) walk(c as { name: string; children?: unknown[] });
      };
      walk(tree);
      expect(names).toContain('a.txt');
      expect(names).toContain('src');
      expect(names).toContain('main.ts');
      expect(tree.path).toBe('/');
    } finally {
      await app2.close();
      await rm(wsDir, { recursive: true, force: true });
    }
  });

  it('DELETE session 清理磁盘文件', async () => {
    const id = await createSession();
    const del = await fetch(`${baseUrl}/api/v1/sessions/${id}`, { method: 'DELETE' });
    expect(del.status).toBe(204);

    const files = await readdir(dir);
    expect(files).not.toContain(`${id}.jsonl`);

    const get = await fetch(`${baseUrl}/api/v1/sessions/${id}`);
    expect(get.status).toBe(404);
  });
});