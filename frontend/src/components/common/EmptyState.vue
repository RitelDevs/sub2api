<template>
  <div class="empty-state">
    <!-- Icon -->
    <div
      class="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-100 sm:mb-5 sm:h-20 sm:w-20 dark:bg-dark-800"
    >
      <slot name="icon">
        <Icon
          v-if="resolvedIconName"
          :name="resolvedIconName"
          size="xl"
          class="empty-state-icon h-9 w-9"
          aria-hidden="true"
        />
        <component v-else-if="icon && typeof icon !== 'string'" :is="icon" class="empty-state-icon h-10 w-10" aria-hidden="true" />
        <svg
          v-else
          class="empty-state-icon h-10 w-10"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          stroke-width="1.5"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
          />
        </svg>
      </slot>
    </div>

    <!-- Title -->
    <AppHeading as="h2" variant="empty" class="empty-state-heading text-gray-900 dark:text-white">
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
          <Icon v-if="actionIcon" name="plus" size="md" class="mr-2" />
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

const { t } = useI18n()

interface Props {
  icon?: Component | string
  title?: string
  description?: string
  actionText?: string
  actionTo?: string | object
  actionIcon?: boolean
  message?: string
}

const props = withDefaults(defineProps<Props>(), {
  description: '',
  actionIcon: true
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
.empty-state-heading { margin-bottom: .25rem; }
.empty-state-icon {
  margin-bottom: 0;
  color: var(--console-muted, var(--ritel-muted));
}
</style>
