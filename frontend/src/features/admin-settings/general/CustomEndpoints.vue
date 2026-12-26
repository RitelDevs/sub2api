<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import type { CustomEndpoint } from '@/types'
import DraftRows from './DraftRows.vue'

const endpoints = defineModel<CustomEndpoint[]>({ required: true })
const { t } = useI18n()
const fieldLabelScope = useId()

function addEndpoint() {
  endpoints.value.push({ name: '', endpoint: '', description: '' })
}

function removeEndpoint(index: number) {
  endpoints.value.splice(index, 1)
}
</script>

<template>
  <section class="space-y-3">
    <div>
      <AppHeading as="h3" variant="subsection">{{ t('admin.settings.site.customEndpoints.title') }}</AppHeading>
      <p class="input-hint">{{ t('admin.settings.site.customEndpoints.description') }}</p>
    </div>
    <DraftRows
      :items="endpoints"
      :add-label="t('admin.settings.site.customEndpoints.add')"
      @add="addEndpoint"
      @remove="removeEndpoint"
    >
      <template #summary="{ item, index }">
        <span class="min-w-0 [overflow-wrap:anywhere]">
          <span class="block font-medium">{{ item.name.trim() || t('admin.settings.site.customEndpoints.itemLabel', { n: index + 1 }) }}</span>
          <span v-if="item.endpoint" class="block font-mono text-sm text-ink-muted">{{ item.endpoint }}</span>
        </span>
      </template>
      <template #default="{ item, index }">
        <div class="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <label>
            <span :id="`field-${fieldLabelScope}-115-${index}`" class="input-label">{{ t('admin.settings.site.customEndpoints.name') }}</span>
            <input
              v-model="item.name" type="text" class="input"
              :aria-labelledby="`field-${fieldLabelScope}-115-${index}`"
              :placeholder="t('admin.settings.site.customEndpoints.namePlaceholder')"
            />
          </label>
          <label>
            <span :id="`field-${fieldLabelScope}-116-${index}`" class="input-label">{{ t('admin.settings.site.customEndpoints.endpointUrl') }}</span>
            <input
              v-model="item.endpoint" type="url" class="input font-mono text-sm"
              :aria-labelledby="`field-${fieldLabelScope}-116-${index}`"
              :placeholder="t('admin.settings.site.customEndpoints.endpointUrlPlaceholder')"
            />
          </label>
          <label class="lg:col-span-2">
            <span class="input-label">{{ t('admin.settings.site.customEndpoints.descriptionLabel') }}</span>
            <input
              v-model="item.description" type="text" class="input"
              :placeholder="t('admin.settings.site.customEndpoints.descriptionPlaceholder')"
            />
          </label>
        </div>
      </template>
    </DraftRows>
  </section>
</template>
