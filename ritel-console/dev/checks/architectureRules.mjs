import { posix } from 'node:path'
import ts from 'typescript'
import { parse } from 'vue/compiler-sfc'

export const configPath = 'src/architecture/page-debt.json'
const kinds = ['route', 'editor', 'shared', 'composable']
const isLimit = value => Number.isSafeInteger(value) && value > 0
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const nonProduction = /\/(__tests__|__fixtures__|__mocks__)\/|\.(spec|test)\.[^.]+$|\.d\.[cm]?ts$/
const domainSource = /^src\/(features|composables)\/.*\.(vue|[cm]?[jt]sx?)$/

// These entry points were replaced by AppLayout, the brand tokens and the
// settings feature modules. Upstream merges must port behavior to those owners.
const retired = new Set([
  'src/components/layout/AppSidebar.vue', 'src/stores/onboarding.ts',
  'src/components/admin/theme/ThemeCustomizer.vue', 'src/composables/useSiteTheme.ts',
  'src/api/admin/siteTheme.ts', 'src/theme/palettes.ts',
  'vite.settingsFields.ts', 'src/utils/settingsFields.ts', 'src/constants/settingsFieldLabels.ts',
])

export function compareBudgets(config, previous) {
  const issues = []
  function reject(message) { issues.push({ path: configPath, line: 1, rule: 'debt-growth', message }) }
  for (const kind of kinds) {
    if (config?.budgets?.[kind] > previous.budgets[kind]) reject(`不能提高 ${kind} 预算。`)
  }
  for (const [path, entry] of Object.entries(config?.entries ?? {})) {
    const limit = previous.entries[path]?.maxLines
    if (!limit || entry?.maxLines > limit) reject(`${path} 不能新增豁免或提高 maxLines。`)
  }
  return issues
}

function budgetKind(path) {
  const name = posix.basename(path)
  if (name.endsWith('View.vue')) return 'route'
  if (/(Modal|Dialog|Editor|Form)\.vue$/.test(name)) return 'editor'
  if (name.endsWith('.vue')) return 'shared'
  if (/^src\/(?:features\/(?:.*\/)?|composables\/)use[^/]*\.ts$/.test(path)) return 'composable'
}

// Route entries also live in features. Ordinary helpers and panels in views remain usable.
function isRouteImport(path, specifier) {
  const [id] = specifier.split(/[?#]/)
  if (!id.endsWith('View.vue')) return false
  const target = id.startsWith('.')
    ? posix.join(posix.dirname(path), id)
    : posix.normalize(id.replace(/^(@|\/src)\//, 'src/'))
  return /^src\/(views|features)\//.test(target)
}

function moduleSpecifier(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return node.argument.literal
  if (ts.isExternalModuleReference(node)) return node.expression
  if (ts.isCallExpression(node)) {
    const callee = node.expression
    if (callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === 'require')) {
      return node.arguments[0]
    }
  }
}

function inspectImports(path, source, report) {
  function check(specifier, line) {
    if (isRouteImport(path, specifier)) {
      report(path, line, 'view-import', `不能依赖路由页面 ${specifier}，请将复用逻辑或面板提取到领域模块。`)
    }
  }
  function inspectScript(name, text, firstLine) {
    const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest)
    const lineAt = offset => firstLine + file.getLineAndCharacterOfPosition(offset).line
    for (const error of file.parseDiagnostics) {
      report(path, lineAt(error.start), 'parse', ts.flattenDiagnosticMessageText(error.messageText, '\n'))
    }
    function visit(node) {
      const specifier = moduleSpecifier(node)
      if (specifier && ts.isStringLiteralLike(specifier)) check(specifier.text, lineAt(specifier.getStart(file)))
      ts.forEachChild(node, visit)
    }
    visit(file)
  }

  if (!path.endsWith('.vue')) return inspectScript(path, source, 1)
  const { descriptor, errors } = parse(source, { filename: path })
  for (const error of errors) report(path, error.loc?.start.line ?? 1, 'parse', error.message ?? String(error))
  for (const block of [descriptor.script, descriptor.scriptSetup]) {
    if (!block) continue
    if (block.src) check(block.src, block.loc.start.line)
    else inspectScript(`${path}.${block.lang || 'js'}`, block.content, block.loc.start.line)
  }
}

function inspectBudgets(config, files, reports, report) {
  const configIssue = (rule, message) => report(configPath, 1, rule, message)
  if (config?.version !== 1) configIssue('config', 'version 必须为 1。')
  for (const kind of kinds) {
    if (!isLimit(config?.budgets?.[kind])) configIssue('config', `budgets.${kind} 必须为正整数。`)
  }
  const entries = config?.entries
  if (!isRecord(entries)) return configIssue('config', 'entries 必须是按路径登记的对象。')
  for (const [path, entry] of Object.entries(entries)) {
    if (!isLimit(entry?.maxLines) || typeof entry?.target !== 'string' || !entry.target.trim()) {
      configIssue('debt-entry', `${path} 需要正整数 maxLines 和非空的迁移目标 target。`)
    }
    if (!files.has(path)) configIssue('debt-missing', `${path} 文件不存在，请更新迁移清单。`)
    else if (!reports.has(path)) configIssue('debt-unused', `${path} 不属于预算检查范围，请删除登记。`)
  }

  for (const { path, kind, lines, budget } of reports.values()) {
    if (!isLimit(budget)) continue
    const registered = Object.hasOwn(entries, path)
    if (lines <= budget) {
      if (registered) configIssue('debt-unused', `${path} 已回到 ${kind} 预算内（${lines}/${budget} 行），请删除登记。`)
    } else if (!registered) {
      report(path, budget + 1, 'budget', `${kind} 共 ${lines} 行，超过 ${budget} 行预算，请拆分。`)
    } else {
      const limit = entries[path]?.maxLines
      if (isLimit(limit) && lines > limit) {
        report(path, limit + 1, 'max-lines', `${kind} 共 ${lines} 行，超过历史上限 maxLines ${limit} 行，预算为 ${budget} 行。`)
      }
    }
  }
}

/** Paths come from the source tree. Never open a path supplied by the debt manifest. */
export function inspectArchitecture(config, paths, readSource) {
  const files = new Set(paths)
  const reports = new Map()
  const issues = []
  const report = (path, line, rule, message) => issues.push({ path, line, rule, message })
  for (const path of files) {
    if (retired.has(path) || path.startsWith('src/design/console/')) {
      report(path, 1, 'retired', '已移除的界面实现，请将业务逻辑接入现有控制台。')
    }
    if (!path.startsWith('src/') || nonProduction.test(path)) continue
    const kind = budgetKind(path)
    const checkImports = domainSource.test(path)
    if (!kind && !checkImports) continue

    const source = readSource(path)
    if (checkImports) inspectImports(path, source, report)
    if (kind) {
      // Match wc -l, including CRLF and files without a final newline.
      const lines = source.match(/\n/g)?.length ?? 0
      reports.set(path, { path, kind, lines, budget: config?.budgets?.[kind] })
    }
  }
  inspectBudgets(config, files, reports, report)
  return { reports: [...reports.values()], issues }
}
