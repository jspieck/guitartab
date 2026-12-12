// Bundles the server into one file, dist/app.js (CommonJS, Node 20), that Plesk Passenger
// starts without an `npm install` on the host:  npm run build -w server
//
// The version is the app's scheme (site/appVersion.ts): package.json version + short commit
// (APP_COMMIT in the deploy workflow, else git).

import { execSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))

function shortCommit() {
  if (process.env.APP_COMMIT) return process.env.APP_COMMIT.slice(0, 7)
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
      .slice(0, 7)
  } catch {
    return 'local'
  }
}

const { version } = JSON.parse(readFileSync(here('../../package.json'), 'utf8'))
const appVersion = `${version}+${shortCommit()}`
const outfile = here('../dist/app.js')

await build({
  entryPoints: [here('../src/app.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  // Readable stack traces in logs/app.log; the file is not served to browsers.
  minify: false,
  legalComments: 'none',
  define: { __APP_VERSION__: JSON.stringify(appVersion) },
  // Sequelize's other dialects are required by name only when used. sqlite3 is a native module
  // for tests and local starts (it resolves from node_modules there, never on the host).
  external: [
    'sqlite3',
    'pg',
    'pg-hstore',
    'pg-native',
    'tedious',
    'mariadb',
    'oracledb',
    'ibm_db',
    'snowflake-sdk',
  ],
  logLevel: 'warning',
})

console.log(`server/dist/app.js ${appVersion}, ${Math.round(statSync(outfile).size / 1024)} KB`)
