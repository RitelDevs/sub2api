<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <AppHeading as="h3" variant="subsection">{{ t('admin.riskControl.keywordBlockingMode') }}</AppHeading>
      <SegmentedControl v-model="strategy" :options="options" :label="t('admin.riskControl.keywordBlockingMode')" />
    </div>
    <p role="status" class="text-sm" :class="{ 'text-[var(--ritel-orange-deep)]': inactive }">{{ notice }}</p>
    <p class="input-hint">{{ t(`admin.riskControl.${labels[strategy]}Desc`) }}</p>
    <label class="block">
      <span class="input-label">{{ t('admin.riskControl.blockedKeywords') }} · {{ t('admin.riskControl.blockedKeywordCount', { count }) }}</span>
      <textarea v-model="keywords" rows="7" class="input resize-y font-mono text-sm" :disabled="strategy === 'api_only'"
        :placeholder="t('admin.riskControl.blockedKeywordsPlaceholder')" />
    </label>
    <p class="input-hint">{{ t('admin.riskControl.blockedKeywordsLimit', { max: 10000 }) }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { KeywordBlockingMode, ModerationMode } from '@/api/admin/riskControl'
import AppHeading from '@/components/common/AppHeading.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import { parseBlockedKeywords } from './riskControlRules'
import { modeKeys } from './riskControlPresentation'

const { t } = useI18n()
const props = defineProps<{ mode: ModerationMode }>()
const keywords = defineModel<string>({ required: true })
const strategy = defineModel<KeywordBlockingMode>('strategy', { required: true })
const count = computed(() => parseBlockedKeywords(keywords.value).length)
const labels = { keyword_and_api: 'keywordModeKeywordAndApi', keyword_only: 'keywordModeKeywordOnly', api_only: 'keywordModeApiOnly' }
const options = computed(() => (Object.keys(labels) as KeywordBlockingMode[]).map(value => ({ value, label: t(`admin.riskControl.${labels[value]}`) })))
const inactive = computed(() => strategy.value !== 'api_only' && props.mode !== 'pre_block')
const notice = computed(() => {
  if (inactive.value) return t('admin.riskControl.blockedKeywordsModeWarning', { mode: t(`admin.riskControl.${modeKeys[props.mode]}`) })
  if (strategy.value === 'keyword_and_api') return t('admin.riskControl.blockedKeywordsPreBlockHint')
  return t(`admin.riskControl.${labels[strategy.value]}Notice`)
})
</script>
