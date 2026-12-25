<template>
  <section id="security" tabindex="-1" class="card card-body [overflow-wrap:anywhere]">
    <AppHeading variant="section" class="mb-3">{{ profileCopy(locale).security }}</AppHeading>
    <div class="segmented">
      <button id="password" type="button" class="segmented-row is-interactive font-semibold" aria-haspopup="dialog" @click="changing = true">
        <BrandShape shape="cookie9" tone="primary" :size="44"><Icon name="lock" size="md" aria-hidden="true" /></BrandShape>
        <span class="min-w-0 flex-1">{{ t('profile.changePassword') }}</span>
        <Icon name="edit" size="md" aria-hidden="true" />
      </button>
      <ProfileTotpCard />
      <ProfilePasskeyCard :enabled="passkeyEnabled" />
    </div>
    <BaseDialog :show="changing" :title="t('profile.changePassword')" width="narrow"
      :show-close-button="!saving" :close-on-escape="!saving" @close="!saving && (changing = false)">
      <ProfilePasswordForm @pending="saving = $event" @success="changing = false" />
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
import { profileCopy } from '@/i18n/profileTasks'

defineProps<{ passkeyEnabled: boolean }>()
const { t, locale } = useI18n()
const changing = ref(false)
const saving = ref(false)
</script>
