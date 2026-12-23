<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BackupS3Config, ImageStorageConfig } from '@/api/admin/backup'
import AppHeading from '@/components/common/AppHeading.vue'
import Toggle from '@/components/common/Toggle.vue'
import { r2Endpoint, storagePrefixes } from './useBackupStorage'

const form = defineModel<BackupS3Config | ImageStorageConfig>({ required: true })
defineProps<{ disabled: boolean; testing: boolean; secretConfigured: boolean }>()
defineEmits<{ test: []; guide: [] }>()
const { t } = useI18n()
const titleId = useId()
const image = computed(() => 'reuse_backup_s3' in form.value ? form.value : null)
const section = computed(() => image.value ? 'imageStorage' : 's3')
</script>

<template>
  <fieldset class="open-section" :disabled="disabled" :aria-labelledby="titleId" :data-storage="section">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <AppHeading :id="titleId" variant="subsection">{{ t(`admin.backup.${section}.title`) }}</AppHeading>
      <label v-if="image" class="flex min-h-11 items-center gap-3 text-sm">
        {{ t('admin.backup.imageStorage.enabled') }}
        <Toggle v-model="image.enabled" :aria-label="t('admin.backup.imageStorage.enabled')" />
      </label>
      <button v-else type="button" class="btn btn-ghost btn-sm min-h-11" @click="$emit('guide')">
        {{ t('admin.backup.r2Guide.title') }}
      </button>
    </div>
    <template v-if="image">
      <p class="mb-2 text-sm text-ink-muted">{{ t('admin.backup.imageStorage.description') }}</p>
      <label class="mb-3 flex min-h-11 items-center justify-between gap-3 text-sm">
        {{ t('admin.backup.imageStorage.reuseBackupS3') }}
        <Toggle v-model="image.reuse_backup_s3" :aria-label="t('admin.backup.imageStorage.reuseBackupS3')" />
      </label>
    </template>
    <div class="grid grid-cols-1 items-end gap-4 md:grid-cols-2">
      <template v-if="!image?.reuse_backup_s3">
        <label>
          <span class="input-label">{{ t('admin.backup.s3.endpoint') }}</span>
          <input v-model="form.endpoint" class="input" :placeholder="r2Endpoint" spellcheck="false" />
        </label>
        <label>
          <span class="input-label">{{ t('admin.backup.s3.region') }}</span>
          <input v-model="form.region" class="input" placeholder="auto" />
        </label>
      </template>
      <label>
        <span class="input-label">{{ t(`admin.backup.${section}.bucket`) }}</span>
        <input v-model="form.bucket" class="input" :placeholder="image?.reuse_backup_s3 ? t('admin.backup.imageStorage.bucketInherited') : ''" />
      </label>
      <label>
        <span class="input-label">{{ t(`admin.backup.${section}.prefix`) }}</span>
        <input v-model="form.prefix" class="input" :placeholder="storagePrefixes[section]" />
      </label>
      <template v-if="!image?.reuse_backup_s3">
        <label>
          <span class="input-label">{{ t('admin.backup.s3.accessKeyId') }}</span>
          <input v-model="form.access_key_id" class="input" autocomplete="off" spellcheck="false" />
        </label>
        <label>
          <span class="input-label">{{ t('admin.backup.s3.secretAccessKey') }}</span>
          <input v-model="form.secret_access_key" type="password" autocomplete="new-password" class="input"
            :placeholder="secretConfigured ? t('admin.backup.s3.secretConfigured') : ''" />
        </label>
        <label class="flex min-h-11 items-center justify-between gap-3 text-sm md:col-span-2">
          {{ t('admin.backup.s3.forcePathStyle') }}
          <Toggle v-model="form.force_path_style" :aria-label="t('admin.backup.s3.forcePathStyle')" />
        </label>
      </template>
      <template v-if="image">
        <label>
          <span class="input-label">{{ t('admin.backup.imageStorage.publicBaseUrl') }}</span>
          <input v-model="image.public_base_url" class="input" :placeholder="t('admin.backup.imageStorage.publicBaseUrlPlaceholder')" />
        </label>
        <label>
          <span class="input-label">{{ t('admin.backup.imageStorage.presignExpiryHours') }}</span>
          <input v-model.number="image.presign_expiry_hours" type="number" min="1" class="input" />
        </label>
      </template>
    </div>
    <button type="button" class="btn btn-secondary btn-sm mt-4 min-h-11" data-test="test-connection"
      :disabled="testing" :aria-busy="testing" @click="$emit('test')">
      {{ t(testing ? 'common.loading' : 'admin.backup.s3.testConnection') }}
    </button>
  </fieldset>
</template>
