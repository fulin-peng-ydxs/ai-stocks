<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import { hasPermission } from '@/utils/permission'
import { useCommandGuard } from '@/composables/useCommandGuard'
import { useResultScope } from '@/composables/useResultScope'
import { formatNumber } from '@/utils/numberFormat'
import AppControlRow from '@/components/AppControlRow.vue'
import AppForm from '@/components/AppForm.vue'
import AppTableCard from '@/components/AppTableCard.vue'
import { businessMessage, enumText } from '@/utils/displayText'
import { taskOutcomeDisplay } from '@/utils/taskOutcome'
import { vKeyboardActivate } from '@/directives/keyboardActivate'
import AppActionHint from '@/components/AppActionHint.vue'
import AppAdvancedSearch from '@/components/AppAdvancedSearch.vue'
import { useMenuPageTitle } from '@/composables/useMenuPageTitle'
import AppTableColumn from '@/components/AppTableColumn.vue'
import CheckupReportContent from './components/CheckupReportContent.vue'
import AppHoverInfo from '@/components/AppHoverInfo'
import { checkupIssueFilters, visibleQualityRows, qualityDetailText, intradayRecoveryAction } from './qualityReport'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PAGE_SIZE_OPTIONS } from '@/constants/pagination'
import { ElMessage, ElMessageBox } from 'element-plus'
import { createLatestRequestGuard } from '@/utils/latestRequestGuard'
import {
  getDataQuality, fixQualityIssue, ignoreQualityIssue, restoreQualityMonitoring,
  resetQualityIssue, recoverQualityBatch, ignoreQualityBatch,
  markDelisted, getDelistingInfo, createTask, getTask,
  ISSUE_TYPE_LABEL, ISSUE_TYPES_ACTIVE, sortQualityIssueTypes, SEVERITY_LABEL, ISSUE_STATUS_LABEL, ISSUE_LAYER, LAYER_LABEL,
  RECOVER_ACTION_LABEL,
  type AsyncTask, type DataQuality, type QualityIssue, type QualityIgnoreScope, type CheckupIssueItem, type CheckupReport,
} from '@/api/data'
import AppFilterSelect from '@/components/AppFilterSelect.vue'
import AppDatePicker from '@/components/AppDatePicker.vue'
import AppSearchInput from '@/components/AppSearchInput.vue'
import AppDataTable from '@/components/AppDataTable.vue'
import AppDialog from '@/components/AppDialog.vue'
import AppDetailDrawer from '@/components/AppDetailDrawer.vue'
import QualityDiagnosticContent from './components/QualityDiagnosticContent.vue'
import AppRowActions from '@/components/AppRowActions.vue'
import AppStateBlock from '@/components/AppStateBlock.vue'
import HelpTip from '@/components/HelpTip.vue'
import HelpTipItem from '@/components/HelpTipItem.vue'
import PageSegmented from '@/components/PageSegmented.vue'
import PageSettingSection from '@/components/PageSettingSection.vue'
import PageSettingItem from '@/components/PageSettingItem.vue'
import PageSettingsDrawer from '@/components/PageSettingsDrawer.vue'
import PageSettingsTrigger from '@/components/PageSettingsTrigger.vue'
import PageToggleRow from '@/components/PageToggleRow.vue'
import { usePageSettings } from '@/composables/usePageSettings'
import { useComponentPageSizeSession } from '@/composables/useComponentPageSizeSession'
import LayoutHost from '@/layout/components/LayoutHost.vue'
import { getPageLayout } from '@/layout'
import { useRemoteLayoutConfig } from '@/composables/useRemoteLayoutConfig'
import { useTableSort } from '@/composables/useTableSort'
import { getErrorMessage, isTimeoutError } from '@/utils/error'
import { formatDateTimeSeconds, formatDateOnly } from '@/utils/dateTime'
import type { AppRowAction } from '@/components/rowActions'

const route = useRoute()
const router = useRouter()
const settingsOpen = ref(false)
const diagnosticOpen = ref(false)
const diagnosticRow = ref<QualityIssue | null>(null)
const statusFilterOptions = Object.entries(ISSUE_STATUS_LABEL)
  .map(([value, label]) => ({ value, label }))
const severityFilterOptions = Object.entries(SEVERITY_LABEL)
  .map(([value, label]) => ({ value, label }))
const issueTypeFilterOptions = computed(() => {
  const showHistory = !filters.value.status.length || filters.value.status.some(s => ['resolved', 'ignored'].includes(s))
  const types = showHistory ? Object.keys(ISSUE_TYPE_LABEL) : [...new Set([...ISSUE_TYPES_ACTIVE, ...filters.value.issue_type])]
  return sortQualityIssueTypes(types).map(value => ({ value, label: enumText(ISSUE_TYPE_LABEL, value, '未识别问题类型')
    + (ISSUE_TYPES_ACTIVE.includes(value as any) ? '' : '（历史类型）') }))
})
// 默认筛选/隐藏已办属业务态偏好，保留 usePageSettings；默认排序与列显隐迁入组件配置层（plan.md §13.3）。
const qualityDefaults = {
  defaultStatus: 'todo' as 'todo' | 'all' | 'open',
  defaultSeverity: 'all' as 'all' | 'high',
  hideDoneRows: false,
}
const { settings, isDirty, reset, hydrated } = usePageSettings('data-quality', qualityDefaults)

// 布局声明统一取自 pageRegistry（单一事实源），不再页面内联手写 PageLayout。
const qualityLayout = getPageLayout('data-quality')
const {
  effective: qualityEffective,
  knobs: layoutKnobs,
  setKnob,
  valueOf,
  sourceOf,
  isDirty: layoutDirty,
  resetAll: resetLayout,
  componentValueOf,
  setComponentKnob,
  componentSourceOf,
  layerValuesOf,
  componentLayerValuesOf, componentAllowedLayers, saveRemoteUserConfig,
} = useRemoteLayoutConfig(qualityLayout)

