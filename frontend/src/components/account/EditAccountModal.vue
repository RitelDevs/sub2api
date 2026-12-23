<template>
  <BaseDialog
    :show="show"
    :title="t('admin.accounts.editAccount')"
    width="wide"
    @close="handleClose"
  >
    <form
      v-if="editingAccount"
      id="edit-account-form"
      @submit.prevent="handleSubmit"
      class="space-y-5"
    >
    <AccountFormLayout>
      <AccountFormSection name="basic">
          <div>
            <div class="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label :id="'field-' + fieldLabelScope + '-1'" class="input-label mb-0">{{ t('common.name') }}</label>
              <UpstreamGroupSyncButton
                :user-id="authStore.user?.id"
                v-if="editingAccount.type === 'apikey' || (editingAccount.platform === 'antigravity' && editingAccount.type === 'upstream')"
                v-model:name="form.name"
                v-model:notes="form.notes"
                :source="upstreamGroupSource"
                :allow-auto="editingAccount.type === 'apikey'"
                :auto="upstreamGroupSyncEnabled"
                @update:auto="setUpstreamGroupSync"
              />
            </div>
            <input :aria-labelledby="'field-' + fieldLabelScope + '-1'" v-model="form.name" type="text" required class="input" data-testid="edit-account-form-name" />
            <p v-if="editingAccount.type === 'apikey' && upstreamGroupSyncEnabled" class="input-hint">
              {{ t('admin.accounts.upstreamBilling.autoSyncGroupHint') }}
            </p>
          </div>

          <div data-testid="edit-account-platform-section">
            <label class="input-label flex items-center gap-2" for="edit-account-platform">
              {{ t('admin.accounts.platform') }}
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.accountEditPlatform" :user-id="authStore.user?.id" />
            </label>
            <Select
              id="edit-account-platform"
              data-testid="edit-account-platform"
              :model-value="editingAccount.platform"
              :options="platformOptions"
              :aria-label="t('admin.accounts.platform')"
              aria-describedby="edit-account-platform-hint"
              :disabled="platformOptions.length < 2 || submitting"
              @update:model-value="changePlatform"
            />
            <p id="edit-account-platform-hint" class="input-hint">{{ t(platformOptions.length < 2 ? 'admin.accounts.platformSwitch.boundCredentials' : 'admin.accounts.platformSwitch.hint') }}</p>
            <p v-if="platformChanged" class="mt-2 text-sm text-[var(--ritel-gold-deep)]" role="status">
              {{ t('admin.accounts.platformSwitch.resetHint') }}
            </p>
          </div>

          <div v-if="editingAccount.credentials?.oauth_initial_selected_models != null" data-testid="initial-model-scope-snapshot" class="badge-warning text-sm">
            <div class="flex items-start gap-2"><p>{{ t('autoConfig.selection.accountHint') }}</p><NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.oauthInitialModelSelection" :user-id="authStore.user?.id" /></div>
            <label class="mt-2 flex items-center gap-2"><input v-model="releaseInitialModelSelection" data-testid="release-initial-model-selection" type="checkbox" />{{ t('autoConfig.selection.takeOver') }}</label>
          </div>

          <div >
            <div>
              <label :id="'field-' + fieldLabelScope + '-48'" class="input-label">{{ t('common.status') }}</label>
              <Select :aria-labelledby="'field-' + fieldLabelScope + '-48'" :aria-label="t('common.status')" v-model="form.status" :options="statusOptions" />
            </div>

            <!-- Mixed Scheduling (only for antigravity accounts, read-only in edit mode) -->
            <div v-if="editingAccount?.platform === 'antigravity'" class="flex items-center gap-2">
              <label class="flex cursor-not-allowed items-center gap-2 opacity-60">
                <input
                  type="checkbox"
                  v-model="mixedScheduling"
                  disabled
                />
                <span class="text-sm font-medium text-ink">
                  {{ t('admin.accounts.mixedScheduling') }}
                </span>
              </label>
              <HelpTooltip :content="t('admin.accounts.mixedSchedulingTooltip')" width-class="w-72">
              </HelpTooltip>
            </div>
            <div v-if="editingAccount?.platform === 'antigravity'" class="mt-3 flex items-center gap-2">
              <label class="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  v-model="allowOverages"
                />
                <span class="text-sm font-medium text-ink">
                  {{ t('admin.accounts.allowOverages') }}
                </span>
              </label>
              <HelpTooltip :content="t('admin.accounts.allowOveragesTooltip')" width-class="w-72">
              </HelpTooltip>
            </div>
          </div>

          <!-- Group Selection - 仅标准模式显示 -->
          <GroupSelector
            v-model="form.group_ids"
            :groups="selectableGroups"
            :platform="editingAccount?.platform"
            :mixed-scheduling="mixedScheduling"
            data-testid="account-form-groups"
          />

          <div>
            <label :id="'field-' + fieldLabelScope + '-2'" class="input-label">{{ t('admin.accounts.notes') }}</label>
            <textarea :aria-labelledby="'field-' + fieldLabelScope + '-2'"
              v-model="form.notes"
              rows="3"
              class="input"
              :placeholder="t('admin.accounts.notesPlaceholder')"
            ></textarea>
          </div>

          <AccountUpstreamChannelBinding v-if="show" :account-ids="[editingAccount.id]" />
      </AccountFormSection>

      <AccountFormSection name="connection">
          <GatewayAccountFields v-if="editingAccount.type === 'gateway'" v-model:kind="gatewayKind" v-model:base-url="editBaseUrl"
            v-model:api-key="editApiKey" v-model:probe="upstreamBillingAutoProbeEnabled" editing />

          <OpenAIAuthConnections v-if="editingAccount.platform === 'openai' && editingAccount.type === 'oauth' && !isSparkShadow"
            :account-id="editingAccount.id" :account-type="editingAccount.type" :active="show" />

          <SIWCAccountSettings v-if="editingAccount.platform === 'openai' && editingAccount.type === 'oauth' && !isSparkShadow"
            v-model:enabled="siwcEnabled" :account-id="editingAccount.id" :active="show" />

          <div
            v-if="editingAccount.platform === 'openai' && editingAccount.type === 'oauth' && !isSparkShadow && globalPrismEnabled"

            data-testid="openai-prism-browser-oauth-settings"
          >
            <label class="flex items-center gap-2 text-sm">
              <input v-model="prismBrowserEnabled" type="checkbox" data-testid="openai-prism-browser-oauth-toggle" />
              <span>{{ t('admin.accounts.openai.prismBrowser') }}</span>
            </label>
            <p class="input-hint">{{ t('admin.accounts.openai.prismBrowserDesc') }}</p>
            <fieldset v-if="prismBrowserEnabled" class="mt-3" data-testid="prism-model-scope">
              <legend class="input-label">{{ t('admin.accounts.openai.prismBrowserModels') }}</legend>
              <div class="grid grid-cols-2 gap-2">
                <label v-for="model in prismSupportedModels" :key="model" class="flex items-center gap-2 text-sm">
                  <input v-model="prismBrowserModels" type="checkbox" :value="model" :data-testid="`prism-model-${model}`" />
                  <span>{{ model }}</span>
                </label>
              </div>
              <p class="input-hint">{{ t('admin.accounts.openai.prismBrowserModelsHint') }}</p>
              <p class="mt-2 text-xs text-[var(--ritel-primary)]">{{ t('admin.accounts.openai.prismBrowserManagedEndpoint') }}</p>
            </fieldset>
          </div>

          <!-- API Key fields (only for apikey type) -->
          <div v-if="editingAccount.type === 'apikey'" class="form-rows">
            <GeminiUpstreamProtocolSettings v-if="editingAccount.platform === 'gemini'" v-model="geminiUpstreamProtocol" v-model:urls="geminiUpstreamURLs" v-model:base-url="editBaseUrl" :user-id="authStore.user?.id" />
            <div v-if="(!isCNApiKeyAccount || editApiProtocol !== 'adaptive') && !(editingAccount.platform === 'gemini' && geminiUpstreamProtocol === 'adaptive')">
              <label :id="'field-' + fieldLabelScope + '-3'" class="input-label">{{ t('admin.accounts.baseUrl') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-3'"
                v-model="editBaseUrl"
                :required="requiresGeminiNativeBaseUrl"
                type="text"
                class="input"
                :placeholder="
                  editingAccount.platform === 'openai'
                    ? 'https://api.openai.com'
                    : editingAccount.platform === 'gemini'
                      ? (geminiUpstreamProtocol === 'gemini' ? 'https://generativelanguage.googleapis.com' : 'https://api.example.com')
                      : editingAccount.platform === 'antigravity'
                        ? 'https://cloudcode-pa.googleapis.com'
                        : editingAccount.platform === 'grok'
                          ? 'https://api.x.ai/v1'
                          : 'https://api.anthropic.com'
                "
              />
              <p v-if="baseUrlHint" class="input-hint">{{ baseUrlHint }}</p>
              <GrokBaseUrlPresets
                v-if="editingAccount.platform === 'grok'"
                class="mt-2"
                @select="editBaseUrl = $event"
              />
              <CnBaseUrlPresets
                v-if="isCNApiKeyAccount && isCNProviderPlatform(editingAccount.platform)"
                class="mt-2"
                :platform="cnPresetPlatform"
                :mode="cnPresetMode"
                :protocol="editApiProtocol"
                :current-url="editBaseUrl"
                @select="onCnPresetSelect"
              />
            </div>
            <ProviderEndpointFields v-else-if="editingAccount.platform !== 'gemini'" v-model="editAdaptiveBaseUrls" :endpoints="editAdaptiveProtocolOptions" />
            <ProviderModeFields v-if="isCNApiKeyAccount && editingAccount.platform === 'opencode_go'"
              v-model="editOpenCodeAccountMode" :platform="editingAccount.platform" editing />
            <ProviderModeFields v-else-if="isCNApiKeyAccount" v-model="editAccountMode" v-model:credit="editOllamaMonthlyCreditUsd"
              :platform="editingAccount.platform" editing />
            <ProviderProtocolFields v-if="isCNApiKeyAccount" v-model="editApiProtocol" :endpoints="editAdaptiveProtocolOptions" />
            <OpenCodeGoProtocolRulesEditor
              v-if="isCNApiKeyAccount && providerRoutesByModel(editingAccount.platform) && editApiProtocol === 'adaptive'"
              v-model:rows="editOpenCodeGoProtocolRules"
              :platform="editingAccount.platform"
              :plan="currentOpenCodeOrCNMode()"
            />
            <ZhipuTeamFields v-if="editingAccount.platform === 'zhipu' && editAccountMode === 'coding'"
              v-model:organization="editZhipuOrganization" v-model:project="editZhipuProject" />
            <div>
              <label :id="'field-' + fieldLabelScope + '-7'" class="input-label">{{ t('admin.accounts.apiKey') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-7'"
                v-model="editApiKey"
                type="password"
                class="input font-mono"
                autocomplete="new-password"
                data-1p-ignore
                data-lpignore="true"
                data-bwignore="true"
                :placeholder="
                  editingAccount.platform === 'openai'
                    ? 'sk-proj-...'
                    : editingAccount.platform === 'gemini'
                      ? (geminiUpstreamProtocol === 'gemini' ? 'AQ.Ab...' : 'sk-...')
                      : editingAccount.platform === 'antigravity'
                        ? 'sk-...'
                        : editingAccount.platform === 'grok'
                          ? 'xai-...'
                          : editingAccount.platform === 'mistral'
                            ? 'API Key'
                            : 'sk-ant-...'
                "
              />
              <p class="input-hint">{{ t('admin.accounts.leaveEmptyToKeep') }}</p>
            </div>

            <PoolModeFields v-model="poolMode">
              <PoolErrorGuardFields v-model="poolErrorGuard" :user-id="authStore.user?.id" />
            </PoolModeFields>
            <GeminiCacheFields
              v-if="editingAccount.platform === 'gemini' && geminiUpstreamProtocol === 'gemini' && !isOfficialGeminiBaseUrl(editBaseUrl)"
              v-model:enabled="explicitCacheUpstreamEnabled" v-model:ttl="explicitCacheUpstreamMaxTTL" />
            <CustomErrorCodesField v-model="selectedErrorCodes" v-model:enabled="customErrorCodesEnabled"
              :active="show" :identity="`${editingAccount.id}-${editingAccount.platform}`" />

          </div>

          <!-- Upstream fields (only for upstream type) -->
          <div v-if="editingAccount.type === 'upstream'" class="form-rows">
            <div>
              <label :id="'field-' + fieldLabelScope + '-11'" class="input-label">{{ t('admin.accounts.upstream.baseUrl') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-11'"
                v-model="editBaseUrl"
                type="text"
                class="input"
                placeholder="https://cloudcode-pa.googleapis.com"
              />
              <p class="input-hint">{{ t('admin.accounts.upstream.baseUrlHint') }}</p>
            </div>
            <div>
              <label :id="'field-' + fieldLabelScope + '-12'" class="input-label">{{ t('admin.accounts.upstream.apiKey') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-12'"
                v-model="editApiKey"
                type="password"
                class="input font-mono"
                placeholder="sk-..."
              />
              <p class="input-hint">{{ t('admin.accounts.leaveEmptyToKeep') }}</p>
            </div>
          </div>

          <!-- Vertex Service Account -->
          <div v-if="(editingAccount.platform === 'gemini' || editingAccount.platform === 'anthropic') && editingAccount.type === 'service_account'" class="form-rows">
            <div v-if="isVertexAPIKeyMode">
              <label :id="'field-' + fieldLabelScope + '-13'" class="input-label">API Key</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-13'"
                v-model="editVertexApiKey"
                type="password"
                class="input font-mono"
                data-testid="edit-vertex-api-key-input"
                :placeholder="t('admin.accounts.leaveEmptyToKeep')"
              />
              <p class="input-hint">{{ t('admin.accounts.vertexApiKeyHint') }}</p>
            </div>
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div v-if="isVertexAPIKeyMode">
                <label :id="'field-' + fieldLabelScope + '-14'" class="input-label">Project ID</label>
                <input :aria-labelledby="'field-' + fieldLabelScope + '-14'"
                  v-model="editVertexProjectId"
                  type="text"
                  class="input font-mono"
                  data-testid="edit-vertex-api-key-project-id-input"
                  :placeholder="t('admin.accounts.vertexApiKeyProjectIdPlaceholder')"
                />
                <p class="input-hint">{{ t('admin.accounts.vertexApiKeyProjectIdHint') }}</p>
              </div>
              <div v-else>
                <label :id="'field-' + fieldLabelScope + '-15'" class="input-label">Project ID</label>
                <input :aria-labelledby="'field-' + fieldLabelScope + '-15'"
                  v-model="editVertexProjectId"
                  type="text"
                  class="input font-mono"
                  readonly
                  :placeholder="t('admin.accounts.vertexProjectIdPlaceholder')"
                />
                <p class="input-hint">{{ t('admin.accounts.vertexSaJsonEditHint') }}</p>
              </div>
              <div v-if="!isVertexAPIKeyMode || editVertexProjectId.trim()">
                <label :id="'field-' + fieldLabelScope + '-16'" class="input-label">Location <NewFeatureBadge v-if="authStore.user?.id != null" :notice-id="NEW_FEATURE_NOTICES.vertexMultiRegion" :user-id="authStore.user?.id" /></label>
                <select :aria-labelledby="'field-' + fieldLabelScope + '-16'"
                  v-model="editVertexLocation"
                  required
                  class="input font-mono"
                >
                  <optgroup
                    v-for="group in VERTEX_LOCATION_OPTIONS"
                    :key="group.label"
                    :label="group.label"
                  >
                    <option
                      v-for="option in group.options"
                      :key="option.value"
                      :value="option.value"
                    >
                      {{ option.label }}
                    </option>
                  </optgroup>
                </select>
                <p class="input-hint">{{ t('admin.accounts.vertexLocationHint') }}</p>
              </div>
            </div>

          </div>

          <!-- Bedrock fields (for bedrock type, both SigV4 and API Key modes) -->
          <div v-if="editingAccount.type === 'bedrock'" class="form-rows">
            <BedrockCredentialFields v-model="bedrock" editing />
            <PoolModeFields v-model="poolMode" />
          </div>

          <div
            v-if="editingAccount.platform === 'antigravity' && editingAccount.type === 'oauth'"

          >
            <label :id="'field-' + fieldLabelScope + '-26'" class="input-label">{{ t('admin.accounts.antigravityProjectIdLabel') }}</label>
            <input :aria-labelledby="'field-' + fieldLabelScope + '-26'"
              v-model="antigravityProjectId"
              data-testid="antigravity-project-id-input"
              type="text"
              class="input font-mono"
              :placeholder="t('admin.accounts.antigravityProjectIdPlaceholder')"
            />
            <p class="input-hint">{{ t('admin.accounts.antigravityProjectIdHint') }}</p>
          </div>

          <GrokOAuthEndpoint v-if="editingAccount.platform === 'grok' && editingAccount.type === 'oauth'" v-model="grokEndpoint" />
          <AccountHeaderFields v-if="headerOverrideCapable" v-model="headers"
            :allow-variables="headerOverrideAllowVariables" :user-id="authStore.user?.id" />

          <div v-if="!isSparkShadow && !authStore.isObserver">
            <div class="mb-1 flex items-center gap-2">
              <label :id="`field-${fieldLabelScope}-proxy`" class="input-label mb-0">{{ t('admin.accounts.proxy') }}</label>
              <ProxyAdBanner />
            </div>
            <OpenAIProxySettings v-if="autoBPSSupported" v-model:mode="proxyEditorMode" v-model:single-proxy-id="form.proxy_id"
              v-model:proxy-ids="proxyList" :proxies="proxies" :loading="proxiesLoading" :load-error="proxiesLoadError"
              role="group" :aria-labelledby="`field-${fieldLabelScope}-proxy`" :current-account-id="editingAccount.id" :user-id="authStore.user?.id" @retry="emit('retry-proxies')" />
            <ProxySelector v-else v-model="form.proxy_id" :proxies="proxies" :disabled="proxiesLoading || proxiesLoadError" :aria-labelledby="`field-${fieldLabelScope}-proxy`" />
            <p v-if="proxiesLoadError && (!autoBPSSupported || proxyEditorMode === 'single')" class="input-hint" role="status">
              {{ t('admin.accounts.openai.bpsProxyLoadFailed') }}
              <button type="button" class="btn btn-secondary btn-sm" :disabled="proxiesLoading" @click="emit('retry-proxies')">{{ t('admin.accounts.openai.bpsProxyRetry') }}</button>
            </p>
          </div>

          <UpstreamRequestIdHeaderField
            v-model="upstreamRequestIdHeader"
            :platform="editingAccount.platform"
            :type="editingAccount.type"
          />

          <ExcelBPSCredentialStatus :state="editingAccount?.excel_bps_credential_state" />
      </AccountFormSection>

      <AccountFormSection name="models">
            <div data-testid="model-auto-sync-setting">
              <div class="flex items-center justify-between gap-2">
                <span>{{ t('admin.accounts.modelWhitelistAutoSync') }} <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.modelWhitelistAutoSync" :user-id="authStore.user?.id" /></span>
                <Toggle v-model="modelWhitelistAutoSync" data-testid="model-auto-sync-toggle" :aria-label="t('admin.accounts.modelWhitelistAutoSync')" />
              </div>
              <p class="input-hint">{{ t('admin.accounts.modelWhitelistAutoSyncHint') }}</p>
            </div>
          <GatewayModelSettings v-if="editingAccount.type === 'gateway'" v-model:models="allowedModels" v-model:mappings="modelMappings"
            :sync-credentials="gatewaySyncCredentials" />

          <ModelRestrictionFields
            v-if="(editingAccount.type === 'apikey' && editingAccount.platform !== 'antigravity') || ((editingAccount.platform === 'openai' || editingAccount.platform === 'grok') && editingAccount.type === 'oauth')"
            :key="editingAccount.type" v-model:mode="modelRestrictionMode" v-model:mappings="modelMappings"
            :platforms="[editingAccount.platform]" :count="allowedModels.length" combined keep-sync
            :unavailable="isOpenAIModelRestrictionDisabled"
          >
            <template #diagnostics>
              <GrokModelDiagnosticsPanel v-if="editingAccount.platform === 'grok'" :key="editingAccount.id"
                :diagnostics="grokDiagnostics" :loading="diagnosticsLoading" :dirty="grokDiagnosticsDirty"
                :refresh-failed="diagnosticsRefreshFailed" :can-sync="!platformChanged && Boolean(editingAccount.id)"
                :syncing="isGrokCatalogSyncing" @sync="requestGrokCatalogSync" />
            </template>
            <ModelWhitelistSelector ref="activeGrokWhitelist" v-model="allowedModels" v-model:model-mappings="modelMappings"
              :platform="editingAccount.platform" :account-id="platformChanged || geminiConnectionChanged ? undefined : editingAccount.id"
              :sync-credentials="geminiSyncCredentials" :show-sync-button="editingAccount.platform !== 'grok' || !editingAccount.id"
              @upstream-sync-finished="refreshGrokDiagnostics" />
          </ModelRestrictionFields>
          <ModelRestrictionFields
            v-else-if="editingAccount.type === 'bedrock' || (editingAccount.type === 'service_account' && (editingAccount.platform === 'gemini' || editingAccount.platform === 'anthropic'))"
            v-model:mode="modelRestrictionMode" v-model:mappings="modelMappings" combined
            :platforms="[editingAccount.platform]" :bedrock="editingAccount.type === 'bedrock'" :count="allowedModels.length"
          >
            <ModelWhitelistSelector v-model="allowedModels" v-model:model-mappings="modelMappings"
              :platform="editingAccount.type === 'bedrock' ? 'anthropic' : editingAccount.platform"
              :account-id="editingAccount.type === 'bedrock' || platformChanged ? undefined : editingAccount.id" />
          </ModelRestrictionFields>
          <ModelMappingEditor v-if="editingAccount.platform === 'antigravity'" v-model="antigravityModelMappings" :presets="antigravityPresetMappings">
            <span class="input-label">{{ t('admin.accounts.modelRestriction') }}</span>
            <p class="input-hint">{{ t('admin.accounts.mapRequestModels') }}</p>
            <button type="button" class="btn btn-secondary" :disabled="isSyncingAntigravityUpstream || !editingAccount.id"
              @click="syncAntigravityUpstreamModels">
              {{ t(isSyncingAntigravityUpstream ? 'admin.accounts.syncUpstreamModelsLoading' : 'admin.accounts.syncUpstreamModels') }}
            </button>
          </ModelMappingEditor>

          <div v-if="editingAccount.platform === 'openai' && editingAccount.type === 'oauth' && !isSparkShadow" >
            <label class="flex items-center gap-2 text-sm"><input v-model="openaiModelAliases" type="checkbox" data-testid="openai-model-aliases" />{{ t('priorityScheduling.modelAliases') }}</label>
            <p class="input-hint">{{ t('priorityScheduling.modelAliasesHint') }}</p>
          </div>

          <AccountGroupModelLimits
            v-model="groupAllowedModels"
            :groups="groupsForModelLimits"
            :platform="editingAccount?.platform"
            :account-id="platformChanged ? undefined : editingAccount?.id"
          />

          <ExtraImageModelsField
            v-if="editingAccount?.platform === 'openai' && editingAccount?.type === 'apikey'"
            v-model:models="openAI.images.models"
            v-model:prefixes="openAI.images.prefixes"
          />

          <!-- OpenAI Codex hosted image_generation bridge policy -->
          <div
            v-if="editingAccount?.platform === 'openai' && (editingAccount?.type === 'oauth' || editingAccount?.type === 'setup-token' || editingAccount?.type === 'apikey')"

          >
            <div class="overflow-hidden rounded-[14px] theme-info-panel bg-surface-2">
              <div class="flex items-start gap-3 px-4 py-3">
                <div class="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[14px] theme-info-icon bg-surface-2">
                  <Icon name="sparkles" size="sm" />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <label class="input-label mb-0">{{ t('admin.accounts.openai.codexImageTool') }}</label>
                    <span
                      class="rounded-full px-2 py-0.5 text-xs font-medium"
                      :class="codexImageToolBadgeClass"
                    >
                      {{ codexImageToolBadgeLabel }}
                    </span>
                  </div>
                  <p class="mt-1 text-xs leading-5 text-ink-muted">
                    {{ t('admin.accounts.openai.codexImageToolDesc') }}
                  </p>
                </div>
              </div>
              <div class="border-t bg-white/70 p-2">
                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    v-for="option in codexImageToolOptions"
                    :key="option.value"
                    type="button"
                    :data-testid="`codex-image-tool-${option.value}`"
                    @click="codexImageToolMode = option.value"
                    :class="[
                      'group flex min-h-[62px] items-start gap-2 rounded-[18px] px-3 py-2 text-left transition-colors bg-surface-2',
                      codexImageToolMode === option.value
                        ? option.selectedCardClass
                        : 'bg-transparent text-ink-muted hover:bg-surface-3'
                    ]"
                  >
                    <span
                      :class="[
                        'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors',
                        codexImageToolMode === option.value
                          ? option.selectedDotClass
                          : 'text-transparent'
                      ]"
                    >
                      <Icon name="check" size="xs" :stroke-width="2" />
                    </span>
                    <span class="min-w-0">
                      <span class="block text-sm font-medium">{{ option.label }}</span>
                      <span class="mt-0.5 block text-xs leading-4 text-ink-muted">{{ option.description }}</span>
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
      </AccountFormSection>

      <AccountFormSection name="scheduling">
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <AccountNumberField v-model="form.concurrency" field="concurrency" />
            <AccountNumberField v-model="form.load_factor" field="loadFactor" :placeholder="String(form.concurrency || 1)" />
            <AccountNumberField v-model="form.priority" field="priority" />
          </div>
          <AccountExpiryFields v-model="form.expires_at" v-model:pause="autoPauseOnExpired" />

          <div
            v-if="editingAccount?.platform === 'openai'"
            class="space-y-4"
          >
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <label class="input-label mb-0">{{ t('admin.accounts.autoPause5hDisabled') }}</label>
                <Toggle :model-value="!!autoPause5hDisabled" :aria-label="t('admin.accounts.autoPause5hDisabled')" @click="autoPause5hDisabled = !autoPause5hDisabled" data-testid="auto-pause-5h-disabled" />
              </div>
              <p class="input-hint">{{ t('admin.accounts.autoPauseDisabledHint') }}</p>
            </div>
            <div>
              <label :id="'field-' + fieldLabelScope + '-39'" class="input-label">{{ t('admin.accounts.autoPause5hThreshold') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-39'"
                v-model.number="autoPause5hThreshold"
                type="number"
                min="0"
                max="100"
                step="0.1"
                class="input"
                :disabled="autoPause5hDisabled"
                data-testid="auto-pause-5h-threshold"
              />
              <p class="input-hint">{{ t('admin.accounts.autoPauseThresholdHint') }}</p>
            </div>
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <label class="input-label mb-0">{{ t('admin.accounts.autoPause7dDisabled') }}</label>
                <Toggle :model-value="!!autoPause7dDisabled" :aria-label="t('admin.accounts.autoPause7dDisabled')" @click="autoPause7dDisabled = !autoPause7dDisabled" data-testid="auto-pause-7d-disabled" />
              </div>
              <p class="input-hint">{{ t('admin.accounts.autoPauseDisabledHint') }}</p>
            </div>
            <div>
              <label :id="'field-' + fieldLabelScope + '-40'" class="input-label">{{ t('admin.accounts.autoPause7dThreshold') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-40'"
                v-model.number="autoPause7dThreshold"
                type="number"
                min="0"
                max="100"
                step="0.1"
                class="input"
                :disabled="autoPause7dDisabled"
                data-testid="auto-pause-7d-threshold"
              />
              <p class="input-hint">{{ t('admin.accounts.autoPauseThresholdHint') }}</p>
            </div>
          </div>

          <TempUnschedulableRulesEditor
            v-model:enabled="tempUnschedEnabled"
            v-model:rules="tempUnschedRules"
            :user-id="authStore.user?.id"
          />

          <SchedulingThresholdFields
            v-if="supportsAccountSchedulingThresholdOverride"
            v-model:enabled="accountSchedulingThresholdOverrideEnabled"
            v-model:threshold="accountSchedulingThresholdOverrideValue"
            :user-id="authStore.user?.id"
          />

          <div v-if="supportsDomesticRouteProbe" >
            <div class="flex items-center gap-2">
              <label class="flex items-center gap-2 text-sm">
                <input v-model="domesticRouteAutoSchedule" type="checkbox" data-testid="domestic-route-auto-schedule" />
                {{ t('admin.accounts.domesticRouteAutoSchedule') }}
              </label>
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.domesticRouteAutoSchedule" :user-id="authStore.user?.id" />
            </div>
            <p class="input-hint">{{ t('admin.accounts.domesticRouteAutoScheduleHint') }}</p>
          </div>

          <ProbePenaltySettings v-if="editingAccount?.platform === 'anthropic'" v-model:enabled="probePenaltyEnabled" v-model:minimum="probePenaltyMinimum" />

          <div
            v-if="editingAccount.platform === 'grok'"

          >
            <div class="flex items-center justify-between gap-4">
              <div class="min-w-0">
                <label class="input-label mb-0">{{ t('admin.accounts.grokSkipForbiddenPause.title') }}</label>
                <p id="grok-skip-forbidden-pause-hint" class="mt-1 text-xs text-ink-muted">
                  {{ t('admin.accounts.grokSkipForbiddenPause.hint') }}
                </p>
              </div>
              <Toggle
                v-model="grokSkipForbiddenPause"
                data-testid="grok-skip-forbidden-pause-toggle"
                :aria-label="t('admin.accounts.grokSkipForbiddenPause.title')"
                aria-describedby="grok-skip-forbidden-pause-hint"
              />
            </div>
          </div>

          <div
            v-if="editingAccount.platform === 'grok'"

          >
            <div class="flex items-center justify-between gap-4">
              <div class="min-w-0">
                <label class="input-label mb-0">
                  {{ t('admin.accounts.grokSkipServerErrorPause.title') }}
                  <NewFeatureBadge v-if="authStore.user?.id != null" :notice-id="NEW_FEATURE_NOTICES.grokSkipServerErrorPause" :user-id="authStore.user?.id" />
                </label>
                <p id="grok-skip-server-error-pause-hint" class="mt-1 text-xs text-ink-muted">
                  {{ t('admin.accounts.grokSkipServerErrorPause.hint') }}
                </p>
              </div>
              <Toggle
                v-model="grokSkipServerErrorPause"
                data-testid="grok-skip-server-error-pause-toggle"
                :aria-label="t('admin.accounts.grokSkipServerErrorPause.title')"
                aria-describedby="grok-skip-server-error-pause-hint"
              />
            </div>
          </div>

          <!-- Grok OAuth media generation eligibility override -->
          <div
            v-if="isGrokOAuthAccount"

            data-testid="grok-media-eligibility-card"
          >
            <div class="space-y-3">
              <div>
                <label class="input-label mb-0">{{ t('admin.accounts.grokMediaEligibility.title') }}</label>
                <p class="mt-1 text-xs text-ink-muted">
                  {{ t('admin.accounts.grokMediaEligibility.hint') }}
                </p>
              </div>
              <label class="block min-w-0 "><span class="mb-1 block text-xs text-ink-muted">{{ t('consoleFields.mediaEligibility') }}</span><select
                v-model="grokMediaEligibilityMode"
                class="input"
                data-testid="grok-media-eligibility-mode"
                :disabled="grokMediaEligibilityLoading"
              >
                <option value="auto">{{ t('admin.accounts.grokMediaEligibility.auto') }}</option>
                <option value="enabled">{{ t('admin.accounts.grokMediaEligibility.enabled') }}</option>
                <option value="disabled">{{ t('admin.accounts.grokMediaEligibility.disabled') }}</option>
              </select></label>
              <p v-if="grokMediaEligibilityLoading" class="text-xs text-ink-muted">
                {{ t('admin.accounts.grokMediaEligibility.loading') }}
              </p>
              <p v-else-if="grokMediaEligibilityError" class="text-xs text-[var(--ritel-danger)]">
                {{ grokMediaEligibilityError }}
              </p>
              <div v-else-if="grokMediaEligibilityState" class="rounded-[18px] bg-surface-2 p-3 text-xs">
                <span class="font-medium">{{ t('admin.accounts.grokMediaEligibility.current') }}</span>
                <span class="ml-1" data-testid="grok-media-eligibility-status">
                  {{ grokMediaEligibilityState.eligible ? t('admin.accounts.grokMediaEligibility.eligible') : t('admin.accounts.grokMediaEligibility.ineligible') }}
                  · {{ t(`admin.accounts.grokMediaEligibility.reasons.${grokMediaEligibilityState.reason}`) }}
                </span>
              </div>
              <div
                v-if="grokMediaEligibilityMode === 'enabled'"
                class="badge-warning rounded-[18px] p-3"
              >
                <p class="text-xs">
                  <Icon name="exclamationTriangle" size="sm" class="mr-1 inline" :stroke-width="2" />
                  {{ t('admin.accounts.grokMediaEligibility.forceEnableWarning') }}
                </p>
              </div>
              <p v-else-if="grokMediaEligibilityMode === 'auto'" class="text-xs text-ink-muted">
                {{ t('admin.accounts.grokMediaEligibility.autoHint') }}
              </p>
            </div>
          </div>

          <!-- Intercept Warmup Requests (Anthropic/Antigravity) -->
          <div
            v-if="editingAccount?.platform === 'anthropic' || editingAccount?.platform === 'antigravity'"

          >
            <div class="flex items-center justify-between">
              <div>
                <label class="input-label mb-0">{{
                  t('admin.accounts.interceptWarmupRequests')
                }}</label>
                <p class="mt-1 text-xs text-ink-muted">
                  {{ t('admin.accounts.interceptWarmupRequestsDesc') }}
                </p>
              </div>
              <Toggle :model-value="!!interceptWarmupRequests" :aria-label="t('admin.accounts.interceptWarmupRequests')" @click="interceptWarmupRequests = !interceptWarmupRequests" />
            </div>
          </div>
      </AccountFormSection>

      <AccountFormSection name="billing">
          <div class="grid gap-4 sm:grid-cols-2">
            <AccountNumberField v-model="form.rate_multiplier" field="billingRateMultiplier"
              :disabled="upstreamBillingRateSyncEnabled"
              :hint="upstreamBillingRateSyncEnabled ? t('admin.accounts.upstreamBilling.syncRateManagedHint') : undefined">
              <p v-if="isNewAPIUpstream" class="input-hint mt-3">{{ t('admin.accounts.upstreamBilling.newAPI.groupRatioHint') }}</p>
              <div
                v-if="editingAccount?.type === 'apikey' && !isNewAPIUpstream"
                class="mt-3 flex items-center justify-between gap-3"
              >
                <div class="min-w-0">
                  <p class="text-xs font-medium text-ink">
                    {{ t('admin.accounts.upstreamBilling.syncRate') }}
                  </p>
                  <p class="mt-1 text-xs text-ink-muted">
                    {{ t(editingAccount?.extra?.upstream_billing_probe?.data?.billing_mode === 'multi_group' ? 'admin.accounts.upstreamBilling.multiGroupSyncPaused' : 'admin.accounts.upstreamBilling.syncRateHint') }}
                  </p>
                </div>
                <Toggle
                  :model-value="upstreamBillingRateSyncEnabled"
                  data-testid="upstream-billing-rate-sync"
                  :aria-label="t('admin.accounts.upstreamBilling.syncRate')"
                  @update:model-value="handleUpstreamBillingRateSyncChange"
                />
              </div>
            </AccountNumberField>
            <AccountNumberField v-model="form.group_rate_multiplier" field="groupBillingRateMultiplier" />
            <div v-if="editingAccount?.platform === 'openai' && editingAccount?.type === 'oauth'" data-testid="account-rpm-setting">
              <div class="flex items-center gap-2">
                <label for="edit-account-rpm-limit" class="input-label">{{ t('admin.accounts.quotaControl.rpmLimit.label') }}</label>
                <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.accountRPMDefault" :user-id="authStore.user?.id" />
              </div>
              <input
                id="edit-account-rpm-limit"
                v-model.number="baseRpm"
                type="number"
                min="0"
                max="10000"
                step="1"
                class="input"
                data-testid="account-rpm-limit"
                placeholder="0"
              />
              <p class="input-hint">{{ t('admin.accounts.quotaControl.rpmLimit.editOpenaiHint') }}</p>
            </div>
            <AccountNumberField v-model="costMultiplier" field="costMultiplier" class="sm:col-span-2"
              :disabled="isNewAPIUpstream && costMultiplierAutoSync">
              <template #action>
                  <div v-if="editingAccount?.type === 'apikey'" class="flex shrink-0 items-center gap-1 text-xs text-ink-muted">
                    <span>{{ t('admin.accounts.costMultiplierAutoSync') }}</span>
                    <Toggle
                      v-model="costMultiplierAutoSync"
                      data-testid="account-cost-auto-sync"
                      :aria-label="t('admin.accounts.costMultiplierAutoSync')"
                    />
                  </div>
              </template>
              <fieldset v-if="editingAccount?.type !== 'gateway'" class="mt-3">
                <legend class="input-label">{{ t('profitOps.imagePurchasePrices') }}</legend>
                <div class="grid grid-cols-3 gap-2">
                  <label v-for="tier in purchaseTiers" :key="tier">{{ tier }}
                    <input v-model="imagePurchasePrices[tier]" class="input" type="number" min="0" max="1000000" step="any" />
                  </label>
                </div>
              </fieldset>
              <p v-if="isNewAPIUpstream" class="input-hint">{{ t('admin.accounts.upstreamBilling.newAPI.costManagedHint') }}</p>
            </AccountNumberField>
          </div>
          <UpstreamCostGuardCard v-if="show && (editingAccount.type === 'apikey' || editingAccount.type === 'gateway')" :account-id="editingAccount.id" :user-id="authStore.user?.id" />

          <div
            v-if="editingAccount?.type === 'apikey'"
            class="flex items-center justify-between gap-4"
          >
            <div>
              <label class="input-label mb-0">{{ t('admin.accounts.upstreamBilling.autoProbe') }}</label>
              <p class="mt-1 text-xs text-ink-muted">
                {{ t('admin.accounts.upstreamBilling.autoProbeHint') }}
              </p>
            </div>
            <Toggle
              :model-value="upstreamBillingAutoProbeEnabled"
              data-testid="upstream-billing-auto-probe"
              :aria-label="t('admin.accounts.upstreamBilling.autoProbe')"
              @update:model-value="handleUpstreamBillingAutoProbeChange"
            />
          </div>

          <OllamaCloudUsageSettings
            v-if="editingAccount?.ollama_cloud_usage?.eligible"
            :account="editingAccount"
            @updated="handleOllamaCloudUsageUpdated"
          />

          <section
            v-if="editingAccount?.opencode_go_usage?.eligible"
            class="space-y-4"
            data-testid="opencode-go-usage-settings"
          >
            <div class="flex items-start justify-between gap-4">
              <div>
                <AppHeading as="h3" variant="subsection" class="text-ink">
                  {{ t('admin.accounts.opencodeGo.title') }}
                </AppHeading>
                <p class="mt-1 text-xs text-ink-muted">
                  {{ t('admin.accounts.opencodeGo.panelHint') }}
                </p>
              </div>
              <span
                class="whitespace-nowrap rounded-full px-2 py-1 text-xs font-medium"
                :class="opencodeGoStatusOk
                  ? 'badge-success'
                  : 'bg-surface-4 text-ink-muted'"
              >
                {{ opencodeGoStatusLabel }}
              </span>
            </div>

            <div v-if="opencodeGoLoading" class="flex h-20 items-center justify-center text-ink-muted">
              <Icon role="status" :aria-label="t('common.loading')" name="refresh" size="sm" class="animate-spin" />
            </div>
            <template v-else>
              <div
                v-if="opencodeGoSnapshot"
                class="border-y py-3"
                data-testid="opencode-go-usage-details"
              >
                <div class="grid grid-cols-[minmax(4rem,auto)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
                  <span class="text-ink-muted">{{ t('admin.accounts.opencodeGo.rolling') }}</span>
                  <span class="break-words text-ink">{{ opencodeGoWindowSummary(opencodeGoSnapshot.data?.rolling) }}</span>
                  <span class="text-ink-muted">{{ t('admin.accounts.opencodeGo.weekly') }}</span>
                  <span class="break-words text-ink">{{ opencodeGoWindowSummary(opencodeGoSnapshot.data?.weekly) }}</span>
                  <span class="text-ink-muted">{{ t('admin.accounts.opencodeGo.monthly') }}</span>
                  <span class="break-words text-ink">{{ opencodeGoWindowSummary(opencodeGoSnapshot.data?.monthly) }}</span>
                  <span class="text-ink-muted">{{ t('admin.accounts.opencodeGo.status') }}</span>
                  <span class="break-words font-medium text-ink">{{ opencodeGoStatusLabel }}</span>
                  <span class="text-ink-muted">{{ t('admin.accounts.opencodeGo.updatedAt') }}</span>
                  <span class="break-words text-ink">{{ opencodeGoFormatDate(opencodeGoSnapshot.fetched_at || opencodeGoSnapshot.last_attempt_at) }}</span>
                </div>
                <p
                  v-if="opencodeGoSnapshot.last_error"
                  class="mt-2 break-words border-t pt-2 text-xs text-[var(--ritel-gold-deep)]"
                >
                  {{ t(`admin.accounts.opencodeGo.errors.${opencodeGoSnapshot.last_error}`, opencodeGoSnapshot.last_error) }}
                </p>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <RefreshButton class="btn-sm" :label="t('admin.accounts.opencodeGo.refreshNow')" :spinning="opencodeGoRefreshing" :disabled="opencodeGoRefreshing" data-testid="opencode-go-refresh" @click="refreshOpenCodeGoUsage" />
              </div>

              <div class="flex items-center justify-between gap-4 border-t pt-4">
                <div>
                  <label class="text-sm font-medium text-ink">
                    {{ t('admin.accounts.opencodeGo.autoRefresh') }}
                  </label>
                  <p class="mt-1 text-xs text-ink-muted">
                    {{ t('admin.accounts.opencodeGo.autoRefreshHint') }}
                  </p>
                </div>
                <Toggle :aria-label="t('admin.accounts.opencodeGo.autoRefresh')"
                  :model-value="opencodeGoState?.auto_refresh_enabled ?? false"
                  :disabled="opencodeGoSaving"
                  data-testid="opencode-go-auto-refresh"
                  @update:model-value="setOpenCodeGoAutoRefresh"
                />
              </div>
            </template>
          </section>

          <AccountQuotaSettings :account="editingAccount" :fields="quota.fields" />

          <div
            v-if="editingAccount?.platform === 'openai' && editingAccount?.type === 'oauth' && !isSparkShadow"
            class="space-y-4"
            data-testid="auto-reset-credit-settings"
          >
            <div class="flex items-center justify-between gap-4">
              <div class="min-w-0">
                <label class="input-label mb-0">{{ t('admin.accounts.autoResetCredit.title') }}</label>
                <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.openaiAutoResetWindows" :user-id="authStore.user?.id" />
                <p class="mt-1 text-xs text-ink-muted">
                  {{ t('admin.accounts.autoResetCredit.hint') }}
                </p>
              </div>
              <Toggle :model-value="!!autoResetCreditEnabled" :aria-label="t('admin.accounts.autoResetCredit.title')" data-testid="auto-reset-credit-enabled" @click="autoResetCreditEnabled = !autoResetCreditEnabled" />
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <label class="mb-2 flex items-center gap-2 text-sm text-ink">
                  <input
                    v-model="autoResetCredit5hSelected"
                    type="checkbox"
                    :disabled="!autoResetCreditEnabled"
                    data-testid="auto-reset-credit-5h-condition"
                  />
                  {{ t('admin.accounts.autoResetCredit.condition5h') }}
                </label>
                <label :id="'field-' + fieldLabelScope + '-41'" class="input-label">{{ t('admin.accounts.autoResetCredit.threshold5h') }}</label>
                <input :aria-labelledby="'field-' + fieldLabelScope + '-41'"
                  v-model.number="autoResetCredit5hThreshold"
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  class="input"
                  :disabled="!autoResetCreditEnabled || !autoResetCredit5hSelected"
                  data-testid="auto-reset-credit-5h-threshold"
                />
              </div>
              <div>
                <label class="mb-2 flex items-center gap-2 text-sm text-ink">
                  <input
                    v-model="autoResetCredit7dSelected"
                    type="checkbox"
                    :disabled="!autoResetCreditEnabled"
                    data-testid="auto-reset-credit-7d-condition"
                  />
                  {{ t('admin.accounts.autoResetCredit.condition7d') }}
                </label>
                <label :id="'field-' + fieldLabelScope + '-42'" class="input-label">{{ t('admin.accounts.autoResetCredit.threshold7d') }}</label>
                <input :aria-labelledby="'field-' + fieldLabelScope + '-42'"
                  v-model.number="autoResetCredit7dThreshold"
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  class="input"
                  :disabled="!autoResetCreditEnabled || !autoResetCredit7dSelected"
                  data-testid="auto-reset-credit-7d-threshold"
                />
              </div>
            </div>
            <p class="input-hint">{{ t('admin.accounts.autoResetCredit.thresholdHint') }}</p>
          </div>

          <AccountOptionToggle v-if="editingAccount.platform === 'anthropic' && editingAccount.type === 'apikey'" v-model="anthropic.cacheTtlBilling"
            label-key="admin.accounts.anthropic.cacheTtlBillingFromRequest" test-id="cache-ttl-billing-from-request-toggle">
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.cacheTtlBillingFromRequest" :user-id="authStore.user?.id" />
          </AccountOptionToggle>
          <OpenAIBillingFields v-if="showOpenAISettings" v-model="openAI.billing" scope="edit" :base-url="editBaseUrl"
            :api-key="editingAccount.type === 'apikey'" :hide-long-context="isSparkShadow || hideAccountLongContextBilling" />
      </AccountFormSection>

      <AccountFormSection name="protocol">
          <QwenCacheSettings v-if="editingAccount.platform === 'qwen' && editingAccount.type === 'apikey'" v-model:session-cache="qwenSessionCache" v-model:strict-affinity="qwenStrictAffinity" :user-id="authStore.user?.id" @base-url="setQwenBaseUrl" />

          <!-- Grok OAuth client-tool prompt cache opt-in -->
          <div
            v-if="editingAccount.platform === 'grok' && editingAccount.type === 'oauth'"

          >
            <div class="flex items-center justify-between gap-4">
              <div class="min-w-0">
                <label class="input-label mb-0">{{ t('admin.accounts.grokClientToolCache.title') }}</label>
                <p class="mt-1 text-xs text-ink-muted">
                  {{ t('admin.accounts.grokClientToolCache.hint') }}
                </p>
              </div>
              <Toggle
                v-model="grokClientToolCacheEnabled"
                data-testid="grok-client-tool-cache-toggle"
                :aria-label="t('admin.accounts.grokClientToolCache.title')"
              />
            </div>
          </div>

          <div v-if="editingAccount?.platform === 'openai' && editingAccount?.type === 'apikey'" >
            <label class="flex items-center gap-2">
              <input v-model="openAI.copilot" type="checkbox" data-testid="copilot-sdk-toggle" />
              <span>Copilot SDK</span>
            </label>
            <p class="input-hint">{{ t('admin.accounts.openai.copilotSDKDesc') }}</p>
          </div>

          <div v-if="editingAccount?.platform === 'openai' && editingAccount?.type === 'oauth' && !isSparkShadow && globalBpsEnabled"
            >
            <div class="flex items-center justify-between gap-4">
              <div>
                <label class="input-label mb-0">{{ t('admin.accounts.openai.excelBPS') }}</label>
                <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSDesc') }}</p>
              </div>
            </div>
            <ExcelBPSModeSwitches :enabled="excelBPSEnabled" :mode="excelBPSMode"
              :loading="bpsDefaults.loading.value" :failed="bpsDefaults.failed.value" :applied="bpsDefaults.applied.value"
              :available="!authStore.isObserver" prefix="excel-bps" @toggle="bpsDefaults.toggle" />
            <div v-if="excelBPSEnabled" class="mt-3 space-y-3">
              <label class="flex items-center gap-2 text-sm">
                <input v-model="excelBPSAllModels" type="checkbox" data-testid="excel-bps-all-models" />
                <span>{{ t('admin.accounts.openai.excelBPSAllModels') }}</span>
              </label>
              <div v-if="!excelBPSAllModels" data-testid="excel-bps-model-selection">
                <label class="input-label">{{ t('admin.accounts.openai.excelBPSModels') }}</label>
                <ModelWhitelistSelector v-model="excelBPSModels" platform="openai" />
                <button type="button" class="btn btn-secondary" data-testid="excel-bps-astra-only"
                  @click="excelBPSModels = ['gpt-6-astra']">{{ t('admin.accounts.openai.excelBPSAstraOnly') }}</button>
                <p class="input-hint">{{ t('admin.accounts.openai.excelBPSModelsHint') }}</p>
              </div>
            </div>
            <p v-if="excelBPSEnabled" class="mt-2 text-xs text-[var(--ritel-gold-deep)]">{{ t('admin.accounts.openai.excelBPSNotice') }}</p>
            <ExcelBPSSearchOptions v-if="excelBPSEnabled" v-model:enabled="excelBPSWebSearch" v-model:automatic="excelBPSWebSearchAuto" class="mt-3" />
            <div v-if="excelBPSEnabled" class="mt-3">
              <label class="flex items-center gap-2">
                <input v-model="excelBPSOmitUnsupportedTools" type="checkbox"
                  data-testid="excel-bps-omit-unsupported-tools" />
                <span class="text-sm">{{ t('admin.accounts.openai.excelBPSOmitUnsupportedTools') }}</span>
              </label>
              <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSOmitUnsupportedToolsDesc') }}</p>
            </div>
            <div v-if="excelBPSEnabled" class="mt-3">
              <label class="flex items-center gap-2">
                <input v-model="excelBPSIgnoreEncryptedContent" type="checkbox"
                  data-testid="excel-bps-ignore-encrypted-content" />
                <span class="text-sm">{{ t('admin.accounts.openai.excelBPSIgnoreEncryptedContent') }}</span>
              </label>
              <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSIgnoreEncryptedContentDesc') }}</p>
            </div>
            <div v-if="excelBPSEnabled || excelBPS403RecoveryPending" class="mt-3">
              <label class="flex items-center gap-2">
                <input v-model="excelBPSAutoDisableOn403" type="checkbox"
                  data-testid="excel-bps-auto-disable-on-403" />
                <span class="text-sm">{{ t('admin.accounts.openai.excelBPSAutoDisableOn403') }}</span>
              </label>
              <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSAutoDisableOn403Desc') }}</p>
            </div>
            <div v-if="excelBPSEnabled || excelBPS403RecoveryPending" class="mt-3">
              <label class="flex items-center gap-2">
                <input v-model="excelBPSAutoRecoverOn403" type="checkbox" :disabled="!excelBPSAutoDisableOn403"
                  data-testid="excel-bps-auto-recover-on-403" />
                <span class="text-sm">{{ t('admin.accounts.openai.excelBPSAutoRecoverOn403') }}</span>
              </label>
              <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSAutoRecoverOn403Desc') }}</p>
              <div v-if="excelBPSAutoRecoverOn403 && excelBPSAutoDisableOn403" class="mt-2">
                <label class="block space-y-1">
                  <span class="text-sm">{{ t('admin.accounts.openai.excelBPS403RecoveryInterval') }}</span>
                  <input v-model.number="excelBPSRecoveryIntervalMinutes" type="number" min="1" :max="MAX_BPS_RECOVERY_INTERVAL_MINUTES" step="1" required
                    data-testid="excel-bps-recovery-interval" class="input w-40" />
                </label>
                <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPS403RecoveryIntervalHint') }}</p>
              </div>
            </div>
            <div v-if="excelBPSEnabled" class="mt-3">
              <label class="flex items-center gap-2">
                <input v-model="excelBPSAutoMoveOn403" type="checkbox"
                  data-testid="excel-bps-auto-move-on-403" />
                <span class="text-sm">{{ t('admin.accounts.openai.excelBPSAutoMoveOn403') }}</span>
              </label>
              <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSAutoMoveOn403Desc') }}</p>
              <div v-if="excelBPSAutoMoveOn403" class="mt-2">
                <label :id="'field-' + fieldLabelScope + '-37'" class="input-label">{{ t('admin.accounts.openai.excelBPS403TargetGroup') }}</label>
                <Select :aria-labelledby="'field-' + fieldLabelScope + '-37'" v-model="excelBPS403TargetGroupID" :options="excelBPS403GroupOptions"
                  :aria-label="t('admin.accounts.openai.excelBPS403TargetGroup')"
                  data-testid="excel-bps-403-target-group" />
              </div>
            </div>
            <div v-if="excelBPSEnabled && proxyEditorMode === 'single'" class="mt-3">
              <label class="flex items-center gap-2">
                <input v-model="excelBPSMihomo" type="checkbox" data-testid="excel-bps-mihomo" />
                <span class="text-sm">{{ t('admin.accounts.openai.excelBPSMihomo') }}</span>
              </label>
              <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSMihomoDesc') }}</p>
              <div v-if="excelBPSMihomo" class="mt-2 flex flex-wrap items-center gap-4" role="radiogroup"
                :aria-label="t('admin.accounts.openai.excelBPSProxySource')">
                <span class="text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSProxySource') }}</span>
                <label class="flex items-center gap-1.5 text-sm">
                  <input v-model="excelBPSProxySource" type="radio" value="mihomo" data-testid="excel-bps-proxy-source-mihomo"
                    class="" />
                  {{ t('admin.accounts.openai.excelBPSProxySourceMihomo') }}
                </label>
                <label class="flex items-center gap-1.5 text-sm">
                  <input v-model="excelBPSProxySource" type="radio" value="ip_pool" data-testid="excel-bps-proxy-source-ip-pool"
                    class="" />
                  {{ t('admin.accounts.openai.excelBPSProxySourceIPPool') }}
                </label>
              </div>
              <p v-if="excelBPSMihomo && excelBPSProxySource === 'ip_pool'" class="mt-1 text-xs text-ink-muted">
                {{ t('admin.accounts.openai.excelBPSProxySourceIPPoolDesc') }}
              </p>
            </div>
            <div v-if="excelBPSEnabled" class="mt-3">
              <label class="flex items-center gap-2">
                <input v-model="excelBPSCacheCreationAsInput" type="checkbox"
                  data-testid="excel-bps-cache-creation-as-input" />
                <span class="text-sm">{{ t('admin.accounts.openai.excelBPSCacheCreationAsInput') }}</span>
              </label>
              <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.openai.excelBPSCacheCreationAsInputDesc') }}</p>
            </div>
          </div>

          <AccountAutoBPSSection v-if="autoBPSSupported && globalBpsEnabled" v-model:draft="autoBPS.draft.value" :groups="groups"
            :loading="autoBPS.loading.value" :load-error="autoBPS.loadError.value" :has-rule="!!autoBPS.rule.value"
            :conflicting-rule-id="autoBPS.conflictingRule.value?.id" />

          <OpenAIRoutingFields v-if="showOpenAISettings" v-model="openAI.routing" v-model:ws="openAI.protocol.ws"
            scope="edit" :type="editingAccount.type" />
          <OpenAIRequestTimezoneField v-else-if="editingAccount.platform === 'openai'" v-model="openAI.routing.timezone" />
          <OpenAIResponseFields v-if="editingAccount.platform === 'openai' && editingAccount.type === 'apikey'"
            v-model="openAI.protocol" v-model:backfill="openAI.images.backfill" editing :supported="editingAccount.extra?.openai_responses_supported" />
          <AnthropicKeySettings v-if="editingAccount.platform === 'anthropic' && editingAccount.type === 'apikey'" v-model="anthropic" />
          <AccountWebSearchField
            v-if="['anthropic', 'openai'].includes(editingAccount.platform) && editingAccount.type === 'apikey' && webSearch.available.value"
            v-model="webSearch.mode.value" />
          <CodexAccountFields v-if="showOpenAISettings && editingAccount.type !== 'apikey'" v-model="openAI.codex"
            scope="edit" :video="showVideoSettings" :fingerprint="editingAccount.type === 'oauth'">
            <template #tickets>
              <div v-if="codexTurnTickets.length">
                <label class="input-label mb-0">{{ t('admin.accounts.openai.codexTurnTicket') }}</label>
                <p class="mt-1 text-xs text-ink-muted">
                  {{ t('admin.accounts.openai.codexTurnTicketDesc') }}
                </p>
                <div class="mt-3 space-y-1.5">
                  <div v-for="ticket in codexTurnTickets" :key="ticket.model" class="flex items-center justify-between text-sm">
                    <span class="font-medium">{{ ticket.model }}</span>
                    <span v-if="ticket.ready" class="text-[var(--ritel-leaf-deep)]">
                      {{ t('admin.accounts.openai.codexTurnTicketReady', { time: formatCodexTicketRemaining(ticket.remaining_seconds) }) }}
                    </span>
                    <span v-else-if="ticket.blocked" class="text-[var(--ritel-gold-deep)]">
                      {{ t('admin.accounts.openai.codexTurnTicketPaused') }}
                    </span>
                    <span v-else class="text-ink-muted">{{ t('admin.accounts.openai.codexTurnTicketMissing') }}</span>
                    <div v-if="ticket.probe" class="ml-2 text-xs text-ink-muted">
                      {{ t('admin.accounts.openai.ticketProbe.' + ticket.probe.result) }} · HTTP {{ ticket.probe.http_status || '—' }}
                      <div>{{ formatDisplayTimestamp(ticket.probe.checked_at) }}</div>
                      <div v-if="ticket.probe.next_probe_at">{{ t('admin.accounts.openai.ticketProbeNext') }} {{ formatDisplayTimestamp(ticket.probe.next_probe_at) }}</div>
                      <div v-if="ticket.standby_expires_at">{{ t('admin.accounts.openai.ticketStandbyExpires') }} {{ formatDisplayTimestamp(ticket.standby_expires_at) }}</div>
                    </div>
                  </div>
                </div>
              </div>
            </template>
          </CodexAccountFields>
          <!-- OpenAI 订阅档位手动覆盖（Plus/Pro/Free），仅 OAuth 非影子账号 -->
          <div
            v-if="editingAccount?.platform === 'openai' && editingAccount?.type === 'oauth' && !isSparkShadow"

          >
            <div class="flex items-center justify-between gap-4">
              <div class="min-w-0">
                <label :id="'field-' + fieldLabelScope + '-caption-5'" class="input-label mb-0">{{ t('admin.accounts.openai.planType') }}</label>
                <p class="mt-1 text-xs text-ink-muted">
                  {{ t('admin.accounts.openai.planTypeDesc') }}
                </p>
              </div>
              <div class="w-44 flex-shrink-0">
                <Select :aria-labelledby="'field-' + fieldLabelScope + '-caption-5'" :aria-label="t('admin.accounts.openai.planType')" v-model="editPlanType" :options="planTypeOptions" />
              </div>
            </div>
          </div>

          <OpenAICompactFields v-if="showOpenAISettings" v-model="openAI.protocol.compact"
            v-model:mappings="openAICompactModelMappings" editing :extra="editingAccount.extra" />
      </AccountFormSection>
    </AccountFormLayout>
    </form>

    <template #footer>
      <div v-if="editingAccount" class="flex flex-wrap justify-end gap-3">
        <button @click="handleClose" type="button" class="btn btn-secondary">
          {{ t('common.cancel') }}
        </button>
        <button
          type="submit"
          form="edit-account-form"
          :disabled="submitting"
          class="btn btn-primary"
          data-testid="account-form-submit"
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
            ></circle>
            <path
              class="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            ></path>
          </svg>
          {{ submitting ? t('admin.accounts.updating') : t('common.update') }}
        </button>
      </div>
    </template>
  </BaseDialog>

  <!-- Mixed Channel Warning Dialog -->
  <ConfirmDialog
    :show="showMixedChannelWarning"
    :busy="mixed.busy.value"
    :title="t('admin.accounts.mixedChannelWarningTitle')"
    :message="mixed.message.value"
    :confirm-text="t('common.confirm')"
    :cancel-text="t('common.cancel')"
    :danger="true"
    @confirm="handleMixedChannelConfirm"
    @cancel="mixed.cancel"
  />

</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import AccountNumberField from './AccountNumberField.vue'
import { loadFactorOrNull } from './accountScheduling'
import AccountExpiryFields from './AccountExpiryFields.vue'
import ProviderModeFields from './ProviderModeFields.vue'
import ProviderProtocolFields from './ProviderProtocolFields.vue'
import ProviderEndpointFields from './ProviderEndpointFields.vue'
import ZhipuTeamFields from './ZhipuTeamFields.vue'
import { applyProviderRouting, nativeEndpoints, switchProviderMode } from './providerRouting'
import AccountQuotaSettings from './AccountQuotaSettings.vue'
import { useAccountQuotaForm } from './useAccountQuotaForm'
import { usesAnthropicQuota } from './accountQuotaSettings'
import AccountOptionToggle from './AccountOptionToggle.vue'
import AnthropicKeySettings from './AnthropicKeySettings.vue'
import AccountWebSearchField from './AccountWebSearchField.vue'
import { applyAnthropicKey, readAnthropicKey, useAccountWebSearch } from './accountApiKeyFields'
import CodexAccountFields from './CodexAccountFields.vue'
import OpenAIRoutingFields from './OpenAIRoutingFields.vue'
import OpenAIResponseFields from './OpenAIResponseFields.vue'
import OpenAICompactFields from './OpenAICompactFields.vue'
import OpenAIBillingFields from './OpenAIBillingFields.vue'
import { applyOpenAIEndpointCapabilities } from './openaiProtocolFields'
import { applyOpenAISettings, bypassesModelRestriction, readOpenAISettings } from './openaiAccountSettings'
import TempUnschedulableRulesEditor from './TempUnschedulableRulesEditor.vue'
import { useTempUnschedRules } from './tempUnschedulableRules'
import ModelRestrictionFields from './ModelRestrictionFields.vue'
import ModelMappingEditor from './ModelMappingEditor.vue'
import { useAccountModels } from './useAccountModels'
import CustomErrorCodesField from './CustomErrorCodesField.vue'
import BedrockCredentialFields from './BedrockCredentialFields.vue'
import { applyBedrockCredentials, readBedrockCredentials } from './bedrockCredentials'
import PoolModeFields from './PoolModeFields.vue'
import GeminiCacheFields from './GeminiCacheFields.vue'
import { readPoolMode, applyPoolMode, applyCustomErrorCodes, statusCodes } from './accountRetry'
import { formatTimestamp as formatDisplayTimestamp } from "@/utils/consoleDisplay"
import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import AppHeading from '@/components/common/AppHeading.vue'
import AccountFormLayout from './AccountFormLayout.vue'
import AccountFormSection from './AccountFormSection.vue'
import { useMixedChannelConfirmation } from './useMixedChannelConfirmation'
import GeminiUpstreamProtocolSettings from './GeminiUpstreamProtocolSettings.vue'
import { applyGeminiUpstreamProtocol, emptyGeminiProtocolURLs, geminiUpstreamPreview, readGeminiUpstreamProtocol, type GeminiUpstreamProtocol } from '@/utils/geminiUpstreamProtocol'
import UpstreamCostGuardCard from './UpstreamCostGuardCard.vue'
import { listPlatforms, platformDisplayName } from '@/constants/platformCatalog'
import { platformAccountDraft } from './accountPlatformChange'
import QwenCacheSettings from './QwenCacheSettings.vue'
import { applyQwenCacheSettings } from './qwenCacheSettings'
import OpenAIRequestTimezoneField from '@/components/account/OpenAIRequestTimezoneField.vue'
import ExtraImageModelsField from '@/components/account/ExtraImageModelsField.vue'
import SIWCAccountSettings from './SIWCAccountSettings.vue'
import OpenAIAuthConnections from './OpenAIAuthConnections.vue'
import ExcelBPSCredentialStatus from './ExcelBPSCredentialStatus.vue'
import { DEFAULT_ACCOUNT_COST_MULTIPLIER, isValidAccountCostMultiplier, readAccountCostMultiplier } from '@/utils/accountCost'

import { ref, shallowRef, reactive, computed, watch, nextTick, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import ExcelBPSModeSwitches from './ExcelBPSModeSwitches.vue'
import ExcelBPSSearchOptions from './ExcelBPSSearchOptions.vue'
import type { ExcelBPSMode } from '@/utils/excelBPSDefaults'
import { useExcelBPSDefaults } from '@/composables/useExcelBPSDefaults'
import { DEFAULT_BPS_RECOVERY_INTERVAL_MINUTES, MAX_BPS_RECOVERY_INTERVAL_MINUTES, isValidBPSRecoveryInterval, bpsRecoveryIntervalOrDefault } from '@/utils/excelBPSRecovery'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import GatewayAccountFields from './GatewayAccountFields.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import ProbePenaltySettings from './ProbePenaltySettings.vue'
import OpenAIProxySettings from '@/components/account/OpenAIProxySettings.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'

import { adminAPI } from '@/api/admin'
import SchedulingThresholdFields from './SchedulingThresholdFields.vue'
import {
  ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY, MAX_THRESHOLD,
  clampAccountSchedulingThresholdOverride, supportsAccountSchedulingThresholdOverridePlatform,
  normalizeAccountSchedulingThresholdOverride,
} from './schedulingThreshold'
import { useAccountAutoBPS } from '@/composables/useAccountAutoBPS'
import type {
  Account,
  Proxy,
  AdminGroup,
  Group,
  OllamaCloudUsageState,
  GrokMediaEligibilityMode,
  GrokMediaEligibilityState,
  GrokModelDiagnostics,
  OpenCodeGoUsageState,
  OpenCodeGoUsageWindow
} from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import AccountUpstreamChannelBinding from './AccountUpstreamChannelBinding.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Select from '@/components/common/Select.vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import UpstreamRequestIdHeaderField from '@/components/account/UpstreamRequestIdHeaderField.vue'
import UpstreamGroupSyncButton from '@/components/account/UpstreamGroupSyncButton.vue'
import Toggle from '@/components/common/Toggle.vue'
import PoolErrorGuardFields from './PoolErrorGuardFields.vue'
import { readPoolErrorGuard, validPoolErrorGuard, applyPoolErrorGuard } from '@/utils/poolErrorGuard'
import { applyAccountRPMSettings } from '@/components/account/accountRpm'
import Icon from '@/components/icons/Icon.vue'
import ProxySelector from '@/components/common/ProxySelector.vue'
import ProxyAdBanner from '@/components/common/ProxyAdBanner.vue'
import GroupSelector from '@/components/common/GroupSelector.vue'
import ModelWhitelistSelector from '@/components/account/ModelWhitelistSelector.vue'
import GatewayModelSettings from '@/components/account/GatewayModelSettings.vue'
import AccountGroupModelLimits from '@/components/account/AccountGroupModelLimits.vue'
import AccountAutoBPSSection from '@/components/account/AccountAutoBPSSection.vue'
import {
  buildGroupAllowedModelsPayload,
  groupAllowedModelsFromAccount,
  type GroupAllowedModels
} from '@/components/account/groupAllowedModels'
import GrokModelDiagnosticsPanel from '@/components/account/GrokModelDiagnosticsPanel.vue'
import GrokBaseUrlPresets from '@/components/account/GrokBaseUrlPresets.vue'
import CnBaseUrlPresets from '@/components/account/CnBaseUrlPresets.vue'
import {
  applyExplicitCacheUpstreamCredentials,
  isOfficialGeminiBaseUrl,
  normalizeExplicitCacheUpstreamMaxTTL
} from '@/utils/geminiExplicitCache'
import OpenCodeGoProtocolRulesEditor from '@/components/account/OpenCodeGoProtocolRulesEditor.vue'
import AccountHeaderFields from './AccountHeaderFields.vue'
import GrokOAuthEndpoint from './GrokOAuthEndpoint.vue'
import { readHeaders, headerError, writeHeaders, readGrokEndpoint, grokUpstreamError, applyGrokUpstream } from './accountUpstreamFields'
import OllamaCloudUsageSettings from '@/components/account/OllamaCloudUsageSettings.vue'
import {
  applyAntigravityProjectID,
  applyInterceptWarmup,
  applyPlanType,
  buildPlanTypeOptions,
  cloneOpenCodeGoProtocolRules,
  defaultProviderApiProtocol,
  defaultProviderProtocolRules,
  isMultiProtocolApiKeyPlatform,
  parseOllamaMonthlyCreditUsd,
  parseOpenCodeGoProtocolRules,
  providerRoutesByModel,
  resolveProviderAccountMode,
  readPlanType,
  resolveOpenCodeAccountMode,
  isCustomGrokBaseUrl,
  isHeaderOverrideCapable,
  cnSupportsNativeResponses,
  defaultCNAdaptiveBaseUrls,
  defaultCNBaseUrl,
  isCNProviderPlatform,
  type CnAccountMode,
  type CnApiProtocol,
  type CnNativeApiProtocol,
  type CnProviderPlatform,
  type OpenCodeAccountMode,
  type OpenCodeGoProtocolRule
} from '@/components/account/credentialsBuilder'
import { isVideoOAuthIdentity } from '@/utils/codexVideoRead'
import { extractApiErrorMessage, extractI18nErrorMessage } from '@/utils/apiError'
import { supportsAccountQuota } from '@/utils/accountQuota'
import { allSelectedGroupsEnableLongContextPricing } from '@/components/account/longContextBilling'
import { DEFAULT_EXCEL_BPS_MODELS, VERTEX_LOCATION_OPTIONS } from '@/constants/account'
import {
  getPresetMappingsByPlatform,
  buildModelMappingObject,
  reconcileUpstreamModelMapping,
  type ModelMappingEntry
} from '@/composables/useModelWhitelist'

interface Props {
  show: boolean
  account: Account | null
  proxies: Proxy[]
  proxiesLoading?: boolean
  proxiesLoadError?: boolean
  groups: AdminGroup[]
}

const props = defineProps<Props>()
// Keep the persisted prop intact while all platform-specific form sections use
// the same draft. Cancel/reopen restores the source account.
const editingAccount = shallowRef<Account | null>(props.account)
const domesticRouteAutoSchedule = ref(false)
const supportsDomesticRouteProbe = computed(() => {
  const a = editingAccount.value
  return a?.type === 'apikey' && (a.platform === 'qwen' || isCNProviderPlatform(a.platform))
})
const platformChanged = computed(() => editingAccount.value?.platform !== props.account?.platform)
const platformOptions = computed(() => {
  const source = props.account
  if (!source) return []
  const authMode = source.credentials?.auth_mode
  const portableServiceAccount = authMode === undefined ||
    (typeof authMode === 'string' && authMode.trim() === 'service_account')
  const candidates = source.parent_account_id != null ? [] : listPlatforms().filter(spec =>
    source.type === 'apikey' ? spec.id !== 'antigravity' :
      source.type === 'service_account' && portableServiceAccount && ['anthropic', 'gemini'].includes(source.platform) && ['anthropic', 'gemini'].includes(spec.id)
  )
  if (!candidates.some(spec => spec.id === source.platform)) {
    return [{ value: source.platform, label: platformDisplayName(source.platform) }]
  }
  return candidates.map(spec => ({ value: spec.id, label: spec.display_name }))
})
const emit = defineEmits<{
  close: []
  'retry-proxies': []
  updated: [account: Account]
}>()

const { t } = useI18n()
const siwcEnabled = ref(false)
const appStore = useAppStore()
const authStore = useAuthStore()
const gatewayKind = ref<'sub2api' | 'new_api'>('sub2api')
const globalBpsEnabled = computed(() => appStore.cachedPublicSettings?.excel_bps_enabled !== false)
const globalPrismEnabled = computed(() => appStore.cachedPublicSettings?.prism_browser_enabled === true)

const selectableGroups = computed(() => {
  const groups = new Map<number, Group>(props.groups.map(group => [group.id, group]))
  const assignedIds = new Set(editingAccount.value?.group_ids ?? [])
  for (const group of editingAccount.value?.groups ?? []) {
    if (assignedIds.has(group.id) && !groups.has(group.id)) {
      groups.set(group.id, group)
    }
  }
  return Array.from(groups.values())
})

// 各分组内的可用模型限制，按当前勾选的分组顺序展示
const groupAllowedModels = ref<GroupAllowedModels>({})
const groupsForModelLimits = computed(() => {
  const byId = new Map(selectableGroups.value.map(group => [group.id, group]))
  return form.group_ids.flatMap(id => {
    const group = byId.get(id)
    return group ? [{ id: group.id, name: group.name }] : []
  })
})

// Spark 影子账号(parent_account_id 非空):代理恒继承母账号,不可独立编辑(外审 B/P1),
// 故隐藏代理选择器。
const isSparkShadow = computed(() => editingAccount.value?.parent_account_id != null)

// 「降智后自动开启 BPS」与后端 QualityBPSEligible 一致：只有普通 ChatGPT OAuth 母账号（不含 PAT、Agent Identity）。
const autoBPS = useAccountAutoBPS()
const proxyEditorMode = ref<'single' | 'request'>('single')
const proxyList = ref<number[]>([])
const storedProxyList = computed(() => {
  const extra = editingAccount.value?.extra ?? {}
  const unified = Object.prototype.hasOwnProperty.call(extra, 'openai_proxy_mode')
  const request = (unified ? extra.openai_proxy_mode : extra.openai_excel_bps_proxy_mode) === 'request'
  const ids = unified ? extra.openai_proxy_ids : extra.openai_excel_bps_proxy_ids
  return { request, ids: Array.isArray(ids) ? [...new Set(ids.filter((id): id is number => Number.isSafeInteger(id) && id > 0))] : [] }
})
const autoBPSSupported = computed(() => {
  const account = editingAccount.value
  if (account?.platform !== 'openai' || account.type !== 'oauth' || isSparkShadow.value) return false
  const credentials = (account.credentials ?? {}) as Record<string, unknown>
  const modes = [credentials.auth_mode, credentials.openai_auth_mode].map(mode => String(mode ?? '').trim().toLowerCase())
  return !modes.some(mode => mode === 'agentidentity' || mode === 'personalaccesstoken' || mode === 'personal_access_token')
})
watch(() => [props.show, editingAccount.value?.id, autoBPSSupported.value] as const, ([show, id, supported]) => {
  if (show && id && supported) void autoBPS.load(id)
  else autoBPS.reset()
}, { immediate: true })

const codexTurnTickets = computed(() => editingAccount.value?.codex_turn_tickets ?? [])

function formatCodexTicketRemaining(seconds: number) {
  const total = Math.max(0, Math.floor(seconds || 0))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}m${String(s).padStart(2, '0')}s`
}

const hideAccountLongContextBilling = computed(() => {
  return allSelectedGroupsEnableLongContextPricing(form.group_ids, props.groups)
})

const handleOllamaCloudUsageUpdated = (state: OllamaCloudUsageState) => {
  if (platformChanged.value) return
  if (editingAccount.value) emit('updated', { ...editingAccount.value, ollama_cloud_usage: state })
}

// OpenCode Go usage panel state
const opencodeGoState = ref<OpenCodeGoUsageState | null>(editingAccount.value?.opencode_go_usage ?? null)
const opencodeGoLoading = ref(false)
const opencodeGoSaving = ref(false)
const opencodeGoRefreshing = ref(false)
const opencodeGoSnapshot = computed(() => opencodeGoState.value?.snapshot)
const opencodeGoStatusOk = computed(() => opencodeGoSnapshot.value?.status === 'ok')
const opencodeGoStatusLabel = computed(() => {
  if (!opencodeGoSnapshot.value) return t('admin.accounts.opencodeGo.notRefreshed')
  if (opencodeGoSnapshot.value.status === 'unauthorized') return t('admin.accounts.opencodeGo.unauthorized')
  if (opencodeGoSnapshot.value.status === 'failed') return t('admin.accounts.opencodeGo.failed')
  return t('admin.accounts.opencodeGo.ok')
})
const opencodeGoFormatPercent = (value?: number) => typeof value === 'number' && Number.isFinite(value)
  ? `${value.toFixed(value % 1 ? 1 : 0)}%`
  : '-'
const opencodeGoFormatDate = (value?: string) => {
  if (!value) return '-'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : formatDisplayTimestamp(date)
}
const opencodeGoWindowSummary = (window?: OpenCodeGoUsageWindow) => {
  if (!window) return '-'
  const reset = window.resets_at ? opencodeGoFormatDate(window.resets_at) : null
  return reset
    ? t('admin.accounts.opencodeGo.windowWithReset', { percent: opencodeGoFormatPercent(window.percent), reset })
    : opencodeGoFormatPercent(window.percent)
}

const applyOpenCodeGoState = (next: OpenCodeGoUsageState) => {
  if (platformChanged.value) return
  opencodeGoState.value = next
  if (editingAccount.value) emit('updated', { ...editingAccount.value, opencode_go_usage: next })
}

const loadOpenCodeGoUsage = async () => {
    opencodeGoLoading.value = true
  try {
    applyOpenCodeGoState(await adminAPI.accounts.getOpenCodeGoUsage(editingAccount.value!.id))
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('admin.accounts.opencodeGo.loadFailed')))
  } finally {
    opencodeGoLoading.value = false
  }
}

const setOpenCodeGoAutoRefresh = async (enabled: boolean) => {
  opencodeGoSaving.value = true
  try {
    applyOpenCodeGoState(await adminAPI.accounts.setOpenCodeGoUsageAutoRefresh(editingAccount.value!.id, enabled))
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('admin.accounts.opencodeGo.autoRefreshFailed')))
  } finally {
    opencodeGoSaving.value = false
  }
}

const refreshOpenCodeGoUsage = async () => {
    opencodeGoRefreshing.value = true
  try {
    applyOpenCodeGoState(await adminAPI.accounts.refreshOpenCodeGoUsage(editingAccount.value!.id))
    appStore.showSuccess(t('admin.accounts.opencodeGo.refreshSuccess'))
  } catch (error) {
    appStore.showError(extractI18nErrorMessage(
      error,
      t,
      'admin.accounts.opencodeGo.errors',
      t('admin.accounts.opencodeGo.refreshFailed')
    ))
  } finally {
    opencodeGoRefreshing.value = false
  }
}

watch(() => editingAccount.value?.id, () => {
  opencodeGoState.value = editingAccount.value?.opencode_go_usage ?? null
  if (opencodeGoState.value && !opencodeGoState.value.snapshot) void loadOpenCodeGoUsage()
})

onMounted(() => {
  if (opencodeGoState.value && !opencodeGoState.value.snapshot) void loadOpenCodeGoUsage()
})

// Platform-specific hint for Base URL
const baseUrlHint = computed(() => {
  if (!editingAccount.value) return t('admin.accounts.baseUrlHint')
  if (editingAccount.value.platform === 'openai') return t('admin.accounts.openai.baseUrlHint')
  if (editingAccount.value.platform === 'gemini') return t(geminiUpstreamProtocol.value === 'gemini' && !requiresGeminiNativeBaseUrl.value ? 'admin.accounts.gemini.baseUrlHint' : 'admin.accounts.upstream.pleaseEnterBaseUrl')
  if (editingAccount.value.platform === 'grok') return ''
  return t('admin.accounts.baseUrlHint')
})

const antigravityPresetMappings = computed(() => getPresetMappingsByPlatform('antigravity'))

// State
const submitting = ref(false)
const geminiUpstreamProtocol = ref<GeminiUpstreamProtocol>('gemini')
const geminiUpstreamURLs = ref(emptyGeminiProtocolURLs())
const editBaseUrl = ref('https://api.anthropic.com')
const editApiKey = ref('')
const prismBrowserEnabled = ref(false)
const prismSupportedModels = ['gpt-6.1-sol', 'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-6-luna']
const prismBrowserModels = ref<string[]>([...prismSupportedModels])

// ── 国产供应商（Kimi / Zhipu / DeepSeek）account_mode / api_protocol 编辑 ──
// account_mode 决定额度/余额监控路径，api_protocol 决定转发端点与格式；
// 二者均可修正（早期创建的账号可能存错默认值），切换时重置 base_url 预置。
// 覆盖全部多协议 API Key 供应商（国产厂商、OpenCode 与走通用表单的供应商）。
const isCNApiKeyAccount = computed(
  () => editingAccount.value?.type === 'apikey' && isMultiProtocolApiKeyPlatform(editingAccount.value.platform)
)
// 前端没有专属界面、走通用表单的多协议供应商：模式 / 协议 / 默认端点来自 profile。
const isGenericMultiProtocolAccount = computed(
  () =>
    isCNApiKeyAccount.value &&
    !isCNProviderPlatform(editingAccount.value?.platform ?? '') &&
    editingAccount.value?.platform !== 'opencode_go'
)
// Ollama Cloud credits 模式的月度信用额度（USD）输入；仅 credits 模式写入凭据。
const editOllamaMonthlyCreditUsd = ref('60')
const isOllamaCreditsAccount = computed(
  () => isGenericMultiProtocolAccount.value && editingAccount.value?.platform === 'ollama_cloud' && editAccountMode.value === 'ollama_credits'
)
// CnBaseUrlPresets 的 platform prop 是平台字面量联合类型，模板里不能写
// `as` 断言（其中的 `|` 会被 eslint 误判为 Vue2 filter 语法），经此 computed 传递。
const cnPresetPlatform = computed<CnProviderPlatform>(() => {
  const platform = editingAccount.value?.platform
  if (isCNProviderPlatform(platform ?? '')) {
    return platform as CnProviderPlatform
  }
  return 'kimi'
})
const adaptivePresetPlatform = computed<string>(() => {
  if (isCNApiKeyAccount.value) return editingAccount.value!.platform
  return cnPresetPlatform.value
})
const editApiProtocol = ref<CnApiProtocol>('adaptive')
const editOpenCodeGoProtocolRules = ref<OpenCodeGoProtocolRule[]>(cloneOpenCodeGoProtocolRules())
// 多协议供应商（国产厂商与走通用表单的供应商）的接入模式；OpenCode 用 editOpenCodeAccountMode。
const editAccountMode = ref<string>('payg')
const editOpenCodeAccountMode = ref<OpenCodeAccountMode>('go')
// 国产厂商的接入模式只有 payg / coding。
const cnPresetMode = computed<CnAccountMode>(() => (editAccountMode.value === 'coding' ? 'coding' : 'payg'))
function currentOpenCodeOrCNMode(): string {
  return editingAccount.value?.platform === 'opencode_go' ? editOpenCodeAccountMode.value : editAccountMode.value
}
// 智谱团队版 Coding Plan：组织/项目 ID，写入 credentials 供额度探测切换团队端点
const editZhipuOrganization = ref('')
const editZhipuProject = ref('')
const editAdaptiveBaseUrls = ref<Record<CnNativeApiProtocol, string>>({
  chat_completions: '',
  anthropic: '',
  responses: ''
})
// 回填窗口标志：syncFormFromAccount 会同步改写 editAccountMode / editApiProtocol，
// 而 watcher（pre-flush）在同步代码执行完之后才触发——若不抑制，会把刚恢复的
// 存储版 base_url（可能是用户自定义/中转地址）覆盖为官方预设并在下次保存时持久化。
// nextTick 后解除，此后用户主动切换模式/协议仍正常联动重置。
const syncingForm = ref(false)
const editAdaptiveProtocolOptions = computed(() => nativeEndpoints(editingAccount.value?.platform ?? '', currentOpenCodeOrCNMode()))
watch(editApiProtocol, (protocol, previousProtocol) => {
  if (!isCNApiKeyAccount.value || syncingForm.value) return
  if (protocol === 'adaptive') {
    const defaults = defaultCNAdaptiveBaseUrls(adaptivePresetPlatform.value, currentOpenCodeOrCNMode())
    for (const item of editAdaptiveProtocolOptions.value) {
      if (!editAdaptiveBaseUrls.value[item.value]) editAdaptiveBaseUrls.value[item.value] = defaults[item.value]
    }
    if (previousProtocol !== 'adaptive' && editBaseUrl.value.trim()) {
      editAdaptiveBaseUrls.value[previousProtocol] = editBaseUrl.value.trim()
    }
    editBaseUrl.value = editAdaptiveBaseUrls.value.chat_completions
    return
  }
  if (previousProtocol === 'adaptive') {
    editBaseUrl.value = editAdaptiveBaseUrls.value[protocol] ||
      defaultCNBaseUrl(editingAccount.value!.platform, currentOpenCodeOrCNMode(), protocol)
    return
  }
  const previousDefault = defaultCNBaseUrl(editingAccount.value!.platform, currentOpenCodeOrCNMode(), previousProtocol)
  const nextDefault = defaultCNBaseUrl(editingAccount.value!.platform, currentOpenCodeOrCNMode(), protocol)
  if (!editBaseUrl.value.trim() || editBaseUrl.value.trim() === previousDefault) {
    editBaseUrl.value = nextDefault
  }
})
watch(editAccountMode, (mode, previousMode) => {
  if (!isCNApiKeyAccount.value || syncingForm.value) return
  if (editingAccount.value?.platform === 'opencode_go') return
  // 供应商没有的接入模式（如 deepseek 无 coding 套餐）防御性回退默认模式（UI 已隐藏该选项）。
  const effectiveMode = resolveProviderAccountMode(editingAccount.value!.platform, mode)
  if (effectiveMode !== mode) {
    editAccountMode.value = effectiveMode
    return
  }
  changeMode(previousMode)
})
watch(editOpenCodeAccountMode, (_, previous) => {
  if (!syncingForm.value && isCNApiKeyAccount.value && editingAccount.value?.platform === 'opencode_go') changeMode(previous)
})
function providerRoute() {
  return {
    platform: editingAccount.value!.platform, mode: currentOpenCodeOrCNMode(), protocol: editApiProtocol.value,
    baseUrl: editBaseUrl.value, endpoints: editAdaptiveBaseUrls.value, rules: editOpenCodeGoProtocolRules.value
  }
}
function changeMode(previous: string) {
  const next = switchProviderMode(providerRoute(), previous, true)
  editAdaptiveBaseUrls.value = next.endpoints
  editBaseUrl.value = next.baseUrl
  editOpenCodeGoProtocolRules.value = next.rules
}
// 点击预设端点：回填 base url 与对应模式/协议。
function onCnPresetSelect(preset: { mode: CnAccountMode; protocol: CnApiProtocol; url: string }) {
  editAccountMode.value = preset.mode
  editApiProtocol.value = preset.protocol
  editBaseUrl.value = preset.url
}
const bedrock = ref(readBedrockCredentials())
const editVertexProjectId = ref('')
const editVertexClientEmail = ref('')
const editVertexLocation = ref('us-central1')
const editVertexApiKey = ref('')
const isVertexAPIKeyMode = computed(() =>
  editingAccount.value?.platform === 'gemini' &&
  editingAccount.value?.type === 'service_account' &&
  (editingAccount.value?.credentials as Record<string, unknown>)?.auth_mode === 'apikey'
)
const {
  modelRestrictionMode, allowedModels, modelMappings, openAICompactModelMappings,
  buildModelRestrictionMapping, writeModelMappings, loadModelRestrictionFromMapping
} = useAccountModels('combined')
const openaiModelAliases = ref(false)
const releaseInitialModelSelection = ref(false)
const GROK_SKIP_FORBIDDEN_PAUSE_EXTRA_KEY = 'grok_skip_forbidden_pause'
const GROK_SKIP_SERVER_ERROR_PAUSE_EXTRA_KEY = 'grok_skip_server_error_pause'
const GROK_CLIENT_TOOL_CACHE_EXTRA_KEY = 'grok_client_tool_cache_enabled'
const poolMode = ref(readPoolMode())
const poolErrorGuard = ref(readPoolErrorGuard())
const explicitCacheUpstreamEnabled = ref(false)
const explicitCacheUpstreamMaxTTL = ref<string | number>('')
const customErrorCodesEnabled = ref(false)
const selectedErrorCodes = ref<number[]>([])
const headers = ref(readHeaders())
const grokEndpoint = ref(readGrokEndpoint())
const qwenSessionCache = ref(false)
const qwenStrictAffinity = ref(false)
const setQwenBaseUrl = (value: string) => {
  editBaseUrl.value = value
  editAdaptiveBaseUrls.value.chat_completions = value
}

// 身份上报变量仅 api_key 账号可用：OAuth 订阅上游不能收到网关用户身份
const headerOverrideAllowVariables = computed(() => props.account?.type === 'apikey')
const headerOverrideCapable = computed(
  () => !!editingAccount.value && isHeaderOverrideCapable(editingAccount.value.platform, editingAccount.value.type)
)

const grokSkipForbiddenPause = ref(false)
const grokSkipServerErrorPause = ref(false)
const grokDiagnostics = ref<GrokModelDiagnostics | null>(null)
const diagnosticsLoading = ref(false)
const diagnosticsRefreshFailed = ref(false)
const grokDiagnosticsSyncing = ref(false)
let diagnosticsGeneration = 0
let grokDiagnosticsSyncVersion = 0
const GROK_API_KEY_DEFAULT_BASE_URL = 'https://api.x.ai/v1'

function normalizedGrokMapping(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  const mapping: Record<string, string> = {}
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw !== 'string') continue
    const from = key.trim()
    const to = raw.trim()
    if (!from || !to) continue
    mapping[from] = to
  }
  return mapping
}

function sameGrokMapping(left: Record<string, string>, right: Record<string, string>): boolean {
  const leftKeys = Object.keys(left).sort()
  const rightKeys = Object.keys(right).sort()
  return leftKeys.length === rightKeys.length
    && leftKeys.every((key, index) => key === rightKeys[index] && left[key] === right[key])
}

const grokDiagnosticsDirty = computed(() => {
  if (editingAccount.value?.platform !== 'grok') return false
  const credentials = (editingAccount.value.credentials as Record<string, unknown> | undefined) || {}
  if (!sameGrokMapping(normalizedGrokMapping(credentials.model_mapping), normalizedGrokMapping(buildModelRestrictionMapping()))) {
    return true
  }

  const savedBase = typeof credentials.base_url === 'string' ? credentials.base_url.trim() : ''
  if (editingAccount.value.type === 'oauth') {
    const savedCustom = isCustomGrokBaseUrl(savedBase)
    if (grokEndpoint.value.enabled !== savedCustom) return true
    return grokEndpoint.value.enabled && grokEndpoint.value.url.trim() !== savedBase
  }
  if (editingAccount.value.type === 'apikey') {
    const savedEffective = savedBase || GROK_API_KEY_DEFAULT_BASE_URL
    const current = editBaseUrl.value.trim() || GROK_API_KEY_DEFAULT_BASE_URL
    return current !== savedEffective
  }
  return false
})

const resetGrokDiagnostics = () => {
  diagnosticsGeneration += 1
  grokDiagnosticsSyncVersion += 1
  grokDiagnostics.value = null
  diagnosticsLoading.value = false
  diagnosticsRefreshFailed.value = false
  grokDiagnosticsSyncing.value = false
}

const refreshGrokDiagnostics = async () => {
  const id = editingAccount.value?.id
  if (platformChanged.value || !props.show || editingAccount.value?.platform !== 'grok' || !id) return
  const generation = ++diagnosticsGeneration
  diagnosticsLoading.value = true
  diagnosticsRefreshFailed.value = false
  try {
    const fresh = await adminAPI.accounts.getById(id)
    if (generation !== diagnosticsGeneration || !props.show || editingAccount.value?.id !== id) return
    grokDiagnostics.value = fresh.grok_model_diagnostics ?? null
  } catch {
    if (generation === diagnosticsGeneration) diagnosticsRefreshFailed.value = true
  } finally {
    if (generation === diagnosticsGeneration) diagnosticsLoading.value = false
  }
}

const syncGrokDiagnostics = async () => {
  const id = editingAccount.value?.id
  if (platformChanged.value || !props.show || editingAccount.value?.platform !== 'grok' || !id || grokDiagnosticsSyncing.value) return
  const syncVersion = grokDiagnosticsSyncVersion
  grokDiagnosticsSyncing.value = true
  try {
    const result = await adminAPI.accounts.syncUpstreamModels(id)
    if (syncVersion !== grokDiagnosticsSyncVersion || !props.show || editingAccount.value?.id !== id) return
    const warnings = result.warnings ?? []
    if (result.discovery_source === 'configured_fallback') {
      appStore.showWarning(t('admin.accounts.grokModelDiagnostics.configuredFallback'))
    }
    const hasIncompleteMetadata = warnings.some((warning) => warning.code === 'upstream_model_metadata_incomplete')
    const hasPartialMetadata = warnings.some((warning) => warning.code === 'upstream_model_metadata_partial')
    if (hasIncompleteMetadata) {
      appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataIncomplete'))
    } else if (hasPartialMetadata) {
      appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataPartial'))
    }
  } catch (error) {
    if (syncVersion !== grokDiagnosticsSyncVersion || !props.show || editingAccount.value?.id !== id) return
    const message = extractApiErrorMessage(error, t('admin.accounts.syncUpstreamModelsFailed'))
    appStore.showError(t('admin.accounts.syncUpstreamModelsError', { message }))
  } finally {
    if (syncVersion === grokDiagnosticsSyncVersion && props.show && editingAccount.value?.id === id) {
      grokDiagnosticsSyncing.value = false
      await refreshGrokDiagnostics()
    }
  }
}

const activeGrokWhitelist = ref<InstanceType<typeof ModelWhitelistSelector> | null>(null)
const isGrokCatalogSyncing = computed(() => grokDiagnosticsSyncing.value
  || Boolean(activeGrokWhitelist.value?.isSyncingUpstream))
const requestGrokCatalogSync = async () => {
  if (platformChanged.value || !props.show || editingAccount.value?.platform !== 'grok' || !editingAccount.value.id
      || diagnosticsLoading.value || isGrokCatalogSyncing.value) return
  const mode = modelRestrictionMode.value
  const selector = activeGrokWhitelist.value
  if (mode === 'whitelist') {
    if (!selector) return
    await selector.syncUpstreamModels()
    return
  }
  await syncGrokDiagnostics()
}

watch(
  [() => props.show, () => editingAccount.value?.id, () => editingAccount.value?.platform],
  ([show, id, platform], previous) => {
    const wasShow = previous?.[0]
    const previousId = previous?.[1]
    if (platformChanged.value || !show || platform !== 'grok' || !id) {
      resetGrokDiagnostics()
      return
    }
    if (!wasShow || id !== previousId) {
      resetGrokDiagnostics()
      void refreshGrokDiagnostics()
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  resetGrokDiagnostics()
})

// Grok Free OAuth accounts use client-tool prompt caching by default. Keep an
// explicit false in the account extra as the opt-out signal.
const grokClientToolCacheEnabled = ref(true)
const isGrokOAuthAccount = computed(
  () => editingAccount.value?.platform === 'grok' && editingAccount.value?.type === 'oauth'
)
const grokMediaEligibilityMode = ref<GrokMediaEligibilityMode>('auto')
const grokMediaEligibilityInitialMode = ref<GrokMediaEligibilityMode>('auto')
const grokMediaEligibilityState = ref<GrokMediaEligibilityState | null>(null)
const grokMediaEligibilityLoading = ref(false)
const grokMediaEligibilityError = ref('')
let grokMediaEligibilityRequestVersion = 0

const modeFromGrokMediaExtra = (extra: Record<string, unknown> | undefined): GrokMediaEligibilityMode => {
  if (extra?.grok_media_eligible === true) return 'enabled'
  if (extra?.grok_media_eligible === false) return 'disabled'
  return 'auto'
}

const loadGrokMediaEligibility = async (accountID: number): Promise<GrokMediaEligibilityState | null> => {
  if (!isGrokOAuthAccount.value || typeof adminAPI.accounts.getGrokMediaEligibility !== 'function') {
    return null
  }
  const requestVersion = ++grokMediaEligibilityRequestVersion
  grokMediaEligibilityLoading.value = true
  grokMediaEligibilityError.value = ''
  try {
    const state = await adminAPI.accounts.getGrokMediaEligibility(accountID)
    if (requestVersion !== grokMediaEligibilityRequestVersion) return null
    grokMediaEligibilityState.value = state
    grokMediaEligibilityMode.value = state.mode
    grokMediaEligibilityInitialMode.value = state.mode
    return state
  } catch (error: any) {
    if (requestVersion !== grokMediaEligibilityRequestVersion) return null
    grokMediaEligibilityError.value = error?.message || t('admin.accounts.grokMediaEligibility.loadFailed')
    return null
  } finally {
    if (requestVersion === grokMediaEligibilityRequestVersion) {
      grokMediaEligibilityLoading.value = false
    }
  }
}

const interceptWarmupRequests = ref(false)
const autoPauseOnExpired = ref(false)
const autoPause5hThreshold = ref<number | null>(null)
const autoPause7dThreshold = ref<number | null>(null)
const autoPause5hDisabled = ref(false)
const autoPause7dDisabled = ref(false)
const autoResetCreditEnabled = ref(false)
const autoResetCredit5hSelected = ref(true)
const autoResetCredit7dSelected = ref(true)
const autoResetCredit5hThreshold = ref(100)
const autoResetCredit7dThreshold = ref(100)
const isValidAutoResetThreshold = (value: number) => Number.isFinite(value) && (value === 0 || (value >= 0.1 && value <= 100))
const upstreamGroupSyncEnabled = ref(false)
function setUpstreamGroupSync(enabled: boolean) {
  upstreamGroupSyncEnabled.value = enabled
  if (enabled) upstreamBillingAutoProbeEnabled.value = true
}
const upstreamBillingAutoProbeEnabled = ref(false)
const upstreamBillingRateSyncEnabled = ref(false)
const isNewAPIUpstream = computed(() => editingAccount.value?.extra?.upstream_billing_provider === 'new_api')
const mixedScheduling = ref(false) // For antigravity accounts: enable mixed scheduling
// 上游ID：直接上游声明请求标识的响应头名，留空不记录。
const upstreamRequestIdHeader = ref('')
const readUpstreamRequestIdHeader = (extra: unknown): string => {
  const value = (extra as Record<string, unknown> | undefined)?.upstream_request_id_header
  return typeof value === 'string' ? value : ''
}
const allowOverages = ref(false) // For antigravity accounts: enable AI Credits overages
const antigravityProjectId = ref('')
const antigravityModelMappings = ref<ModelMappingEntry[]>([])
const isSyncingAntigravityUpstream = ref(false)
let antigravityUpstreamSyncVersion = 0
const { tempUnschedEnabled, tempUnschedRules, loadTempUnschedRules, applyTempUnschedConfig } = useTempUnschedRules()
const accountSchedulingThresholdOverrideEnabled = ref(false)
const accountSchedulingThresholdOverrideValue = ref<number>(MAX_THRESHOLD)
const supportsAccountSchedulingThresholdOverride = computed(
  () => supportsAccountSchedulingThresholdOverridePlatform(editingAccount.value?.platform) && !isOllamaCreditsAccount.value
)


const baseRpm = ref<number | null>(null)

// OpenAI 自动透传开关（OAuth/API Key）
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
const excelBPS403RecoveryPending = computed(() => editingAccount.value?.extra?.openai_excel_bps !== true && typeof editingAccount.value?.extra?.openai_excel_bps_403_disabled_at === 'string')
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
  context: () => JSON.stringify([props.show, editingAccount.value?.id, authStore.user?.id, authStore.isObserver]),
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
const openAI = ref(readOpenAISettings())
const anthropic = ref(readAnthropicKey())
const quota = useAccountQuotaForm()
const webSearch = useAccountWebSearch()
watch(editBaseUrl, () => { openAI.value.billing.ignoreDowngrade = false }, { flush: 'sync' })
const showOpenAISettings = computed(() => editingAccount.value?.platform === 'openai' &&
  ['oauth', 'setup-token', 'apikey'].includes(editingAccount.value.type))
const editPlanType = ref<string>('')
const showVideoSettings = computed(() => !!editingAccount.value && isVideoOAuthIdentity(editingAccount.value)
  && !openAI.value.routing.passthrough && !siwcEnabled.value && !prismBrowserEnabled.value && !excelBPSEnabled.value)

type CodexImageToolMode = 'inherit' | 'enabled' | 'disabled' | 'block'
const codexImageToolMode = ref<CodexImageToolMode>('inherit')
const codexImageToolOptions = computed<Array<{
  value: CodexImageToolMode
  label: string
  description: string
  selectedCardClass: string
  selectedDotClass: string
}>>(() => [
  {
    value: 'inherit',
    label: t('admin.accounts.openai.codexImageToolInherit'),
    description: t('admin.accounts.openai.codexImageToolInheritDesc'),
    selectedCardClass: 'badge-primary',
    selectedDotClass: 'badge-primary'
  },
  {
    value: 'enabled',
    label: t('admin.accounts.openai.codexImageToolEnabled'),
    description: t('admin.accounts.openai.codexImageToolEnabledDesc'),
    selectedCardClass: 'badge-success',
    selectedDotClass: 'badge-primary'
  },
  {
    value: 'disabled',
    label: t('admin.accounts.openai.codexImageToolDisabled'),
    description: t('admin.accounts.openai.codexImageToolDisabledDesc'),
    selectedCardClass: 'badge-warning',
    selectedDotClass: 'badge-primary'
  },
  {
    value: 'block',
    label: t('admin.accounts.openai.codexImageToolBlock'),
    description: t('admin.accounts.openai.codexImageToolBlockDesc'),
    selectedCardClass: 'badge-primary',
    selectedDotClass: 'badge-primary'
  }
])
const codexImageToolBadgeLabel = computed(() => {
  switch (codexImageToolMode.value) {
    case 'enabled':
      return t('admin.accounts.openai.codexImageToolBadgeEnabled')
    case 'disabled':
      return t('admin.accounts.openai.codexImageToolBadgeDisabled')
    case 'block':
      return t('admin.accounts.openai.codexImageToolBadgeBlock')
    default:
      return t('admin.accounts.openai.codexImageToolBadgeInherit')
  }
})
const codexImageToolBadgeClass = computed(() => {
  switch (codexImageToolMode.value) {
    case 'enabled':
      return 'badge-success'
    case 'disabled':
      return 'badge-warning'
    case 'block':
      return 'badge-primary'
    default:
      return 'bg-surface-4 text-ink-muted'
  }
})
// OpenAI 订阅档位手动覆盖选项(清空 + Plus/Pro/Free;别名/自定义值友好显示且保留 canonical)
const planTypeOptions = computed(() =>
  buildPlanTypeOptions(editPlanType.value, t('admin.accounts.openai.planTypeClear'))
)
const isOpenAIModelRestrictionDisabled = computed(() =>
  editingAccount.value?.platform === 'openai' && bypassesModelRestriction(openAI.value)
)
// Computed: default base URL based on platform
const defaultBaseUrl = computed(() => {
  if (editingAccount.value?.platform === 'openai') return 'https://api.openai.com'
  if (editingAccount.value?.platform === 'gemini') return 'https://generativelanguage.googleapis.com'
  if (editingAccount.value?.platform === 'grok') return 'https://api.x.ai/v1'
  if (editingAccount.value?.platform === 'typesafe') return 'https://api.typesafe.ai'
  // CN 供应商：按当前模式/协议回落到官方预设（清空输入框提交时使用），
  // 不能落到 anthropic 默认值（会被当 CC base 拼出错误端点）。
  if (editingAccount.value && isMultiProtocolApiKeyPlatform(editingAccount.value.platform)) {
    return defaultCNBaseUrl(editingAccount.value.platform, currentOpenCodeOrCNMode(), editApiProtocol.value)
  }
  return 'https://api.anthropic.com'
})

const probePenaltyEnabled = ref(false)
const probePenaltyMinimum = ref(0.001)
const purchaseTiers = ['1K', '2K', '4K'] as const
function readImagePrices(extra: Record<string, unknown> | undefined | null) {
  const prices = extra?.image_purchase_prices as Record<string, number> | undefined
  return Object.fromEntries(purchaseTiers.map(tier => [tier, prices?.[tier] ?? '']))
}
const imagePurchasePrices = ref(readImagePrices(undefined))
const costMultiplier = ref(DEFAULT_ACCOUNT_COST_MULTIPLIER)
const costMultiplierAutoSync = ref(true)
const modelWhitelistAutoSync = ref(true)

const form = reactive({
  name: '',
  notes: '',
  proxy_id: null as number | null,
  concurrency: 1,
  load_factor: null as number | null,
  priority: 1,
  rate_multiplier: 1,
  group_rate_multiplier: 1,
  status: 'active' as 'active' | 'inactive' | 'error',
  group_ids: [] as number[],
  expires_at: null as number | null
})

const mixed = useMixedChannelConfirmation(() => ({
  show: props.show, groupIds: form.group_ids, platform: editingAccount.value?.platform, accountId: props.account?.id
}), submitting)
const { show: showMixedChannelWarning, open: openMixedChannelDialog, confirm: handleMixedChannelConfirm } = mixed

const handleUpstreamBillingRateSyncChange = (enabled: boolean) => {
  upstreamBillingRateSyncEnabled.value = enabled
  if (enabled) {
    upstreamBillingAutoProbeEnabled.value = true
  }
}

const requiresGeminiNativeBaseUrl = computed(() =>
  props.account?.platform === 'gemini' && props.account.type === 'apikey' && !platformChanged.value &&
  geminiUpstreamProtocol.value === 'gemini' && !editApiKey.value.trim() &&
  readGeminiUpstreamProtocol(props.account.credentials ?? {}).protocol !== 'gemini'
)
const geminiEndpoint = computed(() => {
  if (requiresGeminiNativeBaseUrl.value && !editBaseUrl.value.trim()) return undefined
  return geminiUpstreamPreview(geminiUpstreamProtocol.value, geminiUpstreamURLs.value, editBaseUrl.value)
})
const geminiConnectionChanged = computed(() => {
  const account = editingAccount.value
  if (account?.platform !== 'gemini' || account.type !== 'apikey') return false
  const credentials = account.credentials ?? {}
  const { protocol, urls } = readGeminiUpstreamProtocol(credentials)
  const saved = geminiUpstreamPreview(protocol, urls, String(credentials.base_url || ''))
  return !!editApiKey.value.trim() || form.proxy_id !== account.proxy_id || JSON.stringify(geminiEndpoint.value) !== JSON.stringify(saved)
})
const geminiSyncCredentials = computed(() => {
  if (!geminiConnectionChanged.value || !editApiKey.value.trim() || !geminiEndpoint.value) return undefined
  return {
    platform: 'gemini', type: 'apikey', ...geminiEndpoint.value,
    api_key: editApiKey.value.trim(), proxy_id: authStore.isObserver ? undefined : form.proxy_id ?? undefined,
    model_mapping: buildModelRestrictionMapping() || undefined
  }
})
const billingBaseUrl = computed(() => {
  if (editingAccount.value?.platform === 'gemini' && geminiUpstreamProtocol.value === 'adaptive') return geminiUpstreamURLs.value.chat_completions.trim()
  return (isCNApiKeyAccount.value && editApiProtocol.value === 'adaptive'
    ? editAdaptiveBaseUrls.value.chat_completions
    : editBaseUrl.value).trim()
})
const savedBillingBaseUrl = ref('')
const upstreamGroupSource = computed(() => {
  const account = editingAccount.value
  if (!account) return null
  const apiKey = editApiKey.value.trim()
  if (apiKey && billingBaseUrl.value) {
    return { platform: account.platform, base_url: billingBaseUrl.value, api_key: apiKey, proxy_id: form.proxy_id }
  }
  if (!platformChanged.value && billingBaseUrl.value === savedBillingBaseUrl.value && form.proxy_id === account.proxy_id && !apiKey) {
    return { account_id: account.id }
  }
  return null
})

const handleUpstreamBillingAutoProbeChange = (enabled: boolean) => {
  upstreamBillingAutoProbeEnabled.value = enabled
  if (!enabled) {
    upstreamBillingRateSyncEnabled.value = false
    upstreamGroupSyncEnabled.value = false
  }
}

const statusOptions = computed(() => {
  const options = [
    { value: 'active', label: t('common.active') },
    { value: 'inactive', label: t('common.inactive') }
  ]
  if (form.status === 'error') {
    options.push({ value: 'error', label: t('admin.accounts.status.error') })
  }
  return options
})

const gatewaySyncCredentials = computed(() => editingAccount.value?.type === 'gateway' ? {
  platform: 'gateway', type: 'gateway', upstream_kind: gatewayKind.value,
  account_id: editingAccount.value.id, base_url: editBaseUrl.value.trim(), api_key: editApiKey.value.trim(),
  proxy_id: authStore.isObserver ? undefined : form.proxy_id ?? undefined
} : undefined)

const applyOpenAIModelMappingCredentials = (credentials: Record<string, unknown>) => {
  if (editingAccount.value?.type === 'oauth' && !isSparkShadow.value) {
    credentials.model_mapping_mode = openaiModelAliases.value ? 'aliases' : 'whitelist'
  }
  const passthrough = isOpenAIModelRestrictionDisabled.value
  if (passthrough && !credentials.model_mapping) delete credentials.model_mapping
  writeModelMappings(credentials, passthrough ? 'compact' : 'both', 'delete')
}

const syncFormFromAccount = (newAccount: Account | null) => {
  if (!newAccount) {
    return
  }
  releaseInitialModelSelection.value = false
  openaiModelAliases.value = newAccount.credentials?.model_mapping_mode === 'aliases'
  // 进入回填窗口：抑制 CN 模式/协议 watcher 联动重置 base_url（见 syncingForm 注释）。
  syncingForm.value = true
  void nextTick(() => {
    syncingForm.value = false
  })
  mixed.reset()
  form.name = newAccount.name
  form.notes = newAccount.notes || ''
  form.proxy_id = newAccount.proxy_id
  form.concurrency = newAccount.concurrency
  form.load_factor = newAccount.load_factor ?? null
  form.priority = newAccount.priority
  const penalty = newAccount.extra?.probe_penalty as { enabled?: boolean; minimum_charge?: number } | undefined
  probePenaltyEnabled.value = penalty?.enabled === true
  probePenaltyMinimum.value = penalty?.minimum_charge ?? 0.001
  imagePurchasePrices.value = readImagePrices(newAccount.extra)
  costMultiplier.value = readAccountCostMultiplier(newAccount.extra)
  modelWhitelistAutoSync.value = newAccount.extra?.model_whitelist_auto_sync == null || newAccount.extra.model_whitelist_auto_sync.enabled === true
  costMultiplierAutoSync.value = newAccount.extra?.cost_multiplier_auto_sync !== false
  form.rate_multiplier = newAccount.rate_multiplier ?? 1
  form.group_rate_multiplier = newAccount.group_rate_multiplier ?? 1
  form.status = (newAccount.status === 'active' || newAccount.status === 'inactive' || newAccount.status === 'error')
    ? newAccount.status
    : 'active'
  form.group_ids = newAccount.group_ids || []
  groupAllowedModels.value = groupAllowedModelsFromAccount(newAccount)
  form.expires_at = newAccount.expires_at ?? null

  // Load intercept warmup requests setting (applies to all account types)
  const credentials = newAccount.credentials as Record<string, unknown> | undefined
  poolErrorGuard.value = readPoolErrorGuard(credentials)
  interceptWarmupRequests.value = credentials?.intercept_warmup_requests === true
  autoPauseOnExpired.value = newAccount.auto_pause_on_expired === true
  editVertexProjectId.value = ''
  editVertexClientEmail.value = ''
  editVertexLocation.value = 'us-central1'
  editVertexApiKey.value = ''
  antigravityProjectId.value =
    newAccount.platform === 'antigravity' &&
    newAccount.type === 'oauth' &&
    typeof credentials?.antigravity_project_id === 'string'
      ? credentials.antigravity_project_id.trim()
      : ''

  // Load mixed scheduling setting (only for antigravity accounts)
  mixedScheduling.value = false
  allowOverages.value = false
	const extra = newAccount.extra as Record<string, unknown> | undefined
	domesticRouteAutoSchedule.value = extra?.domestic_route_auto_schedule === true
	mixedScheduling.value = extra?.mixed_scheduling === true
	allowOverages.value = extra?.allow_overages === true
	upstreamRequestIdHeader.value = readUpstreamRequestIdHeader(extra)
	autoPause5hThreshold.value = typeof extra?.auto_pause_5h_threshold === 'number' ? extra.auto_pause_5h_threshold * 100 : null
	autoPause7dThreshold.value = typeof extra?.auto_pause_7d_threshold === 'number' ? extra.auto_pause_7d_threshold * 100 : null
	autoPause5hDisabled.value = extra?.auto_pause_5h_disabled === true
	autoPause7dDisabled.value = extra?.auto_pause_7d_disabled === true
	autoResetCreditEnabled.value = extra?.auto_reset_credit_enabled === true
	autoResetCredit5hSelected.value = extra?.auto_reset_credit_5h_disabled !== true
	autoResetCredit7dSelected.value = extra?.auto_reset_credit_7d_disabled !== true
	autoResetCredit5hThreshold.value =
		typeof extra?.auto_reset_credit_5h_threshold === 'number' ? extra.auto_reset_credit_5h_threshold * 100 : 100
	autoResetCredit7dThreshold.value =
		typeof extra?.auto_reset_credit_7d_threshold === 'number' ? extra.auto_reset_credit_7d_threshold * 100 : 100
	upstreamBillingAutoProbeEnabled.value = extra?.upstream_billing_probe_enabled === true
  upstreamGroupSyncEnabled.value =
    upstreamBillingAutoProbeEnabled.value && extra?.upstream_billing_group_sync_enabled === true
  upstreamBillingRateSyncEnabled.value =
    extra?.upstream_billing_provider !== 'new_api' && upstreamBillingAutoProbeEnabled.value && extra?.upstream_billing_rate_sync_enabled === true

  // Load OpenAI passthrough toggle (OpenAI OAuth/SetupToken/API Key)
  siwcEnabled.value = false
  excelBPSEnabled.value = false
  excelBPSMode.value = 'initial'
  excelBPSAllModels.value = false
  excelBPSModels.value = [...DEFAULT_EXCEL_BPS_MODELS]
  excelBPSMihomo.value = false
  proxyEditorMode.value = storedProxyList.value.request ? 'request' : 'single'
  proxyList.value = [...storedProxyList.value.ids]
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
  prismBrowserEnabled.value = false
  prismBrowserModels.value = [...prismSupportedModels]
  editPlanType.value = ''
  openAICompactModelMappings.value = []
  codexImageToolMode.value = 'inherit'
  if (newAccount.platform === 'openai' && (newAccount.type === 'oauth' || newAccount.type === 'setup-token' || newAccount.type === 'apikey')) {
    prismBrowserEnabled.value = newAccount.type === 'oauth' && extra?.openai_prism_browser === true
    if (Object.prototype.hasOwnProperty.call(extra ?? {}, 'openai_prism_browser_models')) {
      prismBrowserModels.value = Array.isArray(extra?.openai_prism_browser_models)
        ? extra.openai_prism_browser_models.filter((model): model is string => typeof model === 'string' && prismSupportedModels.includes(model))
        : []
    }
    siwcEnabled.value = extra?.openai_siwc === true
    excelBPSEnabled.value = newAccount.type === 'oauth' && extra?.openai_excel_bps === true
    excelBPSMode.value = extra?.openai_excel_bps_config_mode === 'defaults' ? 'defaults' : 'initial'
    excelBPSAllModels.value = excelBPSEnabled.value && !Object.prototype.hasOwnProperty.call(extra ?? {}, 'openai_excel_bps_models')
    if (Object.prototype.hasOwnProperty.call(extra ?? {}, 'openai_excel_bps_models')) {
      excelBPSModels.value = Array.isArray(extra?.openai_excel_bps_models)
        ? extra.openai_excel_bps_models.filter((model): model is string => typeof model === 'string')
        : []
    }
    excelBPSMihomo.value = newAccount.type === 'oauth' && extra?.openai_excel_bps_mihomo === true
    excelBPSProxySource.value = extra?.openai_excel_bps_proxy_source === 'ip_pool' ? 'ip_pool' : 'mihomo'
    excelBPSCacheCreationAsInput.value = excelBPSEnabled.value && extra?.openai_excel_bps_cache_creation_as_input === true
    excelBPSAutoDisableOn403.value = newAccount.type === 'oauth' && extra?.openai_excel_bps_auto_disable_on_403 === true
    excelBPSAutoRecoverOn403.value = newAccount.type === 'oauth' && extra?.openai_excel_bps_auto_recover_on_403 === true
    excelBPSRecoveryIntervalMinutes.value = bpsRecoveryIntervalOrDefault(extra?.openai_excel_bps_403_recovery_interval_minutes)
    excelBPSOmitUnsupportedTools.value = excelBPSEnabled.value && extra?.openai_excel_bps_omit_unsupported_tools === true
    excelBPSIgnoreEncryptedContent.value = excelBPSEnabled.value && extra?.openai_excel_bps_ignore_encrypted_content === true
    excelBPSWebSearch.value = excelBPSEnabled.value && extra?.openai_excel_bps_web_search === true
    excelBPSWebSearchAuto.value = excelBPSWebSearch.value && extra?.openai_excel_bps_web_search_auto === true
    excelBPSAutoMoveOn403.value = newAccount.type === 'oauth' && extra?.openai_excel_bps_auto_move_on_403 === true
    const targetGroupID = extra?.openai_excel_bps_403_target_group_id
    excelBPS403TargetGroupID.value = typeof targetGroupID === 'number' && Number.isSafeInteger(targetGroupID) && targetGroupID >= 0 ? targetGroupID : ''
    // plan_type 手动覆盖仅 OAuth 有实际调度语义(IsOpenAIChatGPTSubscription 要求 oauth),故只对 oauth 回填
    editPlanType.value = newAccount.type === 'oauth'
      ? readPlanType(newAccount.credentials as Record<string, unknown> | undefined)
      : ''
    const codexImageGenerationBridgeValue = typeof extra?.codex_image_generation_bridge === 'boolean'
      ? extra.codex_image_generation_bridge
      : extra?.codex_image_generation_bridge_enabled
    if (extra?.codex_image_generation_explicit_tool_policy === 'strip') {
      codexImageToolMode.value = 'block'
    } else if (codexImageGenerationBridgeValue === true) {
      codexImageToolMode.value = 'enabled'
    } else if (codexImageGenerationBridgeValue === false) {
      codexImageToolMode.value = 'disabled'
    }
    const compactMappings = credentials?.compact_model_mapping as Record<string, string> | undefined
    if (compactMappings && typeof compactMappings === 'object') {
      openAICompactModelMappings.value = Object.entries(compactMappings).map(([from, to]) => ({ from, to }))
    }
  }
  const apiKey = newAccount.type === 'apikey'
  anthropic.value = readAnthropicKey(apiKey && newAccount.platform === 'anthropic' ? extra : undefined)
  webSearch.load(apiKey && ['anthropic', 'openai'].includes(newAccount.platform) ? extra?.web_search_emulation : undefined)
  quota.load(newAccount)

  // Load antigravity model mapping (Antigravity 只支持映射模式)
  if (newAccount.platform === 'antigravity') {

    // Antigravity 始终使用映射模式

    // 从 model_mapping 读取映射配置
    const rawAgMapping = credentials?.model_mapping as Record<string, string> | undefined
    if (rawAgMapping && typeof rawAgMapping === 'object') {
      const entries = Object.entries(rawAgMapping)
      // 无论是白名单样式(key===value)还是真正的映射，都统一转换为映射列表
      antigravityModelMappings.value = entries.map(([from, to]) => ({ from, to }))
    } else {
      // 兼容旧数据：从 model_whitelist 读取，转换为映射格式
      const rawWhitelist = credentials?.model_whitelist
      if (Array.isArray(rawWhitelist) && rawWhitelist.length > 0) {
        antigravityModelMappings.value = rawWhitelist
          .map((v) => String(v).trim())
          .filter((v) => v.length > 0)
          .map((m) => ({ from: m, to: m }))
      } else {
        antigravityModelMappings.value = []
      }
    }
  } else {
    antigravityModelMappings.value = []
  }

  loadQuotaControlSettings(newAccount)

  loadTempUnschedRules(credentials)
  loadAccountSchedulingThresholdOverride(newAccount.platform, credentials)

  // Load header override state for eligible account platforms/types
  qwenSessionCache.value = credentials?.qwen_session_cache_enabled === true
  qwenStrictAffinity.value = credentials?.qwen_strict_session_affinity === true
  headers.value = readHeaders(isHeaderOverrideCapable(newAccount.platform, newAccount.type) ? credentials : undefined)
  grokEndpoint.value = readGrokEndpoint(newAccount.platform === 'grok' && newAccount.type === 'oauth' ? credentials?.base_url : undefined)
  grokSkipForbiddenPause.value =
    newAccount.platform === 'grok' && newAccount.extra?.[GROK_SKIP_FORBIDDEN_PAUSE_EXTRA_KEY] === true
  grokSkipServerErrorPause.value =
    newAccount.platform === 'grok' && newAccount.extra?.[GROK_SKIP_SERVER_ERROR_PAUSE_EXTRA_KEY] === true
  const grokClientToolCacheSetting =
    newAccount.platform === 'grok' && newAccount.type === 'oauth'
      ? newAccount.extra?.[GROK_CLIENT_TOOL_CACHE_EXTRA_KEY]
      : undefined
  grokClientToolCacheEnabled.value =
    newAccount.platform === 'grok' &&
    newAccount.type === 'oauth' &&
    (grokClientToolCacheSetting === undefined || grokClientToolCacheSetting === true)
  grokMediaEligibilityMode.value = modeFromGrokMediaExtra(extra)
  grokMediaEligibilityInitialMode.value = grokMediaEligibilityMode.value
  grokMediaEligibilityState.value = null
  grokMediaEligibilityError.value = ''
  if (newAccount.platform === 'grok' && newAccount.type === 'oauth') {
    void loadGrokMediaEligibility(newAccount.id)
  } else {
    grokMediaEligibilityRequestVersion++
  }
  // Initialize API Key fields for apikey type
  if (newAccount.type === 'apikey' && newAccount.credentials) {
    const credentials = newAccount.credentials as Record<string, unknown>
    const geminiProtocolConfig = readGeminiUpstreamProtocol(credentials)
    geminiUpstreamProtocol.value = geminiProtocolConfig.protocol
    geminiUpstreamURLs.value = geminiProtocolConfig.urls
    // 国产供应商：读取 account_mode 与 api_protocol 作为可编辑初始值
    // （编辑弹窗允许修正两者，用于修复早期存错默认值的账号）。
    if (isMultiProtocolApiKeyPlatform(newAccount.platform)) {
      if (newAccount.platform === 'opencode_go') {
        editOpenCodeAccountMode.value = resolveOpenCodeAccountMode(credentials.account_mode)
      } else if (isCNProviderPlatform(newAccount.platform)) {
        editAccountMode.value = credentials.account_mode === 'coding' ? 'coding' : 'payg'
      } else {
        editAccountMode.value = resolveProviderAccountMode(newAccount.platform, credentials.account_mode)
      }
      if (newAccount.platform === 'ollama_cloud') {
        const storedCredit = Number(credentials.monthly_credit_usd)
        editOllamaMonthlyCreditUsd.value = Number.isFinite(storedCredit) && storedCredit > 0 ? String(storedCredit) : '60'
      }
      const storedProtocol = credentials.api_protocol
      editApiProtocol.value =
        storedProtocol === 'adaptive' ||
        storedProtocol === 'chat_completions' ||
        storedProtocol === 'anthropic' ||
        storedProtocol === 'responses'
          ? storedProtocol
          : defaultProviderApiProtocol(newAccount.platform)
      if (!cnSupportsNativeResponses(newAccount.platform, currentOpenCodeOrCNMode()) && editApiProtocol.value === 'responses') {
        editApiProtocol.value = 'chat_completions'
      }
      const adaptiveDefaults = defaultCNAdaptiveBaseUrls(newAccount.platform, currentOpenCodeOrCNMode())
      const storedBaseUrls = (credentials.api_base_urls as Record<string, unknown> | undefined) || {}
      const legacyBaseUrl = typeof credentials.base_url === 'string' ? credentials.base_url.trim() : ''
      const storedChatBaseUrl = typeof storedBaseUrls.chat_completions === 'string'
        ? storedBaseUrls.chat_completions.trim()
        : ''
      const storedAnthropicBaseUrl = typeof storedBaseUrls.anthropic === 'string'
        ? storedBaseUrls.anthropic.trim()
        : ''
      const storedResponsesBaseUrl = typeof storedBaseUrls.responses === 'string'
        ? storedBaseUrls.responses.trim()
        : ''
      const nextAdaptiveBaseUrls: Record<CnNativeApiProtocol, string> = {
        chat_completions: storedChatBaseUrl || adaptiveDefaults.chat_completions,
        anthropic: storedAnthropicBaseUrl || adaptiveDefaults.anthropic,
        responses: storedResponsesBaseUrl || adaptiveDefaults.responses
      }
      const legacyProtocol: CnNativeApiProtocol = editApiProtocol.value === 'anthropic'
        ? 'anthropic'
        : editApiProtocol.value === 'responses'
          ? 'responses'
          : 'chat_completions'
      const storedLegacyBaseUrl = legacyProtocol === 'anthropic'
        ? storedAnthropicBaseUrl
        : legacyProtocol === 'responses'
          ? storedResponsesBaseUrl
          : storedChatBaseUrl
      if (legacyBaseUrl && !storedLegacyBaseUrl) {
        nextAdaptiveBaseUrls[legacyProtocol] = legacyBaseUrl
      }
      editAdaptiveBaseUrls.value = nextAdaptiveBaseUrls
      // 智谱团队版 Coding Plan：回填组织/项目 ID
      if (newAccount.platform === 'zhipu') {
        editZhipuOrganization.value = typeof credentials.zhipu_organization === 'string' ? credentials.zhipu_organization : ''
        editZhipuProject.value = typeof credentials.zhipu_project === 'string' ? credentials.zhipu_project : ''
      }
      if (providerRoutesByModel(newAccount.platform)) {
        editOpenCodeGoProtocolRules.value =
          parseOpenCodeGoProtocolRules(credentials.protocol_rules) ??
          cloneOpenCodeGoProtocolRules(defaultProviderProtocolRules(newAccount.platform, currentOpenCodeOrCNMode()))
      }
    }
    const platformDefaultUrl =
      newAccount.platform === 'openai'
        ? 'https://api.openai.com'
        : newAccount.platform === 'gemini'
          ? (geminiUpstreamProtocol.value === 'gemini' ? 'https://generativelanguage.googleapis.com' : '')
          : newAccount.platform === 'grok'
            ? 'https://api.x.ai/v1'
            : newAccount.platform === 'typesafe'
              ? 'https://api.typesafe.ai'
            : isMultiProtocolApiKeyPlatform(newAccount.platform)
              ? defaultCNBaseUrl(newAccount.platform, currentOpenCodeOrCNMode(), editApiProtocol.value)
              : 'https://api.anthropic.com'
    editBaseUrl.value = isCNApiKeyAccount.value && editApiProtocol.value === 'adaptive'
      ? editAdaptiveBaseUrls.value.chat_completions
      : (credentials.base_url as string) || platformDefaultUrl

    // Load model mappings and detect mode
    loadModelRestrictionFromMapping(credentials.model_mapping as Record<string, unknown> | undefined)
    if (
      newAccount.platform === 'ollama_cloud' &&
      allowedModels.value.length === 0 &&
      modelMappings.value.length === 0 &&
      Array.isArray((newAccount.extra as Record<string, unknown> | undefined)?.allowed_models)
    ) {
      const extraAllowed = ((newAccount.extra as Record<string, unknown>).allowed_models as unknown[])
        .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
        .map((item) => item.trim())
      if (extraAllowed.length > 0) {
        allowedModels.value = Array.from(new Set(extraAllowed))
        modelRestrictionMode.value = 'whitelist'
      }
    }

    // Load pool mode
    poolMode.value = readPoolMode(credentials)

    explicitCacheUpstreamEnabled.value = credentials.explicit_cache_upstream === true
    explicitCacheUpstreamMaxTTL.value =
      normalizeExplicitCacheUpstreamMaxTTL(credentials.explicit_cache_upstream_max_ttl_seconds) ?? ''

    // Load custom error codes
    customErrorCodesEnabled.value = credentials.custom_error_codes_enabled === true
    selectedErrorCodes.value = Array.isArray(credentials.custom_error_codes) ? statusCodes(credentials.custom_error_codes) : []

  } else if (newAccount.type === 'bedrock') {
    const bedrockCreds = newAccount.credentials ?? {}
    bedrock.value = readBedrockCredentials(bedrockCreds)
    // Load pool mode for bedrock
    poolMode.value = readPoolMode(bedrockCreds, true)

    // Load model mappings for bedrock
    loadModelRestrictionFromMapping(bedrockCreds.model_mapping as Record<string, unknown> | undefined)
  } else if (newAccount.type === 'gateway') {
    gatewayKind.value = newAccount.credentials?.upstream_kind === 'new_api' ? 'new_api' : 'sub2api'
    editBaseUrl.value = String(newAccount.credentials?.base_url || '')
    loadModelRestrictionFromMapping(newAccount.credentials?.model_mapping as Record<string, unknown> | undefined)
  } else if (newAccount.type === 'upstream' && newAccount.credentials) {
    const credentials = newAccount.credentials as Record<string, unknown>
    editBaseUrl.value = (credentials.base_url as string) || ''
  } else if ((newAccount.platform === 'gemini' || newAccount.platform === 'anthropic') && newAccount.type === 'service_account' && newAccount.credentials) {
    const credentials = newAccount.credentials as Record<string, unknown>
    editVertexProjectId.value = (credentials.project_id as string) || ''
    editVertexClientEmail.value = (credentials.client_email as string) || ''
    editVertexLocation.value = (credentials.location as string) || (credentials.vertex_location as string) || 'us-central1'
    editVertexApiKey.value = ''

    // Load model mappings for service_account
    loadModelRestrictionFromMapping(credentials.model_mapping as Record<string, unknown> | undefined)
  } else {
    const platformDefaultUrl =
      newAccount.platform === 'openai'
        ? 'https://api.openai.com'
        : newAccount.platform === 'gemini'
          ? 'https://generativelanguage.googleapis.com'
          : newAccount.platform === 'grok'
            ? 'https://api.x.ai/v1'
            : 'https://api.anthropic.com'
    editBaseUrl.value = platformDefaultUrl

    // Load model mappings for OpenAI/Grok OAuth accounts
    if ((newAccount.platform === 'openai' || newAccount.platform === 'grok') && newAccount.credentials) {
      const oauthCredentials = newAccount.credentials as Record<string, unknown>
      loadModelRestrictionFromMapping(oauthCredentials.model_mapping as Record<string, unknown> | undefined)
    } else {
      modelRestrictionMode.value = 'whitelist'
      modelMappings.value = []
      allowedModels.value = []
    }
    poolMode.value = readPoolMode()
    explicitCacheUpstreamEnabled.value = false
    explicitCacheUpstreamMaxTTL.value = ''
    customErrorCodesEnabled.value = false
    selectedErrorCodes.value = []
  }
  editApiKey.value = ''
  // 回填 URL 的同步监听会清掉旧的降级选项，因此在地址稳定后再读取新账号。
  openAI.value = readOpenAISettings(newAccount.platform === 'openai' ? newAccount : undefined, editBaseUrl.value)
  savedBillingBaseUrl.value = billingBaseUrl.value
}

const changePlatform = (platform: unknown) => {
  const source = props.account
  if (!source || typeof platform !== 'string' || platform === editingAccount.value?.platform ||
      !platformOptions.value.some(option => option.value === platform)) return
  const common = { ...form }
  const pauseOnExpiry = autoPauseOnExpired.value
  const currentCost = costMultiplier.value
  const currentApiKey = editApiKey.value
  const currentBaseUrl = editBaseUrl.value
  const next = platform === source.platform ? source : platformAccountDraft(source, platform, selectableGroups.value)
  editingAccount.value = next
  syncFormFromAccount(next)
  if (source.type === 'apikey') {
    // These are portable edits owned by this dialog, including on switch-back.
    // Keep them outside the persisted prop; reopening still resets the draft.
    editApiKey.value = currentApiKey
    editBaseUrl.value = currentBaseUrl
  }
  const compatibleGroups = form.group_ids
  Object.assign(form, common, { group_ids: compatibleGroups })
  autoPauseOnExpired.value = pauseOnExpiry
  costMultiplier.value = currentCost
  resetGrokDiagnostics()
}

watch(
  [() => props.show, () => props.account],
  ([show, newAccount], [wasShow, previousAccount]) => {
    antigravityUpstreamSyncVersion += 1
    isSyncingAntigravityUpstream.value = false
    if (!show || !newAccount) {
      return
    }
    if (!wasShow || newAccount !== previousAccount) {
      editingAccount.value = newAccount
      syncFormFromAccount(newAccount)
      quota.loadProfiles()
    }
  },
  { immediate: true, flush: 'sync' }
)

const syncAntigravityUpstreamModels = async () => {
  const account = editingAccount.value
  if (!account?.id || isSyncingAntigravityUpstream.value) return
  const syncVersion = antigravityUpstreamSyncVersion
  const draftSnapshot = JSON.stringify([account.platform, account.type, account.credentials, antigravityModelMappings.value])
  const isCurrentSync = () => syncVersion === antigravityUpstreamSyncVersion && props.show && editingAccount.value === account

  isSyncingAntigravityUpstream.value = true
  try {
    const result = await adminAPI.accounts.syncUpstreamModels(account.id)
    if (!isCurrentSync() || draftSnapshot !== JSON.stringify([account.platform, account.type, account.credentials, antigravityModelMappings.value])) return
    if (result.discovery_source !== 'upstream') {
      appStore.showWarning(t('admin.accounts.syncUpstreamModelsUnverified'))
      return
    }
    const upstreamModels = [...new Set(result.models.map(model => model.trim()).filter(model => model && !model.includes('*')))]
    if (upstreamModels.length === 0) {
      appStore.showInfo(t('admin.accounts.syncUpstreamModelsEmpty'))
      return
    }

    const next = reconcileUpstreamModelMapping(upstreamModels, antigravityModelMappings.value)
    const updated = [
      ...next.allowedModels.map(model => ({ from: model, to: model })),
      ...next.modelMappings
    ]
    const previous = new Map(antigravityModelMappings.value.map(({ from, to }) => [from, to]))
    const addedCount = updated.filter(({ from }) => !previous.has(from)).length
    const updatedKeys = new Set(updated.map(({ from }) => from))
    const removedCount = [...previous.keys()].filter(from => !updatedKeys.has(from)).length
    const changed = previous.size !== updated.length || updated.some(({ from, to }) => previous.get(from) !== to)
    antigravityModelMappings.value = updated

    const warnings = result.warnings ?? []
    const hasPartialMetadata = warnings.some(
      (warning) => warning.code === 'upstream_model_metadata_partial'
    )
    const hasIncompleteMetadata = warnings.some(
      (warning) => warning.code === 'upstream_model_metadata_incomplete'
    )
    if (hasIncompleteMetadata) {
      appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataIncomplete'))
      return
    }
    if (changed) {
      appStore.showSuccess(t('admin.accounts.syncUpstreamModelsSuccess', { count: addedCount, removed: removedCount, total: upstreamModels.length }))
    } else {
      appStore.showInfo(t('admin.accounts.syncUpstreamModelsNoChanges', { count: upstreamModels.length }))
    }
    if (hasPartialMetadata) {
      appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataPartial'))
    }
  } catch (error) {
    if (!isCurrentSync()) return
    const message = extractApiErrorMessage(error, t('admin.accounts.syncUpstreamModelsFailed'))
    appStore.showError(t('admin.accounts.syncUpstreamModelsError', { message }))
  } finally {
    if (isCurrentSync()) isSyncingAntigravityUpstream.value = false
  }
}

function loadAccountSchedulingThresholdOverride(
  platform: Account['platform'] | undefined,
  credentials: Record<string, unknown> | undefined
) {
  if (!supportsAccountSchedulingThresholdOverridePlatform(platform)) {
    accountSchedulingThresholdOverrideEnabled.value = false
    accountSchedulingThresholdOverrideValue.value = MAX_THRESHOLD
    return
  }
  const value = normalizeAccountSchedulingThresholdOverride(
    credentials?.[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY]
  )
  accountSchedulingThresholdOverrideEnabled.value = value !== null
  accountSchedulingThresholdOverrideValue.value = value ?? MAX_THRESHOLD
}

const applyAccountSchedulingThresholdOverridePatch = (
  credentials: Record<string, unknown>,
  currentCredentials: Record<string, unknown>,
  platform: Account['platform'] | undefined = editingAccount.value?.platform
) => {
  if (!supportsAccountSchedulingThresholdOverridePlatform(platform)) {
    return
  }
  const current = normalizeAccountSchedulingThresholdOverride(
    currentCredentials[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY]
  )
  if (isOllamaCreditsAccount.value) {
    if (current !== null) {
      credentials[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY] = null
    } else {
      delete credentials[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY]
    }
    return
  }
  if (!accountSchedulingThresholdOverrideEnabled.value) {
    if (current !== null) {
      credentials[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY] = null
    }
    return
  }
  const next = clampAccountSchedulingThresholdOverride(accountSchedulingThresholdOverrideValue.value)
  if (current !== next) {
    credentials[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY] = next
  }
}

function loadQuotaControlSettings(account: Account) {
  baseRpm.value = null

  if (account.platform === 'openai' && account.type === 'oauth') {
    // Preserve explicit zero (disabled), including when the DTO omits base_rpm.
    const savedRPM = account.extra?.base_rpm ?? account.base_rpm
    baseRpm.value = savedRPM == null ? 0 : Number(savedRPM)
  }
}


// Methods
const handleClose = () => {
  mixed.reset()
  emit('close')
}

const persistGrokMediaEligibility = async (accountID: number, updatedAccount: Account, isCurrent: () => boolean): Promise<Account> => {
  if (
    !isGrokOAuthAccount.value ||
    grokMediaEligibilityMode.value === grokMediaEligibilityInitialMode.value ||
    typeof adminAPI.accounts.updateGrokMediaEligibility !== 'function'
  ) {
    return updatedAccount
  }

  try {
    const state = await adminAPI.accounts.updateGrokMediaEligibility(accountID, grokMediaEligibilityMode.value)
    if (!isCurrent()) return updatedAccount
    grokMediaEligibilityState.value = state
    grokMediaEligibilityInitialMode.value = state.mode
    const nextExtra = { ...((updatedAccount.extra as Record<string, unknown> | undefined) || {}) }
    if (state.mode === 'auto') {
      delete nextExtra.grok_media_eligible
    } else {
      nextExtra.grok_media_eligible = state.mode === 'enabled'
    }
    updatedAccount.extra = nextExtra
  } catch (error: any) {
    if (!isCurrent()) return updatedAccount
    appStore.showError(t('admin.accounts.grokMediaEligibility.partialSave'))
    try {
      const state = await loadGrokMediaEligibility(accountID)
      if (state) {
        const nextExtra = { ...((updatedAccount.extra as Record<string, unknown> | undefined) || {}) }
        if (state.mode === 'auto') delete nextExtra.grok_media_eligible
        else nextExtra.grok_media_eligible = state.mode === 'enabled'
        updatedAccount.extra = nextExtra
      }
    } catch {
      // The original save result remains useful even when the refresh fails.
    }
  }
  return updatedAccount
}

// 账号已保存后再同步自动开启 BPS 规则；规则失败只提示，不影响账号本身的保存结果。
const saveAutoBPSRule = async (accountID: number, isCurrent: () => boolean) => {
  try {
    await autoBPS.saveFor(accountID)
  } catch (error) {
    if (!isCurrent()) return
    appStore.showWarning(t('admin.accounts.openai.autoBPSSaveFailed', { error: extractApiErrorMessage(error, t('common.error')) }), 8000)
  }
}

const submitUpdateAccount = async (accountID: number, updatePayload: Record<string, unknown>) => {
  const isCurrent = mixed.current()
  if (releaseInitialModelSelection.value) {
    updatePayload.credentials = { ...(updatePayload.credentials as Record<string, unknown> ?? editingAccount.value?.credentials), oauth_initial_selected_models: null }
  }
  submitting.value = true
  try {
    let updatedAccount = await adminAPI.accounts.update(accountID, mixed.withConfirmation(updatePayload))
    if (!isCurrent()) return
    updatedAccount = await persistGrokMediaEligibility(accountID, updatedAccount, isCurrent)
    if (!isCurrent()) return
    appStore.showSuccess(t('admin.accounts.accountUpdated'))
    if (autoBPSSupported.value) await saveAutoBPSRule(accountID, isCurrent)
    if (!isCurrent()) return
    emit('updated', updatedAccount)
    handleClose()
  } catch (error: any) {
    if (!isCurrent()) return
    if (mixed.isConflict(error.status, error.error)) {
      openMixedChannelDialog({ message: error.message, onConfirm: () => submitUpdateAccount(accountID, updatePayload) })
      return
    }
    appStore.showError(error.message || t('admin.accounts.failedToUpdate'))
  } finally {
    if (isCurrent()) submitting.value = false
  }
}

const handleSubmit = async () => {
  if (mixed.busy.value || submitting.value) return
  if (poolMode.value.enabled && !validPoolErrorGuard(poolErrorGuard.value)) {
    appStore.showError(t('admin.accounts.poolErrorGuard.invalid'))
    return
  }
  if (bpsDefaults.loading.value) return
  if (!editingAccount.value) return
  if (editingAccount.value.platform === 'gemini' && editingAccount.value.type === 'apikey' && !geminiEndpoint.value) {
    appStore.showError(t('admin.accounts.upstream.pleaseEnterBaseUrl'))
    return
  }
  const quotaError = quota.validate(editingAccount.value)
  if (quotaError) {
    appStore.showError(quotaError)
    return
  }
  const accountID = editingAccount.value.id
  if (autoBPSSupported.value && proxyEditorMode.value === 'request' && !proxyList.value.length) {
    appStore.showError(t('admin.accounts.openai.proxyRequired'))
    return
  }
  if (editingAccount.value.platform === 'openai' && editingAccount.value.type === 'oauth') {
    const rpm = baseRpm.value == null || String(baseRpm.value).trim() === '' ? 0 : Number(baseRpm.value)
    if (!Number.isInteger(rpm) || rpm < 0 || rpm > 10000) {
      appStore.showError(t('admin.accounts.quotaControl.rpmLimit.invalidLimit'))
      return
    }
    baseRpm.value = rpm
  }
  if (editingAccount.value.platform === 'openai' && editingAccount.value.type === 'oauth' && !isSparkShadow.value && (excelBPSEnabled.value || excelBPS403RecoveryPending.value) && excelBPSAutoDisableOn403.value && excelBPSAutoRecoverOn403.value && !isValidBPSRecoveryInterval(excelBPSRecoveryIntervalMinutes.value)) {
    appStore.showError(t('admin.accounts.openai.excelBPS403RecoveryIntervalInvalid'))
    return
  }
  if (editingAccount.value.platform === 'openai' && editingAccount.value.type === 'oauth' && !isSparkShadow.value && excelBPSEnabled.value && excelBPSAutoMoveOn403.value) {
    const target = Number(excelBPS403TargetGroupID.value)
    if (excelBPS403TargetGroupID.value === '' || !Number.isSafeInteger(target) || target < 0 ||
      !excelBPS403GroupOptions.value.some(option => option.value === target)) {
      appStore.showError(t('admin.accounts.openai.excelBPS403SelectTarget'))
      return
    }
  }
  const autoBPSError = autoBPSSupported.value ? autoBPS.validate() : ''
  if (autoBPSError) {
    appStore.showError(t(autoBPSError))
    return
  }

  if (form.status !== 'active' && form.status !== 'inactive' && form.status !== 'error') {
    appStore.showError(t('admin.accounts.pleaseSelectStatus'))
    return
  }
  if (
    editingAccount.value.platform === 'openai' &&
    editingAccount.value.type === 'oauth' &&
    !isSparkShadow.value &&
    autoResetCreditEnabled.value
  ) {
    if (!autoResetCredit5hSelected.value && !autoResetCredit7dSelected.value) {
      appStore.showError(t('admin.accounts.autoResetCredit.conditionRequired'))
      return
    }
    if (
      (autoResetCredit5hSelected.value && !isValidAutoResetThreshold(autoResetCredit5hThreshold.value)) ||
      (autoResetCredit7dSelected.value && !isValidAutoResetThreshold(autoResetCredit7dThreshold.value))
    ) {
      appStore.showError(t('admin.accounts.autoResetCredit.thresholdInvalid'))
      return
    }
  }

  const ollamaMonthlyCreditUsd = isOllamaCreditsAccount.value
    ? parseOllamaMonthlyCreditUsd(editOllamaMonthlyCreditUsd.value)
    : null
  if (isOllamaCreditsAccount.value && ollamaMonthlyCreditUsd === null) {
    appStore.showError(t('admin.accounts.ollamaCloud.accountMode.monthlyCreditUsdInvalid'))
    return
  }

  const updatePayload: Record<string, unknown> = { ...form }
  if (platformChanged.value) updatePayload.platform = editingAccount.value.platform
  // An unchanged OAuth status is a settings save, not an instruction to undo
  // an authentication failure or recovery that happened while the form was open.
  if (editingAccount.value.platform === 'openai' && editingAccount.value.type === 'oauth' && form.status === editingAccount.value.status) {
    delete updatePayload.status
  }
  try {
    if (authStore.isObserver) {
      delete updatePayload.proxy_id
    }
    // 后端期望 proxy_id: 0 表示清除代理，而不是 null
    if (updatePayload.proxy_id === null) {
      updatePayload.proxy_id = 0
    }
    if (form.expires_at === null) {
      updatePayload.expires_at = 0
    }
    updatePayload.load_factor = loadFactorOrNull(form.load_factor) ?? 0
    updatePayload.auto_pause_on_expired = autoPauseOnExpired.value
    // 整体覆盖：只带仍勾选的分组，没有列出的分组由后端恢复为不限制
    updatePayload.group_allowed_models = buildGroupAllowedModelsPayload(form.group_ids, groupAllowedModels.value)
    if (editingAccount.value.type === 'apikey') {
      if (form.name === editingAccount.value.name) delete updatePayload.name
      if (form.notes === (editingAccount.value.notes || '')) delete updatePayload.notes
      updatePayload.upstream_billing_group_sync_enabled = upstreamGroupSyncEnabled.value
      updatePayload.upstream_billing_probe_enabled = upstreamBillingAutoProbeEnabled.value
      updatePayload.upstream_billing_rate_sync_enabled = upstreamBillingRateSyncEnabled.value
      if (upstreamBillingRateSyncEnabled.value) {
        delete updatePayload.rate_multiplier
      }
    }

    const currentCredentials = editingAccount.value.credentials ?? {}
    const newCredentials: Record<string, unknown> = { ...currentCredentials }
    if (editingAccount.value.type === 'apikey') {
      const newBaseUrl = editBaseUrl.value.trim() || defaultBaseUrl.value
      const shouldApplyModelMapping = !isOpenAIModelRestrictionDisabled.value

      newCredentials.base_url = newBaseUrl

      // 国产供应商：模式与协议写入凭据（决定额度/余额探测与转发端点/格式）。
      if (isCNApiKeyAccount.value) {
        if (editingAccount.value.platform === 'ollama_cloud') {
          if (ollamaMonthlyCreditUsd !== null) newCredentials.monthly_credit_usd = ollamaMonthlyCreditUsd
          else delete newCredentials.monthly_credit_usd
        }
        applyProviderRouting(newCredentials, providerRoute(), 'edit')
        // 智谱团队版 Coding Plan：组织/项目 ID 写入凭据（非空才写，清空即移除回落个人版路径）
        if (editingAccount.value.platform === 'zhipu') {
          const org = editZhipuOrganization.value.trim()
          const project = editZhipuProject.value.trim()
          if (org) {
            newCredentials.zhipu_organization = org
            if (project) newCredentials.zhipu_project = project
            else delete newCredentials.zhipu_project
          } else {
            delete newCredentials.zhipu_organization
            delete newCredentials.zhipu_project
          }
        }
      }

      if (editingAccount.value.platform === 'qwen') {
        applyQwenCacheSettings(newCredentials, qwenSessionCache.value, qwenStrictAffinity.value)
      }

      // Handle API key
      // 后端响应已脱敏：currentCredentials 不会再包含 api_key 原文。
      // 用户填入新值则覆盖；留空时优先看 credentials_status.has_api_key；
      // 若后端尚未升级（无 credentials_status），回退读旧结构 currentCredentials.api_key。
      // 两者都无才报错。
      const hasExistingApiKey =
        editingAccount.value.credentials_status?.has_api_key ?? Boolean(currentCredentials.api_key)
      if (editApiKey.value.trim()) {
        newCredentials.api_key = editApiKey.value.trim()
      } else if (!hasExistingApiKey) {
        appStore.showError(t('admin.accounts.apiKeyIsRequired'))
        return
      }

      // Add model mapping if configured（OpenAI 开启自动透传时保留现有映射，不再编辑）
      if (shouldApplyModelMapping) {
        writeModelMappings(newCredentials, 'standard', 'delete')
      } else if (currentCredentials.model_mapping) {
        newCredentials.model_mapping = currentCredentials.model_mapping
      }
      if (editingAccount.value.platform === 'openai') {
        applyOpenAIEndpointCapabilities(newCredentials, openAI.value.protocol.capabilities)
        writeModelMappings(newCredentials, 'compact', 'delete')
      }

      applyPoolMode(newCredentials, poolMode.value)
      applyPoolErrorGuard(newCredentials, poolMode.value.enabled, poolErrorGuard.value)

      applyExplicitCacheUpstreamCredentials(
        newCredentials,
        editingAccount.value.platform === 'gemini' && !isOfficialGeminiBaseUrl(editBaseUrl.value) && explicitCacheUpstreamEnabled.value,
        explicitCacheUpstreamMaxTTL.value
      )
      if (editingAccount.value.platform === 'gemini') applyGeminiUpstreamProtocol(newCredentials, geminiUpstreamProtocol.value, geminiUpstreamURLs.value, editBaseUrl.value)

      applyCustomErrorCodes(newCredentials, customErrorCodesEnabled.value, selectedErrorCodes.value)

      // Add header override if enabled for this API-key platform
      if (isHeaderOverrideCapable(editingAccount.value.platform, 'apikey')) {
        const error = headerError(headers.value, headerOverrideAllowVariables.value)
        if (error) {
          appStore.showError(t(error))
          return
        }
        writeHeaders(newCredentials, headers.value, 'edit')
      }
    } else if (editingAccount.value.type === 'gateway') {
      updatePayload.credentials = {
        upstream_kind: gatewayKind.value,
        base_url: editBaseUrl.value.trim(),
        model_mapping: buildModelRestrictionMapping() ?? {},
        ...(editApiKey.value.trim() ? { api_key: editApiKey.value.trim() } : {})
      }
      if (gatewayKind.value === 'sub2api') updatePayload.upstream_billing_probe_enabled = upstreamBillingAutoProbeEnabled.value
    } else if (editingAccount.value.type === 'upstream') {
      newCredentials.base_url = editBaseUrl.value.trim()

      if (editApiKey.value.trim()) {
        newCredentials.api_key = editApiKey.value.trim()
      }
    } else if ((editingAccount.value.platform === 'gemini' || editingAccount.value.platform === 'anthropic') && editingAccount.value.type === 'service_account') {
      const credentialsStatus = editingAccount.value.credentials_status

      if (isVertexAPIKeyMode.value) {
        // API Key 已脱敏不再随 credentials 返回，存在性读 credentials_status；留空表示保留原 Key。
        const newApiKey = editVertexApiKey.value.trim()
        const hasExistingApiKey = credentialsStatus
          ? Boolean(credentialsStatus.has_api_key)
          : Boolean(currentCredentials.api_key)
        if (!newApiKey && !hasExistingApiKey) {
          appStore.showError(t('admin.accounts.vertexApiKeyRequired'))
          return
        }
        const projectId = editVertexProjectId.value.trim()
        if (projectId && !editVertexLocation.value.trim()) {
          appStore.showError(t('admin.accounts.vertexLocationRequired'))
          return
        }
        if (newApiKey) {
          newCredentials.api_key = newApiKey
        }
        if (projectId) {
          newCredentials.project_id = projectId
        } else {
          delete newCredentials.project_id
        }
        newCredentials.location = editVertexLocation.value.trim() || 'global'
      } else {
        if (!editVertexProjectId.value.trim()) {
          appStore.showError(t('admin.accounts.vertexSaJsonMissingProjectId'))
          return
        }
        if (!editVertexClientEmail.value.trim()) {
          appStore.showError(t('admin.accounts.vertexSaJsonMissingClientEmail'))
          return
        }
        if (!editVertexLocation.value.trim()) {
          appStore.showError(t('admin.accounts.vertexLocationRequired'))
          return
        }

        // SA JSON 已脱敏不再随 credentials 返回，存在性优先读 credentials_status。
        // 若后端尚未升级（无 credentials_status），回退读旧结构 service_account_json / service_account。
        const hasExistingServiceAccountJson = credentialsStatus
          ? Boolean(
              credentialsStatus.has_service_account_json || credentialsStatus.has_service_account
            )
          : Boolean(currentCredentials.service_account_json || currentCredentials.service_account)
        if (!hasExistingServiceAccountJson) {
          appStore.showError(t('admin.accounts.vertexSaJsonRequired'))
          return
        }
        newCredentials.project_id = editVertexProjectId.value.trim()
        newCredentials.client_email = editVertexClientEmail.value.trim()
        newCredentials.location = editVertexLocation.value.trim()
      }
      newCredentials.tier_id = 'vertex'

      // Add model mapping if configured
      writeModelMappings(newCredentials, 'standard', 'delete')
    } else if (editingAccount.value.type === 'bedrock') {
      applyBedrockCredentials(newCredentials, bedrock.value, 'edit')
      applyPoolMode(newCredentials, poolMode.value)
      applyPoolErrorGuard(newCredentials, poolMode.value.enabled, poolErrorGuard.value)

      // Model mapping
      writeModelMappings(newCredentials, 'standard', 'delete')
    }

    // Gateway 仅提交白名单内的凭据，其余类型共用调度和临时禁用设置。
    if (editingAccount.value.type !== 'gateway') {
      applyInterceptWarmup(newCredentials, interceptWarmupRequests.value, 'edit')
      applyAccountSchedulingThresholdOverridePatch(newCredentials, currentCredentials)
      if (!applyTempUnschedConfig(newCredentials)) return
      updatePayload.credentials = newCredentials
    }

    // OpenAI/Grok OAuth: persist model mapping to credentials
    if ((editingAccount.value.platform === 'openai' || editingAccount.value.platform === 'grok') && editingAccount.value.type === 'oauth') {
      const currentCredentials = isSparkShadow.value
        ? {}
        : (updatePayload.credentials as Record<string, unknown>) ||
          ((editingAccount.value.credentials as Record<string, unknown>) || {})
      const newCredentials: Record<string, unknown> = { ...currentCredentials }
      if (editingAccount.value.platform === 'openai') {
        applyOpenAIModelMappingCredentials(newCredentials)
      } else {
        writeModelMappings(newCredentials, 'standard', 'delete')
      }

      updatePayload.credentials = newCredentials
    }

    // Grok OAuth: 自定义上游地址 + 请求头覆写。base_url 仅改写转发端点，
    // OAuth 授权与令牌刷新链路不读取该值；关闭开关即恢复默认官方网关。
    if (editingAccount.value.platform === 'grok' && editingAccount.value.type === 'oauth') {
      const currentCredentials =
        (updatePayload.credentials as Record<string, unknown>) ||
        ((editingAccount.value.credentials as Record<string, unknown>) || {})
      const newCredentials: Record<string, unknown> = { ...currentCredentials }

      const error = grokUpstreamError(grokEndpoint.value, headers.value)
      if (error) {
        appStore.showError(t(error))
        return
      }
      applyGrokUpstream(newCredentials, grokEndpoint.value, headers.value, 'edit')
      updatePayload.credentials = newCredentials

      const newExtra: Record<string, unknown> = {
        ...((editingAccount.value.extra as Record<string, unknown>) || {})
      }
      // Persist both states so a disabled account remains opted out when the
      // backend applies the default-enabled policy to missing values.
      newExtra[GROK_CLIENT_TOOL_CACHE_EXTRA_KEY] = grokClientToolCacheEnabled.value
      updatePayload.extra = newExtra
    }

    if (editingAccount.value.platform === 'grok') {
      updatePayload.extra = {
        ...((editingAccount.value.extra as Record<string, unknown>) || {}),
        ...((updatePayload.extra as Record<string, unknown>) || {}),
        [GROK_SKIP_FORBIDDEN_PAUSE_EXTRA_KEY]: grokSkipForbiddenPause.value,
        [GROK_SKIP_SERVER_ERROR_PAUSE_EXTRA_KEY]: grokSkipServerErrorPause.value
      }
    }

    // OpenAI: 手动覆盖订阅档位 plan_type（Plus / Pro 20x / Pro 5x / Business Standard / Business Premium / Free）。
    // 仅 OAuth 非影子账号：
    // 影子账号凭据由母账号管理(且后端会 sanitize),setup-token 无订阅调度语义。
    if (editingAccount.value.platform === 'openai' && editingAccount.value.type === 'oauth' && !isSparkShadow.value) {
      const currentCredentials = (updatePayload.credentials as Record<string, unknown>) ||
        ((editingAccount.value.credentials as Record<string, unknown>) || {})
      updatePayload.credentials = applyPlanType({ ...currentCredentials }, editPlanType.value)
    }

    // Antigravity: persist model mapping to credentials (applies to all antigravity types)
    // Antigravity 只支持映射模式
    if (editingAccount.value.platform === 'antigravity') {
      const currentCredentials = (updatePayload.credentials as Record<string, unknown>) ||
        ((editingAccount.value.credentials as Record<string, unknown>) || {})
      const newCredentials: Record<string, unknown> = { ...currentCredentials }
      if (editingAccount.value.type === 'oauth') {
        applyAntigravityProjectID(newCredentials, antigravityProjectId.value, 'edit')
      }

      // 移除旧字段
      delete newCredentials.model_whitelist
      delete newCredentials.model_mapping

      // 只使用映射模式
      const antigravityModelMapping = buildModelMappingObject(
        'mapping',
        [],
        antigravityModelMappings.value
      )
      if (antigravityModelMapping) {
        newCredentials.model_mapping = antigravityModelMapping
      }

      updatePayload.credentials = newCredentials
    }

    // For antigravity accounts, handle mixed_scheduling and allow_overages in extra
    if (editingAccount.value.platform === 'antigravity') {
      const currentExtra = (editingAccount.value.extra as Record<string, unknown>) || {}
      const newExtra: Record<string, unknown> = { ...currentExtra }
      if (mixedScheduling.value) {
        newExtra.mixed_scheduling = true
      } else {
        delete newExtra.mixed_scheduling
      }
      if (allowOverages.value) {
        newExtra.allow_overages = true
      } else {
        delete newExtra.allow_overages
      }
      updatePayload.extra = newExtra
    }

    if (usesAnthropicQuota(editingAccount.value)) {
      const currentExtra = (updatePayload.extra as Record<string, unknown>) || editingAccount.value.extra
      updatePayload.extra = quota.anthropicExtra(currentExtra)
    }

    // For Anthropic API Key accounts, handle passthrough mode + web search emulation in extra
    if (editingAccount.value.platform === 'anthropic' && editingAccount.value.type === 'apikey') {
      const currentExtra = (updatePayload.extra as Record<string, unknown>) || (editingAccount.value.extra as Record<string, unknown>) || {}
      const newExtra: Record<string, unknown> = { ...currentExtra }
      applyAnthropicKey(newExtra, anthropic.value)
      webSearch.write(newExtra)
      updatePayload.extra = newExtra
    }

    // For OpenAI OAuth/SetupToken/API Key accounts, handle passthrough mode in extra
    if (editingAccount.value.platform === 'openai' && (editingAccount.value.type === 'oauth' || editingAccount.value.type === 'setup-token' || editingAccount.value.type === 'apikey')) {
      const currentExtra = (editingAccount.value.extra as Record<string, unknown>) || {}
      const newExtra: Record<string, unknown> = { ...currentExtra }
      if (editingAccount.value.type === 'oauth' && !isSparkShadow.value) newExtra.openai_siwc = siwcEnabled.value
      applyOpenAISettings(newExtra, openAI.value, {
        operation: 'update', type: editingAccount.value.type, baseUrl: editBaseUrl.value,
        shadow: isSparkShadow.value, video: showVideoSettings.value
      })
      if (editingAccount.value.type === 'oauth') {
        applyAccountRPMSettings(newExtra, {
          enabled: baseRpm.value !== 0,
          baseRpm: baseRpm.value,
          strict: true
        })
      }
      if (editingAccount.value.type === 'oauth' && !isSparkShadow.value && excelBPSEnabled.value) {
        newExtra.openai_excel_bps = true
        newExtra.openai_excel_bps_config_mode = excelBPSMode.value
        if (excelBPSAllModels.value) {
          delete newExtra.openai_excel_bps_models
        } else {
          newExtra.openai_excel_bps_models = [...new Set(excelBPSModels.value.map(model => model.trim()).filter(Boolean))]
        }
      } else {
        delete newExtra.openai_excel_bps
        delete newExtra.openai_excel_bps_config_mode
        delete newExtra.openai_excel_bps_models
      }
      if (newExtra.openai_excel_bps === true && excelBPSMihomo.value && excelBPSProxySource.value === 'ip_pool') {
        newExtra.openai_excel_bps_proxy_source = 'ip_pool'
      } else {
        delete newExtra.openai_excel_bps_proxy_source
      }
      if (newExtra.openai_excel_bps === true && excelBPSMihomo.value) {
        newExtra.openai_excel_bps_mihomo = true
      } else {
        delete newExtra.openai_excel_bps_mihomo
      }
      if (autoBPSSupported.value) {
        newExtra.openai_proxy_mode = proxyEditorMode.value
        newExtra.openai_proxy_ids = [...proxyList.value]
      } else {
        delete newExtra.openai_proxy_mode
        delete newExtra.openai_proxy_ids
      }
      if (newExtra.openai_excel_bps === true && excelBPSCacheCreationAsInput.value) {
        newExtra.openai_excel_bps_cache_creation_as_input = true
      } else {
        delete newExtra.openai_excel_bps_cache_creation_as_input
      }
      if (newExtra.openai_excel_bps === true && excelBPSOmitUnsupportedTools.value) {
        newExtra.openai_excel_bps_omit_unsupported_tools = true
      } else {
        delete newExtra.openai_excel_bps_omit_unsupported_tools
      }
      if (newExtra.openai_excel_bps === true && excelBPSWebSearch.value) {
        newExtra.openai_excel_bps_web_search = true
        newExtra.openai_excel_bps_web_search_auto = excelBPSWebSearchAuto.value
      } else {
        delete newExtra.openai_excel_bps_web_search
        delete newExtra.openai_excel_bps_web_search_auto
      }
      if (newExtra.openai_excel_bps === true && excelBPSIgnoreEncryptedContent.value) {
        newExtra.openai_excel_bps_ignore_encrypted_content = true
      } else {
        delete newExtra.openai_excel_bps_ignore_encrypted_content
      }
      // Preserve hidden routing options when editing a 403-disabled account.
      const preserveDisabledBPS = editingAccount.value.type === 'oauth' && !isSparkShadow.value &&
        !excelBPSEnabled.value && excelBPS403RecoveryPending.value
      if (preserveDisabledBPS) {
        for (const key of ['openai_excel_bps_config_mode', 'openai_excel_bps_models', 'openai_excel_bps_mihomo', 'openai_excel_bps_proxy_source',
          'openai_excel_bps_cache_creation_as_input', 'openai_excel_bps_omit_unsupported_tools',
          'openai_excel_bps_ignore_encrypted_content', 'openai_excel_bps_web_search', 'openai_excel_bps_web_search_auto']) {
          if (Object.prototype.hasOwnProperty.call(currentExtra, key)) newExtra[key] = currentExtra[key]
          else delete newExtra[key]
        }
      }
      if ((newExtra.openai_excel_bps === true || preserveDisabledBPS) && excelBPSAutoDisableOn403.value) {
        newExtra.openai_excel_bps_auto_disable_on_403 = true
      } else {
        delete newExtra.openai_excel_bps_auto_disable_on_403
      }
      if (newExtra.openai_excel_bps === true || preserveDisabledBPS) {
        newExtra.openai_excel_bps_403_recovery_interval_minutes = bpsRecoveryIntervalOrDefault(excelBPSRecoveryIntervalMinutes.value)
      }
      if ((newExtra.openai_excel_bps === true || preserveDisabledBPS) && excelBPSAutoDisableOn403.value && excelBPSAutoRecoverOn403.value) {
        newExtra.openai_excel_bps_auto_recover_on_403 = true
      } else {
        delete newExtra.openai_excel_bps_auto_recover_on_403
      }
      if ((newExtra.openai_excel_bps === true || preserveDisabledBPS) && excelBPSAutoMoveOn403.value) {
        newExtra.openai_excel_bps_auto_move_on_403 = true
        newExtra.openai_excel_bps_403_target_group_id = Number(excelBPS403TargetGroupID.value)
      } else {
        delete newExtra.openai_excel_bps_auto_move_on_403
        delete newExtra.openai_excel_bps_403_target_group_id
      }
      if (editingAccount.value.type === 'oauth') {
        if (prismBrowserEnabled.value) {
          newExtra.openai_prism_browser = true
          newExtra.openai_prism_browser_models = prismSupportedModels.filter(model => prismBrowserModels.value.includes(model))
        } else {
          delete newExtra.openai_prism_browser
          delete newExtra.openai_prism_browser_models
        }
      }
      if (editingAccount.value.type === 'apikey') webSearch.write(newExtra)
		if (autoPause5hThreshold.value != null && autoPause5hThreshold.value > 0) {
			newExtra.auto_pause_5h_threshold = autoPause5hThreshold.value / 100
		} else {
			delete newExtra.auto_pause_5h_threshold
		}
		if (autoPause7dThreshold.value != null && autoPause7dThreshold.value > 0) {
			newExtra.auto_pause_7d_threshold = autoPause7dThreshold.value / 100
		} else {
			delete newExtra.auto_pause_7d_threshold
		}
		if (autoPause5hDisabled.value) {
			newExtra.auto_pause_5h_disabled = true
		} else {
			delete newExtra.auto_pause_5h_disabled
		}
		if (autoPause7dDisabled.value) {
			newExtra.auto_pause_7d_disabled = true
		} else {
			delete newExtra.auto_pause_7d_disabled
		}
		if (editingAccount.value.type === 'oauth' && !isSparkShadow.value) {
			newExtra.auto_reset_credit_enabled = autoResetCreditEnabled.value
			newExtra.auto_reset_credit_5h_disabled = !autoResetCredit5hSelected.value
			newExtra.auto_reset_credit_7d_disabled = !autoResetCredit7dSelected.value
			const assignAutoResetThreshold = (
				key: 'auto_reset_credit_5h_threshold' | 'auto_reset_credit_7d_threshold',
				draft: number
			) => {
				const saved = editingAccount.value?.extra?.[key]
				if (isValidAutoResetThreshold(draft)) {
					newExtra[key] = draft / 100
				} else if (typeof saved === 'number' && isValidAutoResetThreshold(saved * 100)) {
					newExtra[key] = saved
				} else {
					delete newExtra[key]
				}
			}
			assignAutoResetThreshold('auto_reset_credit_5h_threshold', autoResetCredit5hThreshold.value)
			assignAutoResetThreshold('auto_reset_credit_7d_threshold', autoResetCredit7dThreshold.value)
		}
		// 运行态只允许后端服务更新，账号编辑不得回写旧状态。
		delete newExtra.codex_auto_reset_credit_state

		delete newExtra.codex_image_generation_bridge_enabled
      switch (codexImageToolMode.value) {
        case 'enabled':
        case 'disabled':
          newExtra.codex_image_generation_bridge = codexImageToolMode.value === 'enabled'
          delete newExtra.codex_image_generation_explicit_tool_policy
          break
        case 'block':
          newExtra.codex_image_generation_explicit_tool_policy = 'strip'
          delete newExtra.codex_image_generation_bridge
          break
        default:
          delete newExtra.codex_image_generation_bridge
          delete newExtra.codex_image_generation_explicit_tool_policy
      }

      updatePayload.extra = newExtra
    }

    // For apikey/bedrock/service_account accounts, handle quota_limit in extra
    if (supportsAccountQuota(editingAccount.value.type)) {
      const currentExtra = (updatePayload.extra as Record<string, unknown>) ||
        (editingAccount.value.extra as Record<string, unknown>) || {}
      const newExtra: Record<string, unknown> = { ...currentExtra }
      // 上游倍率自动探测对全部 API-key 平台开放（sub2api 上游即可应答），
      // Bedrock 凭证无静态 Key 不参与。
      if (editingAccount.value.type === 'apikey') {
        delete newExtra.upstream_billing_probe_enabled
        delete newExtra.upstream_billing_rate_sync_enabled
        delete newExtra.upstream_billing_group_sync_enabled
        if (editingAccount.value.platform === 'ollama_cloud' && !isOpenAIModelRestrictionDisabled.value) {
          // 编辑弹窗统一通过 credentials.model_mapping 维护模型限制；清理历史 extra.allowed_models，
          // 防止清空模型保存后被旧 extra.allowed_models 静默复活或绕过空清单拒绝。
          delete newExtra.allowed_models
        }
      }
      quota.writeLimits(newExtra, 'update')
      updatePayload.extra = newExtra
    }

    // 上游ID头名只在改动时写回 extra，避免用弹窗打开时的快照覆盖运行态键。
    const nextUpstreamRequestIdHeader = upstreamRequestIdHeader.value.trim()
    if (nextUpstreamRequestIdHeader !== readUpstreamRequestIdHeader(editingAccount.value.extra)) {
      const currentExtra = (updatePayload.extra as Record<string, unknown>) || (editingAccount.value.extra as Record<string, unknown>) || {}
      const newExtra: Record<string, unknown> = { ...currentExtra }
      if (nextUpstreamRequestIdHeader) {
        newExtra.upstream_request_id_header = nextUpstreamRequestIdHeader
      } else {
        delete newExtra.upstream_request_id_header
      }
      updatePayload.extra = newExtra
    }

    if (!isValidAccountCostMultiplier(costMultiplier.value)) {
      appStore.showError(t('admin.accounts.costMultiplierInvalid'))
      return
    }
    const costExtra: Record<string, unknown> = {
      ...((updatePayload.extra as Record<string, unknown>) || editingAccount.value.extra || {})
    }
    // This API-only setting has no editor control. Omit the loaded value so
    // the repository keeps the latest basis, including a concurrent clear.
    delete costExtra.token_procurement_basis
    const originalPrices = readImagePrices(editingAccount.value.extra)
    if (purchaseTiers.some(tier => String(imagePurchasePrices.value[tier]) !== String(originalPrices[tier]))) {
      const prices: Record<string, number> = {}
      for (const tier of purchaseTiers) {
        const value = imagePurchasePrices.value[tier]
        if (value === '') continue
        const price = Number(value)
        if (!isValidAccountCostMultiplier(price)) {
          appStore.showError(t('admin.accounts.costMultiplierInvalid'))
          return
        }
        prices[tier] = price
      }
      costExtra.image_purchase_prices = prices
    } else {
      delete costExtra.image_purchase_prices
    }
    // An unrelated edit must not restore a cost loaded before a probe updated it.
    if (costMultiplier.value !== readAccountCostMultiplier(editingAccount.value.extra)) {
      costExtra.cost_multiplier = costMultiplier.value
    } else {
      delete costExtra.cost_multiplier
    }
    if (editingAccount.value.type === 'apikey' && costMultiplierAutoSync.value !== (editingAccount.value.extra?.cost_multiplier_auto_sync !== false)) {
      costExtra.cost_multiplier_auto_sync = costMultiplierAutoSync.value
    } else {
      delete costExtra.cost_multiplier_auto_sync
    }
    if (editingAccount.value.platform === 'anthropic') {
      const minimum = probePenaltyMinimum.value
      if (!Number.isFinite(minimum) || minimum < 0 || minimum > 1000 || (probePenaltyEnabled.value && minimum <= 0) || Math.abs(minimum * 1e8 - Math.round(minimum * 1e8)) > 0.00001) {
        appStore.showError(t('admin.accounts.probePenalty.invalid'))
        return
      }
      const original = editingAccount.value.extra?.probe_penalty as { enabled?: boolean; minimum_charge?: number } | undefined
      if (probePenaltyEnabled.value !== (original?.enabled === true) || minimum !== (original?.minimum_charge ?? 0.001)) {
        costExtra.probe_penalty = { enabled: probePenaltyEnabled.value, minimum_charge: minimum }
      } else {
        delete costExtra.probe_penalty
      }
    }
    delete costExtra.new_api_apply_usd_rate
    if (supportsDomesticRouteProbe.value && domesticRouteAutoSchedule.value) {
      costExtra.domestic_route_auto_schedule = true
    } else {
      delete costExtra.domestic_route_auto_schedule
    }
    const originalModelSync = editingAccount.value.extra?.model_whitelist_auto_sync == null || editingAccount.value.extra.model_whitelist_auto_sync.enabled === true
    if (modelWhitelistAutoSync.value !== originalModelSync || (platformChanged.value && !modelWhitelistAutoSync.value)) {
      costExtra.model_whitelist_auto_sync = { enabled: modelWhitelistAutoSync.value }
    } else {
      delete costExtra.model_whitelist_auto_sync
    }
    updatePayload.extra = costExtra
    if (
      updatePayload.extra &&
      typeof updatePayload.extra === 'object' &&
      !(editingAccount.value.platform === 'openai' && editingAccount.value.type === 'oauth' && !isSparkShadow.value)
    ) {
      const sanitizedExtra = updatePayload.extra as Record<string, unknown>
      delete sanitizedExtra.auto_reset_credit_enabled
      delete sanitizedExtra.auto_reset_credit_5h_disabled
      delete sanitizedExtra.auto_reset_credit_7d_disabled
      delete sanitizedExtra.auto_reset_credit_5h_threshold
      delete sanitizedExtra.auto_reset_credit_7d_threshold
      delete sanitizedExtra.codex_auto_reset_credit_state
    }

    await mixed.run(() => submitUpdateAccount(accountID, updatePayload))
  } catch (error: any) {
    appStore.showError(error.message || t('admin.accounts.failedToUpdate'))
  }
}

</script>
