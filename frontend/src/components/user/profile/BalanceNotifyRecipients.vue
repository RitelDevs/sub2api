<script setup lang="ts">
import { computed, onScopeDispose, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { removeNotifyEmail, toggleNotifyEmail } from '@/api/user'
import AuthField from '@/components/auth/AuthField.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { useConfirmation } from '@/composables/useConfirmation'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import type { NotifyEmailEntry } from '@/types'
import { extractApiErrorMessage } from '@/utils/apiError'
import BalanceNotifyEmailVerification from './BalanceNotifyEmailVerification.vue'

const props = defineProps<{ owner: number; entries: NotifyEmailEntry[]; primaryEmail: string }>()
const { t } = useI18n()
const auth = useAuthStore()
const app = useAppStore()
const id = useId()
const maxRecipients = 3
const email = ref(props.entries.length ? '' : props.primaryEmail)
const pending = ref<string[]>([])
const busy = ref(false)
const refreshFailed = ref(false)
const count = computed(() => props.entries.length + pending.value.length)
const confirmation = useConfirmation(() => ({
  active: auth.user?.id === props.owner,
  identity: props.entries.map(entry => entry.email)
}))
let disposed = false
let refreshId = 0
onScopeDispose(() => { disposed = true })
const current = () => !disposed && auth.user?.id === props.owner

const savedAddresses = computed(() => new Set(props.entries.map(entry => entry.email.toLowerCase())))
const duplicate = computed(() => {
  const address = email.value.trim().toLowerCase()
  return savedAddresses.value.has(address) || pending.value.some(item => item.toLowerCase() === address)
})
watch(savedAddresses, saved => {
  pending.value = pending.value.filter(address => !saved.has(address.toLowerCase()))
})
function add() {
  const address = email.value.trim()
  if (!address || duplicate.value || count.value >= maxRecipients) return
  pending.value.push(address)
  email.value = ''
}
function discard(address: string) {
  pending.value = pending.value.filter(item => item !== address)
}
async function refresh() {
  if (!current()) return
  const request = ++refreshId
  try {
    await auth.refreshUserIfCurrent(props.owner)
    if (current() && request === refreshId) refreshFailed.value = false
  } catch {
    if (current() && request === refreshId) refreshFailed.value = true
  }
}
function verified(address: string) {
  discard(address)
  void refresh()
}
async function update(entry: NotifyEmailEntry, remove = false) {
  if (busy.value || !current()) return
  if (remove && !await confirmation.request({
    title: t('common.remove'), message: entry.email, confirmText: t('common.remove'), danger: true
  })) return
  busy.value = true
  try {
    if (remove) await removeNotifyEmail(entry.email)
    else await toggleNotifyEmail(entry.email, !entry.disabled)
    await refresh()
  } catch (error) {
    if (current()) app.showError(extractApiErrorMessage(error, t('common.error')))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <details data-testid="balance-notify-recipients" class="card card-body min-w-0">
    <summary class="gap-3 font-semibold">
      <span class="flex-1">{{ t('consoleInline.lowBalanceAlert_f322aa') }} · {{ t('common.email') }}</span>
      <span class="tabular-nums text-ink-muted">{{ count }} / {{ maxRecipients }}</span>
    </summary>
    <div class="mt-4 grid min-w-0 grid-cols-1 gap-4">
      <div v-if="refreshFailed" class="flex flex-wrap items-center gap-2" role="alert">
        <span class="input-error-text">{{ t('consoleUi.refreshFailed') }}</span>
        <button type="button" class="btn btn-secondary" @click="refresh">{{ t('common.retry') }}</button>
      </div>
      <ul v-if="count" class="segmented">
        <li v-for="entry in entries" :key="entry.email" class="grid min-w-0 gap-2 p-4 [overflow-wrap:anywhere]">
          <div class="flex flex-wrap items-center gap-2">
            <SwitchField class="min-w-0 flex-1" :label="entry.email" :model-value="!entry.disabled" :disabled="busy" @update:model-value="update(entry)" />
            <button type="button" class="btn btn-danger btn-sm" :disabled="busy" :aria-label="`${t('common.remove')} ${entry.email}`" @click="update(entry, true)">{{ t('common.remove') }}</button>
          </div>
          <BalanceNotifyEmailVerification v-if="!entry.verified" :email="entry.email" saved @verified="verified" />
        </li>
        <li v-for="address in pending" :key="address" data-testid="pending-recipient" class="grid min-w-0 gap-2 p-4 [overflow-wrap:anywhere]">
          <strong>{{ address }}</strong>
          <BalanceNotifyEmailVerification :email="address" @verified="verified" @discard="discard(address)" />
        </li>
      </ul>
      <form v-if="count < maxRecipients" class="grid min-w-0 gap-2 sm:flex sm:items-end" @submit.prevent="add">
        <AuthField :id="id" v-model.trim="email" type="email" autocomplete="email" required :label="t('auth.emailLabel')" class="min-w-0 flex-1" />
        <button type="submit" class="btn btn-tonal" :disabled="!email.trim() || duplicate">{{ t('common.add') }}</button>
      </form>
    </div>
    <ConfirmationPrompt :confirmation="confirmation" />
  </details>
</template>
