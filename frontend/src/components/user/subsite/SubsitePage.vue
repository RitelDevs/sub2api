<template>
  <AppLayout :title="t(section === 'settings' ? 'companySites.title' : `companySites.${section}`)">
    <template #actions>
      <RefreshButton :spinning="loading || busy" :disabled="loading || busy" @click="emit('refresh')" />
    </template>
    <div class="subsite-page open-page">
      <nav class="flex flex-wrap gap-2" :aria-label="t('companySites.title')">
        <RouterLink v-for="item in links" :key="item.path" :to="item.path" class="btn"
          :class="section === item.key ? 'btn-tonal' : 'btn-secondary'">{{ t(`companySites.${item.key}`) }}</RouterLink>
      </nav>
      <LoadingRegion v-if="loading"><div class="skeleton h-72 !rounded-[36px]"></div></LoadingRegion>
      <template v-else>
        <p v-if="error" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-3 rounded-[22px] px-5 py-3.5">
          {{ error }}<button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('refresh')">{{ t('common.retry') }}</button>
        </p>
        <template v-if="section === 'settings' || !error">
          <div v-if="!site && section !== 'settings'" class="card">
            <EmptyState :title="t('companySites.apply')" :description="t('companySites.openFirst')">
              <template #action><RouterLink to="/my-sites" class="btn btn-primary">{{ t('companySites.settings') }}</RouterLink></template>
            </EmptyState>
          </div>
          <slot v-else />
        </template>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { Subsite } from '@/api/subsites'
import AppLayout from '@/components/layout/AppLayout.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'

defineProps<{
  section: 'settings' | 'groups' | 'customerLedger'
  description?: string
  site: Subsite | null
  busy: boolean
  loading: boolean
  error: string
}>()
const emit = defineEmits<{ refresh: [] }>()
const { t } = useI18n()
const links = [
  { path: '/my-sites', key: 'settings' },
  { path: '/my-sites/pricing', key: 'groups' },
  { path: '/my-sites/customers', key: 'customerLedger' },
]
</script>

<style scoped>
.subsite-page :deep(.text-muted) { color: var(--ritel-text-muted); }
.subsite-page :deep(.text-highlighted) { color: var(--ritel-text); }
.subsite-page :deep(.text-error) { color: var(--ritel-danger); }
.subsite-page :deep(.bg-elevated) { background: var(--ritel-surface-2); }
</style>
