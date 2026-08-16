/**
 * 键盘事件解析 — 简化版，覆盖常见按键
 */

export enum Key {
  None,
  Enter,
  Backspace,
  Tab,
  Escape,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  CtrlC,
  CtrlD,
  CtrlL,
  PageUp,
  PageDown,
  Home,
  End,
  Delete,
  ShiftEnter,
  Char,
}

export interface ParsedKey {
  key: Key;
  char?: string; // 仅 Key.Char 时有值
}

/**
 * 解析原始输入数据为 Key 枚举
 */
export function parseKey(data: string): ParsedKey {
  if (data.length === 0) return { key: Key.None };

  // 单字符
  if (data.length === 1) {
    const code = data.charCodeAt(0);
    if (code === 3) return { key: Key.CtrlC };
    if (code === 4) return { key: Key.CtrlD };
    if (code === 12) return { key: Key.CtrlL };
    if (code === 13) return { key: Key.Enter };
    if (code === 8 || code === 127) return { key: Key.Backspace };
    if (code === 9) return { key: Key.Tab };
    if (code === 27) return { key: Key.Escape };
    // 可打印字符
    if (code >= 32 && code <= 126) return { key: Key.Char, char: data };
    return { key: Key.Char, char: data };
  }

  // 转义序列
  if (data[0] === "\x1b") {
    if (data === "\x1b") return { key: Key.Escape };
    if (data === "\x1b[A") return { key: Key.ArrowUp };
    if (data === "\x1b[B") return { key: Key.ArrowDown };
    if (data === "\x1b[C") return { key: Key.ArrowRight };
    if (data === "\x1b[D") return { key: Key.ArrowLeft };
    if (data === "\x1b[H") return { key: Key.Home };
    if (data === "\x1b[F") return { key: Key.End };
    if (data === "\x1b[3~") return { key: Key.Delete };
    if (data === "\x1b[5~") return { key: Key.PageUp };
    if (data === "\x1b[6~") return { key: Key.PageDown };
    if (data === "\x1b[1~") return { key: Key.Home };
    if (data === "\x1b[4~") return { key: Key.End };

    // Shift+Enter (\r 在原始模式下有时是 \x1b[13;2u)
    if (data === "\x1b[13;2u") return { key: Key.ShiftEnter };
  }

  // 回车在原始模式有时是 \r
  if (data === "\r") return { key: Key.Enter };

  return { key: Key.Char, char: data };
}