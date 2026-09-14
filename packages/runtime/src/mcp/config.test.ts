import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { loadMcpConfig } from './config';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mcp-config-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('loadMcpConfig', () => {
  it('loads mcpServers from the MCP_CONFIG path', async () => {
    const p = join(dir, 'mcp.json');
    await writeFile(p, JSON.stringify({ mcpServers: { echo: { command: 'node', args: ['x.mjs'] } } }));
    expect(loadMcpConfig({ MCP_CONFIG: p })).toEqual({ echo: { command: 'node', args: ['x.mjs'] } });
  });

  it('returns empty when the config file does not exist', () => {
    expect(loadMcpConfig({ MCP_CONFIG: join(dir, 'missing.json') })).toEqual({});
  });

  it('warns and returns empty on invalid JSON', async () => {
    const p = join(dir, 'bad.json');
    await writeFile(p, '{ not json');
    expect(loadMcpConfig({ MCP_CONFIG: p })).toEqual({});
  });

  it('returns empty when mcpServers key is absent', async () => {
    const p = join(dir, 'empty.json');
    await writeFile(p, '{}');
    expect(loadMcpConfig({ MCP_CONFIG: p })).toEqual({});
  });
});