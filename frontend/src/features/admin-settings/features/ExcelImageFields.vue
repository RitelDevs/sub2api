<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import { excelBPSImageLimits as limits } from '@/utils/excelBPSImageLimits'
import type { SettingsForm } from '../settingsForm'
import { marginLimits, relayLimits, requestLimits } from './imageLimits'
import { useFeatureCopy } from './featureCopy'
import SwitchField from '@/components/common/SwitchField.vue'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const copy = useFeatureCopy()
const key = 'admin.settings.features.excelBpsImages'

</script>

<template>
  <section data-testid="excel-bps-image-settings" class="space-y-5" aria-labelledby="settings-section-features-excel-bps-images">
    <div>
      <AppHeading id="settings-section-features-excel-bps-images" tabindex="-1" variant="subsection" as="h3">
        {{ t(`${key}.title`) }}
      </AppHeading>
      <SwitchField
        id="excel-bps-image-enabled" v-model="form.excel_bps_image_relay_enabled" class="mt-3"
        :label="t(`${key}.enabled`)" :hint="t(`${key}.enabledHint`)"
      />
    </div>
    <template v-if="form.excel_bps_image_relay_enabled">
      <div class="grid gap-4 md:grid-cols-2">
        <div>
          <label for="excel-bps-image-mode" class="input-label">{{ t(`${key}.mode`) }}</label>
          <select id="excel-bps-image-mode" v-model="form.excel_bps_image_mode" class="input">
            <option value="relay">{{ t(`${key}.modeRelay`) }}</option>
            <option value="native">{{ t(`${key}.modeNative`) }}</option>
          </select>
          <p v-if="form.excel_bps_image_mode === 'native'" class="input-hint">{{ t(`${key}.nativeHint`) }}</p>
        </div>
        <div v-if="form.excel_bps_image_mode === 'relay'">
          <label for="excel-bps-image-base-url" class="input-label">{{ t(`${key}.baseUrl`) }}</label>
          <input
            id="excel-bps-image-base-url" v-model.trim="form.excel_bps_image_base_url"
            type="url" class="input" placeholder="https://your-api.example.com" required
            aria-describedby="excel-bps-image-url-hint"
          />
          <p id="excel-bps-image-url-hint" class="input-hint">{{ t(`${key}.baseUrlHint`) }}</p>
        </div>
        <div data-testid="bps-image-policy" class="space-y-4" :class="{ 'md:col-span-2': form.excel_bps_image_mode === 'relay' }">
          <div>
            <label for="bps-image-limit-policy" class="input-label">{{ t(`${key}.policyTitle`) }}</label>
            <select id="bps-image-limit-policy" v-model="form.excel_bps_image_limit_policy" class="input">
              <option value="off">{{ t(`${key}.policyOff`) }}</option>
              <option value="auto_compact">{{ t(`${key}.policyAuto`) }}</option>
              <option value="warn">{{ t(`${key}.policyWarn`) }}</option>
            </select>
          </div>
          <div v-if="form.excel_bps_image_limit_policy === 'warn'" class="grid gap-4 sm:grid-cols-2">
            <label v-for="item in marginLimits" :key="item.field">
              <span class="input-label">{{ t(`${key}.${item.label}`) }}</span>
              <input :id="item.id" v-model.number="form[item.field]" class="input" type="number" :min="item.min" :max="item.max" required />
            </label>
            <p class="text-sm text-ink-muted sm:col-span-2">{{ t(`${key}.policyMarginsHint`) }}</p>
          </div>
        </div>
      </div>

      <fieldset>
        <legend class="input-label">{{ t(`${key}.requestLimitsTitle`) }}</legend>
        <div class="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
          <div v-for="item in requestLimits" :key="item.field">
            <label :for="item.id" class="input-label">{{ t(`${key}.${item.label}`) }}</label>
            <input :id="item.id" v-model.number="form[item.field]" class="input" type="number" :min="item.min" :max="item.max" step="1" required />
            <p v-if="item.label === 'maxImages'" class="input-hint">{{ t(`${key}.limitRange`, { max: item.max }) }}</p>
          </div>
        </div>
      </fieldset>
      <fieldset v-if="form.excel_bps_image_mode === 'relay'">
        <legend class="input-label">{{ t(`${key}.imageLimitsTitle`) }}</legend>
        <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <div v-for="item in relayLimits" :key="item.field">
            <label :for="item.id" class="input-label">{{ t(`${key}.${item.label}`) }}</label>
            <input :id="item.id" v-model.number="form[item.field]" class="input" type="number" :min="item.min" :max="item.max" step="1" required />
            <p class="input-hint">{{ t(`${key}.limitRange`, { max: item.max }) }}</p>
          </div>
        </div>
      </fieldset>
      <details class="rounded-3xl bg-surface-2 px-4 text-sm">
        <summary class="font-medium">{{ copy('imageRules') }}</summary>
        <div class="space-y-3 pb-4 text-ink-muted">
          <p>{{ t(`${key}.policyHint`) }}</p>
          <p>{{ t(`${key}.budgetHint`, limits) }}</p>
          <p v-if="form.excel_bps_image_mode === 'native'">{{ t(`${key}.nativeRetentionHint`, { maxImages: form.excel_bps_image_max_images }) }}</p>
          <p v-else>{{ t(`${key}.retentionHint`) }}</p>
        </div>
      </details>
    </template>
  </section>
</template>
