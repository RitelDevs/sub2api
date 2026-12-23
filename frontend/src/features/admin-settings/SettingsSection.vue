<script setup lang="ts">
import { RouterLink } from 'vue-router'
import AppHeading from '@/components/common/AppHeading.vue'

defineProps<{
  title: string
  anchor?: string
  description?: string
  link?: { to: string; label: string }
}>()
</script>

<template>
  <section class="open-settings-section" :aria-labelledby="anchor">
    <header>
      <AppHeading :id="anchor" as="h2" variant="section" tabindex="-1" class="text-ink">
        {{ title }}
        <slot name="badge" />
      </AppHeading>
      <p v-if="description" class="text-sm text-ink-muted">{{ description }}</p>
      <RouterLink v-if="link" :to="link.to" class="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-[var(--ritel-primary)] hover:underline">
        {{ link.label }}
      </RouterLink>
    </header>
    <div class="settings-section-fields space-y-5">
      <slot />
    </div>
  </section>
</template>
