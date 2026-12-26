<template>
  <section class="weekly-quota card-tone-blue" :aria-label="t('admin.accounts.weeklyQuota.title')" :aria-busy="loading || saving">
    <div class="weekly-quota-heading">
      <button type="button" class="weekly-quota-toggle" :aria-expanded="expanded" @click="expanded = !expanded">
        <Icon :name="expanded ? 'chevronUp' : 'chevronDown'" size="sm" />
        <span>{{ t('admin.accounts.weeklyQuota.title') }}</span>
        <span v-if="data" class="weekly-quota-value">{{ number(data.total_remaining) }}</span>
        <span v-else-if="loading" class="weekly-quota-secondary">{{ t('common.loading') }}</span>
        <span v-else aria-hidden="true">—</span>
      </button>
      <span v-if="data" class="weekly-quota-secondary">{{ t('admin.accounts.weeklyQuota.accounts', { count: data.included_accounts }) }}</span>
      <RefreshButton class="ml-auto" :spinning="loading" :disabled="loading || saving" :label="t('admin.accounts.weeklyQuota.refresh')" @click="load" />
    </div>
    <p v-if="error" role="alert" class="weekly-quota-error">
      {{ t('admin.accounts.weeklyQuota.error') }}
      <button type="button" class="btn btn-secondary btn-sm" :disabled="loading || saving" @click="load">{{ t('admin.accounts.weeklyQuota.retry') }}</button>
    </p>
    <div v-if="expanded" class="weekly-quota-details">
      <p class="weekly-quota-secondary">{{ t('admin.accounts.weeklyQuota.global') }}</p>
      <p v-if="loading && !data" role="status" class="weekly-quota-secondary">{{ t('admin.accounts.weeklyQuota.loading') }}</p>
      <p v-if="savedPlan" role="status" class="text-sm font-medium">
        {{ t('admin.accounts.weeklyQuota.saved', { plan: savedPlan }) }}
      </p>
      <form v-if="canConfigure && draft" class="weekly-quota-editor" @submit.prevent="save" @keydown.esc.prevent="cancel">
        <label class="flex flex-1 flex-wrap items-center gap-2 font-medium">
          <span>{{ t('admin.accounts.weeklyQuota.edit', { plan: draft.label }) }}</span>
          <input
            ref="editor" v-model="draft.value" type="text" inputmode="decimal" autocomplete="off"
            class="input w-32 text-right tabular-nums" :disabled="saving || changed"
            :aria-invalid="!validLimit" @input="saveFailed = false"
          />
        </label>
        <div class="flex gap-2">
          <button type="button" class="btn btn-secondary btn-sm" :disabled="saving" @click="cancel">{{ t('common.cancel') }}</button>
          <button type="submit" class="btn btn-primary btn-sm" :disabled="!canSave">
            {{ saving ? t('common.saving') : t('common.save') }}
          </button>
        </div>
        <p v-if="changed" class="weekly-quota-error w-full" role="alert">{{ t('admin.accounts.weeklyQuota.changed') }}</p>
        <p v-else-if="saveFailed" class="weekly-quota-error w-full" role="alert">{{ t('admin.accounts.weeklyQuota.saveFailed') }}</p>
        <p v-else-if="!validLimit" class="weekly-quota-error w-full" role="alert">{{ t('admin.accounts.weeklyQuota.invalidLimit') }}</p>
        <p v-else class="w-full text-xs text-ink-muted">{{ t('admin.accounts.weeklyQuota.estimateOnly') }}</p>
      </form>
      <template v-if="data">
        <div class="overflow-x-auto">
          <table class="weekly-quota-table">
            <caption class="sr-only">{{ t('admin.accounts.weeklyQuota.title') }}</caption>
            <thead><tr>
              <th scope="col">{{ t('admin.accounts.weeklyQuota.tier') }}</th>
              <th scope="col">{{ t('admin.accounts.weeklyQuota.count') }}</th>
              <th scope="col">{{ t('admin.accounts.weeklyQuota.limit') }}</th>
              <th scope="col">{{ t('admin.accounts.weeklyQuota.remaining') }}</th>
            </tr></thead>
            <tbody><tr v-for="tier in data.tiers" :key="tier.plan">
              <th scope="row">{{ tier.label }}</th>
              <td>{{ tier.account_count }}</td>
              <td>
                <button
                  v-if="canConfigure" type="button" class="weekly-quota-edit"
                  :disabled="!!draft || loading || saving || error"
                  :aria-label="t('admin.accounts.weeklyQuota.edit', { plan: tier.label })"
                  :title="t('admin.accounts.weeklyQuota.edit', { plan: tier.label })"
                  @click="edit(tier, $event)"
                >
                  {{ number(tier.weekly_limit) }} <Icon name="edit" size="sm" />
                </button>
                <template v-else>{{ number(tier.weekly_limit) }}</template>
              </td>
              <td>{{ number(tier.remaining) }}</td>
            </tr></tbody>
          </table>
        </div>
        <p v-if="!data.included_accounts" class="weekly-quota-secondary">{{ t('admin.accounts.weeklyQuota.empty') }}</p>
        <p class="weekly-quota-secondary">{{ t('admin.accounts.weeklyQuota.formula') }}</p>
        <p v-if="excludedReasons" class="weekly-quota-secondary">{{ t('admin.accounts.weeklyQuota.excluded', { reasons: excludedReasons }) }}</p>
        <p class="weekly-quota-secondary">
          {{ data.oldest_snapshot_at ? t('admin.accounts.weeklyQuota.snapshots', { time: formatTimestamp(data.oldest_snapshot_at) }) : t('admin.accounts.weeklyQuota.generated', { time: formatTimestamp(data.generated_at) }) }}
        </p>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { getOpenAIWeeklyQuota, type OpenAIWeeklyQuotaSummary, type OpenAIWeeklyQuotaTier } from '@/api/admin/accounts'