// 抽屉「布局」「组件设置」两段由 PageSettingsDrawer 按元数据自动渲染（见 pageRegistry.componentMeta）。
const drawerConfig = { knobs: layoutKnobs, valueOf, sourceOf, setKnob, componentValueOf, setComponentKnob, componentSourceOf, layerValuesOf, componentLayerValuesOf, componentAllowedLayers, save: saveRemoteUserConfig }

// 抽屉写值由 ComponentAutoSettings 自动渲染；页面只保留渲染要读的 getter。
const hiddenColumns = computed<string[]>(() => (componentValueOf('table', 'hiddenColumns') as string[]) ?? [])
function colVisible(key: string): boolean {
  return !hiddenColumns.value.includes(key)
}
function tableBorder(slotId: string): boolean {
  return componentValueOf(slotId, 'border') === true
}
const loading = ref(false)
const loadError = ref('')
const data = ref<DataQuality | null>(null)
const page = ref(1)
const applyFilter = () => {
  page.value = 1
  void load()
}
const { pageSize: size, changePageSize } = useComponentPageSizeSession({
  resolveDefault: () => componentValueOf('table', 'pageSize'),
  resetPage: () => {
    page.value = 1
  },
  reload: load,
})
// 类型/严重度/状态多选；默认勾选「未处理 + 修复中」（待办两态），code 为模糊文本
const filters = ref<{ issue_type: string[]; severity: string[]; status: string[]; code: string }>(
  { issue_type: [], severity: [], status: ['open', 'fixing'], code: '' })
const assetType = ref<'all' | 'stock' | 'index'>('all')
const assetOptions = [
  { label: '全部对象', value: 'all' }, { label: '个股', value: 'stock' }, { label: '指数', value: 'index' },
]
watch(assetType, () => { if (!suppressFilterReload) { page.value = 1; void load() } })
const QUALITY_SORT_FIELDS = ['time', 'severity'] as const
const { sortBy, sortOrder, elementDefaultSort, onSortChange } = useTableSort<(typeof QUALITY_SORT_FIELDS)[number]>({
  slotId: 'table',
  defaultSort: 'time:desc',
  componentValueOf,
  allowedFields: QUALITY_SORT_FIELDS,
  onChanged: () => {
    page.value = 1
    void load()
  },
})

const sevType: Record<string, 'danger' | 'warning' | 'info'> = { high: 'danger', mid: 'warning', low: 'info' }
const statType: Record<string, 'info' | 'warning' | 'success'> = {
  open: 'info', fixing: 'warning', resolved: 'success', ignored: 'info',
}
const displayList = computed(() => visibleQualityRows(
  data.value?.list ?? [], settings.hideDoneRows, filters.value.status,
))

const defaultStatusFilters = computed(() => settings.defaultStatus === 'all'
  ? []
  : settings.defaultStatus === 'open'
    ? ['open']
    : ['open', 'fixing'])
const defaultSeverityFilters = computed(() => settings.defaultSeverity === 'high' ? ['high'] : [])
function applyDefaultFilters() {
  filters.value.status = [...defaultStatusFilters.value]
  filters.value.severity = [...defaultSeverityFilters.value]
}
const hasQueryFilters = computed(() => (
  assetType.value !== 'all' ||
  filters.value.issue_type.length > 0
  || filters.value.code.trim() !== ''
  || filters.value.status.join(',') !== defaultStatusFilters.value.join(',')
  || filters.value.severity.join(',') !== defaultSeverityFilters.value.join(',')
))
let suppressFilterReload = false

const batchScope = useResultScope(currentBatchFilter)
const qualityListRequest = createLatestRequestGuard()
async function load() {
  const requestId = qualityListRequest.begin()
  const requestedScope = batchScope.capture()
  loading.value = true
  loadError.value = ''
  try {
    const result = await getDataQuality({
      asset_type: assetType.value === 'all' ? undefined : assetType.value,
      issue_type: filters.value.issue_type.join(',') || undefined,
      severity: filters.value.severity.join(',') || undefined,
      status: filters.value.status.join(',') || undefined,
      code: filters.value.code.trim() || undefined,
      page: page.value, size: size.value,
      sort_by: sortBy.value,
      sort_order: sortOrder.value,
    })
    if (!qualityListRequest.isCurrent(requestId)) return
    batchScope.accept(requestedScope)
    data.value = result
  } catch (error) {
    if (!qualityListRequest.isCurrent(requestId)) return
    loadError.value = getErrorMessage(error, '数据质量加载失败')
  } finally {
    if (qualityListRequest.isCurrent(requestId)) loading.value = false
  }
}

// 筛选变更自动触发（列表交互标准）；多选数组用 deep 监听
watch(() => [filters.value.issue_type, filters.value.severity, filters.value.status],
  () => {
    if (suppressFilterReload) return
    page.value = 1
    load()
  }, { deep: true })

async function applyDefaultFiltersOnce(): Promise<void> {
  suppressFilterReload = true
  applyDefaultFilters()
  page.value = 1
  await nextTick()
  suppressFilterReload = false
  await load()
}
watch(
  [() => settings.defaultStatus, () => settings.defaultSeverity, hydrated],
  ([status, severity], [oldStatus, oldSeverity, wasHydrated]) => {
    if (status === oldStatus && severity === oldSeverity) return
    // 首次远端偏好可能晚于显式下钻。仅在用户随后修改默认设置时替换本次选择。
    if (!wasHydrated && hasRouteFilters()) return
    void applyDefaultFiltersOnce()
  },
)

