<template>
  <AppLayout>
    <template #actions>
      <button
        v-if="view?.enabled"
        type="button"
        class="btn btn-tonal max-sm:!w-12 max-sm:!px-0"
        :aria-label="t('pelicanShowcase.api.title')"
        data-testid="showcase-api-open"
        @click="showApiDialog = true"
      >
        <Icon name="terminal" size="sm" /><span class="max-sm:sr-only">{{ t('pelicanShowcase.api.title') }}</span>
      </button>
      <RefreshButton :spinning="loading" :disabled="loading" @click="load" />
    </template>
    <div class="open-page pb-6">
      <!-- Notice on how to read imperfect drawings; only while there are results to look at. -->
      <p
        v-if="groups.length"
        role="note"
        class="card-tone-blue flex items-start gap-3 rounded-[26px] px-5 py-4 text-sm leading-relaxed"
        data-testid="showcase-notice"
      >
        <Icon name="infoCircle" size="sm" class="mt-0.5 flex-shrink-0 text-[var(--ritel-blue)]" />
        <span>{{ t('pelicanShowcase.notice') }}</span>
      </p>

      <!-- Toolbar: group filter + the gallery rules + refresh -->
      <section v-if="groups.length" class="flex flex-wrap items-center justify-between gap-3">
        <div
          v-if="groups.length > 1"
          role="tablist"
          :aria-label="t('pelicanShowcase.title')"
          class="flex flex-wrap gap-1 self-start"
        >
          <button
            v-for="tab in tabs"
            :key="tab.key"
            type="button"
            role="tab"
            :aria-selected="activeGroup === tab.key"
            class="btn min-h-11 max-w-full max-sm:!px-3"
            :class="activeGroup === tab.key
              ? 'btn-tonal'
              : 'btn-secondary'"
            :data-testid="`showcase-tab-${tab.key}`"
            @click="activeGroup = tab.key"
          >
            <span class="min-w-0 truncate">{{ tab.label }}</span><span v-if="tab.count !== undefined" class="ml-1 tabular-nums opacity-60">{{ tab.count }}</span>
          </button>
        </div>
        <div v-else class="hidden md:block" />

        <div class="flex flex-wrap items-center gap-2 md:justify-end">
          <template v-if="view?.enabled && groups.length">
            <span class="inline-flex items-center rounded-full bg-surface-3 px-2.5 py-1 text-xs text-ink-muted" data-testid="showcase-keep-rule">
              {{ t('pelicanShowcase.keepRule', { count: view.max_items }) }}
            </span>
            <span
              v-if="view.retention_days > 0"
              class="inline-flex items-center rounded-full bg-surface-3 px-2.5 py-1 text-xs text-ink-muted"
              data-testid="showcase-retention-rule"
            >
              {{ t('pelicanShowcase.retentionRule', { days: view.retention_days }) }}
            </span>
          </template>
        </div>
      </section>

      <p v-if="loadFailed" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-4">
        {{ t('pelicanShowcase.loadError') }}
        <button type="button" class="btn btn-secondary" :disabled="loading" @click="load">{{ t('common.retry') }}</button>
      </p>
      <!-- First load -->
      <LoadingRegion v-if="loading && !view" class="space-y-6">
        <div v-for="row in 2" :key="row" class="flex gap-5 overflow-hidden">
          <div
            v-for="i in 5"
            :key="i"
            class="overflow-hidden rounded-2xl bg-surface-2"
            :class="CARD_WIDTH"
          >
            <div class="aspect-[4/3] animate-pulse bg-surface-3" />
            <div class="space-y-2 p-4">
              <div class="h-4 w-2/3 animate-pulse rounded bg-surface-3" />
              <div class="h-3 w-1/3 animate-pulse rounded bg-surface-3" />
            </div>
          </div>
        </div>
      </LoadingRegion>

      <EmptyState
        v-else-if="view && !view.enabled"
        :title="t('pelicanShowcase.disabled.title')"
        :description="t('pelicanShowcase.disabled.description')"
        data-testid="showcase-disabled"
      />
      <EmptyState
        v-else-if="view && !groups.length"
        :title="t('pelicanShowcase.empty.title')"
        :description="t('pelicanShowcase.empty.description')"
        data-testid="showcase-empty"
      />

      <!-- One section per showcased group -->
      <section
        v-for="group in shownGroups"
        :key="group.id"
        class="space-y-4"
        :data-testid="`showcase-group-${group.id}`"
      >
        <header class="flex min-w-0 items-center gap-3">
          <BrandShape v-bind="markFor(group.platform)" :size="44">
            <PlatformIcon :platform="group.platform as GroupPlatform" size="md" />
          </BrandShape>
          <div class="min-w-0">
            <AppHeading variant="section" as="h2" class="truncate text-ink">{{ group.name }}</AppHeading>
            <p class="text-xs text-ink-muted">
              {{ platformLabel(group.platform) }}
              · {{ t('pelicanShowcase.itemCount', { count: group.items.length }) }}
              <template v-if="group.items.length">
                · {{ t('pelicanShowcase.latestAt', { time: formatRelativeTime(group.items[0].generated_at) }) }}
              </template>
            </p>
          </div>
        </header>

        <div
          v-if="!group.items.length"
          class="open-section py-10 text-center text-sm text-ink-muted"
        >
          {{ t('pelicanShowcase.groupEmpty') }}
        </div>
        <!-- Items arrive newest first, so the newest card is on the left and older ones continue to the right. -->
        <PelicanShowcaseRow v-else :label="t('pelicanShowcase.scrollLabel', { group: group.name })">
          <PelicanShowcaseCard
            v-for="item in group.items"
            :key="item.id"
            :class="CARD_WIDTH"
            :item="item"
            :group-name="group.name"
            :body="bodies[item.id]"
            @visible="requestBody(item.id)"
            @open="openPreview(group, item)"
          />
        </PelicanShowcaseRow>
      </section>
    </div>

    <PelicanShowcaseApiDialog
      :show="showApiDialog"
      :enabled="view?.enabled === true && view.api_enabled === true"
      :item-id="apiItemId"
      @close="showApiDialog = false"
    />

    <BaseDialog
      :show="preview !== null"
      :title="previewTitle"
      width="full"
      content-class="h-[90dvh]"
      body-class="flex min-h-0 flex-col !overflow-hidden"
      close-on-click-outside
      @close="closePreview"
    >
      <div v-if="preview" class="flex min-h-0 flex-1 flex-col gap-3" data-testid="showcase-preview">
        <!-- Chips instead of "·" separators, so a wrapped line never starts with a dot on phones. -->
        <div class="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-2 text-xs text-ink-muted">
          <span class="badge badge-info">
            {{ preview.group.name }}
          </span>
          <span>{{ formatDateTimeToMinute(preview.item.generated_at) }}</span>
          <span v-if="previewEffort" class="rounded-[14px] bg-surface-3 px-1.5 py-0.5 text-ink-muted">
            {{ previewEffort }}
          </span>
          <span class="tabular-nums">{{ pelicanDurationLabel(t, preview.item.latency_ms) }}</span>
          <div role="group" :aria-label="t('pelicanShowcase.previewSizing')" class="ml-auto flex flex-wrap gap-1">
            <button
              v-for="mode in (['fit', 'actual'] as const)"
              :key="mode"
              type="button"
              class="btn min-h-11"
              :class="previewMode === mode ? 'btn-tonal' : 'btn-secondary'"
              :aria-pressed="previewMode === mode"
              :data-testid="`showcase-preview-${mode}`"
              @click="previewMode = mode"
            >
              {{ t(mode === 'fit' ? 'pelicanShowcase.fitArtwork' : 'pelicanShowcase.actualSize') }}
            </button>
          </div>
        </div>
        <div class="min-h-0 flex-1 overflow-hidden rounded-xl bg-surface-2" data-testid="showcase-preview-stage">
          <PelicanArtworkPreview
            v-if="previewBody?.status === 'ready'"
            :html="previewBody.html"
            :mode="previewMode"
            :title="previewTitle"
          />
          <div v-else class="flex h-full items-center justify-center p-6 text-sm text-ink-muted">
            <span v-if="!previewBody || previewBody.status === 'loading'" class="animate-pulse" role="status" aria-busy="true">{{ t('pelicanShowcase.itemLoading') }}</span>
            <span v-else-if="previewBody.status === 'invalid'">{{ t('pelicanShowcase.invalidHtml') }}</span>
            <span v-else class="text-[var(--ritel-danger)]">{{ t('pelicanShowcase.itemLoadError') }}</span>
          </div>
        </div>
        <p class="shrink-0 text-xs text-ink-muted">{{ t('pelicanShowcase.sandboxNote') }}</p>
      </div>
      <template #footer>
        <div class="flex w-full items-center justify-between gap-3">
          <button
            v-if="isAdmin"
            type="button"
            class="btn btn-danger"
            :disabled="removing"
            data-testid="showcase-remove"
            @click="confirmingRemove = true"
          >
            {{ t('pelicanShowcase.remove') }}
          </button>
          <span v-else />
          <button type="button" class="btn btn-secondary" @click="closePreview">{{ t('common.close') }}</button>
        </div>
      </template>
    </BaseDialog>

    <ConfirmDialog :busy="removeItemAction.busy.value"
      :show="confirmingRemove"
      :title="t('pelicanShowcase.remove')"
      :message="t('pelicanShowcase.removeConfirm')"
      :confirm-text="t('pelicanShowcase.remove')"
      danger
      @confirm="removeItem"
      @cancel="confirmingRemove = false"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import PelicanArtworkPreview from '@/components/user/pelican/PelicanArtworkPreview.vue'