import { updateOpenAIWeeklyQuotaLimit } from '@/api/admin/settings'

const props = defineProps<{ canConfigure?: boolean; refreshToken?: number; accountStateKey?: string }>()
const { t, locale } = useI18n()
const expanded = ref(false)
const data = ref<OpenAIWeeklyQuotaSummary | null>(null)
const loading = ref(false)
const error = ref(false)
const editor = ref<HTMLInputElement | null>(null)
const draft = ref<{ plan: string; label: string; original: number; value: string } | null>(null)
const saving = ref(false)
const savedPlan = ref('')
const saveFailed = ref(false)
let editButton: HTMLButtonElement | null = null
let disposed = false
let controller: AbortController | null = null
const validLimit = computed(() => {
  const value = draft.value?.value.trim() ?? ''
  return /^(?:[0-9]+(?:\.[0-9]{1,2})?|\.[0-9]{1,2})$/.test(value) && Number(value) > 0 && Number(value) <= 1_000_000
})
// Background refreshes must leave an in-progress edit intact and never rebase a stale draft.
const changed = computed(() => !!draft.value &&
  data.value?.tiers.find(tier => tier.plan === draft.value?.plan)?.weekly_limit !== draft.value.original)
const canSave = computed(() => props.canConfigure && !saving.value && !loading.value && !error.value &&
  validLimit.value && !changed.value && !!draft.value && Number(draft.value.value) !== draft.value.original)

const excludedKeys = ['inactive', 'degraded', 'unsupported_plan', 'missing_quota', 'non_weekly_window', 'invalid_quota', 'expired_snapshot'] as const
const excludedReasons = computed(() => excludedKeys
  .filter(key => (data.value?.excluded[key] ?? 0) > 0)
  .map(key => t(`admin.accounts.weeklyQuota.${key}`, { count: data.value!.excluded[key] }))
  .join(' · '))
const number = (value: number) => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }).format(value)
async function edit(tier: OpenAIWeeklyQuotaTier, event: Event) {
  editButton = event.currentTarget as HTMLButtonElement
  draft.value = { plan: tier.plan, label: tier.label, original: tier.weekly_limit, value: String(tier.weekly_limit) }
  savedPlan.value = ''
  saveFailed.value = false
  await nextTick()
  editor.value?.focus()
  editor.value?.select()
}

function cancel() {
  if (saving.value) return
  draft.value = null
  void nextTick(() => editButton?.focus())
}

async function save() {
  if (!draft.value || !canSave.value) return
  const { plan, label, value } = draft.value
  const weeklyLimit = Number(value)
  saving.value = true
  saveFailed.value = false
  try {
    await updateOpenAIWeeklyQuotaLimit({ plan, weekly_limit: weeklyLimit })
  } catch {
    // A lost response may have followed a successful write. Read back before allowing another save.
    saveFailed.value = true
  }
  if (disposed) return
  await load()
  saving.value = false
  if (!error.value && data.value?.tiers.some(tier => tier.plan === plan && tier.weekly_limit === weeklyLimit)) {
    savedPlan.value = label
    cancel()
  } else {
    saveFailed.value = true
  }
}

async function load() {
  controller?.abort()
  const request = new AbortController()
  controller = request
  loading.value = true
  error.value = false
  if (!saving.value) savedPlan.value = ''
  try {
    const result = await getOpenAIWeeklyQuota({ signal: request.signal })
    if (!request.signal.aborted) data.value = result
  } catch {
    if (!request.signal.aborted) {
      error.value = true
      if (!draft.value) data.value = null
    }
  } finally {
    if (controller === request) {
      loading.value = false
      controller = null
    }
  }
}
watch(() => props.canConfigure, allowed => { if (!allowed) draft.value = null })
watch([() => props.refreshToken, () => props.accountStateKey], () => {
  if (!saving.value) void load()
})
onMounted(() => { void load() })
onUnmounted(() => { disposed = true; controller?.abort() })
</script>

<style scoped>
.weekly-quota { @apply rounded-[22px] pl-3 pr-1 text-sm; }
.weekly-quota-heading { @apply flex flex-wrap items-center gap-x-3; }
.weekly-quota-toggle { @apply inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-left font-medium; }
.weekly-quota-value { @apply ml-1 text-xl font-bold tabular-nums; }
.weekly-quota-secondary { @apply text-sm leading-relaxed opacity-80; }
.weekly-quota-error { @apply flex items-center gap-2 px-2 pb-2; }
.weekly-quota-details { @apply flex max-w-3xl flex-col gap-1 px-2 pb-3; }
.weekly-quota-table { @apply w-full text-sm tabular-nums; }
.weekly-quota-table :is(th, td) { @apply py-1.5 pl-3 text-right; }
.weekly-quota-editor { @apply flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[22px] bg-surface p-3 text-ink; }
.weekly-quota-edit { @apply -my-1 inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-2 hover:underline disabled:no-underline disabled:opacity-60; }
.weekly-quota-table th:first-child { @apply pl-0 text-left; }
.weekly-quota-table thead th { @apply font-normal opacity-80; }
.weekly-quota-table tbody th { @apply font-medium; }
@media (max-width: 640px) {
  .weekly-quota-table { @apply text-xs; }
  .weekly-quota-table th, .weekly-quota-table td { @apply px-1; }
  .weekly-quota-editor label { @apply basis-full; }
  .weekly-quota-editor input { @apply w-full text-base; }
}
</style>
