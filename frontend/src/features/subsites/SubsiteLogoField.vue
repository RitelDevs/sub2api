<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ImageUpload from '@/components/common/ImageUpload.vue'
import { validBrandUrl } from '@/components/user/subsite/validation'

const logo = defineModel<string>({ required: true })
const invalid = defineModel<boolean>('invalid', { required: true })
defineProps<{ label: string }>()
const { t } = useI18n()
const uploaded = computed(() => /^data:/i.test(logo.value))
watch(logo, (value, _, onCleanup) => {
  if (!uploaded.value) {
    invalid.value = !validBrandUrl(value)
    return
  }
  invalid.value = true
  if (!/^data:image\/(png|jpeg|gif|webp);base64,/i.test(value) || value.split(',')[1].length > 409600) return
  const image = new Image()
  image.onload = () => { invalid.value = image.naturalWidth > 2048 || image.naturalHeight > 2048 }
  onCleanup(() => { image.onload = null })
  image.src = value
}, { immediate: true })

// Uploaded images are data URLs. Keep their encoded bytes out of the address field.
const address = computed({
  get: () => uploaded.value ? '' : logo.value,
  set: (value: string) => { logo.value = value.trim() },
})
</script>

<template>
  <fieldset class="min-w-0">
    <legend class="input-label">{{ label }}</legend>
    <ImageUpload
      :model-value="invalid ? '' : logo" @update:model-value="logo = $event"
      mode="image" size="sm" :max-size="300 * 1024" :hint="t('companySites.opening.logoHint')"
      class="flex-wrap [&>div:last-child>div]:flex-wrap"
    />
    <input id="site-logo" v-model="address" type="url" class="input mt-3" :aria-label="label" :aria-invalid="invalid" :placeholder="t('companySites.opening.logoUrlPlaceholder')" />
    <p v-if="invalid" class="input-error-text" aria-live="polite">
      {{ t('companySites.opening.invalidLogo') }}
      <button v-if="uploaded" type="button" class="btn btn-secondary btn-sm" @click="logo = ''">{{ t('common.remove') }}</button>
    </p>
  </fieldset>
</template>
