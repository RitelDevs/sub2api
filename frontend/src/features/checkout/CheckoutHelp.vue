<template>
  <details v-if="html || image" class="card min-w-0 px-6 py-2">
    <summary class="font-semibold">{{ t('billing.checkoutHelp') }}</summary>
    <div class="grid min-w-0 justify-items-center gap-4 py-3">
      <button v-if="image" type="button" :aria-label="t('consoleFields.imagePreview')" @click="preview = true">
        <img :src="image" alt="" class="h-40 max-w-full rounded-[20px] object-contain" />
      </button>
      <div v-if="html" class="markdown-body w-full overflow-x-auto break-words" v-html="html" />
      <BaseDialog :show="preview" :title="t('consoleFields.imagePreview')" width="full" :close-on-click-outside="true" @close="preview = false">
        <button type="button" class="block w-full" :aria-label="t('common.close')" @click="preview = false">
          <img :src="image" :alt="t('consoleFields.imagePreview')" class="mx-auto max-h-[75vh] max-w-full object-contain" />
        </button>
      </BaseDialog>
    </div>
  </details>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { checkoutMarkdown } from './checkoutMarkdown'

const props = defineProps<{ text?: string; image?: string }>()
const { t } = useI18n()
const preview = ref(false)
const html = computed(() => checkoutMarkdown(props.text))
</script>
