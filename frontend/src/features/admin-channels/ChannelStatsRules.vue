<template>
  <section class="min-w-0 space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <AppHeading variant="minor" as="h3">{{ t('admin.channels.form.accountStatsPricingRules') }}</AppHeading>
      <button type="button" class="btn btn-tonal btn-sm min-h-11" @click="rules.push(statsRule())">
        + {{ t('admin.channels.form.addRule') }}
      </button>
    </div>
    <p v-if="!rules.length" class="input-hint">{{ t('admin.channels.form.noRulesConfigured') }}</p>
    <div v-for="(rule, index) in rules" :key="rule.key" class="min-w-0 space-y-4 rounded-3xl bg-surface-2 p-3 sm:p-5">
      <div class="flex flex-wrap items-end gap-2">
        <label class="min-w-0 flex-1 basis-44">
          <span class="input-label">{{ t('admin.channels.form.ruleName') }}</span>
          <input v-model="rule.name" class="input" :placeholder="t('admin.channels.form.ruleName')" />
        </label>
        <button type="button" class="btn btn-ghost btn-sm min-h-11 text-[var(--ritel-danger)]" :aria-label="`${t('common.delete')} · ${rule.name || index + 1}`" @click="rules.splice(index, 1)">
          {{ t('common.delete') }}
        </button>
      </div>
      <fieldset class="min-w-0">
        <legend class="input-label">{{ t('admin.channels.form.ruleGroups') }}</legend>
        <div v-if="groups.length" class="choice-list">
          <label v-for="group in groups" :key="group.id">
            <input v-model="rule.group_ids" type="checkbox" :value="group.id" />
            <span>{{ group.name }}</span>
          </label>
        </div>
        <p v-else class="input-hint">{{ t('admin.channels.form.noGroupsInChannel') }}</p>
      </fieldset>
      <ChannelRuleAccounts v-model="rule.account_ids" :platform="platform" />
      <ChannelPricingFields v-model="rule.pricing" :platform="platform" stats />
    </div>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import ChannelPricingFields from './ChannelPricingFields.vue'
import ChannelRuleAccounts from './ChannelRuleAccounts.vue'
import { statsRule, type PlatformSection } from './channelForm'

defineProps<{ groups: { id: number; name: string }[]; platform: string }>()
const rules = defineModel<PlatformSection['rules']>({ required: true })
const { t } = useI18n()
</script>
