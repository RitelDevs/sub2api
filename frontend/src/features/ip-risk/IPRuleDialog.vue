<template>
  <BaseDialog :show="show" :title="editor ? tr(editingExisting ? (kind === 'whitelist' ? 'editWhitelistRule' : 'editRule') : 'addRule') : tr(kind === 'whitelist' ? 'manageWhitelist' : 'manageBlacklist')" width="wide" @close="emit('close')">
    <div class="space-y-4">
      <p class="text-sm text-ink-muted">{{ tr(kind === 'whitelist' ? 'whitelistDraftHint' : 'blacklistDraftHint') }}</p>
      <div v-if="!editor" ref="listView" class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-sm text-ink-muted">{{ tr('ruleCount', { count: rules.length }) }}</span>
          <button type="button" class="btn btn-primary btn-md" ref="addButton" data-testid="risk-add-rule" @click="openEditor(null)">{{ tr('newRule') }}</button>
        </div>
        <div v-if="rules.length" class="min-w-0">
          <table class="rule-table w-full text-left text-sm" :data-testid="`risk-${kind}-table`">
            <caption class="sr-only">{{ tr(kind) }}</caption>
            <thead class="bg-surface-2 text-ink-muted">
              <tr>
                <th scope="col" class="px-4 py-3 font-medium">{{ tr('network') }}</th>
                <th scope="col" class="px-4 py-3 font-medium">{{ tr('note') }}</th>
                <th scope="col" class="px-4 py-3 font-medium">{{ tr('ruleStatus') }}</th>
                <th scope="col" class="px-4 py-3 font-medium">{{ tr('expiresAt') }}</th>
                <th scope="col" class="px-4 py-3 text-right font-medium">{{ tr('ruleActions') }}</th>
              </tr>
            </thead>
            <tbody >
              <tr v-for="(rule, index) in rules" :key="rule.key" :data-testid="`risk-rule-row-${index}`">
                <td class="px-4 py-3"><code class="break-all">{{ rule.network }}</code></td>
                <td class="max-w-64 break-words px-4 py-3">{{ rule.note || '—' }}</td>
                <td class="whitespace-nowrap px-4 py-3">
                  <span class="rounded-full px-2 py-1 text-xs" :class="rule.expires_at && rule.expires_at <= now ? 'bg-[var(--ritel-gold-container)] text-[var(--ritel-orange-deep)]' : rule.enabled ? 'bg-[var(--ritel-leaf-container)] text-[var(--ritel-leaf-deep)]' : 'bg-surface-2 text-ink-muted'">{{ tr(rule.expires_at && rule.expires_at <= now ? 'ruleExpired' : rule.enabled ? 'protectionEnabled' : 'protectionDisabled') }}</span>
                </td>
                <td class="whitespace-nowrap px-4 py-3 text-ink-muted">{{ rule.expires_at ? formatDisplayTimestamp(rule.expires_at * 1000) : tr('permanent') }}</td>
                <td class="px-4 py-3">
                  <div class="flex justify-end gap-3 whitespace-nowrap">
                    <button type="button" class="btn btn-ghost btn-md" :aria-label="`${tr('edit')} ${rule.network}`" :data-testid="`risk-rule-edit-${index}`" :data-rule-key="rule.key" @click="openEditor(rule)">{{ tr('edit') }}</button>
                    <button type="button" class="btn btn-ghost btn-md text-[var(--ritel-orange-deep)]" :aria-label="`${tr('remove')} ${rule.network}`" :data-testid="`risk-rule-remove-${index}`" @click="rules.splice(index, 1)">{{ tr('remove') }}</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="rounded-[18px] bg-surface-2 p-6 text-center text-sm text-ink-muted">{{ tr(kind === 'whitelist' ? 'noWhitelistRules' : 'noRules') }}</p>
      </div>
      <form v-if="editor" id="ip-risk-rule-form" class="grid gap-4 sm:grid-cols-2" data-testid="risk-rule-form" @submit.prevent="saveRule">
        <p class="text-sm text-ink-muted sm:col-span-2">{{ tr('managedRuleEditorHint') }}</p>
        <label class="text-sm">{{ tr('network') }}<input ref="networkInput" v-model.trim="editor.network" class="input mt-1 w-full font-mono" placeholder="198.51.100.0/24" data-testid="risk-rule-network" required /></label>
        <label class="text-sm">{{ tr('note') }}<input v-model="editor.note" class="input mt-1 w-full" maxlength="256" data-testid="risk-rule-note" /></label>
        <label class="text-sm">{{ tr('expires') }}<input v-model="editor.expiration" type="datetime-local" class="input mt-1 w-full" data-testid="risk-rule-expiry" /></label>
        <label class="flex min-h-11 items-center gap-2 text-sm"><input v-model="editor.enabled" type="checkbox" data-testid="risk-rule-enabled" />{{ tr('ruleEnabled') }}</label>
      </form>
    </div>
    <template #footer>
      <template v-if="editor">
        <button type="button" class="btn btn-secondary" data-testid="risk-rule-cancel" @click="closeEditor">{{ tr('cancel') }}</button>
        <button type="submit" form="ip-risk-rule-form" class="btn btn-primary" data-testid="risk-rule-save">{{ tr('saveRule') }}</button>
      </template>
      <template v-else>
        <button type="button" class="btn btn-secondary" :data-testid="`risk-${kind}-cancel`" @click="emit('close')">{{ tr('cancel') }}</button>
        <button type="button" class="btn btn-primary" :data-testid="`risk-${kind}-apply`" @click="apply">{{ tr('applyBlacklist') }}</button>
      </template>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { formatTimestamp as formatDisplayTimestamp } from "@/utils/consoleDisplay"

