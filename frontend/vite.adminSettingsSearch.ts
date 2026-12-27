import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { normalizePath, type Plugin } from 'vite'
import { babelParse, MagicString, parse, type SFCTemplateBlock } from 'vue/compiler-sfc'
import type { SettingTarget } from 'virtual:admin-settings-index'

type Node = NonNullable<SFCTemplateBlock['ast']>['children'][number]
type Element = Extract<Node, { type: 1 }>
type Literals = Record<string, string>
type Scope = Pick<SettingTarget, 'tab' | 'section'>
const moduleId = 'virtual:admin-settings-index'
const registry = 'src/features/admin-settings/settingsTabRegistry.ts'

// Read only literal const prefixes and object lists. Do not evaluate the setup script,
// import a panel, or serialize a binding, placeholder or default value into the index.
function definitions(script: string) {
  const constants: Literals = {}
  const lists = new Map<string, Literals[]>()
  const components = new Map<string, string>()
  for (const statement of babelParse(script, { sourceType: 'module', plugins: ['typescript'] }).program.body) {
    if (statement.type === 'ImportDeclaration' && statement.source.value.endsWith('.vue')) {
      const component = statement.specifiers.find(item => item.type === 'ImportDefaultSpecifier')
      if (component) components.set(component.local.name, statement.source.value)
    }
    const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
    if (node?.type !== 'VariableDeclaration' || node.kind !== 'const') continue
    for (const { id, init } of node.declarations) {
      if (id.type !== 'Identifier') continue
      const value = init?.type === 'TSAsExpression' ? init.expression : init
      if (value?.type === 'StringLiteral') constants[id.name] = value.value
      if (value?.type !== 'ArrayExpression') continue
      const rows: Literals[] = []
      for (const row of value.elements) {
        if (row?.type !== 'ObjectExpression') continue
        const fields: Literals = {}
        for (const prop of row.properties) {
          if (prop.type === 'ObjectProperty' && prop.key.type === 'Identifier' && prop.value.type === 'StringLiteral') {
            fields[prop.key.name] = prop.value.value
          }
        }
        rows.push(fields)
      }
      if (rows.length) lists.set(id.name, rows)
    }
  }
  return { constants, components, lists }
}

