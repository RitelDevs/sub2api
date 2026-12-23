<template>
  <div>
    <div class="flex items-center gap-2">
      <span class="input-label mb-0">{{ t('admin.accounts.cnProviders.zhipuTeam.title') }}</span>
      <HelpTooltip trigger="click" width-class="w-80">
        <p class="mb-1 font-medium">{{ t('admin.accounts.cnProviders.zhipuTeam.help.title') }}</p>
        <ol class="list-decimal space-y-1 pl-4">
          <li v-for="step in 4" :key="step">{{ t(`admin.accounts.cnProviders.zhipuTeam.help.step${step}`) }}</li>
        </ol>
        <p class="mt-2 break-all font-mono text-sm">{{ t('admin.accounts.cnProviders.zhipuTeam.help.example') }}</p>
      </HelpTooltip>
    </div>
    <div class="mt-2 grid gap-3 sm:grid-cols-2">
      <label class="min-w-0">
        <span class="input-label">{{ t('admin.accounts.cnProviders.zhipuTeam.organization') }}</span>
        <input v-model="organization" type="text" class="input" :placeholder="t('admin.accounts.cnProviders.zhipuTeam.organizationPlaceholder')" />
      </label>
      <label class="min-w-0">
        <span class="input-label">{{ t('admin.accounts.cnProviders.zhipuTeam.project') }}</span>
        <input v-model="project" type="text" class="input" :placeholder="t('admin.accounts.cnProviders.zhipuTeam.projectPlaceholder')" />
      </label>
    </div>
    <p class="input-hint">{{ t('admin.accounts.cnProviders.zhipuTeam.hint') }}</p>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
const organization = defineModel<string>('organization', { required: true })
const project = defineModel<string>('project', { required: true })
const { t } = useI18n()
</script>
