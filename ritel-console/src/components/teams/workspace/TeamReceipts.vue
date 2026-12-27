<template>
  <ApiKeySecretDialog v-if="receipt?.kind === 'key' && !receipt.detached" show
    :api-key="receipt.key" :secret="receipt.key.key" hide-ccs-import :can-seal="false"
    @close="emit('dismiss')" @use="configure(receipt.key, true)" />
  <BaseDialog v-else-if="receipt" :show="true" :title="title" :description="description" :close-on-escape="!receipt.detached"
    @close="emit('dismiss')">
    <div class="space-y-4" :data-testid="receipt.detached ? `${prefix}-dialog` : 'created-invite-token-panel'">
      <div v-if="receipt.detached" class="flex flex-wrap items-center justify-between gap-2 rounded-[22px] bg-surface-2 px-5 py-3">
        <span class="min-w-0 break-words">{{ t(`${section}.detachedReceiptTeamLabel`) }}
          <strong :data-testid="`${prefix}-team`">{{ receipt.teamName }} (#{{ receipt.teamId }})</strong>
        </span>
        <UBadge v-if="receipt.kind === 'key'" :color="receipt.action === 'created' ? 'success' : 'warning'">
          {{ t(receipt.action === 'created' ? 'teams.keys.detachedReceiptCreatedBadge' : 'teams.keys.detachedReceiptRotatedBadge') }}
        </UBadge>
        <UBadge v-else color="info">{{ formatTeamRole(t, receipt.role, te) }}</UBadge>
      </div>
      <p v-else>{{ t('teams.invitations.createdOnceHint') }}</p>
      <p v-if="receipt.kind === 'invite' && receipt.type === 'direct'" role="status" data-testid="delivery-status">
        {{ t(`teams.invitations.${receipt.delivery}`) }}
      </p>
      <p v-if="receipt.kind === 'key'" class="break-words">
        {{ t('teams.keys.detachedReceiptKeyLabel') }} <strong data-testid="detached-secret-receipt-key-name">{{ receipt.key.name }}</strong>
      </p>
      <div v-for="field in fields" :key="field.name" class="space-y-2">
        <p v-if="field.label" class="input-label">{{ t(field.label) }}</p>
        <div class="flex items-center gap-3 rounded-[22px] bg-surface-2 p-4">
          <code class="min-w-0 flex-1 break-all text-sm" :data-testid="`${prefix}-${field.name}`">{{ field.value }}</code>
          <UButton variant="outline" icon="i-lucide-copy" class="shrink-0" :label="t('common.copy')"
            :aria-label="field.label ? `${t('common.copy')} ${t(field.label)}` : t('common.copy')"
            :data-testid="`${prefix}-${field.copy}`" @click="copyToClipboard(field.value, t(field.message))" />
        </div>
      </div>
    </div>
    <template #footer>
      <UButton v-if="receipt.detached" icon="i-lucide-arrow-up-right" :label="t(`${section}.detachedReceiptOpenTeam`)"
        :data-testid="`${prefix}-open-team`" @click="openTeam" />
      <UButton color="primary" icon="i-lucide-check" :label="t(`${section}.detachedReceiptDone`)"
        :data-testid="`${prefix}-done`" @click="emit('dismiss')" />
    </template>
  </BaseDialog>
  <UseKeyModal v-if="config" show :api-key="config.secret" :base-url="app.apiBaseUrl || app.cachedPublicSettings?.api_base_url || ''"
    :platform="config.platform" :allow-messages-dispatch="config.allowMessagesDispatch"
    :template-only="!config.secret" :one-time="!!config.secret" @close="config = null" />
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import type { Group, GroupPlatform } from '@/types'
import type { TeamAPIKey } from '@/types/teams'
import { useAppStore } from '@/stores/app'
import { useClipboard } from '@/composables/useClipboard'
import { teamInvitationPath } from '@/utils/embedded-url'
import { formatTeamRole } from '@/utils/teamFormat'
import BaseDialog from '@/components/common/BaseDialog.vue'
import UBadge from '../Badge.vue'
import UButton from '../Button.vue'
import type { Delivery } from './useTeamReceipts'

const ApiKeySecretDialog = defineAsyncComponent(() => import('../ApiKeySecretDialog.vue'))
const UseKeyModal = defineAsyncComponent(() => import('@/components/keys/UseKeyModal.vue'))
const props = defineProps<{ receipt?: Delivery; teamId: number; groups: Group[] }>()
const emit = defineEmits<{ dismiss: [] }>()
const app = useAppStore()
const router = useRouter()
const { t, te } = useI18n()
const { copyToClipboard } = useClipboard()
const section = computed(() => props.receipt?.kind === 'key' ? 'teams.keys' : 'teams.invitations')
const prefix = computed(() => props.receipt?.kind === 'key' ? 'detached-secret-receipt' : props.receipt?.detached ? 'detached-invite-receipt' : 'created-invite')
const title = computed(() => t(props.receipt?.detached ? `${section.value}.detachedReceiptTitle` : 'teams.invitations.createdTitle'))
const description = computed(() => {
  const r = props.receipt
  return r && (r.detached ? t(`${section.value}.detachedReceiptDescription`, { team: r.teamName, id: r.teamId })
    : t('teams.workspace.targetTeam', { name: r.teamName, id: r.teamId }))
})
const fields = computed(() => {
  const r = props.receipt
  if (!r) return []
  if (r.kind === 'key') return [{ name: 'value', label: '', value: r.key.key, copy: 'copy', message: 'common.copiedToClipboard' }]
  return [
    { name: 'url', label: 'teams.invitations.shareLinkLabel', value: window.location.origin + teamInvitationPath(r.token), copy: 'copy-link', message: 'teams.invitations.linkCopied' },
    { name: 'token', label: 'teams.invitations.tokenLabel', value: r.token, copy: 'copy-token', message: 'teams.invitations.tokenCopied' },
  ]
})
function openTeam() {
  const r = props.receipt
  if (r) void router.push({ path: `/teams/${r.teamId}`, query: { tab: r.kind === 'key' ? 'keys' : 'members' } })
}
const config = ref<{ secret: string; platform: GroupPlatform | null; allowMessagesDispatch?: boolean } | null>(null)
watch(() => props.teamId, () => { config.value = null })
function configure(row: TeamAPIKey, oneTime = false) {
  const group = row.group || props.groups.find(item => item.id === row.group_id)
  config.value = { secret: oneTime ? row.key : '', platform: group?.platform ?? null, allowMessagesDispatch: group?.allow_messages_dispatch }
  if (oneTime) emit('dismiss')
}
defineExpose({ template: (row: TeamAPIKey) => configure(row) })
</script>
