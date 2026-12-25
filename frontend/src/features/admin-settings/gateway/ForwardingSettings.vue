<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import EncryptedHistory400Settings from '@/components/settings/EncryptedHistory400Settings.vue'
import EncryptedHistory409Settings from '@/components/settings/EncryptedHistory409Settings.vue'
import PromptEditor from './PromptEditor.vue'
import type { SettingsForm } from '../settingsForm'
import { useAuthStore } from '@/stores'
import { useI18n } from 'vue-i18n'
import { computed, useId } from 'vue'
import type { GatewayDraft } from './gatewayDraft'

const props = defineProps<{ form: SettingsForm; edit: GatewayDraft }>()
const form = props.form
const authStore = useAuthStore()
const fieldLabelScope = useId()
const { t } = useI18n()
const codexSyncedVersionLabel = computed(() => {
  const synced = form.openai_codex_client_version_synced?.trim();
  if (!synced) return "";
  return t("admin.settings.gatewayForwarding.openaiCodexVersionSyncedValue", {
    version: synced,
  });
});

const claudeSyncedVersionLabel = computed(() => {
  const synced = form.claude_code_client_version_synced?.trim();
  if (!synced) return "";
  return t("admin.settings.gatewayForwarding.claudeCodeVersionSyncedValue", {
    version: synced,
  });
});

</script>