import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import type { IPBlockRule } from './api'

const props = defineProps<{ show: boolean; entries: IPBlockRule[]; kind: 'whitelist' | 'blacklist'; initialNetwork?: string }>()
const emit = defineEmits<{ close: []; apply: [rules: IPBlockRule[]] }>()
const { t } = useI18n()
const tr = (key: string, values: Record<string, number> = {}) => t(`admin.settings.ipRisk.${key}`, values)
type RuleRow = IPBlockRule & { key: number }
type RuleDraft = RuleRow & { expiration: string; originalExpiration: string }
const rules = ref<RuleRow[]>([])
const editor = ref<RuleDraft | null>(null)
const editingExisting = ref(false)
const networkInput = ref<HTMLInputElement | null>(null)
let nextKey = 0
const now = ref(Math.floor(Date.now() / 1000))
const listView = ref<HTMLDivElement | null>(null)
const addButton = ref<HTMLButtonElement | null>(null)
let editorReturnKey: number | null = null

function localDate(seconds: number) {
  if (!seconds) return ''
  const value = new Date(seconds * 1000)
  return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
watch(() => props.show, show => {
  editor.value = null
  editorReturnKey = null
  if (show) {
    now.value = Math.floor(Date.now() / 1000)
    rules.value = props.entries.map(rule => ({ ...rule, key: nextKey++ }))
    const initialNetwork = props.initialNetwork
    if (initialNetwork) {
      const existing = rules.value.find(rule => rule.network === initialNetwork || rule.network === `${initialNetwork}/${initialNetwork.includes(':') ? 128 : 32}`)
      void openEditor(existing ?? null, initialNetwork)
    }
  }
}, { immediate: true })

async function openEditor(rule: RuleRow | null, network = '') {
  editorReturnKey = rule?.key ?? null
  editingExisting.value = rule !== null
  const value = rule ?? { key: nextKey++, network, note: '', enabled: true, expires_at: 0 }
  const expiration = localDate(value.expires_at)
  editor.value = { ...value, expiration, originalExpiration: expiration }
  await nextTick()
  networkInput.value?.focus()
}
async function closeEditor() {
  editor.value = null
  await nextTick()
  const button = editorReturnKey === null ? addButton.value : listView.value?.querySelector<HTMLButtonElement>(`[data-rule-key="${editorReturnKey}"]`)
  button?.focus()
}
function saveRule() {
  const rule = editor.value
  if (!rule || !rule.network.trim()) return
  const updated: RuleRow = {
    key: rule.key, network: rule.network.trim(), note: rule.note, enabled: rule.enabled,
    expires_at: rule.expiration === rule.originalExpiration ? rule.expires_at : rule.expiration ? Math.floor(new Date(rule.expiration).getTime() / 1000) : 0
  }
  const index = rules.value.findIndex(item => item.key === rule.key)
  if (index === -1) rules.value.push(updated)
  else rules.value[index] = updated
  void closeEditor()
}
function apply() {
  emit('apply', rules.value.map(rule => ({
    network: rule.network, note: rule.note, enabled: rule.enabled, expires_at: rule.expires_at
  })))
}
</script>

<style scoped>
@media (max-width: 767px) {
  .rule-table, .rule-table tbody { display: grid; gap: 4px; }
  .rule-table thead { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
  .rule-table tr { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 16px; background: var(--ritel-surface-2); border-radius: 18px; }
  .rule-table td { min-width: 0; padding: 0; white-space: normal; overflow-wrap: anywhere; }
  .rule-table td:is(:first-child, :nth-child(2), :last-child) { flex-basis: 100%; max-width: none; }
}
</style>