async function resetQueryFilters(): Promise<void> {
  if (!hasQueryFilters.value) return
  suppressFilterReload = true
  assetType.value = 'all'
  filters.value.issue_type = []
  filters.value.code = ''
  applyDefaultFilters()
  page.value = 1
  await nextTick()
  suppressFilterReload = false
  await load()
}

// 轮询任务到终态后回调（完成即自动刷新列表，闭环4）。返回任务结果供按真实结果提示。
async function waitTask(taskId: string): Promise<AsyncTask> {
  let timeoutWarned = false
  for (;;) {
    try {
      // 状态轮询的单次超时不代表后台任务失败：静默该请求的全局错误 toast，
      // 保留 task_id 并继续轮询，避免用户重复提交实际仍在运行的写任务。
      const t = await getTask(taskId, { silent: true })
      if (['done', 'failed', 'interrupted'].includes(t.status)) {
        return t
      }
    } catch (error) {
      if (!isTimeoutError(error)) throw error
      if (!timeoutWarned) {
        timeoutWarned = true
        ElMessage.warning('状态查询暂时超时，后台任务仍在运行，正在自动重试')
      }
    }
    await new Promise((r) => setTimeout(r, 1000))
  }
}

const auth = useAuthStore()
const mayFix = computed(() => hasPermission(auth.role, auth.permissions, 'data-quality:fix'))
const mayRun = computed(() => hasPermission(auth.role, auth.permissions, 'data-task:manage'))
const restoreCommand = useCommandGuard()
const busyId = ref<number | null>(null)
const rowCommandId = ref<number | null>(null)
const writing = computed(() => verifyRunning.value || busyId.value !== null || rowCommandId.value !== null
  || batching.value || ignoring.value || delisting.value)
const mutationBusy = computed(() => writing.value || restoreCommand.busy.value)
function rowReady(row: QualityIssue) {
  return mayFix.value && !loading.value && !loadError.value && !writing.value && data.value?.list.includes(row) === true
}
function canActOn(row: QualityIssue) {
  return !restoreCommand.busy.value && rowReady(row)
}
function canProcess(row: QualityIssue) {
  return row.status === 'open' && canActOn(row)
}
async function fixOne(row: QualityIssue) {
  if (!canProcess(row)) return
  busyId.value = row.id
  row.status = 'fixing'
  try {
    const action = intradayRecoveryAction(row)
    const { task_id } = await fixQualityIssue(row.id, action?.recheck ?? false)
    ElMessage.info(`正在${action?.label ?? RECOVER_ACTION_LABEL[row.issue_type] ?? '恢复'}：${row.code}…`)
    const t = await waitTask(task_id)
    // 执行终态与实际解决分开；等待来源的修复提示原因，不能弹出“恢复成功”。
    const succeeded = t.status === 'done' && (t.result?.ok ?? false)
    const outcome = taskOutcomeDisplay(t)
    ElMessage({ message: outcome.message,
      type: succeeded ? 'success' : outcome.tone === 'danger' ? 'error' : 'warning' })
    await load()
  } catch { row.status = 'open' } finally { busyId.value = null }
}

const ignoreDlg = ref(false)
const ignoreRow = ref<QualityIssue | null>(null)
const ignoreScope = ref<QualityIgnoreScope>('occurrence')
const ignoreBatch = ref(false)
const ignoreBatchLabel = ref('')
const ignoring = ref(false)
function openIgnore(row: QualityIssue) {
  if (!canProcess(row)) return
  ignoreRow.value = row
  ignoreBatch.value = false
  ignoreBatchLabel.value = ''
  ignoreScope.value = 'occurrence'
  ignoreDlg.value = true
}

async function confirmIgnore() {
  if (!canConfirmIgnore.value) return
  ignoring.value = true
  try {
    if (ignoreBatch.value) {
      const { count } = await ignoreQualityBatch(currentBatchFilter(), ignoreScope.value)
      ElMessage.success(ignoreScope.value === 'occurrence'
        ? `已将 ${formatNumber(count, 'count')} 条问题标记为本次正常`
        : `已将 ${formatNumber(count, 'count')} 条问题标记为整体正常；恢复监控前不再上报对应对象的同类问题`)
    } else {
      await ignoreQualityIssue(ignoreRow.value!.id, ignoreScope.value)
      ElMessage.success(ignoreScope.value === 'occurrence'
        ? '已忽略本次；问题消失后，本次忽略会自动失效'
        : '已整体忽略；恢复监控前不再上报该对象的同类问题')
    }
    ignoreDlg.value = false
    await load()
  } catch { /* 拦截器弹错 */ } finally { ignoring.value = false }
}

function canRestoreMonitoring(row: QualityIssue) {
  return row.status === 'ignored' && !!row.ignore_active && rowReady(row)
}
async function restoreMonitoring(row: QualityIssue) {
  await restoreCommand.run(String(row.id), () => canRestoreMonitoring(row), async () => {
    try {
      await restoreQualityMonitoring(row.id)
      ElMessage.success('已恢复监控')
      await load()
    } catch { /* 拦截器弹错 */ }
  }, async () => {
    try {
      await ElMessageBox.confirm(
        '恢复后，当前异常若仍存在，将在下一次质检或采集时重新上报。确认恢复监控？',
        '恢复监控', { confirmButtonType: 'warning', type: 'warning' })
      return true
    } catch { return false }
  })
}

// 手动复位「修复中」→「未处理」：修复任务失败/中断/卡死时解套，让问题重新可恢复
async function resetOne(row: QualityIssue) {
  if (row.status !== 'fixing' || !canActOn(row)) return
  rowCommandId.value = row.id
  try {
    await resetQualityIssue(row.id)
    ElMessage.success('已复位为未处理，可重新发起恢复')
    await load()
  } catch { /* 拦截器弹错 */ } finally { rowCommandId.value = null }
}

