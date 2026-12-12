import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Server API tests (Big win 47): Express through supertest against an in-memory SQLite
// database (TEST_DB_DIALECT=mysql uses the DB_* variables instead, as CI's MySQL job does).
// Run with `npm run test:server` in the repository root.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    env: { NODE_ENV: 'test' },
    // A MySQL database is shared: one file at a time.
    fileParallelism: false,
  },
})
