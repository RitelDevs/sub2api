<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import UserPlatformQuotaCell from '@/components/user/UserPlatformQuotaCell.vue'
import type { useUserQuotas } from './useUserQuotas'

const props = defineProps<{ source: ReturnType<typeof useUserQuotas>; id: number }>()
defineEmits<{ edit: [] }>()
const { t } = useI18n()
const result = computed(() => props.source.results.get(props.id))
watch([() => props.id, props.source.revision], () => props.source.request(props.id), { immediate: true })
</script>

<template>
  <button v-if="result === null" type="button" class="btn btn-secondary" @click.stop="source.request(id, true)">
    {{ t('admin.users.platformQuota.loadFailed') }} · {{ t('common.retry') }}
  </button>
  <button v-else type="button" class="quota-cell min-h-11 max-w-full text-left underline-offset-4 hover:underline"
    :title="t('admin.users.platformQuota.cellColumnTooltip')" @click.stop="$emit('edit')">
    <UserPlatformQuotaCell :quotas="result" />
  </button>
</template>

<style scoped>
.quota-cell :deep(.whitespace-nowrap) { flex-wrap: wrap; white-space: normal; overflow-wrap: anywhere; }
</style>
