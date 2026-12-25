<template>
  <span v-if="initials" class="text-[.8125rem] font-bold" aria-hidden="true">{{ initials }}</span>
  <PlatformIcon v-else :platform="(iconPlatform || platform) as GroupPlatform" :size="size" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { isKnownPlatform } from '@/constants/platformCatalog'
import type { GroupPlatform } from '@/types'

const props = withDefaults(defineProps<{ platform: string; icon?: string; size?: 'md' | 'lg' }>(), { size: 'lg' })
const iconPlatform = computed(() => {
  const icon = props.icon?.toLowerCase()
  return icon && isKnownPlatform(icon) ? icon : undefined
})
const initials = computed(() => props.icon && !iconPlatform.value &&
  /^[a-z][a-z0-9_-]{0,39}$/i.test(props.icon) ? props.icon.slice(0, 3).toUpperCase() : '')
</script>
