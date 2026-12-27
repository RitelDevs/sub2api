<template>
  <section class="space-y-5 rounded-2xl p-5 bg-surface-2" data-testid="two-fa-admission">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <AppHeading as="h2" variant="section" >{{ t('autoConfig.admission.title') }}</AppHeading>
      <label class="flex items-center gap-2 text-sm"><Toggle v-model="model.enabled" data-testid="admission-enabled" :aria-label="t('autoConfig.admission.title')" />{{ t('autoConfig.enable') }}</label>
    </header>
    <p class="text-sm leading-6 text-muted">{{ t('autoConfig.admission.hint') }}</p>
    <div class="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <label class="min-w-0"><span class="mb-2 block text-sm font-medium">{{ t('autoConfig.admission.model') }}</span><input v-model="model.model_id" data-testid="admission-model" class="input w-full" maxlength="100" required /></label>
      <label><span class="mb-2 block text-sm font-medium">{{ t('autoConfig.admission.effort') }}</span><select v-model="model.reasoning_effort" data-testid="admission-effort" class="input w-full"><option v-for="effort in efforts" :key="effort" :value="effort">{{ t('autoConfig.admission.efforts.' + effort) }} ({{ effort }})</option></select></label>
      <label v-for="field in fields" :key="field.key"><span class="mb-2 block text-sm font-medium">{{ t('autoConfig.admission.' + field.key) }}</span><input v-model.number="model[field.key]" :data-testid="'admission-' + field.key" type="number" min="1" :max="field.max" step="1" required class="input w-full" /></label>
    </div>
    <p class="rounded-2xl bg-surface-2 p-3 text-sm leading-6 text-[var(--ritel-leaf-deep)]">{{ t('autoConfig.admission.passHint', { count: model.pass_count, concurrency: model.passed_concurrency }) }}</p>
    <label class="block"><span class="mb-2 block text-sm font-medium">{{ t('autoConfig.admission.group') }}</span><select v-model.number="model.isolation_group_id" data-testid="admission-group" class="input w-full" :required="model.enabled">
      <option :value="0">{{ t('autoConfig.admission.chooseGroup') }}</option>
      <option v-if="model.isolation_group_id && !availableGroups.some(g => g.id === model.isolation_group_id)" :value="model.isolation_group_id" disabled>{{ t('autoConfig.admission.unavailableGroup', { id: model.isolation_group_id }) }}</option>
      <option v-for="group in availableGroups" :key="group.id" :value="group.id">{{ group.name }} · #{{ group.id }} · {{ group.platform }} · {{ t('autoConfig.admission.active') }}</option>
    </select></label>
    <p class="text-sm leading-6 text-muted">{{ t('autoConfig.admission.isolationRule', { count: model.isolation_count }) }}</p>
    <p class="rounded-2xl bg-[var(--ritel-orange-container)] p-3 text-sm leading-6 text-[var(--ritel-orange-deep)]">{{ t('autoConfig.admission.isolationHint') }}</p>
  </section>
</template>

<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Group } from '@/types'
import type { OpenAITwoFAAdmissionConfig } from '@/utils/openaiTwoFAAdmission'
const model = defineModel<OpenAITwoFAAdmissionConfig>({ required: true })
const props = defineProps<{ groups: Group[] }>()
const { t } = useI18n()
const availableGroups = computed(() => props.groups.filter(g => g.platform === 'openai' && g.status === 'active'))
const efforts = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']
const fields = [{ key: 'wait_seconds', max: 86400 }, { key: 'pass_count', max: 1000 }, { key: 'passed_concurrency', max: 10000 }, { key: 'isolation_count', max: 1000 }] as const
</script>
