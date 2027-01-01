import { reactive } from 'vue'

/** Where the chord picker of the sequencer's chord row is open (the row draws it). */
export const chordRowState = reactive({
  pick: null as null | { at: number; x?: number },
})
