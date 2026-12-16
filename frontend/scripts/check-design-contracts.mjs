import { markdownSection } from './markdown-section.mjs'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import postcss from 'postcss'
import ts from 'typescript'
import {
  attributeText, attributes, auditComponentEntries, auditStyleComponents, designContracts, designSources,
  frontendRoot, inferStyleRoles, literalStrings, scriptAst, sourceParts, walkScript, walkTemplate,
} from './design-source.mjs'

const nodeClassCache = new WeakMap()
const classesOf = node => {
  if (nodeClassCache.has(node)) return nodeClassCache.get(node)
  const names = attributes(node, 'class').flatMap(prop => {
    if (prop.type === 6) return attributeText(prop).split(/\s+/)
    const ast = scriptAst('class.ts', `(${attributeText(prop)})`)
    return literalStrings(ast).flatMap(value => value.split(/\s+/))
  }).filter(Boolean)
  nodeClassCache.set(node, names)
  return names
}
const cssClasses = selector => [...selector.matchAll(/\.([_a-zA-Z][\w-]*)/g)].map(match => match[1])
const staticClassesOf = node => attributes(node, 'class').filter(prop => prop.type === 6)
  .flatMap(prop => attributeText(prop).split(/\s+/))
const canonicalTag = tag => tag.replaceAll('-', '').toLowerCase()
const roleClasses = role => [role.className, ...(role.classNames ?? [])]
const matchesRole = (node, role) => classesOf(node).some(name => roleClasses(role).includes(name))
  || role.tags?.some(tag => canonicalTag(tag) === canonicalTag(node.tag))

function nestingDepth(text) {
  let depth = 0, quote = ''
  for (const char of text) {
    if (quote) { if (char === quote) quote = ''; continue }
    if (char === '"' || char === "'") { quote = char; continue }
    if (char === '(' || char === '[') depth++
    if (char === ')' || char === ']') depth--
  }
  return depth
}

function withoutHas(selector) {
  let result = selector
  for (let start = result.indexOf(':has('); start >= 0; start = result.indexOf(':has(')) {
    let end = start + 5
    while (end < result.length && nestingDepth(result.slice(start, end + 1)) > 0) end++
    result = result.slice(0, start) + result.slice(end + 1)
  }
  return result
}

function roleTargets(template, roles = designContracts.styleRoles) {
  const targets = []
  walkTemplate(template, (node, ancestors) => {
    const classes = classesOf(node)
    for (const role of roles) {
      const scope = roles.find(candidate => candidate.className === role.within)
      if (scope && !ancestors.some(item => matchesRole(item, scope))) continue
      const root = [node, ...ancestors].find(item => matchesRole(item, role))
      if (root && (root === node || role.descendants)) targets.push({ node, role,
        classes: [...classes, ...(root === node ? [role.className] : [])],
        exclusions: [...staticClassesOf(node), ...(root === node ? [role.className] : [])],
        ancestors: ancestors.flatMap(classesOf), ancestorNodes: ancestors })
    }
  })
  return targets
}

function protectedProperty(role, property) {
  if (!property.startsWith('--')) property = property.toLowerCase()
  return property === 'all' || role.properties.includes(property)
    || role.properties.includes('font') && property.startsWith('font-')
    || role.properties.includes('padding') && property.startsWith('padding-')
    || role.properties.includes('background') && property.startsWith('background-')
    || role.properties.includes('border') && /^border-(?:top|right|bottom|left)(?:-(?:color|width|style))?$/.test(property)
}

/** 使用选择器中的角色/别名及后代关系判断覆盖，不剥离伪类后再靠 DOM 偶然匹配。 */
function selectorTargetMatcher(selector) {
  const globallyApplied = selector.includes(':global(')
  // Vue 的 deep/global 包装不改变最终样式目标；先展开再判断末端，避免把子文字当成按钮根。
  for (const name of ['deep', 'global']) {
    const prefix = `:${name}(`
    for (let start = selector.indexOf(prefix); start >= 0; start = selector.indexOf(prefix)) {
      let end = start + prefix.length
      while (end < selector.length && nestingDepth(selector.slice(start, end + 1)) > 0) end++
      if (end >= selector.length) break
      selector = selector.slice(0, start) + selector.slice(start + prefix.length, end) + selector.slice(end + 1)
    }
  }
  // 只检查选择器真正作用的末端元素；相邻兄弟和 :has() 内的条件不是样式目标。
  let subject = '', depth = 0, quote = ''
  for (const char of selector.trim()) {
    if (quote) { subject += char; if (char === quote) quote = ''; continue }
    if (char === '"' || char === "'") { quote = char; subject += char; continue }
    if (char === '(' || char === '[') depth++
    if (char === ')' || char === ']') depth--
    if (!depth && /[\s>+~]/.test(char)) subject = ''
    else subject += char
  }
  subject = withoutHas(subject)
  const contextClasses = cssClasses(selector.slice(0, selector.length - subject.length))
  const pseudoElement = subject.match(/::(before|after|marker)\b/)?.[1]
  const exclusions = [...subject.matchAll(/:not\(([^()]+)\)/g)]
    .filter(match => nestingDepth(subject.slice(0, match.index)) <= 0)
    .flatMap(match => match[1].split(',').map(value => value.trim().match(/^\.([\w-]+)$/)?.[1]))
  const classes = cssClasses(subject)
  // is-active 等通用状态名不能把无关的另一种组件认作同一控件。
  const identities = classes.filter(name => !/^(?:is|has)-/.test(name))
  const targetClasses = identities.length ? identities : classes
  const tag = subject.match(/^[a-z][\w-]*/i)?.[0]
  const selectorClasses = cssClasses(selector)
  const ancestorClasses = cssClasses(selector.slice(0, -subject.length))
  // 选择器预处理与目标节点无关；同一 CSS 规则只做一次，再逐个匹配真实消费者。
  return target => {
    // .cell 等通用名称只在表格上下文中受控，不能误伤指标条等独立组件的同名类。
    if (target.contexts && !globallyApplied
      && !contextClasses.some(name => target.contexts.includes(name))) return false
    // 装饰伪元素默认归组件几何；共享标题的装饰线等具名角色可显式纳入材质保护。
    if (pseudoElement && !target.role.pseudoElements?.includes(pseudoElement)) return false
    // 明确排除该角色的普通名称样式不属于覆盖；排除条件不能含组合器或其它状态。
    if (exclusions.some(name => target.exclusions.includes(name))) return false
    if (targetClasses.some(name => target.classes.includes(name))) return true
    // input/textarea 是库组件生成的真实内层，也须沿调用方别名追踪，不能只识别 .el-* 类。
    if (tag && target.role.innerTags?.includes(tag)
      && (!selectorClasses.length || ancestorClasses
        .some(name => [...target.classes, ...target.ancestors].includes(name)))) return true
    return !!tag && (tag === target.node.tag || tag === target.role.elementTag
      && target.role.tags?.some(name => canonicalTag(name) === canonicalTag(target.node.tag))) && (!selectorClasses.length
      || selectorClasses.some(name => target.ancestors.includes(name)))
  }
}

