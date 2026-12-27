<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getSupplierInvite, regenerateSupplierInvite } from '@/api/admin/suppliers'
import AppHeading from '@/components/common/AppHeading.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import type { Confirmation } from '@/composables/useConfirmation'
import type { SupplierRead } from '@/features/admin-supplier/useSupplierAccess'
import type { SupplierMutation } from '@/features/admin-supplier/useSupplierMutation'
import { centralAccountEnabled } from '@/utils/accountConfig'

const props = defineProps<{ busy: boolean; read: SupplierRead; mutate: SupplierMutation; confirm: Confirmation['request'] }>()
const emit = defineEmits<{ unavailable: [] }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const { data: link, loading, error, load, reset } = useDashboardRequest(signal =>
  props.read(signal, getSupplierInvite, () => emit('unavailable')))
const rotated = ref(false)

function reveal() {
  if (centralAccountEnabled || loading.value || props.busy) return
  rotated.value = false
  void load(true)
}
async function rotate() {
  if (centralAccountEnabled || !link.value || props.busy) return
  if (!await props.confirm({ title: t('supplierPortal.rotate'), message: t('supplierPortal.rotateWarning'),
    confirmText: t('supplierPortal.rotate'), danger: true })) return
  reset()
  rotated.value = await props.mutate(regenerateSupplierInvite)
}
</script>

<template>
  <section class="card card-body space-y-3">
    <AppHeading variant="subsection" as="h2">{{ t('supplierPortal.inviteLink') }}</AppHeading>
    <p v-if="centralAccountEnabled" class="text-ink-muted">{{ t('supplierPortal.centralInvite') }}</p>
    <template v-else>
      <p class="text-ink-muted">{{ t('supplierPortal.nativeInvite') }}</p>
      <p v-if="error" role="alert" class="text-error">{{ t('supplierPortal.inviteFailed') }}</p>
      <p v-if="rotated" role="status">{{ t('supplierPortal.rotated') }}</p>
      <input v-if="link" class="input font-mono text-sm" readonly autocomplete="off" :aria-label="t('supplierPortal.inviteLink')" :value="link" />
      <div class="flex flex-wrap items-center gap-2">
        <button v-if="!link" type="button" class="btn btn-secondary" :disabled="loading || busy" @click="reveal">
          {{ t(loading ? 'common.loading' : error ? 'common.retry' : 'supplierPortal.reveal') }}
        </button>
        <template v-else>
          <button type="button" class="btn btn-tonal" :disabled="busy" @click="copyToClipboard(link)">{{ t('common.copy') }}</button>
          <button type="button" class="btn btn-secondary" @click="reset">{{ t('supplierPortal.hide') }}</button>
          <button type="button" class="btn btn-ghost text-error" :disabled="busy" @click="rotate">{{ t('supplierPortal.rotate') }}</button>
        </template>
      </div>
    </template>
  </section>
</template>
