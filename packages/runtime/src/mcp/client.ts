/**
 * 单个 MCP server 的连接封装（@modelcontextprotocol/client v2）。
 *
 * stdio：spawn 子进程，JSON-RPC over stdin/stdout（transport 负责生命周期）。
 * remote：优先 StreamableHTTP，失败回退 SSE（官方推荐模式，兼容旧 server）。
 */
import { Client, SSEClientTransport, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import type { CallToolResult, Transport } from '@modelcontextprotocol/client';
import type { McpServerConfig } from './config';

export interface McpToolDef {
  name: string;
  description?: string;
  /** MCP 工具声明的 JSON Schema，直接透传给本地 Tool.parameters */
  inputSchema: Record<string, unknown>;
}

/** 仅 StreamableHTTPClientTransport 提供（终止服务端 session） */
type TerminableTransport = Transport & { terminateSession?: () => Promise<void> };

const CLIENT_INFO = { name: 'pi-agent-lab', version: '0.1.0' };

export class McpConnection {
  private closed = false;
  private client: Client;
  private transport: TerminableTransport;

  private constructor(
    readonly serverName: string,
    client: Client,
    transport: TerminableTransport
  ) {
    this.client = client;
    this.transport = transport;
  }

  static async connect(serverName: string, cfg: McpServerConfig): Promise<McpConnection> {
    if (cfg.command) {
      const env: Record<string, string> = {};
      for (const [k, v] of Object.entries(process.env)) {
        if (v !== undefined) env[k] = v;
      }
      Object.assign(env, cfg.env);

      const client = new Client(CLIENT_INFO);
      const transport = new StdioClientTransport({ command: cfg.command, args: cfg.args ?? [], env });
      await client.connect(transport);
      return new McpConnection(serverName, client, transport);
    }

    if (cfg.url) {
      const transportOptions = cfg.headers ? { requestInit: { headers: cfg.headers } } : undefined;
      try {
        const client = new Client(CLIENT_INFO);
        const transport = new StreamableHTTPClientTransport(new URL(cfg.url), transportOptions);
        await client.connect(transport);
        return new McpConnection(serverName, client, transport);
      } catch {
        const client = new Client(CLIENT_INFO);
        const transport = new SSEClientTransport(new URL(cfg.url), transportOptions);
        await client.connect(transport);
        return new McpConnection(serverName, client, transport);
      }
    }

    throw new Error(`MCP server "${serverName}" needs "command" (stdio) or "url" (remote)`);
  }

  async listTools(): Promise<McpToolDef[]> {
    const { tools } = await this.client.listTools();
    return tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema as unknown as Record<string, unknown>,
    }));
  }

  async callTool(name: string, args: unknown, signal?: AbortSignal): Promise<CallToolResult> {
    return this.client.callTool(
      { name, arguments: (args ?? {}) as Record<string, unknown> },
      signal ? { signal } : undefined
    );
  }

  /** 幂等；stdio 下会依次关 stdin → SIGTERM → SIGKILL 子进程 */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    try {
      await this.transport.terminateSession?.();
    } catch {
      // 仅 StreamableHTTP 需要；server 未发 session id 时本就不发请求
    }
    await this.client.close();
  }
}