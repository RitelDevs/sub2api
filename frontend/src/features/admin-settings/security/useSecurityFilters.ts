import { reactive, toRef, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import {
  isRegistrationEmailSuffixDomainValid,
  normalizeRegistrationEmailSuffixDomain,
  normalizeRegistrationEmailSuffixDomains,
  parseRegistrationEmailSuffixWhitelistInput,
} from '@/utils/registrationEmailPolicy'
import type { SettingsForm } from '../settingsForm'

const separators = new Set([' ', ',', '，', 'Enter', 'Tab'])
const headerToken = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/
const maxHeaders = 16

type FilterError = 'invalid' | 'full'

function normalizeHeader(raw: string) {
  const header = raw.trim()
  if (!headerToken.test(header)) return ''
  return header.toLowerCase().split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('-')
}

function addHeader(headers: string[], raw: string): FilterError | undefined {
  const header = normalizeHeader(raw)
  if (!header) return 'invalid'
  if (headers.some(item => item.toLowerCase() === header.toLowerCase())) return
  if (headers.length >= maxHeaders) return 'full'
  headers.push(header)
}

export function normalizeForwardedClientIpHeaders(value: unknown): string[] {
  const headers: string[] = []
  if (Array.isArray(value)) {
    for (const raw of value) {
      if (typeof raw === 'string') addHeader(headers, raw)
      if (headers.length === maxHeaders) break
    }
  }
  return headers
}

function createFilterEditor(
  tags: Ref<string[]>,
  add: (tokens: string[]) => void,
  parsePaste: (text: string) => string[],
  normalizeDraft?: (text: string) => string,
) {
  function commit() {
    if (!editor.draft) return
    add([editor.draft])
    editor.draft = ''
  }

  function keydown(event: KeyboardEvent) {
    if (event.isComposing) return
    if (separators.has(event.key)) {
      event.preventDefault()
      commit()
    } else if (event.key === 'Backspace' && !editor.draft) {
      tags.value.pop()
    }
  }

  function paste(event: ClipboardEvent) {
    const text = event.clipboardData?.getData('text')
    if (!text?.trim()) return
    event.preventDefault()
    add(parsePaste(text))
  }

  function remove(tag: string) {
    tags.value = tags.value.filter(item => item !== tag)
  }

  const editor = reactive({ tags, draft: '', normalizeDraft, commit, keydown, paste, remove })
  return editor
}

export type FilterEditor = ReturnType<typeof createFilterEditor>

export function useSecurityFilters(form: SettingsForm) {
  const { t } = useI18n()
  const appStore = useAppStore()
  const registrationEmailSuffixWhitelistTags = toRef(form, 'registration_email_suffix_whitelist')
  const forwardedHeaders = toRef(form, 'forwarded_client_ip_headers')
  registrationEmailSuffixWhitelistTags.value = normalizeRegistrationEmailSuffixDomains(registrationEmailSuffixWhitelistTags.value)
  forwardedHeaders.value = normalizeForwardedClientIpHeaders(forwardedHeaders.value)

  function addDomains(tokens: string[]) {
    const domains = new Set(registrationEmailSuffixWhitelistTags.value)
    for (const raw of tokens) {
      const domain = normalizeRegistrationEmailSuffixDomain(raw)
      if (isRegistrationEmailSuffixDomainValid(domain)) domains.add(domain)
    }
    registrationEmailSuffixWhitelistTags.value = [...domains]
  }

  function addHeaders(tokens: string[]) {
    const headers = [...forwardedHeaders.value]
    let error: FilterError | undefined
    for (const token of tokens) error = addHeader(headers, token) ?? error
    forwardedHeaders.value = headers
    if (error === 'invalid') appStore.showError(t('admin.settings.apiKeyAcl.forwardedClientIpHeaderInvalid'))
    if (error === 'full') appStore.showError(t('admin.settings.apiKeyAcl.forwardedClientIpHeadersLimit', { max: maxHeaders }))
  }

  const email = createFilterEditor(
    registrationEmailSuffixWhitelistTags,
    addDomains,
    parseRegistrationEmailSuffixWhitelistInput,
    normalizeRegistrationEmailSuffixDomain,
  )
  const headers = createFilterEditor(forwardedHeaders, addHeaders, text => text.split(/[,，;\r\n]+/).filter(token => token.trim()))

  // The page snapshots both unfinished inputs even when the security tab is hidden.
  return {
    email,
    headers,
    registrationEmailSuffixWhitelistDraft: toRef(email, 'draft'),
    forwardedClientIpHeaderDraft: toRef(headers, 'draft'),
  }
}

export type SecurityFilters = ReturnType<typeof useSecurityFilters>
