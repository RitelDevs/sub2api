<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import Icon from '@/components/icons/Icon.vue'
import BatchPromptField from './BatchPromptField.vue'

defineProps<{ needsKey: boolean; busy: boolean }>()
defineEmits<{ create: []; refresh: [] }>()
const prompt = defineModel<string>({ required: true })
const { t } = useI18n()
</script>

<template>
  <section class="grid items-stretch gap-3.5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
    <EmptyState class="batch-entry rounded-[36px] !py-5 sm:!py-8" :class="needsKey ? 'card-tone-blue' : 'card-tone-primary'"
      :icon="needsKey ? 'key' : 'image'" :shape="needsKey ? 'cookie9' : 'clover8'" :tone="needsKey ? 'blue' : 'primary'"
      :title="t(needsKey ? 'batchImage.create.noKeysTitle' : 'batchImage.list.empty')"
      :description="t(needsKey ? 'batchImage.create.noKeysHint' : 'batchImage.list.emptyHint')">
      <template v-if="needsKey" #action>
        <div class="flex flex-wrap justify-center gap-2">
          <RouterLink to="/keys" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">
            {{ t('batchImage.actions.manageKeys') }}<Icon name="externalLink" size="sm" />
          </RouterLink>
          <RefreshButton :label="t('batchImage.actions.checkKeys')" @click="$emit('refresh')" />
        </div>
      </template>
    </EmptyState>
    <div class="card flex min-w-0 flex-col justify-center gap-4 p-5 sm:p-7">
      <BatchPromptField v-model="prompt" />
      <button type="button" class="btn btn-tonal self-end max-sm:w-full" :disabled="busy" @click="$emit('create')">
        {{ t('batchImage.actions.draft') }}<Icon name="arrowRight" size="sm" />
      </button>
    </div>
  </section>
</template>

<style scoped>
@media (max-width: 767px) {
  .batch-entry :deep(.empty-state-mark) { width: 56px !important; height: 56px !important; margin-bottom: 10px; }
  .batch-entry :deep(.empty-state-description) { color: inherit; }
}
</style>
