<template>
  <PrismShell
    :items="items"
    :lookup="lookup"
    :active-id="activeId"
    :brand-label="brandLabel"
    :brand-logo="brandLogo"
    :home-href="homeHref"
    :nav-label="navLabel"
    :spectrum="spectrum"
    @navigate="emit('navigate', $event)"
  >
    <template v-if="$slots.navigation" #navigation><slot name="navigation" /></template>
    <template v-if="$slots.tools" #tools><slot name="tools" /></template>
    <template v-if="$slots.activity" #activity><slot name="activity" /></template>
    <slot />
  </PrismShell>
</template>

<script setup lang="ts">
import { computed, provide } from 'vue'
import type { ConsoleDestination, ConsoleDirection } from './appearance'
import { consoleAppearanceKey } from './appearance'
import { providePrismWallpaper } from './prism/wallpaper'
import PrismShell from './prism/workspace/PrismShell.vue'
import './materials.css'

providePrismWallpaper()

const props = defineProps<{
  direction: ConsoleDirection
  items: readonly ConsoleDestination[]
  lookup?: readonly ConsoleDestination[]
  activeId: string
  navLabel: string
  brandLabel: string
  brandLogo?: string
  homeHref?: string
  spectrum?: boolean
}>()

provide(consoleAppearanceKey, computed(() => props.direction))
const emit = defineEmits<{ navigate: [id: string] }>()
</script>
