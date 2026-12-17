import { escapeTableCell, markdownSection } from './markdown-section.mjs'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runnerImport } from 'vite'

// 直接读取运行时注册结果，包含工厂生成的页面和启动时补登的嵌套槽。
export async function readPages(root) {
  const { module } = await runnerImport(join(root, 'src/layout/pageRegistry.ts'), {
    root, configFile: false, resolve: { alias: { '@': join(root, 'src') } },
  })
  return module.PAGE_REGISTRY
}

export function syncPageIndex(source, pages) {
  const section = markdownSection(source, 'page-registry')
  if (!pages.length || new Set(pages.map(page => page.pageKey)).size !== pages.length) {
    throw new Error('注册表为空或 pageKey 重复')
  }
  const lines = [
    '| pageKey | 页面与路由 | 原型 | 可编辑项 | 组件清单 |',
    '|---|---|---|---|---|',
  ]
  for (const { pageKey, label, path, archetype, layout } of pages) {
    const knobs = layout.editable.map(item => `\`${item.path}\``).join(' / ') || '—'
    const slots = layout.slots.filter(slot => slot.component !== 'settings-drawer').map(slot =>
      `${slot.parentId ? 'nested' : slot.region}:\`${slot.component}${slot.growMain ? '(growMain)' : ''}\``)
    const title = label.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('`', '&#96;')
    const cells = [`\`${pageKey}\``, `${title} \`${path}\``, `\`${archetype}\``, knobs, slots.join(' / ') || '—']
    lines.push('| ' + cells.map(escapeTableCell).join(' | ') + ' |')
  }
  return section.replaceBody(['', ...lines, ''].join('\n'))
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const path = join(root, '../DESIGN.md')
  const source = readFileSync(path, 'utf8')
  const expected = syncPageIndex(source, await readPages(root))
  if (source !== expected) {
    if (!process.argv.includes('--write')) throw new Error('页面索引已过期，请在 frontend 执行 npm run docs:pages')
    writeFileSync(path, expected)
  }
}
