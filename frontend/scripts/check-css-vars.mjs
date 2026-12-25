// 找出用了却没有定义的品牌变量。拼错的变量不会报错，只会悄悄失效。
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
const files = []
const walk = dir => { for (const entry of readdirSync(dir, { withFileTypes: true })) { const path = join(dir, entry.name); if (entry.isDirectory()) { if (entry.name !== '__tests__') walk(path) } else if (/\.(vue|css|ts)$/.test(entry.name)) files.push(path) } }
walk('src')
const defined = new Set(); const used = new Map()
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  for (const [, name] of text.matchAll(/(--[\w-]+)['"]?\s*:/g)) defined.add(name)
  for (const [, name] of text.matchAll(/setProperty\(\s*['"`](--[\w-]+)/g)) defined.add(name)
  for (const [, name, fallback] of text.matchAll(/var\((--[\w-]+)\s*(,)?/g)) if (!fallback && !/--(tw|un)-/.test(name) && !name.endsWith('-')) used.set(name, [...(used.get(name) ?? []), file])
}
const missing = [...used].filter(([name]) => !defined.has(name))
for (const [name, where] of missing) console.log(name, [...new Set(where)].join(' '))
if (missing.length) process.exitCode = 1
