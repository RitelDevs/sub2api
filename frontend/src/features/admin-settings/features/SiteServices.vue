<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  SUPPORT_TICKET_CATEGORY_MAX,
  SUPPORT_TICKET_MAX_CATEGORIES,
  SUPPORT_TICKET_MAX_OPEN_LIMIT,
  SUPPORT_TICKET_NOTICE_MAX,
} from '@/api/supportTickets'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import Icon from '@/components/icons/Icon.vue'
import {
  SITE_BILLING_MODES,
  SITE_BILLING_MODE_I18N_KEYS,
  billingModeToSettings,
  resolveSiteBillingMode,
  type SiteBillingMode,
} from '@/utils/siteBillingMode'
import type { SettingsForm } from '../settingsForm'
import { useFeatureCopy } from './featureCopy'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const copy = useFeatureCopy()
const fieldLabelScope = useId()
const tickets = 'admin.settings.features.supportTickets'
const billing = 'admin.settings.features.siteBillingMode'
const siteBillingMode = computed<SiteBillingMode>({
  get: () => resolveSiteBillingMode(form),
  set: mode => { Object.assign(form, billingModeToSettings(mode)) },
})
const billingOptions = computed(() => SITE_BILLING_MODES.map(value => ({
  value, label: t(`${billing}.options.${SITE_BILLING_MODE_I18N_KEYS[value]}`),
})))
</script>

<template>
  <SettingsSection :title="copy('services')">
    <section aria-labelledby="settings-section-features-plugin-management">
      <AppHeading id="settings-section-features-plugin-management" as="h3" variant="subsection" tabindex="-1">
        {{ t('admin.settings.features.pluginManagement.title') }}
      </AppHeading>
      <SwitchField
        v-model="form.plugin_management_enabled" class="mt-2"
        :label="t('admin.settings.features.pluginManagement.enabled')"
        :hint="t('admin.settings.features.pluginManagement.enabledHint')"
      />
    </section>
    <section data-testid="support-ticket-settings" aria-labelledby="settings-section-features-support-tickets" class="space-y-4">
      <div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <AppHeading id="settings-section-features-support-tickets" as="h3" variant="subsection" tabindex="-1">
            {{ t(`${tickets}.title`) }}
          </AppHeading>
          <RouterLink v-if="form.support_ticket_enabled" class="btn btn-secondary btn-sm" to="/admin/support-tickets">
            {{ t(`${tickets}.openPage`) }}
          </RouterLink>
        </div>
        <SwitchField
          id="support-ticket-enabled" v-model="form.support_ticket_enabled" class="mt-2"
          :label="t(`${tickets}.enabled`)" :hint="t(`${tickets}.enabledHint`)"
        />
      </div>
      <template v-if="form.support_ticket_enabled">
        <fieldset data-testid="support-ticket-categories">
          <legend :id="`field-${fieldLabelScope}-130`" class="input-label">{{ t(`${tickets}.categories`) }}</legend>
          <div class="grid gap-2 md:grid-cols-2">
            <div v-for="(category, index) in form.support_ticket_config.categories" :key="index" class="flex min-w-0 items-center gap-1">
              <input
                v-model="form.support_ticket_config.categories[index]" class="input min-w-0 flex-1"
                :maxlength="SUPPORT_TICKET_CATEGORY_MAX" :placeholder="t(`${tickets}.categoryPlaceholder`)"
                :aria-label="`${t(`${tickets}.categoryPlaceholder`)} ${index + 1}`"
              />
              <button
                type="button" class="btn btn-ghost btn-sm min-h-11 min-w-11"
                :aria-label="`${t(`${tickets}.removeCategory`)} ${category || index + 1}`"
                @click="form.support_ticket_config.categories.splice(index, 1)"
              >
                <Icon name="x" size="sm" aria-hidden="true" />
              </button>
            </div>
            <button
              v-if="form.support_ticket_config.categories.length < SUPPORT_TICKET_MAX_CATEGORIES"
              type="button" class="btn btn-secondary justify-self-start" data-testid="support-ticket-add-category"
              @click="form.support_ticket_config.categories.push('')"
            >
              <Icon name="plus" size="sm" aria-hidden="true" /> {{ t(`${tickets}.addCategory`) }}
            </button>
          </div>
          <p class="input-hint">{{ t(`${tickets}.categoriesHint`, { max: SUPPORT_TICKET_MAX_CATEGORIES, length: SUPPORT_TICKET_CATEGORY_MAX }) }}</p>
        </fieldset>
        <div>
          <label for="support-ticket-max-open" class="input-label">{{ t(`${tickets}.maxOpen`) }}</label>
          <input
            id="support-ticket-max-open" v-model.number="form.support_ticket_config.max_open_per_user"
            class="input max-w-40" type="number" min="1" :max="SUPPORT_TICKET_MAX_OPEN_LIMIT" step="1" required
          />
          <p class="input-hint">{{ t(`${tickets}.maxOpenHint`, { max: SUPPORT_TICKET_MAX_OPEN_LIMIT }) }}</p>
        </div>
        <div>
          <label for="support-ticket-notice" class="input-label">{{ t(`${tickets}.notice`) }}</label>
          <textarea
            id="support-ticket-notice" v-model="form.support_ticket_config.notice" rows="3" class="input"
            :maxlength="SUPPORT_TICKET_NOTICE_MAX" :placeholder="t(`${tickets}.noticePlaceholder`)"
          />
          <p class="input-hint">{{ t(`${tickets}.noticeHint`, { max: SUPPORT_TICKET_NOTICE_MAX }) }}</p>
        </div>
      </template>
    </section>
  </SettingsSection>

  <SettingsSection anchor="settings-section-features-site-billing-mode" :title="t(`${billing}.title`)" :description="t(`${billing}.description`)">
    <fieldset>
      <legend :id="`field-${fieldLabelScope}-caption-1`" class="input-label">{{ t(`${billing}.label`) }}</legend>
      <SegmentedControl
        v-model="siteBillingMode" :aria-labelledby="`field-${fieldLabelScope}-caption-1`"
        :options="billingOptions" :label="t(`${billing}.label`)" test-id-prefix="settings-billing-mode"
      />
      <p class="input-hint">{{ t(`${billing}.hints.${SITE_BILLING_MODE_I18N_KEYS[siteBillingMode]}`) }}</p>
    </fieldset>
  </SettingsSection>
</template>
