// Inspect real SFC nodes, not line-oriented grep: multiline and bound classes are common.
import { parse } from 'vue/compiler-sfc'
import postcss from 'postcss'

const triangle = /[▶▸▼▲▾◀▴▷▽△⏵⏷]/u
const localShadow = /(?:^|[\s:'"`!])shadow(?:-(?:sm|md|lg|xl|2xl|inner)|-\[(?!var\(--ritel-lift\))[^\]]+\])?(?=$|[\s'"`,])/u
const checkboxSkin = /(?:^|[\s:'"`!])(?:[wh]-\d|size-|rounded\b|accent-|appearance-|border\b|bg-|ring-|text-|peer\b)/
// 这些组件自己就是规则的唯一实现。
const owners = {
  refresh: 'src/components/common/RefreshButton.vue',
  danger: 'src/style.css',
}
const localeDate = /new Date\([^\n]*?\)\.toLocale(?:Date|Time)?String\(/
const staticTag = new Set(['span', 'div', 'p', 'strong', 'small', 'em', 'i', 'b'])
const attribute = (node, name) => node.props.find(p => p.name === name)?.value?.content
const slotName = node => node.props?.find(p => p.type === 7 && p.name === 'slot')?.arg?.content
const isRefreshIcon = node => node.tag === 'Icon' && attribute(node, 'name') === 'refresh'
const isBlank = node => node.type === 3 || (node.type === 2 && !node.content.trim())
const bindings = (node, name) => node.props.filter(p => p.name === name || (p.name === 'bind' && p.arg?.content === name))
  .map(p => p.value?.content ?? p.exp?.content ?? '').join(' ')

/** Only enforce invariants that have a shared implementation. No baseline or change-count exemptions. */
export function inspectDesign(path, source) {
  const issues = []
  const labels = new Set()
  const standaloneCheckboxes = []
  const report = (line, rule, message) => issues.push({ path, line, rule, message })
  function template(node, parent, inSummary = false) {
    if (!node) return
    const { tag, loc } = node
    const line = loc.start.line
    if ((node.type === 2 || node.type === 5) && triangle.test(node.type === 2 ? node.content : node.loc.source)) report(line, 'marker', '使用 details > summary 的公共展开图标')
    if (tag) {
      if (parent?.layout && (tag === 'main' || tag === 'h1')) {
        report(line, 'layout-heading', '控制台主区域和一级标题由 AppLayout 提供，页面操作请放在 #actions。')
      }
      const classes = bindings(node, 'class')
      const styles = bindings(node, 'style')
      const type = attribute(node, 'type')
      if (tag === 'label') {
        const target = bindings(node, 'for')
        if (target) labels.add(target)
      }
      if (tag === 'svg' && parent?.sortHeader && attribute(node, 'fill') !== 'none') {
        report(line, 'sort-marker', '表头排序使用 SortIndicator，避免绘制实心三角')
      }
      if (tag === 'svg' && parent?.checkbox) report(line, 'checkbox', '全选框使用 SelectAll，复用原生半选与主题样式')
      if (inSummary && (tag === 'svg' || /chevron|caret|triangle/i.test(bindings(node, 'name')))) {
        report(line, 'marker', 'summary 自带展开图标，无需再画箭头')
      }
      if (tag === 'summary' && /marker:|details-marker|list-disc|list-decimal|(?:before|after):content/.test(classes)) {
        report(line, 'marker', '移除页面内的 summary 标记样式')
      }
      if (tag === 'select' && (/appearance-|bg-\[url|(?:^|[\s:'"])!?p[re]-/.test(classes) || /appearance|background(?:-image)?\s*:|padding(?:Right|InlineEnd|-right|-inline-end)/.test(styles))) {
        report(line, 'select', '箭头及尾部留白由 native-select.css 统一提供')
      }
      if (tag === 'input' && type === 'checkbox') {
        if (checkboxSkin.test(classes) || /appearance|accentColor|background|borderRadius/.test(styles)) {
          report(line, 'checkbox', '复选框外形由 selection.css 提供，间距写在 label 上')
        }
        if (!parent?.label && !['aria-label', 'aria-labelledby'].some(name => bindings(node, name))) {
          standaloneCheckboxes.push({ id: bindings(node, 'id'), line })
        }
      }
      if (path !== 'src/components/common/BaseDialog.vue' && (tag === 'dialog' || attribute(node, 'aria-modal') === 'true')) {
        report(line, 'dialog', '模态界面使用 BaseDialog 或 ConfirmDialog，复用焦点、遮罩和滚动管理')
      }
      if (tag === 'button' && path !== 'src/components/common/Toggle.vue' && (attribute(node, 'role') === 'switch' || /(?:^|\s)switch(?:\s|$)/.test(classes))) {
        report(line, 'switch', '用 Toggle 复用开关行为和可访问性')
      }
      if (tag === 'button' && path !== owners.refresh && node.children.some(isRefreshIcon) && node.children.every(child => isRefreshIcon(child) || isBlank(child)) && /\bbtn\b/.test(classes)) {
        report(line, 'refresh', '刷新按钮使用 RefreshButton，全站同一个图标、尺寸和旋转状态')
      }
      if (tag === 'NewFeatureBadge' && parent?.pageActions) {
        report(line, 'notice', '页头操作区不放「新」圆点，标在导航或对应的内容旁边')
      }
      if (tag === 'input' && type === 'range' && !/\brange-input\b/.test(classes)) {
        report(line, 'range', '滑杆使用 .range-input，轨道和滑块由 style.css 提供')
      }
      if (staticTag.has(tag) && parent?.tag !== 'label' && /(?:^|[\s'"`])chip(?:$|[\s'"`])/.test(classes)) {
        report(line, 'badge', '静态状态使用 StatusBadge，chip 仅用于交互')
      }
      if (localShadow.test(classes) || /boxShadow|box-shadow/.test(styles) && !styles.includes('--ritel-lift')) report(line, 'elevation', '仅浮层可使用 var(--ritel-lift) 阴影')
    }
    const ancestor = tag === 'label' || parent?.label
    const sortHeader = parent?.sortHeader || (tag === 'th' && bindings(node, 'aria-sort'))
    const checkbox = parent?.checkbox || (tag && attribute(node, 'role') === 'checkbox')
    const pageActions = parent?.pageActions || (tag === 'template' && parent?.tag === 'AppLayout' && slotName(node) === 'actions')
    for (const child of node.children ?? []) template(child, { tag, layout: tag === 'AppLayout' || parent?.layout, label: ancestor, sortHeader, checkbox, pageActions }, inSummary || tag === 'summary')
  }
  function stylesheet(css, offset = 0) {
    const root = postcss.parse(css, { from: path })
    root.walkRules(rule => {
      const line = offset + rule.source.start.line
      if (path !== 'src/styles/disclosure.css' && /(?:^|[\s>(,])summary\s*::?(?:before|after|marker|-webkit-details-marker)/.test(rule.selector)) {
        report(line, 'marker', '展开标记只在 disclosure.css 定义')
      }
      if (path !== owners.danger && /\.btn-danger\b/.test(rule.selector) && rule.nodes.some(node => /^(?:background|color|border)/.test(node.prop ?? ''))) {
        report(line, 'danger', '危险按钮的样式只在 style.css 定义：平时红字，确认弹窗里才是红底')
      }
      rule.walkDecls(decl => {
        if (path !== 'src/styles/native-select.css' && /(?:^|[\s,(>])select(?=$|[:[.#,])/.test(rule.selector) && /^(?:appearance|-webkit-appearance|background|background-image|padding-right|padding-inline-end)$/.test(decl.prop)) {
          report(line, 'select', '原生下拉框箭头由 native-select.css 管理')
        }
        if (path !== 'src/styles/selection.css' && /\[type=['"]?checkbox/.test(rule.selector.replace(/:not\([^()]*\)/g, '')) && /^(?:appearance|-webkit-appearance|accent-color|border-radius|width|height)$/.test(decl.prop)) {
          report(line, 'checkbox', '复选框外形由 selection.css 管理')
        }
        if (decl.prop === 'box-shadow' && !/^(?:none$|inset |var\(--ritel-lift\)$)/.test(decl.value) && !decl.value.includes('--progress-gap')) {
          report(line, 'elevation', '使用公共浮层阴影变量')
        }
      })
    })
    root.walkAtRules('apply', rule => {
      if (localShadow.test(rule.params)) report(offset + rule.source.start.line, 'elevation', '移除组件私有阴影')
    })
  }
  source.split('\n').forEach((text, index) => {
    if (path.endsWith('.vue') && localeDate.test(text)) report(index + 1, 'date', '时间用 consoleDisplay 的 formatTimestamp，格式统一为 YYYY-MM-DD HH:mm')
  })
  if (path.endsWith('.vue')) {
    const { descriptor, errors } = parse(source, { filename: path })
    for (const error of errors) report(error.loc?.start.line ?? 1, 'parse', error.message ?? String(error))
    template(descriptor.template?.ast)
    for (const { id, line } of standaloneCheckboxes) {
      if (!labels.has(id)) report(line, 'label', '复选框需要 label 或辅助名称')
    }
    for (const style of descriptor.styles) stylesheet(style.content, style.loc.start.line - 1)
  } else stylesheet(source)
  return issues
}
