<template>
  <section class="space-y-3" data-testid="account-anti-distillation-settings">
    <div class="flex flex-wrap items-center gap-2">
      <h4 class="font-medium text-ink">{{ t('admin.accounts.antiDistillation.title') }}</h4>
      <NewFeatureBadge v-if="userId != null" :notice-id="NEW_FEATURE_NOTICES.accountAntiDistillation" :user-id="userId" />
    </div>
    <p v-if="state === 'loading'" class="input-hint" role="status">{{ t('common.loading') }}</p>
    <div v-if="state === 'loadFailed'" class="flex flex-wrap items-center gap-2">
      <p class="text-sm text-[var(--ritel-danger)]" role="alert">{{ t('admin.accounts.antiDistillation.loadFailed') }}</p>
      <button type="button" class="btn btn-ghost btn-sm" data-testid="anti-distillation-retry" @click="load">
        {{ t('admin.accounts.antiDistillation.retry') }}
      </button>
    </div>
    <SwitchField v-model="enabled" :disabled="locked" :label="t('admin.accounts.antiDistillation.enable')"
      :hint="t('admin.accounts.antiDistillation.rule')" :warning="t('admin.accounts.antiDistillation.signalHint')"
      data-testid="anti-distillation-toggle" />
    <div v-if="enabled">
      <label :for="minutesId" class="input-label">{{ t('admin.accounts.antiDistillation.pauseMinutes') }}</label>
      <input :id="minutesId" v-model="pauseMinutes" type="text" inputmode="numeric" :disabled="locked" class="input"
        :aria-invalid="!validMinutes" :aria-describedby="`${minutesId}-hint`" data-testid="anti-distillation-minutes"
        @keydown.enter.prevent="save" />
      <p :id="`${minutesId}-hint`" class="input-hint">{{ t('admin.accounts.antiDistillation.minutesHint') }}</p>
      <p v-if="!validMinutes" class="text-sm text-[var(--ritel-danger)]" role="alert">
        {{ t('admin.accounts.antiDistillation.invalidMinutes') }}
      </p>
    </div>
    <p class="input-hint">{{ t('admin.accounts.antiDistillation.scopeHint') }}</p>
    <p v-if="state === 'saveFailed'" class="text-sm text-[var(--ritel-danger)]" role="alert">
      {{ t('admin.accounts.antiDistillation.saveFailed') }}
    </p>
    <div class="flex flex-wrap items-center gap-3">
      <button type="button" class="btn btn-secondary" :disabled="!canSave" data-testid="anti-distillation-save" @click="save">
        {{ state === 'saving' ? t('common.saving') : t('admin.accounts.antiDistillation.save') }}
      </button>
      <span class="text-sm text-ink-muted">{{ t('admin.accounts.antiDistillation.saveHint') }}</span>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { AccountAntiDistillationConfig } from '@/api/admin/accounts'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAppStore } from '@/stores/app'

const props = withDefaults(defineProps<{ accountId: number; userId?: number | null; active?: boolean }>(), { active: true })
const { t } = useI18n()
const appStore = useAppStore()
const state = ref<'idle' | 'loading' | 'loadFailed' | 'ready' | 'saving' | 'saveFailed'>('idle')
const enabled = ref(false)
const pauseMinutes = ref('5')
const minutesId = useId()
const validMinutes = computed(() => /^\d+$/.test(pauseMinutes.value) && Number(pauseMinutes.value) >= 1 && Number(pauseMinutes.value) <= 1440)
const locked = computed(() => state.value !== 'ready' && state.value !== 'saveFailed')
const canSave = computed(() => !locked.value && (!enabled.value || validMinutes.value))
let generation = 0

function apply(config: AccountAntiDistillationConfig) {
  enabled.value = config.enabled
  pauseMinutes.value = String(config.pause_minutes)
  state.value = 'ready'
}

async function load() {
  const current = ++generation
  state.value = props.active ? 'loading' : 'idle'
  enabled.value = false
  pauseMinutes.value = '5'
  if (!props.active) return
  try {
    const config = await adminAPI.accounts.getAntiDistillation(props.accountId)
    if (current === generation) apply(config)
  } catch {
    if (current === generation) state.value = 'loadFailed'
  }
}

async function save() {
  if (!canSave.value) return
  const current = generation
  state.value = 'saving'
  try {
    const config = await adminAPI.accounts.saveAntiDistillation(props.accountId, {
      enabled: enabled.value, pause_minutes: validMinutes.value ? Number(pauseMinutes.value) : 5
    })
    if (current !== generation) return
    apply(config)
    appStore.showSuccess(t('admin.accounts.antiDistillation.saved'))
  } catch {
    if (current === generation) state.value = 'saveFailed'
  }
}

watch([() => props.accountId, () => props.active], load, { immediate: true })
onBeforeUnmount(() => { generation++ })
</script>
