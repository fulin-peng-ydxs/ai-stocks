#!/usr/bin/env node
import ts from 'typescript'
import { createRouterMatcher } from 'vue-router'
import { compileScript, parse } from '@vue/compiler-sfc'
import { runnerImport } from 'vite'
import { readPages, syncPageIndex } from './check-page-index.mjs'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = resolve(root, '..')

const { module: { ARCHETYPE_PRESETS, createLayout, ensureSettingsDrawer } } = await runnerImport(
  join(root, 'src/layout/archetypes.ts'), { root, configFile: false },
)
const { module: { assertLayout } } = await runnerImport(
  join(root, 'src/layout/validator.ts'), { root, configFile: false },
)
const ARCHETYPES = new Set(Object.keys(ARCHETYPE_PRESETS))

function parseArgs(argv) {
  const options = new Set(['pageKey', 'label', 'archetype', 'route', 'view', 'slots'])
  const out = Object.create(null)
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const key = arg.slice(2)
    const flag = key === 'dry-run' || key === 'help'
    if (!arg.startsWith('--') || (!flag && !options.has(key))) throw new Error(`未知参数：${arg}`)
    if (key in out) throw new Error(`重复参数：${arg}`)
    if (flag) out[key] = true
    else {
      const value = argv[++i]
      if (!value?.trim() || value.startsWith('--')) throw new Error(`${arg} 缺少参数值`)
      out[key] = value
    }
  }
  return out
}

// 标签同时进入 Vue 脚本和 TS 文件，避免字符串引号、反斜线或结束标签破坏源码。
function labelLiteral(label) {
  return JSON.stringify(label).replaceAll('<', '\\u003c')
}

// 与现有路由表的单引号格式一致，正则反斜线和引号由 TS 转义。
function routeLiteral(path) {
  return ts.createPrinter().printNode(ts.EmitHint.Expression, ts.factory.createStringLiteral(path, true))
}

function usage() {
  return `Usage:
  npm run scaffold-page -- --pageKey research --label "研究页" --archetype list --route /research --view ResearchView

Options:
  --pageKey     1–80 ASCII letters, digits, :, _ or -. Required.
  --label       Menu/page label. Required.
  --archetype   One of: ${[...ARCHETYPES].join(', ')}. Required.
  --route       Absolute Vue Router path, e.g. '/research/:code?'. Defaults to /<pageKey> (literal colons).
  --view        View component name without .vue. Defaults to PascalCase(pageKey) + View.
  --slots       CSV id:component:region[:grow], for example filter:filter-bar:action,table:data-table:main:grow.
  --dry-run     Print planned files without writing.
`
}

function pascalCase(value) {
  return value.split(/[-_:]+/).filter(Boolean).map((part) => part[0].toUpperCase() + part.slice(1)).join('')
}

function initialLayout(archetype, pageKey, raw) {
  const layout = createLayout(archetype, pageKey)
  if (raw !== undefined) {
    layout.slots = raw.split(',').map((item, index) => {
      const parts = item.split(':').map(part => part.trim())
      const [id, component, region, flag] = parts
      if (!component || !['action', 'main', 'overlay'].includes(region)
        || parts.length > 4 || (flag !== undefined && flag !== 'grow')) {
        throw new Error(`Invalid slot spec: ${item}`)
      }
      if (component === 'settings-drawer' && (id !== 'settings' || region !== 'overlay')) {
        throw new Error('设置抽屉由脚手架自动补登，显式声明时请用 settings:settings-drawer:overlay')
      }
      return { id, component, region, ...(flag === 'grow' && { growMain: true }), order: index + 1 }
    })
    // 替换 slot 时不继承原实例的可编辑字段。
    layout.editable = layout.editable.filter(knob => !knob.path.startsWith('slots.'))
  }
  if (!layout.slots.some(slot => slot.region === 'main')) throw new Error('页面至少需要一个主区组件')
  // 页面标题与设置入口须有承载区，即使业务原型本身没有操作区。
  if (!layout.slots.some(slot => slot.region === 'action')) {
    let id = 'pageHeader'
    while (layout.slots.some(slot => slot.id === id)) id += 'Bar'
    layout.slots.unshift({ id, component: 'toolbar', region: 'action', order: 1 })
  }
  layout.hasActionRegion = true
  ensureSettingsDrawer(layout)
  assertLayout(layout)
  return layout
}

function responsiveProfile(archetype) {
  if (archetype === 'dashboard') return 'safe-reflow'
  if (archetype === 'workbench' || archetype === 'master-detail') return 'mixed-panel'
  return 'single-column'
}

