import { configDefaults, defineConfig } from 'vitest/config';

// *.phase2.test.ts は本物のエンジンが必要なテスト。
// 並列開発中の `npm test` では除外し、統合後に `npm run test:all` で全部流す。
export default defineConfig(({ mode }) => ({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    exclude:
      mode === 'phase2'
        ? configDefaults.exclude
        : [...configDefaults.exclude, 'tests/**/*.phase2.test.ts'],
  },
}));
