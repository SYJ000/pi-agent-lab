/**
 * ToolExecution 组件 — 显示工具调用
 */

import { Container, Component } from "../component.ts";
import { Text } from "./text.ts";

const CYAN = "\x1b[36m";
const GREEN = "\x1b[32m";
const RED = "\x1b[31m";
const YELLOW = "\x1b[33m";
const RESET = "\x1b[0m";
const DIM = "\x1b[2m";

export class ToolExecutionComponent extends Container {
  private toolName: string;
  private args: any;
  private result = "";
  private isError = false;
  private isComplete = false;
  private statusLine: Text;
  private resultLine?: Text;

  constructor(toolName: string, args: any) {
    super();
    this.toolName = toolName;
    this.args = args;

    const argsStr = this.formatArgs(args);
    this.statusLine = new Text(
      `${CYAN}⚡${RESET} ${YELLOW}${toolName}${RESET}${argsStr ? ` ${DIM}${argsStr}${RESET}` : ""}`,
      1, 0,
    );
    this.addChild(this.statusLine);
  }

  private formatArgs(args: any): string {
    if (!args) return "";
    try {
      if (typeof args === "string") return args;
      // 只显示关键参数，不显示完整 JSON
      const keys = Object.keys(args);
      const parts = keys.map(k => `${k}=${JSON.stringify(args[k]).slice(0, 40)}`);
      const str = parts.join(", ");
      if (str.length > 80) return str.slice(0, 80) + "…";
      return str;
    } catch {
      return String(args);
    }
  }

  setResult(result: string, isError = false): void {
    this.result = result;
    this.isError = isError;
    this.isComplete = true;

    // 结果只取前 100 个字符，多余省略
    const truncated = result.length > 100 ? result.slice(0, 100) + "…" : result;
    const color = isError ? RED : GREEN;
    const prefix = isError ? "✗" : "✓";

    // 移除旧的 resultLine 如果存在
    if (this.resultLine) {
      this.removeChild(this.resultLine);
    }

    this.resultLine = new Text(
      `  ${color}${prefix}${RESET} ${DIM}${truncated.replace(/\n/g, "\\n")}${RESET}`,
      1, 0,
    );
    this.addChild(this.resultLine);

    // 更新状态行：保留工具参数，追加完成状态
    const argsStr = this.formatArgs(this.args);
    this.statusLine.setText(
      `${CYAN}⚡${RESET} ${YELLOW}${this.toolName}${RESET}${argsStr ? ` ${DIM}${argsStr}${RESET}` : ""} ${DIM}${isError ? RED : GREEN}${isError ? "失败" : "完成"}${RESET}`,
    );
  }

  setPartialResult(partial: string): void {
    // 更新状态行显示执行中（保留参数）
    const argsStr = this.formatArgs(this.args);
    this.statusLine.setText(
      `${CYAN}⚡${RESET} ${YELLOW}${this.toolName}${RESET}${argsStr ? ` ${DIM}${argsStr}${RESET}` : ""} ${DIM}执行中...${RESET}`,
    );
  }

  invalidate(): void {
    super.invalidate();
  }
}