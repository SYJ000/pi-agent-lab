import { readdir, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';
import type { SessionInfo } from '@coding-agent/contracts';
import { SessionStorage } from './storage';

export type { SessionInfo };

export class SessionManager {
  private dir: string;

  constructor(sessionDir: string) {
    this.dir = sessionDir;
  }

  // 创建新 session
  async create(sessionId?: string): Promise<SessionStorage> {
    await mkdir(this.dir, { recursive: true });
    const id = sessionId || Date.now().toString(36);
    return new SessionStorage(this.dir, id);
  }

  // 列出所有 session
  async list(): Promise<SessionInfo[]> {
    if (!existsSync(this.dir)) return [];
    const files = await readdir(this.dir);
    const sessions = await Promise.all(
      files
        .filter((f) => f.endsWith('.jsonl'))
        .map(async (f) => {
          const storage = new SessionStorage(this.dir, f.replace('.jsonl', ''));
          const entries = await storage.readAll();
          return {
            id: f.replace('.jsonl', ''),
            createdAt: entries[0]?.ts || 0,
            messageCount: entries.filter((e) => e.type === 'message').length,
          };
        })
    );
    return sessions.sort((a, b) => b.createdAt - a.createdAt);
  }

  // 打开已有 session
  async open(sessionId: string): Promise<SessionStorage> {
    return new SessionStorage(this.dir, sessionId);
  }
}