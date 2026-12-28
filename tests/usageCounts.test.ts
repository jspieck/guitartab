// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { countSession, PROMPT_SESSION, scheduleFeedbackPrompt } from '../src/services/backend/feedbackPrompt'
import { startUsageCounts, usageCountsAvailable } from '../src/services/backend/usage'
import { DIALOGS } from '../src/services/dialogs/dialogs'
import { hideAllDialogs, showDialog } from '../src/stores/dialogState'
import { hideNotification, notificationState } from '../src/stores/notificationState'
import Settings from '../src/stores/settingsState'

/** The app's side of the usage totals and the feedback prompt (Big win 36). */

const HOUR = 60 * 60 * 1000
let stop = () => {}
let fetchMock: ReturnType<typeof vi.fn>

const sentEvents = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)))

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv('VITE_BACKEND_URL', '/')
  vi.stubEnv('VITE_USAGE_COUNTS', 'on')
  fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)
  localStorage.clear()
  Settings.usageCounts = true
  Settings.songPlaying = false
  hideNotification()
  hideAllDialogs()
})

afterEach(() => {
  stop()
  stop = () => {}
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('usage totals', () => {
  it('send each event once per page load, in batches, and only names', async () => {
    stop = startUsageCounts()
    showDialog(DIALOGS.JAM.id, 'Jam')
    showDialog(DIALOGS.TEXT.id, 'Text')
    Settings.songPlaying = true
    await nextTick()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(sentEvents()).toEqual([{ events: ['start', 'jam', 'play'] }])

    hideAllDialogs()
    await nextTick()
    showDialog(DIALOGS.JAM.id, 'Jam')
    await nextTick()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('are off unless the build turns them on', async () => {
    vi.stubEnv('VITE_USAGE_COUNTS', '')
    expect(usageCountsAvailable()).toBe(false)
    stop = startUsageCounts()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('stop when switched off in About, also for what was waiting', async () => {
    stop = startUsageCounts()
    Settings.usageCounts = false
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('respect Global Privacy Control', async () => {
    vi.stubGlobal('navigator', { globalPrivacyControl: true })
    stop = startUsageCounts()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('feedback prompt', () => {
  /** Opens the app `times` times, an hour apart. */
  const visits = (times: number, from = 0) =>
    Array.from({ length: times }, (_, i) => countSession(localStorage, 1e12 + (from + i) * HOUR))

  it('is due in the tenth session, and reloads count as one session', () => {
    expect(visits(PROMPT_SESSION - 1)).not.toContain(true)
    expect(countSession(localStorage, 1e12 + 8 * HOUR + 60_000)).toBe(false)
    expect(visits(1, PROMPT_SESSION)).toEqual([true])
  })

  it('shows once, and waits while the song plays', async () => {
    visits(PROMPT_SESSION - 1)
    Settings.songPlaying = true
    scheduleFeedbackPrompt(localStorage)
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(notificationState.visible).toBe(false)
    Settings.songPlaying = false
    // asked again every two minutes: due at six
    await vi.advanceTimersByTimeAsync(61_000)
    expect(notificationState).toMatchObject({ visible: true, action: { label: 'Tell us' } })
    expect(visits(3, 100)).toEqual([false, false, false])
  })

  it('never asks when storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked')
      },
    } as unknown as Storage
    expect(countSession(blocked)).toBe(false)
  })
})
