<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { Account } from '@/types'
import { Icon } from '@/components/icons'
import AccountTestTiming from '@/components/account/AccountTestTiming.vue'
import Select from '@/components/common/Select.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import TextArea from '@/components/common/TextArea.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import { useAccountTestTiming, type AccountTestTiming as TimingPayload } from '@/composables/useAccountTestTiming'
import { consumeAccountTestStream } from '@/utils/accountTestStream'
import { gatewayBorrowReasonKey } from '@/utils/gatewayBorrowStatus'
import AccountTestDialog from '@/features/admin-accounts/testing/AccountTestDialog.vue'
import ConnectionTestOutput, { type ConnectionOutput } from '@/features/admin-accounts/testing/ConnectionTestOutput.vue'
import ConnectionTestUpload from '@/features/admin-accounts/testing/ConnectionTestUpload.vue'
import { useConnectionTestForm } from '@/features/admin-accounts/testing/useConnectionTestForm'
import { postAccountTest, useAccountTestSession } from '@/features/admin-accounts/testing/useAccountTestSession'

const props = withDefaults(defineProps<{ show: boolean; account: Account | null; globalBpsEnabled?: boolean }>(), { globalBpsEnabled: true })
const emit = defineEmits<{ close: []; tested: [] }>()
const { t } = useI18n()
const modelField = useId()
const connectionTiming = useAccountTestTiming()
const { session, running, models, loadingModels, modelFailure, loadModels, run, close } =
  useAccountTestSession(props, adminAPI.accounts.getAvailableModels)
const {
  isGrok, selectedModelId, testMode, grokTestMode, testPrompt, upload, reading, uploadKind,
  grokModeOptions, openAIModeOptions, showModelSelect, modelOptions, mode, canStart, resetForm, requestBody
} = useConnectionTestForm(props, models)

const typeLabel = computed(() => {
  const type = props.account?.type
  if (type === 'apikey') return t('admin.accounts.apiKey')
  if (type === 'oauth') return t('admin.accounts.oauthType')
  return type
})
// Managed authorization connections never receive a legacy Excel grant.
const legacyBPSAuthorizationPending = computed(() =>
  props.account?.extra?.openai_excel_bps_authorization_pending === true && props.account.extra.openai_connections_managed !== true
)
const authReasons = new Set([
  'OPENAI_EXCEL_AUTH_PENDING', 'OPENAI_EXCEL_AUTH_FAILED', 'OPENAI_EXCEL_AUTH_VERIFICATION_REQUIRED',
  'OPENAI_EXCEL_AUTH_CONFIG_REQUIRED', 'OPENAI_EXCEL_AUTH_REQUIRED', 'OPENAI_EXCEL_AUTH_UNAVAILABLE'
])
const modelLoadError = computed(() => {
  const reason = modelFailure.value
  if (reason === null) return ''
  return authReasons.has(reason) ? t(`admin.accounts.excelAuthErrors.${reason}`) : t('admin.accounts.modelsLoadFailed')
})

function emptyOutput(): ConnectionOutput {
  return { status: 'idle', lines: [], content: '', error: '', image: [], audio: [], video: [] }
}
const output = ref(emptyOutput())
const action = computed(() => {
  const retry = output.value.status !== 'idle'
  return {
    retry,
    label: t(running.value ? 'admin.accounts.testing' : retry ? 'admin.accounts.retry' : 'admin.accounts.startTest'),
    disabled: !session.value || !canStart.value
  }
})

watch(session, current => {
  resetForm()
  if (current) {
    connectionTiming.reset()
    output.value = emptyOutput()
  } else {
    connectionTiming.cancel()
    output.value.status = 'idle'
  }
})
function handleClose() {
  close()
  emit('close')
}

const info = 'text-[var(--ritel-blue)]'
function addLine(text: string, color = 'text-ink-muted') {
  output.value.lines.push({ text, class: color })
}
function fail(message: string) {
  output.value.status = 'error'
  output.value.error = message
}

