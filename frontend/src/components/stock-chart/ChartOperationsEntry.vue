<script setup lang="ts">
import { computed, provide, ref, useId } from 'vue'
import { Operation } from '@element-plus/icons-vue'
import AppIconButton from '@/components/AppIconButton.vue'
import { PAGE_OVERLAY_TARGET } from '@/layout/pageOverlay'
import StockChartOperationsDrawer from './StockChartOperationsDrawer.vue'

const props = defineProps<{
  host: HTMLElement | null
  toolbarLabel: string
  testId: string
}>()
provide(PAGE_OVERLAY_TARGET, computed(() => props.host))

const drawerId = `chart-operations-${useId()}`
const open = ref(false)
const trigger = ref<HTMLElement | null>(null)

function show(event: MouseEvent) {
  trigger.value = event.currentTarget as HTMLElement
  open.value = true
}

function restoreFocus() {
  if (trigger.value?.isConnected) trigger.value.focus()
}
</script>

<template>
  <AppIconButton
    label="图表操作"
    :aria-expanded="open"
    :aria-controls="drawerId"
    :data-testid="testId"
    @click="show"
  >
    <Operation />
  </AppIconButton>
  <StockChartOperationsDrawer
    v-model="open"
    :drawer-id="drawerId"
    :toolbar-label="toolbarLabel"
    @closed="restoreFocus"
  >
    <slot />
  </StockChartOperationsDrawer>
</template>
