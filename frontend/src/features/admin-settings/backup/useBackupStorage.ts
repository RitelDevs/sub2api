import { reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import type { BackupS3Config, ImageStorageConfig, TestS3Response } from '@/api/admin/backup'
import type { useSettingsDrafts } from '@/composables/useSettingsDrafts'
import type { StepUpController } from '@/composables/useStepUp'
import { useAppStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'

export const r2Endpoint = 'https://<account_id>.r2.cloudflarestorage.com'
export const storagePrefixes = { s3: 'backups/', imageStorage: 'images/' }
const emptyConnection = {
  endpoint: '', region: 'auto', access_key_id: '', secret_access_key: '', force_path_style: false,
}

export function useBackupStorage(drafts: ReturnType<typeof useSettingsDrafts>, stepUp: StepUpController) {
  const { t } = useI18n()
  const app = useAppStore()
  const api = adminAPI.backup

  function storage<T extends BackupS3Config>(
    id: keyof typeof storagePrefixes,
    defaults: T,
    get: () => Promise<{ config: T; secretConfigured: boolean }>,
    update: (config: T) => Promise<T>,
    testConnection: (config: T) => Promise<TestS3Response>,
  ) {
    const form = ref<BackupS3Config | ImageStorageConfig>({ ...defaults })
    const secretConfigured = ref(false)
    const testing = ref(false)
    drafts.register(id, { read: () => form.value, write: value => { form.value = value } })

    function normalize(config: T) {
      return {
        ...defaults, ...config, region: config.region || 'auto', prefix: config.prefix || storagePrefixes[id],
        secret_access_key: '',
      }
    }

    async function load() {
      const result = await get()
      form.value = normalize(result.config)
      secretConfigured.value = result.secretConfigured
    }

    function payload() {
      const config = drafts.capture<T>(id)
      // Keep independent credentials in the draft only while trying shared storage.
      if ('reuse_backup_s3' in config && config.reuse_backup_s3) Object.assign(config, emptyConnection)
      return config
    }

    async function save() {
      const submitted = payload()
      const saved = await stepUp.run(() => update(submitted))
      // Never retain the submitted secret, even if the subsequent refresh fails.
      form.value = normalize({ ...submitted, ...saved })
    }

    async function test() {
      if (testing.value || !drafts.has(id)) return
      testing.value = true
      try {
        const { ok, message } = await testConnection(payload())
        if (ok) app.showSuccess(message || t('admin.backup.s3.testSuccess'))
        else app.showError(message || t('admin.backup.s3.testFailed'))
      } catch (error) {
        app.showError(extractApiErrorMessage(error, t('errors.networkError')))
      } finally {
        testing.value = false
      }
    }
    return reactive({ id, form, secretConfigured, testing, load, save, test })
  }

  return [
    storage<BackupS3Config>('s3', { ...emptyConnection, bucket: '', prefix: storagePrefixes.s3 }, async () => {
      const config = await api.getS3Config()
      return { config, secretConfigured: Boolean(config.access_key_id) }
    }, api.updateS3Config, api.testS3Connection),
    storage<ImageStorageConfig>('imageStorage', {
      ...emptyConnection, enabled: false, reuse_backup_s3: true, bucket: '', prefix: storagePrefixes.imageStorage,
      public_base_url: '', presign_expiry_hours: 24, max_download_bytes: 32 * 1024 * 1024,
    }, async () => {
      const { config, secret_configured } = await api.getImageStorageConfig()
      // In shared mode the flag describes the backup secret, not an independent image key.
      return { config, secretConfigured: !config.reuse_backup_s3 && secret_configured }
    }, api.updateImageStorageConfig, api.testImageStorageConnection),
  ]
}
