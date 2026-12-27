<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import RequestTimezoneSettings from '@/components/settings/RequestTimezoneSettings.vue'
import type { SettingsForm } from '../settingsForm'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'
import { useI18n } from 'vue-i18n'
import { computed, useId, toRefs } from 'vue'
import type { GatewayDraft } from './gatewayDraft'

const props = defineProps<{ form: SettingsForm; edit: GatewayDraft }>()
const form = props.form
const authStore = useAuthStore()
const fieldLabelScope = useId()
const { t } = useI18n()
const { balanceMergeUserIDsText, codexBlacklistRows, codexWhitelistRows, codexFingerprintRows } = toRefs(props.edit)
const codexFingerprintNoRequired = computed(
  () => !codexFingerprintRows.value.some((r) => r.required),
);
function addCodexFingerprintRow(): void {
  codexFingerprintRows.value.push({ type: "header_exact", match: "", required: false });
}
function removeCodexFingerprintRow(i: number): void {
  codexFingerprintRows.value.splice(i, 1);
}

function addCodexBlacklistRow(): void {
  codexBlacklistRows.value.push({ originator: "", uaContains: "" });
}
function removeCodexBlacklistRow(i: number): void {
  codexBlacklistRows.value.splice(i, 1);
}
function addCodexWhitelistRow(): void {
  codexWhitelistRows.value.push({
    originator: "",
    uaContains: "",
    skipEngineFingerprint: false,
  });
}
function removeCodexWhitelistRow(i: number): void {
  codexWhitelistRows.value.splice(i, 1);
}

</script>

