<template>
  <div class="grid min-w-0 gap-6">
    <fieldset class="min-w-0" tabindex="-1" data-field="groups">
      <legend class="input-label">
        {{ t('admin.channels.form.groups') }} *
        <span v-if="section.group_ids.length" class="font-normal text-ink-muted">{{ t('admin.channels.form.selectedCount', { count: section.group_ids.length }) }}</span>
      </legend>
      <div v-if="available.length" class="choice-list">
        <label v-for="group in available" :key="group.id">
          <input v-model="section.group_ids" type="checkbox" :value="group.id" :disabled="owners.has(group.id)" />
          <span class="flex flex-1 flex-wrap items-center justify-between gap-x-2">
            <strong>{{ group.name }}</strong>
            <span class="text-sm">{{ t('admin.groups.rateAndAccounts', { rate: group.rate_multiplier, count: group.account_count ?? 0 }) }}</span>
            <span v-if="owners.has(group.id)" class="basis-full text-sm">{{ t('admin.channels.form.inOtherChannel', { name: owners.get(group.id) }) }}</span>
          </span>
        </label>
      </div>
      <p v-else class="input-hint">{{ t('admin.channels.form.noGroupsAvailable') }}</p>
    </fieldset>

    <SwitchField
      v-if="webSearch && webSearchPlatforms.has(section.platform)" v-model="section.web_search_emulation"
      :label="t('admin.channels.form.webSearchEmulation')" :hint="t('admin.channels.form.webSearchEmulationHint')"
    />
    <template v-if="section.platform === 'openai'">
      <SwitchField v-model="section.codex_image_generation_bridge" :label="t('admin.channels.form.codexImageGenerationBridge')" :hint="t('admin.channels.form.codexImageGenerationBridgeHint')" />
      <CodexVideoReadSettings v-model:mode="section.codex_video_read_bridge" :user-id="auth.user?.id" scope="channel" />
    </template>
    <SwitchField
      v-if="section.platform === 'anthropic'" v-model="section.bedrock_cc_compat"
      :label="t('admin.channels.form.bedrockCCCompat')" :hint="t('admin.channels.form.bedrockCCCompatHint')"
    />

    <section class="min-w-0 space-y-2" tabindex="-1" data-field="mapping">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <AppHeading variant="minor" as="h3">{{ t('admin.channels.form.modelMapping') }}</AppHeading>
        <button type="button" class="btn btn-tonal btn-sm min-h-11" :aria-label="`${t('common.add')} · ${t('admin.channels.form.modelMapping')}`" @click="addMapping">
          + {{ t('common.add') }}
        </button>
      </div>
      <p v-if="!section.mappings.length" class="input-hint">{{ t('admin.channels.form.noMappingRules') }}</p>
      <div v-for="(mapping, index) in section.mappings" :key="index" class="mapping-row">
        <label v-for="(label, field) in mappingFields" :key="field" class="min-w-0">
          <span class="input-label">{{ t(label) }}</span>
          <input v-model="mapping[field]" class="input" :required="field === 'source'" :pattern="field === 'source' ? '.*\\S.*' : undefined" :placeholder="t(label)" />
        </label>
        <button type="button" class="btn btn-ghost btn-icon" :aria-label="`${t('consoleFields.remove')} ${mapping.source}`" @click="section.mappings.splice(index, 1)">
          <Icon name="trash" size="sm" />
        </button>
      </div>
    </section>

    <ChannelPricingFields v-model="section.pricing" :platform="section.platform" tabindex="-1" data-field="pricing">
      <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.channelPricingTransfer" :user-id="auth.user?.id" />
      <button type="button" class="btn btn-ghost btn-sm min-h-11" @click="exportPricing">{{ t('admin.channels.pricingTransfer.export') }}</button>
      <PricingImportButton class="btn-sm" :label="t('admin.channels.pricingTransfer.import')" :disabled="busy" @pick="importPricing" />
      <button v-if="supportsPricingModelSync(section.platform)" type="button" class="btn btn-secondary btn-sm min-h-11 whitespace-normal" :disabled="busy" @click="syncModels">
        {{ t(syncing ? 'admin.channels.form.syncingModels' : 'admin.channels.form.syncLatestModels') }}
      </button>
    </ChannelPricingFields>
    <ChannelStatsRules v-model="section.rules" :platform="section.platform" :groups="selectedGroups" tabindex="-1" data-field="rules" />
    <ConfirmDialog
      v-if="pending" :show="true" :title="t('admin.channels.pricingTransfer.import')"
      :message="t('admin.channels.pricingTransfer.confirm', { count: pending.length, platform: section.platform })"
      @confirm="replacePricing" @cancel="pending = undefined"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { adminAPI } from '@/api/admin'