const controlWidthKinds = ['compact', 'short', 'medium', 'long', 'wide', 'fill']
const controlWidthProperties = /^(?:(?:min-|max-)?(?:width|inline-size)|flex(?:-basis)?|--app-control-inline-width)$/
const absoluteLength = /(?:^|[^\w-])[\d.]+(?:px|r?em|ch|ex|cm|mm|in|pt|pc)\b/i

function widthClassesOf(node) {
  const names = [...classesOf(node)]
  for (const prop of attributes(node, 'class').filter(prop => prop.type === 7)) {
    walkScript(scriptAst('width-class.ts', `(${attributeText(prop)})`), part => {
      if (ts.isPropertyAssignment(part) && !ts.isComputedPropertyName(part.name)) {
        names.push(part.name.getText().replace(/['"]/g, ''))
      }
    })
  }
  return [...new Set(names)]
}

/** :is/:where 的每个分支各自判断最终目标，不能把日期清空图标误认成日期外框。 */
function widthSelectorBranches(selector) {
  const match = /:(?:is|where)\(/.exec(selector)
  if (!match) return [selector]
  const start = match.index + match[0].length
  let end = start
  while (end < selector.length && nestingDepth(selector.slice(match.index, end + 1)) > 0) end++
  if (end >= selector.length) return [selector]
  return postcss.list.comma(selector.slice(start, end)).flatMap(branch =>
    widthSelectorBranches(selector.slice(0, match.index) + branch + selector.slice(end + 1)))
}

/** 容量与高度分别守卫；复用角色推导和选择器匹配，覆盖别名、根包装器及外部 CSS。 */
export function auditControlWidths(sources) {
  const baseRoles = designContracts.styleRoles.filter(role =>
    ['el-input', 'el-input-number', 'el-select', 'el-date-editor'].includes(role.className))
    .map(role => ({ ...role, tags: [...(role.tags ?? []), ...(role.className === 'el-select'
      ? ['StockCodeMultiSelect', 'StockOptionSelect', 'AssetProfileSelect'] : role.className === 'el-input'
        ? ['input', 'textarea'] : [])] }))
  const roles = inferStyleRoles(sources, baseRoles)
  const violations = []
  const prepared = sources.map(item => {
    const parts = sourceParts(item.file, item.source)
    // 模板使用 import 别名时仍以真实组件角色判断，不按变量名放行。
    const localRoles = roles.map(role => ({ ...role, tags: [...(role.tags ?? [])] }))
    const filterTags = new Set(['appfilterselect'])
    for (const script of parts.scripts) walkScript(scriptAst(item.file, script), node => {
      if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)
        || node.importClause?.isTypeOnly) return
      const module = node.moduleSpecifier.text
      const aliases = []
      if (module.endsWith('.vue') && node.importClause?.name) {
        aliases.push([module.split('/').at(-1).slice(0, -4), node.importClause.name.text])
      }
      const bindings = node.importClause?.namedBindings
      if (/^element-plus(?:\/|$)/.test(module) && bindings && ts.isNamedImports(bindings)) {
        for (const entry of bindings.elements) if (!entry.isTypeOnly) {
          aliases.push([(entry.propertyName ?? entry.name).text, entry.name.text])
        }
      }
      for (const [name, alias] of aliases) {
        if (canonicalTag(name) === 'appfilterselect') filterTags.add(canonicalTag(alias))
        for (const role of localRoles) {
          if (role.tags.some(tag => canonicalTag(tag) === canonicalTag(name))) role.tags.push(alias)
        }
      }
    })
    const targets = roleTargets(parts.template, localRoles).map(target => ({ ...target,
      classes: [...target.classes, ...widthClassesOf(target.node)],
    }))
    // 只有一个真实控件的透明包裹层不能成为固定宽度的旁路；多字段网格仍归布局所有者。
    const nodes = new Map()
    for (const target of targets) target.ancestorNodes.forEach((node, index, ancestors) => {
      nodes.set(node, ancestors.slice(0, index))
    })
    for (const [node, ancestors] of [...nodes].sort((a, b) => b[1].length - a[1].length)) {
      const elementChildren = node.children.filter(child => child.type === 1)
      if (elementChildren.length !== 1 || node.tag === 'template') continue
      const child = targets.find(target => target.node === elementChildren[0])
      if (child && !targets.some(target => target.node === node)) targets.push({
        ...child, node, classes: widthClassesOf(node), exclusions: staticClassesOf(node), ancestors: ancestors.flatMap(widthClassesOf),
      })
    }
    return { ...item, ...parts, targets, filterTags }
  })
  const externalTargets = prepared.flatMap(item => item.targets)
  for (const item of prepared) {
    const report = (where, detail) => violations.push(`${item.file}: ${where} 控件宽度${detail}`)
    const inspectDeclaration = (where, property, value, inline = false) => {
      if (!controlWidthProperties.test(property)) return
      // 百分比填充、零值收缩和 flex 排列属于容器布局；绝对容量必须来自公共 token。
      const privateVariable = /var\(/.test(value)
        && !/var\(--app-(?:control-(?:width-[\w-]+|inline-width)|select-panel-max-width)\b/.test(value)
      if (absoluteLength.test(value) || privateVariable || inline && /^(?:var|calc|min|max|clamp)\(/.test(value)) {
        report(where, `不得私设 ${property}: ${value}；使用语义档位或具名复合布局的公共容量 token`)
      }
    }
    const targets = item.file.endsWith('.css') ? externalTargets : item.targets
    const rootTargets = roles.map(role => ({ node: { tag: '' }, role,
      classes: roleClasses(role), exclusions: [], ancestors: [] }))
    for (const style of item.styles) postcss.parse(style.content).walkRules(rule => {
      const declarations = rule.nodes.filter(node => node.type === 'decl' && controlWidthProperties.test(node.prop))
      if (!declarations.length) return
      const selectors = rule.selectors.flatMap(widthSelectorBranches).map(selectorTargetMatcher)
      // 无本地实例的 :deep(.el-input) 同样受控，但装饰子元素不作为控件根。
      if (![...rootTargets, ...targets].some(target => selectors.some(matches => matches(target)))) {
        declarations.filter(decl => decl.prop === '--app-control-inline-width')
          .forEach(decl => inspectDeclaration(rule.selector, decl.prop, decl.value))
        return
      }
      declarations.forEach(decl => inspectDeclaration(rule.selector, decl.prop, decl.value))
    })
    for (const target of item.targets) {
      const node = target.node
      for (const prop of attributes(node, 'width')) {
        const value = attributeText(prop)
        if (prop.type === 6 && !controlWidthKinds.includes(value)) report(`<${node.tag}>`, `属性必须使用语义档位，收到 ${value}`)
        if (prop.type === 7) {
          const binding = (target.role.bindings ?? []).some(binding => binding.file === item.file
            && canonicalTag(binding.tag) === canonicalTag(node.tag) && binding.name === 'width'
            && binding.expression === value && binding.reason?.trim())
          if (!binding) report(`<${node.tag}>`, '动态 width 须由共享适配器的精确绑定契约承接')
        }
      }
      const filter = item.filterTags.has(canonicalTag(node.tag))
      const single = attributes(node, 'multiple').some(prop => prop.type === 7 && attributeText(prop) === 'false')
      if (filter && !single && (widthClassesOf(node).some(name => /^app-control-width-/.test(name))
        || attributes(node, 'width').length)) report(`<${node.tag}>`, '多选容量由标签数或数量模式持有，不得叠加宽度档位')
      for (const prop of attributes(node, 'style')) {
        const value = attributeText(prop)
        if (prop.type === 6) postcss.parse(`x{${value}}`).walkDecls(decl =>
          inspectDeclaration('<inline style>', decl.prop, decl.value, true))
        else {
          const binding = (target.role.bindings ?? []).some(binding => binding.file === item.file
            && canonicalTag(binding.tag) === canonicalTag(node.tag) && binding.name === 'style'
            && binding.expression === value && binding.reason?.trim())
          if (binding) continue
          const ast = scriptAst(item.file, `(${value})`)
          const expression = ast.statements[0]?.expression
          const object = expression && ts.isParenthesizedExpression(expression) ? expression.expression : expression
          if (!object || !ts.isObjectLiteralExpression(object)) {
            report('<dynamic style>', '不可静态确认，改用语义档位或具名复合布局')
            continue
          }
          for (const part of object.properties) {
            if (!ts.isPropertyAssignment(part) || ts.isComputedPropertyName(part.name)) {
              report('<dynamic style>', '不得通过展开或动态属性绕过容量检查')
              continue
            }
            const key = part.name.getText(ast).replace(/['"]/g, '').replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)
            if (controlWidthProperties.test(key)) report('<dynamic style>', `不得动态覆盖 ${key}；使用语义档位`)
          }
        }
      }
    }
  }
  return [...new Set(violations)]
}

export function auditSharedStyles(sources, roles = designContracts.styleRoles, { verifyOwners = false } = {}) {
  roles = inferStyleRoles(sources, roles)
  const violations = []
  const usedOwners = new Set()
  const prepared = sources.map(item => {
    const parts = sourceParts(item.file, item.source)
    return { ...item, ...parts, targets: roleTargets(parts.template, roles) }
  })
  const externalTargets = prepared.flatMap(item => item.targets)
  for (const item of prepared) {
    // all 会同时重置多个角色属性；不允许用通配选择器、普通结构节点或登记例外绕过。
    for (const style of item.styles) postcss.parse(style.content).walkDecls(decl => {
      if (decl.prop.toLowerCase() === 'all') violations.push(`${item.file}: ${decl.parent.selector ?? '<style>'} 禁止使用 all 重置共享样式`)
    })
    walkTemplate(item.template, node => {
      const names = new Set(['style', ...roles.flatMap(role => role.styleAttributes ?? [])])
      for (const prop of [...names].flatMap(name => attributes(node, name))) {
        const value = attributeText(prop)
        const reportReset = () => violations.push(`${item.file}: <${node.tag}> 禁止使用 all 重置共享样式`)
        if (prop.type === 6) postcss.parse(`x{${value}}`).walkDecls(decl => {
          if (decl.prop.toLowerCase() === 'all') reportReset()
        })
        else walkScript(scriptAst(item.file, `(${value})`), part => {
          if (ts.isPropertyAssignment(part) || ts.isShorthandPropertyAssignment(part)) {
            const name = ts.isComputedPropertyName(part.name) && ts.isStringLiteralLike(part.name.expression)
              ? part.name.expression.text : part.name.getText().replace(/['"]/g, '')
            if (name.toLowerCase() === 'all') reportReset()
          }
          if (ts.isStringLiteralLike(part) && /(?:^|;)\s*all\s*:/i.test(part.text)) reportReset()
        })
      }
    })
    const targets = (item.file.endsWith('.css') ? externalTargets : item.targets)
      .filter(target => roles.some(role => role.className === target.role.className))
    // 已登记的根角色也拦截仅有 :deep()/外部选择器、没有本地模板实例的覆盖。
    for (const role of roles.filter(role => role.owners)) {
      const scope = roles.find(candidate => candidate.className === role.within)
      const contexts = scope && !item.file.endsWith('.css') ? [
        ...roleClasses(scope),
        ...externalTargets.filter(target => target.role === scope).flatMap(target => [...target.classes, ...target.ancestors]),
      ] : undefined
      for (const name of roleClasses(role)) targets.push({
        node: { tag: '', props: [] }, role, classes: [name], exclusions: [name], ancestors: [], contexts,
      })
    }
    const report = (selector, property) => violations.push(`${item.file}: ${selector} 不得私设 ${property}；使用共享角色入口`)
    const allowed = (role, selector, property) => {
      if (property === 'all') return false
      if (!role.owners) return item.file === 'styles/global.css'
      return role.owners.some((owner, index) => {
        if (owner.file !== item.file || !owner.selectors.includes(selector)
          || !owner.properties.includes(property) || !owner.reason?.trim()) return false
        usedOwners.add(`${role.className}:${index}:${selector}:${property}`)
        return true
      })
    }
    const allowsBinding = (target, prop) => (target.role.bindings ?? []).some((binding, index) => {
      const name = prop.arg ? prop.arg.content : 'attrs'
      if (binding.file !== item.file || canonicalTag(binding.tag) !== canonicalTag(target.node.tag)
        || binding.name !== name || binding.expression !== attributeText(prop) || !binding.reason?.trim()) return false
      usedOwners.add(`${target.role.className}:binding:${index}`)
      return true
    })
    for (const style of item.styles) postcss.parse(style.content).walkRules(rule => {
      const selectors = rule.selectors.map(selectorTargetMatcher)
      for (const target of targets) {
        if (!selectors.some(matches => matches(target))) continue
        rule.walkDecls(decl => {
          if (protectedProperty(target.role, decl.prop) && !allowed(target.role, rule.selector, decl.prop)) report(rule.selector, decl.prop)
        })
      }
    })
    // 外部 CSS 借模板识别消费类，但绑定必须在模板所属文件校验，不能把 CSS 文件当成透传者。
    for (const target of item.targets) {
      // width 的值域由 auditControlWidths 校验；精确适配器绑定也须计入归属使用，
      // 否则合法的宽度透传会在下方被误判为失效登记。
      for (const prop of attributes(target.node, 'width').filter(prop => prop.type === 7)) {
        allowsBinding(target, prop)
      }
      for (const prop of (target.role.styleAttributes ?? ['style']).flatMap(name => attributes(target.node, name))) {
        if (prop.type === 6) postcss.parse(`x{${attributeText(prop)}}`).walkDecls(decl => {
          if (protectedProperty(target.role, decl.prop) && !allowed(target.role, '<inline style>', decl.prop)) report('<inline style>', decl.prop)
        })
        else {
          // 唯一适配器可以透传自身属性/计算几何，消费方不能借同名表达式获得授权。
          if (allowsBinding(target, prop)) continue
          const expression = attributeText(prop)
          if (!expression.trim().startsWith('{')) {
            report('<dynamic style>', '不可静态确认的样式绑定')
            continue
          }
          const ast = scriptAst(item.file, `(${expression})`)
          walkScript(ast, node => {
            if (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) {
              if (ts.isComputedPropertyName(node.name)) {
                report('<dynamic style>', '不可静态确认的样式属性名')
                return
              }
              const key = node.name.getText(ast).replace(/['"]/g, '').replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)
              if (protectedProperty(target.role, key)) report('<dynamic style>', key)
            }
            if (ts.isSpreadAssignment(node)) report('<dynamic style>', '展开样式')
          })
        }
      }
      for (const prop of target.node.props.filter(prop => prop.type === 7 && prop.name === 'bind' && !prop.arg)) {
        if (!allowsBinding(target, prop)) report('<v-bind>', '整包属性绑定')
      }
    }
  }
  if (verifyOwners) for (const role of roles) {
    for (const [index, binding] of (role.bindings ?? []).entries()) {
      if (!usedOwners.has(`${role.className}:binding:${index}`)) {
        violations.push(`${binding.file}: ${binding.tag} 的 ${role.className} ${binding.name} 绑定归属已失效`)
      }
    }
    for (const [index, owner] of (role.owners ?? []).entries()) {
      if (!owner.reason?.trim() || !owner.selectors.length || !owner.properties.length) {
        violations.push(`${role.className}: 样式持有者必须登记精确选择器、属性与语义依据`)
      }
      for (const selector of owner.selectors) for (const property of owner.properties) {
        if (!usedOwners.has(`${role.className}:${index}:${selector}:${property}`)) {
          violations.push(`${owner.file}: ${selector} 的 ${role.className}.${property} 样式归属登记已失效`)
        }
      }
    }
  }
  return [...new Set(violations)]
}

/** 运行时样式写入默认拒绝；主题、缩放、浮层和测量仅按目标、操作与属性授权。 */
export function auditRuntimeStyles(sources, owners = designContracts.runtimeStyleOwners ?? [], { verifyOwners = false } = {}) {
  const violations = []
  const used = new Set()
  const normalize = name => name.startsWith('--') ? name : name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)
  const unwrap = node => {
    while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)
      || ts.isTypeAssertionExpression(node) || ts.isNonNullExpression(node))) node = node.expression
    return node
  }
  const member = node => {
    node = unwrap(node)
    if (node && ts.isPropertyAccessExpression(node)) return { object: node.expression, key: node.name.text }
    if (node && ts.isElementAccessExpression(node)) return { object: node.expression,
      key: ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : null }
    return null
  }
  for (const { file, source } of sources) for (const script of sourceParts(file, source).scripts) {
    const ast = scriptAst(file, script)
    const aliases = new Map()
    const renderNames = new Set(['h', 'createVNode', 'createElementVNode'])
    const vueNamespaces = new Set()
    const remember = (name, value) => aliases.set(name, [...(aliases.get(name) ?? []), value])
    walkScript(ast, node => {
      if (ts.isImportDeclaration(node) && node.moduleSpecifier.text === 'vue') {
        const bindings = node.importClause?.namedBindings
        if (bindings && ts.isNamespaceImport(bindings)) vueNamespaces.add(bindings.name.text)
        if (bindings && ts.isNamedImports(bindings)) for (const entry of bindings.elements) {
          if (['h', 'createVNode', 'createElementVNode'].includes((entry.propertyName ?? entry.name).text)) renderNames.add(entry.name.text)
        }
      }
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) remember(node.name.text, node.initializer)
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
        && ts.isIdentifier(node.left)) remember(node.left.text, node.right)
    })
    const resolve = (node, seen = new Set()) => {
      node = unwrap(node)
      if (node && ts.isIdentifier(node) && aliases.get(node.text)?.length === 1 && !seen.has(node.text)) {
        return resolve(aliases.get(node.text)[0], new Set([...seen, node.text]))
      }
      return node
    }
    const styleRef = (node, seen = new Set()) => {
      node = unwrap(node)
      if (!node) return null
      if (ts.isIdentifier(node) && aliases.has(node.text) && !seen.has(node.text)) {
        return aliases.get(node.text).map(value => styleRef(value, new Set([...seen, node.text]))).find(Boolean) ?? null
      }
      const access = member(node)
      return access?.key === 'style' ? `${access.object.getText(ast)}.style` : null
    }
    const literal = node => {
      node = resolve(node)
      return node && ts.isStringLiteralLike(node) ? node.text : null
    }
    const report = (node, operation, target, properties = []) => {
      const expression = node.getText(ast)
      const keys = properties.map(normalize)
      const allowed = owners.some((owner, index) => {
        if (owner.file !== file || owner.operation !== operation || owner.target !== target || !owner.reason?.trim()) return false
        if (keys.includes('all')) return false
        if (owner.expression ? owner.expression !== expression
          : !keys.length || keys.some(key => !owner.properties?.includes(key))) return false
        used.add(`${index}:used`)
        for (const key of keys) used.add(`${index}:${key}`)
        return true
      })
      if (!allowed) violations.push(`${file}:${ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1} 未授权运行时样式 ${operation} ${target} ${keys.join(',') || '<动态/整包>'}；使用共享呈现或精确登记`)
    }
    const objectKeys = node => {
      node = resolve(node)
      if (!node || !ts.isObjectLiteralExpression(node)) return []
      const keys = []
      for (const property of node.properties) {
        if (!property.name || ts.isComputedPropertyName(property.name)) return []
        keys.push(property.name.getText(ast).replace(/['"]/g, ''))
      }
      return keys
    }
    const isStyleElement = node => {
      node = resolve(node)
      return node && ts.isCallExpression(node) && /(?:createElement|querySelector)$/.test(node.expression.getText(ast))
        && literal(node.arguments[0]) === 'style'
    }
    const styleProps = new Set(['style', ...designContracts.styleRoles.flatMap(role => role.styleAttributes ?? [])].map(canonicalTag))
    const inspectRenderProps = (node, target, anchor = node) => {
      const value = resolve(node)
      // h 的第二参也可承载纯文本、子节点或插槽；这些不是可变样式属性。
      if (value && (ts.isStringLiteralLike(value) || ts.isNumericLiteral(value)
        || ts.isArrayLiteralExpression(value) || ts.isArrowFunction(value) || ts.isFunctionExpression(value)
        || value.kind === ts.SyntaxKind.NullKeyword || value.getText(ast) === 'undefined')) return
      if (value && ts.isConditionalExpression(value)) {
        inspectRenderProps(value.whenTrue, target, anchor)
        inspectRenderProps(value.whenFalse, target, anchor)
      } else if (value && ts.isObjectLiteralExpression(value)) {
        for (const property of value.properties) {
          if (ts.isSpreadAssignment(property)) inspectRenderProps(property.expression, target, property)
          else if (property.name && (ts.isComputedPropertyName(property.name)
            || styleProps.has(canonicalTag(property.name.getText(ast).replace(/['"]/g, ''))))) report(property, 'renderStyle', target)
        }
      } else if (value) {
        report(anchor, 'renderProps', target)
      }
    }
    walkScript(ast, node => {
      const mutation = ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
        && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment ? node.left
        : ts.isDeleteExpression(node) ? node.expression
          : (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node))
            && [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.operator) ? node.operand : null
      if (mutation) {
        const access = member(mutation)
        const target = styleRef(access?.object)
        if (target) report(node, 'write', target, access.key ? [access.key] : [])
        else if (access?.key === 'style') report(node, 'replace', styleRef(mutation))
        else if (access?.key === 'adoptedStyleSheets') report(node, 'stylesheet', access.object.getText(ast))
        else if (access && ['textContent', 'innerHTML', 'innerText'].includes(access.key) && isStyleElement(access.object)) {
          report(node, 'stylesheet', access.object.getText(ast))
        }
      }
      if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && styleRef(node.initializer)) {
        if (node.name.elements.some(item => ['setProperty', 'removeProperty'].includes((item.propertyName ?? item.name).getText(ast)))) {
          report(node, 'extract', styleRef(node.initializer))
        }
      }
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
        const access = member(node.initializer)
        if (access && styleRef(access.object) && (access.key === null || ['setProperty', 'removeProperty'].includes(access.key))) {
          report(node, 'extract', styleRef(access.object))
        }
      }
      if ((ts.isReturnStatement(node) || ts.isPropertyAssignment(node)) && styleRef(node.expression ?? node.initializer)) {
        report(node, 'escape', styleRef(node.expression ?? node.initializer))
      }
      if (ts.isArrowFunction(node) && styleRef(node.body)) report(node, 'escape', styleRef(node.body))
      if (ts.isArrayLiteralExpression(node)) for (const element of node.elements) {
        if (styleRef(element)) report(element, 'escape', styleRef(element))
      }
      if (!ts.isCallExpression(node)) return
      const access = member(node.expression)
      const callee = resolve(node.expression)
      if (renderNames.has(callee?.getText(ast)) || access && vueNamespaces.has(access.object.getText(ast)) && renderNames.has(access.key)) {
        if (node.arguments[1]) inspectRenderProps(node.arguments[1], node.expression.getText(ast))
      }
      const target = access && styleRef(access.object)
      if (target) {
        if (['getPropertyValue', 'getPropertyPriority', 'item', 'toString'].includes(access.key)) return
        const key = literal(node.arguments[0])
        report(node, access.key ?? 'dynamicCall', target, key ? [key] : [])
        return
      }
      const attributeIndex = access?.key === 'setAttributeNS' ? 1 : 0
      const attributeName = literal(node.arguments[attributeIndex])?.toLowerCase() ?? null
      if (access && ['setAttribute', 'setAttributeNS', 'removeAttribute', 'toggleAttribute'].includes(access.key)
        && (attributeName === 'style' || attributeName === null)) {
        report(node, access.key, access.object.getText(ast))
        return
      }
      if (['Object.assign', 'Object.defineProperty', 'Object.defineProperties', 'Reflect.set', 'Reflect.deleteProperty'].includes(node.expression.getText(ast))
        && styleRef(node.arguments[0])) {
        const assignments = node.arguments.slice(1).map(objectKeys)
        report(node, node.expression.getText(ast), styleRef(node.arguments[0]),
          node.expression.getText(ast) === 'Object.assign' ? assignments.every(keys => keys.length) ? assignments.flat() : []
            : node.expression.getText(ast) === 'Object.defineProperties' ? objectKeys(node.arguments[1])
            : literal(node.arguments[1]) ? [literal(node.arguments[1])] : [])
        return
      }
      if (access && (['insertRule', 'deleteRule', 'addRule', 'replaceSync'].includes(access.key)
        || access.key === 'replace' && /(?:CSSStyleSheet|styleSheets|\.sheet\b)/.test(resolve(access.object)?.getText(ast) ?? '')
        || /(?:adoptedStyleSheets|styleSheets)/.test(access.object.getText(ast)))) {
        report(node, 'stylesheet', access.object.getText(ast))
        return
      }
      for (const argument of node.arguments) if (styleRef(argument)) report(node, 'escape', styleRef(argument))
    })
  }
  if (verifyOwners) for (const [index, owner] of owners.entries()) {
    if (!owner.reason?.trim() || !owner.target || !owner.operation || (!owner.expression && !owner.properties?.length)) {
      violations.push(`${owner.file}: 运行时样式授权必须登记目标、操作、属性或精确表达式以及依据`)
    }
    if (!used.has(`${index}:used`)) violations.push(`${owner.file}: ${owner.target} ${owner.operation} 运行时样式授权已失效`)
    if (!owner.expression) for (const property of owner.properties ?? []) {
      if (!used.has(`${index}:${property}`)) violations.push(`${owner.file}: ${owner.target}.${property} 运行时样式授权已失效`)
    }
  }
  return [...new Set(violations)]
}

// 只剥离完整 var()，并列写死的其它颜色仍须检查。
function withoutVariables(value) {
  let result = ''
  for (let index = 0; index < value.length; index++) {
    if (value.slice(index, index + 4) !== 'var(') { result += value[index]; continue }
    let depth = 1
    index += 4
    while (index < value.length && depth) {
      if (value[index] === '(') depth++
      if (value[index] === ')') depth--
      index++
    }
    index--
  }
  return result
}
const colorLiteral = /#[\da-f]{3,8}\b|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\s*\(|\b(?:white|black|red|blue|green|yellow|orange|purple|gray|grey)\b/i
const colorProperty = /^(?:color|background(?:-.+)?|border(?:-.+)?|outline(?:-.+)?|(?:box|text)-shadow|fill|stroke|accent-color|caret-color|--.+)$/

function inThemeFallback(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isCallExpression(parent) && parent.expression.getText() === 'chartCssVariable'
      && parent.arguments[0] && ts.isStringLiteralLike(parent.arguments[0])
      && parent.arguments[0].text.startsWith('--')) return true
  }
  return false
}

/** 颜色源按精确声明登记；普通 CSS、模板绑定、TS 对象与运行时样式使用同一判据。 */
export function auditColorSources(sources, exceptions = designContracts.colorExceptions) {
  const violations = []
  const used = new Set()
  const allowed = (file, selector, property, value) => {
    const key = exceptions.findIndex(entry => entry.file === file && entry.selector === selector
      && entry.property === property && (entry.values ?? [entry.value]).includes(value) && entry.reason?.trim())
    if (key >= 0) used.add(`${key}:${value}`)
    return key >= 0
  }
  for (const { file, source } of sources) {
    const parts = sourceParts(file, source)
    const inspect = (selector, property, value) => {
      let remainder = withoutVariables(value)
      // 与主题色混合的中性黑白是调色运算，不是第二套语义色板。
      if (value.includes('var(') && /(?:color-mix|gradient)\(/.test(value)) remainder = remainder.replace(/\b(?:white|black)\b/g, '')
      if (!colorProperty.test(property) || !colorLiteral.test(remainder)) return
      if (file === 'styles/global.css' && property.startsWith('--') && !/^--(?:market-|score-|app-(?:warning|danger))/.test(property)) return
      if (allowed(file, selector, property, value)) return
      violations.push(`${file}: ${selector} ${property}: ${value} 含私有颜色；使用主题 token 或登记精确图形例外`)
    }
    for (const style of parts.styles) postcss.parse(style.content).walkDecls(decl => {
      inspect(decl.parent.selector ?? '', decl.prop, decl.value)
    })
    walkTemplate(parts.template, node => {
      for (const prop of attributes(node, 'style')) {
        if (prop.type === 6) postcss.parse(`x{${attributeText(prop)}}`).walkDecls(decl => inspect('<inline style>', decl.prop, decl.value))
        else {
          const ast = scriptAst(file, `(${attributeText(prop)})`)
          walkScript(ast, item => {
            if (ts.isStringLiteralLike(item) && colorLiteral.test(item.text)) inspect('<dynamic style>', 'color', item.text)
          })
        }
      }
    })
    // token 定义是唯一色板；业务脚本及 tooltip 字符串也不能平行维护色值。
    if (['layout/presets.ts', 'layout/themeSurfaces.ts'].includes(file)) continue
    for (const script of parts.scripts) {
      const ast = scriptAst(file, script)
      walkScript(ast, node => {
        if (!(ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node))
          || !colorLiteral.test(node.text) || inThemeFallback(node)) return
        // 文案/选择器不是颜色；纯色字符串和 HTML 内联样式才纳入色值检查。
        if (/^(?:#[\da-f]{3,8}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\s*\([^<>]+\)|white|black|red|blue|green|yellow|orange|purple|gray|grey)$/i.test(node.text)) {
          let symbol = ''
          for (let parent = node.parent; parent; parent = parent.parent) {
            if (ts.isFunctionDeclaration(parent) && parent.name) { symbol = parent.name.text; break }
            if (ts.isVariableDeclaration(parent) && parent.name) symbol = parent.name.getText(ast)
          }
          inspect(`<script:${symbol}>`, 'color', node.text)
        } else for (const match of node.text.matchAll(/(?:color|background(?:-color)?|border(?:-color)?)\s*:\s*([^;"'<>]+)/g)) {
          inspect('<script style>', 'color', match[1])
        }
      })
    }
  }
  // 全树执行才拒绝过期例外；单文件小夹具不承担全树清单完整性。
  if (sources.some(item => item.file === 'styles/global.css')) exceptions.forEach((entry, index) => {
    for (const value of entry.values ?? [entry.value]) {
      if (!used.has(`${index}:${value}`)) violations.push(`${entry.file}: 颜色例外未命中，须删除或精确校准 ${entry.selector} ${entry.property}: ${value}`)
    }
  })
  return [...new Set(violations)]
}

export function renderDesignContract() {
  return [
    '<!-- design-contracts:start -->',
    '状态与组件入口的机器事实源为 `frontend/scripts/design-contracts.json`；本段由 `npm run check:contracts:docs` 核对，禁止在段外重复定义这些列表状态。',
    '基础列表使用 `.app-interaction-list-item`，需要明确条目边界时显式叠加 `.app-interaction-list-item--outlined`；样式唯一入口为 `styles/global.css`。',
    ...Object.entries(designContracts.listTokens).map(([key, value]) => `共享变量 \`${key}\` = \`${value}\`。`),
    '',
    '| 状态 | 共享声明 |', '|---|---|',
    ...designContracts.listStates.map(state => `| ${state.name} | ${Object.entries(state.declarations).map(([key, value]) => `\`${key}: ${value}\``).join('；')}${state.forbidden?.length ? `；不得覆盖 ${state.forbidden.map(key => `\`${key}\``).join('、')}` : ''} |`),
    '',
    '基础与描边列表的边框占位和圆角由共享入口维护，共同消费选中浅底、键盘焦点、禁用/加载守卫及减少动画偏好，不浮起。描边列表变体仅显式接入时启用，当前由方案选择器承接筛选、评分、买卖方案；角色与字典候选保留基础列表形态。图标候选使用紧凑选择角色 `.app-interaction-choice--outlined`，由共享选择状态承接边界、主色选中和焦点。消费方通过共享扩展点表达差异，不得私写状态配方。',
    '<!-- design-contracts:end -->',
  ].join('\n')
}

export function auditDesignStateContract(css, design) {
  const violations = []
  const root = postcss.parse(css)
  for (const [property, value] of Object.entries(designContracts.listTokens)) {
    const matches = []
    root.walkDecls(property, decl => { matches.push(decl) })
    if (matches.length !== 1 || matches[0].parent.selector !== ':root' || matches[0].value !== value) {
      violations.push(`global.css: ${property} 必须由唯一根级列表契约定义`)
    }
  }
  const knownSelectors = new Set(designContracts.listStates.map(state => state.selector))
  root.walkRules(rule => {
    if (!cssClasses(rule.selector).some(name => ['app-interaction-list-item', 'app-interaction-list-item--outlined'].includes(name))) return
    rule.walkDecls(decl => {
      if (protectedProperty(designContracts.styleRoles[0], decl.prop) && !knownSelectors.has(rule.selector)) {
        violations.push(`global.css: ${rule.selector} 的 ${decl.prop} 未进入唯一列表状态契约`)
      }
    })
  })
  for (const state of designContracts.listStates) {
    const matches = []
    root.walkRules(rule => { if (rule.selector === state.selector) matches.push(rule) })
    if (matches.length !== 1) { violations.push(`global.css: ${state.name} 必须有唯一状态声明`); continue }
    if (state.media && !(matches[0].parent.type === 'atrule' && matches[0].parent.name === 'media'
      && matches[0].parent.params === state.media)) violations.push(`global.css: ${state.name} 媒体条件与契约不一致`)
    const declarations = Object.fromEntries(matches[0].nodes.filter(node => node.type === 'decl').map(node => [node.prop, node.value]))
    for (const [property, value] of Object.entries(state.declarations)) {
      if (declarations[property] !== value) violations.push(`global.css: ${state.name} ${property} 与状态契约不一致`)
    }
    for (const property of state.forbidden ?? []) if (property in declarations) violations.push(`global.css: ${state.name} 不得覆盖 ${property}`)
  }
  let section
  try {
    section = markdownSection(design, 'design-contracts')
  } catch (error) {
    return [...violations, `DESIGN.md: ${error.message}`]
  }
  if (section.block !== renderDesignContract()) violations.push('DESIGN.md: 列表状态声明与机器契约不一致')
  const rest = section.replaceBody('')
  if (rest.includes('.app-interaction-list-item')) violations.push('DESIGN.md: 列表状态只能在唯一契约区定义，段外请引用锚点')
  return violations
}

/** 无底文字命令与图标、菜单状态各由共享入口维护，防止透明化误伤状态反馈。 */
export function auditButtonStates(css) {
  const rules = []
  postcss.parse(css).walkRules(rule => { rules.push(rule) })
  const violations = []
  const declarations = rule => Object.fromEntries((rule?.nodes ?? [])
    .filter(node => node.type === 'decl').map(node => [node.prop, node.value]))
  const text = rules.filter(rule => rule.selector.includes('.el-button.is-text:not(.is-has-bg, .app-row-actions-menu__item,'))
  if (text.length !== 1 || ['--app-button-hover-bg', '--app-button-pressed-bg']
    .some(key => declarations(text[0])[key] !== 'transparent')) {
    violations.push('buttonStates.css: 普通无底文字命令悬浮/按下必须透明，并隔离显式 bg 和菜单项')
  }
  // 中性与语义文字共用按下规则；色相不取决于正文色，主题只切换加深/提亮方向。
  if (declarations(rules.find(rule => rule.selector === ':root'))['--app-button-text-state-target'] !== 'var(--el-color-black)'
    || declarations(rules.find(rule => rule.selector === "html[data-layout-mode='dark']"))['--app-button-text-state-target'] !== 'var(--el-color-white)') {
    violations.push('buttonStates.css: 文字命令状态色必须白天向黑加深、夜间向白提亮')
  }
  const textState = declarations(text[0])
  if (textState['--app-button-hover-text'] !== 'var(--app-button-tone)'
    || textState['--app-button-pressed-text'] !== 'color-mix(in srgb, var(--app-button-tone) 80%, var(--app-button-text-state-target))') {
    violations.push('buttonStates.css: 中性文字命令悬浮必须使用纯主色，按下统一增强 20%')
  }
  const semanticTextSelector = 'html[data-layout-preset] .el-button.is-text:where(.el-button--primary, .el-button--success, .el-button--warning, .el-button--danger, .is-tone-primary, .is-tone-success, .is-tone-warning, .is-tone-danger):not(.is-has-bg, .app-row-actions-menu__item, .app-interaction-target, .app-interaction-trigger, .app-interaction-choice)'
  const semanticText = rules.filter(rule => rule.selector === semanticTextSelector)
  if (semanticText.length !== 1 || declarations(semanticText[0])['--app-button-hover-text']
    !== 'color-mix(in srgb, var(--app-button-tone) 88%, var(--app-button-text-state-target))') {
    violations.push('buttonStates.css: 语义文字命令悬浮统一增强 12%，不得影响 bg、菜单或专用交互角色')
  }
  const icon = rules.filter(rule => rule.selector === 'html[data-layout-preset] .app-icon-button:not([data-close-size])')
  if (icon.length !== 1 || declarations(icon[0])['--app-button-hover-bg'] !== 'var(--app-icon-hover-bg)'
    || declarations(icon[0])['--app-button-pressed-bg'] !== 'var(--app-icon-pressed-bg)') {
    violations.push('buttonStates.css: 图标悬浮/按下须消费共享轻量反馈，关闭角色独立')
  }
  const selected = rules.find(rule => rule.selector.includes(".app-icon-button:is([aria-pressed='true'], [aria-expanded='true'], .is-open)"))
  if (declarations(selected)['--app-button-rest-bg'] !== 'var(--app-interaction-selected-background)') {
    violations.push('buttonStates.css: 图标选中/展开必须保留状态底色')
  }
  return violations
}

/** link 必须声明导航意图，避免只为透明外观把执行命令写成链接。 */
function navigationViolation(node, navigation, rowAdapter) {
  const target = attributes(node, 'data-navigation')[0]
  const field = staticClassesOf(node).includes('app-table-field-link')
  const content = node.children.filter(child => child.type !== 3 && (child.type !== 2 || child.content.trim()))
  const isRight = child => child.type === 1 && canonicalTag(child.tag) === 'arrowright'
  const icons = content.filter(child => isRight(child) || (child.type === 1
    && canonicalTag(child.tag) === 'elicon' && child.children.some(isRight)))
  if (attributes(node, 'icon').some(p => attributeText(p) === 'ArrowRight')) {
    return '右箭头只能放在导航文字之后'
  }
  const literal = content.some(child => child.type === 2 && /[>›»→↗＞]\s*$/.test(child.content))
  if (literal) return '导航箭头不能用文字拼接'
  if (field || rowAdapter) {
    if (target || icons.length) return '表格字段与行操作不加方向标'
    return
  }
  if (!target) {
    if (navigation) return '导航链接须声明 data-navigation 去向'
    const next = attributes(node, 'data-step').some(p => p.type === 6 && attributeText(p) === 'next')
    if (icons.length && !next) return '普通命令不加导航箭头'
    return
  }
  const value = attributeText(target)
  if (target.type === 6 && ['local', 'back'].includes(value)) {
    if (icons.length) return '页内导航与返回不加右箭头'
    if (value === 'back') {
      const left = attributes(node, 'icon').some(p => p.type === 7 && attributeText(p) === 'ArrowLeft')
      const slot = content.find(child => child.type === 1 && child.tag === 'template'
        && child.props.some(p => p.type === 7 && p.name === 'slot' && p.arg?.content === 'icon'))
      if (!left && !slot?.children.some(child => child.type === 1 && canonicalTag(child.tag) === 'elicon'
        && child.children.some(icon => icon.type === 1 && canonicalTag(icon.tag) === 'arrowleft'))) {
        return '返回来源须前置 ArrowLeft'
      }
    }
    return
  }
  if (target.type === 6 && value !== 'page') return '未知导航去向'
  const icon = icons[0]
  if (icons.length !== 1 || icon !== content.at(-1) || canonicalTag(icon.tag) !== 'elicon'
    || !staticClassesOf(icon).includes('el-icon--right')
    || !attributes(icon, 'aria-hidden').some(p => p.type === 6 && attributeText(p) === 'true')) {
    return '跨页导航须在文字末尾放置一个装饰性 ArrowRight'
  }
  const condition = icon.props.find(prop => prop.type === 7 && prop.name === 'if')
  if (target.type === 7 ? condition?.exp?.content !== `${value} === 'page'` : condition) {
    return '右箭头必须与跨页去向同步'
  }
}

export function auditButtonKinds(sources) {
  const violations = []
  for (const { file, source } of sources) {
    const { template } = sourceParts(file, source)
    if (!template) continue
    walkTemplate(template, node => {
      if (canonicalTag(node.tag) === 'routerlink') {
        const error = navigationViolation(node, true, false)
        if (error) violations.push(`${file}:${node.loc.start.line} ${error}`)
        return
      }
      if (!['el-button', 'ElButton'].includes(node.tag)) return
      const links = attributes(node, 'link')
      const texts = attributes(node, 'text')
      const kind = attributes(node, 'data-button-kind')
      const navigation = kind.some(prop => prop.type === 6 && attributeText(prop) === 'navigation')
      const rowAdapter = file === 'components/AppRowActions.vue'
        && links.length === 1 && texts.length === 1
        && links.every(prop => prop.type === 7 && attributeText(prop) === "action.kind === 'navigation'")
        && texts.every(prop => prop.type === 7 && attributeText(prop) === "action.kind !== 'navigation'")
        && kind.some(prop => prop.type === 7 && attributeText(prop) === "action.kind ?? 'command'")
      if (links.length && (links.some(prop => prop.type === 7) ? !rowAdapter : !navigation)) {
        violations.push(`${file}:${node.loc.start.line} link 必须显式声明 data-button-kind="navigation"；普通命令使用 text`)
      } else if (navigation && (!links.length || texts.length)) {
        violations.push(`${file}:${node.loc.start.line} 导航角色须使用 link，不能混用 text`)
      } else {
        const error = navigationViolation(node, navigation, rowAdapter)
        if (error) violations.push(`${file}:${node.loc.start.line} ${error}`)
      }
    })
  }
  return violations
}

/** 消息时序归根级 Provider；与 ElMessageBox 等确认对话框的关闭策略分开。 */
export function auditMessagePolicy(sources) {
  const violations = []
  for (const { file, source } of sources) {
    const { template, scripts } = sourceParts(file, source)
    const elements = [], bindings = [], handlers = []
    if (template) walkTemplate(template, node => {
      elements.push(node)
      for (const prop of node.props) {
        if (prop.type !== 7 || !prop.exp?.content) continue
        if (prop.name === 'bind' && (!prop.arg || prop.arg.content === 'message')) bindings.push(prop)
        if (prop.name === 'on') handlers.push(prop.exp.content)
      }
    })
    const bindingNames = new Map(bindings.map((prop, index) => [prop, `__message_binding_${index}`]))
    const script = [...scripts,
      ...bindings.map(prop => `const ${bindingNames.get(prop)} = (${prop.exp.content});`),
      ...handlers.map((value, index) => `function __message_handler_${index}($event) { ${value}\n }`),
    ].join('\n')
    if (!script && !elements.length) continue
    const name = resolve(frontendRoot, 'src', `${file}.message-policy.ts`)
    const ast = scriptAst(name, script)
    // 只绑定本文件，不读依赖、不做类型诊断；复用 TS 的词法作用域，避免手写变量表
    // 将不同函数的同名 options 或被参数遮蔽的 ElMessage 混为一谈。
    const options = { noLib: true, noResolve: true }
    const host = ts.createCompilerHost(options)
    host.getSourceFile = path => path === name ? ast : undefined
    const checker = ts.createProgram([name], options, host).getTypeChecker()
    const values = new Map()
    const syntheticNames = new Set(bindingNames.values())
    walkScript(ast, node => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && syntheticNames.has(node.name.text)) {
        values.set(node.name.text, node.initializer)
      }
    })
    const valueOf = (node, seen = new Set()) => {
      if (!node || seen.has(node)) return node
      seen.add(node)
      if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) {
        return valueOf(node.expression, seen)
      }
      if (ts.isIdentifier(node)) {
        const declaration = checker.getSymbolAtLocation(node)?.declarations?.[0]
        return declaration && ts.isVariableDeclaration(declaration) && declaration.initializer
          ? valueOf(declaration.initializer, seen) : declaration ?? node
      }
      return node
    }
    const importOf = declaration => {
      let parent = declaration
      while (parent && !ts.isImportDeclaration(parent)) parent = parent.parent
      return parent && !parent.importClause?.isTypeOnly ? parent.moduleSpecifier.text : ''
    }
    const keyOf = node => {
      const key = node && (ts.isComputedPropertyName(node) ? valueOf(node.expression) : node)
      return key?.text
    }
    const originOf = (node, seen = new Set()) => {
      node = valueOf(node)
      if (!node || seen.has(node)) return ''
      seen.add(node)
      if (ts.isImportSpecifier(node) && !node.isTypeOnly) {
        const imported = (node.propertyName ?? node.name).text
        if (importOf(node) === 'element-plus') return imported
        if (importOf(node) === '@/utils/messagePolicy' && imported === 'APP_MESSAGE_POLICY') return 'policy'
      }
      if (ts.isNamespaceImport(node) && importOf(node) === 'element-plus') return 'namespace'
      if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const base = originOf(node.expression, seen)
        const key = ts.isPropertyAccessExpression(node) ? node.name.text : keyOf(node.argumentExpression)
        return base === 'namespace' ? key : base === 'ElMessage' ? 'ElMessage' : ''
      }
      if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
        const base = originOf(node.parent.parent.initializer, seen)
        return base === 'namespace' ? keyOf(node.propertyName ?? node.name)
          : base === 'ElMessage' ? 'ElMessage' : ''
      }
      return ''
    }
    const propertiesOf = (node, seen = new Set()) => {
      node = valueOf(node)
      if (!node || seen.has(node)) return []
      seen.add(node)
      if (!ts.isObjectLiteralExpression(node)) return [{ key: null, node }]
      return node.properties.flatMap(prop => ts.isSpreadAssignment(prop)
        ? propertiesOf(prop.expression, seen)
        : [{ key: keyOf(prop.name), node: prop, value: prop.initializer ?? prop.name }])
    }
    const providerTags = new Set(['el-config-provider', 'ElConfigProvider'])
    walkScript(ast, node => {
      if ((ts.isVariableDeclaration(node) || ts.isImportSpecifier(node))
        && ts.isIdentifier(node.name) && originOf(node.name) === 'ElConfigProvider') providerTags.add(node.name.text)
      if ((ts.isNamespaceImport(node) || ts.isVariableDeclaration(node))
        && ts.isIdentifier(node.name) && originOf(node.name) === 'namespace') providerTags.add(`${node.name.text}.ElConfigProvider`)
      if (!ts.isCallExpression(node) || originOf(node.expression) !== 'ElMessage') return
      for (const prop of propertiesOf(node.arguments[0])) {
        if (!['duration', 'showClose'].includes(prop.key)) continue
        const line = ast.getLineAndCharacterOfPosition(prop.node.getStart()).line + 1
        violations.push(`${file}:${line} ElMessage 的 ${prop.key} 必须由全局消息策略统一控制`)
      }
    })
    let rootPolicies = 0
    for (const node of elements) {
      if (!providerTags.has(node.tag)) continue
      for (const prop of node.props) {
        if (prop.type === 6 && prop.name === 'message') {
          violations.push(`${file}:${node.loc.start.line} 消息策略必须绑定全局策略对象`)
          continue
        }
        if (!bindingNames.has(prop)) continue
        const expression = values.get(bindingNames.get(prop))
        const properties = prop.arg ? [{ key: 'message', value: expression }]: propertiesOf(expression)
        for (const entry of properties) {
          if (entry.key === null) {
            violations.push(`${file}:${node.loc.start.line} Provider 批量绑定必须可静态确认，不得隐式覆盖消息策略`)
          } else if (entry.key === 'message') {
            if (file === 'App.vue' && originOf(entry.value) === 'policy') rootPolicies++
            else violations.push(`${file}:${node.loc.start.line} 消息策略只能由 App.vue 的 APP_MESSAGE_POLICY 提供`)
          }
        }
      }
    }
    if (file === 'App.vue' && rootPolicies !== 1) violations.push('App.vue: 必须唯一绑定全局 APP_MESSAGE_POLICY')
  }
  return [...new Set(violations)]
}

export function auditDesignContracts(sources = designSources(), design = readFileSync(join(frontendRoot, '../DESIGN.md'), 'utf8')) {
  return [
    ...auditControlWidths(sources),
    ...auditComponentEntries(sources), ...auditStyleComponents(sources, undefined, undefined, { verifyRegistry: true }),
    ...auditSharedStyles(sources, designContracts.styleRoles, { verifyOwners: true }), ...auditRuntimeStyles(sources, undefined, { verifyOwners: true }), ...auditColorSources(sources),
    ...auditButtonKinds(sources),
    ...auditMessagePolicy(sources),
    ...auditButtonStates(sources.find(item => item.file === 'styles/buttonStates.css')?.source ?? ''),
    ...auditDesignStateContract(sources.find(item => item.file === 'styles/global.css')?.source ?? '', design),
  ]
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const violations = process.argv.includes('--docs') ? auditDesignStateContract(
    readFileSync(join(frontendRoot, 'src/styles/global.css'), 'utf8'), readFileSync(join(frontendRoot, '../DESIGN.md'), 'utf8'),
  ) : auditDesignContracts()
  if (violations.length) { console.error(violations.join('\n')); process.exitCode = 1 }
  else console.log('共享入口、状态样式、颜色来源与列表状态文档契约检查通过。')
}
