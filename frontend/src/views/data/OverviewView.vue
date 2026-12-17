<script setup lang="ts">
import { vKeyboardActivate } from '@/directives/keyboardActivate'
import { formatPercent } from '@/utils/marketValue'
import { formatNumber, progressPercent } from '@/utils/numberFormat'
import AppControlRow from '@/components/AppControlRow.vue'
import { enumText } from '@/utils/displayText'
import { buildDomains, domains, domainOf, formatRowCount, tableNeedsAttention, type DomainKey } from './overviewDomains'
import { ArrowRight, ArrowUp, ArrowDown, Tickets, TrendCharts, Grid, DataAnalysis, FolderOpened, Setting } from '@element-plus/icons-vue'
import AppScrollArea from '@/components/AppScrollArea.vue'
import AppAdvancedSearch from '@/components/AppAdvancedSearch.vue'
import { useMenuPageTitle } from '@/composables/useMenuPageTitle'
import AppTableColumn from '@/components/AppTableColumn.vue'
import AppHoverInfo from '@/components/AppHoverInfo'
import DataMetricCard from '@/components/data/DataMetricCard.vue'
import DataMetricDetails from '@/components/data/DataMetricDetails.vue'
import { overviewMetrics, intradayCoverageText, type OverviewAction } from './overviewMetrics'
import AppDataTable from '@/components/AppDataTable.vue'
import AppDetailField from '@/components/AppDetailField.vue'
import AppDetailFields from '@/components/AppDetailFields.vue'
import AppFilterSelect from '@/components/AppFilterSelect.vue'
import AppPagination from '@/components/AppPagination.vue'
import AppSelect from '@/components/AppSelect.vue'
import AppSearchInput from '@/components/AppSearchInput.vue'
import AppStatusNotice from '@/components/AppStatusNotice.vue'
import StockCodeMultiSelect from '@/components/data/StockCodeMultiSelect.vue'
import { nextTick, onMounted, ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  getOverview, getCatalog, getDimensions, getStockQuality, LAYER_DESC, LAYER_ISSUE_SUMMARY,
  BOARD_ISSUE_ITEMS, ISSUE_TYPE_LABEL, ISSUE_LAYER, type Overview, type QualityLayer, type CatalogTable,
  type CatalogDatabaseSummary, type Dimension, type StockQuality,
} from '@/api/data'
import AppAsyncRegion from '@/components/AppAsyncRegion.vue'
import AppStateBlock from '@/components/AppStateBlock.vue'
import AppTabToolbar from '@/components/AppTabToolbar.vue'
import HelpHint from '@/components/HelpHint.vue'
import HelpTip from '@/components/HelpTip.vue'
import HelpTipItem from '@/components/HelpTipItem.vue'
import PageSegmented from '@/components/PageSegmented.vue'
import PageSettingSection from '@/components/PageSettingSection.vue'
import PageSettingItem from '@/components/PageSettingItem.vue'
import PageSettingsDrawer from '@/components/PageSettingsDrawer.vue'
import PageSettingsTrigger from '@/components/PageSettingsTrigger.vue'
import { usePageSettings } from '@/composables/usePageSettings'
import { useLegacyPageSettingsMigration } from '@/composables/useLegacyStockChartPreferenceMigration'
import { useDefaultedSessionValue } from '@/composables/useDefaultedSessionValue'
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '@/constants/pagination'
import LayoutHost from '@/layout/components/LayoutHost.vue'
import { getPageLayout } from '@/layout'
import { overviewPreferences, metricSlots } from './overviewPreferences'
import AppRowActions from '@/components/AppRowActions.vue'
import { useRemoteLayoutConfig } from '@/composables/useRemoteLayoutConfig'
import { useComponentPageSizeSession } from '@/composables/useComponentPageSizeSession'
import { getApiErrorCode, getErrorMessage, getErrorStatus } from '@/utils/error'
import { createLatestRequestGuard } from '@/utils/latestRequestGuard'
import { formatDateTimeSeconds, formatDateOnly } from '@/utils/dateTime'

const router = useRouter()
const settingsOpen = ref(false)
const rangeOptions = [{ label: '全部', value: false }, { label: '仅看异常', value: true }]
const overviewDefaults = {
  visibleDomains: domains.map(domain => domain.key),
  defaultAttentionOnly: false,
  defaultDomain: 'market' as DomainKey,
  focusLayer: 'all' as 'all' | 'L12' | 'L34',
}
const {
  settings, isDirty, reset, save: savePageSettings,
  whenHydrated: whenPageSettingsHydrated, legacySnapshot,
} = usePageSettings('data-overview', overviewDefaults, { deferUnknownFieldCleanup: true })

// 布局声明统一取自 pageRegistry（单一事实源），不再页面内联手写 PageLayout。
const overviewLayout = getPageLayout('data-overview')
const { defaultMetricKeys, migrateOverviewValues } = overviewPreferences(overviewLayout)
const {
  effective: overviewEffective,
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
  componentLayerValuesOf, componentAllowedLayers,
  whenRemoteHydrated, saveRemoteUserConfig, remoteSaveError,
} = useRemoteLayoutConfig(overviewLayout, migrateOverviewValues)

// 抽屉「布局 / 组件设置」由 PageSettingsDrawer 自动渲染；tabs 与表格字段按 registry 实例元数据继承。
const drawerConfig = { knobs: layoutKnobs, valueOf, sourceOf, setKnob, componentValueOf, setComponentKnob, componentSourceOf, layerValuesOf, componentLayerValuesOf, componentAllowedLayers, save: saveRemoteUserConfig }
useLegacyPageSettingsMigration({
  pageKey: 'data-overview',
  componentSourceOf, setComponentKnob, whenRemoteHydrated,
  whenPageSettingsHydrated, legacySnapshot, savePageSettings,
  saveRemoteUserConfig, remoteSaveFailed: () => remoteSaveError.value,
  legacyComponentMappings: metricSlots.map(slotId => ({
    legacyField: 'kpi',
    slotId,
    componentField: 'visibleItems',
    transform: (value: unknown) => {
      const keys = defaultMetricKeys(slotId)
      if (!value || typeof value !== 'object' || Array.isArray(value)) return keys
      return Object.entries(value).filter(([key, visible]) => keys.includes(key) && visible !== false)
        .map(([key]) => key)
    },
  })),
})
type WorkspaceTab = 'assets' | 'stocks' | 'board'
const workspaceTabDefault = computed<WorkspaceTab>(() => {
  const tab = componentValueOf('workspace', 'defaultActive')
  return tab === 'stocks' || tab === 'board' ? tab : 'assets'
})
const layersExpanded = ref(true)
const workspace = ref<{ $el: HTMLElement }>()
// 用户先行切换或从全景定位后，迟到的默认页签不能覆盖本次选择。
const workspaceChosen = ref(false)
const activeWorkspaceTab = useDefaultedSessionValue(workspaceTabDefault, {
  shouldSync: () => !workspaceChosen.value,
})
function locateWorkspace(tab: WorkspaceTab) {
  workspaceChosen.value = true
  activeWorkspaceTab.value = tab
  void nextTick(() => {
    if (activeWorkspaceTab.value !== tab) return
    const target = workspace.value?.$el
    if (!target?.isConnected) return
    target.scrollIntoView?.({ block: 'start', inline: 'nearest' })
    target.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true })
  })
}
const coreKeys = computed(() =>
  (componentValueOf('core', 'visibleItems') as string[] | undefined) ?? defaultMetricKeys('core'))
const panoramaKeys = computed(() =>
  (componentValueOf('panorama', 'visibleItems') as string[] | undefined) ?? defaultMetricKeys('panorama'))
function tableBorder(slotId: string): boolean {
  return componentValueOf(slotId, 'border') === true
}
function loadFailure(cause: unknown, subject: string, refresh: boolean) {
  if (getErrorStatus(cause) === 403 || getApiErrorCode(cause) === 403) {
    return { variant: 'permission' as const, title: `无权限查看${subject}`, retry: false }
  }
  const title = `${subject}${refresh ? '刷新' : '加载'}失败`
  return { title, description: getErrorMessage(cause, '请检查网络或稍后重试'), retry: true }
}
type LoadFailure = ReturnType<typeof loadFailure>

const loading = ref(true)
const error = ref<LoadFailure>()
const ov = ref<Overview | null>(null)
const tables = ref<CatalogTable[]>([])
const dims = ref<Dimension[]>([])
const catalogSummary = ref<Partial<Record<'duckdb' | 'postgres', CatalogDatabaseSummary>>>({})
const catalogLoading = ref(false)
const catalogError = ref<LoadFailure>()
const dimensionsLoading = ref(true)
const dimensionsError = ref<LoadFailure>()

// 逐股质量
const sq = ref<StockQuality | null>(null)
const sqLoading = ref(true)
const sqError = ref<LoadFailure>()
const refreshing = computed(() =>
  loading.value || catalogLoading.value || dimensionsLoading.value || sqLoading.value,
)
const sqSelected = ref<string[]>([])
const sqPage = ref(1)
const { pageSize: sqSize, changePageSize: changeSqSize } = useComponentPageSizeSession({
  resolveDefault: () => componentValueOf('stockTable', 'pageSize'),
  fallback: DEFAULT_PAGE_SIZE,
  shouldSync: () => sq.value != null,
  resetPage: () => { sqPage.value = 1 },
  reload: () => loadSq(),
})

const DIM_STATUS: Record<string, { label: string; type: 'success' | 'info' | 'warning' }> = {
  collected: { label: '已采集', type: 'success' },
  partial: { label: '部分覆盖', type: 'warning' },
  planned: { label: '规划中', type: 'info' },
}

