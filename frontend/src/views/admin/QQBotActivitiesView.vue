<template>
  <AppLayout>
    <template #actions><RouterLink v-if="!['templates', 'rewards', 'growth', 'rankings', 'preview'].includes(activeTab.key)" class="btn btn-secondary" :to="{ path: '/admin/qqbot/records', query: { tab: activeTab.key } }">{{ t('qqbot.recordsTitle') }}</RouterLink></template>
    <QQCommunityNav />
    <div class="open-page">
      <ConsoleTabs id="qqbot" :items="tabs.map(tab => ({ key: tab.key, label: t(tab.label) }))" :label="t('qqbot.activitiesTitle')"
        :model-value="activeTab.key" @update:model-value="selectTab" />
      <div
        :id="`qqbot-panel-${activeTab.key}`"
        role="tabpanel"
        :aria-labelledby="`qqbot-tab-${activeTab.key}`"
      >
        <KeepAlive :key="activityRevision">
          <component :is="activeTab.component" :key="activeTab.key" :before-apply="beforeApply" @applied="activityRevision++" />
        </KeepAlive>
      </div>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import ConsoleTabs from '@/components/common/ConsoleTabs.vue'
import QQCommunityNav from '@/components/admin/qqbot/QQCommunityNav.vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import QQBotActivityTemplates from '@/components/admin/qqbot/QQBotActivityTemplates.vue'
import { hasQQDrafts } from '@/components/admin/qqbot/useQQDraft'
import QQBotCheckinSettings from '@/components/admin/qqbot/QQBotCheckinSettings.vue'
import QQBotGrowthSettings from '@/components/admin/qqbot/QQBotGrowthSettings.vue'
import QQBotLotterySettings from '@/components/admin/qqbot/QQBotLotterySettings.vue'
import QQBotInviteSettings from '@/components/admin/qqbot/QQBotInviteSettings.vue'
import QQBotRankingSettings from '@/components/admin/qqbot/QQBotRankingSettings.vue'
import QQActivityPreview from '@/components/admin/qqbot/QQActivityPreview.vue'
import QQBotRewardCodes from '@/components/admin/qqbot/QQBotRewardCodes.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
onMounted(() => { if (route.query.tab === 'transfer') void router.replace({ path: '/admin/qqbot/bindings', query: { tab: 'transfer' } }) })
const activityRevision = ref(0)
function beforeApply() { return !hasQQDrafts(router) || window.confirm(t('qqbot.simple.discardActivities')) }
const tabs = [
  { key: 'checkin', label: 'qqbot.checkinTitle', component: QQBotCheckinSettings },
  { key: 'growth', label: 'qqbot.growth.tab', component: QQBotGrowthSettings },
  { key: 'rankings', label: 'qqbot.rankings.tab', component: QQBotRankingSettings },
  { key: 'lottery', label: 'qqbot.lotteryTitle', component: QQBotLotterySettings },
  { key: 'invite', label: 'qqbot.inviteTitle', component: QQBotInviteSettings },
  { key: 'preview', label: 'qqbot.workspace.preview', component: QQActivityPreview },
  { key: 'templates', label: 'qqbot.simple.templates', component: QQBotActivityTemplates },
  { key: 'rewards', label: 'qqbot.redemption.title', component: QQBotRewardCodes }
] as const
const activeTab = computed(() => tabs.find(tab => tab.key === (route.query.tab === 'redemption' ? 'rewards' : route.query.tab)) ?? tabs[0])

async function selectTab(tab: string) {
  if (activeTab.value.key !== tab) {
    await router.push({ query: { ...route.query, tab } })
  }
}
</script>
