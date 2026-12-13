import { reactive, watch } from 'vue'
import type { OverlayKind } from '../utils/musicTheory'

/**
 * The scale or arpeggio drawn on the fretboard dock and the guitar dialog (Big win 44): off,
 * the key's scale / pentatonic / blues scale, or the tones of the chord at the cursor.
 * Persisted per browser. In the lazy `music-theory` chunk (only those two components read it).
 */
export type ScaleOverlaySetting = 'off' | OverlayKind

const STORAGE_KEY = 'guitartab:scaleOverlay'
const CHOICES: readonly ScaleOverlaySetting[] = ['off', 'scale', 'pentatonic', 'blues', 'arpeggio']

function readStored(): ScaleOverlaySetting {
  try {
    const stored = localStorage.getItem(STORAGE_KEY) as ScaleOverlaySetting | null
    return stored != null && CHOICES.includes(stored) ? stored : 'off'
  } catch {
    return 'off'
  }
}

export const scaleOverlayState = reactive<{ kind: ScaleOverlaySetting }>({
  kind: typeof localStorage === 'undefined' ? 'off' : readStored(),
})

watch(
  () => scaleOverlayState.kind,
  (kind) => {
    try {
      localStorage.setItem(STORAGE_KEY, kind)
    } catch {
      // storage unavailable: the choice lasts for this session
    }
  },
)
