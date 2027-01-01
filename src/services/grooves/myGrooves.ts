import { type DrumBar, drumBar, drumRows } from '../../data/grooves/bars'
import { type DrumRows, type Groove, type MeterName, parseMeter } from '../../data/grooves/format'
import { myGroovesState } from '../../stores/myGroovesState'
import { GRID_STEPS, stepFitsBar } from '../../utils/drumGrid'

/**
 * "My grooves" (Big win 52): bars of the step grid kept in this browser, in the library's own
 * format (`phrase`: whole bars one after another). What storage gives back is checked before it is
 * used: a groove with a broken bar is left out, never shown.
 */

const STORAGE_KEY = 'guitartab:myGrooves'
const MOST_BARS = 16

/** Reads the kept grooves, once per visit. */
export function loadMyGrooves(): void {
  if (myGroovesState.loaded) return
  myGroovesState.loaded = true
  try {
    myGroovesState.grooves = readGrooves(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'))
  } catch {
    // no storage, or not ours: start empty
  }
}

/** The valid grooves of stored data. */
export function readGrooves(data: unknown): Groove[] {
  return Array.isArray(data) ? data.flatMap((one) => readGroove(one) ?? []) : []
}

function readGroove(data: unknown): Groove | null {
  const { id, name, tempo, patterns } = (data ?? {}) as Partial<Groove>
  if (typeof id !== 'string' || typeof name !== 'string' || typeof patterns !== 'object') return null
  const [meter, pattern] = (Object.entries(patterns ?? {})[0] ?? []) as [MeterName?, { phrase?: unknown }?]
  const phrase = pattern?.phrase
  if (meter == null || !/^\d+\/\d+$/.test(meter) || !Array.isArray(phrase)) return null
  if (phrase.length === 0 || phrase.length > MOST_BARS) return null
  if (!phrase.every((rows) => fitsMeter(rows as DrumRows, meter))) return null
  return describe(id, name, meter, phrase as DrumRows[], Number(tempo) || 120)
}

function fitsMeter(rows: DrumRows, meter: MeterName): boolean {
  const { numerator, denominator } = parseMeter(meter)
  const barTicks = (numerator * 64) / denominator
  try {
    const stepTicks = barTicks / drumBar(rows).length
    return Object.values(GRID_STEPS).some(
      (step) => Math.abs(step - stepTicks) < 1e-6 && stepFitsBar(step, barTicks),
    )
  } catch {
    return false
  }
}

function describe(id: string, name: string, meter: MeterName, phrase: DrumRows[], tempo: number): Groove {
  const count = phrase.length
  const { numerator, denominator } = parseMeter(meter)
  const triplets = phrase.some((rows) => ((numerator * 64) / denominator) % drumBar(rows).length !== 0)
  return {
    id,
    name,
    genre: 'Mine',
    feel: triplets ? 'shuffle' : 'straight',
    energy: 2,
    tempo,
    about: `${count} ${count === 1 ? 'bar' : 'bars'} in ${meter}, from the step grid`,
    patterns: { [meter]: { main: phrase[0], phrase } },
  }
}

/** Keeps bars as a groove; the same name again replaces it. Null when the browser can't store it. */
export function saveMyGroove(
  name: string,
  meter: MeterName,
  bars: readonly DrumBar[],
  tempo: number,
): Groove | null {
  loadMyGrooves()
  const title = name.trim() || 'My groove'
  const existing = myGroovesState.grooves.find((groove) => groove.name === title)
  const id = existing?.id ?? `mine-${newNumber()}`
  const groove = describe(id, title, meter, bars.map(drumRows), Math.round(tempo))
  const others = myGroovesState.grooves.filter((one) => one.id !== id)
  return store([groove, ...others]) ? groove : null
}

/** A number no kept groove has. */
function newNumber(): number {
  const used = myGroovesState.grooves.map((groove) => Number(groove.id.split('-')[1]) || 0)
  return Math.max(0, ...used) + 1
}

/** Removes a groove; the returned function puts it back. */
export function removeMyGroove(id: string): () => void {
  const before = [...myGroovesState.grooves]
  store(before.filter((groove) => groove.id !== id))
  return () => void store(before)
}

function store(grooves: Groove[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(grooves))
  } catch {
    return false
  }
  myGroovesState.grooves = grooves
  return true
}
