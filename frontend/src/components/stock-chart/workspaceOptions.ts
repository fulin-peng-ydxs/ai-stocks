import type { Bar, IndicatorRow } from '@/api/stocks'
import { rgbaFromHex } from '@/layout/themeSurfaces'
import type { ChartType } from '@/composables/useStockChartPreferences'
import { elementVisualScale } from '@/utils/displayScaleGeometry'
import { formatMarketPercent } from '@/utils/marketValue'
import { marketAxisLabelColor, marketAxisPointerLabel } from '@/components/chartAxisLabel'
import {
  STOCK_QUOTE_TOOLTIP_CSS,
  stockQuoteSummaryWidths,
  type StockQuoteSummaryWidths,
  type StockQuoteSupplement,
} from './stockQuoteSummary'
import {
  buildStockVolumeBarSeries,
  buildKlineBarQuoteSummary,
  formatChartAxisNumber,
  formatChartNumber,
  formatVolume,
  KLINE_MA_DEFINITIONS,
  klineTooltipHtml,
  movingAverage,
  obstructionAwareTooltipPosition,
  STOCK_CHART_GRID_SIDE,
  STOCK_CHART_GRID_TOP,
  VOLUME_MA_DEFINITIONS,
  type StockChartTheme,
  type TooltipPositionSize,
  type TooltipTargetRect,
} from './chartUtils'

export type WorkspacePanelKey = 'kline' | 'slot2' | 'slot3'
export type MacdPanelState = 'ready' | 'loading' | 'insufficient' | 'error'

export interface StockChartWorkspaceSample {
  width: number
  height: number
  /** 稳定视觉环境尺寸；外层分栏变化时与当前图表渲染宽高分离。 */
  profileWidth?: number
  profileHeight?: number
  ratios: number[]
  minimumRatios: number[]
}

export interface AlignedStockChartRow {
  bar: Bar
  indicator?: IndicatorRow
}

/** 最新 K 线为基线，历史容量仅取当前实际可视窗口；不包含均线热身数据。 */
export interface StockQuoteWindow {
  latestBar: Bar | null
  bars: readonly Bar[]
  supplements: readonly (StockQuoteSupplement | null)[]
}

/** 买卖点标注：date=交易日（与 bars.date 对齐），kind=买/卖，label=标注文字。 */
export interface TradeMarker {
  date: string
  kind: 'buy' | 'sell'
  label: string
}

export interface SignalDatum {
  value: [number, number, 0 | 1]
  signalType: '金叉' | '死叉'
  tradeDate: string
  color: string
}

export const KLINE_MIN_HEIGHT = 250
export const AUXILIARY_MIN_HEIGHT = 126
export const FIT_KLINE_MIN_HEIGHT = 150
export const KLINE_METRIC_RAIL_HEIGHT = 28
// 32px 标题 + 8px 顶边界 + 24px 日期轴 + 12px 最小绘图区。
export const FIT_AUXILIARY_MIN_HEIGHT = 76
export const WORKSPACE_MIN_HEIGHT = 650
export const SPLITTER_SIZE = 8
export const KEYBOARD_RATIO_STEP = 0.02
export const KLINE_BAR_WIDTH = '72%'
export const VOLUME_BAR_WIDTH = '44%'
export const MACD_BAR_WIDTH = '24%'
export const BOTTOM_GRID_HEIGHT = 52
export const AXIS_ONLY_BOTTOM_GRID_HEIGHT = 24
export const VISIBLE_SLIDER_MIN_CANVAS_HEIGHT = 84

export function scaledBarWidth(width: string, displayScale = 1): string {
  const percentage = Number.parseFloat(width)
  const safeScale = Number.isFinite(displayScale) && displayScale > 0 ? displayScale : 1
  if (!width.endsWith('%') || !Number.isFinite(percentage)) return width
  return `${Number((percentage * safeScale).toFixed(3))}%`
}