interface ConnectionEvent {
  type: string
  timing?: TimingPayload
  text?: string
  model?: string
  success?: boolean
  error?: string
  code?: string
  channel?: string
  image_url?: string
  audio_url?: string
  video_url?: string
  mime_type?: string
  upstream_status?: number
  upstream_model?: string
  request_id?: string
  upstream_error_code?: string
}

function handleEvent(event: ConnectionEvent) {
  connectionTiming.accept(event)
  const result = output.value
  const borrowed = event.channel === 'gateway_borrow'
  switch (event.type) {
    case 'test_start':
      if (borrowed) addLine(t('admin.astraGateway.testPreparing'), info)
      else addLine(t('admin.accounts.testRequestStarted'))
      if (event.model) addLine(t('admin.accounts.usingModel', { model: event.model }), info)
      addLine(mode.value.sending)
      addLine('')
      addLine(t('admin.accounts.response'), 'text-[var(--ritel-gold-deep)]')
      break
    case 'upstream_response':
      if (event.upstream_status && event.upstream_status >= 100 && event.upstream_status <= 599) {
        result.evidence = { status: event.upstream_status, model: event.upstream_model, requestId: event.request_id, errorCode: event.upstream_error_code }
      }
      break
    case 'content':
      if (event.text) result.content += event.text
      break
    case 'image':
    case 'audio':
    case 'video': {
      const key = `${event.type}_url` as const
      const url = event[key]
      if (!url) break
      const count = result[event.type].push({ url, mimeType: event.mime_type })
      addLine(t(`admin.accounts.${event.type}Received`, { count }), 'text-[var(--ritel-violet-deep)]')
      break
    }
    case 'status': {
      const key = gatewayBorrowReasonKey(event.code)
      if (event.text) addLine(key ? t(key) : event.text, info)
      break
    }
    case 'error':
    case 'test_complete': {
      if (result.content) {
        addLine(result.content, 'text-[var(--ritel-leaf-deep)]')
        result.content = ''
      }
      if (event.type === 'test_complete' && event.success) {
        if (result.status !== 'error') result.status = 'success'
      } else {
        const key = gatewayBorrowReasonKey(event.code, event.error)
        if (key) fail(t(key))
        else if (borrowed) fail(t('admin.astraGateway.testReasons.requestFailed'))
        else fail(event.error || t('admin.accounts.testFailed'))
      }
      break
    }
  }
}

