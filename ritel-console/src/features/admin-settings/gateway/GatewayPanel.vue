<script setup lang="ts">
import SettingsGroup from '../SettingsGroup.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import type { SettingsForm } from '../settingsForm'
import { useAuthStore } from '@/stores'
import { useI18n } from 'vue-i18n'
import { computed, ref } from 'vue'
import type { GatewayDraft } from './gatewayDraft'
import ServerlessSettings from '@/components/settings/ServerlessSettings.vue'
import GatewayResources from './GatewayResources.vue'
import FastPolicy from './FastPolicy.vue'
import ClientRules from './ClientRules.vue'
import SchedulingSettings from './SchedulingSettings.vue'
import ForwardingSettings from './ForwardingSettings.vue'
import ReasoningEffortFallback from './ReasoningEffortFallback.vue'
import WebSearchPanel from './WebSearchPanel.vue'
import UsageVisibility from './UsageVisibility.vue'

const props = defineProps<{ form: SettingsForm; edit: GatewayDraft; active: boolean }>()
const form = props.form
const authStore = useAuthStore()
const { t } = useI18n()
const serverlessSettings = ref<InstanceType<typeof ServerlessSettings>>()
const resources = ref<InstanceType<typeof GatewayResources>>()
const search = ref<InstanceType<typeof WebSearchPanel>>()
const editors = () => [resources.value, search.value, serverlessSettings.value]
const dirty = computed(() => editors().some(editor => editor?.dirty))
async function save() {
  const accepted = await resources.value?.save(async () => !search.value?.dirty || await search.value.save())
  if (!accepted || search.value?.dirty) return false
  if (serverlessSettings.value?.dirty) await serverlessSettings.value.save()
  return !dirty.value
}
function discard() { editors().forEach(editor => editor?.discard()) }
defineExpose({ dirty, save, discard, validate: () => resources.value?.validation })
</script>

<template>
  <SettingsGroup task="route">
    <SchedulingSettings :form="form" />
    <ServerlessSettings ref="serverlessSettings" managed :user-id="authStore.user?.id" />
  </SettingsGroup>
  <GatewayResources ref="resources">
    <FastPolicy :available="edit.fastPolicyLoaded" :policy="edit.fastPolicy" />
  </GatewayResources>
  <SettingsGroup task="clients">
    <ClientRules :form="form" :edit="edit" />
  </SettingsGroup>
  <SettingsGroup task="forward">
    <ReasoningEffortFallback v-model="form.reasoning_effort_fallback_enabled" v-model:effort="form.reasoning_effort_fallback_default" />
    <ForwardingSettings :form="form" :edit="edit" />
  </SettingsGroup>
  <SettingsGroup task="bridge">
    <div class="open-settings-section" data-testid="prism-browser-settings">
      <div class="px-6 py-4">
        <AppHeading variant="section" as="h2" class="text-ink">{{ t('consoleInline.prismBrowserBridge_a5d904') }}</AppHeading>
        <p class="mt-1 text-sm text-ink-muted">{{ t('consoleInline.chooseThePrismModelScopeForEach_23e3e8') }}</p>
      </div>
      <div class="settings-section-fields">
      <div class="space-y-4 p-6">
        <label class="block">
          <span class="mb-1 block text-sm text-ink-muted">{{ t('consoleInline.adapterBaseURL_0369c2') }}</span>
          <input v-model="form.prism_browser_base_url" class="input w-full" placeholder="http://127.0.0.1:8319/v1" />
        </label>
        <label class="block">
          <span class="mb-1 block text-sm text-ink-muted">{{ t('consoleInline.bridgeAPIKeyLeaveEmptyToKeep_05a85c') }}</span>
          <input v-model="form.prism_browser_api_key" type="password" autocomplete="new-password" class="input w-full" />
        </label>
        <p v-if="form.prism_browser_enabled && !form.prism_browser_api_key_configured" class="text-sm text-amber-600">{{ t('consoleInline.configureAnAdapterKeyWithAtLeast_8bf6e9') }}</p>
      </div>

      </div>
    </div>
    <WebSearchPanel ref="search" :active="active" />
  </SettingsGroup>
  <SettingsGroup task="usage">
    <UsageVisibility :form="form" />
  </SettingsGroup>
</template>