export function alignStockChartRows(
  bars: readonly Bar[],
  indicators: readonly IndicatorRow[],
): AlignedStockChartRow[] {
  const byDate = new Map(indicators.map((row) => [row.trade_date, row]))
  return bars.map((bar) => ({ bar, indicator: byDate.get(bar.date) }))
}

export function panelMinHeight(type: ChartType, fitAvailableHeight = false): number {
  if (fitAvailableHeight) {
    return type === 'kline'
      ? FIT_KLINE_MIN_HEIGHT + KLINE_METRIC_RAIL_HEIGHT
      : FIT_AUXILIARY_MIN_HEIGHT
  }
  return type === 'kline'
    ? KLINE_MIN_HEIGHT + KLINE_METRIC_RAIL_HEIGHT
    : AUXILIARY_MIN_HEIGHT
}

/** 股票多图工作区在当前图表组合下不可压缩的内容高度。 */
export function stockChartWorkspaceMinHeight(
  types: readonly ChartType[],
  fitAvailableHeight = false,
): number {
  return types.reduce((total, type) => total + panelMinHeight(type, fitAvailableHeight), 0)
    + Math.max(0, types.length - 1) * SPLITTER_SIZE
}

export function panelMetricColor(
  theme: StockChartTheme,
  type: ChartType,
  label: string,
  macdValue?: number | null,
): string {
  if (type === 'macd' && label === 'MACD') {
    if (macdValue == null) return theme.label
    return macdValue < 0 ? theme.down : theme.up
  }
  if (type === 'kline') {
    const definition = KLINE_MA_DEFINITIONS.find((item) => item.label === label)
    if (definition) return theme.series.kline[definition.paletteKey]
  }
  if (type === 'volume') {
    const definition = VOLUME_MA_DEFINITIONS.find((item) => item.label === label)
    if (definition) return theme.series.volume[definition.paletteKey]
  }
  if (label === 'DIFF') return theme.series.macd.diff
  if (label === 'DEA') return theme.series.macd.dea
  return theme.label
}

export function normalizeWorkspaceRatios(value: readonly number[], count: number): number[] {
  const fallback = count === 3 ? [0.6, 0.2, 0.2] : count === 2 ? [0.75, 0.25] : [1]
  if (
    value.length !== count
    || !value.every((item) => Number.isFinite(item) && item > 0)
  ) return fallback
  const total = value.reduce((sum, item) => sum + item, 0)
  if (!Number.isFinite(total) || total <= 0) return fallback
  return value.map((item) => item / total)
}

export function constrainWorkspaceRatios(
  value: readonly number[],
  minRatios: readonly number[],
): number[] {
  const normalized = normalizeWorkspaceRatios(value, minRatios.length)
  const safeMinimums = minRatios.map((item) => (
    Number.isFinite(item) && item > 0 ? item : 0
  ))
  const minimumTotal = safeMinimums.reduce((sum, item) => sum + item, 0)
  if (minimumTotal >= 1) {
    return normalizeWorkspaceRatios(safeMinimums, safeMinimums.length)
  }

  const surplus = normalized.map((item, index) => Math.max(0, item - safeMinimums[index]!))
  const surplusTotal = surplus.reduce((sum, item) => sum + item, 0)
  const availableSurplus = 1 - minimumTotal
  if (surplusTotal <= 0) {
    const evenShare = availableSurplus / Math.max(1, normalized.length)
    return safeMinimums.map((item) => item + evenShare)
  }
  return safeMinimums.map(
    (item, index) => item + surplus[index]! / surplusTotal * availableSurplus,
  )
}

export function adjustAdjacentRatios(
  ratios: readonly number[],
  separatorIndex: number,
  delta: number,
  minRatios: readonly number[],
): number[] {
  const next = [...ratios]
  const firstIndex = separatorIndex
  const secondIndex = separatorIndex + 1
  if (
    firstIndex < 0
    || secondIndex >= next.length
    || minRatios.length !== next.length
  ) return next
  const pairTotal = next[firstIndex] + next[secondIndex]
  const first = Math.min(
    pairTotal - minRatios[secondIndex],
    Math.max(minRatios[firstIndex], next[firstIndex] + delta),
  )
  next[firstIndex] = first
  next[secondIndex] = pairTotal - first
  return normalizeWorkspaceRatios(next, next.length)
}