type AssetMode = 'all' | 'duckdb' | 'postgres' | 'planned'
const assetMode = ref<AssetMode>('all')
const assetKeyword = ref('')
const assetCategory = ref('')
const assetDomain = ref<DomainKey>()
// 全景切换只更新右侧指标，资产明细的筛选由具名操作单独设置。
const pickedDomain = ref<DomainKey>()
const rangeChosen = ref(false)
const attentionOnly = useDefaultedSessionValue(computed(() => settings.defaultAttentionOnly === true), {
  shouldSync: () => !rangeChosen.value,
})
function resetSettings() {
  pickedDomain.value = undefined
  rangeChosen.value = false
  workspaceChosen.value = false
  reset()
  resetLayout()
  attentionOnly.value = false
  activeWorkspaceTab.value = workspaceTabDefault.value
}
const assetAttentionOnly = ref(false)
const domainIcons = { basic: Tickets, market: TrendCharts, board: Grid, research: DataAnalysis, user: FolderOpened, system: Setting }
function clearDomain() {
  assetDomain.value = undefined
  assetAttentionOnly.value = false
}
function showAssets(domain: DomainKey, attention = false) {
  assetMode.value = 'all'
  // 全景只统计当前事实表。下钻时恢复相同口径，高级搜索仍可重新包含旧表。
  showLegacyAssets.value = false
  assetKeyword.value = ''
  assetCategory.value = ''
  assetDomain.value = domain
  assetAttentionOnly.value = attention
  locateWorkspace('assets')
}
function matchesDomain(row: CatalogTable) {
  if (assetDomain.value && domainOf(row) !== assetDomain.value) return false
  return !assetAttentionOnly.value || tableNeedsAttention(row)
}
const showLegacyAssets = ref(false)
const exactLoading = ref<Record<string, boolean>>({})
const exactErrors = ref<Record<string, string>>({})

const assetHiddenColumns = computed<string[]>(() =>
  (componentValueOf('assetTable', 'hiddenColumns') as string[]) ?? [],
)
function assetColumnVisible(key: string): boolean {
  return !assetHiddenColumns.value.includes(key)
}

// 物理表目录与规划维度分场景展示；维度注册仍负责补充 DuckDB 采集来源。
const enrichedTables = computed(() => {
  const dimByTable: Record<string, Dimension> = {}
  for (const d of dims.value) for (const t of d.tables) dimByTable[t] = d
  return tables.value.map((t) => {
    const d = dimByTable[t.table]
    return { ...t, data_source: t.data_source === '—' ? d?.source ?? '—' : t.data_source }
  })
})

const plannedAssets = computed(() => dims.value.filter((d) =>
  d.status === 'planned'
  && d.tables.every((table) => !tables.value.some((item) => item.table === table)),
))

const activeAssetCount = computed(() =>
  (catalogSummary.value.duckdb?.active_tables ?? 0)
  + (catalogSummary.value.postgres?.active_tables ?? 0),
)
const assetModeOptions = computed(() => [
  { label: catalogReady.value ? `全部 ${activeAssetCount.value}` : '全部', value: 'all' },
  { label: catalogReady.value ? `DuckDB ${catalogSummary.value.duckdb?.active_tables ?? 0}` : 'DuckDB', value: 'duckdb' },
  { label: catalogReady.value ? `PG ${catalogSummary.value.postgres?.active_tables ?? 0}` : 'PG', value: 'postgres' },
  { label: catalogReady.value && !dimensionsError.value && !dimensionsLoading.value
    ? `规划中 ${plannedAssets.value.length}` : '规划中', value: 'planned' },
])

const categoryOptions = computed(() => {
  const values = assetMode.value === 'planned'
    ? plannedAssets.value.map((item) => item.status)
    : enrichedTables.value.filter(matchesDomain)
      .filter(item => showLegacyAssets.value || item.lifecycle !== 'legacy_readonly')
      .filter((item) => assetMode.value === 'all' || item.database === assetMode.value)
      .map((item) => item.category)
  return [...new Set(values)].sort().map((value) => ({
    value,
    label: assetMode.value === 'planned' ? DIM_STATUS[value]?.label ?? '状态未识别' : value,
  }))
})

const displayedAssets = computed(() => {
  const keyword = assetKeyword.value.trim().toLowerCase()
  if (assetMode.value === 'planned') {
    return plannedAssets.value.filter((item) => {
      if (assetCategory.value && item.status !== assetCategory.value) return false
      return !keyword
        || `${item.name_cn} ${item.dimension} ${item.descr} ${item.source}`.toLowerCase().includes(keyword)
    })
  }
  return enrichedTables.value.filter((item) => {
    if (!matchesDomain(item)) return false
    if (assetMode.value !== 'all' && item.database !== assetMode.value) return false
    if (!showLegacyAssets.value && item.lifecycle === 'legacy_readonly') return false
    if (assetCategory.value && item.category !== assetCategory.value) return false
    return !keyword
      || `${item.name_cn} ${item.table} ${item.category} ${item.purpose}`.toLowerCase().includes(keyword)
  })
})

const hasAssetFilters = computed(() => (
  assetMode.value !== 'all'
  || !!assetDomain.value
  || assetCategory.value !== ''
  || assetKeyword.value.trim() !== ''
  || showLegacyAssets.value
))

watch(assetMode, mode => {
  assetCategory.value = ''
  if (mode === 'planned') clearDomain()
})

const catalogRequest = createLatestRequestGuard()
// 重置期间仍允许检索和从全景下钻。后续编辑同时废弃旧重置的目录和筛选写入。
let filterRevision = 0
watch([assetMode, assetCategory, assetKeyword, assetDomain, assetAttentionOnly, showLegacyAssets],
  () => { filterRevision++ }, { flush: 'sync' })

async function loadCatalog(includeLegacy = showLegacyAssets.value, resetRevision?: number) {
  const request = catalogRequest.begin()
  const applicable = () => catalogRequest.isCurrent(request)
    && (resetRevision == null || filterRevision === resetRevision)
  catalogLoading.value = true
  catalogError.value = undefined
  try {
    const response = await getCatalog({ database: 'all', include_legacy: includeLegacy })
    if (!applicable()) return null
    tables.value = response.tables
    catalogSummary.value = response.summary
    return true
  } catch (e) {
    if (!applicable()) return null
    catalogError.value = loadFailure(e, '数据资产目录', tables.value.length > 0)
    tables.value = []
    catalogSummary.value = {}
    return false
  } finally {
    if (catalogRequest.isCurrent(request)) catalogLoading.value = false
  }
}

async function toggleLegacyAssets(value: boolean) {
  const previous = showLegacyAssets.value
  showLegacyAssets.value = value
  if (await loadCatalog(value) === false && showLegacyAssets.value === value) showLegacyAssets.value = previous
}

async function resetAssetFilters() {
  if (!hasAssetFilters.value) return
  // 旧表开关改变目录请求范围；先确保默认目录加载成功，失败时完整保留当前筛选态。
  const revision = filterRevision
  if (showLegacyAssets.value && (!await loadCatalog(false, revision) || revision !== filterRevision)) return
  assetMode.value = 'all'
  assetCategory.value = ''
  assetKeyword.value = ''
  showLegacyAssets.value = false
  clearDomain()
}

async function loadExactCount(row: CatalogTable) {
  exactLoading.value = { ...exactLoading.value, [row.key]: true }
  const nextErrors = { ...exactErrors.value }
  delete nextErrors[row.key]
  exactErrors.value = nextErrors
  try {
    const response = await getCatalog({
      database: row.database,
      include_legacy: row.lifecycle === 'legacy_readonly',
      table: row.table,
      count_mode: 'exact',
    })
    const exact = response.tables[0]
    if (!exact) throw new Error('精确统计未返回目标表')
    tables.value = tables.value.map((item) => item.key === exact.key ? exact : item)
  } catch (e) {
    exactErrors.value = { ...exactErrors.value, [row.key]: getErrorMessage(e, '精确统计失败') }
  } finally {
    exactLoading.value = { ...exactLoading.value, [row.key]: false }
  }
}

function formatBytes(value: number | null): string {
  if (value == null) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let size = value
  let index = 0
  while (size >= 1024 && index < units.length - 1) { size /= 1024; index += 1 }
  return `${formatNumber(size, index === 0 ? 'count' : 'decimal')} ${units[index]}`
}

const DB_LABEL = { duckdb: 'DuckDB', postgres: 'PostgreSQL' } as const
function databaseLabel(value: string): string {
  return DB_LABEL[value as keyof typeof DB_LABEL] ?? value
}
const SCOPE_LABEL: Record<string, string> = {
  market_global: '全市场共享',
  platform_global: '平台全局',
  tenant_user: '租户 + 用户',
  user: '单用户',
  runtime_global: '运行态全局',
}
const LIFECYCLE_LABEL: Record<string, string> = {
  active: '当前事实',
  legacy_readonly: '迁移旧表',
  unregistered: '待登记',
}
const METADATA_SOURCE_LABEL: Record<string, string> = {
  explicit: '表级注解',
  database_comment: '数据库注释',
  glossary: '公共词典',
  generated: '命名规则生成',
  fallback: '待补充',
}

function freshnessPolicyLabel(row: CatalogTable): string {
  const policy = row.freshness_policy
  if (!policy || policy.mode === 'not_applicable') return '不适用'
  if (policy.mode === 'snapshot_child') return '关联有效快照业务日'
  const comparison = policy.comparison === 'not_before' ? '不早于' : '等于'
  return `${policy.column || '业务日'} ${comparison} 全局最新交易日`
}

function qualityPolicyLabel(row: CatalogTable): string {
  const policy = row.quality_policy
  if (!policy || policy.mode === 'not_applicable') return '未纳入表级质检'
  if (policy.mode === 'all_issues') return '全部未解决质量问题'
  if (policy.mode === 'pending_outbox') return '待投递事件数'
  return `${policy.issue_types.length} 类质量规则`
}

function fieldMetadataSource(field: CatalogTable['fields'][number]): string {
  const name = METADATA_SOURCE_LABEL[field.name_source] ?? field.name_source
  const description = METADATA_SOURCE_LABEL[field.description_source]
    ?? field.description_source
  return `中文名：${name}；说明：${description}`
}

function formatQualityIssues(row: CatalogTable): string {
  if (row.open_issues == null) return '—'
  return row.open_issues > 0 ? `${formatNumber(row.open_issues, 'count')} 待处理` : '0'
}

// 表级质量徽章：纳入鲜活度（最新时间空/滞后 → 不再误判"正常"）。
function tableFreshness(row: CatalogTable): { type: string; text: string } {
  if (row.lifecycle === 'legacy_readonly') return { type: 'info', text: '只读旧表' }
  if (row.fresh === false) return { type: 'danger', text: row.latest_time ? '数据滞后' : '无数据' }
  if (row.fresh == null) return { type: 'info', text: '不适用' }
  return { type: 'success', text: '鲜活' }
}

