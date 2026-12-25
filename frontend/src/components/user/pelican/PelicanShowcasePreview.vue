<template>
  <div class="flex min-h-0 flex-1 flex-col gap-3" data-testid="showcase-preview">
    <div class="flex shrink-0 flex-wrap items-center gap-2 text-xs text-ink-muted">
      <span class="badge badge-info max-w-full"><span class="truncate" :title="groupName">{{ groupName }}</span></span>
      <span>{{ formatDateTimeToMinute(item.generated_at) }}</span>
      <span v-if="previewEffort" class="rounded-[14px] bg-surface-3 px-1.5 py-0.5">{{ previewEffort }}</span>
      <span class="tabular-nums">{{ pelicanDurationLabel(t, item.latency_ms) }}</span>
      <SegmentedControl v-model="previewMode" class="ml-auto" :label="t('pelicanShowcase.previewSizing')"
        :options="sizes" test-id-prefix="showcase-preview" />
    </div>
    <div class="min-h-0 flex-1 overflow-hidden rounded-[20px] bg-surface-2" data-testid="showcase-preview-stage">
      <PelicanArtworkPreview
        v-if="body?.status === 'ready'"
        :html="body.html"
        :mode="previewMode"
        :title="title"
      />
      <div v-else class="flex h-full items-center justify-center p-6 text-sm text-ink-muted">
        <span v-if="!body || body.status === 'loading'" class="motion-safe:animate-pulse" role="status" aria-busy="true">{{ t('pelicanShowcase.itemLoading') }}</span>
        <span v-else-if="body.status === 'invalid'">{{ t('pelicanShowcase.invalidHtml') }}</span>
        <span v-else class="text-[var(--ritel-danger)]">{{ t('pelicanShowcase.itemLoadError') }}</span>
      </div>
    </div>
    <p class="shrink-0 text-xs text-ink-muted">{{ t('pelicanShowcase.sandboxNote') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PelicanShowcaseItem } from '@/api/pelicanShowcase'
import { formatDateTimeToMinute } from '@/utils/format'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import PelicanArtworkPreview from './PelicanArtworkPreview.vue'
import { pelicanDurationLabel, pelicanEffortLabel, type PelicanBody } from './pelicanShowcaseFormat'

const props = defineProps<{ item: PelicanShowcaseItem; groupName: string; body?: PelicanBody; title: string }>()
const { t } = useI18n()
const previewMode = ref<'fit' | 'actual'>('fit')
const sizes = computed(() => [
  { value: 'fit', label: t('pelicanShowcase.fitArtwork') },
  { value: 'actual', label: t('pelicanShowcase.actualSize') },
] as const)
const previewEffort = computed(() => pelicanEffortLabel(t, props.item.reasoning_effort))
</script>