export function buildSignalData(
  rows: readonly AlignedStockChartRow[],
  theme: StockChartTheme,
): SignalDatum[] {
  const signals: SignalDatum[] = []
  rows.forEach((row, index) => {
    const diff = row.indicator?.macd_diff
    if (diff == null || !Number.isFinite(diff)) return
    if (row.indicator?.macd_golden_cross === true) {
      signals.push({
        value: [index, diff, 1],
        signalType: '金叉',
        tradeDate: row.bar.date,
        color: theme.up,
      })
    }
    if (row.indicator?.macd_dead_cross === true) {
      signals.push({
        value: [index, diff, 0],
        signalType: '死叉',
        tradeDate: row.bar.date,
        color: theme.down,
      })
    }
  })
  return signals
}

export function signalRenderGeometry(
  coord: [number, number],
  isGolden: boolean,
) {
  const x = coord[0]
  const anchorY = coord[1]
  const labelCenterY = anchorY + (isGolden ? -13 : 13)
  const labelTop = labelCenterY - 9
  const pointerBaseY = isGolden ? labelTop + 18 : labelTop
  const pointerPoints = isGolden
    ? [[x - 3, pointerBaseY], [x + 3, pointerBaseY], [x, anchorY]]
    : [[x, anchorY], [x - 3, pointerBaseY], [x + 3, pointerBaseY]]
  return { x, anchorY, labelCenterY, labelTop, pointerPoints }
}

export function buildSignalSeries(
  rows: readonly AlignedStockChartRow[],
  theme: StockChartTheme,
) {
  return {
    name: 'MACD交叉信号',
    type: 'custom' as const,
    coordinateSystem: 'cartesian2d' as const,
    silent: false,
    clip: false,
    z: 8,
    data: buildSignalData(rows, theme),
    tooltip: {
      show: true,
      trigger: 'item' as const,
      confine: true,
      formatter: (params: { data?: SignalDatum }) => {
        const datum = params.data
        return datum ? `${datum.signalType}<br/>交易日：${datum.tradeDate}` : ''
      },
    },
    renderItem: (
      _params: { coordSys: { y: number, height: number } },
      api: {
        value: (dimension: number) => number
        coord: (value: [number, number]) => [number, number]
      },
    ) => {
      const isGolden = api.value(2) === 1
      const coord = api.coord([api.value(0), api.value(1)])
      const geometry = signalRenderGeometry(coord, isGolden)
      const color = isGolden ? theme.up : theme.down
      const label = isGolden ? '金叉' : '死叉'
      return {
        type: 'group',
        children: [
          {
            type: 'polygon',
            shape: { points: geometry.pointerPoints },
            style: { fill: color },
          },
          {
            type: 'rect',
            shape: {
              x: geometry.x - 18,
              y: geometry.labelTop,
              width: 36,
              height: 18,
              r: 5,
            },
            style: {
              fill: theme.background,
              stroke: color,
              lineWidth: 1.5,
            },
          },
          {
            type: 'text',
            style: {
              x: geometry.x,
              y: geometry.labelCenterY,
              text: label,
              fill: theme.text,
              fontSize: theme.typography.axis,
              fontWeight: theme.typography.strong,
              align: 'center',
              verticalAlign: 'middle',
            },
          },
        ],
      }
    },
  }
}

interface OptionContext {
  rows: readonly AlignedStockChartRow[]
  warmupBars: readonly Bar[]
  theme: StockChartTheme
  isBottom: boolean
  panelHeight?: number
  zoomStart: number
  zoomEnd: number
  markers?: readonly TradeMarker[]
  buyMarkerColor?: string
  sellMarkerColor?: string
  clickableCandles?: boolean
  showKlineTooltip?: boolean
  preserveActiveBar?: boolean
  measurementRange?: { startIndex: number; endIndex: number } | null
  measurementSupplementAt?: (index: number) => StockQuoteSupplement | null
  candlestickRect?: (params: unknown) => TooltipTargetRect | null
  displayScale?: number
  quoteWidths?: StockQuoteSummaryWidths
}

