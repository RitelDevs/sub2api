<template>
  <AppLayout>
    <template #actions>
      <RouterLink class="btn btn-secondary" to="/admin/channels/pricing">{{ t('channelOps.pricing') }}</RouterLink>
    </template>
    <div class="open-page">
      <div class="flex flex-wrap items-center gap-2">
        <SegmentedControl v-model="view" test-id-prefix="channel-view" :label="t('channelConfig.channels')" :options="[{ value: 'profit', label: t('profitOps.title') }, { value: 'channels', label: t('channelConfig.channels') }]" />
        <button v-if="scope.channel_id || scope.account_id" type="button" class="chip" data-on="true" data-testid="channel-scope" :aria-label="t('profitOps.overview')" @click="selectChannel(0)">
          {{ scope.account_id ? `${t('profitOps.account')} #${scope.account_id}` : `${t('profitOps.entityScope')} #${scope.channel_id}` }}<Icon name="x" size="xs" />
        </button>
      </div>
      <p v-if="stale" role="status" class="card card-tone-orange p-4 text-sm">{{ t('channelConfig.stale') }}</p>
      <UpstreamPools :user-id="auth.user?.id" @changed="changed" />
      <div data-testid="channel-config-panels">
        <section v-show="view === 'profit'" aria-labelledby="profit-heading" data-testid="config-panel-profit" class="min-w-0">
          <ProfitAnalytics embedded :active="view === 'profit'" heading-id="profit-heading" :scope="scope" @scope="acceptScope" @refreshed="stale = false" />
        </section>
        <section v-show="view === 'channels'" aria-labelledby="channel-heading" class="grid min-w-0 gap-[var(--ritel-gap)]" data-testid="config-panel-channels">
          <h2 id="channel-heading" class="sr-only">{{ t('channelConfig.channels') }}</h2>
          <AccountOpsView embedded :active="view === 'channels'" :channel-id="scope.channel_id" :account-id="scope.account_id" />
          <details data-testid="channel-directory" class="min-w-0" @toggle="directoryOpen = ($event.target as HTMLDetailsElement).open">
            <summary class="card p-6 font-semibold">{{ t('channelConfig.directory') }}</summary>
            <div v-if="directoryOpen" class="mt-4 space-y-4">
              <p class="text-sm text-ink-muted">{{ t('channelConfig.identityHelp') }}</p>
              <UpstreamChannelManager expanded @changed="changed" @selected="selectChannel($event.id)" />
            </div>
          </details>
          <details data-testid="channel-connections" class="card p-6" @toggle="walletOpen = ($event.target as HTMLDetailsElement).open">
            <summary class="font-semibold">{{ t('channelConfig.connections') }}</summary>
            <div v-if="walletOpen && auth.user" :key="auth.user.id" class="mt-4 space-y-5">
              <MatureProvidersPanel passive @changed="providersChanged" />
              <ProfitProviders ref="profitProviders" @changed="changed" />
            </div>
          </details>
          <details class="min-w-0" @toggle="analyticsOpen = ($event.target as HTMLDetailsElement).open">
            <summary class="card p-6 font-semibold">{{ t('channelConfig.observations') }}</summary>
            <UpstreamAnalytics v-if="analyticsOpen" embedded class="mt-4" />
          </details>
        </section>
      </div>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { defineAsyncComponent, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import AppLayout from '@/components/layout/AppLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import type { OperationsQuery } from '@/api/admin/profitOperations'
import { profitScopeFromQuery } from './channelConfigScope'

const UpstreamPools = defineAsyncComponent(() => import('@/components/admin/operations/UpstreamPools.vue').then(module => module.default))
const UpstreamChannelManager = defineAsyncComponent(() => import('@/components/admin/operations/UpstreamChannelManager.vue').then(module => module.default))
const ProfitProviders = defineAsyncComponent(() => import('@/components/admin/operations/ProfitProviders.vue').then(module => module.default))
const MatureProvidersPanel = defineAsyncComponent(() => import('@/components/admin/operations/MatureProvidersPanel.vue').then(module => module.default))
const UpstreamAnalytics = defineAsyncComponent(() => import('@/components/admin/operations/UpstreamAnalytics.vue').then(module => module.default))
const ProfitAnalytics = defineAsyncComponent(() => import('@/components/admin/operations/ProfitAnalytics.vue').then(module => module.default))
const AccountOpsView = defineAsyncComponent(() => import('./AccountOpsView.vue').then(module => module.default))

const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const directoryOpen = ref(false)
const walletOpen = ref(false)
const analyticsOpen = ref(false)
const stale = ref(false)
const profitProviders = ref<InstanceType<typeof ProfitProviders> | null>(null)

// 旧链接里的 panel=accounts 和 panel=channels 都指渠道管理。
const panelView = (panel: unknown) => panel === 'channels' || panel === 'accounts' ? 'channels' : 'profit'
const view = ref<'profit' | 'channels'>(panelView(route.query.panel))
const scope = ref<Partial<OperationsQuery>>(profitScopeFromQuery(route.query))
watch(() => route.query.panel, panel => { view.value = panelView(panel) })
watch(() => route.query, query => {
  const next = profitScopeFromQuery(query)
  if (JSON.stringify(next) !== JSON.stringify(scope.value)) scope.value = next
})
function selectChannel(id: number) {
  if (!Number.isSafeInteger(id) || id < 0) return
  acceptScope({ ...scope.value, channel_id: id, upstream: '', account_id: 0, dimension: id ? 'account' : 'upstream', page: 1 })
}
function acceptScope(value: Partial<OperationsQuery>) {
  if (JSON.stringify(scope.value) !== JSON.stringify(value)) scope.value = { ...value }
  const query = Object.fromEntries(Object.entries(value).map(([key, v]) => [key, String(v)]))
  void router.replace({ query: { ...route.query, ...query }, hash: route.hash })
}
function changed() { stale.value = true }
function providersChanged() {
  changed()
  void profitProviders.value?.refresh()
}
</script>
