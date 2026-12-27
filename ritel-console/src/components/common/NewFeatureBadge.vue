<template>
  <button
    v-if="visible"
    type="button"
    data-testid="new-feature-badge"
    :aria-label="t('common.dismissNewFeature')"
    :title="`${t('common.newFeature')} · ${t('common.dismissNewFeature')}`"
    class="new-feature"
    @click.stop.prevent="dismiss"
  >
    <span class="sr-only">{{ t('common.newFeature') }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNoticeOwner } from './table/noticeScope'
import { useNewFeatureNoticeStore } from '@/stores/newFeatureNotices'

const props = defineProps<{
  noticeId: string
  userId: number | null | undefined
}>()

const { t } = useI18n()
const notices = useNewFeatureNoticeStore()
const isFirst = useNoticeOwner(() => props.noticeId)
watch(() => props.userId, (userId) => notices.loadUser(userId), { immediate: true })
const visible = computed(() => props.userId != null
  && isFirst.value
  && !notices.isDismissed(props.userId, props.noticeId))

function dismiss(): void {
  notices.dismiss(props.userId, props.noticeId)
}
</script>

<style scoped>
/* 橙点就是「新」，和标志里 i 的那一点一样。点一下收起。点击区 24px，圆点 9px。 */
.new-feature { position: relative; display: inline-grid; flex: none; width: 24px; height: 24px; margin-inline: -4px; place-items: center; border-radius: 12px; vertical-align: middle; }
.new-feature::before { content: ''; width: 9px; height: 9px; border-radius: 50%; background: var(--ritel-dot); transition: transform var(--ritel-move-fast); }
.new-feature:hover::before { transform: scale(1.35); }
.new-feature:active::before { transform: scale(.8); }
</style>