/** 所有股票图表按真实画布高度统一决定是否容纳可视缩放条。 */
export function stockChartVisibleSlider(panelHeight?: number): boolean {
  return !Number.isFinite(panelHeight)
    || Number(panelHeight) <= 0
    || Number(panelHeight) >= VISIBLE_SLIDER_MIN_CANVAS_HEIGHT
}

/** 买卖点 markPoint：买=蓝▲置于最低价下方，卖=橙▼置于最高价上方（语义色由组件按主题传入）。 */
function buildTradeMarkPoints(context: OptionContext) {
  if (!context.markers?.length) return []
  const indexByDate = new Map(context.rows.map((row, index) => [row.bar.date, index]))
  return context.markers
    .map((marker) => {
      const index = indexByDate.get(marker.date)
      if (index == null) return null
      const bar = context.rows[index].bar
      const isBuy = marker.kind === 'buy'
      const color = isBuy ? context.buyMarkerColor : context.sellMarkerColor
      return {
        name: marker.label,
        kind: marker.kind,
        coord: [index, isBuy ? bar.low * 0.985 : bar.high * 1.015],
        symbol: 'triangle',
        symbolRotate: isBuy ? 0 : 180,
        symbolSize: 12,
        itemStyle: { color, borderColor: context.theme.background, borderWidth: 1 },
        label: {
          show: true,
          position: isBuy ? 'bottom' : 'top',
          color,
          fontSize: context.theme.typography.axis,
          fontWeight: context.theme.typography.section,
          lineHeight: context.theme.typography.annotationLineHeight,
          formatter: marker.label,
        },
      }
    })
    .filter(Boolean)
}

interface VisibleKlineExtremum {
  kind: 'visible-high' | 'visible-low'
  index: number
  value: number
}

/** 与可视区极值和截止测算共用窗口边界，保证两者读取同一根末尾 K 线。 */
export function visibleKlineIndexRange(length: number, zoomStart: number, zoomEnd: number) {
  const lastIndex = Math.max(0, length - 1)
  const normalizedStart = Number.isFinite(zoomStart) ? zoomStart : 0
  const normalizedEnd = Number.isFinite(zoomEnd) ? zoomEnd : 100
  const safeStart = Math.min(100, Math.max(0, normalizedStart))
  const safeEnd = Math.min(100, Math.max(0, normalizedEnd))
  const lower = Math.min(safeStart, safeEnd)
  const upper = Math.max(safeStart, safeEnd)
  return {
    startIndex: Math.max(0, Math.floor(lower / 100 * lastIndex)),
    endIndex: Math.min(lastIndex, Math.ceil(upper / 100 * lastIndex)),
  }
}

export function stockQuoteWindow(
  rows: readonly AlignedStockChartRow[],
  zoomStart: number,
  zoomEnd: number,
  supplementAt?: (index: number) => StockQuoteSupplement | null,
): StockQuoteWindow {
  const { startIndex, endIndex } = visibleKlineIndexRange(rows.length, zoomStart, zoomEnd)
  const visible = rows.slice(startIndex, endIndex + 1)
  return {
    latestBar: rows.at(-1)?.bar ?? null,
    bars: visible.map((row) => row.bar),
    supplements: visible.map((_, index) => supplementAt?.(startIndex + index) ?? null),
  }
}

export function klineQuoteWindowWidths(
  window: StockQuoteWindow,
  grouping: 'column' | 'metric' = 'column',
): StockQuoteSummaryWidths {
  const summaries = window.bars.map((bar, index) => buildKlineBarQuoteSummary(bar, {
    supplement: window.supplements[index],
  }))
  if (window.latestBar) summaries.push(buildKlineBarQuoteSummary(window.latestBar))
  return stockQuoteSummaryWidths(summaries, grouping)
}

