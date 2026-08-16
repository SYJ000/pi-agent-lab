import { readFile, appendFile, unlink } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';
import type { AgentEvent, Message, ToolCall } from '@coding-agent/contracts';

/**
 * 会话存储 —— 基于 JSONL 的事件日志。
 *
 * 每条记录带单调递增的 `seq`（session 内）与 `ts`：
 * - message 与 event 共享同一序号空间，构成全序日志
 * - SSE 断线续传（Last-Event-ID）直接绑定 seq
 * - 兼容旧格式（无 seq/ts 的纯 message 行，载入时补齐）
 */

export interface MessageEntry {
  type: 'message';
  role: Message['role'];
  content: string;
  toolCallId?: string;
  toolName?: string;
  toolCalls?: ToolCall[];
  seq: number;
  ts: number;
}

export interface EventEntry {
  type: 'event';
  event: AgentEvent;
  seq: number;
  ts: number;
}

export type SessionEntry = MessageEntry | EventEntry;

/** append 入参：seq/ts 由 storage 分配 */
export type MessageEntryDraft = Omit<MessageEntry, 'seq' | 'ts' | 'type'> & { timestamp?: number };

function isMessageEntry(e: SessionEntry): e is MessageEntry {
  return e.type === 'message';
}

function isEventEntry(e: SessionEntry): e is EventEntry {
  return e.type === 'event';
}

export class SessionStorage {
  private path: string;
  private cache: SessionEntry[] = [];
  private nextSeq = 0;
  private loaded = false;
  readonly id: string;
  readonly createdAt: number;
  /**
   * 写串行化：append/appendEvent 共享一条 promise 链。
   * 流式事件（message_update）可能并发进入，串行保证 seq 分配与落盘顺序 = 调用顺序（单写入者）。
   */
  private writeChain: Promise<unknown> = Promise.resolve();

  constructor(sessionDir: string, sessionId: string, createdAt: number = Date.now()) {
    this.id = sessionId;
    this.createdAt = createdAt;
    this.path = join(sessionDir, `${sessionId}.jsonl`);
  }

  private async load(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    if (!existsSync(this.path)) return;

    const content = await readFile(this.path, 'utf-8');
    let next = 0;
    this.cache = content
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => {
        const raw = JSON.parse(line);
        // 旧格式（纯 message、无 seq/ts）：按行序补齐序号
        const seq = typeof raw.seq === 'number' ? raw.seq : next;
        next = Math.max(next, seq + 1);
        const ts = typeof raw.ts === 'number' ? raw.ts : raw.timestamp ?? 0;
        if (raw.type === 'event') {
          return { type: 'event', event: raw.event, seq, ts } as EventEntry;
        }
        return {
          type: 'message',
          role: raw.role ?? 'assistant',
          content: raw.content ?? '',
          toolCallId: raw.toolCallId,
          toolName: raw.toolName,
          toolCalls: raw.toolCalls,
          seq,
          ts,
        } as MessageEntry;
      });
    this.nextSeq = next;
  }

  /** 附加一条消息记录，返回带 seq/ts 的完整条目 */
  append(draft: MessageEntryDraft): Promise<MessageEntry> {
    this.writeChain = this.writeChain.then(() => this.doAppend(draft));
    return this.writeChain as Promise<MessageEntry>;
  }

  /** 附加一条事件记录（Agent 可观测行为），返回带 seq/ts 的完整条目 */
  appendEvent(event: AgentEvent, ts: number = Date.now()): Promise<EventEntry> {
    this.writeChain = this.writeChain.then(() => this.doAppendEvent(event, ts));
    return this.writeChain as Promise<EventEntry>;
  }

  private async doAppend(draft: MessageEntryDraft): Promise<MessageEntry> {
    await this.load();
    const entry: MessageEntry = {
      type: 'message',
      role: draft.role,
      content: draft.content,
      toolCallId: draft.toolCallId,
      toolName: draft.toolName,
      toolCalls: draft.toolCalls,
      seq: this.nextSeq++,
      ts: draft.timestamp ?? Date.now(),
    };
    // 先入内存缓存、后写文件：内存日志立即一致（同实例读取无竞态），写盘失败仍向上抛
    this.cache.push(entry);
    await appendFile(this.path, JSON.stringify(entry) + '\n', 'utf-8');
    return entry;
  }

  private async doAppendEvent(event: AgentEvent, ts: number): Promise<EventEntry> {
    await this.load();
    const entry: EventEntry = { type: 'event', event, seq: this.nextSeq++, ts };
    this.cache.push(entry);
    await appendFile(this.path, JSON.stringify(entry) + '\n', 'utf-8');
    return entry;
  }

  /** 读取全部条目（含事件；消息是其中的子集） */
  async readAll(): Promise<SessionEntry[]> {
    await this.load();
    return [...this.cache];
  }

  /** 只读消息条目（顺序即全序） */
  async readMessages(): Promise<MessageEntry[]> {
    await this.load();
    return this.cache.filter(isMessageEntry);
  }

  /** 读取 seq 之后的事件条目（SSE 回放用） */
  async eventsAfter(seq: number): Promise<EventEntry[]> {
    await this.load();
    return this.cache.filter(isEventEntry).filter((e) => e.seq > seq);
  }

  /** 当前最大序号；空日志返回 -1 */
  async lastSeq(): Promise<number> {
    await this.load();
    return this.nextSeq - 1;
  }

  /** 会话文件是否存在 */
  async exists(): Promise<boolean> {
    return existsSync(this.path);
  }

  /** 删除会话文件（清空对话时调用） */
  async delete(): Promise<void> {
    try {
      await unlink(this.path);
    } catch (e: any) {
      if (e.code !== 'ENOENT') throw e; // 文件不存在也算成功
    }
    this.cache = [];
    this.nextSeq = 0;
    this.loaded = false;
  }
}