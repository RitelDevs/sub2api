<template>
  <div>
    <div class="flex items-center gap-2">
      <label :id="`${id}-label`" class="input-label mb-0 flex min-w-0 flex-1 items-center justify-between gap-3">
        {{ label }}
        <input :id="`${id}-enabled`" v-model="enabled" :data-testid="`${id}-enabled`" type="checkbox"
          :disabled="disabled" :aria-controls="bodyId" />
      </label>
      <slot name="notice" />
    </div>
    <fieldset v-show="enabled" :id="bodyId" class="min-w-0 space-y-3" :disabled="!enabled" :aria-labelledby="`${id}-label`">
      <p v-if="hint" class="input-hint">{{ hint }}</p>
      <slot />
    </fieldset>
    <slot name="after" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ name: string; label: string; hint?: string; disabled?: boolean; bodySuffix?: boolean }>()
const enabled = defineModel<boolean>({ required: true })
const id = computed(() => `bulk-edit-${props.name}`)
const bodyId = computed(() => props.bodySuffix ? `${id.value}-body` : id.value)
</script>
