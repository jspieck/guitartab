import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { unzipSync } from 'fflate'
import LZString from 'lz-string'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CSRF_HEADER, CSRF_VALUE, SHARE_LIMITS } from '../../src/types/backendApi'
import { pruneOldRows } from '../src/retention'
import { renderSharePage, sharePageInfo } from '../src/shares'
import { ADMIN_TOKEN, createTestApp, type TestApp } from './helpers/testApp'

/** Big win 49: share links, their page with link-preview tags, reports and takedowns. */

let t: TestApp
let staticDir: string

const INDEX_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>SereneTab – guitar tab editor and player</title>
    <meta name="description" content="Site description" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="SereneTab – guitar tab editor and player" />
    <meta property="og:description" content="Site og description" />
    <meta property="og:image" content="/og-image.png" />
    <meta name="twitter:image" content="/og-image.png" />
    <link rel="canonical" href="https://example.org/" />
    <script type="module" src="/assets/index-abc.js"></script>
  </head>
  <body><div id="app"><a href="getting-started.html">Getting started</a> <a href="#x">x</a>
  <a href="https://example.com/">ext</a></div></body>
</html>`

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(40, 1),
])

function gtFile(title = 'Song', artist = 'Band', bars = 2): string {
  const parts = [
    JSON.stringify({ title, artist, author: '' }),
    JSON.stringify([Array.from({ length: bars }, () => [[{}]])]),
    JSON.stringify(Array.from({ length: bars }, () => ({ numerator: 4, denominator: 4 }))),
    JSON.stringify([{ name: 'Guitar' }]),
    JSON.stringify([25]),
    JSON.stringify([]),
  ]
  return Buffer.from(LZString.compressToUint8Array(parts.join('%%%'))).toString('base64')
}

function client() {
  const agent = request.agent(t.app)
  const withHeader = <T extends { set(name: string, value: string): T }>(req: T) =>
    req.set(CSRF_HEADER, CSRF_VALUE)
  return {
    get: (url: string) => agent.get(url),
    post: (url: string, body?: object) => withHeader(agent.post(url)).send(body),
    put: (url: string, body?: object) => withHeader(agent.put(url)).send(body),
    patch: (url: string, body?: object) => withHeader(agent.patch(url)).send(body),
    delete: (url: string, body?: object) => withHeader(agent.delete(url)).send(body),
  }
}

async function signedUp(email: string, displayName = '') {
  const c = client()
  const res = await c.post('/api/auth/signup', { email, password: 'correct horse battery', displayName })
  expect(res.status).toBe(201)
  return c
}

async function songOf(c: ReturnType<typeof client>, title = 'Wonderwall', artist = 'Oasis') {
  const res = await c.post('/api/songs', { data: gtFile(title, artist) })
  expect(res.status).toBe(201)
  return res.body.song as { id: string; revision: number }
}

async function shareOf(c: ReturnType<typeof client>, songId: string, options: object = {}) {
  const res = await c.post('/api/shares', { songId, ...options })
  expect(res.status).toBe(201)
  return res.body.share as { id: string }
}

const admin = (req: request.Test) => req.set('Authorization', `Bearer ${ADMIN_TOKEN}`)

beforeAll(async () => {
  staticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'serenetab-share-'))
  fs.writeFileSync(path.join(staticDir, 'index.html'), INDEX_HTML)
  t = await createTestApp({ staticDir, publicUrl: 'https://tabs.example.org' })
})

afterAll(async () => {
  await t.db.sequelize.close()
  fs.rmSync(staticDir, { recursive: true, force: true })
})

beforeEach(async () => {
  await t.db.ShareReport.destroy({ where: {} })
  await t.db.Share.destroy({ where: {} })
  await t.db.LibraryRevision.destroy({ where: {} })
  await t.db.LibrarySong.destroy({ where: {} })
  await t.db.UserSession.destroy({ where: {} })
  await t.db.User.destroy({ where: {} })
})

describe('creating and managing links', () => {
  it('creates an unguessable link with a start bar, loop and speed, listed for its owner only', async () => {
    const ann = await signedUp('ann@example.org')
    const song = await songOf(ann)
    const res = await ann.post('/api/shares', {
      songId: song.id,
      bar: 4,
      loop: { start: 4, end: 7 },
      speed: 75,
      expiresInDays: 7,
    })
    expect(res.status).toBe(201)
    const share = res.body.share
    expect(share.id).toMatch(/^[A-Za-z0-9_-]{16}$/)
    expect(share).toMatchObject({ songId: song.id, bar: 4, loop: { start: 4, end: 7 }, speed: 75, views: 0 })
    const days = (new Date(share.expiresAt).getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(6.9)
    expect((await ann.get(`/api/shares?songId=${song.id}`)).body.shares).toHaveLength(1)

    const bob = await signedUp('bob@example.org')
    expect((await bob.get('/api/shares')).body.shares).toEqual([])
    expect((await bob.patch(`/api/shares/${share.id}`, { speed: 50 })).status).toBe(404)
    expect((await bob.delete(`/api/shares/${share.id}`)).status).toBe(404)
    // Someone else's song can't be shared.
    expect((await bob.post('/api/shares', { songId: song.id })).status).toBe(404)
  })

  it('validates the options, needs a session and the CSRF header', async () => {
    const ann = await signedUp('ann@example.org')
    const song = await songOf(ann)
    expect((await ann.post('/api/shares', { songId: song.id, loop: { start: 5, end: 2 } })).status).toBe(400)
    expect((await ann.post('/api/shares', { songId: song.id, speed: 500 })).status).toBe(400)
    expect((await ann.post('/api/shares', { songId: song.id, expiresInDays: 0 })).status).toBe(400)
    expect(
      (await request(t.app).post('/api/shares').set(CSRF_HEADER, CSRF_VALUE).send({ songId: song.id }))
        .status,
    ).toBe(401)
    expect((await request(t.app).post('/api/shares').send({ songId: song.id })).status).toBe(403)
  })

  it('changes the options and the expiry, and turns the link off for good', async () => {
    const ann = await signedUp('ann@example.org')
    const song = await songOf(ann)
    const share = await shareOf(ann, song.id, { expiresInDays: 1 })
    const patched = await ann.patch(`/api/shares/${share.id}`, { expiresInDays: null, bar: 2, loop: null })
    expect(patched.body.share).toMatchObject({ expiresAt: null, bar: 2, loop: null })
    expect((await ann.delete(`/api/shares/${share.id}`)).status).toBe(204)
    expect((await request(t.app).get(`/api/public/shares/${share.id}`)).status).toBe(404)
  })

  it(`allows ${SHARE_LIMITS.perSong} open links per song`, async () => {
    const ann = await signedUp('ann@example.org')
    const song = await songOf(ann)
    for (let i = 0; i < SHARE_LIMITS.perSong; i++) await shareOf(ann, song.id)
    const res = await ann.post('/api/shares', { songId: song.id })
    expect(res.status).toBe(409)
    expect(res.body).toEqual({ code: 'SHARE_LIMIT' })
  })
})

describe('opening a link', () => {
  it('gives anyone the newest version with the options, without the owner e-mail', async () => {
    const ann = await signedUp('ann@example.org', 'Ann')
    const song = await songOf(ann)
    const share = await shareOf(ann, song.id, { bar: 1, speed: 60 })
    expect(
      (await ann.put(`/api/songs/${song.id}`, { data: gtFile('Wonderwall', 'Oasis', 3), baseRevision: 1 }))
        .status,
    ).toBe(200)

    const res = await request(t.app).get(`/api/public/shares/${share.id}`)
    expect(res.status).toBe(200)
    expect(res.body.share).toMatchObject({
      id: share.id,
      title: 'Wonderwall',
      artist: 'Oasis',
      revision: 2,
      sharedBy: 'Ann',
      bar: 1,
      speed: 60,
      loop: null,
    })
    expect(Buffer.from(res.body.data, 'base64').toString('base64')).toBe(gtFile('Wonderwall', 'Oasis', 3))
    expect(JSON.stringify(res.body)).not.toContain('ann@example.org')
    await request(t.app).get(`/api/public/shares/${share.id}`)
    expect((await ann.get('/api/shares')).body.shares[0].views).toBe(2)
  })

  it('answers expired, unknown and malformed links', async () => {
    const ann = await signedUp('ann@example.org')
    const song = await songOf(ann)
    const share = await shareOf(ann, song.id, { expiresInDays: 1 })
    await t.db.Share.update({ expiresAt: new Date(Date.now() - 1000) }, { where: { id: share.id } })
    const expired = await request(t.app).get(`/api/public/shares/${share.id}`)
    expect(expired.status).toBe(410)
    expect(expired.body).toEqual({ code: 'SHARE_EXPIRED' })
    expect((await request(t.app).get('/api/public/shares/AAAAAAAAAAAAAAAA')).status).toBe(404)
    expect((await request(t.app).get('/api/public/shares/x')).status).toBe(404)
  })

  it('stops working when the song is deleted', async () => {
    const ann = await signedUp('ann@example.org')
    const song = await songOf(ann)
    const share = await shareOf(ann, song.id)
    expect((await ann.delete(`/api/songs/${song.id}`)).status).toBe(204)
    expect((await request(t.app).get(`/api/public/shares/${share.id}`)).status).toBe(404)
    expect(await t.db.Share.count()).toBe(0)
  })
})

describe('the page /s/<id>', () => {
  it('is index.html with the song’s title, description and preview image, kept out of search engines', async () => {
    const ann = await signedUp('ann@example.org')
    const song = await songOf(ann, 'Rock & "Roll" <Suite>', 'The Band')
    const share = await shareOf(ann, song.id)
    const res = await request(t.app).get(`/s/${share.id}`)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/text\/html/)
    expect(res.headers['cache-control']).toBe('no-cache')
    const html = res.text
    expect(html).toContain(
      '<meta property="og:title" content="Rock &#38; &#34;Roll&#34; &#60;Suite&#62; – The Band" />',
    )
    expect(html).toContain(`<meta property="og:url" content="https://tabs.example.org/s/${share.id}" />`)
    expect(html).toContain('<meta property="og:image" content="https://tabs.example.org/og-image.png" />')
    expect(html).toContain('<meta name="robots" content="noindex" />')
    expect(html).not.toContain('Site og description')
    expect(html).not.toContain('<Suite>')
    expect(html.match(/<title>/g)).toHaveLength(1)
    expect(html).toContain('href="/getting-started.html"')
    expect(html).toContain('href="#x"')
    expect(html).toContain('href="https://example.com/"')
    expect(html).toContain('src="/assets/index-abc.js"')
  })

  it('says why a link does not open, with 404 and 410', async () => {
    const ann = await signedUp('ann@example.org')
    const song = await songOf(ann)
    const share = await shareOf(ann, song.id, { expiresInDays: 1 })
    await t.db.Share.update({ expiresAt: new Date(Date.now() - 1000) }, { where: { id: share.id } })
    const expired = await request(t.app).get(`/s/${share.id}`)
    expect(expired.status).toBe(410)
    expect(expired.text).toContain('This shared song has expired.')
    expect(expired.text).not.toContain('Wonderwall')
    const missing = await request(t.app).get('/s/AAAAAAAAAAAAAAAA')
    expect(missing.status).toBe(404)
    expect(missing.text).toContain('does not exist or was turned off')
    expect(missing.text).toContain('<title>Shared song – SereneTab</title>')
  })

  it('serves the preview image the owner uploaded, versioned by the song revision', async () => {
    const ann = await signedUp('ann@example.org')
    const song = await songOf(ann)
    const share = await shareOf(ann, song.id)
    expect((await request(t.app).get(`/s/${share.id}/preview`)).headers.location).toBe('/og-image.png')
    expect(
      (
        await ann.put(`/api/shares/${share.id}/preview`, {
          data: Buffer.from('<svg/>').toString('base64'),
          revision: 1,
        })
      ).status,
    ).toBe(400)
    const saved = await ann.put(`/api/shares/${share.id}/preview`, {
      data: PNG.toString('base64'),
      revision: 1,
    })
    expect(saved.status).toBe(200)
    expect(saved.body.share.previewRevision).toBe(1)
    const image = await request(t.app).get(`/s/${share.id}/preview?v=1`)
    expect(image.status).toBe(200)
    expect(image.headers['content-type']).toBe('image/png')
    expect(Buffer.from(image.body).equals(PNG)).toBe(true)
    const page = await request(t.app).get(`/s/${share.id}`)
    expect(page.text).toContain(`content="https://tabs.example.org/s/${share.id}/preview?v=1"`)
    const bob = await signedUp('bob@example.org')
    expect(
      (await bob.put(`/api/shares/${share.id}/preview`, { data: PNG.toString('base64'), revision: 1 }))
        .status,
    ).toBe(404)
  })
})

describe('the share page texts', () => {
  it('renders the preview texts for a song without an artist', () => {
    const info = sharePageInfo(
      { publicUrl: 'https://x.org' },
      'id',
      'open',
      { title: 'Etude', artist: '', trackCount: 1 },
      null,
    )
    expect(info.title).toBe('Etude')
    expect(info.description).toContain('1 track')
    expect(renderSharePage('<html><head><title>a</title></head></html>', info)).toContain(
      '<title>Etude – SereneTab</title>',
    )
  })
})

describe('reports and takedowns', () => {
  it('takes a reported link down, blocks sharing the song again, and restores it', async () => {
    const ann = await signedUp('ann@example.org')
    const song = await songOf(ann)
    const share = await shareOf(ann, song.id)
    const report = await request(t.app).post(`/api/public/shares/${share.id}/report`).send({
      reason: 'copyright',
      message: 'This is my song, published without permission.',
      contact: 'owner@label.example',
    })
    expect(report.status).toBe(201)
    expect(
      (
        await request(t.app)
          .post(`/api/public/shares/${share.id}/report`)
          .send({ reason: 'spam', message: 'x' })
      ).status,
    ).toBe(400)

    expect((await request(t.app).get('/api/admin/shares/reports')).status).toBe(401)
    const list = await admin(request(t.app).get('/api/admin/shares/reports'))
    expect(list.status).toBe(200)
    expect(list.body).toHaveLength(1)
    expect(list.body[0]).toMatchObject({
      url: `https://tabs.example.org/s/${share.id}`,
      song: { title: 'Wonderwall', artist: 'Oasis' },
      owner: { email: 'ann@example.org' },
    })
    expect(list.body[0].reports[0]).toMatchObject({
      reason: 'copyright',
      contact: 'owner@label.example',
      resolvedAt: null,
    })

    const down = await admin(request(t.app).post(`/api/admin/shares/${share.id}/takedown`)).send({
      reason: 'Copyright notice',
    })
    expect(down.status).toBe(200)
    expect(down.body.share.takenDownAt).not.toBeNull()
    const gone = await request(t.app).get(`/api/public/shares/${share.id}`)
    expect(gone.status).toBe(410)
    expect(gone.body).toEqual({ code: 'SHARE_TAKEN_DOWN' })
    expect((await request(t.app).get(`/s/${share.id}`)).status).toBe(410)
    expect((await ann.post('/api/shares', { songId: song.id })).body).toEqual({ code: 'SHARE_BLOCKED' })
    // The owner sees that it was taken down.
    expect((await ann.get('/api/shares')).body.shares[0].takenDownAt).not.toBeNull()
    expect((await admin(request(t.app).get('/api/admin/shares/reports'))).body).toHaveLength(0)
    expect(
      (await admin(request(t.app).get('/api/admin/shares/reports?all=1'))).body[0].reports[0].resolution,
    ).toBe('taken-down')

    expect((await admin(request(t.app).post(`/api/admin/shares/${share.id}/restore`))).status).toBe(200)
    expect((await request(t.app).get(`/api/public/shares/${share.id}`)).status).toBe(200)
    expect((await ann.post('/api/shares', { songId: song.id })).status).toBe(201)
  })

  it('dismisses reports and keeps the link', async () => {
    const ann = await signedUp('ann@example.org')
    const share = await shareOf(ann, (await songOf(ann)).id)
    await request(t.app)
      .post(`/api/public/shares/${share.id}/report`)
      .send({ reason: 'other', message: 'Wrong chords' })
    expect(
      (await admin(request(t.app).post(`/api/admin/shares/${share.id}/dismiss`))).body.reports[0].resolution,
    ).toBe('dismissed')
    expect((await request(t.app).get(`/api/public/shares/${share.id}`)).status).toBe(200)
  })
})

