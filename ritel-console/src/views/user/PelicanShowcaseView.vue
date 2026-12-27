<template>
  <AppLayout>
    <template #actions>
      <button
        v-if="view?.enabled && section === 'station'"
        type="button"
        class="btn btn-tonal max-sm:!w-12 max-sm:!px-0"
        :aria-label="t('pelicanShowcase.api.title')"
        data-testid="showcase-api-open"
        @click="showApiDialog = true"
      >
        <Icon name="terminal" size="sm" /><span class="max-sm:sr-only">{{ t('pelicanShowcase.api.title') }}</span>
      </button>
      <RefreshButton :spinning="refreshing" :disabled="refreshing" @click="refresh" />
      <button v-if="selfEnabled" class="btn btn-primary" type="button" data-testid="self-start" @click="startTest()">
        <Icon name="plus" size="sm" />{{ t('pelicanTests.self.start') }}
      </button>
    </template>
    <div class="open-page pb-6">
      <ConsoleTabs v-if="selfEnabled" id="pelican" v-model="section" :label="t('pelicanShowcase.title')" :items="sections" />
      <p v-if="loadFailed" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-4">
        {{ t('pelicanShowcase.loadError') }}
        <button type="button" class="btn btn-secondary" :disabled="loading" @click="load">{{ t('common.retry') }}</button>
      </p>
      <PelicanSelfWorks
        v-if="selfEnabled && (section === 'user' || section === 'mine')"
        :id="`pelican-panel-${section}`" :key="section + refreshKey" ref="selfWorks"
        role="tabpanel" :aria-labelledby="`pelican-tab-${section}`"
        :scope="section" :groups="groups" @repeat="startTest"
      />
      <div v-else class="space-y-6" :id="selfEnabled ? 'pelican-panel-station' : undefined"
        :role="selfEnabled ? 'tabpanel' : undefined" :aria-labelledby="selfEnabled ? 'pelican-tab-station' : undefined">
        <p
          v-if="groups.length"
          role="note"
          class="card-tone-blue flex items-start gap-3 rounded-[26px] px-5 py-4 text-sm leading-relaxed"
          data-testid="showcase-notice"
        >
          <Icon name="infoCircle" size="sm" class="mt-0.5 flex-shrink-0 text-[var(--ritel-blue)]" />
          <span>{{ t('pelicanShowcase.notice') }}</span>
        </p>

        <PelicanShowcaseGallery :groups="groups" :loading="loading">
          <template v-if="view?.enabled && groups.length" #tools>
            <span class="rounded-full bg-surface-3 px-2.5 py-1" data-testid="showcase-keep-rule">
              {{ t('pelicanShowcase.keepRule', { count: view.max_items }) }}
            </span>
            <span v-if="view.retention_days > 0" class="rounded-full bg-surface-3 px-2.5 py-1" data-testid="showcase-retention-rule">
              {{ t('pelicanShowcase.retentionRule', { days: view.retention_days }) }}
            </span>
          </template>
          <template #state>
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
          </template>
          <template #default="{ group }">
            <PelicanShowcaseCard
              v-for="item in group.items" :key="item.id" :class="CARD_WIDTH"
              :item="item" :group-name="group.name" :body="bodies[item.id]" :repeatable="selfEnabled"
              @visible="requestBody(item.id)" @open="openPreview(group, item)" @repeat="stationTest(group, item)"
            />
          </template>
        </PelicanShowcaseGallery>
      </div>
    </div>

    <template v-if="selfTest">
      <PelicanSelfDialog :source="selfTest.source" :retention-days="view?.retention_days" @close="selfTest = null" @submitted="submitted" />
      <DialogLoadError v-if="retry" @retry="retry" @close="selfTest = null" />
    </template>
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
      <PelicanShowcasePreview v-if="preview" :key="preview.item.id"
        :item="preview.item" :group-name="preview.group.name" :body="bodies[preview.item.id]" :title="previewTitle" />
      <template #footer>
        <div class="flex w-full flex-wrap items-center justify-end gap-3">
          <button
            v-if="isAdmin"
            type="button"
            class="btn btn-danger mr-auto"
            :disabled="removing"
            data-testid="showcase-remove"
            @click="confirmingRemove = true"
          >
            {{ t('pelicanShowcase.remove') }}
          </button>
          <button v-if="selfEnabled && preview" type="button" class="btn btn-primary" data-testid="self-repeat"
            @click="stationTest(preview.group, preview.item)">{{ t('pelicanTests.self.repeat') }}</button>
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
import ConsoleTabs from '@/components/common/ConsoleTabs.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/icons/Icon.vue'
import PelicanSelfWorks from '@/components/user/pelican/PelicanSelfWorks.vue'
import type { SelfSource } from '@/api/pelicanSelf'
import PelicanShowcaseApiDialog from '@/components/user/pelican/PelicanShowcaseApiDialog.vue'
import PelicanShowcaseCard from '@/components/user/pelican/PelicanShowcaseCard.vue'
import PelicanShowcaseGallery from '@/components/user/pelican/PelicanShowcaseGallery.vue'
import PelicanShowcasePreview from '@/components/user/pelican/PelicanShowcasePreview.vue'
import { CARD_WIDTH } from '@/components/user/pelican/pelicanShowcaseFormat'
import { usePelicanBodies } from '@/components/user/pelican/usePelicanBodies'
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
import { extractApiErrorMessage } from '@/utils/apiError'

