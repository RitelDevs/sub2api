<template>
  <div v-if="loading || failed || status?.feature_enabled" id="totp" tabindex="-1" class="segmented-row">
    <BrandShape shape="gem" :tone="status?.enabled ? 'leaf' : 'orange'" :size="44"><Icon name="shield" size="md" aria-hidden="true" /></BrandShape>
    <div class="min-w-0 flex-1">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <strong>{{ t('profile.totp.title') }}</strong>
        <StatusBadge v-if="!loading && !failed" :status="status?.enabled ? 'active' : 'inactive'"
          :label="t(status?.enabled ? 'profile.totp.enabled' : 'profile.totp.notEnabled')" />
      </div>
      <span v-if="failed" role="alert" class="text-sm text-ink-muted">{{ t('profile.totp.loadFailed') }}</span>
      <span v-else-if="status?.enabled && status.enabled_at" class="text-sm text-ink-muted">{{ formatTimestamp(status.enabled_at * 1000) }}</span>
    </div>
    <span v-if="loading" class="spinner" role="status" :aria-label="t('common.loading')" />
    <button v-else-if="failed" type="button" class="btn btn-secondary btn-sm" @click="loadStatus">{{ t('common.retry') }}</button>
    <button v-else ref="trigger" type="button" class="btn btn-sm" :class="status?.enabled ? 'btn-danger' : 'btn-tonal'" aria-haspopup="dialog" @click="editing = true">
      {{ t(status?.enabled ? 'profile.totp.disable' : 'profile.totp.enable') }}
    </button>
    <ProfileTotpTask v-if="editing" :enabled="!!status?.enabled" @close="finish(false)" @success="finish(true)" />
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { totpAPI } from '@/api'
import type { TotpStatus } from '@/types'
import BrandShape from '@/components/brand/BrandShape.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import ProfileTotpTask from './ProfileTotpTask.vue'

const { t } = useI18n()
const loading = ref(true)
const failed = ref(false)
const status = ref<TotpStatus | null>(null)
const editing = ref(false)

const trigger = ref<HTMLButtonElement>()

// The lazy loader and the verification form are separate dialogs. Restore
// focus to the row even when the loader's close button no longer exists.
async function finish(changed: boolean) {
  editing.value = false
  if (changed) await loadStatus()
  await nextTick()
  if (document.activeElement === document.body) trigger.value?.focus()
}

async function loadStatus() {
  loading.value = true
  failed.value = false
  try {
    status.value = await totpAPI.getStatus()
  } catch {
    status.value = null
    failed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadStatus)
</script>
