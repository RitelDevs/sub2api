<template>
  <AppLayout>
    <template #actions>
      <RefreshButton :spinning="loading" :disabled="loading" @click="loadChannels" />
    </template>
    <div class="open-page">
      <SearchInput v-model="searchQuery" class="sm:max-w-md" :label="t('availableChannels.searchPlaceholder')" :placeholder="t('availableChannels.searchPlaceholder')" />
      <EmptyState v-if="failed" icon="exclamationTriangle" :title="failed">
        <template #action><button type="button" class="btn btn-secondary" @click="loadChannels">{{ t('common.retry') }}</button></template>
      </EmptyState>
      <AvailableChannelsList v-else :rows="filteredChannels" :loading="loading" :user-group-rates="userGroupRates" />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import AvailableChannelsList from '@/components/channels/AvailableChannelsList.vue'
import userChannelsAPI, { type UserAvailableChannel } from '@/api/channels'
import userGroupsAPI from '@/api/groups'
import { extractApiErrorMessage } from '@/utils/apiError'

const { t } = useI18n()

const channels = ref<UserAvailableChannel[]>([])
const userGroupRates = ref<Record<number, number>>({})
const loading = ref(false)
const failed = ref('')
const searchQuery = ref('')

/**
 * 搜索过滤：
 * - 命中渠道名/描述 → 整个渠道（所有 platforms）都保留
 * - 否则按 platform/group/model 维度在 sections 里过滤，保留有匹配的 section
 * - 所有 sections 都不匹配时，渠道本身被过滤掉
 */
const filteredChannels = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return channels.value
  return channels.value
    .map((ch) => {
      const nameHit = ch.name.toLowerCase().includes(q)
      const descHit = (ch.description || '').toLowerCase().includes(q)
      if (nameHit || descHit) return ch
      const matchingSections = ch.platforms.filter(
        (p) =>
          p.platform.toLowerCase().includes(q) ||
          p.groups.some((g) => g.name.toLowerCase().includes(q)) ||
          p.supported_models.some((m) => m.name.toLowerCase().includes(q)),
      )
      if (matchingSections.length === 0) return null
      return { ...ch, platforms: matchingSections }
    })
    .filter((ch): ch is UserAvailableChannel => ch !== null)
})

async function loadChannels() {
  loading.value = true
  failed.value = ''
  try {
    // 渠道列表和用户专属倍率并发拉取。专属倍率失败不阻塞渠道展示——
    // 失败时只是无法渲染专属倍率角标，降级为仅显示默认倍率。
    const [list, rates] = await Promise.all([
      userChannelsAPI.getAvailable(),
      userGroupsAPI.getUserGroupRates().catch((err: unknown) => {
        console.error('Failed to load user group rates:', err)
        return {} as Record<number, number>
      }),
    ])
    channels.value = Array.isArray(list) ? list : []
    userGroupRates.value = rates
  } catch (err: unknown) {
    failed.value = extractApiErrorMessage(err, t('common.error'))
  } finally {
    loading.value = false
  }
}

onMounted(loadChannels)
</script>
