<template>
  <div v-if="mode === 'checkbox' && documents.length > 0" class="flex items-start gap-3">
    <input id="login-agreement-consent" type="checkbox" class="mt-1" :checked="accepted" @change="handleCheckboxChange" />
    <p class="min-w-0">
      <label for="login-agreement-consent" class="cursor-pointer">{{ t('legal.loginAgreementPrompt.checkboxPrefix') }}</label>
      <template v-for="(doc, index) in documents" :key="doc.id || doc.title">
        <RouterLink :to="documentRoute(doc)" target="_blank" rel="noopener noreferrer" class="agreement-link">{{ doc.title }}</RouterLink>
        <span v-if="index < documents.length - 1">{{ t('legal.loginAgreementPrompt.documentSeparator') }}</span>
      </template>
    </p>
  </div>

  <div v-else-if="!accepted && documents.length > 0" class="flex items-center gap-3 rounded-[24px] bg-surface-2 py-3 pl-5 pr-3">
    <p class="min-w-0 flex-1">{{ t('legal.loginAgreementPrompt.noticeTitle') }}</p>
    <button type="button" class="btn btn-tonal btn-sm shrink-0" @click="emit('open')">{{ t('legal.loginAgreementPrompt.viewTerms') }}</button>
  </div>

  <BaseDialog
    :show="dialogVisible"
    :title="t('legal.loginAgreementPrompt.dialogTitle')"
    :description="updatedAt ? t('legal.updatedAt', { date: updatedAt }) : undefined"
    width="narrow"
    :z-index="140"
    :show-close-button="false"
    :close-on-escape="false"
    :close-on-click-outside="false"
  >
    <div class="segmented">
      <RouterLink v-for="doc in documents" :key="doc.id || doc.title" :to="documentRoute(doc)" target="_blank" rel="noopener noreferrer" class="segmented-row flex items-center gap-3">
        <span class="min-w-0 flex-1 break-words font-medium">{{ doc.title }}</span>
        <Icon name="externalLink" size="sm" />
      </RouterLink>
    </div>
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="emit('reject')">{{ t('legal.loginAgreementPrompt.reject') }}</button>
      <button type="button" class="btn btn-primary" @click="emit('accept')">{{ t('legal.loginAgreementPrompt.accept') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import type { LoginAgreementDocument } from '@/types'

const { t } = useI18n()

const props = withDefaults(defineProps<{
  accepted: boolean
  documents: LoginAgreementDocument[]
  mode: 'modal' | 'checkbox' | string
  updatedAt?: string
  visible: boolean
}>(), {
  updatedAt: ''
})

const emit = defineEmits<{
  accept: []
  reject: []
  open: []
}>()

const dialogVisible = computed(() => props.visible && documents.value.length > 0)
const documents = computed(() => props.documents.filter((doc) => doc.title.trim()))
const updatedAt = computed(() => props.updatedAt || '')
const accepted = computed(() => props.accepted)
const mode = computed(() => props.mode === 'checkbox' ? 'checkbox' : 'modal')

function documentRoute(doc: LoginAgreementDocument) {
  return {
    name: 'LegalDocument',
    params: {
      documentId: doc.id || doc.title,
    },
  }
}

function handleCheckboxChange(event: Event): void {
  const checked = (event.target as HTMLInputElement).checked
  if (checked) {
    emit('accept')
  } else {
    emit('reject')
  }
}
</script>

<style scoped>
.agreement-link { color: var(--ritel-primary); font-weight: 600; }
</style>
