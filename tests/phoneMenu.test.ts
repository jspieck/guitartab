import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { TOOLBAR_ACTIONS } from '../src/services/editor/toolbarActions'
import { NOTE_MENU_SUBMENUS, noteMenuSheetActionIds } from '../src/services/noteMenuActions'
import { DESKTOP_ONLY_ACTIONS, PHONE_CONTROLS, PHONE_MENU_ENTRIES } from '../src/services/phoneMenu'
import Settings from '../src/stores/settingsState'

// Legacy singletons that need a browser; see tests/helpers/legacyMocks.ts.
vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)

const entries = Object.values(PHONE_MENU_ENTRIES).flat()

describe('the toolbar actions on a phone', () => {
  const ids = TOOLBAR_ACTIONS.map((action) => action.id)
  const reachable = new Set([
    ...entries.flatMap((entry) => entry.action ?? []),
    ...noteMenuSheetActionIds(),
    ...Object.keys(PHONE_CONTROLS),
  ])

  it('are all reachable or listed as desktop-only', () => {
    // A new toolbar action needs a way in on phones too (services/phoneMenu.ts).
    expect(ids.filter((id) => !reachable.has(id) && !(id in DESKTOP_ONLY_ACTIONS))).toEqual([])
  })

  it('are not listed as desktop-only while a phone has them, and every list names real actions', () => {
    expect(Object.keys(DESKTOP_ONLY_ACTIONS).filter((id) => reachable.has(id))).toEqual([])
    const known = new Set(ids)
    expect([...reachable, ...Object.keys(DESKTOP_ONLY_ACTIONS)].filter((id) => !known.has(id))).toEqual([])
  })

  it('the menu entries have unique ids, and the sheet view panel has its options', () => {
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(entries.length)
    const panel = readFileSync('src/components/toolbar/SheetViewPanel.vue', 'utf8')
    for (const [id, control] of Object.entries(PHONE_CONTROLS))
      if (control.at === 'sheetView' && id !== 'notationToggle') expect(panel, id).toContain(`'${id}'`)
  })

  it('the theme is a switch that says whether it is on', () => {
    const theme = PHONE_MENU_ENTRIES.view.find((entry) => entry.action === 'themeToggle')!
    Settings.darkMode = false
    expect(theme.on!()).toBe(false)
    theme.run()
    expect(Settings.darkMode).toBe(true)
    expect(theme.on!()).toBe(true)
    theme.run()
  })
})

describe('note menu', () => {
  it('has every bar action of the edit bar', () => {
    const bar = NOTE_MENU_SUBMENUS.find((submenu) => submenu.id === 'bar')!.actions.map((action) => action.id)
    const editBar = TOOLBAR_ACTIONS.filter((action) => action.group === 'bar').map((action) => action.id)
    expect([...bar].sort()).toEqual([...editBar].sort())
  })
})
