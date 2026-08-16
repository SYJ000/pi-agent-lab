import type { Tool } from '@coding-agent/contracts';
import { exec } from 'child_process';
import { promisify } from 'util';

const asyncExec = promisify(exec);

export const bashTool: Tool = {
  name: 'bash',
  description: 'Execute a command',
  parameters: {
    type: 'object',
    properties: {
      command: { type: 'string' }
    },
    required: ['command']
  },
  execute: async (params) => {
    try {
      // Windows 上先切换编码再执行命令，避免中文乱码
      const cmd = process.platform === 'win32'
        ? `chcp 65001 >nul && ${params.command}`
        : params.command;
      const { stdout, stderr } = await asyncExec(cmd, { encoding: 'utf8' });
      return stdout || stderr || 'Command executed with no output';
    } catch (error: any) {
      return `Command failed: ${error.message}\n${error.stderr || ''}`;
    }
  }
};