const metrics = computed(() => overviewMetrics(error.value ? null : ov.value))
const catalogReady = computed(() =>
  !catalogError.value && (!catalogLoading.value || tables.value.length > 0)
  && catalogSummary.value.duckdb?.connected !== false && catalogSummary.value.postgres?.connected !== false,
)
const summaryMetrics = computed(() => {
  const items = metrics.value.filter(item => !error.value && ov.value &&
    ['latestTradeDate', 'codes', 'barRows', 'quality'].includes(item.key))
  const summary = catalogSummary.value
  const complete = catalogReady.value && summary.duckdb && summary.postgres
  items.splice(3, 0, {
    key: 'assets', label: '在用数据表',
    value: complete ? formatNumber(activeAssetCount.value, 'count') : '—',
    unit: complete ? '张' : undefined,
    summary: complete ? `DuckDB ${formatNumber(summary.duckdb?.active_tables, 'count')} · PG ${formatNumber(summary.postgres?.active_tables, 'count')}`
      : catalogLoading.value ? '正在加载' : '目录不可用',
    info: { kind: 'help', text: '只统计两库的当前事实表，不含迁移旧表、未登记表和规划维度。' },
  })
  return items.filter(item => coreKeys.value.includes(item.key))
})

// 卡片外壳只展示，所有导航均由具名入口触发；页内定位与台账处理不混用。
function metricTarget(action?: OverviewAction) {
  return !action || action === 'stocks' || action === 'board' ? 'local' : 'page'
}
function metricAction(action?: OverviewAction) {
  if (action === 'stocks') locateWorkspace('stocks')
  else if (action === 'gaps') gotoQuality(undefined, 'history_data_gap,stale')
  else if (action === 'intraday-ingest') router.push({ path: '/data/ingest', query: { task_type: 'intraday_ingest' } })
  else if (action === 'intraday-quality') gotoQuality(undefined, 'intraday_gap,intraday_partial,intraday_invalid')
  else if (action === 'st-refresh') gotoStRefresh()
  else if (action === 'board') locateWorkspace('board')
}
const intradayIssueTypes = 'intraday_gap,intraday_partial,intraday_invalid'
function gotoStockIntraday(code: string) {
  router.push({ path: '/data/quality', query: { code, issue_type: intradayIssueTypes } })
}

// 逐股四层列（DM-D15）：每列即一层，hover 出具体结果，点击进对应解决页。
// 列头短名（去掉 "Lx " 前缀）；层定义说明统一引用 data.ts 的权威 LAYER_DESC（单一出处）
const LAYER_CN: Record<string, string> = {
  L1: '入库闸门', L2: '字段契约', L3: '正确性', L4: '覆盖鲜活',
}
function layerCell(k: string, lay: any): { type: string; text: string; tip: string } {
  if (!lay) return { type: 'info', text: '—', tip: '' }
  if (lay.ok) {
    return { type: 'success', text: '达标', tip: `当前未发现问题。${LAYER_DESC[k] || ''}` }
  }
  const breakdown = (lay.breakdown || [])
    .map((item: { issue_type: string; count: number }) =>
      `${enumText(ISSUE_TYPE_LABEL, item.issue_type, '未识别问题类型')} ${item.count} 项`)
  if (k === 'L1') return {
    type: 'danger',
    text: `${lay.issues} 问题`,
    tip: `${breakdown.join(' · ') || `入库闸门有 ${lay.issues} 项待处理问题`} 查看台账可定位对应问题`,
  }
  if (k === 'L2') {
    const hasMissing = Boolean(lay.mv_detail)
    const hasInvalid = Number(lay.mv_invalid_days || 0) > 0
    const parts: string[] = []
    if (lay.capital_detail) parts.push(lay.capital_detail)
    if (hasMissing) parts.push(lay.mv_detail)
    if (hasInvalid) {
      const range = lay.mv_invalid_lo
        ? `（${lay.mv_invalid_lo}~${lay.mv_invalid_hi || lay.mv_invalid_lo}）`
        : ''
      parts.push(`市值数值异常：${lay.mv_invalid_detail || `${lay.mv_invalid_days} 天不符合字段契约`}${range}`)
    }
    const text = lay.capital_issues || (hasMissing && hasInvalid) ? '不达标' : hasInvalid ? '异常' : '缺'
    return {
      type: 'danger',
      text,
      tip: `${parts.join(' · ') || '市值字段契约不达标'} 查看台账可定位对应问题`,
    }
  }
  if (k === 'L3') return {
    type: 'danger',
    text: `${lay.issues} 问题`,
    tip: `${breakdown.join(' · ') || `正确性有 ${lay.issues} 项待处理问题`} 查看台账可定位对应问题`,
  }
  // L4
  const parts: string[] = []
  if (lay.history_gap_days) parts.push(`全历史缺口 ${lay.history_gap_days} 个交易日（含近端）`)
  if (lay.gap_days) parts.push(`缺口 ${lay.gap_days} 个交易日${lay.gap_lo ? `（${lay.gap_lo}~${lay.gap_hi}）` : ''}`)
  if (lay.stale_days) parts.push(`滞后 ${lay.stale_days} 个交易日`)
  return { type: 'danger', text: '不达标', tip: (parts.join(' · ') || '覆盖/鲜活不达标') + ' 查看台账定位历史缺口和滞后；台账由质检任务更新' }
}
function layerSummaryText(layer: QualityLayer): string {
  return LAYER_ISSUE_SUMMARY[layer.layer]?.(layer.issues) ?? `${layer.issues} 项`
}
function layerDetails(layer: QualityLayer) {
  return [
    { label: '达标股票', value: `${formatNumber(layer.pass_stocks, 'count')} / ${formatNumber(layer.total, 'count')} 只` },
    { label: '未达标股票', value: `${formatNumber(Math.max(layer.total - layer.pass_stocks, 0), 'count')} 只` },
    { label: '问题统计', value: layerSummaryText(layer) },
  ]
}
function shouldShowLayer(k: string): boolean {
  if (settings.focusLayer === 'L12') return k === 'L1' || k === 'L2'
  if (settings.focusLayer === 'L34') return k === 'L3' || k === 'L4'
  return true
}
function goLayer(k: string, row: any) {
  const lay = row.layers[k]
  if (!lay || lay.ok) return
  // 覆盖帧是实时检查，台账由扫描更新；明确查看台账，不暗中切到采集参数页。
  const types = k === 'L4'
    ? ['history_data_gap', 'stale']
    : k === 'L2' ? ['capital_gap', 'capital_invalid', 'capital_mismatch', 'mv_missing', 'mv_invalid']
      : lay.breakdown?.length
        ? lay.breakdown.map((item: { issue_type: string }) => item.issue_type)
        : Object.keys(ISSUE_LAYER).filter((type) => ISSUE_LAYER[type] === k)
  router.push({ path: '/data/quality', query: { code: row.code, ...(types.length ? { issue_type: types.join(',') } : {}) } })
}

function gotoStRefresh() {
  router.push({ path: '/data/ingest', query: { task_type: 'stock_ingest', recipe: 'st_status_refresh' } })
}
async function load() {
  // 各区独立呈现与重试；主概览不等待目录、规划维度或逐股质量。
  await Promise.all([loadOverview(), loadCatalog(), loadDimensions(), loadSq()])
}

const overviewRequest = createLatestRequestGuard()
async function loadOverview() {
  const request = overviewRequest.begin()
  loading.value = true
  error.value = undefined
  try {
    const response = await getOverview()
    if (overviewRequest.isCurrent(request)) ov.value = response
  } catch (e) {
    if (!overviewRequest.isCurrent(request)) return
    error.value = loadFailure(e, '数据概览', !!ov.value)
    ov.value = null
  } finally {
    if (overviewRequest.isCurrent(request)) loading.value = false
  }
}

const dimensionsRequest = createLatestRequestGuard()
async function loadDimensions() {
  const request = dimensionsRequest.begin()
  dimensionsLoading.value = true
  dimensionsError.value = undefined
  try {
    const response = await getDimensions()
    if (dimensionsRequest.isCurrent(request)) dims.value = response.dimensions
  } catch (e) {
    if (!dimensionsRequest.isCurrent(request)) return
    dimensionsError.value = loadFailure(e, '规划维度', dims.value.length > 0)
    dims.value = []
  } finally {
    if (dimensionsRequest.isCurrent(request)) dimensionsLoading.value = false
  }
}

const stockQualityRequest = createLatestRequestGuard()
async function loadSq() {
  const request = stockQualityRequest.begin()
  sqLoading.value = true
  sqError.value = undefined
  try {
    const response = await getStockQuality({
      codes: sqSelected.value.length ? sqSelected.value.join(',') : undefined,
      page: sqPage.value, size: sqSize.value,
    })
    if (stockQualityRequest.isCurrent(request)) sq.value = response
  } catch (error) {
    if (!stockQualityRequest.isCurrent(request)) return
    sqError.value = loadFailure(error, '逐股质量', !!sq.value)
    sq.value = null
  } finally {
    if (stockQualityRequest.isCurrent(request)) sqLoading.value = false
  }
}
function onSqSelect() { sqPage.value = 1; loadSq() }

