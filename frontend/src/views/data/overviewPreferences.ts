import type { PageLayout } from '@/layout'

export const metricSlots = ['core', 'panorama'] as const

export function overviewPreferences(overviewLayout: PageLayout) {
  function defaultMetricKeys(slotId: typeof metricSlots[number]): string[] {
    return overviewLayout.slots.find(slot => slot.id === slotId)!.config!.visibleItems as string[]
  }

  /** 旧配置是一张完整的可见项清单，空数组也有含义。不同来源分别拆分，已写入的新字段优先。 */
  function migrateOverviewValues(values: Record<string, unknown>) {
    const next = { ...values }
    const previous = next['slots.summary.config.visibleItems']
    delete next['slots.summary.config.visibleItems']
    if (Array.isArray(previous) && previous.every(key => typeof key === 'string')) {
      for (const slotId of metricSlots) {
        const path = `slots.${slotId}.config.visibleItems`
        if (!(path in next)) next[path] = defaultMetricKeys(slotId).filter(key => previous.includes(key))
      }
    }
    const tab = 'slots.workspace.config.defaultActive'
    if (next[tab] === 'quality') next[tab] = 'stocks'
    return next
  }
  return { defaultMetricKeys, migrateOverviewValues }
}