function viewTemplate({ pageKey, label, layout }) {
  const mainSlots = layout.slots.filter(slot => slot.region === 'main' && !slot.parentId)
  // LayoutHost 的普通滚动区只渲染一个 #main，重排或混合主区按 id 分发。
  const named = mainSlots.length > 1 && (layout.responsive.allowReflow || mainSlots.some(slot => slot.growMain))
  return `<script setup lang="ts">
import { ref } from 'vue'
import AppStateBlock from '@/components/AppStateBlock.vue'
import PageSettingsDrawer from '@/components/PageSettingsDrawer.vue'
import PageSettingsTrigger from '@/components/PageSettingsTrigger.vue'
import LayoutHost from '@/layout/components/LayoutHost.vue'
import { getPageLayout } from '@/layout'
import { useMenuPageTitle } from '@/composables/useMenuPageTitle'
import { useRemoteLayoutConfig } from '@/composables/useRemoteLayoutConfig'

/**
 * responsive-review-pending
 * 完成 DESIGN.md §8 和 page-template.md §2 后替换本段：
 * - 核心内容 / 次要内容及其承载组件；不适用项写理由。
 * - 窄宽、低高度、宽屏的触发条件、降级方式与滚动归属。
 * - 复用组件及保留筛选、选择、草稿和恢复展开的行为。
 * - 关键视口实测结果与验证方式；未验证时保留 pending 标记。
 * 本标记独立于业务占位，未完成响应式复核时契约测试拒绝交付。
 */
const settingsOpen = ref(false)
const menuPageTitle = useMenuPageTitle({ fallback: ${labelLiteral(label)} })
const pageLayout = getPageLayout('${pageKey}')
const {
  effective,
  knobs: layoutKnobs,
  setKnob,
  valueOf,
  sourceOf,
  layerValuesOf,
  isDirty: layoutDirty,
  resetAll: resetLayout,
  componentValueOf,
  setComponentKnob,
  componentSourceOf,
  componentLayerValuesOf,
  componentAllowedLayers,
  saveRemoteUserConfig,
} = useRemoteLayoutConfig(pageLayout)

const drawerConfig = {
  knobs: layoutKnobs, valueOf, sourceOf, layerValuesOf, setKnob,
  componentValueOf, setComponentKnob, componentSourceOf, componentLayerValuesOf,
  componentAllowedLayers, save: saveRemoteUserConfig,
}
</script>

<template>
  <LayoutHost :layout="effective" :component-value-of="componentValueOf">
    <template #action>
      <section class="page-toolbar">
        <h2 class="app-page-title">{{ menuPageTitle }}</h2>
        <PageSettingsTrigger @click="settingsOpen = true" />
      </section>
    </template>
${(named ? mainSlots.map(slot => [slot]) : [mainSlots]).map(group => `    <template #${named ? group[0].id : 'main'}>
${group.map(slot => `      <AppStateBlock
        data-scaffold-placeholder
        state="empty"
        title="待接入 ${slot.id} 业务内容"
        description="接入真实组件和 ready / loading / empty / error 四态后删除脚手架占位标记"
      />`).join('\n')}
    </template>`).join('\n')}
    <template #overlays>
      <PageSettingsDrawer
        v-model="settingsOpen"
        :title="\`\${menuPageTitle}设置\`"
        page-key="${pageKey}"
        :config="drawerConfig"
        :dirty="layoutDirty"
        @reset="resetLayout"
      />
    </template>
  </LayoutHost>
</template>

<style scoped>
.page-toolbar {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  min-width: 0;
  justify-content: space-between;
  gap: var(--app-space-3);
}
</style>
`
}

function registryEntry({ pageKey, label, route, archetype, layout }) {
  return `  {
    pageKey: '${pageKey}',
    label: ${labelLiteral(label)},
    path: ${routeLiteral(route)},
    archetype: '${archetype}',
    responsiveProfile: '${responsiveProfile(archetype)}',
    supportsComponentConfig: false,
    layout: ${JSON.stringify(layout, null, 2).replaceAll('\n', '\n    ')},
  },
`
}

function routeEntry({ route, pageKey, label, viewFile }) {
  return `  {
    path: ${routeLiteral(route)},
    name: '${pageKey}',
    component: () => import('@/views/${viewFile}'),
    meta: { title: ${labelLiteral(label)} },
  },
`
}

function routeField(item, key) {
  if (!ts.isObjectLiteralExpression(item)) throw new Error('无法静态校验路由声明')
  const prop = item.properties.find(prop => ts.isPropertyAssignment(prop) && prop.name.text === key)
  if (!prop && key === 'name') return undefined
  if (!prop || !ts.isStringLiteralLike(prop.initializer)) throw new Error(`路由 ${key} 须为字符串字面量`)
  return prop.initializer.text
}

// 路径语法由安装的 Vue Router 解析。对参数填入占位值后再检查 URL，
// 避免把可选标记或正则里的反斜线、问号误当成非法路径。
function routePattern(path) {
  const invalid = () => { throw new Error('路由必须为绝对页面路径，不能含查询、片段或越界路径段') }
  if (!path.startsWith('/') || /[\s\x00-\x1f\x7f]/.test(path) || path.endsWith('\\')) invalid()
  // Router 会静默丢弃空参数名和多余转义，不能让生成的地址偏离声明。
  const outsidePatterns = path.replace(/\((?:\\.|[^\\)])*\)/g, '').replaceAll('\\:', '')
  if (/:(?!\w)|\\|\?[^/?]*=/.test(outsidePatterns)) invalid()
  const matcher = createRouterMatcher([{ path, component: {} }], {}).getRoutes()[0]
  const params = Object.fromEntries(matcher.keys.map(({ name }) => [name, 'value']))
  if (Object.keys(params).length !== matcher.keys.length) throw new Error('路由参数名不能重复')
  const url = matcher.stringify(params)
  if (/\/\/|[?#\\]|%2f|%5c/i.test(url) || url.split('/').some(segment =>
    /^(\.|%2e){1,2}$/i.test(segment))) invalid()
  // 默认匹配忽略大小写，正则转义如 \D 和 \d 不能互换。
  return matcher.re.source.replace(/\\.|[A-Z]/g, token => token.length === 1 ? token.toLowerCase() : token)
}

