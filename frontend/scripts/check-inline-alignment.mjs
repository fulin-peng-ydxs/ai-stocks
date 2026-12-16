import { JSDOM } from 'jsdom'
import postcss from 'postcss'
import ts from 'typescript'
import { attributeText, attributes, literalStrings, scriptAst, walkScript } from './design-source.mjs'

const controlSelector = [
  'el-button', 'elbutton', 'button', 'appiconbutton', 'app-icon-button', 'approwactions', 'app-row-actions',
  'input', 'select', 'el-tag', 'eltag', 'el-switch', 'elswitch', 'el-input', 'elinput', 'appselect', 'app-select',
].join(',')
const rowSelector = [
  '.app-inline-info', '.app-cluster-sm', '.app-cluster-md', '.app-cluster-lg',
  '.app-control-row', 'appcontrolrow', 'app-control-row',
].join(',')
const layout = /^(?:display|width|flex-direction|flex-flow|position|justify-content|align-items|align-self|gap|column-gap|margin(?:-.+)?|left|right|top|bottom|inset-inline(?:-.+)?|inset-block(?:-.+)?|translate|transform)$/
const zero = /^(?:auto|[+-]?0(?:\.0+)?(?:[a-z]+|%)?)$/i

function compensates(prop, value) {
  if (prop === 'transform') {
    return [...value.matchAll(/translate(Y|3d)?\(([^)]*)\)/gi)].some(([, kind, args]) => {
      const parts = args.includes(',') ? postcss.list.comma(args) : postcss.list.space(args)
      return !zero.test(kind?.toLowerCase() === 'y' ? parts[0] : parts[1] ?? '0')
    })
  }
  if (prop === 'translate') return postcss.list.space(value).length > 1 && !zero.test(postcss.list.space(value)[1])
  if (!/^(?:margin|left$|right$|top$|bottom$|inset-)/.test(prop)) return false
  return postcss.list.space(value).some(part => !zero.test(part))
}

// 只建立静态标签与父子关系，不执行模板、脚本或网络请求。template 条件分支不产生布局盒。
function buildTree(root, nodes, entries, branches = new Map()) {
  let chain
  for (const node of nodes) {
    if (node.type !== 1) continue
    const condition = node.props.find(p => p.type === 7 && ['if', 'else', 'else-if'].includes(p.name))
    if (condition?.name === 'if') chain = node
    const path = condition ? new Map(branches).set(chain, node) : branches
    const el = root.ownerDocument.createElement(node.tag === 'template' ? 'vue-fragment' : node.tag)
    for (const prop of node.props) {
      if (prop.type === 6 && /^[\w-]+$/.test(prop.name)) el.setAttribute(prop.name, attributeText(prop))
    }
    // 表单项的默认插槽实际挂在库的 content 盒内，承接消费方声明的独占行布局。
    if (el.matches('el-form-item,elformitem')) el.classList.add('el-form-item__content')
    for (const prop of attributes(node, 'class').filter(p => p.type === 7)) {
      const ast = scriptAst('class.ts', '(' + attributeText(prop) + ')')
      const names = literalStrings(ast)
      walkScript(ast, n => {
        if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name)) names.push(n.name.text)
      })
      el.className += ' ' + names.join(' ')
    }
    const slot = node.props.some(p => p.type === 7 && p.name === 'slot')
    const transparent = node.tag === 'template' && !slot
    if (!transparent) {
      root.append(el)
      entries.set(el, { node, line: node.loc.start.line, path, values: new Map(), offsets: [] })
    }
    buildTree(transparent ? root : el, node.children, entries, path)
  }
}

function record(entry, prop, value, location) {
  if (!layout.test(prop)) return
  entry.values.set(prop, value)
  if (location === 'style' && prop === 'margin' && !compensates(prop, value)) {
    entry.offsets = entry.offsets.filter(offset => !offset.includes(' margin'))
  }
  if (compensates(prop, value)) entry.offsets.push(`${location} ${prop}: ${value}`)
}

function inlineStyles(entry, file) {
  for (const prop of attributes(entry.node, 'style')) {
    const expression = attributeText(prop)
    const css = value => postcss.parse('x{' + value + '}').walkDecls(d => record(entry, d.prop, d.value, 'style'))
    if (prop.type === 6) {
      css(expression)
      continue
    }
    const ast = scriptAst(file, '(' + expression + ')')
    walkScript(ast, n => {
      if (ts.isStringLiteralLike(n) && /^(?:margin|display|top|bottom|transform)[\w-]*\s*:/.test(n.text)) css(n.text)
      if (!ts.isPropertyAssignment(n)) return
      const key = ts.isComputedPropertyName(n.name) ? n.name.expression : n.name
      const name = (key.text ?? key.getText()).replace(/[A-Z]/g, c => '-' + c.toLowerCase())
      const val = n.initializer
      record(entry, name, ts.isStringLiteralLike(val) ? val.text : val.getText(), ':style')
    })
  }
}

