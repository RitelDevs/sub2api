<template>
  <div class="setup">
    <PublicHeader />
    <main class="setup-main">
      <aside class="setup-steps">
        <AppHeading variant="hero">{{ t('setup.title') }}</AppHeading>
        <ol>
          <li v-for="(step, index) in steps" :key="step.id" :aria-current="currentStep === index && !installSuccess ? 'step' : undefined">
            <BrandShape :shape="step.shape" :tone="isDone(index) ? 'leaf' : currentStep === index ? 'dot' : 'blue'" :size="56" class="setup-shape">
              <Icon v-if="isDone(index)" name="check" size="md" :stroke-width="2.5" aria-hidden="true" />
              <span v-else class="ritel-number-display">{{ index + 1 }}</span>
            </BrandShape>
            <span class="setup-step">{{ step.title }}</span>
          </li>
        </ol>
      </aside>

      <section class="setup-card">
        <div v-if="installSuccess" class="w-full max-w-[520px]">
          <AuthOutcome v-if="errorMessage" live="alert" shape="gem" tone="orange" icon="refresh" :title="t('setup.status.completed')" :text="errorMessage">
            <button type="button" class="btn btn-primary btn-lg" @click="reload">{{ t('common.refresh') }}</button>
          </AuthOutcome>
          <AuthOutcome v-else live="status" :busy="!serviceReady" :title="t('setup.status.completed')" :text="t(serviceReady ? 'setup.status.redirecting' : 'setup.status.restarting')" />
        </div>

        <form v-else class="setup-form" @submit.prevent="submitStep">
          <AppHeading variant="auth" as="h2">{{ steps[currentStep]?.title }}</AppHeading>
          <p v-if="errorMessage" role="alert" class="setup-error">{{ errorMessage }}</p>

          <template v-if="currentStep === 0">
            <AuthField id="setup-token" required v-model="bootstrapToken" type="password" autocomplete="off" spellcheck="false" :label="t('setup.bootstrapToken')" :hint="t('setup.bootstrapTokenHint')" />
            <div class="setup-host">
              <AuthField id="setup-db-host" required v-model="formData.database.host" autocomplete="off" spellcheck="false" :label="t('setup.database.host')" />
              <div>
                <label for="setup-db-port" class="input-label">{{ t('setup.database.port') }}</label>
                <input id="setup-db-port" v-model.number="formData.database.port" type="number" required min="1" max="65535" class="input" />
              </div>
            </div>
            <div class="setup-pair">
              <AuthField id="setup-db-user" required v-model="formData.database.user" autocomplete="off" spellcheck="false" :label="t('setup.database.username')" />
              <AuthField id="setup-db-password" v-model="formData.database.password" type="password" autocomplete="off" :label="t('setup.database.password')" />
              <AuthField id="setup-db-name" required v-model="formData.database.dbname" autocomplete="off" spellcheck="false" :label="t('setup.database.databaseName')" />
              <div>
                <span id="setup-db-ssl" class="input-label">{{ t('setup.database.sslMode') }}</span>
                <Select v-model="formData.database.sslmode" aria-labelledby="setup-db-ssl" :aria-label="t('setup.database.sslMode')" :options="sslOptions" />
              </div>
            </div>
          </template>

          <template v-else-if="currentStep === 1">
            <div class="setup-host">
              <AuthField id="setup-redis-host" required v-model="formData.redis.host" autocomplete="off" spellcheck="false" :label="t('setup.redis.host')" />
              <div>
                <label for="setup-redis-port" class="input-label">{{ t('setup.redis.port') }}</label>
                <input id="setup-redis-port" v-model.number="formData.redis.port" type="number" required min="1" max="65535" class="input" />
              </div>
            </div>
            <div class="setup-pair">
              <AuthField id="setup-redis-user" v-model="formData.redis.username" optional autocomplete="off" spellcheck="false" :label="t('setup.redis.username')" />
              <AuthField id="setup-redis-password" v-model="formData.redis.password" optional type="password" autocomplete="off" :label="t('setup.redis.password')" />
              <div>
                <label for="setup-redis-db" class="input-label">{{ t('setup.redis.database') }}</label>
                <input id="setup-redis-db" v-model.number="formData.redis.db" type="number" required min="0" max="15" class="input" />
              </div>
            </div>
            <div class="flex items-center justify-between gap-4 rounded-[22px] bg-surface-2 px-5 py-4">
              <span><strong class="block">{{ t('setup.redis.enableTls') }}</strong><span class="text-sm text-ink-muted">{{ t('setup.redis.enableTlsHint') }}</span></span>
              <Toggle v-model="formData.redis.enable_tls" :aria-label="t('setup.redis.enableTls')" />
            </div>
          </template>

          <template v-else-if="currentStep === 2">
            <AuthField id="setup-admin-email" required v-model="formData.admin.email" type="email" autocomplete="username" :label="t('setup.admin.email')" />
            <AuthField id="setup-admin-password" required v-model="formData.admin.password" type="password" autocomplete="new-password" :label="t('setup.admin.password')" :hint="t('setup.admin.passwordHint')" />
            <AuthField id="setup-admin-confirm" required v-model="confirmPassword" type="password" autocomplete="new-password" :label="t('setup.admin.confirmPassword')" :error="confirmPassword && formData.admin.password !== confirmPassword ? t('setup.admin.passwordMismatch') : ''" />
          </template>

          <dl v-else class="segmented">
            <div v-for="row in summary" :key="row.label" class="segmented-row flex-wrap gap-y-0">
              <dt class="text-ink-muted">{{ row.label }}</dt>
              <dd class="ml-auto font-semibold [overflow-wrap:anywhere]">{{ row.value }}</dd>
            </div>
          </dl>

          <div class="flex gap-2">
            <button v-if="currentStep > 0" type="button" class="btn btn-secondary btn-lg" :disabled="busy" @click="goBack">{{ t('common.back') }}</button>
            <button type="submit" class="btn btn-primary btn-lg flex-1" :disabled="busy || (currentStep === 2 && !canProceed)">
              <span v-if="busy" class="spinner" aria-hidden="true" />
              {{ submitLabel }}
            </button>
          </div>
        </form>
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { buildGatewayUrl } from '@/api/client'
import { install, testDatabase, testRedis, type InstallRequest } from '@/api/setup'
import AuthField from '@/components/auth/AuthField.vue'
import AuthOutcome from '@/components/auth/AuthOutcome.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import Select from '@/components/common/Select.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import PublicHeader from '@/components/layout/PublicHeader.vue'

