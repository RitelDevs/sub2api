<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Account } from '@/types'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { Icon } from '@/components/icons'

const props = defineProps<{
  show: boolean
  title: string
  account: Account | null
  icon: 'play' | 'brain'
  width?: 'normal' | 'full'
  fullscreen?: boolean
  running: boolean
  closeDisabled?: boolean
  action?: { label: string; disabled: boolean; retry?: boolean; testId?: string }
}>()
const emit = defineEmits<{ close: []; start: [] }>()
const { t } = useI18n()
const results = ref<HTMLElement>()

// The start button becomes disabled. Move focus once, without following each
// streamed update or disturbing the controls of independently run panels.
watch(() => props.running, running => {
  if (running && props.action) results.value?.focus()
}, { flush: 'post' })
</script>

<template>
  <BaseDialog :show="show" :title="title" :width="width" :fullscreen="fullscreen" @close="emit('close')">
    <div class="space-y-4">
      <div v-if="account" class="flex flex-wrap items-center gap-3 rounded-[18px] bg-surface-2 p-3">
        <BrandShape v-bind="markFor(account.name)" :size="40" aria-hidden="true">
          <Icon :name="icon" size="md" :stroke-width="2" />
        </BrandShape>
        <div class="min-w-0 flex-1 basis-32">
          <div class="font-semibold text-ink">{{ account.name }}</div>
          <div class="text-sm text-ink-muted"><slot name="subtitle" /></div>
        </div>
        <slot name="badge" />
      </div>
      <slot />
      <div v-if="$slots.results" ref="results" tabindex="-1" class="space-y-4 rounded-[18px]">
        <slot name="results" />
      </div>
    </div>
    <template #footer>
      <slot name="secondary" />
      <div class="ml-auto flex flex-wrap items-center justify-end gap-2">
        <button type="button" class="btn btn-secondary" :disabled="closeDisabled" @click="emit('close')">
          {{ t('common.close') }}
        </button>
        <button
          v-if="action" type="button" class="btn btn-primary" :data-testid="action.testId"
          :aria-busy="running" :disabled="running || action.disabled" @click="emit('start')"
        >
          <Icon :name="running || action.retry ? 'refresh' : 'play'" size="sm" :class="{ 'animate-spin': running }" />
          {{ action.label }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>
