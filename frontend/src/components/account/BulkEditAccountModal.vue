<template>
  <BaseDialog
    :show="show"
    :title="t('admin.accounts.bulkEdit.title')"
    width="wide"
    @close="handleClose"
  >
    <form id="bulk-edit-account-form" class="space-y-5" @submit.prevent="() => handleSubmit()">
      <AccountFormLayout>
        <AccountFormSection name="basic">
          <AccountUpstreamChannelBinding v-if="show" :account-ids="targetMode === 'selected' ? targetAccountIds : []" />
          <!-- Info -->
          <div class="rounded-[18px] theme-info-panel p-4">
            <p class="text-sm text-[var(--ritel-primary)]">
              <svg class="mr-1.5 inline h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              {{ t('admin.accounts.bulkEdit.selectionInfo', { count: targetMode === 'filtered' ? targetPreviewCount : targetAccountIds.length }) }}
            </p>
          </div>

          <!-- Mixed platform warning -->
          <div v-if="isMixedPlatform" class="badge-warning rounded-[18px] p-4">
            <p class="text-sm">
              <svg class="mr-1.5 inline h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              {{ t('admin.accounts.bulkEdit.mixedPlatformWarning', { platforms: targetSelectedPlatforms.join(', ') }) }}
            </p>
          </div>
          <BulkChangeField v-model="enableStatus" name="status"
            :label="t('common.status')">
            <select v-model="status" class="input" aria-labelledby="bulk-edit-status-label">
              <option v-for="option in statusOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
            </select>
          </BulkChangeField>
          <BulkChangeField v-model="enableGroups" name="groups"
            :label="t('nav.groups')">
            <GroupSelector
              v-model="groupIds"
              :groups="groups"
              aria-labelledby="bulk-edit-groups-label"
            />
          </BulkChangeField>
        </AccountFormSection>
        <AccountFormSection name="connection">
          <BulkChangeField v-model="enableBaseUrl" name="base-url"
            :label="t('admin.accounts.baseUrl')" body-suffix>
            <input
              v-model="baseUrl"
              id="bulk-edit-base-url"
              type="text"
              :disabled="!enableBaseUrl"
              class="input"
              :placeholder="t('admin.accounts.bulkEdit.baseUrlPlaceholder')"
              aria-labelledby="bulk-edit-base-url-label"
            />
            <GrokBaseUrlPresets
              v-if="allTargetsGrok"
              class="mt-2"
              @select="baseUrl = $event; enableBaseUrl = true"
            />
            <p class="input-hint">
              {{ t('admin.accounts.bulkEdit.baseUrlNotice') }}
            </p>
          </BulkChangeField>
          <BulkChangeField v-model="enableProxy" name="proxy"
            :label="t('admin.accounts.proxy')" body-suffix>
            <ProxySelector
              v-model="proxyId"
              :proxies="proxies"
              aria-labelledby="bulk-edit-proxy-label"
            />
          </BulkChangeField>
          <BulkChangeField v-if="allHeaderOverrideCapable" v-model="enableHeaderOverride" name="header-override"
            :label="t('admin.accounts.headerOverride.title')" body-suffix :hint="t('admin.accounts.headerOverride.hint')">
            <AccountHeaderFields v-model="headers" bulk :allow-variables="headerOverrideAllowVariables" :user-id="authStore.user?.id" />
          </BulkChangeField>
        </AccountFormSection>
        <AccountFormSection name="models">
          <div v-if="allOpenAIOAuthOnly">
            <label class="flex items-center gap-2 text-sm"><input v-model="enableOpenAIModelAliases" type="checkbox" data-testid="enable-model-aliases" />{{ t('priorityScheduling.changeModelScope') }}</label>
            <label v-show="enableOpenAIModelAliases" class="mt-3 flex items-center gap-2 text-sm"><input v-model="openaiModelAliases" :disabled="!enableOpenAIModelAliases" type="checkbox" data-testid="bulk-model-aliases" />{{ t('priorityScheduling.modelAliases') }}</label>
            <p class="input-hint">{{ t('priorityScheduling.bulkModelAliasesHint') }}</p>
          </div>

          <BatchUpstreamWhitelist
            v-if="syncDialogOpen && syncAdminId != null"
            v-show="syncBusy || syncRows.length > 0 || !isOpenAIModelRestrictionDisabled"
            :rows="syncRows" :busy="syncBusy" :can-start="syncCanStart" :user-id="syncAdminId"
            :disabled="submitting || checkingSubmit || mixedAction.busy.value || showMixedChannelWarning || showModelClearConfirm"
            @run="startWhitelistSync" @stop="stopSync"
          />
          <BulkChangeField v-model="enableModelRestriction" name="model-restriction"
            :label="t('admin.accounts.modelRestriction')" :disabled="syncBusy" body-suffix>
            <ModelRestrictionFields v-model:mode="modelRestrictionMode" v-model:mappings="modelMappings" bulk
              :count="allowedModels.length" :platforms="targetSelectedPlatforms" :unavailable="isOpenAIModelRestrictionDisabled">
              <ModelWhitelistSelector v-model="allowedModels" :model-mappings="modelMappings" :platforms="targetSelectedPlatforms" />
            </ModelRestrictionFields>
          </BulkChangeField>
          <BulkChangeField v-if="allOpenAIPassthroughCapable" v-model="enableOpenAICompactModelMapping" name="openai-compact-model-mapping"
            :label="t('admin.accounts.openai.compactModelMapping')" :hint="t('admin.accounts.openai.compactModelMappingDesc')">
            <ModelMappingEditor v-model="openAICompactModelMappings" short-labels
              input-test-id="bulk-edit-openai-compact-model-mapping-input" add-test-id="bulk-edit-openai-compact-model-mapping-add" />
          </BulkChangeField>
        </AccountFormSection>
        <AccountFormSection name="scheduling">
          <div class="grid gap-x-5 gap-y-2 sm:grid-cols-2">
            <AccountNumberField v-model="numbers.concurrency.value" v-model:enabled="numbers.concurrency.enabled" field="concurrency" />
            <AccountNumberField v-model="numbers.loadFactor.value" v-model:enabled="numbers.loadFactor.enabled" field="loadFactor" />
            <AccountNumberField v-model="numbers.priority.value" v-model:enabled="numbers.priority.enabled" field="priority" />
          </div>
          <BulkChangeField v-if="allAnthropicOAuthOrSetupToken || allOpenAIOAuthOnly" v-model="enableRpmLimit" name="rpm-limit"
            :label="t('admin.accounts.quotaControl.rpmLimit.label')" body-suffix>
            <AccountRpmSettings
              v-model:enabled="rpmLimitEnabled"
              v-model:base-rpm="bulkBaseRpm"
              v-model:strategy="bulkRpmStrategy"
              v-model:sticky-buffer="bulkRpmStickyBuffer"
              :strict="allOpenAIOAuthOnly"
              :show-title="false"
            />
          </BulkChangeField>
          <!-- 用户消息限速模式（独立于 RPM 开关，始终可见） -->
          <div v-if="allAnthropicOAuthOrSetupToken" class="mt-4">
            <label class="input-label">{{ t('admin.accounts.quotaControl.rpmLimit.userMsgQueue') }}</label>
            <p class="mt-1 text-xs text-ink-muted mb-2">
              {{ t('admin.accounts.quotaControl.rpmLimit.userMsgQueueHint') }}
            </p>
            <div class="flex flex-wrap gap-2">
              <button type="button" v-for="opt in umqModeOptions" :key="opt.value"
                @click="userMsgQueueMode = userMsgQueueMode === opt.value ? null : opt.value"
                :class="[
                  'px-3 py-1.5 text-sm rounded-[14px] transition-colors bg-surface-2',
                  userMsgQueueMode === opt.value
                    ? 'bg-[var(--ritel-primary)] text-[var(--ritel-on-primary)]'
                    : 'bg-surface-2 text-ink hover:bg-surface-3'
                ]">
                {{ opt.label }}
              </button>
            </div>
          </div>
          <CustomErrorCodesField v-model="selectedErrorCodes" v-model:enabled="enableCustomErrorCodes" bulk
            :active="show" :identity="target ?? accountIds" />
          <BulkChangeField v-model="enableInterceptWarmup" name="intercept-warmup"
            :label="t('admin.accounts.interceptWarmupRequests')" body-suffix :hint="t('admin.accounts.interceptWarmupRequestsDesc')">
            <Toggle v-model="interceptWarmupRequests" :aria-label="t('admin.accounts.interceptWarmupRequests')" />
          </BulkChangeField>
        </AccountFormSection>
        <AccountFormSection name="billing">
          <div class="grid gap-x-5 gap-y-2 sm:grid-cols-2">
            <AccountNumberField v-model="numbers.billingRateMultiplier.value" v-model:enabled="numbers.billingRateMultiplier.enabled" field="billingRateMultiplier">
              <p v-if="numbers.billingRateMultiplier.enabled" class="input-hint text-[var(--ritel-gold-deep)]" data-testid="bulk-rate-sync-warning">
                {{ t('admin.accounts.bulkEdit.rateSyncWarning') }}
              </p>
            </AccountNumberField>
            <AccountNumberField v-model="numbers.groupBillingRateMultiplier.value" v-model:enabled="numbers.groupBillingRateMultiplier.enabled" field="groupBillingRateMultiplier" />
            <AccountNumberField v-model="numbers.costMultiplier.value" v-model:enabled="numbers.costMultiplier.enabled" field="costMultiplier" />
          </div>
          <BulkChangeField v-if="allBillingProbeCapable" v-model="enableUpstreamBillingAutoProbe" name="upstream-billing-auto-probe"
            :label="t('admin.accounts.upstreamBilling.autoProbe')" :hint="t('admin.accounts.upstreamBilling.autoProbeHint')">
            <Select
              v-model="upstreamBillingAutoProbeMode"
              :disabled="!enableUpstreamBillingAutoProbe"
              data-testid="bulk-edit-upstream-billing-auto-probe-select"
              :options="upstreamBillingAutoProbeOptions"
              aria-labelledby="bulk-edit-upstream-billing-auto-probe-label"
            />
          </BulkChangeField>
          <BulkChangeField v-if="allOpenAIPassthroughCapable" v-model="enableOpenAILongContextBilling" name="openai-long-context-billing"
            :label="t('admin.accounts.openai.longContextBilling')" body-suffix :hint="t('admin.accounts.openai.longContextBillingDesc')">
              <Toggle :model-value="openAILongContextBillingEnabled" :aria-label="t('admin.accounts.openai.longContextBilling')" data-testid="bulk-edit-openai-long-context-billing-toggle" :disabled="!enableOpenAILongContextBilling" @click="openAILongContextBillingEnabled = !openAILongContextBillingEnabled" />
            <p
              class="badge-warning mt-3 rounded-[18px] px-3 py-2 text-xs"
              data-testid="bulk-edit-openai-long-context-shadow-hint"
            >
              {{ t('admin.accounts.bulkEdit.longContextShadowHint') }}
            </p>
          </BulkChangeField>
          <BulkChangeField v-if="allOpenAIAPIKey" v-model="enableOpenAIIgnoreDefaultServiceTierDowngrade" name="openai-ignore-default-service-tier-downgrade"
            :label="t('admin.accounts.openai.ignoreDefaultServiceTierDowngrade')" body-suffix :hint="t('admin.accounts.openai.ignoreDefaultServiceTierDowngradeDesc')">
            <template #notice><NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.openaiRelayIgnoreDefaultTier" :user-id="authStore.user?.id" /></template>
            <Toggle
              v-model="openAIIgnoreDefaultServiceTierDowngradeEnabled"
              data-testid="bulk-edit-openai-ignore-default-service-tier-downgrade-toggle"
              aria-labelledby="bulk-edit-openai-ignore-default-service-tier-downgrade-label"
              :disabled="!enableOpenAIIgnoreDefaultServiceTierDowngrade"
            />
          </BulkChangeField>
        </AccountFormSection>
        <AccountFormSection name="protocol">
          <BulkChangeField v-if="allOpenAIPassthroughCapable" v-model="enableOpenAIPassthrough" name="openai-passthrough"
            :label="t('admin.accounts.openai.oauthPassthrough')" body-suffix :hint="t('admin.accounts.openai.oauthPassthroughDesc')">
            <Toggle
              v-model="openaiPassthroughEnabled"
              id="bulk-edit-openai-passthrough-toggle"
              aria-labelledby="bulk-edit-openai-passthrough-label"
              :disabled="!enableOpenAIPassthrough"
            />
          </BulkChangeField>
          <BulkChangeField v-if="allOpenAIPassthroughCapable" v-model="enableOpenAIPassthroughModelFilter" name="openai-passthrough-model-filter"
            :label="t('admin.accounts.openai.passthroughModelFilter')" body-suffix :hint="t('admin.accounts.openai.passthroughModelFilterDesc')">
            <label class="flex items-center gap-2 text-sm">
              <input
                v-model="openaiPassthroughModelFilterEnabled"
                type="checkbox"
                data-testid="bulk-openai-passthrough-model-filter"
                :disabled="!enableOpenAIPassthroughModelFilter"
              />
              {{ t('common.enabled') }}
              <NewFeatureBadge v-if="authStore.user?.id != null" :notice-id="NEW_FEATURE_NOTICES.passthroughModelFilter" :user-id="authStore.user?.id" />
            </label>
          </BulkChangeField>
          <BulkChangeField v-if="allOpenAIOAuthOnly" v-model="enableOpenAIFlattenNamespaces" name="openai-flatten-namespaces"
            :label="t('admin.accounts.openai.flattenNamespaces')" body-suffix :hint="t('admin.accounts.openai.flattenNamespacesDesc')">
            <Toggle :model-value="!!openaiFlattenNamespacesEnabled" :aria-label="t('admin.accounts.openai.flattenNamespaces')" :disabled="!enableOpenAIFlattenNamespaces" id="bulk-edit-openai-flatten-namespaces-toggle" @click="openaiFlattenNamespacesEnabled = !openaiFlattenNamespacesEnabled" />
          </BulkChangeField>
          <OpenAIProtocolMode
            v-if="allOpenAIOAuth" v-model="openAIProtocol.ws.oauth" v-model:enabled="enableOpenAIWSMode"
            kind="ws" bulk-id="bulk-edit-openai-ws-mode"
          />
          <OpenAIEndpointCapabilities
            v-if="allOpenAIAPIKey" v-model="openAIProtocol.capabilities" v-model:responses="openAIProtocol.responses"
            v-model:enabled="enableOpenAIEndpointCapabilities" :user-id="authStore.user?.id" bulk
          />
          <OpenAIProtocolMode
            v-if="allOpenAIAPIKey" v-model="openAIProtocol.responses" v-model:enabled="enableOpenAIResponsesMode"
            kind="responses" bulk-id="bulk-edit-openai-responses-mode" :unavailable="responsesUnavailable" :user-id="authStore.user?.id"
          />
          <OpenAIAzureResponseHeaders v-if="allOpenAIAPIKey" v-model="openAIProtocol.azureHeaders"
            v-model:apply="enableOpenAIAzureHeaders" :user-id="authStore.user?.id" bulk />
          <OpenAIProtocolMode
            v-if="allOpenAIAPIKey" v-model="openAIProtocol.ws.apikey" v-model:enabled="enableOpenAIAPIKeyWSMode"
            kind="ws" bulk-id="bulk-edit-openai-apikey-ws-mode"
          />
          <OpenAIProtocolMode
            v-if="allOpenAIPassthroughCapable" v-model="openAIProtocol.compact" v-model:enabled="enableOpenAICompactMode"
            kind="compact" bulk-id="bulk-edit-openai-compact-mode"
          />
          <BulkChangeField v-if="allOpenAIOAuth" v-model="enableCodexCLIOnly" name="openai-codex-cli-only"
            :label="t('admin.accounts.openai.codexCLIOnly')" :hint="t('admin.accounts.openai.codexCLIOnlyDesc')">
            <Toggle :model-value="!!codexCLIOnlyEnabled" :aria-label="t('admin.accounts.openai.codexCLIOnly')" :disabled="!enableCodexCLIOnly" id="bulk-edit-openai-codex-cli-only-toggle" @click="codexCLIOnlyEnabled = !codexCLIOnlyEnabled" />
          </BulkChangeField>
          <BulkChangeField v-if="allOpenAIOAuth" v-model="enableCodexCLIOnlyAppServer" name="openai-codex-app-server"
            :label="t('admin.accounts.openai.codexCLIOnlyAppServer')" :hint="t('admin.accounts.openai.codexCLIOnlyAppServerDesc')">
            <Toggle :model-value="!!codexCLIOnlyAppServerEnabled" :aria-label="t('admin.accounts.openai.codexCLIOnlyAppServer')" :disabled="!enableCodexCLIOnlyAppServer" id="bulk-edit-openai-codex-app-server-toggle" @click="codexCLIOnlyAppServerEnabled = !codexCLIOnlyAppServerEnabled" />
          </BulkChangeField>
          <CodexVideoReadSettings
            v-if="showVideoSettings"
            :api-key="allOpenAIAPIKey" :user-id="authStore.user?.id"
            v-model:mode="videoMode"
            v-model:audio="videoAudio"
            v-model:apply-bridge="applyVideoBridge"
            v-model:apply-audio="applyVideoAudio"
            scope="bulk"
          />
          <BulkChangeField v-if="allOpenAIOAuth" v-model="enableCodexFingerprintMode" name="openai-codex-fingerprint-mode"
            :label="t('admin.accounts.openai.codexFingerprintMode')" :hint="t('admin.accounts.openai.codexFingerprintModeDesc')">
            <select v-model="codexFingerprintMode" class="input" data-testid="bulk-codex-fingerprint-mode-select"
              aria-labelledby="bulk-edit-openai-codex-fingerprint-mode-label">
              <option v-for="mode in fingerprintModes" :key="mode" :value="mode">{{ t(fingerprintLabels[mode]) }}</option>
            </select>
          </BulkChangeField>
          <BulkChangeField v-if="allOpenAIOAuthOnly && globalBpsEnabled" v-model="enableExcelBPS" name="excel-bps" body-suffix
            :label="t('admin.accounts.openai.excelBPS')" :hint="t('admin.accounts.openai.excelBPSDesc')">
            <ExcelBPSModeSwitches :enabled="excelBPSEnabled" :mode="excelBPSMode"
              :loading="bpsDefaults.loading.value" :failed="bpsDefaults.failed.value" :applied="bpsDefaults.applied.value"
              :available="!authStore.isObserver" prefix="bulk-excel-bps" @toggle="bpsDefaults.toggle" />
            <div v-if="excelBPSEnabled" class="mt-3 space-y-3">
              <label class="flex items-center gap-2 text-sm">
                <input v-model="excelBPSAllModels" type="checkbox" data-testid="bulk-excel-bps-all-models" />
                <span>{{ t('admin.accounts.openai.excelBPSAllModels') }}</span>
              </label>
              <div v-if="!excelBPSAllModels" data-testid="bulk-excel-bps-model-selection">
                <label class="input-label">{{ t('admin.accounts.openai.excelBPSModels') }}</label>
                <ModelWhitelistSelector v-model="excelBPSModels" platform="openai" />
                <button type="button" class="btn btn-secondary" data-testid="bulk-excel-bps-astra-only"
                  @click="excelBPSModels = ['gpt-6-astra']">{{ t('admin.accounts.openai.excelBPSAstraOnly') }}</button>
                <p class="input-hint">{{ t('admin.accounts.openai.excelBPSModelsHint') }}</p>
              </div>
              <p class="text-xs text-[var(--ritel-gold-deep)]">{{ t('admin.accounts.openai.excelBPSNotice') }}</p>
              <ExcelBPSSearchOptions v-model:enabled="excelBPSWebSearch" v-model:automatic="excelBPSWebSearchAuto" />
              <div class="mt-3">
                <label class="flex items-center gap-2">
                  <input v-model="excelBPSOmitUnsupportedTools" type="checkbox"
                    data-testid="bulk-excel-bps-omit-unsupported-tools" />
                  <span class="text-sm">{{ t('admin.accounts.openai.excelBPSOmitUnsupportedTools') }}</span>
                </label>
                <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSOmitUnsupportedToolsDesc') }}</p>
              </div>
              <div class="mt-3">
                <label class="flex items-center gap-2">
                  <input v-model="excelBPSIgnoreEncryptedContent" type="checkbox"
                    data-testid="bulk-excel-bps-ignore-encrypted-content" />
                  <span class="text-sm">{{ t('admin.accounts.openai.excelBPSIgnoreEncryptedContent') }}</span>
                </label>
                <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSIgnoreEncryptedContentDesc') }}</p>
              </div>
              <div class="mt-3">
                <label class="flex items-center gap-2">
                  <input v-model="excelBPSAutoDisableOn403" type="checkbox"
                    data-testid="bulk-excel-bps-auto-disable-on-403" />
                  <span class="text-sm">{{ t('admin.accounts.openai.excelBPSAutoDisableOn403') }}</span>
                </label>
                <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSAutoDisableOn403Desc') }}</p>
              </div>
              <div class="mt-3">
                <label class="flex items-center gap-2">
                  <input v-model="excelBPSAutoRecoverOn403" type="checkbox" :disabled="!excelBPSAutoDisableOn403"
                    data-testid="bulk-excel-bps-auto-recover-on-403" />
                  <span class="text-sm">{{ t('admin.accounts.openai.excelBPSAutoRecoverOn403') }}</span>
                </label>
                <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSAutoRecoverOn403Desc') }}</p>
                <div v-if="excelBPSAutoRecoverOn403 && excelBPSAutoDisableOn403" class="mt-2">
                  <label class="block space-y-1">
                    <span class="text-sm">{{ t('admin.accounts.openai.excelBPS403RecoveryInterval') }}</span>
                    <input v-model.number="excelBPSRecoveryIntervalMinutes" type="number" min="1" :max="MAX_BPS_RECOVERY_INTERVAL_MINUTES" step="1" required
                      data-testid="bulk-excel-bps-recovery-interval" class="input w-40" />
                  </label>
                  <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPS403RecoveryIntervalHint') }}</p>
                </div>
              </div>
              <div class="mt-3">
                <label class="flex items-center gap-2">
                  <input v-model="excelBPSAutoMoveOn403" type="checkbox"
                    data-testid="bulk-excel-bps-auto-move-on-403" />
                  <span class="text-sm">{{ t('admin.accounts.openai.excelBPSAutoMoveOn403') }}</span>
                </label>
                <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSAutoMoveOn403Desc') }}</p>
                <div v-if="excelBPSAutoMoveOn403" class="mt-2">
                  <label :id="'bulk-edit-excel-target-group'" class="input-label">{{ t('admin.accounts.openai.excelBPS403TargetGroup') }}</label>
                  <Select :aria-labelledby="'bulk-edit-excel-target-group'" v-model="excelBPS403TargetGroupID" :options="excelBPS403GroupOptions"
                    :aria-label="t('admin.accounts.openai.excelBPS403TargetGroup')"
                    data-testid="bulk-excel-bps-403-target-group" />
                </div>
              </div>
              <div class="mt-3">
                <label class="flex items-center gap-2">
                  <input v-model="excelBPSMihomo" type="checkbox" data-testid="excel-bps-mihomo" />
                  <span class="text-sm">{{ t('admin.accounts.openai.excelBPSMihomo') }}</span>
                </label>
                <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSMihomoDesc') }}</p>
                <div v-if="excelBPSMihomo" class="mt-2 flex flex-wrap items-center gap-4" role="radiogroup"
                  :aria-label="t('admin.accounts.openai.excelBPSProxySource')">
                  <span class="text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSProxySource') }}</span>
                  <label class="flex items-center gap-1.5 text-sm">
                    <input v-model="excelBPSProxySource" type="radio" value="mihomo"
                      data-testid="bulk-excel-bps-proxy-source-mihomo"
                      class="" />
                    {{ t('admin.accounts.openai.excelBPSProxySourceMihomo') }}
                  </label>
                  <label class="flex items-center gap-1.5 text-sm">
                    <input v-model="excelBPSProxySource" type="radio" value="ip_pool"
                      data-testid="bulk-excel-bps-proxy-source-ip-pool"
                      class="" />
                    {{ t('admin.accounts.openai.excelBPSProxySourceIPPool') }}
                  </label>
                </div>
                <p v-if="excelBPSMihomo && excelBPSProxySource === 'ip_pool'"
                  class="mt-1 text-xs text-ink-muted">
                  {{ t('admin.accounts.openai.excelBPSProxySourceIPPoolDesc') }}
                </p>
              </div>
              <div>
                <label class="flex items-center gap-2">
                  <input v-model="excelBPSCacheCreationAsInput" type="checkbox"
                    data-testid="bulk-excel-bps-cache-creation-as-input" />
                  <span class="text-sm">{{ t('admin.accounts.openai.excelBPSCacheCreationAsInput') }}</span>
                </label>
                <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSCacheCreationAsInputDesc') }}</p>
              </div>
            </div>
          </BulkChangeField>
        </AccountFormSection>
      </AccountFormLayout>
    </form>

    <template #footer>
      <div class="flex flex-wrap justify-end gap-3">
        <button type="button" class="btn btn-secondary" @click="handleClose">
          {{ t('common.cancel') }}
        </button>
        <button
          type="submit"
          form="bulk-edit-account-form"
          :disabled="formBusy || showMixedChannelWarning || showModelClearConfirm || bpsDefaults.loading.value"
          class="btn btn-primary"
        >
          <svg
            v-if="submitting"
            class="-ml-1 mr-2 h-4 w-4 animate-spin"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              class="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              stroke-width="4"
            />
            <path
              class="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
          {{
            submitting ? t('admin.accounts.bulkEdit.updating') : t('admin.accounts.bulkEdit.submit')
          }}
        </button>
      </div>
    </template>
  </BaseDialog>

  <Teleport :to="batchStatusTarget || 'body'" :disabled="!batchStatusTarget">
    <BatchUpstreamWhitelistStatus v-if="!show && syncAdminId != null && syncBatchRows.length"
      :rows="syncBatchRows" :busy="syncBusy" :disabled="submitting || checkingSubmit"
      @stop="stopSync" @retry="retryWhitelistBatch" />
  </Teleport>

  <ConfirmDialog
    :show="showMixedChannelWarning"
    :busy="mixedAction.busy.value"
    :title="t('admin.accounts.mixedChannelWarningTitle')"
    :message="mixedChannelWarningMessage"
    :confirm-text="t('common.confirm')"
    :cancel-text="t('common.cancel')"
    :danger="true"
    @confirm="handleMixedChannelConfirm"
    @cancel="handleMixedChannelCancel"
  />
  <ConfirmDialog
    :show="showModelClearConfirm"
    :title="t('admin.accounts.batchUpstream.clearTitle', { count: modelClearTargetCount })"
    :message="t('admin.accounts.batchUpstream.clearMessage', { count: modelClearTargetCount })"
    :confirm-text="t('admin.accounts.batchUpstream.clearConfirm')"
    :danger="true"
    @confirm="handleModelClearConfirm"
    @cancel="cancelModelClear"
  />