const { t } = useI18n()

const steps = computed(() => [
  { id: 'database', shape: 'cookie4' as const, title: t('setup.database.title') },
  { id: 'redis', shape: 'clover' as const, title: t('setup.redis.title') },
  { id: 'admin', shape: 'cookie9' as const, title: t('setup.admin.title') },
  { id: 'complete', shape: 'sunny' as const, title: t('setup.ready.title') }
])
const sslOptions = computed(() => [
  { value: 'disable', label: t('setup.database.ssl.disable') },
  { value: 'require', label: t('setup.database.ssl.require') },
  { value: 'verify-ca', label: t('setup.database.ssl.verifyCa') },
  { value: 'verify-full', label: t('setup.database.ssl.verifyFull') }
])
const summary = computed(() => [
  { label: t('setup.ready.database'), value: `${formData.database.user}@${formData.database.host}:${formData.database.port}/${formData.database.dbname}` },
  { label: t('setup.redis.title'), value: `${formData.redis.host}:${formData.redis.port}` },
  { label: t('setup.ready.adminEmail'), value: formData.admin.email }
])

const bootstrapToken = ref('')
const currentStep = ref(0)
const errorMessage = ref('')
const installSuccess = ref(false)

// Connection test states
const testingDb = ref(false)
const testingRedis = ref(false)
const dbConnected = ref(false)
const redisConnected = ref(false)
const installing = ref(false)
const confirmPassword = ref('')
const serviceReady = ref(false)

