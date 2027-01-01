/**
 * What the phone loads after its first screen. One entry: every `import()` in `PhoneShell` costs
 * the first screen half a KB (the list of files to preload).
 */
export { default as TouchNotePad } from './TouchNotePad.vue'
export { default as PracticeDeck } from './PracticeDeck.vue'
export { default as SelectionBar } from './SelectionBar.vue'
export { startPhoneEditing } from '../../services/phoneEditing'
export { startRecentSongs } from '../../services/phoneHome/recentSongs'
