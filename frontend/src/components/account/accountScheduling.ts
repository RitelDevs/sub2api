export function loadFactorOrNull(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? value : null
}

interface Schedule {
  concurrency: number
  load_factor: number | null
  priority: number
  rate_multiplier: number
  group_ids: number[]
  expires_at: number | null
}

// Credential imports omit an inherited load factor. Updates use zero to clear one.
export function importSchedule(form: Schedule, pause: boolean) {
  return {
    concurrency: form.concurrency,
    load_factor: loadFactorOrNull(form.load_factor) ?? undefined,
    priority: form.priority,
    rate_multiplier: form.rate_multiplier,
    group_ids: [...form.group_ids],
    expires_at: form.expires_at,
    auto_pause_on_expired: pause
  }
}
