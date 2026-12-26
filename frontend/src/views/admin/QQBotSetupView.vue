<template>
  <AppLayout>
    <template #actions><RouterLink to="/admin/qqbot/config" class="btn btn-secondary">{{ t('qqbot.simple.advanced') }}</RouterLink></template>
    <QQCommunityNav />
    <div class="open-page">
      <ol class="grid grid-cols-2 gap-1 sm:grid-cols-4">
        <li v-for="(label, index) in steps" :key="label" :aria-current="step === index ? 'step' : undefined"
          class="flex items-center gap-2 rounded-[22px] px-4 py-3 font-semibold" :class="step === index ? 'card-tone-primary' : 'bg-surface-2 text-ink-muted'">
          <span class="ritel-number-display">{{ index + 1 }}</span>{{ t('qqbot.simple.' + label) }}
        </li>
      </ol>
      <div v-if="busy && !form" class="skeleton h-72 !rounded-[36px]" role="status" :aria-label="t('common.loading')" />
      <p v-if="error" role="alert" class="rounded-[20px] card-tone-orange p-4">{{ error }} <button type="button" :disabled="busy" class="underline" @click="reload">{{ t('qqbot.simple.reload') }}</button></p>
      <p v-if="notice" role="status" class="rounded-[20px] bg-[var(--ritel-leaf-container)] text-[var(--ritel-on-leaf-container)] p-4">{{ notice }}</p>
      <p v-if="saved?.enabled" class="rounded-[20px] card-tone-orange p-4 text-sm">{{ t('qqbot.simple.liveHelp') }}</p>
      <p v-if="warning" role="alert" class="rounded-[20px] card-tone-orange p-4">{{ warning }}</p>
      <form v-if="form" ref="formElement" class="space-y-5" @submit.prevent="next">
        <fieldset :disabled="busy" class="min-w-0 space-y-5">
          <section v-if="step === 0" class="card space-y-4 p-6">
            <AppHeading as="h2" variant="section">{{ t('qqbot.simple.credentials') }}</AppHeading>
            <label class="block">App ID<input v-model.trim="form.app_id" class="input" required maxlength="128" data-testid="setup-app-id" /></label>
            <label class="block">App Secret<input v-model="form.app_secret" type="password" autocomplete="new-password" class="input" :required="!form.app_secret_set" :placeholder="t(form.app_secret_set ? 'qqbot.secretStored' : 'qqbot.secretEmpty')" data-testid="setup-secret" /></label>
            <label class="flex min-h-11 items-center gap-2 text-sm"><input v-model="form.sandbox" type="checkbox" />{{ t('qqbot.sandbox') }}</label>
            <p class="text-sm text-ink-muted">{{ t('qqbot.simple.callbackHelp') }}</p><code class="block break-all rounded-[20px] bg-surface-2 p-3 text-sm">{{ webhookURL }}</code>
          </section>
          <section v-if="step === 1" class="card space-y-5 p-6">
            <AppHeading as="h2" variant="section">{{ t('qqbot.simple.groupsAI') }}</AppHeading>
            <QQGroupPicker v-model="form.allowed_groups" :groups="knownGroups" :policies="form.group_policies" :label="t('qqbot.allowedGroups')" />
            <p class="text-sm text-ink-muted">{{ t('qqbot.simple.discoverHelp') }}</p>
            <button type="button" class="btn btn-secondary" @click="refreshGroups">{{ t('qqbot.simple.refreshGroups') }}</button>
            <details><summary class="min-h-11 py-2.5 text-sm">{{ t('qqbot.simple.manualGroups') }}</summary><textarea v-model="manualGroups" class="input mt-3" rows="3" /></details>
            <label class="flex min-h-11 items-center gap-2"><input :checked="!form.chat_disabled" type="checkbox" @change="form.chat_disabled = !($event.target as HTMLInputElement).checked" />{{ t('qqbot.simple.chatCapability') }}</label>
            <QQBotSiteAISettings v-if="!form.chat_disabled" ref="siteAISettings" v-model="form" v-model:quota="quota" v-model:regenerate="regenerateSiteKey" />
          </section>
          <section v-if="step === 2" class="card space-y-5 p-6">
            <AppHeading as="h2" variant="section">{{ t('qqbot.simple.capabilities') }}</AppHeading>
            <label class="flex min-h-11 items-center gap-2"><input :checked="!form.chat_disabled" type="checkbox" @change="form.chat_disabled = !($event.target as HTMLInputElement).checked" />{{ t('qqbot.simple.chatCapability') }}</label>
            <label class="flex min-h-11 items-center gap-2"><input v-model="form.image_enabled" type="checkbox" />{{ t('qqbot.images') }}</label>
            <QQBotImageAISettings v-if="form.image_enabled" ref="imageAISettings" v-model="form" v-model:quota="imageQuota" v-model:regenerate="regenerateImageSiteKey" :saved-group-id="saved?.image_site_group_id" />
            <label v-if="form.autonomous" class="flex min-h-11 items-center gap-2"><input v-model="autoChatEnabled" type="checkbox" :disabled="form.chat_disabled" />{{ t('qqbot.autonomous.title') }}</label>
            <p v-if="form.autonomous?.enabled" class="text-sm text-ink-muted">{{ t('qqbot.autonomous.simpleHelp') }} <RouterLink to="/admin/qqbot/config?tab=autonomous" class="text-[var(--ritel-primary)] underline">{{ t('qqbot.autonomous.workspaceTitle') }}</RouterLink></p>
            <label v-if="form.moderation" class="flex min-h-11 items-center gap-2"><input v-model="form.moderation.enabled" type="checkbox" />{{ t('qqbot.moderation.title') }}</label>
            <label v-if="form.moderation?.enabled" class="flex min-h-11 items-center gap-2 text-sm"><input v-model="form.moderation.inherit_groups" type="checkbox" />{{ t('qqbot.simple.inheritGroups') }}</label>
            <QQGroupPicker v-if="form.moderation?.enabled && !form.moderation.inherit_groups" v-model="form.moderation.groups" :groups="form.allowed_groups" :label="t('qqbot.moderation.groups')" />
            <p class="text-sm text-ink-muted">{{ t('qqbot.simple.permissions') }}</p>
            <details><summary class="min-h-11 py-2.5 text-sm">{{ t('qqbot.simple.usageLimits') }}</summary><div class="mt-3 grid gap-3 sm:grid-cols-2"><label v-for="item in limits" :key="item.key">{{ t('qqbot.' + item.label) }}<input v-model.number="form[item.key]" type="number" class="input" min="0" max="100000" step="1" required /></label></div></details>
            <p class="rounded-[20px] bg-surface-2 p-3 text-sm">{{ t('qqbot.simple.activitiesLater') }} <RouterLink to="/admin/qqbot/activities?tab=templates" class="text-[var(--ritel-primary)] underline">{{ t('qqbot.simple.templates') }}</RouterLink></p>
          </section>
          <section v-if="step === 3" class="space-y-4">
            <QQBotDiagnostics :key="diagnosticRevision" @ready="ready = $event" @busy="probing = $event" />
            <label class="flex items-start gap-2 text-sm"><input v-model="reviewed" type="checkbox" class="mt-1" />{{ t('qqbot.simple.reviewWarnings') }}</label>
            <button v-if="!saved?.enabled" type="button" class="btn btn-primary" :disabled="!ready || probing || !reviewed" data-testid="setup-enable" @click="enable">{{ t('qqbot.simple.enable') }}</button>
            <RouterLink v-else to="/admin/qqbot/overview" class="btn btn-primary">{{ t('qqbot.workspace.overview') }}</RouterLink>
          </section>
          <footer class="flex flex-wrap justify-between gap-3"><button v-if="step > 0" type="button" class="btn btn-secondary" :disabled="probing" @click="step--; ready = false">{{ t('qqbot.simple.back') }}</button><span v-else /><button v-if="step < 3" type="submit" class="btn btn-primary" data-testid="setup-next">{{ t(step === 0 ? 'qqbot.simple.saveCredentials' : step === 2 ? 'qqbot.simple.saveCheck' : 'qqbot.simple.next') }}</button></footer>
        </fieldset>
      </form>
    </div>
  </AppLayout>
