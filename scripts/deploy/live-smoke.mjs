// Checks the deployed site over HTTP (Big win 33), after each deploy and once a day:
//
//   node scripts/deploy/live-smoke.mjs https://example.org/ [--expect-version 0.0.0+abc1234] [--wait 300] [--backend]
//
// With --expect-version it first waits (up to --wait seconds) until version.json names that
// version, since the host pulls the deploy branch a little after the push. Then: the start page,
// headers (cache, security), every file of the build (assets.json) answers 200, the static
// pages, and the http -> https and www redirects. The backend (Big win 47): /api/health must
// answer ok (with --backend it must exist; without, a 404 just means a static site), and with
// --expect-version the server must run that version too (it restarts on the deploy's
// tmp/restart.txt). The browser checks (console errors, the
// editor and sound starting) are e2e-live/, run by playwright.live.config.ts.

import { fileURLToPath } from 'node:url'

/** Headers every HTML answer must carry; `.htaccess` sets them. */
export const REQUIRED_HEADERS = {
  'x-content-type-options': /^nosniff$/i,
  'referrer-policy': /\S/,
  'x-frame-options': /^sameorigin$/i,
  'permissions-policy': /microphone=\(self\)/,
}

/**
 * Problems with the headers of the start page.
 * @param {Headers} headers
 * @param {{ https: boolean }} options
 * @returns {string[]}
 */
export function headerProblems(headers, { https }) {
  const problems = []
  for (const [name, pattern] of Object.entries(REQUIRED_HEADERS)) {
    const value = headers.get(name)
    if (value == null) problems.push(`header ${name} missing`)
    else if (!pattern.test(value)) problems.push(`header ${name} is "${value}"`)
  }
  if (!headers.get('content-security-policy') && !headers.get('content-security-policy-report-only'))
    problems.push('no Content-Security-Policy (or -Report-Only) header')
  if (https && !/max-age=\d{7,}/.test(headers.get('strict-transport-security') ?? ''))
    problems.push('Strict-Transport-Security missing or shorter than ~4 months')
  if (!/no-cache/.test(headers.get('cache-control') ?? '')) problems.push('start page is not served no-cache')
  return problems
}

/** Problems with the answer for a hashed build file. */
export function assetProblems(file, response) {
  if (response.status !== 200) return [`${file}: ${response.status}`]
  if (!/immutable/.test(response.headers.get('cache-control') ?? ''))
    return [`${file}: not cached as immutable`]
  return []
}

