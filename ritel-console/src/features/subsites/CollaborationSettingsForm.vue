<script setup lang="ts">
import { ref } from 'vue'
import type { CollaborationSettings } from '@/api/admin/subsites'
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'

const props = defineProps<{ initial: CollaborationSettings; busy: boolean }>()
const emit = defineEmits<{ save: [settings: CollaborationSettings] }>()
const { t } = useI18n()
const auth = useAuthStore()
const teams = ref(props.initial.teams_enabled)
const subsites = ref(props.initial.subsites_enabled)
const freezeDays = ref(props.initial.commission_freeze_days)
const platformPercent = ref(props.initial.commission_platform_percent)
const fee = ref(props.initial.subsite_opening_fee)
const minLength = ref(props.initial.subsite_platform_prefix_min_length)
const suffixes = ref(props.initial.subsite_platform_domain_suffixes?.join('\n') ?? '')
const reserved = ref(props.initial.subsite_platform_reserved_prefixes?.join('\n') ?? '')

function lines(text: string) {
  return text.split('\n').map(line => line.trim()).filter(Boolean)
}

function save() {
  if (props.busy || !Number.isInteger(freezeDays.value) || freezeDays.value < 0 || freezeDays.value > 3650 ||
    !Number.isFinite(platformPercent.value) || platformPercent.value < 0 || platformPercent.value > 100) return
  emit('save', {
    commission_freeze_days: freezeDays.value,
    commission_platform_percent: platformPercent.value,
    teams_enabled: teams.value,
    subsites_enabled: subsites.value,
    subsite_opening_fee: fee.value,
    subsite_platform_prefix_min_length: minLength.value,
    subsite_platform_domain_suffixes: lines(suffixes.value),
    subsite_platform_reserved_prefixes: lines(reserved.value.toLowerCase()),
  })
}
</script>

<template>
  <form id="collaboration-settings" class="card card-body grid gap-4" @submit.prevent="save">
    <div class="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      <SwitchField v-model="teams" :disabled="busy" :label="t('companySites.teamsEnabled')" />
      <SwitchField v-model="subsites" :disabled="busy" :label="t('companySites.subsitesEnabled')" />
    </div>
    <details class="rounded-3xl bg-surface-2">
      <summary class="segmented-row font-semibold">
        {{ t('companySites.title') }}
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.substationCenter" :user-id="auth.user?.id" />
      </summary>
      <fieldset :disabled="busy" class="grid min-w-0 gap-5 px-5 pb-5 sm:grid-cols-2">
        <label>
          <span class="input-label">{{ t('companySites.openingFee') }}</span>
          <input v-model.number="fee" type="number" required min="0" max="100000" step="0.01" class="input" />
          <span class="input-hint block">{{ t('companySites.openingFeeHint') }}</span>
        </label>
        <label>
          <span class="input-label">{{ t('companySites.platformPrefixMinLength') }}</span>
          <input v-model.number="minLength" type="number" required min="1" max="63" step="1" class="input" />
          <span class="input-hint block">{{ t('companySites.platformPrefixMinLengthHint') }}</span>
        </label>
        <label>
          <span class="input-label">{{ t('companySites.platformSuffixes') }}</span>
          <textarea v-model="suffixes" rows="4" class="input" placeholder="zhake.win" spellcheck="false"></textarea>
          <span class="input-hint block">{{ t('companySites.platformSuffixesHint') }}</span>
        </label>
        <label>
          <span class="input-label">{{ t('companySites.platformReservedPrefixes') }}</span>
          <textarea v-model="reserved" rows="4" class="input" placeholder="admin" spellcheck="false"></textarea>
          <span class="input-hint block">{{ t('companySites.platformReservedPrefixesHint') }}</span>
        </label>
        <label>
          <span class="input-label">{{ t('companySites.wallet.days') }}</span>
          <input v-model.number="freezeDays" name="commission_freeze_days" type="number" min="0" max="3650" step="1" required class="input" />
        </label>
        <label>
          <span class="input-label">{{ t('companySites.wallet.percent') }}</span>
          <input v-model.number="platformPercent" name="commission_platform_percent" type="number" min="0" max="100" step="0.000001" required class="input" />
        </label>
      </fieldset>
    </details>
  </form>
</template>
