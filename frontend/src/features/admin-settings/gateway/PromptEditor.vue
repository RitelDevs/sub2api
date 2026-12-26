<script setup lang="ts">
import Select from '@/components/common/Select.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import type { SettingsForm } from '../settingsForm'
import { useI18n } from 'vue-i18n'
import { computed, useId, toRef } from 'vue'
import type { GatewayDraft } from './gatewayDraft'
import { type ClaudeOAuthSystemPromptBlock, type ClaudeOAuthSystemPromptPreset, createClaudeOAuthSystemPromptBlock,
  createDefaultClaudeOAuthSystemPromptBlocks, detectClaudeOAuthSystemPromptPreset, defaultClaudeCodeSystemPrompt, defaultClaudeCodeExpansionPrompt } from './promptBlocks'

const props = defineProps<{ form: SettingsForm; edit: GatewayDraft }>()
const form = props.form
const fieldLabelScope = useId()
const { t } = useI18n()
const claudeOAuthSystemPromptBlocks = toRef(props.edit, 'claudeOAuthSystemPromptBlocks')
const claudeOAuthSystemPromptPresetOptions = computed(() => [
  {
    value: "billing",
    label: t("admin.settings.gatewayForwarding.systemBlockPresetBilling"),
  },
  {
    value: "system",
    label: t("admin.settings.gatewayForwarding.systemBlockPresetIdentity"),
  },
  {
    value: "expansion",
    label: t("admin.settings.gatewayForwarding.systemBlockPresetExpansion"),
  },
  {
    value: "custom",
    label: t("admin.settings.gatewayForwarding.systemBlockPresetCustom"),
  },
]);

const claudeOAuthSystemPromptBlockTypeOptions = computed(() => [
  {
    value: "text",
    label: t("admin.settings.gatewayForwarding.systemBlockTypeText"),
  },
]);

const claudeOAuthSystemPromptCacheTTLOptions = computed(() => [
  { value: "5m", label: t("admin.settings.gatewayForwarding.cacheTTL5m") },
  { value: "1h", label: t("admin.settings.gatewayForwarding.cacheTTL1h") },
]);

function getClaudeOAuthPresetLabel(
  preset: ClaudeOAuthSystemPromptPreset,
): string {
  return (
    claudeOAuthSystemPromptPresetOptions.value.find(
      (option) => option.value === preset,
    )?.label || t("admin.settings.gatewayForwarding.systemBlockPresetCustom")
  );
}

function addClaudeOAuthSystemPromptBlock(): void {
  claudeOAuthSystemPromptBlocks.value.push(
    createClaudeOAuthSystemPromptBlock({
      expanded: true,
      preset: "custom",
      text: "",
    }),
  );
}

function toggleClaudeOAuthSystemPromptBlock(index: number): void {
  const block = claudeOAuthSystemPromptBlocks.value[index];
  if (!block) {
    return;
  }
  block.expanded = !block.expanded;
}

function removeClaudeOAuthSystemPromptBlock(index: number): void {
  claudeOAuthSystemPromptBlocks.value.splice(index, 1);
}

function moveClaudeOAuthSystemPromptBlock(
  index: number,
  direction: -1 | 1,
): void {
  const targetIndex = index + direction;
  if (
    targetIndex < 0 ||
    targetIndex >= claudeOAuthSystemPromptBlocks.value.length
  ) {
    return;
  }
  const blocks = claudeOAuthSystemPromptBlocks.value;
  const current = blocks[index];
  blocks[index] = blocks[targetIndex];
  blocks[targetIndex] = current;
}

function applyClaudeOAuthSystemPromptPreset(
  index: number,
  value: string | number | boolean | null,
): void {
  const block = claudeOAuthSystemPromptBlocks.value[index];
  if (!block) {
    return;
  }
  const preset = String(value || "custom") as ClaudeOAuthSystemPromptPreset;
  block.preset = preset;
  block.type = "text";
  if (preset === "billing") {
    block.text = "{billing_header}";
    block.cacheControlEnabled = false;
    block.cacheControlTTL = "5m";
  } else if (preset === "system") {
    block.text = defaultClaudeCodeSystemPrompt;
    block.cacheControlEnabled = false;
    block.cacheControlTTL = "5m";
  } else if (preset === "expansion") {
    block.text =
      form.claude_oauth_system_prompt.trim() ||
      defaultClaudeCodeExpansionPrompt;
    block.cacheControlEnabled = true;
    block.cacheControlTTL = "5m";
  }
}

