<template>
  <SubsitePage v-bind="page" section="groups" :description="t('companySites.pricingDescription')" @refresh="refresh">
    <section class="card card-body grid min-w-0 gap-4">
      <div class="flex flex-wrap items-start justify-between gap-5">
        <div class="min-w-0 max-w-xl">
          <AppHeading as="h2" variant="section">{{ t('companySites.globalMarkup') }}</AppHeading>
          <p class="ritel-number-display mt-1 break-all text-2xl">{{ savedMarkup }}%</p>
          <p class="mt-2 text-sm text-ink-muted">{{ t('companySites.markupHint') }}</p>
          <p class="mt-1 text-sm text-ink-muted">{{ t('companySites.pricingHint') }}</p>
        </div>
        <form class="flex min-w-0 flex-wrap items-start gap-3" @submit.prevent="saveMarkup">
          <MarkupInput v-model="markup" class="max-w-full" :label="t('companySites.globalMarkup')" :disabled="locked" />
          <button class="btn btn-primary" :disabled="locked || !validPercent(markup)">{{ t('common.save') }}</button>
        </form>
      </div>
      <p v-if="page.site?.status !== 'active'" class="text-sm text-ink-muted">{{ t('companySites.inactiveHint') }}</p>
    </section>
    <section class="grid min-w-0 gap-4">
      <div class="flex flex-wrap items-center gap-2">
        <AppHeading as="h2" variant="section">{{ t('companySites.authorizedGroups') }}</AppHeading>
        <StatusBadge v-if="!groupsError" status="count" tone="primary" class="tabular-nums" :label="String(groups.length)" />
      </div>
      <div v-if="groupsError" role="alert" class="flex flex-wrap items-center justify-between gap-3">
        <p class="input-error-text">{{ t('companySites.groupsError') }} · {{ groupsError }}</p>
        <button type="button" class="btn btn-secondary btn-sm" :disabled="page.busy" @click="action(loadGroups, false)">{{ t('common.retry') }}</button>
      </div>
      <DataTable v-else :columns="columns" :data="groups" row-key="group_id" column-order-key="user-subsite-pricing"
        :loading="page.busy" :expandable-actions="false">
        <template #cell-group="{ row }">
          <span class="font-medium">{{ row.display_name || row.group_name }}</span>
          <span v-if="row.display_name && row.display_name !== row.group_name" class="cell-note">{{ row.group_name }}</span>
        </template>
        <template #cell-status><StatusBadge status="enabled" tone="success" :label="t('companySites.enabled')" /></template>
        <template #cell-floor="{ value }"><span class="font-mono tabular-nums">{{ value }}×</span></template>
        <template #cell-effective_sell_multiplier="{ value }"><strong class="font-mono tabular-nums">{{ value }}×</strong></template>
        <template #cell-markup="{ row }">
          <StatusBadge v-if="row.markup_override != null" status="override" tone="primary" class="max-w-full whitespace-normal tabular-nums"
            :label="`${t('companySites.override')} · ${toPercent(row.markup_override)}%`" />
          <StatusBadge v-else-if="row.sell_multiplier != null" status="fixed" tone="primary" class="max-w-full whitespace-normal" :label="t('companySites.fixedPrice')" />
          <StatusBadge v-else status="inherited" tone="neutral" :label="t('companySites.inherited')" />
        </template>
        <template #cell-actions="{ row }">
          <form v-if="editing === row.group_id" class="flex flex-wrap items-start justify-end gap-2" @submit.prevent="saveOverride(row.group_id)">
            <MarkupInput v-model="override" class="max-w-full" :label="`${row.group_name} · ${t('companySites.groupMarkup')}`" :disabled="locked" />
            <button class="btn btn-primary btn-sm" :disabled="locked || !validPercent(override)">{{ t('common.save') }}</button>
            <button type="button" class="btn btn-secondary btn-sm" :disabled="locked" @click="editing = null">{{ t('common.cancel') }}</button>
          </form>
          <div v-else class="flex flex-wrap justify-end gap-2">
            <button type="button" class="btn btn-ghost btn-sm" :disabled="locked" @click="edit(row)">{{ t('companySites.editMarkup') }}</button>
            <button v-if="row.markup_override != null || row.sell_multiplier != null" type="button" class="btn btn-ghost btn-sm"
              :disabled="locked" @click="reset(row.group_id)">{{ t('companySites.restoreGlobal') }}</button>
          </div>
        </template>
        <template #empty><EmptyState :title="t('companySites.noGroups')" :description="t('companySites.noGroupsHint')" /></template>
      </DataTable>
    </section>
  </SubsitePage>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { subsitesAPI, type SubsiteOwnerGroup } from '@/api/subsites'
import AppHeading from '@/components/common/AppHeading.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import MarkupInput from '@/components/user/subsite/MarkupInput.vue'
import SubsitePage from '@/components/user/subsite/SubsitePage.vue'
import { useSubsitePage } from '@/components/user/subsite/useSubsitePage'
import { validPercent } from '@/components/user/subsite/validation'
import { extractTeamErrorMessage } from '@/utils/teamFormat'

const { t } = useI18n()
const columns = computed(() => [
  { key: 'group', label: t('companySites.group') },
  { key: 'status', label: t('common.status') },
  { key: 'floor', label: t('companySites.floor'), class: 'text-right whitespace-normal' },
  { key: 'effective_sell_multiplier', label: t('companySites.effectiveSale'), class: 'text-right whitespace-normal' },
  { key: 'markup', label: t('companySites.groupMarkup'), width: 200 },
  { key: 'actions', label: t('common.actions'), width: 264, class: 'text-right' },
])
const groups = ref<SubsiteOwnerGroup[]>([])
const groupsError = ref('')
const markup = ref<number | ''>('')
const savedMarkup = ref(0)
const editing = ref<number | null>(null)
const override = ref<number | ''>('')
const { page, refresh, action } = useSubsitePage(async site => {
  if (!site) return
  const [result] = await Promise.all([subsitesAPI.markup(site.id), loadGroups(site.id)])
  markup.value = savedMarkup.value = toPercent(result.markup_rate)
})
const locked = computed(() => page.busy || page.site?.status !== 'active')

async function loadGroups(id: number) {
  editing.value = null
  try {
    groups.value = await subsitesAPI.groups(id)
    groupsError.value = ''
  } catch (error) {
    groupsError.value = extractTeamErrorMessage(error, t('common.error'))
  }
}

function toPercent(rate: number) {
  return Number((rate * 100).toFixed(4))
}

function saveMarkup() {
  const percent = markup.value
  if (locked.value || !validPercent(percent)) return
  action(async id => {
    await subsitesAPI.saveMarkup(id, Number((percent / 100).toFixed(6)))
    savedMarkup.value = percent
    await loadGroups(id)
  })
}

function edit(group: SubsiteOwnerGroup) {
  editing.value = group.group_id
  override.value = group.markup_override == null ? savedMarkup.value : toPercent(group.markup_override)
}

function saveOverride(groupId: number) {
  const percent = override.value
  if (locked.value || !validPercent(percent)) return
  action(async id => {
    await subsitesAPI.saveOverride(id, groupId, Number((percent / 100).toFixed(6)))
    await loadGroups(id)
  })
}

function reset(groupId: number) {
  action(async id => {
    await subsitesAPI.clearOverride(id, groupId)
    await loadGroups(id)
  })
}
</script>
