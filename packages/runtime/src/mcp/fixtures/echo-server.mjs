/**
 * 测试用最小 MCP server（stdio）。被子进程方式启动：
 *   node fixtures/echo-server.mjs
 * 提供 echo / sum / fail 三个工具，覆盖文本返回、参数透传、isError 结果。
 */
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

const server = new McpServer({ name: 'echo-fixture', version: '1.0.0' });

server.registerTool(
  'echo',
  {
    description: 'Echo back the given text',
    inputSchema: z.object({ text: z.string() }),
  },
  async ({ text }) => ({ content: [{ type: 'text', text }] })
);

server.registerTool(
  'sum',
  {
    description: 'Add two numbers',
    inputSchema: z.object({ a: z.number(), b: z.number() }),
  },
  async ({ a, b }) => ({ content: [{ type: 'text', text: String(a + b) }] })
);

server.registerTool('fail', { description: 'Always throws' }, async () => {
  throw new Error('boom');
});

await server.connect(new StdioServerTransport());