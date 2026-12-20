import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { transformWithEsbuild, type Plugin } from 'vite'
import { precacheList, PUBLIC_PRECACHE } from './core'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

/**
 * The service worker's source as one classic script: `core.ts` without its `export`s, then
 * `worker.ts` without its import of core. A classic script, because module service workers
 * aren't in every browser yet; joined by hand, because the two files are all there is to bundle.
 */
export function serviceWorkerSource(): string {
  const core = read('./core.ts').replace(/^export /gm, '')
  const worker = read('./worker.ts').replace(/^import \{[^}]*\} from '\.\/core'\r?\n/m, '')
  if (worker.includes("from './core'")) throw new Error('worker.ts: unexpected import of ./core')
  return `${core}\n${worker}`
}

/** `sw.js` for a build of `version` that precaches `precache`. */
export async function buildServiceWorker(version: string, precache: readonly string[]): Promise<string> {
  const result = await transformWithEsbuild(serviceWorkerSource(), 'sw.ts', {
    loader: 'ts',
    target: 'es2020',
    minify: true,
    define: {
      __SW_VERSION__: JSON.stringify(version),
      __SW_PRECACHE__: JSON.stringify(precache),
    },
  })
  return `// SereneTab ${version}: offline support (site/serviceWorker/)\n${result.code}`
}

/**
 * Writes `sw.js` into the build (Big win 22). Not on the dev server: there is no service worker
 * there, so e2e tests and hot reloads never meet a cached file. `version` is the app's version
 * (`site/appVersion.ts`); every deploy has a new one, so the browser installs the new worker.
 */
export function serviceWorkerPlugin(version: () => string): Plugin {
  return {
    name: 'serenetab-service-worker',
    apply: 'build',
    async generateBundle(_options, bundle) {
      // `bundle` has the JS, CSS and fonts by now (index.html is added later, as '/')
      const precache = precacheList(Object.keys(bundle), PUBLIC_PRECACHE)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: await buildServiceWorker(version(), precache),
      })
    },
  }
}