const { lazy, retry } = useTaskDialogs()
const PelicanSelfDialog = lazy(() => import('@/components/user/pelican/PelicanSelfDialog.vue'))
const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const isAdmin = computed(() => authStore.isAdmin)

const view = ref<PelicanShowcaseView | null>(null)
const loading = ref(false)
const loadFailed = ref(false)
const selfEnabled = computed(() => !!view.value?.enabled && !!view.value.self_test_enabled)
const section = ref('station')
const sections = computed(() => ['station', 'user', 'mine'].map(key => ({ key, label: t(`pelicanTests.self.${key}`) })))
const selfTest = ref<{ source?: SelfSource } | null>(null)
const selfWorks = ref<InstanceType<typeof PelicanSelfWorks>>()
const refreshKey = ref(0)
const refreshing = computed(() => loading.value || selfWorks.value?.loading === true)
const { bodies, requestBody, retainBodies } = usePelicanBodies(getShowcaseItem)
const preview = ref<{ group: PelicanShowcaseGroup; item: PelicanShowcaseItem } | null>(null)
const confirmingRemove = ref(false)
const removing = ref(false)
const showApiDialog = ref(false)

let alive = true
let loadController: AbortController | null = null

const groups = computed(() => (view.value?.enabled ? view.value.groups : []))
const apiItemId = computed(() => groups.value.find((group) => group.items.length)?.items[0]?.id)
const previewTitle = computed(() =>
  preview.value
    ? t('pelicanShowcase.previewTitle', { group: preview.value.group.name, model: preview.value.item.model_id || '—' })
    : ''
)
function startTest(source?: SelfSource) {
  if (selfEnabled.value) selfTest.value = { source }
}

function stationTest(group: PelicanShowcaseGroup, item: PelicanShowcaseItem) {
  closePreview()
  startTest({ kind: 'station', group: group.name, item })
}

function submitted() {
  selfTest.value = null
  section.value = 'mine'
  refreshKey.value++
  appStore.showSuccess(t('pelicanTests.self.submitted'))
}

function refresh() {
  void load()
  selfWorks.value?.refresh()
}

async function load() {
  loadController?.abort()
  const controller = new AbortController()
  loadController = controller
  loading.value = true
  try {
    const next = await getShowcase({ signal: controller.signal })
    if (!alive || controller.signal.aborted) return
    if (!Array.isArray(next?.groups) || next.groups.some(group => !Array.isArray(group?.items))) {
      throw new TypeError('Invalid showcase response')
    }
    loadFailed.value = false
    view.value = next
    if (!selfEnabled.value) {
      section.value = 'station'
      selfTest.value = null
    }
    const kept = new Set(groups.value.flatMap(group => group.items.map(item => item.id)))
    retainBodies(kept)
    if (preview.value && !kept.has(preview.value.item.id)) closePreview()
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
      const group = groups.value.find(g => g.id === target.group.id)
      if (group) group.items = group.items.filter(item => item.id !== target.item.id)
      delete bodies[target.item.id]
      closePreview()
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
