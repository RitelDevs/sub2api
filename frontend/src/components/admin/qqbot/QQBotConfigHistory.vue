<template><section class="card space-y-4 p-5"><AppHeading as="h2" variant="section">{{ t('qqbot.workspace.history') }}</AppHeading><p v-if="error" role="alert" class="text-[var(--ritel-danger)]">{{ error }}</p><p v-if="loading" role="status" class="skeleton h-24" :aria-label="t('common.loading')" /><p v-else-if="!error && !items.length" class="text-sm text-ink-muted">{{ t('common.noData') }}</p><details v-for="(item, index) in items" :key="index" class="rounded-[20px] p-3 bg-surface-2"><summary class="min-h-11 py-2.5 text-sm">{{ formatTimestamp(item.at) }} · {{ item.section }}</summary><div class="mt-3 grid gap-3 md:grid-cols-2"><pre class="overflow-auto whitespace-pre-wrap break-all text-xs">{{ JSON.stringify(item.before, null, 2) }}</pre><pre class="overflow-auto whitespace-pre-wrap break-all text-xs">{{ JSON.stringify(item.after, null, 2) }}</pre></div></details></section></template>
<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import AppHeading from '@/components/common/AppHeading.vue'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { qqbotAPI, type QQConfigChange } from '@/api/qqbot'
const { t } = useI18n()
const loading = ref(true)
const items = ref<QQConfigChange[]>([]), error = ref('')
onMounted(async () => { try { items.value = await qqbotAPI.configHistory() } catch (e) { error.value = (e as Error).message } finally { loading.value = false } })
</script>
