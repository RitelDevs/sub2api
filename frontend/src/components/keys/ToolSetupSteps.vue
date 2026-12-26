<template>
  <ol class="tool-steps" :aria-label="setupTools[tool].name">
    <li class="install-step">
      <BrandShape shape="cookie9" tone="blue" :size="34" aria-hidden="true">1</BrandShape>
      <strong>{{ kc.installTool }}</strong>
      <a class="btn btn-secondary btn-sm" :data-testid="`download-${tool}`" :href="download" target="_blank" rel="noopener noreferrer">
        <Icon name="download" size="sm" aria-hidden="true" />{{ magpie ? kc.downloadMagpie : kc.downloadCcs }}
      </a>
    </li>
    <li class="import-step">
      <BrandShape shape="cookie9" tone="primary" :size="34" aria-hidden="true">2</BrandShape>
      <div class="action-body">
        <strong>{{ magpie ? kc.addProvider : kc.confirmImport }}</strong>
        <p v-if="!magpie && !desktopLink" class="consent"><Icon name="shield" size="sm" aria-hidden="true" />{{ kc.importConsent }}</p>
        <div class="actions">
          <button v-if="desktopLink" type="button" class="btn btn-primary" data-testid="copy-desktop-link" @click="copyToClipboard(desktopLink)">
            <Icon :name="copied ? 'check' : 'link'" size="sm" aria-hidden="true" />{{ copied ? t('keys.useKeyModal.copied') : kc.desktopLink }}
          </button>
          <slot v-else />
        </div>
        <p v-if="desktopLink">{{ kc.desktopHint }}</p>
        <p v-else-if="attempted" class="consent" role="status" data-testid="import-follow-up">
          <Icon name="infoCircle" size="sm" aria-hidden="true" />{{ magpie ? kc.magpieFollowUp : kc.ccsFollowUp }}
        </p>
        <p v-else-if="magpie">{{ kc.magpieHelp }}</p>
        <slot name="error" />
      </div>
    </li>
    <li>
      <BrandShape shape="cookie9" tone="blue" :size="34" aria-hidden="true">3</BrandShape>
      <div class="action-body">
        <strong>{{ magpie ? kc.chooseInMagpie : kc.switchProvider }}</strong>
        <div class="route">
          <span v-if="magpie">Agent</span>
          <Icon v-if="magpie" name="chevronRight" size="sm" aria-hidden="true" />
          <span><CcsAppIcon :app="app" />{{ appName }}</span>
          <Icon name="chevronRight" size="sm" aria-hidden="true" />
          <span>Ritel.SI API</span>
          <template v-if="magpie && model">
            <Icon name="chevronRight" size="sm" aria-hidden="true" />
            <code>{{ model }}</code>
          </template>
        </div>
        <p v-if="magpie">{{ kc.keepRunning(appName) }}</p>
        <p v-else-if="app === 'codex' || app === 'claude-desktop'">{{ kc.restartApp(appName) }}</p>
      </div>
    </li>
  </ol>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'
import { APPLICATIONS, type Application } from '@/data/connectHub'
import { setupDownload, setupTools, type SetupTool } from '@/data/setupTools'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import CcsAppIcon from './CcsAppIcon.vue'
import { useKeyConnectionCopy } from './keyConnectionCopy'

const props = defineProps<{ tool: SetupTool; app: string; model?: string; attempted?: boolean; desktopLink?: string }>()
const { locale, t } = useI18n()
const { copyToClipboard, copied } = useClipboard()
const kc = useKeyConnectionCopy()
const download = computed(() => setupDownload(props.tool, locale?.value || 'en'))
const magpie = computed(() => props.tool === 'magpie')
const appName = computed(() => APPLICATIONS[props.app as Application] || props.app)
</script>

<style scoped>
.tool-steps { display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); gap: 4px; }
.tool-steps li { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 6px 14px; padding: 16px 20px; border-radius: 8px; background: var(--ritel-surface-1); }
.tool-steps li:first-child { border-start-start-radius: var(--ritel-radius-menu); border-start-end-radius: var(--ritel-radius-menu); }
.tool-steps li:last-child { border-end-start-radius: var(--ritel-radius-menu); border-end-end-radius: var(--ritel-radius-menu); }
.tool-steps .install-step { grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; }
.tool-steps .import-step { background: var(--ritel-surface-2); }
.action-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.actions, .route, .consent, .route span { display: flex; align-items: center; gap: 8px; }
.actions, .route { flex-wrap: wrap; }
.route { gap: 4px; }
.route > :is(span, code) { padding: 5px 10px; background: var(--ritel-bg); border-radius: var(--ritel-radius-field); font-size: .9375rem; font-weight: 600; overflow-wrap: anywhere; }
.route code { min-width: 0; font-family: var(--ritel-mono); color: var(--ritel-primary); }
.action-body strong { display: flex; align-items: center; min-height: 34px; }
.action-body p { color: var(--ritel-text-muted); font-size: .9375rem; }
.tool-steps :is(svg, .brand-shape) { flex: none; }
@media (max-width: 600px) {
  .tool-steps li { padding: 12px; gap: 5px 9px; }
  .tool-steps .install-step { grid-template-columns: auto minmax(0,1fr); }
  .install-step a { grid-column: 2; justify-self: start; }
  .actions :deep(.btn) { padding-inline: 12px; font-size: .9375rem; }
  .actions { gap: 6px; }
  .route > :is(span, code) { font-size: .875rem; padding: 4px 7px; }
}
@media (max-width: 359px) {
  .actions :deep(.btn) { padding-inline: 10px; font-size: .875rem; }
  .actions :deep(.btn svg) { display: none; }
}
</style>
