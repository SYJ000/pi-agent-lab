import type { Message, ToolCall, AssistantMessage, Tool } from '@coding-agent/contracts';

/** LLM 服务配置（全部来自环境变量/调用方注入，不硬编码） */
export interface LLMConfig {
  /** 服务地址，例如 http://localhost:30001（不含 /v1） */
  baseUrl: string;
  apiKey: string;
  model: string;
}

/**
 * 创建 LLM 客户端 —— 组入 AgentConfig.callLLM 的工厂函数。
 * 注入式设计：测试时可直接替换为 mock，无需联网。
 */
export function createLLMClient(config: LLMConfig): (
  messages: Message[],
  tools: Tool[],
  onDelta: (text: string) => void,
  signal?: AbortSignal
) => Promise<AssistantMessage> {
  return (messages, tools, onDelta, signal) => callLLM(config, messages, tools, onDelta, signal);
}

export async function callLLM(
  config: LLMConfig,
  messages: Message[],
  tools: Tool[],
  onDelta: (text: string) => void,
  signal?: AbortSignal
): Promise<AssistantMessage> {
  try {
    const base = config.baseUrl.replace(/\/+$/, '');
    const response = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          ...messages.map(toOpenAIFormat),
        ],
        tools: tools.map(toOpenAIToolFormat),
        stream: true,
      }),
      signal,
    });

    const reader = response.body?.getReader();
    if (!reader) throw new Error('No response body');

    const decoder = new TextDecoder();
    let buffer = '';
    let fullContent = '';
    const toolCalls: ToolCall[] = [];

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const data = line.slice(6);
        if (data === '[DONE]') continue;

        const chunk = JSON.parse(data);
        const delta = chunk.choices?.[0]?.delta;

        if (delta?.content) {
          fullContent += delta.content;
          onDelta(delta.content);
        }

        if (delta?.tool_calls) {
          for (const tc of delta.tool_calls) {
            const index = tc.index;
            if (!toolCalls[index]) {
              toolCalls[index] = { id: tc.id || '', name: '', arguments: '' };
            }
            if (tc.id) toolCalls[index].id = tc.id;
            if (tc.function?.name) toolCalls[index].name = tc.function.name;
            if (tc.function?.arguments) toolCalls[index].arguments += tc.function.arguments;
          }
        }
      }
    }

    return {
      role: 'assistant',
      content: fullContent.trim(),
      toolCalls: toolCalls.filter((tc) => tc.name),
    };
  } catch (error: any) {
    if (error.name === 'AbortError') {
      return { role: 'assistant', content: '', toolCalls: [] };
    }
    throw error;
  }
}

function toOpenAIFormat(msg: Message): any {
  // 工具结果：必须带 tool_call_id，否则 OpenAI API 会拒绝
  if (msg.role === 'tool') {
    return {
      role: 'tool',
      content: msg.content,
      tool_call_id: msg.toolCallId,
    };
  }
  // assistant 带工具调用：还原 tool_calls 数组，让 LLM 知道自己上一轮发起了什么
  if (msg.role === 'assistant' && msg.toolCalls?.length) {
    return {
      role: 'assistant',
      content: msg.content,
      tool_calls: msg.toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: {
          name: tc.name,
          arguments: tc.arguments,
        },
      })),
    };
  }
  // 普通 user / assistant 文本消息
  return { role: msg.role, content: msg.content };
}

function toOpenAIToolFormat(tool: Tool): object {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  };
}