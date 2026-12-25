/** 标题里的中文和西文字重不同：中文 800，西文 560。按连续片段切开，各自上样式。 */
export interface TextRun { text: string; latin: boolean }

const runs = /[\p{Script=Latin}\p{N}.,$%/+&@#'’:-]+(?: [\p{Script=Latin}\p{N}.,$%/+&@#'’:-]+)*/gu

export function splitTextRuns(text: string): TextRun[] {
  const result: TextRun[] = []
  let end = 0
  for (const match of text.matchAll(runs)) {
    // 单独的标点跟着中文走，不单独切一段。
    if (!/[\p{Script=Latin}\p{N}$]/u.test(match[0])) continue
    if (match.index > end) result.push({ text: text.slice(end, match.index), latin: false })
    result.push({ text: match[0], latin: true })
    end = match.index + match[0].length
  }
  if (end < text.length) result.push({ text: text.slice(end), latin: false })
  return result
}