</template>
<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import QQCommunityNav from '@/components/admin/qqbot/QQCommunityNav.vue'
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import { groupCandidates, parseGroupIds } from '@/components/admin/qqbot/groupSelection'
import QQGroupPicker from '@/components/admin/qqbot/QQGroupPicker.vue'
import QQBotSiteAISettings from '@/components/admin/qqbot/QQBotSiteAISettings.vue'
import QQBotImageAISettings from '@/components/admin/qqbot/QQBotImageAISettings.vue'
import QQBotDiagnostics from '@/components/admin/qqbot/QQBotDiagnostics.vue'
import { enableAutonomousChat } from '@/components/admin/qqbot/autonomousDefaults'
import { useQQDraft } from '@/components/admin/qqbot/useQQDraft'
import { cloneConfig, configSections, pickSection, type ConfigSection } from '@/components/admin/qqbot/configSections'
import { qqbotAPI, defaultAutonomousConfig, defaultModerationConfig, type QQBotConfig } from '@/api/qqbot'
const { t } = useI18n()
const form = ref<QQBotConfig>(), saved = ref<QQBotConfig>(), formElement = ref<HTMLFormElement>()
const siteAISettings = ref<InstanceType<typeof QQBotSiteAISettings>>()
const imageAISettings = ref<InstanceType<typeof QQBotImageAISettings>>()
const autoChatEnabled = computed({
 get: () => form.value?.autonomous?.enabled ?? false,
 set: enabled => {
  if (!form.value?.autonomous) return
  form.value.autonomous = enabled ? enableAutonomousChat(form.value.autonomous) : { ...form.value.autonomous, enabled: false }
 }
})
const regenerateSiteKey = ref(false)
const regenerateImageSiteKey = ref(false), imageQuota = ref(0)
const step = ref(0), quota = ref(0), busy = ref(false), probing = ref(false), ready = ref(false), reviewed = ref(false), diagnosticRevision = ref(0)
const error = ref(''), notice = ref(''), warning = ref(''), discovered = ref<string[]>([])
const { dirty, markSaved } = useQQDraft(() => form.value ? { config: form.value, regenerate: regenerateSiteKey.value, quota: quota.value, regenerateImage: regenerateImageSiteKey.value, imageQuota: imageQuota.value } : undefined)
const steps = ['credentials', 'groupsAI', 'capabilities', 'verify']
const limits = [{ key: 'daily_chat_limit', label: 'dailyChat' }, { key: 'total_daily_chat_limit', label: 'totalChat' }, { key: 'daily_image_limit', label: 'dailyImage' }, { key: 'total_daily_image_limit', label: 'totalImage' }] as const
const knownGroups = computed(() => groupCandidates(saved.value?.allowed_groups, discovered.value))
const manualGroups = computed({ get: () => form.value?.allowed_groups.join('\n') || '', set: value => { if (form.value) form.value.allowed_groups = parseGroupIds(value) } })
const webhookURL = computed(() => window.location.origin + '/api/v1/qqbot/webhook')
let alive = true, request = 0
function normalize(c: QQBotConfig): QQBotConfig { return { ...c, autonomous: { ...defaultAutonomousConfig(), ...c.autonomous }, moderation: { ...defaultModerationConfig(), ...c.moderation } } }
async function reload() { if (dirty.value && !window.confirm(t('qqbot.workspace.leaveConfirm'))) return; busy.value = true; error.value = ''; const seq = ++request; try { const c = normalize(await qqbotAPI.config()); if (!alive || seq !== request) return; saved.value = cloneConfig(c); form.value = cloneConfig(c); markSaved(); if (!c.app_id) { form.value.ai_connection = 'site'; form.value.autonomous!.inherit_groups = true; form.value.moderation!.inherit_groups = true } ready.value = false; reviewed.value = false; step.value = 0; await refreshGroups() } catch (e) { if (alive) error.value = (e as Error).message } finally { if (alive) busy.value = false } }
async function refreshGroups() { const identity = saved.value?.app_id; try { const r = await qqbotAPI.runtime(); if (alive && identity === saved.value?.app_id) discovered.value = r.groups.map(g => g.id) } catch (e) { if (alive) error.value = (e as Error).message } }
async function saveSections(sections: ConfigSection[]) {
  const pending = cloneConfig(form.value!)
  const previous = cloneConfig(saved.value!)
  const unsaved = (Object.keys(configSections) as ConfigSection[]).filter(section => !sections.includes(section) && JSON.stringify(pickSection(pending, section)) !== JSON.stringify(pickSection(previous, section)))
  const result = normalize(await qqbotAPI.saveSetup({ config: pending, sections, versions: saved.value?.section_versions || {}, site_quota: quota.value, regenerate_site_key: regenerateSiteKey.value, image_site_quota: imageQuota.value, regenerate_image_site_key: regenerateImageSiteKey.value }))
  if (!alive) return
  warning.value = result.setup_warning || ''
  if (sections.includes('chat')) regenerateSiteKey.value = false
  if (sections.includes('images')) regenerateImageSiteKey.value = false
  saved.value = cloneConfig(result)
  form.value = cloneConfig(result)
  markSaved()
  for (const section of unsaved) {
    Object.assign(form.value, pickSection(pending, section))
    if (previous.app_id === result.app_id && saved.value.section_versions) saved.value.section_versions[section] = previous.section_versions?.[section] || ''
  }

}
async function next() {
  if (busy.value || !form.value || !formElement.value?.reportValidity()) return
  if (step.value === 1 && siteAISettings.value && !siteAISettings.value.validate()) return
  if (step.value === 2 && imageAISettings.value && !imageAISettings.value.validate()) return
  error.value = ''; notice.value = ''; busy.value = true
  try {
    if (step.value === 0) { await saveSections(['connection']); await refreshGroups(); notice.value = t('qqbot.simple.credentialsSaved') }
    if (step.value === 1 && !form.value.allowed_groups.length) throw new Error(t('qqbot.simple.selectGroups'))
    if (step.value === 2) {
      if (form.value.chat_disabled && !form.value.site_group_id && !saved.value?.site_api_key_id) form.value.ai_connection = 'external'
      const sections = (Object.keys(configSections) as ConfigSection[]).filter(section => JSON.stringify(pickSection(form.value!, section)) !== JSON.stringify(pickSection(saved.value!, section)))
      if (regenerateSiteKey.value && !sections.includes('chat')) sections.push('chat')
      if (regenerateImageSiteKey.value && !sections.includes('images')) sections.push('images')
      if (sections.length) await saveSections(sections)
      ready.value = false; reviewed.value = false; diagnosticRevision.value++; notice.value = t('qqbot.simple.savedCheck')
    }
    if (alive) step.value++
  } catch (e) { if (alive) error.value = (e as Error).message } finally { if (alive) busy.value = false }
}
async function enable() {
  if (!ready.value || !reviewed.value || probing.value || busy.value || !form.value) return
  busy.value = true; error.value = ''
  try { form.value.enabled = true; await saveSections(['connection']); notice.value = t('qqbot.simple.enabled') }
  catch (e) { form.value.enabled = saved.value?.enabled || false; error.value = (e as Error).message; ready.value = false; diagnosticRevision.value++ }
  finally { busy.value = false }
}
watch(() => form.value?.chat_disabled, disabled => { if (disabled && form.value?.autonomous) form.value.autonomous.enabled = false })
onMounted(reload)
onBeforeUnmount(() => { alive = false; request++ })
</script>
