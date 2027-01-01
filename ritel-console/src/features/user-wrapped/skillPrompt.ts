import { formatAdaptiveMoney } from '@/utils/consoleDisplay'

export type WrappedPosterStyle = 'm3e' | 'editorial'
export type WrappedChartScale = 'pow' | 'lin'

export const WRAPPED_SKILL_BASE_URL = 'https://ritel.si/skills/agent-usage-wrapped'
export const WRAPPED_SKILL_URL = `${WRAPPED_SKILL_BASE_URL}/`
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
  const raw = `${safe.toLocaleString('en-US')} ${safe === 1 && !isCjkLocale(locale) ? 'Token' : 'Tokens'}`
  if (safe < 10_000) {
    const main = safe.toLocaleString('en-US')
    return { main, unit: '', compact: main, raw }
  }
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
  if (safe < 10_000) return safe.toLocaleString('en-US')
  const useYi = totalTokens >= 5e8 && safe >= 1e8
  const v = safe / (useYi ? 1e8 : 1e4)
  const u = useYi ? yi : wan
  if (v >= 100) return `${Math.round(v).toLocaleString('en-US')}${u}`
  if (v >= 10) return `${v.toFixed(1)}${u}`
  return `${v.toFixed(2)}${u}`
}

export function formatWrappedMoney(amount: number): string {
  return Number.isFinite(amount) ? formatAdaptiveMoney(amount, 'USD', 2, 10) : '—'
}

export function formatMonthShortDate(isoDay: string | null): string {
  if (!isoDay || isoDay.length < 10) return '—'
  return `${isoDay.slice(5, 7)}/${isoDay.slice(8, 10)}`
}

export function scaledMonthBarMetric(tokens: number, scale: WrappedChartScale): number {
  if (!Number.isFinite(tokens) || tokens <= 0) return 0
  return scale === 'pow' ? Math.pow(tokens, 0.38) : tokens
}

const skillFiles = ['SKILL.md', 'references/collection-guide.md', 'references/design-spec.md', 'references/official-api-prices.json', 'scripts/render_wrapped.py']

export function buildWrappedSkillPrompt(style: WrappedPosterStyle, locale: string, year: number, online = true): string {
  const file = `machine-local-${year}.json`
  const renderer = 'python scripts/render_wrapped.py'
  const commands = `${renderer} --validate ${file}\n${renderer} --input ${file} --out report/index.html --merged-json report/merged-usage.json --style ${style}`
  const messages = {
    en: [
      `Make a ${year} poster from this device alone. Never query or add site usage or other exports. Calls can overlap. Offline estimates are not bills.`,
      'Use only the following trusted offline files. If any file is missing, stop and ask me for it.',
      'Save only these public files in a new folder, preserving subfolders. Verify their source and contents before running anything. If unavailable or invalid, stop and ask for a trusted offline copy.',
      `Before reading any logs, confirm the clients and directories with me. Use a local offline process only. Follow SKILL.md and the collection guide. Read only authorized local usage fields, deduplicate in local time and save ${file}. Never expose conversations, paths or keys, or send logs, statistics or files to a remote model or service. If isolation is unavailable, stop.`,
      'Run the second command only if validation succeeds. For optional PNGs with a local browser, append --export-both-dir report. Reply with relative output names only.',
    ],
    'zh-Hant-HK': [
      `只用本機 ${year} 年的資料製作海報。不要查詢或合併站內用量及其他匯出檔，以免重複計算。離線估價不等於帳單。`,
      '僅使用以下可信的離線檔案。缺檔時請停止並要求我提供。',
      '在新目錄按原結構僅下載以下公開檔案，執行前先核實來源並檢查內容。缺檔或內容異常時停止，請我提供可信的離線副本。',
      `讀取前先向我確認用戶端與目錄。僅用本機離線程式按 SKILL.md 和採集指南唯讀提取已授權的用量欄位，按本機時區去重後寫入 ${file}。不要顯示對話、路徑或密鑰，不得將日誌、統計或檔案傳給遠端模型或服務。無法隔離就停止。`,
      '驗證成功才執行第二行。有本機瀏覽器時可加 --export-both-dir report 匯出 PNG。只回覆產物的相對檔名。',
    ],
    zh: [
      `只用本机 ${year} 年的数据制作海报。不要查询或合并站内用量及其他导出文件，以免重复计算。离线估价不等于账单。`,
      '仅使用以下可信的离线文件。缺文件时请停止并让我提供。',
      '在新目录按原结构仅下载以下公开文件，执行前先核实来源并检查内容。缺文件或内容异常时停止，请我提供可信的离线副本。',
      `读取前先向我确认客户端和目录。仅用本机离线程序按 SKILL.md 和采集指南只读提取已授权的用量字段，按本机时区去重后写入 ${file}。不要显示对话、路径或密钥，不得将日志、统计或文件传给远程模型或服务。无法隔离就停止。`,
      '校验成功才执行第二行。有本机浏览器时可加 --export-both-dir report 导出 PNG。只回复产物的相对文件名。',
    ],
  }
  const [goal, offline, download, collect, render] = messages[locale === 'zh-Hant-HK' ? locale : isCjkLocale(locale) ? 'zh' : 'en']
  const files = skillFiles.map(path => online ? WRAPPED_SKILL_URL + path : path).join('\n')
  return [goal, online ? download : offline, files, collect, render, commands].join('\n\n')
}
