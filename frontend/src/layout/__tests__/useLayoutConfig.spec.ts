// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { overviewPreferences } from '@/views/data/overviewPreferences'
import { COMPONENT_CATALOG, getPageLayout, createLayout, useLayoutConfig, type PageLayout } from '../index'

function testLayout(pageKey = 'remote-demo'): PageLayout {
  const layout = createLayout('list', pageKey)
  layout.slots.push({ id: 'settings', component: 'settings-drawer', region: 'overlay', order: 99 })
  return layout
}

describe('useLayoutConfig 远端用户层', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it.each(['list', 'workbench'] as const)('%s 的设置显示密度名称和可恢复的表格默认高度', (kind) => {
    const base = createLayout(kind, 'test-' + kind)
    const config = useLayoutConfig(base)
    const path = 'slots.table.minH'
    const height = COMPONENT_CATALOG['data-table'].minH
    expect(config.knobs.find(k => k.path === 'density')?.optionLabels)
      .toEqual({ compact: '紧凑', standard: '标准', comfortable: '宽松' })
    expect(config.valueOf(path)).toBe(height)
    expect(config.layerValuesOf(path)).toEqual({ default: height })
    config.setKnob(path, 450)
    expect(config.valueOf(path)).toBe(450)
    expect(config.sourceOf(path)).toBe('user')
    config.resetAll()
    expect(config.sourceOf(path)).toBe('default')
    expect(config.valueOf(path)).toBe(height)
  })

  it('概览旧配置从本地、页面、个人独立拆分，保留显式空集和水合前的修改', () => {
    const overviewLayout = getPageLayout('data-overview')
    const { migrateOverviewValues } = overviewPreferences(overviewLayout)
    const legacy = 'slots.summary.config.visibleItems'
    const core = 'slots.core.config.visibleItems'
    const panorama = 'slots.panorama.config.visibleItems'
    const tab = 'slots.workspace.config.defaultActive'
    localStorage.setItem('ai-stocks:layout-cc:data-overview', JSON.stringify({
      values: { [legacy]: ['assets', 'score', 'unknown'], [tab]: 'quality' },
    }))
    const config = useLayoutConfig(overviewLayout, { migrateValues: migrateOverviewValues })
    expect(config.componentValueOf('workspace', 'defaultActive')).toBe('stocks')
    expect(config.componentValueOf('core', 'visibleItems')).toEqual(['assets'])
    expect(config.componentValueOf('panorama', 'visibleItems')).toEqual(['score'])
    config.applyPageConfig({ values: { [legacy]: ['barRows', 'gaps'], [tab]: 'quality' } })
    config.setComponentKnob('core', 'visibleItems', ['quality'])
    config.applyUserConfig({ values: { [legacy]: ['codes', 'intraday'], [panorama]: [] } })
    expect(config.exportUserConfig().values).toEqual({ [core]: ['quality'], [panorama]: [] })
    config.resetAll()
    expect(config.componentValueOf('core', 'visibleItems')).toEqual(['barRows'])
    expect(config.componentValueOf('panorama', 'visibleItems')).toEqual(['gaps'])
    expect(config.componentValueOf('workspace', 'defaultActive')).toBe('stocks')
    expect(migrateOverviewValues({ [legacy]: [] })).toEqual({ [core]: [], [panorama]: [] })
  })

  it('远端用户层覆盖 localStorage fallback', () => {
    localStorage.setItem(
      'ai-stocks:layout:remote-demo',
      JSON.stringify({ schemaVersion: 1, values: { density: 'compact' } }),
    )
    const config = useLayoutConfig(testLayout())
    expect(config.valueOf('density')).toBe('compact')

    config.applyUserConfig({ schemaVersion: 1, values: { density: 'comfortable' } })

    expect(config.valueOf('density')).toBe('comfortable')
    expect(config.sourceOf('density')).toBe('user')
    expect(config.exportUserConfig().values.density).toBe('comfortable')
  })

  it('拉取中发生的本地编辑不会被远端返回覆盖', () => {
    const config = useLayoutConfig(testLayout())
    config.setKnob('density', 'comfortable')

    const applied = config.applyUserConfig(
      { schemaVersion: 1, values: { density: 'compact' } },
      { preserveDirty: true },
    )

    expect(applied.preservedDirty).toBe(true)
    expect(config.valueOf('density')).toBe('comfortable')
    expect(config.exportUserConfig().values.density).toBe('comfortable')
  })

  it('组件用户配置导出为后端 layout_user_config values 路径', () => {
    const config = useLayoutConfig(testLayout())
    config.setComponentKnob('table', 'pageSize', 50)

    expect(config.componentValueOf('table', 'pageSize')).toBe(50)
    expect(config.exportUserConfig().values['slots.table.config.pageSize']).toBe(50)
  })

  it('旧本地 settings-drawer 尺寸和折叠配置不自动进入页面用户层', () => {
    localStorage.setItem(
      'ai-stocks:layout-cc:remote-demo',
      JSON.stringify({
        schemaVersion: 1,
        values: {
          'slots.settings.config.size': 'lg',
          'slots.settings.config.defaultCollapsed': ['layout'],
          'slots.table.config.pageSize': 100,
        },
      }),
    )

    const config = useLayoutConfig(testLayout())

    expect(config.componentValueOf('settings', 'size')).toBe('md')
    expect(config.componentValueOf('settings', 'defaultCollapsed')).toBeUndefined()
    expect(config.componentValueOf('table', 'pageSize')).toBe(100)
    expect(config.exportUserConfig().values).not.toHaveProperty('slots.settings.config.size')
    expect(config.exportUserConfig().values).not.toHaveProperty('slots.settings.config.defaultCollapsed')
  })

  it('抽屉尺寸的专用 user 持久化目标不依赖固定 slotId，并丢弃旧折叠字段', () => {
    const layout = testLayout('custom-drawer-slot')
    const settings = layout.slots.find((slot) => slot.id === 'settings')!
    settings.id = 'preferencesOverlay'
    const config = useLayoutConfig(layout)

    config.applyUserConfig({
      values: {
        'slots.preferencesOverlay.config.size': 'lg',
        'slots.preferencesOverlay.config.defaultCollapsed': ['layout'],
      },
    })

    expect(config.componentValueOf('preferencesOverlay', 'size')).toBe('md')
    expect(config.componentValueOf('preferencesOverlay', 'defaultCollapsed')).toBeUndefined()
    expect(config.exportUserConfig().values).not.toHaveProperty('slots.preferencesOverlay.config.size')
    expect(() => config.setComponentKnob('preferencesOverlay', 'size', 'sm'))
      .toThrow('必须通过全局偏好入口修改')
  })
})
