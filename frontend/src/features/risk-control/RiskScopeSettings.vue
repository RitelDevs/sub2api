<template>
  <div class="space-y-5">
    <section class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <AppHeading as="h3" variant="subsection">{{ t('admin.riskControl.groupScope') }}</AppHeading>
        <SegmentedControl v-model="scope.all_groups" :label="t('admin.riskControl.groupScope')" :options="[
          { value: true, label: t('admin.riskControl.allGroups') },
          { value: false, label: t('admin.riskControl.selectedGroups') },
        ]" />
      </div>
      <template v-if="!scope.all_groups">
        <label data-field-role="filter" class="block">
          <span class="sr-only">{{ t('admin.riskControl.searchGroups') }}</span>
          <input v-model.trim="search" type="search" class="input" :placeholder="t('admin.riskControl.searchGroups')" />
        </label>
        <div class="choice-list max-h-64 overflow-y-auto">
          <label v-for="group in filtered" :key="group.id">
            <input v-model="scope.group_ids" type="checkbox" :value="group.id" />
            <span>{{ group.name }} · {{ group.platform }}</span>
          </label>
          <p v-if="!filtered.length" class="input-hint">{{ t('admin.riskControl.noGroups') }}</p>
        </div>
      </template>
    </section>
    <section class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <AppHeading as="h3" variant="subsection">{{ t('admin.riskControl.modelFilter') }}</AppHeading>
        <SegmentedControl :model-value="scope.model_filter.type" :options="models" :label="t('admin.riskControl.modelFilter')"
          @update:model-value="setModelMode" />
      </div>
      <p class="input-hint">{{ t('admin.riskControl.modelFilterHint') }} {{ t(`admin.riskControl.${modelKeys[scope.model_filter.type]}Desc`) }}</p>
      <template v-if="scope.model_filter.type !== 'all'">
        <p class="input-label">{{ t('admin.riskControl.modelFilterModels') }} · {{ modelSummary(scope.model_filter, t) }}</p>
        <ModelWhitelistSelector v-model="scope.model_filter.models" />
      </template>
    </section>
    <ModerationUpstreamAccountSelector v-model="scope.upstream_account_ids" v-model:scope="scope.upstream_account_scope"
      :groups="groups" :disabled="disabled" @busy="$emit('busy', $event)">
      <template #badge><NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.moderationUpstreamAccountScope" :user-id="auth.user?.id" /></template>
    </ModerationUpstreamAccountSelector>
    <RiskControlExcludedAccountsSelector v-model="scope.excluded_accounts" :all-groups="scope.all_groups" :group-ids="scope.group_ids" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminGroup } from '@/types'
import type { ContentModerationModelFilterType } from '@/api/admin/riskControl'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import ModerationUpstreamAccountSelector from '@/components/admin/moderation/ModerationUpstreamAccountSelector.vue'
import ModelWhitelistSelector from '@/components/account/ModelWhitelistSelector.vue'
import RiskControlExcludedAccountsSelector from '@/components/admin/RiskControlExcludedAccountsSelector.vue'
import type { ScopeDraft } from './types'
import { modelKeys, modelSummary } from './riskControlPresentation'

const props = defineProps<{ groups: AdminGroup[]; disabled: boolean }>()
defineEmits<{ busy: [value: boolean] }>()
const scope = defineModel<ScopeDraft>({ required: true })
const auth = useAuthStore()
const { t } = useI18n()
const search = ref('')
const filtered = computed(() => {
  const term = search.value.toLowerCase()
  return props.groups.filter(group => !term || [group.name, group.platform].some(value => String(value).toLowerCase().includes(term)))
})
const models = computed(() => (Object.keys(modelKeys) as ContentModerationModelFilterType[]).map(value => ({
  value, label: t(`admin.riskControl.${modelKeys[value]}`),
})))
function setModelMode(type: ContentModerationModelFilterType) {
  scope.value.model_filter.type = type
  if (type === 'all') scope.value.model_filter.models = []
}
</script>
