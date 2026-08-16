import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

// 独立于 vite.config：避免 vitest 固定依赖的 vite 版本与项目 vite 版本类型冲突
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});