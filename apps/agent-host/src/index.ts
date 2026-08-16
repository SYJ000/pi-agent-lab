/** Agent Runtime Host 入口 */
import { loadConfig } from './config';
import { buildApp } from './app';

async function main() {
  const config = loadConfig();
  const app = buildApp({ config });
  await app.listen({ host: config.host, port: config.port });
  console.log(`[agent-host] listening on http://${config.host}:${config.port}`);
  console.log(`[agent-host] sessions dir: ${config.sessionsDir}`);
  console.log(`[agent-host] llm: ${config.llm.baseUrl} (${config.llm.model})`);
}

main().catch((e) => {
  console.error('[agent-host] failed to start:', e);
  process.exit(1);
});