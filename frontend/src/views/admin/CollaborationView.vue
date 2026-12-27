<template>
  <AppLayout :title="t('companySites.adminTitle')">
    <template #actions>
      <button v-if="settings" type="submit" form="collaboration-settings" class="btn btn-primary" :disabled="busy">{{ t('common.save') }}</button>
    </template>
    <div class="open-page">
      <p v-if="error" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-3 rounded-[22px] py-3 pl-5 pr-3">
        {{ error }}<button v-if="!settings" type="button" class="btn btn-secondary btn-sm" @click="action(load)">{{ t('common.retry') }}</button>
      </p>
      <LoadingRegion v-if="!settings && busy" class="grid gap-3.5"><div v-for="index in 2" :key="index" class="skeleton h-40 !rounded-[36px]"></div></LoadingRegion>
      <template v-if="settings">
        <CollaborationSettingsForm :initial="settings" :busy="busy" @save="saveSettings" />

        <CommissionPanel :sites="sites" @changed="refreshSites" />
        <AppHeading as="h2" variant="section" class="mt-4">{{ t('companySites.sites') }}</AppHeading>
        <ul v-if="sites.length" class="segmented">
          <li v-for="site in sites" :key="site.id" class="segmented-row flex-wrap justify-between">
            <div class="flex min-w-0 max-w-full items-center gap-4">
              <BrandShape v-bind="markFor(site.site_name)" :size="44" class="font-heading text-lg font-semibold" aria-hidden="true">{{ [...site.site_name][0] }}</BrandShape>
              <div class="grid min-w-0 gap-1">
                <div class="flex flex-wrap items-center gap-x-3">
                  <p class="truncate font-semibold">{{ site.site_name }}</p>
                  <span class="text-sm text-ink-muted">{{ t('companySites.owner') }} #{{ site.owner_user_id }}</span>
                </div>
                <SubsiteStatus :site="site" />
              </div>
            </div>
            <div class="flex gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
              <button v-if="site.status === 'active'" type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="status(site, 'suspended')">{{ t('companySites.suspend') }}</button>
              <button v-if="site.status !== 'active' && site.status !== 'closed'" type="button" class="btn btn-tonal btn-sm" :disabled="busy" @click="status(site, 'active')">{{ t('companySites.approve') }}</button>
              <button type="button" class="btn btn-secondary btn-sm" :disabled="busy" @click="selectSite(site)">{{ t('companySites.pricing') }}</button>
            </div>
          </li>
        </ul>
        <div v-else class="card"><EmptyState icon="globe" shape="arch" tone="orange" :title="t('companySites.noSites')" /></div>
      </template>
    </div>

    <BaseDialog :show="selected !== null" :title="selected?.site_name ?? ''" width="wide" @close="closeSite">
      <div class="grid gap-6">
        <SegmentedControl v-model="panel" :options="panels" :label="selected?.site_name ?? ''" class="justify-self-start" />
        <p v-if="error" role="alert" class="card-tone-orange rounded-[22px] px-5 py-3.5">{{ error }}</p>
        <form v-if="panel === 'pricing'" id="subsite-admin-form" class="grid gap-5 sm:grid-cols-2" @submit.prevent="authorizeGroup">
          <div class="sm:col-span-2">
            <label for="subsite-group" class="input-label">{{ t('companySites.group') }}</label>
            <Select id="subsite-group" v-model="groupId" :options="groupOptions" searchable :disabled="busy || selected?.status === 'closed'"
              :placeholder="t('companySites.selectGroup')" :aria-label="t('companySites.group')" />
            <p class="input-hint">{{ t('companySites.authorizeHint') }}</p>
          </div>
          <ul v-if="authorized.length" class="segmented sm:col-span-2">
            <li v-for="group in authorized" :key="group.group_id" class="flex flex-wrap justify-between gap-3 px-5 py-3 [overflow-wrap:anywhere]">
              <span>{{ group.group_name }}</span><span class="text-ink-muted">{{ group.display_name }}</span>
            </li>
          </ul>
        </form>
        <form v-else id="subsite-admin-form" class="grid gap-5 sm:grid-cols-2" @submit.prevent="settle">
          <label class="sm:col-span-2"><span class="input-label">{{ t('companySites.operation') }}</span><input v-model="operation" minlength="8" maxlength="128" required class="input" /></label>
          <label><span class="input-label">{{ t('companySites.settleStart') }}</span><input v-model="start" type="datetime-local" required class="input" /></label>
          <label><span class="input-label">{{ t('companySites.settleEnd') }}</span><input v-model="end" type="datetime-local" required class="input" /></label>
          <p v-if="invalidRange" role="alert" class="input-error-text sm:col-span-2">{{ t('dates.invalidRange') }}</p>
          <p class="input-hint !mt-0 sm:col-span-2">{{ t('companySites.settleHint') }}</p>
        </form>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeSite">{{ t('common.close') }}</button>
        <button type="submit" form="subsite-admin-form" class="btn btn-primary" :disabled="busy || (panel === 'pricing' ? !canAuthorize : invalidRange)">{{ panel === 'pricing' ? t('companySites.authorizeGroup') : t('companySites.settle') }}</button>
      </template>
    </BaseDialog>
    <TotpStepUpDialog :controller="stepUp" />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import Select from '@/components/common/Select.vue'
