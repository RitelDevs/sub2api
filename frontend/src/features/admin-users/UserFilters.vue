<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Select from '@/components/common/Select.vue'
import TableToolbarTarget from '@/components/common/TableToolbarTarget.vue'
import Icon from '@/components/icons/Icon.vue'
import type { UserFilters } from './useUserFilters'

const { filters, busy } = defineProps<{ filters: UserFilters; busy: boolean; usageSorted: boolean }>()
const emit = defineEmits<{ refresh: []; configure: [] }>()
const { t } = useI18n()
const choosing = ref(false)
const fields = computed(() => filters.attributes.items.filter(def => filters.visible.has(`attr_${def.id}`)))
const failures = computed(() => [
  { catalog: filters.attributes, label: t('admin.users.attributes.failedToLoad') },
  { catalog: filters.groups, label: t('admin.users.failedToLoadGroups') },
  { catalog: filters.keyGroups, label: `${t('admin.users.apiKeyGroupFilter')} · ${t('admin.users.failedToLoadGroups')}` }
].filter(({ catalog }) => catalog.failed && (catalog !== filters.keyGroups || filters.visible.has('apiKeyGroup'))))
</script>

<template>
  <div class="filter-controls">
    <SearchInput :model-value="filters.search" @update:model-value="filters.setSearch" class="user-search" :label="t('admin.users.searchUsers')"
      :placeholder="t('admin.users.searchUsers')" @search="value => { if (value === filters.search) filters.apply() }" />
    <button type="button" class="btn btn-secondary" aria-haspopup="dialog" :title="t('admin.users.filterSettings')" @click="choosing = true">
      <Icon name="filter" size="sm" />{{ t('common.filter') }}<span v-if="filters.activeCount">{{ filters.activeCount }}</span>
    </button>
    <TableToolbarTarget v-show="!usageSorted" />
    <slot />
    <RefreshButton class="ml-auto" :spinning="busy" :disabled="busy" @click="emit('refresh')" />
  </div>
  <div v-if="filters.visible.size || filters.filtered" class="filter-controls user-fields mt-2">
    <select v-if="filters.visible.has('role')" :value="filters.values.role" class="input" :aria-label="t('admin.users.form.roleLabel')" @change="filters.setField('role', ($event.target as HTMLSelectElement).value as UserFilters['values']['role'])">
      <option value="">{{ t('admin.users.allRoles') }}</option>
      <option v-for="role in ['admin', 'observer', 'user']" :key="role" :value="role">{{ t(`admin.users.roles.${role}`) }}</option>
    </select>
    <select v-if="filters.visible.has('status')" :value="filters.values.status" class="input" :aria-label="t('common.status')" @change="filters.setField('status', ($event.target as HTMLSelectElement).value as UserFilters['values']['status'])">
      <option value="">{{ t('admin.users.allStatus') }}</option>
      <option value="active">{{ t('common.active') }}</option>
      <option value="disabled">{{ t('admin.users.disabled') }}</option>
    </select>
    <Select v-if="filters.visible.has('group')" :model-value="filters.values.group" :options="filters.groupOptions"
      :loading="filters.groups.loading" searchable creatable :creatable-prefix="t('admin.users.fuzzySearch')"
      :aria-label="t('admin.users.searchAuthorizedGroups')" :search-placeholder="t('admin.users.searchAuthorizedGroups')" @update:model-value="filters.setField('group', $event)" />
    <Select v-if="filters.visible.has('apiKeyGroup')" :model-value="filters.values.apiKeyGroup" :options="filters.keyGroupOptions"
      :loading="filters.keyGroups.loading" searchable :placeholder="filters.values.apiKeyGroup ? `#${filters.values.apiKeyGroup}` : t('admin.users.allApiKeyGroups')"
      :aria-label="t('admin.users.searchApiKeyGroups')" :search-placeholder="t('admin.users.searchApiKeyGroups')" @update:model-value="filters.setField('apiKeyGroup', $event)" />
    <template v-for="field in fields" :key="field.id">
      <select v-if="field.type === 'select' || field.type === 'multi_select'" class="input" :aria-label="field.name"
        :value="filters.values.attributes[field.id] || ''" @change="filters.setAttribute(field.id, ($event.target as HTMLSelectElement).value); filters.apply()">
        <option value="">{{ field.name }}</option>
        <option v-for="option in field.options" :key="option.value" :value="option.value">{{ option.label }}</option>
      </select>
      <form v-else class="flex gap-1" @submit.prevent="filters.apply">
        <input class="input min-w-0" :type="field.type === 'number' ? 'number' : 'text'" step="any"
          :aria-label="field.name" :placeholder="field.name" :value="filters.values.attributes[field.id]"
          @input="filters.setAttribute(field.id, ($event.target as HTMLInputElement).value)" />
        <button class="btn btn-ghost btn-icon" type="submit" :aria-label="`${t('common.apply')} · ${field.name}`"><Icon name="check" size="sm" /></button>
      </form>
    </template>
    <button v-if="filters.filtered || filters.activeCount" type="button" class="btn btn-ghost" @click="filters.clear">{{ t('admin.accounts.clearFilters') }}</button>
  </div>
  <div v-for="failure in failures" :key="failure.label" role="alert" class="mt-2 flex flex-wrap items-center gap-2 text-sm">
    {{ failure.label }}<button type="button" class="btn btn-secondary" @click="failure.catalog.reload">{{ t('common.retry') }}</button>
  </div>
  <BaseDialog v-if="choosing" :show="true" width="narrow" :title="t('admin.users.filterSettings')" @close="choosing = false">
    <div class="choice-list">
      <label v-for="option in filters.options" :key="option.key">
        <input type="checkbox" :value="option.key" :checked="filters.visible.has(option.key)" @change="filters.toggle(option.key)" />
        {{ option.name }}
      </label>
    </div>
    <template #footer>
      <div class="flex flex-wrap justify-between gap-2">
        <button class="btn btn-ghost" type="button" @click="choosing = false; emit('configure')">
          <Icon name="cog" size="sm" />{{ t('admin.users.attributes.configButton') }}
        </button>
        <button class="btn btn-primary" type="button" @click="choosing = false">{{ t('common.close') }}</button>
      </div>
    </template>
  </BaseDialog>
</template>

<style scoped>
.user-search { width: min(100%, 320px); }
.user-fields > :not(button) { flex: 1 1 180px; max-width: 256px; }
@media (max-width: 639px) {
  .user-search, .user-fields > :not(button) { width: 100%; max-width: none; }
}
</style>