/** 当前缩放窗口的最高/最低价；并列时固定取最早出现者，避免重绘时标注跳动。 */
export function visibleKlineExtrema(
  rows: readonly AlignedStockChartRow[],
  zoomStart: number,
  zoomEnd: number,
): VisibleKlineExtremum[] {
  if (!rows.length) return []
  const { startIndex, endIndex } = visibleKlineIndexRange(rows.length, zoomStart, zoomEnd)

  let highest: VisibleKlineExtremum | null = null
  let lowest: VisibleKlineExtremum | null = null
  for (let index = startIndex; index <= endIndex; index += 1) {
    const bar = rows[index]?.bar
    if (!bar) continue
    if (Number.isFinite(bar.high) && (highest == null || bar.high > highest.value)) {
      highest = { kind: 'visible-high', index, value: bar.high }
    }
    if (Number.isFinite(bar.low) && (lowest == null || bar.low < lowest.value)) {
      lowest = { kind: 'visible-low', index, value: bar.low }
    }
  }
  return [highest, lowest].filter((item): item is VisibleKlineExtremum => item != null)
}

/** 可视区极值共用 K 线 markPoint，标签朝绘图区内部展开，避免左右边缘裁切。 */
function buildVisibleExtremaMarkPoints(context: OptionContext) {
  const extrema = visibleKlineExtrema(context.rows, context.zoomStart, context.zoomEnd)
  if (!extrema.length) return []
  const { startIndex, endIndex } = visibleKlineIndexRange(
    context.rows.length,
    context.zoomStart,
    context.zoomEnd,
  )
  const visibleMidpoint = (startIndex + endIndex) / 2

  return extrema.map((item) => {
    const placeOnLeft = item.index > visibleMidpoint
    const direction = placeOnLeft ? '→' : '←'
    return {
      name: item.kind === 'visible-high' ? '最高价' : '最低价',
      kind: item.kind,
      coord: [item.index, item.value],
      value: item.value,
      symbol: 'circle',
      symbolSize: 4,
      itemStyle: {
        color: context.theme.tooltipBackground,
        borderColor: context.theme.text,
        borderWidth: 1,
      },
      label: {
        show: true,
        position: placeOnLeft ? 'left' : 'right',
        distance: 5,
        // 停牌等平价 K 线可能 high=low，上下错开仍能同时识别两个极值。
        offset: [0, item.kind === 'visible-high' ? -7 : 7],
        color: context.theme.text,
        fontSize: context.theme.typography.axis,
        fontWeight: context.theme.typography.section,
        backgroundColor: context.theme.tooltipBackground,
        borderColor: context.theme.tooltipBorder,
        borderWidth: 1,
        borderRadius: 3,
        padding: [3, 5],
        formatter: placeOnLeft
          ? `${formatChartNumber(item.value, 2)} ${direction}`
          : `${direction} ${formatChartNumber(item.value, 2)}`,
      },
    }
  })
}

function commonAxes(context: OptionContext, showPointerDate: boolean) {
  const dates = context.rows.map((row) => row.bar.date)
  const showSlider = context.isBottom && stockChartVisibleSlider(context.panelHeight)
  return {
    grid: {
      left: STOCK_CHART_GRID_SIDE,
      right: STOCK_CHART_GRID_SIDE,
      top: STOCK_CHART_GRID_TOP,
      bottom: context.isBottom
        ? (showSlider ? BOTTOM_GRID_HEIGHT : AXIS_ONLY_BOTTOM_GRID_HEIGHT)
        : 8,
    },
    xAxis: {
      type: 'category',
      data: dates,
      boundaryGap: true,
      axisLine: { lineStyle: { color: context.theme.axis } },
      axisTick: { show: context.isBottom },
      axisLabel: {
        show: context.isBottom,
        showMinLabel: true,
        showMaxLabel: true,
        alignMinLabel: 'left',
        alignMaxLabel: 'right',
        margin: 8,
        color: context.theme.label,
        fontSize: context.theme.typography.axis,
      },
      axisPointer: {
        label: { show: showPointerDate },
      },
      splitLine: { show: false },
    },
    dataZoom: [
      {
        type: 'inside',
        xAxisIndex: 0,
        start: context.zoomStart,
        end: context.zoomEnd,
      },
      ...(showSlider
        ? [{
            type: 'slider',
            xAxisIndex: 0,
            bottom: 4,
            height: 14,
            start: context.zoomStart,
            end: context.zoomEnd,
            borderColor: context.theme.axis,
            fillerColor: rgbaFromHex(context.theme.focus, 0.18),
            textStyle: { color: context.theme.label },
          }]
        : []),
    ],
  }
}

