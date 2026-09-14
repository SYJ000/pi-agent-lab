/**
 * SessionRegistry —— Runtime 生命周期管理。
 *
 * - sessionId → SessionRuntime 映射（延迟加载：get 时从磁盘打开）
 * - LRU 上限兜底，防止长时间运行泄漏实例
 * - create/remove 与 SessionManager（磁盘）对齐
 */
import type { SessionSummary, Tool } from '@coding-agent/contracts';
import { SessionManager } from '@coding-agent/runtime';
import type { SessionStorage } from '@coding-agent/runtime';
import type { AgentRuntimeConfig } from '@coding-agent/runtime';
import { SessionRuntime } from './session-runtime';
import type { HostConfig } from './config';

export class SessionRegistry {
  private runtimes = new Map<string, SessionRuntime>();

  constructor(
    private config: HostConfig,
    private sessions: SessionManager,
    private llmClient?: AgentRuntimeConfig['callLLM'],
    private mcpTools: Tool[] = []
  ) {}

  async create(): Promise<SessionRuntime> {
    this.evictIfNeeded();
    const storage = await this.sessions.create();
    return this.load(storage);
  }

  /** 获取已加载的 runtime；未加载则从磁盘打开 */
  async get(id: string): Promise<SessionRuntime | undefined> {
    let rt = this.runtimes.get(id);
    if (rt) {
      // LRU: 访问即置顶
      this.runtimes.delete(id);
      this.runtimes.set(id, rt);
      return rt;
    }
    const storage = await this.sessions.open(id);
    if (!(await storage.exists())) return undefined;
    rt = this.load(storage);
    return rt;
  }

  list(): Promise<SessionSummary[]> {
    return this.listSummaries();
  }

  async remove(id: string): Promise<boolean> {
    const rt = this.runtimes.get(id);
    if (rt) {
      rt.destroy();
      this.runtimes.delete(id);
    }
    const storage = await this.sessions.open(id);
    if (!storage) return false;
    await storage.delete();
    return true;
  }

  private load(storage: SessionStorage): SessionRuntime {
    const rt = new SessionRuntime({
      id: storage.id,
      storage,
      config: this.config,
      llmClient: this.llmClient,
      mcpTools: this.mcpTools,
    });
    this.runtimes.set(storage.id, rt);
    return rt;
  }

  private evictIfNeeded(): void {
    if (this.runtimes.size < this.config.maxSessions) return;
    const oldest = this.runtimes.keys().next().value as string | undefined;
    if (!oldest) return;
    const rt = this.runtimes.get(oldest);
    rt?.destroy();
    this.runtimes.delete(oldest);
  }

  private async listSummaries(): Promise<SessionSummary[]> {
    const infos = await this.sessions.list();
    const summaries: SessionSummary[] = [];
    for (const info of infos) {
      const rt = this.runtimes.get(info.id);
      summaries.push({
        ...info,
        status: rt ? (await rt.state()).status : 'idle',
      });
    }
    return summaries;
  }
}