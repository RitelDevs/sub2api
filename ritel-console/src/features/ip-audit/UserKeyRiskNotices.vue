<template>
  <section v-if="!hideWhenEmpty || items.length || error || message || before || expanded" class="card-tone-orange min-w-0 rounded-[24px]" :aria-labelledby="titleId">
    <h2 :id="titleId">
      <button
        type="button"
        class="flex min-h-12 w-full min-w-0 items-center justify-between gap-3 rounded-[18px] px-4 py-2 text-left text-sm"
        :aria-expanded="expanded"
        :aria-controls="detailsId"
        data-test="toggle-risk-notices"
        @click="expanded = !expanded"
      >
        <span class="flex min-w-0 flex-wrap items-baseline gap-x-2 [overflow-wrap:anywhere]">
          <span class="font-medium">{{ t('ipAudit.keyRisk.userTitle') }}</span>
          <span v-if="error" class="text-[var(--ritel-rose-deep)]">{{ t('ipAudit.keyRisk.error') }}</span>
          <span v-else class="text-ink-muted">{{ t('ipAudit.keyRisk.noticeCount', { count: items.length }) }}</span>
        </span>
        <span class="shrink-0 text-xs text-ink-muted">{{ t(expanded ? 'ipAudit.keyRisk.collapseNotices' : 'ipAudit.keyRisk.expandNotices') }}</span>
      </button>
    </h2>
    <div
      v-show="expanded"
      :id="detailsId"
      data-test="risk-notices-details"
      class="max-h-[min(55vh,30rem)] overflow-y-auto overscroll-contain px-4 pb-4"
    >
      <div class="flex justify-end">
        <button class="btn btn-secondary btn-md" :disabled="busy" @click="load(0)">{{ t('common.refresh') }}</button>
      </div>
      <p class="mt-2 text-sm text-ink-muted">{{ t('ipAudit.keyRisk.userHint') }}</p>
      <p v-if="error" role="alert" class="mt-2 text-sm text-[var(--ritel-rose-deep)]">{{ t('ipAudit.keyRisk.error') }}</p>
      <p v-if="message" role="status" class="mt-2 text-sm">{{ message }}</p>
      <p v-if="!busy && !error && !items.length" class="mt-2 text-sm">{{ t('ipAudit.keyRisk.noNotices') }}</p>
      <ul class="mt-3 space-y-3">
        <li v-for="item in items" :key="`${item.event_id}-${item.generation}`" class="rounded-[18px] p-3 bg-surface-2">
          <p class="font-medium">{{ t(`ipAudit.keyRisk.${item.rule}`) }} · #{{ item.event_id }}</p>
          <div class="my-1 space-y-1 text-sm"><p class="text-xs text-ink-muted">{{ t('ipAudit.keyRisk.keys') }}</p><div v-for="id in item.key_ids" :key="id"><RiskIdentity :id="id" :name="item.keys?.find(key => key.id === id)?.name" /></div><p v-if="!item.key_ids.length">—</p></div>
          <p class="text-sm text-ink-muted">{{ formatTimestamp(item.last_seen) }} · {{ t('ipAudit.keyRisk.attempts', { count: item.attempts, max: item.max_reminders }) }}</p>
          <p v-if="item.acknowledged_at" class="mt-2 text-sm" role="status">{{ t('ipAudit.keyRisk.acknowledged') }} · {{ formatTimestamp(item.acknowledged_at) }}</p>
          <p v-else-if="item.state !== 'pending'" class="mt-2 text-sm">{{ t(`ipAudit.keyRisk.${item.state}`) }}</p>
          <template v-else>
            <p v-if="item.attempts >= item.max_reminders" class="mt-2 text-sm">{{ t('ipAudit.keyRisk.limitReached') }}</p>
            <button class="btn btn-secondary btn-md mt-2" :disabled="busy" @click="confirming = item">{{ t('ipAudit.keyRisk.acknowledge') }}</button>
          </template>
          <div v-if="confirming?.event_id === item.event_id" class="mt-3 space-y-2 rounded p-3" role="group" :aria-label="t('ipAudit.keyRisk.acknowledge')">
            <p class="text-sm">{{ t('ipAudit.keyRisk.ackConfirm') }}</p>
            <div class="flex flex-wrap gap-2">
              <button class="btn btn-primary btn-md" :disabled="busy" data-test="confirm-risk" @click="acknowledge(item)">{{ t('ipAudit.keyRisk.ackSubmit') }}</button>
              <button class="btn btn-secondary btn-md" :disabled="busy" @click="confirming = null">{{ t('common.cancel') }}</button>
            </div>
          </div>
        </li>
      </ul>
      <div v-if="before || items.length === 50" class="mt-3 flex gap-2">
        <button class="btn btn-secondary btn-md" :disabled="busy || !before" @click="load(0)">{{ t('ipAudit.keyRisk.firstPage') }}</button>
        <button class="btn btn-secondary btn-md" :disabled="busy || items.length < 50" @click="load(items[items.length - 1]!.event_id)">{{ t('ipAudit.next') }}</button>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import { onMounted, ref, useId } from 'vue'
import RiskIdentity from './RiskIdentity.vue'
import { useI18n } from 'vue-i18n'
import { userKeyRiskApi, type UserKeyRiskNotice } from './keyRiskApi'
defineProps<{ hideWhenEmpty?: boolean }>()
const { t } = useI18n()
const noticeId = useId()
const titleId = `key-risk-notices-title-${noticeId}`
const detailsId = `key-risk-notices-details-${noticeId}`
const items = ref<UserKeyRiskNotice[]>([])
const expanded = ref(false)
const busy = ref(false), error = ref(false), message = ref(''), before = ref(0)
const confirming = ref<UserKeyRiskNotice | null>(null)
async function load(cursor: number) {
  if (busy.value) return
  busy.value = true; error.value = false; message.value = ''; confirming.value = null
  try { items.value = (await userKeyRiskApi.list(cursor)).items; before.value = cursor }
  catch { error.value = true }
  finally { busy.value = false }
}
async function acknowledge(item: UserKeyRiskNotice) {
  if (busy.value) return
  busy.value = true; error.value = false; message.value = ''
  try {
    await userKeyRiskApi.acknowledge(item)
    confirming.value = null
    message.value = t('ipAudit.keyRisk.acknowledged')
    items.value = (await userKeyRiskApi.list(before.value)).items
  } catch { error.value = true }
  finally { busy.value = false }
}
onMounted(() => load(0))
</script>
