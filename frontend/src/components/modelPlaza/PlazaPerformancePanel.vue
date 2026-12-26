<template>
  <div class="grid min-w-0 grid-cols-1 gap-4" data-plaza-panel>
    <div class="flex flex-wrap items-center gap-3">
      <div class="button-group">
        <button v-for="scope in ['group', 'model'] as const" :key="scope" type="button" :aria-pressed="scope === selected" :data-scope="scope" @click="selected = scope">{{ t('modelPlaza.performance.' + scope) }}</button>
      </div>
      <span class="ml-auto text-ink-muted">{{ t('modelPlaza.performance.window') }}</span>
      <RefreshButton :label="t('modelPlaza.performance.refresh')" :spinning="loading" :disabled="loading" @click="refresh++" />
    </div>
    <div v-if="loading" role="status" class="skeleton h-56"><span class="sr-only">{{ t('modelPlaza.performance.loading') }}</span></div>
    <div v-else-if="!data" role="status" class="flex flex-wrap items-center justify-center gap-3 py-8">
      {{ t('modelPlaza.performance.failed') }}
      <button type="button" class="btn btn-secondary btn-sm" @click="refresh++">{{ t('modelPlaza.performance.retry') }}</button>
    </div>
    <p v-else-if="data.summary.success_rate == null" role="status" class="py-8 text-center text-ink-muted">{{ t('modelPlaza.performance.empty') }}</p>
    <PlazaPerformanceChart v-else :data="data" />
  </div>
</template>

<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import RefreshButton from '@/components/common/RefreshButton.vue'
import { getPlazaPerformance, type PlazaModel, type PlazaPerformance } from '@/api/modelPlaza'
import PlazaPerformanceChart from './PlazaPerformanceChart.vue'

const props = defineProps<{ groupId: number; model: Pick<PlazaModel, 'name' | 'platform'> }>()
const { t } = useI18n()
const selected = ref<'group' | 'model'>('group')
const refresh = ref(0)
const data = shallowRef<PlazaPerformance>()
const loading = ref(false)

watch([() => props.groupId, () => props.model.platform, () => props.model.name, selected, refresh],
  async (_, __, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    loading.value = true
    data.value = undefined
    try {
      const response = await getPlazaPerformance(
        props.groupId, selected.value === 'model' ? props.model : undefined, controller.signal
      )
      if (!controller.signal.aborted) data.value = response
    } catch {
      // Keep pricing usable and let the visitor retry this group independently.
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  }, { immediate: true })
</script>

<style scoped>
@media (max-width: 480px) {
  .button-group { width: 100%; }
  .button-group > button { flex: 1 1 0; min-width: 0; padding-inline: 6px; white-space: normal; }
}
</style>