// Default server port
const getCurrentPort = (): number => {
  const port = window.location.port
  if (port) {
    return parseInt(port, 10)
  }

  return window.location.protocol === 'https:' ? 443 : 80
}

const formData = reactive<InstallRequest>({
  database: {
    host: 'localhost',
    port: 5432,
    user: 'postgres',
    password: '',
    dbname: 'sub2api',
    sslmode: 'disable'
  },
  redis: {
    host: 'localhost',
    port: 6379,
    username: '',
    password: '',
    db: 0,
    enable_tls: false
  },
  admin: {
    email: '',
    password: ''
  },
  server: {
    host: '0.0.0.0',
    port: getCurrentPort(), // Use current port from browser
    mode: 'release'
  }
})

// 改过连接信息，就得重新测试。
let dbRevision = 0
let redisRevision = 0
watch([bootstrapToken, () => formData.database], () => {
  dbRevision++
  dbConnected.value = false
}, { deep: true, flush: 'sync' })
watch([bootstrapToken, () => formData.redis], () => {
  redisRevision++
  redisConnected.value = false
}, { deep: true, flush: 'sync' })

const busy = computed(() => testingDb.value || testingRedis.value || installing.value)
const isDone = (index: number) => installSuccess.value || currentStep.value > index
const submitLabel = computed(() => {
  if (installing.value) return t('setup.status.installing')
  if (testingDb.value || testingRedis.value) return t('setup.status.testing')
  if (currentStep.value === 3) return t('setup.status.completeInstallation')
  return canProceed.value || currentStep.value === 2 ? t('common.next') : t('setup.status.testConnection')
})

const canProceed = computed(() => {
  switch (currentStep.value) {
    case 0:
      return dbConnected.value
    case 1:
      return redisConnected.value
    case 2:
      return (
        formData.admin.email &&
        formData.admin.password.length >= 8 &&
        formData.admin.password === confirmPassword.value
      )
    default:
      return true
  }
})

async function testDatabaseConnection() {
  const revision = dbRevision
  testingDb.value = true
  errorMessage.value = ''
  dbConnected.value = false

  try {
    await testDatabase({ ...formData.database }, bootstrapToken.value)
    dbConnected.value = revision === dbRevision
  } catch (error: unknown) {
    const err = error as { response?: { data?: { detail?: string; message?: string } }; message?: string }
    errorMessage.value =
      err.response?.data?.detail || err.response?.data?.message || err.message || t('setup.status.connectionFailed')
  } finally {
    testingDb.value = false
  }
}

async function testRedisConnection() {
  const revision = redisRevision
  testingRedis.value = true
  errorMessage.value = ''
  redisConnected.value = false

  try {
    await testRedis({ ...formData.redis }, bootstrapToken.value)
    redisConnected.value = revision === redisRevision
  } catch (error: unknown) {
    const err = error as { response?: { data?: { detail?: string; message?: string } }; message?: string }
    errorMessage.value =
      err.response?.data?.detail || err.response?.data?.message || err.message || t('setup.status.connectionFailed')
  } finally {
    testingRedis.value = false
  }
}

async function submitStep() {
  if (busy.value || installSuccess.value) return
  if (currentStep.value === 2 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.admin.email)) {
    errorMessage.value = t('auth.invalidEmail')
    return
  }
  if (currentStep.value === 3) return performInstall()
  if (currentStep.value === 0 && !dbConnected.value) await testDatabaseConnection()
  if (currentStep.value === 1 && !redisConnected.value) await testRedisConnection()
  if (canProceed.value) {
    errorMessage.value = ''
    currentStep.value++
  }
}

function goBack() {
  errorMessage.value = ''
  currentStep.value--
}

function reload() {
  window.location.reload()
}