function gotoQuality(severity?: string, issueType?: string) {
  const q: Record<string, string> = {}
  if (severity) q.severity = severity
  if (issueType) q.issue_type = issueType
  router.push(Object.keys(q).length ? { path: '/data/quality', query: q } : '/data/quality')
}
function gotoBoard() {
  router.push({ path: '/data/ingest', query: { task_type: 'board', mode: 'update' } })
}
const boardCoverageItems = computed(() => {
  const board = ov.value?.board
  return [
    {
      key: 'member',
      label: '成分覆盖',
      desc: '板块字典已匹配成分股的覆盖进度',
      ready: board?.member_ready,
      target: board?.member_target,
    },
    {
      key: 'bar',
      label: '指数覆盖',
      desc: '板块指数行情可用于趋势对照的覆盖进度',
      ready: board?.bar_ready,
      target: board?.bar_target,
    },
    {
      key: 'fund',
      label: '资金流覆盖',
      desc: '资金流快照可用于板块热度跟踪的覆盖进度',
      ready: board?.fund_ready,
      target: board?.fund_target,
    },
  ].map((item) => {
    const key = item.key as 'member' | 'bar' | 'fund'
    const missing = Math.max((item.target ?? 0) - (item.ready ?? 0), 0)
    const ignored = Math.min(missing, Math.max(board?.coverage_handling?.[key]?.ignored ?? 0, 0))
    const pending = missing - ignored
    const confirmed = ignored > 0 && pending === 0
    return {
      ...item, ignored, pending, confirmed,
      pct: coveragePct(item.ready, item.target),
      status: confirmed ? undefined : coverageStatus(item.ready, item.target),
    }
  })
})
// 真实覆盖率不因人工确认而增加；补采状态只统计尚未确认的实际缺失。
const boardCoverageState = computed(() => {
  const items = boardCoverageItems.value
  if (items.some((item) => item.pending > 0)) return { label: '待补采', type: 'warning' as const }
  if ((ov.value?.board?.open_issues ?? 0) > 0) return { label: '待处理', type: 'warning' as const }
  if (items.some((item) => item.ignored > 0)) return { label: '缺失已人工确认', type: 'info' as const }
  if (!items.some((item) => item.target)) return { label: '尚无覆盖目标', type: 'info' as const }
  return { label: '已完成', type: 'success' as const }
})
const boardOverallCoverage = computed(() => {
  const totals = boardCoverageItems.value.reduce((acc, item) => ({
    ready: acc.ready + (item.ready ?? 0),
    target: acc.target + (item.target ?? 0),
  }), { ready: 0, target: 0 })
  return totals.target ? coveragePct(totals.ready, totals.target) : null
})
const boardIssueItems = computed(() => {
  const issues = ov.value?.board?.issues_by_type ?? {}
  const known = BOARD_ISSUE_ITEMS
    .map((item) => ({ ...item, count: issues[item.key] ?? 0 }))
    .filter((item) => item.count > 0)
  const knownKeys = new Set<string>(BOARD_ISSUE_ITEMS.map((item) => item.key))
  // 未登记展示名的类型也保留真实筛选键，不能把“其他板块问题”跳成全系统台账。
  const other = Object.entries(issues).filter(([key, count]) => count > 0 && !knownKeys.has(key))
    .map(([key, count]) => ({ key, count, label: enumText(ISSUE_TYPE_LABEL, key, '未识别问题类型'), hint: ISSUE_TYPE_LABEL[key] ? '前往对应质量台账查看' : '问题类型尚未登记' }))
  return [...known, ...other]
})
const boardFreshnessItems = computed(() => {
  const board = ov.value?.board
  const latest = ov.value?.latest_trade_date || ''
  return [
    {
      key: 'bar', label: '板块指数', value: board?.latest_bar_date,
      ...coverageFreshness(board?.latest_bar_date, latest, board?.bar_ready, board?.bar_target,
        boardCoverageItems.value.find((item) => item.key === 'bar')?.confirmed),
    },
    {
      key: 'fund', label: '资金流快照', value: board?.latest_fund_date,
      ...coverageFreshness(board?.latest_fund_date, latest, board?.fund_ready, board?.fund_target,
        boardCoverageItems.value.find((item) => item.key === 'fund')?.confirmed),
    },
  ]
})
const boardCoverageRows = computed(() => boardCoverageItems.value.map(item => {
  const fresh = boardFreshnessItems.value.find(entry => entry.key === item.key)
  const known = !!item.target && item.ready != null
  return {
    ...item, known, latest: fresh?.value,
    stale: known && !!fresh?.stale,
    state: !known ? '暂无统计' : fresh?.status ?? (item.pending ? '待补采' : item.confirmed ? '缺失已人工确认' : '已覆盖'),
  }
}))
const boardSummary = computed(() => {
  const board = ov.value?.board
  return [
    { label: '板块总数', value: formatNumber(board?.board_dict, 'count') },
    { label: '概念板块', value: formatNumber(board?.concept_count, 'count') },
    { label: '行业板块', value: formatNumber(board?.industry_count, 'count') },
    { label: '综合覆盖', value: formatPercent(boardOverallCoverage.value, { input: 'percent', completion: true }) },
    { label: '待处理问题', value: formatNumber(board?.open_issues, 'count'), warning: !!board?.open_issues },
  ]
})
const panorama = computed(() => {
  const overview = error.value ? null : ov.value
  return buildDomains(
    overview, catalogReady.value ? tables.value : null,
    overview ? metrics.value.filter(item => panoramaKeys.value.includes(item.key)) : [],
    boardCoverageItems.value, boardFreshnessItems.value.filter(item => item.stale).map(item => item.key),
  )
})
const selectedDomain = computed(() => panorama.value.find(domain => domain.key === assetDomain.value))
const displayedDomains = computed(() => panorama.value.filter(domain => settings.visibleDomains.includes(domain.key)))
const shownDomains = computed(() => attentionOnly.value
  ? displayedDomains.value.filter(domain => domain.attention).map(domain => ({
    ...domain,
    // 覆盖缺失可能尚未生成台账，保留对应的板块详情入口。
    rows: domain.rows.filter(row => row.attention || (row.key === 'board' && domain.rows.some(item => item.attention))),
  }))
  : displayedDomains.value)
const activeDomain = computed(() => shownDomains.value.find(item => item.key === pickedDomain.value)
  ?? shownDomains.value.find(item => item.key === settings.defaultDomain)
  ?? shownDomains.value[0])
function domainLabel(domain: ReturnType<typeof buildDomains>[number]) {
  const counts = domain.total == null ? '表数不可用'
    : `${formatNumber(domain.total, 'count')} 张表，${formatNumber(domain.attentionCount, 'count')} 张异常表`
  return `${domain.title}，${counts}${domain.attention && !domain.attentionCount ? '，指标异常' : ''}`
}
const panoramaCounts = computed(() => ({
  total: shownDomains.value.reduce((sum, item) => sum + (item.total ?? 0), 0),
  flagged: shownDomains.value.reduce((sum, item) => sum + item.attentionCount, 0),
  max: Math.max(1, ...displayedDomains.value.map(item => item.total ?? 0)),
}))
const severityActions = computed(() => Object.entries({ high: '高危', mid: '中危', low: '低危' })
  .map(([key, label]) => ({
    key, label: `${label} ${formatNumber(ov.value?.quality.by_severity[key] ?? 0, 'count')} 项`,
    kind: 'navigation' as const, onClick: () => gotoQuality(key),
  })))
function dateOnly(value?: string | null): string {
  return formatDateOnly(value)
}
function boardUpdateStatus(status?: string): { label: string; type: 'success' | 'danger' | 'warning' | 'info' } {
  if (status === 'success') return { label: '成功', type: 'success' }
  if (status === 'partial') return { label: '部分完成', type: 'warning' }
  if (status === 'checked') return { label: '已复查', type: 'success' }
  if (status === 'failed') return { label: '失败', type: 'danger' }
  if (status === 'running') return { label: '运行中', type: 'warning' }
  return { label: status ? '状态未识别' : '未记录', type: 'info' }
}
function coverageText(ready: number | undefined, total: number | undefined): string {
  return `${formatNumber(ready, 'count')}/${formatNumber(total, 'count')}`
}
function coveragePct(ready: number | undefined, total: number | undefined): number {
  if (!total) return 0
  return progressPercent((ready ?? 0) / total)
}
// 与分层质量模型同阈值的状态档：ready/total ≥ 99% 绿、≥ 90% 橙、其余红。
function coverageStatus(ready: number | undefined, total: number | undefined): 'success' | 'warning' | 'exception' {
  if (!total) return 'exception'
  const rate = (ready ?? 0) / total
  if (rate >= 0.99) return 'success'
  if (rate >= 0.9) return 'warning'
  return 'exception'
}
// 日期追平只代表至少一个板块有当日数据；完整覆盖后才能称为整体“同步”。
function coverageFreshness(
  value: string | null | undefined,
  latest: string,
  ready: number | undefined,
  target: number | undefined,
  confirmed = false,
): { stale: boolean; confirmed?: boolean; status: string } {
  if (confirmed) return { stale: false, confirmed: true, status: '缺失已人工确认' }
  if (!value) return { stale: true, status: '无数据' }
  if (!latest || value < latest) return { stale: true, status: '滞后' }
  if (!target || (ready ?? 0) < target) return { stale: true, status: '未齐' }
  return { stale: false, status: '同步' }
}

onMounted(load)
const menuPageTitle = useMenuPageTitle()
</script>

