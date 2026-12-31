import { startAutoHide } from './autoHide'
import { startLockScreenControls } from './lockScreen'
import { startScreenWakeLock } from './screenWakeLock'

/** What a phone does while the song plays (Big win 51 C); the shell starts it once it is loaded. */
export function startPhonePlaying(): () => void {
  const stops = [startAutoHide(), startScreenWakeLock(), startLockScreenControls()]
  return () => stops.forEach((stop) => stop())
}
