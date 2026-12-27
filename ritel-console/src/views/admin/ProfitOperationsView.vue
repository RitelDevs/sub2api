<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import ConsoleTabs from '@/components/common/ConsoleTabs.vue'
import ProfitAnalytics from '@/components/admin/operations/ProfitAnalytics.vue'
import ProfitRecharge from '@/components/admin/operations/ProfitRecharge.vue'
import { useAuthStore } from '@/stores/auth'
import { profitScopeFromQuery } from './channelConfigScope'

const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const basis = computed(() => route.query.basis === 'cash' ? 'cash' : 'usage')
const scope = computed(() => profitScopeFromQuery(route.query))
const visited = ref(new Set<string>())
watch([basis, () => auth.user?.id], ([key, id], previous) => {
  if (id !== previous?.[1]) visited.value.clear()
  visited.value.add(key)
}, { immediate: true })
function select(key: string) {
  void router.replace({ query: { ...route.query, basis: key }, hash: route.hash })
}
</script>

<template>
  <AppLayout>
    <div :key="auth.user?.id" class="open-page">
      <ConsoleTabs id="profit" :model-value="basis" :label="t('profitOps.title')" :items="[
        { key: 'usage', label: t('profitOps.usageTab') }, { key: 'cash', label: t('profitOps.cashTab') }
      ]" @update:model-value="select" />
      <section v-show="basis === 'usage'" id="profit-panel-usage" role="tabpanel" aria-labelledby="profit-tab-usage">
        <ProfitAnalytics v-if="visited.has('usage')" embedded dashboard :scope="scope" />
      </section>
      <section v-show="basis === 'cash'" id="profit-panel-cash" role="tabpanel" aria-labelledby="profit-tab-cash">
        <ProfitRecharge v-if="visited.has('cash')" :active="basis === 'cash'" />
      </section>
    </div>
  </AppLayout>
</template>
