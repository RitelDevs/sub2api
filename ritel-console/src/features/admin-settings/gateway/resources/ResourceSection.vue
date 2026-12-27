<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import type { GatewaySources } from './useGatewayResources'

const props = defineProps<{
  id: string
  source: GatewaySources[keyof GatewaySources]
  toggleTestId?: string
  card?: boolean
  locked?: boolean
  loadError?: string
  retryTestId?: string
}>()
const { t } = useI18n()
const title = computed(() => t(`${props.source.prefix}.title`))
const toggle = computed(() => 'enabled' in props.source.form ? props.source.form : null)
</script>

<template>
  <section :class="{ card, 'open-section': source.failed && !card }">
    <fieldset class="min-w-0" :disabled="!source.ready || locked" :aria-labelledby="id">
      <div :class="{ 'open-settings-section': !card && !source.failed }">
        <div :class="{ 'px-6 py-4': card }">
          <AppHeading :id="id" variant="section" as="h2" tabindex="-1" class="text-ink">
            {{ title }}
            <slot name="badge" />
          </AppHeading>
          <p class="mt-1 text-sm text-ink-muted">{{ t(`${source.prefix}.description`) }}</p>
          <slot name="hint" />
        </div>
        <div v-if="!source.failed" :class="card ? 'p-6' : 'settings-section-fields'">
          <LoadingSpinner v-if="!source.ready" size="sm" />
          <div v-else class="space-y-5">
            <SwitchField
              v-if="toggle" v-model="toggle.enabled" :data-testid="toggleTestId"
              :label="t(`${source.prefix}.enabled`)" :hint="t(`${source.prefix}.enabledHint`)"
            />
            <slot v-if="!toggle || toggle.enabled" />
            <slot name="actions" />
          </div>
        </div>
      </div>
    </fieldset>
    <slot name="recovery" />
    <div v-if="source.failed" role="alert" class="mt-4 flex flex-wrap items-center justify-between gap-3" :class="{ 'px-6 pb-6': card }">
      <span>{{ loadError ? t(loadError) : `${title} · ${t('admin.settings.failedToLoad')}` }}</span>
      <button type="button" class="btn btn-secondary btn-sm" :aria-describedby="id" :data-testid="retryTestId" @click="source.load()">
        {{ t('common.retry') }}
      </button>
    </div>
  </section>
</template>
