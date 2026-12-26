<template>
  <div class="platform-usage text-sm tabular-nums">
    <div class="platform-line">
      <span class="text-ink-muted">{{ t('admin.users.today') }}</span>
      <strong>${{ today.toFixed(4) }}</strong>
      <button v-if="hasBreakdown" type="button" class="platform-toggle" :aria-label="t('admin.users.platformBreakdown')"
        :aria-controls="panelId" :aria-expanded="expanded" @click.stop="toggle"
        @keydown.esc.stop="expanded = false" @blur="expanded = false">
        <Icon name="infoCircle" size="sm" />
      </button>
    </div>
    <div class="platform-line"><span class="text-ink-muted">{{ t('admin.users.total') }}</span><strong>${{ total.toFixed(4) }}</strong></div>
    <dl v-if="hasBreakdown" v-show="expanded" :id="panelId" class="platform-details" :aria-label="t('admin.users.platformBreakdown')" @click.stop>
      <div v-for="item in sortedBreakdown" :key="item.platform">
        <dt>{{ item.isOther ? t('admin.users.platformOther') : platformLabel(item.platform) }}</dt>
        <dd>{{ t('admin.users.today') }} ${{ formatDisplayAmount(item.today_actual_cost, 4) }}</dd>
        <dd>{{ t('admin.users.total') }} ${{ formatDisplayAmount(item.total_actual_cost, 4) }}</dd>
      </div>
    </dl>
  </div>
</template>

<script setup lang="ts">
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'

import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { PlatformUsage } from '@/api/admin/dashboard'

const props = defineProps<{
  today: number
  total: number
  byPlatform?: PlatformUsage[]
}>()

const { t } = useI18n()
const panelId = useId()
const expanded = ref(false)
function toggle(event: MouseEvent) {
  // Some mobile browsers do not focus buttons on tap. Make outside blur reliable.
  (event.currentTarget as HTMLButtonElement).focus({ preventScroll: true })
  expanded.value = !expanded.value
}

// 将未归入已知平台的费用列为「其他」。
const OTHER_THRESHOLD = 0.0001

interface BreakdownRow {
  platform: string
  today_actual_cost: number
  total_actual_cost: number
  isOther?: boolean
}

const sortedBreakdown = computed<BreakdownRow[]>(() => {
  const list = props.byPlatform ?? []
  const rows: BreakdownRow[] = [...list]
    .sort((a, b) => b.total_actual_cost - a.total_actual_cost)
    .map((p) => ({ ...p }))

  const sumTotal = rows.reduce((s, r) => s + r.total_actual_cost, 0)
  const sumToday = rows.reduce((s, r) => s + r.today_actual_cost, 0)
  const diffTotal = Math.max(0, props.total - sumTotal)
  const diffToday = Math.max(0, props.today - sumToday)
  if (diffTotal > OTHER_THRESHOLD || diffToday > OTHER_THRESHOLD) {
    rows.push({
      platform: '__other__',
      today_actual_cost: diffToday,
      total_actual_cost: diffTotal,
      isOther: true
    })
  }
  return rows
})

const hasBreakdown = computed(() => sortedBreakdown.value.length > 0)

const PLATFORM_LABELS: Record<string, string> = {
  anthropic: 'Claude',
  openai: 'OpenAI',
  gemini: 'Gemini',
  antigravity: 'Antigravity',
  grok: 'Grok',
  kimi: 'Kimi',
  zhipu: 'Zhipu GLM',
  deepseek: 'DeepSeek',
  minimax: 'MiniMax',
}

function platformLabel(platform: string): string {
  return PLATFORM_LABELS[platform] ?? platform
}
</script>

<style scoped>
.platform-line { display: flex; align-items: center; gap: 6px; }
.platform-toggle { display: grid; min-width: 28px; min-height: 28px; place-items: center; border-radius: 50%; color: var(--ritel-primary); }
.platform-toggle:is(:hover, [aria-expanded='true']) { background: var(--ritel-primary-container); }
.platform-details { display: grid; gap: 10px; margin-top: 10px; white-space: normal; overflow-wrap: anywhere; }
.platform-details dt { font-weight: 600; }
.platform-details dd { color: var(--ritel-muted); font-size: .8125rem; }
@media (pointer: coarse) { .platform-toggle { min-width: 44px; min-height: 44px; } }
</style>