// 标记退市：应对数据源退市识别不准（一直把已退市股报缺口/滞后）。指定退市日 → 写 delist_date +
// 重新核验缺口/滞后；退市前仍缺失的历史不能直接关闭。仅缺口/滞后类可用。
const GAP_TYPES = ['history_data_gap', 'data_gap', 'stale']
const delistDlg = ref(false)
const delistRevoke = ref(false)
const delistReason = ref('')
const delistInfo = ref<Awaited<ReturnType<typeof getDelistingInfo>> | null>(null)
const delistRow = ref<QualityIssue | null>(null)
const delistDate = ref('')
const delisting = ref(false)
const delistRequest = createLatestRequestGuard()
const delistLoadingId = ref<number | null>(null)
function canDelist(row: QualityIssue) {
  return GAP_TYPES.includes(row.issue_type) && row.status !== 'fixing' && canActOn(row)
}
async function openDelist(row: QualityIssue) {
  if (!canDelist(row) || delistLoadingId.value === row.id || delistDlg.value) return
  const seq = delistRequest.begin()
  delistLoadingId.value = row.id
  delistInfo.value = null
  delistRow.value = row
  delistDate.value = ''
  delistRevoke.value = false
  delistReason.value = ''
  try {
    const info = await getDelistingInfo(row.id)
    if (!delistRequest.isCurrent(seq) || !canDelist(row) || info.code !== row.code) return
    delistInfo.value = info
    delistDate.value = delistInfo.value.delist_date || ''
    delistDlg.value = true
  } catch { /* 请求失败时不显示过期资料 */ } finally {
    if (delistRequest.isCurrent(seq)) delistLoadingId.value = null
  }
}

function qualityRowActions(row: QualityIssue): AppRowAction[] {
  return [...qualityManagementActions(row), {
    key: 'diagnostic', kind: 'navigation', label: '查看诊断详情', permission: 'data-quality:view', placement: 'more',
    onClick: () => { diagnosticRow.value = row; diagnosticOpen.value = true },
  }]
}

function qualityManagementActions(row: QualityIssue): AppRowAction[] {
  if (row.status === 'ignored' && row.ignore_active) {
    return [{
      key: 'restore-monitoring',
      label: '恢复监控',
      testId: `quality-restore-monitoring-${row.id}`,
      type: 'warning',
      permission: 'data-quality:fix',
      disabled: restoreCommand.busy.value || !canRestoreMonitoring(row),
      loading: restoreCommand.isActive(String(row.id)),
      onClick: () => restoreMonitoring(row),
    }]
  }
  const delist: AppRowAction = {
    key: 'delist', label: row.status === 'open' ? '标记退市' : '修正退市标记',
    type: 'danger', permission: 'data-quality:fix',
    disabled: !canDelist(row), loading: delistLoadingId.value === row.id,
    onClick: () => openDelist(row),
  }
  if (row.status !== 'open' && row.status !== 'fixing') return GAP_TYPES.includes(row.issue_type) ? [delist] : []
  const busy = !canActOn(row)
  const fixingElsewhere = row.status === 'fixing' && busyId.value !== row.id
  return [
    {
      key: 'recover',
      label: fixingElsewhere ? '处理中…' : (intradayRecoveryAction(row)?.label ?? RECOVER_ACTION_LABEL[row.issue_type] ?? '恢复'),
      tooltip: intradayRecoveryAction(row)?.tooltip,
      type: 'primary',
      permission: 'data-quality:fix',
      loading: busyId.value === row.id,
      disabled: !canProcess(row),
      onClick: () => fixOne(row),
    },
    {
      key: 'reset',
      label: '复位',
      type: 'warning',
      permission: 'data-quality:fix',
      visible: fixingElsewhere,
      disabled: busy,
      loading: rowCommandId.value === row.id,
      onClick: () => resetOne(row),
    },
    { ...delist, visible: GAP_TYPES.includes(row.issue_type), placement: 'more' },
    {
      key: 'ignore',
      label: '标记正常',
      testId: `quality-ignore-${row.id}`,
      type: 'info',
      permission: 'data-quality:fix',
      disabled: busy,
      placement: 'more',
      onClick: () => openIgnore(row),
    },
  ]
}
const canConfirmDelist = computed(() => Boolean(delistDlg.value && delistRow.value && canDelist(delistRow.value)
  && delistInfo.value?.code === delistRow.value.code
  && delistReason.value.trim() && (delistRevoke.value ? delistInfo.value?.delist_date_manual : delistDate.value)))
async function confirmDelist() {
  if (!delistRow.value || !canConfirmDelist.value) return
  delisting.value = true
  try {
    const r = await markDelisted(delistRow.value.id, delistRevoke.value ? null : delistDate.value, delistReason.value.trim())
    const task = await waitTask(r.task_id)
    if (task.status !== 'done') { ElMessage.error(businessMessage(task.message, '退市标记更新未完成，请查看任务')); return }
    ElMessage.success(businessMessage(task.message, '退市标记已更新并重新质检'))
    delistDlg.value = false
    await load()
  } catch { /* 拦截器弹错 */ } finally { delisting.value = false }
}

function rowClass({ row }: { row: QualityIssue }): string {
  return row.status === 'resolved' || row.status === 'ignored' ? 'row-done' : ''
}

function toggleIssueType(issueType: string) {
  const selected = filters.value.issue_type
  filters.value.issue_type = selected.includes(issueType)
    ? selected.filter((t) => t !== issueType)
    : [...selected, issueType]
}

