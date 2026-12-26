<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { EmailCodeProtection } from '@/api/admin/settings'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import Toggle from '@/components/common/Toggle.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { emailCodeLimits } from '@/utils/emailCodeProtection'
import SettingsSection from '../SettingsSection.vue'

const policy = defineModel<EmailCodeProtection>({ required: true })
defineProps<{ userId?: number }>()
const { t } = useI18n()
const prefix = 'admin.settings.emailCodeProtection'
</script>

<template>
  <SettingsSection anchor="settings-section-email-code-protection" :title="t(`${prefix}.title`)">
    <template #badge>
      <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.emailCodeProtection" :user-id="userId" />
    </template>
    <div class="flex items-center justify-between gap-4">
      <p id="email-code-protection-hint" class="text-sm text-ink-muted">{{ t(`${prefix}.description`) }}</p>
      <Toggle
        v-model="policy.enabled" data-testid="email-code-protection-toggle"
        aria-labelledby="settings-section-email-code-protection" aria-describedby="email-code-protection-hint"
      />
    </div>
    <template v-if="policy.enabled">
      <p class="text-sm text-ink-muted">{{ t(`${prefix}.windowHint`) }}</p>
      <div class="grid gap-4 sm:grid-cols-2">
        <label v-for="{ key, min, max } in emailCodeLimits" :key="key" class="input-label min-w-0">
          {{ t(`${prefix}.${key}`) }}
          <input
            v-model.number="policy[key]" type="number" class="input mt-1" :min="min" :max="max" step="1"
            :data-testid="`email-code-${key}`" required
          />
        </label>
      </div>
      <p class="input-hint">
        {{ t(`${prefix}.reserveHint`, { total: Number(policy.shared_per_minute) + 5 * policy.reserve_per_minute }) }}
      </p>
      <p class="text-sm text-[var(--ritel-orange-deep)]">{{ t(`${prefix}.warning`) }}</p>
    </template>
  </SettingsSection>
</template>
