/**
 * WorkspaceContext —— Agent 操作的文件系统边界抽象。
 *
 * P1 阶段只定义接口，不提供 sandbox 实现：
 * 工具执行保留 workspace isolation 能力，但当前工具仍按裸路径行为运行。
 * P3 实现沙箱时，provide 一个 enforce 的实现即可，工具签名无需变更。
 */
export interface WorkspaceContext {
  /** workspace 根目录（绝对路径） */
  readonly root: string;
  /** 将相对路径解析为 workspace 内的绝对路径 */
  resolve(relPath: string): string;
  /**
   * 校验绝对路径位于 workspace 根之内，越界时抛出错误。
   * 未实现沙箱时（P1），调用方可选择不调用该方法。
   */
  assertInside(absPath: string): void;
}

/** workspace 目录树的只读视图（Web File Explorer 数据源） */
export interface WorkspaceTreeNode {
  /** 相对 workspace 根；目录以 / 结尾，根为 / */
  path: string;
  name: string;
  type: 'file' | 'dir';
  size?: number;
  children?: WorkspaceTreeNode[];
}