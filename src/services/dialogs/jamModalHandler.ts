import { reactive } from 'vue'
import Song from '../../stores/song'
import playback from '../playback'
import { confirmReplaceUnsavedSong } from '../songAutosave'
import { BaseModalHandler } from './baseModalHandler'
import { DIALOGS } from './dialogs'
import type { JamPart } from '../jam/jamGenerator'
import type { JamStyleId, Meter } from '../jam/jamStyles'

/**
 * The Jam dialog (audit Big win 39): what the user typed and chose, kept between openings.
 * The generator and the commands are the lazy `jam` chunk, loaded here on first use.
 */
export class JamModalHandler extends BaseModalHandler {
  readonly form = reactive({
    text: '',
    barsPerChord: 1,
    meter: '4/4' as Meter,
    tempo: 112,
    style: 'rock' as JamStyleId,
    parts: { guitar: true, keys: false, bass: true, drums: true } as Record<JamPart, boolean>,
    target: 'new' as 'new' | 'add',
    /** Key for the chord buttons and the 12-bar blues form: tonic pitch class and mode. */
    keyTonic: 9,
    keyMinor: true,
  })

  /** What the song offers, read when the dialog opens. */
  readonly song = reactive({
    chords: '',
    meter: null as Meter | null,
    tempo: 120,
    hasNotes: false,
  })

  readonly status = reactive({ busy: false, error: '' })

  constructor() {
    super(DIALOGS.JAM.id, DIALOGS.JAM.name)
  }

  openModal() {
    this.status.error = ''
    this.song.tempo = Math.round(Song.bpm)
    this.showModal()
    void import('../jam/jamCommands').then((jam) => {
      this.song.chords = jam.songChordProgression()
      this.song.meter = jam.songMeter()
      this.song.hasNotes = jam.songHasNotes()
      // Adding to a song that is only rests makes no sense: start a new one.
      if (!this.song.hasNotes) this.form.target = 'new'
    })
  }

  /** Builds the jam; `play` starts playback afterwards. Errors end up in `status.error`. */
  async create(play: boolean): Promise<void> {
    if (this.status.busy) return
    this.status.error = ''
    const { form } = this
    if (form.target === 'new' && !confirmReplaceUnsavedSong('the jam')) return
    this.status.busy = true
    try {
      const [jam, { parseProgression }] = await Promise.all([
        import('../jam/jamCommands'),
        import('../jam/chordProgression'),
      ])
      const { bars, errors } = parseProgression(form.text, form.barsPerChord)
      if (errors.length > 0) throw new Error(errors[0].message)
      const common = { bars, style: form.style, parts: { ...form.parts } }
      if (form.target === 'new') {
        jam.createJamSong({ ...common, meter: form.meter, tempo: form.tempo })
      } else {
        jam.addJamTracks(common)
      }
      this.closeModal()
      // Play waits for the SoundFont if it is still loading.
      if (play) playback.start()
    } catch (failure) {
      this.status.error = failure instanceof Error ? failure.message : String(failure)
    } finally {
      this.status.busy = false
    }
  }
}
