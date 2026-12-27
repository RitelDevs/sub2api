import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { consoleRevision } from '../consoleRevision.mjs'
import { configPath, inspectArchitecture, compareBudgets } from './architectureRules.mjs'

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
if (existsSync('vite.settingsFields.ts')) paths.push('vite.settingsFields.ts')
const { reports, issues } = inspectArchitecture(config, paths, readSource)
// A source archive has no history. A checkout compares the manifest to the
// reviewed revision, including committed changes when a base is supplied.
const base = process.env.RITEL_REVIEW_BASE
if (base || existsSync('../.git')) {
  const { commit, directory } = consoleRevision('..', base || 'HEAD')
  const path = `${directory}/${configPath}`
  const git = args => execFileSync('git', args, { cwd: '..', encoding: 'utf8' }).trim()
  if (!git(['ls-tree', '--name-only', commit, '--', path])) {
    throw new Error(`找不到 ${base || 'HEAD'} 的 ${path}，请选择包含 2027 控制台的基线。`)
  }
  issues.push(...compareBudgets(config, JSON.parse(git(['show', `${commit}:${path}`]))))
}
const composables = reports.filter(file => file.kind === 'composable').length
const overBudget = reports.filter(file => file.lines > file.budget).length
console.log(`架构检查覆盖 ${reports.length - composables} 个 Vue 文件、${composables} 个组合函数，${overBudget} 个文件超出预算，发现 ${issues.length} 处问题。`)
for (const { path, line, rule, message } of issues) console.error(`${path}:${line} [${rule}] ${message}`)
if (issues.length) process.exitCode = 1
