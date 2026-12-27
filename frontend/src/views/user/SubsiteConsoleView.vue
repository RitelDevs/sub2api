<template>
  <SubsitePage section="settings" :loading="!loaded && busy" :busy="busy || !!opening?.submitting" :site="site" :error="error" @refresh="load">
    <template v-if="!site && config">
      <SubsiteOpeningForm v-if="config.enabled" ref="opening" :config="config" :busy="busy" @opened="opened" />
      <div v-else class="card"><EmptyState icon="home" shape="arch" tone="orange" :title="t('common.disabled')" /></div>
    </template>

    <template v-else-if="site">
      <div class="flex flex-wrap items-center gap-4">
        <BrandShape :shape="mark.shape" :tone="mark.tone" :size="64" class="font-heading text-2xl font-semibold" aria-hidden="true">{{ [...savedName][0] }}</BrandShape>
        <div class="min-w-0">
          <AppHeading as="h2" variant="section" class="truncate">{{ savedName }}</AppHeading>
          <SubsiteStatus class="mt-1" :site="site" />
        </div>
      </div>
      <ConsoleTabs id="subsite-console" v-model="tab" :label="t('companySites.title')" :items="tabs" />

      <form v-if="tab === 'brand'" id="subsite-console-panel-brand" role="tabpanel" aria-labelledby="subsite-console-tab-brand" class="card card-body" @submit.prevent="saveBrand">
        <fieldset class="grid min-w-0 gap-5 sm:grid-cols-2" :disabled="locked">
          <label><span class="input-label">{{ t('companySites.name') }}</span><input v-model="site.site_name" required maxlength="100" class="input" :aria-invalid="!validName(site.site_name)" />
            <span v-if="!validName(site.site_name)" class="input-error-text">{{ t('companySites.opening.invalidName') }}</span>
          </label>
          <label><span class="input-label">{{ t('companySites.subtitle') }}</span><input v-model="site.site_subtitle" maxlength="200" class="input" /></label>
          <SubsiteLogoField v-model="site.logo_url" v-model:invalid="invalidLogo" :label="t('companySites.logo')" />
          <label><span class="input-label">{{ t('companySites.contact') }}</span><input v-model.trim="site.contact_url" type="url" class="input" placeholder="https://" :aria-invalid="!validBrandUrl(site.contact_url)" />
            <span v-if="!validBrandUrl(site.contact_url)" class="input-error-text">{{ t('companySites.invalidContact') }}</span>
          </label>
          <label class="sm:col-span-2"><span class="input-label">{{ t('companySites.footer') }}</span><input v-model="site.footer_text" maxlength="500" class="input" /></label>
          <button class="btn btn-primary justify-self-end max-sm:w-full sm:col-span-2" :disabled="!canSaveBrand">{{ t('common.save') }}</button>
        </fieldset>
      </form>

      <section v-else id="subsite-console-panel-domains" role="tabpanel" aria-labelledby="subsite-console-tab-domains" class="grid min-w-0 gap-4">
        <form class="flex flex-wrap gap-3" @submit.prevent="addDomain">
          <label class="min-w-0 flex-1 basis-60 sm:max-w-md">
            <span class="sr-only">{{ t('companySites.domain') }}</span>
            <input v-model.trim="domain" :disabled="locked" required class="input" placeholder="ai.example.com" :aria-invalid="!!domain && !validDomain(domain)" />
            <span v-if="domain && !validDomain(domain)" class="input-error-text">{{ t('companySites.opening.invalidDomain') }}</span>
          </label>
          <button class="btn btn-primary max-sm:w-full" :disabled="locked || !validDomain(domain)">{{ t('companySites.addDomain') }}</button>
        </form>
        <ul v-if="domains.length" class="segmented">
          <li v-for="item in domains" :key="item.id" class="px-5 py-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="min-w-0">
                <p class="break-all font-semibold">{{ item.domain }}</p>
                <p v-if="item.kind === 'platform' || item.kind === 'custom'" class="text-sm text-ink-muted">
                  {{ t(item.kind === 'platform' ? 'companySites.opening.domainPlatform' : 'companySites.opening.domainCustom') }}
                </p>
              </div>
              <span class="flex items-center gap-3">
                <StatusBadge :status="item.status" :tone="domainTone[item.status]" :label="domainStatus(item.status)" />
                <button v-if="item.status === 'pending' || item.status === 'revoked'" type="button" class="btn btn-secondary btn-sm" :disabled="locked || item.status === 'revoked'" @click="verify(item.id)">{{ t('companySites.verify') }}</button>
              </span>
            </div>
            <div v-if="item.status === 'pending' && item.verification_token" class="mt-3 grid gap-2">
              <p class="text-ink-muted">{{ t('companySites.dnsHint') }}</p>
              <dl class="grid gap-x-4 gap-y-2 rounded-[18px] bg-surface-3 px-5 py-4 sm:grid-cols-[auto_minmax(0,1fr)]">
                <template v-for="record in txtRecord(item)" :key="record.label">
                  <dt class="text-ink-muted">{{ record.label }}</dt>
                  <dd class="flex min-w-0 items-center gap-2"><code class="min-w-0 break-all">{{ record.value }}</code><button v-if="record.copy" type="button" class="btn btn-ghost btn-sm shrink-0" :aria-label="`${t('common.copy')} ${record.label}`" @click="copyToClipboard(record.value)"><Icon name="copy" size="sm" /></button></dd>
                </template>
              </dl>
            </div>
            <p v-else-if="item.kind !== 'platform' && (item.status === 'verified' || item.status === 'active')" class="mt-1 text-sm text-ink-muted">{{ t('companySites.tlsHint') }}</p>
          </li>
        </ul>
        <div v-else class="card"><EmptyState icon="globe" shape="cookie9" tone="blue" :title="t('companySites.noDomains')" /></div>
      </section>
    </template>
  </SubsitePage>
