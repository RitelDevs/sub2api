<script setup lang="ts">
import { computed, defineAsyncComponent, inject, ref, watch } from 'vue'
import { consoleAppearanceKey } from '@/design/console/appearance'
import { endpoint, type StudioKey } from './fixtures'
const PrismEffortSlider = defineAsyncComponent(() => import('@/design/console/prism/PrismEffortSlider.vue'))
const PrismModelPicker = defineAsyncComponent(() => import('@/design/console/prism/PrismModelPicker.vue'))
const props = defineProps<{ selected: StudioKey }>()
const emit = defineEmits<{ copied: [message: string] }>()
const language = ref<'curl' | 'python'>('curl')
const code = ref<HTMLTextAreaElement>()
const feedback = ref('')
const direction = inject(consoleAppearanceKey, undefined)
const exampleModels = ['gpt-6.2-sol', 'claude-sonnet-5-5', 'gemini-4-argon', 'deepseek-v4.1-flash', 'gpt-6.2-astra', 'gpt-6-luna']
const model = ref(exampleModels[0])
const effortLevels = ['low', 'medium', 'high']
const efforts = ref<Record<string, string>>({})
const effort = computed({
  get: () => efforts.value[model.value] || '',
  set: (value: string) => { efforts.value[model.value] = value },
})
const snippet = computed(() => {
  const exampleKey = `DEMO-ONLY-${props.selected.id}`
  const prism = direction?.value === 'prism'
  const reasoning = prism && model.value.startsWith('gpt-') && effort.value ? { effort: effort.value } : undefined
  if (language.value === 'python') {
    const request = prism
      ? `result = client.responses.create(\n    model="${model.value}", input="Hello"${reasoning ? `,\n    reasoning={"effort": "${reasoning.effort}"}` : ''}\n)\nprint(result.output_text)`
      : 'print(client.models.list())'
    return `from openai import OpenAI\n\nclient = OpenAI(\n    base_url="${endpoint}",\n    api_key="${exampleKey}",\n)\n${request}`
  }
  const headers = `  -H "Authorization: Bearer ${exampleKey}"`
  if (!prism) return [`curl ${endpoint}/models`, headers].join(' \\\n')
  return [`curl ${endpoint}/responses`, headers, '  -H "Content-Type: application/json"', `  -d '${JSON.stringify({ model: model.value, input: 'Hello', reasoning })}'`].join(' \\\n')
})
watch([language, model, effort, () => props.selected.id, () => direction?.value], () => { feedback.value = '' })
async function copy() {
  try {
    await navigator.clipboard.writeText(snippet.value)
    feedback.value = '已复制示例命令'
  } catch {
    code.value?.focus()
    code.value?.select()
    try {
      feedback.value = document.execCommand('copy')
        ? '已复制示例命令'
        : '已选中命令，可使用系统复制操作。'
    } catch {
      feedback.value = '已选中命令，可使用系统复制操作。'
    }
  }
  emit('copied', feedback.value)
}
</script>
<template>
  <div class="studio-connection-example">
    <div class="studio-endpoint">
      <span>API 端点</span><code>{{ endpoint }}</code>
    </div>
    <PrismModelPicker v-if="direction === 'prism'" v-model="model" :options="exampleModels" label="请求模型" />
    <PrismEffortSlider v-if="direction === 'prism' && model.startsWith('gpt-')" v-model="effort" :options="effortLevels" label="推理强度" />
    <div class="studio-code">
      <header>
        <div role="group" aria-label="客户端">
          <button
            type="button"
            :aria-pressed="language === 'curl'"
            @click="language = 'curl'"
          >
            cURL</button
          ><button
            type="button"
            :aria-pressed="language === 'python'"
            @click="language = 'python'"
          >
            Python
          </button>
        </div>
        <button class="studio-copy" type="button" @click="copy">
          复制示例命令
        </button>
      </header>
      <textarea
        :rows="snippet.split('\n').length + 1"
        :value="snippet"
        ref="code"
        readonly
        spellcheck="false"
        aria-label="本地示例命令"
      ></textarea>
    </div>
    <p role="status" class="studio-feedback">{{ feedback }}</p>
  </div>
</template>
