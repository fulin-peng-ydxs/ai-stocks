#!/usr/bin/env node
import ts from 'typescript'
import { readPages, syncPageIndex } from './check-page-index.mjs'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = resolve(root, '..')

const ARCHETYPES = new Set(['list', 'master-detail', 'dashboard', 'form', 'detail', 'workbench', 'wizard'])
const DEFAULT_SLOTS = {
  list: [
    ['filter', 'filter-bar', 'action'],
    ['table', 'data-table', 'main', 'grow'],
  ],
  'master-detail': [
    ['toolbar', 'filter-bar', 'action'],
    ['list', 'data-table', 'main'],
    ['detail', 'detail', 'main'],
  ],
  dashboard: [
    ['kpi', 'kpi-grid', 'main'],
    ['chart', 'chart', 'main'],
  ],
  form: [['form', 'form', 'main']],
  detail: [['detail', 'detail', 'main']],
  workbench: [
    ['toolbar', 'toolbar', 'action'],
    ['body', 'section', 'main'],
  ],
  wizard: [['steps', 'steps', 'main']],
}

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (!arg.startsWith('--')) continue
    const key = arg.slice(2)
    if (key === 'dry-run' || key === 'help') out[key] = true
    else out[key] = argv[++i]
  }
  return out
}

function usage() {
  return `Usage:
  npm run scaffold-page -- --pageKey research --label "研究页" --archetype list --route /research --view ResearchView

Options:
  --pageKey     Registry key, kebab-case recommended. Required.
  --label       Menu/page label. Required.
  --archetype   One of: ${[...ARCHETYPES].join(', ')}. Required.
  --route       Vue route path. Defaults to /<pageKey>.
  --view        View component name without .vue. Defaults to PascalCase(pageKey) + View.
  --slots       CSV id:component:region[:grow], for example filter:filter-bar:action,table:data-table:main:grow.
  --dry-run     Print planned files without writing.
`
}

function pascalCase(value) {
  return value.split(/[-_:]+/).filter(Boolean).map((part) => part[0].toUpperCase() + part.slice(1)).join('')
}

function parseSlots(archetype, raw) {
  const rows = raw
    ? raw.split(',').map((item) => item.split(':').map((part) => part.trim()))
    : DEFAULT_SLOTS[archetype]
  return rows.map(([id, component, region, flag], index) => {
    if (!id || !component || !region) throw new Error(`Invalid slot spec: ${[id, component, region, flag].filter(Boolean).join(':')}`)
    return { id, component, region, grow: flag === 'grow', order: index + 1 }
  })
}

function slotLine(slot) {
  const grow = slot.grow ? ', growMain: true' : ''
  return `        { id: '${slot.id}', component: '${slot.component}', region: '${slot.region}'${grow}, order: ${slot.order} },`
}

function responsiveProfile(archetype) {
  if (archetype === 'dashboard') return 'safe-reflow'
  if (archetype === 'workbench' || archetype === 'master-detail') return 'mixed-panel'
  return 'single-column'
}

function hasAction(slots) {
  return slots.some((slot) => slot.region === 'action')
}

function viewTemplate({ pageKey, label, slots }) {
  const hasActionSlot = slots.some((slot) => slot.region === 'action')
  const mainSlots = slots.filter((slot) => slot.region === 'main')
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
 * 完成 DESIGN.md §8 和 page-template.md「响应式设计」后替换本段：
 * - 核心内容 / 次要内容及其承载组件；不适用项写理由。
 * - 窄宽、低高度、宽屏的触发条件、降级方式与滚动归属。
 * - 复用组件及保留筛选、选择、草稿和恢复展开的行为。
 * - 关键视口实测结果与验证方式；未验证时保留 pending 标记。
 * 本标记独立于业务占位，未完成响应式复核时契约测试拒绝交付。
 */
const settingsOpen = ref(false)
const menuPageTitle = useMenuPageTitle({ fallback: '${label}' })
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
} = useRemoteLayoutConfig(pageLayout)

