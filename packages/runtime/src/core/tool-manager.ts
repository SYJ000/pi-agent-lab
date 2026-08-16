import type { Tool } from '@coding-agent/contracts';

export class ToolManager {
  // ① 注册表：所有可用的工具
  private registry = new Map<string, Tool>();

  // ② 活跃列表：当前 session 可用的工具名
  private activeNames: string[] = [];

  register(tool: Tool): void {
    this.registry.set(tool.name, tool);
    this.activeNames.push(tool.name);
  }

  unregister(name: string): void {
    this.registry.delete(name);
    this.activeNames = this.activeNames.filter(n => n !== name);
  }

  getActive(): Tool[] {
    return this.activeNames.map(name => this.registry.get(name)!);
  }

  setActive(names: string[]): void {
    for (const n of names) {
      if (!this.registry.has(n)) throw new Error(`Unknown tool: ${n}`);
    }
    this.activeNames = [...names];
  }
  // 按名称获取工具
  get(name: string): Tool | undefined {
    return this.registry.get(name);
  }

  // 获取所有已注册的工具名
  getAllNames(): string[] {
    return Array.from(this.registry.keys());
  }

  // 获取全部已注册的工具
  getAll(): Tool[] {
    return Array.from(this.registry.values());
  }
}