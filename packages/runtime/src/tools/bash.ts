import type { Tool } from '@coding-agent/contracts';
import { exec } from 'child_process';
import { promisify } from 'util';

const asyncExec = promisify(exec);

export const bashTool: Tool = {
  name: 'bash',  // 保留原名，避免影响已有调用
  description: 'Execute a command using PowerShell Core (pwsh)',
  parameters: {
    type: 'object',
    properties: {
      command: { type: 'string' }
    },
    required: ['command']
  },
  execute: async (params) => {
    try {
      // 使用 pwsh 执行命令，统一跨平台
      // 注意：需要对命令中的双引号进行转义，防止注入，但这里保持原样（与旧行为一致）
      const cmd = `pwsh -Command "${params.command.replace(/"/g, '\\"')}"`;
      const { stdout, stderr } = await asyncExec(cmd, { encoding: 'utf8' });
      return stdout || stderr || 'Command executed with no output';
    } catch (error: any) {
      return `Command failed: ${error.message}\n${error.stderr || ''}`;
    }
  }
};