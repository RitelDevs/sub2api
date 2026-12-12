<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import claudeIcon from '@/assets/ccs-apps/claude.svg?raw'
import openaiIcon from '@/assets/ccs-apps/openai.svg?raw'
import { buildCodexImportConfig } from '@/utils/codexImportConfig'
import { endpoint } from '../fixtures'
import type { Variant } from './book'

defineProps<{ variant: Variant }>()
const emit = defineEmits<{ finish: [client: string]; cancel: [] }>()
const id = useId()
const apiKey = 'DEMO-ONLY'
const model = 'gpt-6.2-sol'
const codex = buildCodexImportConfig({ apiKey, endpoint, model })
const clients = [
  {
    name: 'Codex',
    description: '终端与编辑器',
    icon: 'terminal',
    hint: '模型与服务地址保存在 config.toml，密钥单独放在 auth.json。',
    files: [
      { title: 'config.toml', text: codex.config.trimEnd() },
      { title: 'auth.json', text: JSON.stringify(codex.auth, null, 2) },
    ],
  },
  {
    name: 'Claude Code',
    description: '终端编程',
    mark: claudeIcon,
    hint: '在 Claude Code 的用户设置中配置服务地址、密钥和模型。',
    files: [
      {
        title: 'settings.json',
        text: JSON.stringify(
          {
            env: {
              ANTHROPIC_BASE_URL: new URL(endpoint).origin,
              ANTHROPIC_AUTH_TOKEN: apiKey,
              ANTHROPIC_MODEL: 'claude-sonnet-5-5',
            },
          },
          null,
          2,
        ),
      },
    ],
  },
  {
    name: 'ChatGPT App',
    description: '通过 CC Switch',
    mark: openaiIcon,
    hint: '在 CC Switch 中选择供应商，核对服务地址和模型后重新打开应用。',
    files: [
      {
        title: '供应商信息',
        text: `名称     Ritel.SI\n服务地址 ${endpoint}\n模型     ${model}\n密钥     ${apiKey}`,
      },
    ],
  },
  {
    name: 'HTTP',
    description: '直接调用 API',
    icon: 'link',
    hint: '通过 Responses 接口发送一条文本消息。',
    files: [
      {
        title: 'cURL',
        text: [
          `curl ${endpoint}/responses`,
          `  -H "Authorization: Bearer ${apiKey}"`,
          '  -H "Content-Type: application/json"',
          `  -d '${JSON.stringify({ model, input: 'Hello' })}'`,
        ].join(' \\\n'),
      },
    ],
  },
] as const