const verifyRunning = ref(false)
async function runVerify() {
  if (!mayRun.value || mutationBusy.value || confirmingRecovery.value) return
  verifyRunning.value = true
  try {
    const { task_id } = await createTask('verify')
    ElMessage.info('质检任务已提交，可在「数据采集 › 任务中心」查看进度')
    const t = await waitTask(task_id)
    if (t.status === 'done') ElMessage.success(businessMessage(t.message, '质检完成'))
    else if (t.status === 'failed') ElMessage.error(businessMessage(t.message, '质检失败，请前往任务中心查看日志'))
    else ElMessage.warning(businessMessage(t.message, '质检已终止'))
    await load()
  } catch { /* 并发/非超时错误由拦截器提示 */ } finally { verifyRunning.value = false }
}

// 结构体检（checkup 任务）：本地 SQL 的结构/价格正确性/字段契约核查，结果以只读报告弹窗呈现。
// 与质检互补——能查出质检盲区（如在市股逐行 total_mv 缺失），但不写台账、无修复闭环。
const checkupRunning = ref(false)
const checkupOpen = ref(false)
const checkupReport = ref<CheckupReport | null>(null)
async function locateCheckupIssue(item: CheckupIssueItem) {
  suppressFilterReload = true
  assetType.value = 'all'
  filters.value = checkupIssueFilters(item)
  page.value = 1
  checkupOpen.value = false
  await nextTick()
  suppressFilterReload = false
  await load()
  if (item.status === 'unrecorded') ElMessage.info('该缺口尚未入账，请先运行数据质检')
}
async function runCheckup() {
  if (!mayRun.value || checkupRunning.value) return
  checkupRunning.value = true
  try {
    const { task_id } = await createTask('checkup')
    ElMessage.info('数据结构体检中…（也可在「数据采集 › 任务中心」看实时日志）')
    const t = await waitTask(task_id)
    const report = (t.result?.checkup ?? null) as CheckupReport | null
    if (report) {
      checkupReport.value = report
      checkupOpen.value = true
    } else {
      ElMessage.warning(businessMessage(t.message, '体检未返回结果'))
    }
  } catch { /* 并发/错误由拦截器提示 */ } finally { checkupRunning.value = false }
}

const batching = ref(false)
const confirmingRecovery = ref(false)
const ignoreScopeKey = ref('')
const batchBlockReason = computed(() => {
  if (!mayFix.value) return '没有质检处理权限'
  if (!Object.values(currentBatchFilter()).some(Boolean)) return '请先选择对象类型、问题类型、严重度或输入代码/名称'
  if (loading.value) return '正在核对待处理问题'
  if (loadError.value || !batchScope.matches.value) return '请先按当前条件查询'
  if (!data.value?.batch_open_count) return '此范围没有待处理问题'
  if (mutationBusy.value || delistLoadingId.value !== null) return '正在处理问题'
  return ''
})
const canBatch = computed(() => !batchBlockReason.value && !confirmingRecovery.value && !ignoreDlg.value)
const canConfirmIgnore = computed(() => ignoreDlg.value && !ignoring.value && (ignoreBatch.value
  ? !batchBlockReason.value && batchScope.capture() === ignoreScopeKey.value
  : Boolean(ignoreRow.value && canProcess(ignoreRow.value))))
function currentBatchFilter() {
  const f = filters.value
  return {
    asset_type: assetType.value === 'all' ? undefined : assetType.value,
    issue_type: f.issue_type.length ? f.issue_type : undefined,
    severity: f.severity.length ? f.severity : undefined,
    code: f.code.trim() || undefined,
  }
}

function batchLabel() {
  const f = filters.value
  return [assetType.value === 'all' ? '' : assetOptions.find(o => o.value === assetType.value)?.label, f.issue_type.map((t) => enumText(ISSUE_TYPE_LABEL, t, '未识别问题类型')).join('、'),
                 f.severity.map((s) => `${SEVERITY_LABEL[s]}危`).join('、'),
                 f.code.trim()].filter(Boolean).join(' / ')
}

async function batchRecover() {
  if (!canBatch.value) return
  const key = batchScope.capture()
  const scope = batchLabel()
  confirmingRecovery.value = true
  try {
    await ElMessageBox.confirm(
      `将对当前筛选【${scope}】下所有「待处理」问题按类型分派恢复（复检通过才标记已解决），`
      + '可能较久，可随时在任务中心「终止」。确认？', '一键恢复', { confirmButtonType: 'warning', type: 'warning' })
  } catch { return } finally { confirmingRecovery.value = false }
  if (!canBatch.value || key !== batchScope.capture()) return
  batching.value = true
  try {
    const { count } = await recoverQualityBatch(currentBatchFilter())
    ElMessage.success(`已提交批量恢复 ${formatNumber(count, 'count')} 条，前往任务中心查看进度（可终止）`)
    router.push('/data/ingest')   // 跳任务中心看进度/实时日志
  } catch { /* 400无匹配/409并发 由拦截器提示 */ } finally { batching.value = false }
}

function batchMarkNormal() {
  if (!canBatch.value) return
  ignoreRow.value = null
  ignoreBatch.value = true
  ignoreScopeKey.value = batchScope.capture()
  ignoreBatchLabel.value = batchLabel()
  ignoreScope.value = 'occurrence'
  ignoreDlg.value = true
}

function hasRouteFilters() {
  return !!(route.query.severity || route.query.issue_type || route.query.code)
}

