<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { type SupportTicketConfig, SUPPORT_TICKET_CATEGORY_MAX, SUPPORT_TICKET_MAX_CATEGORIES, SUPPORT_TICKET_NOTICE_MAX } from '@/api/supportTickets'
import AppHeading from '@/components/common/AppHeading.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import Icon from '@/components/icons/Icon.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'
import { ticketFields, tickets } from './supportTicketConfig'
import TicketReviewFields from './TicketReviewFields.vue'

const enabled = defineModel<boolean>('enabled', { required: true })
const config = defineModel<SupportTicketConfig>('config', { required: true })
const { t } = useI18n()
const auth = useAuthStore()
</script>

<template>
  <section data-testid="support-ticket-settings" aria-labelledby="settings-section-features-support-tickets" class="space-y-4">
    <div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <AppHeading id="settings-section-features-support-tickets" as="h3" variant="subsection" tabindex="-1">
          {{ t(`${tickets}.title`) }}
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.supportTicketAttachments" :user-id="auth.user?.id" />
        </AppHeading>
        <RouterLink v-if="enabled" class="btn btn-secondary btn-sm" to="/admin/support-tickets">
          {{ t(`${tickets}.openPage`) }}
        </RouterLink>
      </div>
      <SwitchField
        id="support-ticket-enabled" v-model="enabled" class="mt-2"
        :label="t(`${tickets}.enabled`)" :hint="t(`${tickets}.enabledHint`)"
      />
    </div>
    <template v-if="enabled">
      <fieldset data-testid="support-ticket-categories">
        <legend class="input-label">{{ t(`${tickets}.categories`) }}</legend>
        <div class="grid gap-2 md:grid-cols-2">
          <div v-for="(category, index) in config.categories" :key="index" class="flex min-w-0 items-center gap-1">
            <input
              v-model="config.categories[index]" class="input min-w-0 flex-1"
              :maxlength="SUPPORT_TICKET_CATEGORY_MAX" :placeholder="t(`${tickets}.categoryPlaceholder`)"
              :aria-label="`${t(`${tickets}.categoryPlaceholder`)} ${index + 1}`"
            />
            <button
              type="button" class="btn btn-ghost btn-sm min-h-11 min-w-11"
              :aria-label="`${t(`${tickets}.removeCategory`)} ${category || index + 1}`"
              @click="config.categories.splice(index, 1)"
            >
              <Icon name="x" size="sm" aria-hidden="true" />
            </button>
          </div>
          <button
            v-if="config.categories.length < SUPPORT_TICKET_MAX_CATEGORIES"
            type="button" class="btn btn-secondary justify-self-start" data-testid="support-ticket-add-category"
            @click="config.categories.push('')"
          >
            <Icon name="plus" size="sm" aria-hidden="true" /> {{ t(`${tickets}.addCategory`) }}
          </button>
        </div>
        <p class="input-hint">{{ t(`${tickets}.categoriesHint`, { max: SUPPORT_TICKET_MAX_CATEGORIES, length: SUPPORT_TICKET_CATEGORY_MAX }) }}</p>
      </fieldset>
      <div class="grid gap-4 sm:grid-cols-2">
        <div v-for="field in ticketFields" :key="field.key" class="min-w-0">
          <label :for="`support-ticket-${field.id}`" class="input-label">{{ t(`${tickets}.${field.label}`) }}</label>
          <input
            :id="`support-ticket-${field.id}`" v-model.number="config[field.key]" type="number" class="input max-w-40"
            :min="field.min" :max="field.max" :step="field.step" required
          />
          <p v-if="field.hint" class="input-hint">
            {{ t(`${tickets}.${field.hint}`, { max: field.max }) }}
          </p>
        </div>
      </div>
      <p class="input-hint">{{ t(`${tickets}.punishmentHint`) }}</p>
      <div>
        <label for="support-ticket-notice" class="input-label">{{ t(`${tickets}.notice`) }}</label>
        <textarea
          id="support-ticket-notice" v-model="config.notice" rows="3" class="input"
          :maxlength="SUPPORT_TICKET_NOTICE_MAX" :placeholder="t(`${tickets}.noticePlaceholder`)"
        />
        <p class="input-hint">{{ t(`${tickets}.noticeHint`, { max: SUPPORT_TICKET_NOTICE_MAX }) }}</p>
      </div>
      <div class="space-y-4" data-testid="support-ticket-ai-review-settings">
        <SwitchField
          id="support-ticket-ai-review-enabled" v-model="config.ai_review.enabled"
          :label="t(`${tickets}.aiReview`)" :hint="t(`${tickets}.aiReviewHint`)"
        >
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.supportTicketAIReview" :user-id="auth.user?.id" />
        </SwitchField>
        <TicketReviewFields v-if="config.ai_review.enabled" v-model="config.ai_review" />
      </div>
    </template>
  </section>
</template>
