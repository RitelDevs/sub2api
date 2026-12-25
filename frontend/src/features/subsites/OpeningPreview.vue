<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { markFor } from '@/brand/shapes'
import { sanitizeUrl } from '@/utils/url'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import Icon from '@/components/icons/Icon.vue'

const props = defineProps<{ name: string; logo: string; address: string }>()
const { t } = useI18n()
const title = computed(() => props.name.trim() || t('companySites.opening.previewNamePlaceholder'))
const image = computed(() => sanitizeUrl(props.logo, { allowDataUrl: true }))
const capabilities = ['capHosting', 'capBranding', 'capAI', 'capDomain']
</script>

<template>
  <div class="grid min-w-0 gap-4">
    <section class="card card-body card-tone-primary">
      <AppHeading as="h2" variant="section">{{ t('companySites.opening.heroTitle') }}</AppHeading>
      <p class="mt-2">{{ t('companySites.opening.heroSubtitle') }}</p>
      <p class="mb-2 mt-6 text-sm font-medium">{{ t('companySites.opening.preview') }}</p>
      <div class="flex items-center gap-4 rounded-3xl bg-surface p-4 text-ink">
        <img v-if="image" :src="image" alt="" class="h-14 w-14 shrink-0 rounded-[18px] object-contain" referrerpolicy="no-referrer" />
        <BrandShape v-else v-bind="markFor(title)" :size="56" aria-hidden="true" class="font-heading text-xl font-semibold">{{ [...title][0].toUpperCase() }}</BrandShape>
        <div class="min-w-0">
          <p class="truncate text-lg font-semibold">{{ title }}</p>
          <p class="break-all text-sm text-ink-muted">{{ address || t('companySites.opening.previewAddressPending') }}</p>
        </div>
      </div>
    </section>
    <details class="card card-body">
      <summary class="font-semibold">{{ t('companySites.opening.capabilities') }}</summary>
      <ul class="mt-4 grid gap-4">
        <li v-for="key in capabilities" :key="key" class="flex gap-3">
          <Icon name="check" size="sm" class="mt-1 shrink-0" aria-hidden="true" />
          <div>
            <p class="font-medium">{{ t(`companySites.opening.${key}`) }}</p>
            <p class="text-sm text-ink-muted">{{ t(`companySites.opening.${key}Desc`) }}</p>
          </div>
        </li>
      </ul>
    </details>
  </div>
</template>
