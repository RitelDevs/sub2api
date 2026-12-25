<template>
  <section class="account-form-section" :data-form-section="name">
    <AppHeading as="h3" variant="subsection">{{ t(`admin.accounts.formSections.${name}`) }}</AppHeading>
    <div class="form-rows"><slot /></div>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'

defineProps<{ name: 'basic' | 'connection' | 'models' | 'scheduling' | 'billing' | 'protocol' }>()
const { t } = useI18n()
</script>
