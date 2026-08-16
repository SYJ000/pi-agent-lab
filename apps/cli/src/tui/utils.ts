/**
 * 终端工具函数
 */
/* eslint-disable no-control-regex -- ANSI 转义序列本来就是控制字符 */

// ANSI 转义序列正则
const ANSI_RE = /\x1b\[[0-9;]*[a-zA-Z]/g;

/** 剥离 ANSI 转义序列 */
export function stripAnsi(str: string): string {
  return str.replace(ANSI_RE, "");
}

/** 计算字符串的可见宽度（中文字符算 2，ANSI 不算） */
export function visibleWidth(str: string): number {
  let w = 0;
  let inAnsi = false;
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (c === "\x1b") { inAnsi = true; continue; }
    if (inAnsi) {
      if (c >= "a" && c <= "z" || c >= "A" && c <= "Z") { inAnsi = false; }
      continue;
    }
    const code = str.charCodeAt(i);
    if (code >= 0x4e00 && code <= 0x9fff) w += 2; // CJK
    else if (code >= 0xff00 && code <= 0xffef) w += 2; // 全角
    else w += 1;
  }
  return w;
}

/** 按宽度截断（保留 ANSI，strict=true 时不超过 width） */
export function truncateToWidth(str: string, width: number, strict = false): string {
  let w = 0;
  let inAnsi = false;
  let result = "";
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (c === "\x1b") { inAnsi = true; result += c; continue; }
    if (inAnsi) {
      result += c;
      if (c >= "a" && c <= "z" || c >= "A" && c <= "Z") { inAnsi = false; }
      continue;
    }
    const cw = c === "\t" ? 3 : visibleWidth(c);
    if (w + cw > width) {
      if (strict) break;
      result += c;
      w += cw;
    } else {
      result += c;
      w += cw;
    }
  }
  return result;
}

/** 按宽度换行（保留 ANSI） */
export function wrapText(text: string, width: number): string[] {
  if (!text) return [""];
  const lines: string[] = [];
  let current = "";
  let currentW = 0;

  // 按字符逐字处理
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\n") {
      lines.push(current);
      current = "";
      currentW = 0;
      continue;
    }
    const cw = c === "\t" ? 3 : visibleWidth(c);
    if (currentW + cw > width) {
      lines.push(current);
      current = "";
      currentW = 0;
    }
    current += c;
    currentW += cw;
  }
  if (current || lines.length === 0) lines.push(current);
  return lines;
}

/** 将 ANSI 文本按宽度智能换行（保留 ANSI 序列完整） */
export function wrapTextWithAnsi(text: string, width: number): string[] {
  if (!text) return [""];
  const lines: string[] = [];
  let current = "";
  let currentW = 0;
  let inAnsi = false;
  let ansiBuf = "";

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\x1b") { inAnsi = true; ansiBuf = c; continue; }
    if (inAnsi) {
      ansiBuf += c;
      if (c >= "a" && c <= "z" || c >= "A" && c <= "Z") {
        current += ansiBuf;
        ansiBuf = "";
        inAnsi = false;
      }
      continue;
    }
    if (c === "\n") {
      lines.push(current);
      current = "";
      currentW = 0;
      continue;
    }
    const cw = visibleWidth(c);
    if (currentW + cw > width) {
      lines.push(current);
      current = "";
      currentW = 0;
    }
    current += c;
    currentW += cw;
  }
  if (current || lines.length === 0) lines.push(current);
  return lines;
}

/** 给行填充背景色（pad 到 width） */
export function applyBackground(line: string, width: number, bgFn: (s: string) => string): string {
  const visible = visibleWidth(stripAnsi(line));
  const pad = Math.max(0, width - visible);
  return bgFn(line + " ".repeat(pad));
}