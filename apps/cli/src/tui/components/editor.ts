/**
 * Editor 组件 — 多行输入编辑器
 * 支持：字符输入、Backspace、Enter（提交）、Shift+Enter（换行）、
 *       Up/Down（历史导航）、Left/Right（光标移动）
 */

import { Component, CURSOR_MARKER } from "../component.ts";
import { parseKey, Key } from "../keys.ts";
import { visibleWidth, wrapText } from "../utils.ts";

const PROMPT = ">>> ";

export interface EditorOptions {
  onSubmit?: (text: string) => void;
  onChange?: (text: string) => void;
  history?: string[];
}

export class Editor implements Component {
  private buffer = "";
  private cursorPos = 0; // 在 buffer 中的字符索引
  private history: string[] = [];
  private historyIdx = -1; // -1 = 当前输入，0~N = 历史
  private onSubmit?: (text: string) => void;
  private onChange?: (text: string) => void;
  private promptText = PROMPT;

  constructor(options: EditorOptions = {}) {
    this.onSubmit = options.onSubmit;
    this.onChange = options.onChange;
    this.history = options.history || [];
  }

  setPrompt(prompt: string): void {
    this.promptText = prompt;
  }

  getText(): string {
    return this.buffer;
  }

  setText(text: string): void {
    this.buffer = text;
    this.cursorPos = text.length;
    this.historyIdx = -1;
  }

  clear(): void {
    this.buffer = "";
    this.cursorPos = 0;
    this.historyIdx = -1;
  }

  addToHistory(text: string): void {
    if (text.trim()) this.history.push(text);
    this.historyIdx = -1;
  }

  invalidate(): void {
    // 无需缓存
  }

  handleInput(data: string): void {
    const parsed = parseKey(data);

    switch (parsed.key) {
      case Key.Enter: {
        const text = this.buffer.trim();
        if (text) {
          this.addToHistory(text);
          this.onSubmit?.(text);
          this.clear();
        }
        break;
      }
      case Key.ShiftEnter: {
        // 换行
        this.buffer = this.buffer.slice(0, this.cursorPos) + "\n" + this.buffer.slice(this.cursorPos);
        this.cursorPos++;
        this.onChange?.(this.buffer);
        break;
      }
      case Key.Backspace: {
        if (this.cursorPos > 0) {
          this.buffer = this.buffer.slice(0, this.cursorPos - 1) + this.buffer.slice(this.cursorPos);
          this.cursorPos--;
          this.onChange?.(this.buffer);
        }
        this.historyIdx = -1;
        break;
      }
      case Key.ArrowLeft: {
        if (this.cursorPos > 0) this.cursorPos--;
        break;
      }
      case Key.ArrowRight: {
        if (this.cursorPos < this.buffer.length) this.cursorPos++;
        break;
      }
      case Key.ArrowUp: {
        if (this.history.length === 0) break;
        if (this.historyIdx === -1) {
          this.historyIdx = this.history.length - 1;
          this.buffer = this.history[this.historyIdx];
        } else if (this.historyIdx > 0) {
          this.historyIdx--;
          this.buffer = this.history[this.historyIdx];
        }
        this.cursorPos = this.buffer.length;
        this.onChange?.(this.buffer);
        break;
      }
      case Key.ArrowDown: {
        if (this.historyIdx === -1) break;
        if (this.historyIdx < this.history.length - 1) {
          this.historyIdx++;
          this.buffer = this.history[this.historyIdx];
        } else {
          this.historyIdx = -1;
          this.buffer = "";
        }
        this.cursorPos = this.buffer.length;
        this.onChange?.(this.buffer);
        break;
      }
      case Key.Home: {
        this.cursorPos = 0;
        break;
      }
      case Key.End: {
        this.cursorPos = this.buffer.length;
        break;
      }
      case Key.Delete: {
        if (this.cursorPos < this.buffer.length) {
          this.buffer = this.buffer.slice(0, this.cursorPos) + this.buffer.slice(this.cursorPos + 1);
          this.onChange?.(this.buffer);
        }
        break;
      }
      case Key.Char: {
        const ch = parsed.char || data;
        this.buffer = this.buffer.slice(0, this.cursorPos) + ch + this.buffer.slice(this.cursorPos);
        this.cursorPos += ch.length;
        this.onChange?.(this.buffer);
        this.historyIdx = -1;
        break;
      }
      default:
        break;
    }
  }

  render(width: number): string[] {
    const promptWidth = visibleWidth(this.promptText);
    const editorWidth = Math.max(1, width - promptWidth);

    const lines = this.buffer.split("\n");
    const result: string[] = [];
    let renderedLineBeforeCursor = 0; // 光标所在行之前的总渲染行数
    let cursorLine = 0; // 光标在第几行 buffer 行
    let cursorCol = 0;  // 光标在该行中的字符位置

    // 找光标所在 buffer 行
    let pos = 0;
    for (let i = 0; i < lines.length; i++) {
      const lineLen = lines[i].length;
      if (pos + lineLen >= this.cursorPos) {
        cursorLine = i;
        cursorCol = this.cursorPos - pos;
        break;
      }
      pos += lineLen + 1; // +1 for \n
    }
    if (cursorLine === 0 && this.cursorPos > 0) {
      // 光标在最后一行之后
      cursorLine = lines.length - 1;
      cursorCol = lines[cursorLine]?.length || 0;
    }

    // 渲染每行，支持自动换行
    for (let i = 0; i < lines.length; i++) {
      const lineContent = lines[i] || "";
      const maxWidth = i === 0 ? editorWidth : width;

      if (i === 0) {
        const wrapped = wrapText(lineContent, maxWidth);
        result.push(this.promptText + (wrapped[0] || ""));
        for (let j = 1; j < wrapped.length; j++) {
          result.push(wrapped[j]);
        }
        if (i < cursorLine) {
          renderedLineBeforeCursor += wrapped.length;
        }
      } else {
        const wrapped = wrapText(lineContent, maxWidth);
        for (const wl of wrapped) {
          result.push(wl);
        }
        if (i < cursorLine) {
          renderedLineBeforeCursor += wrapped.length;
        }
      }
    }

    // 空行
    if (result.length === 0) {
      result.push(this.promptText);
    }

    // 计算光标在渲染结果中的行号
    const cursorRenderLine = renderedLineBeforeCursor;

    // 在光标所在行放置光标标记
    if (cursorRenderLine < result.length) {
      // 光标在渲染行中的字符位置
      const colPos = cursorCol + (cursorLine === 0 ? this.promptText.length : 0);
      const line = result[cursorRenderLine];
      // 确保不超出行长度
      const safePos = Math.min(colPos, line.length);
      result[cursorRenderLine] = line.slice(0, safePos) + CURSOR_MARKER + line.slice(safePos);
    }

    return result;
  }

  }