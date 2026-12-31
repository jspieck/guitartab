// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layoutModeState } from '../src/stores/layoutModeState'
import { hideNotification, notificationState, runNotificationAction } from '../src/stores/notificationState'
import { saveFile, songFileBase } from '../src/services/saveFile'
import Song from '../src/stores/song'

const share = vi.fn<(data: { files: File[] }) => Promise<void>>()
const canShare = vi.fn(() => true)
let downloads: string[] = []
let coarse = true
const activation = { isActive: true }

const save = () => saveFile('notes', 'Song.gt', 'application/octet-stream')
const failWith = (name: string) => share.mockRejectedValueOnce(new DOMException('no', name))

describe('saveFile', () => {
  beforeEach(() => {
    downloads = []
    coarse = true
    activation.isActive = true
    share.mockReset().mockResolvedValue(undefined)
    canShare.mockReset().mockReturnValue(true)
    hideNotification()
    notificationState.action = null
    layoutModeState.compact = true
    Object.defineProperties(navigator, {
      share: { value: share, configurable: true },
      canShare: { value: canShare, configurable: true },
      userActivation: { value: activation, configurable: true },
    })
    vi.stubGlobal('matchMedia', () => ({ matches: coarse }))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
  })

  afterEach(() => {
    layoutModeState.compact = false
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('opens the share sheet with the file on a phone', async () => {
    expect(await save()).toBe('shared')
    const file = share.mock.calls[0][0].files[0]
    expect(file.name).toBe('Song.gt')
    expect(await file.text()).toBe('notes')
    expect(downloads).toEqual([])
  })

  it('downloads on the desktop, also in a narrow window', async () => {
    layoutModeState.compact = false
    expect(await save()).toBe('downloaded')
    layoutModeState.compact = true
    coarse = false
    expect(await save()).toBe('downloaded')
    expect(share).not.toHaveBeenCalled()
    expect(downloads).toEqual(['Song.gt', 'Song.gt'])
  })

  it('downloads when the browser has no file sharing', async () => {
    canShare.mockReturnValue(false)
    expect(await save()).toBe('downloaded')
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
    expect(await save()).toBe('downloaded')
    expect(share).not.toHaveBeenCalled()
  })

  it('saves nothing when the sheet is closed without choosing', async () => {
    failWith('AbortError')
    expect(await save()).toBe('cancelled')
    expect(downloads).toEqual([])
    expect(notificationState.visible).toBe(false)
  })

  it('downloads and says so when the browser refuses the file type', async () => {
    failWith('NotAllowedError')
    expect(await save()).toBe('downloaded')
    expect(downloads).toEqual(['Song.gt'])
    expect(notificationState).toMatchObject({ text: 'Song.gt is in your downloads.', action: null })
  })

  it('offers Share in the banner when the export outlasted the tap', async () => {
    activation.isActive = false
    expect(await save()).toBe('downloaded')
    expect(share).not.toHaveBeenCalled()
    expect(notificationState.action?.label).toBe('Share')
    runNotificationAction()
    expect(share).toHaveBeenCalledTimes(1)
  })

  it('names files after the song', () => {
    Song.songDescription.title = 'AC/DC: "Live"?'
    expect(songFileBase()).toBe('ACDC Live')
    Song.songDescription.title = '[Title]'
    expect(songFileBase()).toBe('song')
  })
})
