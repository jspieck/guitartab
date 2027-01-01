import { reactive } from 'vue'

/** What the groove preview is doing (`services/grooves/preview.ts`), for the Grooves dialog. */
export const groovePreviewState = reactive({
  /** What plays (a groove's id), or null. */
  playing: null as string | null,
  /** Play was pressed while the drum sounds are still loading. */
  loading: false,
  /** It plays with the song (else alone). */
  withSong: false,
  /** The bar playing, counted from the first one previewed; -1 when nothing plays. */
  bar: -1,
})
