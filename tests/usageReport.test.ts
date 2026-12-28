import { describe, expect, it } from 'vitest'
import { createReport, formatReport, parseLine } from '../scripts/usage-report.mjs'

/** The access log summary (Big win 36): `node scripts/usage-report.mjs`. */

const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; rv:130.0) Gecko/20100101 Firefox/130.0'

interface Hit {
  ip?: string
  day?: string
  url?: string
  status?: number
  referrer?: string
  agent?: string
}

function line({
  ip = '203.0.113.1',
  day = '05/Dec/2026',
  url = '/',
  status = 200,
  referrer = '-',
  agent = FIREFOX,
}: Hit) {
  return `${ip} - - [${day}:10:00:00 +0100] "GET ${url} HTTP/2.0" ${status} 512 "${referrer}" "${agent}"`
}

function reportOf(...hits: Hit[]) {
  const report = createReport()
  for (const hit of hits) report.add(line(hit))
  return report.result()
}

describe('usage report', () => {
  it('reads the combined log format, without the query', () => {
    expect(parseLine(line({ url: '/?layout=compact' }))).toMatchObject({
      month: '2026-12',
      day: '2026-12-05',
      path: '/',
      status: 200,
    })
    expect(parseLine('not a log line')).toBeNull()
  })

  it('counts one visit per address, browser and day', () => {
    const { months } = reportOf({}, {}, { day: '06/Dec/2026' }, { ip: '203.0.113.2' }, { day: '01/Nov/2026' })
    expect(months.map(({ month, visits }) => [month, visits])).toEqual([
      ['2026-11', 1],
      ['2026-12', 3],
    ])
  })

  it('leaves out bots, errors and what the offline copy fetched by itself', () => {
    const jam = '/assets/JamModal-d5d93dde.js'
    const { months } = reportOf(
      {},
      { ip: '203.0.113.9', agent: 'Googlebot/2.1' },
      { ip: '203.0.113.8', status: 404 },
      { url: jam, referrer: 'https://serenetab.de/sw.js' },
    )
    expect(months[0]).toMatchObject({ visits: 1, features: [] })
    expect(reportOf({ url: jam, referrer: 'https://serenetab.de/' }).months[0].features).toEqual([['Jam', 1]])
  })

  it('names pages, share links as one page, and other sites visitors came from', () => {
    const { months } = reportOf(
      { referrer: 'https://www.example.org/thread/1' },
      { url: '/getting-started.html', referrer: 'https://serenetab.de/' },
      { url: '/s/abcdefghijklmnop' },
    )
    expect(months[0].pages).toEqual([
      ['editor', 1],
      ['getting-started.html', 1],
      ['shared songs (/s/…)', 1],
    ])
    expect(months[0].sources).toEqual([['example.org', 1]])
  })

  it('never prints an address', () => {
    const text = formatReport(reportOf({}, { ip: '203.0.113.2' }))
    expect(text).toContain('2026-12: 2 visits')
    expect(text).not.toContain('203.0.113')
  })
})
