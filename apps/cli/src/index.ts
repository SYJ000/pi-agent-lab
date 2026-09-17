/**
 * CLI 入口 —— Runtime 的 TUI 消费者。
 * 配置全部来自环境变量（与 Agent Host 同一套 env 契约）。
 */
import { SessionManager, createAgent, loadMcpTools, DEFAULT_TOOLS } from '@coding-agent/runtime';
import { App } from './tui/app';

async function main() {
  const sessionManager = new SessionManager('./sessions');
  const sessions = await sessionManager.list();
  const storage = sessions.length > 0 ? await sessionManager.open(sessions[0].id) : await sessionManager.create();

  const { tools: mcpTools } = await loadMcpTools();

  const planMode =
    process.env.PLAN_MODE === 'off' || process.env.PLAN_MODE === 'required' ? process.env.PLAN_MODE : 'auto';

  const agent = createAgent(
    {
      model: process.env.LLM_MODEL || 'qwen3.6-35B',
      apiKey: process.env.OPENAI_API_KEY || '',
      baseUrl: process.env.LLM_BASE_URL || 'http://localhost:30001',
      maxTurns: 20,
      toolStrategy: 'sequential',
      tools: [...DEFAULT_TOOLS, ...mcpTools],
      planMode,
    },
    storage
  );

  const app = new App(agent);
  await app.start();
}

main().catch(console.error);