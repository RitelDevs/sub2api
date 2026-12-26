<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AuthSourceDefaultsState } from '@/api/admin/settings'
import AppHeading from '@/components/common/AppHeading.vue'
import Toggle from '@/components/common/Toggle.vue'
import type { SettingsForm } from '../settingsForm'
import DefaultLimitsFields from './DefaultLimitsFields.vue'
import DefaultSubscriptionsEditor from './DefaultSubscriptionsEditor.vue'
import PlatformQuotaMatrix from './PlatformQuotaMatrix.vue'
import { useAuthSourceDefaultsMeta } from './useAuthSourceDefaultsMeta'
import { useSubscriptionGroups } from './useSubscriptionGroups'

const props = defineProps<{ form: SettingsForm; authSourceDefaults: AuthSourceDefaultsState }>()
const form = props.form
const { t } = useI18n()
const fieldLabelScope = useId()
const { subscriptionGroups, groupsLoadFailed, loadSubscriptionGroups } = useSubscriptionGroups()
const authSourceDefaultsMeta = useAuthSourceDefaultsMeta()

// 放弃修改时父页面会替换每个来源的草稿，始终绑定当前对象。
const sources = computed(() => authSourceDefaultsMeta.value.map(meta => ({
  ...meta,
  defaults: props.authSourceDefaults[meta.source]
})))
</script>

<template>
  <section class="open-settings-section" aria-labelledby="settings-section-defaults">
    <div>
      <AppHeading variant="section" as="h2" id="settings-section-defaults" tabindex="-1" class="text-ink">
        {{ t('admin.settings.defaults.title') }}
      </AppHeading>
      <p class="mt-1 text-sm text-ink-muted">{{ t('admin.settings.defaults.description') }}</p>
    </div>
    <div class="settings-section-fields space-y-8">
      <DefaultLimitsFields
        v-model:balance="form.default_balance"
        v-model:concurrency="form.default_concurrency"
        v-model:rpm="form.default_user_rpm_limit"
        :field-label-scope="fieldLabelScope"
      />
      <div class="space-y-3">
        <div v-if="groupsLoadFailed" role="alert" class="flex flex-wrap items-center gap-3 text-sm">
          <span class="text-[var(--ritel-danger)]">{{ t('admin.users.failedToLoadGroups') }}</span>
          <button type="button" class="btn btn-secondary btn-sm" @click="loadSubscriptionGroups">{{ t('common.retry') }}</button>
        </div>
        <DefaultSubscriptionsEditor
          :subscriptions="form.default_subscriptions"
          :groups="subscriptionGroups"
          :field-label-scope="fieldLabelScope"
        />
      </div>
      <PlatformQuotaMatrix :quotas="form.default_platform_quotas" :field-label-scope="fieldLabelScope" />
    </div>
  </section>

  <section class="open-settings-section" aria-labelledby="settings-section-auth-source-defaults">
    <div>
      <AppHeading variant="section" as="h2" id="settings-section-auth-source-defaults" tabindex="-1" class="text-ink">
        {{ t('admin.settings.authSourceDefaults.title') }}
      </AppHeading>
      <p class="mt-1 text-sm text-ink-muted">{{ t('admin.settings.authSourceDefaults.description') }}</p>
    </div>
    <div class="settings-section-fields space-y-6">
      <div class="flex items-center justify-between gap-4">
        <div>
          <p class="font-medium text-ink">{{ t('admin.settings.authSourceDefaults.requireEmailLabel') }}</p>
          <p class="mt-1 text-sm text-ink-muted">{{ t('admin.settings.authSourceDefaults.requireEmailHint') }}</p>
        </div>
        <Toggle v-model="form.force_email_on_third_party_signup" :aria-label="t('admin.settings.authSourceDefaults.requireEmailLabel')" />
      </div>
      <div class="segmented">
        <section v-for="({ source, title, description, defaults }, index) in sources" :key="source" class="p-4 sm:p-5">
          <div class="flex items-center justify-between gap-4">
            <div>
              <AppHeading as="h3" variant="subsection">{{ title }}</AppHeading>
              <p class="mt-1 text-sm text-ink-muted">{{ description }}</p>
            </div>
            <Toggle
              v-model="defaults.grant_on_signup"
              :aria-label="title"
              :data-testid="`auth-source-${source}-enabled`"
            />
          </div>
          <div v-if="defaults.grant_on_signup" :data-testid="`auth-source-${source}-panel`" class="mt-5 space-y-6">
            <p class="text-sm text-ink-muted">{{ t('admin.settings.authSourceDefaults.enabledHint') }}</p>
            <DefaultLimitsFields
              v-model:balance="defaults.balance"
              v-model:concurrency="defaults.concurrency"
              :field-label-scope="fieldLabelScope"
              :source-index="index"
            />
            <div class="flex items-center justify-between gap-4">
              <div>
                <p class="font-medium text-ink">{{ t('admin.settings.authSourceDefaults.grantOnFirstBindLabel') }}</p>
                <p class="mt-1 text-sm text-ink-muted">{{ t('admin.settings.authSourceDefaults.grantOnFirstBindHint') }}</p>
              </div>
              <Toggle v-model="defaults.grant_on_first_bind" :aria-label="t('admin.settings.authSourceDefaults.grantOnFirstBindLabel')" />
            </div>
            <DefaultSubscriptionsEditor
              :subscriptions="defaults.subscriptions"
              :groups="subscriptionGroups"
              :field-label-scope="fieldLabelScope"
              :source-index="index"
            />
            <PlatformQuotaMatrix
              :quotas="defaults.platform_quotas"
              :field-label-scope="fieldLabelScope"
              :source-index="index"
            />
          </div>
        </section>
      </div>
    </div>
  </section>
</template>
