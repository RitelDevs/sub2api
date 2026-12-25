<template>
  <SwitchField v-model="routing.enabled" :label="t('admin.groups.modelRouting.title')" :hint="t('admin.groups.modelRouting.tooltip')" />
  <p v-if="!routing.enabled || !routing.rules.length" class="input-hint">
    {{ t(routing.enabled ? 'admin.groups.modelRouting.noRulesHint' : 'admin.groups.modelRouting.disabledHint') }}
  </p>
  <template v-if="routing.enabled">
    <div v-for="(rule, index) in routing.rules" :key="rowKey(rule)"
      class="grid gap-3 rounded-2xl bg-surface-2 p-3 sm:grid-cols-[1fr_1fr_auto]">
      <label class="min-w-0">
        <span class="input-label">{{ t('admin.groups.modelRouting.modelPattern') }}</span>
        <input v-model="rule.pattern" class="input" :placeholder="t('admin.groups.modelRouting.modelPatternPlaceholder')" />
        <span class="input-hint">{{ t('admin.groups.modelRouting.modelPatternHint') }}</span>
      </label>
      <RouteAccounts v-model="rule.ids" v-model:names="names" />
      <button type="button" class="btn btn-icon btn-ghost justify-self-end sm:mt-6"
        :aria-label="t('admin.groups.modelRouting.removeRule')" @click="routing.rules.splice(index, 1)"><Icon name="trash" size="sm" /></button>
    </div>
    <button type="button" class="btn btn-secondary" @click="routing.rules.push({ pattern: '', ids: [] })">
      <Icon name="plus" size="sm" />{{ t('admin.groups.modelRouting.addRule') }}
    </button>
  </template>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { createStableObjectKeyResolver } from '@/utils/stableObjectKey'
import type { GroupDraft } from './groupFormModel'
import RouteAccounts from './RouteAccounts.vue'
import SwitchField from '@/components/common/SwitchField.vue'

const routing = defineModel<GroupDraft['routing']>({ required: true })
const names = defineModel<Record<number, string>>('names', { required: true })
const { t } = useI18n()
const rowKey = createStableObjectKeyResolver('route')
</script>
