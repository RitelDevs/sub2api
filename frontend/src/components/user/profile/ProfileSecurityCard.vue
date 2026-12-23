<template>
  <section class="card card-body">
    <AppHeading variant="section" class="mb-4">{{ t('profile.securityTitle') }}</AppHeading>
    <div class="segmented">
      <div class="segmented-row">
        <BrandShape shape="cookie9" tone="primary" :size="44"><Icon name="lock" size="md" aria-hidden="true" /></BrandShape>
        <strong class="min-w-0 flex-1">{{ t('auth.passwordLabel') }}</strong>
        <button type="button" class="btn btn-tonal btn-sm" :aria-label="t('profile.changePassword')" @click="changing = true">{{ t('common.edit') }}</button>
      </div>
      <ProfileTotpCard />
      <ProfilePasskeyCard :enabled="passkeyEnabled" />
    </div>
    <BaseDialog :show="changing" :title="t('profile.changePassword')" width="narrow" @close="changing = false">
      <ProfilePasswordForm @success="changing = false" />
    </BaseDialog>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import ProfilePasskeyCard from './ProfilePasskeyCard.vue'
import ProfilePasswordForm from './ProfilePasswordForm.vue'
import ProfileTotpCard from './ProfileTotpCard.vue'

defineProps<{ passkeyEnabled: boolean }>()
const { t } = useI18n()
const changing = ref(false)
</script>