/** Runs `task` over `items`, `limit` at a time. */
async function pool(items, limit, task) {
  const results = []
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await task(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitForVersion(site, expected, seconds) {
  const deadline = Date.now() + seconds * 1000
  let seen = null
  while (Date.now() < deadline) {
    try {
      const response = await fetch(new URL(`version.json?t=${Date.now()}`, site), { cache: 'no-store' })
      if (response.ok) seen = (await response.json()).version
      if (seen === expected) return null
    } catch {
      // not there yet
    }
    await sleep(10_000)
  }
  return `version.json says ${seen ?? 'nothing'} after ${seconds} s, expected ${expected}`
}

/**
 * Problems with an /api/health answer (Big win 47).
 * @param {number} status
 * @param {unknown} body
 * @param {{ required: boolean, expectedVersion?: string }} options
 * @returns {{ problems: string[], present: boolean }}
 */
export function healthProblems(status, body, { required, expectedVersion }) {
  if (status === 404 && !required) return { problems: [], present: false }
  if (status === 404)
    return { problems: ['/api/health: 404 (no backend; is the Node.js app running?)'], present: false }
  const health = /** @type {{ status?: string, db?: string, version?: string }} */ (body ?? {})
  const problems = []
  if (status !== 200 || health.status !== 'ok')
    problems.push(`/api/health: ${status}, ${JSON.stringify(body)}`)
  if (expectedVersion && health.version !== expectedVersion)
    problems.push(
      `/api/health says version ${health.version ?? 'none'}, expected ${expectedVersion} (Node.js app not restarted?)`,
    )
  return { problems, present: true }
}

async function fetchHealth(site) {
  try {
    const response = await fetch(new URL(`api/health?t=${Date.now()}`, site), { cache: 'no-store' })
    const body = (response.headers.get('content-type') ?? '').includes('json') ? await response.json() : null
    if (body === null) await response.body?.cancel().catch(() => {})
    // A static site answers its 404 page (HTML) or index.html: no backend there.
    return { status: body === null && response.status === 200 ? 404 : response.status, body }
  } catch (error) {
    return { status: 0, body: error.message }
  }
}

async function backendProblems(site, { required, expectedVersion, waitSeconds }) {
  // The server restarts with the first request after the pull; give it a moment.
  const deadline = Date.now() + (expectedVersion ? Math.min(waitSeconds, 180) : 0) * 1000
  for (;;) {
    const { status, body } = await fetchHealth(site)
    const result = healthProblems(status, body, { required, expectedVersion })
    if (result.problems.length === 0 || Date.now() >= deadline) {
      console.log(result.present ? `backend: ${JSON.stringify(body)}` : 'note: no backend (/api/health 404)')
      return result.problems
    }
    await sleep(10_000)
  }
}

async function redirectProblems(site) {
  const problems = []
  const url = new URL(site)
  if (url.protocol === 'https:') {
    const http = new URL(site)
    http.protocol = 'http:'
    try {
      const response = await fetch(http, { redirect: 'manual' })
      const location = response.headers.get('location') ?? ''
      if (![301, 302, 307, 308].includes(response.status) || !location.startsWith('https://'))
        problems.push(`${http.href} answers ${response.status} without a redirect to https`)
    } catch (error) {
      problems.push(`${http.href}: ${error.message}`)
    }
  }
  const isAddress = /^[\d.]+$|^\[|^localhost$/.test(url.hostname)
  if (!url.hostname.startsWith('www.') && !isAddress) {
    const www = new URL(site)
    www.hostname = `www.${url.hostname}`
    try {
      const response = await fetch(www, { redirect: 'manual' })
      const location = response.headers.get('location') ?? ''
      if (![301, 302, 307, 308].includes(response.status) || new URL(location, www).hostname !== url.hostname)
        problems.push(`${www.href} answers ${response.status} without a redirect to ${url.hostname}`)
    } catch {
      // No DNS entry for www: nothing to redirect.
      console.log(`note: ${www.hostname} doesn't answer (no DNS entry?)`)
    }
  }
  return problems
}

async function startPageProblems(site, https) {
  const start = await fetch(site)
  if (start.status !== 200) return [`start page: ${start.status}`]
  const problems = headerProblems(start.headers, { https })
  if (!/<div id="app">/.test(await start.text())) problems.push('start page has no #app')
  return problems
}

/** Every file of the build (assets.json) answers 200 and is cached as immutable. */
async function buildFileProblems(site) {
  const listing = await fetch(new URL(`assets.json?t=${Date.now()}`, site))
  if (!listing.ok) return [`assets.json: ${listing.status}`]
  const { assets } = await listing.json()
  const results = await pool(assets, 8, async (file) => {
    const response = await fetch(new URL(file, site))
    await response.body?.cancel().catch(() => {})
    return assetProblems(file, response)
  })
  console.log(`checked ${assets.length} build files`)
  // One line for a missing cache rule, not one per file.
  const all = results.flat()
  const notImmutable = all.filter((problem) => problem.endsWith('not cached as immutable'))
  const problems = all.filter((problem) => !notImmutable.includes(problem))
  if (notImmutable.length > 0)
    problems.push(`${notImmutable.length} build files not cached as immutable, e.g. ${notImmutable[0]}`)
  return problems
}

async function main(args) {
  const siteArg = args[0]
  if (!siteArg || siteArg.startsWith('--')) {
    console.error(
      'usage: node scripts/deploy/live-smoke.mjs <site URL> [--expect-version v] [--wait seconds] [--backend]',
    )
    process.exit(1)
  }
  const option = (name) => {
    const index = args.indexOf(name)
    return index >= 0 ? args[index + 1] : undefined
  }
  const site = siteArg.endsWith('/') ? siteArg : `${siteArg}/`
  const https = site.startsWith('https://')
  const problems = []

  const expected = option('--expect-version')
  if (expected) {
    const late = await waitForVersion(site, expected, Number(option('--wait') ?? 300))
    if (late) {
      console.error(late)
      process.exit(1)
    }
  }

  problems.push(...(await startPageProblems(site, https)))
  problems.push(...(await buildFileProblems(site)))

  for (const page of [
    'impressum.html',
    'datenschutz.html',
    'privacy.html',
    'getting-started.html',
    'robots.txt',
  ]) {
    const response = await fetch(new URL(page, site))
    await response.body?.cancel().catch(() => {})
    if (response.status !== 200) problems.push(`${page}: ${response.status}`)
  }

  problems.push(...(await redirectProblems(site)))
  problems.push(
    ...(await backendProblems(site, {
      required: args.includes('--backend'),
      expectedVersion: expected,
      waitSeconds: Number(option('--wait') ?? 300),
    })),
  )

  if (problems.length > 0) {
    console.error(`Live smoke test of ${site} failed:`)
    for (const problem of problems) console.error(`- ${problem}`)
    process.exit(1)
  }
  console.log(`Live smoke test of ${site}: all good`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main(process.argv.slice(2))
