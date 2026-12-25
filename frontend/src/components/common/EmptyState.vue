<template>
  <div class="empty-state">
    <BrandShape :shape="shape" :tone="tone" :size="96" class="empty-state-mark">
      <slot name="icon">
        <component v-if="icon && typeof icon !== 'string'" :is="icon" class="h-10 w-10" aria-hidden="true" />
        <Icon v-else :name="resolvedIconName ?? 'inbox'" size="xl" :stroke-width="1.75" class="h-10 w-10" aria-hidden="true" />
      </slot>
    </BrandShape>

    <!-- Title -->
    <AppHeading as="h2" variant="empty" class="empty-state-heading">
      {{ displayTitle }}
    </AppHeading>

    <!-- Description -->
    <p v-if="displayDescription" class="empty-state-description max-w-prose text-pretty [overflow-wrap:anywhere]">
      {{ displayDescription }}
    </p>

    <!-- Action -->
    <div v-if="actionText || $slots.action" class="mt-5 max-w-full sm:mt-6">
      <slot name="action">
        <component
          :is="actionTo ? 'RouterLink' : 'button'"
          v-if="actionText"
          :to="actionTo"
          @click="!actionTo && $emit('action')"
          class="btn btn-primary"
        >
          <Icon v-if="actionIcon" name="plus" size="md" />
          {{ actionText }}
        </component>
      </slot>
    </div>
  </div>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Component } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import type { BrandShapeName, BrandTone } from '@/brand/shapes'

const { t } = useI18n()

interface Props {
  icon?: Component | string
  title?: string
  description?: string
  actionText?: string
  actionTo?: string | object
  actionIcon?: boolean
  message?: string
  shape?: BrandShapeName
  tone?: BrandTone
}

const props = withDefaults(defineProps<Props>(), {
  description: '',
  actionIcon: true,
  shape: 'sunny',
  tone: 'orange'
})

const displayTitle = computed(() => props.title || props.message || t('common.noData'))
const displayDescription = computed(() => props.description)

const lucideIconMap: Record<string, InstanceType<typeof Icon>['$props']['name']> = {
  'i-lucide-users': 'users',
  'i-lucide-users-round': 'users',
  'i-lucide-mail': 'mail',
  'i-lucide-file-text': 'document',
  'i-lucide-receipt-text': 'document',
  'i-lucide-key': 'key',
  'i-lucide-inbox': 'inbox',
}

const resolvedIconName = computed<InstanceType<typeof Icon>['$props']['name'] | null>(() => {
  if (typeof props.icon !== 'string' || !props.icon) return null
  if (props.icon in lucideIconMap) return lucideIconMap[props.icon]
  if (props.icon.startsWith('i-')) {
    if (props.icon.includes('user')) return 'users'
    if (props.icon.includes('mail')) return 'mail'
    if (props.icon.includes('file') || props.icon.includes('receipt') || props.icon.includes('doc')) return 'document'
    if (props.icon.includes('key')) return 'key'
    return 'inbox'
  }
  return props.icon as InstanceType<typeof Icon>['$props']['name']
})

defineEmits(['action'])
</script>

<style scoped>
.empty-state-mark { margin-bottom: 18px; }
.empty-state-mark :deep(svg) { color: inherit; }
</style>
