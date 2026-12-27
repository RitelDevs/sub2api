<script setup lang="ts">
import { computed, shallowRef, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DialogMarkdown from '@/components/common/DialogMarkdown.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import type { LoginAgreementDocument } from '@/types'
import '@/styles/announcement-markdown.css'
import type { SettingsForm } from '../settingsForm'
import { loginAgreementRoutePath } from './agreement'
import DraftRows from './DraftRows.vue'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const fieldLabelScope = useId()
const modes = computed(() => [
  { value: 'modal', label: t('consoleInline.modal_86abba') },
  { value: 'checkbox', label: t('consoleInline.checkbox_3a2c64') },
])
const keepLast = computed(() => form.login_agreement_enabled && form.login_agreement_documents.length <= 1)
const preview = shallowRef<LoginAgreementDocument>()
const route = useRoute()
watch([() => route.fullPath, () => form.login_agreement_documents], () => { preview.value = undefined })

function addLoginAgreementDocument() {
  form.login_agreement_documents.push({ id: `custom-${Date.now().toString(36)}`, title: '', content_md: '' })
}

function removeLoginAgreementDocument(index: number) {
  if (!keepLast.value) form.login_agreement_documents.splice(index, 1)
}
</script>

<template>
    <section class="open-settings-section" aria-labelledby="settings-section-login-agreement">
      <header>
        <div class="flex items-center justify-between gap-3">
          <AppHeading id="settings-section-login-agreement" as="h2" variant="section" tabindex="-1">
            {{ t('consoleInline.loginAgreement_213367') }}
          </AppHeading>
          <Toggle v-model="form.login_agreement_enabled" :aria-label="t('consoleInline.loginAgreement_213367')" />
        </div>
        <p class="input-hint">{{ t('consoleInline.controlWhetherTheLoginPageRequiresUsers_e89a64') }}</p>
      </header>
      <div class="settings-section-fields grid gap-5 xl:grid-cols-2">
        <div class="min-w-0">
          <span class="input-label">{{ t('consoleInline.displayMode_565f98') }}</span>
          <SegmentedControl v-model="form.login_agreement_mode" :label="t('consoleInline.displayMode_565f98')" :options="modes" />
          <p class="input-hint">
            {{ form.login_agreement_mode === 'checkbox'
              ? t('consoleInline.theCheckboxAppearsBelowTheLoginButton_af41fa')
              : t('consoleInline.theModalOpensOnTheLoginPage_a22b9e') }}
          </p>
        </div>
        <label class="min-w-0">
          <span :id="`field-${fieldLabelScope}-125`" class="input-label">{{ t('consoleInline.updatedDate_68ddc6') }}</span>
          <input
            v-model="form.login_agreement_updated_at" type="date" class="input min-w-0"
            :aria-labelledby="`field-${fieldLabelScope}-125`" :aria-describedby="`field-${fieldLabelScope}-125-hint`"
          />
          <span :id="`field-${fieldLabelScope}-125-hint`" class="input-hint block">{{ t('consoleInline.changingTheDateOrContentRequiresFresh_64d570') }}</span>
        </label>
      </div>
    </section>

    <section class="open-settings-section">
      <header>
        <AppHeading as="h2" variant="section">{{ t('consoleInline.agreementDocuments_bac034') }}</AppHeading>
        <p v-if="keepLast" class="input-hint" role="status">{{ t('consoleInline.atLeastOneDocumentIsRequiredWhen_cd018f') }}</p>
      </header>
      <DraftRows
        class="settings-section-fields"
        :items="form.login_agreement_documents"
        :add-label="t('consoleInline.addDocument_c2dbbf')"
        :remove-disabled="keepLast"
        @add="addLoginAgreementDocument"
        @remove="removeLoginAgreementDocument"
      >
        <template #summary="{ item: doc, index }">
          <span class="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <span class="block font-medium">{{ doc.title.trim() || t('consoleInline.untitledDocument_b02419') }}</span>
            <span class="block font-mono text-sm text-ink-muted">{{ loginAgreementRoutePath(doc, index) }}</span>
          </span>
          <span v-if="!doc.content_md.trim()" class="text-sm text-ink-muted">{{ t('legal.empty') }}</span>
        </template>
        <template #default="{ item: doc, index }">
          <div class="grid gap-4 lg:grid-cols-2">
            <label class="min-w-0">
              <span :id="`field-${fieldLabelScope}-126-${index}`" class="input-label">{{ t('consoleInline.documentTitle_0e16b0') }}</span>
              <input
                v-model="doc.title" type="text" class="input"
                :aria-labelledby="`field-${fieldLabelScope}-126-${index}`"
                :placeholder="t('consoleInline.exampleTermsOfService_bb54b1')"
              />
            </label>
            <label class="min-w-0">
              <span :id="`field-${fieldLabelScope}-127-${index}`" class="input-label">{{ t('consoleInline.routeSlug_d6cc11') }}</span>
              <span class="flex min-w-0 items-center gap-2">
                <span class="shrink-0 font-mono text-sm text-ink-muted">/legal/</span>
                <input
                  v-model="doc.id" type="text" class="input min-w-0 flex-1 font-mono text-sm" spellcheck="false"
                  :aria-labelledby="`field-${fieldLabelScope}-127-${index}`" placeholder="usage-policy"
                />
              </span>
            </label>
          </div>
          <label class="block min-w-0">
            <span :id="`field-${fieldLabelScope}-128-${index}`" class="input-label">{{ t('consoleInline.markdownContent_120c74') }}</span>
            <textarea
              v-model="doc.content_md" rows="8" class="input font-mono text-sm"
              :aria-labelledby="`field-${fieldLabelScope}-128-${index}`"
              :placeholder="t('consoleInline.writeTheFinalMarkdownContentHere_5524cf')"
            />
          </label>
        </template>
        <template #actions="{ item: doc }">
          <button type="button" class="btn btn-ghost btn-sm" :disabled="!doc.content_md.trim()" @click="preview = doc">
            <Icon name="eye" size="sm" aria-hidden="true" />
            {{ t('consoleFields.preview') }}
          </button>
        </template>
      </DraftRows>
    </section>
    <BaseDialog
      :show="!!preview" width="wide"
      :title="preview?.title.trim() || t('consoleInline.untitledDocument_b02419')"
      @close="preview = undefined"
    >
      <DialogMarkdown v-if="preview" class="markdown-body" :content="preview.content_md.trim()" />
    </BaseDialog>
</template>
