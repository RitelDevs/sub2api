// Labels and public navigation hints must not repeat a key, including custom key values.
export function containsApiKey(value: string, raw?: string) {
  return Boolean(raw && value.includes(raw)) || /\bsk-[\w-]+/i.test(value)
}

// Mask an API key for display: reveals first 6 + last 4; short keys (≤12) show `first 4 + ***`.
export function maskApiKey(key: string): string {
  if (!key) return ''
  if (key.length <= 12) return `${key.slice(0, 4)}***`
  return `${key.slice(0, 6)}...${key.slice(-4)}`
}
