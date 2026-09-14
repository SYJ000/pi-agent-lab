/**
 * MCP → Tool 适配层。
 *
 * MCP 工具的 inputSchema 与本地 Tool.parameters 都是 JSON Schema，一对一透传；
 * 适配后的工具走现有 ToolManager/ToolExecutor 通路 —— 事件、审批、abort 全链复用。
 */
import type { Tool } from '@coding-agent/contracts';
import type { CallToolResult } from '@modelcontextprotocol/client';
import { loadMcpConfig, type McpServerConfig } from './config';
import { McpConnection } from './client';

export interface McpToolsResult {
  tools: Tool[];
  /** 关闭全部 server 连接（幂等）；stdio 子进程随之终止 */
  close: () => Promise<void>;
}

/** OpenAI 工具名约束：^[a-zA-Z0-9_-]{1,64}$ */
const MAX_TOOL_NAME_LEN = 64;

function sanitize(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function qualifyName(serverName: string, toolName: string): string {
  let full = `mcp__${sanitize(serverName)}__${sanitize(toolName)}`;
  if (full.length > MAX_TOOL_NAME_LEN) {
    console.warn(`[mcp] Tool name "${full}" exceeds ${MAX_TOOL_NAME_LEN} chars, truncating`);
    full = full.slice(0, MAX_TOOL_NAME_LEN);
  }
  return full;
}

function renderContent(result: CallToolResult): string {
  const blocks = result.content ?? [];
  if (blocks.length === 0 && result.structuredContent !== undefined) {
    return JSON.stringify(result.structuredContent, null, 2);
  }
  return blocks
    .map((block) => {
      if (block.type === 'text') return block.text;
      if (block.type === 'image') return `[image: ${block.mimeType ?? 'unknown'}]`;
      return JSON.stringify(block);
    })
    .join('\n');
}

/**
 * 连接配置中的全部 MCP server，将其工具适配为本地 Tool 列表。
 * 单个 server 失败（连不上/发现失败）只 warn 跳过，不阻塞启动。
 * servers 缺省时从 mcp.json（或 MCP_CONFIG 指定路径）加载。
 */
export async function loadMcpTools(servers?: Record<string, McpServerConfig>): Promise<McpToolsResult> {
  const configs = servers ?? loadMcpConfig();
  const connections: McpConnection[] = [];
  const tools: Tool[] = [];
  const seenNames = new Set<string>();

  for (const [serverName, cfg] of Object.entries(configs)) {
    try {
      const conn = await McpConnection.connect(serverName, cfg);
      connections.push(conn);

      const defs = await conn.listTools();
      for (const def of defs) {
        const name = qualifyName(serverName, def.name);
        if (seenNames.has(name)) {
          console.warn(`[mcp] Duplicate tool name "${name}" (server "${serverName}"), skipping`);
          continue;
        }
        seenNames.add(name);
        tools.push({
          name,
          description: def.description ?? '',
          parameters: def.inputSchema,
          execute: async (params, signal) => {
            try {
              const result = await conn.callTool(def.name, params, signal);
              const text = renderContent(result);
              return result.isError ? `Error: ${text}` : text;
            } catch (error: any) {
              return `Error: ${error.message}`;
            }
          },
        });
      }
      console.log(`[mcp] "${serverName}": ${defs.length} tool(s) registered`);
    } catch (error: any) {
      console.warn(`[mcp] Failed to connect "${serverName}": ${error.message}`);
    }
  }

  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await Promise.all(connections.map((conn) => conn.close().catch(() => {})));
  };

  return { tools, close };
}