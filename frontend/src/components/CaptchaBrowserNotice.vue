<template>
  <div v-if="showNotice" role="alert" class="card-tone-orange mb-4 grid gap-1 rounded-[22px] px-5 py-4">
    <p class="font-semibold">{{ t('auth.captchaBrowserNoticeTitle') }}</p>
    <p class="text-sm">{{ t(verificationFailed ? 'auth.captchaBrowserNoticeFailure' : 'auth.captchaBrowserNoticeDescription') }}</p>
    <p v-if="verificationFailed" class="text-sm font-semibold">{{ t('auth.captchaBrowserNoticeNetworkHint') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { shouldRecommendCaptchaBrowser } from '@/utils/captchaBrowser'

const props = withDefaults(defineProps<{ verificationFailed?: boolean }>(), { verificationFailed: false })
const { t } = useI18n()
const unusualBrowser = typeof navigator !== 'undefined' && shouldRecommendCaptchaBrowser(navigator.userAgent)
const showNotice = computed(() => props.verificationFailed || unusualBrowser)
</script>
