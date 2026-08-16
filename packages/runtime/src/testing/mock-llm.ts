/**
 * 测试专用 mock LLM —— 按脚本逐步驱动 Agent 循环，无需联网。
 * 仅测试代码使用，不通过公共 index 导出。
 */
import type { AssistantMessage, Message, Tool, ToolCall } from '@coding-agent/contracts';

export interface MockScriptStep {
  content?: string;
  toolCalls?: ToolCall[];
}

export interface MockCallContext {
  messages: Message[];
  tools: Tool[];
  index: number;
}

export function createMockLLM(script: MockScriptStep[], onCall?: (ctx: MockCallContext) => void) {
  let calls = 0;
  return async (messages: Message[], tools: Tool[], onDelta: (text: string) => void): Promise<AssistantMessage> => {
    const step = script[Math.min(calls, script.length - 1)];
    const index = calls;
    calls++;
    onCall?.({ messages, tools, index });
    const content = step?.content ?? '';
    for (const ch of content) onDelta(ch);
    return { role: 'assistant', content, toolCalls: step?.toolCalls ?? [] };
  };
}

export function toolCall(name: string, args: Record<string, unknown>, id = `call_${name}`): ToolCall {
  return { id, name, arguments: JSON.stringify(args) };
}