function markClaudeOAuthSystemPromptBlockCustom(
  block: ClaudeOAuthSystemPromptBlock,
): void {
  block.preset = detectClaudeOAuthSystemPromptPreset(block.text);
}

function resetClaudeOAuthSystemPromptBlocks(): void {
  claudeOAuthSystemPromptBlocks.value = createDefaultClaudeOAuthSystemPromptBlocks(
    form.claude_oauth_system_prompt,
  );
}


</script>

<template>
  <!-- Claude OAuth System Prompt Injection -->
  <div class="flex items-center justify-between">
    <div>
      <label
        class="text-sm font-medium text-ink"
      >
        {{
          t(
            "admin.settings.gatewayForwarding.claudeOAuthSystemPromptInjection",
          )
        }}
      </label>
      <p class="mt-0.5 text-xs text-ink-muted">
        {{
          t(
            "admin.settings.gatewayForwarding.claudeOAuthSystemPromptInjectionHint",
          )
        }}
      </p>
    </div>
    <Toggle :aria-label="t( 'admin.settings.gatewayForwarding.claudeOAuthSystemPromptInjection', )"
      v-model="form.enable_claude_oauth_system_prompt_injection"
    />
  </div>

  <div>
    <label
      class="mb-2 block text-sm font-medium text-ink"
    >
      {{
        t(
          "admin.settings.gatewayForwarding.claudeOAuthSystemPromptBlocks",
        )
      }}
    </label>
    <div class="space-y-3">
      <div
        v-for="(block, index) in claudeOAuthSystemPromptBlocks"
        :key="block.id"
        class="open-section"
      >
        <div
          :class="[
            'flex flex-wrap items-center justify-between gap-3',
            block.expanded && 'mb-3',
          ]"
        >
          <div class="min-w-0">
            <div
              class="text-sm font-medium text-ink"
            >
              {{
                t(
                  "admin.settings.gatewayForwarding.systemBlockTitle",
                  { index: index + 1 },
                )
              }}
            </div>
            <div
              class="mt-0.5 text-xs text-ink-muted"
            >
              {{ getClaudeOAuthPresetLabel(block.preset) }}
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="btn btn-secondary btn-sm px-2"
              :title="
                block.expanded
                  ? t(
                      'admin.settings.gatewayForwarding.systemBlockHide',
                    )
                  : t(
                      'admin.settings.gatewayForwarding.systemBlockShow',
                    )
              "
              :aria-label="
                block.expanded
                  ? t(
                      'admin.settings.gatewayForwarding.systemBlockHide',
                    )
                  : t(
                      'admin.settings.gatewayForwarding.systemBlockShow',
                    )
              "
              @click="toggleClaudeOAuthSystemPromptBlock(index)"
            >
              <Icon
                :name="block.expanded ? 'eyeOff' : 'eye'"
                size="xs"
              />
            </button>
            <button :aria-label="t('consoleFields.moveUp')"
              type="button"
              class="btn btn-secondary btn-sm px-2"
              :disabled="index === 0"
              @click="moveClaudeOAuthSystemPromptBlock(index, -1)"
            >
              <Icon name="arrowUp" size="xs" />
            </button>
            <button :aria-label="t('consoleFields.moveDown')"
              type="button"
              class="btn btn-secondary btn-sm px-2"
              :disabled="
                index === claudeOAuthSystemPromptBlocks.length - 1
              "
              @click="moveClaudeOAuthSystemPromptBlock(index, 1)"
            >
              <Icon name="arrowDown" size="xs" />
            </button>
            <Toggle :aria-label="t('admin.settings.gatewayForwarding.systemBlockText') + ' ' + (index + 1)" v-model="block.enabled" />
            <button :aria-label="t('consoleFields.remove')"
              type="button"
              class="btn btn-secondary btn-sm px-2 text-red-600 hover:text-red-700 dark:text-red-400"
              @click="removeClaudeOAuthSystemPromptBlock(index)"
            >
              <Icon name="trash" size="xs" />
            </button>
          </div>
        </div>

        <div v-show="block.expanded">
          <div class="grid gap-3 md:grid-cols-2">
            <div>
              <label :id="'field-' + fieldLabelScope + '-100' + '-' + index"
                class="mb-1 block text-xs font-medium text-ink-muted"
              >
                {{
                  t(
                    "admin.settings.gatewayForwarding.systemBlockPreset",
                  )
                }}
              </label>
              <Select :aria-labelledby="'field-' + fieldLabelScope + '-100' + '-' + index" :aria-label="t( 'admin.settings.gatewayForwarding.systemBlockPreset', )"
                v-model="block.preset"
                :options="claudeOAuthSystemPromptPresetOptions"
                @change="
                  (value) =>
                    applyClaudeOAuthSystemPromptPreset(index, value)
                "
              />
            </div>
            <div>
              <label :id="'field-' + fieldLabelScope + '-101' + '-' + index"
                class="mb-1 block text-xs font-medium text-ink-muted"
              >
                {{
                  t(
                    "admin.settings.gatewayForwarding.systemBlockType",
                  )
                }}
              </label>
              <Select :aria-labelledby="'field-' + fieldLabelScope + '-101' + '-' + index" :aria-label="t( 'admin.settings.gatewayForwarding.systemBlockType', )"
                v-model="block.type"
                :options="claudeOAuthSystemPromptBlockTypeOptions"
              />
            </div>
          </div>

          <div class="mt-3">
            <label :id="'field-' + fieldLabelScope + '-102' + '-' + index"
              class="mb-1 block text-xs font-medium text-ink-muted"
            >
              {{ t("admin.settings.gatewayForwarding.systemBlockText") }}
            </label>
            <textarea :aria-labelledby="'field-' + fieldLabelScope + '-102' + '-' + index"
              v-model="block.text"
              rows="6"
              class="input w-full resize-y font-mono text-xs leading-5"
              @input="markClaudeOAuthSystemPromptBlockCustom(block)"
            />
          </div>

          <div
            class="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_160px]"
          >
            <div class="flex items-center justify-between gap-4">
              <div>
                <label
                  class="text-xs font-medium text-ink-muted"
                >
                  {{
                    t(
                      "admin.settings.gatewayForwarding.systemBlockCacheControl",
                    )
                  }}
                </label>
              </div>
              <Toggle :aria-label="t( 'admin.settings.gatewayForwarding.systemBlockCacheControl', )" v-model="block.cacheControlEnabled" />
            </div>
            <div v-if="block.cacheControlEnabled">
              <label class="block min-w-0">
                <span class="mb-1 block text-2xs text-ink-muted">{{ t( 'admin.settings.gatewayForwarding.systemBlockCacheControl', ) }}</span>
                <Select :aria-label="t( 'admin.settings.gatewayForwarding.systemBlockCacheControl', )"
                v-model="block.cacheControlTTL"
                :options="claudeOAuthSystemPromptCacheTTLOptions"
              />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="mt-3 flex flex-wrap gap-2">
      <button
        type="button"
        class="btn btn-secondary btn-sm"
        @click="addClaudeOAuthSystemPromptBlock"
      >
        <Icon name="plus" size="xs" />
        {{ t("admin.settings.gatewayForwarding.addSystemBlock") }}
      </button>
      <button
        type="button"
        class="btn btn-secondary btn-sm"
        @click="resetClaudeOAuthSystemPromptBlocks"
      >
        <Icon name="refresh" size="xs" />
        {{
          t("admin.settings.gatewayForwarding.resetSystemBlocks")
        }}
      </button>
    </div>
    <p class="mt-1.5 text-xs text-ink-muted">
      {{
        t(
          "admin.settings.gatewayForwarding.claudeOAuthSystemPromptBlocksHint",
        )
      }}
    </p>
  </div>
</template>
