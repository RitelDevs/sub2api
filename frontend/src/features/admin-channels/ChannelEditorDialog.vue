<template>
  <BaseDialog
    :show="true" width="extra-wide" :title="t(channel ? 'admin.channels.editChannel' : 'admin.channels.createChannel')"
    :close-on-escape="!submitting" :show-close-button="!submitting" @close="close"
  >
    <div v-if="failed" role="alert" class="flex flex-wrap items-center gap-3">
      {{ t('admin.groups.failedToLoad') }}
      <button type="button" class="btn btn-secondary" @click="load">{{ t('common.retry') }}</button>
    </div>
    <LoadingSpinner v-else-if="!form" />
    <form v-else id="channel-form" ref="element" novalidate @submit.prevent="submit">
      <p v-if="draft" class="card-tone-primary mb-4 rounded-3xl p-4">
        {{ t('admin.channels.pricingTransfer.draftHint') }}
        <span v-if="remaining > 0">{{ t('admin.channels.pricingTransfer.remainingImports', { count: remaining }) }}</span>
      </p>
      <SegmentedControl
        v-if="tabs.length > 1" v-model="active" :label="t('admin.channels.form.platformConfig')" :options="tabs"
        :disabled="submitting" test-id-prefix="channel-tab" class="channel-tabs"
      >
        <template #default="{ option }">
          <PlatformIcon v-if="option.value !== 'basic'" :platform="option.value" size="xs" />
          {{ option.label }}
        </template>
      </SegmentedControl>
      <fieldset :disabled="submitting" class="min-w-0 pt-4">
        <ChannelBasicFields v-show="active === 'basic'" v-model="form" data-tab="basic" :platforms="platforms" :editing="!!channel" />
        <template v-for="(section, index) in form.platforms" :key="section.platform">
          <ChannelPlatformFields
            v-if="section.enabled && visited.has(section.platform)" v-show="active === section.platform"
            v-model="form.platforms[index]" v-model:busy="pricingBusy" :data-tab="section.platform"
            :groups="groups" :owners="owners" :web-search="webSearch"
          />
        </template>
      </fieldset>
    </form>
    <template #footer>
      <div class="flex flex-wrap justify-end gap-3">
        <button type="button" class="btn btn-secondary" :disabled="submitting" @click="close">{{ t('common.cancel') }}</button>
        <button type="submit" form="channel-form" class="btn btn-primary" :disabled="!form || submitting || pricingBusy">
          {{ t(submitting ? 'common.submitting' : channel ? 'common.update' : 'common.create') }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { Channel } from '@/api/admin/channels'
import type { AdminGroup } from '@/types'
import type { PricingBundle } from '@/views/admin/channelPricingBundle'
import { useAppStore } from '@/stores/app'
import { listPlatformIds } from '@/constants/platformCatalog'
import { platformLabel } from '@/utils/platformColors'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import ChannelBasicFields from './ChannelBasicFields.vue'
import ChannelPlatformFields from './ChannelPlatformFields.vue'
import { channelForm, channelRequest, type ChannelForm } from './channelForm'
import { validateChannel } from './channelValidation'

const props = defineProps<{
  channel?: Channel
  draft?: PricingBundle
  remaining: number
  visibleChannels: Channel[]
  submitting: boolean
}>()
const emit = defineEmits<{ close: []; submit: [request: ReturnType<typeof channelRequest>] }>()
const { t, te } = useI18n()
const app = useAppStore()
const element = ref<HTMLFormElement>()
const form = ref<ChannelForm>()
const groups = shallowRef<AdminGroup[]>([])
const owners = shallowRef(new Map<number, string>())
const failed = ref(false)
const webSearch = ref(false)
const pricingBusy = ref(false)
const active = ref('basic')
const visited = ref(new Set<string>())
const controller = new AbortController()
const { signal } = controller
onScopeDispose(() => controller.abort())

function platformName(platform: string) {
  const key = `admin.groups.platforms.${platform}`
  return te?.(key) === false ? platformLabel(platform) : t(key)
}
const platforms = computed(() => listPlatformIds().map(value => ({ value, label: platformName(value) })))
const tabs = computed(() => [
  { value: 'basic', label: t('admin.channels.form.basicSettings') },
  ...(form.value?.platforms ?? []).filter(s => s.enabled).map(s => ({ value: s.platform, label: platformName(s.platform) })),
])
watch(active, tab => visited.value.add(tab))

async function load() {
  failed.value = false
  try {
    const [available, channels] = await Promise.all([
      adminAPI.groups.getAll(undefined, signal),
      adminAPI.channels.list(1, 1000, undefined, { signal }).then(result => result.items).catch(() => props.visibleChannels),
    ])
    if (signal.aborted) return
    const conflicts = new Map<number, string>()
    for (const row of channels) {
      if (row.id === props.channel?.id) continue
      for (const id of row.group_ids ?? []) conflicts.set(id, row.name)
    }
    owners.value = conflicts
    groups.value = available
    form.value = channelForm(available, props.channel, props.draft)
    if (props.draft && !form.value.name) form.value.name = t('admin.channels.pricingTransfer.importedName')
    await nextTick()
    element.value?.querySelector<HTMLInputElement>('[data-field="name"]')?.focus()
  } catch {
    // An empty group lookup would lose platform bindings when updating an existing channel.
    if (!signal.aborted) failed.value = true
  }
}
onMounted(async () => {
  void load()
  try {
    const config = await adminAPI.settings.getWebSearchEmulationConfig()
    webSearch.value = config?.enabled === true && !!config.providers?.length
  } catch { webSearch.value = false }
})

function close() {
  if (!props.submitting) emit('close')
}
async function submit() {
  if (!form.value || props.submitting || pricingBusy.value) return
  const problem = validateChannel(form.value, t, platformName)
  if (problem) {
    app.showError(problem.message)
    active.value = problem.tab
    await nextTick()
    const panel = Array.from(element.value?.querySelectorAll<HTMLElement>('[data-tab]') ?? []).find(node => node.dataset.tab === problem.tab)
    panel?.querySelector<HTMLElement>(`[data-field="${problem.field}"]`)?.focus()
    return
  }
  // Reveal invalid native number inputs before asking the browser to focus them.
  const invalid = element.value?.querySelector<HTMLInputElement>('input:invalid, select:invalid, textarea:invalid')
  if (invalid) {
    active.value = invalid.closest<HTMLElement>('[data-tab]')?.dataset.tab ?? 'basic'
    await nextTick()
    const collapsed = invalid.closest('[inert]')
    if (collapsed) collapsed.parentElement?.querySelector<HTMLButtonElement>('[aria-expanded="false"]')?.click()
    await nextTick()
    invalid.reportValidity()
    return
  }
  emit('submit', channelRequest(form.value, props.channel))
}
</script>

<style scoped>
.channel-tabs { position: sticky; top: 0; z-index: 1; display: flex; padding-block: 6px; background: var(--ritel-bg); }
#channel-form :deep([data-field]) { scroll-margin-block-start: 4rem; }
</style>
