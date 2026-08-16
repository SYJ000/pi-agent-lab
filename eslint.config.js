import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/sessions/**',
      'apps/backend/**',
      'apps/web/scripts/**', // Node 一次性引导脚本（shadcn registry 拉取）
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      // 部分防御性 catch 只有注释，属有意为之
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  prettier
);