<template>
  <section class="developer">
    <div class="developer-text">
      <AppHeading variant="page" as="h2">{{ t('home.examples') }}</AppHeading>
      <ol>
        <li v-for="(step, index) in steps" :key="step">
          <BrandShape :shape="index === 1 ? 'cookie4' : 'circle'" :tone="index === 1 ? 'blue' : 'primary'" :size="34" aria-hidden="true">{{ index + 1 }}</BrandShape>
          <span>{{ step }}</span>
        </li>
      </ol>
      <router-link class="btn btn-secondary" to="/key-usage">
        {{ t('keyUsage.title') }}<Icon name="arrowRight" size="sm" aria-hidden="true" />
      </router-link>
    </div>
    <div class="sample">
      <SegmentedControl v-model="sample" :options="samples" :label="t('home.examples')" />
      <div class="endpoint">
        <code>{{ endpoint }}</code>
        <button type="button" class="btn btn-ghost btn-md home-api-copy" @click="copyToClipboard(endpoint)">
          {{ copied ? t('home.copied') : t('home.copyEndpoint') }}
        </button>
      </div>
      <pre tabindex="0" :aria-label="samples.find(item => item.value === sample)?.label"><code>{{ code }}</code></pre>
      <button class="btn btn-ghost btn-md copy-code" type="button" @click="copyExample(code)">
        <Icon :name="codeCopied ? 'check' : 'copy'" size="sm" aria-hidden="true" />{{ codeCopied ? t('home.copied') : t('home.copyCode') }}
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'

const props = defineProps<{ apiBaseUrl: string }>()
const { t } = useI18n()
const { copied, copyToClipboard } = useClipboard()
const { copied: codeCopied, copyToClipboard: copyExample } = useClipboard()
const steps = computed(() => [t('home.createKey'), t('home.copySample'), t('home.replaceKey')])
const samples = [
  { value: 'openai', label: 'OpenAI SDK' },
  { value: 'claude', label: 'Claude Code' },
  { value: 'curl', label: 'cURL' }
] as const
const sample = ref<typeof samples[number]['value']>('openai')
// Claude Code appends /v1. Keep any deployment prefix when switching tools.
const origin = computed(() => props.apiBaseUrl.replace(/\/+$/, '').replace(/\/v1$/, ''))
const endpoint = computed(() => sample.value === 'claude' ? origin.value : props.apiBaseUrl)
const code = computed(() => ({
  openai: `from openai import OpenAI\n\nclient = OpenAI(\n    base_url="${origin.value}/v1",\n    api_key="YOUR_API_KEY",\n)`,
  claude: `export ANTHROPIC_BASE_URL="${origin.value}"\nexport ANTHROPIC_AUTH_TOKEN="YOUR_API_KEY"\n\nclaude`,
  curl: `curl ${origin.value}/v1/models \\\n  -H "Authorization: Bearer YOUR_API_KEY"`
})[sample.value])
watch(code, () => { copied.value = false; codeCopied.value = false })
</script>

<style scoped>
.developer { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); align-items: center; gap: 24px clamp(28px, 4vw, 64px); padding: clamp(28px, 3vw, 48px) clamp(32px, 5vw, 80px); border-radius: 36px; background: var(--ritel-surface-1); }
ol { display: grid; gap: 14px; margin-block: 24px; }
li { display: flex; align-items: center; gap: 14px; overflow-wrap: anywhere; }
li :deep(.brand-shape) { font-weight: 650; }
.sample { display: grid; grid-template-columns: minmax(0, 1fr); padding: 16px; border-radius: 30px; background: var(--ritel-surface-2); }
.sample :deep(button[role=radio]) { min-height: 44px; }
.endpoint { display: flex; gap: 6px; align-items: center; justify-content: space-between; margin-top: 14px; padding: 4px 4px 4px 20px; border-radius: 26px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.endpoint code { font-family: inherit; font-weight: 600; overflow-wrap: anywhere; user-select: all; }
.home-api-copy { flex: none; }
.sample pre { min-height: 10.5rem; margin: 0; padding: 18px 16px 6px; background: none; white-space: pre-wrap; overflow-wrap: anywhere; font: 400 .9375rem/1.6 var(--ritel-mono); }
.copy-code { justify-self: end; }
@media (max-width: 860px) {
  .developer { grid-template-columns: minmax(0, 1fr); }
  .sample pre { min-height: 0; }
}
@media (max-width: 550px) {
  .developer { padding: 28px 12px 12px; font-size: 1rem; }
  .developer-text { padding-inline: 10px; }
  ol { gap: 10px; margin-block: 18px; }
  li { gap: 10px; }
  .sample { padding: 10px; border-radius: 26px; }
  .sample :deep(button[role=radio]) { padding-inline: 6px; font-size: .875rem; }
  .sample pre { padding-inline: 8px; font-size: .8125rem; }
  .endpoint { padding-left: 12px; font-size: .9375rem; }
  .home-api-copy { padding-inline: 10px; font-size: .875rem; }
}
</style>
