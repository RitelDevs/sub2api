<template>
  <details v-if="guide" class="install">
    <summary>{{ t('connectHub.install', { client: clientName(client) }) }}</summary>
    <div class="grid min-w-0 gap-3 pb-2">
      <select v-model="method" class="input" :aria-label="t('connectHub.installMethod')">
        <option v-for="tab in guide.installTabs" :key="tab.id" :value="tab.id">{{ tab.label }}</option>
      </select>
      <div v-if="install" class="flex flex-wrap items-center gap-2">
        <pre class="code-block min-w-0 flex-1 basis-64 whitespace-pre-wrap break-all" tabindex="0"><code>{{ install.command }}</code></pre>
        <button type="button" class="btn btn-secondary" @click="copyToClipboard(install.command)">{{ t('common.copy') }}</button>
      </div>
      <a :href="guide.officialDocsUrl" target="_blank" rel="noopener noreferrer" class="theme-action-link justify-self-start">{{ t('connectHub.officialDocs') }}</a>
    </div>
  </details>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'
import { clientName, type ConnectClient } from '@/data/connectHub'
import { CONNECT_GUIDES } from '@/data/connectHubGuides'

const props = defineProps<{ client: ConnectClient }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const guide = computed(() => CONNECT_GUIDES[props.client])
const method = ref(guide.value?.installTabs[0]?.id)
const install = computed(() => guide.value?.installTabs.find(tab => tab.id === method.value))
</script>

<style scoped>
.install summary { width: fit-content; color: var(--ritel-primary); font-weight: 600; }
</style>
