import { ALL_DAYS } from '@/composables/useKlinePrefs'

export const ANALYSIS_MODE_OPTIONS = [
  { label: '走势对比', value: 'compare' },
  { label: 'K线', value: 'kline' },
]

export const STOCK_COMPARE_RANGE_OPTIONS = [5, 10, 20, 60, 120, 250, ALL_DAYS].map((value) => ({
  value,
  label: value === ALL_DAYS ? '全部' : `${value}日`,
}))