async function performInstall() {
  installing.value = true
  errorMessage.value = ''

  try {
    await install(formData, bootstrapToken.value)
    bootstrapToken.value = ''
    installSuccess.value = true
    // Start polling for service restart
    waitForServiceRestart()
  } catch (error: unknown) {
    const err = error as { response?: { data?: { detail?: string; message?: string } }; message?: string }
    errorMessage.value =
      err.response?.data?.detail || err.response?.data?.message || err.message || t('setup.status.installFailed')
  } finally {
    installing.value = false
  }
}

// Wait for service to restart and become available
const restartController = new AbortController()
let redirectTimer: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => {
  restartController.abort()
  clearTimeout(redirectTimer)
})

async function waitForServiceRestart() {
  const maxAttempts = 60 // Increase to 60 attempts, ~60 seconds max
  const interval = 1000 // 1 second between attempts

  // Wait a moment for the service to start restarting
  await new Promise((resolve) => setTimeout(resolve, 3000))

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (restartController.signal.aborted) return
    try {
      // Use setup status endpoint as it tells us the real mode
      // Service might return 404 or connection refused while restarting
      const response = await fetch(buildGatewayUrl('/setup/status'), {
        method: 'GET',
        cache: 'no-store',
        signal: restartController.signal
      })

      if (response.ok) {
        const data = await response.json()
        // If needs_setup is false, service has restarted in normal mode
        if (!restartController.signal.aborted && data.data?.needs_setup === false) {
          serviceReady.value = true
          // Redirect to login page after a short delay
          redirectTimer = setTimeout(() => {
            window.location.href = '/login'
          }, 1500)
          return
        }
      }
    } catch {
      // Service not ready or network error during restart, continue polling
    }

    await new Promise((resolve) => setTimeout(resolve, interval))
  }

  // If we reach here, service didn't restart in time
  // Show a message to refresh manually
  errorMessage.value = t('setup.status.timeout')
}
</script>

<style scoped>
.setup { display: flex; min-height: 100dvh; flex-direction: column; }
.setup-main { display: grid; width: 100%; max-width: 1600px; flex: 1; grid-template-columns: minmax(300px, 2fr) 3fr; gap: var(--ritel-gap); margin: 0 auto; padding: 0 14px 14px; }
.setup-steps { display: flex; flex-direction: column; justify-content: space-between; gap: 40px; padding: clamp(32px, 4vw, 64px); border-radius: 52px; background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.setup-steps ol { display: grid; gap: 18px; }
.setup-steps li { display: flex; align-items: center; gap: 18px; font-size: 1.125rem; font-weight: 600; }
.setup-steps li[aria-current] { font-size: 1.5rem; font-family: var(--ritel-heading); font-weight: 800; }
.setup-shape { flex: none; font-size: 1.25rem; }
.setup-card { display: flex; min-width: 0; align-items: center; justify-content: center; padding: clamp(32px, 5vw, 72px) clamp(22px, 5vw, 80px); border-radius: 52px; background: var(--ritel-surface-1); }
.setup-form { display: grid; width: 100%; max-width: 560px; gap: 22px; }
.setup-host { display: grid; grid-template-columns: minmax(0, 1fr) 120px; gap: 14px; }
.setup-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px 14px; }
.setup-error { padding: 14px 20px; border-radius: 22px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); font-weight: 600; overflow-wrap: anywhere; }
@media (max-width: 960px) {
  .setup-main { grid-template-rows: auto 1fr; grid-template-columns: minmax(0, 1fr); padding: 0 10px 10px; }
  .setup-steps, .setup-card { border-radius: 36px; }
  .setup-steps { gap: 20px; padding: 24px 22px; }
  .setup-steps ol { grid-auto-flow: column; justify-content: space-between; }
  .setup-step { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .setup-card { align-items: flex-start; }
}
@media (max-width: 480px) { .setup-pair { grid-template-columns: minmax(0, 1fr); } }
</style>