import CollaborationSettingsForm from '@/features/subsites/CollaborationSettingsForm.vue'
import SubsiteStatus from '@/features/subsites/SubsiteStatus.vue'
import { markFor } from '@/brand/shapes'
import CommissionPanel from '@/components/user/subsite/CommissionPanel.vue'
import { adminSubsitesAPI, type CollaborationSettings } from '@/api/admin/subsites'
import { getAll as getGroups } from '@/api/admin/groups'
import type { Subsite, SubsiteGroup } from '@/api/subsites'
import { useStepUp, isStepUpCancelled } from '@/composables/useStepUp'
import { useAppStore } from '@/stores'
import { extractTeamErrorMessage } from '@/utils/teamFormat'

const { t } = useI18n()
const app = useAppStore()
const stepUp = useStepUp()
const settings = ref<CollaborationSettings | null>(null)
const busy = ref(false)
const error = ref('')
const sites = ref<Subsite[]>([])
const selected = ref<Subsite | null>(null)
const panel = ref<'pricing' | 'settle'>('pricing')
const groups = ref<{ id: number; name: string }[]>([])
const authorized = ref<SubsiteGroup[]>([])
const groupId = ref<number | null>(null)
const operation = ref('')
const start = ref('')
const end = ref('')

const panels = computed(() => [
  { value: 'pricing' as const, label: t('companySites.pricing') },
  { value: 'settle' as const, label: t('companySites.settle') },
])
const groupOptions = computed(() => {
  const existing = new Set(authorized.value.map(group => group.group_id))
  return groups.value.map(group => ({ value: group.id, label: group.name, disabled: existing.has(group.id) }))
})
const canAuthorize = computed(() => selected.value && selected.value.status !== 'closed' &&
  groupOptions.value.some(option => option.value === groupId.value && !option.disabled))

async function action(fn: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await fn() } catch (cause) { if (!isStepUpCancelled(cause)) error.value = extractTeamErrorMessage(cause, t('common.error')) } finally { busy.value = false }
}
async function load() {
  const [config, siteList] = await Promise.all([adminSubsitesAPI.settings(), adminSubsitesAPI.list()])
  settings.value = config
  sites.value = siteList
}
// Each endpoint has its own step-up and commit. Retry only unfinished writes.
let savedTeams: boolean | undefined
const saveSettings = ({ teams_enabled, ...policy }: CollaborationSettings) => action(async () => {
  if (!settings.value) return
  if (savedTeams !== teams_enabled) {
    await stepUp.run(() => adminSubsitesAPI.saveTeams(teams_enabled))
    savedTeams = teams_enabled
  }
  await stepUp.run(() => adminSubsitesAPI.saveSettings(policy))
  await app.fetchPublicSettings(true)
  app.showSuccess(t('common.saved'))
})
async function reloadSites() {
  sites.value = await adminSubsitesAPI.list()
}
const refreshSites = () => action(reloadSites)
const status = (site: Subsite, value: string) => action(async () => {
  await stepUp.run(() => adminSubsitesAPI.status(site.id, value))
  await reloadSites()
})
const selectSite = (site: Subsite) => action(async () => {
  const [catalog, existing] = await Promise.all([getGroups(), adminSubsitesAPI.groups(site.id)])
  groups.value = catalog
  authorized.value = existing
  groupId.value = null
  operation.value = ''
  start.value = ''
  end.value = ''
  panel.value = 'pricing'
  selected.value = site
})
function closeSite() { selected.value = null; error.value = '' }
const authorizeGroup = () => action(async () => {
  const site = selected.value
  const group = groupId.value
  if (!site || !group || !canAuthorize.value) return
  const { added } = await stepUp.run(() => adminSubsitesAPI.authorize(site.id, group))
  groupId.value = null
  if (selected.value !== site) return
  authorized.value = await adminSubsitesAPI.groups(site.id)
  if (selected.value !== site) return
  if (added > 0) app.showSuccess(t('common.saved'))
  else error.value = t('companySites.groupNotAdded')
})
const invalidRange = computed(() => !!start.value && !!end.value && new Date(end.value) <= new Date(start.value))
const settle = () => action(async () => {
  if (!selected.value || invalidRange.value) return
  const id = selected.value.id
  const data = { operation_id: operation.value, start: new Date(start.value).toISOString(), end: new Date(end.value).toISOString() }
  await stepUp.run(() => adminSubsitesAPI.settle(id, data))
  app.showSuccess(t('common.success'))
})
onMounted(() => action(load))
</script>
