<template>
  <BaseDialog
    :show="show"
    :title="t('admin.users.platformQuota.title')"
    width="wide"
    @close="$emit('close')"
  >
    <div v-if="user" class="space-y-4">
      <div
        v-if="hasActiveSubscription"
        class="rounded-xl bg-[var(--ritel-orange-container)] px-4 py-3 text-sm text-[var(--ritel-orange-deep)]"
      >
        {{ t('admin.users.platformQuota.subscriptionWarning') }}
      </div>
      <p class="text-sm text-ink-muted">
        {{ t('admin.users.platformQuota.subtitle', { email: user.email }) }}
      </p>
      <div v-if="loading" class="py-10 text-center text-ink-muted">{{ t('common.loading') }}</div>
      <div v-else-if="loadFailed" role="alert" class="space-y-3">
        <p class="input-error-text">{{ t('admin.users.platformQuota.loadFailed') }}</p>
        <button class="btn btn-secondary" @click="load">{{ t('common.retry') }}</button>
      </div>
      <div v-else class="quota-editor">
        <table class="w-full text-sm">
          <thead>
            <tr class="text-ink">
              <th class="px-3 py-2 text-left font-medium">{{ t('admin.users.platformQuota.columns.platform') }}</th>
              <th :id="'field-' + fieldLabelScope + '-1'" class="px-3 py-2 text-left font-medium">{{ t('admin.users.platformQuota.columns.daily') }}</th>
              <th :id="'field-' + fieldLabelScope + '-2'" class="px-3 py-2 text-left font-medium">{{ t('admin.users.platformQuota.columns.weekly') }}</th>
              <th :id="'field-' + fieldLabelScope + '-3'" class="px-3 py-2 text-left font-medium">{{ t('admin.users.platformQuota.columns.monthly') }}</th>
              <th class="px-3 py-2 text-left font-medium">{{ t('admin.users.platformQuota.columns.usage') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in quotas" :key="row.platform">
              <td class="px-3 py-2 font-mono text-ink">{{ row.platform }}</td>
              <td class="min-w-0 px-2 py-2" :data-label="t('admin.users.platformQuota.columns.daily')">
                <div class="flex items-center gap-1">
                  <input :aria-labelledby="'field-' + fieldLabelScope + '-1'"
                    v-model.number="row.daily_limit_usd"
                    type="number"
                    min="0"
                    step="0.01"
                    class="input min-w-0"
                    :placeholder="t('admin.users.platformQuota.placeholder')"
                  />
                  <button
                    type="button"
                    class="btn btn-ghost btn-icon shrink-0"
                    :disabled="!!resetting[`${row.platform}.daily`] || !savedConfigured.has(row.platform)"
                    :title="t(savedConfigured.has(row.platform) ? 'admin.users.platformQuota.reset.button' : 'admin.users.platformQuota.reset.unavailable')"
                    :aria-label="`${t('admin.users.platformQuota.reset.button')} · ${row.platform} · ${t('admin.users.platformQuota.columns.daily')}`"
                    @click="onReset(row.platform, 'daily')"
                  >↻</button>
                </div>
              </td>
              <td class="min-w-0 px-2 py-2" :data-label="t('admin.users.platformQuota.columns.weekly')">
                <div class="flex items-center gap-1">
                  <input :aria-labelledby="'field-' + fieldLabelScope + '-2'"
                    v-model.number="row.weekly_limit_usd"
                    type="number"
                    min="0"
                    step="0.01"
                    class="input min-w-0"
                    :placeholder="t('admin.users.platformQuota.placeholder')"
                  />
                  <button
                    type="button"
                    class="btn btn-ghost btn-icon shrink-0"
                    :disabled="!!resetting[`${row.platform}.weekly`] || !savedConfigured.has(row.platform)"
                    :title="t(savedConfigured.has(row.platform) ? 'admin.users.platformQuota.reset.button' : 'admin.users.platformQuota.reset.unavailable')"
                    :aria-label="`${t('admin.users.platformQuota.reset.button')} · ${row.platform} · ${t('admin.users.platformQuota.columns.weekly')}`"
                    @click="onReset(row.platform, 'weekly')"
                  >↻</button>
                </div>
              </td>
              <td class="min-w-0 px-2 py-2" :data-label="t('admin.users.platformQuota.columns.monthly')">
                <div class="flex items-center gap-1">
                  <input :aria-labelledby="'field-' + fieldLabelScope + '-3'"
                    v-model.number="row.monthly_limit_usd"
                    type="number"
                    min="0"
                    step="0.01"
                    class="input min-w-0"
                    :placeholder="t('admin.users.platformQuota.placeholder')"
                  />
                  <button
                    type="button"
                    class="btn btn-ghost btn-icon shrink-0"
                    :disabled="!!resetting[`${row.platform}.monthly`] || !savedConfigured.has(row.platform)"
                    :title="t(savedConfigured.has(row.platform) ? 'admin.users.platformQuota.reset.button' : 'admin.users.platformQuota.reset.unavailable')"
                    :aria-label="`${t('admin.users.platformQuota.reset.button')} · ${row.platform} · ${t('admin.users.platformQuota.columns.monthly')}`"
                    @click="onReset(row.platform, 'monthly')"
                  >↻</button>
                </div>
              </td>
              <td class="px-3 py-2 text-xs text-ink-muted" :data-label="t('admin.users.platformQuota.columns.usage')">
                {{ formatUsage(row.daily_usage_usd) }} / {{ formatUsage(row.weekly_usage_usd) }} / {{ formatUsage(row.monthly_usage_usd) }}
              </td>
            </tr>
          </tbody>
        </table>
        <p class="mt-3 text-xs text-ink-muted">{{ t('admin.users.platformQuota.hint') }}</p>
        <div class="mt-3">
          <button type="button" class="btn btn-secondary text-sm" @click="onClearAll">
            {{ t('admin.users.platformQuota.clearAll') }}
          </button>
        </div>
      </div>
    </div>
    <template #footer>
      <div class="flex justify-end gap-3">
        <button type="button" class="btn btn-secondary" @click="$emit('close')">
          {{ t('admin.users.platformQuota.cancel') }}
        </button>
        <button type="button" class="btn btn-primary" :disabled="submitting || loading || loadFailed" @click="onSave">
          {{ submitting ? t('admin.users.platformQuota.saving') : t('admin.users.platformQuota.save') }}
        </button>
      </div>
    </template>
  </BaseDialog>

  <ConfirmationPrompt :confirmation="confirmation" />
</template>

<script setup lang="ts">
import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import { useConfirmation } from '@/composables/useConfirmation'

import { ref, reactive, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import { platformQuotaPlatforms } from '@/api/admin/users'
import type { AdminUser, PlatformQuotaItem, PlatformQuotaPlatform, PlatformQuotaWindow } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'

const props = defineProps<{ show: boolean; user: AdminUser | null }>()
const emit = defineEmits(['close', 'success'])

const { t } = useI18n()
const appStore = useAppStore()

// 配额平台镜像，单一来源 settings.ts 的 QUOTA_PLATFORMS（对齐后端 AllowedQuotaPlatforms）。
// PUT /admin/users/:id/platform-quotas 是整体替换语义：列表缺平台 = 保存即静默删行。

interface QuotaRow {
  platform: PlatformQuotaPlatform
  daily_limit_usd: number | null
  weekly_limit_usd: number | null
  monthly_limit_usd: number | null
  daily_usage_usd: number
  weekly_usage_usd: number
  monthly_usage_usd: number
}

const hasActiveSubscription = computed(() =>
  props.user?.subscriptions?.some((s) => s.status === 'active') ?? false
)

const loading = ref(false)
const loadFailed = ref(false)
const submitting = ref(false)
const resetting = reactive<Record<string, boolean>>({})
const quotas = ref<QuotaRow[]>([])
// 已保存且至少配置了一档限额的平台。只有这些平台在后端有配额记录，重置用量窗口才有对象。
const savedConfigured = ref<Set<PlatformQuotaPlatform>>(new Set())

function configuredPlatforms(items: PlatformQuotaItem[]): Set<PlatformQuotaPlatform> {
  const out = new Set<PlatformQuotaPlatform>()
  for (const it of items) {
    if (it.daily_limit_usd != null || it.weekly_limit_usd != null || it.monthly_limit_usd != null) {
      out.add(it.platform)
    }
  }
  return out
}

function emptyRow(p: PlatformQuotaPlatform): QuotaRow {
  return {
    platform: p,
    daily_limit_usd: null,
    weekly_limit_usd: null,
    monthly_limit_usd: null,
    daily_usage_usd: 0,
    weekly_usage_usd: 0,
    monthly_usage_usd: 0,
  }
}

function normalize(items: PlatformQuotaItem[]): QuotaRow[] {
  const byPlatform = new Map<string, PlatformQuotaItem>()
  for (const it of items) byPlatform.set(it.platform, it)
  const rows = platformQuotaPlatforms().map((p) => {
    const it = byPlatform.get(p)
    if (!it) return emptyRow(p)
    return {
      platform: p,
      daily_limit_usd: it.daily_limit_usd ?? null,
      weekly_limit_usd: it.weekly_limit_usd ?? null,
      monthly_limit_usd: it.monthly_limit_usd ?? null,
      daily_usage_usd: it.daily_usage_usd ?? 0,
      weekly_usage_usd: it.weekly_usage_usd ?? 0,
      monthly_usage_usd: it.monthly_usage_usd ?? 0,
    }
  })
  // 稳健性护栏：保留响应中前端未收录（后端新加）的平台行。整体替换语义下丢弃
  // 这些行，管理员不做任何修改直接保存也会软删其配额（限额 fail-open）。
  // platform 在前端收录前以服务端返回值透传（服务端返回即其白名单成员）。
  for (const it of items) {
    if (platformQuotaPlatforms().includes(it.platform)) continue
    rows.push({
      platform: it.platform as PlatformQuotaPlatform,
      daily_limit_usd: it.daily_limit_usd ?? null,
      weekly_limit_usd: it.weekly_limit_usd ?? null,
      monthly_limit_usd: it.monthly_limit_usd ?? null,
      daily_usage_usd: it.daily_usage_usd ?? 0,
      weekly_usage_usd: it.weekly_usage_usd ?? 0,
      monthly_usage_usd: it.monthly_usage_usd ?? 0,
    })
  }
  return rows
}

function formatUsage(n: number): string {
  if (n == null || Number.isNaN(n)) return '-'
  return n.toFixed(2)
}

let loadVersion = 0
async function load() {
  if (!props.user) return
  const version = ++loadVersion
  const userId = props.user.id
  const current = () => version === loadVersion && props.show && props.user?.id === userId
  loading.value = true
  loadFailed.value = false
  try {
    const data = await adminAPI.users.getPlatformQuotas(userId)
    if (!current()) return
    quotas.value = normalize(data.platform_quotas || [])
    savedConfigured.value = configuredPlatforms(data.platform_quotas || [])
  } catch {
    if (!current()) return
    loadFailed.value = true
    quotas.value = []
    savedConfigured.value = new Set()
  } finally {
    if (current()) loading.value = false
  }
}

watch(
  () => [props.show, props.user?.id] as const,
  ([show]) => { loadVersion++; if (show && props.user) void load() },
)

async function onClearAll() {
  // 二次确认：一键清空全部平台的 daily/weekly/monthly 限额属于高风险批量操作，
  // 误点后所有平台变为"无限额"，且本地无 undo 机制（需要逐个手动重填或取消保存）。
  await confirmation.run({ message: t('admin.users.platformQuota.clearAllConfirm'), title: t('common.clear'), confirmText: t('common.clear'), danger: true }, async () => {
    for (const row of quotas.value) {
      row.daily_limit_usd = null
      row.weekly_limit_usd = null
      row.monthly_limit_usd = null
    }
  })
}

async function onSave() {
  if (!props.user || loading.value || loadFailed.value || submitting.value) return
  // 拒绝非法数值，避免 normalizeLimit 将其静默转换为 null（无限额）。
  const invalid: string[] = []
  for (const row of quotas.value) {
    for (const win of ['daily', 'weekly', 'monthly'] as const) {
      const v = row[`${win}_limit_usd` as const]
      if (typeof v === 'number' && (!Number.isFinite(v) || v < 0)) {
        invalid.push(`${row.platform}.${win}`)
      }
    }
  }
  if (invalid.length > 0) {
    appStore.showError(t('admin.users.platformQuota.invalidNumber', { fields: invalid.join(', ') }))
    return
  }

  submitting.value = true
  try {
    const payload = quotas.value.map((r) => ({
      platform: r.platform,
      daily_limit_usd: normalizeLimit(r.daily_limit_usd),
      weekly_limit_usd: normalizeLimit(r.weekly_limit_usd),
      monthly_limit_usd: normalizeLimit(r.monthly_limit_usd),
    }))
    await adminAPI.users.updatePlatformQuotas(props.user.id, payload)
    appStore.showSuccess(t('admin.users.platformQuota.updateSuccess'))
    emit('success')
    emit('close')
  } catch (e: any) {
    appStore.showError(e?.response?.data?.message || t('admin.users.platformQuota.updateFailed'))
  } finally {
    submitting.value = false
  }
}

// 仅在合法输入下返回数字：null/undefined/NaN/±Inf/负数 → null（视为"无限额"）。
// 调用方在保存前拦截非法数值（见 onSave）。
function normalizeLimit(v: number | null | undefined): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v
  return null
}

async function onReset(platform: PlatformQuotaPlatform, quotaWindow: PlatformQuotaWindow) {
  if (!props.user) return
  const userId = props.user.id
  const windowLabel = t(`admin.users.platformQuota.window${quotaWindow.charAt(0).toUpperCase() + quotaWindow.slice(1)}`)
  await confirmation.run({ message: t('admin.users.platformQuota.reset.confirm', { platform, window: windowLabel }), title: t('common.reset'), confirmText: t('common.reset'), danger: true }, async (isCurrent) => {
    const key = `${platform}.${quotaWindow}`
    resetting[key] = true
    try {
      const data = await adminAPI.users.resetPlatformQuotaWindow(userId, platform, quotaWindow)
      if (!isCurrent()) return
      quotas.value = normalize(data.platform_quotas || [])
      savedConfigured.value = configuredPlatforms(data.platform_quotas || [])
      appStore.showSuccess(t('admin.users.platformQuota.reset.success', { platform, window: windowLabel }))
    } catch (e: any) {
      if (!isCurrent()) return
      appStore.showError(e?.response?.data?.message || t('admin.users.platformQuota.reset.failed'))
    } finally {
      resetting[key] = false
    }
  })
}

// Register after the parent state exists; hidden/replaced callers cancel pending decisions.
const confirmation = useConfirmation(() => ({ active: props.show, identity: props.user?.id }))
</script>

<style scoped>
.quota-editor { container-type: inline-size; }
@container (max-width: 760px) {
  .quota-editor table, .quota-editor tbody { display: grid; min-width: 0; gap: 4px; }
  .quota-editor thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .quota-editor tbody tr { display: grid; min-width: 0; padding: 10px; border-radius: 20px; background: var(--ritel-surface-2); }
  .quota-editor td[data-label] { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); align-items: center; gap: 8px; }
  .quota-editor td[data-label]::before { content: attr(data-label); font-size: var(--ritel-text-xs); color: var(--ritel-muted); }
}
</style>
