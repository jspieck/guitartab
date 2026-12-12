// Starts the built bundle (dist/app.js) against a throwaway SQLite file, waits for
// /api/health, sends one error report and stops it: proves the bundle boots, migrates and
// answers.  npm run smoke -w server  (after npm run build -w server)

import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('../dist/app.js', import.meta.url))
const dir = mkdtempSync(join(tmpdir(), 'serenetab-smoke-'))
const port = 39000 + Math.floor(Math.random() * 1000)
const base = `http://127.0.0.1:${port}`

const child = spawn(process.execPath, [app], {
  cwd: dir,
  env: {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(port),
    DB_DIALECT: 'sqlite',
    DB_STORAGE: join(dir, 'smoke.sqlite'),
    STATIC_DIR: 'off',
    LOG_FILE: join(dir, 'app.log'),
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let output = ''
child.stdout.on('data', (chunk) => (output += chunk))
child.stderr.on('data', (chunk) => (output += chunk))

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitForHealth() {
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited with ${child.exitCode}`)
    try {
      const response = await fetch(`${base}/api/health`)
      if (response.ok) return response.json()
    } catch {
      // not listening yet
    }
    await sleep(200)
  }
  throw new Error('no healthy answer within 20 s')
}

let failed = false
try {
  const health = await waitForHealth()
  if (health.status !== 'ok' || health.db !== 'ok') throw new Error(`health: ${JSON.stringify(health)}`)
  const report = await fetch(`${base}/api/reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'smoke test', stack: '', appVersion: health.version }),
  })
  if (report.status !== 204) throw new Error(`POST /api/reports answered ${report.status}`)
  console.log(`server smoke test passed: ${health.version}, health ok, report stored`)
} catch (error) {
  failed = true
  console.error(`server smoke test failed: ${error.message}\n${output}`)
} finally {
  child.kill()
  await new Promise((resolve) => (child.exitCode !== null ? resolve() : child.on('exit', resolve)))
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
// No process.exit(): on Windows it can trip a libuv assertion while fetch's sockets close.
process.exitCode = failed ? 1 : 0