function parseEntries(source, name) {
  const file = ts.createSourceFile(name + '.ts', source, ts.ScriptTarget.Latest)
  if (file.parseDiagnostics.length) throw new Error(`${name} 语法错误：${file.parseDiagnostics[0].messageText}`)
  return file
}

// 按声明结构定位，不把说明注释当作插入标记。
function insertEntry(source, name, entry, target) {
  const file = parseEntries(source, name)
  const array = file.statements.filter(ts.isVariableStatement)
    .flatMap(statement => [...statement.declarationList.declarations])
    .find(declaration => declaration.name.getText(file) === name)?.initializer
  if (!array || !ts.isArrayLiteralExpression(array)) throw new Error(`找不到 ${name} 数组`)
  if (name === 'routes') {
    const pattern = routePattern(target.route)
    let fallback
    for (const item of array.elements) {
      const path = routeField(item, 'path')
      if (routeField(item, 'name') === target.pageKey || routePattern(path) === pattern) {
        throw new Error(`重复的路由名称或路径：${target.pageKey} / ${target.route}`)
      }
      if (path === '/:pathMatch(.*)*') fallback = item
    }
    if (!fallback) throw new Error('找不到兜底路由')
    return source.slice(0, fallback.pos) + '\n' + entry.trimEnd() + source.slice(fallback.pos)
  }
  const last = array.elements.at(-1)
  const index = last && !array.elements.hasTrailingComma ? last.end : array.end - 1
  const prefix = source.slice(0, index).trimEnd() + (index === last?.end ? ',' : '')
  return prefix + '\n' + entry + source.slice(index)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log(usage())
    return
  }
  const pageKey = args.pageKey
  const label = args.label
  const archetype = args.archetype
  if (!pageKey || !label || !ARCHETYPES.has(archetype)) throw new Error(usage())
  const route = args.route ?? `/${pageKey.replaceAll(':', '\\:')}`
  const layout = initialLayout(archetype, pageKey, args.slots)
  const stem = pascalCase(pageKey)
  const viewName = args.view ?? `${/^\d/.test(stem) ? 'Page' : ''}${stem}View`
  if (!/^[A-Za-z_]\w*$/.test(viewName)) throw new Error('--view 须为组件名，不能包含路径或扩展名')
  const viewFile = `${viewName}.vue`

  const view = viewTemplate({ pageKey, label, layout })
  const { descriptor, errors } = parse(view, { filename: viewFile })
  if (errors.length) throw errors[0]
  compileScript(descriptor, { id: viewName, inlineTemplate: true })
  const files = {
    view: join(root, 'src/views', viewFile),
    registry: join(root, 'src/layout/pageRegistry.ts'),
    router: join(root, 'src/router/index.ts'),
    design: join(repoRoot, 'DESIGN.md'),
  }
  if (existsSync(files.view)) throw new Error(`View already exists: ${files.view}`)
  const registrySource = readFileSync(files.registry, 'utf-8')
  const routerSource = readFileSync(files.router, 'utf-8')
  const designSource = readFileSync(files.design, 'utf-8')
  const pages = await readPages(root)
  if (pages.some(page => page.pageKey === pageKey || page.path === route)) {
    throw new Error(`重复的 pageKey 或路由: ${pageKey} / ${route}`)
  }
  // 落盘前验证三个目标，避免定位失败时只写入部分文件。
  const registry = insertEntry(registrySource, 'REGISTRY', registryEntry({ pageKey, label, route, archetype, layout }))
  const target = { route, pageKey, label, viewFile }
  const router = insertEntry(routerSource, 'routes', routeEntry(target), target)
  parseEntries(registry, 'REGISTRY')
  parseEntries(router, 'routes')
  const design = syncPageIndex(designSource, [...pages, {
    pageKey, label, path: route, archetype,
    layout,
  }])

  const plan = [
    `create ${files.view}`,
    `insert registry entry into ${files.registry}`,
    `insert route ${route} into ${files.router}`,
    `insert DESIGN.md page registry row`,
    `optional backend endpoint: create one under backend/api/ when this page needs server data`,
  ]
  if (args['dry-run']) {
    console.log(plan.join('\n'))
    return
  }

  writeFileSync(files.view, view, { flag: 'wx' })
  writeFileSync(files.registry, registry)
  writeFileSync(files.router, router)
  writeFileSync(files.design, design)
  console.log(plan.join('\n'))
}

await main()
