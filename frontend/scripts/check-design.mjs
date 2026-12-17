import { spawnSync } from 'node:child_process'
import { designSources, frontendRoot, unreachableVueFiles } from './design-source.mjs'

// 构建、普通测试与 CI 共同使用，门禁只扫描本地源码，不连接后端或改动数据库。
const unreachable = unreachableVueFiles(designSources())
if (unreachable.length) {
  console.error('以下 Vue 文件从 src/main.ts 不可达，请核对生产入口或清理废弃组件：')
  console.error(unreachable.join('\n'))
  process.exit(1)
}
console.log('生产 Vue 组件可达性检查通过。')

for (const name of ['page-index', 'typography', 'css-variables', 'table-headers', 'settings-structure', 'close-controls', 'tooltips', 'scrollbars', 'borders', 'control-rows', 'numbers', 'contracts', 'design-consistency', 'responsive']) {
  const scripts = { tooltips: 'tooltip-contract', contracts: 'design-contracts', responsive: 'responsive-inventory' }
  const result = spawnSync(process.execPath, [`scripts/check-${scripts[name] ?? name}.mjs`], {
    cwd: frontendRoot, stdio: 'inherit',
  })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
