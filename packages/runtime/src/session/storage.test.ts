import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { SessionStorage } from './storage';
import type { AgentEvent } from '@coding-agent/contracts';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'storage-test-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('SessionStorage (event journal)', () => {
  it('appends messages with auto-assigned seq/ts', async () => {
    const s = new SessionStorage(dir, 's1');
    const m1 = await s.append({ role: 'user', content: 'hello' });
    const m2 = await s.append({ role: 'assistant', content: 'hi' });

    expect(m1.seq).toBe(0);
    expect(m2.seq).toBe(1);
    expect(m1.ts).toBeGreaterThan(0);

    const all = await s.readAll();
    expect(all).toHaveLength(2);
    expect(await s.lastSeq()).toBe(1);
  });

  it('interleaves messages and events in one seq space; eventsAfter filters', async () => {
    const s = new SessionStorage(dir, 's2');
    const ev1: AgentEvent = { type: 'agent_start', userInput: 'u' };
    await s.append({ role: 'user', content: 'u' });
    await s.appendEvent(ev1);
    const ev2: AgentEvent = { type: 'agent_end', finalOutput: 'done', totalTurns: 1 };
    await s.appendEvent(ev2);

    expect(await s.readMessages()).toHaveLength(1);
    // 条目: seq0=message, seq1=agent_start, seq2=agent_end
    expect((await s.eventsAfter(0)).map((e) => e.event.type)).toEqual(['agent_start', 'agent_end']);
    expect((await s.eventsAfter(1)).map((e) => e.event.type)).toEqual(['agent_end']);
    expect((await s.eventsAfter(2))).toHaveLength(0);
    expect(await s.lastSeq()).toBe(2);
  });

  it('reads legacy JSONL (no seq/ts) and continues the seq space', async () => {
    const s = new SessionStorage(dir, 'legacy');
    await writeFile(
      join(dir, 'legacy.jsonl'),
      JSON.stringify({ type: 'message', role: 'user', content: 'old', timestamp: 1000 }) + '\n',
      'utf-8'
    );

    const entries = await s.readAll();
    expect(entries[0].type).toBe('message');
    if (entries[0].type === 'message') {
      expect(entries[0].seq).toBe(0);
      expect(entries[0].ts).toBe(1000);
      expect(entries[0].content).toBe('old');
    }

    const appended = await s.append({ role: 'assistant', content: 'new' });
    expect(appended.seq).toBe(1);
  });

  it('delete resets the journal', async () => {
    const s = new SessionStorage(dir, 's3');
    await s.append({ role: 'user', content: 'x' });
    await s.delete();
    expect(await s.readAll()).toHaveLength(0);
    const after = await s.append({ role: 'user', content: 'y' });
    expect(after.seq).toBe(0);
  });

  it('keeps file contents consistent with cache (persists across instances)', async () => {
    const s1 = new SessionStorage(dir, 's4');
    await s1.appendEvent({ type: 'agent_start', userInput: 'u' });

    const s2 = new SessionStorage(dir, 's4');
    expect((await s2.readAll()).length).toBe(1);
    expect(await s2.lastSeq()).toBe(0);
  });
});