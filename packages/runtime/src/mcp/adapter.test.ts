import { describe, it, expect } from 'vitest';
import { fileURLToPath } from 'url';
import type { Tool } from '@coding-agent/contracts';
import { loadMcpTools } from './adapter';

const FIXTURE = fileURLToPath(new URL('./fixtures/echo-server.mjs', import.meta.url));

const SERVERS = {
  echo: { command: process.execPath, args: [FIXTURE] },
};

/** 起 fixture 子进程并加载工具；测试结束务必 close */
async function withTools(servers = SERVERS) {
  const result = await loadMcpTools(servers);
  return result;
}

function find(tools: Tool[], name: string): Tool {
  const t = tools.find((x) => x.name === name);
  if (!t) throw new Error(`tool not found: ${name} (have: ${tools.map((x) => x.name).join(', ')})`);
  return t;
}

describe('loadMcpTools (stdio, real subprocess)', () => {
  it('discovers tools with mcp__<server>__<tool> names and passes inputSchema through', async () => {
    const { tools, close } = await withTools();
    try {
      expect(tools.map((t) => t.name).sort()).toEqual([
        'mcp__echo__echo',
        'mcp__echo__fail',
        'mcp__echo__sum',
      ]);

      const echo = find(tools, 'mcp__echo__echo');
      expect(echo.description).toBe('Echo back the given text');
      // inputSchema（JSON Schema）原样透传
      expect(echo.parameters).toMatchObject({
        type: 'object',
        properties: { text: { type: 'string' } },
      });
    } finally {
      await close();
    }
  }, 20_000);

  it('execute calls the MCP tool and returns its text content', async () => {
    const { tools, close } = await withTools();
    try {
      const echo = find(tools, 'mcp__echo__echo');
      expect(await echo.execute({ text: 'hello mcp' })).toBe('hello mcp');

      const sum = find(tools, 'mcp__echo__sum');
      expect(await sum.execute({ a: 2, b: 3 })).toBe('5');
    } finally {
      await close();
    }
  }, 20_000);

  it('maps MCP isError results to "Error: ..." strings', async () => {
    const { tools, close } = await withTools();
    try {
      const fail = find(tools, 'mcp__echo__fail');
      expect(await fail.execute({})).toMatch(/^Error: /);
    } finally {
      await close();
    }
  }, 20_000);

  it('sanitizes invalid characters in server and tool names', async () => {
    const { tools, close } = await loadMcpTools({
      'bad name!': { command: process.execPath, args: [FIXTURE] },
    });
    try {
      expect(tools.map((t) => t.name).sort()).toEqual([
        'mcp__bad_name___echo',
        'mcp__bad_name___fail',
        'mcp__bad_name___sum',
      ]);
    } finally {
      await close();
    }
  }, 20_000);

  it('skips a server that fails to connect without throwing', async () => {
    const { tools, close } = await loadMcpTools({
      broken: { command: 'definitely-not-a-real-command-xyz', args: [] },
      echo: { command: process.execPath, args: [FIXTURE] },
    });
    try {
      expect(tools.length).toBe(3); // broken 被跳过，echo 的 3 个工具仍在
      expect(tools.every((t) => t.name.startsWith('mcp__echo__'))).toBe(true);
    } finally {
      await close();
    }
  }, 20_000);

  it('close is idempotent', async () => {
    const { close } = await withTools();
    await close();
    await close();
  }, 20_000);

  it('returns empty when given no servers', async () => {
    const { tools, close } = await loadMcpTools({});
    expect(tools).toEqual([]);
    await close();
  });
});