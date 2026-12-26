<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ImageUpload from '@/components/common/ImageUpload.vue'
import { sanitizeUrl } from '@/utils/url'

const logo = defineModel<string>({ required: true })
defineProps<{ label: string }>()
const { t } = useI18n()
// Uploaded images are data URLs. Keep their encoded bytes out of the address field.
const address = computed({
  get: () => logo.value?.startsWith('data:image/') ? '' : logo.value,
  set: (value: string) => { logo.value = value.trim() },
})
</script>

<template>
  <fieldset class="min-w-0">
    <legend class="input-label">{{ label }}</legend>
    <ImageUpload
      :model-value="sanitizeUrl(logo || '', { allowDataUrl: true })" @update:model-value="logo = $event"
      mode="image" size="sm" :max-size="300 * 1024" :hint="t('companySites.opening.logoHint')"
      class="flex-wrap [&>div:last-child>div]:flex-wrap"
    />
    <input id="site-logo" v-model="address" type="url" class="input mt-3" :aria-label="label" :placeholder="t('companySites.opening.logoUrlPlaceholder')" />
  </fieldset>
</template>
