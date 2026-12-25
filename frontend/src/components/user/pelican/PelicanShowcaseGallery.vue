<template>
  <section v-if="groups.length > 1 || $slots.tools" class="flex min-w-0 flex-wrap items-center justify-between gap-3">
    <div v-if="groups.length > 1" role="group" :aria-label="t('pelicanShowcase.title')" class="flex min-w-0 flex-wrap gap-2">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        class="chip max-w-full"
        :aria-pressed="activeGroup === tab.key"
        :data-on="activeGroup === tab.key"
        :data-testid="`showcase-tab-${tab.key}`"
        @click="activeGroup = tab.key"
      >
        <span class="min-w-0 truncate">{{ tab.label }}</span><span v-if="tab.count !== undefined" class="tabular-nums opacity-70">{{ tab.count }}</span>
      </button>
    </div>
    <div v-if="$slots.tools" class="ml-auto flex flex-wrap items-center gap-2 text-xs text-ink-muted">
      <slot name="tools" />
    </div>
  </section>

  <slot name="state" />

  <!-- One section per showcased group -->
  <section
    v-for="group in shownGroups"
    :key="group.id"
    class="space-y-4"
    :data-testid="`showcase-group-${group.id}`"
  >
    <header class="flex min-w-0 items-center gap-3">
      <BrandShape v-bind="markFor(group.platform)" :size="44">
        <PlatformIcon :platform="group.platform as GroupPlatform" size="md" />
      </BrandShape>
      <div class="min-w-0">
        <AppHeading variant="section" as="h2" class="truncate text-ink" :title="group.name">{{ group.name }}</AppHeading>
        <p class="text-xs text-ink-muted">
          {{ platformLabel(group.platform) }}
          · {{ t('pelicanShowcase.itemCount', { count: group.count ?? group.items.length }) }}
          <template v-if="group.items.length">
            · {{ t('pelicanShowcase.latestAt', { time: formatRelativeTime(group.items[0].generated_at) }) }}
          </template>
        </p>
      </div>
      <button v-if="group.count && group.items.length < group.count" type="button"
        class="btn btn-ghost btn-sm ml-auto shrink-0"
        :disabled="loading || group.loading" :data-testid="'self-more-' + group.id" @click="emit('more', group)">
        {{ t(group.loading ? 'common.loading' : 'pelicanTests.self.moreWorks') }}
      </button>
    </header>

    <div
      v-if="!group.items.length"
      class="open-section py-10 text-center text-sm text-ink-muted"
    >
      {{ t('pelicanShowcase.groupEmpty') }}
    </div>
    <!-- Items arrive newest first, so the newest card is on the left and older ones continue to the right. -->
    <PelicanShowcaseRow v-else :label="t('pelicanShowcase.scrollLabel', { group: group.name })">
      <slot :group="group" />
    </PelicanShowcaseRow>
  </section>
</template>

<script setup lang="ts" generic="T extends PelicanShowcaseGroup & { count?: number; loading?: boolean }">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PelicanShowcaseGroup } from '@/api/pelicanShowcase'
import type { GroupPlatform } from '@/types'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import { markFor } from '@/brand/shapes'
import { formatRelativeTime } from '@/utils/format'
import { platformLabel } from '@/utils/platformColors'
import PelicanShowcaseRow from './PelicanShowcaseRow.vue'

const props = defineProps<{ groups: T[]; loading: boolean }>()
const emit = defineEmits<{ more: [group: T] }>()
const { t } = useI18n()
const activeGroup = ref<number | 'all'>('all')
const tabs = computed(() => [
  { key: 'all', label: t('pelicanShowcase.allGroups'), count: undefined } as const,
  ...props.groups.map(g => ({ key: g.id, label: g.name, count: g.count ?? g.items.length })),
])
const shownGroups = computed(() => props.groups.filter(g => activeGroup.value === 'all' || g.id === activeGroup.value))
watch(() => props.groups, groups => {
  if (!groups.some(g => g.id === activeGroup.value)) activeGroup.value = 'all'
})
</script>
