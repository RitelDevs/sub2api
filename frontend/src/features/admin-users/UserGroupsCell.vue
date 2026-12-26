<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { AdminGroup, AdminUser } from '@/types'
import type { UserFilters } from './useUserFilters'
const props = defineProps<{ user: AdminUser; groups: UserFilters['groups'] }>()
defineEmits<{ replace: [group: AdminGroup] }>()
const { t } = useI18n()
onMounted(props.groups.ensure)
const allowed = computed(() => props.groups.items.filter(group =>
  group.status === 'active' && group.subscription_type === 'standard' &&
  ((!group.is_exclusive && !props.user.restrict_public_groups) || props.user.allowed_groups?.includes(group.id))))
const exclusive = computed(() => allowed.value.filter(group => group.is_exclusive))
const shared = computed(() => allowed.value.filter(group => !group.is_exclusive).map(group => group.name))
</script>

<template>
  <div v-if="allowed.length" class="flex flex-wrap items-center gap-2">
    <button v-for="group in exclusive" :key="group.id" type="button" class="btn btn-secondary min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere]"
      :title="t('admin.users.clickToReplace')" @click.stop="$emit('replace', group)">
      {{ group.name }}<Icon name="swap" size="xs" />
    </button>
    <details v-if="shared.length" class="min-w-0 text-sm text-ink-muted" @click.stop>
      <summary>{{ shared.length }} {{ t('admin.users.publicLabel') }}</summary>
      <ul><li v-for="name in shared" :key="name">{{ name }}</li></ul>
    </details>
  </div>
  <span v-else>{{ groups.loading ? t('common.loading') : '—' }}</span>
</template>
