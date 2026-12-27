<template>
  <section class="open-page" data-testid="penalty-policy">
    <p v-if="error" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-3 rounded-[22px] py-3 pl-5 pr-3">
      {{ error }}<button v-if="!config" type="button" class="btn btn-secondary btn-sm" @click="load">{{ t('common.retry') }}</button>
    </p>
    <p v-if="notice" role="status" class="card-tone-blue rounded-[22px] px-5 py-3.5">{{ notice }}</p>

    <form v-if="config" class="card card-body grid gap-6" @submit.prevent="save">
      <div>
        <AppHeading as="h2" variant="section">{{ t('securityRecords.policyTitle') }}</AppHeading>
        <p v-if="!config.risk_control_enabled" class="mt-1 text-ink-muted">{{ t('securityRecords.masterOff') }}</p>
      </div>
      <div class="segmented">
        <div v-for="item in switches" :key="item.key" class="segmented-row justify-between">
          <span>{{ item.label }}</span><Toggle v-model="config[item.key]" :aria-label="item.label" />
        </div>
        <fieldset v-if="!config.all_groups" class="flex flex-wrap gap-x-6 gap-y-1 px-5 py-3" :aria-label="t('securityRecords.allGroups')">
          <label v-for="group in groups" :key="group.id" class="flex min-h-11 items-center gap-2"><input v-model="config.group_ids" :value="group.id" type="checkbox" />{{ group.name }}</label>
        </fieldset>
      </div>
      <div class="grid gap-5 sm:grid-cols-3">
        <label class="sm:col-span-3"><span class="input-label">{{ t('securityRecords.policy') }}</span><Select v-model="config.policy" :options="policies" :searchable="false" :aria-label="t('securityRecords.policy')" /></label>
        <label v-if="config.policy === 'session_route_then_block'" class="sm:col-span-3">
          <span class="input-label">{{ t('securityRecords.targetGroup') }}</span>
          <Select v-model="config.target_group_id" :options="groupOptions" :aria-label="t('securityRecords.targetGroup')" />
          <span class="input-hint">{{ t('securityRecords.routeHint') }}</span>
        </label>
        <label><span class="input-label">{{ t('securityRecords.threshold') }}</span><input v-model.number="config.threshold" type="number" min="1" max="1000" required class="input" /></label>
        <label><span class="input-label">{{ t('securityRecords.window') }}</span><input v-model.number="config.window_hours" type="number" min="1" max="87600" required class="input" /></label>
        <label><span class="input-label">{{ t('securityRecords.duration') }}</span><input v-model.number="config.duration_hours" type="number" min="1" max="87600" required class="input" /></label>
        <label class="sm:col-span-3"><span class="input-label">{{ t('securityRecords.exempt') }}</span><input v-model="exemptText" class="input" placeholder="12, 34" /></label>
      </div>
      <button class="btn btn-tonal justify-self-end max-sm:w-full" :disabled="saving || (config.enabled && config.policy === 'session_route_then_block' && !config.target_group_id)">{{ t('common.save') }}</button>
    </form>

    <form class="card card-body grid gap-5" @submit.prevent="unrestrict">
      <AppHeading as="h2" variant="section">{{ t('securityRecords.release') }}</AppHeading>
      <div class="grid items-end gap-4 sm:grid-cols-[180px_minmax(0,1fr)_auto]">
        <label><span class="input-label">{{ t('securityRecords.releaseUser') }}</span><input v-model.number="releaseUser" class="input" type="number" min="1" required /></label>
        <label><span class="input-label">{{ t('securityRecords.releaseReason') }}</span><input v-model.trim="releaseReason" class="input" required maxlength="1000" /></label>
        <button class="btn btn-secondary" :disabled="saving">{{ t('securityRecords.releaseAction') }}</button>
      </div>
    </form>
    <SecurityRecords ref="records" admin />
  </section>

  <ConfirmationPrompt :confirmation="confirmation" />
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import { useConfirmation } from '@/composables/useConfirmation'

import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getConfig, release, saveConfig, type PenaltyConfig } from './api'
import { apiClient } from '@/api/client'
import Select from '@/components/common/Select.vue'
import Toggle from '@/components/common/Toggle.vue'
import SecurityRecords from './SecurityRecords.vue'
const { t } = useI18n()
const config = ref<PenaltyConfig | null>(null)
const groups = ref<Array<{ id: number; name: string }>>([])
const exemptText = ref('')
const releaseUser = ref<number | undefined>()
const releaseReason = ref('')
const records = ref<InstanceType<typeof SecurityRecords> | null>(null)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const switches = computed(() => [
  { key: 'enabled' as const, label: t('securityRecords.enabled') },
  { key: 'observe_only' as const, label: t('securityRecords.observeOnly') },
  { key: 'all_groups' as const, label: t('securityRecords.allGroups') },
])
const policies = computed(() => [
  { value: 'session_block', label: t('securityRecords.sessionPolicy') },
  { value: 'user_block', label: t('securityRecords.userPolicy') },
  { value: 'session_route_then_block', label: t('securityRecords.tieredPolicy') },
])
const groupOptions = computed(() => groups.value.map(group => ({ value: group.id, label: group.name })))
async function load() {
  error.value = ''
  try {
    const [cfg, response] = await Promise.all([getConfig(), apiClient.get<Array<{ id: number; name: string }>>('/admin/groups/all')])
    config.value = cfg
    exemptText.value = cfg.exempt_user_ids.join(', ')
    groups.value = response.data
  } catch { error.value = t('securityRecords.loadFailed') }
}
async function save() {
  if (!config.value) return
  saving.value = true; error.value = ''; notice.value = ''
  try {
    const ids = exemptText.value.split(/[,，\s]+/).filter(Boolean).map(Number)
    if (ids.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new Error('invalid IDs')
    config.value = await saveConfig({ ...config.value, exempt_user_ids: [...new Set(ids)] })
    notice.value = t('securityRecords.saved')
  } catch { error.value = t('securityRecords.saveFailed') }
  finally { saving.value = false }
}
async function unrestrict() {
  if (!releaseUser.value || !releaseReason.value) return
  const user = releaseUser.value, reason = releaseReason.value
  await confirmation.run({ message: t('securityRecords.releaseConfirm'), title: t('common.confirm'), confirmText: t('common.confirm'), danger: true }, async (isCurrent) => {
    saving.value = true; error.value = ''; notice.value = ''
    try {
      await release(user, reason)
      if (!isCurrent()) return
      notice.value = t('securityRecords.released')
      releaseReason.value = ''
      await records.value?.refresh()
      if (!isCurrent()) return
    } catch {
      if (!isCurrent()) return error.value = t('securityRecords.saveFailed') }
    finally { saving.value = false }
  })
}
onMounted(load)

// Register after the parent state exists; hidden/replaced callers cancel pending decisions.
const confirmation = useConfirmation(() => ({ active: true, identity: [releaseUser.value, releaseReason.value] }))
</script>