<template>
  <LayoutHost :component-value-of="componentValueOf" :layout="overviewEffective">
    <template #action>
      <div class="page-head">
        <h2 class="app-page-title">
          {{ menuPageTitle }}
          <HelpTip title="数据概览看什么？" :width="420">
            <HelpTipItem question="页面提供什么">
              <ul>
                <li>按业务分类查看数据规模与覆盖，逐股分层体检展示日线四层质量，板块数据展示覆盖与问题明细。</li>
              </ul>
            </HelpTipItem>
            <HelpTipItem question="问题如何处理">
              <ul>
                <li>统计详情通过指标旁的信息入口查看；具名链接定位覆盖或质量台账，采集按钮进入任务参数页。</li>
              </ul>
            </HelpTipItem>
          </HelpTip>
        </h2>
        <AppControlRow class="page-head-actions">
          <el-button :loading="refreshing" @click="load">刷新</el-button>
          <PageSettingsTrigger :dirty="isDirty" @click="settingsOpen = true" />
        </AppControlRow>
      </div>
    </template>

    <template #core>
      <div class="overview-summary" data-testid="overview-summary">
        <!-- 摘要和全景分别消费概览、目录，独立降级。共享请求只在首次出现的区域提供恢复入口。 -->
        <AppStateBlock v-if="error" state="error" size="compact" v-bind="error" @retry="loadOverview" />
        <AppStateBlock
          v-else-if="loading && !ov"
          state="loading"
          title="正在加载数据概览…"
          size="compact"
        />
        <AppScrollArea v-if="summaryMetrics.length && (ov || !loading)" class="metric-scroll" axis="x" aria-label="核心数据指标">
          <div class="stat-grid" data-testid="overview-kpi-grid" v-loading="loading && !!ov">
            <DataMetricCard
              v-for="metric in summaryMetrics" :key="metric.key"
              class="core-metric" :class="{ 'quality-metric': metric.key === 'quality' }"
              :data-testid="metric.testId"
              :label="metric.label" :value="metric.value" :unit="metric.unit"
              :summary="metric.summary" :tone="metric.tone"
              :info="metric.info" :action-label="metric.actionLabel" :action-target="metricTarget(metric.action)"
              @action="metricAction(metric.action)"
            >
              <template v-if="metric.key === 'quality'" #header-action>
                <el-button data-navigation="page" link type="primary" size="small" data-button-kind="navigation" @click="gotoQuality()">
                  查看质量台账<el-icon class="el-icon--right" aria-hidden="true"><ArrowRight /></el-icon>
                </el-button>
              </template>
              <template v-if="metric.key === 'quality'" #action>
                <AppRowActions :actions="severityActions" :inline-limit="0" more-label="按等级查看"
                  aria-label="未解决质检按等级查看" test-id="overview-severity-menu" />
              </template>
            </DataMetricCard>
          </div>
        </AppScrollArea>
      </div>
    </template>

    <template #panorama>
      <section class="panorama" aria-label="数据全景" data-testid="overview-panorama">
        <div class="quality-heading">
          <div class="app-inline-info">
            <span class="app-section-title">数据全景</span>
            <HelpHint label="数据全景统计说明" text="每格代表一张在用表，按状态汇总。表数合计仅统计当前展示的分类。日期为对应数据的最新业务日。仅看异常显示可见指标中的覆盖缺口、未就绪、日期滞后或存在待处理项的分类。不同表可能关联同一问题，表数与台账项数分开统计。" />
          </div>
          <PageSegmented v-model="attentionOnly" test-id="overview-attention" aria-label="全景显示范围"
            :options="rangeOptions" @update:model-value="rangeChosen = true" />
        </div>
        <AppStateBlock v-if="catalogError" size="compact" state="error" v-bind="catalogError" @retry="loadCatalog()" />
        <AppStateBlock v-else-if="!catalogLoading && !catalogReady" size="compact" state="error"
          title="部分数据库未连接，暂不汇总表数" retry @retry="loadCatalog()" />
        <div v-if="activeDomain" class="panorama-grid">
          <div class="domain-map app-surface" role="group" aria-label="数据分类">
            <div class="quality-heading">
              <span v-if="catalogReady" class="panel-title">
                {{ formatNumber(panoramaCounts.total, 'count') }} 张表
                <span :class="{ 'attention-text': panoramaCounts.flagged }"> · {{ formatNumber(panoramaCounts.flagged, 'count') }} 张异常</span>
              </span>
              <span v-else class="app-caption-text">{{ catalogLoading ? '正在加载目录…' : '表数不可用' }}</span>
              <div class="app-inline-info app-caption-text">
                <span class="legend-key">未标异常</span><span class="legend-key flagged">异常</span>
              </div>
            </div>
            <div class="domain-line app-caption-text" aria-hidden="true">
              <span>数据分类</span><span>表数</span><span>分布 · 每格 1 张表</span><span>异常表</span>
            </div>
            <div v-for="domain in shownDomains" :key="domain.key" role="button" tabindex="0"
              class="domain-line domain-choice app-interaction-list-item"
              :aria-pressed="activeDomain.key === domain.key"
              :aria-label="domainLabel(domain)"
              :data-testid="`overview-choice-${domain.key}`" v-keyboard-activate @click="pickedDomain = domain.key">
              <span class="app-inline-info">
                <el-icon class="domain-icon"><component :is="domainIcons[domain.key]" /></el-icon>{{ domain.title }}
              </span>
              <span>{{ domain.total == null ? '—' : formatNumber(domain.total, 'count') }}</span>
              <span class="distribution" aria-hidden="true" :style="{ '--table-count': panoramaCounts.max }">
                <span v-for="n in (domain.total ?? 0)" :key="n" class="table-cell" :class="{ flagged: n <= domain.attentionCount }" />
              </span>
              <span :class="{ 'attention-text': domain.attention }">
                {{ domain.total == null ? '—' : formatNumber(domain.attentionCount, 'count') }}
                <span v-if="domain.attention && !domain.attentionCount" class="metric-alert">指标异常</span>
              </span>
            </div>
          </div>
          <article class="domain-panel app-surface" :aria-label="activeDomain.title + '指标'" aria-live="polite"
            :data-testid="`overview-domain-${activeDomain.key}`">
            <div class="quality-heading">
              <div class="app-inline-info">
                <el-icon class="domain-icon"><component :is="domainIcons[activeDomain.key]" /></el-icon>
                <span class="panel-title">{{ activeDomain.title }}</span>
                <span v-if="activeDomain.total != null" class="app-caption-text">{{ formatNumber(activeDomain.total, 'count') }} 张表</span>
              </div>
              <AppControlRow size="small">
                <el-button data-navigation="local" v-if="activeDomain.attentionCount" class="domain-alert" link type="warning"
                  data-button-kind="navigation" @click="showAssets(activeDomain.key, true)">
                  {{ formatNumber(activeDomain.attentionCount, 'count') }} 张异常表
                </el-button>
                <el-button data-navigation="local" link type="primary" data-button-kind="navigation" @click="showAssets(activeDomain.key)">
                  查看资产
                </el-button>
              </AppControlRow>
            </div>
            <DataMetricCard v-for="(row, index) in activeDomain.rows" :key="row.key" inline
              :featured="index === 0 && !!row.actionLabel"
              :data-testid="row.testId" :label="row.label" :value="row.value" :unit="row.unit"
              :summary="row.summary" :tone="row.tone" :info="row.info" :progress="row.progress"
              :attention="row.attention" :action-label="row.actionLabel" :action-target="metricTarget(row.action)" @action="metricAction(row.action)" />
            <span v-if="!activeDomain.rows.length && activeDomain.attentionCount" class="app-caption-text">
              查看异常表可定位数据滞后或待处理项
            </span>
            <span v-else-if="!activeDomain.rows.length" class="app-caption-text">
              {{ catalogLoading || loading ? '正在加载…' : !catalogReady || error ? '部分统计不可用' : '暂无可展示的统计' }}
            </span>
          </article>
        </div>
        <span v-else-if="!displayedDomains.length" class="app-caption-text">可在页面设置中选择要显示的分类。</span>
        <AppStateBlock v-else-if="loading || catalogLoading" state="loading" title="正在核对异常…" size="compact" />
        <span v-else-if="error || !catalogReady" class="app-caption-text">部分统计不可用，无法确认所有异常</span>
        <AppStateBlock v-else state="empty" size="compact" title="当前可见分类的指标与在用表未检出异常" />
      </section>
    </template>

    <template #workspace>
      <el-card
        shadow="never"
        class="app-workspace-card overview-workspace-card app-card-compact"
        ref="workspace"
        data-testid="overview-workspace"
      >
        <el-tabs v-model="activeWorkspaceTab" class="app-workspace-tabs overview-tabs"
          @update:model-value="workspaceChosen = true">
          <el-tab-pane label="数据资产" name="assets">
            <div class="app-workspace-panel overview-panel">
              <AppTabToolbar label="数据资产操作栏" data-testid="overview-assets-toolbar">
                <template #actions><AppAdvancedSearch
                  group="assets"
                  :states="{
                    category: { value: assetCategory, options: categoryOptions, clear: () => assetCategory = '' },
                    legacy: { selfLabelled: true, value: showLegacyAssets, active: !showLegacyAssets, summary: !showLegacyAssets ? '不包含迁移旧表' : '', available: assetMode === 'all' || assetMode === 'duckdb', clear: () => toggleLegacyAssets(true) },
                    keyword: { value: assetKeyword, clear: () => assetKeyword = '' }
                  }"
                >
                  <template #context>
                    <el-button v-if="selectedDomain" text type="primary"
                      data-testid="overview-clear-domain" @click="clearDomain">
                      {{ selectedDomain.title }}{{ assetAttentionOnly ? ' · 异常表' : '' }} · 清除分类
                    </el-button>
                    <PageSegmented
                      v-model="assetMode"
                      :options="assetModeOptions"
                      aria-label="数据资产数据库场景"
                      test-id="overview-asset-mode"
                      tone="primary"
                    />
                  </template>
                  <template #category>
                    <AppFilterSelect
                      v-model="assetCategory"
                      class="app-control-width-medium"
                      :options="categoryOptions"
                      :multiple="false"
                      placeholder="业务分类"
                      aria-label="数据资产业务分类"
                      data-testid="overview-asset-category"
                    />
                  </template>
                  <template #legacy>
                    <label v-if="assetMode === 'all' || assetMode === 'duckdb'" class="asset-legacy-toggle">
                      <span>查看迁移旧表</span>
                      <el-switch
                        :model-value="showLegacyAssets"
                        :loading="catalogLoading"
                        data-testid="overview-asset-legacy"
                        @change="toggleLegacyAssets(Boolean($event))"
                      />
                    </label>
                  </template>
                  <template #keyword>
                    <AppSearchInput
                      v-model="assetKeyword"
                      class="app-control-width-wide"
                      placeholder="搜索中文名、表名或用途"
                      :debounce-ms="150"
                      data-testid="overview-asset-search"
                    />
                  </template>
                  <template #commands>
                    <el-button
                      :disabled="!hasAssetFilters"
                      data-testid="overview-asset-reset-filters"
                      @click="resetAssetFilters"
                    >
                      重置筛选
                    </el-button>
                  </template>
                </AppAdvancedSearch></template>
                <template #description>
                  {{ assetMode === 'planned'
                    ? '规划维度不参与物理表统计'
                    : catalogReady ? `当前显示 ${formatNumber(displayedAssets.length, 'count')} 张；展开可查看真实字段并按需精确统计` : '' }}
                </template>
              </AppTabToolbar>

              <AppStateBlock
                v-if="assetMode === 'planned' && dimensionsError"
                state="error" v-bind="dimensionsError" @retry="loadDimensions"
              />
              <span v-else-if="catalogError" class="app-caption-text">数据资产目录不可用，请查看上方数据全景。</span>

              <AppDataTable
                v-else-if="assetMode === 'planned'"
                :data="displayedAssets"
                size="small"
                height="100%"
                aria-label="规划中数据资产表"
                data-testid="overview-planned-asset-table"
                :border="tableBorder('assetTable')"
                :loading="dimensionsLoading"
                row-key="dimension"
              >
                <AppTableColumn label="维度" prop="name_cn" />
                <AppTableColumn label="状态" role="status">
                  <template #default="{ row }">
                    <el-tag :type="DIM_STATUS[row.status]?.type ?? 'info'" size="small" effect="plain">
                      {{ DIM_STATUS[row.status]?.label ?? '状态未识别' }}
                    </el-tag>
                  </template>
                </AppTableColumn>
                <AppTableColumn label="预期来源" prop="source" />
                <AppTableColumn label="说明" prop="descr" />
              </AppDataTable>

              <AppDataTable
                v-else
                :data="displayedAssets"
                size="small"
                height="100%"
                :empty-text="hasAssetFilters ? '没有匹配的数据表，请调整或重置筛选' : '暂无数据表'"
                aria-label="数据资产表"
                data-testid="overview-asset-table"
                :border="tableBorder('assetTable')"
                :loading="catalogLoading"
                row-key="key"
              >
                <AppTableColumn type="expand">
                  <template #default="{ row }">
                    <div class="expand">
                      <AppDetailFields :columns="2">
                        <AppDetailField label="数据库" :value="databaseLabel(row.database)" />
                        <AppDetailField label="物理表" :value="row.table" />
                        <AppDetailField label="数据源" :value="row.data_source" />
                        <AppDetailField label="归属范围" :value="enumText(SCOPE_LABEL, row.ownership_scope, '归属待核验')" />
                        <AppDetailField label="表及索引空间" :value="formatBytes(row.storage_bytes)" />
                        <AppDetailField label="用途" :value="row.purpose" />
                        <AppDetailField label="事实源" :value="databaseLabel(row.source_of_truth)" />
                        <AppDetailField label="生命周期" :value="LIFECYCLE_LABEL[row.lifecycle]" />
                        <AppDetailField label="关联关系" :value="row.relations?.join('；')" />
                        <AppDetailField label="鲜活度策略" :value="freshnessPolicyLabel(row)" />
                        <AppDetailField label="质量策略" :value="qualityPolicyLabel(row)" />
                      </AppDetailFields>
                      <AppStatusNotice
                        v-if="row.metadata_issues?.length"
                        class="asset-local-error"
                        title="业务元数据尚未完成登记"
                        :description="row.metadata_issues.join('；')"
                        tone="warning"
                        size="compact"
                      />
                      <div class="asset-count-action">
                        <el-button
                          size="small"
                          :loading="exactLoading[row.key]"
                          data-testid="overview-asset-exact-count"
                          @click="loadExactCount(row)"
                        >精确统计行数</el-button>
                        <div
                          v-if="(row.row_count_mode === 'exact' && row.measured_at) || exactErrors[row.key]"
                          class="asset-count-status"
                        >
                          <span v-if="row.row_count_mode === 'exact' && row.measured_at" class="app-caption-text">
                            统计于 {{ formatDateTimeSeconds(row.measured_at) }}
                          </span>
                          <span v-if="exactErrors[row.key]" class="asset-count-error" role="alert">
                            {{ exactErrors[row.key] }}；已保留原统计结果
                          </span>
                        </div>
                      </div>
                      <AppDataTable v-if="row.fields?.length" :data="row.fields" size="small" class="fld-tbl" embedded>
                        <AppTableColumn label="字段" prop="name" />
                        <AppTableColumn label="中文名" prop="name_cn" />
                        <AppTableColumn label="原生类型" prop="type" />
                        <AppTableColumn label="可空" role="status">
                          <template #default="scope">{{ scope.row.nullable ? '是' : '否' }}</template>
                        </AppTableColumn>
                        <AppTableColumn label="默认值">
                          <template #default="scope"><span class="mono">{{ scope.row.default ?? '—' }}</span></template>
                        </AppTableColumn>
                        <AppTableColumn label="主键" role="status">
                          <template #default="scope">{{ scope.row.primary_key ? '是' : '—' }}</template>
                        </AppTableColumn>
                        <AppTableColumn label="外键" prop="references" />
                        <AppTableColumn label="元数据来源">
                          <template #default="scope">{{ fieldMetadataSource(scope.row) }}</template>
                        </AppTableColumn>
                        <AppTableColumn label="说明" prop="desc" />
                      </AppDataTable>
                    </div>
                  </template>
                </AppTableColumn>
                <AppTableColumn v-if="assetColumnVisible('category')" label="业务分类" prop="category" />
                <AppTableColumn v-if="assetMode === 'all' && assetColumnVisible('database')" label="数据库" role="status">
                  <template #default="{ row }">
                    <el-tag type="info" size="small" effect="plain">{{ databaseLabel(row.database) }}</el-tag>
                  </template>
                </AppTableColumn>
                <AppTableColumn v-if="assetColumnVisible('name')" label="数据名称" prop="name_cn">
                  <template #default="{ row }">
                    {{ row.name_cn }}
                    <el-tag v-if="row.lifecycle !== 'active' && !assetColumnVisible('lifecycle')" size="small" effect="plain" type="warning">
                      {{ LIFECYCLE_LABEL[row.lifecycle] }}
                    </el-tag>
                  </template>
                </AppTableColumn>
                <AppTableColumn v-if="assetColumnVisible('table')" label="物理表" prop="table">
                  <template #default="{ row }"><span class="mono">{{ row.table }}</span></template>
                </AppTableColumn>
                <AppTableColumn v-if="assetColumnVisible('lifecycle')" label="生命周期" role="status">
                  <template #default="{ row }">
                    <el-tag
                      :type="row.lifecycle === 'active' ? 'success' : row.lifecycle === 'unregistered' ? 'warning' : 'info'"
                      size="small"
                      effect="plain"
                    >
                      {{ LIFECYCLE_LABEL[row.lifecycle] }}
                    </el-tag>
                    <span v-if="row.lifecycle === 'legacy_readonly'" class="asset-fact-source">PG 事实源</span>
                  </template>
                </AppTableColumn>
                <AppTableColumn v-if="assetColumnVisible('rowCount')" label="行数" role="number">
                  <template #default="{ row }">{{ formatRowCount(row) }}</template>
                </AppTableColumn>

                <AppTableColumn
                  v-if="assetMode === 'duckdb' && assetColumnVisible('dataSource')"
                  label="数据源"
                  prop="data_source"
                />
                <AppTableColumn
                  v-if="assetMode !== 'postgres' && assetColumnVisible('latestTime')"
                  label="最新业务日"
                >
                  <template #default="{ row }">{{ row.freshness_policy?.column === 'trade_date' ? dateOnly(row.latest_time) : formatDateTimeSeconds(row.latest_time) }}</template>
                </AppTableColumn>
                <AppTableColumn
                  v-if="assetMode !== 'postgres' && assetColumnVisible('freshness')"
                  label="鲜活度"
                  role="status"
                >
                  <template #header>
                    <span class="app-inline-info">
                      <span>鲜活度</span>
                      <HelpTip title="表级鲜活度怎么判定？" :width="440">
                        <HelpTipItem question="时序表如何判定">
                          <ul>
                            <li>日线行情、市值指标和指数的最新数据时间须不早于全局最新交易日才算鲜活；为空或滞后时显示「无数据 / 数据滞后」，表级鲜活度与质量问题分列显示，不能用最大业务日证明全市场覆盖完整。</li>
                          </ul>
                        </HelpTipItem>
                        <HelpTipItem question="基础与台账表如何判定">
                          <ul>
                            <li>基础与台账表不套用行情鲜活度。失效 outbox 单独展示最后更新时间和待处理数。</li>
                          </ul>
                        </HelpTipItem>
                        <HelpTipItem question="连板天梯如何判定">
                          <ul>
                            <li>快照子表通过有效 snapshot_id 关联主表取得最新业务日，鲜活度以最新有效状态和全局交易日比较。</li>
                          </ul>
                        </HelpTipItem>
                      </HelpTip>
                    </span>
                  </template>
                  <template #default="{ row }">
                    <el-tag :type="tableFreshness(row).type as any" size="small" effect="plain">{{ tableFreshness(row).text }}</el-tag>
                  </template>
                </AppTableColumn>
                <AppTableColumn
                  v-if="assetMode !== 'postgres' && assetColumnVisible('qualityIssues')"
                  label="质量问题"
                  role="number"
                >
                  <template #header>
                    <span>质量问题</span>
                    <HelpHint label="表级质量问题口径说明" text="0 表示已纳入质量规则且没有待处理问题；— 表示不适用或尚未纳入表级质检，不能解释为质量正常。" />
                  </template>
                  <template #default="{ row }">
                    <span :class="{ 'txt-warn': row.open_issues != null && row.open_issues > 0 }">
                      {{ formatQualityIssues(row) }}
                    </span>
                  </template>
                </AppTableColumn>

                <AppTableColumn
                  v-if="assetMode === 'postgres' && assetColumnVisible('ownershipScope')"
                  label="归属范围"
                >
                  <template #default="{ row }">{{ enumText(SCOPE_LABEL, row.ownership_scope, '归属待核验') }}</template>
                </AppTableColumn>
                <AppTableColumn
                  v-if="assetMode === 'postgres' && assetColumnVisible('storageBytes')"
                  label="表及索引空间"
                  role="number"
                >
                  <template #default="{ row }">{{ formatBytes(row.storage_bytes) }}</template>
                </AppTableColumn>
              </AppDataTable>
            </div>
          </el-tab-pane>

          <el-tab-pane label="逐股分层体检" name="stocks" lazy>
            <div class="app-workspace-panel overview-panel">
              <section class="quality-summary" data-testid="overview-quality-summary" aria-label="日线四层质量">
                <div class="quality-heading">
                  <span class="panel-title">日线四层质量 <span class="app-caption-text">全市场</span></span>
                  <el-button text type="primary" :aria-expanded="layersExpanded"
                    :aria-label="layersExpanded ? '收起日线四层质量' : '展开日线四层质量'"
                    @click="layersExpanded = !layersExpanded">
                    {{ layersExpanded ? '收起' : '展开' }}
                    <el-icon class="el-icon--right"><ArrowDown v-if="!layersExpanded" /><ArrowUp v-else /></el-icon>
                  </el-button>
                </div>
                <AppAsyncRegion v-if="layersExpanded" :loading="loading" :has-content="!!ov?.quality.by_layer?.length"
                  :error="error?.title" loading-title="正在加载日线分层统计…" empty-title="暂无日线分层统计" state-size="inline">
                  <template #error><span class="app-caption-text">分层统计不可用，请查看上方数据概览。</span></template>
                  <div class="quality-layer-grid">
                    <div v-for="layer in ov?.quality.by_layer" :key="layer.layer" class="layer-card app-surface">
                      <div class="layer-name">
                        <span>{{ layer.layer }} · {{ layer.name_cn }}</span>
                        <DataMetricDetails :label="`${layer.layer} · ${layer.name_cn}`" :rows="layerDetails(layer)" :notes="[layer.desc]" />
                        <strong v-if="layer.total">{{ formatPercent(layer.pass_stocks / layer.total, { input: 'ratio', completion: true }) }}</strong>
                      </div>
                      <div v-if="layer.total" class="layer-progress">
                        <el-progress :percentage="coveragePct(layer.pass_stocks, layer.total)" :show-text="false"
                          :status="layer.pass_stocks === layer.total ? 'success' : layer.pass_rate >= 0.9 ? 'warning' : 'exception'" />
                        <span>{{ coverageText(layer.pass_stocks, layer.total) }} 只达标</span>
                      </div>
                      <span v-else class="app-caption-text">尚无可检查股票</span>
                    </div>
                  </div>
                </AppAsyncRegion>
              </section>
              <AppTabToolbar label="逐股分层体检操作栏" data-testid="overview-stocks-toolbar">
                <template #actions>
                  <StockCodeMultiSelect
                    v-model="sqSelected"
                    class="app-control-width-wide"
                    test-id="overview-stock-codes"
                    aria-label="逐股体检股票范围"
                    @change="onSqSelect"
                  />
                </template>
                <template #description>
                  异常入口查看对应台账 · 最新交易日 {{ formatDateOnly(sq?.latest_trade_date) }}
                </template>
              </AppTabToolbar>
              <AppStateBlock v-if="sqError" state="error" v-bind="sqError" @retry="loadSq" />
              <template v-else>
                <AppDataTable
                  :data="sq?.list ?? []"
                  size="small"
                  height="100%"
                  aria-label="逐股分层体检表"
                  data-testid="overview-stock-table"
                  :border="tableBorder('stockTable')"
                  :loading="sqLoading"
                  row-key="code"
                >
                  <AppTableColumn label="代码" prop="code" />
                  <AppTableColumn label="名称" prop="name" />
                  <AppTableColumn label="最新数据">
                    <template #default="{ row }">{{ formatDateOnly(row.latest_date) }}</template>
                  </AppTableColumn>
                  <AppTableColumn label="分时覆盖" role="text" control-width="medium">
                    <template #default="{ row }">
                      <div v-if="row.intraday" class="stock-intraday-cell">
                        <el-button data-button-kind="navigation" v-if="row.intraday.partial_days || row.intraday.missing_days" class="app-table-field-link" link type="primary" size="small"
                          :aria-label="`${row.code} 分时${intradayCoverageText(row.intraday)}，查看台账`"
                          @click="gotoStockIntraday(row.code)">{{ intradayCoverageText(row.intraday) }} · 查看台账</el-button>
                        <span v-else>{{ intradayCoverageText(row.intraday) }}</span>
                        <DataMetricDetails label="分时覆盖" :rows="[
                          { label: '完整归档', value: row.intraday.complete_days + ' 个股票交易日' },
                          { label: '部分覆盖', value: row.intraday.partial_days + ' 个股票交易日' },
                          { label: '整日缺失', value: row.intraday.missing_days + ' 个股票交易日' },
                          { label: '监控起点', value: dateOnly(row.intraday.monitoring_start) },
                          { label: '目标交易日', value: dateOnly(row.intraday.target_end) },
                          { label: '最新归档日', value: dateOnly(row.intraday.archive_end) },
                        ]" :notes="['覆盖数量单位为股票交易日；完整仅表示必需分钟已覆盖。缺失、部分和数据非法属于独立分时台账，不计入日线四层评分。']" />
                      </div>
                      <span v-else class="app-caption-text">未监控</span>
                    </template>
                  </AppTableColumn>
                  <AppTableColumn v-for="k in ['L1', 'L2', 'L3', 'L4'].filter(shouldShowLayer)" :key="k" :label="LAYER_CN[k]" role="status">
                    <template #header>
                      <span>{{ LAYER_CN[k] }} <HelpHint :text="LAYER_DESC[k]" :label="`${LAYER_CN[k]}口径说明`" /></span>
                    </template>
                    <template #default="{ row }">
                      <AppHoverInfo :content="layerCell(k, row.layers[k]).tip" placement="top">
                        <el-button data-button-kind="navigation" v-if="row.layers[k] && !row.layers[k].ok" class="app-table-field-link" link type="danger" size="small"
                          :aria-label="`${row.code} ${LAYER_CN[k]}：${layerCell(k, row.layers[k]).text}，查看质量台账`" @click="goLayer(k, row)">
                          {{ layerCell(k, row.layers[k]).text }} · 查看台账
                        </el-button>
                        <el-tag v-else :type="layerCell(k, row.layers[k]).type as any" size="small" effect="plain">
                          {{ layerCell(k, row.layers[k]).text }}
                        </el-tag>
                      </AppHoverInfo>
                    </template>
                  </AppTableColumn>
                </AppDataTable>
                <div class="pager">
                  <AppPagination
                    :total="sq?.total ?? 0"
                    :current-page="sqPage"
                    :page-size="sqSize"
                    :page-sizes="PAGE_SIZE_OPTIONS"
                    @current-change="(p: number) => { sqPage = p; loadSq() }"
                    @size-change="changeSqSize"
                  />
                </div>
              </template>
            </div>
          </el-tab-pane>

          <el-tab-pane label="板块数据" name="board" lazy class="board-pane">
          <AppScrollArea class="board-pane-scroll">
            <AppAsyncRegion :loading="loading" :has-content="!!ov?.board" :error="error?.title"
              loading-title="正在加载板块数据…">
              <template #error><span class="app-caption-text">板块统计不可用，请查看上方数据概览。</span></template>
              <template #empty>
                <AppStateBlock state="empty" title="暂无板块数据" description="请先在数据采集页运行板块采集">
                  <template #extra>
                    <el-button data-navigation="page" data-testid="overview-board-ingest" data-button-kind="navigation" link type="primary" @click="gotoBoard()">
                      去采集板块<el-icon class="el-icon--right" aria-hidden="true"><ArrowRight /></el-icon>
                    </el-button>
                  </template>
                </AppStateBlock>
              </template>
              <div v-if="ov?.board" class="board-content">
                <div class="board-totals app-surface" aria-label="板块概况">
                  <div v-for="item in boardSummary" :key="item.label" class="board-total">
                    <span class="app-caption-text">{{ item.label }}</span>
                    <strong class="app-data-emphasis" :class="{ 'txt-warn': item.warning }">{{ item.value }}</strong>
                  </div>
                </div>
                <div class="quality-heading">
                  <AppControlRow size="small">
                    <span class="app-caption-text">来源 同花顺</span>
                    <template v-if="ov.board.last_update">
                      <span class="app-inline-info">
                        最近采集
                        <DataMetricDetails label="最近板块采集" :rows="[{ label: '物理表', value: ov.board.last_update.table_name }]"
                          :notes="ov.board.last_update.detail ? [ov.board.last_update.detail] : []" />
                      </span>
                      <span>{{ tables.find(t => t.table === ov?.board?.last_update?.table_name)?.name_cn || ov.board.last_update.table_name }}</span>
                      <span>{{ formatDateTimeSeconds(ov.board.last_update.updated_at) }}</span>
                      <el-tag size="small" effect="plain" :type="boardUpdateStatus(ov.board.last_update.status).type">
                        {{ boardUpdateStatus(ov.board.last_update.status).label }}
                      </el-tag>
                    </template>
                    <span v-else class="app-caption-text">暂无采集记录</span>
                  </AppControlRow>
                  <el-button data-navigation="page" data-testid="overview-board-ingest" type="primary" @click="gotoBoard()">去采集板块<el-icon class="el-icon--right" aria-hidden="true"><ArrowRight /></el-icon></el-button>
                </div>
                <div class="quality-heading">
                  <span class="app-inline-info">
                    <span class="panel-title">覆盖与鲜活度</span>
                    <HelpHint label="板块覆盖统计口径说明" text="每行列出已覆盖数 / 应覆盖数。综合覆盖按三类已覆盖数之和除以应覆盖数之和计算。已确认缺失不计入待补采，不增加真实覆盖。最新日期只表示已有部分数据。" />
                    <el-tag class="board-coverage-tag" size="small" effect="plain" :type="boardCoverageState.type">
                      {{ boardCoverageState.label }}
                    </el-tag>
                  </span>
                  <span class="app-caption-text">基准交易日 {{ dateOnly(ov.latest_trade_date) }}</span>
                </div>
                <AppDataTable :data="boardCoverageRows" embedded :max-height="null" size="small" row-key="key"
                  aria-label="板块覆盖与鲜活度" data-testid="overview-board-coverage">
                  <AppTableColumn label="数据类型" role="name">
                    <template #default="{ row }">
                      <span class="app-inline-info">{{ row.label }}
                        <HelpHint v-if="row.desc" :text="row.desc" :label="`${row.label}口径说明`" />
                      </span>
                    </template>
                  </AppTableColumn>
                  <AppTableColumn label="覆盖进度" role="text">
                    <template #default="{ row }">
                      <div v-if="row.known" class="coverage-progress">
                        <span>{{ formatPercent(row.ready / row.target, { input: 'ratio', completion: true }) }}</span>
                        <span class="app-caption-text">{{ coverageText(row.ready, row.target) }}</span>
                        <el-progress :percentage="row.pct" :show-text="false" :status="row.status" />
                      </div>
                      <span v-else>—</span>
                    </template>
                  </AppTableColumn>
                  <AppTableColumn label="已确认缺失" role="number">
                    <template #default="{ row }">{{ row.known ? formatNumber(row.ignored, 'count') : '—' }}</template>
                  </AppTableColumn>
                  <AppTableColumn label="待补采" role="number">
                    <template #default="{ row }">
                      <span :class="{ 'txt-warn': row.known && row.pending }">{{ row.known ? formatNumber(row.pending, 'count') : '—' }}</span>
                    </template>
                  </AppTableColumn>
                  <AppTableColumn label="最新日期" role="date">
                    <template #default="{ row }">{{ dateOnly(row.latest) }}</template>
                  </AppTableColumn>
                  <AppTableColumn label="状态" role="status">
                    <template #default="{ row }">
                      <span :class="{ 'txt-warn': row.stale || (row.known && row.pending) }">{{ row.state }}</span>
                    </template>
                  </AppTableColumn>
                </AppDataTable>
                <span class="app-inline-info">
                  <span class="panel-title">质量问题</span>
                  <HelpHint label="板块台账说明" text="仅显示台账中已记录的未解决问题。零问题不代表覆盖完整，请结合覆盖进度和实际质检记录判断。" />
                </span>
                <AppDataTable v-if="boardIssueItems.length" :data="boardIssueItems" embedded :max-height="null"
                  size="small" row-key="key" aria-label="板块质量问题" data-testid="overview-board-issues">
                  <AppTableColumn label="问题类型" prop="label" role="entity" />
                  <AppTableColumn label="处理建议" prop="hint" role="text" />
                  <AppTableColumn label="问题数" role="number">
                    <template #default="{ row }"><span class="txt-warn">{{ formatNumber(row.count, 'count') }}</span></template>
                  </AppTableColumn>
                  <AppTableColumn label="操作" role="action-compact">
                    <template #default="{ row }">
                      <AppRowActions v-if="ISSUE_TYPE_LABEL[row.key]" :aria-label="`${row.label}操作`" :actions="[{
                        key: 'details', label: '查看详情', kind: 'navigation', onClick: () => gotoQuality(undefined, row.key),
                      }]" />
                      <span v-else>—</span>
                    </template>
                  </AppTableColumn>
                </AppDataTable>
                <span v-else class="app-caption-text">{{ ov.board.open_issues ? '暂无问题类型明细' : '暂无待处理的板块问题' }}</span>
              </div>
            </AppAsyncRegion>
          </AppScrollArea>
          </el-tab-pane>
        </el-tabs>
      </el-card>
    </template>

    <template #overlays>
    <PageSettingsDrawer
      v-model="settingsOpen"
      title="数据概览"
      :dirty="isDirty || layoutDirty"
      page-key="data-overview"
      :config="drawerConfig"
      @reset="resetSettings"
    >
      <template #business>
        <PageSettingSection section-key="panorama" title="数据全景">
          <PageSettingItem label="显示分类">
            <el-checkbox-group v-model="settings.visibleDomains" aria-label="全景显示分类">
              <el-checkbox v-for="domain in domains" :key="domain.key" :value="domain.key">{{ domain.title }}</el-checkbox>
            </el-checkbox-group>
          </PageSettingItem>
          <PageSettingItem label="默认选中分类" hint="进入页面时优先展示该分类的指标。分类隐藏或被筛除时展示首个可见分类。">
            <AppSelect v-model="settings.defaultDomain" width="fill" :filterable="false" aria-label="全景默认选中分类">
              <el-option v-for="domain in domains" :key="domain.key" :label="domain.title" :value="domain.key"
                :disabled="!settings.visibleDomains.includes(domain.key)" />
            </AppSelect>
          </PageSettingItem>
          <PageSettingItem label="默认显示范围">
            <PageSegmented v-model="settings.defaultAttentionOnly" aria-label="全景默认显示范围"
              :options="rangeOptions" />
          </PageSettingItem>
        </PageSettingSection>
        <PageSettingSection section-key="stock-check" title="逐股体检">
          <PageSettingItem label="默认关注层">
            <PageSegmented v-model="settings.focusLayer" aria-label="默认关注层" :options="[
              { label: '全部', value: 'all' },
              { label: 'L1-L2', value: 'L12' },
              { label: 'L3-L4', value: 'L34' },
            ]" />
          </PageSettingItem>
        </PageSettingSection>
      </template>
    </PageSettingsDrawer>
    </template>
  </LayoutHost>