const selected = ref(0)
const fileIndex = ref(0)
const client = computed(() => clients[selected.value])
const config = computed(() => client.value.files[fileIndex.value])
const lines = computed(() =>
  config.value.text.split('\n').map((line) => (line ? line.split(/("[^"]*")/g) : [])),
)
const editor = ref<HTMLElement>()
const copyState = ref<'idle' | 'copied' | 'selected'>('idle')
const pointer = ref(false)
const direction = ref(0)
let copyOperation = 0

function choose(clientIndex: number, tab = 0) {
  direction.value = pointer.value ? Math.sign(clientIndex - selected.value || tab - fileIndex.value) : 0
  copyOperation++
  selected.value = clientIndex
  fileIndex.value = tab
  copyState.value = 'idle'
}

async function copyConfig() {
  const operation = ++copyOperation
  const file = config.value
  if (window.top === window && window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(file.text)
      if (operation === copyOperation) copyState.value = 'copied'
      return
    } catch {
      if (operation !== copyOperation) return
    }
  }
  const selection = window.getSelection()
  if (!editor.value || !selection) return
  const range = document.createRange()
  range.selectNodeContents(editor.value)
  selection.removeAllRanges()
  selection.addRange(range)
  copyState.value = 'selected'
  try {
    if (document.execCommand('copy')) {
      copyState.value = 'copied'
      selection.removeAllRanges()
    }
  } catch {
    copyState.value = 'selected'
  }
}
</script>

<template>
  <section
    class="access-flow"
    :data-layout="variant"
    :aria-labelledby="`${id}-title`"
    :data-pointer="pointer"
    @pointerdown.capture="pointer = true"
    @keydown.capture="pointer = false"
  >
    <button class="access-back" type="button" @click="emit('cancel')">
      <Icon name="arrowLeft" aria-hidden="true" />返回总览
    </button>
    <div class="access-grid">
      <div class="access-choice">
        <h1 :id="`${id}-title`">你想在哪里<br />使用 AI？</h1>
        <p>选择客户端，查看对应的示例配置。</p>
        <div
          class="access-options"
          role="radiogroup"
          aria-label="选择客户端"
          :style="{ '--selected': selected, '--row': Math.floor(selected / 2), '--column': selected % 2 }"
        >
          <div class="access-indicator" aria-hidden="true" />
          <label v-for="(item, index) in clients" :key="item.name" :class="{ active: index === selected }">
            <input
              type="radio"
              :name="id"
              :checked="index === selected"
              :aria-label="item.name"
              @change="choose(index)"
            />
            <i v-if="'mark' in item" class="client-mark" aria-hidden="true" v-html="item.mark" />
            <Icon v-else :name="item.icon" class="client-mark" aria-hidden="true" />
            <strong>{{ item.name }}</strong>
            <span>{{ item.description }}</span>
            <Icon name="checkCircle" class="client-check" aria-hidden="true" />
          </label>
        </div>
      </div>
      <div class="access-preview">
        <div class="access-editor" :style="{ '--file-direction': direction }">
          <header>
            <div v-if="client.files.length > 1" class="file-switch" role="group" aria-label="示例配置文件">
              <button
                v-for="(file, index) in client.files"
                :key="file.title"
                type="button"
                :aria-pressed="index === fileIndex"
                @click="choose(selected, index)"
              >
                {{ file.title }}
              </button>
            </div>
            <span v-else class="file-name">{{ config.title }}</span>
            <button
              type="button"
              class="access-copy"
              :data-copy="copyState"
              aria-label="复制示例配置"
              @click="copyConfig"
            >
              <i class="copy-mark" aria-hidden="true"><Icon name="copy" /><Icon name="check" /></i>
              <span>{{ copyState === 'copied' ? '已复制' : '复制' }}</span>
            </button>
          </header>
          <code
            :key="config.title"
            ref="editor"
            :class="{ 'config-swap': direction }"
            tabindex="0"
            :aria-label="`${client.name} 示例配置`"
          >
            <span v-for="(line, index) in lines" :key="index" class="config-line" :data-line="index + 1">
              <span v-for="(token, part) in line" :key="part" :class="{ quoted: part % 2 === 1 }">{{
                token
              }}</span>
              <br v-if="!line.length" />
            </span>
          </code>
          <p class="access-explain" aria-live="polite">
            <template v-if="copyState === 'selected'">已选中示例配置，请使用系统复制功能。</template>
            <template v-else-if="copyState === 'copied'">已复制 {{ config.title }} 的示例内容。</template>
            <template v-else>{{ client.hint }}</template>
          </p>
        </div>
        <div class="access-actions">
          <span>本地模拟，不会产生费用。</span>
          <button type="button" class="access-finish" @click="emit('finish', client.name)">
            模拟请求，查看回执<Icon name="arrowRight" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.access-flow {
  --access-highlight: color-mix(in srgb, var(--accent) 64%, var(--ink));
  --access-tint: var(--accent-ink, var(--access-highlight));
  --access-ease: var(--ag-ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  width: min(100%, 1080px);
  margin-inline: auto;
  padding: clamp(20px, 5vh, 58px) 0 50px;
  color: var(--ink);
  font: 400 14px/1.6 var(--sans);
}
.access-flow :is(h1, p) {
  margin: 0;
}
.access-flow svg {
  width: 17px;
  height: 17px;
  flex: none;
}
.access-flow button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 0;
  background: transparent;
  border: 0;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.access-flow :is(code, button):focus-visible,
.access-options label:has(:focus-visible) {
  outline: 2px solid var(--access-highlight);
  outline-offset: 2px;
}
.access-flow .access-back {
  color: var(--muted);
  min-height: 40px;
  font-size: 13px;
}
.access-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.83fr) minmax(0, 1fr);
  align-items: end;
  gap: clamp(36px, 7.5vw, 104px);
  margin-top: clamp(22px, 6vh, 70px);
}
.access-choice h1 {
  font: 400 64px/1.14 var(--serif);
  text-wrap: balance;
  letter-spacing: 0;
}
.access-choice > p {
  margin: 16px 0 28px;
  color: var(--muted);
}
.access-options {
  position: relative;
  display: grid;
  grid-auto-rows: 1fr;
  isolation: isolate;
  border-top: 1px solid var(--line);
}
.access-indicator {
  position: absolute;
  inset: 0 auto auto 0;
  z-index: -1;
  pointer-events: none;
  height: 25%;
  width: 100%;
  background: linear-gradient(
    108deg,
    color-mix(in srgb, var(--access-tint) 14%, transparent),
    color-mix(in srgb, var(--access-tint) 4%, transparent)
  );
  transform: translateY(calc(var(--selected) * 100%));
}
.access-options label {
  position: relative;
  display: grid;
  grid-template-columns: 24px auto 1fr 20px;
  align-items: center;
  gap: 14px;
  padding: 14px 12px;
  min-height: 65px;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
}
.access-options input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}
.access-options .client-mark {
  width: 23px;
  height: 23px;
}
.client-mark :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
}
.access-options strong {
  font-size: 17px;
  font-weight: 550;
}
.access-options span {
  text-align: end;
  font-size: 12px;
  color: var(--muted);
}
.access-options .active .client-mark,
.access-options .client-check {
  color: var(--access-tint);
}
.access-options .client-check {
  width: 20px;
  height: 20px;
  opacity: 0;
  transform: translateY(2px) scale(0.95);
}
.access-options .active .client-check {
  opacity: 1;
  transform: none;
}
.access-preview {
  min-width: 0;
}
.access-editor {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 14px;
}
.access-editor header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 20px;
  border-bottom: 1px solid var(--line);
  color: var(--muted);
  font: 500 13px/1.35 var(--mono);
}
.access-editor .access-copy {
  min-width: 61px;
  min-height: 44px;
  font: 500 12px/1.4 var(--sans);
}
.access-copy[data-copy='copied'] {
  color: var(--access-tint);
}
.copy-mark {
  display: grid;
}
.copy-mark svg {
  grid-area: 1/1;
}
.access-copy[data-copy='copied'] .copy-mark svg:first-child,
.access-copy:not([data-copy='copied']) .copy-mark svg:last-child {
  opacity: 0;
  transform: translateY(2px) scale(0.94);
}
.access-editor .access-copy svg {
  width: 16px;
  height: 16px;
}
.file-switch {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 22px;
  position: relative;
}
.file-switch button,
.file-name {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-height: 52px;
}
.file-switch button[aria-pressed='true'],
.file-name {
  color: var(--ink);
}
.file-switch::after {
  content: '';
  position: absolute;
  inset: auto 0 -1px;
  width: calc(50% - 11px);
  height: 2px;
  background: var(--access-tint);
}
.file-switch:has(button:last-child[aria-pressed='true'])::after {
  transform: translateX(calc(100% + 22px));
}
.access-editor code {
  display: block;
  padding: 22px 22px 22px 58px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  min-height: 263px;
  font: 400 13px/1.85 var(--mono);
  color: var(--ink);
}
.access-editor code:focus-visible {
  outline-offset: -3px;
}
.config-line {
  position: relative;
  display: block;
  min-height: 1lh;
}
.config-line::before {
  content: attr(data-line);
  position: absolute;
  right: calc(100% + 18px);
  color: var(--muted);
  user-select: none;
  font-size: 11px;
  line-height: inherit;
}
.config-line .quoted {
  color: var(--access-highlight);
}
.access-flow[data-layout='ledger'] .access-editor {
  border-radius: 5px;
}
.access-explain {
  border-top: 1px solid var(--line);
  padding: 15px 20px;
  color: var(--muted);
  font-size: 13px;
  overflow-wrap: anywhere;
  min-height: calc(2lh + 31px);
}
.access-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 22px;
}
.access-actions span {
  font-size: 12px;
  color: var(--muted);
}
.access-flow .access-finish {
  gap: 16px;
  min-height: 46px;
  padding: 0 19px;
  border-radius: 9px;
  color: var(--on-accent);
  background: var(--accent);
  font-size: 14px;
  font-weight: 600;
}
@keyframes reveal-config {
  from {
    opacity: 0.55;
    transform: translate3d(0, calc(6px * var(--file-direction)), 0);
  }
}
@media (prefers-reduced-motion: no-preference) {
  .access-flow[data-pointer='true'] .access-indicator {
    transition: transform 230ms var(--access-ease);
  }
  .access-flow[data-pointer='true'] :is(.copy-mark svg, .client-check) {
    transition:
      transform 170ms var(--access-ease),
      opacity 130ms var(--access-ease);
  }
  .access-flow[data-pointer='true'] .file-switch::after,
  .access-flow[data-pointer='true'] :is(.access-finish, .access-finish svg) {
    transition: transform 160ms var(--access-ease);
  }
  .access-flow[data-pointer='true'] .access-finish:active {
    transform: scale(0.98);
  }
  .access-editor .config-swap {
    animation: reveal-config 180ms var(--access-ease);
  }
}
@media (hover: hover) {
  .access-back:hover,
  .access-copy:hover,
  .file-switch button:hover {
    color: var(--ink);
  }
  .access-options label:hover:not(.active) {
    background: color-mix(in srgb, var(--ink) 4%, transparent);
  }
  .access-flow[data-pointer='true'] .access-finish:hover svg {
    transform: translateX(3px);
  }
}
@media (max-width: 1150px) {
  .access-choice h1 {
    font-size: 50px;
  }
}
@media (max-width: 900px) {
  .access-choice h1 {
    font-size: 42px;
  }
  .access-grid {
    gap: 30px;
  }
  .access-options label {
    gap: 9px;
  }
  .access-options strong {
    font-size: 15px;
  }
  .access-editor code {
    padding: 16px 12px 16px 36px;
    font-size: 12px;
  }
  .config-line::before {
    right: calc(100% + 10px);
  }
  .access-editor header {
    padding-inline: 12px;
  }
  .access-actions {
    gap: 8px;
  }
}
@media (max-width: 760px) {
  .access-flow {
    width: min(100%, 540px);
    padding-top: 6px;
  }
  .access-grid {
    grid-template-columns: minmax(0, 1fr);
    margin-top: 12px;
    gap: 20px;
  }
  .access-choice h1 {
    font-size: 36px;
  }
  .access-choice br {
    display: none;
  }
  .access-choice > p {
    margin: 8px 0 17px;
    font-size: 13px;
  }
  .access-options {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }
  .access-indicator {
    width: 50%;
    height: 50%;
    transform: translate(calc(var(--column) * 100%), calc(var(--row) * 100%));
  }
  .access-options label {
    grid-template-columns: 20px minmax(0, 1fr) 16px;
    column-gap: 7px;
    row-gap: 1px;
    padding: 10px 5px;
    min-height: 59px;
  }
  .access-options .client-mark {
    width: 19px;
    height: 19px;
  }
  .access-options .client-check {
    grid-area: 1 / 3;
    width: 16px;
    height: 16px;
  }
  .access-options strong {
    font-size: 14px;
  }
  .access-options span {
    grid-column: 2 / -1;
    text-align: start;
    font-size: 11px;
  }
  .access-editor code {
    min-height: calc(10lh + 20px);
    line-height: 1.65;
  }
  .access-explain {
    padding: 10px 13px;
    font-size: 12px;
    min-height: calc(2lh + 21px);
  }
  .access-actions {
    margin-top: 12px;
  }
  .access-finish {
    flex-grow: 1;
  }
  .file-switch {
    gap: 14px;
  }
  .file-switch::after {
    width: calc(50% - 7px);
  }
  .file-switch:has(button:last-child[aria-pressed='true'])::after {
    transform: translateX(calc(100% + 14px));
  }
  .file-switch button,
  .file-name {
    min-height: 44px;
  }
}
@media (max-width: 420px) {
  .access-choice h1 {
    font-size: 27px;
  }
  .access-grid {
    margin-top: 5px;
    gap: 14px;
  }
  .access-editor code {
    padding-block: 10px;
  }
  .access-choice > p {
    margin: 6px 0 12px;
  }
  .access-actions {
    flex-direction: column-reverse;
    gap: 6px;
  }
  .access-flow .access-finish {
    width: 100%;
  }
  .access-editor header {
    font-size: 12px;
  }
  .access-editor .access-copy {
    min-width: 44px;
    margin-right: -7px;
  }
  .access-editor .access-copy span {
    display: none;
  }
  .access-options strong {
    font-size: 13px;
  }
  .access-options label {
    column-gap: 4px;
  }
}
[data-motion='false'] .access-flow *,
[data-motion='false'] .file-switch::after {
  transition: none !important;
  animation: none !important;
}
[data-motion='false'] .access-flow .access-finish,
[data-motion='false'] .access-flow .access-finish svg {
  transform: none !important;
}
@media (prefers-reduced-motion: reduce) {
  .access-flow .access-finish,
  .access-flow .access-finish svg {
    transform: none !important;
  }
}
</style>
