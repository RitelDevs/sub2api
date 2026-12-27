<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { messages } from './messages'
import type { StatsKind } from './useRowStats'

defineProps<{ kind: StatsKind; id: number; name: string }>()
defineEmits<{ open: [] }>()
const { t } = useI18n({ useScope: 'local', messages })
</script>

<template>
  <button type="button" class="btn btn-ghost btn-icon btn-sm" aria-haspopup="dialog"
    :data-testid="`${kind}-stats-${id}`" :title="t(kind)" :aria-label="`${t(kind)} · ${name} #${id}`" @click.stop="$emit('open')">
    <Icon name="chartBar" size="md" />
  </button>
</template>
