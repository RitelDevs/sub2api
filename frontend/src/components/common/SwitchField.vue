<script setup lang="ts">
import { useId } from 'vue'
import AppHeading from '@/components/common/AppHeading.vue'
import Toggle from '@/components/common/Toggle.vue'

defineOptions({ inheritAttrs: false })
const enabled = defineModel<boolean>({ required: true })
defineProps<{
  id?: string
  label: string
  hint?: string
  warning?: string
  heading?: boolean
  labelId?: string
  hintId?: string
  class?: string
  disabled?: boolean
}>()
const uid = useId()
</script>

<template>
  <div class="flex min-h-11 items-center justify-between gap-4" :class="$props.class">
    <div class="min-w-0">
      <div class="flex flex-wrap items-center gap-2">
        <AppHeading v-if="heading" as="h3" variant="subsection">{{ label }}</AppHeading>
        <label v-else :id="labelId" :for="id ?? uid" class="cursor-pointer font-medium text-ink">{{ label }}</label>
        <slot />
      </div>
      <p v-if="hint" :id="hintId ?? `${uid}-hint`" class="mt-1 text-sm text-ink-muted">{{ hint }}</p>
      <p v-if="warning" :id="`${uid}-warning`" class="mt-1 text-sm text-[var(--ritel-orange-deep)]">{{ warning }}</p>
    </div>
    <Toggle
      v-bind="$attrs" :disabled="disabled" :id="id ?? uid" v-model="enabled" :aria-label="labelId ? undefined : label"
      :aria-labelledby="labelId"
      :aria-describedby="[hint && (hintId ?? `${uid}-hint`), warning && `${uid}-warning`].filter(Boolean).join(' ') || undefined"
    />
  </div>
</template>
