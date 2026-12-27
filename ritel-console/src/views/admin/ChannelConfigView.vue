<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import AppLayout from '@/components/layout/AppLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import UpstreamChannelManager from '@/components/admin/operations/UpstreamChannelManager.vue'
import ChannelToolsDialog, { type ChannelTool } from '@/features/admin-channel-config/ChannelToolsDialog.vue'
import { objectQueryId } from './objectContext'
import { profitScopeFromQuery } from './channelConfigScope'

const AccountOpsView = defineAsyncComponent(() => import('./AccountOpsView.vue').then(module => module.default))
const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const manager = ref<InstanceType<typeof UpstreamChannelManager>>()
const tools = ['connections', 'pools', 'observations'] as const
const tool = ref<ChannelTool>()
const rules = ref<HTMLElement>()
const version = ref(0)
const channelId = computed(() => objectQueryId(route.query.channel_id))
const accountId = computed(() => objectQueryId(route.query.account_id))
const poolId = computed(() => objectQueryId(route.query.pool_id))
const profitLink = computed(() => ({ path: '/admin/profit-operations', query: { ...profitScopeFromQuery(route.query) } }))

function focusRules() {
  rules.value?.focus({ preventScroll: true })
  rules.value?.scrollIntoView?.({ block: 'start' })
}
async function scopeRules(id?: number) {
  if (channelId.value === id && !accountId.value) version.value++
  await router.replace({ query: id ? { panel: 'accounts', channel_id: String(id) } : {}, hash: route.hash })
  await nextTick()
  focusRules()
}
function closeTool() {
  tool.value = undefined
  if (poolId.value) void router.replace({ query: { ...route.query, pool_id: undefined }, hash: route.hash })
}
function refreshAfterChange() {
  if (tool.value === 'connections') void manager.value?.loadProviders()
  else { manager.value?.refresh(); version.value++ }
}
watch(() => auth.user?.id, () => { tool.value = undefined })
watch([poolId, () => route.query.panel, accountId, channelId], () => {
  if (poolId.value) tool.value = 'pools'
  else {
    tool.value = undefined
    if (route.query.panel === 'accounts') void nextTick(focusRules)
  }
}, { immediate: true })
</script>

<template>
  <AppLayout>
    <template #actions>
      <RouterLink class="btn btn-secondary" to="/admin/channels/pricing">{{ t('channelOps.pricing') }}</RouterLink>
      <button class="btn btn-primary" type="button" data-testid="new-upstream-channel" @click="manager?.create()">
        <Icon name="plus" size="sm" />{{ t('channelConfig.create') }}
      </button>
    </template>
    <div :key="auth.user?.id" class="open-page">
      <UpstreamChannelManager ref="manager" directory @selected="scopeRules($event.id)" @membership="version++"
        @deleted="channelId === $event && scopeRules()" @connections="tool = 'connections'" />
      <div class="flex flex-wrap items-center gap-2">
        <button v-for="name in tools" :key="name" class="btn btn-secondary" type="button" :data-testid="`channel-${name}`" @click="tool = name">
          {{ t(`channelConfig.${name}`) }}
        </button>
        <RouterLink class="btn btn-ghost" :to="profitLink" data-testid="channel-profit-link">{{ t('profitOps.title') }}</RouterLink>
      </div>
      <section ref="rules" class="min-w-0 scroll-mt-4 space-y-4" tabindex="-1" :aria-label="t('channelConfig.rules')">
        <button v-if="channelId || accountId" type="button" class="chip" data-on="true" data-testid="channel-scope" @click="scopeRules()">
          <span v-if="channelId">{{ t('channelConfig.channel') }} #{{ channelId }}</span>
          <span v-if="accountId">{{ t('profitOps.account') }} #{{ accountId }}</span>
          <span class="sr-only">{{ t('channelConfig.reset') }}</span><Icon name="x" size="xs" />
        </button>
        <AccountOpsView :key="`${channelId}:${accountId}:${version}`" embedded :account-id="accountId || 0" :channel-id="channelId || 0" />
      </section>
      <ChannelToolsDialog v-if="tool" :key="tool" :tool="tool" :user-id="auth.user?.id" @close="closeTool" @changed="refreshAfterChange" />
    </div>
  </AppLayout>
</template>
