import type { UpdateSettingsRequest } from '@/api/admin/settings'
import type { SettingsForm } from '../settingsForm'
import { InvalidSettings, type Translate } from '../validation'
import { normalizeLoginAgreementDocumentsForSave, findDuplicateLoginAgreementDocumentId, normalizeLoginAgreementMode } from './agreement'

export function agreementPayload(form: SettingsForm, t: Translate): UpdateSettingsRequest {
  const normalizedLoginAgreementDocuments =
    normalizeLoginAgreementDocumentsForSave(form.login_agreement_documents);
  if (form.login_agreement_enabled && normalizedLoginAgreementDocuments.length === 0) {
    throw new InvalidSettings(t('consoleInline.atLeastOneDocumentIsRequiredWhen_cd018f'))
  }
  const emptyTitleDocument = normalizedLoginAgreementDocuments.find(
    (doc) => !doc.title,
  );
  if (emptyTitleDocument) {
    throw new InvalidSettings(t('consoleInline.loginAgreementDocumentTitleCannotBeEmpty_566c95'))
  }
  const duplicateLoginAgreementDocumentId =
    findDuplicateLoginAgreementDocumentId(normalizedLoginAgreementDocuments);
  if (duplicateLoginAgreementDocumentId) {
    throw new InvalidSettings(t('consoleFields.duplicateLegalRoute', { id: duplicateLoginAgreementDocumentId }))
  }
  return {
    login_agreement_mode: normalizeLoginAgreementMode(form.login_agreement_mode),
    login_agreement_documents: normalizedLoginAgreementDocuments,
  }
}
