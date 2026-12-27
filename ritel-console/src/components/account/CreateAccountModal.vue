<template>
  <BaseDialog
    :show="show"
    :title="t('admin.accounts.createAccount')"
    width="wide"
    @close="handleClose"
  >
    <ol v-if="isOAuthFlow" class="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2">
      <li v-for="(title, index) in [t('admin.accounts.oauth.authMethod'), oauthStepTitle]" :key="index" class="flex items-center gap-2 font-semibold"
        :class="step === index + 1 ? 'text-ink' : 'text-ink-muted'" :aria-current="step === index + 1 ? 'step' : undefined">
        <BrandShape shape="cookie9" :size="36" :tone="step === index + 1 ? 'solid' : 'neutral'">{{ index + 1 }}</BrandShape>{{ title }}
      </li>
    </ol>

    <!-- Step 1: Basic Info -->
    <form
      v-if="step === 1"
      id="create-account-form"
      @submit.prevent="handleSubmit"
      class="space-y-5"
    >
    <AccountFormLayout>
      <AccountFormSection name="basic">
          <div>
            <p :id="'field-' + fieldLabelScope + '-platform'" class="input-label">{{ t('admin.accounts.platform') }}</p>
            <div class="platform-picker" role="group" :aria-labelledby="'field-' + fieldLabelScope + '-platform'">
              <div v-for="row in platformRows" :key="row.testid" class="platform-row" :data-testid="row.testid">
                <template v-for="item in row.items" :key="item.id">
                  <button
                    type="button"
                    class="platform-chip"
                    :data-testid="`platform-button-${item.id}`"
                    :aria-pressed="form.platform === item.id"
                    @click="item.select()"
                  >
                    <PlatformIcon v-if="item.id !== 'gateway'" :platform="item.id" size="sm" />
                    {{ item.label }}
                  </button>
                  <NewFeatureBadge v-if="item.id === 'gateway'" :notice-id="NEW_FEATURE_NOTICES.crossPlatformGatewayAccounts" :user-id="authStore.user?.id" />
                </template>
              </div>
            </div>
          </div>

          <AccountTypePicker v-if="['anthropic', 'openai', 'grok', 'antigravity', 'gemini'].includes(form.platform)"
            :platform="form.platform" v-model:category="accountCategory" v-model:two-factor="openaiTwoFA"
            v-model:bps="openaiBPSOAuth" v-model:antigravity="antigravityAccountType">
            <template v-if="form.platform === 'gemini'" #action>
              <button type="button" class="btn btn-ghost btn-sm" @click="showGeminiHelpDialog = true">
                {{ t('admin.accounts.gemini.helpButton') }}
              </button>
            </template>
            <p v-if="form.platform === 'anthropic' && accountCategory === 'service_account'" class="input-hint">
              {{ t('admin.accounts.vertexAnthropicHint') }}
            </p>
            <p v-if="isOpenAITwoFA" class="input-hint">{{ t('openaiRelogin.twoFA.nameHint') }}</p>
            <div v-if="isOpenAIBPSOAuth" class="mt-3 space-y-2" data-testid="bps-oauth-models">
              <p class="input-hint">{{ t('admin.accounts.oauth.openai.excelLoginHint') }}</p>
              <span class="input-label">{{ t('admin.accounts.openai.excelBPSModels') }}</span>
              <ModelWhitelistSelector v-model="bpsOAuthModels" platform="openai" />
            </div>
          </AccountTypePicker>

          <ProviderModeFields v-if="isOpenCodeGoPlatform" v-model="openCodeAccountMode" :platform="form.platform" />
          <ProviderModeFields v-else-if="form.platform === 'ollama_cloud'" v-model="ollamaAccountMode"
            v-model:credit="ollamaMonthlyCreditUsdInput" :platform="form.platform">
            <template #notice>
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.ollamaCloudPlatform" :user-id="authStore.user?.id" />
            </template>
          </ProviderModeFields>
          <ProviderModeFields v-else-if="isMultiProtocolPlatform" v-model="accountMode" :platform="form.platform" />

          <div v-if="form.platform === 'gemini'">
            <div
              v-if="accountCategory === 'apikey' && geminiUpstreamProtocol === 'gemini' && isOfficialGeminiBaseUrl(apiKeyBaseUrl)"
              data-testid="gemini-apikey-note"
              class="mt-3 rounded-[18px] theme-info-panel px-3 py-2 text-xs bg-surface-2"
            >
              <p>{{ t('admin.accounts.gemini.accountType.apiKeyNote') }}</p>
              <div class="mt-2 flex flex-wrap gap-2">
                <a
                  :href="geminiHelpLinks.apiKey"
                  class="font-medium theme-action-link hover:underline"
                  target="_blank"
                  rel="noreferrer"
                >
                  {{ t('admin.accounts.gemini.accountType.apiKeyLink') }}
                </a>
              </div>
            </div>

            <div
              v-if="accountCategory === 'service_account'"
              class="mt-3 rounded-[18px] theme-info-panel px-3 py-2 text-xs bg-surface-2"
            >
              <p>{{ t('admin.accounts.vertexGeminiHint') }}</p>
            </div>

            <!-- OAuth Type Selection (only show when oauth-based is selected) -->
            <div v-if="accountCategory === 'oauth-based'" class="mt-4">
              <label class="input-label">{{ t('admin.accounts.oauth.gemini.oauthTypeLabel') }}</label>
              <div class="mt-2 grid gap-2 sm:grid-cols-2">
                <!-- Google One OAuth -->
                <button
                  type="button"
                  @click="handleSelectGeminiOAuthType('google_one')"
                  :class="[
                    'flex items-center gap-3 rounded-[18px] p-3 text-left transition-colors',
                    geminiOAuthType === 'google_one'
                      ? 'badge-primary'
                      : 'bg-surface-3 hover:bg-surface-4'
                  ]"
                >
                  <div
                    :class="[
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-[14px]',
                      geminiOAuthType === 'google_one'
                        ? 'bg-[var(--ritel-primary)] text-[var(--ritel-on-primary)]'
                        : 'bg-surface-4 text-ink-muted'
                    ]"
                  >
                    <Icon name="user" size="sm" />
                  </div>
                  <div class="min-w-0">
                    <span class="block text-sm font-medium text-ink">
                      Google One
                    </span>
                    <span class="text-xs text-ink-muted">
                      {{ t('admin.accounts.gemini.oauthType.googleOneDesc') }}
                    </span>
                    <div class="mt-2 flex flex-wrap gap-1">
                      <span
                        class="badge-purple rounded-full px-2 py-0.5 text-xs font-semibold"
                      >
                        {{ t('admin.accounts.gemini.oauthType.badges.individuals') }}
                      </span>
                      <span
                        class="badge-success rounded-full px-2 py-0.5 text-xs font-semibold"
                      >
                        {{ t('admin.accounts.gemini.oauthType.badges.noGcp') }}
                      </span>
                    </div>
                  </div>
                </button>

                <!-- GCP Code Assist OAuth -->
                <button
                  type="button"
                  @click="handleSelectGeminiOAuthType('code_assist')"
                  :class="[
                    'flex items-center gap-3 rounded-[18px] p-3 text-left transition-colors',
                    geminiOAuthType === 'code_assist'
                      ? 'badge-primary'
                      : 'bg-surface-3 hover:bg-surface-4'
                  ]"
                >
                  <div
                    :class="[
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-[14px]',
                      geminiOAuthType === 'code_assist'
                        ? 'bg-[var(--ritel-primary)] text-[var(--ritel-on-primary)]'
                        : 'bg-surface-4 text-ink-muted'
                    ]"
                  >
                    <Icon name="cloud" size="sm" />
                  </div>
                  <div class="min-w-0">
                    <span class="block text-sm font-medium text-ink">
                      GCP Code Assist
                    </span>
                    <span class="text-xs text-ink-muted">
                      {{ t('admin.accounts.gemini.oauthType.codeAssistDesc') }}
                    </span>
                    <div class="mt-1 text-xs text-ink-muted">
                      {{ t('admin.accounts.gemini.oauthType.codeAssistRequirement') }}
                      <a
                        :href="geminiHelpLinks.gcpProject"
                        class="ml-1 theme-action-link hover:underline"
                        target="_blank"
                        rel="noreferrer"
                      >
                        {{ t('admin.accounts.gemini.oauthType.gcpProjectLink') }}
                      </a>
                    </div>
                    <div class="mt-2 flex flex-wrap gap-1">
                      <span
                        class="badge-info rounded-full px-2 py-0.5 text-xs font-semibold"
                      >
                        {{ t('admin.accounts.gemini.oauthType.badges.enterprise') }}
                      </span>
                      <span
                        class="badge-success rounded-full px-2 py-0.5 text-xs font-semibold"
                      >
                        {{ t('admin.accounts.gemini.oauthType.badges.highConcurrency') }}
                      </span>
                    </div>
                  </div>
                </button>
              </div>

              <details class="mt-3" :open="geminiOAuthType === 'ai_studio'">
                <summary class="font-medium">{{ t('admin.accounts.gemini.oauthType.customTitle') }}</summary>
                <button
                  type="button"
                  :disabled="!geminiAIStudioOAuthEnabled"
                  @click="handleSelectGeminiOAuthType('ai_studio')"
                  :class="[
                    'flex w-full items-center gap-3 rounded-[18px] p-3 text-left transition-colors',
                    !geminiAIStudioOAuthEnabled ? 'cursor-not-allowed opacity-60' : '',
                    geminiOAuthType === 'ai_studio'
                      ? 'badge-primary'
                      : 'bg-surface-3 hover:bg-surface-4'
                  ]"
                >
                  <div
                    :class="[
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-[14px]',
                      geminiOAuthType === 'ai_studio'
                        ? 'bg-[var(--ritel-primary)] text-[var(--ritel-on-primary)]'
                        : 'bg-surface-4 text-ink-muted'
                    ]"
                  >
                    <svg
                      class="h-4 w-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      stroke-width="1.5"
                    >
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
                      />
                    </svg>
                  </div>
                  <div class="min-w-0">
                    <span class="block text-sm font-medium text-ink">
                      {{ t('admin.accounts.gemini.oauthType.customTitle') }}
                    </span>
                    <span class="text-xs text-ink-muted">
                      {{ t('admin.accounts.gemini.oauthType.customDesc') }}
                    </span>
                    <div class="mt-1 text-xs text-ink-muted">
                      {{ t('admin.accounts.gemini.oauthType.customRequirement') }}
                    </div>
                    <div class="mt-2 flex flex-wrap gap-1">
                      <span
                        class="badge-warning rounded-full px-2 py-0.5 text-xs font-semibold"
                      >
                        {{ t('admin.accounts.gemini.oauthType.badges.orgManaged') }}
                      </span>
                      <span
                        class="badge-warning rounded-full px-2 py-0.5 text-xs font-semibold"
                      >
                        {{ t('admin.accounts.gemini.oauthType.badges.adminRequired') }}
                      </span>
                    </div>
                  </div>
                  <span
                    v-if="!geminiAIStudioOAuthEnabled"
                    class="badge-warning ml-auto shrink-0 rounded-full px-2 py-0.5 text-xs"
                  >
                    {{ t('admin.accounts.oauth.gemini.aiStudioNotConfiguredShort') }}
                  </span>
                </button>

                <div
                  v-if="!geminiAIStudioOAuthEnabled"
                  class="input-hint"
                >{{ t('admin.accounts.oauth.gemini.aiStudioNotConfiguredTip') }}</div>
              </details>
            </div>

            <!-- Tier selection (used as fallback when auto-detection is unavailable/fails) -->
            <div v-if="accountCategory === 'oauth-based'" class="mt-4" data-testid="gemini-oauth-tier">
              <label :id="'field-' + fieldLabelScope + '-5'" class="input-label">{{ t('admin.accounts.gemini.tier.label') }}</label>
              <div class="mt-2">
                <select :aria-labelledby="'field-' + fieldLabelScope + '-5'"
                  v-if="geminiOAuthType === 'google_one'"
                  v-model="geminiTierGoogleOne"
                  class="input"
                >
                  <option value="google_one_free">{{ t('admin.accounts.gemini.tier.googleOne.free') }}</option>
                  <option value="google_ai_pro">{{ t('admin.accounts.gemini.tier.googleOne.pro') }}</option>
                  <option value="google_ai_ultra">{{ t('admin.accounts.gemini.tier.googleOne.ultra') }}</option>
                </select>

                <select :aria-labelledby="'field-' + fieldLabelScope + '-5'"
                  v-else-if="geminiOAuthType === 'code_assist'"
                  v-model="geminiTierGcp"
                  class="input"
                >
                  <option value="gcp_standard">{{ t('admin.accounts.gemini.tier.gcp.standard') }}</option>
                  <option value="gcp_enterprise">{{ t('admin.accounts.gemini.tier.gcp.enterprise') }}</option>
                </select>

                <select :aria-labelledby="'field-' + fieldLabelScope + '-5'"
                  v-else
                  v-model="geminiTierAIStudio"
                  class="input"
                >
                  <option value="aistudio_free">{{ t('admin.accounts.gemini.tier.aiStudio.free') }}</option>
                  <option value="aistudio_paid">{{ t('admin.accounts.gemini.tier.aiStudio.paid') }}</option>
                </select>
              </div>
              <p class="input-hint">{{ t('admin.accounts.gemini.tier.hint') }}</p>
            </div>
          </div>

          <AccountBasicFields scope="create" v-model:name="form.name" v-model:notes="form.notes" v-model:stream-only="form.stream_only"
            v-model:auto="upstreamGroupSyncEnabled" v-model:probe="upstreamBillingAutoProbeEnabled"
            :source="upstreamGroupSource" :api-key="form.type === 'apikey'" :optional-name="isGrokSSOInputMethod || isOpenAITwoFA">
            <div >
              <!-- Mixed Scheduling (only for antigravity accounts) -->
              <div v-if="form.platform === 'antigravity'" class="flex items-center gap-2">
                <label class="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    v-model="mixedScheduling"
                  />
                  <span class="text-sm font-medium text-ink">
                    {{ t('admin.accounts.mixedScheduling') }}
                  </span>
                </label>
                <HelpTooltip :content="t('admin.accounts.mixedSchedulingTooltip')" width-class="w-72">
                </HelpTooltip>
              </div>
              <div v-if="form.platform === 'antigravity'" class="mt-3 flex items-center gap-2">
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

              <!-- Group Selection - 仅标准模式显示 -->
              <GroupSelector
                v-model="form.group_ids"
                :groups="groups"
                :platform="form.platform"
                :mixed-scheduling="mixedScheduling"
                data-testid="account-form-groups"
              />
            </div>
          </AccountBasicFields>
          <div>
            <UpstreamChannelSelector v-model="initialChannelId" @update:model-value="initialChannelConfirmed = false" />
            <label v-if="initialChannelId > 0" class="mt-3 flex gap-2 text-sm"><input v-model="initialChannelConfirmed" type="checkbox" data-testid="confirm-create-channel" />{{ t('upstreamEntities.confirmCreate') }}</label>
          </div>
      </AccountFormSection>

      <AccountFormSection name="connection">
          <div v-if="form.platform === 'gateway' && authStore.isAdmin && !mediaKind">
            <button type="button" class="btn btn-secondary" data-testid="open-upstream-pool" @click="openUpstreamPool">{{ t('upstreamPools.switchToPool') }}</button>
            <UpstreamPoolNotice :user-id="authStore.user?.id" />
            <p class="input-hint">{{ t('upstreamPools.switchHint') }}</p>
          </div>
          <GatewayAccountFields v-if="form.platform === 'gateway'" v-model:kind="gatewayKind" v-model:base-url="gatewayBaseUrl"
            v-model:api-key="gatewayApiKey" v-model:probe="upstreamBillingAutoProbeEnabled" />

          <!-- Add Method (only for Anthropic OAuth-based type) -->
          <div v-if="form.platform === 'anthropic' && isOAuthFlow">
            <label class="input-label">{{ t('admin.accounts.addMethod') }}</label>
            <div class="mt-2 flex gap-4">
              <label class="flex cursor-pointer items-center">
                <input
                  v-model="addMethod"
                  type="radio"
                  value="oauth"
                  class="mr-2 text-[var(--ritel-primary)]"
                />
                <span class="text-sm text-ink">{{ t('admin.accounts.types.oauth') }}</span>
              </label>
              <label class="flex cursor-pointer items-center">
                <input
                  v-model="addMethod"
                  type="radio"
                  value="setup-token"
                  class="mr-2 text-[var(--ritel-primary)]"
                />
                <span class="text-sm text-ink">{{
                  t('admin.accounts.setupTokenLongLived')
                }}</span>
              </label>
            </div>
          </div>

          <ProviderProtocolFields v-if="isMultiProtocolPlatform" v-model="apiProtocol" :endpoints="cnAdaptiveProtocolOptions" />
          <ZhipuTeamFields v-if="form.platform === 'zhipu' && accountMode === 'coding'"
            v-model:organization="zhipuOrganization" v-model:project="zhipuProject" />

          <div v-if="form.platform === 'antigravity' && antigravityAccountType === 'oauth'">
            <label :id="'field-' + fieldLabelScope + '-6'" class="input-label">{{ t('admin.accounts.antigravityProjectIdLabel') }}</label>
            <input :aria-labelledby="'field-' + fieldLabelScope + '-6'"
              v-model="antigravityProjectId"
              data-testid="antigravity-project-id-input"
              type="text"
              class="input font-mono"
              :placeholder="t('admin.accounts.antigravityProjectIdPlaceholder')"
            />
            <p class="input-hint">{{ t('admin.accounts.antigravityProjectIdHint') }}</p>
          </div>

          <!-- Upstream config (only for Antigravity upstream type) -->
          <div v-if="form.platform === 'antigravity' && antigravityAccountType === 'upstream'" class="form-rows">
            <div>
              <label :id="'field-' + fieldLabelScope + '-7'" class="input-label">{{ t('admin.accounts.upstream.baseUrl') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-7'"
                v-model="upstreamBaseUrl"
                type="text"
                required
                class="input"
                placeholder="https://cloudcode-pa.googleapis.com"
              />
              <p class="input-hint">{{ t('admin.accounts.upstream.baseUrlHint') }}</p>
            </div>
            <div>
              <label :id="'field-' + fieldLabelScope + '-8'" class="input-label">{{ t('admin.accounts.upstream.apiKey') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-8'"
                v-model="upstreamApiKey"
                type="password"
                required
                class="input font-mono"
                placeholder="sk-..."
              />
              <p class="input-hint">{{ t('admin.accounts.upstream.apiKeyHint') }}</p>
            </div>
            <!-- 上游倍率自动探测：antigravity upstream 也是 API-key 账号 -->
            <div class="flex items-center justify-between gap-4">
              <div>
                <label class="input-label mb-0">{{ t('admin.accounts.upstreamBilling.autoProbe') }}</label>
                <p class="mt-1 text-xs text-ink-muted">
                  {{ t('admin.accounts.upstreamBilling.autoProbeHint') }}
                </p>
              </div>
              <Toggle
                v-model="upstreamBillingAutoProbeEnabled"
                data-testid="upstream-billing-auto-probe-antigravity"
                :aria-label="t('admin.accounts.upstreamBilling.autoProbe')"
              />
            </div>
          </div>

          <!-- Vertex Service Account -->
          <div v-if="(form.platform === 'gemini' || form.platform === 'anthropic') && accountCategory === 'service_account'" class="form-rows">
            <div v-if="form.platform === 'gemini'">
              <label class="input-label">{{ t('admin.accounts.vertexAuthMode') }}</label>
              <div class="mt-2 flex gap-4">
                <label class="flex cursor-pointer items-center">
                  <input
                    v-model="vertexAuthMode"
                    type="radio"
                    value="service_account"
                    class="mr-2 text-[var(--ritel-primary)]"
                  />
                  <span class="text-sm text-ink">{{ t('admin.accounts.vertexAuthModeServiceAccount') }}</span>
                </label>
                <label class="flex cursor-pointer items-center">
                  <input
                    v-model="vertexAuthMode"
                    type="radio"
                    value="apikey"
                    data-testid="vertex-auth-mode-apikey"
                    class="mr-2 text-[var(--ritel-primary)]"
                  />
                  <span class="text-sm text-ink">{{ t('admin.accounts.vertexAuthModeApiKey') }}</span>
                </label>
              </div>
            </div>

            <template v-if="vertexUsesApiKey">
              <div>
                <label :id="'field-' + fieldLabelScope + '-9'" class="input-label">API Key</label>
                <input :aria-labelledby="'field-' + fieldLabelScope + '-9'"
                  v-model="vertexApiKey"
                  type="password"
                  required
                  class="input font-mono"
                  data-testid="vertex-api-key-input"
                />
                <p class="input-hint">{{ t('admin.accounts.vertexApiKeyHint') }}</p>
              </div>
              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label :id="'field-' + fieldLabelScope + '-10'" class="input-label">Project ID</label>
                  <input :aria-labelledby="'field-' + fieldLabelScope + '-10'"
                    v-model="vertexProjectId"
                    type="text"
                    class="input font-mono"
                    data-testid="vertex-api-key-project-id-input"
                    :placeholder="t('admin.accounts.vertexApiKeyProjectIdPlaceholder')"
                  />
                  <p class="input-hint">{{ t('admin.accounts.vertexApiKeyProjectIdHint') }}</p>
                </div>
                <div v-if="vertexProjectId.trim()">
                  <label :id="'field-' + fieldLabelScope + '-11'" class="input-label">Location <NewFeatureBadge v-if="authStore.user?.id != null" :notice-id="NEW_FEATURE_NOTICES.vertexMultiRegion" :user-id="authStore.user?.id" /></label>
                  <select :aria-labelledby="'field-' + fieldLabelScope + '-11'"
                    v-model="vertexLocation"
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
            </template>

            <template v-else>
              <div>
                <label class="input-label">Service Account JSON</label>
                <input
                  ref="vertexServiceAccountFileInput"
                  type="file"
                  accept="application/json,.json"
                  class="hidden"
                  @change="handleVertexServiceAccountFile"
                />
                <div
                  :class="[
                    'rounded-[14px] border-2 border-dashed px-4 py-5 transition-colors',
                    vertexServiceAccountDragActive
                      ? 'badge-primary'
                      : 'bg-surface-3 hover:bg-surface-4'
                  ]"
                  @dragenter.prevent="vertexServiceAccountDragActive = true"
                  @dragover.prevent="vertexServiceAccountDragActive = true"
                  @dragleave.prevent="vertexServiceAccountDragActive = false"
                  @drop.prevent="handleVertexServiceAccountDrop"
                >
                  <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2 text-sm font-medium text-ink">
                        <Icon name="upload" size="sm" />
                        <span>{{ vertexClientEmail ? t('admin.accounts.vertexSaJsonLoaded') : t('admin.accounts.vertexSaJsonDrop') }}</span>
                      </div>
                      <p class="mt-1 text-xs text-ink-muted">
                        {{ vertexClientEmail ? t('admin.accounts.vertexSaJsonKeyHidden') : t('admin.accounts.vertexSaJsonDropHint') }}
                      </p>
                    </div>
                    <button
                      type="button"
                      class="btn btn-secondary shrink-0"
                      @click="vertexServiceAccountFileInput?.click()"
                    >
                      <Icon name="upload" size="sm" />
                      {{ t('admin.accounts.vertexSaJsonSelectBtn') }}
                    </button>
                  </div>
                  <div
                    v-if="vertexClientEmail"
                    class="mt-3 rounded-[18px] bg-surface-2 px-3 py-2 text-xs text-[var(--ritel-primary)]"
                  >
                    <div class="truncate">Project ID: <span class="font-mono">{{ vertexProjectId }}</span></div>
                    <div class="truncate">Client Email: <span class="font-mono">{{ vertexClientEmail }}</span></div>
                  </div>
                </div>
                <p class="input-hint">{{ t('admin.accounts.vertexSaJsonUploadHint') }}</p>
              </div>

              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label :id="'field-' + fieldLabelScope + '-12'" class="input-label">Project ID</label>
                  <input :aria-labelledby="'field-' + fieldLabelScope + '-12'"
                    v-model="vertexProjectId"
                    type="text"
                    class="input font-mono"
                    readonly
                    :placeholder="t('admin.accounts.vertexProjectIdPlaceholder')"
                  />
                </div>
                <div>
                  <label :id="'field-' + fieldLabelScope + '-13'" class="input-label">Location <NewFeatureBadge v-if="authStore.user?.id != null" :notice-id="NEW_FEATURE_NOTICES.vertexMultiRegion" :user-id="authStore.user?.id" /></label>
                  <select :aria-labelledby="'field-' + fieldLabelScope + '-13'"
                    v-model="vertexLocation"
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
            </template>
          </div>

          <!-- API Key input (only for apikey type, excluding Antigravity which has its own fields) -->
          <div v-if="form.type === 'apikey' && form.platform !== 'antigravity'" class="form-rows">
            <div v-if="!authStore.isObserver" class="flex flex-wrap items-center gap-2">
              <button type="button" class="btn btn-secondary" :aria-pressed="!providerImportMode" @click="providerImportMode = false">{{ t('matureProviders.manual') }}</button>
              <button type="button" data-testid="provider-import-mode" class="btn btn-secondary" :aria-pressed="providerImportMode" @click="providerImportMode = true; apiKeyValue = ''; upstreamBillingAutoProbeEnabled = false">{{ t('matureProviders.useProvider') }}</button>
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.matureProviderImport" :user-id="authStore.user?.id" />
            </div>
            <MatureProviderImport v-if="providerImportMode && !authStore.isObserver" :platform="form.platform" @select="providerSelection = $event" />
            <template v-if="!providerImportMode">
            <GeminiUpstreamProtocolSettings v-if="form.platform === 'gemini'" v-model="geminiUpstreamProtocol" v-model:urls="geminiUpstreamURLs" v-model:base-url="apiKeyBaseUrl" :user-id="authStore.user?.id" />
            <div v-if="(!isMultiProtocolPlatform || apiProtocol !== 'adaptive') && !(form.platform === 'gemini' && geminiUpstreamProtocol === 'adaptive')">
              <label :id="'field-' + fieldLabelScope + '-14'" class="input-label">{{ t('admin.accounts.baseUrl') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-14'"
                v-model="apiKeyBaseUrl"
                type="text"
                class="input"
                :placeholder="apiKeyBaseUrlPlaceholder"
              />
              <p v-if="baseUrlHint" class="input-hint">{{ baseUrlHint }}</p>
              <GrokBaseUrlPresets
                v-if="form.platform === 'grok'"
                class="mt-2"
                @select="apiKeyBaseUrl = $event"
              />
              <CnBaseUrlPresets
                v-if="isCNPlatform && !isOpenCodeGoPlatform"
                class="mt-2"
                :platform="cnPresetPlatform"
                :mode="cnPresetMode"
                :protocol="apiProtocol"
                :current-url="apiKeyBaseUrl"
                @select="onCnPresetSelect"
              />
            </div>
            <ProviderEndpointFields v-else-if="form.platform !== 'gemini'" v-model="adaptiveBaseUrls" :endpoints="cnAdaptiveProtocolOptions" />
            <OpenCodeGoProtocolRulesEditor
              v-if="routesByModel && apiProtocol === 'adaptive'"
              v-model:rows="openCodeGoProtocolRules"
              :platform="form.platform"
              :plan="currentOpenCodeOrCNMode()"
            />
            <div>
              <label :id="'field-' + fieldLabelScope + '-16'" class="input-label">{{ t('admin.accounts.apiKeyRequired') }}</label>
              <input :aria-labelledby="'field-' + fieldLabelScope + '-16'"
                v-model="apiKeyValue"
                type="password"
                required
                class="input font-mono"
                :placeholder="apiKeyValuePlaceholder"
              />
              <p v-if="apiKeyHint" class="input-hint">{{ apiKeyHint }}</p>
            </div>

            </template>
            <!-- 上游倍率自动探测：全部 API-key 平台可用（所在区块已限定 apikey 类型） -->
            <div
              class="flex items-center justify-between gap-4"
            >
              <div>
                <label class="input-label mb-0">{{ t('admin.accounts.upstreamBilling.autoProbe') }}</label>
                <p class="mt-1 text-xs text-ink-muted">
                  {{ t('admin.accounts.upstreamBilling.autoProbeHint') }}
                </p>
              </div>
              <Toggle
                v-model="upstreamBillingAutoProbeEnabled"
                :disabled="providerImportMode"
                data-testid="upstream-billing-auto-probe"
                :aria-label="t('admin.accounts.upstreamBilling.autoProbe')"
              />
            </div>

            <!-- Gemini API Key tier selection -->
            <div v-if="form.platform === 'gemini' && geminiUpstreamProtocol === 'gemini' && isOfficialGeminiBaseUrl(apiKeyBaseUrl)">
              <label :id="'field-' + fieldLabelScope + '-17'" class="input-label">{{ t('admin.accounts.gemini.tier.label') }}</label>
              <select :aria-labelledby="'field-' + fieldLabelScope + '-17'" v-model="geminiTierAIStudio" class="input" data-testid="gemini-apikey-tier">
                <option value="aistudio_free">{{ t('admin.accounts.gemini.tier.aiStudio.free') }}</option>
                <option value="aistudio_paid">{{ t('admin.accounts.gemini.tier.aiStudio.paid') }}</option>
              </select>
              <p class="input-hint">{{ t('admin.accounts.gemini.tier.aiStudioHint') }}</p>
            </div>

            <PoolModeFields v-model="poolMode" />
            <GeminiCacheFields
              v-if="form.platform === 'gemini' && geminiUpstreamProtocol === 'gemini' && !isOfficialGeminiBaseUrl(apiKeyBaseUrl)"
              v-model:enabled="explicitCacheUpstreamEnabled" v-model:ttl="explicitCacheUpstreamMaxTTL" />
            <CustomErrorCodesField v-model="selectedErrorCodes" v-model:enabled="customErrorCodesEnabled"
              :active="show" :identity="form.platform" />

            <AccountHeaderFields v-if="isHeaderOverrideCapable(form.platform, 'apikey')" v-model="headers"
              allow-variables :user-id="authStore.user?.id" />
          </div>

          <!-- Bedrock credentials (only for Anthropic Bedrock type) -->
          <div v-if="form.platform === 'anthropic' && accountCategory === 'bedrock'" class="form-rows">
            <BedrockCredentialFields v-model="bedrock" />
            <PoolModeFields v-model="poolMode" />
          </div>

          <template v-if="form.platform === 'grok' && isOAuthFlow">
            <GrokOAuthEndpoint v-model="grokEndpoint" />
            <AccountHeaderFields v-model="headers" :allow-variables="false" :user-id="authStore.user?.id" />
          </template>

          <div v-if="!authStore.isObserver">
            <div class="mb-1 flex items-center gap-2">
              <label :id="`field-${fieldLabelScope}-proxy`" class="input-label mb-0">{{ t('admin.accounts.proxy') }}</label>
              <ProxyAdBanner />
            </div>
            <OpenAIProxySettings v-if="supportsProxyList" v-model:mode="proxyEditorMode" v-model:single-proxy-id="form.proxy_id"
              v-model:proxy-ids="proxyList" :proxies="proxyOptions" :native-ipv6="nativeIpv6" :auto-assign-ipv6="autoAssignIpv6"
              :loading="proxiesLoading" :load-error="proxiesLoadError"
              role="group" :aria-labelledby="`field-${fieldLabelScope}-proxy`" :user-id="authStore.user?.id" @retry="emit('retry-proxies')" />
            <ProxySelector v-else v-model="form.proxy_id" :proxies="proxyOptions" :native-ipv6="nativeIpv6" :auto-assign-ipv6="autoAssignIpv6"
              :disabled="proxiesLoading || proxiesLoadError" :aria-labelledby="`field-${fieldLabelScope}-proxy`" />
            <p v-if="isOpenAITwoFA && proxyEditorMode === 'request'" class="input-hint" role="alert" data-testid="openai-proxy-two-fa-hint">{{ t('admin.accounts.openai.proxyTwoFAFirstImport') }}</p>
            <p v-if="proxiesLoadError && (!supportsProxyList || proxyEditorMode === 'single')" class="input-hint" role="status">
              {{ t('admin.accounts.openai.bpsProxyLoadFailed') }}
              <button type="button" class="btn btn-secondary btn-sm" :disabled="proxiesLoading" @click="emit('retry-proxies')">{{ t('admin.accounts.openai.bpsProxyRetry') }}</button>
            </p>
          </div>

          <UpstreamRequestIdHeaderField
            v-model="upstreamRequestIdHeader"
            :platform="form.platform"
            :type="form.type"
          />
      </AccountFormSection>

      <AccountFormSection name="models">
          <GatewayModelSettings v-if="form.platform === 'gateway'" v-model:models="allowedModels" v-model:mappings="modelMappings"
            :sync-credentials="gatewaySyncCredentials" />

          <ModelRestrictionFields
            v-if="(form.type === 'apikey' && form.platform !== 'antigravity') || (form.platform === 'anthropic' && accountCategory === 'bedrock') || ((form.platform === 'openai' || form.platform === 'grok') && isOAuthFlow)"
            v-model:mode="modelRestrictionMode" v-model:mappings="modelMappings"
            :platforms="[form.platform]" :bedrock="accountCategory === 'bedrock'"
            :count="allowedModels.length" :unavailable="isOpenAIModelRestrictionDisabled"
          >
            <ModelWhitelistSelector v-model="allowedModels" :platform="form.platform"
              :sync-credentials="syncPreviewCredentials" @update:model-mappings="modelMappings = $event"
              @upstream-synced="upstreamModelsPreviewed = true" />
          </ModelRestrictionFields>
          <ModelMappingEditor v-if="form.platform === 'antigravity'" v-model="antigravityModelMappings" :presets="antigravityPresetMappings">
            <span class="input-label">{{ t('admin.accounts.modelRestriction') }}</span>
            <p class="input-hint">{{ t('admin.accounts.mapRequestModels') }}</p>
          </ModelMappingEditor>

          <ExtraImageModelsField
            v-if="form.platform === 'openai' && form.type === 'apikey'"
            v-model:models="openAI.images.models"
            v-model:prefixes="openAI.images.prefixes"
          />
      </AccountFormSection>

      <AccountFormSection name="scheduling">
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <AccountNumberField v-model="form.concurrency" field="concurrency" />
            <AccountNumberField v-model="form.load_factor" field="loadFactor" :placeholder="String(form.concurrency || 1)" />
            <AccountNumberField v-model="form.priority" field="priority" />
          </div>
          <AccountExpiryFields v-model="form.expires_at" v-model:pause="autoPauseOnExpired" />
          <TempUnschedulableRulesEditor
            v-model:enabled="tempUnschedEnabled"
            v-model:rules="tempUnschedRules"
            :user-id="authStore.user?.id"
          />

          <!-- 账号级自动停调阈值覆盖（可选）：关闭时跟随系统平台阈值 -->
          <SchedulingThresholdFields
            v-if="supportsCreateSchedulingThresholdOverride" creating
            v-model:enabled="createSchedulingThresholdOverrideEnabled"
            v-model:threshold="createSchedulingThresholdOverrideValue"
            :user-id="authStore.user?.id"
          />

          <!-- Intercept Warmup Requests (Anthropic/Antigravity) -->
          <div
            v-if="form.platform === 'anthropic' || form.platform === 'antigravity'"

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
            <AccountNumberField v-model="form.rate_multiplier" field="billingRateMultiplier" />
            <AccountNumberField v-model="costMultiplier" field="costMultiplier" />
          </div>
          <AccountQuotaSettings :account="form" :fields="quota.fields" />

          <AccountOptionToggle v-if="form.platform === 'anthropic' && accountCategory === 'apikey'" v-model="anthropic.cacheTtlBilling"
            label-key="admin.accounts.anthropic.cacheTtlBillingFromRequest" test-id="cache-ttl-billing-from-request-toggle">
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.cacheTtlBillingFromRequest" :user-id="authStore.user?.id" />
          </AccountOptionToggle>
          <OpenAIBillingFields v-if="showOpenAISettings" v-model="openAI.billing" scope="create" :base-url="apiKeyBaseUrl"
            :api-key="accountCategory === 'apikey'" :hide-long-context="hideAccountLongContextBilling" />
      </AccountFormSection>

      <AccountFormSection name="protocol">
          <QwenCacheSettings v-if="form.platform === 'qwen'" v-model:session-cache="qwenSessionCache" v-model:strict-affinity="qwenStrictAffinity" :user-id="authStore.user?.id" @base-url="setQwenBaseUrl" />

          <div v-if="form.platform === 'openai' && accountCategory === 'apikey'" >
            <label class="flex items-center gap-2">
              <input v-model="openAI.copilot" type="checkbox" data-testid="copilot-sdk-toggle" />
              <span>Copilot SDK</span>
            </label>
            <p class="input-hint">{{ t('admin.accounts.openai.copilotSDKDesc') }}</p>
          </div>

          <!-- OpenAI OAuth RPM limit -->
          <div
            v-if="form.platform === 'openai' && accountCategory === 'oauth-based' && addMethod === 'oauth'"

          >
            <AccountRpmSettings
              v-model:enabled="rpmLimitEnabled"
              v-model:base-rpm="baseRpm"
              strict
            />
          </div>

          <AccountAutoBPSSection v-if="autoBPSAvailable" v-model:draft="autoBPS.draft.value" :groups="groups" />

          <OpenAIRoutingFields v-if="showOpenAISettings" v-model="openAI.routing" v-model:ws="openAI.protocol.ws"
            scope="create" :type="form.type" />
          <AnthropicKeySettings v-if="form.platform === 'anthropic' && accountCategory === 'apikey'" v-model="anthropic" />
          <AccountWebSearchField v-if="form.platform === 'anthropic' && accountCategory === 'apikey' && webSearch.available.value"
            v-model="webSearch.mode.value" />
          <CodexAccountFields v-if="showOpenAISettings" v-model="openAI.codex"
            scope="create" :type="form.type" :video="showVideoSettings" />
          <OpenAICompactFields v-if="showOpenAISettings" v-model="openAI.protocol.compact"
            v-model:mappings="openAICompactModelMappings" />
          <OpenAIResponseFields v-if="form.platform === 'openai' && accountCategory === 'apikey'"
            v-model="openAI.protocol" v-model:backfill="openAI.images.backfill" />
      </AccountFormSection>
    </AccountFormLayout>
    </form>

    <!-- Step 2: OAuth Authorization -->
    <div v-else class="space-y-5">
      <OpenAITwoFAImport v-if="isOpenAITwoFA" :import-credential="importTwoFACredential" @busy="twoFABusy = $event" />
      <OAuthAuthorizationFlow
        v-else
        ref="oauthFlowRef"
        :add-method="form.platform === 'anthropic' ? addMethod : 'oauth'"
        :excel-oauth="isOpenAIBPSOAuth"
        :auth-url="currentAuthUrl"
        :session-id="currentSessionId"
        :loading="currentOAuthLoading"
        :error="currentOAuthError"
        :show-help="form.platform === 'anthropic'"
        :show-proxy-warning="form.platform !== 'openai' && form.platform !== 'grok' && !!form.proxy_id"
        :allow-multiple="form.platform === 'anthropic'"
        :show-cookie-option="form.platform === 'anthropic'"
        :show-refresh-token-option="form.platform === 'openai' || form.platform === 'antigravity' || form.platform === 'grok'"
        :show-mobile-refresh-token-option="form.platform === 'openai' && !isOpenAIBPSOAuth"
        :show-session-token-option="false"
        :show-access-token-option="false"
        :show-codex-session-import-option="form.platform === 'openai' && !isOpenAIBPSOAuth"
        :show-agent-identity-option="form.platform === 'openai' && !isOpenAIBPSOAuth"
        :show-codex-pat-option="form.platform === 'openai' && !isOpenAIBPSOAuth"
        :show-sso-option="form.platform === 'grok'"
        :show-email-password-option="false"
        :show-manual-option="true"
        :initial-input-method="'manual'"
        :platform="form.platform"
        :show-project-id="geminiOAuthType === 'code_assist'"
        @generate-url="handleGenerateUrl"
        @cookie-auth="handleCookieAuth"
        @validate-refresh-token="handleValidateRefreshToken"
        @validate-mobile-refresh-token="handleOpenAIValidateMobileRT"
        @validate-session-token="handleValidateSessionToken"
        @import-codex-session="handleOpenAIImportCodexSession"
        @import-codex-pat="handleOpenAIImportCodexPAT"
        @import-sso="handleGrokImportSSO"
        @authorize-password="handleGrokAuthorizePassword"
      />

    </div>

    <template #footer>
      <div v-if="step === 1" class="flex flex-wrap justify-end gap-3">
        <button @click="handleClose" type="button" class="btn btn-secondary">
          {{ t('common.cancel') }}
        </button>
        <button
          type="submit"
          form="create-account-form"
          :disabled="submitting || nativeIpv6?.allocating"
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
          {{
            isOAuthFlow
              ? t('common.next')
              : submitting
                ? t('admin.accounts.creating')
                : t('common.create')
          }}
        </button>
      </div>
      <div v-else class="flex flex-wrap justify-between gap-3">
        <button type="button" class="btn btn-secondary" :disabled="twoFABusy" @click="isOpenAITwoFA ? handleClose() : goBackToBasicInfo()">
          {{ t('common.back') }}
        </button>
        <button
          v-if="!isOpenAITwoFA && isManualInputMethod"
          type="button"
          :disabled="!canExchangeCode"
          class="btn btn-primary"
          @click="handleExchangeCode"
        >
          <svg
            v-if="currentOAuthLoading"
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
          {{
            currentOAuthLoading
              ? t('admin.accounts.oauth.verifying')
              : t('admin.accounts.oauth.completeAuth')
          }}
        </button>
      </div>
    </template>
  </BaseDialog>

  <!-- Gemini Help Dialog -->
  <BaseDialog
    :show="showGeminiHelpDialog"
    :title="t('admin.accounts.gemini.helpDialog.title')"
    width="wide"
    @close="showGeminiHelpDialog = false"
  >
    <div class="space-y-6">
      <!-- Setup Guide Section -->
      <div>
        <AppHeading as="h3" variant="subsection" class="mb-3 text-ink">
          {{ t('admin.accounts.gemini.setupGuide.title') }}
        </AppHeading>
        <div class="space-y-4">
          <div>
            <p class="mb-2 text-sm font-medium text-ink">
              {{ t('admin.accounts.gemini.setupGuide.checklistTitle') }}
            </p>
            <ul class="list-inside list-disc space-y-1 text-sm text-ink-muted">
              <li>{{ t('admin.accounts.gemini.setupGuide.checklistItems.usIp') }}</li>
              <li>{{ t('admin.accounts.gemini.setupGuide.checklistItems.age') }}</li>
            </ul>
          </div>
          <div>
            <p class="mb-2 text-sm font-medium text-ink">
              {{ t('admin.accounts.gemini.setupGuide.activationTitle') }}
            </p>
            <ul class="list-inside list-disc space-y-1 text-sm text-ink-muted">
              <li>{{ t('admin.accounts.gemini.setupGuide.activationItems.geminiWeb') }}</li>
              <li>{{ t('admin.accounts.gemini.setupGuide.activationItems.gcpProject') }}</li>
            </ul>
            <div class="mt-2 flex flex-wrap gap-2">
              <a
                href="https://policies.google.com/terms"
                target="_blank"
                rel="noreferrer"
                class="text-sm theme-action-link hover:underline"
              >
                {{ t('admin.accounts.gemini.setupGuide.links.countryCheck') }}
              </a>
              <span class="text-ink-muted">·</span>
              <a
                href="https://policies.google.com/country-association-form"
                target="_blank"
                rel="noreferrer"
                class="text-sm theme-action-link hover:underline"
              >
                {{ t('admin.accounts.gemini.setupGuide.links.countryChange') }}
              </a>
              <span class="text-ink-muted">·</span>
              <a
                href="https://gemini.google.com/gems/create?hl=en-US&pli=1"
                target="_blank"
                rel="noreferrer"
                class="text-sm theme-action-link hover:underline"
              >
                {{ t('admin.accounts.gemini.setupGuide.links.geminiWebActivation') }}
              </a>
              <span class="text-ink-muted">·</span>
              <a
                href="https://console.cloud.google.com"
                target="_blank"
                rel="noreferrer"
                class="text-sm theme-action-link hover:underline"
              >
                {{ t('admin.accounts.gemini.setupGuide.links.gcpProject') }}
              </a>
            </div>
          </div>
        </div>
      </div>

      <!-- Quota Policy Section -->
      <div class="border-t pt-6">
        <AppHeading as="h3" variant="subsection" class="mb-3 text-ink">
          {{ t('admin.accounts.gemini.quotaPolicy.title') }}
        </AppHeading>
        <p class="mb-4 text-xs text-[var(--ritel-gold-deep)]">
          {{ t('admin.accounts.gemini.quotaPolicy.note') }}
        </p>
        <div class="overflow-x-auto">
          <table class="w-full text-xs">
            <thead class="bg-surface-2">
              <tr>
                <th class="px-3 py-2 text-left font-medium text-ink">
                  {{ t('admin.accounts.gemini.quotaPolicy.columns.channel') }}
                </th>
                <th class="px-3 py-2 text-left font-medium text-ink">
                  {{ t('admin.accounts.gemini.quotaPolicy.columns.account') }}
                </th>
                <th class="px-3 py-2 text-left font-medium text-ink">
                  {{ t('admin.accounts.gemini.quotaPolicy.columns.limits') }}
                </th>
              </tr>
            </thead>
            <tbody class="divide-y">
              <tr>
                <td class="px-3 py-2 text-ink">
                  {{ t('admin.accounts.gemini.quotaPolicy.rows.googleOne.channel') }}
                </td>
                <td class="px-3 py-2 text-ink-muted">Free</td>
                <td class="px-3 py-2 text-ink-muted">
                  {{ t('admin.accounts.gemini.quotaPolicy.rows.googleOne.limitsFree') }}
                </td>
              </tr>
              <tr>
                <td class="px-3 py-2 text-ink"></td>
                <td class="px-3 py-2 text-ink-muted">Pro</td>
                <td class="px-3 py-2 text-ink-muted">
                  {{ t('admin.accounts.gemini.quotaPolicy.rows.googleOne.limitsPro') }}
                </td>
              </tr>
              <tr>
                <td class="px-3 py-2 text-ink"></td>
                <td class="px-3 py-2 text-ink-muted">Ultra</td>
                <td class="px-3 py-2 text-ink-muted">
                  {{ t('admin.accounts.gemini.quotaPolicy.rows.googleOne.limitsUltra') }}
                </td>
              </tr>
              <tr>
                <td class="px-3 py-2 text-ink">
                  {{ t('admin.accounts.gemini.quotaPolicy.rows.gcp.channel') }}
                </td>
                <td class="px-3 py-2 text-ink-muted">Standard</td>
                <td class="px-3 py-2 text-ink-muted">
                  {{ t('admin.accounts.gemini.quotaPolicy.rows.gcp.limitsStandard') }}
                </td>
              </tr>
              <tr>
                <td class="px-3 py-2 text-ink"></td>
                <td class="px-3 py-2 text-ink-muted">Enterprise</td>
                <td class="px-3 py-2 text-ink-muted">
                  {{ t('admin.accounts.gemini.quotaPolicy.rows.gcp.limitsEnterprise') }}
                </td>
              </tr>
              <tr>
                <td class="px-3 py-2 text-ink">
                  {{ t('admin.accounts.gemini.quotaPolicy.rows.aiStudio.channel') }}
                </td>
                <td class="px-3 py-2 text-ink-muted">Free</td>
                <td class="px-3 py-2 text-ink-muted">
                  {{ t('admin.accounts.gemini.quotaPolicy.rows.aiStudio.limitsFree') }}
                </td>
              </tr>
              <tr>
                <td class="px-3 py-2 text-ink"></td>
                <td class="px-3 py-2 text-ink-muted">Paid</td>
                <td class="px-3 py-2 text-ink-muted">
                  {{ t('admin.accounts.gemini.quotaPolicy.rows.aiStudio.limitsPaid') }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="mt-4 flex flex-wrap gap-3">
          <a
            :href="geminiQuotaDocs.codeAssist"
            target="_blank"
            rel="noreferrer"
            class="text-sm theme-action-link hover:underline"
          >
            {{ t('admin.accounts.gemini.quotaPolicy.docs.codeAssist') }}
          </a>
          <a
            :href="geminiQuotaDocs.aiStudio"
            target="_blank"
            rel="noreferrer"
            class="text-sm theme-action-link hover:underline"
          >
            {{ t('admin.accounts.gemini.quotaPolicy.docs.aiStudio') }}
          </a>
          <a
            :href="geminiQuotaDocs.vertex"
            target="_blank"
            rel="noreferrer"
            class="text-sm theme-action-link hover:underline"
          >
            {{ t('admin.accounts.gemini.quotaPolicy.docs.vertex') }}
          </a>
        </div>
      </div>

      <!-- API Key Links Section -->
      <div class="border-t pt-6">
        <AppHeading as="h3" variant="subsection" class="mb-3 text-ink">
          {{ t('admin.accounts.gemini.helpDialog.apiKeySection') }}
        </AppHeading>
        <div class="flex flex-wrap gap-3">
          <a
            :href="geminiHelpLinks.apiKey"
            target="_blank"
            rel="noreferrer"
            class="text-sm theme-action-link hover:underline"
          >
            {{ t('admin.accounts.gemini.accountType.apiKeyLink') }}
          </a>
          <a
            :href="geminiHelpLinks.aiStudioPricing"
            target="_blank"
            rel="noreferrer"
            class="text-sm theme-action-link hover:underline"
          >
            {{ t('admin.accounts.gemini.accountType.quotaLink') }}
          </a>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="flex justify-end">
        <button @click="showGeminiHelpDialog = false" type="button" class="btn btn-primary">
          {{ t('common.close') }}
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
import AccountNumberField from './AccountNumberField.vue'
import { importSchedule } from './accountScheduling'
import AccountExpiryFields from './AccountExpiryFields.vue'
import ProviderModeFields from './ProviderModeFields.vue'
import ProviderProtocolFields from './ProviderProtocolFields.vue'
import ProviderEndpointFields from './ProviderEndpointFields.vue'
import ZhipuTeamFields from './ZhipuTeamFields.vue'
import { applyProviderRouting, nativeEndpoints, switchProviderMode } from './providerRouting'
import AccountTypePicker, { type AccountCategory } from './AccountTypePicker.vue'
import AccountQuotaSettings from './AccountQuotaSettings.vue'
import { useAccountQuotaForm } from './useAccountQuotaForm'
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
import { applyOpenAISettings, bypassesModelRestriction, readOpenAISettings, leaveOpenAIPlatform, resetCodexOptions } from './openaiAccountSettings'
import TempUnschedulableRulesEditor from './TempUnschedulableRulesEditor.vue'
import { useTempUnschedRules } from './tempUnschedulableRules'
import ModelRestrictionFields from './ModelRestrictionFields.vue'
import ModelMappingEditor from './ModelMappingEditor.vue'
import { useAccountModels } from './useAccountModels'
import CustomErrorCodesField from './CustomErrorCodesField.vue'
import BedrockCredentialFields from './BedrockCredentialFields.vue'
import { applyBedrockCredentials, readBedrockCredentials, bedrockCreationError } from './bedrockCredentials'
import PoolModeFields from './PoolModeFields.vue'
import GeminiCacheFields from './GeminiCacheFields.vue'
import { readPoolMode, applyPoolMode, applyCustomErrorCodes } from './accountRetry'
import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import AppHeading from '@/components/common/AppHeading.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import AccountFormLayout from './AccountFormLayout.vue'
import AccountFormSection from './AccountFormSection.vue'
import { useMixedChannelConfirmation } from './useMixedChannelConfirmation'
import GeminiUpstreamProtocolSettings from './GeminiUpstreamProtocolSettings.vue'
import { applyGeminiUpstreamProtocol, emptyGeminiProtocolURLs, geminiUpstreamPreview, type GeminiUpstreamProtocol } from '@/utils/geminiUpstreamProtocol'
import QwenCacheSettings from './QwenCacheSettings.vue'
import { applyQwenCacheSettings } from './qwenCacheSettings'
import ExtraImageModelsField from '@/components/account/ExtraImageModelsField.vue'
import { DEFAULT_ACCOUNT_COST_MULTIPLIER, isValidAccountCostMultiplier } from '@/utils/accountCost'

import OpenAITwoFAImport from './OpenAITwoFAImport.vue'
import { createTokenGuardV2Account } from '@/api/admin/accountTokenGuardV2'
import type { OpenAIReloginCredentials } from '@/api/admin/openaiRelogin'
import { ref, reactive, computed, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

import {
  claudeModels,
  getPresetMappingsByPlatform,
  getModelsByPlatform,
  buildModelMappingObject,
  fetchAntigravityDefaultMappings,
  type ModelMappingEntry
} from '@/composables/useModelWhitelist'
import { adminAPI } from '@/api/admin'
import SchedulingThresholdFields from './SchedulingThresholdFields.vue'
import {
  ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY, MAX_THRESHOLD,
  clampAccountSchedulingThresholdOverride, supportsAccountSchedulingThresholdOverridePlatform,
} from './schedulingThreshold'
import { useAccountAutoBPS } from '@/composables/useAccountAutoBPS'
import {
  useAccountOAuth,
  type AddMethod,
  type AuthInputMethod
} from '@/composables/useAccountOAuth'
import { OPENAI_EXCEL_OAUTH_CLIENT_ID, useOpenAIOAuth } from '@/composables/useOpenAIOAuth'
import { useGeminiOAuth } from '@/composables/useGeminiOAuth'
import { useAntigravityOAuth } from '@/composables/useAntigravityOAuth'
import { useGrokOAuth } from '@/composables/useGrokOAuth'
import type {
  Proxy,
  AdminGroup,
  AccountPlatform,
  AccountType,
  CreateAccountRequest,
  CodexSessionImportMessage,
  CodexSessionImportResult,
} from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import UpstreamChannelSelector from './UpstreamChannelSelector.vue'
import { readChannelBindings, bindChannelAccounts } from '@/api/admin/upstreamChannels'
import type { CodexSessionImportRequest as UpstreamImportRequest, OpenAICodexPATCreateRequest as UpstreamPATRequest } from '@/types'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import MatureProviderImport, { type ProviderSelection } from './MatureProviderImport.vue'
import GatewayAccountFields from './GatewayAccountFields.vue'
import type { PoolImportSeed } from '@/features/admin-accounts/useAccountDialogs'
import UpstreamPoolNotice from './UpstreamPoolNotice.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import UpstreamRequestIdHeaderField from '@/components/account/UpstreamRequestIdHeaderField.vue'
import AccountBasicFields from './AccountBasicFields.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import ProxySelector from '@/components/common/ProxySelector.vue'
import { useCreateAccountProxies } from '@/composables/useAccountProxies'
import { isProxyAvailable, isSharedProxy } from '@/utils/oauthProxyPool'
import { extractApiErrorMessage } from '@/utils/apiError'
import OpenAIProxySettings from './OpenAIProxySettings.vue'
import ProxyAdBanner from '@/components/common/ProxyAdBanner.vue'
import GroupSelector from '@/components/common/GroupSelector.vue'
import ModelWhitelistSelector from '@/components/account/ModelWhitelistSelector.vue'
import GatewayModelSettings from '@/components/account/GatewayModelSettings.vue'
import AccountAutoBPSSection from '@/components/account/AccountAutoBPSSection.vue'
import Toggle from '@/components/common/Toggle.vue'
import AccountRpmSettings from '@/components/account/AccountRpmSettings.vue'
import { applyAccountRPMSettings } from '@/components/account/accountRpm'
import GrokBaseUrlPresets from '@/components/account/GrokBaseUrlPresets.vue'
import CnBaseUrlPresets from '@/components/account/CnBaseUrlPresets.vue'
import { applyExplicitCacheUpstreamCredentials, isOfficialGeminiBaseUrl } from '@/utils/geminiExplicitCache'
import OpenCodeGoProtocolRulesEditor from '@/components/account/OpenCodeGoProtocolRulesEditor.vue'
import AccountHeaderFields from './AccountHeaderFields.vue'
import GrokOAuthEndpoint from './GrokOAuthEndpoint.vue'
import { readHeaders, headerError, writeHeaders, readGrokEndpoint, grokUpstreamError, applyGrokUpstream } from './accountUpstreamFields'
import { allSelectedGroupsEnableLongContextPricing } from '@/components/account/longContextBilling'
import {
  applyAntigravityProjectID,
  applyInterceptWarmup,
  cloneOpenCodeGoProtocolRules,
  defaultCNAdaptiveBaseUrls,
  defaultCNBaseUrl,
  defaultOpenCodeProtocolRules,
  defaultProviderProtocolRules,
  isCNProviderPlatform,
  isHeaderOverrideCapable,
  isMultiProtocolApiKeyPlatform,
  parseOllamaMonthlyCreditUsd,
  providerRoutesByModel,
  resolveProviderAccountMode,
  type CnAccountMode,
  type CnApiProtocol,
  type CnNativeApiProtocol,
  type CnProviderPlatform,
  type OllamaCloudAccountMode,
  type OpenCodeAccountMode,
  type OpenCodeGoProtocolRule
} from '@/components/account/credentialsBuilder'
import { listPlatforms } from '@/constants/platformCatalog'
import { supportsAccountQuota } from '@/utils/accountQuota'
import { DEFAULT_EXCEL_BPS_MODELS, VERTEX_LOCATION_OPTIONS } from '@/constants/account'
import OAuthAuthorizationFlow from './OAuthAuthorizationFlow.vue'

// Type for exposed OAuthAuthorizationFlow component
// Note: defineExpose automatically unwraps refs, so we use the unwrapped types
interface OAuthFlowExposed {
  authCode: string
  oauthState: string
  projectId: string
  sessionKey: string
  refreshToken: string
  sessionToken: string
  codexSession: string
  codexPAT: string
  ssoCookie: string
  inputMethod: AuthInputMethod
  reset: () => void
}

const { t } = useI18n()

const oauthStepTitle = computed(() => {
  if (isOpenAITwoFA.value) return t('openaiRelogin.twoFA.title')
  if (isOpenAIBPSOAuth.value) return t('admin.accounts.oauth.openai.excelTitle')
  if (form.platform === 'openai') return t('admin.accounts.oauth.openai.title')
  if (form.platform === 'gemini') return t('admin.accounts.oauth.gemini.title')
  if (form.platform === 'antigravity') return t('admin.accounts.oauth.antigravity.title')
  if (form.platform === 'grok') return t('admin.accounts.oauth.grok.title')
  return t('admin.accounts.oauth.title')
})

// Platform-specific hints for API Key type
// 上游ID：直接上游声明请求标识的响应头名，留空不记录。
const costMultiplier = ref(DEFAULT_ACCOUNT_COST_MULTIPLIER)
const upstreamRequestIdHeader = ref('')
const withAccountExtraSettings = (extra?: Record<string, unknown>): Record<string, unknown> => {
  if (!isValidAccountCostMultiplier(costMultiplier.value)) {
    throw new Error(t('admin.accounts.costMultiplierInvalid'))
  }
  const name = upstreamRequestIdHeader.value.trim()
  return { ...(extra || {}), cost_multiplier: costMultiplier.value, ...(name ? { upstream_request_id_header: name } : {}) }
}

const baseUrlHint = computed(() => {
  if (form.platform === 'openai') return t('admin.accounts.openai.baseUrlHint')
  if (form.platform === 'gemini') return t(geminiUpstreamProtocol.value === 'gemini' ? 'admin.accounts.gemini.baseUrlHint' : 'admin.accounts.upstream.pleaseEnterBaseUrl')
  if (form.platform === 'grok') return ''
  return t('admin.accounts.baseUrlHint')
})

const apiKeyHint = computed(() => {
  if (form.platform === 'openai') return t('admin.accounts.openai.apiKeyHint')
  if (form.platform === 'gemini') return geminiUpstreamProtocol.value === 'gemini' ? t('admin.accounts.gemini.apiKeyHint') : ''
  // Grok 与多协议供应商没有对应的说明文案；通用文案指 Claude Console Key。
  if (form.platform === 'grok' || isMultiProtocolPlatform.value) return ''
  return t('admin.accounts.apiKeyHint')
})

// Base URL / API Key 占位符：国产供应商随账号类型变化。
const apiKeyBaseUrlPlaceholder = computed(() => {
  if (isMultiProtocolPlatform.value) {
    const mode = form.platform === 'opencode_go' ? openCodeAccountMode.value : accountMode.value
    return defaultCNBaseUrl(form.platform, mode, apiProtocol.value) || 'https://api.example.com'
  }
  switch (form.platform) {
    case 'openai':
      return 'https://api.openai.com'
    case 'gemini':
      return geminiUpstreamProtocol.value === 'gemini' ? 'https://generativelanguage.googleapis.com' : 'https://api.example.com'
    case 'grok':
      return 'https://api.x.ai/v1'
    case 'typesafe':
      return 'https://api.typesafe.ai'
    default:
      return 'https://api.anthropic.com'
  }
})

const apiKeyValuePlaceholder = computed(() => {
  switch (form.platform) {
    case 'openai':
      return 'sk-proj-...'
    case 'gemini':
      return geminiUpstreamProtocol.value === 'gemini' ? 'AQ.Ab...' : 'sk-...'
    case 'grok':
      return 'xai-...'
    case 'kimi':
      return 'sk-...'
    case 'zhipu':
      return '<api-key>.<secret>'
    case 'deepseek':
      return 'sk-...'
    case 'minimax':
    case 'opencode_go':
      return 'sk-...'
    case 'typesafe':
      return 'ts-...'
    case 'mistral':
      return 'API Key'
    default:
      return isMultiProtocolPlatform.value ? 'sk-...' : 'sk-ant-...'
  }
})

interface Props {
  show: boolean
  mediaKind?: 'image' | 'video'
  proxies: Proxy[]
  proxiesLoading?: boolean
  proxiesLoadError?: boolean
  groups: AdminGroup[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  close: []
  'retry-proxies': []
  'start-pool': [seed: PoolImportSeed]
  created: []
}>()

const appStore = useAppStore()
const authStore = useAuthStore()
const gatewayKind = ref<'sub2api' | 'new_api'>('sub2api')
const gatewayBaseUrl = ref('')
const gatewayApiKey = ref('')

const hideAccountLongContextBilling = computed(() => {
  return allSelectedGroupsEnableLongContextPricing(form.group_ids, props.groups)
})

// OAuth composables
const oauth = useAccountOAuth() // For Anthropic OAuth
const openaiOAuth = useOpenAIOAuth() // For OpenAI OAuth
const geminiOAuth = useGeminiOAuth() // For Gemini OAuth
const antigravityOAuth = useAntigravityOAuth() // For Antigravity OAuth
const grokOAuth = useGrokOAuth() // For Grok OAuth

// Computed: current OAuth state for template binding
const currentAuthUrl = computed(() => {
  if (form.platform === 'openai') return openaiOAuth.authUrl.value
  if (form.platform === 'gemini') return geminiOAuth.authUrl.value
  if (form.platform === 'antigravity') return antigravityOAuth.authUrl.value
  if (form.platform === 'grok') return grokOAuth.authUrl.value
  return oauth.authUrl.value
})

const currentSessionId = computed(() => {
  if (form.platform === 'openai') return openaiOAuth.sessionId.value
  if (form.platform === 'gemini') return geminiOAuth.sessionId.value
  if (form.platform === 'antigravity') return antigravityOAuth.sessionId.value
  if (form.platform === 'grok') return grokOAuth.sessionId.value
  return oauth.sessionId.value
})

const currentOAuthLoading = computed(() => {
  if (preparing.value) return true
  if (form.platform === 'openai') return openaiOAuth.loading.value
  if (form.platform === 'gemini') return geminiOAuth.loading.value
  if (form.platform === 'antigravity') return antigravityOAuth.loading.value
  if (form.platform === 'grok') return grokOAuth.loading.value
  return oauth.loading.value
})

const currentOAuthError = computed(() => {
  if (proxyError.value) return proxyError.value
  if (form.platform === 'openai') return openaiOAuth.error.value
  if (form.platform === 'gemini') return geminiOAuth.error.value
  if (form.platform === 'antigravity') return antigravityOAuth.error.value
  if (form.platform === 'grok') return grokOAuth.error.value
  return oauth.error.value
})

// Refs
const oauthFlowRef = ref<OAuthFlowExposed | null>(null)

// State
const step = ref(1)
const openaiTwoFA = ref(false)
const supportsProxyList = computed(() => form.platform === 'openai' && accountCategory.value === 'oauth-based')
const proxyEditorMode = ref<'single' | 'request'>('single')
const proxyList = ref<number[]>([])
const firstRequestProxy = () => proxyList.value.find(id => props.proxies.some(proxy => proxy.id === id && isSharedProxy(proxy) && isProxyAvailable(proxy)))
const proxyFingerprint = (proxy: Proxy) => JSON.stringify([proxy.protocol, proxy.host, proxy.port, proxy.username ?? '', proxy.password ?? ''])
let authorizationExit: { session: string; mode: 'single' | 'request'; id: number | null; fingerprint?: string } | null = null
function authorizationExitMatches() {
  const exit = authorizationExit
  if (!exit || exit.session !== openaiOAuth.sessionId.value || exit.mode !== proxyEditorMode.value) return false
  if (exit.mode === 'single' && form.proxy_id !== exit.id) return false
  if (exit.id === null || exit.id === 0) return exit.mode === 'single'
  const proxy = proxyOptions.value.find(p => p.id === exit.id)
  return !props.proxiesLoading && !props.proxiesLoadError && proxy && isProxyAvailable(proxy) && proxyFingerprint(proxy) === exit.fingerprint &&
    (exit.mode === 'single' || (isSharedProxy(proxy) && proxyList.value.includes(exit.id)))
}
function discardAuthorization(message: string) {
  authorizationExit = null
  openaiOAuth.resetState()
  openaiOAuth.error.value = message
}
function validProxyDraft(): boolean {
  if (!supportsProxyList.value || proxyEditorMode.value !== 'request') return true
  const error = isOpenAITwoFA.value ? 'proxyTwoFAFirstImport' : !proxyList.value.length ? 'proxyRequired'
    : props.proxiesLoading || props.proxiesLoadError || firstRequestProxy() === undefined ? 'proxyNoUsable' : null
  if (error) appStore.showError(t(`admin.accounts.openai.${error}`))
  return !error
}
const openaiBPSOAuth = ref(false)
const bpsOAuthModels = ref<string[]>([...DEFAULT_EXCEL_BPS_MODELS])
const isOpenAIBPSOAuth = computed(() => form.platform === 'openai' && accountCategory.value === 'oauth-based' && openaiBPSOAuth.value)
// Includes unresolved login ownership while the importer is paused for Retry.
const twoFABusy = ref(false)
const isOpenAITwoFA = computed(() => form.platform === 'openai' && accountCategory.value === 'oauth-based' && openaiTwoFA.value)
// 「降智后自动开启 BPS」：OpenAI OAuth / 2FA 添加时可选，账号建好后按这里的设置给每个新账号建一条质量运维规则。
const autoBPS = useAccountAutoBPS()
const globalBpsEnabled = computed(() => appStore.cachedPublicSettings?.excel_bps_enabled !== false)
const autoBPSAvailable = computed(() => globalBpsEnabled.value && form.platform === 'openai' && accountCategory.value === 'oauth-based' && !isOpenAIBPSOAuth.value)
const submitting = ref(false)
const accountCategory = ref<AccountCategory>('oauth-based') // UI selection for account category
const addMethod = ref<AddMethod>('oauth') // For oauth-based: 'oauth' or 'setup-token'
const geminiUpstreamProtocol = ref<GeminiUpstreamProtocol>('gemini')
const geminiUpstreamURLs = ref(emptyGeminiProtocolURLs())
const apiKeyBaseUrl = ref('https://api.anthropic.com')
const providerImportMode = ref(false), providerSelection = ref<ProviderSelection | null>(null)
const apiKeyValue = ref('')
const upstreamGroupSyncEnabled = ref(false)
const upstreamBillingAutoProbeEnabled = ref(true)
watch(upstreamBillingAutoProbeEnabled, (enabled) => {
  if (!enabled) upstreamGroupSyncEnabled.value = false
})

// ── 国产供应商（Kimi / Zhipu / DeepSeek）账号类型、API 协议与端点 ──
// 多协议供应商（国产厂商与走通用表单的供应商）的接入模式；OpenCode 用 openCodeAccountMode。
const accountMode = ref<string>('payg')
const openCodeAccountMode = ref<OpenCodeAccountMode>('zen')
// Ollama Cloud 双额度模式：legacy（5h/7d 滚动窗口）/ credits（月度美元信用池）。
const ollamaAccountMode = ref<OllamaCloudAccountMode>('ollama_legacy')
// credits 模式的月度信用额度录入（USD）；提交时解析，仅 credits 模式写入凭据。
const ollamaMonthlyCreditUsdInput = ref('60')
// API 协议决定转发端点与格式：cc=现有转换链，anthropic=原生直通（Claude Code），
// responses=deepseek / kimi 原生 Responses 端点（Codex）。与账号类型正交。
const apiProtocol = ref<CnApiProtocol>('adaptive')
const openCodeGoProtocolRules = ref<OpenCodeGoProtocolRule[]>(
  cloneOpenCodeGoProtocolRules(defaultOpenCodeProtocolRules('zen'))
)
// 智谱团队版 Coding Plan：组织/项目 ID，写入 credentials 供额度探测切换团队端点
const zhipuOrganization = ref('')
const zhipuProject = ref('')
const adaptiveBaseUrls = ref<Record<CnNativeApiProtocol, string>>({
  chat_completions: '',
  anthropic: '',
  responses: ''
})
const isCNPlatform = computed(() => isCNProviderPlatform(form.platform))
const isOpenCodeGoPlatform = computed(() => form.platform === 'opencode_go')
const isMultiProtocolPlatform = computed(() => isMultiProtocolApiKeyPlatform(form.platform))
const extraMultiProtocolPlatforms = computed(() =>
  listPlatforms().filter(spec => !!spec.multi_protocol && !isCNProviderPlatform(spec.id) && spec.id !== 'opencode_go' && spec.id !== 'ollama_cloud')
)
type PlatformChoice = { id: AccountPlatform; label: string; select: () => void }
const directPlatform = (id: AccountPlatform, label: string): PlatformChoice => ({ id, label, select: () => { form.platform = id } })
const cnPlatform = (id: CnProviderPlatform, label: string): PlatformChoice => ({ id, label, select: () => selectCNPlatform(id) })
const platformRows = computed<{ testid: string; items: PlatformChoice[] }[]>(() => [
  {
    testid: 'account-form-platform',
    items: [
      directPlatform('anthropic', 'Anthropic'), directPlatform('openai', 'OpenAI'), directPlatform('gemini', 'Gemini'),
      directPlatform('antigravity', 'Antigravity'), directPlatform('grok', 'Grok'),
      { id: 'typesafe', label: 'TypeSafe / Jev', select: selectTypeSafePlatform },
    ],
  },
  { testid: 'platform-row-cn', items: [cnPlatform('kimi', 'Kimi'), cnPlatform('zhipu', 'Zhipu GLM'), cnPlatform('deepseek', 'DeepSeek'), cnPlatform('minimax', 'MiniMax')] },
  {
    testid: 'platform-row-aggregators',
    items: [
      { id: 'opencode_go', label: 'OpenCode', select: selectOpenCodeGoPlatform },
      directPlatform('gateway', 'Sub2API / New API'),
      ...extraMultiProtocolPlatforms.value.map(spec => ({ id: spec.id as AccountPlatform, label: spec.display_name, select: () => selectGenericMultiProtocolPlatform(spec.id) })),
      { id: 'ollama_cloud', label: 'Ollama', select: selectOllamaCloudPlatform },
    ],
  },
])
// 账号级自动停调阈值覆盖（创建时可选）：写入 credentials.account_scheduling_threshold。
// 仅对后端白名单平台显示；关闭时跟随系统平台阈值。
const createSchedulingThresholdOverrideEnabled = ref(false)
const createSchedulingThresholdOverrideValue = ref<number>(MAX_THRESHOLD)
// handleSubmit 中走到通用 apikey 创建分支的条件：其余分支（OAuth 流程、Bedrock、
// Antigravity upstream、service_account）都会先行返回，不会写入阈值。
const submitsViaGenericApiKeyPath = computed(
  () =>
    !isOAuthFlow.value &&
    !(form.platform === 'anthropic' && accountCategory.value === 'bedrock') &&
    !(form.platform === 'antigravity' && antigravityAccountType.value === 'upstream') &&
    !(
      (form.platform === 'gemini' || form.platform === 'anthropic') &&
      accountCategory.value === 'service_account'
    )
)
const supportsCreateSchedulingThresholdOverride = computed(
  () =>
    supportsAccountSchedulingThresholdOverridePlatform(form.platform) &&
    submitsViaGenericApiKeyPath.value &&
    !(form.platform === 'ollama_cloud' && ollamaAccountMode.value === 'ollama_credits')
)
// 按模型分流的供应商（OpenCode 等）：adaptive 账号携带 protocol_rules。
const routesByModel = computed(() => providerRoutesByModel(form.platform))
function currentOpenCodeOrCNMode(): string {
  if (form.platform === "ollama_cloud") return ollamaAccountMode.value
  return isOpenCodeGoPlatform.value ? openCodeAccountMode.value : accountMode.value
}
// CnBaseUrlPresets 的 platform prop 是平台字面量联合类型，模板里不能写
// `as` 断言（其中的 `|` 会被 eslint 误判为 Vue2 filter 语法），经此 computed 传递。
const cnPresetPlatform = computed<CnProviderPlatform>(() => {
  if (isCNProviderPlatform(form.platform)) {
    return form.platform
  }
  return 'kimi'
})
// 国产厂商的接入模式只有 payg / coding（selectCNPlatform 已按 profile 规范化）。
const cnPresetMode = computed<CnAccountMode>(() => (accountMode.value === 'coding' ? 'coding' : 'payg'))
const adaptivePresetPlatform = computed<string>(() => {
  if (isMultiProtocolPlatform.value) return form.platform
  return cnPresetPlatform.value
})
const cnAdaptiveProtocolOptions = computed(() => nativeEndpoints(form.platform, currentOpenCodeOrCNMode()))

function resetAdaptiveBaseUrls(platform: string, mode: string) {
  adaptiveBaseUrls.value = defaultCNAdaptiveBaseUrls(platform, mode)
}
// 切换国产供应商平台：强制 apikey 类型，deepseek 无 coding 套餐故锁定 payg，
// 协议回落 adaptive，并把 base url 重置为该平台默认端点。
function selectCNPlatform(platform: CnProviderPlatform) {
  form.platform = platform
  form.type = 'apikey'
  accountCategory.value = 'apikey'
  apiProtocol.value = 'adaptive'
  // deepseek 无 coding 套餐（profile 仅 payg）；从其他供应商切换来的未知模式回落默认模式。
  accountMode.value = resolveProviderAccountMode(platform, accountMode.value)
  apiKeyBaseUrl.value = defaultCNBaseUrl(platform, accountMode.value, apiProtocol.value)
  resetAdaptiveBaseUrls(platform, accountMode.value)
}
function selectOpenCodeGoPlatform() {
  form.platform = 'opencode_go'
  form.type = 'apikey'
  accountCategory.value = 'apikey'
  apiProtocol.value = 'adaptive'
  openCodeAccountMode.value = 'zen'
  apiKeyBaseUrl.value = defaultCNBaseUrl('opencode_go', openCodeAccountMode.value, 'adaptive')
  resetAdaptiveBaseUrls('opencode_go', openCodeAccountMode.value)
  openCodeGoProtocolRules.value = cloneOpenCodeGoProtocolRules(defaultOpenCodeProtocolRules(openCodeAccountMode.value))
}
function selectTypeSafePlatform() {
  form.platform = 'typesafe'
  form.type = 'apikey'
  accountCategory.value = 'apikey'
  apiKeyBaseUrl.value = 'https://api.typesafe.ai'
  allowedModels.value = ['jev-latest']
}
function selectOllamaCloudPlatform() {
  form.platform = 'ollama_cloud'
  form.type = 'apikey'
  accountCategory.value = 'apikey'
  apiProtocol.value = 'adaptive'
  ollamaAccountMode.value = 'ollama_legacy'
  apiKeyBaseUrl.value = defaultCNBaseUrl('ollama_cloud', ollamaAccountMode.value, 'adaptive')
  resetAdaptiveBaseUrls('ollama_cloud', ollamaAccountMode.value)
  modelRestrictionMode.value = 'whitelist'
  allowedModels.value = [...getModelsByPlatform('ollama_cloud')]
}
function selectGenericMultiProtocolPlatform(platform: string) {
  form.platform = platform
  form.type = 'apikey'
  accountCategory.value = 'apikey'
  apiProtocol.value = 'adaptive'
  accountMode.value = resolveProviderAccountMode(platform, undefined)
  apiKeyBaseUrl.value = defaultCNBaseUrl(platform, accountMode.value, apiProtocol.value)
  resetAdaptiveBaseUrls(platform, accountMode.value)
  openCodeGoProtocolRules.value = cloneOpenCodeGoProtocolRules(defaultProviderProtocolRules(platform, accountMode.value))
}
// 账号类型 / 协议变更时同步默认 base url。
function providerRoute() {
  return {
    platform: form.platform, mode: currentOpenCodeOrCNMode(), protocol: apiProtocol.value,
    baseUrl: apiKeyBaseUrl.value, endpoints: adaptiveBaseUrls.value, rules: openCodeGoProtocolRules.value
  }
}
function changeMode(previous: string) {
  const next = switchProviderMode(providerRoute(), previous, false)
  adaptiveBaseUrls.value = next.endpoints
  apiKeyBaseUrl.value = next.baseUrl
  openCodeGoProtocolRules.value = next.rules
}
watch(openCodeAccountMode, (_, previous) => {
  if (isOpenCodeGoPlatform.value) changeMode(previous)
})
watch(accountMode, (_, previous) => {
  if (isMultiProtocolPlatform.value && !isOpenCodeGoPlatform.value && form.platform !== 'ollama_cloud') changeMode(previous)
})
watch(apiProtocol, (protocol) => {
  if (!isMultiProtocolPlatform.value) return
  if (protocol === 'adaptive') {
    const defaults = defaultCNAdaptiveBaseUrls(adaptivePresetPlatform.value, currentOpenCodeOrCNMode())
    for (const item of cnAdaptiveProtocolOptions.value) {
      if (!adaptiveBaseUrls.value[item.value]) adaptiveBaseUrls.value[item.value] = defaults[item.value]
    }
    apiKeyBaseUrl.value = adaptiveBaseUrls.value.chat_completions
    return
  }
  apiKeyBaseUrl.value = defaultCNBaseUrl(form.platform, currentOpenCodeOrCNMode(), protocol)
})
// 点击预设端点：同时回填 base url、账号类型与协议。
function onCnPresetSelect(preset: { mode: CnAccountMode; protocol: CnApiProtocol; url: string }) {
  accountMode.value = preset.mode
  apiProtocol.value = preset.protocol
  apiKeyBaseUrl.value = preset.url
}

const geminiEndpoint = computed(() => geminiUpstreamPreview(geminiUpstreamProtocol.value, geminiUpstreamURLs.value, apiKeyBaseUrl.value))
const previewBaseUrl = computed(() => {
  if (form.platform === 'gemini' && geminiUpstreamProtocol.value === 'adaptive') return geminiUpstreamURLs.value.chat_completions.trim()
  return isMultiProtocolPlatform.value && apiProtocol.value === 'adaptive'
    ? adaptiveBaseUrls.value.chat_completions.trim() || apiKeyBaseUrl.value.trim()
    : apiKeyBaseUrl.value.trim()
})

const upstreamGroupSource = computed(() => {
  const antigravity = form.platform === 'antigravity'
  const baseURL = antigravity ? upstreamBaseUrl.value.trim() : previewBaseUrl.value
  const apiKey = (antigravity ? upstreamApiKey.value : apiKeyValue.value).trim()
  return baseURL && apiKey
    ? { platform: form.platform, base_url: baseURL, api_key: apiKey, proxy_id: form.proxy_id }
    : null
})

const syncPreviewCredentials = computed(() => {
  if (!apiKeyValue.value.trim()) return undefined
  const endpoint = form.platform === 'gemini' ? geminiEndpoint.value : { base_url: previewBaseUrl.value || undefined }
  if (!endpoint) return undefined
  const modelMapping = buildModelRestrictionMapping()
  return {
    platform: form.platform,
    type: form.type,
    ...endpoint,
    api_key: apiKeyValue.value.trim(),
    proxy_id: authStore.isObserver ? undefined : form.proxy_id ?? undefined,
    ...(modelMapping ? { model_mapping: modelMapping } : {})
  }
})

const {
  modelRestrictionMode, allowedModels, modelMappings, openAICompactModelMappings,
  buildModelRestrictionMapping, writeModelMappings
} = useAccountModels('selected')
const upstreamModelsPreviewed = ref(false)
const gatewaySyncCredentials = computed(() => gatewayApiKey.value.trim() ? {
  platform: 'gateway', type: 'gateway', upstream_kind: gatewayKind.value,
  base_url: gatewayBaseUrl.value.trim(), api_key: gatewayApiKey.value.trim(),
  proxy_id: authStore.isObserver ? undefined : form.proxy_id ?? undefined
} : undefined)
const poolMode = ref(readPoolMode())
const explicitCacheUpstreamEnabled = ref(false)
const explicitCacheUpstreamMaxTTL = ref<string | number>('')
const customErrorCodesEnabled = ref(false)
const selectedErrorCodes = ref<number[]>([])
const headers = ref(readHeaders())
const grokEndpoint = ref(readGrokEndpoint())
const qwenSessionCache = ref(false)
const qwenStrictAffinity = ref(false)
const setQwenBaseUrl = (value: string) => {
  apiKeyBaseUrl.value = value
  adaptiveBaseUrls.value.chat_completions = value
}

function validateGrokOAuthUpstreamConfig() {
  const error = grokUpstreamError(grokEndpoint.value, headers.value)
  if (error) appStore.showError(t(error))
  return !error
}

function applyGrokOAuthUpstreamConfig(credentials: Record<string, unknown>) {
  applyGrokUpstream(credentials, grokEndpoint.value, headers.value, 'create')
}

const interceptWarmupRequests = ref(false)
const autoPauseOnExpired = ref(true)
const openAI = ref(readOpenAISettings())
const anthropic = ref(readAnthropicKey())
const quota = useAccountQuotaForm()
const webSearch = useAccountWebSearch()
watch(apiKeyBaseUrl, () => { openAI.value.billing.ignoreDowngrade = false }, { flush: 'sync' })
const showOpenAISettings = computed(() => form.platform === 'openai' &&
  (accountCategory.value === 'oauth-based' || accountCategory.value === 'apikey'))
const showVideoSettings = computed(() => form.platform === 'openai' && (
  form.type === 'apikey' || (form.type === 'oauth' && !isOpenAIBPSOAuth.value && !openAI.value.routing.passthrough)
))

const mixedScheduling = ref(false) // For antigravity accounts: enable mixed scheduling
const allowOverages = ref(false) // For antigravity accounts: enable AI Credits overages
const antigravityAccountType = ref<'oauth' | 'upstream'>('oauth') // For antigravity: oauth or upstream
const antigravityProjectId = ref('')
const upstreamBaseUrl = ref('') // For upstream type: base URL
const upstreamApiKey = ref('') // For upstream type: API key
const antigravityModelMappings = ref<ModelMappingEntry[]>([])
const antigravityPresetMappings = computed(() => getPresetMappingsByPlatform('antigravity'))
const bedrock = ref(readBedrockCredentials())
const vertexServiceAccountFileInput = ref<HTMLInputElement | null>(null)
const vertexServiceAccountJson = ref('')
const vertexProjectId = ref('')
const vertexClientEmail = ref('')
const vertexLocation = ref('global')
const vertexServiceAccountDragActive = ref(false)
const vertexAuthMode = ref<'service_account' | 'apikey'>('service_account')
const vertexApiKey = ref('')
// API Key 认证只对 Gemini 平台开放，Anthropic 平台的 Vertex 账号始终使用 Service Account JSON。
const vertexUsesApiKey = computed(() => form.platform === 'gemini' && vertexAuthMode.value === 'apikey')
// 两种认证方式的 Project ID 来源不同（JSON 读取 / 手填），切换时清空凭证字段避免串用。
watch(vertexAuthMode, () => {
  vertexServiceAccountJson.value = ''
  vertexProjectId.value = ''
  vertexClientEmail.value = ''
  vertexApiKey.value = ''
})
const { tempUnschedEnabled, tempUnschedRules, loadTempUnschedRules, applyTempUnschedConfig } = useTempUnschedRules()
const geminiOAuthType = ref<'code_assist' | 'google_one' | 'ai_studio'>('google_one')
const geminiAIStudioOAuthEnabled = ref(false)
function buildAntigravityExtra(): Record<string, unknown> | undefined {
  const extra: Record<string, unknown> = {}
  if (mixedScheduling.value) extra.mixed_scheduling = true
  if (allowOverages.value) extra.allow_overages = true
  return Object.keys(extra).length > 0 ? extra : undefined
}

const showGeminiHelpDialog = ref(false)

const rpmLimitEnabled = ref(false)
const baseRpm = ref<number | null>(null)

// Gemini tier selection (used as fallback when auto-detection is unavailable/fails)
const geminiTierGoogleOne = ref<'google_one_free' | 'google_ai_pro' | 'google_ai_ultra'>('google_one_free')
const geminiTierGcp = ref<'gcp_standard' | 'gcp_enterprise'>('gcp_standard')
const geminiTierAIStudio = ref<'aistudio_free' | 'aistudio_paid'>('aistudio_free')

const geminiSelectedTier = computed(() => {
  if (form.platform !== 'gemini') return ''
  if (accountCategory.value === 'apikey') return geminiTierAIStudio.value
  switch (geminiOAuthType.value) {
    case 'google_one':
      return geminiTierGoogleOne.value
    case 'code_assist':
      return geminiTierGcp.value
    default:
      return geminiTierAIStudio.value
  }
})

const isOpenAIModelRestrictionDisabled = computed(() =>
  form.platform === 'openai' && bypassesModelRestriction(openAI.value)
)

const geminiQuotaDocs = {
  codeAssist: 'https://developers.google.com/gemini-code-assist/resources/quotas',
  aiStudio: 'https://ai.google.dev/pricing',
  vertex: 'https://cloud.google.com/vertex-ai/generative-ai/docs/quotas'
}

const geminiHelpLinks = {
  apiKey: 'https://aistudio.google.com/app/apikey',
  aiStudioPricing: 'https://ai.google.dev/pricing',
  gcpProject: 'https://console.cloud.google.com/welcome/new',
  geminiWebActivation: 'https://gemini.google.com/gems/create?hl=en-US&pli=1',
  countryCheck: 'https://policies.google.com/terms',
  countryChange: 'https://policies.google.com/country-association-form'
}

// Computed: current preset mappings based on platform
const form = reactive({
  name: '',
  stream_only: false,
  notes: '',
  platform: 'anthropic' as AccountPlatform,
  type: 'oauth' as AccountType, // Will be 'oauth', 'setup-token', or 'apikey'
  credentials: {} as Record<string, unknown>,
  proxy_id: null as number | null,
  concurrency: 10,
  load_factor: null as number | null,
  priority: 1,
  rate_multiplier: 1,
  group_ids: [] as number[],
  expires_at: null as number | null
})

const mixed = useMixedChannelConfirmation(() => ({
  show: props.show, groupIds: form.group_ids, platform: form.platform
}), submitting)
const { show: showMixedChannelWarning, open: openMixedChannelDialog, confirm: handleMixedChannelConfirm } = mixed

// Helper to check if current type needs OAuth flow
const isOAuthFlow = computed(() => {
  if (form.platform === 'gateway') return false
  // Antigravity upstream 类型不需要 OAuth 流程
  if (form.platform === 'antigravity' && antigravityAccountType.value === 'upstream') {
    return false
  }
  // Bedrock 类型不需要 OAuth 流程
  if (form.platform === 'anthropic' && accountCategory.value === 'bedrock') {
    return false
  }
  return accountCategory.value === 'oauth-based'
})

const isGrokSSOInputMethod = computed(() => form.platform === 'grok' && oauthFlowRef.value?.inputMethod === 'sso_cookie')

const isManualInputMethod = computed(() => {
  return oauthFlowRef.value?.inputMethod === 'manual'
})

const { proxyOptions, nativeIpv6, autoAssignIpv6, preparing, proxyError, prepareOAuthProxy } =
  useCreateAccountProxies(props, form, proxyEditorMode, () => step.value === 2 && isManualInputMethod.value)
const canExchangeCode = computed(() => !currentOAuthLoading.value && !proxyError.value &&
  !!currentSessionId.value && !!oauthFlowRef.value?.authCode.trim())

// A late response must not replace a different account draft or edits made while loading.
watch(() => props.show && form.platform === 'antigravity', async (active, _, onCleanup) => {
  antigravityModelMappings.value = []
  const draft = antigravityModelMappings.value
  if (!active) return
  let current = true
  onCleanup(() => { current = false })
  const defaults = await fetchAntigravityDefaultMappings()
  if (current && antigravityModelMappings.value === draft && !draft.length) {
    antigravityModelMappings.value = defaults.map(row => ({ ...row }))
  }
})

// Watchers
watch(
  () => props.show,
  (newVal) => {
    if (newVal) {
      quota.loadProfiles()
      // Modal opened - fill related models
      allowedModels.value = form.platform === 'qwen' ? [] : [...getModelsByPlatform(form.platform)]
    } else {
      resetForm()
    }
  }
)

// Sync form.type based on accountCategory, addMethod, and platform-specific type
watch(
  [accountCategory, addMethod, antigravityAccountType, () => form.platform],
  ([category, method, agType]) => {
    if (form.platform === 'gateway') {
      form.type = 'gateway'
      return
    }
    // Antigravity upstream 类型（实际创建为 apikey）
    if (form.platform === 'antigravity' && agType === 'upstream') {
      form.type = 'apikey'
      return
    }
    // Bedrock 类型
    if (form.platform === 'anthropic' && category === 'bedrock') {
      form.type = 'bedrock' as AccountType
      return
    }
    if ((form.platform === 'gemini' || form.platform === 'anthropic') && category === 'service_account') {
      form.type = 'service_account' as AccountType
    } else if (category === 'oauth-based') {
      form.type = form.platform === 'anthropic' ? method as AccountType : 'oauth'
    } else {
      form.type = 'apikey'
    }
  },
  { immediate: true }
)

// Reset platform-specific settings when platform changes
watch(
  () => form.platform,
  (newPlatform) => {
    openaiBPSOAuth.value = false
    geminiUpstreamProtocol.value = 'gemini'
    geminiUpstreamURLs.value = emptyGeminiProtocolURLs()
    // Reset base URL based on platform
    if (isMultiProtocolApiKeyPlatform(newPlatform)) {
      const mode = newPlatform === 'opencode_go' ? openCodeAccountMode.value : accountMode.value
      apiKeyBaseUrl.value = defaultCNBaseUrl(newPlatform, mode, apiProtocol.value)
    } else {
      apiKeyBaseUrl.value =
        (newPlatform === 'openai')
          ? 'https://api.openai.com'
          : newPlatform === 'gemini'
            ? 'https://generativelanguage.googleapis.com'
            : newPlatform === 'grok'
              ? 'https://api.x.ai/v1'
              : newPlatform === 'typesafe'
                ? 'https://api.typesafe.ai'
              : 'https://api.anthropic.com'
    }
    // Clear model-related settings
    allowedModels.value = []
    upstreamModelsPreviewed.value = false
    modelMappings.value = []
    if (newPlatform === 'typesafe') {
      accountCategory.value = 'apikey'
      // Grok 等平台会把模式切到映射；TypeSafe 只用白名单写入 jev-latest。
      modelRestrictionMode.value = 'whitelist'
      allowedModels.value = ['jev-latest']
    }
    if (newPlatform === 'ollama_cloud') {
      // Ollama Cloud 后端保存期门禁拒绝空映射且无白名单的账号（防静默零计费），
      // 默认预填平台已定价模型白名单，使默认建号路径直接满足保存期门禁。
      modelRestrictionMode.value = 'whitelist'
      allowedModels.value = [...getModelsByPlatform('ollama_cloud')]
    }
    // Antigravity: 默认使用映射模式并填充默认映射
    if (newPlatform === 'antigravity') {
      accountCategory.value = 'oauth-based'
      antigravityAccountType.value = 'oauth'
    } else {
      allowOverages.value = false
      antigravityProjectId.value = ''
    }
    if (newPlatform === 'grok') {
      accountCategory.value = 'oauth-based'
      addMethod.value = 'oauth'
      modelRestrictionMode.value = 'mapping'
      form.concurrency = 1
      form.load_factor = null
    }
    if (newPlatform !== 'gemini' && newPlatform !== 'anthropic' && accountCategory.value === 'service_account') {
      accountCategory.value = 'oauth-based'
    }
    if (newPlatform !== 'anthropic' && accountCategory.value === 'bedrock') {
      accountCategory.value = 'oauth-based'
    }
    bedrock.value = readBedrockCredentials()
    vertexServiceAccountJson.value = ''
    vertexProjectId.value = ''
    vertexClientEmail.value = ''
    vertexLocation.value = 'global'
    vertexAuthMode.value = 'service_account'
    vertexApiKey.value = ''
    // Reset Anthropic/Antigravity-specific settings when switching to other platforms
    if (newPlatform !== 'anthropic' && newPlatform !== 'antigravity') {
      interceptWarmupRequests.value = false
    }
    if (newPlatform !== 'openai') leaveOpenAIPlatform(openAI.value)
    // 请求头覆写为平台相关配置（常用头集合不同），切换平台时清空，
    // 避免上一平台的配置行被提交到新平台账号
    headers.value = readHeaders()
    openAI.value.images.backfill = false
    grokEndpoint.value = readGrokEndpoint()
    // Reset OAuth states
    oauth.resetState()
    openaiOAuth.resetState()

    geminiOAuth.resetState()
    antigravityOAuth.resetState()
    grokOAuth.resetState()
  }
)

// Gemini AI Studio OAuth availability (requires operator-configured OAuth client)
watch(
  [accountCategory, () => form.platform],
  ([category, platform]) => {
    if (platform === 'openai') resetCodexOptions(openAI.value, category === 'apikey')
    if (platform !== 'openai' || category !== 'apikey') openAI.value.billing.ignoreDowngrade = false
    if (platform !== 'anthropic' || category !== 'apikey') {
      anthropic.value = readAnthropicKey()
      webSearch.load()
    }
  }
)

watch(
  [() => props.show, () => form.platform, accountCategory],
  async ([show, platform, category]) => {
    if (!show || platform !== 'gemini' || category !== 'oauth-based') {
      geminiAIStudioOAuthEnabled.value = false
      return
    }
    const caps = await geminiOAuth.getCapabilities()
    geminiAIStudioOAuthEnabled.value = !!caps?.ai_studio_oauth_enabled
    if (!geminiAIStudioOAuthEnabled.value && geminiOAuthType.value === 'ai_studio') {
      geminiOAuthType.value = 'code_assist'
    }
  },
  { immediate: true }
)

const handleSelectGeminiOAuthType = (oauthType: 'code_assist' | 'google_one' | 'ai_studio') => {
  if (oauthType === 'ai_studio' && !geminiAIStudioOAuthEnabled.value) {
    appStore.showError(t('admin.accounts.oauth.gemini.aiStudioNotConfigured'))
    return
  }
  geminiOAuthType.value = oauthType
}

// Auto-fill related models when switching to whitelist mode or changing platform
watch(
  [modelRestrictionMode, () => form.platform],
  ([newMode]) => {
    if (newMode === 'whitelist') {
      allowedModels.value = form.platform === 'qwen' ? [] : [...getModelsByPlatform(form.platform)]
    }
  }
)

const initialChannelId = ref(0), initialChannelConfirmed = ref(false)
const pendingChannelCreations = new Map<string, unknown>()
async function runChannelCreation<T>(kind: string, payload: unknown, operation: () => Promise<T>, ids: (value: T) => number[], atomic = false, signal?: AbortSignal): Promise<T> {
 signal?.throwIfAborted()
 if (!initialChannelId.value) return operation()
 if (!initialChannelConfirmed.value) throw new Error(t('upstreamEntities.confirmCreate'))
 const editorCurrent = mixed.current()
 const target = initialChannelId.value, key = JSON.stringify([kind, target, payload])
 const ensureCurrent = () => {
  if (!editorCurrent() || initialChannelId.value !== target || !initialChannelConfirmed.value) throw new DOMException('Canceled', 'AbortError')
 }
 let result = pendingChannelCreations.get(key) as T | undefined
 if (!result) { result = await operation(); ensureCurrent(); pendingChannelCreations.set(key, result) }
 signal?.throwIfAborted(); ensureCurrent()
 const accounts = ids(result)
 for (let i = 0; i < accounts.length; i += 100) {
  const batch = accounts.slice(i, i + 100)
  signal?.throwIfAborted(); ensureCurrent()
  const current = await (signal ? readChannelBindings(batch, { signal }) : readChannelBindings(batch))
  signal?.throwIfAborted(); ensureCurrent()
  if (current.length !== batch.length || current.some(b => b.channel_id !== target && (atomic || b.channel_id !== 0))) throw new Error(t('upstreamEntities.createReadbackFailed'))
  const unbound = current.filter(b => b.channel_id === 0)
  if (unbound.length) {
    if (signal) await bindChannelAccounts(target, unbound, { signal })
    else await bindChannelAccounts(target, unbound)
  }
  signal?.throwIfAborted(); ensureCurrent()
  const readback = await (signal ? readChannelBindings(batch, { signal }) : readChannelBindings(batch))
  signal?.throwIfAborted(); ensureCurrent()
  if (readback.length !== batch.length || readback.some(b => b.channel_id !== target)) throw new Error(t('upstreamEntities.createReadbackFailed'))
 }
 pendingChannelCreations.delete(key)
 return result
}
function createAccountWithUpstream(payload: CreateAccountRequest) {
 payload = { ...payload, stream_only: form.stream_only }
 if (autoAssignIpv6.value && payload.proxy_id === null) delete payload.proxy_id
 if (providerImportMode.value && payload.type === 'apikey' && providerSelection.value) {
   const credentials = { ...payload.credentials }
   delete credentials.api_key
   delete credentials.base_url
   payload = { ...payload, credentials, ...providerSelection.value, upstream_billing_probe_enabled: false }
 }
 const selected = initialChannelId.value > 0 ? { upstream_channel_id: initialChannelId.value, confirm_upstream_channel_binding: initialChannelConfirmed.value } : {}
 return runChannelCreation('account', payload, () => adminAPI.accounts.create({ ...payload, ...selected }), a => [a.id], true)
}
function importWithUpstream(payload: UpstreamImportRequest, signal?: AbortSignal) {
 return runChannelCreation('import', payload, () => signal ? adminAPI.accounts.importCodexSession(payload, { signal }) : adminAPI.accounts.importCodexSession(payload), result => {
  const ids = (result.items || []).filter(item => item.action === 'created' && item.account_id).map(item => item.account_id!)
  if (initialChannelId.value && ids.length !== result.created) throw new Error(t('upstreamEntities.createReadbackFailed'))
  return ids
 }, false, signal)
}
function createPATWithUpstream(payload: UpstreamPATRequest) { return runChannelCreation('pat', payload, () => adminAPI.accounts.createOpenAICodexPAT(payload), a => [a.id]) }
function createGrokWithUpstream(payload: Parameters<typeof adminAPI.grok.createFromSSO>[0]) {
 return runChannelCreation('grok', payload, () => adminAPI.grok.createFromSSO(payload), result => result.created.map(item => {
  const id = (item.account as { id?: number } | undefined)?.id
  if (!id) throw new Error(t('upstreamEntities.createReadbackFailed'))
  return id
 }))
}

const submitCreateAccount = async (payload: CreateAccountRequest) => {
  const isCurrent = mixed.current()
  submitting.value = true
  try {
    const account = await createAccountWithUpstream(mixed.withConfirmation(payload, payload.platform))
    if (!isCurrent()) return
    const modelMapping = payload.credentials.model_mapping
    const hasConcreteMappedTarget = payload.type === 'apikey' &&
      typeof modelMapping === 'object' &&
      modelMapping !== null &&
      Object.values(modelMapping).some((target) =>
        typeof target === 'string' && target.trim() !== '' && !target.includes('*')
      )
    if (upstreamModelsPreviewed.value || hasConcreteMappedTarget) {
      try {
        const result = await adminAPI.accounts.syncUpstreamModels(account.id)
    if (!isCurrent()) return
        const warnings = result.warnings ?? []
        if (warnings.some(warning => warning.code === 'upstream_model_metadata_incomplete')) {
          appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataIncomplete'))
        } else if (warnings.some(warning => warning.code === 'upstream_model_metadata_partial')) {
          appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataPartial'))
        }
      } catch {
    if (!isCurrent()) return
        appStore.showWarning(t('admin.accounts.syncUpstreamModelsFailed'))
      }
    }
    if (
      payload.type === 'apikey' &&
      payload.upstream_billing_probe_enabled === true
    ) {
      try {
        await adminAPI.accounts.probeUpstreamBilling(account.id)
    if (!isCurrent()) return
      } catch {
    if (!isCurrent()) return
        appStore.showWarning(t('admin.accounts.upstreamBilling.probeFailed'))
      }
    }
    appStore.showSuccess(t('admin.accounts.accountCreated'))
    emit('created')
    handleClose()
  } catch (error: any) {
    if (!isCurrent()) return
    if (mixed.isConflict(error.response?.status, error.response?.data?.error)) {
      openMixedChannelDialog({ message: error.response?.data?.message, onConfirm: () => submitCreateAccount(payload) })
      return
    }
    appStore.showError(extractApiErrorMessage(error, t('admin.accounts.failedToCreate')))
  } finally {
    if (isCurrent()) submitting.value = false
  }
}

// Methods
const resetForm = () => {
  qwenSessionCache.value = false
  qwenStrictAffinity.value = false
  initialChannelId.value = 0
  initialChannelConfirmed.value = false
  pendingChannelCreations.clear()
  step.value = 1
  openaiTwoFA.value = false
  proxyEditorMode.value = 'single'
  proxyList.value = []
  openaiBPSOAuth.value = false
  bpsOAuthModels.value = [...DEFAULT_EXCEL_BPS_MODELS]
  autoBPS.reset()
  twoFABusy.value = false
  form.name = ''
  form.stream_only = false
  openAI.value = readOpenAISettings()
  form.notes = ''
  form.platform = 'anthropic'
  form.type = 'oauth'
  form.credentials = {}
  form.proxy_id = null
  form.concurrency = 10
  form.load_factor = null
  form.priority = 1
  costMultiplier.value = DEFAULT_ACCOUNT_COST_MULTIPLIER
  form.rate_multiplier = 1
  form.group_ids = []
  form.expires_at = null
  accountCategory.value = 'oauth-based'
  addMethod.value = 'oauth'
  accountMode.value = 'payg'
  openCodeAccountMode.value = 'zen'
  ollamaAccountMode.value = 'ollama_legacy'
  ollamaMonthlyCreditUsdInput.value = '60'
  apiProtocol.value = 'adaptive'
  openCodeGoProtocolRules.value = cloneOpenCodeGoProtocolRules(defaultOpenCodeProtocolRules('zen'))
  adaptiveBaseUrls.value = { chat_completions: '', anthropic: '', responses: '' }
  apiKeyBaseUrl.value = 'https://api.anthropic.com'
  providerImportMode.value = false
  providerSelection.value = null
  apiKeyValue.value = ''
  upstreamRequestIdHeader.value = ''
  upstreamBillingAutoProbeEnabled.value = true
  upstreamGroupSyncEnabled.value = false
  createSchedulingThresholdOverrideEnabled.value = false
  createSchedulingThresholdOverrideValue.value = MAX_THRESHOLD
  quota.load()
  modelMappings.value = []
  openAICompactModelMappings.value = []
  modelRestrictionMode.value = 'whitelist'
  allowedModels.value = [...claudeModels] // Default fill related models

  antigravityModelMappings.value = []
  bedrock.value = readBedrockCredentials()
  poolMode.value = readPoolMode()
  geminiUpstreamProtocol.value = 'gemini'
  geminiUpstreamURLs.value = emptyGeminiProtocolURLs()
  explicitCacheUpstreamEnabled.value = false
  explicitCacheUpstreamMaxTTL.value = ''
  customErrorCodesEnabled.value = false
  selectedErrorCodes.value = []
  headers.value = readHeaders()
  grokEndpoint.value = readGrokEndpoint()
  interceptWarmupRequests.value = false
  autoPauseOnExpired.value = true
  anthropic.value = readAnthropicKey()
  webSearch.load()
  rpmLimitEnabled.value = false
  baseRpm.value = null
  allowOverages.value = false
  antigravityAccountType.value = 'oauth'
  antigravityProjectId.value = ''
  gatewayKind.value = 'sub2api'
  gatewayBaseUrl.value = ''
  gatewayApiKey.value = ''
  upstreamBaseUrl.value = ''
  upstreamApiKey.value = ''
  vertexServiceAccountJson.value = ''
  vertexProjectId.value = ''
  vertexClientEmail.value = ''
  vertexLocation.value = 'global'
  vertexAuthMode.value = 'service_account'
  vertexApiKey.value = ''
  loadTempUnschedRules()
  geminiOAuthType.value = 'code_assist'
  geminiTierGoogleOne.value = 'google_one_free'
  geminiTierGcp.value = 'gcp_standard'
  geminiTierAIStudio.value = 'aistudio_free'
  oauth.resetState()
  openaiOAuth.resetState()
  geminiOAuth.resetState()
  antigravityOAuth.resetState()
  grokOAuth.resetState()
  oauthFlowRef.value?.reset()
  upstreamModelsPreviewed.value = false
  mixed.reset()
}

function openUpstreamPool() {
  emit('start-pool', {
    kind: gatewayKind.value, name: form.name.trim(), url: gatewayBaseUrl.value.trim(), key: gatewayApiKey.value.trim(),
    concurrency: form.concurrency, groups: [...form.group_ids], models: [...allowedModels.value]
  })
}

const handleClose = () => {
  if (twoFABusy.value) return
  mixed.reset()
  emit('close')
}

function writeOpenAIMappings(credentials: Record<string, unknown>) {
  writeModelMappings(credentials, isOpenAIModelRestrictionDisabled.value ? 'compact' : 'both', 'keep')
}

const buildOpenAIExtra = (base?: Record<string, unknown>): Record<string, unknown> | undefined => {
  if (form.platform !== 'openai') {
    return base
  }

  const extra: Record<string, unknown> = { ...(base || {}) }
  applyOpenAISettings(extra, openAI.value, {
    operation: 'create', type: form.type, baseUrl: apiKeyBaseUrl.value, video: showVideoSettings.value
  })
  if (isOpenAIBPSOAuth.value) {
    extra.openai_excel_bps = true
    extra.openai_excel_bps_models = [...new Set(bpsOAuthModels.value.map(m => m.trim()).filter(Boolean))]
  }
  if (accountCategory.value === 'oauth-based') {
    extra.openai_proxy_mode = proxyEditorMode.value
    extra.openai_proxy_ids = [...proxyList.value]
    applyAccountRPMSettings(extra, {
      enabled: addMethod.value === 'oauth' && rpmLimitEnabled.value,
      baseRpm: baseRpm.value,
      strict: true
    })
  }
  return Object.keys(extra).length > 0 ? extra : undefined
}

const buildOpenAICodexImportExtra = (supportsList = true): Record<string, unknown> | undefined => {
  const extra = buildOpenAIExtra()
  if (!extra) {
    return undefined
  }
  if (!openAI.value.billing.longContextTouched) {
    delete extra.openai_long_context_billing_enabled
  }
  if (!supportsList) {
    // PAT and Agent Identity imports share the first step with direct OAuth.
    delete extra.codex_video_read_bridge
    delete extra.codex_video_read_audio
    delete extra.openai_proxy_mode
    delete extra.openai_proxy_ids
  }
  return Object.keys(extra).length > 0 ? extra : undefined
}

const buildAnthropicExtra = (base?: Record<string, unknown>): Record<string, unknown> | undefined => {
  if (form.platform !== 'anthropic' || accountCategory.value !== 'apikey') {
    return base
  }

  const extra: Record<string, unknown> = { ...(base || {}) }
  applyAnthropicKey(extra, anthropic.value)
  webSearch.write(extra)
  return Object.keys(extra).length > 0 ? extra : undefined
}

// Helper function to create account with mixed channel warning handling
const doCreateAccount = async (payload: CreateAccountRequest) => {
  if (props.mediaKind) {
    payload = { ...payload, extra: { ...payload.extra, media_generation_kind: props.mediaKind } }
  }
  await mixed.run(() => submitCreateAccount(payload))
}

const applyVertexServiceAccountJson = (value: string) => {
  const raw = value.trim()
  if (!raw) {
    vertexProjectId.value = ''
    vertexClientEmail.value = ''
    return false
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const projectId = typeof parsed.project_id === 'string' ? parsed.project_id.trim() : ''
    const clientEmail = typeof parsed.client_email === 'string' ? parsed.client_email.trim() : ''
    const privateKey = typeof parsed.private_key === 'string' ? parsed.private_key.trim() : ''
    if (!projectId || !clientEmail || !privateKey) {
      appStore.showError(t('admin.accounts.vertexSaJsonMissingFields'))
      return false
    }
    vertexProjectId.value = projectId
    vertexClientEmail.value = clientEmail
    vertexServiceAccountJson.value = JSON.stringify(parsed)
    return true
  } catch {
    appStore.showError(t('admin.accounts.vertexSaJsonInvalid'))
    return false
  }
}

const parseVertexServiceAccountJson = () => applyVertexServiceAccountJson(vertexServiceAccountJson.value)

const handleVertexServiceAccountFile = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    applyVertexServiceAccountJson(await file.text())
  } finally {
    input.value = ''
  }
}

const handleVertexServiceAccountDrop = async (event: DragEvent) => {
  vertexServiceAccountDragActive.value = false
  const file = event.dataTransfer?.files?.[0]
  if (!file) return
  applyVertexServiceAccountJson(await file.text())
}

const handleSubmit = async () => {
  if (mixed.busy.value || submitting.value || nativeIpv6.value?.allocating) return
  if (!validProxyDraft()) return
  const quotaError = quota.validate(form)
  if (quotaError) {
    appStore.showError(quotaError)
    return
  }
  if (form.platform === 'gateway') {
    await createAccountAndFinish('gateway', 'gateway', {
      upstream_kind: gatewayKind.value,
      base_url: gatewayBaseUrl.value,
      api_key: gatewayApiKey.value,
      model_mapping: buildModelMappingObject('combined', allowedModels.value, modelMappings.value) ?? {}
    })
    return
  }
  if (isOpenAIBPSOAuth.value && !bpsOAuthModels.value.some(model => model.trim())) {
    appStore.showError(t('admin.accounts.oauth.openai.excelModelsRequired'))
    return
  }
  // For OAuth-based type, handle OAuth flow (goes to step 2)
  if (isOAuthFlow.value) {
    if (!isGrokSSOInputMethod.value && !isOpenAITwoFA.value && !form.name.trim()) {
      appStore.showError(t('admin.accounts.pleaseEnterAccountName'))
      return
    }
    const autoBPSError = autoBPSAvailable.value ? autoBPS.validate() : ''
    if (autoBPSError) {
      appStore.showError(t(autoBPSError))
      return
    }
    await mixed.run(async () => { step.value = 2 })
    return
  }

  // For Bedrock type, create directly
  if (form.platform === 'anthropic' && accountCategory.value === 'bedrock') {
    if (!form.name.trim()) {
      appStore.showError(t('admin.accounts.pleaseEnterAccountName'))
      return
    }

    const error = bedrockCreationError(bedrock.value)
    if (error) {
      appStore.showError(t(error))
      return
    }
    const credentials: Record<string, unknown> = {}
    applyBedrockCredentials(credentials, bedrock.value, 'create')

    // Model mapping
    writeModelMappings(credentials, 'standard', 'keep')

    applyPoolMode(credentials, poolMode.value)

    applyInterceptWarmup(credentials, interceptWarmupRequests.value, 'create')

    await createAccountAndFinish('anthropic', 'bedrock', credentials)
    return
  }

  // For Antigravity upstream type, create directly
  if (form.platform === 'antigravity' && antigravityAccountType.value === 'upstream') {
    if (!form.name.trim()) {
      appStore.showError(t('admin.accounts.pleaseEnterAccountName'))
      return
    }
    if (!upstreamBaseUrl.value.trim()) {
      appStore.showError(t('admin.accounts.upstream.pleaseEnterBaseUrl'))
      return
    }
    if (!upstreamApiKey.value.trim()) {
      appStore.showError(t('admin.accounts.upstream.pleaseEnterApiKey'))
      return
    }

    // Build upstream credentials (and optional model restriction)
    const credentials: Record<string, unknown> = {
      base_url: upstreamBaseUrl.value.trim(),
      api_key: upstreamApiKey.value.trim()
    }

    // Antigravity 只使用映射模式
    const antigravityModelMapping = buildModelMappingObject(
      'mapping',
      [],
      antigravityModelMappings.value
    )
    if (antigravityModelMapping) {
      credentials.model_mapping = antigravityModelMapping
    }

    applyInterceptWarmup(credentials, interceptWarmupRequests.value, 'create')

    const extra = buildAntigravityExtra()
    await createAccountAndFinish(form.platform, 'apikey', credentials, extra)
    return
  }

  if ((form.platform === 'gemini' || form.platform === 'anthropic') && accountCategory.value === 'service_account') {
    if (!form.name.trim()) {
      appStore.showError(t('admin.accounts.pleaseEnterAccountName'))
      return
    }
    if (vertexUsesApiKey.value) {
      if (!vertexApiKey.value.trim()) {
        appStore.showError(t('admin.accounts.vertexApiKeyRequired'))
        return
      }
      const projectId = vertexProjectId.value.trim()
      if (projectId && !vertexLocation.value.trim()) {
        appStore.showError(t('admin.accounts.vertexLocationRequired'))
        return
      }
      const credentials: Record<string, unknown> = {
        auth_mode: 'apikey',
        api_key: vertexApiKey.value.trim(),
        location: vertexLocation.value.trim() || 'global',
        tier_id: 'vertex'
      }
      if (projectId) {
        credentials.project_id = projectId
      }
      await createAccountAndFinish(form.platform, 'service_account' as AccountType, credentials)
      return
    }
    if (!parseVertexServiceAccountJson()) {
      return
    }
    if (!vertexLocation.value.trim()) {
      appStore.showError(t('admin.accounts.vertexLocationRequired'))
      return
    }
    const credentials: Record<string, unknown> = {
      service_account_json: vertexServiceAccountJson.value.trim(),
      project_id: vertexProjectId.value.trim(),
      client_email: vertexClientEmail.value.trim(),
      location: vertexLocation.value.trim(),
      tier_id: 'vertex'
    }
    await createAccountAndFinish(form.platform, 'service_account' as AccountType, credentials)
    return
  }

  // For apikey type, create directly
  if (providerImportMode.value && !providerSelection.value) { appStore.showError(t('matureProviders.selectKeyRequired')); return }
  if (!providerImportMode.value && !apiKeyValue.value.trim()) {
    appStore.showError(t('admin.accounts.pleaseEnterApiKey'))
    return
  }
  if (!providerImportMode.value && form.platform === 'gemini' && !geminiEndpoint.value) {
    appStore.showError(t('admin.accounts.upstream.pleaseEnterBaseUrl'))
    return
  }

  // Determine default base URL based on platform
  const defaultBaseUrl =
    form.platform === 'openai'
      ? 'https://api.openai.com'
      : form.platform === 'gemini'
        ? 'https://generativelanguage.googleapis.com'
        : form.platform === 'grok'
          ? 'https://api.x.ai/v1'
          : form.platform === 'typesafe'
            ? 'https://api.typesafe.ai'
          : 'https://api.anthropic.com'

  // Build credentials with optional model mapping
  const credentials: Record<string, unknown> = {
    base_url: apiKeyBaseUrl.value.trim() || defaultBaseUrl,
    api_key: apiKeyValue.value.trim()
  }
  if (form.platform === 'gemini' && isOfficialGeminiBaseUrl(apiKeyBaseUrl.value)) {
    credentials.tier_id = geminiTierAIStudio.value
  }

  // 国产供应商 / OpenCode / Ollama Cloud：账号模式 + 协议 + 对应端点写入凭据；后端按
  // account_mode 路由额度/余额探测，按 api_protocol 路由转发端点与格式。注意这些 apikey
  // 平台走本函数的通用路径（直接 doCreateAccount），不经过 createAccountAndFinish。
  if (isMultiProtocolApiKeyPlatform(form.platform)) {
    if (form.platform === 'ollama_cloud' && ollamaAccountMode.value === 'ollama_credits') {
      // Ollama Cloud credits 模式需同时录入月度信用额度（USD）作为分母。
      const monthlyCreditUsd = parseOllamaMonthlyCreditUsd(ollamaMonthlyCreditUsdInput.value)
      if (monthlyCreditUsd === null) {
        appStore.showError(t('admin.accounts.ollamaCloud.accountMode.monthlyCreditUsdInvalid'))
        return
      }
      credentials.monthly_credit_usd = monthlyCreditUsd
    }
    applyProviderRouting(credentials, providerRoute(), 'create')
    // 智谱团队版 Coding Plan：组织/项目 ID 写入凭据（非空才写）
    if (form.platform === 'zhipu' && accountMode.value === 'coding') {
      if (zhipuOrganization.value.trim()) credentials.zhipu_organization = zhipuOrganization.value.trim()
      if (zhipuProject.value.trim()) credentials.zhipu_project = zhipuProject.value.trim()
    }
  }

  if (form.platform === 'qwen') {
    applyQwenCacheSettings(credentials, qwenSessionCache.value, qwenStrictAffinity.value)
  }

  // 账号级自动停调阈值覆盖：仅白名单平台、勾选且值在 1..100 时写入
  // （100 = 禁用当前账号自动停调，不写则跟随系统平台阈值）。
  if (
    supportsCreateSchedulingThresholdOverride.value &&
    createSchedulingThresholdOverrideEnabled.value
  ) {
    credentials[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY] = clampAccountSchedulingThresholdOverride(createSchedulingThresholdOverrideValue.value)
  }

  // Add model mapping if configured（OpenAI 开启自动透传时不应用）
  if (!isOpenAIModelRestrictionDisabled.value) {
    writeModelMappings(credentials, 'standard', 'keep')
  }
  if (form.platform === 'openai') {
    applyOpenAIEndpointCapabilities(credentials, openAI.value.protocol.capabilities)
    writeModelMappings(credentials, 'compact', 'keep')
  }

  applyPoolMode(credentials, poolMode.value)

  applyExplicitCacheUpstreamCredentials(
    credentials,
    form.platform === 'gemini' && !isOfficialGeminiBaseUrl(apiKeyBaseUrl.value) && explicitCacheUpstreamEnabled.value,
    explicitCacheUpstreamMaxTTL.value
  )
  if (form.platform === 'gemini' && !providerImportMode.value) applyGeminiUpstreamProtocol(credentials, geminiUpstreamProtocol.value, geminiUpstreamURLs.value, apiKeyBaseUrl.value)

  applyCustomErrorCodes(credentials, customErrorCodesEnabled.value, selectedErrorCodes.value)

  // Add header override if enabled for this API-key platform
  if (isHeaderOverrideCapable(form.platform, 'apikey')) {
    const error = headerError(headers.value, true)
    if (error) {
      appStore.showError(t(error))
      return
    }
    writeHeaders(credentials, headers.value, 'create')
  }

  applyInterceptWarmup(credentials, interceptWarmupRequests.value, 'create')
  if (!applyTempUnschedConfig(credentials)) {
    return
  }

  form.credentials = credentials
  const extra = withAccountExtraSettings(buildAnthropicExtra(buildOpenAIExtra()))
  if (supportsAccountQuota(form.type)) quota.writeLimits(extra, 'create')

  await doCreateAccount({
    ...form,
    extra,
    upstream_billing_probe_enabled: upstreamBillingAutoProbeEnabled.value,
    upstream_billing_group_sync_enabled: upstreamGroupSyncEnabled.value,
    auto_pause_on_expired: autoPauseOnExpired.value
  })
}

const goBackToBasicInfo = () => {
  step.value = 1
  oauth.resetState()
  openaiOAuth.resetState()
  geminiOAuth.resetState()
  antigravityOAuth.resetState()
  grokOAuth.resetState()
  oauthFlowRef.value?.reset()
}

const handleGenerateUrl = async () => {
  if (currentOAuthLoading.value || !validProxyDraft() || !await prepareOAuthProxy()) return
  if (form.platform === 'openai') {
    const mode = proxyEditorMode.value
    const single = form.proxy_id
    const routing = mode === 'request' ? { mode, ids: [...proxyList.value] } : undefined
    const fingerprints = new Map(proxyOptions.value.filter(p => routing ? routing.ids.includes(p.id) : p.id === single).map(p => [p.id, proxyFingerprint(p)]))
    authorizationExit = null
    if (await openaiOAuth.generateAuthUrl(routing ? undefined : single, undefined, isOpenAIBPSOAuth.value ? 'excel' : 'codex', routing)) {
      const selected = openaiOAuth.authorizationProxyId.value
      const id = routing ? selected : single
      authorizationExit = { session: openaiOAuth.sessionId.value, mode, id, fingerprint: id === null ? undefined : fingerprints.get(id) }
      if ((!routing && selected !== null && selected !== single) || !authorizationExitMatches()) {
        discardAuthorization(t('admin.accounts.openai.proxyAuthorizationChanged'))
      }
    }
  } else if (form.platform === 'gemini') {
    await geminiOAuth.generateAuthUrl(
      form.proxy_id,
      oauthFlowRef.value?.projectId,
      geminiOAuthType.value,
      geminiSelectedTier.value
    )
  } else if (form.platform === 'antigravity') {
    await antigravityOAuth.generateAuthUrl(form.proxy_id)
  } else if (form.platform === 'grok') {
    await grokOAuth.generateAuthUrl(form.proxy_id)
  } else {
    await oauth.generateAuthUrl(addMethod.value, form.proxy_id)
  }
}

const handleValidateRefreshToken = (rt: string) => {
  if (form.platform === 'openai') {
    handleOpenAIValidateRT(rt)
  } else if (form.platform === 'antigravity') {
    handleAntigravityValidateRT(rt)
  } else if (form.platform === 'grok') {
    handleGrokValidateRT(rt)
  }
}

const handleValidateSessionToken = (_sessionToken: string) => {
  // Session token validation removed
}


// Create account and handle success/failure
const createAccountAndFinish = async (
  platform: AccountPlatform,
  type: AccountType,
  credentials: Record<string, unknown>,
  extra?: Record<string, unknown>
) => {
  if (!applyTempUnschedConfig(credentials)) {
    return
  }
  const finalExtra = withAccountExtraSettings(extra)
  if (supportsAccountQuota(type)) quota.writeLimits(finalExtra, 'create')
  if (platform === 'openai') {
    if (type === 'apikey') {
      applyOpenAIEndpointCapabilities(credentials, openAI.value.protocol.capabilities)
    }
    writeModelMappings(credentials, 'compact', 'delete')
  }
  if (platform === 'grok') {
    if (!credentials.base_url) {
      credentials.base_url = apiKeyBaseUrl.value.trim() || 'https://api.x.ai/v1'
    }
    writeModelMappings(credentials, 'standard', 'delete')
  }
  await doCreateAccount({
    name: form.name,
    notes: form.notes,
    platform,
    type,
    credentials,
    extra: finalExtra,
    proxy_id: authStore.isObserver ? undefined : form.proxy_id,
    ...importSchedule(form, autoPauseOnExpired.value),
    // 上游倍率探测对全部 API-key 平台开放（antigravity upstream 走本 helper）；
    // 非 apikey 类型（bedrock/oauth）不传，后端不动作。
    upstream_billing_probe_enabled: type === 'apikey' || (type === 'gateway' && gatewayKind.value === 'sub2api') ? upstreamBillingAutoProbeEnabled.value : undefined,
    upstream_billing_group_sync_enabled: type === 'apikey' ? upstreamGroupSyncEnabled.value : undefined
  })
}

// Grok 手动 RT 批量验证和创建
const handleGrokValidateRT = async (refreshTokenInput: string) => {
  if (!refreshTokenInput.trim()) return

  const refreshTokens = refreshTokenInput
    .split('\n')
    .map((rt) => rt.trim())
    .filter((rt) => rt)

  if (refreshTokens.length === 0) {
    grokOAuth.error.value = t('admin.accounts.oauth.grok.pleaseEnterRefreshToken')
    return
  }
  if (!validateGrokOAuthUpstreamConfig()) return

  grokOAuth.loading.value = true
  grokOAuth.error.value = ''

  let successCount = 0
  let failedCount = 0
  const errors: string[] = []

  try {
    for (let i = 0; i < refreshTokens.length; i++) {
      try {
        const tokenInfo = await grokOAuth.validateRefreshToken(refreshTokens[i], form.proxy_id)
        if (!tokenInfo) {
          failedCount++
          errors.push(`#${i + 1}: ${grokOAuth.error.value || 'Validation failed'}`)
          grokOAuth.error.value = ''
          continue
        }

        const credentials = grokOAuth.buildCredentials(tokenInfo)
        applyGrokOAuthUpstreamConfig(credentials)
        const extra = grokOAuth.buildExtraInfo(tokenInfo)
        const accountName = refreshTokens.length > 1 ? `${form.name || tokenInfo.email || 'Grok OAuth Account'} #${i + 1}` : (form.name || tokenInfo.email || 'Grok OAuth Account')

        writeModelMappings(credentials, 'standard', 'keep')
        if (!applyTempUnschedConfig(credentials)) {
          return
        }

        await createAccountWithUpstream({
          name: accountName,
          notes: form.notes,
          platform: 'grok',
          type: 'oauth',
          credentials,
          extra: withAccountExtraSettings(extra),
          proxy_id: form.proxy_id,
          ...importSchedule(form, autoPauseOnExpired.value)
        })
        successCount++
      } catch (error: any) {
        failedCount++
        const errMsg = error.response?.data?.detail || error.message || 'Unknown error'
        errors.push(`#${i + 1}: ${errMsg}`)
      }
    }

    if (successCount > 0 && failedCount === 0) {
      appStore.showSuccess(
        refreshTokens.length > 1
          ? t('admin.accounts.oauth.batchSuccess', { count: successCount })
          : t('admin.accounts.accountCreated')
      )
      emit('created')
      handleClose()
    } else if (successCount > 0) {
      appStore.showWarning(t('admin.accounts.oauth.batchPartialSuccess', { success: successCount, failed: failedCount }))
      grokOAuth.error.value = errors.join('\n')
      emit('created')
    } else {
      grokOAuth.error.value = errors.join('\n')
      appStore.showError(t('admin.accounts.oauth.batchFailed'))
    }
  } finally {
    grokOAuth.loading.value = false
  }
}

const handleGrokImportSSO = async (ssoInput: string) => {
  // Align with OpenAI/Grok RT batch import: one token per line, no client-side dedupe.
  const ssoTokens = ssoInput
    .split('\n')
    .map((token) => token.trim())
    .filter((token) => token)
  if (ssoTokens.length === 0) return
  if (!validateGrokOAuthUpstreamConfig()) return

  grokOAuth.loading.value = true
  grokOAuth.error.value = ''

  const credentials: Record<string, unknown> = {}
  applyGrokOAuthUpstreamConfig(credentials)
  writeModelMappings(credentials, 'standard', 'keep')
  if (!applyTempUnschedConfig(credentials)) {
    grokOAuth.loading.value = false
    return
  }

  try {
    const result = await createGrokWithUpstream({
      sso_tokens: ssoTokens,
      name: form.name || undefined,
      notes: form.notes || undefined,
      proxy_id: form.proxy_id,
      credentials,
      ...importSchedule(form, autoPauseOnExpired.value)
    })

    const successCount = result.created?.length || 0
    const failedCount = result.failed?.length || 0
    if (successCount > 0 && failedCount === 0) {
      appStore.showSuccess(
        ssoTokens.length > 1
          ? t('admin.accounts.oauth.batchSuccess', { count: successCount })
          : t('admin.accounts.accountCreated')
      )
      emit('created')
      handleClose()
    } else if (successCount > 0 && failedCount > 0) {
      // Same as OpenAI/Grok RT: keep input, show failures, refresh list.
      appStore.showWarning(
        t('admin.accounts.oauth.batchPartialSuccess', { success: successCount, failed: failedCount })
      )
      grokOAuth.error.value = (result.failed || [])
        .map((item) => `#${item.index}: ${item.error || 'Unknown error'}`)
        .join('\n')
      emit('created')
    } else {
      grokOAuth.error.value = (result.failed || [])
        .map((item) => `#${item.index}: ${item.error || 'Unknown error'}`)
        .join('\n') || t('admin.accounts.oauth.grok.failedToConvertSSO')
      appStore.showError(t('admin.accounts.oauth.batchFailed'))
    }
  } catch (error: any) {
    grokOAuth.error.value = error.response?.data?.detail || error.message || t('admin.accounts.oauth.grok.failedToConvertSSO')
    appStore.showError(grokOAuth.error.value)
  } finally {
    grokOAuth.loading.value = false
  }
}

/**
 * Grok password login: each line is email----password.
 * Password is only used for the authorize API call; buildCredentials never stores it.
 */
const handleGrokAuthorizePassword = async (emailPasswordInput: string) => {
  if (!emailPasswordInput.trim()) return
  if (!validateGrokOAuthUpstreamConfig()) return

  const lines = emailPasswordInput
    .split('\n')
    // Keep the password portion byte-for-byte; trim is only for determining
    // whether this textarea line is blank.
    .filter((line) => line.trim() && line.includes('----'))

  if (lines.length === 0) {
    grokOAuth.error.value = t(
      'admin.accounts.oauth.grok.pleaseEnterPassword',
      'Please enter email----password (one per line)'
    )
    return
  }

  grokOAuth.loading.value = true
  grokOAuth.error.value = ''

  let successCount = 0
  let failedCount = 0
  const errors: string[] = []

  try {
    for (let i = 0; i < lines.length; i++) {
      try {
        const tokenInfo = await grokOAuth.authorizePassword(lines[i], form.proxy_id)
        if (!tokenInfo) {
          failedCount++
          errors.push(`#${i + 1}: ${grokOAuth.error.value || 'Authorization failed'}`)
          grokOAuth.error.value = ''
          continue
        }

        const credentials = grokOAuth.buildCredentials(tokenInfo)
        applyGrokOAuthUpstreamConfig(credentials)
        const extra = grokOAuth.buildExtraInfo(tokenInfo)
        const accountName =
          lines.length > 1
            ? `${form.name || tokenInfo.email || 'Grok OAuth Account'} #${i + 1}`
            : form.name || tokenInfo.email || 'Grok OAuth Account'

        writeModelMappings(credentials, 'standard', 'keep')
        if (!applyTempUnschedConfig(credentials)) {
          return
        }

        await createAccountWithUpstream({
          name: accountName,
          notes: form.notes,
          platform: 'grok',
          type: 'oauth',
          credentials,
          extra: withAccountExtraSettings(extra),
          proxy_id: form.proxy_id,
          ...importSchedule(form, autoPauseOnExpired.value)
        })
        successCount++
      } catch (error: any) {
        failedCount++
        const errMsg = error.response?.data?.detail || error.message || 'Unknown error'
        errors.push(`#${i + 1}: ${errMsg}`)
      }
    }

    if (successCount > 0 && failedCount === 0) {
      appStore.showSuccess(
        lines.length > 1
          ? t('admin.accounts.oauth.batchSuccess', { count: successCount })
          : t('admin.accounts.accountCreated')
      )
      emit('created')
      handleClose()
    } else if (successCount > 0) {
      appStore.showWarning(
        t('admin.accounts.oauth.batchPartialSuccess', {
          success: successCount,
          failed: failedCount
        })
      )
      grokOAuth.error.value = errors.join('\n')
      emit('created')
    } else {
      grokOAuth.error.value = errors.join('\n')
      appStore.showError(t('admin.accounts.oauth.batchFailed'))
    }
  } finally {
    grokOAuth.loading.value = false
  }
}

// 账号已建好后再建规则；规则失败只提示，不影响账号本身。
const createAutoBPSRules = async (accountIds: number[], signal?: AbortSignal) => {
  signal?.throwIfAborted()
  if (!autoBPSAvailable.value || accountIds.length === 0) return
  const { failed, error } = await autoBPS.createFor(accountIds, signal)
  signal?.throwIfAborted()
  if (failed.length > 0) {
    appStore.showWarning(t('admin.accounts.openai.autoBPSCreateFailed', { count: failed.length, error: error || t('common.error') }), 8000)
  }
}

// Codex PAT、Agent Identity 账号不能开 BPS（后端 QualityBPSEligible），开关开着也不建规则。
const skipAutoBPSRules = () => {
  if (autoBPSAvailable.value && autoBPS.draft.value.enabled) appStore.showInfo(t('admin.accounts.openai.autoBPSUnsupportedSkipped'), 6000)
}

const createdImportAccountIds = (result: CodexSessionImportResult) =>
  (result.items ?? []).flatMap(item => item.action === 'created' && item.account_id ? [item.account_id] : [])

// OpenAI OAuth 授权码兑换
const handleOpenAIExchange = async (authCode: string) => {
  const oauthClient = openaiOAuth
  if (!authCode.trim() || !oauthClient.sessionId.value) return
  if (!authorizationExitMatches()) {
    discardAuthorization(t('admin.accounts.openai.proxyAuthorizationChanged'))
    return
  }

  oauthClient.loading.value = true
  oauthClient.error.value = ''

  try {
    const stateToUse = (oauthFlowRef.value?.oauthState || oauthClient.oauthState.value || '').trim()
    if (!stateToUse) {
      oauthClient.error.value = t('admin.accounts.oauth.authFailed')
      appStore.showError(oauthClient.error.value)
      return
    }

    // Dedicated exits retain their assigned ID. Request routing validates only the bound member.
    const exit = authorizationExit
    authorizationExit = null
    const dedicated = exit?.mode === 'single' && proxyOptions.value.some(p => p.id === exit.id && p.protocol === 'ipv6')
    const tokenInfo = await oauthClient.exchangeAuthCode(
      authCode.trim(),
      oauthClient.sessionId.value,
      stateToUse,
      dedicated ? exit.id : undefined,
      exit?.mode === 'request' && exit.id !== null ? { mode: 'request', ids: [exit.id] } : undefined
    )
    if (!tokenInfo) {
      discardAuthorization(oauthClient.error.value)
      return
    }

    if (isOpenAIBPSOAuth.value && tokenInfo.client_id !== OPENAI_EXCEL_OAUTH_CLIENT_ID) {
      throw new Error(t('admin.accounts.oauth.openai.excelSessionMismatch'))
    }
    const credentials = oauthClient.buildCredentials(tokenInfo)
    const oauthExtra = oauthClient.buildExtraInfo(tokenInfo) as Record<string, unknown> | undefined
    const extra = buildOpenAIExtra(oauthExtra)
    const shouldCreateOpenAI = form.platform === 'openai'

    // Add model mapping for OpenAI OAuth accounts（透传模式下不应用）
    if (shouldCreateOpenAI) writeOpenAIMappings(credentials)

    // 应用临时不可调度配置
    if (!applyTempUnschedConfig(credentials)) {
      return
    }

    if (shouldCreateOpenAI) {
      const account = await createAccountWithUpstream({
        name: form.name,
        notes: form.notes,
        platform: 'openai',
        type: 'oauth',
        credentials,
        extra: withAccountExtraSettings(extra),
        proxy_id: form.proxy_id,
        ...importSchedule(form, autoPauseOnExpired.value)
      })
      appStore.showSuccess(t('admin.accounts.accountCreated'))
      await createAutoBPSRules([account.id])
    }

    emit('created')
    handleClose()
  } catch (error: any) {
    oauthClient.error.value = extractApiErrorMessage(error, t('admin.accounts.oauth.authFailed'))
    appStore.showError(oauthClient.error.value)
  } finally {
    oauthClient.loading.value = false
  }
}

// OpenAI 手动 RT 批量验证和创建
// OpenAI Mobile RT client_id
const OPENAI_MOBILE_RT_CLIENT_ID = 'app_LlGpXReQgckcGGUo2JrYvtJK'

const buildOpenAICodexImportCredentialExtras = (): Record<string, unknown> | null => {
  const credentials: Record<string, unknown> = {}
  writeOpenAIMappings(credentials)

  if (!applyTempUnschedConfig(credentials)) {
    return null
  }
  return credentials
}

const formatCodexImportMessages = (messages?: CodexSessionImportMessage[]) => {
  return (messages || [])
    .map((item) => {
      const name = item.name ? ` ${item.name}` : ''
      return `#${item.index}${name}: ${item.message}`
    })
    .join('\n')
}

const isAgentIdentityImportContent = (content: string) => {
  const isAgentIdentityValue = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.length > 0 && value.every(isAgentIdentityValue)
    if (!value || typeof value !== 'object') return false
    const record = value as Record<string, unknown>
    const authMode = record.auth_mode ?? record.authMode
    const agentIdentity = record.agent_identity ?? record.agentIdentity
    return (typeof authMode === 'string' && authMode.toLowerCase() === 'agentidentity')
      || (!!agentIdentity && typeof agentIdentity === 'object')
  }

  try {
    return isAgentIdentityValue(JSON.parse(content))
  } catch {
    const lines = content.split('\n').map((line) => line.trim()).filter(Boolean)
    if (lines.length === 0) return false
    try {
      return lines.every((line) => isAgentIdentityValue(JSON.parse(line)))
    } catch {
      return false
    }
  }
}

// Reuse Session import normalization and identity deduplication after 2FA login.
const importTwoFACredential = async (credential: Record<string, unknown>, email: string, login: OpenAIReloginCredentials, signal?: AbortSignal): Promise<'created' | 'skipped'> => {
  signal?.throwIfAborted()
  const credentialExtras = buildOpenAICodexImportCredentialExtras()
  if (credentialExtras === null) throw new Error('invalid_account_settings')
  const result = await importWithUpstream({
    initialize_openai_two_fa: true,
    content: JSON.stringify(credential),
    name: form.name.trim() ? `${form.name.trim()} (${email})` : email,
    notes: form.notes || null,
    proxy_id: form.proxy_id,
    ...importSchedule(form, autoPauseOnExpired.value),
    credential_extras: credentialExtras,
    extra: withAccountExtraSettings(buildOpenAICodexImportExtra()),
    update_existing: false,
    skip_existing: true
  }, signal)
  signal?.throwIfAborted()
  if (result.failed > 0) throw new Error('import_failed')
  if (result.created > 0) {
    await createAutoBPSRules(createdImportAccountIds(result), signal)
  }
  const accountIds = [...new Set((result.items ?? [])
    .filter(item => item.action === 'created' || item.action === 'skipped')
    .map(item => item.account_id)
    .filter((id): id is number => typeof id === 'number' && id > 0))]
  if (!accountIds.length) throw new Error('import_missing_account_id')
  for (const accountId of accountIds) {
    signal?.throwIfAborted()
    const enrollment = {
      account_id: accountId, login_email: login.email,
      credential_mode: 'password_totp' as const, proxy_source: 'account' as const,
      password: login.password, totp_secret: login.mfa_secret,
      enabled: true, auto_relogin_enabled: true
    }
    if (signal) await createTokenGuardV2Account(enrollment, { signal })
    else await createTokenGuardV2Account(enrollment)
  }
  signal?.throwIfAborted()
  if (result.created > 0) {
    emit('created')
    return 'created'
  }
  if (result.skipped > 0) return 'skipped'
  throw new Error('import_failed')
}

const containsUnsupportedProxyGroupIdentity = (content: string): boolean => {
  const unsupported = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.some(unsupported)
    if (!value || typeof value !== 'object') return false
    const record = value as Record<string, unknown>
    const modes = [record.auth_mode, record.authMode, record.openai_auth_mode]
      .map(mode => String(mode ?? '').trim().toLowerCase())
    return modes.some(mode => ['agentidentity', 'personalaccesstoken', 'personal_access_token'].includes(mode))
      || !!(record.agent_identity ?? record.agentIdentity)
  }
  try {
    return unsupported(JSON.parse(content))
  } catch {
    return content.split('\n').filter(line => line.trim()).some(line => {
      try { return unsupported(JSON.parse(line)) } catch { return false }
    })
  }
}

const handleOpenAIImportCodexSession = async (content: string) => {
  const oauthClient = openaiOAuth
  if (!validProxyDraft()) return
  const trimmed = content.trim()
  if (!trimmed) {
    oauthClient.error.value = t('admin.accounts.oauth.openai.codexSessionEmpty')
    return
  }
  if (oauthFlowRef.value?.inputMethod === 'agent_identity' && !isAgentIdentityImportContent(trimmed)) {
    oauthClient.error.value = t('admin.accounts.oauth.openai.agentIdentityInvalid')
    return
  }
  const supportsProxyGroup = !containsUnsupportedProxyGroupIdentity(trimmed)
  if (proxyEditorMode.value === 'request' && !supportsProxyGroup) {
    oauthClient.error.value = t('admin.accounts.openai.proxyUnsupportedImport')
    return
  }
  const credentialExtras = buildOpenAICodexImportCredentialExtras()
  if (credentialExtras === null) {
    return
  }

  oauthClient.loading.value = true
  oauthClient.error.value = ''

  try {
    const extra = buildOpenAICodexImportExtra(supportsProxyGroup)
    const result = await importWithUpstream({
      content: trimmed,
      name: form.name,
      notes: form.notes || null,
      proxy_id: form.proxy_id,
      ...importSchedule(form, autoPauseOnExpired.value),
      credential_extras: Object.keys(credentialExtras).length > 0 ? credentialExtras : undefined,
      extra: withAccountExtraSettings(extra),
      update_existing: true
    })
    // 只给这次新建的账号建规则；已有账号被更新时不动它原有的规则。
    const createdIds = createdImportAccountIds(result)
    if (createdIds.length > 0 && isAgentIdentityImportContent(trimmed)) skipAutoBPSRules()
    else await createAutoBPSRules(createdIds)

    const successCount = result.created + result.updated
    const params = {
      created: result.created,
      updated: result.updated,
      skipped: result.skipped,
      failed: result.failed
    }

    if (successCount > 0 && result.failed === 0) {
      appStore.showSuccess(t('admin.accounts.oauth.openai.codexSessionImportSuccess', params))
      emit('created')
      handleClose()
      return
    }

    const errorText = formatCodexImportMessages(result.errors)
    const warningText = formatCodexImportMessages(result.warnings)
    oauthClient.error.value = [errorText, warningText].filter(Boolean).join('\n')

    if (result.failed === 0) {
      appStore.showWarning(t('admin.accounts.oauth.openai.codexSessionImportSuccess', params))
      return
    }

    if (successCount > 0) {
      appStore.showWarning(t('admin.accounts.oauth.openai.codexSessionImportPartial', params))
      emit('created')
      return
    }

    appStore.showError(t('admin.accounts.oauth.openai.codexSessionImportFailed'))
  } catch (error: any) {
    oauthClient.error.value =
      error.response?.data?.detail ||
      error.response?.data?.message ||
      error.message ||
      t('admin.accounts.oauth.openai.codexSessionImportFailed')
    appStore.showError(oauthClient.error.value)
  } finally {
    oauthClient.loading.value = false
  }
}

const handleOpenAIImportCodexPAT = async (accessToken: string) => {
  const oauthClient = openaiOAuth
  if (proxyEditorMode.value === 'request') {
    oauthClient.error.value = t('admin.accounts.openai.proxyUnsupportedImport')
    return
  }
  const trimmed = accessToken.trim()
  if (!trimmed) {
    oauthClient.error.value = t('admin.accounts.oauth.openai.codexPatEmpty')
    return
  }

  const credentialExtras = buildOpenAICodexImportCredentialExtras()
  if (credentialExtras === null) {
    return
  }

  oauthClient.loading.value = true
  oauthClient.error.value = ''

  try {
    const extra = buildOpenAICodexImportExtra(false)
    await createPATWithUpstream({
      access_token: trimmed,
      name: form.name,
      notes: form.notes || null,
      proxy_id: form.proxy_id,
      ...importSchedule(form, autoPauseOnExpired.value),
      credential_extras: Object.keys(credentialExtras).length > 0 ? credentialExtras : undefined,
      extra: withAccountExtraSettings(extra)
    })

    appStore.showSuccess(t('admin.accounts.accountCreated'))
    skipAutoBPSRules()
    emit('created')
    handleClose()
  } catch (error: any) {
    oauthClient.error.value =
      error.response?.data?.detail ||
      error.response?.data?.message ||
      error.message ||
      t('admin.accounts.oauth.openai.codexPatImportFailed')
    appStore.showError(oauthClient.error.value)
  } finally {
    oauthClient.loading.value = false
  }
}

// OpenAI RT 批量验证和创建（共享逻辑）
const handleOpenAIBatchRT = async (refreshTokenInput: string, clientId?: string) => {
  const oauthClient = openaiOAuth
  if (!refreshTokenInput.trim()) return
  if (!validProxyDraft()) return
  const validationProxy = proxyEditorMode.value === 'request' ? firstRequestProxy() : form.proxy_id
  if (proxyEditorMode.value === 'request' && validationProxy == null) return

  const refreshTokens = refreshTokenInput
    .split('\n')
    .map((rt) => rt.trim())
    .filter((rt) => rt)

  if (refreshTokens.length === 0) {
    oauthClient.error.value = t('admin.accounts.oauth.openai.pleaseEnterRefreshToken')
    return
  }

  oauthClient.loading.value = true
  oauthClient.error.value = ''

  let successCount = 0
  let failedCount = 0
  const errors: string[] = []
  const createdIds: number[] = []
  const shouldCreateOpenAI = form.platform === 'openai'

  try {
    for (let i = 0; i < refreshTokens.length; i++) {
      try {
        const tokenInfo = await oauthClient.validateRefreshToken(
          refreshTokens[i],
          validationProxy,
          clientId
        )
        if (!tokenInfo) {
          failedCount++
          errors.push(`#${i + 1}: ${oauthClient.error.value || 'Validation failed'}`)
          oauthClient.error.value = ''
          continue
        }

        const credentials = oauthClient.buildCredentials(tokenInfo)
        if (clientId) {
          credentials.client_id = clientId
        }
        const oauthExtra = oauthClient.buildExtraInfo(tokenInfo) as Record<string, unknown> | undefined
        const extra = buildOpenAIExtra(oauthExtra)

        // Add model mapping for OpenAI OAuth accounts（透传模式下不应用）
        if (shouldCreateOpenAI) writeOpenAIMappings(credentials)

        // Generate account name; fallback to email if name is empty (ent schema requires NotEmpty)
        const baseName = form.name || tokenInfo.email || 'OpenAI OAuth Account'
        const accountName = refreshTokens.length > 1 ? `${baseName} #${i + 1}` : baseName

        if (shouldCreateOpenAI) {
          const account = await createAccountWithUpstream({
            name: accountName,
            notes: form.notes,
            platform: 'openai',
            type: 'oauth',
            credentials,
            extra: withAccountExtraSettings(extra),
            proxy_id: form.proxy_id,
            ...importSchedule(form, autoPauseOnExpired.value)
          })
          createdIds.push(account.id)
        }

        successCount++
      } catch (error: any) {
        failedCount++
        const errMsg = error.response?.data?.detail || error.message || 'Unknown error'
        errors.push(`#${i + 1}: ${errMsg}`)
      }
    }

    await createAutoBPSRules(createdIds)

    // Show results
    if (successCount > 0 && failedCount === 0) {
      appStore.showSuccess(
        refreshTokens.length > 1
          ? t('admin.accounts.oauth.batchSuccess', { count: successCount })
          : t('admin.accounts.accountCreated')
      )
      emit('created')
      handleClose()
    } else if (successCount > 0 && failedCount > 0) {
      appStore.showWarning(
        t('admin.accounts.oauth.batchPartialSuccess', { success: successCount, failed: failedCount })
      )
      oauthClient.error.value = errors.join('\n')
      emit('created')
    } else {
      oauthClient.error.value = errors.join('\n')
      appStore.showError(t('admin.accounts.oauth.batchFailed'))
    }
  } finally {
    oauthClient.loading.value = false
  }
}

// Each login entry uses its issuing OAuth client; existing accounts retain theirs.
const handleOpenAIValidateRT = (rt: string) => handleOpenAIBatchRT(rt, isOpenAIBPSOAuth.value ? OPENAI_EXCEL_OAUTH_CLIENT_ID : undefined)

// 手动输入 Mobile RT
const handleOpenAIValidateMobileRT = (rt: string) => handleOpenAIBatchRT(rt, OPENAI_MOBILE_RT_CLIENT_ID)

// Antigravity 手动 RT 批量验证和创建
const handleAntigravityValidateRT = async (refreshTokenInput: string) => {
  if (!refreshTokenInput.trim()) return

  // Parse multiple refresh tokens (one per line)
  const refreshTokens = refreshTokenInput
    .split('\n')
    .map((rt) => rt.trim())
    .filter((rt) => rt)

  if (refreshTokens.length === 0) {
    antigravityOAuth.error.value = t('admin.accounts.oauth.antigravity.pleaseEnterRefreshToken')
    return
  }

  antigravityOAuth.loading.value = true
  antigravityOAuth.error.value = ''

  let successCount = 0
  let failedCount = 0
  const errors: string[] = []

  try {
    for (let i = 0; i < refreshTokens.length; i++) {
      try {
        const tokenInfo = await antigravityOAuth.validateRefreshToken(
          refreshTokens[i],
          form.proxy_id
        )
        if (!tokenInfo) {
          failedCount++
          errors.push(`#${i + 1}: ${antigravityOAuth.error.value || 'Validation failed'}`)
          antigravityOAuth.error.value = ''
          continue
        }

        const credentials = antigravityOAuth.buildCredentials(tokenInfo, refreshTokens[i])
        applyAntigravityProjectID(credentials, antigravityProjectId.value, 'create')
        
        // Generate account name with index for batch
        const accountName = refreshTokens.length > 1 ? `${form.name} #${i + 1}` : form.name

        const createPayload = mixed.withConfirmation<CreateAccountRequest>({
          name: accountName,
          notes: form.notes,
          platform: 'antigravity',
          type: 'oauth',
          credentials,
          extra: withAccountExtraSettings(buildAntigravityExtra()),
          proxy_id: form.proxy_id,
          ...importSchedule(form, autoPauseOnExpired.value)
        })
        await createAccountWithUpstream(createPayload)
        successCount++
      } catch (error: any) {
        failedCount++
        const errMsg = error.response?.data?.detail || error.message || 'Unknown error'
        errors.push(`#${i + 1}: ${errMsg}`)
      }
    }

    // Show results
    if (successCount > 0 && failedCount === 0) {
      appStore.showSuccess(
        refreshTokens.length > 1
          ? t('admin.accounts.oauth.batchSuccess', { count: successCount })
          : t('admin.accounts.accountCreated')
      )
      emit('created')
      handleClose()
    } else if (successCount > 0 && failedCount > 0) {
      appStore.showWarning(
        t('admin.accounts.oauth.batchPartialSuccess', { success: successCount, failed: failedCount })
      )
      antigravityOAuth.error.value = errors.join('\n')
      emit('created')
    } else {
      antigravityOAuth.error.value = errors.join('\n')
      appStore.showError(t('admin.accounts.oauth.batchFailed'))
    }
  } finally {
    antigravityOAuth.loading.value = false
  }
}

// Gemini OAuth 授权码兑换
const handleGeminiExchange = async (authCode: string) => {
  if (!authCode.trim() || !geminiOAuth.sessionId.value) return

  geminiOAuth.loading.value = true
  geminiOAuth.error.value = ''

  try {
    const stateFromInput = oauthFlowRef.value?.oauthState || ''
    const stateToUse = stateFromInput || geminiOAuth.state.value
    if (!stateToUse) {
      geminiOAuth.error.value = t('admin.accounts.oauth.authFailed')
      appStore.showError(geminiOAuth.error.value)
      return
    }

    const tokenInfo = await geminiOAuth.exchangeAuthCode({
      code: authCode.trim(),
      sessionId: geminiOAuth.sessionId.value,
      state: stateToUse,
      proxyId: form.proxy_id,
      oauthType: geminiOAuthType.value,
      tierId: geminiSelectedTier.value
    })
    if (!tokenInfo) return

    const credentials = geminiOAuth.buildCredentials(tokenInfo)
    const extra = geminiOAuth.buildExtraInfo(tokenInfo)
    await createAccountAndFinish('gemini', 'oauth', credentials, extra)
  } catch (error: any) {
    geminiOAuth.error.value = error.response?.data?.detail || t('admin.accounts.oauth.authFailed')
    appStore.showError(geminiOAuth.error.value)
  } finally {
    geminiOAuth.loading.value = false
  }
}

// Antigravity OAuth 授权码兑换
const handleAntigravityExchange = async (authCode: string) => {
  if (!authCode.trim() || !antigravityOAuth.sessionId.value) return

  antigravityOAuth.loading.value = true
  antigravityOAuth.error.value = ''

  try {
    const stateFromInput = oauthFlowRef.value?.oauthState || ''
    const stateToUse = stateFromInput || antigravityOAuth.state.value
    if (!stateToUse) {
      antigravityOAuth.error.value = t('admin.accounts.oauth.authFailed')
      appStore.showError(antigravityOAuth.error.value)
      return
    }

    const tokenInfo = await antigravityOAuth.exchangeAuthCode({
      code: authCode.trim(),
      sessionId: antigravityOAuth.sessionId.value,
      state: stateToUse,
      proxyId: form.proxy_id
    })
		if (!tokenInfo) return

		const credentials = antigravityOAuth.buildCredentials(tokenInfo)
		applyAntigravityProjectID(credentials, antigravityProjectId.value, 'create')
		applyInterceptWarmup(credentials, interceptWarmupRequests.value, 'create')
		// Antigravity 只使用映射模式
		const antigravityModelMapping = buildModelMappingObject(
			'mapping',
			[],
			antigravityModelMappings.value
		)
		if (antigravityModelMapping) {
			credentials.model_mapping = antigravityModelMapping
		}
		const extra = buildAntigravityExtra()
		await createAccountAndFinish('antigravity', 'oauth', credentials, extra)
  } catch (error: any) {
    antigravityOAuth.error.value = error.response?.data?.detail || t('admin.accounts.oauth.authFailed')
    appStore.showError(antigravityOAuth.error.value)
  } finally {
    antigravityOAuth.loading.value = false
  }
}

// Grok OAuth 授权码兑换
const handleGrokExchange = async (authCode: string) => {
  if (!authCode.trim() || !grokOAuth.sessionId.value) return
  if (!validateGrokOAuthUpstreamConfig()) return

  grokOAuth.loading.value = true
  grokOAuth.error.value = ''

  try {
    const stateFromInput = oauthFlowRef.value?.oauthState || ''
    const stateToUse = stateFromInput || grokOAuth.state.value
    if (!stateToUse) {
      grokOAuth.error.value = t('admin.accounts.oauth.authFailed')
      appStore.showError(grokOAuth.error.value)
      return
    }

    const tokenInfo = await grokOAuth.exchangeAuthCode({
      code: authCode.trim(),
      sessionId: grokOAuth.sessionId.value,
      state: stateToUse,
      proxyId: form.proxy_id
    })
    if (!tokenInfo) return

    const credentials = grokOAuth.buildCredentials(tokenInfo)
    applyGrokOAuthUpstreamConfig(credentials)
    const extra = grokOAuth.buildExtraInfo(tokenInfo)
    await createAccountAndFinish('grok', 'oauth', credentials, extra)
  } catch (error: any) {
    grokOAuth.error.value = error.response?.data?.detail || t('admin.accounts.oauth.authFailed')
    appStore.showError(grokOAuth.error.value)
  } finally {
    grokOAuth.loading.value = false
  }
}

// Anthropic OAuth 授权码兑换
const handleAnthropicExchange = async (authCode: string) => {
  if (!authCode.trim() || !oauth.sessionId.value) return

  oauth.loading.value = true
  oauth.error.value = ''

  try {
    const proxyConfig = form.proxy_id ? { proxy_id: form.proxy_id } : {}
    const endpoint =
      addMethod.value === 'oauth'
        ? '/admin/accounts/exchange-code'
        : '/admin/accounts/exchange-setup-token-code'

    const tokenInfo = await adminAPI.accounts.exchangeCode(endpoint, {
      session_id: oauth.sessionId.value,
      code: authCode.trim(),
      ...proxyConfig
    })

    const extra = quota.anthropicExtra(oauth.buildExtraInfo(tokenInfo))

    const credentials: Record<string, unknown> = { ...tokenInfo }
    applyInterceptWarmup(credentials, interceptWarmupRequests.value, 'create')
    await createAccountAndFinish(form.platform, addMethod.value as AccountType, credentials, extra)
  } catch (error: any) {
    oauth.error.value = error.response?.data?.detail || t('admin.accounts.oauth.authFailed')
    appStore.showError(oauth.error.value)
  } finally {
    oauth.loading.value = false
  }
}

// 主入口：根据平台路由到对应处理函数
const handleExchangeCode = async () => {
    const authCode = oauthFlowRef.value?.authCode || ''

  switch (form.platform) {
    case 'openai':
      return handleOpenAIExchange(authCode)
    case 'gemini':
      return handleGeminiExchange(authCode)
    case 'antigravity':
      return handleAntigravityExchange(authCode)
    case 'grok':
      return handleGrokExchange(authCode)
    default:
      return handleAnthropicExchange(authCode)
  }
}

const handleCookieAuth = async (sessionKey: string) => {
  oauth.loading.value = true
  oauth.error.value = ''

  try {
    const proxyConfig = form.proxy_id ? { proxy_id: form.proxy_id } : {}
    const keys = oauth.parseSessionKeys(sessionKey)

    if (keys.length === 0) {
      oauth.error.value = t('admin.accounts.oauth.pleaseEnterSessionKey')
      return
    }

    const tempUnschedPayload: Record<string, unknown> = {}
    if (!applyTempUnschedConfig(tempUnschedPayload)) return

    const endpoint =
      addMethod.value === 'oauth'
        ? '/admin/accounts/cookie-auth'
        : '/admin/accounts/setup-token-cookie-auth'

    let successCount = 0
    let failedCount = 0
    const errors: string[] = []

    for (let i = 0; i < keys.length; i++) {
      try {
        const tokenInfo = await adminAPI.accounts.exchangeCode(endpoint, {
          session_id: '',
          code: keys[i],
          ...proxyConfig
        })

        const extra = quota.anthropicExtra(oauth.buildExtraInfo(tokenInfo))

        const accountName = keys.length > 1 ? `${form.name} #${i + 1}` : form.name

        const credentials: Record<string, unknown> = { ...tokenInfo, ...tempUnschedPayload }
        applyInterceptWarmup(credentials, interceptWarmupRequests.value, 'create')

        await createAccountWithUpstream({
          name: accountName,
          notes: form.notes,
          platform: form.platform,
          type: addMethod.value, // Use addMethod as type: 'oauth' or 'setup-token'
          credentials,
          extra: withAccountExtraSettings(extra),
          proxy_id: form.proxy_id,
          ...importSchedule(form, autoPauseOnExpired.value)
        })

        successCount++
      } catch (error: any) {
        failedCount++
        errors.push(
          t('admin.accounts.oauth.keyAuthFailed', {
            index: i + 1,
            error: error.response?.data?.detail || t('admin.accounts.oauth.authFailed')
          })
        )
      }
    }

    if (successCount > 0) {
      appStore.showSuccess(t('admin.accounts.oauth.successCreated', { count: successCount }))
      if (failedCount === 0) {
        emit('created')
        handleClose()
      } else {
        emit('created')
      }
    }

    if (failedCount > 0) {
      oauth.error.value = errors.join('\n')
    }
  } catch (error: any) {
    oauth.error.value = error.response?.data?.detail || t('admin.accounts.oauth.cookieAuthFailed')
  } finally {
    oauth.loading.value = false
  }
}

watch(() => [form.platform, form.type], () => { providerSelection.value = null; if (form.type !== 'apikey') providerImportMode.value = false })

// Media is an administrative category; retain the chosen protocol platform.
// Wait for the existing platform/type watchers before setting video capabilities.
watch(() => [props.show, props.mediaKind] as const, async ([show, kind]) => {
  if (!show || !kind) return
  form.platform = 'openai'
  await nextTick()
  if (!props.show) return
  accountCategory.value = 'apikey'
  await nextTick()
  if (!props.show) return
  form.type = 'apikey'
  form.concurrency = 1000
  if (kind === 'video') openAI.value.protocol.capabilities = ['videos']
}, { immediate: true })
</script>

<style scoped>
.platform-picker { @apply flex flex-wrap items-center gap-2; }
.platform-row { display: contents; }
.platform-chip { @apply inline-flex min-h-11 items-center gap-2 rounded-full bg-surface-3 px-4 text-sm font-medium text-ink; }
.platform-chip:hover { @apply bg-surface-4; }
.platform-chip[aria-pressed='true'] { background: var(--ritel-primary); color: var(--ritel-on-primary); }
</style>
