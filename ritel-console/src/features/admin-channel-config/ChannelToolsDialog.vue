<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import ProfitProviders from '@/components/admin/operations/ProfitProviders.vue'

export type ChannelTool = 'connections' | 'pools' | 'observations'
defineProps<{ tool: ChannelTool; userId?: number }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const { t } = useI18n()
const { lazy, retry } = useTaskDialogs()
const UpstreamPools = lazy(() => import('@/components/admin/operations/UpstreamPools.vue'))
const UpstreamAnalytics = lazy(() => import('@/components/admin/operations/UpstreamAnalytics.vue'))
const MatureProvidersPanel = lazy(() => import('@/components/admin/operations/MatureProvidersPanel.vue'))
const links = ref<InstanceType<typeof ProfitProviders>>()
function providerChanged() {
  void links.value?.refresh()
  emit('changed')
}
</script>

<template>
  <BaseDialog show :title="t(`channelConfig.${tool}`)" width="extra-wide" @close="emit('close')">
    <div v-if="tool === 'connections'" class="min-w-0 space-y-5">
      <MatureProvidersPanel passive @changed="providerChanged" />
      <ProfitProviders ref="links" @changed="emit('changed')" />
    </div>
    <UpstreamPools v-else-if="tool === 'pools'" in-dialog :user-id="userId" @changed="emit('changed')" />
    <UpstreamAnalytics v-else embedded />
  </BaseDialog>
  <DialogLoadError v-if="retry" @retry="retry" @close="emit('close')" />
</template>
