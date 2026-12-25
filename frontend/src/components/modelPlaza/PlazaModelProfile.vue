<template>
  <div v-if="profile && (profile.description || profile.tags?.length || profile.status === 'preview' || (!compact && profile.endpoints?.length))"
    class="grid min-w-0 gap-2 text-sm [overflow-wrap:anywhere]" :aria-label="t('modelPlaza.catalog.modelDescription')" role="group"
  >
    <p v-if="profile.description" :class="compact ? 'line-clamp-2 text-ink-muted' : 'whitespace-pre-wrap'">{{ profile.description }}</p>
    <div v-if="profile.status === 'preview' || profile.tags?.length" class="flex min-w-0 flex-wrap items-center gap-1.5">
      <StatusBadge v-if="profile.status === 'preview'" status="preview" tone="warning" :label="t('modelPlaza.catalog.previewStatus')" />
      <span v-for="tag in tags" :key="tag" class="badge badge-gray max-w-full" :title="tag">
        <span :class="compact ? 'truncate' : 'whitespace-normal'">{{ tag }}</span>
      </span>
      <span v-if="profile.tags && profile.tags.length > tags.length" class="text-ink-muted">+{{ profile.tags.length - tags.length }}</span>
    </div>
    <div v-if="!compact && profile.endpoints?.length" class="flex min-w-0 flex-wrap items-center gap-2">
      <span class="text-ink-muted">{{ t('modelPlaza.catalog.supportedEndpoints') }}</span>
      <code v-for="endpoint in profile.endpoints" :key="endpoint" class="min-w-0 rounded-xl bg-surface-2 px-3 py-1">{{ endpoint }}</code>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PlazaModel } from '@/api/modelPlaza'
import StatusBadge from '@/components/common/StatusBadge.vue'

const props = defineProps<{ profile?: PlazaModel['profile']; compact?: boolean }>()
const { t } = useI18n()
const tags = computed(() => {
  const all = props.profile?.tags ?? []
  return props.compact ? all.slice(0, 3) : all
})
</script>
