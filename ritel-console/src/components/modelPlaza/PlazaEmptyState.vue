<template>
  <EmptyState icon="search" :title="title" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/common/EmptyState.vue'
import type { PlazaTarget } from './plazaCatalog'
import { useModelText } from './useModelText'

const props = defineProps<{
  search: string
  target?: PlazaTarget
  onlyAvailable: boolean
  catalogTotal?: number
}>()
const { t } = useI18n()
const text = useModelText()
const title = computed(() => {
  const query = props.search.trim()
  if (props.onlyAvailable && (props.target || !query)) return text('noGroup')
  if (props.target || query || props.catalogTotal) return t('modelPlaza.noSearchResult')
  return t(props.catalogTotal == null ? 'modelPlaza.empty' : 'modelPlaza.catalog.empty')
})
</script>
