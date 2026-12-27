<template>
  <div class="workspace-row-actions" @click.stop>
    <button type="button" class="btn btn-ghost btn-icon" :title="t('common.edit')" @click="emit('action', 'edit')">
      <Icon name="edit" size="sm" /><span class="sr-only">{{ t('common.edit') }}</span>
    </button>
    <template v-if="!simple">
      <slot name="stats" />
      <button type="button" class="btn btn-ghost btn-icon" data-testid="group-duplicate" :disabled="duplicating"
        :title="duplicateLabel" @click="emit('action', 'duplicate')"><Icon name="copy" size="sm" /><span class="sr-only">{{ duplicateLabel }}</span></button>
      <button v-if="composite" type="button" class="btn btn-ghost btn-icon" data-testid="group-composite-routes"
        :title="t('admin.groups.compositeRoutes.action')" @click="emit('action', 'routes')">
        <Icon name="swap" size="sm" /><span class="sr-only">{{ t('admin.groups.compositeRoutes.action') }}</span>
      </button>
      <MoreActions>
        <button v-for="item in secondary" :key="item.action" type="button" class="btn btn-ghost justify-start" :data-testid="item.test"
          :class="{ 'text-[var(--ritel-danger)]': item.action === 'delete' }" @click="emit('action', item.action)">
          <Icon :name="item.icon" size="sm" />{{ t(item.label) }}
        </button>
      </MoreActions>
    </template>
    <button v-else type="button" class="btn btn-ghost btn-icon" :title="t('common.delete')" @click="emit('action', 'delete')">
      <Icon name="trash" size="sm" /><span class="sr-only">{{ t('common.delete') }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import MoreActions from '@/components/common/MoreActions.vue'

const secondary = [
  { action: 'rates', label: 'admin.groups.rateMultipliers', icon: 'dollar', test: 'group-rate-multipliers' },
  { action: 'rpm', label: 'admin.groups.rpmOverrides', icon: 'bolt', test: 'group-rpm-overrides' },
  { action: 'denied', label: 'admin.groups.userDeniedModels', icon: 'ban', test: 'group-user-denied-models' },
  { action: 'delete', label: 'common.delete', icon: 'trash', test: 'group-delete' },
] as const
export type RowAction = 'edit' | 'duplicate' | 'routes' | typeof secondary[number]['action']
const props = defineProps<{ simple: boolean, composite: boolean, duplicating: boolean }>()
const emit = defineEmits<{ action: [action: RowAction] }>()
const { t } = useI18n()
const duplicateLabel = computed(() => t(props.duplicating ? 'admin.groups.duplicating' : 'admin.groups.duplicate'))
</script>

<style scoped>
@media (max-width: 767px) {
  .workspace-row-actions { flex-wrap: wrap; }
  .workspace-row-actions :deep(button) { min-width: 44px; min-height: 44px; }
}
</style>
