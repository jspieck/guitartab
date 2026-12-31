import type { PhoneMenuEntry } from '../../services/phoneMenu'
import { closePhoneSheet } from '../../stores/phoneShellState'

/** A switch stays in its sheet; what opens something closes the sheet first. */
export function runEntry(entry: PhoneMenuEntry): void {
  if (!entry.on) closePhoneSheet()
  entry.run()
}
