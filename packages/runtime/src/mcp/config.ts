/**
 * MCP server 配置。
 *
 * 格式与 Claude Desktop / Cursor 的 mcp.json 一致：
 *   { "mcpServers": { "<name>": { "command": ..., "args": [...] } | { "url": ... } } }
 * 路径：MCP_CONFIG 环境变量指定，缺省为 cwd/mcp.json。
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';

export interface McpServerConfig {
  /** stdio 模式：可执行命令 */
  command?: string;
  args?: string[];
  /** stdio 模式：追加/覆盖的环境变量 */
  env?: Record<string, string>;
  /** remote 模式：MCP endpoint URL */
  url?: string;
  /** remote 模式：附加请求头 */
  headers?: Record<string, string>;
}

export function loadMcpConfig(env: NodeJS.ProcessEnv = process.env): Record<string, McpServerConfig> {
  const path = env.MCP_CONFIG || resolve(process.cwd(), 'mcp.json');

  let raw: string;
  try {
    raw = readFileSync(path, 'utf-8');
  } catch {
    return {}; // 无配置文件：正常情况（未使用 MCP）
  }

  try {
    const parsed = JSON.parse(raw) as { mcpServers?: Record<string, McpServerConfig> };
    return parsed.mcpServers ?? {};
  } catch (error: any) {
    console.warn(`[mcp] Failed to parse ${path}: ${error.message}`);
    return {};
  }
}