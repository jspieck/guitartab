import { reactive, watch } from 'vue'

/** The pages of the phone's note pad. */
export type TouchPadTab = 'notes' | 'effects' | 'bar' | 'text'

const AUTO_ADVANCE_KEY = 'guitartab:touchAutoAdvance'

function storedAutoAdvance(): boolean {
  try {
    return localStorage.getItem(AUTO_ADVANCE_KEY) === 'true'
  } catch {
    return false
  }
}

/** The phone's note pad (`components/compact/TouchNotePad.vue`) and its selection bar. */
export const touchPadState = reactive({
  tab: 'notes' as TouchPadTab,
  /** Only the row of tabs is shown. */
  collapsed: false,
  /** After a fret or rest the cursor moves on a beat. Kept on this device. */
  autoAdvance: storedAutoAdvance(),
  /** Something was copied: the selection bar offers to paste it at the cursor. */
  pasting: false,
})

watch(
  () => touchPadState.autoAdvance,
  (on) => {
    try {
      localStorage.setItem(AUTO_ADVANCE_KEY, String(on))
    } catch {
      // It then lasts for this visit only.
    }
  },
)
