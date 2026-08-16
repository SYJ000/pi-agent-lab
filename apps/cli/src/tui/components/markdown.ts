/**
 * 简易 Markdown 渲染组件
 * 支持：**粗体**、`内联代码`、```代码块```、# 标题、- 列表
 */

import { Component } from "../component.ts";
import { wrapTextWithAnsi, visibleWidth, stripAnsi } from "../utils.ts";

// ANSI 样式
const BOLD = "\x1b[1m";
const DIM = "\x1b[2m";
const RESET = "\x1b[0m";
const CYAN = "\x1b[36m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const MAGENTA = "\x1b[35m";
const BLUE = "\x1b[34m";
const RED = "\x1b[31m";
const BG_BLUE = "\x1b[44m";

export class Markdown implements Component {
  private text: string;
  private cachedText?: string;
  private cachedWidth?: number;
  private cachedLines?: string[];

  constructor(text = "") {
    this.text = text;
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

    const lines = this.text.split("\n");
    const result: string[] = [];

    let inCodeBlock = false;
    let codeBlockBuf = "";

    for (const rawLine of lines) {
      // 代码块
      if (rawLine.trimStart().startsWith("```")) {
        if (inCodeBlock) {
          // 结束代码块
          result.push(...this.renderCodeBlock(codeBlockBuf, width));
          codeBlockBuf = "";
          inCodeBlock = false;
        } else {
          inCodeBlock = true;
          codeBlockBuf = "";
        }
        continue;
      }
      if (inCodeBlock) {
        codeBlockBuf += rawLine + "\n";
        continue;
      }

      // 普通行
      result.push(...this.renderInline(rawLine, width));
    }

    // 未闭合的代码块
    if (codeBlockBuf) {
      result.push(...this.renderCodeBlock(codeBlockBuf, width));
    }

    this.cachedText = this.text;
    this.cachedWidth = width;
    this.cachedLines = result;
    return result.length > 0 ? result : [""];
  }

  private renderInline(line: string, width: number): string[] {
    if (!line.trim()) return [""];

    // 标题
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const color = level === 1 ? BOLD + CYAN : level === 2 ? CYAN : BOLD + YELLOW;
      const styled = `${color}${headingMatch[2]}${RESET}`;
      return wrapTextWithAnsi(styled, width);
    }

    // 列表项
    let processed = line;
    if (processed.match(/^[\s]*[-*+]\s+/)) {
      const indent = processed.match(/^(\s*)/)?.[1] || "";
      processed = processed.replace(/^(\s*)[-*+]\s+/, `$1${GREEN}•${RESET} `);
    }
    // 数字列表
    if (processed.match(/^\s*\d+\.\s+/)) {
      processed = processed.replace(/^(\s*\d+\.\s+)/, `${YELLOW}$1${RESET}`);
    }

    // 内联样式
    processed = this.renderInlineCode(processed);
    processed = this.renderBold(processed);

    return wrapTextWithAnsi(processed, width);
  }

  private renderInlineCode(line: string): string {
    // 替换 `code` 为绿色背景代码
    return line.replace(/`([^`]+)`/g, `${GREEN}${BG_BLUE}$1${RESET}`);
  }

  private renderBold(line: string): string {
    return line.replace(/\*\*(.+?)\*\*/g, `${BOLD}$1${RESET}`);
  }

  private renderCodeBlock(code: string, width: number): string[] {
    const lines = code.split("\n");
    const result: string[] = [];
    const prefix = `${DIM}│${RESET} `;
    const contentWidth = Math.max(1, width - 4);

    // 顶部分隔线
    result.push(`${DIM}┌${"─".repeat(Math.min(contentWidth + 1, 40))}${RESET}`);

    for (const line of lines) {
      const wrapped = wrapTextWithAnsi(line, contentWidth);
      for (const wl of wrapped) {
        result.push(`${prefix}${wl}`);
      }
    }

    // 底部分隔线
    result.push(`${DIM}└${"─".repeat(Math.min(contentWidth + 1, 40))}${RESET}`);
    return result;
  }
}