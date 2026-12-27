<template>
  <div class="min-w-0">
    <span class="block truncate font-medium" :title="[person.member_id, person.user_id && `ID: ${person.user_id}`].filter(Boolean).join(' · ')">{{ person.nickname || person.member_id }}</span>
    <span class="cell-note whitespace-nowrap" :title="person.email" :class="{ 'text-[var(--ritel-danger)]': unavailable }">
      {{ unavailable || t(person.bound ? 'qqbot.recordBound' : 'qqbot.recordUnbound') }}<template v-if="person.user_id"> · {{ person.email || t('qqbot.websiteAccount') }}</template>
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { QQActivityParticipant } from '@/api/qqbot'
const props = defineProps<{ person: QQActivityParticipant }>()
const { t } = useI18n()
const unavailable = computed(() => props.person.user_deleted ? t('qqbot.accountDeleted')
  : props.person.user_id && props.person.user_status !== 'active' ? t('qqbot.recordAccountUnavailable') : '')
</script>