const children = (el: Element) => el.children.filter((node): node is Element => node.type === 1)
function attr(el: Element, name: string) {
  for (const prop of el.props) {
    if (prop.type === 6 && prop.name === name) return prop.value?.content
    if (prop.type === 7 && (prop.name === name || (prop.name === 'bind' && prop.arg?.loc.source === name))) return prop.exp?.loc.source
  }
}
function copy(el?: Element): string | undefined {
  if (!el) return
  for (const node of el.children) {
    if (node.type === 5) return node.content.loc.source
    if (node.type === 1 && node.tag === 'span') {
      const key = copy(node)
      if (key) return key
    }
  }
}
function translation(expression?: string) {
  const match = expression?.trim().match(/^t\(\s*(?:['"`]([\w.${}-]+)['"`]|([\w.]+)\s*\))/)
  return match?.[1] ?? (match?.[2] && '${' + match[2] + '}')
}
function expand(pattern: string | undefined, values: Literals) {
  const key = pattern?.replace(/\$\{([\w.]+)\}/g, (_, name) => values[name] ?? '?')
  return key && /^[\w-]+(?:\.[\w-]+)+$/.test(key) ? key : undefined
}
function anchor(el: Element) {
  for (const prop of ['anchor', 'id', 'aria-labelledby']) {
    const id = attr(el, prop)?.match(/^settings-section-([\w-]+)$/)?.[1]
    if (id) return id
  }
}
function sectionOf(node: Element) {
  const section = anchor(node)
  if (section || !/(?:^|\s)(?:open-settings-section|card)(?:\s|$)/.test(attr(node, 'class') ?? '')) return section
  // Older panel markup places the heading inside one or more header wrappers.
  let heading = children(node)[0]
  while (heading && ['header', 'div'].includes(heading.tag)) heading = children(heading)[0]
  if (heading) return anchor(heading)
}

// ResourceSection and UsageSchedule render the same controls for several independent
// resources. The first two source() arguments declare the translation prefix and shape.
function gatewayResources(script: string) {
  const calls = script.matchAll(/(\w+):\s*source\(['"](\w+)['"],\s*\{([^}]*)\}/g)
  return new Map(Array.from(calls, ([, name, key, shape]) => [name, {
    prefix: `admin.settings.${key}`,
    toggle: /\benabled:/.test(shape),
    debounce: /\bdebounce_minutes:/.test(shape),
  }]))
}

// Generate the destination and its DOM marker together, including rows rendered by v-for.
export function adminSettingsSearch(): Plugin {
  let root: string
  const files = new Map<string, MagicString>()
  const targets = new Map<string, SettingTarget>()
  const sources = new Set<string>()
  let resources: ReturnType<typeof gatewayResources>
  function source(file: string) {
    sources.add(file)
    return readFileSync(file, 'utf8')
  }
  function read(file: string, parent: Scope, bindings?: Literals) {
    // Reused editors have the same dynamic markers but different static props at each call site.
    if (!bindings && files.has(file)) return
    const content = source(file)
    const { template, scriptSetup } = parse(content, { filename: file }).descriptor
    if (!template?.ast) return
    const code = new MagicString(content)
    files.set(file, code)
    const script = scriptSetup?.content ?? ''
    const { constants, components, lists } = definitions(script)
    if (lists.has('smtpFields')) lists.set('providerFields', [...lists.get('smtpFields')!, ...(lists.get('senderFields') ?? [])])
    if (script.includes("from './imageLimits'")) {
      definitions(source(resolve(dirname(file), 'imageLimits.ts'))).lists.forEach((rows, key) => lists.set(key, rows))
    }
    if (script.includes("from './supportTicketConfig'")) {
      constants.tickets = definitions(source(resolve(dirname(file), 'supportTicketConfig.ts'))).constants.tickets
    }
    function mark(node: Element, pattern: string) {
      const marker = pattern.includes('${')
        ? ` :data-settings-field="\`${pattern}\`.replace(/^admin\\.settings\\./, '')"`
        : ` data-settings-field="${pattern}"`
      code.appendLeft(node.loc.start.offset + node.tag.length + 1, marker)
    }
    function add(scope: Scope, key: string, hint?: string) {
      const id = key.replace(/^admin\.settings\./, '')
      const group = file.endsWith('/StorageEditor.vue') ? key.split('.').slice(0, 3).join('.') + '.title' : undefined
      if (!targets.get(id)?.hint) targets.set(id, { ...scope, id, label: key, hint, group })
    }
    function visit(node: Element, scope: Scope, rows: Literals[], siblings: Element[]) {
      if (/^(Teleport|.*Dialog|.*Modal|ConfirmationPrompt|SettingsUserSelector)$/.test(node.tag) || attr(node, 'data-field-role') === 'filter') return
      const elements = children(node)
      const section = sectionOf(node)
      if (section) scope = { tab: scope.tab, section }
      const path = components.get(node.tag)
      if (path && (path.startsWith('.') || /(?:Settings|TierEditor|Manager|ProviderList)\.vue$/.test(path))) {
        const provider = attr(node, 'provider')
        const props = node.tag === 'ClientCredentials' && provider ? { provider } : undefined
        read(normalizePath(path.startsWith('@/') ? resolve(root, 'src', path.slice(2)) : resolve(dirname(file), path)), scope, props)
      }
      if (section && (node.tag === 'ResourceSection' || node.tag === 'UsageSchedule')) {
        const resource = resources.get(attr(node, 'source')?.split('.').pop() ?? '')
        if (resource) {
          const { prefix, toggle, debounce } = resource
          if (toggle) add(scope, `${prefix}.enabled`, `${prefix}.enabledHint`)
          if (node.tag === 'UsageSchedule') add(scope, `${prefix}.intervalMinutes`, `${prefix}.intervalHint`)
          if (debounce) add(scope, `${prefix}.debounceMinutes`, `${prefix}.debounceHint`)
        }
      }
      const loop = attr(node, 'for')?.match(/^(.+?)\s+in\s+(\w+)$/)
      const list = loop && lists.get(loop[2])
      if (list && loop) {
        const prefix = loop[1].startsWith('{') ? '' : loop[1] + '.'
        rows = list.map(row => Object.fromEntries(Object.entries(row).map(([name, value]) => [prefix + name, value])))
      }
      const index = siblings.indexOf(node)
      const next = siblings.slice(index + 1).find(el => /^(p|label|legend|SwitchField|Toggle)$/.test(el.tag))
      const hint = elements.find(el => attr(el, 'class')?.includes('input-hint')) ?? (next?.tag === 'p' ? next : undefined)
      let label: string | undefined
      let description = translation(attr(node, 'hint') ?? copy(hint))
      if (node.tag === 'SettingsGroup' && attr(node, 'task')) {
        const prefix = `admin.settings.taskGroups.${attr(node, 'task')}`
        label = `${prefix}.title`
        description = `${prefix}.hint`
      } else if (node.tag === 'SegmentedControl' && file.endsWith('/OpenAIWebSocketIngressSettings.vue')) {
        const modes = script.match(/\[([^\]]+)\] as const\)\.map/)?.[1].match(/[\w-]+/g) ?? []
        const ids = modes.map(mode => {
          const prefix = `${constants.prefix}.modes.${mode}`
          const id = `${prefix}.title`
          targets.set(id, { ...scope, id, label: id, hint: `${prefix}.description` })
          return id
        })
        mark(node, ids.join(' '))
      } else if (node.tag === 'label' || node.tag === 'legend' || node.tag === 'summary') {
        label = translation(copy(node))
      } else if (['SwitchField', 'SecurityField', 'Input', 'TextArea', 'GroupSelector', 'SegmentedControl'].includes(node.tag)) {
        label = translation(attr(node, 'label'))
      } else if (node.tag === 'Toggle') {
        label = translation(attr(node, 'aria-label'))
        const caption = siblings[index - 1]
        description = translation(copy(caption && children(caption).filter(el => el.tag === 'p').pop()))
      } else if (node.tag === 'ResourceNumber' || node.tag === 'PatternList') {
        label = attr(node, 'label')?.replace(/^`|`$/g, '')
        description = label + 'Hint'
      } else if (node.tag === 'SettingsSection' || (anchor(node) && /^(AppHeading|h2|h3)$/.test(node.tag))) {
        const key = expand(translation(attr(node, 'description')) ?? description, constants)
        if (section && key) targets.set('#' + section, { ...scope, label: '', id: '', hint: key })
      }
      if (label && !label.startsWith('common.') && !label.endsWith('Placeholder')) {
        if (label === '${field.label}' && file.endsWith('/SchedulingSettings.vue')) mark(node, '${field.key}')
        else if (file.endsWith('/SmartOpsSidebarSettings.vue') && label === '${item.label}') mark(node, label)
        else if (file.endsWith('/EmailCodeProtectionSettings.vue') && label === '${prefix}.${key}') mark(node, 'emailCodeProtection.${key}')
        else if (label === '${tickets}.${field.label}') mark(node, 'features.supportTickets.${field.label}')
        else if (label === '${source.prefix}.enabled' || (node.tag === 'ResourceNumber' && label.startsWith('${prefix}.'))) mark(node, label)
        else {
          if (label.startsWith('admin.backup.${section}.')) rows = [{ section: 's3' }, { section: 'imageStorage' }]
          let matched = false
          for (const row of rows) {
            const values = { ...constants, ...row }
            const key = expand(label, values)
            if (!key) continue
            add(scope, key, expand(description, values))
            matched = true
          }
          if (matched) mark(node, label.replace(/\$\{(\w+)\}/g, (match, name) => constants[name] ?? match).replace(/^admin\.settings\./, ''))
        }
      }
      for (const child of elements) visit(child, scope, rows, elements)
    }
    const nodes = template.ast.children.filter((node): node is Element => node.type === 1)
    for (const node of nodes) visit(node, parent, [bindings ?? {}], nodes)
  }
  function collect() {
    sources.clear()
    files.clear()
    targets.clear()
    const file = resolve(root, registry)
    resources = gatewayResources(source(resolve(dirname(file), 'gateway/resources/useGatewayResources.ts')))
    const loaders = source(file).matchAll(/(\w+):\s*\(\)\s*=>\s*import\(['"](.+?\.vue)['"]\)/g)
    for (const [, tab, path] of Array.from(loaders)) read(normalizePath(resolve(dirname(file), path)), { tab })
  }
  return {
    name: 'admin-settings-search', enforce: 'pre',
    configResolved(config) { root = config.root },
    buildStart: collect,
    resolveId(id) { if (id === moduleId) return '\0' + id },
    load(id) {
      if (id !== '\0' + moduleId) return
      sources.forEach(file => this.addWatchFile(file))
      return `export default ${JSON.stringify(Array.from(targets.values()))}`
    },
    transform(_, id) {
      const code = files.get(id)
      if (code?.hasChanged()) return { code: code.toString(), map: code.generateMap({ hires: true }) }
    },
    handleHotUpdate({ file, server, modules }) {
      if (!sources.has(file)) return
      collect()
      const index = server.moduleGraph.getModuleById('\0' + moduleId)
      if (index) return [...modules, index]
    },
  }
}
