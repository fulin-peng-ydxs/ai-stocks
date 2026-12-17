import { markdownSection, tableRows } from '../../../scripts/markdown-section.mjs'
import { execFileSync } from 'node:child_process'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createRouterMatcher } from 'vue-router'
import ts from 'typescript'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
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
    for (const name of ['archetypes', 'components', 'componentSchemas', 'schema', 'validator']) {
      copyFileSync(join(dirname(SCRIPT), `../src/layout/${name}.ts`), join(frontend, `src/layout/${name}.ts`))
    }
    copyFileSync(SCRIPT, join(frontend, 'scripts/scaffold-page.mjs'))
    for (const dependency of ['check-page-index.mjs', 'markdown-section.mjs']) {
      copyFileSync(join(dirname(SCRIPT), dependency), join(frontend, 'scripts', dependency))
    }
    symlinkSync(join(dirname(SCRIPT), '../node_modules'), join(frontend, 'node_modules'), 'dir')
    writeFileSync(join(frontend, 'src/layout/pageRegistry.ts'), `const REGISTRY: unknown[] = [
  { pageKey: 'old', label: '原页面', path: '/old', archetype: 'detail', layout: { editable: [], slots: [] } }
]
export const PAGE_REGISTRY = REGISTRY
`)
    writeFileSync(join(frontend, 'src/router/index.ts'), `export const routes = [
  { path: "/login", name: "login", component: () => import('@/views/LoginView.vue') },
  { path: '/old-login', redirect: '/login' },
  { path: '/stocks/:code', name: 'stock' },
  { path: '/archive/:date?', name: 'archive' },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]
`)
    writeFileSync(join(repo, 'DESIGN.md'), '<!-- page-registry:start -->\n<!-- page-registry:end -->\n')
    try {
      execFileSync(process.execPath, [join(frontend, 'scripts/scaffold-page.mjs'),
        '--pageKey', 'research', '--label', '研究页', '--archetype', 'list'], { cwd: frontend })
      const compile = (view: string) => {
        const filename = `${view}.vue`
        const code = readFileSync(join(frontend, 'src/views', filename), 'utf8')
        const { descriptor, errors } = parse(code, { filename })
        expect(errors).toEqual([])
        compileScript(descriptor, { id: view, inlineTemplate: true })
        return code
      }
      const source = compile('ResearchView')
      expect(source).toContain('responsive-review-pending')
      // 删除业务占位后响应式待验收标记仍存在，两个门禁互不替代。
      expect(source.replaceAll('data-scaffold-placeholder', '')).toContain('responsive-review-pending')
      expect(source).toContain('<LayoutHost :layout="effective" :component-value-of="componentValueOf">')
      expect(source).toContain('save: saveRemoteUserConfig')
      for (const prop of ['componentAllowedLayers', 'componentLayerValuesOf']) {
        expect(source.match(/const drawerConfig = \{([^}]*)\}/)?.[1]).toContain(prop)
      }
      expect(source).toContain('class="app-page-title"')
      expect(source).toContain("import { useMenuPageTitle } from '@/composables/useMenuPageTitle'")
      expect(source).toContain('useMenuPageTitle({ fallback: "研究页" })')
      expect(source).toContain('{{ menuPageTitle }}')
      expect(source).toContain('gap: var(--app-space-3)')
      expect(source).toContain('AppStateBlock')
      expect(source).toContain('data-scaffold-placeholder')
      expect(source).not.toMatch(/\.page-toolbar h1\s*\{[\s\S]*?font-size\s*:/)
      expect(source).not.toMatch(/\bgap\s*:\s*\d+px/)
      expect(source).toContain('flex-wrap: wrap')
      expect(source).toContain('min-width: 0')
      const registry = readFileSync(join(frontend, 'src/layout/pageRegistry.ts'), 'utf8')
      expect(registry).toContain("responsiveProfile: 'single-column'")
      expect(registry).toContain('slots.table.minH')
      expect(registry).toContain('紧凑')
      expect(registry).toContain('settings-drawer')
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
      const scaffold = (key: string, view: string, ...args: string[]) => {
        execFileSync(process.execPath, [join(frontend, 'scripts/scaffold-page.mjs'),
          '--pageKey', key, '--label', '示例', '--archetype', key, '--view', view, ...args], { cwd: frontend, stdio: 'pipe' })
        return compile(view)
      }
      // 拒绝不合规布局和宿主保留插槽，不得留下任何半成品。
      const snapshot = () => [design, join(frontend, 'src/layout/pageRegistry.ts'), join(frontend, 'src/router/index.ts')]
        .map(path => readFileSync(path, 'utf8'))
      const before = snapshot()
      const invalidSlots: [string, string, string][] = [
        ['dashboard', 'perf:kpi-grid:main,results:data-table:main:grow', 'reflow.nonReflowable'],
        ['dashboard', 'plot:chart:main:grow,stats:kpi-grid:main', 'reflow.growMain'],
        ['list', 'table:data-table:main:grow,aux:chart:overlay:grow', 'slot.growMain.inOverlay'],
        ['list', 'settings:data-table:main:grow', 'slot.id.duplicate'],
        ['list', 'a'.repeat(81) + ':data-table:main:grow', '插槽 id'],
        ['list', 'panel:settings-drawer:overlay,table:data-table:main:grow', '设置抽屉'],
        ['list', 'table:data-table:other', 'Invalid slot spec'],
      ]
      for (const id of ['action', 'footer', 'overlays']) {
        invalidSlots.push(['workbench', `${id}:kpi-grid:main,table:data-table:main:grow`, '保留插槽'])
      }
      for (const [archetype, slots, reason] of invalidSlots) {
        expect(() => scaffold(archetype, 'InvalidView', '--slots', slots)).toThrow(reason)
        expect(existsSync(join(frontend, 'src/views/InvalidView.vue'))).toBe(false)
        expect(snapshot()).toEqual(before)
      }
      const generate = (key: string, label: string, ...args: string[]) =>
        execFileSync(process.execPath, [join(frontend, 'scripts/scaffold-page.mjs'),
          '--pageKey', key, '--label', label, '--archetype', 'list', ...args], { cwd: frontend, stdio: 'pipe' })
      const invalid: [string, string[], string][] = [
        ['demo.1', [], 'pageKey.invalid'],
        ['login', [], '重复的路由'],
        ['demo', ['--route', '/LOGIN/'], '重复的路由'],
        ['demo', ['--route', '/old-login'], '重复的路由'],
        ['demo', ['--route', '/stocks/:id'], '重复的路由'],
        ['demo', ['--route', '/ARCHIVE/:month?'], '重复的路由'],
        ['demo', ['--route', '/:rest(.*)*'], '重复的路由'],
        ['demo', ['--route', 'relative'], '绝对页面路径'],
        ...['//example', '/a//b', '/a/../b', '/a/%2E./b', '/a?tab=1', '/a#tab', '/a/:id??',
          '/a/:', '/a/:id?tab=1', '/a\\..\\b']
          .map(route => ['demo', ['--route', route], '绝对页面路径'] as [string, string[], string]),
        ['demo', ['--route', '/a/:id/:id'], '参数名不能重复'],
        ['demo', ['--route', '/a/:id('], 'RegExp'],
        ['demo', ['--view', '../Escape'], '--view'],
        ['demo', ['--slots'], '缺少参数值'],
        ['demo', ['--slots', '  '], '缺少参数值'],
        ['demo', ['--slots', '--dry-run'], '缺少参数值'],
        ['demo', ['--slot', 'typo'], '未知参数'],
        ['demo', ['--label', 'duplicate'], '重复参数'],
      ]
      for (const [key, args, reason] of invalid) {
        expect(() => generate(key, '测试', ...args), [key, ...args].join(' ')).toThrow(reason)
        expect(snapshot()).toEqual(before)
      }
      expect(existsSync(join(frontend, 'src/Escape.vue'))).toBe(false)
      expect(existsSync(join(frontend, 'src/views/DemoView.vue'))).toBe(false)
      const title = "O'Brien \"甲\\|乙\" </script>"
      generate('demo', title, '--dry-run')
      expect(snapshot()).toEqual(before)
      expect(existsSync(join(frontend, 'src/views/DemoView.vue'))).toBe(false)
      generate('demo', title)
      expect(compile('DemoView')).toContain('\\u003c/script>')
      const rows = tableRows(markdownSection(readFileSync(design, 'utf8'), 'page-registry').body, 5)
      expect(rows.at(-1)?.[1]).toContain("O'Brien")
      expect(rows.at(-1)?.[2]).toBe('`list`')
      expect(rows.at(-1)?.[4]).toContain('data-table')
      // 使用真实生成的路径验证 Vue Router 语义，不能只断言 CLI 成功退出。
      for (const [key, route, matches, misses] of [
        ['study:detail', undefined, ['/study:detail'], ['/study1']],
        ['optional', '/optional/:id?', ['/optional', '/optional/1'], ['/optional/a/b']],
        ['files', '/files/:parts+', ['/files/a/b'], ['/files']],
        ['records', "/o'neil/:id(\\d+|all)?", ["/o'neil/123", "/o'neil/all"], ["/o'neil/other"]],
        ['letters', '/records/:id(\\D+)', ['/records/abc'], ['/records/4']],
        ['digits', '/records/:id(\\d+)', ['/records/4'], ['/records/abc']],
      ] as const) {
        generate(key, '路径', ...(route ? ['--route', route] : []))
        const [index, registry, router] = snapshot()
        const pattern = route ?? '/study\\:detail'
        for (const source of [registry, router]) {
          const paths: string[] = []
          function visit(node: ts.Node) {
            if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name)
              && node.name.text === 'path' && ts.isStringLiteral(node.initializer)) paths.push(node.initializer.text)
            ts.forEachChild(node, visit)
          }
          visit(ts.createSourceFile('generated.ts', source, ts.ScriptTarget.Latest))
          expect(paths).toContain(pattern)
        }
        expect(index).toContain(`| \`${key}\` |`)
        const matcher = createRouterMatcher([{ path: pattern, component: {} }], {}).getRoutes()[0]!
        for (const url of matches) expect(matcher.re.test(url), url).toBe(true)
        for (const url of misses) expect(matcher.re.test(url), url).toBe(false)
      }
      sync()
      for (const key of ['form', 'detail', 'wizard']) scaffold(key, key + 'View')
      const dashboard = scaffold('dashboard', 'DashboardView')
      expect(dashboard).toContain('<PageSettingsTrigger')
      expect(dashboard).toContain('<template #chartA>')
      expect(dashboard).toContain('<template #chartB>')
      const master = scaffold('master-detail', 'MasterDetailView')
      expect(master.match(/<template #main>/g)).toHaveLength(1)
      expect(master).toContain('待接入 list')
      expect(master).toContain('待接入 detail')
      const mixed = scaffold('workbench', 'WorkbenchView')
      expect(mixed).toContain('<template #perf>')
      expect(mixed).toContain('<template #table>')
      const custom = scaffold('list', 'CustomListView', '--slots', 'results:data-table:main:grow')
      expect(custom).toContain('待接入 results')
      expect(readFileSync(design, 'utf8').split('\n').find(line => line.startsWith('| `list`')))
        .not.toContain('slots.table.minH')
      sync()
      for (const invalid of ['', generated + generated, '<!-- page-registry:end --><!-- page-registry:start -->']) {
        writeFileSync(design, invalid)
        expect(() => sync('--write')).toThrow(/page-registry/)
        expect(readFileSync(design, 'utf8')).toBe(invalid)
      }
    } finally {
      rmSync(repo, { recursive: true, force: true })
    }
  }, 90000)
})