import PelicanShowcaseApiDialog from '@/components/user/pelican/PelicanShowcaseApiDialog.vue'
import PelicanShowcaseCard from '@/components/user/pelican/PelicanShowcaseCard.vue'
import PelicanShowcaseRow from '@/components/user/pelican/PelicanShowcaseRow.vue'
import {
  pelicanDurationLabel,
  pelicanEffortLabel,
  type PelicanBody,
} from '@/components/user/pelican/pelicanShowcaseFormat'
import {
  getShowcase,
  getShowcaseItem,
  removeShowcaseItem,
  type PelicanShowcaseGroup,
  type PelicanShowcaseItem,
  type PelicanShowcaseView,
} from '@/api/pelicanShowcase'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import type { GroupPlatform } from '@/types'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatDateTimeToMinute, formatRelativeTime } from '@/utils/format'
import { extractPelicanHtml } from '@/utils/pelicanHtml'
import BrandShape from '@/components/brand/BrandShape.vue'
import { markFor } from '@/brand/shapes'
import { platformLabel } from '@/utils/platformColors'

const MAX_CONCURRENT_BODIES = 4
// Use 70% of the former width at every breakpoint; artwork keeps its 4:3 ratio.
const CARD_WIDTH = 'w-[82%] shrink-0 sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-2.5rem)/3)] 2xl:w-[calc((100%-3.75rem)/4)]'

