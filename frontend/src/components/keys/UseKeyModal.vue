<template>
  <BaseDialog :show="show" :title="t('keys.useKeyModal.title')" width="wide" @close="emit('close')">
    <div ref="body" tabindex="-1" class="outline-none">
      <Panel v-if="Panel" ref="connectionPanel" v-bind="props" />
      <div v-else-if="failed" role="alert" class="flex flex-wrap items-center gap-3">
        {{ t('consoleUi.dashboard.loadFailed') }}
        <button type="button" class="btn btn-secondary" @click="retry">{{ t('common.retry') }}</button>
      </div>
      <p v-else role="status">{{ t('common.loading') }}</p>
    </div>
    <template #footer>
      <div class="flex flex-wrap justify-end gap-3">
        <slot name="footer-actions" :selection="connectionPanel?.quickConfigSelection" />
        <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.close') }}</button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { loadKeyConnectionPanel, type KeyConnectionProps } from './keyConnection'

const props = defineProps<KeyConnectionProps>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const body = ref<HTMLElement>()
const Panel = shallowRef<typeof import('./KeyConnectionPanel.vue').default>()
const connectionPanel = shallowRef<InstanceType<NonNullable<typeof Panel.value>>>()
const failed = ref(false)
const attempt = ref(0)

// Keep the same dialog and focus trap throughout loading, retries and configuration.
watch([() => props.show, attempt], async ([open], _, onCleanup) => {
  if (!open || Panel.value) return
  let current = true
  onCleanup(() => { current = false })
  failed.value = false
  try {
    const panel = await loadKeyConnectionPanel()
    if (current) Panel.value = panel
  } catch {
    if (current) failed.value = true
  }
}, { immediate: true })

function retry() {
  body.value?.focus({ preventScroll: true })
  attempt.value++
}
</script>
