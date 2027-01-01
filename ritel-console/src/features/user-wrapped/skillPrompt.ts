export type WrappedPosterStyle = 'm3e' | 'editorial'
export type WrappedChartScale = 'pow' | 'lin'

export const WRAPPED_SKILL_BASE_URL = 'https://ritel.si/skills/agent-usage-wrapped'
export const WRAPPED_SKILL_DOC_URL = `${WRAPPED_SKILL_BASE_URL}/SKILL.md`
export const WRAPPED_MIN_YEAR = 2024

export function resolveDefaultWrappedYear(now: Date = new Date()): number {
  const year = now.getFullYear()
  return now.getMonth() === 0 && year > WRAPPED_MIN_YEAR ? year - 1 : year
}

export function buildWrappedYearOptions(now: Date = new Date()): number[] {
  const maxYear = Math.max(WRAPPED_MIN_YEAR, now.getFullYear())
  const years: number[] = []
  for (let y = maxYear; y >= WRAPPED_MIN_YEAR; y -= 1) years.push(y)
  return years
}

export function detectBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export function isCjkLocale(locale: string): boolean {
  return locale.toLowerCase().startsWith('zh')
}

export interface FormattedWrappedTokens {
  main: string
  unit: string
  compact: string
  raw: string
}

export function formatWrappedTokens(tokens: number, locale: string): FormattedWrappedTokens {
  const safe = Number.isFinite(tokens) && tokens > 0 ? tokens : 0
  const raw = safe >= 1e9 ? `${(safe / 1e9).toFixed(2)}B Tokens` : `${(safe / 1e6).toFixed(1)}M Tokens`
  if (!isCjkLocale(locale)) {
    if (safe >= 1e9) {
      const main = (safe / 1e9).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      return { main, unit: 'B', compact: `${main}B`, raw }
    }
    if (safe >= 1e6) {
      const main = (safe / 1e6).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
      return { main, unit: 'M', compact: `${main}M`, raw }
    }
    const main = Math.round(safe).toLocaleString('en-US')
    return { main, unit: '', compact: main, raw }
  }
  const yi = locale.toLowerCase().includes('hant') ? '億' : '亿'
  const wan = locale.toLowerCase().includes('hant') ? '萬' : '万'
  if (safe >= 5e8) {
    const v = safe / 1e8
    const main = v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    const compact = v >= 100 ? `${Math.round(v).toLocaleString('en-US')}${yi}` : `${v.toFixed(1)}${yi}`
    return { main, unit: yi, compact, raw }
  }
  const v = safe / 1e4
  const main = v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const compact = v >= 100 ? `${Math.round(v).toLocaleString('en-US')}${wan}` : `${v.toFixed(1)}${wan}`
  return { main, unit: wan, compact, raw }
}

export function formatWrappedCompactTokens(tokens: number, totalTokens: number, locale: string): string {
  const safe = Number.isFinite(tokens) && tokens > 0 ? tokens : 0
  if (safe <= 0) return '0'
  if (!isCjkLocale(locale)) {
    if (safe >= 1e9) return `${(safe / 1e9).toFixed(2)}B`
    if (safe >= 1e6) return `${(safe / 1e6).toFixed(1)}M`
    if (safe >= 1e3) return `${(safe / 1e3).toFixed(1)}K`
    return String(Math.round(safe))
  }
  const yi = locale.toLowerCase().includes('hant') ? '億' : '亿'
  const wan = locale.toLowerCase().includes('hant') ? '萬' : '万'
  const useYi = totalTokens >= 5e8
  const v = safe / (useYi ? 1e8 : 1e4)
  const u = useYi ? yi : wan
  if (v >= 100) return `${Math.round(v).toLocaleString('en-US')}${u}`
  if (v >= 10) return `${v.toFixed(1)}${u}`
  return `${v.toFixed(2)}${u}`
}

