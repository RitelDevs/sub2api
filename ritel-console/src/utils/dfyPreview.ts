// Build-time opt-in for the local checkout fixture. Never inferred from a URL or a saved order.
export function isDfyPreview() {
  return import.meta.env.MODE === 'dfy-preview'
}

export function isPaymentTypeVisible(key: string) {
  return key !== 'dfy_checkout' || isDfyPreview()
}