import type { AdminGroup } from '@/types'
import type { PricingFormEntry } from '@/components/admin/channel/types'
import CodexVideoReadSettings from '@/components/account/CodexVideoReadSettings.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import Icon from '@/components/icons/Icon.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { supportsPricingModelSync } from '@/constants/platformCatalog'
import { extractApiErrorMessage } from '@/utils/apiError'
import { parseChannelPricing, serializeChannelPricing } from '@/views/admin/channelPricingTransfer'
import SwitchField from '@/components/common/SwitchField.vue'
import ChannelPricingFields from './ChannelPricingFields.vue'
import ChannelStatsRules from './ChannelStatsRules.vue'
import PricingImportButton from './PricingImportButton.vue'
import { pricingEntry, webSearchPlatforms, type PlatformSection } from './channelForm'
import { downloadPricing, readPricingFile, usePricingFiles } from './pricingFiles'

const props = defineProps<{ groups: AdminGroup[]; owners: Map<number, string>; webSearch: boolean }>()
const section = defineModel<PlatformSection>({ required: true })
const busy = defineModel<boolean>('busy', { required: true })
const { t } = useI18n()
const auth = useAuthStore()
const app = useAppStore()
const { report } = usePricingFiles()
const available = computed(() => props.groups.filter(group => group.platform === section.value.platform || group.platform === 'composite'))
const selectedGroups = computed(() => {
  const names = new Map(available.value.map(group => [group.id, group.name]))
  return section.value.group_ids.map(id => ({ id, name: names.get(id) ?? `#${id}` }))
})
const mappingFields = { source: 'admin.channels.form.mappingSource', target: 'admin.channels.form.mappingTarget' }
function addMapping() {
  const sources = new Set(section.value.mappings.map(row => row.source.trim()))
  let index = 1
  while (sources.has(`model-${index}`)) index++
  section.value.mappings.push({ source: `model-${index}`, target: '' })
}

const pending = shallowRef<PricingFormEntry[]>()
const syncing = ref(false)
let running = false
onScopeDispose(() => {
  if (running) busy.value = false
  running = false
})
async function run(action: () => Promise<void>) {
  if (running || busy.value) return
  running = busy.value = true
  try { await action() }
  finally {
    if (running) busy.value = false
    running = false
  }
}
function exportPricing() {
  const { platform, pricing } = section.value
  try { downloadPricing(serializeChannelPricing(platform, pricing, t), `channel-pricing-${platform}.json`) }
  catch (error) { report(error) }
}
function importPricing(file: File) {
  return run(async () => {
    try {
      const text = await readPricingFile(file)
      if (running) pending.value = parseChannelPricing(text, section.value.platform, t)
    } catch (error) {
      if (running) report(error)
    }
  })
}
function replacePricing() {
  if (!pending.value) return
  section.value.pricing = pending.value
  pending.value = undefined
  app.showSuccess(t('admin.channels.pricingTransfer.imported'))
}
function syncModels() {
  return run(async () => {
    syncing.value = true
    try {
      const { models } = await adminAPI.channels.syncPricingModels(section.value.platform)
      if (!running) return
      const existing = new Set(section.value.pricing.flatMap(entry => entry.models))
      const added = [...new Set(models)].filter(model => !existing.has(model))
      if (!added.length) {
        app.showSuccess(t('admin.channels.form.syncModelsAlreadyUpToDate'))
        return
      }
      section.value.pricing.push({ ...pricingEntry(), models: added })
      app.showSuccess(t('admin.channels.form.syncModelsSuccess', { count: added.length }))
    } catch (error) {
      if (running) app.showError(extractApiErrorMessage(error, t('admin.channels.form.syncModelsError')))
    } finally {
      syncing.value = false
    }
  })
}
</script>

<style scoped>
.mapping-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 10px; }
.mapping-row button { grid-column: 2; grid-row: 1; }
@media (max-width: 639px) {
  .mapping-row label { grid-column: 1; }
}
@media (min-width: 640px) {
  .mapping-row { grid-template-columns: repeat(2, minmax(0, 1fr)) auto; }
  .mapping-row button { grid-column: 3; }
}
</style>
