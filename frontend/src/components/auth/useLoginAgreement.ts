import { computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import type { LoginAgreementDocument, PublicSettings } from '@/types'

const consentKey = 'sub2api_login_agreement_consent'

function previouslyAccepted(revision: string): boolean {
  try {
    return JSON.parse(localStorage.getItem(consentKey) || 'null')?.revision === revision
  } catch {
    return false
  }
}

export function useLoginAgreement(flow: 'login' | 'register') {
  const app = useAppStore()
  const { t } = useI18n()
  const prompt = reactive({
    accepted: false,
    visible: false,
    updatedAt: '',
    mode: 'modal',
    documents: [] as LoginAgreementDocument[]
  })
  let revision = ''
  const required = computed(() => prompt.documents.length > 0 && !prompt.accepted)

  function configure(settings: PublicSettings) {
    const documents = settings.login_agreement_documents
    prompt.documents = settings.login_agreement_enabled === true && Array.isArray(documents)
      ? documents.filter(doc => doc.title?.trim())
      : []
    prompt.mode = settings.login_agreement_mode === 'checkbox' ? 'checkbox' : 'modal'
    prompt.updatedAt = settings.login_agreement_updated_at || ''
    revision = settings.login_agreement_revision ||
      `${prompt.updatedAt}:${prompt.documents.map(doc => `${doc.id}:${doc.title}`).join('|')}`
    prompt.accepted = !prompt.documents.length || previouslyAccepted(revision)
    prompt.visible = required.value && prompt.mode === 'modal'
  }

  function accept() {
    localStorage.setItem(consentKey, JSON.stringify({ revision, accepted_at: new Date().toISOString() }))
    prompt.accepted = true
    prompt.visible = false
  }

  function reject() {
    localStorage.removeItem(consentKey)
    prompt.accepted = false
    prompt.visible = false
    app.showWarning(t(flow === 'login' ? 'legal.loginAgreementPrompt.loginRejectedWarning' : 'legal.loginAgreementPrompt.registerRejectedWarning'))
  }

  function check() {
    if (!required.value) return true
    app.showWarning(t(flow === 'login' ? 'legal.loginAgreementPrompt.loginRequiredWarning' : 'legal.loginAgreementPrompt.registerRequiredWarning'))
    if (prompt.mode === 'modal') prompt.visible = true
    return false
  }

  return reactive({ prompt, required, configure, accept, reject, check })
}
