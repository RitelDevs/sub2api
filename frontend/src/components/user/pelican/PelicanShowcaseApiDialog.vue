<template>
  <BaseDialog
    :show="show"
    :title="t('pelicanShowcase.api.title')"
    width="wide"
    close-on-click-outside
    @close="emit('close')"
  >
    <div class="min-w-0 space-y-5" data-testid="showcase-api-dialog">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <span
          class="inline-flex items-center gap-1.5 text-sm font-medium"
          :class="enabled ? 'text-[var(--ritel-leaf-deep)]' : 'text-[var(--ritel-gold-deep)]'"
          data-testid="showcase-api-status"
        >
          <Icon :name="enabled ? 'checkCircle' : 'exclamationCircle'" size="sm" />
          {{ t(enabled ? 'pelicanShowcase.api.available' : 'pelicanShowcase.api.unavailable') }}
        </span>
        <RouterLink
          to="/keys"
          class="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ritel-primary)] hover:text-[var(--ritel-primary)]"
          data-testid="showcase-api-keys"
          @click="emit('close')"
        >
          <Icon name="key" size="sm" />{{ t('pelicanShowcase.api.manageKeys') }}
        </RouterLink>
      </div>

      <p v-if="!enabled" class="rounded-[18px] card-tone-orange px-3 py-2 text-sm text-[var(--ritel-gold-deep)]" role="status">
        {{ t('pelicanShowcase.api.unavailableHint') }}
      </p>
      <p class="text-sm leading-6 text-ink-muted">{{ t('pelicanShowcase.api.readOnly') }}</p>

      <dl class="space-y-3 text-sm">
        <div v-for="endpoint in endpoints" :key="endpoint.key" class="min-w-0">
          <dt class="mb-1 text-xs font-medium text-ink-muted">{{ endpoint.label }}</dt>
          <dd class="flex min-w-0 items-start gap-2">
            <code class="min-w-0 flex-1 break-all font-mono text-xs leading-5 text-ink" :data-testid="`showcase-api-${endpoint.key}-url`">GET {{ endpoint.url }}</code>
            <button
              type="button"
              class="btn btn-icon min-h-11 min-w-11 shrink-0 text-ink-muted hover:bg-surface-3 hover:text-ink"
              :title="t('pelicanShowcase.api.copyUrl')"
              :aria-label="t('pelicanShowcase.api.copyUrl')"
              :data-testid="`showcase-api-copy-${endpoint.key}-url`"
              @click="copyToClipboard(endpoint.url)"
            >
              <Icon name="copy" size="sm" />
            </button>
          </dd>
        </div>
      </dl>
      <p class="text-xs leading-5 text-ink-muted">{{ t('pelicanShowcase.api.authentication') }}</p>

      <section class="min-w-0 space-y-3">
        <nav class="flex flex-wrap gap-1" role="tablist" :aria-label="t('pelicanShowcase.api.examples')">
          <button
            v-for="example in examples"
            :key="example.key"
            type="button"
            role="tab"
            :id="`${id}-${example.key}-tab`"
            :aria-controls="`${id}-example`"
            :aria-selected="activeExample === example.key"
            class="btn min-h-11"
            :class="activeExample === example.key ? 'btn-tonal' : 'btn-secondary'"
            :data-testid="`showcase-api-example-${example.key}`"
            @click="activeExample = example.key"
          >
            {{ example.label }}
          </button>
        </nav>
        <div class="overflow-hidden rounded-[18px] bg-surface-2" role="tabpanel" :id="`${id}-example`" :aria-labelledby="`${id}-${activeExample}-tab`">
          <div class="flex items-center justify-between gap-2 bg-surface-3 px-3 py-2">
            <span class="font-mono text-xs text-ink-muted">curl</span>
            <button
              type="button"
              class="btn btn-icon min-h-11 min-w-11 shrink-0 text-ink-muted hover:bg-surface-3 hover:text-ink"
              :title="t('pelicanShowcase.api.copyExample')"
              :aria-label="t('pelicanShowcase.api.copyExample')"
              data-testid="showcase-api-copy-example"
              @click="copyToClipboard(currentExample.command)"
            >
              <Icon name="copy" size="sm" />
            </button>
          </div>
          <pre class="min-h-32 max-w-full overflow-x-auto p-4 font-mono text-xs leading-6 whitespace-pre-wrap break-all text-ink"><code data-testid="showcase-api-command" v-text="currentExample.command" /></pre>
        </div>
        <p class="text-xs leading-5 text-ink-muted">{{ t(currentExample.hint) }}</p>
      </section>

      <div class="space-y-2 pt-4 text-xs leading-5 text-ink-muted">
        <p>{{ t('pelicanShowcase.api.polling') }}</p>
        <p>{{ t('pelicanShowcase.api.keySafety') }}</p>
      </div>
    </div>
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.close') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'

const props = defineProps<{ show: boolean; enabled: boolean; itemId?: number }>()
const emit = defineEmits<{ (e: 'close'): void }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const id = `pelican-api-${useId()}`
type ExampleKey = 'manifest' | 'item' | 'cache'
const activeExample = ref<ExampleKey>('manifest')
const manifestUrl = new URL('/api/v1/public/pelican-showcase', window.location.origin).href
const itemUrl = computed(() => `${manifestUrl}/items/${Number.isSafeInteger(props.itemId) && props.itemId! > 0 ? props.itemId : 'RESULT_ID'}`)
const endpoints = computed(() => [
  { key: 'manifest', label: t('pelicanShowcase.api.manifestEndpoint'), url: manifestUrl },
  { key: 'item', label: t('pelicanShowcase.api.itemEndpoint'), url: itemUrl.value },
])
const examples = computed(() => [
  {
    key: 'manifest' as const,
    label: t('pelicanShowcase.api.manifestExample'),
    command: ['curl --compressed -i', '  -H "Authorization: Bearer YOUR_API_KEY"', '  "' + manifestUrl + '"'].join(' \\\n'),
    hint: 'pelicanShowcase.api.manifestHint',
  },
  {
    key: 'item' as const,
    label: t('pelicanShowcase.api.itemExample'),
    command: ['curl --compressed -sS', '  -H "Authorization: Bearer YOUR_API_KEY"', '  "' + itemUrl.value + '"'].join(' \\\n'),
    hint: 'pelicanShowcase.api.itemHint',
  },
  {
    key: 'cache' as const,
    label: t('pelicanShowcase.api.cacheExample'),
    command: ['curl --compressed -i', '  -H "Authorization: Bearer YOUR_API_KEY"', "  -H 'If-None-Match: YOUR_ETAG'", '  "' + manifestUrl + '"'].join(' \\\n'),
    hint: 'pelicanShowcase.api.cacheHint',
  },
])
const currentExample = computed(() => examples.value.find((example) => example.key === activeExample.value)!)
watch(() => props.show, (show) => {
  if (show) activeExample.value = 'manifest'
})
</script>
