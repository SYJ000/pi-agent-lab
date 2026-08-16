/**
 * SessionsPage —— 会话概览（空态引导）。
 */
import { SessionNav } from '@/components/SessionNav';

export function SessionsPage() {
  return (
    <div className="flex h-screen overflow-hidden">
      <SessionNav />
      <main className="flex flex-1 items-center justify-center">
        <div className="max-w-md space-y-2 text-center">
          <h2 className="text-lg font-semibold">选择一个会话，或新建一个</h2>
          <p className="text-sm text-muted-foreground">
            coding-agent 以事件流驱动：消息、工具执行、时间线、文件变更全部由 SSE 事件派生。
            （右侧工作台可随时展开 RawEventViewer 查看原始事件）
          </p>
        </div>
      </main>
    </div>
  );
}