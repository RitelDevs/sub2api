<template>
  <article class="usage-api">
    <div class="card card-tone-blue usage-api-lead">
      <p>{{ t('usageApi.intro') }}</p>
      <code>GET {{ endpoint }}</code>
      <p class="text-sm">{{ t('usageApi.auth') }}</p>
    </div>

    <div class="usage-api-body">
      <div class="usage-api-notes">
        <section>
          <AppHeading as="h2" variant="subsection">{{ t('usageApi.parameters') }}</AppHeading>
          <table>
            <thead class="sr-only"><tr><th scope="col">{{ t('usageApi.name') }}</th><th scope="col">{{ t('usageApi.description') }}</th></tr></thead>
            <tbody>
              <tr v-for="name in parameters" :key="name">
                <th scope="row">{{ name }}</th>
                <td>{{ t('usageApi.params.' + name) }}</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section>
          <AppHeading as="h2" variant="subsection">{{ t('usageApi.matchTitle') }}</AppHeading>
          <p>{{ t('usageApi.match') }}</p>
          <p>{{ t('usageApi.exceptions') }}</p>
        </section>
        <section>
          <AppHeading as="h2" variant="subsection">{{ t('usageApi.reconcileTitle') }}</AppHeading>
          <ul><li v-for="note in notes" :key="note">{{ t('usageApi.' + note) }}</li></ul>
        </section>
      </div>

      <div class="usage-api-examples">
        <section v-for="example in examples" :key="example.id" class="card">
          <header>
            <AppHeading as="h2" variant="subsection">{{ t('usageApi.examples.' + example.id) }}</AppHeading>
            <button type="button" class="btn btn-secondary btn-sm" :aria-label="`${t('common.copy')} · ${t('usageApi.examples.' + example.id)}`" @click="copyToClipboard(example.code)">{{ t('common.copy') }}</button>
          </header>
          <p v-if="example.id === 'csv'">{{ t('usageApi.csvHelp') }}</p>
          <p v-if="example.id === 'python'">{{ t('usageApi.pythonHelp') }}</p>
          <pre tabindex="0"><code>{{ example.code }}</code></pre>
        </section>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useClipboard } from '@/composables/useClipboard'
import { normalizeV1BaseUrl } from '@/utils/url'
import pythonExample from './usage_records.py?raw'

const { t } = useI18n()
const appStore = useAppStore()
const { copyToClipboard } = useClipboard()
const endpoint = computed(() => normalizeV1BaseUrl(appStore.cachedPublicSettings?.api_base_url?.trim() || window.location.origin) + '/usage/records')
const parameters = ['start_time', 'end_time', 'limit', 'cursor', 'format'] as const
const notes = ['availability', 'regional', 'delays', 'overlap', 'settlement', 'retention'] as const
const end = new Date()
end.setUTCMinutes(0, 0, 0)
const start = new Date(end.getTime() - 3600_000)
const response = {
  object: 'list',
  data: [{
    id: 42, request_id: 'client:example', created_at: start.toISOString(),
    model: 'example-model', request_type: 'stream', stream: true, input_tokens: 120, output_tokens: 30,
    cache_read_tokens: 0, cache_creation_tokens: 0, image_count: 0,
    total_cost: 0.002, actual_cost: 0.001, rate_multiplier: 0.5, duration_ms: 730, first_token_ms: 95,
  }],
  has_more: false, next_cursor: null, start_time: start.toISOString(), end_time: end.toISOString(),
}

const examples = computed(() => {
  const url = "'" + endpoint.value.replace(/'/g, "'\\''") + "'"
  const curl = [
    'curl --fail-with-body -sS -G ' + url,
    '  -H "Authorization: Bearer $SUB2API_KEY"',
    "  --data-urlencode 'start_time=" + start.toISOString() + "'",
    "  --data-urlencode 'end_time=" + end.toISOString() + "'",
  ].join(' \\\n')
  return [
    { id: 'curl', code: curl },
    { id: 'json', code: JSON.stringify(response, null, 2) },
    { id: 'csv', code: curl + " \\\n  --data-urlencode 'format=csv' -D usage.headers -o usage.csv" },
    { id: 'python', code: pythonExample.replace('os.environ["SUB2API_USAGE_URL"]', () => `os.environ.get("SUB2API_USAGE_URL", ${JSON.stringify(endpoint.value)})`).trimEnd() },
  ]
})
</script>

<style scoped>
.usage-api, .usage-api-lead, .usage-api-notes, .usage-api-examples, .usage-api section { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; align-content: start; }
.usage-api { gap: 32px; }
.usage-api-lead { overflow-wrap: anywhere; gap: 12px; padding: 28px; }
.usage-api-lead code { font-size: 1.25rem; overflow-wrap: anywhere; }
.usage-api-body { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 32px; }
.usage-api-notes { gap: 36px; padding: 8px 8px 0 20px; }
.usage-api-examples { gap: 14px; }
.usage-api section { gap: 12px; overflow-wrap: anywhere; }
.usage-api header button { flex: none; min-height: 44px; }
.usage-api section.card { padding: 20px 24px 24px; }
.usage-api h2 { font-size: 1.25rem; }
.usage-api header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.usage-api tr { display: grid; gap: 2px; padding-block: 8px; }
.usage-api tbody th { font-family: var(--ritel-mono); font-weight: 600; text-align: left; }
.usage-api td { color: var(--ritel-muted); }
.usage-api ul { display: grid; grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; gap: 8px; padding-left: 1.2em; list-style: disc; }
.usage-api pre { max-height: 420px; padding: 16px 18px; overflow: auto; border-radius: var(--ritel-radius-field, 18px); background: var(--ritel-surface-3); font-size: .875rem; line-height: 1.6; }
@media (max-width: 1100px) { .usage-api-body { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 767px) {
  .usage-api-lead, .usage-api section.card { padding: 18px; }
  .usage-api-lead code { font-size: .875rem; }
  .usage-api-notes { padding: 0 8px; }
}
</style>