export function formatWrappedMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0
  return `$${safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function formatMonthShortDate(isoDay: string | null): string {
  if (!isoDay || isoDay.length < 10) return '—'
  return `${isoDay.slice(5, 7)}/${isoDay.slice(8, 10)}`
}

export function scaledMonthBarMetric(tokens: number, scale: WrappedChartScale): number {
  if (!Number.isFinite(tokens) || tokens <= 0) return 0
  return scale === 'pow' ? Math.pow(tokens, 0.38) : tokens
}

export function buildWrappedSkillPrompt(style: WrappedPosterStyle, locale: string, year?: number): string {
  const yearNoteZh = year ? `（目标年份：${year}）` : ''
  const yearNoteHk = year ? `（目標年份：${year}）` : ''
  const yearNoteEn = year ? ` for ${year}` : ' for the year'
  const base = WRAPPED_SKILL_BASE_URL

  if (locale.toLowerCase().startsWith('en')) {
    return [
      `Please collect my local AI Agent token usage${yearNoteEn} (strictly read-only on this machine; never upload data or output prompts, file paths, or API keys) and render a single-page annual wrapped poster with both M3E Card and Editorial Dark-Serif styles.`,
      '',
      'Follow these 3 steps:',
      '1. Create a working folder `agent-usage-wrapped/` and download these 4 files preserving subdirectories:',
      `   - ${base}/SKILL.md -> SKILL.md`,
      `   - ${base}/references/collection-guide.md -> references/collection-guide.md`,
      `   - ${base}/references/official-api-prices.json -> references/official-api-prices.json`,
      `   - ${base}/scripts/render_wrapped.py -> scripts/render_wrapped.py`,
      '2. Follow `SKILL.md` and `references/collection-guide.md` to scan all installed local AI Agents (including WSL if present) read-only, deduplicate, export `machine-<slug>-<year>.json`, and verify it with `python scripts/render_wrapped.py --validate`.',
      `3. Run \`python scripts/render_wrapped.py --input machine-*.json --out ./agent-usage-wrapped-report/index.html --merged-json ./agent-usage-wrapped-report/merged-usage.json --style ${style} --export-both-dir ./agent-usage-wrapped-report\` to generate the dual-style interactive HTML (live M3E Card / Editorial Dark-Serif toggle) plus both 2x Retina PNGs if Chrome/Edge is available locally. Share the output paths and a concise summary when done.`,
    ].join('\n')
  }

  if (locale.toLowerCase().includes('hant')) {
    return [
      `請幫我統計這台電腦全年的本地 AI Agent Token 用量${yearNoteHk}，並產生一張支援「M3E 卡片」與「黑底襯線」雙風格切換的年度用量海報（全程僅本機唯讀掃描，不上傳任何資料，不輸出對話原文、路徑或密鑰）。`,
      '',
      '請按以下 3 步執行：',
      '1. 在目前目錄或暫存目錄建立 `agent-usage-wrapped/`，下載並按原路徑儲存以下 4 個技能檔案：',
      `   - ${base}/SKILL.md -> SKILL.md`,
      `   - ${base}/references/collection-guide.md -> references/collection-guide.md`,
      `   - ${base}/references/official-api-prices.json -> references/official-api-prices.json`,
      `   - ${base}/scripts/render_wrapped.py -> scripts/render_wrapped.py`,
      '2. 嚴格按照 `SKILL.md` 與 `references/collection-guide.md` 唯讀掃描我本機所有已安裝的 AI Agent（含 WSL，如有），去重後產生 `machine-<本機代號>-<年份>.json`，並以 `python scripts/render_wrapped.py --validate` 校驗通過。',
      `3. 執行 \`python scripts/render_wrapped.py --input machine-*.json --out ./agent-usage-wrapped-report/index.html --merged-json ./agent-usage-wrapped-report/merged-usage.json --style ${style} --export-both-dir ./agent-usage-wrapped-report\` 產生雙風格互動 HTML（內建「M3E 卡片 | 黑底襯線」「冪次縱軸 | 線性縱軸」「深色/淺色」即時切換），並在本機有 Chrome/Edge 時自動匯出兩張 2× 高清 PNG。完成後把輸出檔案路徑和關鍵統計摘要告訴我。`,
    ].join('\n')
  }

  return [
    `请帮我统计这台电脑全年的本地 AI Agent Token 用量${yearNoteZh}，并生成一张支持「M3E 卡片」与「黑底衬线」双风格切换的年度用量海报（全程仅本机只读扫描，不上传任何数据，不输出对话原文、路径或密钥）。`,
    '',
    '请按以下 3 步执行：',
    '1. 在当前目录或临时目录创建 `agent-usage-wrapped/`，下载并按原路径保存以下 4 个技能文件：',
    `   - ${base}/SKILL.md -> SKILL.md`,
    `   - ${base}/references/collection-guide.md -> references/collection-guide.md`,
    `   - ${base}/references/official-api-prices.json -> references/official-api-prices.json`,
    `   - ${base}/scripts/render_wrapped.py -> scripts/render_wrapped.py`,
    '2. 严格按照 `SKILL.md` 与 `references/collection-guide.md` 只读扫描我本机所有已安装的 AI Agent（含 WSL，如有），去重后生成 `machine-<本机代号>-<年份>.json`，并用 `python scripts/render_wrapped.py --validate` 校验通过。',
    `3. 运行 \`python scripts/render_wrapped.py --input machine-*.json --out ./agent-usage-wrapped-report/index.html --merged-json ./agent-usage-wrapped-report/merged-usage.json --style ${style} --export-both-dir ./agent-usage-wrapped-report\` 生成双风格交互 HTML（内置「M3E 卡片 | 黑底衬线」「幂次纵轴 | 线性纵轴」「深色/浅色」实时切换），并在本机有 Chrome/Edge 时自动导出两张 2× 高清 PNG。完成后把输出文件路径和关键统计摘要告诉我。`,
  ].join('\n')
}
