<template>
  <button ref="trigger" type="button" class="keys-group-button" :disabled="disabled"
    :aria-expanded="disabled || multiple ? undefined : open" :aria-controls="open ? menuId : undefined" :aria-haspopup="disabled ? undefined : 'dialog'"
    :title="disabled ? undefined : `${name} · ${t('keys.clickToChangeGroup')}`" @click.stop="activate" @keydown="triggerKeydown">
    <span>{{ name }}</span>
    <span v-if="multiple && multiGroup">+{{ (record.group_ids?.length ?? 0) - 1 }}</span>
    <Icon v-if="!disabled" name="chevronDown" size="xs" />
  </button>
  <Teleport to="body">
    <div v-if="open" :id="menuId" ref="panel" role="dialog" :aria-label="t('keys.clickToChangeGroup')"
      data-testid="key-group-selector" class="group-menu z-50" :style="position" @keydown="panelKeydown">
      <input ref="search" v-model="query" type="search" class="input" :aria-label="t('keys.searchGroup')" :placeholder="t('keys.searchGroup')" />
      <div class="group-menu-list">
        <button v-for="option in filtered" :key="option.value" type="button" class="dropdown-item" tabindex="-1"
          :aria-pressed="record.group_id === option.value" :title="option.description || undefined" @click="choose(option.value)">
          <GroupOptionItem v-bind="option.badge" :description="option.description" :selected="record.group_id === option.value" />
        </button>
        <p v-if="!filtered.length" class="py-4 text-center text-ink-muted" role="status">
          {{ loading ? t('common.loading') : options ? t('keys.noGroupFound') : keyWorkbenchText(locale).pricingError }}
          <button v-if="!loading && !options" type="button" class="btn btn-secondary" @click="emit('refresh')">{{ t('common.retry') }}</button>
        </p>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFloatingMenu } from '@/composables/useFloatingMenu'
import GroupOptionItem from '@/components/common/GroupOptionItem.vue'
import Icon from '@/components/icons/Icon.vue'
import { keyWorkbenchText } from '@/components/keys/keyWorkbenchTypes'
import type { ApiKey } from '@/types'
import type { GroupOption } from './useKeyCatalog'

const props = defineProps<{
  record: ApiKey
  disabled: boolean
  multiGroup: boolean
  options?: GroupOption[]
  loading: boolean
}>()
const emit = defineEmits<{ edit: []; refresh: []; select: [id: number] }>()
const { t, locale } = useI18n()
const menuId = useId()
const name = computed(() => props.record.group?.name || t('keys.noGroup'))
const multiple = computed(() => (props.record.group_ids?.length ?? 0) > 1)
const search = ref<HTMLInputElement>()
const query = ref('')
const filtered = computed(() => {
  const text = query.value.trim().toLowerCase()
  return (props.options ?? []).filter(option => !text || option.label.toLowerCase().includes(text) ||
    option.description?.toLowerCase().includes(text))
})
const { trigger, panel, open, position, close, closeAndFocus, onKeydown } = useFloatingMenu({
  width: 380, height: 400, teleported: true,
})
watch([() => props.disabled, multiple, () => props.record.id], close)
watch(open, visible => {
  if (!visible) return
  query.value = ''
  emit('refresh')
  void nextTick(() => { if (open.value) search.value?.focus() })
})
function activate() {
  if (multiple.value) emit('edit')
  else open.value = !open.value
}
function triggerKeydown(event: KeyboardEvent) {
  if (!multiple.value) onKeydown(event)
}
function panelKeydown(event: KeyboardEvent) {
  if (event.target === search.value) {
    if (event.isComposing || ['Home', 'End'].includes(event.key)) return
    if (event.key === 'Enter' || event.key === 'ArrowUp') {
      event.preventDefault()
      const list = panel.value?.querySelectorAll('button')
      const item = list?.[event.key === 'ArrowUp' ? list.length - 1 : 0]
      if (event.key === 'Enter') item?.click()
      else item?.focus()
      return
    }
  }
  onKeydown(event)
}
function choose(id: number) {
  closeAndFocus()
  emit('select', id)
}
</script>

<style scoped>
.keys-group-button { display: inline-flex; max-width: 100%; min-height: 44px; align-items: center; gap: 8px; text-align: left; }
.keys-group-button > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.keys-group-button > :not(:first-child) { flex: none; }
.keys-group-button:hover:not(:disabled) { color: var(--ritel-primary); }
.keys-group-button:disabled { opacity: .5; cursor: not-allowed; }
.group-menu { display: flex; flex-direction: column; gap: 8px; padding: 8px; border-radius: var(--ritel-radius-menu); background: var(--ritel-surface-2); box-shadow: var(--ritel-lift); }
.group-menu-list { min-height: 0; max-height: 320px; overflow-y: auto; overscroll-behavior: contain; }
.group-menu [aria-pressed='true'] { background: var(--ritel-primary-container); }
</style>
