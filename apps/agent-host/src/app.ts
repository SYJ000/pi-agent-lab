/**
 * buildApp —— Host 应用工厂。
 * 依赖注入：config + 可选 llmClient（测试注入 mock），返回已注册全部路由的 Fastify 实例。
 */
import Fastify from 'fastify';
import { SessionManager } from '@coding-agent/runtime';
import type { AgentRuntimeConfig } from '@coding-agent/runtime';
import { SessionRegistry } from './session-registry';
import { registerREST } from './rest-adapter';
import { registerSSE } from './sse-adapter';
import type { HostConfig } from './config';

export interface HostDeps {
  config: HostConfig;
  /** 测试注入 mock LLM；缺省用 providers 客户端 */
  llmClient?: AgentRuntimeConfig['callLLM'];
}

export function buildApp(deps: HostDeps) {
  const app = Fastify({ logger: false });

  const sessions = new SessionManager(deps.config.sessionsDir);
  const registry = new SessionRegistry(deps.config, sessions, deps.llmClient);

  registerREST(app, registry, deps.config);
  registerSSE(app, registry);

  return app;
}