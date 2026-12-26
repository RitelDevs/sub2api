<template>
  <div v-if="!state && error" class="segmented-row" role="alert">
    <span class="min-w-0 flex-1">{{ copy.qqError }}</span>
    <button type="button" class="btn btn-secondary btn-sm" :disabled="busy" @click="refresh">{{ t('common.retry') }}</button>
  </div>
  <details v-else-if="state?.enabled || state?.binding" :open="!!state.pending?.member_id" class="[overflow-wrap:anywhere]">
    <summary class="segmented-row">
      <BrandShape shape="clover8" tone="blue" :size="44"><Icon name="users" size="md" aria-hidden="true" /></BrandShape>
      <strong class="min-w-0 flex-1">{{ t('qqbot.bindingTitle') }}</strong>
      <StatusBadge v-if="state.binding" status="active" :label="t('qqbot.bound')" />
      <StatusBadge v-else-if="state.pending?.member_id" status="warning" :label="copy.pending" />
    </summary>
    <div class="grid grid-cols-1 gap-3 px-4 pb-5">
      <p v-if="error" role="alert" class="input-error-text !mt-0">{{ error }}</p>
      <div v-if="state.binding" class="qq-identity" data-bound>
        <BrandShape shape="clover8" tone="leaf" :size="48"><Icon name="check" size="md" aria-hidden="true" /></BrandShape>
        <span class="min-w-0 flex-1"><strong>{{ state.binding.nickname || 'QQ' }}</strong><small>{{ state.binding.member_id }}</small></span>
      </div>
      <template v-else>
        <p>{{ t('qqbot.bindingHelp') }}</p>
        <div v-if="code" class="rounded-[22px] bg-surface-1 px-5 py-4">
          <p>{{ t('qqbot.sendCode') }}</p>
          <code class="qq-code">绑定 {{ code }}</code>
          <p class="mt-1 text-sm text-ink-muted">{{ t('qqbot.codeExpires') }}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn btn-tonal" :disabled="busy" @click="createCode">{{ t('qqbot.createCode') }}</button>
          <button v-if="code" type="button" class="btn btn-secondary" :disabled="busy" @click="refresh">{{ t('qqbot.refreshBinding') }}</button>
        </div>
        <div v-if="state.pending?.member_id" class="qq-identity card-tone-orange">
          <span class="min-w-0 flex-[1_1_220px]">
            <strong>{{ state.pending.nickname || 'QQ' }}</strong>
            <small>{{ state.pending.member_id }}</small>
            <small>{{ t('qqbot.group') }} {{ state.pending.group_id }}</small>
            <span class="mt-2 block">{{ t('qqbot.confirmIdentity') }}</span>
          </span>
          <button type="button" class="btn btn-primary" :disabled="busy" @click="confirm">{{ t('qqbot.confirmBinding') }}</button>
        </div>
        <p v-else-if="!code" class="text-sm text-ink-muted">{{ t('qqbot.emailBindingHelp') }}</p>
      </template>
    </div>
  </details>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { qqbotAPI, type QQBindingState } from '@/api/qqbot'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { profileCopy } from '@/i18n/profileTasks'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
const { t, locale } = useI18n()
const copy = computed(() => profileCopy(locale.value))
const state = ref<QQBindingState | null>(null)
const code = ref('')
const busy = ref(false)
const error = ref('')
async function run(action?: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (action) await action()
    state.value = await qqbotAPI.binding()
    if (state.value.binding) code.value = ''
  } catch (e) {
    error.value = (e as { message?: string })?.message || t('common.error')
  } finally {
    busy.value = false
  }
}
function refresh() { return run() }
function createCode() {
  return run(async () => { code.value = (await qqbotAPI.createCode()).code || '' })
}
function confirm() {
  const member = state.value?.pending?.member_id
  if (!member) return
  return run(async () => {
    await qqbotAPI.confirm(member)
    code.value = ''
    state.value = null
  })
}
onMounted(refresh)
</script>

<style scoped>
.qq-identity { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; padding: 16px 20px; border-radius: 22px; }
.qq-identity[data-bound] { background: var(--ritel-surface-1); }
.qq-identity small { display: block; overflow-wrap: anywhere; font-family: var(--ritel-mono); font-size: .8125rem; }
.qq-code { display: block; padding: 6px 0; font-size: 1.25rem; overflow-wrap: anywhere; user-select: all; }
</style>
