<script setup lang="ts">
import AppSelect from '@/components/AppSelect.vue'
import ChartOperationGroup from '@/components/ChartOperationGroup.vue'
import MarketBenchmarkSelect from '@/components/MarketBenchmarkSelect.vue'
import ChartOperationsEntry from './ChartOperationsEntry.vue'

defineProps<{
  host: HTMLElement | null
  showBenchmark: boolean
  showRange: boolean
  ranges: readonly { label: string; value: number }[]
  benchmarkTestId: string
  rangeTestId: string
}>()
const benchmark = defineModel<string>('benchmark', { required: true })
const range = defineModel<number>('range', { required: true })
</script>

<template>
  <ChartOperationsEntry
    v-if="showBenchmark || showRange"
    :host="host"
    toolbar-label="走势对比图表操作"
    test-id="compare-chart-toggle-operations"
  >
    <ChartOperationGroup v-if="showBenchmark" label="对比指数">
      <MarketBenchmarkSelect v-model="benchmark" in-drawer :test-id="benchmarkTestId" />
    </ChartOperationGroup>
    <ChartOperationGroup v-if="showRange" label="数据范围">
      <AppSelect v-model="range" :data-testid="rangeTestId" aria-label="数据范围" width="fill" :filterable="false">
        <el-option v-for="option in ranges" :key="option.value" :value="option.value" :label="option.label" />
      </AppSelect>
    </ChartOperationGroup>
  </ChartOperationsEntry>
</template>
