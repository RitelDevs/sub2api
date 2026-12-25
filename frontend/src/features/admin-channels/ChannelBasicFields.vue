<template>
  <div class="grid min-w-0 gap-5">
    <div class="grid min-w-0 gap-4 sm:grid-cols-2">
      <label class="min-w-0" :class="{ 'sm:col-span-2': !editing }">
        <span class="input-label">{{ t('admin.channels.form.name') }} *</span>
        <input v-model="form.name" data-field="name" required class="input" :placeholder="t('admin.channels.form.namePlaceholder')" />
      </label>
      <label v-if="editing" class="min-w-0">
        <span class="input-label">{{ t('admin.channels.form.status') }}</span>
        <select v-model="form.status" class="input">
          <option v-for="(label, value) in channelStatuses" :key="value" :value="value">{{ t(label) }}</option>
        </select>
      </label>
      <label class="min-w-0">
        <span class="input-label">{{ t('admin.channels.form.description') }}</span>
        <textarea v-model="form.description" rows="2" class="input" :placeholder="t('admin.channels.form.descriptionPlaceholder')" />
      </label>
      <label class="min-w-0">
        <span class="input-label">{{ t('admin.channels.form.billingModelSource') }}</span>
        <select v-model="form.billing_model_source" class="input">
          <option v-for="(label, value) in billingSources" :key="value" :value="value">{{ t(label) }}</option>
        </select>
        <span class="input-hint block">{{ t('admin.channels.form.billingModelSourceHint') }}</span>
      </label>
    </div>
    <fieldset class="min-w-0">
      <legend class="input-label">{{ t('admin.channels.form.platformConfig') }}</legend>
      <div class="choice-list platform-options">
        <label v-for="option in platforms" :key="option.value">
          <input type="checkbox" :checked="enabled.has(option.value)" @change="togglePlatform(option.value)" />
          <PlatformIcon :platform="option.value" size="sm" />
          <span>{{ option.label }}</span>
        </label>
      </div>
    </fieldset>
    <SwitchField v-model="form.restrict_models" :label="t('admin.channels.form.restrictModels')" :hint="t('admin.channels.form.restrictModelsHint')" />
    <SwitchField
      v-model="form.expose_response_model" data-testid="channel-expose-response-model"
      :label="t('admin.channels.form.exposeResponseModel')" :hint="t('admin.channels.form.exposeResponseModelHint')"
    >
      <NewFeatureBadge v-if="auth.isAdmin" :notice-id="NEW_FEATURE_NOTICES.channelResponseModel" :user-id="auth.user?.id" />
    </SwitchField>
    <SwitchField v-model="form.apply_pricing_to_account_stats" :label="t('admin.channels.form.applyPricingToAccountStats')" :hint="t('admin.channels.form.applyPricingToAccountStatsDesc')" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import SwitchField from '@/components/common/SwitchField.vue'
import { billingSources, channelStatuses, platformSection, type ChannelForm } from './channelForm'

defineProps<{ editing: boolean; platforms: { value: string; label: string }[] }>()
const form = defineModel<ChannelForm>({ required: true })
const { t } = useI18n()
const auth = useAuthStore()
const enabled = computed(() => new Set(form.value.platforms.filter(s => s.enabled).map(s => s.platform)))

function togglePlatform(platform: string) {
  const section = form.value.platforms.find(item => item.platform === platform)
  if (section) section.enabled = !section.enabled
  else form.value.platforms.push(platformSection(platform))
}
</script>

<style scoped>
.platform-options { grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); }
</style>
