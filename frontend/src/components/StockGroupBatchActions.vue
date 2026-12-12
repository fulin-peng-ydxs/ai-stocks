<script setup lang="ts">
import { ArrowRight } from '@element-plus/icons-vue'
import { formatNumber } from '@/utils/numberFormat'
import AppControlRow from '@/components/AppControlRow.vue'
import AppForm from '@/components/AppForm.vue'
import AppFormHelp from '@/components/AppFormHelp.vue'
import AppSelect from '@/components/AppSelect.vue'
import AppScrollArea from '@/components/AppScrollArea.vue'
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import AppDialog from '@/components/AppDialog.vue'
import TradeDatePicker from '@/components/TradeDatePicker.vue'
import {
  addMembers,
  createGroup,
  removeMembers,
  type GroupSummary,
} from '@/api/stockGroup'
import type { StockBatchItem } from '@/composables/useStockBatchSelection'
import {
  DEFAULT_STOCK_GROUP_COLOR,
  STOCK_GROUP_COLOR_PRESETS,
} from '@/utils/stockGroupPresentation'

const props = withDefaults(defineProps<{
  groups: GroupSummary[]
  defaultDate?: string
  mode?: 'assign' | 'remove'
  activeGroupId?: string
}>(), {
  defaultDate: '',
  mode: 'assign',
  activeGroupId: '',
})

const selected = defineModel<StockBatchItem[]>({ required: true })
const emit = defineEmits<{
  view: []
  changed: [groupId: string, action: 'create' | 'add' | 'remove']
}>()

const createVisible = ref(false)
const createForm = ref({
  name: '', group_date: '', description: '', color: DEFAULT_STOCK_GROUP_COLOR,
})
const creating = ref(false)
const addVisible = ref(false)
const addTargetGid = ref('')
const addDate = ref('')
const adding = ref(false)

const removing = ref(false)
const busy = computed(() => creating.value || adding.value || removing.value)
const canAssign = computed(() => !busy.value && props.mode === 'assign' && selected.value.length > 0)
const canAdd = computed(() => canAssign.value && props.groups.length > 0)
const canSubmitAdd = computed(() => addVisible.value && canAdd.value
  && props.groups.some(group => group.id === addTargetGid.value))
const canSubmitCreate = computed(() => createVisible.value && canAssign.value && !!createForm.value.name.trim())
const canRemove = computed(() => !busy.value && props.mode === 'remove'
  && !!props.activeGroupId && selected.value.length > 0)

function openCreate(): void {
  if (!canAssign.value) return
  createForm.value = {
    name: '', group_date: props.defaultDate, description: '', color: DEFAULT_STOCK_GROUP_COLOR,
  }
  createVisible.value = true
}

function clearSubmitted(codes: string[]) {
  const submitted = new Set(codes)
  selected.value = selected.value.filter(item => !submitted.has(item.code))
}

async function submitCreate(): Promise<void> {
  if (!canSubmitCreate.value) return
  const codes = selected.value.map(item => item.code)
  creating.value = true
  try {
    const result = await createGroup({
      name: createForm.value.name.trim(),
      group_date: createForm.value.group_date || undefined,
      description: createForm.value.description,
      color: createForm.value.color,
      codes,
    })
    ElMessage.success(`已创建分组（${codes.length} 只）`)
    createVisible.value = false
    clearSubmitted(codes)
    emit('changed', result.id, 'create')
  } finally {
    creating.value = false
  }
}

function openAdd(): void {
  if (!canAdd.value) return
  addTargetGid.value = props.groups[0]?.id ?? ''
  addDate.value = props.defaultDate
  addVisible.value = true
}

async function submitAdd(): Promise<void> {
  if (!canSubmitAdd.value) return
  const target = addTargetGid.value
  const codes = selected.value.map(item => item.code)
  adding.value = true
  try {
    const result = await addMembers(
      target,
      codes,
      addDate.value || undefined,
    )
    ElMessage.success(`已加入 ${result.added} 只`)
    addVisible.value = false
    clearSubmitted(codes)
    emit('changed', target, 'add')
  } finally {
    adding.value = false
  }
}

async function removeFromGroup(): Promise<void> {
  if (!canRemove.value) return
  const target = props.activeGroupId
  const codes = selected.value.map(item => item.code)
  removing.value = true
  try {
    await removeMembers(target, codes)
    ElMessage.success(`已移出 ${formatNumber(codes.length, 'count')} 只`)
    if (props.activeGroupId === target) {
      clearSubmitted(codes)
      emit('changed', target, 'remove')
    }
  } finally {
    removing.value = false
  }
}
</script>