// 工作区按路径缓存，二次下钻不会重新挂载。一次替换筛选，避免旧代码、类型或页码混入新查询。
async function applyQualityRoute() {
  suppressFilterReload = true
  assetType.value = 'all'
  page.value = 1
  const { severity, code, issue_type: issueType } = route.query
  const validSeverity = typeof severity === 'string' && ['high', 'mid', 'low'].includes(severity)
  const stock = typeof code === 'string' ? code : ''
  filters.value = {
    code: stock,
    issue_type: typeof issueType === 'string'
      ? issueType.split(',').filter(key => Object.prototype.hasOwnProperty.call(ISSUE_TYPE_LABEL, key)) : [],
    severity: validSeverity ? [severity] : hasRouteFilters() ? [] : [...defaultSeverityFilters.value],
    status: stock ? [] : validSeverity ? ['open'] : [...defaultStatusFilters.value],
  }
  await nextTick()
  suppressFilterReload = false
  await load()
}
onMounted(applyQualityRoute)
watch(() => route.fullPath, (_, from) => {
  if (route.path === '/data/quality' && (hasRouteFilters() || from.split('?')[0] === '/data/overview')) {
    void applyQualityRoute()
  }
})
const menuPageTitle = useMenuPageTitle()
</script>

<template>
  <LayoutHost :component-value-of="componentValueOf" :layout="qualityEffective">
    <template #action>
    <div class="lh-action">
    <div class="page-head">
      <div>
      <h2 class="app-page-title">
        {{ menuPageTitle }}
        <HelpTip title="数据质量怎么来的、怎么处理？" :width="480">
          <HelpTipItem question="质量问题如何闭环">
            <ul>
              <li>个股四层、分时、ST 点时事实与板块专项质量台账中的每条问题按类型采用对应恢复手段，只有复检通过才标记「已解决」。</li>
            </ul>
          </HelpTipItem>
          <HelpTipItem question="质量口径是什么">
            <ul>
              <li>L1 入库闸门、L2 字段契约、L3 正确性、L4 覆盖鲜活；ST 和板块专项独立检查。已拒用的原始股本和接口市值差异不计业务异常，但会保留来源核验提醒；实际股本缺失或非法仍会报告。</li>
            </ul>
          </HelpTipItem>
          <HelpTipItem question="问题从哪里来">
            <ul>
              <li>采集入库自动记录 L1 问题。</li>
              <li>本页「立即质检」与定时「数据质检」使用同一方法检查 L2 至 L4、ST、市场指数和板块专项问题。</li>
              <li>恢复后复检通过会解决问题，并重扫同类板块问题以同步收敛关联台账。</li>
            </ul>
          </HelpTipItem>
          <HelpTipItem question="何时恢复或标记正常">
            <ul>
              <li>缺口先按漏采重采，源端确无数据则确认为停牌且不再上报；新股首日大涨等真实极端值可标记正常。</li>
              <li>需要批量处理时，先按问题类型、严重度或对象筛选，再选择仅忽略本次或整体忽略。</li>
            </ul>
          </HelpTipItem>
        </HelpTip>
      </h2>
      <p class="page-subtitle">本页统计业务数据异常；接口原始负数及来源差异见「结构体检」中的来源核验提醒。</p>
      </div>
      <AppControlRow class="page-head-actions">
        <AppActionHint :text="batchBlockReason" :disabled="!canBatch" label="一键恢复" v-permission="'data-quality:fix'">
          <el-button type="warning" plain :loading="batching" :disabled="!canBatch"
                      @click="batchRecover">
            一键恢复
          </el-button>
        </AppActionHint>
        <AppActionHint :text="batchBlockReason" :disabled="!canBatch" label="一键标记正常" v-permission="'data-quality:fix'">
          <el-button type="info" plain
                     :loading="ignoring && ignoreBatch" :disabled="!canBatch"
                     @click="batchMarkNormal">
            一键标记正常
          </el-button>
        </AppActionHint>
        <el-button v-permission="'data-task:manage'" type="primary"
                   :loading="verifyRunning" :disabled="mutationBusy || confirmingRecovery" @click="runVerify">立即质检</el-button>
        <el-button v-permission="'data-task:manage'" :loading="checkupRunning" @click="runCheckup">结构体检</el-button>
        <el-button :loading="loading" @click="load">刷新</el-button>
        <PageSettingsTrigger :dirty="isDirty || layoutDirty" @click="settingsOpen = true" />
      </AppControlRow>
    </div>

    <el-card shadow="never" class="filter-card">
    <AppAdvancedSearch
      group="quality"
      :states="{
        status: { value: filters.status, options: statusFilterOptions, clear: () => filters.status = [] },
        severity: { value: filters.severity, options: severityFilterOptions, clear: () => filters.severity = [] },
        type: { value: filters.issue_type, options: issueTypeFilterOptions, clear: () => filters.issue_type = [] },
        keyword: { value: filters.code, clear: () => { filters.code = ''; applyFilter() } }
      }"
    >
      <template #context>
        <PageSegmented v-model="assetType" :options="assetOptions" aria-label="质量问题对象"
          data-testid="quality-asset-type" />
      </template>
      <template #status>
        <AppFilterSelect v-model="filters.status" :options="statusFilterOptions"
        :visible-tag-count="2" placeholder="状态" />
      </template>
      <template #severity>
        <AppFilterSelect v-model="filters.severity" :options="severityFilterOptions"
        :visible-tag-count="1" placeholder="严重度" />
      </template>
      <template #type>
        <AppFilterSelect v-model="filters.issue_type" :options="issueTypeFilterOptions"
        :visible-tag-count="3" placeholder="问题类型" />
      </template>
      <template #keyword>
        <AppSearchInput v-model="filters.code" placeholder="个股/指数/板块代码或名称" class="app-control-width-long" @search="applyFilter" />
      </template>
      <template #commands>
        <el-button data-testid="quality-reset-filters" :disabled="!hasQueryFilters" @click="resetQueryFilters">重置筛选</el-button>
        <div class="summary app-inline-info">
          <el-tag
            v-for="s in data?.summary ?? []"
            :key="s.issue_type"
            size="small"
            type="warning"
            :effect="filters.issue_type.includes(s.issue_type) ? 'dark' : 'plain'"
            class="sm-tag"
            :class="{ active: filters.issue_type.includes(s.issue_type) }"
            tabindex="0"
            role="checkbox"
            :aria-checked="filters.issue_type.includes(s.issue_type)"
            @click="toggleIssueType(s.issue_type)"
            v-keyboard-activate
          >
            {{ enumText(ISSUE_TYPE_LABEL, s.issue_type, '未识别问题类型') }}: {{ s.n }}
          </el-tag>
        </div>
      </template>
    </AppAdvancedSearch>
    </el-card>
    </div>
    </template>

    <template #main>
    <AppTableCard>
      <AppStateBlock
        v-if="loadError"
        state="error"
        :title="data ? '数据质量刷新失败' : '数据质量加载失败'"
        :description="loadError"
        retry
        @retry="load"
      />
      <AppDataTable
        v-else
        :data="displayList"
        size="small"
        :loading="loading"
        :border="tableBorder('table')"
        :row-class-name="rowClass"
        :default-sort="elementDefaultSort"
        :pagination="{ currentPage: page, pageSize: size, total: data?.total ?? 0, pageSizes: PAGE_SIZE_OPTIONS }"
        @sort-change="onSortChange"
        @page-change="(p: number) => { page = p; load() }"
        @size-change="changePageSize"
      >
        <AppTableColumn v-if="colVisible('severity')" label="严重度" prop="severity" sortable="custom">
          <template #default="{ row }">
            <el-tag :type="sevType[row.severity] ?? 'info'" size="small" effect="dark">{{ enumText(SEVERITY_LABEL, row.severity, '级别未识别') }}</el-tag>
          </template>
        </AppTableColumn>
        <AppTableColumn v-if="colVisible('code')" label="代码" prop="code" />
        <AppTableColumn v-if="colVisible('name')" label="名称" prop="name" />
        <AppTableColumn v-if="colVisible('date')" label="日期">
          <template #default="{ row }">{{ formatDateOnly(row.trade_date) }}</template>
        </AppTableColumn>
        <AppTableColumn v-if="colVisible('layer')" label="层">
          <template #default="{ row }">
            <AppHoverInfo :content="LAYER_LABEL[ISSUE_LAYER[row.issue_type]] ?? '—'" placement="top">
              <span class="layer-tag">{{ ISSUE_LAYER[row.issue_type] ?? '—' }}</span>
            </AppHoverInfo>
          </template>
        </AppTableColumn>
        <AppTableColumn v-if="colVisible('type')" label="类型">
          <template #default="{ row }">{{ enumText(ISSUE_TYPE_LABEL, row.issue_type, '未识别问题类型') }}</template>
        </AppTableColumn>
        <AppTableColumn v-if="colVisible('detail')" label="详情" single-line>
          <template #default="{ row }">{{ qualityDetailText(row.detail) }}</template>
        </AppTableColumn>
        <AppTableColumn v-if="colVisible('status')" label="状态">
          <template #default="{ row }">
            <span class="app-inline-info">
              <el-tag :type="statType[row.status] ?? 'info'" size="small" effect="plain">{{ enumText(ISSUE_STATUS_LABEL, row.status, '状态未识别') }}</el-tag>
              <span v-if="row.status === 'ignored' && row.ignore_scope" class="ignore-scope-label">
                {{ row.ignore_active
                  ? (row.ignore_scope === 'object' ? '整体' : '本次')
                  : (row.ignore_scope === 'object' ? '整体忽略已结束' : '本次豁免已结束') }}
              </span>
            </span>
          </template>
        </AppTableColumn>
        <AppTableColumn v-if="colVisible('detectedAt')" label="检出时间" prop="time" sortable="custom">
          <template #default="{ row }">{{ formatDateTimeSeconds(row.detected_at, '') }}</template>
        </AppTableColumn>
        <AppTableColumn label="操作" role="action" fixed="right">
          <template #default="{ row }">
            <AppRowActions :actions="qualityRowActions(row)" :inline-limit="2" />
          </template>
        </AppTableColumn>
      </AppDataTable>
    </AppTableCard>
    </template>

    <template #overlays>
    <AppDetailDrawer v-model="diagnosticOpen" title="诊断详情" size="xl"
      :subtitle="diagnosticRow ? `${[diagnosticRow.name, diagnosticRow.code].filter(Boolean).join(' · ')} · ${enumText(ISSUE_TYPE_LABEL, diagnosticRow.issue_type, '未识别问题类型')}` : ''">
      <QualityDiagnosticContent v-if="diagnosticRow" :key="diagnosticRow.id" :issue="diagnosticRow" />
    </AppDetailDrawer>
    <AppDialog v-model="ignoreDlg" title="选择忽略范围" size="narrow" data-testid="quality-ignore-dialog">
      <p class="ignore-tip">
        <template v-if="ignoreBatch">
          当前筛选【{{ ignoreBatchLabel }}】下所有“待处理”问题
        </template>
        <template v-else>
          {{ ignoreRow?.code || ignoreRow?.name || '当前对象' }} ·
          {{ ignoreRow ? (enumText(ISSUE_TYPE_LABEL, ignoreRow.issue_type, '未识别问题类型')) : '' }}
        </template>
      </p>
      <el-radio-group v-model="ignoreScope" class="ignore-scope-group" data-testid="quality-ignore-scope">
        <el-radio class="app-choice-card" value="occurrence" border>
          <span class="ignore-option-title">仅忽略本次（推荐）</span>
          <span class="ignore-option-note">异常持续期间不重复上报；消失后再发生会重新报告。</span>
        </el-radio>
        <el-radio class="app-choice-card" value="object" border>
          <span class="ignore-option-title">整体忽略</span>
          <span class="ignore-option-note">
            {{ ignoreBatch
              ? '持续忽略筛选结果中每个对象的同类问题，直到逐项恢复监控。'
              : '持续忽略该对象的同类问题，直到手动恢复监控。' }}
          </span>
        </el-radio>
      </el-radio-group>
      <template #footer>
        <el-button @click="ignoreDlg = false">取消</el-button>
        <el-button v-permission="'data-quality:fix'" type="primary" :loading="ignoring"
                   :disabled="!canConfirmIgnore" data-testid="quality-ignore-confirm" @click="confirmIgnore">确认忽略</el-button>
      </template>
    </AppDialog>

    <!-- 标记退市对话框 -->
    <AppDialog v-model="delistDlg" title="标记退市" size="narrow">
      <p class="delist-tip">
        用于<b>数据源退市识别不准</b>（已退市却仍被当在市股、持续报缺口/滞后）的场景。请填正式退市日期，不是最后交易日。
        按正式退市日期重新核验；退市前仍缺失的数据继续保留。人工值不会被普通采集覆盖，撤销后恢复接口值。
      </p>
      <AppForm label-width="84px">
        <el-form-item label="股票">
          <span>{{ delistRow?.code }} {{ delistRow?.name }}</span>
        </el-form-item>
        <el-form-item label="当前资料"><span>最后行情：{{ formatDateOnly(delistInfo?.last_bar_date, '无') }}；当前退市日：{{ formatDateOnly(delistInfo?.delist_date, '未设置') }}；接口退市日：{{ delistInfo?.delist_date_reported || '未返回' }}；{{ delistInfo?.delist_date_manual ? '人工确认' : '接口维护' }}</span></el-form-item>
        <el-form-item label="操作"><el-checkbox v-model="delistRevoke" :disabled="!delistInfo?.delist_date_manual">撤销人工标记，恢复接口值</el-checkbox></el-form-item>
        <el-form-item v-if="!delistRevoke" label="退市日期" required>
          <AppDatePicker v-model="delistDate" type="date" value-format="YYYY-MM-DD"
                         format="YYYY年MM月DD日" placeholder="请选择正式退市日期" />
        </el-form-item>
        <el-form-item label="依据/原因" required><el-input v-model="delistReason" type="textarea" :maxlength="1000" placeholder="退市依据，或撤销错误标记的原因" /></el-form-item>
      </AppForm>
      <template #footer>
        <el-button @click="delistDlg = false">取消</el-button>
        <el-button :type="delistRevoke ? 'warning' : 'danger'" :loading="delisting" :disabled="!canConfirmDelist" @click="confirmDelist">确认更新</el-button>
      </template>
    </AppDialog>

    <PageSettingsDrawer
      v-model="settingsOpen"
      title="数据质量"
      :dirty="isDirty || layoutDirty"
      page-key="data-quality"
      :config="drawerConfig"
      @reset="reset(); resetLayout()"
    >
      <template #business>
        <PageSettingSection section-key="default-query" title="默认查询">
          <PageSettingItem label="状态筛选">
            <PageSegmented v-model="settings.defaultStatus" aria-label="状态筛选" :options="[
              { label: '待办两态', value: 'todo' },
              { label: '仅未处理', value: 'open' },
              { label: '全部', value: 'all' },
            ]" />
          </PageSettingItem>
          <PageSettingItem label="严重度筛选">
            <PageSegmented v-model="settings.defaultSeverity" aria-label="严重度筛选" :options="[
              { label: '全部', value: 'all' },
              { label: '高危优先', value: 'high' },
            ]" />
          </PageSettingItem>
          <PageToggleRow v-model="settings.hideDoneRows" label="隐藏已解决/已忽略"
            tip="显式筛选已解决或已忽略状态时仍会显示，便于定位和复核已办问题。" />
        </PageSettingSection>
      </template>
    </PageSettingsDrawer>

    <AppDetailDrawer v-model="checkupOpen" title="数据结构体检报告" size="xl">
      <CheckupReportContent v-if="checkupReport" :report="checkupReport" @locate="locateCheckupIssue" />
    </AppDetailDrawer>
    </template>
  </LayoutHost>
