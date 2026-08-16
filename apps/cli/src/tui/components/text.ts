/**
 * Text 组件 — 显示静态文本，支持换行和内边距
 */

import { Component } from "../component.ts";
import { wrapTextWithAnsi, visibleWidth, applyBackground } from "../utils.ts";

export class Text implements Component {
  protected text: string;
  protected paddingX: number;
  protected paddingY: number;
  protected customBg?: (s: string) => string;

  private cachedText?: string;
  private cachedWidth?: number;
  private cachedLines?: string[];

  constructor(text = "", paddingX = 1, paddingY = 0, customBg?: (s: string) => string) {
    this.text = text;
    this.paddingX = paddingX;
    this.paddingY = paddingY;
    this.customBg = customBg;
  }

  setText(text: string): void {
    this.text = text;
    this.cachedText = undefined;
    this.cachedWidth = undefined;
    this.cachedLines = undefined;
  }

  invalidate(): void {
    this.cachedText = undefined;
    this.cachedWidth = undefined;
    this.cachedLines = undefined;
  }

  render(width: number): string[] {
    if (this.cachedLines && this.cachedText === this.text && this.cachedWidth === width) {
      return this.cachedLines;
    }
    if (!this.text) {
      this.cachedText = this.text;
      this.cachedWidth = width;
      this.cachedLines = [];
      return [];
    }
    const contentWidth = Math.max(1, width - this.paddingX * 2);
    const wrapped = wrapTextWithAnsi(this.text, contentWidth);
    const lines: string[] = [];

    const leftPad = " ".repeat(this.paddingX);
    const rightPad = " ".repeat(this.paddingX);

    for (const line of wrapped) {
      const padded = leftPad + line + rightPad;
      if (this.customBg) {
        lines.push(applyBackground(padded, width, this.customBg));
      } else {
        const pw = visibleWidth(padded);
        const pad = Math.max(0, width - pw);
        lines.push(padded + " ".repeat(pad));
      }
    }

    // 上下内边距
    const emptyLine = " ".repeat(width);
    const top: string[] = [];
    const bottom: string[] = [];
    for (let i = 0; i < this.paddingY; i++) {
      const line = this.customBg ? applyBackground(emptyLine, width, this.customBg) : emptyLine;
      top.push(line);
    }
    for (let i = 0; i < this.paddingY; i++) {
      const line = this.customBg ? applyBackground(emptyLine, width, this.customBg) : emptyLine;
      bottom.push(line);
    }

    const result = [...top, ...lines, ...bottom];
    this.cachedText = this.text;
    this.cachedWidth = width;
    this.cachedLines = result;
    return result.length > 0 ? result : [""];
  }
}