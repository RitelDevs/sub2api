<template>
  <div class="usage-filter-dropdown">
    <label :for="id" :class="showLabel ? 'input-label' : 'sr-only'">{{ label }}</label>
    <div class="usage-search" :data-set="clearable || undefined">
      <input :id="id" v-model="keyword" type="text" class="input" autocomplete="off" :placeholder="placeholder" @input="emit('search')" @focus="emit('focus')" />
      <button v-if="clearable" type="button" :aria-label="`${t('common.clear')} · ${label}`" :data-testid="`clear-${name}`" @click="emit('clear')"><Icon name="x" size="sm" /></button>
    </div>
    <div v-if="open && options.length" class="usage-search-menu">
      <button v-for="option in options" :key="option.id" type="button" @click="emit('select', option)">
        <span>{{ option.label || `#${option.id}` }}<small v-if="option.deleted"> {{ t('admin.usage.userDeletedBadge') }}</small></span>
        <small>#{{ option.id }}</small>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts" generic="T extends { id: number; label: string; deleted?: boolean }">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

defineProps<{ name: string; label: string; placeholder: string; options: T[]; open: boolean; clearable: boolean; showLabel?: boolean }>()
const emit = defineEmits<{ search: []; focus: []; clear: []; select: [option: T] }>()
const keyword = defineModel<string>({ required: true })
const id = useId()
const { t } = useI18n()
</script>

<style scoped>
.usage-filter-dropdown { position: relative; min-width: 0; }
.usage-search { position: relative; }
.usage-search .input { width: 100%; padding-right: 40px; text-overflow: ellipsis; }
.usage-search > button { position: absolute; top: 50%; right: 6px; display: grid; width: 32px; height: 32px; place-items: center; border-radius: 50%; transform: translateY(-50%); }
.usage-search > button:hover { background: var(--ritel-surface-4); }
.usage-search-menu { position: absolute; z-index: 40; top: calc(100% + 6px); left: 0; width: max-content; min-width: 100%; max-width: min(360px, calc(100vw - 32px)); max-height: 280px; padding: 8px; overflow: auto; border-radius: var(--ritel-radius-menu); background: var(--ritel-surface-2); box-shadow: var(--ritel-lift); }
.usage-search-menu button { display: flex; width: 100%; min-height: 44px; align-items: center; justify-content: space-between; gap: 16px; padding: 8px 14px; border-radius: 18px; text-align: left; }
.usage-search-menu button:hover, .usage-search-menu button:focus-visible { background: var(--ritel-surface-4); }
.usage-search-menu button > span { min-width: 0; overflow-wrap: anywhere; }
small { flex: none; color: var(--ritel-muted); font-size: .8125rem; }
</style>
