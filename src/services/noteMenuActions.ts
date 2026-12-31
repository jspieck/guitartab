import { actionsInGroup, groupsOfTab, toolbarAction, type ToolbarAction } from './editor/toolbarActions'

/**
 * What the note menu (`components/toolbar/NoteMenu.vue`) offers. On phones it is the only way to
 * most editing tools, which `tests/phoneMenu.test.ts` checks against `TOOLBAR_ACTIONS`.
 */
export interface NoteMenuSubmenu {
  id: string
  label: string
  actions: ToolbarAction[]
  /** Only in the phone's sheet: the desktop has these in the edit bar. */
  sheetOnly?: boolean
}

// The effects used most, as labelled toggles; the rest are one click away under "All effects".
export const NOTE_MENU_QUICK_EFFECTS = [
  'pullDown',
  'slide',
  'bend',
  'vibrato',
  'palmMute',
  'letRing',
  'dead',
  'ghost',
].map(toolbarAction)
export const NOTE_MENU_ALL_EFFECTS = groupsOfTab('effects').flatMap((group) => actionsInGroup(group.id))
export const NOTE_MENU_DYNAMICS = actionsInGroup('dynamics')
export const NOTE_MENU_LENGTHS = [...actionsInGroup('length'), toolbarAction('dotted')]
export const NOTE_MENU_CLIPBOARD = actionsInGroup('clipboard')

export const NOTE_MENU_SUBMENUS: readonly NoteMenuSubmenu[] = [
  {
    id: 'rhythm',
    label: 'Rhythm and voice',
    actions: ['doubleDotted', 'tuplet', 'tied', 'voice0', 'voice1'].map(toolbarAction),
    sheetOnly: true,
  },
  {
    id: 'bar',
    label: 'Bar',
    actions: [
      'timeMeter',
      'keySignature',
      'clef',
      'bpmMeter',
      'openBar',
      'closeBar',
      'repeatAlternative',
      'addDirection',
      'addMeasure',
      'removeMeasure',
    ].map(toolbarAction),
  },
  { id: 'text', label: 'Text', actions: actionsInGroup('text') },
  { id: 'beat', label: 'Beat', actions: actionsInGroup('beat') },
]

/** Every action the phone's sheet reaches. */
export function noteMenuSheetActionIds(): string[] {
  return [
    ...NOTE_MENU_ALL_EFFECTS,
    ...NOTE_MENU_DYNAMICS,
    ...NOTE_MENU_LENGTHS,
    ...NOTE_MENU_CLIPBOARD,
    ...NOTE_MENU_SUBMENUS.flatMap((submenu) => submenu.actions),
  ].map((action) => action.id)
}