function startTest() {
  const account = props.account
  if (!account || !canStart.value) return
  return run(async current => {
    output.value = { ...emptyOutput(), status: 'connecting' }
    connectionTiming.begin()
    addLine(t('admin.accounts.startingTestForAccount', { name: account.name }), info)
    addLine(t('admin.accounts.testAccountTypeLabel', { type: account.type }))
    if (isGrok.value) {
      const selected = grokModeOptions.value.find(option => option.value === grokTestMode.value)
      addLine(t('admin.accounts.grok.selectedTestMode', { mode: selected?.label || grokTestMode.value }))
    }
    addLine('')
    try {
      const response = await postAccountTest(current, 'test', requestBody())
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`)
      await consumeAccountTestStream(response, current.signal, handleEvent)
      if (current.signal.aborted) return
      connectionTiming.finish()
      if (output.value.status === 'connecting') fail(t('admin.astraGateway.testIncomplete'))
    } catch (error) {
      if (current.signal.aborted) return
      if (error instanceof DOMException && error.name === 'AbortError') {
        connectionTiming.cancel()
        output.value.status = 'idle'
        return
      }
      connectionTiming.fail()
      const message = error instanceof Error ? error.message : t('common.unknownError')
      const reason = gatewayBorrowReasonKey('', message)
      fail(reason ? t(reason) : message)
      addLine(t('admin.accounts.errorPrefix', { message: output.value.error }), 'text-[var(--ritel-danger)]')
    }
    emit('tested')
  })
}
</script>

<template>
  <AccountTestDialog
    :show="show" :title="t('admin.accounts.testAccountConnection')" :account="account" icon="play"
    :action="action" :running="running" @close="handleClose" @start="startTest"
  >
    <template #subtitle>{{ typeLabel }} · {{ t('admin.accounts.account') }}</template>
    <template #badge>
      <StatusBadge v-if="account?.status" :status="account.status" :tone="account.status === 'active' ? 'success' : 'neutral'"
        :label="t('admin.accounts.status.' + account.status, account.status)" />
    </template>

    <div v-if="legacyBPSAuthorizationPending" role="status" class="text-sm text-[var(--ritel-gold-deep)]">
      {{ t('admin.accounts.bpsAuthorizing') }}
      <a href="/admin/token-guard-v2" target="_blank" rel="noopener noreferrer" class="ml-2 underline">{{ t('admin.accounts.openCredentialOperations') }}</a>
    </div>
    <div v-if="modelLoadError" role="alert" class="badge-warning rounded-[18px] p-3 text-sm">
      <p>{{ modelLoadError }}</p>
      <div class="flex flex-wrap items-center gap-x-4">
        <button type="button" :disabled="loadingModels" class="min-h-11 underline" @click="loadModels">{{ t('admin.accounts.retryModels') }}</button>
        <a v-if="modelFailure?.startsWith('OPENAI_EXCEL_AUTH_')" href="/admin/token-guard-v2" target="_blank" rel="noopener noreferrer" class="underline">{{ t('admin.accounts.openCredentialOperations') }}</a>
      </div>
    </div>
    <div v-if="isGrok" class="space-y-1.5">
      <label class="input-label block">{{ t('admin.accounts.grok.testMode') }}
        <select v-model="grokTestMode" class="input mt-1.5" :aria-label="t('admin.accounts.grok.testMode')" :disabled="running">
          <option v-for="item in grokModeOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
      </label>
      <p class="input-hint">{{ t('admin.accounts.grok.testModeHint') }}</p>
    </div>
    <div v-if="showModelSelect" class="space-y-1.5">
      <label :for="modelField" class="input-label block">{{ t('admin.accounts.selectTestModel') }}</label>
      <Select :id="modelField" v-model="selectedModelId" :aria-label="t('admin.accounts.selectTestModel')"
        :options="modelOptions" :disabled="loadingModels || running" value-key="id" label-key="display_name" searchable
        :placeholder="loadingModels ? t('common.loading') + '...' : t('admin.accounts.selectTestModel')" />
    </div>
    <div v-if="account?.platform === 'openai'" class="space-y-1.5">
      <div class="input-label">{{ t('admin.accounts.openai.testMode') }}</div>
      <SegmentedControl v-model="testMode" :options="openAIModeOptions" :label="t('admin.accounts.openai.testMode')" :disabled="running" />
    </div>
    <TextArea v-if="mode.prompt" v-model="testPrompt" :label="mode.prompt.label" :placeholder="mode.prompt.placeholder"
      :hint="mode.hint" :disabled="running" :rows="3" />
    <p v-else-if="mode.hint" class="input-hint">{{ mode.hint }}</p>
    <ConnectionTestUpload v-if="uploadKind" :key="`${account?.id}-${uploadKind}`" v-model="upload" v-model:reading="reading"
      :kind="uploadKind" :disabled="running" @error="fail" />
    <div class="flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-ink-muted">
      <span class="flex items-center gap-1"><Icon name="grid" size="sm" />{{ t('admin.accounts.testModel') }}</span>
      <span class="flex items-center gap-1"><Icon name="chat" size="sm" />{{ mode.summary }}</span>
    </div>
    <template #results>
      <ConnectionTestOutput :output="output" />
      <AccountTestTiming :timing="connectionTiming.timing.value" :delivery="connectionTiming.delivery.value" />
    </template>
  </AccountTestDialog>
</template>
<style>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
