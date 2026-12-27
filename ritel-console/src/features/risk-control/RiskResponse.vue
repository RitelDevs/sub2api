<template>
  <div class="space-y-4">
    <div class="grid gap-4 sm:grid-cols-[12rem_1fr]">
      <label><span class="input-label">{{ t('admin.riskControl.blockStatus') }}</span>
        <input v-model.number="response.block_status" type="number" min="400" max="599" class="input" />
      </label>
      <label class="min-w-0"><span class="input-label">{{ t('admin.riskControl.blockMessage') }}</span>
        <input v-model.trim="response.block_message" type="text" class="input" />
      </label>
    </div>
    <PolicyToggle v-model="response.email_on_hit" field="emailOnHit" />
    <PolicyToggle v-model="response.auto_ban_enabled" field="autoBan" />
    <div v-if="response.auto_ban_enabled" class="grid gap-4 sm:grid-cols-2">
      <label><span class="input-label">{{ t('admin.riskControl.banThreshold') }}</span>
        <input v-model.number="response.ban_threshold" type="number" min="1" max="1000" class="input" />
      </label>
      <label><span class="input-label">{{ t('admin.riskControl.violationWindowHours') }}</span>
        <input v-model.number="response.violation_window_hours" type="number" min="1" max="8760" class="input" />
      </label>
    </div>
    <PolicyToggle v-model="response.cyber_policy_exclude_from_ban_count" field="cyberPolicyExcludeBan" />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import PolicyToggle from './PolicyToggle.vue'
import type { ResponseDraft } from './types'

const { t } = useI18n()
const response = defineModel<ResponseDraft>({ required: true })
</script>
