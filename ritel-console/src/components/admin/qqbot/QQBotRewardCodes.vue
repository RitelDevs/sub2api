<template>
  <div class="space-y-6">
    <section class="card space-y-4 p-5">
      <AppHeading as="h2" variant="section">{{ t('qqbot.redemption.title') }}</AppHeading>
      <p class="text-sm text-ink-muted">{{ t('qqbot.redemption.help') }}</p>
      <p v-if="error" role="alert" class="text-sm text-[var(--ritel-danger)]">{{ error }}</p>
      <p v-if="notice" role="status" class="text-sm text-[var(--ritel-leaf-deep)]">{{ notice }}</p>
    </section>

    <section class="card space-y-4 p-5">
      <AppHeading as="h2" variant="section">{{ t('qqbot.redemption.records') }}</AppHeading>
      <form class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_auto]" @submit.prevent="page = 1; load()">
        <input v-model="search" class="input min-w-0 flex-1" :placeholder="t('qqbot.redemption.search')" :aria-label="t('qqbot.redemption.search')" maxlength="254" />
        <select v-model="status" class="input" :aria-label="t('qqbot.redemption.status')"><option value="">{{ t('qqbot.redemption.all') }}</option><option v-for="value in statuses" :key="value" :value="value">{{ t(`qqbot.redemption.statuses.${value}`) }}</option></select>
        <button class="btn btn-secondary" type="submit" :disabled="loading">{{ t('qqbot.redemption.searchButton') }}</button>
      </form>
      <p v-if="listError" role="alert" class="text-sm text-[var(--ritel-danger)]">{{ listError }}</p>
      <p v-if="loading" role="status" class="text-sm text-ink-muted">{{ t('common.loading') }}</p>
      <div v-else-if="!listError" class="min-w-0">
        <table class="reward-table w-full text-left text-sm">
          <thead><tr><th class="p-2">{{ t('qqbot.redemption.code') }}</th><th class="p-2">{{ t('qqbot.redemption.reward') }}</th><th class="p-2">{{ t('qqbot.redemption.status') }}</th><th class="p-2">{{ t('qqbot.redemption.recipient') }}</th><th class="p-2">{{ t('qqbot.redemption.actions') }}</th></tr></thead>
          <tbody><tr v-for="row in items" :key="row.id" class="align-top">
            <td class="space-y-1 p-2"><div>#{{ row.id }} · {{ row.source_kind && row.source_kind !== 'code' ? t('qqbot.growth.sources.' + row.source_kind) : '…' + row.code_hint }}</div><div>{{ row.batch_name }}</div><div class="text-xs text-ink-muted">AppID: {{ row.app_id }}</div><div class="text-xs text-ink-muted">{{ t('qqbot.redemption.expiry') }}: {{ date(row.expires_at) }}</div></td>
            <td class="space-y-1 p-2"><div>{{ t(`qqbot.redemption.types.${row.reward_type}`) }}</div><div>{{ row.reward_type === 'balance' ? `USD ${balanceAmount(row.amount)}` : `${row.prize_name || t(row.reward_type === 'coupon' ? 'qqbot.redemption.types.coupon' : 'qqbot.redemption.types.chances')} × ${row.quantity}` }}</div><div v-if="row.claim_instructions" class="max-w-xs whitespace-pre-wrap text-xs text-ink-muted">{{ row.claim_instructions }}</div></td>
            <td class="space-y-1 p-2"><div>{{ t(`qqbot.redemption.statuses.${row.status}`) }}</div><div v-if="row.redeemed_at" class="text-xs text-ink-muted">{{ t('qqbot.redemption.redeemed') }}: {{ date(row.redeemed_at) }}</div><div v-if="row.fulfilled_at" class="text-xs text-ink-muted">{{ t('qqbot.redemption.fulfilled') }}: {{ date(row.fulfilled_at) }}</div><div v-if="row.fulfillment_note" class="max-w-xs whitespace-pre-wrap text-xs text-ink-muted">{{ row.fulfillment_note }}</div></td>
            <td class="space-y-1 p-2"><div>{{ row.email || (row.user_id ? `#${row.user_id}` : '—') }}</div><div v-if="row.member_id" class="max-w-[12rem] break-all text-xs text-ink-muted">{{ row.member_id }}</div><div v-if="row.target_user_id" class="text-xs text-ink-muted">{{ t('qqbot.redemption.target') }}: #{{ row.target_user_id }}</div></td>
            <td class="p-2"><button v-if="row.status === 'unused' || row.status === 'expired' || row.status === 'pending'" class="btn btn-ghost btn-sm" :disabled="busy" type="button" @click="selectReward(row)">{{ t(row.status === 'pending' ? 'qqbot.redemption.fulfill' : 'qqbot.redemption.disable') }}</button></td>
          </tr><tr v-if="!items.length"><td colspan="5" class="p-6 text-center text-ink-muted">{{ t('qqbot.redemption.empty') }}</td></tr></tbody>
        </table>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2"><span class="text-sm text-ink-muted">{{ t('qqbot.recordsPage', { total, page, pages: Math.max(1, Math.ceil(total / 20)) }) }}</span><div class="flex gap-2"><button class="btn btn-secondary" :disabled="loading || page <= 1" @click="page--; load()">{{ t('qqbot.redemption.previousPage') }}</button><button class="btn btn-secondary" :disabled="loading || page * 20 >= total" @click="page++; load()">{{ t('qqbot.redemption.nextPage') }}</button></div></div>
      <form v-if="selected" ref="confirmation" tabindex="-1" class="space-y-3 rounded-[20px] card-tone-orange p-4" @submit.prevent="update">
        <p>{{ t(selected.status === 'pending' ? 'qqbot.redemption.fulfillConfirm' : 'qqbot.redemption.disableConfirm', { id: selected.id }) }}</p>
        <label v-if="selected.status === 'pending'" class="block space-y-1"><span class="text-sm">{{ t('qqbot.redemption.note') }}</span><textarea v-model="note" class="input w-full" maxlength="500" /></label>
        <div class="flex gap-2"><button class="btn btn-primary" :disabled="busy" type="submit">{{ t('common.confirm') }}</button><button class="btn btn-secondary" :disabled="busy" type="button" @click="selected = null">{{ t('common.cancel') }}</button></div>
      </form>
    </section>
  </div>
