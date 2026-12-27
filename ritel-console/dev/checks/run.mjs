import { readdirSync, readFileSync } from 'node:fs'
import { inspectDesign } from './design.mjs'

const files = readdirSync('src', { recursive: true })
  .map(file => `src/${file.replaceAll('\\', '/')}`)
  .filter(file => /\.(vue|css)$/.test(file) && !file.includes('/__tests__/'))
const issues = files.flatMap(file => inspectDesign(file, readFileSync(file, 'utf8')))
for (const { path, line, rule, message } of issues) console.error(`${path}:${line} [${rule}] ${message}`)
console.log(`检查 ${files.length} 个界面文件，发现 ${issues.length} 处问题。详见 ritel-console/DESIGN.md`)
if (issues.length) process.exitCode = 1
