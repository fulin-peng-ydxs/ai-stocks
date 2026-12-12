// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { ALL_DAYS } from '@/composables/useKlinePrefs'
import ElementPlus from 'element-plus'
import StockAnalysisDefaultFields from '@/components/StockAnalysisDefaultFields.vue'

describe('StockAnalysisDefaultFields', () => {
  it('已保存的全部周期回显为业务文案', async () => {
    const wrapper = mount(StockAnalysisDefaultFields, {
      props: {
        defaultChartMode: 'kline', compareRange: ALL_DAYS, benchmarkCode: '',
        compareMetrics: ['cum'], defaultCompareMetric: 'cum', showAnalysisPanel: true,
      },
      global: { plugins: [ElementPlus] },
    })
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="stock-analysis-default-range"]').text()).toContain('全部')
    wrapper.unmount()
  })

  it('指标列表不可为空，移除默认指标时同步回退到首个可见指标', async () => {
    const wrapper = mount(StockAnalysisDefaultFields, {
      props: {
        defaultChartMode: 'compare',
        compareRange: 120,
        benchmarkCode: '000905.SH',
        compareMetrics: ['cum', 'roll_30d'],
        defaultCompareMetric: 'roll_30d',
        showAnalysisPanel: true,
      },
      global: { plugins: [ElementPlus] },
    })

    await wrapper.setProps({ compareMetrics: ['cum'] })
    expect(wrapper.emitted('update:defaultCompareMetric')?.at(-1)).toEqual(['cum'])

    await wrapper.setProps({ compareMetrics: [], defaultCompareMetric: 'cum' })
    expect(wrapper.emitted('update:compareMetrics')?.at(-1)).toEqual([['cum']])
  })
})
