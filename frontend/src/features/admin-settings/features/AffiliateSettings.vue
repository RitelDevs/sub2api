<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'
import type { SettingsForm } from '../settingsForm'
import { useFeatureCopy } from './featureCopy'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const copy = useFeatureCopy()
const authStore = useAuthStore()
const fieldLabelScope = useId()
const key = 'admin.settings.features.affiliate'
const rewards = [
  { id: 'affiliate-signup-bonus', field: 'affiliate_signup_bonus', label: 'signupBonus', max: 1000 },
  { id: 'affiliate-first-recharge-bonus', field: 'affiliate_first_recharge_bonus', label: 'firstRechargeBonus', max: 1000 },
  { id: 'affiliate-first-recharge-min-amount', field: 'affiliate_first_recharge_min_amount', label: 'firstRechargeMinAmount', max: 100000000 },
] as const
const rebateFields = [
  { id: `field-${fieldLabelScope}-132`, field: 'affiliate_rebate_rate', label: 'rebateRate', hint: 'rebateRateHint', step: 0.01, max: 100 },
  { id: `field-${fieldLabelScope}-133`, field: 'affiliate_rebate_freeze_hours', label: 'freezeHours', hint: 'freezeHoursDesc', step: 1, max: 720 },
  { id: `field-${fieldLabelScope}-134`, field: 'affiliate_rebate_duration_days', label: 'durationDays', hint: 'durationDaysDesc', step: 1, max: 3650 },
  { id: `field-${fieldLabelScope}-135`, field: 'affiliate_rebate_per_invitee_cap', label: 'perInviteeCap', hint: 'perInviteeCapDesc', step: 0.01, max: undefined },
] as const
</script>

<template>
  <SettingsSection anchor="settings-section-features-affiliate" :title="t(`${key}.title`)" :description="t(`${key}.description`)">
    <div class="segmented">
      <SwitchField
        id="agent-reseller-enabled" v-model="form.agent_reseller_enabled" class="segmented-row"
        :label="t(`${key}.agentReseller`)" :hint="t(`${key}.agentResellerHint`)"
      >
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.agentReseller" :user-id="authStore.user?.id" />
      </SwitchField>
      <SwitchField
        id="affiliate-enabled" v-model="form.affiliate_enabled" class="segmented-row"
        :label="t(`${key}.enabled`)" :hint="t(`${key}.enabledHint`)"
      />
    </div>
    <template v-if="form.affiliate_enabled">
      <section>
        <AppHeading as="h3" variant="subsection" class="mb-4">{{ copy('rewards') }}</AppHeading>
        <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <div v-for="item in rewards" :key="item.id">
            <label :for="item.id" class="input-label">{{ t(`${key}.${item.label}`) }}</label>
            <input
              :id="item.id" v-model.number="form[item.field]" type="number" step="0.01" min="0" :max="item.max"
              class="input" :aria-describedby="`${item.id}-hint`"
            />
            <p :id="`${item.id}-hint`" class="input-hint">{{ t(`${key}.${item.label}Hint`) }}</p>
          </div>
        </div>
      </section>
      <section class="space-y-4">
        <AppHeading as="h3" variant="subsection">{{ copy('rebate') }}</AppHeading>
        <SwitchField
          v-model="form.affiliate_admin_recharge_enabled"
          :label="t(`${key}.adminRechargeRebate`)" :hint="t(`${key}.adminRechargeRebateHint`)"
        />
        <div class="grid gap-4 sm:grid-cols-2">
          <label v-for="item in rebateFields" :key="item.field">
            <span :id="item.id" class="input-label">{{ t(`${key}.${item.label}`) }}</span>
            <span class="relative block">
              <input
                v-model.number="form[item.field]" :aria-labelledby="item.id" :aria-describedby="`${item.id}-hint`"
                type="number" :step="item.step" min="0" :max="item.max" class="input"
                :class="{ 'pr-10': item.label === 'rebateRate' }" :placeholder="item.label === 'rebateRate' ? '20' : undefined"
              />
              <span v-if="item.label === 'rebateRate'" class="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-ink-muted">%</span>
            </span>
            <span :id="`${item.id}-hint`" class="input-hint block">{{ t(`${key}.${item.hint}`) }}</span>
          </label>
        </div>
      </section>
    </template>
  </SettingsSection>
</template>
