<template>
  <BaseDialog :show="true" :title="t(editing ? 'admin.groups.editGroup' : 'admin.groups.createGroup')" width="wide"
    :close-on-escape="!submitting" :show-close-button="!submitting" @close="emit('close')">
    <form ref="form" :id="formId" class="group-editor min-w-0 space-y-4" @submit.prevent="submit" @invalid.capture="revealInvalid">
      <div data-section="identity" class="grid gap-4 sm:grid-cols-2">
        <GroupI18nField v-model="draft.identity.name" v-model:i18n="draft.identity.i18n" field="name" required
          :label="t('admin.groups.form.name')" :placeholder="t('admin.groups.enterGroupName')"
          :data-testid="editing ? 'edit-group-form-name' : 'group-form-name'" />
        <div class="min-w-0">
          <label :for="platformId" class="input-label">{{ t('admin.groups.form.platform') }}</label>
          <Select :id="platformId" :model-value="draft.platform" :disabled="editing" :options="platforms" searchable
            :aria-label="t('admin.groups.form.platform')" :data-testid="editing ? 'group-form-platform' : 'create-group-platform'"
            @update:model-value="changePlatform(draft, $event)" />
          <p v-if="editing" class="input-hint">{{ t('admin.groups.platformNotEditable') }}</p>
        </div>
        <GroupI18nField v-model="draft.identity.description" v-model:i18n="draft.identity.i18n" field="description" multiline rows="2"
          :label="t('admin.groups.form.description')" :placeholder="t('admin.groups.optionalDescription')" />
        <label v-if="editing && !auth.isSimpleMode" class="min-w-0">
          <span class="input-label">{{ t('admin.groups.form.status') }}</span>
          <select v-model="draft.status" class="input" data-testid="group-form-status">
            <option value="active">{{ t('admin.accounts.status.active') }}</option>
            <option value="inactive">{{ t('admin.accounts.status.inactive') }}</option>
          </select>
        </label>
      </div>
      <QwenPlatformNotice v-if="draft.platform === 'qwen'" :user-id="auth.user?.id" />
      <NativeCNPlatformsNotice v-if="['mimo', 'doubao', 'hunyuan'].includes(draft.platform)" :user-id="auth.user?.id" />
      <template v-if="!auth.isSimpleMode">
        <div v-if="catalogFailed" role="alert" class="flex flex-wrap items-center gap-2 text-sm">
          {{ t('admin.groups.subscription.fallbackGroupsLoadFailed') }}
          <button type="button" class="btn btn-secondary" @click="retryCatalog">{{ t('common.retry') }}</button>
        </div>
        <BillingFields v-model="draft.billing" :mode="mode" :platform="draft.platform" :targets="choices.subscription"
          :loading="loading" @type="changeBilling(draft, $event)" />
        <div class="space-y-1">
          <details v-if="choices.copy.length" data-section="copy">
            <summary>{{ t('admin.groups.copyAccounts.title') }} <span v-if="draft.copyFrom.length" class="ml-2">({{ draft.copyFrom.length }})</span></summary>
            <div>
              <p class="input-hint">{{ t(editing ? 'admin.groups.copyAccounts.tooltipEdit' : 'admin.groups.copyAccounts.tooltip') }}</p>
              <GroupSelector v-model="draft.copyFrom" :groups="choices.copy" :label="t('consoleFields.group')" />
            </div>
          </details>
          <p v-if="draft.copyFrom.length" role="status" class="p-3 text-sm text-[var(--ritel-orange-deep)]">
            {{ t(editing ? 'admin.groups.copyAccounts.hintEdit' : 'admin.groups.copyAccounts.hint') }}
          </p>
          <details data-section="access">
            <summary>{{ local('access') }}</summary>
            <div>
              <AccessFields v-model="draft.access" :platform="draft.platform" :mode="mode" :subscription="draft.billing.subscription_type === 'subscription'"
                :claude-targets="choices.claude" :invalid-targets="choices.invalid" />
              <template v-if="['openai', 'anthropic'].includes(draft.platform)">
                <GroupAntiDistillationSettings v-if="draft.id != null" :group-id="draft.id" :user-id="auth.user?.id" />
                <div v-else class="rounded-2xl bg-surface-2 p-4">
                  <p class="text-sm font-medium">{{ t('admin.groups.antiDistillation.title') }}
                    <NewFeatureBadge v-if="auth.user?.id != null" :notice-id="NEW_FEATURE_NOTICES.groupNonStreamAntiDistillation" :user-id="auth.user.id" />
                  </p>
                  <p class="input-hint">{{ t('admin.groups.antiDistillation.createHint') }}</p>
                </div>
              </template>
            </div>
          </details>
          <details data-section="models">
            <summary>{{ local('models') }}</summary>
            <div>
              <div v-if="candidates.failed.value" role="alert" class="flex flex-wrap items-center gap-2 text-sm">
                {{ local('candidatesFailed') }}
                <button type="button" class="btn btn-secondary" @click="candidates.retry">{{ t('common.retry') }}</button>
              </div>
              <ModelAllowlistEditor v-model="draft.allowlist" :loading="candidates.loading.value" />
              <CodexManifestAccountsField v-if="draft.id != null && draft.platform === 'openai'" ref="manifest" :group-id="draft.id"
                :model-value="draft.manifest" :account-names="names" @update:model-value="Object.assign(draft.manifest, $event)" />
              <ReasoningEffortPolicyFields v-if="supportsReasoningEffortPolicyPlatform(draft.platform)" :key="draft.platform"
                ref="reasoning" :platform="draft.platform" :id-prefix="`${mode}-group-reasoning`" v-model:max-effort="draft.reasoning.maximum"
                v-model:over-limit="draft.reasoning.overLimit" v-model:mappings="draft.reasoning.mappings" />
            </div>
          </details>
          <details data-section="pricing">
            <summary>{{ local('pricing') }}</summary>
            <div>
              <ModelPricingFields v-model="draft.pricing" v-model:long-context="draft.longContext" v-model:profit="draft.profit" :platform="draft.platform" />
            </div>
          </details>
          <details v-if="supportsImagePricingPlatform(draft.platform) || draft.platform === 'minimax'" data-section="media" :open="mediaEntry">
            <summary>{{ local('media') }}</summary>
            <div><MediaPricingFields v-model="draft.media" :mode="mode" :platform="draft.platform" :rate="draft.billing.rate_multiplier" /></div>
          </details>
          <details v-if="supportsMessagesDispatchPlatform(draft.platform)" data-section="dispatch">
            <summary>{{ local('dispatch') }}</summary>
            <div><OpenAIFields v-model:tiers="draft.tiers" v-model:messages="draft.messages" v-model:live="draft.live" :platform="draft.platform" :mode="mode" /></div>
          </details>
          <details v-if="draft.platform === 'anthropic'" data-section="routing">
            <summary>{{ t('admin.groups.modelRouting.title') }}</summary>
            <div><RoutingFields v-model="draft.routing" v-model:names="names" /></div>
          </details>
        </div>
      </template>
    </form>
    <template #footer>
      <div class="flex flex-wrap justify-end gap-3">
        <button type="button" class="btn btn-secondary" :disabled="submitting" @click="emit('close')">{{ t('common.cancel') }}</button>
        <button type="submit" :form="formId" class="btn btn-primary" :disabled="submitting" :aria-busy="submitting" data-testid="group-form-submit">
          {{ submitting ? t(editing ? 'admin.groups.updating' : 'admin.groups.creating') : t(editing ? 'common.update' : 'common.create') }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import type { AdminGroup } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import GroupSelector from '@/components/common/GroupSelector.vue'
import QwenPlatformNotice from '@/components/common/QwenPlatformNotice.vue'
import NativeCNPlatformsNotice from '@/components/common/NativeCNPlatformsNotice.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { GROUP_PLATFORM_OPTIONS } from '@/constants/platforms'
import GroupI18nField from '@/components/admin/group/GroupI18nField.vue'
import GroupAntiDistillationSettings from '@/components/admin/group/GroupAntiDistillationSettings.vue'
import ModelAllowlistEditor from '@/components/admin/group/ModelAllowlistEditor.vue'
import ReasoningEffortPolicyFields from '@/components/admin/group/ReasoningEffortPolicyFields.vue'
import CodexManifestAccountsField from '@/components/admin/group/CodexManifestAccountsField.vue'
import { supportsReasoningEffortPolicyPlatform } from '@/views/admin/groupsReasoningEffort'
import { supportsImagePricingPlatform } from '@/views/admin/groupsImagePricing'
import { supportsMessagesDispatchPlatform } from '@/views/admin/groupsMessagesDispatch'
import BillingFields from './BillingFields.vue'
import AccessFields from './AccessFields.vue'
import MediaPricingFields from './MediaPricingFields.vue'
import ModelPricingFields from './ModelPricingFields.vue'
import OpenAIFields from './OpenAIFields.vue'
import RoutingFields from './RoutingFields.vue'
import { messages } from './messages'
import { useAccountNames, useGroupOptions, useModelCandidates } from './useGroupOptions'
import { changeBilling, changePlatform, createGroupDraft, buildGroupPayload, groupFormError, type GroupPayload } from './groupFormModel'

// Parent keys this component by opening, including consecutive edits of the same group.
const props = defineProps<{ group?: AdminGroup, visibleGroups: AdminGroup[], submitting: boolean, mediaEntry?: boolean }>()
const emit = defineEmits<{ close: [], save: [payload: GroupPayload] }>()
const auth = useAuthStore()
const app = useAppStore()
const { t } = useI18n()
const { t: local } = useI18n({ useScope: 'local', messages })
const draft = reactive(createGroupDraft(props.group, props.mediaEntry))
const editing = draft.id != null
const mode = editing ? 'edit' : 'create'
const formId = `${mode}-group-form`
const platformId = useId()
const platforms = computed(() => GROUP_PLATFORM_OPTIONS.filter(option => !auth.isSimpleMode || option.value !== 'composite'))
const simple = () => auth.isSimpleMode
const { choices, loading, failed: catalogFailed, retry: retryCatalog } = useGroupOptions(draft, () => props.visibleGroups, simple)
const candidates = useModelCandidates(draft, simple)
const names = useAccountNames(auth.isSimpleMode ? [] : [...draft.manifest.account_ids, ...draft.routing.rules.flatMap(rule => rule.ids)])
const form = ref<HTMLFormElement>()
const reasoning = ref<InstanceType<typeof ReasoningEffortPolicyFields>>()
const manifest = ref<InstanceType<typeof CodexManifestAccountsField>>()

function revealInvalid(event: Event) {
  if (!(event.target instanceof HTMLElement)) return
  let parent = event.target.closest('details')
  while (parent) {
    parent.open = true
    parent = parent.parentElement?.closest('details') ?? null
  }
}
async function reveal(section: string) {
  const panel = form.value?.querySelector<HTMLElement>(`[data-section="${section}"]`)
  if (panel instanceof HTMLDetailsElement) panel.open = true
  await nextTick()
  const first = panel?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')
  const control = first ?? panel?.querySelector<HTMLElement>('input, summary')
  control?.focus()
  control?.scrollIntoView?.({ block: 'nearest' })
}
function submit() {
  if (props.submitting) return
  const error = groupFormError(draft, auth.isSimpleMode, t)
  if (error?.section !== 'identity' && reasoning.value?.validate() === false) return void reveal('models')
  if (error) {
    app.showError(error.message)
    if (error.section === 'manifest') manifest.value?.validate()
    return void reveal(error.section === 'manifest' ? 'models' : error.section)
  }
  emit('save', buildGroupPayload(draft, auth.isSimpleMode))
}
</script>

<style scoped>
.group-editor { overflow-wrap: anywhere; }
.group-editor > div > details > summary { background: var(--ritel-surface-2); border-radius: 18px; padding-block: 10px; padding-inline-start: 16px; font-weight: 600; }
.group-editor > div > details > div { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 16px 4px 24px; }
@media (max-width: 767px) {
  .group-editor :deep(.btn-icon) { min-width: 44px; min-height: 44px; }
  .group-editor :deep(.btn) { white-space: normal; max-inline-size: 100%; }
  .group-editor :deep(.input) { min-inline-size: 0; max-inline-size: 100%; }
}
</style>