<template>
  <!-- Gateway Forwarding Behavior -->
  <div class="open-settings-section">
    <div
      class="px-6 py-4"
    >
      <AppHeading variant="section" as="h2" id="settings-section-gateway-forwarding" tabindex="-1" class="text-ink">
        {{ t("admin.settings.gatewayForwarding.title") }}
      </AppHeading>
      <p class="mt-1 text-sm text-ink-muted">
        {{ t("admin.settings.gatewayForwarding.description") }}
      </p>
    </div>
    <div class="settings-section-fields">
    <div class="space-y-5 p-6">
      <div class="grid gap-5 pb-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div>
          <label
            for="grok-default-text-model"
            class="text-sm font-medium text-ink"
          >
            {{ t("admin.settings.gatewayForwarding.grokDefaultTextModel") }}
          </label>
          <input
            id="grok-default-text-model"
            v-model.trim="form.grok_default_text_model"
            type="text"
            class="input mt-2 w-full"
            list="grok-default-text-model-options"
            data-testid="grok-default-text-model"
            placeholder="grok-4.5"
          />
          <datalist id="grok-default-text-model-options">
            <option value="grok-4.5" />
            <option value="grok-4.1-fast" />
            <option value="grok-4" />
          </datalist>
          <p class="mt-1.5 text-xs text-ink-muted">
            {{ t("admin.settings.gatewayForwarding.grokDefaultTextModelHint") }}
          </p>
        </div>
        <div class="flex items-center justify-between gap-5 md:min-w-72">
          <div>
            <label class="text-sm font-medium text-ink">
              {{ t("admin.settings.gatewayForwarding.grokCrossClientMap") }}
            </label>
            <p class="mt-0.5 max-w-sm text-xs text-ink-muted">
              {{ t("admin.settings.gatewayForwarding.grokCrossClientMapHint") }}
            </p>
          </div>
          <Toggle :aria-label="t('admin.settings.gatewayForwarding.grokCrossClientMap')"
            v-model="form.grok_cross_client_model_map_enabled"
            data-testid="grok-cross-client-model-map-toggle"
          />
        </div>
        </div>
        <div class="md:col-span-2">
          <label
            for="grok-default-base-url-mode"
            class="text-sm font-medium text-ink"
          >
            {{ t("admin.settings.gatewayForwarding.grokDefaultBaseURLMode") }}
          </label>
          <select
            id="grok-default-base-url-mode"
            v-model="form.grok_default_base_url_mode"
            class="input mt-2 w-full"
            data-testid="grok-default-base-url-mode"
          >
            <option value="cli">{{ t("admin.settings.gatewayForwarding.grokBaseURLModeCLI") }}</option>
            <option value="api">{{ t("admin.settings.gatewayForwarding.grokBaseURLModeAPI") }}</option>
            <option value="us-east-1">{{ t("admin.settings.gatewayForwarding.grokBaseURLModeUSEast1") }}</option>
            <option value="us-west-2">{{ t("admin.settings.gatewayForwarding.grokBaseURLModeUSWest2") }}</option>
            <option value="eu-west-1">{{ t("admin.settings.gatewayForwarding.grokBaseURLModeEUWest1") }}</option>
          </select>
          <p class="mt-1.5 text-xs text-ink-muted">
            {{ t("admin.settings.gatewayForwarding.grokDefaultBaseURLModeHint") }}
          </p>
        </div>
        <div class="flex items-center justify-between gap-5 md:col-span-2">
          <div>
            <label class="text-sm font-medium text-ink">
              {{ t("admin.settings.gatewayForwarding.grokVideoSourceURL") }}
            </label>
            <p class="mt-0.5 max-w-xl text-xs text-ink-muted">
              {{ t("admin.settings.gatewayForwarding.grokVideoSourceURLHint") }}
            </p>
          </div>
          <Toggle :aria-label="t('admin.settings.gatewayForwarding.grokVideoSourceURL')"
            v-model="form.grok_video_source_url_enabled"
            data-testid="grok-video-source-url-toggle"
          />
        </div>

      <EncryptedHistory409Settings
        v-model="form.openai_409_omit_encrypted_history_enabled"
        v-model:same-user="form.openai_same_user_continuation_enabled"
        :user-id="authStore.user?.id"
      />
      <EncryptedHistory400Settings
        v-model="form.openai_400_omit_encrypted_history_enabled"
        :user-id="authStore.user?.id"
      />
      <div class="pb-5 md:col-span-2">
        <label
          for="openai-ttft-mode"
          class="text-sm font-medium text-ink"
        >
          {{ t("admin.settings.gatewayForwarding.openaiTTFTMode") }}
        </label>
        <select
          id="openai-ttft-mode"
          v-model="form.openai_ttft_mode"
          class="input mt-2 w-full"
          data-testid="openai-ttft-mode"
        >
          <option value="semantic">
            {{ t("admin.settings.gatewayForwarding.openaiTTFTModeSemantic") }}
          </option>
          <option value="visible">
            {{ t("admin.settings.gatewayForwarding.openaiTTFTModeVisible") }}
          </option>
        </select>
        <p class="mt-1.5 text-xs text-ink-muted">
          {{ t("admin.settings.gatewayForwarding.openaiTTFTModeHint") }}
        </p>
      </div>
      <div class="flex items-center justify-between">
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{
              t(
                "admin.settings.gatewayForwarding.fingerprintUnification",
              )
            }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{
              t(
                "admin.settings.gatewayForwarding.fingerprintUnificationHint",
              )
            }}
          </p>
        </div>
        <Toggle :aria-label="t( 'admin.settings.gatewayForwarding.fingerprintUnification', )" v-model="form.enable_fingerprint_unification" />
      </div>
      <div class="flex items-center justify-between">
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{
              t("admin.settings.gatewayForwarding.metadataPassthrough")
            }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{
              t(
                "admin.settings.gatewayForwarding.metadataPassthroughHint",
              )
            }}
          </p>
        </div>
        <Toggle :aria-label="t('admin.settings.gatewayForwarding.metadataPassthrough')" v-model="form.enable_metadata_passthrough" />
      </div>
      <div class="flex items-center justify-between">
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{ t("admin.settings.gatewayForwarding.cchSigning") }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{ t("admin.settings.gatewayForwarding.cchSigningHint") }}
          </p>
        </div>
        <Toggle :aria-label="t('admin.settings.gatewayForwarding.cchSigning')" v-model="form.enable_cch_signing" />
      </div>

        <PromptEditor :form="form" :edit="edit" />
      <div class="flex items-center justify-between">
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{
              t(
                "admin.settings.gatewayForwarding.anthropicCacheTTL1hInjection",
              )
            }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{
              t(
                "admin.settings.gatewayForwarding.anthropicCacheTTL1hInjectionHint",
              )
            }}
          </p>
        </div>
        <Toggle :aria-label="t( 'admin.settings.gatewayForwarding.anthropicCacheTTL1hInjection', )"
          v-model="form.enable_anthropic_cache_ttl_1h_injection"
        />
      </div>
      <div class="flex items-center justify-between">
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{
              t(
                "admin.settings.gatewayForwarding.rewriteMessageCacheControl",
              )
            }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{
              t(
                "admin.settings.gatewayForwarding.rewriteMessageCacheControlHint",
              )
            }}
          </p>
        </div>
        <Toggle :aria-label="t( 'admin.settings.gatewayForwarding.rewriteMessageCacheControl', )" v-model="form.rewrite_message_cache_control" />
      </div>
      <div class="flex items-center justify-between">
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{
              t(
                "admin.settings.gatewayForwarding.clientDatelineNormalization",
              )
            }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{
              t(
                "admin.settings.gatewayForwarding.clientDatelineNormalizationHint",
              )
            }}
          </p>
        </div>
        <Toggle :aria-label="t( 'admin.settings.gatewayForwarding.clientDatelineNormalization', )"
          v-model="form.enable_client_dateline_normalization"
        />
      </div>
      <div>
        <label :id="'field-' + fieldLabelScope + '-103'"
          class="mb-2 block text-sm font-medium text-ink"
        >
          {{
            t(
              "admin.settings.gatewayForwarding.antigravityUserAgentVersion",
            )
          }}
        </label>
        <input :aria-labelledby="'field-' + fieldLabelScope + '-103'"
          v-model="form.antigravity_user_agent_version"
          type="text"
          class="input max-w-xs font-mono text-sm"
          :placeholder="
            t(
              'admin.settings.gatewayForwarding.antigravityUserAgentVersionPlaceholder',
            )
          "
        />
        <p class="mt-1.5 text-xs text-ink-muted">
          {{
            t(
              "admin.settings.gatewayForwarding.antigravityUserAgentVersionHint",
            )
          }}
        </p>
      </div>
      <div>
        <label :id="'field-' + fieldLabelScope + '-104'"
          class="mb-2 block text-sm font-medium text-ink"
        >
          {{
            t(
              "admin.settings.gatewayForwarding.openaiCodexUserAgent",
            )
          }}
        </label>
        <input :aria-labelledby="'field-' + fieldLabelScope + '-104'"
          v-model="form.openai_codex_user_agent"
          type="text"
          class="input w-full font-mono text-sm"
          :placeholder="
            t(
              'admin.settings.gatewayForwarding.openaiCodexUserAgentPlaceholder',
            )
          "
        />
        <p class="mt-1.5 text-xs text-ink-muted">
          {{
            t(
              "admin.settings.gatewayForwarding.openaiCodexUserAgentHint",
            )
          }}
        </p>
      </div>
      <div>
        <label :id="'field-' + fieldLabelScope + '-105'"
          class="mb-2 block text-sm font-medium text-ink"
        >
          {{
            t(
              "admin.settings.gatewayForwarding.openaiCodexClientVersion",
            )
          }}
        </label>
        <input :aria-labelledby="'field-' + fieldLabelScope + '-105'"
          v-model="form.openai_codex_client_version"
          type="text"
          class="input w-full font-mono text-sm"
          :placeholder="
            t(
              'admin.settings.gatewayForwarding.openaiCodexClientVersionPlaceholder',
            )
          "
        />
        <p class="mt-1.5 text-xs text-ink-muted">
          {{
            t(
              "admin.settings.gatewayForwarding.openaiCodexClientVersionHint",
            )
          }}
        </p>
      </div>
      <div class="flex items-center justify-between">
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{
              t(
                "admin.settings.gatewayForwarding.openaiCodexVersionAutoSync",
              )
            }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{
              t(
                "admin.settings.gatewayForwarding.openaiCodexVersionAutoSyncHint",
              )
            }}
          </p>
          <p
            v-if="codexSyncedVersionLabel"
            class="mt-0.5 text-xs text-ink-muted"
          >
            {{ codexSyncedVersionLabel }}
          </p>
        </div>
        <Toggle :aria-label="t( 'admin.settings.gatewayForwarding.openaiCodexVersionAutoSync', )" v-model="form.openai_codex_version_auto_sync_enabled" />
      </div>
      <div>
        <label :id="'field-' + fieldLabelScope + '-106'"
          class="mb-2 block text-sm font-medium text-ink"
        >
          {{
            t(
              "admin.settings.gatewayForwarding.claudeCodeClientVersion",
            )
          }}
        </label>
        <input :aria-labelledby="'field-' + fieldLabelScope + '-106'"
          v-model="form.claude_code_client_version"
          type="text"
          class="input w-full font-mono text-sm"
          placeholder="2.1.280"
        />
        <p class="mt-1.5 text-xs text-ink-muted">
          {{
            t(
              "admin.settings.gatewayForwarding.claudeCodeClientVersionHint",
            )
          }}
        </p>
      </div>
      <div class="flex items-center justify-between">
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{
              t(
                "admin.settings.gatewayForwarding.claudeCodeVersionAutoSync",
              )
            }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{
              t(
                "admin.settings.gatewayForwarding.claudeCodeVersionAutoSyncHint",
              )
            }}
          </p>
          <p
            v-if="claudeSyncedVersionLabel"
            class="mt-0.5 text-xs text-ink-muted"
          >
            {{ claudeSyncedVersionLabel }}
          </p>
        </div>
        <Toggle :aria-label="t( 'admin.settings.gatewayForwarding.claudeCodeVersionAutoSync', )" v-model="form.claude_code_version_auto_sync_enabled" />
      </div>

    </div>

    </div>
  </div>
</template>
