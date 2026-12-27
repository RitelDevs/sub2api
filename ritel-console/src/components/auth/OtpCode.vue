<template>
  <div class="otp" role="group" :aria-label="label">
    <!-- 密码管理器和短信自动填充只认完整的一次性验证码框。 -->
    <input ref="autofill" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" class="otp-autofill" :aria-label="t('auth.verificationCode')" :disabled="disabled" tabindex="-1" @input="fill(($event.target as HTMLInputElement).value, false)" />
    <input
      v-for="(digit, index) in digits"
      :key="index"
      :ref="element => { cells[index] = element as HTMLInputElement | null }"
      :value="digit"
      type="text"
      maxlength="1"
      inputmode="numeric"
      pattern="[0-9]"
      autocomplete="off"
      class="input"
      :aria-label="t('auth.verificationDigit', { digit: index + 1 })"
      :disabled="disabled"
      @input="type($event, index)"
      @keydown.backspace="erase($event, index)"
      @paste.prevent="fill($event.clipboardData?.getData('text') ?? '')"
    />
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

defineProps<{ label: string; disabled?: boolean }>()
const code = defineModel<string>({ required: true })
const { t } = useI18n()
const split = (value: string) => Array.from({ length: 6 }, (_, index) => value[index] ?? '')
const digits = ref(split(code.value))
const cells = ref<(HTMLInputElement | null)[]>([])
const autofill = ref<HTMLInputElement | null>(null)

watch(code, value => { if (value !== digits.value.join('')) write(split(value)) })

function write(next: string[]) {
  digits.value = next
  // 值没变时 Vue 不会碰 DOM，用户敲进去的字符要自己清掉。
  next.forEach((digit, index) => { const cell = cells.value[index]; if (cell) cell.value = digit })
  if (!next.some(Boolean) && autofill.value) autofill.value.value = ''
  code.value = next.join('')
}
function focus(index = 0) { void nextTick(() => cells.value[index]?.focus()) }
function type(event: Event, index: number) {
  const value = (event.target as HTMLInputElement).value.replace(/\D/g, '')
  write(digits.value.map((digit, at) => at === index ? value : digit))
  if (value && index < 5) focus(index + 1)
}
function erase(event: KeyboardEvent, index: number) {
  if ((event.target as HTMLInputElement).value || index === 0) return
  event.preventDefault()
  focus(index - 1)
}
function fill(text: string, move = true) {
  const value = text.replace(/\D/g, '').slice(0, 6)
  write(split(value))
  if (move) focus(Math.min(value.length, 5))
}
function reset() { write(split('')); focus() }
defineExpose({ focus, reset })
</script>

<style scoped>
.otp { position: relative; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
.otp .input { min-height: 60px; padding: 0; font-family: var(--ritel-heading); font-size: 1.625rem; font-weight: 560; text-align: center; }
.otp-autofill { position: absolute; width: 1px; height: 1px; padding: 0; opacity: 0; pointer-events: none; }
@media (max-width: 480px) { .otp { gap: 6px; } .otp .input { min-height: 54px; } }
</style>
