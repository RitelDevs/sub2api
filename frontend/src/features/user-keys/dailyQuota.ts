// Key budgets follow UTC+8 even when the usage report follows the browser calendar.
const day = 86_400_000
const offset = 8 * 3_600_000

export function beijingDay(time: number) {
  return Math.floor((time + offset) / day)
}

export function dailyResetCountdown(time: number) {
  const midnight = (beijingDay(time) + 1) * day - offset
  const seconds = Math.ceil((midnight - time) / 1000)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':')
}
