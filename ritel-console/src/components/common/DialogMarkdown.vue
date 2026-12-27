<template>
  <div v-if="!content" />
  <div v-else-if="render" v-html="html" />
  <div v-else-if="failed">
    <button type="button" class="btn btn-secondary btn-sm mb-3" @click="load">{{ t('common.retry') }}</button>
    <div class="whitespace-pre-wrap">{{ content }}</div>
  </div>
  <div v-else role="status">{{ t('common.loading') }}</div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ content: string }>()
const { t } = useI18n()
const render = shallowRef<(content: string) => string>()
const failed = ref(false)
const html = computed(() => render.value?.(props.content))

// The dialog opens synchronously. Only its visible body needs these libraries.
async function load() {
  failed.value = false
  try {
    const [{ marked }, { default: DOMPurify }] = await Promise.all([import('marked'), import('dompurify')])
    render.value = content => DOMPurify.sanitize(marked.parse(content, { async: false, breaks: true, gfm: true }))
  } catch {
    failed.value = true
  }
}

watch(() => !!props.content, hasContent => {
  if (hasContent && !render.value) void load()
}, { immediate: true })
</script>
