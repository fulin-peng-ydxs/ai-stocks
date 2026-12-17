import { computed, shallowRef, watch, type Ref } from 'vue'
import { formatDateOnly } from '@/utils/dateTime'
import type { Bar } from '@/api/stocks'
import { buildKlineBarQuoteSummary } from '@/components/stock-chart/chartUtils'
import { klineQuoteWindowWidths, type StockQuoteWindow } from '@/components/stock-chart/workspaceOptions'
import type { StockQuoteSupplement } from '@/components/stock-chart/stockQuoteSummary'

/** 行情头部共用图表事件，保持当前周期、光标、测算及字符容量一致。 */
export function useKlineHeaderQuote(
  bars: Ref<Bar[]>, context: () => unknown, layout: 'detail' | 'analysis' = 'detail',
) {
  const activeBar = shallowRef<Bar | null>(null)
  const supplement = shallowRef<StockQuoteSupplement | null>(null)
  const quoteWindow = shallowRef<StockQuoteWindow | null>(null)
  watch([bars, context], () => {
    activeBar.value = null
    supplement.value = null
    quoteWindow.value = null
  })
  const summary = computed(() => {
    const bar = activeBar.value ?? quoteWindow.value?.latestBar ?? bars.value.at(-1)
    return bar ? buildKlineBarQuoteSummary(bar, { showTime: true, supplement: supplement.value }) : null
  })
  const adaptive = layout === 'analysis'
  const widths = computed(() => quoteWindow.value
    ? klineQuoteWindowWidths(quoteWindow.value, adaptive ? 'metric' : 'column') : undefined)
  return { activeBar, supplement, quoteWindow, summary, widths, adaptive }
}

interface AnalysisContext {
  code?: string
  label: string
  loadedCode: string
  mode: string
  period?: string
  loading: boolean
  error: string
}

/** 切换对象时图表可保留旧画面，身份区只展示当前对象已就绪的读数。 */
export function useAnalysisHeaderQuote(bars: Ref<Bar[]>, context: () => AnalysisContext) {
  const source = useKlineHeaderQuote(bars, () => {
    const { code, mode, period } = context()
    return `${code}:${mode}:${period}`
  }, 'analysis')
  const quote = computed(() => {
    const { code, loadedCode, loading, error, label } = context()
    const summary = source.summary.value
    if (loading || error || !code || loadedCode !== code || !summary) {
      return { description: `${label} · 行情摘要`, message: loading ? '行情摘要加载中…' : '行情摘要暂不可用' }
    }
    return {
      description: `${label} · ${formatDateOnly(summary.time)}`,
      props: { summary, widths: source.widths.value, adaptive: source.adaptive },
    }
  })
  return { activeBar: source.activeBar, supplement: source.supplement, quoteWindow: source.quoteWindow, quote }
}

export type AnalysisHeaderQuote = ReturnType<typeof useAnalysisHeaderQuote>['quote']['value']
