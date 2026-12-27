<template>
  <BaseDialog :show="method !== null" :title="t(`payment.uidTransferHelp.${provider}.title`)" close-on-click-outside @close="emit('close')">
    <ol class="grid gap-4">
      <li v-for="(step, index) in steps" :key="step" class="flex gap-4">
        <BrandShape :shape="(['cookie9', 'clover8', 'gem', 'sunny'] as const)[index % 4]" tone="blue" :size="36" aria-hidden="true">{{ index + 1 }}</BrandShape>
        <p class="pt-1.5">{{ t(`payment.uidTransferHelp.${step}`) }}</p>
      </li>
    </ol>
    <p class="mt-5 rounded-[24px] bg-surface-2 px-5 py-4">{{ t(`payment.${provider}Pay.amountNote`) }}</p>
    <div class="mt-5 flex flex-wrap gap-2">
      <a v-for="app in apps" :key="app.name" :href="app.url" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">
        {{ t(`payment.uidTransferHelp.${app.name}.download`) }}<Icon name="externalLink" size="sm" aria-hidden="true" />
      </a>
    </div>
    <template #footer>
      <button type="button" class="btn btn-primary" @click="emit('close')">{{ t('payment.uidTransferHelp.close') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BrandShape from '@/components/brand/BrandShape.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'

const props = defineProps<{ method: 'binance_pay' | 'okx_pay' | null }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const provider = computed(() => props.method === 'okx_pay' ? 'okx' : 'binance')
const steps = computed(() => ['prepare', 'order', `${provider.value}.transfer`, 'confirm'])
const apps = [
  { name: 'binance', url: 'https://www.bsmkweb.net/register?ref=TOSKY' },
  { name: 'okx', url: 'https://www.okx.com/join/88596413' },
] as const
</script>
