<template>
  <span v-if="tool || model" class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
    <span v-if="tool" class="inline-flex items-center gap-1.5 font-semibold">
      <Icon v-if="tool === 'manual'" name="terminal" size="sm" aria-hidden="true" />
      <SetupToolIcon v-else :tool="tool" class="setup-tool" />
      {{ tool === 'manual' ? kc.manual : setupTools[tool].name }}
    </span>
    <code v-if="model" class="min-w-0 [overflow-wrap:anywhere]" :data-testid="modelTestId">{{ model }}</code>
  </span>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import type { SetupMode } from '@/data/connectHub'
import { setupTools } from '@/data/setupTools'
import { useKeyConnectionCopy } from './keyConnectionCopy'
import SetupToolIcon from './SetupToolIcon.vue'

defineProps<{ tool?: SetupMode; model?: string; modelTestId: string }>()
const kc = useKeyConnectionCopy()
</script>

<style scoped>
.setup-tool { width: 20px; height: 20px; }
</style>
