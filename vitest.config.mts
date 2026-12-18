import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      // Tests never use the real key or call Gemini
      GEMINI_API_KEY: '',
      AI_ENABLED: 'true',
      JWT_SECRET: 'test-secret-for-vitest-only-1234',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/unused',
    },
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