</template>

<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import AppHeading from '@/components/common/AppHeading.vue'
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { qqbotAPI, type QQRewardCode } from '@/api/qqbot'

const { t } = useI18n()
const statuses = ['unused', 'pending', 'fulfilled', 'disabled', 'expired'] as const
const error = ref(''), listError = ref(''), notice = ref(''), note = ref('')
const busy = ref(false), loading = ref(false)
const items = ref<QQRewardCode[]>([]), selected = ref<QQRewardCode | null>(null)
const total = ref(0), page = ref(1), search = ref(''), status = ref('')
let loadVersion = 0
const date = (value: string | null) => value ? formatTimestamp(value) : '—'
const balanceAmount = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 8, useGrouping: false })
const message = (e: unknown) => (e as Error)?.message || t('common.error')

const confirmation = ref<HTMLFormElement>()
async function selectReward(row: QQRewardCode) {
  selected.value = row
  note.value = ''
  await nextTick()
  confirmation.value?.focus()
}
async function load() {
  selected.value = null
  const version = ++loadVersion
  loading.value = true; listError.value = ''
  try {
    const data = await qqbotAPI.rewardCodes(search.value.trim(), status.value, page.value)
    if (version !== loadVersion) return
    items.value = data.items; total.value = data.total
  } catch (e) { if (version === loadVersion) { items.value = []; listError.value = message(e) } }
  finally { if (version === loadVersion) loading.value = false }
}
async function update() {
  if (!selected.value || busy.value) return
  busy.value = true; error.value = ''; notice.value = ''
  try { await qqbotAPI.updateRewardCode(selected.value.id, selected.value.status === 'pending' ? 'fulfill' : 'disable', note.value); selected.value = null; notice.value = t('common.saved'); await load() }
  catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
onMounted(load)
onBeforeUnmount(() => { loadVersion++ })
</script>

<style scoped>
.reward-table { overflow-wrap: anywhere; }
@media (max-width: 767px) {
  .reward-table, tbody { display: grid; gap: 4px; }
  thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  tbody tr { display: grid; grid-template-columns: minmax(0, 1fr) auto; padding: 12px; background: var(--ritel-surface-2); border-radius: 12px; }
  tbody tr:first-child { border-top-left-radius: 24px; border-top-right-radius: 24px; }
  tbody tr:last-child { border-bottom-left-radius: 24px; border-bottom-right-radius: 24px; }
  td { min-width: 0; grid-column: 1 / -1; }
  td:first-child { grid-column: 1; }
  td:nth-child(5) { grid-area: 1 / 2; align-self: start; }
  td:empty { display: none; }
}
</style>
