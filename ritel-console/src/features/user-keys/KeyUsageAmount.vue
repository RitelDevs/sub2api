<template>
  <button v-if="interactive" type="button" class="key-usage-action" :data-key-id="record.id"
    :aria-label="`${analysis} · ${record.name} · ${period} ${amount}`" :title="`${analysis} · ${period}`"
    @click.stop="emit('analyze', record.id)">{{ amount }}</button>
  <span v-else>{{ amount ?? '—' }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const analysis = computed(() => t('consoleUi.navigation.analysis'))
defineProps<{
  record: { id: number; name: string }
  period: string
  amount?: string
  interactive?: boolean
}>()
const emit = defineEmits<{ analyze: [id: number] }>()
</script>

<style scoped>
.key-usage-action { min-width: 44px; max-width: 100%; min-height: 44px; overflow-wrap: anywhere; text-align: inherit; color: var(--ritel-primary); text-decoration: underline 1px; text-underline-offset: .18em; scroll-margin-block: 12px 100px; }
.key-usage-action:is(:hover, :focus-visible) { text-decoration-thickness: 2px; }
</style>
