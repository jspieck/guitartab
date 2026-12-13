import LZString from 'lz-string'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { unzipSync } from 'fflate'
import { CSRF_HEADER, CSRF_VALUE } from '../../src/types/backendApi'
import { hashPassword, verifyPassword } from '../src/auth'
import { testOutbox } from '../src/mailer'
import { pruneOldRows } from '../src/retention'
import { createTestApp, type TestApp } from './helpers/testApp'

let t: TestApp

/** A minimal valid .gt file (six parts, one track with `bars` empty bars), base64. */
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

/** An agent that keeps the session cookie, with the CSRF header on every change. */
function client() {
  const agent = request.agent(t.app)
  const withHeader = <T extends { set(name: string, value: string): T }>(req: T) =>
    req.set(CSRF_HEADER, CSRF_VALUE)
  return {
    agent,
    get: (url: string) => agent.get(url),
    post: (url: string, body?: object) => withHeader(agent.post(url)).send(body),
    put: (url: string, body?: object) => withHeader(agent.put(url)).send(body),
    patch: (url: string, body?: object) => withHeader(agent.patch(url)).send(body),
    delete: (url: string, body?: object) => withHeader(agent.delete(url)).send(body),
  }
}

async function signedUp(email = 'ann@example.org', password = 'correct horse battery') {
  const c = client()
  const res = await c.post('/api/auth/signup', { email, password, displayName: 'Ann' })
  expect(res.status).toBe(201)
  return c
}

function tokenFromLastMail(param: 'login' | 'reset'): string {
  const mail = testOutbox.at(-1)
  const match = new RegExp(`[?&]${param}=([^\\s&]+)`).exec(mail?.text ?? '')
  if (!match) throw new Error(`no ${param} link in the last mail`)
  return decodeURIComponent(match[1])
}

beforeAll(async () => {
  t = await createTestApp({
    library: { maxSongs: 3, maxBytes: 1024 * 1024, revisionsKept: 3, tombstoneDays: 30 },
  })
})

afterAll(() => t.db.sequelize.close())

beforeEach(async () => {
  testOutbox.length = 0
  await t.db.LibraryRevision.destroy({ where: {} })
  await t.db.LibrarySong.destroy({ where: {} })
  await t.db.UserSession.destroy({ where: {} })
  await t.db.EmailToken.destroy({ where: {} })
  await t.db.User.destroy({ where: {} })
})

describe('passwords', () => {
  it('hashes with scrypt and verifies only the right password', async () => {
    const hash = await hashPassword('secret password')
    expect(hash).toMatch(/^scrypt\$32768\$8\$1\$/)
    expect(await verifyPassword('secret password', hash)).toBe(true)
    expect(await verifyPassword('secret passwort', hash)).toBe(false)
    expect(await verifyPassword('anything', null)).toBe(false)
  })
})

