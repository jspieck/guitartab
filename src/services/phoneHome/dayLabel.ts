/** "Today", "Yesterday", "12 Dec", and with its year when it isn't this one. */
export function dayLabel(time: number, now = Date.now()): string {
  const date = new Date(time)
  const today = new Date(now)
  const midnight = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  // Rounded: a day with a clock change has 23 or 25 hours.
  const days = Math.round((midnight(today) - midnight(date)) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  })
}
