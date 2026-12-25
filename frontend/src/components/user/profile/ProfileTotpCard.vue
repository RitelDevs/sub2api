<template>
  <div v-if="loading || failed || status?.feature_enabled" class="segmented-row">
    <BrandShape shape="gem" :tone="status?.enabled ? 'leaf' : 'neutral'" :size="44"><Icon name="shield" size="md" aria-hidden="true" /></BrandShape>
    <span class="min-w-0 flex-1">
      <strong class="block">{{ t('profile.totp.title') }}</strong>
      <span class="block text-sm text-ink-muted">
        <template v-if="loading">{{ t('common.loading') }}</template>
        <template v-else-if="failed">{{ t('profile.totp.loadFailed') }}</template>
        <template v-else-if="!status?.enabled">{{ t('profile.totp.notEnabled') }}</template>
        <template v-else>{{ t('profile.totp.enabled') }}<template v-if="status.enabled_at"> · {{ displayTimestamp(status.enabled_at * 1000) }}</template></template>
      </span>
    </span>
    <span v-if="loading" class="spinner text-primary-600" role="status" :aria-label="t('common.loading')" />
    <button v-else-if="failed" type="button" class="btn btn-secondary btn-sm" @click="loadStatus">{{ t('common.retry') }}</button>
    <button v-else-if="status?.enabled" type="button" class="btn btn-ghost btn-sm text-[var(--ritel-danger)]" @click="showDisableDialog = true">{{ t('profile.totp.disable') }}</button>
    <button v-else type="button" class="btn btn-tonal btn-sm" @click="showSetupModal = true">{{ t('profile.totp.enable') }}</button>
    <TotpSetupModal v-if="showSetupModal" @close="showSetupModal = false" @success="handleSetupSuccess" />
    <TotpDisableDialog v-if="showDisableDialog" @close="showDisableDialog = false" @success="handleDisableSuccess" />
  </div>
</template>

<script setup lang="ts">
import { formatTimestamp as displayTimestamp } from '@/utils/consoleDisplay'

import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { totpAPI } from '@/api'
import type { TotpStatus } from '@/types'
import TotpSetupModal from './TotpSetupModal.vue'
import TotpDisableDialog from './TotpDisableDialog.vue'

const { t } = useI18n()

const loading = ref(true)
const failed = ref(false)
const status = ref<TotpStatus | null>(null)
const showSetupModal = ref(false)
const showDisableDialog = ref(false)

const loadStatus = async () => {
  loading.value = true
  failed.value = false
  try {
    status.value = await totpAPI.getStatus()
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

const handleSetupSuccess = () => {
  showSetupModal.value = false
  loadStatus()
}

const handleDisableSuccess = () => {
  showDisableDialog.value = false
  loadStatus()
}

onMounted(() => {
  loadStatus()
})
</script>
