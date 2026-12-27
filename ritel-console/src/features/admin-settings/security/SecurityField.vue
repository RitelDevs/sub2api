<script setup lang="ts">
import { computed, useId } from 'vue'
import Input from '@/components/common/Input.vue'

defineOptions({ inheritAttrs: false })
const value = defineModel<string>()
const props = defineProps<{ field: number; label: string; type?: 'text' | 'url' | 'password'; hint?: string }>()
const scope = useId()
const labelId = computed(() => `field-${scope}-${props.field}`)
</script>

<template>
  <div class="min-w-0">
    <label :id="labelId" :for="`${labelId}-input`" class="input-label mb-2 block">{{ label }}</label>
    <Input
      v-bind="$attrs"
      :id="`${labelId}-input`"
      v-model="value"
      :type="type"
      :aria-labelledby="labelId"
      :autocomplete="type === 'password' ? 'new-password' : undefined"
      :hint="hint"
    />
    <slot />
  </div>
</template>
