import { reactive } from 'vue'
import type { OpenAIFastPolicyRule, SystemSettings } from '@/api/admin/settings'
import { parseFingerprintSignalsToRows, serializeFingerprintRowsToJSON, defaultFingerprintSignalRows } from './codexFingerprintSignals'
import { parseClaudeOAuthSystemPromptBlocks, serializeClaudeOAuthSystemPromptBlocksToJSON } from './promptBlocks'
import type { SettingsForm } from '../settingsForm'

// ── codex_cli_only 黑/白名单结构化编辑（行 ↔ JSON）──
interface CodexClientRow {
  originator: string;
  uaContains: string; // 逗号分隔，序列化时拆成 ua_contains 数组
  skipEngineFingerprint?: boolean; // 仅白名单：命中即跳过引擎指纹门
}
function parseCodexEntriesToRows(raw: string): CodexClientRow[] {
  if (!raw || !raw.trim()) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.map((e) => ({
      originator: typeof e?.originator === "string" ? e.originator : "",
      uaContains: Array.isArray(e?.ua_contains)
        ? e.ua_contains
            .filter((x: unknown) => typeof x === "string")
            .join(", ")
        : "",
      skipEngineFingerprint: e?.skip_engine_fingerprint === true,
    }));
  } catch {
    return [];
  }
}

function serializeCodexRowsToJSON(rows: CodexClientRow[]): string {
  const entries = rows
    .map((r) => {
      const entry: {
        originator: string;
        ua_contains: string[];
        skip_engine_fingerprint?: boolean;
      } = {
        originator: r.originator.trim(),
        ua_contains: r.uaContains
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s.length > 0),
      };
      if (r.skipEngineFingerprint) entry.skip_engine_fingerprint = true;
      return entry;
    })
    .filter((e) => e.originator !== "" || e.ua_contains.length > 0);
  return entries.length > 0 ? JSON.stringify(entries) : "";
}


// These editors use structured rows while the API persists text. A discard must reset both.
export function useGatewayDraft() {
  const edit = reactive({
    balanceMergeUserIDsText: '',
    codexBlacklistRows: [] as CodexClientRow[],
    codexWhitelistRows: [] as CodexClientRow[],
    codexFingerprintRows: defaultFingerprintSignalRows(),
    claudeOAuthSystemPromptBlocks: parseClaudeOAuthSystemPromptBlocks('', ''),
    fastPolicy: { rules: [] as OpenAIFastPolicyRule[] },
    fastPolicyLoaded: false,
  })

  function reset(form: SettingsForm, raw: Record<string, unknown>) {
    edit.balanceMergeUserIDsText = String(raw.__balanceMergeUserIDsText ?? (form.balance_merge_settlement_user_ids ?? []).join(', '))
    edit.codexBlacklistRows = parseCodexEntriesToRows(form.codex_cli_only_blacklist)
    edit.codexWhitelistRows = parseCodexEntriesToRows(form.codex_cli_only_whitelist)
    edit.codexFingerprintRows = form.codex_cli_only_engine_fingerprint_signals
      ? parseFingerprintSignalsToRows(form.codex_cli_only_engine_fingerprint_signals) : defaultFingerprintSignalRows()
    edit.claudeOAuthSystemPromptBlocks = parseClaudeOAuthSystemPromptBlocks(form.claude_oauth_system_prompt_blocks, form.claude_oauth_system_prompt)
    const policy = raw.openai_fast_policy_settings as SystemSettings['openai_fast_policy_settings']
    edit.fastPolicyLoaded = Array.isArray(policy?.rules)
    edit.fastPolicy.rules = (edit.fastPolicyLoaded ? policy!.rules : []).map(rule => ({
      ...rule, user_ids: [...(rule.user_ids ?? [])], model_whitelist: [...(rule.model_whitelist ?? [])],
    }))
  }
  function snapshot() {
    return {
      __balanceMergeUserIDsText: edit.balanceMergeUserIDsText,
      codex_cli_only_blacklist: serializeCodexRowsToJSON(edit.codexBlacklistRows),
      codex_cli_only_whitelist: serializeCodexRowsToJSON(edit.codexWhitelistRows),
      codex_cli_only_engine_fingerprint_signals: serializeFingerprintRowsToJSON(edit.codexFingerprintRows),
      claude_oauth_system_prompt_blocks: serializeClaudeOAuthSystemPromptBlocksToJSON(edit.claudeOAuthSystemPromptBlocks),
      openai_fast_policy_settings: edit.fastPolicyLoaded ? edit.fastPolicy : undefined,
    }
  }
  return { edit, reset, snapshot }
}
export type GatewayDraft = ReturnType<typeof useGatewayDraft>['edit']