</template>

<script setup lang="ts">
import { fingerprintLabels, fingerprintModes, readVideoBridge, writeVideoBridge, type CodexFingerprintMode } from './openaiAccountSettings'
import AccountNumberField from './AccountNumberField.vue'
import { bulkAccountNumbers, bulkNumberPatch, hasNumberChanges, validBulkCost } from './bulkAccountNumbers'
import BulkChangeField from './BulkChangeField.vue'
import AccountFormLayout from './AccountFormLayout.vue'
import AccountFormSection from './AccountFormSection.vue'
import OpenAIEndpointCapabilities from './OpenAIEndpointCapabilities.vue'
import OpenAIAzureResponseHeaders from './OpenAIAzureResponseHeaders.vue'
import OpenAIProtocolMode from './OpenAIProtocolMode.vue'
import {
  applyOpenAIEndpointCapabilities, applyWSMode, normalizeCompactMode, readOpenAIProtocol, responsesOverride
} from './openaiProtocolFields'
import ModelRestrictionFields from './ModelRestrictionFields.vue'
import ModelMappingEditor from './ModelMappingEditor.vue'
import { useAccountModels, usesLegacyAllowedModels } from './useAccountModels'
import CustomErrorCodesField from './CustomErrorCodesField.vue'
import { applyCustomErrorCodes } from './accountRetry'
import Toggle from '@/components/common/Toggle.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'