type TabKey = number | 'all'

const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const isAdmin = computed(() => authStore.isAdmin)

const view = ref<PelicanShowcaseView | null>(null)
const loading = ref(false)
const loadFailed = ref(false)
const activeGroup = ref<TabKey>('all')
const bodies = reactive<Record<number, PelicanBody>>({})
const preview = ref<{ group: PelicanShowcaseGroup; item: PelicanShowcaseItem } | null>(null)
const previewMode = ref<'fit' | 'actual'>('fit')
const confirmingRemove = ref(false)
const removing = ref(false)
const showApiDialog = ref(false)

let alive = true
let loadController: AbortController | null = null
const bodyQueue: number[] = []
let bodiesInFlight = 0

const groups = computed(() => (view.value?.enabled ? view.value.groups : []))
const apiItemId = computed(() => groups.value.find((group) => group.items.length)?.items[0]?.id)
const tabs = computed(() => [
  { key: 'all' as TabKey, label: t('pelicanShowcase.allGroups'), count: undefined as number | undefined },
  ...groups.value.map((group) => ({ key: group.id as TabKey, label: group.name, count: group.items.length })),
])
const shownGroups = computed(() =>
  activeGroup.value === 'all' ? groups.value : groups.value.filter((group) => group.id === activeGroup.value)
)
const previewBody = computed(() => (preview.value ? bodies[preview.value.item.id] : undefined))
const previewTitle = computed(() =>
  preview.value
    ? t('pelicanShowcase.previewTitle', { group: preview.value.group.name, model: preview.value.item.model_id || '—' })
    : ''
)
const previewEffort = computed(() => (preview.value ? pelicanEffortLabel(t, preview.value.item.reasoning_effort) : ''))

