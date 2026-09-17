/**
 * SessionPage —— 会话工作台。
 * 挂载流程：状态 → 一次性回放（?since=0 全量）→ 实时 SSE。
 * 之后一切视图由 store.events 派生；用户动作只走 REST。
 */
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import type { WorkspaceTreeNode } from '@coding-agent/contracts';
import { api } from '@/lib/api';
import { connectEvents, replayEvents } from '@/lib/sse';
import { useAgentStore } from '@/store/useAgentStore';
import {
  buildChatItems,
  deriveAgentStatus,
  derivePlan,
  deriveToolCards,
  deriveTurns,
  findPendingConfirmation,
  findPendingPlanConfirmation,
} from '@/lib/derive';
import { SessionNav } from '@/components/SessionNav';
import { ChatPanel } from '@/components/ChatPanel';
import { StatusBadge } from '@/components/StatusBadge';
import { TraceTimeline } from '@/components/TraceTimeline';
import { ToolList } from '@/components/ToolList';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PlanPanel } from '@/components/PlanPanel';
import { PlanApprovalDialog } from '@/components/PlanApprovalDialog';
import { WorkspaceTree } from '@/components/WorkspaceTree';
import { RawEventViewer } from '@/components/RawEventViewer';
import { Separator } from '@/components/ui/separator';

const DIFF_TOOLS = new Set(['edit', 'write']);

export function SessionPage() {
  const { id } = useParams<{ id: string }>();
  const sessionId = id!;
  const events = useAgentStore((s) => s.events);
  const conn = useAgentStore((s) => s.connStatus);
  const [tree, setTree] = useState<WorkspaceTreeNode | null>(null);

  // 挂载：重置 store → 补状态与文件树 → 回放全量历史 → 实时订阅
  useEffect(() => {
    const sid = sessionId;
    useAgentStore.getState().reset(sid);
    let disposed = false;
    let close: (() => void) | undefined;

    const boot = async () => {
      try {
        const st = await api.getSessionState(sid);
        if (!disposed) useAgentStore.getState().setSessionState(st);
      } catch {
        // host 未启动时保持 connecting 态
      }
      try {
        const t = await api.getWorkspaceTree(sid);
        if (!disposed) setTree(t);
      } catch {
        setTree(null);
      }
      try {
        const replayed = await replayEvents(sid, 0);
        if (!disposed) useAgentStore.getState().ingest(replayed);
      } catch {
        // 回放失败（历史为空/服务重启）不影响实时订阅
      }
      if (disposed) return;
      close = connectEvents(
        sid,
        (se) => useAgentStore.getState().ingest([se]),
        (c) => useAgentStore.getState().setConnStatus(c ? 'connected' : 'disconnected')
      );
    };
    void boot();
    return () => {
      disposed = true;
      close?.();
    };
  }, [sessionId]);

  // write/edit 工具结束后刷新文件树
  const lastTool = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      const ev = events[i]!.event;
      if (ev.type === 'tool_execution_end') return ev;
    }
    return undefined;
  }, [events]);

  useEffect(() => {
    if (lastTool && DIFF_TOOLS.has(lastTool.toolName)) {
      api.getWorkspaceTree(sessionId).then(setTree).catch(() => {});
    }
  }, [lastTool, sessionId]);

  const chatItems = useMemo(() => buildChatItems(events), [events]);
  const turns = useMemo(() => deriveTurns(events), [events]);
  const cards = useMemo(() => deriveToolCards(events), [events]);
  const { status, lastOutput } = useMemo(() => deriveAgentStatus(events), [events]);
  const pending = useMemo(() => findPendingConfirmation(events) ?? null, [events]);
  const plan = useMemo(() => derivePlan(events), [events]);
  const pendingPlan = useMemo(() => findPendingPlanConfirmation(events) ?? null, [events]);

  const working = status === 'working';

  const send = async (text: string) => {
    try {
      await api.chat(sessionId, text);
    } catch {
      // 409 等由事件流自行收敛；网络错误静默（连接徽章提示）
    }
  };

  const resolveConfirm = async (approved: boolean) => {
    if (!pending) return;
    try {
      await api.confirmToolCall(sessionId, pending.toolCallId, approved);
    } catch {
      // 超时等场景已由服务端拒绝，忽略
    }
  };

  const resolvePlanConfirm = async (approved: boolean, reason?: string) => {
    if (!pendingPlan) return;
    try {
      await api.confirmToolCall(sessionId, pendingPlan.planId, approved, reason);
    } catch {
      // 超时等场景已由服务端拒绝，忽略
    }
  };

  return (
    <div className="flex h-screen overflow-hidden">
      <SessionNav activeId={sessionId} />
      <main className="flex min-w-0 flex-1">
        <section className="min-w-0 flex-1">
          <ChatPanel
            items={chatItems}
            working={working}
            onSend={send}
            onAbort={() => void api.abort(sessionId)}
          />
        </section>

        <aside className="hidden w-[400px] shrink-0 flex-col overflow-y-auto border-l border-border/60 bg-card/20 lg:flex">
          <div className="flex items-center justify-between px-3 py-2.5">
            <span className="font-mono text-[11px] text-muted-foreground">{sessionId}</span>
            <StatusBadge status={status} conn={conn} lastOutput={lastOutput} />
          </div>
          <Separator />
          <div className="flex flex-col gap-3 p-3">
            <PlanPanel plan={plan} />
            <TraceTimeline turns={turns} />
            <ToolList cards={cards} onConfirm={(_id, approved) => void resolveConfirm(approved)} />
            <WorkspaceTree
              tree={tree}
              onRefresh={() => void api.getWorkspaceTree(sessionId).then(setTree).catch(() => {})}
            />
            <RawEventViewer events={events} />
          </div>
        </aside>
      </main>

      <ConfirmDialog pending={pending} onResolve={(approved) => void resolveConfirm(approved)} />
      <PlanApprovalDialog
        pending={pendingPlan}
        onResolve={(approved, reason) => void resolvePlanConfirm(approved, reason)}
      />
    </div>
  );
}