/**
 * 组件接口 — 所有 UI 元素都实现此接口
 */
export interface Component {
  /** 渲染为行数组，width 为终端可用列数 */
  render(width: number): string[];

  /** 可选：接收键盘输入 */
  handleInput?(data: string): void;

  /** 清空渲染缓存，下次 render 时重建 */
  invalidate(): void;
}

/**
 * 光标标记 — 零宽 APC 序列，组件在光标位置插入此标记，
 * TUI 找到它后剥离并定位硬件光标
 */
export const CURSOR_MARKER = "\x1b_pi:c\x07";

/**
 * Container — 垂直堆叠子组件
 */
export class Container implements Component {
  children: Component[] = [];

  addChild(child: Component): void {
    this.children.push(child);
  }

  removeChild(child: Component): void {
    const idx = this.children.indexOf(child);
    if (idx !== -1) this.children.splice(idx, 1);
  }

  clear(): void {
    this.children = [];
  }

  invalidate(): void {
    for (const c of this.children) c.invalidate?.();
  }

  render(width: number): string[] {
    const lines: string[] = [];
    for (const c of this.children) {
      const cl = c.render(width);
      for (const l of cl) lines.push(l);
    }
    return lines;
  }
}