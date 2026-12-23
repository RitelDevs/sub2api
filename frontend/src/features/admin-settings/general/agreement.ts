import type { LoginAgreementDocument } from '@/types'

type Translate = (key: string) => string

export const DEFAULT_LOGIN_AGREEMENT_UPDATED_AT = '2026-03-31'

export function normalizeLoginAgreementMode(mode?: string) {
  return mode === 'checkbox' ? 'checkbox' : 'modal'
}

export function defaultLoginAgreementDocuments(t: Translate): LoginAgreementDocument[] {
  return [
    { id: 'terms', title: t('consoleInline.termsOfService_3bdf7e'), content_md: '' },
    { id: 'usage-policy', title: t('consoleInline.usagePolicy_5b82c2'), content_md: '' },
    { id: 'supported-regions', title: t('consoleInline.supportedCountriesAndRegions_70ca58'), content_md: '' },
    { id: 'service-specific-terms', title: t('consoleInline.serviceSpecificTerms_5f90f3'), content_md: '' },
  ]
}

export function loginAgreementDocumentsForEdit(
  documents: readonly LoginAgreementDocument[] | undefined,
  t: Translate,
): LoginAgreementDocument[] {
  if (!Array.isArray(documents) || !documents.length) return defaultLoginAgreementDocuments(t)
  return documents.map(doc => ({ id: doc.id || '', title: doc.title || '', content_md: doc.content_md || '' }))
}

export function normalizeLoginAgreementDocumentId(raw: string): string {
  return raw.trim().toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/[-_]{2,}/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
}

// Fallback numbering uses the draft position, before empty documents are dropped.
function documentId(doc: LoginAgreementDocument, index: number): string {
  return normalizeLoginAgreementDocumentId(doc.id || doc.title) || `doc-${index + 1}`
}

export function loginAgreementRoutePath(doc: LoginAgreementDocument, index: number): string {
  return `/legal/${documentId(doc, index)}`
}

export function normalizeLoginAgreementDocumentsForSave(
  documents: readonly LoginAgreementDocument[],
): LoginAgreementDocument[] {
  return documents.map((doc, index) => ({
    id: documentId(doc, index),
    title: doc.title.trim(),
    content_md: doc.content_md.trim(),
  })).filter(doc => doc.title || doc.content_md)
}

export function findDuplicateLoginAgreementDocumentId(documents: readonly LoginAgreementDocument[]): string | null {
  const seen = new Set<string>()
  for (const doc of documents) {
    if (seen.has(doc.id)) return doc.id
    seen.add(doc.id)
  }
  return null
}
