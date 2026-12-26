<template>
  <section class="card space-y-4 p-5" :aria-label="t('qqbot.simple.diagnostics')">
    <div class="flex flex-wrap items-center justify-between gap-3"><AppHeading as="h2" variant="section">{{ t('qqbot.simple.diagnostics') }}</AppHeading><RefreshButton :label="t('common.refresh')" :disabled="busy" @click="load" /></div>
    <p class="text-sm text-ink-muted">{{ t('qqbot.simple.checksHelp') }}</p>
    <p v-if="error" role="alert" class="text-sm text-[var(--ritel-danger)]">{{ error }}</p>
    <p v-if="running" role="status" class="text-sm text-[var(--ritel-primary)]">{{ t('qqbot.simple.probing', { name: probeLabel(running) }) }}</p>
    <ul v-if="readiness" class="segmented">
      <li v-for="check in readiness.checks" :key="check.code" class="flex flex-wrap items-start gap-3 p-4 text-sm">
        <span class="rounded-[20px] px-2 py-1 text-xs" :class="check.status === 'ready' ? 'bg-[var(--ritel-leaf-container)] text-[var(--ritel-on-leaf-container)]' : check.status === 'blocked' ? 'card-tone-orange' : 'card-tone-orange'">{{ t('qqbot.simple.status.' + check.status) }}</span>
        <span class="min-w-0 flex-1 break-words">{{ check.message }}</span>
        <button v-if="check.code.startsWith('probe_')" type="button" class="text-[var(--ritel-primary)] underline" :disabled="busy" @click="run([check.code.slice(6)])">{{ t('qqbot.simple.testAgain') }}</button>
        <RouterLink v-else-if="check.action" :to="check.action" class="text-[var(--ritel-primary)] underline">{{ t('qqbot.simple.inspect') }}</RouterLink>
      </li>
    </ul>
    <button type="button" class="btn btn-tonal" :disabled="busy || !pending.length" @click="run(pending)">{{ t('qqbot.simple.runChecks') }}</button>
    <p class="text-xs text-ink-muted">{{ t('qqbot.simple.testCost') }}</p>
  </section>
</template>
<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { qqbotAPI, type QQSetupReadiness } from '@/api/qqbot'
const emit = defineEmits<{ ready: [value: boolean]; busy: [value: boolean] }>()
const { t } = useI18n()
const readiness = ref<QQSetupReadiness>(), busy = ref(false), running = ref(''), error = ref('')
const pending = computed(() => readiness.value?.checks.filter(c => c.code.startsWith('probe_') && c.status !== 'ready').map(c => c.code.slice(6)) || [])
let alive = true
function probeLabel(kind: string) { return t('qqbot.simple.probes.' + kind) }
async function refresh() { const result = await qqbotAPI.setupChecks(); if (alive) { readiness.value = result; emit('ready', result.ready) } }
async function load() { if (busy.value) return; busy.value = true; emit('busy', true); emit('ready', false); error.value = ''; try { await refresh() } catch (e) { if (alive) error.value = (e as Error).message } finally { if (alive) { busy.value = false; emit('busy', false) } } }
async function run(kinds: string[]) {
  if (busy.value || !kinds.length || !window.confirm(t('qqbot.simple.probeConfirm', { names: kinds.map(probeLabel).join('、') }))) return
  busy.value = true; emit('busy', true); emit('ready', false); error.value = ''
  try { for (const kind of [...kinds]) { if (!alive) break; running.value = kind; const result = await qqbotAPI.setupProbe(kind); await refresh(); if (result.status !== 'ready') break } }
  catch (e) { if (alive) error.value = (e as Error).message }
  finally { if (alive) { running.value = ''; busy.value = false; emit('busy', false) } }
}
onMounted(load)
onBeforeUnmount(() => { alive = false })
defineExpose({ reload: load })
</script>
