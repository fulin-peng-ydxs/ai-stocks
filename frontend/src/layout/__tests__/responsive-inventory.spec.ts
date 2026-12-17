import { escapeTableCell, tableRows } from '../../../scripts/markdown-section.mjs'
import { FULL_SOURCE_AUDIT_TIMEOUT_MS } from './helpers/fullSourceAudit'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PAGE_REGISTRY } from '../pageRegistry'
import { designSources } from '../../../scripts/design-source.mjs'
import { responsiveQueries, syncResponsiveInventory } from '../../../scripts/check-responsive-inventory.mjs'

const root = resolve(__dirname, '../../../..')
const inventory = readFileSync(resolve(root,
  'agent-works/configurable-layout-system/responsive-components.md'), 'utf8')
const start = '<!-- responsive-components:start -->'
const end = '<!-- responsive-components:end -->'
const table = '| 文件 | 查询原文（去重） | 行为 / 恢复入口 | 直接消费方 |\n|---|---|---|---|'
const sample = (rows = '') => `说明保持\n${start}\n\n${table}\n${rows}\n${end}\n尾部保持\n`
const source = (file = 'Probe.vue', css = '') => ({ file, source: `<template><div /></template><style>${css}</style>` })
const row = '| `frontend/src/Probe.vue` | 无自身 CSS 查询 | 委托宿主内滚，保留草稿。 | 未检出直接导入 |\n'

describe('响应式组件清单覆盖契约', () => {
  it('每个登记页面及登录页均有独立检查记录', () => {
    const report = readFileSync(resolve(root,
      'agent-works/configurable-layout-system/responsive-pages.md'), 'utf8')
    const sections = report.split(/^## 逐页清单\s*$/m)
    expect(sections).toHaveLength(2)
    const section = sections[1]!.split(/^## /m)[0]!
    const recorded = tableRows(section, 5).map(([route]) => route!.replaceAll('`', ''))
    expect(recorded.length).toBe(new Set(recorded).size)
    expect([...recorded].sort()).toEqual([...PAGE_REGISTRY.map(page => escapeTableCell(page.path)), '/login'].sort())
  })

  it('允许转义竖线，拒绝多列或缺失尾分隔符', () => {
    const header = '| 路由 | 日期 | 输入 | 结果 | 缺口 |\n|---|---|---|---|---|\n'
    const valid = '| /demo | 11-15 | A\\|B | 通过 | 未保存 |'
    expect(tableRows(header + valid, 5)[0]?.[2]).toBe('A\\|B')
    for (const extra of [' 额外列', ' 额外列 |']) {
      expect(() => tableRows(header + valid + extra, 5)).toThrow()
    }
  })

  it('生产文件与 CSS 查询一致，人工说明不得留空或待补充', () => {
    expect(syncResponsiveInventory(inventory, designSources()).violations).toEqual([])
  }, FULL_SOURCE_AUDIT_TIMEOUT_MS)

  it('同步查询保留人工说明与表外内容，重复执行不改写', () => {
    const inputs = [source('Probe.vue', '@container pane (max-width: 720px) { div { display: block; } }')]
    const result = syncResponsiveInventory(sample(row), inputs)
    expect(result.violations).not.toEqual([])
    expect(result.document).toBe(sample(row.replace('无自身 CSS 查询', '`@container pane (max-width: 720px)`')))
    expect(syncResponsiveInventory(result.document, inputs)).toEqual({ document: result.document, violations: [] })
    expect(syncResponsiveInventory(result.document, [source()]).document).toBe(sample(row))
  })

  it('从导入方目录解析直接消费，支持别名、懒加载和增删，排除纯类型和字符串', () => {
    const inputs = [
      source(),
      { file: 'views/Parent.vue', source: `<script setup lang="ts">
        import { default as Child } from '../Probe.vue'
        import Again from '@/Probe.vue'
      </script>` },
      { file: 'router/index.ts', source: "const page = () => import('@/Probe.vue')" },
      { file: 'types.ts', source: "import type Probe from './Probe.vue'; import { type Foo } from './Probe.vue'" },
      { file: 'comment.ts', source: "// import Probe from './Probe.vue'" },
    ]
    const parent = '| `frontend/src/views/Parent.vue` | 无自身 CSS 查询 | 内容自然换行。 | 未检出直接导入 |\n'
    const original = sample(row + parent)
    const updated = syncResponsiveInventory(original, inputs)
    expect(updated.violations).toHaveLength(1)
    expect(updated.document).toBe(sample(row.replace('未检出直接导入', 'Parent、router/index.ts') + parent))
    expect(syncResponsiveInventory(updated.document, inputs).violations).toEqual([])
    expect(syncResponsiveInventory(updated.document, [source(), source('views/Parent.vue')]).document).toBe(original)
  })

  it('说明可包含转义分隔符，未转义的额外列拒绝写回', () => {
    const valid = sample(row.replace('保留草稿', 'A\\|B'))
    expect(syncResponsiveInventory(valid, [source()]).document).toBe(valid)
    expect(() => syncResponsiveInventory(sample(row.replace('保留草稿', 'A | B')), [source()])).toThrow()
  })

  it('新增文件产生待补充项，删除文件移除旧登记，不伪造行为', () => {
    const result = syncResponsiveInventory(sample(row), [source('New.vue')])
    expect(result.document).not.toContain('frontend/src/Probe.vue')
    expect(result.document).toContain('frontend/src/New.vue')
    expect(result.document).toContain('待补充适配行为与恢复入口')
    expect(syncResponsiveInventory(result.document, [source('New.vue')]).violations).toHaveLength(1)
  })

  it('拒绝缺失/重复 marker、重复登记、坏行及空人工说明', () => {
    for (const document of ['正文', `${sample(row)}${start}`, `${end}${start}`, sample(row + row), sample('坏行\n')]) {
      expect(() => syncResponsiveInventory(document, [source()])).toThrow()
    }
    expect(() => syncResponsiveInventory(sample(row), [])).toThrow()
    expect(syncResponsiveInventory(sample(row.replace('委托宿主内滚，保留草稿。', '')), [source()]).violations).toHaveLength(1)
  })

  it('解析真实样式查询，忽略注释和脚本字符串并对多 style 去重', () => {
    const css = '@media (max-width: 720px) { div { color: red; } }'
    const input = `<script setup>const note = '@media (max-width: 1px) {}'</script>
      <template><div /></template><style>/* @media (max-width: 2px) {} */${css}</style>
      <style scoped>${css}@container pane (width < 600px) { div {} }</style>`
    expect(responsiveQueries('Probe.vue', input)).toEqual(['@media (max-width: 720px)', '@container pane (width < 600px)'])
    expect(() => responsiveQueries('Probe.vue', '<style>div {</style>')).toThrow()
  })
})
