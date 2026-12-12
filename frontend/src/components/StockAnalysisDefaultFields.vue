<script setup lang="ts">
import { ANALYSIS_MODE_OPTIONS, STOCK_COMPARE_RANGE_OPTIONS } from '@/utils/analysisOptions'
import AppSelect from '@/components/AppSelect.vue'
import { computed, watch } from 'vue'
import MarketBenchmarkSelect from '@/components/MarketBenchmarkSelect.vue'
import PageSettingItem from '@/components/PageSettingItem.vue'
import PageSegmented from '@/components/PageSegmented.vue'
import PageToggleRow from '@/components/PageToggleRow.vue'
import {
  PRICE_COMPARE_METRIC_META,
  PRICE_COMPARE_METRIC_ORDER,
  type PriceCompareMetric,
} from '@/utils/marketCompare'

const defaultChartMode = defineModel<'compare' | 'kline'>('defaultChartMode', { required: true })
const compareRange = defineModel<number>('compareRange', { required: true })
const benchmarkCode = defineModel<string>('benchmarkCode', { required: true })
const compareMetrics = defineModel<PriceCompareMetric[]>('compareMetrics', { required: true })
const defaultCompareMetric = defineModel<PriceCompareMetric>('defaultCompareMetric', { required: true })
const showAnalysisPanel = defineModel<boolean>('showAnalysisPanel', { required: true })

const defaultMetricOptions = computed(() => PRICE_COMPARE_METRIC_ORDER.filter(
  (metric) => compareMetrics.value.includes(metric),
))

watch(compareMetrics, (metrics) => {
  if (!metrics.length) {
    compareMetrics.value = ['cum']
    defaultCompareMetric.value = 'cum'
    return
  }
  if (!metrics.includes(defaultCompareMetric.value)) {
    defaultCompareMetric.value = metrics[0]!
  }
}, { deep: true })
</script>

<template>
  <PageSettingItem label="默认图表模式">
    <PageSegmented
      v-model="defaultChartMode"
      aria-label="默认图表模式"
      :options="ANALYSIS_MODE_OPTIONS"
    />
  </PageSettingItem>
  <PageSettingItem label="默认对比周期">
    <AppSelect
      v-model="compareRange"
      aria-label="默认对比周期"
      data-testid="stock-analysis-default-range"
      width="medium"
    >
      <el-option v-for="option in STOCK_COMPARE_RANGE_OPTIONS" :key="option.value" :value="option.value" :label="option.label" />
    </AppSelect>
  </PageSettingItem>
  <PageSettingItem label="默认对比指数">
    <MarketBenchmarkSelect
      v-model="benchmarkCode"
      aria-label="默认对比指数"
      test-id="stock-analysis-default-benchmark"
    />
  </PageSettingItem>
  <PageSettingItem label="对比指标">
    <el-checkbox-group v-model="compareMetrics">
      <el-checkbox v-for="metric in PRICE_COMPARE_METRIC_ORDER" :key="metric" :value="metric">
        {{ PRICE_COMPARE_METRIC_META[metric].label }}
      </el-checkbox>
    </el-checkbox-group>
  </PageSettingItem>
  <PageSettingItem label="默认对比指标">
    <AppSelect
      v-model="defaultCompareMetric"
      width="medium"
    >
      <el-option
        v-for="metric in defaultMetricOptions"
        :key="metric"
        :value="metric"
        :label="PRICE_COMPARE_METRIC_META[metric].label"
      />
    </AppSelect>
  </PageSettingItem>
  <PageToggleRow v-model="showAnalysisPanel" label="显示走势分析区" />
</template>

<style scoped>
</style>
