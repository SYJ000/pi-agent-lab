/**
 * AssistantMessage 组件 — 显示 LLM 回复，支持流式更新
 */

import { Container, Component } from "../component.ts";
import { Markdown } from "./markdown.ts";
import { Text } from "./text.ts";

const CYAN = "\x1b[36m";
const RESET = "\x1b[0m";
const DIM = "\x1b[2m";

export class AssistantMessageComponent extends Container {
  private content: string;
  private markdown: Markdown;
  private header: Text;
  private hasToolCalls = false;

  constructor(content = "") {
    super();
    this.content = content.trim(); // 去掉首尾空白，避免 \n\n 等残留
    // 头部
    this.header = new Text(`${CYAN}▓ 小迪${RESET}`, 1, 0);
    this.addChild(this.header);
    // Markdown 内容（空内容时不渲染出多余空行）
    this.markdown = new Markdown("");
    if (this.content) {
      this.markdown.setText(this.content);
    }
    this.addChild(this.markdown);
  }

  /** 流式更新内容（空内容不渲染，避免 \n\n 等空白符产生多余空行） */
  updateContent(delta: string): void {
    this.content += delta;
    const trimmed = this.content.trim();
    if (trimmed) {
      this.markdown.setText(trimmed);
    }
  }

  /** 标记有工具调用（改变渲染样式） */
  setHasToolCalls(val: boolean): void {
    this.hasToolCalls = val;
    if (val) {
      this.header.setText(`${CYAN}▓ 小迪${RESET} ${DIM}[工具调用]${RESET}`);
    }
  }

  getContent(): string {
    return this.content;
  }

  override invalidate(): void {
    super.invalidate();
    this.markdown.invalidate();
  }
}