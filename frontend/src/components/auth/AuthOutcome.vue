<template>
  <div class="outcome">
    <BrandShape :shape="shape" :tone="tone" :size="112" class="outcome-shape" aria-hidden="true">
      <span v-if="busy" class="spinner outcome-spinner" />
      <Icon v-else :name="icon" size="xl" :stroke-width="2" />
    </BrandShape>
    <div>
      <div :role="live ?? (busy ? 'status' : undefined)"><AppHeading variant="auth" as="h1">{{ title }}</AppHeading></div>
      <p v-if="text" class="outcome-text">{{ text }}</p>
    </div>
    <slot />
  </div>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import type { BrandShapeName, BrandTone } from '@/brand/shapes'

/** 登录流程里不需要填写的一屏：处理中、成功、链接失效。 */
withDefaults(defineProps<{
  title: string
  text?: string
  icon?: InstanceType<typeof Icon>['$props']['name']
  shape?: BrandShapeName
  tone?: BrandTone
  busy?: boolean
  /** 结果是等出来的，要让读屏软件念出来。 */
  live?: 'status' | 'alert'
}>(), { icon: 'check', shape: 'cookie9', tone: 'leaf' })
</script>

<style scoped>
.outcome { display: grid; overflow-wrap: anywhere; grid-template-columns: minmax(0, 1fr); justify-items: start; gap: 24px; }
.outcome-shape { margin-left: -4px; }
.outcome-spinner { width: 44px; height: 44px; }
.outcome-text { margin-top: 10px; color: var(--ritel-muted); overflow-wrap: anywhere; }
.outcome :slotted(.btn) { width: 100%; }
</style>