<template>
  <div class="open-settings-section">
    <div
      class="px-6 py-4"
    >
      <AppHeading variant="section" as="h2" id="settings-section-balance-merge-settlement" tabindex="-1" class="text-ink">
        {{ t("admin.settings.balanceMergeSettlement.title") }}
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.balanceMergeSettlement" :user-id="authStore.user?.id" class="ml-2 align-middle" />
      </AppHeading>
      <p class="mt-1 text-sm text-ink-muted">
        {{ t("admin.settings.balanceMergeSettlement.description") }}
      </p>
    </div>
    <div class="settings-section-fields space-y-4 p-6">
      <div class="flex items-center justify-between gap-4">
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{ t("admin.settings.balanceMergeSettlement.enabled") }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{ t("admin.settings.balanceMergeSettlement.enabledHint") }}
          </p>
        </div>
        <Toggle
          v-model="form.balance_merge_settlement_enabled"
          data-testid="balance-merge-settlement-toggle"
          :aria-label="t('admin.settings.balanceMergeSettlement.enabled')"
        />
      </div>
      <div>
        <label
          class="mb-2 block text-sm font-medium text-ink"
          for="balance-merge-settlement-user-ids"
        >
          {{ t("admin.settings.balanceMergeSettlement.userIds") }}
        </label>
        <input
          id="balance-merge-settlement-user-ids"
          v-model="balanceMergeUserIDsText"
          type="text"
          class="input w-full font-mono text-sm"
          data-testid="balance-merge-settlement-user-ids"
          :placeholder="
            t('admin.settings.balanceMergeSettlement.userIdsPlaceholder')
          "
        />
        <p class="mt-1.5 text-xs text-ink-muted">
          {{ t("admin.settings.balanceMergeSettlement.userIdsHint") }}
        </p>
      </div>
    </div>
  </div>
  <div class="open-settings-section">
    <div
      class="px-6 py-4"
    >
      <AppHeading variant="section" as="h2" id="settings-section-claude-code" tabindex="-1" class="text-ink">
        {{ t("admin.settings.claudeCode.title") }}
      </AppHeading>
      <p class="mt-1 text-sm text-ink-muted">
        {{ t("admin.settings.claudeCode.description") }}
      </p>
    </div>
    <div class="settings-section-fields">
    <div class="p-6">
      <div>
        <label :id="'field-' + fieldLabelScope + '-93'"
          class="mb-2 block text-sm font-medium text-ink"
        >
          {{ t("admin.settings.claudeCode.minVersion") }}
        </label>
        <input :aria-labelledby="'field-' + fieldLabelScope + '-93'"
          v-model="form.min_claude_code_version"
          type="text"
          class="input max-w-xs font-mono text-sm"
          :placeholder="
            t('admin.settings.claudeCode.minVersionPlaceholder')
          "
        />
        <p class="mt-1.5 text-xs text-ink-muted">
          {{ t("admin.settings.claudeCode.minVersionHint") }}
        </p>
      </div>
      <div class="mt-4">
        <label :id="'field-' + fieldLabelScope + '-94'"
          class="mb-2 block text-sm font-medium text-ink"
        >
          {{ t("admin.settings.claudeCode.maxVersion") }}
        </label>
        <input :aria-labelledby="'field-' + fieldLabelScope + '-94'"
          v-model="form.max_claude_code_version"
          type="text"
          class="input max-w-xs font-mono text-sm"
          :placeholder="
            t('admin.settings.claudeCode.maxVersionPlaceholder')
          "
        />
        <p class="mt-1.5 text-xs text-ink-muted">
          {{ t("admin.settings.claudeCode.maxVersionHint") }}
        </p>
      </div>
    </div>

    </div>
  </div>
  <div class="open-settings-section">
    <div
      class="px-6 py-4"
    >
      <AppHeading variant="section" as="h2" id="settings-section-gateway-forwarding-codex-hardening-title" tabindex="-1" class="text-ink">
        {{ t("admin.settings.gatewayForwarding.codexHardeningTitle") }}
      </AppHeading>
    </div>
    <div class="settings-section-fields">
    <div class="p-6 space-y-4">
        <RequestTimezoneSettings v-model="form.openai_request_timezone_enabled" v-model:auto="form.openai_request_timezone_auto" />
        <div class="open-section" data-testid="codex-management-links">
          <div class="mt-3 flex flex-wrap gap-2">
            <router-link to="/admin/proxies#harvest" class="btn btn-secondary btn-sm">{{ t('consoleInline.iPManagement_0e4af9') }}</router-link>
          </div>
        </div>
        <div>
          <AppHeading variant="subsection" as="h3" class="text-ink">
            {{ t("admin.settings.gatewayForwarding.codexClientRestrictionTitle") }}
          </AppHeading>
          <p class="mt-1 text-sm text-ink-muted">
            {{ t("admin.settings.gatewayForwarding.codexHardeningDesc") }}
          </p>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label :id="'field-' + fieldLabelScope + '-95'"
              class="mb-2 block text-sm font-medium text-ink"
            >
              {{ t("admin.settings.gatewayForwarding.minCodexVersion") }}
            </label>
            <input :aria-labelledby="'field-' + fieldLabelScope + '-95'"
              v-model="form.min_codex_version"
              type="text"
              class="input w-full font-mono text-sm"
              :placeholder="
                t(
                  'admin.settings.gatewayForwarding.minCodexVersionPlaceholder',
                )
              "
            />
          </div>
          <div>
            <label :id="'field-' + fieldLabelScope + '-96'"
              class="mb-2 block text-sm font-medium text-ink"
            >
              {{ t("admin.settings.gatewayForwarding.maxCodexVersion") }}
            </label>
            <input :aria-labelledby="'field-' + fieldLabelScope + '-96'"
              v-model="form.max_codex_version"
              type="text"
              class="input w-full font-mono text-sm"
              :placeholder="
                t(
                  'admin.settings.gatewayForwarding.maxCodexVersionPlaceholder',
                )
              "
            />
          </div>
        </div>
        <p class="text-xs text-ink-muted">
          {{ t("admin.settings.gatewayForwarding.codexVersionHint") }}
        </p>

        <div>
          <label :id="'field-' + fieldLabelScope + '-97'" class="block text-sm font-medium text-ink">
            {{ t("admin.settings.gatewayForwarding.codexFingerprintSignals") }}
          </label>
          <p class="mb-2 mt-1 text-xs text-ink-muted">
            {{ t("admin.settings.gatewayForwarding.codexFingerprintSignalsDesc") }}
          </p>
          <div
            v-for="(row, i) in codexFingerprintRows"
            :key="`codex-fp-${i}`"
            class="mb-2 flex items-center gap-2"
          >
            <select :aria-labelledby="'field-' + fieldLabelScope + '-97'" v-model="row.type" class="input w-32 text-sm">
              <option value="header_exact">{{ t("admin.settings.gatewayForwarding.codexFpTypeHeaderExact") }}</option>
              <option value="header_prefix">{{ t("admin.settings.gatewayForwarding.codexFpTypeHeaderPrefix") }}</option>
              <option value="body_path">{{ t("admin.settings.gatewayForwarding.codexFpTypeBodyPath") }}</option>
            </select>
            <input :aria-labelledby="'field-' + fieldLabelScope + '-97'"
              v-model="row.match"
              type="text"
              class="input flex-1 font-mono text-sm"
              :placeholder="t('admin.settings.gatewayForwarding.codexFpMatchPlaceholder')"
            />
            <label class="flex shrink-0 items-center gap-1 text-xs text-ink-muted">
              <input v-model="row.required" type="checkbox" />
              {{ t("admin.settings.gatewayForwarding.codexFpRequired") }}
            </label>
            <button
              type="button"
              class="btn btn-secondary btn-sm shrink-0 text-red-600 hover:text-red-700 dark:text-red-400"
              @click="removeCodexFingerprintRow(i)"
            >
              {{ t("admin.settings.gatewayForwarding.codexRemoveRow") }}
            </button>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" @click="addCodexFingerprintRow">
            {{ t("admin.settings.gatewayForwarding.codexAddRow") }}
          </button>
          <p
            v-if="codexFingerprintNoRequired"
            class="mt-2 text-xs text-amber-600 dark:text-amber-500"
          >
            {{ t("admin.settings.gatewayForwarding.codexFingerprintNoRequiredWarn") }}
          </p>
        </div>

        <div class="flex items-center justify-between">
          <div class="pr-4">
            <label
              class="block text-sm font-medium text-ink"
            >
              {{
                t("admin.settings.gatewayForwarding.codexAllowAppServer")
              }}
            </label>
            <p class="mt-1 text-xs text-ink-muted">
              {{
                t(
                  "admin.settings.gatewayForwarding.codexAllowAppServerDesc",
                )
              }}
            </p>
          </div>
          <Toggle :aria-label="t('admin.settings.gatewayForwarding.codexAllowAppServer')"
            v-model="form.codex_cli_only_allow_app_server_clients"
          />
        </div>

        <div>
          <label :id="'field-' + fieldLabelScope + '-98'"
            class="block text-sm font-medium text-ink"
          >
            {{ t("admin.settings.gatewayForwarding.codexBlacklist") }}
          </label>
          <p class="mb-2 mt-1 text-xs text-ink-muted">
            {{ t("admin.settings.gatewayForwarding.codexBlacklistDesc") }}
          </p>
          <div
            v-for="(row, i) in codexBlacklistRows"
            :key="`codex-bl-${i}`"
            class="mb-2 flex gap-2"
          >
            <input :aria-labelledby="'field-' + fieldLabelScope + '-98'"
              v-model="row.originator"
              type="text"
              class="input w-1/3 font-mono text-sm"
              :placeholder="
                t(
                  'admin.settings.gatewayForwarding.codexOriginatorPlaceholder',
                )
              "
            />
            <input :aria-labelledby="'field-' + fieldLabelScope + '-98'"
              v-model="row.uaContains"
              type="text"
              class="input flex-1 font-mono text-sm"
              :placeholder="
                t(
                  'admin.settings.gatewayForwarding.codexUaContainsPlaceholder',
                )
              "
            />
            <button
              type="button"
              class="btn btn-secondary btn-sm shrink-0 text-red-600 hover:text-red-700 dark:text-red-400"
              @click="removeCodexBlacklistRow(i)"
            >
              {{ t("admin.settings.gatewayForwarding.codexRemoveRow") }}
            </button>
          </div>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            @click="addCodexBlacklistRow"
          >
            {{ t("admin.settings.gatewayForwarding.codexAddRow") }}
          </button>
        </div>

        <div>
          <label :id="'field-' + fieldLabelScope + '-99'"
            class="block text-sm font-medium text-ink"
          >
            {{ t("admin.settings.gatewayForwarding.codexWhitelist") }}
          </label>
          <p class="mb-2 mt-1 text-xs text-ink-muted">
            {{ t("admin.settings.gatewayForwarding.codexWhitelistDesc") }}
          </p>
          <div
            v-for="(row, i) in codexWhitelistRows"
            :key="`codex-wl-${i}`"
            class="mb-2 flex gap-2"
          >
            <input :aria-labelledby="'field-' + fieldLabelScope + '-99'"
              v-model="row.originator"
              type="text"
              class="input w-1/3 font-mono text-sm"
              :placeholder="
                t(
                  'admin.settings.gatewayForwarding.codexOriginatorPlaceholder',
                )
              "
            />
            <input :aria-labelledby="'field-' + fieldLabelScope + '-99'"
              v-model="row.uaContains"
              type="text"
              class="input flex-1 font-mono text-sm"
              :placeholder="
                t(
                  'admin.settings.gatewayForwarding.codexUaContainsPlaceholder',
                )
              "
            />
            <label
              class="flex shrink-0 items-center gap-1 text-xs text-ink-muted"
              :title="
                t(
                  'admin.settings.gatewayForwarding.codexWhitelistSkipFingerprintTooltip',
                )
              "
            >
              <input
                v-model="row.skipEngineFingerprint"
                type="checkbox"
              />
              {{
                t(
                  'admin.settings.gatewayForwarding.codexWhitelistSkipFingerprint',
                )
              }}
            </label>
            <button
              type="button"
              class="btn btn-secondary btn-sm shrink-0 text-red-600 hover:text-red-700 dark:text-red-400"
              @click="removeCodexWhitelistRow(i)"
            >
              {{ t("admin.settings.gatewayForwarding.codexRemoveRow") }}
            </button>
          </div>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            @click="addCodexWhitelistRow"
          >
            {{ t("admin.settings.gatewayForwarding.codexAddRow") }}
          </button>
        </div>
    </div>

    </div>
  </div>
</template>
