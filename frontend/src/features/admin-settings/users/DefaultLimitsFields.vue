<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ fieldLabelScope: string; sourceIndex?: number }>()
// 原生 v-model.number 清空后为 ''，交给父页面按原有规则保存。
const balance = defineModel<number | ''>('balance', { required: true })
const concurrency = defineModel<number | ''>('concurrency', { required: true })
const rpm = defineModel<number | ''>('rpm')
const { t } = useI18n()
const isGlobal = computed(() => props.sourceIndex === undefined)
const balanceLabel = computed(() => isGlobal.value
  ? `field-${props.fieldLabelScope}-78`
  : `field-${props.fieldLabelScope}-86-${props.sourceIndex}`)
const concurrencyLabel = computed(() => isGlobal.value
  ? `field-${props.fieldLabelScope}-79`
  : `field-${props.fieldLabelScope}-87-${props.sourceIndex}`)
const rpmLabel = computed(() => `field-${props.fieldLabelScope}-80`)
</script>

<template>
  <div class="grid grid-cols-1 gap-4 md:grid-cols-2" :class="{ 'xl:grid-cols-3': isGlobal }">
    <div>
      <label :id="balanceLabel" :for="`${balanceLabel}-input`" class="input-label">
        {{ t('admin.settings.defaults.defaultBalance') }}
      </label>
      <input
        :id="`${balanceLabel}-input`"
        v-model.number="balance"
        :aria-labelledby="balanceLabel"
        type="number"
        step="0.01"
        min="0"
        class="input"
        placeholder="0.00"
      />
      <p v-if="isGlobal" class="input-hint">{{ t('admin.settings.defaults.defaultBalanceHint') }}</p>
    </div>
    <div>
      <label :id="concurrencyLabel" :for="`${concurrencyLabel}-input`" class="input-label">
        {{ t('admin.settings.defaults.defaultConcurrency') }}
      </label>
      <input
        :id="`${concurrencyLabel}-input`"
        v-model.number="concurrency"
        :aria-labelledby="concurrencyLabel"
        type="number"
        min="1"
        class="input"
        :placeholder="isGlobal ? '1' : '5'"
      />
      <p v-if="isGlobal" class="input-hint">{{ t('admin.settings.defaults.defaultConcurrencyHint') }}</p>
    </div>
    <div v-if="isGlobal">
      <label :id="rpmLabel" :for="`${rpmLabel}-input`" class="input-label">
        {{ t('admin.settings.defaults.defaultUserRpmLimit') }}
      </label>
      <input
        :id="`${rpmLabel}-input`"
        v-model.number="rpm"
        :aria-labelledby="rpmLabel"
        type="number"
        min="0"
        step="1"
        class="input"
        placeholder="0"
      />
      <p class="input-hint">{{ t('admin.settings.defaults.defaultUserRpmLimitHint') }}</p>
    </div>
  </div>
</template>
