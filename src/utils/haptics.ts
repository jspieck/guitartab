/** A short buzz under the finger where the browser has it (Android; iPhones have no vibration API). */
export function buzz(ms = 8): void {
  try {
    navigator.vibrate?.(ms)
  } catch {
    // Some browsers refuse it before the first tap.
  }
}
