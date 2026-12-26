<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import CcsImportSettings from '@/components/admin/CcsImportSettings.vue'
import QuickKeyDefaultSettings from '@/components/admin/QuickKeyDefaultSettings.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import ImageUpload from '@/components/common/ImageUpload.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Toggle from '@/components/common/Toggle.vue'
import { useConfirmation } from '@/composables/useConfirmation'
import type { SettingsForm } from '../settingsForm'
import CustomEndpoints from './CustomEndpoints.vue'
import CustomMenuEditor from './CustomMenuEditor.vue'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const tablePageSizeOptionsInput = defineModel<string>('tablePageSizeOptionsInput', { required: true })
const { t } = useI18n()
const fieldLabelScope = useId()
const currentOrigin = typeof window !== 'undefined' ? window.location.origin : ''
const ccsImportSettings = ref<InstanceType<typeof CcsImportSettings> | null>(null)
const ccsError = computed(() => ccsImportSettings.value?.validate())
const isEmbeddedHome = computed(() => /^https?:\/\//i.test(form.home_content.trim()))
const siteFields = [
  { field: 'site_name', id: 110, key: 'siteName' },
  { field: 'site_subtitle', id: 111, key: 'siteSubtitle' },
  { field: 'contact_info', id: 117, key: 'contactInfo' },
  { field: 'doc_url', id: 118, key: 'docUrl' },
] as const

// The panel stays mounted across tab switches. Dismiss a pending decision on navigation.
const route = useRoute()
const confirmation = useConfirmation(() => ({ active: true, identity: [route.query.tab, route.hash] }))
function confirmBackendMode() {
  const enabled = !form.backend_mode_enabled
  return confirmation.run({
    title: t('admin.settings.site.backendMode'),
    message: t('admin.settings.site.backendModeDescription'),
    confirmText: t('common.confirm'),
    danger: true,
  }, () => { form.backend_mode_enabled = enabled })
}

defineExpose({ validate: () => ccsImportSettings.value?.validate() })
</script>

<template>
    <section class="open-settings-section" aria-labelledby="settings-section-site">
      <header>
        <AppHeading id="settings-section-site" variant="section" as="h2" tabindex="-1">
          {{ t('admin.settings.site.title') }}
        </AppHeading>
        <button
          type="button" class="btn btn-sm mt-3" :class="form.backend_mode_enabled ? 'btn-accent' : 'btn-secondary'"
          :aria-pressed="form.backend_mode_enabled" @click="confirmBackendMode"
        >
          {{ t('admin.settings.site.backendMode') }} · {{ t(form.backend_mode_enabled ? 'common.enabled' : 'common.disabled') }}
        </button>
      </header>
      <div class="settings-section-fields space-y-6">
        <div class="grid gap-5 lg:grid-cols-2">
          <label v-for="field in siteFields" :key="field.field" class="min-w-0">
            <span :id="`field-${fieldLabelScope}-${field.id}`" class="input-label">{{ t(`admin.settings.site.${field.key}`) }}</span>
            <input
              v-model="form[field.field]" class="input" :type="field.field === 'doc_url' ? 'url' : 'text'"
              :class="{ 'font-mono text-sm': field.field === 'doc_url' }"
              :aria-labelledby="`field-${fieldLabelScope}-${field.id}`"
              :aria-describedby="`field-${fieldLabelScope}-${field.id}-hint`"
              :placeholder="t(`admin.settings.site.${field.key}Placeholder`)"
            />
            <span :id="`field-${fieldLabelScope}-${field.id}-hint`" class="input-hint block">{{ t(`admin.settings.site.${field.key}Hint`) }}</span>
          </label>
        </div>
        <fieldset class="min-w-0">
          <legend class="input-label">{{ t('admin.settings.site.siteLogo') }}</legend>
          <ImageUpload
            v-model="form.site_logo" mode="image" class="flex-wrap [&>div:last-child>div]:flex-wrap"
            :upload-label="t('admin.settings.site.uploadImage')" :remove-label="t('admin.settings.site.remove')"
            :hint="t('admin.settings.site.logoHint')" :max-size="300 * 1024"
          />
        </fieldset>
        <section class="space-y-3">
          <div class="flex items-center justify-between gap-3">
            <div>
              <AppHeading as="h3" variant="subsection">{{ t('admin.settings.site.compactHome') }}</AppHeading>
              <p class="input-hint">{{ t('admin.settings.site.compactHomeHint') }}</p>
            </div>
            <Toggle v-model="form.compact_home_enabled" :aria-label="t('admin.settings.site.compactHome')" data-testid="compact-home-toggle" />
          </div>
          <details class="group rounded-3xl bg-surface-2">
            <summary class="segmented-row flex-wrap">
              <span :id="`field-${fieldLabelScope}-119`" class="font-medium">{{ t('admin.settings.site.homeContent') }}</span>
              <span v-if="form.home_content.trim()" class="min-w-0 flex-1 basis-36 truncate text-sm text-ink-muted group-open:hidden">{{ form.home_content.trim() }}</span>
            </summary>
            <div class="px-4 pb-4 sm:px-5">
              <textarea
                v-model="form.home_content" rows="6" class="input font-mono text-sm"
                :aria-labelledby="`field-${fieldLabelScope}-119`" :aria-describedby="`field-${fieldLabelScope}-119-hint`"
                :placeholder="t('admin.settings.site.homeContentPlaceholder')"
              />
              <p :id="`field-${fieldLabelScope}-119-hint`" class="input-hint">{{ t('admin.settings.site.homeContentHint') }}</p>
              <p v-if="isEmbeddedHome" class="mt-2 text-sm text-[var(--ritel-orange-deep)]">{{ t('admin.settings.site.homeContentIframeWarning') }}</p>
            </div>
          </details>
        </section>
      </div>
    </section>

    <section class="open-settings-section">
      <AppHeading as="h2" variant="section">{{ t('keys.title') }}</AppHeading>
      <div class="settings-section-fields space-y-6">
        <label class="block min-w-0">
          <span :id="`field-${fieldLabelScope}-112`" class="input-label">{{ t('admin.settings.site.apiBaseUrl') }}</span>
          <input
            v-model="form.api_base_url" type="text" class="input font-mono text-sm"
            :aria-labelledby="`field-${fieldLabelScope}-112`" :aria-describedby="`field-${fieldLabelScope}-112-hint`"
            :placeholder="t('admin.settings.site.apiBaseUrlPlaceholder')"
          />
          <span :id="`field-${fieldLabelScope}-112-hint`" class="input-hint block">{{ t('admin.settings.site.apiBaseUrlHint') }}</span>
        </label>
        <CustomEndpoints v-model="form.custom_endpoints" />
        <div class="segmented">
          <details>
            <summary class="segmented-row">
              <AppHeading as="h3" variant="subsection">{{ t('consoleUi.dashboard.quickStart') }}</AppHeading>
            </summary>
            <QuickKeyDefaultSettings v-model="form.quick_key_default_groups" class="px-4 pb-5 sm:px-5" />
          </details>
          <details>
            <summary class="segmented-row flex-wrap">
              <AppHeading as="h3" variant="subsection">CC Switch</AppHeading>
              <StatusBadge v-if="ccsError" status="error" :label="t('common.error')" />
              <span v-else class="text-sm text-ink-muted">{{ form.ccs_import_config.profiles.length }} / 64</span>
            </summary>
            <div class="space-y-4 px-4 pb-5 sm:px-5">
              <div class="flex items-center justify-between gap-3">
                <div>
                  <span class="font-medium">{{ t('admin.settings.site.hideCcsImportButton') }}</span>
                  <p class="input-hint">{{ t('admin.settings.site.hideCcsImportButtonHint') }}</p>
                </div>
                <Toggle v-model="form.hide_ccs_import_button" :aria-label="t('admin.settings.site.hideCcsImportButton')" />
              </div>
              <!-- Keep the editor mounted so a closed disclosure still participates in validation. -->
              <CcsImportSettings ref="ccsImportSettings" v-model="form.ccs_import_config" :base-url="form.api_base_url || currentOrigin" />
            </div>
          </details>
        </div>
      </div>
    </section>

    <CustomMenuEditor v-model="form.custom_menu_items" />

    <section class="open-settings-section">
      <header>
        <AppHeading as="h2" variant="section">{{ t('admin.settings.site.tablePreferencesTitle') }}</AppHeading>
        <p class="input-hint">{{ t('admin.settings.site.tablePreferencesDescription') }}</p>
      </header>
      <div class="settings-section-fields grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <label class="min-w-0">
          <span :id="`field-${fieldLabelScope}-113`" class="input-label">{{ t('admin.settings.site.tableDefaultPageSize') }}</span>
          <input
            v-model.number="form.table_default_page_size" type="number" min="5" max="1000" step="1" class="input"
            :aria-labelledby="`field-${fieldLabelScope}-113`" :aria-describedby="`field-${fieldLabelScope}-113-hint`"
          />
          <span :id="`field-${fieldLabelScope}-113-hint`" class="input-hint block">{{ t('admin.settings.site.tableDefaultPageSizeHint') }}</span>
        </label>
        <label class="min-w-0">
          <span :id="`field-${fieldLabelScope}-114`" class="input-label">{{ t('admin.settings.site.tablePageSizeOptions') }}</span>
          <input
            v-model="tablePageSizeOptionsInput" type="text" class="input font-mono text-sm"
            :aria-labelledby="`field-${fieldLabelScope}-114`" :aria-describedby="`field-${fieldLabelScope}-114-hint`"
            :placeholder="t('admin.settings.site.tablePageSizeOptionsPlaceholder')"
          />
          <span :id="`field-${fieldLabelScope}-114-hint`" class="input-hint block">{{ t('admin.settings.site.tablePageSizeOptionsHint') }}</span>
        </label>
      </div>
    </section>
    <ConfirmationPrompt :confirmation="confirmation" />
</template>
