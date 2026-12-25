<template>
  <div class="min-w-0">
    <div class="field-head">
      <label :for="id" class="input-label">{{ label }}<span v-if="optional" class="field-optional">{{ t('common.optional') }}</span></label>
      <span v-if="inlineHint && hint && !error" :id="`${id}-hint`" class="field-hint">{{ hint }}</span>
      <slot v-else name="aside" />
    </div>
    <div class="relative">
      <input
        v-bind="$attrs"
        :id="id"
        v-model="model"
        :type="secret && revealed ? 'text' : type"
        class="input"
        :class="{ 'input-error': error, 'pr-14': secret || $slots.trailing }"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="error ? `${id}-error` : hint ? `${id}-hint` : undefined"
      />
      <button
        v-if="secret"
        type="button"
        class="password-toggle"
        :disabled="$attrs.disabled === true"
        :aria-label="revealed ? t('auth.hidePassword') : t('auth.showPassword')"
        :aria-pressed="revealed"
        @click="revealed = !revealed"
      ><Icon :name="revealed ? 'eyeOff' : 'eye'" size="md" /></button>
      <span v-else-if="$slots.trailing" class="field-trailing"><slot name="trailing" /></span>
    </div>
    <p v-if="error" :id="`${id}-error`" class="input-error-text [overflow-wrap:anywhere]">{{ error }}</p>
    <p v-else-if="hint && !inlineHint" :id="`${id}-hint`" class="input-hint [overflow-wrap:anywhere]" :class="{ 'is-good': good }">{{ hint }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{
  id: string
  label: string
  type?: string
  error?: string
  hint?: string
  inlineHint?: boolean
  /** 提示是好消息（例如邀请码有效）。 */
  good?: boolean
  optional?: boolean
}>(), { type: 'text', error: '', hint: '' })
const model = defineModel<string>({ required: true })
const { t } = useI18n()
const revealed = ref(false)
const secret = computed(() => props.type === 'password')
</script>

<style scoped>
.field-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.field-head :deep(a) { display: inline-flex; align-items: center; min-height: 44px; margin-block: -11px; color: var(--ritel-primary); font-size: .9375rem; font-weight: 600; }
.field-hint { color: var(--ritel-muted); font-size: .875rem; }
.field-optional { margin-left: 8px; color: var(--ritel-muted); font-weight: 400; }
.field-trailing { position: absolute; top: 0; right: 16px; display: grid; height: 100%; place-items: center; }
.is-good { color: var(--ritel-leaf-deep); }
</style>
