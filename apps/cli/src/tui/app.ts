/**
 * App — TUI 应用层
 * 组装组件树，连接 Agent 事件到 TUI 组件
 */

import { TUI } from "./tui.ts";
import { Container } from "./component.ts";
import { Editor } from "./components/editor.ts";
import { Loader } from "./components/loader.ts";
import { Text } from "./components/text.ts";
import { AssistantMessageComponent } from "./components/assistant-message.ts";
import { ToolExecutionComponent } from "./components/tool-execution.ts";
import { ProcessTerminal } from "./terminal.ts";
import { Agent, type AgentEvent } from "@coding-agent/runtime";

const CYAN = "\x1b[36m";
const GREEN = "\x1b[32m";
const RESET = "\x1b[0m";
const DIM = "\x1b[2m";
const BOLD = "\x1b[1m";

export class App {
  private tui: TUI;
  private chatContainer: Container;
  private statusLoader: Loader;
  private editor: Editor;
  private agent: Agent;
  private currentAssistantMsg: AssistantMessageComponent | null = null;
  private currentToolExecutions: Map<string, ToolExecutionComponent> = new Map();

  constructor(agent: Agent) {
    this.agent = agent;

    // 创建 TUI
    this.tui = new TUI(new ProcessTerminal());

    // 聊天容器（历史消息）
    this.chatContainer = new Container();

    // 状态加载器
    this.statusLoader = new Loader();
    this.statusLoader.setUpdateFn(() => this.tui.requestRender());

    // 编辑器
    this.editor = new Editor({
      onSubmit: (text) => this.handleUserInput(text),
      history: [],
    });

    // 组装组件树
    this.tui.addChild(this.chatContainer);
    this.tui.addChild(this.statusLoader);
    this.tui.addChild(this.editor);

    // 设置焦点
    this.tui.setFocus(this.editor);

    // 绑定 Agent 事件
    this.setupAgentEvents();
  }

  private setupAgentEvents(): void {
    this.agent.on("agent_start", (e: AgentEvent) => {
      if (e.type === "agent_start") {
        this.statusLoader.setMessage("思考中...");
        this.statusLoader.start();
        this.tui.requestRender();
      }
    });

    this.agent.on("agent_end", (e: AgentEvent) => {
      if (e.type === "agent_end") {
        this.statusLoader.stop();
        this.statusLoader.setMessage("");
        this.currentAssistantMsg = null;
        this.currentToolExecutions.clear();
        this.tui.setFocus(this.editor);
        this.tui.requestRender();
      }
    });

    this.agent.on("message_start", (e: AgentEvent) => {
      if (e.type === "message_start") {
        // 创建新的 assistant 消息组件
        this.currentAssistantMsg = new AssistantMessageComponent("");
        this.chatContainer.addChild(this.currentAssistantMsg);
        this.tui.requestRender();
      }
    });

    this.agent.on("message_update", (e: AgentEvent) => {
      if (e.type === "message_update" && this.currentAssistantMsg) {
        this.currentAssistantMsg.updateContent(e.delta);
        this.tui.requestRender();
      }
    });

    this.agent.on("message_end", (e: AgentEvent) => {
      if (e.type === "message_end") {
        // 标记完成
        this.tui.requestRender();
      }
    });

    this.agent.on("tool_execution_start", (e: AgentEvent) => {
      if (e.type === "tool_execution_start") {
        if (this.currentAssistantMsg) {
          this.currentAssistantMsg.setHasToolCalls(true);
        }
        const comp = new ToolExecutionComponent(e.toolName, e.args);
        this.currentToolExecutions.set(e.toolCallId, comp);
        this.chatContainer.addChild(comp);
        this.tui.requestRender();
      }
    });

    this.agent.on("tool_execution_update", (e: AgentEvent) => {
      if (e.type === "tool_execution_update") {
        const comp = this.currentToolExecutions.get(e.toolCallId);
        if (comp) {
          comp.setPartialResult(e.partialResult);
          this.tui.requestRender();
        }
      }
    });

    this.agent.on("tool_execution_end", (e: AgentEvent) => {
      if (e.type === "tool_execution_end") {
        const comp = this.currentToolExecutions.get(e.toolCallId);
        if (comp) {
          comp.setResult(e.result, e.isError);
          this.tui.requestRender();
        }
      }
    });

    this.agent.on("turn_end", () => {
      this.tui.requestRender();
    });
  }

  private handleUserInput(text: string): void {
    // 正在处理中，忽略输入
    if (this.agent.getState().isStreaming) {
      return;
    }

    // 内置命令
    if (text === "/stop") {
      this.agent.abort();
      return;
    }
    if (text === "/clear") {
      this.chatContainer.clear();
      this.currentAssistantMsg = null;
      this.currentToolExecutions.clear();
      this.tui.requestRender();
      return;
    }

    // 在聊天容器添加用户消息
    const userMsg = new Text(
      `${GREEN}▓ 你${RESET} ${text}`,
      1, 0,
    );
    this.chatContainer.addChild(userMsg);
    this.tui.requestRender();

    // 发送给 Agent
    this.agent.prompt(text).catch(() => {});
  }

  async start(): Promise<void> {
    // 恢复历史
    await this.agent.restore();

    // 显示历史消息
    const state = this.agent.getState();
    for (const msg of state.messages) {
      if (msg.role === "user") {
        this.chatContainer.addChild(
          new Text(`${GREEN}▓ 你${RESET} ${msg.content}`, 1, 0),
        );
      } else if (msg.role === "assistant" && (msg.content.trim() || msg.toolCalls?.length)) {
        const comp = new AssistantMessageComponent(msg.content);
        if (msg.toolCalls?.length) comp.setHasToolCalls(true);
        this.chatContainer.addChild(comp);
      } else if (msg.role === "tool" && msg.toolName) {
        const comp = new ToolExecutionComponent(msg.toolName, {});
        comp.setResult(msg.content, false);
        this.chatContainer.addChild(comp);
      }
    }

    // 启动 TUI
    this.tui.start();
  }

  stop(): void {
    this.tui.stop();
  }
}