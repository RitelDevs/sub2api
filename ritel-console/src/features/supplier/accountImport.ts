import type { SupplierImportItem } from '@/api/supplier'

export const policies = [
  { key: 'supply_allow_distillation_group', label: 'supplierPortal.allowDistillation', hint: 'supplierPortal.allowHint' },
  { key: 'supply_forbid_distillation', label: 'supplierPortal.forbidDistillation', hint: 'supplierPortal.forbidDistillationHint' },
  { key: 'supply_forbid_coding_annotation', label: 'supplierPortal.forbidCoding', hint: 'supplierPortal.forbidCodingHint' },
] as const

export const platforms = { openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Gemini' }

export function newImport() {
  return {
    name: '', platform: 'openai' as keyof typeof platforms, keys: [''], base: '', rate: 1,
    supply_allow_distillation_group: false, supply_forbid_distillation: false, supply_forbid_coding_annotation: false,
  }
}

export function importItems(draft: ReturnType<typeof newImport>): SupplierImportItem[] {
  const { name, platform, keys, base, rate, ...policy } = draft
  const prefix = Array.from(name)
  return keys.map((key, index) => {
    const suffix = keys.length > 1 ? `-${index + 1}` : ''
    return {
      name: prefix.slice(0, 100 - suffix.length).join('') + suffix,
      platform, type: 'apikey', credentials: { api_key: key, base_url: base }, declared_rate: rate, ...policy,
    }
  })
}