function commonOption(context: OptionContext, showPointerDate: boolean) {
  const axes = commonAxes(context, showPointerDate)
  return {
    animation: false,
    backgroundColor: context.theme.background,
    axisPointer: {
      link: [{ xAxisIndex: 'all' }],
      label: { backgroundColor: context.theme.axis },
      lineStyle: { color: context.theme.label, type: 'dashed' },
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      backgroundColor: context.theme.tooltipBackground,
      borderColor: context.theme.tooltipBorder,
      borderWidth: 1,
      textStyle: { color: context.theme.text, fontSize: context.theme.typography.body },
    },
    ...axes,
  }
}

export function buildKlineOption(context: OptionContext) {
  const quoteWidths = context.quoteWidths ?? klineQuoteWindowWidths(stockQuoteWindow(
    context.rows, context.zoomStart, context.zoomEnd, context.measurementSupplementAt,
  ))
  const bars = context.rows.map((row) => row.bar)
  const allCloses = [...context.warmupBars, ...bars].map((bar) => bar.close)
  const firstPreClose = bars[0]?.pre_close
  const warmupClose = context.warmupBars.at(-1)?.close
  const referencePrice = firstPreClose != null
    && Number.isFinite(firstPreClose)
    && firstPreClose > 0
    ? firstPreClose
    : warmupClose != null && Number.isFinite(warmupClose) && warmupClose > 0
      ? warmupClose
      : null
  const base = commonOption(context, true)
  const priceLabelColor = marketAxisLabelColor(context.theme, referencePrice)
  return {
    ...base,
    tooltip: {
      ...base.tooltip,
      // 分时下钻只锁定十字光标与轴标签，不改写消费页原本的内容浮层策略。
      showContent: context.showKlineTooltip !== false && context.preserveActiveBar !== true,
      alwaysShowContent: false,
      className: 'stock-chart-kline-tooltip',
      appendTo: 'body',
      confine: true,
      transitionDuration: 0,
      extraCssText: STOCK_QUOTE_TOOLTIP_CSS,
      position: (
        point: number[],
        params: unknown,
        dom: HTMLElement,
        rect: unknown,
        size: TooltipPositionSize,
      ) => {
        const appRoot = globalThis.document?.querySelector<HTMLElement>('#app')
        return obstructionAwareTooltipPosition(
          point,
          params,
          dom,
          rect ?? context.candlestickRect?.(params),
          size,
          elementVisualScale(appRoot, 'x'),
        )
      },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params : [params]
        const index = (list[0] as { dataIndex?: unknown } | undefined)?.dataIndex
        if (typeof index !== 'number') return ''
        const row = context.rows[index]
        return row
          ? klineTooltipHtml(row.bar, context.theme, context.measurementSupplementAt?.(index), quoteWidths)
          : ''
      },
    },
    yAxis: [
      {
        scale: true,
        position: 'left',
        axisLine: { show: false },
        axisLabel: {
          color: priceLabelColor,
          fontSize: context.theme.typography.axis,
          formatter: (value: number) => formatChartAxisNumber(value, 2),
        },
        axisPointer: {
          label: marketAxisPointerLabel(context.theme, (value) => formatChartAxisNumber(value, 2), referencePrice),
        },
        splitLine: { lineStyle: { color: context.theme.split } },
      },
      {
        scale: true,
        position: 'right',
        axisLine: { show: false },
        axisPointer: {
          label: {
            show: true,
            ...marketAxisPointerLabel(context.theme, (value) => referencePrice == null
              ? '—' : formatMarketPercent(((value / referencePrice) - 1) * 100), referencePrice),
          },
        },
        axisLabel: {
          color: priceLabelColor,
          fontSize: context.theme.typography.axis,
          formatter: (value: number) => {
            if (referencePrice == null) return '—'
            const percentage = ((value / referencePrice) - 1) * 100
            return formatMarketPercent(percentage)
          },
        },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: 'K线',
        type: 'candlestick',
        cursor: context.clickableCandles ? 'pointer' : 'default',
        barWidth: scaledBarWidth(KLINE_BAR_WIDTH, context.displayScale),
        barMaxWidth: 18,
        data: bars.map((bar) => [bar.open, bar.close, bar.low, bar.high]),
        itemStyle: {
          color: context.theme.up,
          color0: context.theme.down,
          borderColor: context.theme.up,
          borderColor0: context.theme.down,
        },
        markPoint: {
          symbolSize: 0,
          data: [
            ...buildVisibleExtremaMarkPoints(context),
            ...buildTradeMarkPoints(context),
          ],
        },
        // 增量刷新必须显式清空旧区间；undefined 不会移除已合并的底色和端点。
        markArea: context.measurementRange
          ? {
              silent: true,
              label: { show: false },
              itemStyle: { color: context.theme.area, opacity: 0.45 },
              data: [[
                { xAxis: context.measurementRange.startIndex },
                { xAxis: context.measurementRange.endIndex },
              ]],
            }
          : { data: [] },
        markLine: context.measurementRange
          ? {
              silent: true,
              symbol: ['none', 'none'],
              label: { show: false },
              lineStyle: { color: context.theme.accent, width: 1, type: 'dashed' },
              data: [
                { xAxis: context.measurementRange.startIndex },
                { xAxis: context.measurementRange.endIndex },
              ],
            }
          : { data: [] },
      },
      ...KLINE_MA_DEFINITIONS.map((definition) => {
        const full = movingAverage(allCloses, definition.period)
        return {
          name: definition.label,
          type: 'line',
          data: full.slice(full.length - bars.length),
          showSymbol: false,
          connectNulls: false,
          lineStyle: {
            width: 1,
            color: context.theme.series.kline[definition.paletteKey],
          },
          z: 3,
        }
      }),
      {
        name: '__price_axis_sync__',
        type: 'candlestick',
        yAxisIndex: 1,
        data: bars.map((bar) => [bar.open, bar.close, bar.low, bar.high]),
        silent: true,
        z: -10,
        tooltip: { show: false },
        itemStyle: { opacity: 0, borderWidth: 0 },
        emphasis: { disabled: true },
      },
    ],
  }
}

