<template>
  <div class="flex flex-wrap items-center gap-2">
    <slot name="before" />
    <RefreshButton :spinning="loading" :disabled="loading" @click="$emit('refresh')" />
    <slot name="after" />
    <slot name="beforeCreate" />
    <button type="button" class="btn btn-primary" @click="$emit('create')"><Icon name="plus" size="md" />{{ t('admin.accounts.createAccount') }}</button>
    <slot name="afterCreate" />
  </div>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

defineProps(['loading'])
defineEmits(['refresh', 'create'])

const { t } = useI18n()
</script>