describe('retention and account deletion', () => {
  it('deletes links 30 days after they expired, and old handled reports', async () => {
    const ann = await signedUp('ann@example.org')
    const song = await songOf(ann)
    const recent = await shareOf(ann, song.id, { expiresInDays: 1 })
    const old = await shareOf(ann, song.id, { expiresInDays: 1 })
    const day = 86_400_000
    await t.db.Share.update({ expiresAt: new Date(Date.now() - 10 * day) }, { where: { id: recent.id } })
    await t.db.Share.update({ expiresAt: new Date(Date.now() - 31 * day) }, { where: { id: old.id } })
    await t.db.ShareReport.create({
      shareId: recent.id,
      reason: 'other',
      message: 'x',
      contact: '',
      resolvedAt: new Date(Date.now() - 400 * day),
      resolution: 'dismissed',
    })
    await pruneOldRows(t.db, t.config)
    expect((await t.db.Share.findAll()).map((share) => share.id)).toEqual([recent.id])
    expect(await t.db.ShareReport.count()).toBe(0)
  })

  it('deleting the account deletes its links, and the export lists them', async () => {
    const ann = await signedUp('ann@example.org')
    const share = await shareOf(ann, (await songOf(ann)).id)
    const zip = await ann
      .get('/api/account/export')
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => done(null, Buffer.concat(chunks)))
      })
    const summary = JSON.parse(new TextDecoder().decode(unzipSync(new Uint8Array(zip.body))['account.json']))
    expect(summary.shares.map((s: { id: string }) => s.id)).toEqual([share.id])
    expect((await ann.delete('/api/account', { email: 'ann@example.org' })).status).toBe(204)
    expect(await t.db.Share.count()).toBe(0)
    expect((await request(t.app).get(`/api/public/shares/${share.id}`)).status).toBe(404)
  })
})
