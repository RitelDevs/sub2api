import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { configPath, inspectArchitecture } from './architectureRules.mjs'

const readSource = path => readFileSync(path, 'utf8')
let config
try {
  config = JSON.parse(readSource(configPath))
} catch (error) {
  console.error(`${configPath} [config] ${error.message}`)
  process.exit(1)
}

const paths = readdirSync('src', { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name).replaceAll('\\', '/'))
  .sort()
const { reports, issues } = inspectArchitecture(config, paths, readSource)
const composables = reports.filter(file => file.kind === 'composable').length
const overBudget = reports.filter(file => file.lines > file.budget).length
console.log(`架构检查覆盖 ${reports.length - composables} 个 Vue 文件、${composables} 个组合函数，${overBudget} 个文件超出预算，发现 ${issues.length} 处问题。`)
for (const { path, line, rule, message } of issues) console.error(`${path}:${line} [${rule}] ${message}`)
if (issues.length) process.exitCode = 1
