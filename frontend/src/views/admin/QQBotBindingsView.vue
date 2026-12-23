<template>
  <AppLayout :title="t('qqbot.workspace.members')">
    <QQCommunityNav />
    <div class="open-page">
    <nav class="button-group flex-wrap [&>a]:!px-3" :aria-label="t('qqbot.workspace.members')"><RouterLink v-for="item in tabs" :key="item.key" :to="{ query: { tab: item.key } }" custom v-slot="{ href, navigate }"><a :href="href" :aria-current="tab === item.key ? 'page' : undefined" @click="navigate">{{ t(item.label) }}</a></RouterLink></nav>
    <QQBotBindings v-if="tab === 'members'" />
    <QQBotTransferSettings v-else-if="tab === 'transfer'" />
    <section v-else class="card space-y-4 p-5"><p class="text-sm text-ink-muted">{{ t('qqbot.workspace.transferHistoryHelp') }}</p><form class="flex flex-wrap gap-3" @submit.prevent="searchHistory"><input v-model.trim="search" class="input min-w-0 flex-1 basis-48" maxlength="254" :placeholder="t('qqbot.workspace.transferSearch')" :aria-label="t('qqbot.workspace.transferSearch')" /><button class="btn btn-primary" :disabled="loading">{{ t('common.search') }}</button></form><p v-if="error" role="alert" class="text-[var(--ritel-danger)]">{{ error }}</p><article v-for="item in history.items" :key="item.id" class="space-y-1 rounded-[20px] p-3 text-sm bg-surface-2"><p class="break-all">{{ item.from_email }} (#{{ item.from_user_id }}) → {{ item.to_email }} (#{{ item.to_user_id }})</p><p>USD {{ item.amount }} · {{ t('qqbot.workspace.transferFee') }} {{ item.fee }} · {{ t('qqbot.workspace.transferNet') }} {{ item.net_amount }}</p><time class="text-ink-muted">{{ formatTimestamp(item.created_at) }}</time></article><p v-if="!loading && !error && !history.items.length">{{ t('common.noData') }}</p><div class="flex flex-wrap items-center justify-between gap-2"><button class="btn btn-secondary" :disabled="loading || history.page <= 1" @click="load(history.page - 1)">{{ t('qqbot.previousPage') }}</button><span>{{ history.total }}</span><button class="btn btn-secondary" :disabled="loading || history.page * history.page_size >= history.total" @click="load(history.page + 1)">{{ t('qqbot.nextPage') }}</button></div></section>
  </div></AppLayout>
</template>
<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import QQCommunityNav from '@/components/admin/qqbot/QQCommunityNav.vue'
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import QQBotBindings from '@/components/admin/QQBotBindings.vue'
import QQBotTransferSettings from '@/components/admin/qqbot/QQBotTransferSettings.vue'
import { qqbotAPI, type QQTransferHistory } from '@/api/qqbot'
const { t } = useI18n(), route = useRoute()
const tabs = [{ key: 'members', label: 'qqbot.bindingsTitle' }, { key: 'transfer', label: 'qqbot.transferTitle' }, { key: 'history', label: 'qqbot.workspace.transferHistory' }]
const tab = computed(() => tabs.find(item => item.key === route.query.tab)?.key || 'members')
const search = ref('')
let appliedSearch = ''
function searchHistory() { appliedSearch = search.value; void load(1) }
const loading = ref(false), error = ref('')
const history = ref<QQTransferHistory>({ items: [], total: 0, page: 1, page_size: 20 })
let request = 0
async function load(page: number) {
  const current = ++request
  loading.value = true
  error.value = ''
  try {
    const result = await qqbotAPI.transferHistory(appliedSearch, page)
    if (request === current) history.value = result
  } catch (cause) {
    if (request === current) error.value = (cause as Error).message
  } finally {
    if (request === current) loading.value = false
  }
}
watch(tab, value => { if (value === 'history') void load(1) }, { immediate: true })
</script>