</template>

<style scoped>
.page-head { display: flex; justify-content: space-between; align-items: flex-start; }
.overview-summary { min-width: 0; }
.panorama {
  display: grid;
  gap: var(--app-space-2);
  grid-template-columns: minmax(0, 1fr);
}
.panorama-grid {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(360px, 2fr);
  gap: var(--app-space-3);
}
.domain-map, .domain-panel {
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: var(--app-space-3);
}
.domain-panel {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  /* 标题按内容定高，隐式 auto 行均分剩余空间，换行时保留各行自然高度。 */
  grid-template-rows: max-content;
  align-content: stretch;
  align-items: center;
  gap: var(--app-space-2);
}
.domain-panel > * { grid-column: 1 / -1; }
.domain-panel > .app-caption-text { align-self: start; }
.domain-panel > .quality-heading { margin-bottom: var(--app-space-1); }
.domain-icon { color: var(--el-color-primary); }
.domain-line {
  display: grid;
  grid-template-columns: minmax(112px, 1fr) 40px minmax(0, 3fr) 64px;
  align-items: center;
  column-gap: var(--app-space-2);
  padding: var(--app-space-1) var(--app-space-2);
}
.domain-line > :last-child { text-align: right; }
.domain-choice {
  flex: 1;
  min-height: var(--app-control-height-md);
  font-size: var(--app-font-size-table);
  line-height: var(--app-line-height-table);
  font-variant-numeric: tabular-nums;
}
.domain-choice[aria-pressed="true"] { font-weight: var(--app-font-weight-section); }
.distribution {
  display: grid;
  grid-template-columns: repeat(var(--table-count), minmax(0, 1fr));
  min-width: 0;
}
.table-cell, .legend-key::before { background: var(--el-color-primary-light-5); }
.table-cell { width: 80%; height: var(--app-font-size-table); border-radius: var(--app-radius-mark); }
.legend-key { display: inline-flex; align-items: center; gap: var(--app-space-1); }
.legend-key::before {
  content: '';
  display: inline-block;
  width: var(--app-space-2);
  height: var(--app-space-2);
}
.table-cell.flagged, .legend-key.flagged::before { background: var(--el-color-warning); }
.attention-text { color: var(--app-warning-text); }
.metric-alert { display: block; font-size: var(--app-font-size-caption); }
@container app-viewport (max-width: 1000px) {
  .panorama-grid { grid-template-columns: minmax(0, 1fr); }
}
.panel-title {
  color: var(--el-text-color-primary);
  font-size: var(--app-font-size-table);
  font-weight: var(--app-font-weight-section);
}
.overview-panel > .el-table {
  flex: 1 1 auto;
}
.metric-scroll { flex: 0 0 auto; }
.stat-grid { display: flex; flex-wrap: wrap; gap: var(--app-space-3); }
.stat-grid .core-metric { flex: 1 1 0; min-width: min(100%, 128px); }
/* 给标题旁的台账入口留出空间，宽屏下各指标仍然等宽。 */
.stat-grid .quality-metric { min-width: min(100%, 236px); }
.quality-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--app-space-2); line-height: var(--app-line-height-table); }
.quality-summary { flex: none; margin-bottom: var(--app-space-2); }
.quality-layer-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--app-space-2); margin-top: var(--app-space-1); }
.layer-name strong { margin-left: auto; font-variant-numeric: tabular-nums; }
.stock-intraday-cell { display: flex; align-items: center; gap: var(--app-space-2); }
.mono { font-family: var(--app-font-family-mono); font-size: var(--app-font-size-caption); }
.expand { padding: 6px 14px; }
.exp-line { font-size: var(--app-font-size-table); margin-bottom: 6px; color: var(--el-text-color-regular); }
.fld-tbl { margin-top: 8px; }
.asset-legacy-toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--app-space-2);
  white-space: nowrap;
  color: var(--el-text-color-regular);
  font-size: var(--app-font-size-table);
}
.asset-local-error {
  flex: 0 0 auto;
  margin-bottom: var(--app-space-2);
}
.asset-count-action {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--app-space-2);
  margin-top: var(--app-space-3);
  margin-bottom: var(--app-space-3);
}
.asset-count-status {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--app-space-2);
  min-width: 0;
  margin-left: auto;
  text-align: right;
}
.asset-count-error { color: var(--el-color-danger); font-size: var(--app-font-size-caption); }
.asset-fact-source {
  display: block;
  margin-top: 2px;
  color: var(--el-text-color-secondary);
  font-size: var(--app-font-size-caption);
}
.layer-card { padding: var(--app-space-2); }
.layer-name { display: flex; flex-wrap: wrap; align-items: center; gap: var(--app-space-1); font-size: var(--app-font-size-table); line-height: var(--app-line-height-table); font-weight: var(--app-font-weight-section); margin-bottom: 6px; }
.layer-progress { display: flex; flex-wrap: wrap; align-items: center; gap: var(--app-space-2); }
.layer-progress .el-progress { flex: 1 1 32px; min-width: 0; }
.layer-progress > span { font-size: var(--app-font-size-caption); line-height: var(--app-line-height-caption); color: var(--el-text-color-primary); }