</template>

<script setup lang="ts">
import SubsitePage from '@/components/user/subsite/SubsitePage.vue'
import { validBrandUrl, validDomain, validName } from '@/components/user/subsite/validation'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import ConsoleTabs from '@/components/common/ConsoleTabs.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import StatusBadge, { type BadgeTone } from '@/components/common/StatusBadge.vue'
import SubsiteLogoField from '@/features/subsites/SubsiteLogoField.vue'
import SubsiteOpeningForm from '@/features/subsites/SubsiteOpeningForm.vue'
import SubsiteStatus from '@/features/subsites/SubsiteStatus.vue'
import Icon from '@/components/icons/Icon.vue'
import { markFor } from '@/brand/shapes'
import { useClipboard } from '@/composables/useClipboard'
import {
  subsitesAPI, type Subsite, type SubsiteDomain,
  type SubsiteOpeningConfig, type SubsiteOpeningResult,
} from '@/api/subsites'
import { extractTeamErrorMessage } from '@/utils/teamFormat'
import { useAppStore } from '@/stores'

const { t } = useI18n()
const appStore = useAppStore()
const { copyToClipboard } = useClipboard()
const site = ref<Subsite | null>(null)
const savedName = ref('')
const tab = ref('brand')
const config = ref<SubsiteOpeningConfig | null>(null)
const loaded = computed(() => Boolean(site.value || config.value))
const opening = ref<InstanceType<typeof SubsiteOpeningForm> | null>(null)
const domain = ref('')
const busy = ref(false)
const error = ref('')
const domains = ref<SubsiteDomain[]>([])
const invalidLogo = ref(false)
const locked = computed(() => busy.value || site.value?.status === 'closed')
const canSaveBrand = computed(() => site.value && validName(site.value.site_name) && !invalidLogo.value && validBrandUrl(site.value.contact_url))

const mark = computed(() => markFor(savedName.value))
const tabs = computed(() => ['brand', 'domains'].map(key => ({ key, label: t(`companySites.${key}`) })))
const domainTone: Record<string, BadgeTone> = { active: 'success', verified: 'info', pending: 'warning', revoked: 'neutral' }
const domainStatus = (status: string) => ['pending', 'verified', 'active', 'revoked'].includes(status) ? t(`companySites.domainStatus.${status}`) : status
const txtRecord = (item: SubsiteDomain) => [
  { label: t('companySites.recordType'), value: 'TXT', copy: false },
  { label: t('companySites.recordName'), value: `_sub2api-verification.${item.domain}`, copy: true },
  { label: t('companySites.recordValue'), value: item.verification_token ?? '', copy: true },
]
async function action(fn: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await fn() } catch (cause) { error.value = extractTeamErrorMessage(cause, t('common.error')) } finally { busy.value = false }
}
// The list omits verification tokens. Only carry them forward for the same pending domain.
function updateDomains(rows: SubsiteDomain[]) {
  const pending = new Map(domains.value.map(item => [item.id, item]))
  domains.value = rows.map(item => {
    const previous = pending.get(item.id)
    if (item.status !== 'pending' || item.verification_token || previous?.domain !== item.domain) return item
    return { ...item, verification_token: previous.verification_token }
  })
}
const load = () => action(async () => {
  const [next] = await subsitesAPI.list()
  if (next) {
    if (site.value?.id !== next.id) {
      domains.value = []
      domain.value = ''
      tab.value = 'brand'
    }
    site.value = next
    config.value = null
    savedName.value = next.site_name
    updateDomains(await subsitesAPI.domains(next.id))
  } else {
    const [policy, settings] = await Promise.all([subsitesAPI.openingConfig(), appStore.fetchPublicSettings()])
    if (!Number.isFinite(policy?.opening_fee) || (!settings && !appStore.cachedPublicSettings)) {
      throw new Error(t('common.unknownError'))
    }
    config.value = policy
    site.value = null
    domains.value = []
    domain.value = ''
  }
})
const opened = (result: SubsiteOpeningResult) => action(async () => {
  // Opening has committed. Even if a follow-up read fails, keep the site and its TXT receipt.
  site.value = result.site
  savedName.value = result.site.site_name
  domains.value = result.domain ? [result.domain] : []
  tab.value = result.domain?.verification_token ? 'domains' : 'brand'
  config.value = null
  appStore.showSuccess(t('companySites.opening.submitted'))
  if (!result.domain) updateDomains(await subsitesAPI.domains(result.site.id))
})
const saveBrand = () => action(async () => {
  if (!site.value || site.value.status === 'closed' || !canSaveBrand.value) return
  const { site_name, site_subtitle, logo_url, contact_url, footer_text } = site.value
  await subsitesAPI.brand(site.value.id, { site_name: site_name.trim(), site_subtitle, logo_url, contact_url, footer_text })
  site.value.site_name = savedName.value = site_name.trim()
  appStore.showSuccess(t('common.saved'))
})
const addDomain = () => action(async () => {
  if (!site.value || site.value.status === 'closed' || !validDomain(domain.value)) return
  const added = await subsitesAPI.addDomain(site.value.id, domain.value)
  domains.value.push(added)
  domain.value = ''
  updateDomains(await subsitesAPI.domains(site.value.id))
})
const verify = (id: number) => action(async () => {
  const item = domains.value.find(row => row.id === id)
  if (!site.value || site.value.status === 'closed' || item?.status !== 'pending') return
  await subsitesAPI.verify(site.value.id, id)
  delete item.verification_token
  updateDomains(await subsitesAPI.domains(site.value.id))
})
onMounted(load)
</script>
