/**
 * 终端封装 — 原始模式、写入、尺寸
 */
export class ProcessTerminal {
  private onInput?: (data: string) => void;
  private onResize?: () => void;
  private resizeTimer?: ReturnType<typeof setTimeout>;

  private _columns = 80;
  private _rows = 24;

  get columns(): number { return this._columns; }
  get rows(): number { return this._rows; }

  private readStdin = false;

  start(onInput: (data: string) => void, onResize: () => void): void {
    this.onInput = onInput;
    this.onResize = onResize;

    // 获取初始尺寸
    this._columns = process.stdout.columns || 80;
    this._rows = process.stdout.rows || 24;

    // 进入原始模式
    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true);
    }
    this.readStdin = true;
    process.stdin.resume();
    process.stdin.on("data", this.handleStdin);

    // 监听 resize — 轮询方式（兼容 Windows）
    this.startResizePolling();
  }

  stop(): void {
    this.readStdin = false;
    process.stdin.off("data", this.handleStdin);
    process.stdin.pause();
    if (process.stdin.isTTY) {
      process.stdin.setRawMode(false);
    }
    if (this.resizeTimer) {
      clearInterval(this.resizeTimer);
      this.resizeTimer = undefined;
    }
  }

  write(data: string): void {
    process.stdout.write(data);
  }

  hideCursor(): void {
    this.write("\x1b[?25l");
  }

  showCursor(): void {
    this.write("\x1b[?25h");
  }

  private handleStdin = (data: Buffer): void => {
    if (!this.readStdin) return;
    const str = data.toString("utf-8");
    this.onInput?.(str);
  };

  private startResizePolling(): void {
    let prevCols = this._columns;
    let prevRows = this._rows;
    this.resizeTimer = setInterval(() => {
      const cols = process.stdout.columns || 80;
      const rows = process.stdout.rows || 24;
      if (cols !== prevCols || rows !== prevRows) {
        prevCols = cols;
        prevRows = rows;
        this._columns = cols;
        this._rows = rows;
        this.onResize?.();
      }
    }, 500);
  }
}