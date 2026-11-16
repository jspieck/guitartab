// Keeps the previous deploys' hashed files for a while (Big win 33). A tab opened before a
// deploy still loads its lazy chunks by their old names; if they were gone, the next dialog it
// opens would fail ("Part of the app could not be loaded").
//
//   node scripts/deploy/keep-old-assets.mjs <previous deploy dir> <new dist dir> [days]
//
// Copies every file under <previous>/assets/ that the new build doesn't have into
// <dist>/assets/ and records in <dist>/retired-assets.json when each one left the build. A
// file retired more than [days] (default 30) ago is dropped. Without a previous deploy (first
// run, or the branch is new) it only writes an empty record.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const RECORD_FILE = 'retired-assets.json'
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Decides which old files stay.
 * @param {{ previousFiles: string[], currentFiles: string[], previousRecord: Record<string, string>, now: Date, maxAgeDays: number }} input
 *   file names relative to assets/; `previousRecord` maps a retired file to the ISO date it left the build
 * @returns {{ keep: string[], dropped: string[], record: Record<string, string> }}
 */
export function planRetiredAssets({ previousFiles, currentFiles, previousRecord, now, maxAgeDays }) {
  const current = new Set(currentFiles)
  const keep = []
  const dropped = []
  const record = {}
  for (const file of [...previousFiles].sort()) {
    if (current.has(file)) continue
    // Retired by this deploy, or carried over with the date it was first retired.
    const retiredAt = previousRecord[file] ?? now.toISOString()
    if (now.getTime() - Date.parse(retiredAt) > maxAgeDays * DAY_MS) {
      dropped.push(file)
      continue
    }
    keep.push(file)
    record[file] = retiredAt
  }
  return { keep, dropped, record }
}

function listFiles(dir, prefix = '') {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? listFiles(join(dir, entry.name), `${prefix}${entry.name}/`)
      : [`${prefix}${entry.name}`],
  )
}

function readRecord(dir) {
  const path = join(dir, RECORD_FILE)
  if (!existsSync(path)) return {}
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return {}
  }
}

function main([previousDir, distDir, days = '30']) {
  if (!previousDir || !distDir) {
    console.error('usage: node scripts/deploy/keep-old-assets.mjs <previous deploy dir> <dist dir> [days]')
    process.exit(1)
  }
  const { keep, dropped, record } = planRetiredAssets({
    previousFiles: listFiles(join(previousDir, 'assets')),
    currentFiles: listFiles(join(distDir, 'assets')),
    previousRecord: readRecord(previousDir),
    now: new Date(),
    maxAgeDays: Number(days),
  })
  for (const file of keep) {
    const target = join(distDir, 'assets', file)
    mkdirSync(join(target, '..'), { recursive: true })
    copyFileSync(join(previousDir, 'assets', file), target)
  }
  writeFileSync(join(distDir, RECORD_FILE), `${JSON.stringify(record, null, 2)}\n`)
  console.log(
    `Kept ${keep.length} file(s) of earlier deploys, dropped ${dropped.length} older than ${days} days.`,
  )
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2))
