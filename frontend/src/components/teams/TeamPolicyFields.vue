<template>
  <div class="space-y-5">
    <div class="grid gap-4 sm:grid-cols-2">
      <label>
        <span class="input-label">{{ t('teams.members.quotaLimitLabel') }}</span>
        <input v-model.number="quota" class="input w-full" type="number" min="0" step="any" required data-testid="policy-limit" />
      </label>
      <label>
        <span class="input-label">{{ t('teams.members.period') }}</span>
        <select v-model="period" class="input w-full" data-testid="policy-period">
          <option value="lifetime">{{ t('teams.members.lifetime') }}</option>
          <option value="monthly">{{ t('teams.members.monthly') }}</option>
        </select>
      </label>
      <p class="input-hint !mt-0 sm:col-span-2">
        {{ t('teams.members.quotaLimitHint') }}{{ period === 'monthly' ? ' ' + t('teams.members.monthlyHint') : '' }}
      </p>
    </div>
    <fieldset>
      <legend class="input-label flex items-center gap-2">
        {{ t('teams.members.groupScope') }}
        <NewFeatureBadge v-if="authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.teamMemberPolicy" :user-id="authStore.user?.id" />
      </legend>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="group in groupList" :key="group.id" type="button" class="chip"
          :aria-pressed="selected.includes(group.id)" :data-testid="`policy-group-${group.id}`"
          @click="toggle(group.id)"
        >{{ group.name }}</button>
      </div>
      <p class="input-hint" aria-live="polite">
        {{ selected.length ? t('teams.members.selectedGroups', { count: selected.length })
          : t(editing && wasRestricted ? 'teams.members.removeGroupLimit' : 'teams.members.allGroups') }}
      </p>
    </fieldset>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TeamQuotaPeriod } from '@/types/teams'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const props = defineProps<{ groups: { id: number; name: string }[]; editing?: boolean; wasRestricted?: boolean }>()
const quota = defineModel<string | number>('quota', { required: true })
const period = defineModel<TeamQuotaPeriod>('period', { required: true })
const selected = defineModel<number[]>('selected', { required: true })
const { t } = useI18n()
// Keep an existing restriction visible even if the editor cannot use this group.
const groupList = computed(() => [
  ...props.groups,
  ...selected.value.filter(id => !props.groups.some(g => g.id === id)).map(id => ({ id, name: '#' + id })),
])
function toggle(id: number) {
  selected.value = selected.value.includes(id) ? selected.value.filter(x => x !== id) : [...selected.value, id]
}
</script>
