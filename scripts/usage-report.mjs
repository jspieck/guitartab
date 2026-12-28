// Monthly numbers from the web server's access log (Big win 36): visits, pages, features and
// where visitors came from. Runs locally on log files downloaded from Plesk (Dateien → logs/
// next to httpdocs: access_ssl_log and the rotated access_ssl_log.processed*.gz).
//
//   node scripts/usage-report.mjs access_ssl_log access_ssl_log.processed.1.gz …
//
// Reads the combined log format. Addresses are only compared in memory, never printed.
//
// What the numbers can't say: after the first visit the offline copy (sw.js) answers without
// the server, so features are only seen the first time a browser fetches their file, and the
// offline copy itself fetches every file at once. Those requests carry the referrer /sw.js and
// are left out. Returning visitors are therefore undercounted; the usage totals of the backend
// (services/backend/usage.ts) don't have this gap.

import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { createGunzip } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const LINE =
  /^(\S+) \S+ \S+ \[(\d{2})\/(\w{3})\/(\d{4})[^\]]*\] "(\S+) (\S+)[^"]*" (\d{3}) \S+(?: "([^"]*)" "([^"]*)")?/
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const BOT = /bot|crawl|spider|slurp|preview|monitor|curl|wget|python|headless|scan|facebookexternalhit|^-?$/i

/** Chunks that only load when someone uses the feature (names from vite.config.ts and the dialogs). */
const FEATURE_CHUNKS = {
  JamModal: 'Jam',
  ArrangeModal: 'Arrange',
  WritingModal: 'Write a part',
  ListenModal: 'Play along (listening)',
  RecordingModal: 'Play along with a recording',
  SongSheetModal: 'Song sheet',
  AudioExportModal: 'Audio export',
  VideoExportModal: 'Video export',
  ExampleSongsModal: 'Example songs',
  LibraryModal: 'Library',
  ShareModal: 'Share',
  TunerModal: 'Tuner',
  'studio-panels': 'Mixer, equalizer, compressor',
  'gp-import': 'Open a Guitar Pro file',
  'midi-import': 'Open a MIDI file',
  musicXmlImport: 'Open a MusicXML file',
  songExport: 'Export a file',
  classicalNotation: 'Standard notation',
  demoArrangement: 'First visit (demo song)',
}

/** One log line as an object, or null (not the combined format). */
export function parseLine(line) {
  const match = LINE.exec(line)
  if (!match) return null
  const [, ip, day, monthName, year, method, url, status, referrer = '', agent = ''] = match
  const month = MONTHS.indexOf(monthName) + 1
  if (month === 0) return null
  const monthKey = `${year}-${String(month).padStart(2, '0')}`
  return {
    ip,
    month: monthKey,
    day: `${monthKey}-${day}`,
    method,
    path: url.split(/[?#]/)[0],
    status: Number(status),
    referrer,
    agent,
  }
}

function hostOf(referrer) {
  try {
    return new URL(referrer).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function pageOf(path) {
  if (path === '/' || path === '/index.html') return 'editor'
  if (/^\/s\/[\w-]{16}\/?$/.test(path)) return 'shared songs (/s/…)'
  return /^\/[\w-]+\.html$/.test(path) ? path.slice(1) : null
}

function featureOf(path) {
  const chunk = /^\/assets\/(.+)-[\w-]{8}\.js$/.exec(path)?.[1]
  return chunk ? (FEATURE_CHUNKS[chunk] ?? null) : null
}

/** A page or file a person's browser got (not a bot, not an error). */
function isVisitorHit({ method, status, agent }) {
  const ok = (status >= 200 && status < 300) || status === 304
  return method === 'GET' && ok && !BOT.test(agent)
}

const add = (map, key, visitor) => {
  if (!map.has(key)) map.set(key, new Set())
  map.get(key).add(visitor)
}

/** Collects lines into numbers per month. A visit = one address and browser on one day. */
export function createReport() {
  const months = new Map()
  let skipped = 0
  return {
    add(line) {
      if (!line.trim()) return
      const hit = parseLine(line)
      if (hit == null) {
        skipped += 1
        return
      }
      if (!isVisitorHit(hit)) return
      const page = pageOf(hit.path)
      const feature = /\/sw\.js$/.test(hit.referrer) ? null : featureOf(hit.path)
      if (page == null && feature == null) return
      if (!months.has(hit.month))
        months.set(hit.month, {
          visits: new Set(),
          pages: new Map(),
          features: new Map(),
          sources: new Map(),
        })
      const month = months.get(hit.month)
      const visit = `${hit.day} ${hit.ip} ${hit.agent}`
      if (feature) add(month.features, feature, visit)
      if (!page) return
      month.visits.add(visit)
      add(month.pages, page, visit)
      const source = hostOf(hit.referrer)
      if (source && !/(^|\.)serenetab\.de$/.test(source)) add(month.sources, source, visit)
    },
    result() {
      const counts = (map) =>
        [...map]
          .map(([name, set]) => [name, set.size])
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      return {
        skipped,
        months: [...months]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([month, data]) => ({
            month,
            visits: data.visits.size,
            pages: counts(data.pages),
            features: counts(data.features),
            sources: counts(data.sources),
          })),
      }
    },
  }
}

export function formatReport({ months, skipped }) {
  const lines = []
  const section = (title, rows) => {
    if (rows.length === 0) return
    lines.push(`  ${title}`)
    for (const [name, count] of rows.slice(0, 20)) lines.push(`    ${String(count).padStart(6)}  ${name}`)
  }
  for (const month of months) {
    lines.push(`${month.month}: ${month.visits} visits`)
    section('Pages (visits)', month.pages)
    section('Features, first use per browser (visits)', month.features)
    section('Came from', month.sources)
    lines.push('')
  }
  if (months.length === 0) lines.push('No page views found.')
  if (skipped > 0) lines.push(`${skipped} lines were not in the combined log format and were skipped.`)
  return lines.join('\n')
}

async function main(files) {
  if (files.length === 0) {
    console.error('Usage: node scripts/usage-report.mjs <access log or .gz> …')
    process.exitCode = 1
    return
  }
  const report = createReport()
  for (const file of files) {
    const raw = createReadStream(file)
    const input = file.endsWith('.gz') ? raw.pipe(createGunzip()) : raw
    for await (const line of createInterface({ input, crlfDelay: Infinity })) report.add(line)
  }
  console.log(formatReport(report.result()))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2))