export function buildVolumeOption(context: OptionContext) {
  const bars = context.rows.map((row) => row.bar)
  const allVolumes = [...context.warmupBars, ...bars].map((bar) => bar.volume)
  const base = commonOption(context, false)
  return {
    ...base,
    tooltip: { ...base.tooltip, showContent: false },
    yAxis: {
      scale: true,
      position: 'left',
      splitNumber: 2,
      axisLine: { show: false },
      axisLabel: {
        color: context.theme.label,
        fontSize: context.theme.typography.axis,
        formatter: (value: number) => formatVolume(value),
      },
      splitLine: { lineStyle: { color: context.theme.split } },
    },
    series: [
      buildStockVolumeBarSeries({
        data: bars,
        theme: context.theme,
        barWidth: scaledBarWidth(VOLUME_BAR_WIDTH, context.displayScale),
        barMaxWidth: 12,
      }),
      ...VOLUME_MA_DEFINITIONS.map((definition) => ({
        name: definition.seriesName,
        type: 'line',
        data: movingAverage(allVolumes, definition.period).slice(-bars.length),
        showSymbol: false,
        connectNulls: false,
        lineStyle: {
          width: 1.4,
          color: context.theme.series.volume[definition.paletteKey],
        },
      })),
    ],
  }
}

export function buildMacdOption(context: OptionContext) {
  const base = commonOption(context, false)
  return {
    ...base,
    tooltip: {
      ...base.tooltip,
      className: 'stock-chart-macd-signal-tooltip',
      showContent: true,
      // 普通柱线仍只驱动十字光标；信号系列以 item tooltip 覆盖并显示完整交易日。
      formatter: () => '',
    },
    yAxis: {
      scale: true,
      min: ({ min }: { min: number }) => Math.min(0, min),
      max: ({ max }: { max: number }) => Math.max(0, max),
      position: 'left',
      axisLine: { show: false },
      axisLabel: {
        color: marketAxisLabelColor(context.theme),
        fontSize: context.theme.typography.axis,
        formatter: (value: number) => formatChartAxisNumber(value, 2),
      },
      axisPointer: {
        label: marketAxisPointerLabel(context.theme, (value) => formatChartAxisNumber(value, 2)),
      },
      splitLine: { lineStyle: { color: context.theme.split } },
    },
    series: [
      {
        name: 'MACD',
        type: 'bar',
        barWidth: scaledBarWidth(MACD_BAR_WIDTH, context.displayScale),
        barMaxWidth: 7,
        markLine: {
          silent: true,
          symbol: ['none', 'none'],
          label: { show: false },
          lineStyle: { color: context.theme.axis, width: 1 },
          data: [{ yAxis: 0 }],
        },
        data: context.rows.map((row) => {
          const value = row.indicator?.macd_hist ?? null
          return {
            value,
            itemStyle: {
              color: value != null && value >= 0 ? context.theme.up : context.theme.down,
            },
          }
        }),
      },
      {
        name: 'DIFF',
        type: 'line',
        data: context.rows.map((row) => row.indicator?.macd_diff ?? null),
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 1.8, color: context.theme.series.macd.diff },
      },
      {
        name: 'DEA',
        type: 'line',
        data: context.rows.map((row) => row.indicator?.macd_dea ?? null),
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 1.8, color: context.theme.series.macd.dea },
      },
      buildSignalSeries(context.rows, context.theme),
    ],
  }
}

