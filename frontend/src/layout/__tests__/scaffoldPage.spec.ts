import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SCRIPT = fileURLToPath(new URL('../../../scripts/scaffold-page.mjs', import.meta.url))

describe('新页面脚手架响应式交付', () => {
  it('生成独立待验收标记、可换行操作栏，并同步布局、路由和 DESIGN 登记', () => {
    // 在独立仓库夹具中执行真实 CLI，防止脚手架测试改写当前工作区。
    const repo = mkdtempSync(join(tmpdir(), 'ai-stocks-scaffold-'))
    const frontend = join(repo, 'frontend')
    for (const dir of ['scripts', 'src/views', 'src/layout', 'src/router']) {
      mkdirSync(join(frontend, dir), { recursive: true })
    }
    copyFileSync(SCRIPT, join(frontend, 'scripts/scaffold-page.mjs'))
    copyFileSync(join(dirname(SCRIPT), 'check-page-index.mjs'), join(frontend, 'scripts/check-page-index.mjs'))
    symlinkSync(join(dirname(SCRIPT), '../node_modules'), join(frontend, 'node_modules'), 'dir')
    writeFileSync(join(frontend, 'src/layout/pageRegistry.ts'), `const REGISTRY: unknown[] = [
  { pageKey: 'old', label: '原页面', path: '/old', archetype: 'detail', layout: { editable: [], slots: [] } }
]
export const PAGE_REGISTRY = REGISTRY
function densityKnob() { return { path: 'density' } }
function singleColumn() { return {} }
`)
    writeFileSync(join(frontend, 'src/router/index.ts'), "export const routes = [\n  { path: '/:pathMatch(.*)*', redirect: '/' },\n]\n")
    writeFileSync(join(repo, 'DESIGN.md'), '<!-- page-registry:start -->\n<!-- page-registry:end -->\n')
    try {
      execFileSync(process.execPath, [join(frontend, 'scripts/scaffold-page.mjs'),
        '--pageKey', 'research', '--label', '研究页', '--archetype', 'list'], { cwd: frontend })
      const source = readFileSync(join(frontend, 'src/views/ResearchView.vue'), 'utf8')
      expect(source).toContain('responsive-review-pending')
      // 删除业务占位后响应式待验收标记仍存在，两个门禁互不替代。
      expect(source.replaceAll('data-scaffold-placeholder', '')).toContain('responsive-review-pending')
      expect(source).toContain('<LayoutHost :layout="effective">')
      expect(source).toContain('flex-wrap: wrap')
      expect(source).toContain('min-width: 0')
      const registry = readFileSync(join(frontend, 'src/layout/pageRegistry.ts'), 'utf8')
      expect(registry).toContain("responsiveProfile: 'single-column'")
      expect(registry).toContain('responsive: singleColumn()')
      const routes = readFileSync(join(frontend, 'src/router/index.ts'), 'utf8')
      expect(routes).toContain("name: 'research'")
      expect(routes.indexOf("name: 'research'")).toBeLessThan(routes.indexOf('/:pathMatch'))
      const design = join(repo, 'DESIGN.md')
      const generated = readFileSync(design, 'utf8')
      expect(generated).toContain('| `research` | 研究页 `/research`')
      expect(generated).toContain('原页面 `/old`')
      const sync = (...args: string[]) => execFileSync(process.execPath,
        [join(frontend, 'scripts/check-page-index.mjs'), ...args], { cwd: frontend, stdio: 'pipe' })
      sync()
      writeFileSync(design, generated.replace('原页面', '错误的名称'))
      expect(() => sync()).toThrow(/docs:pages/)
      sync('--write')
      expect(readFileSync(design, 'utf8')).toBe(generated)
      for (const invalid of ['', generated + generated, '<!-- page-registry:end --><!-- page-registry:start -->']) {
        writeFileSync(design, invalid)
        expect(() => sync('--write')).toThrow(/索引标记/)
        expect(readFileSync(design, 'utf8')).toBe(invalid)
      }
    } finally {
      rmSync(repo, { recursive: true, force: true })
    }
  }, 30000)
})
