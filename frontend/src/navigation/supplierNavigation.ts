export const supplierSections = [
  { section: 'overview', path: '/supplier', key: 'overview' },
  { section: 'accounts', path: '/supplier/accounts', key: 'upstream' },
  { section: 'usage', path: '/supplier/usage', key: 'usage' },
  { section: 'billing', path: '/supplier/billing', key: 'billing' },
] as const

export function supplierSection(value: unknown) {
  return supplierSections.find(item => item.section === value)?.section ?? 'overview'
}
