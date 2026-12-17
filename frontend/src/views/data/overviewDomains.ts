import type { CatalogTable, Overview } from '@/api/data'
import { formatDateOnly } from '@/utils/dateTime'
import { formatNumber, progressPercent } from '@/utils/numberFormat'
import { formatPercent } from '@/utils/marketValue'
import type { OverviewMetric } from './overviewMetrics'

// 目录的“行情参考”同时包含证券事实和行情，按真实表拆分。其余分类沿用目录原名。
const quoteTables = new Set(['daily_bar', 'index_bar'])
export const domains = [
  { key: 'basic', title: '个股基础', categories: ['行情参考'] },
  { key: 'market', title: '行情数据', categories: ['行情参考'] },
  { key: 'board', title: '板块数据', categories: ['板块数据'] },
  { key: 'research', title: '研究与分析', categories: ['指标配置', '评分快照', '连板天梯', '走势关联'] },
  { key: 'user', title: '用户业务数据', categories: ['方案与分组资产', '回测资产', '交易纪律', '盘感训练'] },
  { key: 'system', title: '系统与运行数据', categories: ['身份与权限', '任务与调度', '数据治理', '布局与配置', '审计与协调'] },
] as const
export type DomainKey = typeof domains[number]['key']

export function domainOf(row: CatalogTable): DomainKey | undefined {
  if (row.category === '行情参考') {
    return quoteTables.has(row.table) || row.table.startsWith('stock_intraday_') ? 'market' : 'basic'
  }
  return domains.find(({ categories }) => categories.some(name => name === row.category))?.key
}

export function tableNeedsAttention(row: CatalogTable) {
  return row.lifecycle === 'active' && (row.fresh === false || (row.open_issues ?? 0) > 0)
}

export function formatRowCount(row: CatalogTable) {
  if (row.row_count == null) return '—'
  const value = formatNumber(row.row_count, 'count')
  return row.row_count_mode === 'estimated' ? `约 ${value}` : value
}

interface Coverage {
  key: string
  label: string
  ready?: number
  target?: number
  pending: number
  ignored: number
  pct: number
}

interface DomainRow extends Omit<OverviewMetric, 'info'> {
  info?: OverviewMetric['info']
  attention?: boolean
}

const count = (n: number) => formatNumber(n, 'count')

/** 目录只统计当前事实表。只报告存在异常的表数，不能把多个表共享的台账项累加。 */
export function buildDomains(
  overview: Overview | null,
  catalog: CatalogTable[] | null,
  metrics: OverviewMetric[],
  coverage: Coverage[],
  staleKeys: string[],
) {
  const current = catalog?.filter(row => row.lifecycle === 'active')
  const st = overview?.st_status
  const intraday = overview?.intraday
  const incomplete = (complete?: number, expected?: number) =>
    complete != null && expected != null && complete < expected
  const board = overview?.board
  return domains.map(domain => {
    const assets = current?.filter(row => domainOf(row) === domain.key)
    const rows: DomainRow[] = []
    const addMetric = (key: string, attention: boolean) => {
      const item = metrics.find(m => m.key === key)
      if (!item) return
      const row = { ...item, attention }
      if (key === 'intraday' && attention && intraday && (intraday.missing_days || intraday.partial_days)) {
        row.summary = `${item.summary} · 累计未齐`
      }
      if (key === 'score' && attention) {
        // 分数按百分制取整，分层未全达标时不能用成功色暗示全部达标。
        if (row.tone === 'success') row.tone = 'warning'
        row.summary = '有未达标股票'
        row.action = 'stocks'
        row.actionLabel = '查看逐股体检'
      }
      rows.push(row)
    }
    function addTable(table: string, label: string, date = false) {
      const asset = assets?.find(item => item.table === table)
      if (!asset) return
      rows.push({
        key: table, label,
        value: date ? formatDateOnly(asset.latest_time) : formatRowCount(asset),
        unit: !date && asset.row_count != null ? '行' : undefined,
        summary: asset.fresh === false ? asset.latest_time ? '滞后' : '无数据' : undefined,
        attention: tableNeedsAttention(asset),
      })
    }
    if (domain.key === 'basic') {
      addMetric('stStatus', !!st && (!st.ready || st.refresh_state?.status === 'failed'
        || st.refresh_state?.status === 'refreshing'))
      addTable('trade_calendar', '交易日历')
      addTable('stock_share_capital_daily', '逐日股本', true)
      addTable('daily_metrics', '逐日市值', true)
      addTable('stock_suspension', '停牌事实')
    } else if (domain.key === 'market') {
      addMetric('intraday', !!intraday && (
        !!intraday.missing_days || !!intraday.partial_days ||
        incomplete(intraday.latest_complete_stocks, intraday.latest_expected_stocks) ||
        incomplete(intraday.latest_complete_indices, intraday.latest_expected_indices)
      ))
      addTable('index_bar', '大盘指数日线', true)
      addMetric('score', !!overview?.quality.by_layer?.some(layer => layer.pass_stocks < layer.total))
      addMetric('gaps', !!overview?.gaps.stocks_with_gap)
    } else if (domain.key === 'board') {
      addMetric('board', !!board?.open_issues)
      if (board) {
        for (const item of coverage) {
          const ratio = item.target && item.ready != null ? item.ready / item.target : null
          const known = ratio != null
          const stale = staleKeys.includes(item.key)
          rows.push({
            key: item.key, label: item.label,
            value: formatPercent(ratio, { input: 'ratio', completion: true }),
            progress: known ? item.pct : undefined,
            attention: known && (item.pending > 0 || stale),
            summary: !known ? '暂无统计' : item.pending ? `待补采 ${count(item.pending)}`
              : item.ignored ? `缺失已确认 ${count(item.ignored)}` : stale ? '日期异常' : undefined,
          })
        }
      }
    } else if (domain.key === 'research') {
      addTable('limit_ladder_snapshot', '连板天梯', true)
      addTable('indicator_def', '技术指标')
      addTable('stock_board_correlation', '走势关联', true)
      addTable('score_snapshot', '评分快照')
    } else if (assets) {
      for (const name of domain.categories) {
        const matches = assets.filter(row => row.category === name)
        const flagged = matches.filter(tableNeedsAttention)
        rows.push({
          key: name, label: name, value: count(matches.length), unit: '张表',
          progress: assets.length ? progressPercent(matches.length / assets.length) : undefined,
          attention: flagged.length > 0,
          summary: flagged.length ? `${count(flagged.length)} 张异常` : undefined,
        })
      }
    }
    const attentionCount = assets?.filter(tableNeedsAttention).length ?? 0
    return { ...domain, rows, attentionCount, total: assets?.length,
      attention: attentionCount > 0 || rows.some(row => row.attention) }
  })
}
