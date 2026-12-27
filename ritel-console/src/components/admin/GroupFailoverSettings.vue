<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import SettingsSection from '@/features/admin-settings/SettingsSection.vue'

const enabled = defineModel<boolean>({ required: true })
defineProps<{ multiGroupEnabled: boolean; userId?: number | null }>()
const { locale } = useI18n()
const copy = computed(() => locale.value === 'zh-Hant-HK' ? {
  title: '跨分組故障轉移（實驗性）', label: '啟用跨分組故障轉移',
  hint: '預設關閉。僅限獨立的純文字 HTTP POST /v1/responses 請求。先執行原有組內重試和帳戶輪換，耗盡候選或重試次數、最終失敗且尚未輸出時，才嘗試下一組，最多使用三個分組。',
  warning: '已送出的請求可能重複執行並產生額外上游費用。按最終分組的價格計費，價格可能不同。',
  inactive: '請先啟用 API Key 多分組功能。此選項會保留，但暫不生效。',
  details: '重試範圍與工作階段',
  rules: [
    '只會使用目前密鑰已綁定且仍獲授權的分組，並重新檢查權限和計費資格。送出回應標頭、SSE 或心跳後不再跨組。回應標頭逾時的附加計費規則維持不變。',
    '有效的明確工作階段 ID 會優先沿用上次成功的分組和帳戶。每次成功續期一小時，原組恢復後不會主動切回。按密鑰、模型、介面、服務等級及工作階段隔離，與品質路由開關無關。沒有 ID 時不推測綁定，亦不保證命中上游快取。',
    '驗證、安全或額度遭拒、取消、已有部分用量或資金不確定時會停止。嚴格工作階段分組保留原規則。WebSocket、接續對話、工具、媒體、壓縮、Copilot SDK、區域計費及不透明外掛不參與。儲存後約五秒內生效。',
  ],
} : locale.value.startsWith('zh') ? {
  title: '跨分组故障转移（实验性）', label: '启用跨分组故障转移',
  hint: '默认关闭。仅限独立的纯文本 HTTP POST /v1/responses 请求。先执行原有组内重试和账号轮换，耗尽候选或重试次数、最终失败且尚未输出时，才尝试下一组，最多使用三个分组。',
  warning: '已发送的请求可能重复执行并产生额外上游费用。按最终分组的价格计费，价格可能不同。',
  inactive: '请先开启 API Key 多分组功能。此选项会保留，但暂不生效。',
  details: '重试范围与会话',
  rules: [
    '仅使用当前密钥已绑定且仍获授权的分组，重新检查权限和计费资格。已有响应头、SSE 或心跳输出后不再跨组。响应头超时附加计费规则保留。',
    '有有效显式会话 ID 时，优先复用上次成功的分组和账号，每次成功续期一小时，原组恢复不主动切回。按密钥、模型、接口、服务档位和会话隔离，与质量路由开关无关。没有 ID 时不推测绑定，也不保证上游缓存命中。',
    '鉴权、安全或额度拒绝、取消、部分用量或资金不确定时停止。严格会话组保留原规则。WebSocket、会话续接、工具、媒体、压缩、Copilot SDK、区域计费及不透明插件不参与。保存后约五秒内生效。',
  ],
} : {
  title: 'Cross-group failover (experimental)', label: 'Enable cross-group failover',
  hint: 'Off by default. Eligible standalone text-only HTTP POST /v1/responses requests keep existing same-account retries and in-group account switching first. After candidates or retries run out, an eligible failure before client output may trigger a retry in another group. At most three distinct groups are attempted.',
  warning: 'Replaying a dispatched request can cause duplicate processing and additional upstream charges. The final group determines billing and may have a different price.',
  inactive: 'Enable API key multi-group binding first. This preference is retained but inactive.',
  details: 'Retry limits and session affinity',
  rules: [
    'Only groups bound to the current key and still authorized are eligible. Permissions and billing eligibility are checked again. No cross-group retry after client headers, SSE or keepalives. Existing header-timeout retry surcharges still apply.',
    'An explicit session ID gives preference to the last successful group and account for one hour. Success renews the preference. Recovery of the original group does not trigger a switch back. Affinity is scoped by key, model, endpoint, service tier and session, independently of quality routing. No binding is inferred without an ID. Even with an ID, upstream cache hits are not guaranteed.',
    'Auth, safety or quota rejection, cancellation, partial usage and uncertain funding stop retries. Strict-session groups keep their existing rules. WebSockets, continuations, tools, media, compaction, Copilot SDK, regional metering and opaque plugins are excluded. Saved changes take up to about five seconds.',
  ],
})
</script>

<template>
  <SettingsSection anchor="settings-section-api-key-group-failover" data-testid="group-failover-settings" :title="copy.title">
    <template #badge><NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.groupFailover" :user-id="userId" /></template>
    <SwitchField id="group-failover" v-model="enabled" :disabled="!multiGroupEnabled"
      :label="copy.label" :hint="copy.hint" :warning="copy.warning" />
    <p v-if="!multiGroupEnabled" role="status" class="text-sm text-[var(--ritel-orange-deep)]">{{ copy.inactive }}</p>
    <details class="text-sm">
      <summary class="font-medium">{{ copy.details }}</summary>
      <ul class="mt-2 list-disc space-y-2 pl-5 text-ink-muted">
        <li v-for="rule in copy.rules" :key="rule">{{ rule }}</li>
      </ul>
    </details>
  </SettingsSection>
</template>
