import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

/**
 * The app's version (Big win 33): `package.json` version + short commit, e.g. `0.0.0+d314e4b`.
 * The build writes it into the app (`__APP_VERSION__`) and into `version.json` next to
 * index.html, which open tabs poll to learn about a newer deploy (services/versionCheck.ts).
 * It also writes `assets.json`, every file of the build, for the live smoke test.
 *
 * The dev server (and so every e2e test) says `+dev`: a commit hash in the footer would make
 * every screenshot differ between commits.
 */

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

export interface VersionInfo {
  version: string
  /** The CHANGELOG.md heading the build shipped with ("" without one). */
  changelog: string
  builtAt: string
}

/** Always 7 characters, so the deploy workflow can predict it (`APP_COMMIT` = the deployed SHA). */
function shortCommit(): string {
  const fromWorkflow = process.env.APP_COMMIT
  if (fromWorkflow) return fromWorkflow.slice(0, 7)
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
      .slice(0, 7)
  } catch {
    return 'local'
  }
}

export function appVersion(mode: 'build' | 'serve'): string {
  const { version } = JSON.parse(read('../package.json')) as { version: string }
  return `${version}+${mode === 'serve' ? 'dev' : shortCommit()}`
}

export function versionPlugin(changelogLatest: () => string): Plugin {
  let version = ''
  const info = (): VersionInfo => ({
    version,
    changelog: changelogLatest(),
    builtAt: new Date().toISOString(),
  })
  return {
    name: 'serenetab-version',
    config(_config, env) {
      version = appVersion(env.command)
      return { define: { __APP_VERSION__: JSON.stringify(version) } }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== '/version.json') return next()
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-cache')
        res.end(JSON.stringify(info()))
      })
    },
    generateBundle(_options, bundle) {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: `${JSON.stringify(info(), null, 2)}\n`,
      })
      // Everything the build references; public/ files are copied later and aren't in `bundle`.
      const assets = Object.keys(bundle)
        .filter((name) => name.startsWith('assets/'))
        .sort()
      this.emitFile({
        type: 'asset',
        fileName: 'assets.json',
        source: `${JSON.stringify({ version, assets }, null, 2)}\n`,
      })
    },
  }
}