// A removed group must not leave the filter pointing at nothing.
watch(groups, (list) => {
  if (activeGroup.value !== 'all' && !list.some((group) => group.id === activeGroup.value)) activeGroup.value = 'all'
})

function requestBody(id: number) {
  if (bodies[id]) return
  bodies[id] = { status: 'loading', html: '' }
  bodyQueue.push(id)
  pumpBodies()
}

function pumpBodies() {
  while (alive && bodiesInFlight < MAX_CONCURRENT_BODIES && bodyQueue.length) {
    const id = bodyQueue.shift()!
    bodiesInFlight++
    getShowcaseItem(id)
      .then((item) => {
        const html = extractPelicanHtml(item.response_text || '')
        if (alive) bodies[id] = html ? { status: 'ready', html } : { status: 'invalid', html: '' }
      })
      .catch(() => {
        if (alive) bodies[id] = { status: 'error', html: '' }
      })
      .finally(() => {
        bodiesInFlight--
        pumpBodies()
      })
  }
}

async function load() {
  loadController?.abort()
  const controller = new AbortController()
  loadController = controller
  loading.value = true
  try {
    const next = await getShowcase({ signal: controller.signal })
    if (!alive || controller.signal.aborted) return
    // Keep loaded HTML of items still shown. Failed ones are fetched again right away:
    // their cards were on screen already and will not report visibility a second time.
    if (!Array.isArray(next?.groups) || next.groups.some(group => !Array.isArray(group?.items))) {
      throw new TypeError('Invalid showcase response')
    }
    const kept = new Set(next.groups.flatMap((group) => group.items.map((item) => item.id)))
    const retry: number[] = []
    for (const key of Object.keys(bodies)) {
      const id = Number(key)
      if (kept.has(id) && bodies[id].status === 'error') retry.push(id)
      if (!kept.has(id) || bodies[id].status === 'error') delete bodies[id]
    }
    loadFailed.value = false
    view.value = next
    retry.forEach(requestBody)
  } catch (err: unknown) {
    const e = err as { name?: string; code?: string }
    if (!alive || controller.signal.aborted || e?.name === 'AbortError' || e?.code === 'ERR_CANCELED') return
    loadFailed.value = true
    appStore.showError(extractApiErrorMessage(err, t('pelicanShowcase.loadError')))
  } finally {
    if (loadController === controller) {
      loading.value = false
      loadController = null
    }
  }
}

function openPreview(group: PelicanShowcaseGroup, item: PelicanShowcaseItem) {
  previewMode.value = 'fit'
  preview.value = { group, item }
  requestBody(item.id)
}

function closePreview() {
  preview.value = null
  confirmingRemove.value = false
}

function removeItem() {
  return removeItemAction.run(async (isCurrent) => {
    const target = preview.value
    if (!target || removing.value) return
    removing.value = true
    try {
      await removeShowcaseItem(target.item.id)
      if (!isCurrent()) return
      target.group.items = target.group.items.filter((item) => item.id !== target.item.id)
      delete bodies[target.item.id]
      closePreview()
      confirmingRemove.value = false
      appStore.showSuccess(t('pelicanShowcase.removed'))
    } catch (err: unknown) {
      if (!isCurrent()) return
      appStore.showError(extractApiErrorMessage(err, t('pelicanShowcase.removeFailed')))
    } finally {
      removing.value = false
    }
  })
}

onMounted(load)
onBeforeUnmount(() => {
  alive = false
  loadController?.abort()
})

// Direct confirmations share one execution and stale-context contract.
const removeItemAction = useConfirmedAction(() => ({ active: confirmingRemove.value, identity: preview.value?.item.id }))
watch(() => ({ active: confirmingRemove.value, identity: JSON.stringify(preview.value?.item.id) }), (next, previous) => { if (previous.active && next.active && next.identity !== previous.identity) { confirmingRemove.value = false } }, { flush: 'sync' })
</script>
