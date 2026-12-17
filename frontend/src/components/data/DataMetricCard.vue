<script setup lang="ts">
import { ArrowRight } from '@element-plus/icons-vue'
import DataMetricDetails from './DataMetricDetails.vue'
import HelpHint from '@/components/HelpHint.vue'

export type DataMetricInfo =
  | { kind: 'help'; text: string }
  | { kind: 'details'; rows: { label: string; value: string }[]; notes?: string[] }

defineProps<{
  label: string
  value: string
  unit?: string
  summary?: string
  tone?: 'success' | 'warning' | 'danger'
  inline?: boolean
  featured?: boolean
  attention?: boolean
  progress?: number
  info?: DataMetricInfo
  actionLabel?: string
  actionTarget?: 'local' | 'page'
}>()
defineEmits<{ action: [] }>()
</script>

<template>
  <div :class="[inline ? 'data-metric-row' : 'data-metric-card app-surface', { 'has-action': actionLabel, 'has-distribution': progress != null && !actionLabel, featured }]">
    <div class="data-metric-label">
      <span>{{ label }}</span>
      <HelpHint v-if="info?.kind === 'help' && info.text.trim()" :text="info.text" :label="`${label}口径说明`" />
      <DataMetricDetails v-else-if="info?.kind === 'details' && info.rows.length" :label="label" :rows="info.rows" :notes="info.notes" />
    </div>
    <slot name="header-action" />
    <el-progress v-if="progress != null" :aria-label="label" :percentage="progress" :show-text="false" :status="attention ? 'warning' : undefined" />
    <div class="data-metric-value" :class="[tone || (attention ? 'warning' : ''), { 'app-data-emphasis': !inline || featured }]">
      {{ value }}<span v-if="unit" class="data-metric-unit">{{ unit }}</span>
    </div>
    <div v-if="summary" class="data-metric-summary" :class="{ warning: attention }">{{ summary }}</div>
    <slot name="action">
      <el-button data-button-kind="navigation" :data-navigation="actionTarget" v-if="actionLabel" link type="primary" class="data-metric-action" size="small" @click="$emit('action')">
        {{ actionLabel }}<el-icon v-if="actionTarget === 'page'" class="el-icon--right" aria-hidden="true"><ArrowRight /></el-icon>
      </el-button>
    </slot>
  </div>
</template>

<style scoped>
.data-metric-card, .data-metric-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--app-space-1) var(--app-space-2);
  align-items: center;
  min-width: 0;
}
.data-metric-card {
  align-content: start;
  padding: var(--app-space-3);
}
.data-metric-label {
  display: flex;
  align-items: center;
  margin-right: auto;
  gap: var(--app-space-1);
  color: var(--el-text-color-secondary);
  font-size: var(--app-font-size-table);
  line-height: var(--app-line-height-table);
}
.data-metric-value { display: inline-flex; align-items: baseline; gap: var(--app-space-1); color: var(--el-text-color-primary); white-space: nowrap; }
.data-metric-unit {
  font-size: var(--app-font-size-caption);
  color: var(--el-text-color-secondary);
  font-weight: var(--app-font-weight-regular);
}
.data-metric-summary {
  min-width: 0;
  font-size: var(--app-font-size-caption);
  line-height: var(--app-line-height-caption);
  color: var(--el-text-color-secondary);
  overflow-wrap: anywhere;
}
.data-metric-card .data-metric-label { min-height: var(--app-control-height-xs); }
.data-metric-card .data-metric-value { width: 100%; }
.data-metric-card .data-metric-summary { margin-right: auto; }
.data-metric-action { margin: 0; }
.data-metric-row {
  font-size: var(--app-font-size-table);
  line-height: var(--app-line-height-table);
}
.data-metric-row .data-metric-label { color: var(--el-text-color-regular); }
.data-metric-row.has-distribution {
  display: grid;
  grid-template-columns: subgrid;
}
.has-distribution .el-progress { min-width: 0; }
.has-distribution .data-metric-value { justify-self: end; }
.data-metric-row .data-metric-value { font-weight: var(--app-font-weight-section); font-variant-numeric: tabular-nums; }
.data-metric-row.has-action {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  row-gap: 0;
}
.data-metric-row.has-action .data-metric-value, .data-metric-row .data-metric-action { justify-self: end; }
.data-metric-row.featured {
  row-gap: var(--app-space-1);
}
.featured .el-progress { grid-column: 1 / -1; grid-row: 3; }
.featured .data-metric-action { grid-column: 2; grid-row: 2; }
.featured .data-metric-summary { grid-column: 1; grid-row: 2; }
.success { color: var(--el-color-success); }
.warning { color: var(--app-warning-text); }
.danger { color: var(--app-danger-text); }
@container app-viewport (max-height: 700px) {
  .data-metric-card { padding: var(--app-space-2); }
}
</style>