describe('sign-up and sign-in with a password', () => {
  it('signs up, keeps the session in an httpOnly cookie and answers /me', async () => {
    const c = client()
    const res = await c.post('/api/auth/signup', {
      email: ' Ann@Example.org ',
      password: 'long enough',
      displayName: 'Ann',
    })
    expect(res.status).toBe(201)
    expect(res.body.user).toMatchObject({ email: 'ann@example.org', displayName: 'Ann', hasPassword: true })
    const cookie = String(res.headers['set-cookie'])
    expect(cookie).toMatch(/st_session=[^;]+;/)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
    expect(cookie).toMatch(/Path=\/api/)
    const me = await c.get('/api/auth/me')
    expect(me.status).toBe(200)
    expect(me.body.user.email).toBe('ann@example.org')
    // The database has only the hash of the cookie's token.
    const token = /st_session=([^;]+)/.exec(cookie)![1]
    const session = await t.db.UserSession.findOne()
    expect(session!.id).not.toBe(token)
    expect(session!.id).toHaveLength(64)
  })

  it('refuses a second account for the same address and short passwords', async () => {
    await signedUp()
    expect(
      (await client().post('/api/auth/signup', { email: 'ann@example.org', password: 'another one' })).body,
    ).toEqual({
      code: 'EMAIL_TAKEN',
    })
    expect(
      (await client().post('/api/auth/signup', { email: 'bob@example.org', password: 'short' })).status,
    ).toBe(400)
  })

  it('logs in with the right password only, with one answer for unknown address and wrong password', async () => {
    await signedUp()
    const wrong = await client().post('/api/auth/login', {
      email: 'ann@example.org',
      password: 'wrong password',
    })
    const unknown = await client().post('/api/auth/login', {
      email: 'nobody@example.org',
      password: 'whatever it is',
    })
    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(wrong.body).toEqual(unknown.body)
    const c = client()
    expect(
      (await c.post('/api/auth/login', { email: 'ANN@example.org', password: 'correct horse battery' }))
        .status,
    ).toBe(200)
    expect((await c.get('/api/auth/me')).status).toBe(200)
  })

  it('signs out: the session row is gone and the cookie no longer works', async () => {
    const c = await signedUp()
    const login = await c.post('/api/auth/login', {
      email: 'ann@example.org',
      password: 'correct horse battery',
    })
    const cookie = /st_session=[^;]+/.exec(String(login.headers['set-cookie']))![0]
    expect((await c.post('/api/auth/logout')).status).toBe(204)
    expect((await request(t.app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(401)
  })

  it('rejects changes without the CSRF header', async () => {
    const res = await request(t.app)
      .post('/api/auth/signup')
      .send({ email: 'a@example.org', password: 'long enough' })
    expect(res.status).toBe(403)
    expect(res.body).toEqual({ code: 'CSRF' })
  })
})

describe('e-mail links', () => {
  it('creates the account on first use and signs in; the link works once', async () => {
    const c = client()
    expect((await c.post('/api/auth/email-link', { email: 'new@example.org' })).status).toBe(204)
    expect(testOutbox).toHaveLength(1)
    expect(testOutbox[0].to).toBe('new@example.org')
    expect(testOutbox[0].text).toContain('/account.html?login=')
    const token = tokenFromLastMail('login')
    const verified = await c.post('/api/auth/email-link/verify', { token })
    expect(verified.status).toBe(201)
    expect(verified.body).toMatchObject({
      created: true,
      user: { email: 'new@example.org', hasPassword: false },
    })
    expect((await c.get('/api/auth/me')).status).toBe(200)
    expect((await client().post('/api/auth/email-link/verify', { token })).body).toEqual({
      code: 'TOKEN_INVALID',
    })
  })

  it('a newer link replaces the older one, and expired links fail', async () => {
    await client().post('/api/auth/email-link', { email: 'x@example.org' })
    const first = tokenFromLastMail('login')
    await client().post('/api/auth/email-link', { email: 'x@example.org' })
    const second = tokenFromLastMail('login')
    expect((await client().post('/api/auth/email-link/verify', { token: first })).status).toBe(400)
    await t.db.EmailToken.update({ expiresAt: new Date(Date.now() - 1000) }, { where: {} })
    expect((await client().post('/api/auth/email-link/verify', { token: second })).status).toBe(400)
  })

  it('sends at most three mails per address in 15 minutes, with the same answer', async () => {
    for (let i = 0; i < 4; i++)
      expect((await client().post('/api/auth/email-link', { email: 'y@example.org' })).status).toBe(204)
    expect(testOutbox).toHaveLength(3)
  })

  it('password reset: no mail for unknown addresses; the link sets a password and signs out other devices', async () => {
    const other = await signedUp()
    expect((await client().post('/api/auth/password-reset', { email: 'nobody@example.org' })).status).toBe(
      204,
    )
    expect(testOutbox).toHaveLength(0)
    await client().post('/api/auth/password-reset', { email: 'ann@example.org' })
    const token = tokenFromLastMail('reset')
    const c = client()
    expect(
      (await c.post('/api/auth/password-reset/confirm', { token, password: 'brand new password' })).status,
    ).toBe(200)
    expect((await other.get('/api/auth/me')).status).toBe(401)
    expect((await c.get('/api/auth/me')).status).toBe(200)
    expect(
      (await client().post('/api/auth/login', { email: 'ann@example.org', password: 'brand new password' }))
        .status,
    ).toBe(200)
  })

  it('reports whether e-mail links are available', async () => {
    expect((await request(t.app).get('/api/auth/options')).body).toEqual({ emailLinks: true })
  })
})

describe('the library', () => {
  it('needs a login', async () => {
    expect((await request(t.app).get('/api/songs')).status).toBe(401)
  })

  it('saves a song with title, artist and tracks read from the file, lists and returns it', async () => {
    const c = await signedUp()
    const created = await c.post('/api/songs', {
      data: gtFile('Blackbird', 'The Beatles'),
      folder: 'Practice',
      tags: ['fingerstyle'],
    })
    expect(created.status).toBe(201)
    expect(created.body.song).toMatchObject({
      title: 'Blackbird',
      artist: 'The Beatles',
      trackCount: 1,
      revision: 1,
      folder: 'Practice',
      tags: ['fingerstyle'],
    })
    const list = await c.get('/api/songs')
    expect(list.body.songs).toHaveLength(1)
    expect(list.body.usage).toMatchObject({ songs: 1, maxSongs: 3 })
    const one = await c.get(`/api/songs/${created.body.song.id}`)
    expect(one.body.data).toBe(gtFile('Blackbird', 'The Beatles'))
    expect((await c.get('/api/songs?q=beat')).body.songs).toHaveLength(1)
    expect((await c.get('/api/songs?q=stones')).body.songs).toHaveLength(0)
    expect((await c.get('/api/songs?folder=Practice')).body.songs).toHaveLength(1)
  })

  it('rejects files that are not .gt songs', async () => {
    const c = await signedUp()
    expect((await c.post('/api/songs', { data: Buffer.from('hello').toString('base64') })).body).toEqual({
      code: 'SONG_INVALID',
    })
    expect((await c.post('/api/songs', { data: 'not base64!' })).status).toBe(400)
    const broken = Buffer.from(LZString.compressToUint8Array('{}%%%[]')).toString('base64')
    expect((await c.post('/api/songs', { data: broken })).body).toEqual({ code: 'SONG_INVALID' })
  })

  it("keeps users apart: another user's song is 404", async () => {
    const ann = await signedUp()
    const id = (await ann.post('/api/songs', { data: gtFile() })).body.song.id
    const bob = await signedUp('bob@example.org')
    expect((await bob.get(`/api/songs/${id}`)).status).toBe(404)
    expect((await bob.put(`/api/songs/${id}`, { data: gtFile('Hijack'), baseRevision: 1 })).status).toBe(404)
    expect((await bob.delete(`/api/songs/${id}`)).status).toBe(404)
    expect((await bob.get('/api/songs')).body.songs).toHaveLength(0)
  })

  it('enforces the song quota', async () => {
    const c = await signedUp()
    for (let i = 0; i < 3; i++)
      expect((await c.post('/api/songs', { data: gtFile(`s${i}`) })).status).toBe(201)
    expect((await c.post('/api/songs', { data: gtFile('one too many') })).body).toEqual({
      code: 'QUOTA_EXCEEDED',
    })
  })
})

describe('library versions, folders and deletion', () => {
  it('saves new versions only from the newest one; an older base is a conflict with the server copy', async () => {
    const c = await signedUp()
    const id = (await c.post('/api/songs', { data: gtFile('v1') })).body.song.id
    const v2 = await c.put(`/api/songs/${id}`, {
      data: gtFile('v2'),
      baseRevision: 1,
      device: 'Chrome on Windows',
    })
    expect(v2.status).toBe(200)
    expect(v2.body.song).toMatchObject({ revision: 2, title: 'v2' })
    // A second device still on version 1:
    const stale = await c.put(`/api/songs/${id}`, { data: gtFile('other device'), baseRevision: 1 })
    expect(stale.status).toBe(409)
    expect(stale.body).toMatchObject({ code: 'CONFLICT', song: { revision: 2, title: 'v2' } })
    expect((await c.get(`/api/songs/${id}`)).body.song.title).toBe('v2')
  })

  it('keeps the last N versions, lists them and restores one as a new version', async () => {
    const c = await signedUp()
    const id = (await c.post('/api/songs', { data: gtFile('v1') })).body.song.id
    for (let rev = 1; rev <= 4; rev++)
      await c.put(`/api/songs/${id}`, { data: gtFile(`v${rev + 1}`), baseRevision: rev })
    const revisions = (await c.get(`/api/songs/${id}/revisions`)).body.revisions
    expect(revisions.map((r: { revision: number }) => r.revision)).toEqual([5, 4, 3])
    const old = await c.get(`/api/songs/${id}/revisions/3`)
    expect(old.body.data).toBe(gtFile('v3'))
    expect((await c.get(`/api/songs/${id}/revisions/1`)).status).toBe(404)
    const restored = await c.post(`/api/songs/${id}/revisions/3/restore`)
    expect(restored.body.song).toMatchObject({ revision: 6, title: 'v3' })
    expect((await c.get(`/api/songs/${id}`)).body.data).toBe(gtFile('v3'))
  })

  it('moves a song to a folder and tags it without a new version', async () => {
    const c = await signedUp()
    const id = (await c.post('/api/songs', { data: gtFile() })).body.song.id
    const res = await c.patch(`/api/songs/${id}`, { folder: 'Gigs', tags: ['rock', 'rock', ' live '] })
    expect(res.body.song).toMatchObject({ folder: 'Gigs', tags: ['rock', 'live'], revision: 1 })
  })

  it('deleting leaves a tombstone that `since` lists, frees the quota and is pruned later', async () => {
    const c = await signedUp()
    const before = new Date(Date.now() - 1000).toISOString()
    const id = (await c.post('/api/songs', { data: gtFile() })).body.song.id
    expect((await c.delete(`/api/songs/${id}`)).status).toBe(204)
    expect((await c.get('/api/songs')).body.songs).toHaveLength(0)
    const changes = (await c.get(`/api/songs?since=${encodeURIComponent(before)}`)).body.songs
    expect(changes).toHaveLength(1)
    expect(changes[0].deletedAt).toBeTruthy()
    expect((await c.get('/api/songs')).body.usage.songs).toBe(0)
    expect(await t.db.LibraryRevision.count()).toBe(0)
    await pruneOldRows(t.db, { ...t.config, library: { tombstoneDays: 0 } }, Date.now() + 1000)
    expect(await t.db.LibrarySong.count()).toBe(0)
  })
})

describe('the account', () => {
  it('changes the name; setting a first password needs no old one, changing it does', async () => {
    const c = client()
    await c.post('/api/auth/email-link', { email: 'link@example.org' })
    await c.post('/api/auth/email-link/verify', { token: tokenFromLastMail('login') })
    expect((await c.patch('/api/account', { displayName: 'Linky' })).body.user.displayName).toBe('Linky')
    expect((await c.patch('/api/account', { newPassword: 'first password' })).body.user.hasPassword).toBe(
      true,
    )
    expect((await c.patch('/api/account', { newPassword: 'second password' })).status).toBe(401)
    expect(
      (await c.patch('/api/account', { currentPassword: 'first password', newPassword: 'second password' }))
        .status,
    ).toBe(200)
  })

  it('lists devices and signs out the others', async () => {
    const phone = await signedUp()
    const desktop = client()
    await desktop.post('/api/auth/login', { email: 'ann@example.org', password: 'correct horse battery' })
    const sessions = (await desktop.get('/api/account/sessions')).body.sessions
    expect(sessions).toHaveLength(2)
    expect(sessions.filter((s: { current: boolean }) => s.current)).toHaveLength(1)
    expect(sessions[0].id).toHaveLength(36)
    expect((await desktop.post('/api/account/sessions/revoke-others')).status).toBe(204)
    expect((await phone.get('/api/auth/me')).status).toBe(401)
    expect((await desktop.get('/api/auth/me')).status).toBe(200)
  })

  it('exports every song as .gt plus account.json', async () => {
    const c = await signedUp()
    await c.post('/api/songs', { data: gtFile('Same') })
    await c.post('/api/songs', { data: gtFile('Same'), folder: 'Folder/With:Odd*Chars' })
    await c.post('/api/songs', { data: gtFile('Same') })
    const res = await c
      .get('/api/account/export')
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = []
        response.on('data', (chunk: Buffer) => chunks.push(chunk))
        response.on('end', () => done(null, Buffer.concat(chunks)))
      })
    expect(res.headers['content-type']).toBe('application/zip')
    const files = unzipSync(new Uint8Array(res.body as Buffer))
    expect(Object.keys(files).sort()).toEqual([
      'account.json',
      'songs/Folder_With_Odd_Chars/Same.gt',
      'songs/Same (2).gt',
      'songs/Same.gt',
    ])
    const summary = JSON.parse(new TextDecoder().decode(files['account.json']))
    expect(summary.account.email).toBe('ann@example.org')
    expect(summary.songs).toHaveLength(3)
    expect(JSON.stringify(summary)).not.toContain('passwordHash')
  })

  it('deletes the account with everything after the address is typed again', async () => {
    const c = await signedUp()
    await c.post('/api/songs', { data: gtFile() })
    expect((await c.delete('/api/account', { email: 'someone@else.org' })).status).toBe(400)
    expect((await c.delete('/api/account', { email: 'ANN@example.org' })).status).toBe(204)
    expect(await t.db.User.count()).toBe(0)
    expect(await t.db.LibrarySong.count()).toBe(0)
    expect(await t.db.LibraryRevision.count()).toBe(0)
    expect(await t.db.UserSession.count()).toBe(0)
    expect((await c.get('/api/auth/me')).status).toBe(401)
  })
})