.txt-warn { color: var(--app-warning-text); font-weight: var(--app-font-weight-section); }
.pager { display: flex; justify-content: flex-end; margin-top: 12px; }


.board-pane-scroll { height: 100%; }
.board-content {
  padding-right: var(--app-space-2);
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--app-space-2);
  font-size: var(--app-font-size-table);
}
.board-totals {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 120px), 1fr));
  gap: var(--app-space-2);
  padding: var(--app-space-2) var(--app-space-3);
}
.board-total { display: grid; gap: var(--app-space-1); }
.board-total .app-caption-text { color: var(--el-text-color-secondary); }
.coverage-progress {
  display: grid;
  grid-template-columns: auto auto;
  justify-content: space-between;
  align-items: center;
  gap: var(--app-space-1);
}
.coverage-progress .el-progress { grid-column: 1 / -1; min-width: 0; }
.coverage-progress span { font-variant-numeric: tabular-nums; }
@container app-viewport (max-width: 1100px) {
  .stat-grid .core-metric { padding-inline: var(--app-space-2); }
  .quality-layer-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@container app-viewport (max-height: 700px) {
  .metric-scroll .stat-grid { gap: var(--app-space-2); }
  .layer-card { padding: 3px var(--app-space-2); }
  .layer-name { margin-bottom: 2px; font-size: var(--app-font-size-caption); }

  .overview-tabs :deep(.el-tabs__header) { margin-bottom: var(--app-space-1); }
}
</style>
