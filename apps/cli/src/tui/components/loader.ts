/**
 * Loader 组件 — 旋转动画 + 状态消息
 */

import { Component } from "../component.ts";
import { visibleWidth } from "../utils.ts";

const DEFAULT_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const SPINNER_COLOR = "\x1b[36m"; // 青色
const RESET = "\x1b[0m";

export class Loader implements Component {
  private frames: string[];
  private intervalMs: number;
  private currentFrame = 0;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private message = "";
  private running = false;
  private updateFn: (() => void) | null = null;

  constructor(frames?: string[], intervalMs?: number) {
    this.frames = frames || DEFAULT_FRAMES;
    this.intervalMs = intervalMs || 80;
  }

  /** 设置更新回调（由 TUI 应用层提供） */
  setUpdateFn(fn: () => void): void {
    this.updateFn = fn;
  }

  setMessage(msg: string): void {
    this.message = msg;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.currentFrame = 0;
    this.intervalId = setInterval(() => {
      this.currentFrame = (this.currentFrame + 1) % this.frames.length;
      this.updateFn?.();
    }, this.intervalMs);
  }

  stop(): void {
    this.running = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  isRunning(): boolean {
    return this.running;
  }

  invalidate(): void {
    // 无需缓存
  }

  render(width: number): string[] {
    if (!this.message) return [];
    const spinner = this.running
      ? `${SPINNER_COLOR}${this.frames[this.currentFrame]}${RESET} `
      : "";
    const line = `${spinner}${this.message}`;
    const pad = Math.max(0, width - visibleWidth(line));
    return [line + " ".repeat(pad)];
  }
}