</template>

<style scoped>
.page-head { display: flex; justify-content: space-between; align-items: flex-start; }
.layer-tag { font-family: var(--app-font-family-mono); font-size: var(--app-font-size-caption); color: var(--el-text-color-secondary); }
.summary { margin-left: auto; }
.sm-tag { cursor: pointer; user-select: none; }
.sm-tag:focus-visible {
  outline: var(--app-focus-ring);
  outline-offset: 2px;
}
.sm-tag.active {
  box-shadow: 0 0 0 1px var(--el-color-warning-light-3);
}
.muted { color: var(--el-text-color-secondary); }
.ignore-scope-label { color: var(--el-text-color-secondary); font-size: var(--app-font-size-caption); }
.ignore-tip { margin: 0 0 var(--app-space-4); color: var(--el-text-color-secondary); }
.ignore-scope-group { display: flex; flex-direction: column; align-items: stretch; gap: var(--app-space-3); }
.ignore-scope-group :deep(.el-radio) { margin: 0; align-items: flex-start; }
.ignore-scope-group :deep(.el-radio__label) { display: flex; flex-direction: column; gap: var(--app-space-1); white-space: normal; }
.ignore-option-title { color: var(--el-text-color-primary); font-weight: var(--app-font-weight-section); }
.ignore-option-note { color: var(--el-text-color-secondary); font-size: var(--app-font-size-caption); line-height: var(--app-line-height-comfy); }
:deep(.row-done > td.el-table__cell) { background: var(--app-section-bg); }
</style>
