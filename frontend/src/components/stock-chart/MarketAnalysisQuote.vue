<script setup lang="ts">
import type { AnalysisHeaderQuote } from '@/composables/useKlineHeaderQuote'
import StockQuoteSummary from './StockQuoteSummary.vue'

defineProps<{ quote: AnalysisHeaderQuote; testId: string }>()
</script>

<template>
  <StockQuoteSummary v-if="quote.props" v-bind="quote.props" :data-testid="testId" />
  <span v-else class="app-caption-text">{{ quote.message }}</span>
</template>