// 全局 CSS 只解析一次。只投影与布局相关的规则，跳过组件内部、伪元素和动画帧。
export function inlineRules(css, file) {
  const rules = []
  postcss.parse(css).walkRules(rule => {
    const decls = rule.nodes.filter(d => d.type === 'decl' && layout.test(d.prop))
    if (!decls.length || rule.parent.name?.endsWith('keyframes')) return
    for (const raw of rule.selectors) {
      const selector = raw.replace(/:(?:deep|global)\(([^()]+)\)/g, '$1')
      if (/::|:deep|:global|:slotted|&/.test(selector)) continue
      rules.push({ selector, decls, location: file ? file + ' ' + raw : raw })
    }
  })
  return rules
}

export function auditInlineAlignment(template, styles, globalRules, file, report) {
  const root = JSDOM.fragment('')
  const entries = new Map()
  buildTree(root, template.children, entries)
  const localRules = styles.flatMap(style => inlineRules(style.content))
  for (const { selector, decls, location } of [...globalRules, ...localRules]) {
    for (const el of root.querySelectorAll(selector)) {
      for (const d of decls) {
        // 交互层悬浮动效同步移动整组内容，不改变宿主和布局坐标。
        if (location.startsWith('styles/global.css ') && el.classList.contains('app-interaction-content')
          && d.prop === 'transform' && d.value === 'translateY(var(--app-interaction-shift, 0px))') continue
        record(entries.get(el), d.prop, d.value, location)
      }
    }
  }
  for (const entry of entries.values()) inlineStyles(entry, file)
  for (const [parent, { values }] of entries) {
    const flex = /^(inline-)?flex$/.test(values.get('display'))
    const shared = parent.matches(rowSelector)
    const formItem = parent.matches('el-form-item,elformitem')
    const inline = !shared && parent.matches('span,vue-fragment,div,p,label') && !values.has('display')
    if (formItem && values.get('display') === 'block') continue
    if (!flex && !shared && !formItem && !inline) continue
    if (/column/.test(values.get('flex-direction') ?? values.get('flex-flow'))) continue
    const children = Array.from(parent.children).filter(el => {
      const child = entries.get(el).values
      if (['absolute', 'fixed'].includes(child.get('position')) || child.get('display') === 'none') return false
      if (formItem && (child.get('width') === '100%' || child.get('display') === 'block')) return false
      if (!inline) return true
      if (child.has('display')) return child.get('display').startsWith('inline')
      return el.matches(controlSelector + ',span,b,i,strong,label,small,em,code,a,el-icon,elicon,helptip,helphint')
    })
    // 同一 v-if 链的不同分支不共存。v-for 的单个模板节点可以重复占据同一行。
    function coexist(el, other) {
      if (el === other) return false
      const sibling = entries.get(other).path
      for (const [group, branch] of entries.get(el).path) {
        if (sibling.has(group) && sibling.get(group) !== branch) return false
      }
      return true
    }
    const hasText = entries.get(parent).node.children.some(n => n.type === 5 || n.type === 2 && n.content.trim())
    const peers = children.filter(el => hasText || entries.get(el).node.props.some(p => p.name === 'for')
      || children.some(other => coexist(el, other)))
    const controls = peers.filter(el => el.matches(controlSelector))
    if (formItem && !controls.length) continue
    const mixed = controls.some(el => peers.some(other => coexist(el, other)
      && other.matches('span,label,small,strong,b,em,code')))
    if ((inline || formItem) && mixed) {
      report(entries.get(parent).line, '同行操作与说明应由共享容器或显式布局行承接')
    }
    if ((flex || shared) && mixed) {
      const gap = values.get('column-gap') ?? values.get('gap')
      const align = values.get('align-items')
      const line = entries.get(parent).line
      const distributed = values.get('justify-content')?.startsWith('space-')
      if (gap ? zero.test(postcss.list.space(gap).at(-1)) : !shared && !distributed) {
        report(line, '同行操作与说明必须由容器提供 gap')
      }
      if (align ? !['center', 'baseline'].includes(align) : !shared) {
        report(line, '同行操作与说明应使用 center 或 baseline 对齐')
      }
    }
    for (const el of peers) {
      const { line, offsets, values: child } = entries.get(el)
      if (mixed && /^(?:flex-)?(?:start|end)$/.test(child.get('align-self'))) {
        report(line, '同行子项不得私自覆盖交叉轴对齐')
      }
      for (const offset of offsets) report(line, '同行子项不得用外距或偏移补位，使用容器 gap 和对齐规则：' + offset)
    }
  }
}
