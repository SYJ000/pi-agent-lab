import type { AgentEvent, EventType } from '@coding-agent/contracts';

type Listener = (event: AgentEvent) => void | Promise<void>;

export class EventBus {
  private listeners: Map<EventType, Listener[]> = new Map();
  private history: AgentEvent[] = [];  // 可选：记录所有事件，方便调试

  // 订阅事件
  on(type: EventType, listener: Listener): () => void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, []);
    }
    this.listeners.get(type)!.push(listener);     // ! 一定存在.绝对不会是 undefined / null

    // 返回取消订阅函数-------------防止内存泄漏
    return () => {
      const list = this.listeners.get(type);
      if (list) {
        const idx = list.indexOf(listener);                   // 找到位置
        if (idx !== -1) list.splice(idx, 1);       // splice 删掉订阅
      }
    };
  }

  // 发布事件
  async emit(event: AgentEvent): Promise<void> {
    this.history.push(event);
    const listeners = this.listeners.get(event.type);
    if (!listeners) return;

    for (const listener of listeners) {
      await listener(event);
    }
  }

  // 获取历史（调试用）
  getHistory(): AgentEvent[] {
    return [...this.history];           //返回副本，防止调用函数时被修改
  }

  // 清空历史
  clearHistory(): void {
    this.history = [];
  }
}