const drawerConfig = { knobs: layoutKnobs, valueOf, sourceOf, layerValuesOf, setKnob, componentValueOf, setComponentKnob, componentSourceOf, componentLayerValuesOf, componentAllowedLayers }
</script>

<template>
  <LayoutHost :layout="effective">
${hasActionSlot ? `    <template #action>
      <section class="page-toolbar">
        <h2 class="app-page-title">{{ menuPageTitle }}</h2>
        <PageSettingsTrigger @click="settingsOpen = true" />
      </section>
    </template>` : ''}
${mainSlots.map((slot) => `    <template #${mainSlots.length === 1 ? 'main' : slot.id}>
      <AppStateBlock
        data-scaffold-placeholder
        state="empty"
        title="待接入 ${slot.id} 业务内容"
        description="接入真实组件和 ready / loading / empty / error 四态后删除脚手架占位标记"
      />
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

function registryEntry({ pageKey, label, route, archetype, slots }) {
  return `  {
    pageKey: '${pageKey}',
    label: '${label}',
    path: '${route}',
    archetype: '${archetype}',
    responsiveProfile: '${responsiveProfile(archetype)}',
    supportsComponentConfig: false,
    layout: {
      pageKey: '${pageKey}',
      archetype: '${archetype}',
      hasActionRegion: ${hasAction(slots)},
      density: 'standard',
      responsive: singleColumn(),
      slots: [
${slots.map(slotLine).join('\n')}
      ],
      editable: [densityKnob()],
    },
  },
`
}

function routeEntry({ route, pageKey, label, viewFile }) {
  return `  {
    path: '${route}',
    name: '${pageKey}',
    component: () => import('@/views/${viewFile}'),
    meta: { title: '${label}' },
  },
`
}

// 按声明结构定位，不把说明注释当作插入标记。
function insertEntry(source, name, entry) {
  const file = ts.createSourceFile('entries.ts', source, ts.ScriptTarget.Latest)
  const array = file.statements.filter(ts.isVariableStatement)
    .flatMap(statement => [...statement.declarationList.declarations])
    .find(declaration => declaration.name.getText(file) === name)?.initializer
  if (!array || !ts.isArrayLiteralExpression(array)) throw new Error(`找不到 ${name} 数组`)
  if (name === 'routes') {
    const fallback = array.elements.find(item => ts.isObjectLiteralExpression(item) &&
      item.properties.some(prop => ts.isPropertyAssignment(prop) && prop.name.getText(file) === 'path'
        && ts.isStringLiteral(prop.initializer) && prop.initializer.text === '/:pathMatch(.*)*'))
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
  const route = args.route ?? `/${pageKey}`
  const viewName = args.view ?? `${pascalCase(pageKey)}View`
  const viewFile = `${viewName}.vue`
  const slots = parseSlots(archetype, args.slots)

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
  if (routerSource.includes(`name: '${pageKey}'`)) throw new Error(`pageKey already exists in router: ${pageKey}`)
  // 落盘前验证三个目标，避免定位失败时只写入部分文件。
  const registry = insertEntry(registrySource, 'REGISTRY', registryEntry({ pageKey, label, route, archetype, slots }))
  const router = insertEntry(routerSource, 'routes', routeEntry({ route, pageKey, label, viewFile }))
  const design = syncPageIndex(designSource, [...pages, {
    pageKey, label, path: route, archetype,
    layout: { editable: [{ path: 'density' }], slots: slots.map(slot => ({ ...slot, growMain: slot.grow })) },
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

  writeFileSync(files.view, viewTemplate({ pageKey, label, slots }), 'utf-8')
  writeFileSync(files.registry, registry)
  writeFileSync(files.router, router)
  writeFileSync(files.design, design)
  console.log(plan.join('\n'))
}

await main()
