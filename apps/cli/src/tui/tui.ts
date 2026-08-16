/**
 * TUI 主类 — 组件树管理 + 差量渲染 + 焦点 + 输入路由
 *
 * 渲染策略（参照 pi-agent TUI）：
 *   - 首次渲染 / 宽度变化：\x1b[2J\x1b[H 清屏后全量输出
 *   - 后续渲染：逐行对比 previousLines vs newLines，
 *     用相对光标移动定位到变化行，\x1b[2K 清行后写新内容，
 *     内容增长时追加，缩短时清除多余行。
 *   - 50ms 去抖合并高频事件，\x1b[?2026h/l 同步输出防闪烁。
 */

import { Component, Container, CURSOR_MARKER } from "./component.ts";
import { ProcessTerminal } from "./terminal.ts";
import { parseKey, Key } from "./keys.ts";
import { visibleWidth } from "./utils.ts";

export class TUI extends Container {
  public terminal: ProcessTerminal;
  private previousLines: string[] = [];
  private previousWidth = 0;
  private cursorRow = 0; // 当前光标所在行号（0-based，内容末尾）
  private focusedComponent: Component | null = null;
  private renderQueued = false;
  private renderTimer: ReturnType<typeof setTimeout> | undefined;
  private lastRenderAt = 0;
  private static readonly DEBOUNCE_MS = 50;
  private stopped = false;

  constructor(terminal: ProcessTerminal) {
    super();
    this.terminal = terminal;
  }

  setFocus(component: Component | null): void {
    this.focusedComponent = component;
  }

  getFocused(): Component | null {
    return this.focusedComponent;
  }

  start(): void {
    this.stopped = false;
    this.terminal.start(
      (data) => this.handleInput(data),
      () => this.requestRender(),
    );
    this.terminal.hideCursor();
    this.requestRender();
  }

  stop(): void {
    this.stopped = true;
    if (this.renderTimer) {
      clearTimeout(this.renderTimer);
      this.renderTimer = undefined;
    }
    this.terminal.write("\r\n");
    this.terminal.showCursor();
    this.terminal.stop();
  }

  requestRender(force = false): void {
    if (force) {
      if (this.renderTimer) {
        clearTimeout(this.renderTimer);
        this.renderTimer = undefined;
      }
      this.renderQueued = true;
      this.lastRenderAt = 0;
      this.scheduleRender(0);
      return;
    }
    if (this.renderQueued) return;
    this.renderQueued = true;
    const elapsed = Date.now() - this.lastRenderAt;
    const delay = Math.max(0, TUI.DEBOUNCE_MS - elapsed);
    this.scheduleRender(delay);
  }

  private scheduleRender(delay: number): void {
    if (this.renderTimer) return;
    this.renderTimer = setTimeout(() => {
      this.renderTimer = undefined;
      if (this.stopped || !this.renderQueued) return;
      this.renderQueued = false;
      this.lastRenderAt = Date.now();
      this.doRender();
    }, delay);
  }

  private handleInput(data: string): void {
    const parsed = parseKey(data);
    if (parsed.key === Key.CtrlC) {
      this.stop();
      process.exit(0);
    }
    if (this.focusedComponent?.handleInput) {
      this.focusedComponent.handleInput(data);
      this.requestRender();
    }
  }

