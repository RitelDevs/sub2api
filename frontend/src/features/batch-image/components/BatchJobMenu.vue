<script setup lang="ts">
import { watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useFloatingMenu } from '@/composables/useFloatingMenu'

const { t } = useI18n()
defineProps<{ retryable: boolean; retrying: boolean }>()
defineEmits<{ retry: []; delete: [] }>()
const { trigger, panel, open, position, toggle, onKeydown, close, closeAndFocus } = useFloatingMenu({ width: 176, height: 140, teleported: true })
watch(open, (visible, _, cleanup) => {
  if (!visible) return
  function onScroll(event: Event) {
    if (!(event.target instanceof Node && panel.value?.contains(event.target))) close()
  }
  window.addEventListener('resize', close)
  window.addEventListener('scroll', onScroll, true)
  cleanup(() => {
    window.removeEventListener('resize', close)
    window.removeEventListener('scroll', onScroll, true)
  })
})
</script>

<template>
  <button ref="trigger" type="button" class="btn btn-ghost btn-icon" :aria-label="t('batchImage.actions.moreActions')"
    :title="t('batchImage.actions.moreActions')" :aria-expanded="open" aria-haspopup="menu" @click.stop="toggle" @keydown="onKeydown">
    <Icon name="more" size="md" />
  </button>
  <Teleport to="body">
    <div v-if="open" ref="panel" role="menu" data-testid="batch-job-more-menu" :aria-label="t('batchImage.actions.moreActions')"
      class="dropdown overflow-y-auto overscroll-contain [overflow-wrap:anywhere]" :style="position" @keydown="onKeydown">
      <button v-if="retryable" type="button" role="menuitem" class="dropdown-item" :disabled="retrying" @click="closeAndFocus(); $emit('retry')">
        <Icon name="refresh" size="sm" />{{ t('batchImage.actions.retryFailedItems') }}
      </button>
      <button type="button" role="menuitem" class="dropdown-item text-[var(--ritel-danger)]" @click="closeAndFocus(); $emit('delete')">
        <Icon name="trash" size="sm" />{{ t('batchImage.actions.deleteRecords') }}
      </button>
    </div>
  </Teleport>
</template>
