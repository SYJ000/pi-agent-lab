/**
 * 工具契约。
 *
 * 预留 `ctx`（WorkspaceContext）：P1 仅定义接口不实现 sandbox，
 * 未来 workspace isolation 能力通过 ctx 注入，不改变工具签名语义。
 */

import type { WorkspaceContext } from './workspace';

export interface ToolCall {
  id: string;
  name: string;
  arguments: string; // JSON 字符串
}

export interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON Schema 描述
  execute: (params: any, signal?: AbortSignal, ctx?: WorkspaceContext) => Promise<string>;
}

/** 工具信息（向外部消费者暴露的只读视图） */
export interface ToolInfo {
  name: string;
  description: string;
  enabled: boolean;
}