  private doRender(): void {
    if (this.stopped) return;
    const width = this.terminal.columns;

    // 1. 渲染所有组件
    const newLines = this.render(width);

    // 2. 提取光标位置
    const cursorPos = this.extractCursor(newLines);

    // 3. 首次渲染 / 宽度变化 → 全量
    if (this.previousLines.length === 0 || this.previousWidth !== width) {
      this.fullRender(newLines, cursorPos);
      this.previousLines = newLines;
      this.previousWidth = width;
      this.cursorRow = Math.max(0, newLines.length - 1);
      return;
    }

    // 4. 逐行比较，找出变化范围
    const maxLines = Math.max(newLines.length, this.previousLines.length);
    let firstChanged = -1;
    let lastChanged = -1;
    for (let i = 0; i < maxLines; i++) {
      const oldLine = i < this.previousLines.length ? this.previousLines[i] : "";
      const newLine = i < newLines.length ? newLines[i] : "";
      if (oldLine !== newLine) {
        if (firstChanged === -1) firstChanged = i;
        lastChanged = i;
      }
    }
    const appended = newLines.length > this.previousLines.length;
    if (appended) {
      if (firstChanged === -1) firstChanged = this.previousLines.length;
      lastChanged = newLines.length - 1;
    }

    // 5. 无变化 → 只更新光标
    if (firstChanged === -1) {
      this.positionCursor(cursorPos);
      this.previousWidth = width;
      return;
    }

    // 6. 差量更新（参照 pi-agent：相对移动 + \x1b[2K 清行）
    let buffer = "\x1b[?2026h";

    // 先用相对移动跳到变化行
    // 追加内容时，跳到上一行末尾再 \r\n 到新行，与 pi 一致
    const moveTarget = appended && firstChanged > 0 ? firstChanged - 1 : firstChanged;
    const lineDiff = moveTarget - this.cursorRow;
    if (lineDiff > 0) {
      buffer += `\x1b[${lineDiff}B`;
    } else if (lineDiff < 0) {
      buffer += `\x1b[${-lineDiff}A`;
    }
    buffer += appended ? "\r\n" : "\r";

    // 逐行渲染变化行
    const renderEnd = Math.min(lastChanged, newLines.length - 1);
    for (let i = firstChanged; i <= renderEnd; i++) {
      if (i > firstChanged) buffer += "\r\n";
      buffer += "\x1b[2K"; // 清空整行
      if (i < newLines.length) {
        buffer += newLines[i];
      }
    }

    // 内容缩短 → 清除多余行
    if (this.previousLines.length > newLines.length) {
      // 移到多余行区域
      const extraStart = Math.max(renderEnd, newLines.length - 1);
      if (extraStart > renderEnd) {
        buffer += `\x1b[${extraStart - renderEnd}B`;
      } else if (extraStart < renderEnd) {
        buffer += `\x1b[${renderEnd - extraStart}A`;
      }
      for (let i = newLines.length; i < this.previousLines.length; i++) {
        buffer += "\r\n\x1b[2K";
      }
      // 移回新内容末尾
      const moveBack = this.previousLines.length - newLines.length;
      buffer += `\x1b[${moveBack}A`;
    }

    buffer += "\x1b[?2026l";
    this.terminal.write(buffer);

    // 7. 更新光标位置 & 定位硬件光标
    this.cursorRow = Math.max(0, newLines.length - 1);
    this.positionCursor(cursorPos);

    // 8. 保存状态
    this.previousLines = newLines;
    this.previousWidth = width;
  }

  private fullRender(newLines: string[], cursorPos: { row: number; col: number } | null): void {
    let buffer = "\x1b[?2026h";
    buffer += "\x1b[2J\x1b[H";
    for (let i = 0; i < newLines.length; i++) {
      if (i > 0) buffer += "\r\n";
      buffer += "\x1b[2K";
      buffer += newLines[i];
    }
    buffer += "\x1b[?2026l";
    this.terminal.write(buffer);
    this.positionCursor(cursorPos);
    this.previousLines = newLines;
  }

  private extractCursor(lines: string[]): { row: number; col: number } | null {
    for (let row = lines.length - 1; row >= 0; row--) {
      const idx = lines[row].indexOf(CURSOR_MARKER);
      if (idx !== -1) {
        const col = visibleWidth(lines[row].slice(0, idx));
        lines[row] = lines[row].slice(0, idx) + lines[row].slice(idx + CURSOR_MARKER.length);
        return { row, col };
      }
    }
    return null;
  }

  private positionCursor(cursorPos: { row: number; col: number } | null): void {
    if (!cursorPos) {
      this.terminal.hideCursor();
      return;
    }
    this.terminal.write(`\x1b[${cursorPos.row + 1};${cursorPos.col + 1}H`);
    this.terminal.showCursor();
  }
}