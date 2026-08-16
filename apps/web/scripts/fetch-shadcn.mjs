/**
 * 从 shadcn registry 拉取组件源码（递归解析依赖），写入 src/components/ui/。
 * CLI 因上游依赖（MCP SDK/zod）损坏无法使用时的确定替代。
 * 用法：node scripts/fetch-shadcn.mjs button badge card dialog alert-dialog input textarea scroll-area separator skeleton
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const ROOT = new URL('../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const STYLE = 'new-york';
const BASE = `https://ui.shadcn.com/r/styles/${STYLE}`;

const wanted = process.argv.slice(2);
const written = new Set();
const queue = [...wanted];

while (queue.length > 0) {
  const name = queue.shift();
  if (written.has(name)) continue;

  const res = await fetch(`${BASE}/${name}.json`);
  if (!res.ok) {
    console.error(`fetch failed: ${name} -> ${res.status}`);
    process.exit(1);
  }
  const entry = await res.json();

  for (const dep of entry.registryDependencies ?? []) {
    if (!written.has(dep)) queue.push(dep);
  }
  for (const file of entry.files ?? []) {
    const out = join(ROOT, file.path);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, file.content, 'utf-8');
    console.log(`+ ${file.path}`);
  }
  written.add(name);
}
console.log(`done: ${written.size} components`);