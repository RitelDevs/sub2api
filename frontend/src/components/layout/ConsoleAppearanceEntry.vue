<template>
  <button v-if="router" type="button" class="appearance-entry" @click="switchConsole(router, 'prism')">
    <Icon name="sparkles" size="sm" aria-hidden="true" />{{ consoleAppearanceText(locale).preview }}
  </button>
</template>

<script setup lang="ts">
import { inject } from 'vue'
import { routerKey } from 'vue-router'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { switchConsole, consoleAppearanceText } from '@/design/console/appearance'

const router = inject(routerKey, undefined)
const { locale } = useI18n()
</script>

<style scoped>
.appearance-entry {
  display: inline-flex; align-items: center; gap: .4rem; min-height: 44px;
  font-size: .82rem; color: var(--ritel-muted); text-decoration: none;
}
.appearance-entry:hover, .appearance-entry:focus-visible { color: var(--ritel-fg); text-decoration: underline; }
</style>