import { useBatchUpstreamWhitelist } from '@/composables/useBatchUpstreamWhitelist'
import BatchUpstreamWhitelist from './BatchUpstreamWhitelist.vue'
import BatchUpstreamWhitelistStatus from './BatchUpstreamWhitelistStatus.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'

import { ref, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ExcelBPSModeSwitches from './ExcelBPSModeSwitches.vue'
import ExcelBPSSearchOptions from './ExcelBPSSearchOptions.vue'
import type { ExcelBPSMode } from '@/utils/excelBPSDefaults'
import { useExcelBPSDefaults } from '@/composables/useExcelBPSDefaults'
import { DEFAULT_BPS_RECOVERY_INTERVAL_MINUTES, MAX_BPS_RECOVERY_INTERVAL_MINUTES, isValidBPSRecoveryInterval, bpsRecoveryIntervalOrDefault } from '@/utils/excelBPSRecovery'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { adminAPI } from '@/api/admin'
import { DEFAULT_EXCEL_BPS_MODELS } from '@/constants/account'
import type {
  Proxy as ProxyConfig,
  AdminGroup,
  AccountPlatform,
  AccountType
} from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import AccountUpstreamChannelBinding from './AccountUpstreamChannelBinding.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Select from '@/components/common/Select.vue'
import CodexVideoReadSettings from '@/components/account/CodexVideoReadSettings.vue'
import { videoAudioSetting, type VideoAudioMode } from '@/utils/codexVideoRead'
import ProxySelector from '@/components/common/ProxySelector.vue'
import GroupSelector from '@/components/common/GroupSelector.vue'
import ModelWhitelistSelector from '@/components/account/ModelWhitelistSelector.vue'
import AccountRpmSettings from '@/components/account/AccountRpmSettings.vue'
import { applyAccountRPMSettings } from '@/components/account/accountRpm'
import AccountHeaderFields from './AccountHeaderFields.vue'
import { readHeaders, headerError, writeHeaders } from './accountUpstreamFields'
import { isHeaderOverrideCapable } from './credentialsBuilder'
import GrokBaseUrlPresets from '@/components/account/GrokBaseUrlPresets.vue'
import { OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY } from '@/components/account/openaiServiceTierBilling'
interface Props {
  show: boolean
  batchStatusTarget?: HTMLElement | null
  accountIds: number[]
  filteredPreview?: boolean
  directVideoEligible?: boolean
  selectedPlatforms: AccountPlatform[]
  selectedTypes: AccountType[]
  target?: {
    mode: 'selected' | 'filtered'
    accountIds?: number[]
    filters?: Record<string, unknown>
    previewCount?: number
    selectedPlatforms?: AccountPlatform[]
    selectedTypes?: AccountType[]
  }
  proxies: ProxyConfig[]
  groups: AdminGroup[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  close: []
  updated: []
  whitelistsSaved: []
}>()

const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const globalBpsEnabled = computed(() => appStore.cachedPublicSettings?.excel_bps_enabled !== false)

// Platform awareness
const targetMode = computed(() => props.target?.mode ?? 'selected')
const targetAccountIds = computed(() => props.target?.mode === 'selected'
  ? props.target.accountIds ?? props.accountIds
  : props.accountIds)
const syncAdminId = computed(() => authStore.isAdmin ? authStore.user?.id ?? null : null)
const syncDialogOpen = computed(() => props.show && targetMode.value === 'selected' && !props.filteredPreview)
const { rows: syncRows, batchRows: syncBatchRows, busy: syncBusy, canStart: syncCanStart, run: runSync, stop: stopSync, retryBatch } = useBatchUpstreamWhitelist(
  () => syncAdminId.value,
  () => syncDialogOpen.value,
  () => props.target ? props.target.accountIds ?? [] : props.accountIds,
  (result, changed) => {
    const message = t('admin.accounts.batchUpstream.summary', result)
    if (result.failed || result.stopped) appStore.showWarning(message)
    else appStore.showSuccess(message)
    if (changed) emit('whitelistsSaved')
  }
)
function startWhitelistSync(retry: boolean) {
  if (formBusy.value || showMixedChannelWarning.value || showModelClearConfirm.value || !syncDialogOpen.value || syncAdminId.value == null) return
  // A subsequent form submit must not overwrite individual results with the shared draft.
  enableModelRestriction.value = false
  void runSync(retry)
}
function retryWhitelistBatch() {
  if (submitting.value || checkingSubmit.value || props.show || syncAdminId.value == null) return
  void retryBatch()
}
const targetPreviewCount = computed(() => props.target?.previewCount ?? props.accountIds.length)
const targetSelectedPlatforms = computed(() => props.target?.selectedPlatforms ?? props.selectedPlatforms)
const targetSelectedTypes = computed(() => props.target?.selectedTypes ?? props.selectedTypes)
// Grok 快捷端点仅在所选账号全部为 grok 平台时展示（其他平台不显示）
const allTargetsGrok = computed(
  () =>
    targetSelectedPlatforms.value.length > 0 &&
    targetSelectedPlatforms.value.every((p) => p === 'grok')
)
const isMixedPlatform = computed(() => targetSelectedPlatforms.value.length > 1)

function onlyOpenAITypes(...types: AccountType[]) {
  return computed(() => targetSelectedPlatforms.value.length === 1 && targetSelectedPlatforms.value[0] === 'openai' &&
    targetSelectedTypes.value.length > 0 && targetSelectedTypes.value.every(type => types.includes(type)))
}
const allOpenAIPassthroughCapable = onlyOpenAITypes('oauth', 'setup-token', 'apikey')
const allOpenAIOAuth = onlyOpenAITypes('oauth', 'setup-token')
const allOpenAIOAuthOnly = onlyOpenAITypes('oauth')
const allOpenAIAPIKey = onlyOpenAITypes('apikey')

// 上游倍率自动探测已放宽到全部 API-key 平台：只要求所选类型全为 apikey，
// 平台不限（sub2api 上游即可应答 /v1/sub2api/billing）。
const allBillingProbeCapable = computed(() => {
  return (
    targetSelectedTypes.value.length > 0 &&
    targetSelectedTypes.value.every(t => t === 'apikey')
  )
})

// 是否全部为支持请求头覆写的平台/账号类型
// 所选平台 × 所选类型的全组合均需具备覆写资格（实际选中账号是该组合的子集，
// 按交叉积判定偏保守但绝不放行不合资格的账号）
const allHeaderOverrideCapable = computed(() => {
  return (
    targetSelectedPlatforms.value.length > 0 &&
    targetSelectedTypes.value.length > 0 &&
    targetSelectedPlatforms.value.every(p =>
      targetSelectedTypes.value.every(ty => isHeaderOverrideCapable(p, ty))
    )
  )
})

// 是否全部为 Anthropic OAuth/SetupToken（显示完整配额控制）
const allAnthropicOAuthOrSetupToken = computed(() => {
  return (
    targetSelectedPlatforms.value.length === 1 &&
    targetSelectedPlatforms.value[0] === 'anthropic' &&
    targetSelectedTypes.value.every(t => t === 'oauth' || t === 'setup-token')
  )
})

// State - field enable flags
const enableBaseUrl = ref(false)
const enableModelRestriction = ref(false)
const enableOpenAIModelAliases = ref(false)
const openaiModelAliases = ref(true)
const enableCustomErrorCodes = ref(false)
const enableInterceptWarmup = ref(false)
// 身份上报变量仅 api_key 账号可用：所选账号里只要混有其它类型就不开放
const headerOverrideAllowVariables = computed(
  () =>
    targetSelectedTypes.value.length > 0 &&
    targetSelectedTypes.value.every((type) => type === 'apikey')
)
const enableHeaderOverride = ref(false)
const enableProxy = ref(false)
const numbers = ref(bulkAccountNumbers())
const enableStatus = ref(false)
const enableGroups = ref(false)
const enableExcelBPS = ref(false)
const enableOpenAIPassthrough = ref(false)
const enableOpenAIPassthroughModelFilter = ref(false)
const enableOpenAIFlattenNamespaces = ref(false)
const enableOpenAILongContextBilling = ref(false)
const enableOpenAIIgnoreDefaultServiceTierDowngrade = ref(false)
const enableOpenAIEndpointCapabilities = ref(false)
const enableOpenAIAzureHeaders = ref(false)
const enableOpenAIResponsesMode = ref(false)
const enableOpenAIWSMode = ref(false)
const enableOpenAIAPIKeyWSMode = ref(false)
const enableUpstreamBillingAutoProbe = ref(false)
const enableCodexCLIOnly = ref(false)
const enableCodexCLIOnlyAppServer = ref(false)
const enableOpenAICompactMode = ref(false)
const enableOpenAICompactModelMapping = ref(false)
const enableRpmLimit = ref(false)

// State - field values
const submitting = ref(false)
const checkingSubmit = ref(false)
let dialogGeneration = 0
const showMixedChannelWarning = ref(false)
const mixedChannelWarningMessage = ref('')
const pendingUpdatesForConfirm = ref<Record<string, unknown> | null>(null)
const baseUrl = ref('')
const {
  modelRestrictionMode, allowedModels, modelMappings, openAICompactModelMappings,
  buildModelRestrictionMapping, buildOpenAICompactModelMapping
} = useAccountModels('selected')
const selectedErrorCodes = ref<number[]>([])
const interceptWarmupRequests = ref(false)
const headers = ref(readHeaders())
const proxyId = ref<number | null>(null)
const status = ref<'active' | 'inactive'>('active')
const groupIds = ref<number[]>([])
const excelBPSEnabled = ref(false)
const excelBPSMode = ref<ExcelBPSMode>('initial')
const excelBPSAllModels = ref(false)
const excelBPSModels = ref<string[]>([...DEFAULT_EXCEL_BPS_MODELS])
const excelBPSMihomo = ref(false)
const excelBPSProxySource = ref<'mihomo' | 'ip_pool'>('mihomo')
const excelBPSCacheCreationAsInput = ref(false)
const excelBPSAutoDisableOn403 = ref(false)
const excelBPSAutoRecoverOn403 = ref(false)
const excelBPSRecoveryIntervalMinutes = ref<number | string>(DEFAULT_BPS_RECOVERY_INTERVAL_MINUTES)
const excelBPSOmitUnsupportedTools = ref(false)
const excelBPSIgnoreEncryptedContent = ref(false)
const excelBPSWebSearch = ref(false)
const excelBPSWebSearchAuto = ref(false)
const excelBPSAutoMoveOn403 = ref(false)
const excelBPS403TargetGroupID = ref<number | string>('')
const bpsDefaults = useExcelBPSDefaults({
  enabled: excelBPSEnabled,
  mode: excelBPSMode,
  available: () => !authStore.isObserver,
  context: () => JSON.stringify([props.show, props.accountIds, props.selectedPlatforms, props.selectedTypes, authStore.user?.id, authStore.isObserver]),
  fields: {
    all_models: excelBPSAllModels, models: excelBPSModels,
    omit_unsupported_tools: excelBPSOmitUnsupportedTools,
    ignore_encrypted_content: excelBPSIgnoreEncryptedContent,
    web_search: excelBPSWebSearch, web_search_auto: excelBPSWebSearchAuto,
    auto_disable_on_403: excelBPSAutoDisableOn403, auto_recover_on_403: excelBPSAutoRecoverOn403,
    recovery_interval_minutes: excelBPSRecoveryIntervalMinutes,
    auto_move_on_403: excelBPSAutoMoveOn403, target_group_id: excelBPS403TargetGroupID,
    session_proxy: excelBPSMihomo, proxy_source: excelBPSProxySource,
    cache_creation_as_input: excelBPSCacheCreationAsInput
  }
})

const excelBPS403GroupOptions = computed(() => [
  { value: '', label: t('admin.accounts.openai.excelBPS403SelectTarget') },
  { value: 0, label: t('admin.accounts.openai.excelBPS403LeaveAllGroups') },
  ...props.groups
    .filter(group => group.platform === 'openai' || (!authStore.isSimpleMode && group.platform === 'composite'))
    .map(group => ({ value: group.id, label: group.name }))
])
const openaiPassthroughEnabled = ref(false)
const openaiPassthroughModelFilterEnabled = ref(false)
// Codex namespace 工具摊平兼容开关（仅 OAuth），缺省关闭即原样保留
const openaiFlattenNamespacesEnabled = ref(false)
const openAILongContextBillingEnabled = ref(false)
const openAIIgnoreDefaultServiceTierDowngradeEnabled = ref(false)
const openAIProtocol = ref(readOpenAIProtocol())
const upstreamBillingAutoProbeMode = ref<'enabled' | 'disabled'>('enabled')
const codexCLIOnlyEnabled = ref(false)
const codexCLIOnlyAppServerEnabled = ref(false)
const videoMode = ref(readVideoBridge(allOpenAIAPIKey.value))
const videoAudio = ref<VideoAudioMode>('frames')
const applyVideoBridge = ref(false)
const applyVideoAudio = ref(false)
const showVideoSettings = computed(() => allOpenAIAPIKey.value || (allOpenAIOAuthOnly.value && props.directVideoEligible
  && !(enableOpenAIPassthrough.value && openaiPassthroughEnabled.value)
  && !(enableExcelBPS.value && excelBPSEnabled.value)))
watch([allOpenAIAPIKey, () => props.show], ([apiKey]) => {
  applyVideoBridge.value = false
  applyVideoAudio.value = false
  videoMode.value = readVideoBridge(apiKey)
  videoAudio.value = 'frames'
  enableOpenAIAzureHeaders.value = false
  openAIProtocol.value.azureHeaders = false
})

const enableCodexFingerprintMode = ref(false)
const codexFingerprintMode = ref<CodexFingerprintMode>('off')
const rpmLimitEnabled = ref(false)
const bulkBaseRpm = ref<number | null>(null)
const bulkRpmStrategy = ref<'tiered' | 'sticky_exempt'>('tiered')
const bulkRpmStickyBuffer = ref<number | null>(null)
const userMsgQueueMode = ref<string | null>(null)
const umqModeOptions = computed(() => [
  { value: '', label: t('admin.accounts.quotaControl.rpmLimit.umqModeOff') },
  { value: 'throttle', label: t('admin.accounts.quotaControl.rpmLimit.umqModeThrottle') },
  { value: 'serialize', label: t('admin.accounts.quotaControl.rpmLimit.umqModeSerialize') },
])

const statusOptions = computed(() => [
  { value: 'active', label: t('common.active') },
  { value: 'inactive', label: t('common.inactive') }
])
const upstreamBillingAutoProbeOptions = computed(() => [
  { value: 'enabled', label: t('common.enabled') },
  { value: 'disabled', label: t('common.disabled') }
])
const isOpenAIModelRestrictionDisabled = computed(
  () =>
    allOpenAIPassthroughCapable.value &&
    enableOpenAIPassthrough.value &&
    openaiPassthroughEnabled.value &&
    enableOpenAIPassthroughModelFilter.value &&
    !openaiPassthroughModelFilterEnabled.value
)

const responsesUnavailable = computed(() =>
  enableOpenAIEndpointCapabilities.value && !openAIProtocol.value.capabilities.includes('chat_completions')
)

const buildUpdatePayload = (): Record<string, unknown> | null => {
  const updates = bulkNumberPatch(numbers.value)
  const credentials: Record<string, unknown> = {}
  let credentialsChanged = false
  const applyOpenAILongContextBilling =
    enableOpenAILongContextBilling.value && allOpenAIPassthroughCapable.value
  const applyOpenAIIgnoreDefaultServiceTierDowngrade =
    enableOpenAIIgnoreDefaultServiceTierDowngrade.value && allOpenAIAPIKey.value
  const ensureExtra = (): Record<string, unknown> => {
    if (!updates.extra) {
      updates.extra = {}
    }
    return updates.extra as Record<string, unknown>
  }

  if (enableProxy.value) {
    // 后端期望 proxy_id: 0 表示清除代理，而不是 null
    updates.proxy_id = proxyId.value === null ? 0 : proxyId.value
  }

  if (enableStatus.value) {
    updates.status = status.value
  }

  if (enableGroups.value) {
    updates.group_ids = groupIds.value
  }

  if (enableBaseUrl.value) {
    const baseUrlValue = baseUrl.value.trim()
    if (baseUrlValue) {
      credentials.base_url = baseUrlValue
      if (props.selectedPlatforms.length > 0 && props.selectedPlatforms.every((p) => p === 'ollama_cloud')) {
        const anthropicBase = baseUrlValue.replace(/\/v1\/?$/, '') || baseUrlValue
        credentials.api_base_urls = {
          chat_completions: baseUrlValue,
          responses: baseUrlValue,
          anthropic: anthropicBase
        }
      }
      credentialsChanged = true
    }
  }

  if (enableExcelBPS.value && allOpenAIOAuthOnly.value) {
    const extra = ensureExtra()
    extra.openai_excel_bps = excelBPSEnabled.value
    extra.openai_excel_bps_config_mode = excelBPSEnabled.value ? excelBPSMode.value : null
    // null explicitly removes an existing model scope; [] selects no BPS models.
    extra.openai_excel_bps_models = excelBPSEnabled.value && !excelBPSAllModels.value
      ? [...new Set(excelBPSModels.value.map(model => model.trim()).filter(Boolean))]
      : null
    extra.openai_excel_bps_mihomo = excelBPSEnabled.value && excelBPSMihomo.value
    extra.openai_excel_bps_proxy_source = excelBPSEnabled.value && excelBPSMihomo.value
      ? excelBPSProxySource.value
      : 'mihomo'
    extra.openai_excel_bps_cache_creation_as_input =
      excelBPSEnabled.value && excelBPSCacheCreationAsInput.value
    extra.openai_excel_bps_auto_disable_on_403 = excelBPSEnabled.value && excelBPSAutoDisableOn403.value
    extra.openai_excel_bps_auto_recover_on_403 = excelBPSEnabled.value && excelBPSAutoDisableOn403.value && excelBPSAutoRecoverOn403.value
    extra.openai_excel_bps_403_recovery_interval_minutes = bpsRecoveryIntervalOrDefault(excelBPSRecoveryIntervalMinutes.value)
    extra.openai_excel_bps_omit_unsupported_tools = excelBPSEnabled.value && excelBPSOmitUnsupportedTools.value
    extra.openai_excel_bps_ignore_encrypted_content = excelBPSEnabled.value && excelBPSIgnoreEncryptedContent.value
    extra.openai_excel_bps_web_search = excelBPSEnabled.value && excelBPSWebSearch.value
    extra.openai_excel_bps_web_search_auto = excelBPSEnabled.value && excelBPSWebSearch.value && excelBPSWebSearchAuto.value
    extra.openai_excel_bps_auto_move_on_403 = excelBPSEnabled.value && excelBPSAutoMoveOn403.value
    extra.openai_excel_bps_403_target_group_id = excelBPSEnabled.value && excelBPSAutoMoveOn403.value
      ? Number(excelBPS403TargetGroupID.value)
      : null
  }

  if (enableOpenAIPassthrough.value) {
    const extra = ensureExtra()
    extra.openai_passthrough = openaiPassthroughEnabled.value
    if (!openaiPassthroughEnabled.value) {
      extra.openai_oauth_passthrough = false
    }
  }

  // extra 按键合并；未勾选修改时省略该键，保留各账号原有的筛选设置。
  if (enableOpenAIPassthroughModelFilter.value && allOpenAIPassthroughCapable.value) {
    ensureExtra().openai_passthrough_model_filter = openaiPassthroughModelFilterEnabled.value
  }

  // 同时校验可见性：勾选后又改了目标筛选条件时，不应把该键写到非 OAuth 账号上
  if (enableOpenAIFlattenNamespaces.value && allOpenAIOAuthOnly.value) {
    const extra = ensureExtra()
    extra.openai_responses_flatten_namespaces = openaiFlattenNamespacesEnabled.value
  }

  if (applyOpenAILongContextBilling) {
    const extra = ensureExtra()
    extra.openai_long_context_billing_enabled = openAILongContextBillingEnabled.value
  }

  if (applyOpenAIIgnoreDefaultServiceTierDowngrade) {
    const extra = ensureExtra()
    extra[OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY] =
      openAIIgnoreDefaultServiceTierDowngradeEnabled.value
  }

  if (allOpenAIAPIKey.value) {
    const { capabilities, responses } = openAIProtocol.value
    if (enableOpenAIAzureHeaders.value) ensureExtra().openai_azure_response_headers = openAIProtocol.value.azureHeaders
    if (enableOpenAIEndpointCapabilities.value) {
      applyOpenAIEndpointCapabilities(credentials, capabilities, 'merge')
      credentialsChanged = true
    }
    if (enableOpenAIResponsesMode.value || responsesUnavailable.value) {
      ensureExtra().openai_responses_mode = responsesOverride(
        responses, enableOpenAIEndpointCapabilities.value ? capabilities : undefined
      )
    }
  }

  if (enableModelRestriction.value && !isOpenAIModelRestrictionDisabled.value) {
    // An empty object explicitly clears restrictions, subject to the existing confirmation.
    credentials.model_mapping = buildModelRestrictionMapping() ?? {}
    credentialsChanged = true
    if (targetSelectedPlatforms.value.some(usesLegacyAllowedModels)) {
      ensureExtra().allowed_models = null
    }
  }

  if (enableOpenAIModelAliases.value && allOpenAIOAuthOnly.value) {
    credentials.model_mapping_mode = openaiModelAliases.value ? 'aliases' : 'whitelist'
    credentialsChanged = true
  }

  if (enableCustomErrorCodes.value) {
    applyCustomErrorCodes(credentials, true, selectedErrorCodes.value)
    credentialsChanged = true
  }

  if (enableInterceptWarmup.value) {
    credentials.intercept_warmup_requests = interceptWarmupRequests.value
    credentialsChanged = true
  }

  if (enableHeaderOverride.value) {
    writeHeaders(credentials, headers.value, 'bulk')
    credentialsChanged = true
  }

  if (enableOpenAIWSMode.value && allOpenAIOAuth.value) {
    applyWSMode(ensureExtra(), 'oauth', openAIProtocol.value.ws.oauth)
  }
  if (enableOpenAIAPIKeyWSMode.value && allOpenAIAPIKey.value) {
    applyWSMode(ensureExtra(), 'apikey', openAIProtocol.value.ws.apikey)
  }

  if (enableUpstreamBillingAutoProbe.value) {
    updates.upstream_billing_probe_enabled = upstreamBillingAutoProbeMode.value === 'enabled'
  }

  if (enableCodexCLIOnly.value) {
    const extra = ensureExtra()
    extra.codex_cli_only = codexCLIOnlyEnabled.value
  }

  // 子开关从属于 codex_cli_only：仅当同一次批量编辑也把父开关设为开启时才写入，
  // 与 Create/Edit 语义对齐，避免在父开关关闭的账号上写入无意义的孤立字段。
  if (
    enableCodexCLIOnlyAppServer.value &&
    enableCodexCLIOnly.value &&
    codexCLIOnlyEnabled.value
  ) {
    const extra = ensureExtra()
    extra.codex_cli_only_allow_app_server = codexCLIOnlyAppServerEnabled.value
  }

  if (showVideoSettings.value) {
    if (applyVideoBridge.value) writeVideoBridge(ensureExtra(), videoMode.value, allOpenAIAPIKey.value, true)
    if (applyVideoAudio.value && !allOpenAIAPIKey.value) ensureExtra().codex_video_read_audio = videoAudioSetting(videoAudio.value)
  }

  if (enableCodexFingerprintMode.value) {
    const extra = ensureExtra()
    // off 必须显式落键，不能靠删本地键表达。批量更新走 JSONB 顶层合并
    // （extra = COALESCE(extra,'{}') || payload），删掉 payload 里的键只表示
    // "本次不更新该键"，清不掉账号上已有的 device/session/full；而且只删不写会让
    // 整个 payload 退化成 {extra:{}}，被后端 len(req.Extra) > 0 判为空更新直接 400
    // "No updates provided"（#6327）。
    //
    // Create/Edit 那两个表单可以删键，是因为它们提交完整 extra 对象、后端整体
    // SetExtra 覆盖；批量接口只合并增量键，两种持久化语义不能共用同一套写法。
    //
    // 显式 off 与不设置在读取侧完全等价：codexFingerprintModeFromExtra 对空值/
    // 非法值走 default 回落 off，对 "off" 命中同一分支，所以 #5610 定下的
    // "不显式 opt-in 就保持旧客户端身份" 不受影响；ShouldEnsureCodexFingerprintSeed-
    // ForExtraUpdates 同样只在 device/session/full 时要种子，off 不会触发。
    //
    // 与本函数里其它"关闭/清除"字段的写法一致：codex_cli_only 直接落 false，
    // load_factor 落 0，proxy_id 落 0 —— 批量路径一律用显式哨兵值，不用省略。
    extra.codex_fingerprint_mode = codexFingerprintMode.value
  }

  if (enableOpenAICompactMode.value && allOpenAIPassthroughCapable.value) {
    ensureExtra().openai_compact_mode = normalizeCompactMode(openAIProtocol.value.compact)
  }

  if (enableOpenAICompactModelMapping.value) {
    credentials.compact_model_mapping = buildOpenAICompactModelMapping() ?? {}
    credentialsChanged = true
  }

  // RPM limit settings (写入 extra 字段)
  if (enableRpmLimit.value && (allAnthropicOAuthOrSetupToken.value || allOpenAIOAuthOnly.value)) {
    const extra = ensureExtra()
    applyAccountRPMSettings(extra, {
      enabled: rpmLimitEnabled.value && bulkBaseRpm.value != null && bulkBaseRpm.value > 0,
      baseRpm: bulkBaseRpm.value,
      strict: allOpenAIOAuthOnly.value,
      strategy: bulkRpmStrategy.value,
      stickyBuffer: bulkRpmStickyBuffer.value
    }, 'merge')
    updates.extra = extra
  }

  // UMQ mode（独立于 RPM 保存）
  if (userMsgQueueMode.value !== null) {
    const umqExtra = ensureExtra()
    umqExtra.user_msg_queue_mode = userMsgQueueMode.value  // '' = 清除账号级覆盖
    umqExtra.user_msg_queue_enabled = false  // 清理旧字段（JSONB merge）
  }

  if (credentialsChanged) {
    updates.credentials = credentials
  }

  return Object.keys(updates).length > 0 ? updates : null
}

const mixedContext = () => [props.show, props.accountIds, props.target, syncAdminId.value]
const mixedAction = useConfirmedAction(() => ({ active: props.show, identity: mixedContext() }))
const formBusy = computed(() => submitting.value || checkingSubmit.value || syncBusy.value || mixedAction.busy.value)
const showModelClearConfirm = ref(false)
const pendingModelClearContext = ref<string | null>(null)
const modelClearTargetCount = ref(0)
let confirmedModelClearContext: string | null = null
const modelClearContext = (built: Record<string, unknown>) => JSON.stringify({
  generation: dialogGeneration,
  admin: syncAdminId.value,
  target: targetMode.value === 'filtered' ? props.target : [...targetAccountIds.value],
  built
})
const clearsModelMapping = (built: Record<string, unknown>) => {
  const credentials = built.credentials as Record<string, unknown> | undefined
  const mapping = credentials?.model_mapping
  return mapping != null && typeof mapping === 'object' && Object.keys(mapping).length === 0
}
const cancelModelClear = () => {
  showModelClearConfirm.value = false
  pendingModelClearContext.value = null
  confirmedModelClearContext = null
}
const handleModelClearConfirm = () => {
  const context = pendingModelClearContext.value
  cancelModelClear()
  if (context && props.show) void handleSubmit(context)
}

// 是否需要预检查：改了分组 + 全是单一的 antigravity 或 anthropic 平台
// 多平台混合的情况由 submitBulkUpdate 的 409 catch 兜底
const canPreCheck = () =>
  enableGroups.value &&
  groupIds.value.length > 0 &&
  targetSelectedPlatforms.value.length === 1 &&
  (targetSelectedPlatforms.value[0] === 'antigravity' || targetSelectedPlatforms.value[0] === 'anthropic')

const handleClose = () => {
  dialogGeneration++
  cancelModelClear()
  showMixedChannelWarning.value = false
  mixedChannelWarningMessage.value = ''
  pendingUpdatesForConfirm.value = null
  emit('close')
}

// 预检查：提交前调接口检测，有风险就弹窗阻止，返回 false 表示需要用户确认
const preCheckMixedChannelRisk = async (built: Record<string, unknown>): Promise<boolean> => {
  if (!canPreCheck()) return true
  const generation = dialogGeneration

  try {
    const result = await adminAPI.accounts.checkMixedChannelRisk({
      platform: targetSelectedPlatforms.value[0],
      group_ids: groupIds.value
    })
    if (generation !== dialogGeneration || !props.show) return false
    if (!result.has_risk) return true

    pendingUpdatesForConfirm.value = built
    mixedChannelWarningMessage.value = result.message || t('admin.accounts.bulkEdit.failed')
    showMixedChannelWarning.value = true
    return false
  } catch (error: any) {
    if (generation !== dialogGeneration || !props.show) return false
    appStore.showError(error.message || t('admin.accounts.bulkEdit.failed'))
    return false
  }
}

const handleSubmit = async (approvedClearContext?: string) => {
  if (!props.show || formBusy.value || showMixedChannelWarning.value || showModelClearConfirm.value || bpsDefaults.loading.value) return
  if (targetMode.value === 'selected' && targetAccountIds.value.length === 0) {
    appStore.showError(t('admin.accounts.bulkEdit.noSelection'))
    return
  }

  const hasAnyFieldEnabled =
    enableBaseUrl.value ||
    (enableExcelBPS.value && allOpenAIOAuthOnly.value) ||
    enableOpenAIPassthrough.value ||
    (enableOpenAIPassthroughModelFilter.value && allOpenAIPassthroughCapable.value) ||
    enableOpenAIFlattenNamespaces.value ||
    (enableOpenAILongContextBilling.value && allOpenAIPassthroughCapable.value) ||
    (enableOpenAIIgnoreDefaultServiceTierDowngrade.value && allOpenAIAPIKey.value) ||
    (enableOpenAIEndpointCapabilities.value && allOpenAIAPIKey.value) ||
    (enableOpenAIAzureHeaders.value && allOpenAIAPIKey.value) ||
    (enableOpenAIResponsesMode.value && allOpenAIAPIKey.value) ||
    enableModelRestriction.value ||
    (enableOpenAIModelAliases.value && allOpenAIOAuthOnly.value) ||
    enableCustomErrorCodes.value ||
    enableInterceptWarmup.value ||
    enableHeaderOverride.value ||
    enableProxy.value ||
    hasNumberChanges(numbers.value) ||
    enableStatus.value ||
    enableGroups.value ||
    (enableOpenAIWSMode.value && allOpenAIOAuth.value) ||
    (enableOpenAIAPIKeyWSMode.value && allOpenAIAPIKey.value) ||
    enableUpstreamBillingAutoProbe.value ||
    enableCodexCLIOnly.value ||
    enableCodexCLIOnlyAppServer.value ||
    (showVideoSettings.value && (applyVideoBridge.value || applyVideoAudio.value)) ||
    enableCodexFingerprintMode.value ||
    (enableOpenAICompactMode.value && allOpenAIPassthroughCapable.value) ||
    enableOpenAICompactModelMapping.value ||
    enableRpmLimit.value ||
    userMsgQueueMode.value !== null

  if (!hasAnyFieldEnabled) {
    appStore.showError(t('admin.accounts.bulkEdit.noFieldsSelected'))
    return
  }

  if (enableExcelBPS.value && allOpenAIOAuthOnly.value && excelBPSEnabled.value && excelBPSAutoDisableOn403.value && excelBPSAutoRecoverOn403.value && !isValidBPSRecoveryInterval(excelBPSRecoveryIntervalMinutes.value)) {
    appStore.showError(t('admin.accounts.openai.excelBPS403RecoveryIntervalInvalid'))
    return
  }
  if (enableExcelBPS.value && allOpenAIOAuthOnly.value && excelBPSEnabled.value && excelBPSAutoMoveOn403.value) {
    const target = Number(excelBPS403TargetGroupID.value)
    if (excelBPS403TargetGroupID.value === '' || !Number.isSafeInteger(target) || target < 0 ||
      !excelBPS403GroupOptions.value.some(option => option.value === target)) {
      appStore.showError(t('admin.accounts.openai.excelBPS403SelectTarget'))
      return
    }
  }

  // base_url 现在也会作用于 Grok OAuth 订阅账号的转发端点；坏值会让请求期
  // 校验失败、账号请求全挂，因此保存前强制格式校验（与单账号编辑一致）。
  if (enableBaseUrl.value) {
    const trimmedBaseUrl = baseUrl.value.trim()
    if (trimmedBaseUrl && !/^https?:\/\//i.test(trimmedBaseUrl)) {
      appStore.showError(t('admin.accounts.grokCustomBaseUrl.invalid'))
      return
    }
  }

  if (enableHeaderOverride.value) {
    const error = headerError(headers.value, headerOverrideAllowVariables.value, true)
    if (error) {
      appStore.showError(t(error))
      return
    }
  }

  if (!validBulkCost(numbers.value)) {
    appStore.showError(t('admin.accounts.costMultiplierInvalid'))
    return
  }

  const built = buildUpdatePayload()
  if (!built) {
    appStore.showError(t('admin.accounts.bulkEdit.noFieldsSelected'))
    return
  }

  if (clearsModelMapping(built)) {
    const context = modelClearContext(built)
    if (approvedClearContext !== context) {
      pendingModelClearContext.value = context
      modelClearTargetCount.value = targetMode.value === 'filtered' ? targetPreviewCount.value : targetAccountIds.value.length
      showModelClearConfirm.value = true
      return
    }
    confirmedModelClearContext = context
  } else {
    confirmedModelClearContext = null
  }

  checkingSubmit.value = true
  const generation = dialogGeneration
  try {
    const canContinue = await preCheckMixedChannelRisk(built)
    if (!canContinue || !props.show || generation !== dialogGeneration) return
    await submitBulkUpdate(built)
  } finally {
    checkingSubmit.value = false
  }
}

const submitBulkUpdate = async (baseUpdates: Record<string, unknown>, confirmed?: () => boolean) => {
  if (clearsModelMapping(baseUpdates) && confirmedModelClearContext !== modelClearContext(baseUpdates)) return
  const generation = dialogGeneration
  const isCurrent = () => props.show && generation === dialogGeneration && (!confirmed || confirmed())
  const updates = confirmed
    ? { ...baseUpdates, confirm_mixed_channel_risk: true }
    : baseUpdates

  submitting.value = true

  try {
    const res = targetMode.value === 'filtered' && props.target?.filters
      ? await adminAPI.accounts.bulkUpdate({
        filters: props.target.filters,
        ...updates
      })
      : await adminAPI.accounts.bulkUpdate([...targetAccountIds.value], updates)
    if (!isCurrent()) return
    const success = res.success || 0
    const failed = res.failed || 0
    const inherited = res.long_context_inherited_count || 0

    if (success > 0 && failed === 0) {
      if (inherited > 0) {
        appStore.showSuccess(t('admin.accounts.bulkEdit.successWithInherited', {
          count: success,
          inherited
        }))
      } else {
        appStore.showSuccess(t('admin.accounts.bulkEdit.success', { count: success }))
      }
    } else if (success > 0) {
      const key = inherited > 0
        ? 'admin.accounts.bulkEdit.partialSuccessWithInherited'
        : 'admin.accounts.bulkEdit.partialSuccess'
      appStore.showError(t(key, { success, failed, inherited }))
    } else {
      appStore.showError(t('admin.accounts.bulkEdit.failed'))
    }

    if (success > 0) {
      pendingUpdatesForConfirm.value = null
      emit('updated')
      handleClose()
    }
  } catch (error: any) {
    if (!isCurrent()) return
    // 兜底：多平台混合场景下，预检查跳过，由后端 409 触发确认框
    if (error.status === 409 && error.error === 'mixed_channel_warning') {
      pendingUpdatesForConfirm.value = baseUpdates
      mixedChannelWarningMessage.value = error.message
      showMixedChannelWarning.value = true
    } else if (error.reason === 'UPSTREAM_BILLING_RATE_SYNC_BULK_CONFLICT') {
      appStore.showError(t('admin.accounts.bulkEdit.rateSyncConflict', {
        count: error.metadata?.count ?? 1
      }))
    } else if (error.reason === 'OPENAI_LONG_CONTEXT_PARENT_REQUIRED') {
      appStore.showError(t('admin.accounts.bulkEdit.longContextParentRequired'))
    } else {
      appStore.showError(error.message || t('admin.accounts.bulkEdit.failed'))
      console.error('Error bulk updating accounts:', error)
    }
  } finally {
    submitting.value = false
  }
}

const handleMixedChannelConfirm = async () => {
  const updates = pendingUpdatesForConfirm.value
  if (formBusy.value || !props.show || !showMixedChannelWarning.value || !updates) return
  await mixedAction.run(async (isCurrent) => {
    handleMixedChannelCancel()
    await submitBulkUpdate(updates, isCurrent)
  })
}

const handleMixedChannelCancel = () => {
  showMixedChannelWarning.value = false
  pendingUpdatesForConfirm.value = null
}

// Reset form when modal closes
watch(mixedContext, () => {
  dialogGeneration++
  handleMixedChannelCancel()
}, { deep: true, flush: 'sync' })

watch([syncAdminId, () => props.show], cancelModelClear, { flush: 'sync' })

watch(
  () => props.show,
  (newShow) => {
    if (!newShow) {
      // Reset all enable flags
      enableBaseUrl.value = false
      enableModelRestriction.value = false
      enableOpenAIModelAliases.value = false
      openaiModelAliases.value = true
      enableCustomErrorCodes.value = false
      enableInterceptWarmup.value = false
      enableHeaderOverride.value = false
      enableProxy.value = false
      numbers.value = bulkAccountNumbers()
      enableStatus.value = false
      enableGroups.value = false
      enableExcelBPS.value = false
      enableOpenAIPassthrough.value = false
      enableOpenAIPassthroughModelFilter.value = false
      enableOpenAIFlattenNamespaces.value = false
      enableOpenAILongContextBilling.value = false
      enableOpenAIIgnoreDefaultServiceTierDowngrade.value = false
      enableOpenAIEndpointCapabilities.value = false
      enableOpenAIResponsesMode.value = false
      enableOpenAIWSMode.value = false
      enableOpenAIAPIKeyWSMode.value = false
      enableUpstreamBillingAutoProbe.value = false
      enableCodexCLIOnly.value = false
      enableCodexCLIOnlyAppServer.value = false
      enableCodexFingerprintMode.value = false
      codexFingerprintMode.value = 'off'
      enableOpenAICompactMode.value = false
      enableOpenAICompactModelMapping.value = false
      enableRpmLimit.value = false

      // Reset all values
      baseUrl.value = ''
      excelBPSEnabled.value = false
      excelBPSMode.value = 'initial'
      excelBPSAllModels.value = false
      excelBPSModels.value = [...DEFAULT_EXCEL_BPS_MODELS]
      excelBPSMihomo.value = false
      excelBPSProxySource.value = 'mihomo'
      excelBPSCacheCreationAsInput.value = false
      excelBPSAutoDisableOn403.value = false
      excelBPSAutoRecoverOn403.value = false
      excelBPSRecoveryIntervalMinutes.value = DEFAULT_BPS_RECOVERY_INTERVAL_MINUTES
      excelBPSOmitUnsupportedTools.value = false
      excelBPSIgnoreEncryptedContent.value = false
  excelBPSWebSearch.value = false
  excelBPSWebSearchAuto.value = false
      excelBPSAutoMoveOn403.value = false
      excelBPS403TargetGroupID.value = ''
      openaiPassthroughEnabled.value = false
      openaiPassthroughModelFilterEnabled.value = false
      openaiFlattenNamespacesEnabled.value = false
      openAILongContextBillingEnabled.value = false
      openAIIgnoreDefaultServiceTierDowngradeEnabled.value = false
      openAIProtocol.value = readOpenAIProtocol()
      modelRestrictionMode.value = 'whitelist'
      allowedModels.value = []
      modelMappings.value = []
      selectedErrorCodes.value = []
      interceptWarmupRequests.value = false
      headers.value = readHeaders()
      proxyId.value = null
      status.value = 'active'
      groupIds.value = []
      upstreamBillingAutoProbeMode.value = 'enabled'
      codexCLIOnlyEnabled.value = false
      codexCLIOnlyAppServerEnabled.value = false
      openAICompactModelMappings.value = []
      rpmLimitEnabled.value = false
      bulkBaseRpm.value = null
      bulkRpmStrategy.value = 'tiered'
      bulkRpmStickyBuffer.value = null
      userMsgQueueMode.value = null

      // Reset mixed channel warning state
      showMixedChannelWarning.value = false
      mixedChannelWarningMessage.value = ''
      pendingUpdatesForConfirm.value = null
    }
  }
)

// Register after the parent state exists; hidden/replaced callers cancel pending decisions.
</script>
