<template>
  <section class="min-w-0 space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <AppHeading variant="minor" as="h4">{{ title }}</AppHeading>
      <div class="flex min-w-0 flex-wrap items-center gap-2">
        <slot />
        <button type="button" class="btn btn-tonal btn-sm min-h-11" :aria-label="`${t('common.add')} · ${title}`" @click="entries.push(pricingEntry())">
          + {{ t('common.add') }}
        </button>
      </div>
    </div>
    <p v-if="!stats" class="input-hint">{{ t('admin.channels.pricingTransfer.hint') }}</p>
    <p v-if="!entries.length" class="input-hint">{{ t('admin.channels.form.noPricingRules') }}</p>
    <div v-else class="min-w-0 space-y-2">
      <PricingEntryCard
        v-for="(entry, index) in entries" :key="entryKey(entry)" :entry="entry" :platform="platform"
        :notice-user-id="auth.user?.id" :enable-time-pricing="!stats" :enable-tier-multipliers="!stats" :enable-sale-discount="!stats"
        @update="update(entry, $event)" @remove="entries.splice(index, 1)"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import AppHeading from '@/components/common/AppHeading.vue'
import PricingEntryCard from '@/components/admin/channel/PricingEntryCard.vue'
import type { PricingFormEntry } from '@/components/admin/channel/types'
import { pricingEntry } from './channelForm'

const props = defineProps<{ platform: string; stats?: boolean }>()
const entries = defineModel<PricingFormEntry[]>({ required: true })
const auth = useAuthStore()
const { t } = useI18n()
const title = computed(() => t(props.stats ? 'admin.channels.form.ruleModelPricing' : 'admin.channels.form.modelPricing'))

// Preserve each card's local input and disclosure state when siblings are removed.
const keys = new WeakMap<PricingFormEntry, symbol>()
function entryKey(entry: PricingFormEntry) {
  if (!keys.has(entry)) keys.set(entry, Symbol())
  return keys.get(entry)!
}
function update(entry: PricingFormEntry, next: PricingFormEntry) {
  Object.assign(entry, next)
}
</script>
