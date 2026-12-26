<template>
  <div class="usage-row-details">
    <dl>
      <div v-for="column in columns" :key="column.key" :data-field="column.key">
        <dt>{{ column.label }}</dt>
        <dd><CellContent :content="renderCell(column)" /></dd>
      </div>
    </dl>
    <div class="usage-row-actions">
      <slot />
      <RouterLink v-if="supportEnabled && row.request_id" class="btn btn-sm btn-secondary" :to="{ path: '/support-tickets', query: { request_id: row.request_id } }">{{ supportLabel }}</RouterLink>
    </div>
  </div>
</template>
<script setup lang="ts">
import { consoleUiMessages } from '@/i18n/consoleCopy'
import { computed, type VNodeChild } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { Column } from '@/components/common/types'
import type { UsageLog } from '@/types'
defineProps<{ row: UsageLog; columns: Column[]; renderCell: (column: Column) => VNodeChild; supportEnabled: boolean }>()
const CellContent = (props: { content: VNodeChild }) => props.content
const { locale } = useI18n()
const supportLabel = computed(() => consoleUiMessages(locale?.value ?? 'en').support)
</script>
<style scoped>
.usage-row-details { display: grid; gap: 18px; }
dl { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(13rem, 100%), 1fr)); gap: 16px 28px; }
dl > div { min-width: 0; }
dt { margin-bottom: 4px; color: var(--ritel-muted); font-size: .875rem; }
dd { overflow-wrap: anywhere; }
.usage-row-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.usage-row-actions:empty { display: none; }
</style>