export function panelTitle(
  type: ChartType,
  adjustLabel: string,
  macdAdjustLabel?: string,
): string {
  if (type === 'kline') return `K线（${adjustLabel}）`
  if (type === 'volume') return '量能'
  return `MACD（12,26,9·${macdAdjustLabel || adjustLabel}）`
}

export function klineMetrics(
  rows: readonly AlignedStockChartRow[],
  warmupBars: readonly Bar[],
  index: number,
) {
  const closes = [...warmupBars, ...rows.map((row) => row.bar)].map((bar) => bar.close)
  const offset = warmupBars.length + index
  return KLINE_MA_DEFINITIONS.map((definition) => ({
    label: definition.label,
    value: formatChartNumber(movingAverage(closes, definition.period)[offset]),
  }))
}

export function volumeMetrics(
  rows: readonly AlignedStockChartRow[],
  warmupBars: readonly Bar[],
  index: number,
) {
  const volumes = [...warmupBars, ...rows.map((row) => row.bar)].map((bar) => bar.volume)
  const offset = warmupBars.length + index
  return [
    { label: '总量', value: formatVolume(rows[index]?.bar.volume) },
    ...VOLUME_MA_DEFINITIONS.map((definition) => ({
      label: definition.label,
      value: formatVolume(movingAverage(volumes, definition.period)[offset]),
    })),
  ]
}

export function macdMetrics(rows: readonly AlignedStockChartRow[], index: number) {
  const indicator = rows[index]?.indicator
  return [
    { label: 'MACD', value: formatChartNumber(indicator?.macd_hist) },
    { label: 'DIFF', value: formatChartNumber(indicator?.macd_diff) },
    { label: 'DEA', value: formatChartNumber(indicator?.macd_dea) },
  ]
}