<template>
  <el-card v-if="selected.length" shadow="never" class="stock-batch-card">
    <div class="stock-batch-row">
      <div class="stock-batch-info">
        <span class="stock-batch-count">已选 <b>{{ formatNumber(selected.length, 'count') }}</b> 只</span>
        <AppScrollArea class="stock-batch-chips">
          <el-tag type="info"
            v-for="item in selected.slice(0, 30)"
            :key="item.code"
            size="small"
            :closable="!busy"
            @close="selected = selected.filter((entry) => entry.code !== item.code)"
          >
            {{ item.name || item.code }}
          </el-tag>
          <span v-if="selected.length > 30" class="stock-batch-more">… 等 {{ formatNumber(selected.length, 'count') }} 只</span>
        </AppScrollArea>
      </div>
      <AppControlRow class="stock-batch-ops">
        <el-button data-navigation="page" @click="emit('view')">逐个查看<el-icon class="el-icon--right" aria-hidden="true"><ArrowRight /></el-icon></el-button>
        <el-button
          v-if="mode === 'remove'"
          v-permission="'stock-group:member-update'"
          type="danger"
          plain
          :loading="removing" :disabled="!canRemove" @click="removeFromGroup"
        >从本组移出</el-button>
        <template v-else>
          <el-button v-permission="'stock-group:create'" :disabled="!canAssign" @click="openCreate">存为新分组</el-button>
          <el-button v-permission="'stock-group:member-update'" :disabled="!canAdd" @click="openAdd">加入已有分组</el-button>
        </template>
        <el-button size="small" text :disabled="busy" @click="selected = []">清空</el-button>
      </AppControlRow>
    </div>
  </el-card>

  <AppDialog v-model="createVisible" title="存为新分组" size="medium">
    <AppForm label-width="80px">
      <el-form-item label="分组名" required>
        <el-input v-model="createForm.name" placeholder="如：5月观察龙头" maxlength="30" show-word-limit />
      </el-form-item>
      <el-form-item label="建组日期">
        <TradeDatePicker v-model="createForm.group_date" placeholder="默认最新交易日" clearable class="app-control-width-long" />
        <AppFormHelp>这批股票加入日期默认 = 建组日期（涨幅基准）</AppFormHelp>
      </el-form-item>
      <el-form-item label="分组说明">
        <el-input v-model="createForm.description" type="textarea" :rows="2" placeholder="可选" />
      </el-form-item>
      <el-form-item label="颜色">
        <el-color-picker v-model="createForm.color" :predefine="STOCK_GROUP_COLOR_PRESETS" />
        <AppFormHelp>用于列表标签和分组状态识别</AppFormHelp>
      </el-form-item>
    </AppForm>
    <div class="stock-batch-codes">
      将加入 {{ formatNumber(selected.length, 'count') }} 只：{{ selected.slice(0, 8).map(item => item.name || item.code).join('、') }}{{ selected.length > 8 ? ' …' : '' }}
    </div>
    <template #footer>
      <el-button @click="createVisible = false">取消</el-button>
      <el-button v-permission="'stock-group:create'" type="primary" :loading="creating" :disabled="!canSubmitCreate" @click="submitCreate">创建</el-button>
    </template>
  </AppDialog>

  <AppDialog v-model="addVisible" title="加入已有分组" size="narrow">
    <AppForm label-width="80px">
      <el-form-item label="目标分组" required>
        <AppSelect
          v-model="addTargetGid"
          filterable
          width="fill"
        >
          <el-option v-for="group in groups" :key="group.id" :value="group.id" :label="`${group.name}（${formatNumber(group.member_count, 'count')}）`" />
        </AppSelect>
      </el-form-item>
      <el-form-item label="加入日期">
        <TradeDatePicker v-model="addDate" placeholder="默认最新交易日" clearable class="app-control-width-long" />
        <AppFormHelp>作为这批股票的涨幅基准</AppFormHelp>
      </el-form-item>
    </AppForm>
    <div class="stock-batch-codes">将加入 {{ formatNumber(selected.length, 'count') }} 只（已在组内的保留原加入日期）</div>
    <template #footer>
      <el-button @click="addVisible = false">取消</el-button>
      <el-button v-permission="'stock-group:member-update'" type="primary" :loading="adding" :disabled="!canSubmitAdd" @click="submitAdd">加入</el-button>
    </template>
  </AppDialog>
</template>

<style scoped>
.stock-batch-card { border: 1px solid var(--app-border-notice-primary); flex: 0 0 auto; }
.stock-batch-row { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--app-space-4); flex-wrap: wrap; }
.stock-batch-info { display: flex; align-items: flex-start; gap: var(--app-space-3); flex: 1; min-width: 260px; }
.stock-batch-count { font-size: var(--app-font-size-table); white-space: nowrap; padding-top: 2px; }
.stock-batch-count b { color: var(--market-up-color); font-size: var(--app-font-size-data); line-height: var(--app-line-height-data); font-weight: var(--app-font-weight-section); }
.stock-batch-chips { --app-scroll-display: flex; --app-scroll-wrap: wrap; --app-scroll-gap: var(--app-space-control-gap); max-height: 64px; }
.stock-batch-more { color: var(--app-muted-text); font-size: var(--app-font-size-caption); }
.stock-batch-more { align-self: center; }
.stock-batch-ops { flex-shrink: 0; }
.stock-batch-codes { color: var(--el-text-color-secondary); font-size: var(--app-font-size-caption); margin-top: 4px; }
</style>
