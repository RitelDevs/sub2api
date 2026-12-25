<template>
  <PelicanShowcaseCard
    :id="`self-work-${work.id}`" :data-testid="`self-work-${work.id}`"
    :item="work" :group-name="work.group_name" :body="body" :repeatable="repeatable"
    @visible="emit('visible')" @open="emit('open')" @repeat="emit('repeat')"
  >
    <template v-if="!previewable" #placeholder>
      <div class="flex h-full flex-col items-center justify-center gap-2 p-3 text-center text-sm">
        <template v-if="details?.status === 'running'">
          <LoadingSpinner size="sm" aria-hidden="true" />
          <strong role="status">{{ t('pelicanTests.self.running') }}</strong>
          <span class="text-xs text-ink-muted">{{ t('pelicanTests.self.background') }}</span>
        </template>
        <template v-else-if="details?.status === 'failed'">
          <StatusBadge status="error" :label="t('pelicanTests.self.failed')" />
          <span v-if="details.error" class="text-xs text-ink-muted">{{ t(`pelicanTests.self.failures.${details.error}`) }}</span>
        </template>
        <strong v-else>{{ t('pelicanTests.self.privateWork') }}</strong>
      </div>
    </template>
    <p v-if="question" class="truncate text-sm font-medium text-ink" :title="question">{{ question }}</p>
    <p v-if="admin" class="truncate text-sm text-ink-muted" :title="work.group_name">{{ work.group_name }}</p>
    <div v-if="details" class="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums text-ink-muted">
      <StatusBadge v-if="details.status === 'success' && (!admin || details.removed)" :status="visibility"
        :tone="details.removed ? 'warning' : details.personal ? 'neutral' : 'primary'" :label="t(`pelicanTests.self.${visibility}`)" />
      <span>#{{ work.id }}<template v-if="admin && details.user_id"> · UID {{ details.user_id }}</template></span>
      <span v-if="details.cost != null">{{ t('pelicanTests.self.cost') }} ${{ details.cost.toFixed(6) }}</span>
      <span v-else>{{ t(details.status === 'running' ? 'pelicanTests.self.pending' : 'pelicanTests.self.unsettled') }}</span>
      <span v-if="admin && details.request_id" class="w-full select-all break-all font-mono">{{ details.request_id }}</span>
    </div>
    <template v-if="canCompare || canRemove" #actions>
      <button v-if="canCompare" type="button" class="btn btn-ghost btn-sm flex-1" data-testid="self-compare" @click="emit('compare')">
        {{ t('pelicanTests.self.compare') }}
      </button>
      <button v-if="canRemove" type="button" class="btn btn-danger btn-sm flex-1" data-testid="self-remove" @click="emit('remove')">
        {{ t('pelicanShowcase.remove') }}
      </button>
    </template>
  </PelicanShowcaseCard>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SelfWork } from '@/api/pelicanSelf'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import PelicanShowcaseCard from './PelicanShowcaseCard.vue'
import { canPreviewSelfWork, type PelicanBody } from './pelicanShowcaseFormat'

const props = defineProps<{ work: SelfWork; body?: PelicanBody; admin?: boolean }>()
const emit = defineEmits<{ visible: []; open: []; repeat: []; compare: []; remove: [] }>()
const { t } = useI18n()
const details = computed(() => props.work.private)
const previewable = computed(() => canPreviewSelfWork(props.work, !!props.admin))
const repeatable = computed(() => !props.admin && previewable.value && !details.value?.removed)
const canCompare = computed(() => (repeatable.value || (props.admin && previewable.value)) && !!details.value?.source_id)
const canRemove = computed(() => props.admin && previewable.value && !details.value?.removed)
const visibility = computed(() => details.value?.removed ? 'removed' : details.value?.personal ? 'onlyMe' : 'published')
const question = computed(() => {
  if (props.admin && details.value?.personal) return ''
  return props.work.question === '—' ? t('pelicanTests.self.custom') : props.work.question
})
</script>
