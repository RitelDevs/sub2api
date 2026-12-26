<script setup lang="ts">
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import type { AdminGroup } from '@/types'

const { lazy, ready, retry } = useTaskDialogs()
const dialogs = {
  rates: lazy(() => import('@/components/admin/group/GroupRateMultipliersModal.vue')),
  rpm: lazy(() => import('@/components/admin/group/GroupRPMOverridesModal.vue')),
  denied: lazy(() => import('@/components/admin/group/GroupUserDeniedModelsModal.vue')),
}
export type OverrideTarget = { kind: keyof typeof dialogs; group: AdminGroup }
defineProps<{ target: OverrideTarget }>()
defineEmits<{ close: []; success: [] }>()
</script>

<template>
  <component :is="dialogs[target.kind]" :group="target.group" :show="ready" @vue:mounted="ready = true"
    @close="$emit('close')" @success="$emit('success')" />
  <DialogLoadError v-if="retry" @retry="retry" @close="$emit('close')" />
</template>
