<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { r2Endpoint, storagePrefixes } from './useBackupStorage'

const show = defineModel<boolean>({ required: true })
const { t } = useI18n()
const rows = computed(() => [
  ['endpoint', r2Endpoint],
  ['region', 'auto'],
  ['bucket', t('admin.backup.r2Guide.step4.bucketValue')],
  ['prefix', storagePrefixes.s3],
  ['accessKeyId', t('admin.backup.r2Guide.step4.fromStep2')],
  ['secretAccessKey', t('admin.backup.r2Guide.step4.fromStep2')],
  ['forcePathStyle', t('admin.backup.r2Guide.step4.unchecked')],
])
</script>

<template>
  <BaseDialog :show="show" :title="t('admin.backup.r2Guide.title')" width="wide" close-on-click-outside @close="show = false">
    <div class="space-y-5 text-sm text-ink-muted [overflow-wrap:anywhere]">
      <p>{{ t('admin.backup.r2Guide.intro') }}</p>
      <section v-for="step in 4" :key="step">
        <AppHeading variant="subsection" class="mb-2 text-ink">
          {{ step }}. {{ t(`admin.backup.r2Guide.step${step}.title`) }}
        </AppHeading>
        <ol v-if="step <= 2" class="ml-5 list-decimal space-y-1">
          <li v-for="line in (step === 1 ? 3 : 4)" :key="line">{{ t(`admin.backup.r2Guide.step${step}.line${line}`) }}</li>
        </ol>
        <p v-if="step === 2" class="mt-2 rounded-2xl bg-surface-2 p-3 text-[var(--ritel-orange-deep)]">
          {{ t('admin.backup.r2Guide.step2.warning') }}
        </p>
        <template v-if="step === 3">
          <p>{{ t('admin.backup.r2Guide.step3.desc') }}</p>
          <code class="mt-1 block rounded-2xl bg-surface-2 p-3 text-ink">{{ r2Endpoint.replace('account_id', t('admin.backup.r2Guide.step3.accountId')) }}</code>
        </template>
        <dl v-if="step === 4" class="space-y-3 rounded-2xl bg-surface-2 p-3">
          <div v-for="[field, value] in rows" :key="field" class="sm:grid sm:grid-cols-3 sm:gap-3">
            <dt class="font-medium text-ink">{{ t(`admin.backup.s3.${field}`) }}</dt>
            <dd class="sm:col-span-2"><code>{{ value }}</code></dd>
          </div>
        </dl>
      </section>
      <p>{{ t('admin.backup.r2Guide.freeTier') }}</p>
    </div>
    <template #footer>
      <button type="button" class="btn btn-primary" @click="show = false">{{ t('common.close') }}</button>
    </template>
  </BaseDialog>
</template>
