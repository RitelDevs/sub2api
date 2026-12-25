<template>
  <section :class="creating ? 'space-y-4' : 'open-settings-section'">
    <AppHeading v-if="!creating" variant="subsection" as="h2">{{ t('teams.settings.profileTitle') }}</AppHeading>
    <div class="min-w-0 space-y-4">
      <UFormField :label="t('teams.fields.name')" required :error="nameError">
        <UInput v-model.trim="form.name" name="name" maxlength="100" required :disabled="disabled"
          :placeholder="t('teams.createDialog.namePlaceholder')" :data-testid="creating ? 'create-team-name-input' : undefined" />
      </UFormField>
      <UFormField :label="t('teams.fields.description')">
        <UTextarea v-model.trim="form.description" name="description" class="!min-h-0" :rows="2" maxlength="1000" :disabled="disabled"
          :placeholder="t('teams.createDialog.descriptionPlaceholder')" :data-testid="creating ? 'create-team-desc-input' : undefined" />
      </UFormField>
      <SwitchField v-model="form.allow_member_key_creation" :disabled="disabled" :label="t('teams.fields.allowMemberKeyCreation')"
        :data-testid="creating ? 'create-team-allow-member-keys-switch' : undefined" />
    </div>
  </section>
  <component :is="creating ? 'details' : 'section'" :class="creating ? 'rounded-[24px] bg-surface-2 px-5 py-2' : 'open-settings-section'">
    <summary v-if="creating" class="min-h-11 font-semibold">{{ t('teams.fields.limits') }}</summary>
    <AppHeading v-else variant="subsection" as="h2">{{ t('teams.fields.limits') }}</AppHeading>
    <div class="grid gap-4 sm:grid-cols-2" :class="{ 'py-3': creating }">
      <UFormField v-for="[key, label, test] in limits" :key="key" :label="t(`teams.fields.${label}`)">
        <UInput v-model.number="form[key]" :name="key" type="number" min="0" step="any" :disabled="disabled || limitsDisabled"
          :placeholder="t('teams.common.unlimited')" :data-testid="creating ? `create-team-${test}-limit-input` : undefined" />
      </UFormField>
      <UFormField v-for="[key, label, test] in capacity" :key="key" :label="t(`teams.fields.${label}`)">
        <UInput v-model.number="form[key]" :name="key" type="number" min="1" max="10000" step="1" :required="!creating"
          :disabled="disabled || limitsDisabled" :data-testid="creating ? `create-team-max-${test}-input` : undefined" />
      </UFormField>
    </div>
  </component>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import UFormField from '../FormField.vue'
import UInput from '../Input.vue'
import UTextarea from '../Textarea.vue'
import type { TeamDraft } from './teamDraft'

const form = defineModel<TeamDraft>({ required: true })
defineProps<{ creating?: boolean; disabled: boolean; limitsDisabled?: boolean; nameError?: string }>()
const { t } = useI18n()
const limits = [['daily_limit_usd', 'dailyLimitUsd', 'daily'], ['monthly_limit_usd', 'monthlyLimitUsd', 'monthly']] as const
const capacity = [['max_members', 'maxMembers', 'members'], ['max_api_keys', 'maxApiKeys', 'keys']] as const
</script>
