<template>
  <section class="min-w-0 space-y-3 pt-4">
    <SwitchField v-model="state.enabled" :label="t('admin.groups.modelAllowlist.title')" :hint="t('admin.groups.modelAllowlist.hint')">
      <NewFeatureBadge v-if="userId != null" :user-id="userId" :notice-id="NEW_FEATURE_NOTICES.groupPublishedModels" />
    </SwitchField>
    <GroupModelPublication v-if="state.enabled" :state="state" :loading="loading" :unavailable="unavailable" @retry="$emit('retry')" />
  </section>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import GroupModelPublication from '@/views/admin/GroupModelPublication.vue'
import type { ModelAllowlistState } from '@/views/admin/groupModelAllowlist'

withDefaults(defineProps<{ loading: boolean, unavailable?: boolean, userId?: number }>(), {
  unavailable: false,
})
defineEmits<{ retry: [] }>()
const state = defineModel<ModelAllowlistState>({ required: true })
const { t } = useI18n()
</script>
