import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'

const storage = new Map<string, string>()

vi.stubGlobal('localStorage', {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => {
    storage.set(key, value)
  },
  removeItem: (key: string) => {
    storage.delete(key)
  },
  clear: () => {
    storage.clear()
  },
})

describe('settingsState', () => {
  beforeEach(() => {
    storage.clear()
    vi.resetModules()
  })

  it('persists settings as JSON on write', async () => {
    const { settingsState } = await import('../src/stores/settingsState')
    settingsState.darkMode = true
    expect(storage.get('guitartab_darkMode')).toBe('true')
  })

  it('loads persisted values', async () => {
    storage.set('guitartab_currentZoom', '1.25')
    const { settingsState } = await import('../src/stores/settingsState')
    expect(settingsState.currentZoom).toBe(1.25)
  })

  it('follows the system theme until one is chosen; a stored choice wins', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-color-scheme: dark)' }))
    try {
      const first = await import('../src/stores/settingsState')
      expect(first.settingsState.darkMode).toBe(true)
      // Following the system is not a choice: nothing is stored.
      expect(storage.has('guitartab_darkMode')).toBe(false)
      first.settingsState.darkMode = false
      vi.resetModules()
      const next = await import('../src/stores/settingsState')
      expect(next.settingsState.darkMode).toBe(false)
    } finally {
      vi.stubGlobal('matchMedia', undefined)
    }
  })

  it('does not persist runtime playback state', async () => {
    const { settingsState } = await import('../src/stores/settingsState')
    settingsState.songPlaying = true
    expect(storage.get('guitartab_songPlaying')).toBeUndefined()
  })

  it('is reactive', async () => {
    const { settingsState } = await import('../src/stores/settingsState')
    const classical = computed(() => settingsState.vexFlowIsActive)
    expect(classical.value).toBe(false)
    settingsState.vexFlowIsActive = true
    expect(classical.value).toBe(true)
  })
})
