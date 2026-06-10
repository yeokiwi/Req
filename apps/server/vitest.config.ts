import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    hookTimeout: 30000,
    testTimeout: 30000,
    // Integration tests share one database; run files sequentially.
    fileParallelism: false,
  },
});
