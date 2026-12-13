import { describe, expect, it, vi } from 'vitest'
import {
  FOCUS_MIN_INTERVAL_MS,
  REMIND_INTERVAL_MS,
  createVersionChecker,
  fetchDeployedVersion,
} from '../src/services/versionCheck'
import { formatAppVersion } from '../src/utils/appVersion'

const response = (body: unknown, ok = true) =>
  ({ ok, json: () => Promise.resolve(body) }) as unknown as Response

describe('fetchDeployedVersion', () => {
  it('reads the version and bypasses the cache', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ version: '1.0.0+abcdef1', changelog: 'x' }))
    expect(await fetchDeployedVersion(fetcher)).toEqual({ version: '1.0.0+abcdef1', changelog: 'x' })
    expect(fetcher.mock.calls[0][0]).toMatch(/^\/version\.json\?t=\d+$/)
    expect(fetcher.mock.calls[0][1]).toEqual({ cache: 'no-store' })
  })

  it('gives null when offline, missing or garbage', async () => {
    expect(await fetchDeployedVersion(vi.fn().mockRejectedValue(new TypeError('offline')))).toBeNull()
    expect(await fetchDeployedVersion(vi.fn().mockResolvedValue(response({}, false)))).toBeNull()
    expect(await fetchDeployedVersion(vi.fn().mockResolvedValue(response({ version: 3 })))).toBeNull()
    expect(await fetchDeployedVersion(vi.fn().mockResolvedValue(response(null)))).toBeNull()
    const badJson = { ok: true, json: () => Promise.reject(new SyntaxError('<html>')) } as unknown as Response
    expect(await fetchDeployedVersion(vi.fn().mockResolvedValue(badJson))).toBeNull()
  })
})

describe('createVersionChecker', () => {
  const setup = (deployed: string | null) => {
    const announce = vi.fn()
    const fetchVersion = vi.fn(() => Promise.resolve(deployed == null ? null : { version: deployed }))
    return {
      announce,
      fetchVersion,
      checker: createVersionChecker('1.0.0+aaaaaaa', { announce, fetchVersion }),
    }
  }

  it('stays quiet while the deployed version is ours, or unknown', async () => {
    for (const deployed of ['1.0.0+aaaaaaa', null]) {
      const { checker, announce } = setup(deployed)
      expect(await checker.check(0)).toBeNull()
      expect(announce).not.toHaveBeenCalled()
    }
  })

  it('announces a newer version once, and again only after a while', async () => {
    const { checker, announce } = setup('1.1.0+bbbbbbb')
    expect(await checker.check(0)).toBe('1.1.0+bbbbbbb')
    await checker.check(60_000)
    expect(announce).toHaveBeenCalledTimes(1)
    await checker.check(REMIND_INTERVAL_MS)
    expect(announce).toHaveBeenCalledTimes(2)
    expect(announce).toHaveBeenLastCalledWith('1.1.0+bbbbbbb')
  })

  it('checks on focus only when the last check is old enough', async () => {
    const { checker, fetchVersion } = setup('1.0.0+aaaaaaa')
    await checker.checkIfDue(0)
    await checker.checkIfDue(FOCUS_MIN_INTERVAL_MS - 1)
    expect(fetchVersion).toHaveBeenCalledTimes(1)
    await checker.checkIfDue(FOCUS_MIN_INTERVAL_MS)
    expect(fetchVersion).toHaveBeenCalledTimes(2)
  })

  it('runs one request at a time', async () => {
    const { checker, fetchVersion } = setup('1.1.0+bbbbbbb')
    await Promise.all([checker.check(0), checker.check(1), checker.check(2)])
    expect(fetchVersion).toHaveBeenCalledTimes(1)
  })
})

describe('formatAppVersion', () => {
  it('shows the commit in brackets', () => {
    expect(formatAppVersion('1.2.3+abcdef1')).toBe('1.2.3 (abcdef1)')
    expect(formatAppVersion('1.2.3')).toBe('1.2.3')
    // Vitest runs with the dev server's config.
    expect(formatAppVersion(__APP_VERSION__)).toMatch(/^\d+\.\d+\.\d+ \(dev\)$/)
  })
})
