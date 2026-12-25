<template>
  <div class="theme-switcher">
    <button ref="trigger" type="button" class="theme-switcher-trigger"
      :title="`${t('common.theme.label')}: ${t(`common.theme.${preference}`)}`"
      :aria-label="t('common.theme.label')" aria-haspopup="menu" :aria-expanded="open" :aria-controls="menuId"
      @click="toggle" @keydown="onKeydown">
      <Icon :name="currentIcon" size="md" aria-hidden="true" />
    </button>
    <Teleport to="body">
      <div v-if="open" :id="menuId" ref="panel" role="menu" :aria-label="t('common.theme.label')"
        class="theme-switcher-menu" :style="position" @keydown="onKeydown">
        <button v-for="(choice, index) in choices" :key="choice.value" type="button" role="menuitemradio"
          :aria-checked="preference === choice.value" :tabindex="index === activeIndex ? 0 : -1"
          class="theme-switcher-choice" :class="{ 'is-selected': preference === choice.value }"
          @focus="activeIndex = index" @click="selectTheme(choice.value)">
          <Icon :name="choice.icon" size="md" aria-hidden="true" />
          <span>{{ t(`common.theme.${choice.value}`) }}</span>
          <Icon v-if="preference === choice.value" name="check" size="sm" class="theme-switcher-check" aria-hidden="true" />
        </button>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useFloatingMenu } from '@/composables/useFloatingMenu'
import { useTheme, type ThemePreference } from '@/composables/useTheme'

const { t } = useI18n()
const { preference, setTheme } = useTheme()
const choices = [
  { value: 'system', icon: 'monitor' },
  { value: 'light', icon: 'sun' },
  { value: 'dark', icon: 'moon' }
] as const
const currentIcon = computed(() => choices.find(choice => choice.value === preference.value)?.icon ?? 'monitor')
const menuId = `theme-menu-${useId()}`
const { trigger, panel, open, position, activeIndex, toggle, onKeydown, closeAndFocus } = useFloatingMenu({
  width: 176,
  height: panel => panel?.scrollHeight || 136,
  teleported: true,
  selectedIndex: () => Math.max(0, choices.findIndex(choice => choice.value === preference.value))
})

function selectTheme(value: ThemePreference) {
  if (preference.value !== value) setTheme(value)
  closeAndFocus()
}
</script>

<style scoped>
.theme-switcher { display: inline-flex; flex: none; }
.theme-switcher-trigger { display: grid; width: 48px; height: 48px; place-items: center; border-radius: 24px; background: var(--ritel-surface-3); transition: border-radius var(--ritel-move-fast), background-color var(--ritel-duration-fx); }
.theme-switcher-trigger:hover { background: var(--ritel-surface-4); }
.theme-switcher-trigger:active { border-radius: 12px; }
.theme-switcher-menu { position: fixed; z-index: 100000100; display: grid; gap: 2px; overflow-y: auto; padding: 8px; border-radius: var(--ritel-radius-menu); background: var(--ritel-surface-2); box-shadow: var(--ritel-lift); }
.theme-switcher-choice { display: flex; width: 100%; min-height: 46px; align-items: center; gap: 12px; padding: 8px 16px; border-radius: 18px; font-weight: 500; text-align: left; }
.theme-switcher-choice:is(:hover, :focus-visible) { background: var(--ritel-surface-3); }
.theme-switcher-choice.is-selected { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.theme-switcher-check { margin-left: auto; }
</style>
