<script setup lang="ts">
import { useResultScope } from '@/composables/useResultScope'
import { formatNumber } from '@/utils/numberFormat'
import { useMenuPageTitle } from '@/composables/useMenuPageTitle'
import AppTableColumn from '@/components/AppTableColumn.vue'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  copyScoreProfile,
  getIndicatorRegistry,
  type IndicatorDef,
  type ScoreProfileSummary,
  type ScoreRunRow,
} from '@/api/scoreProfile'
import { browseBoardProfiles, listBoardProfiles, runBoardProfile } from '@/api/board'
import AppControlRow from '@/components/AppControlRow.vue'
import AppFilterSelect from '@/components/AppFilterSelect.vue'
import AppSearchInput from '@/components/AppSearchInput.vue'
import AppAdvancedSearch from '@/components/AppAdvancedSearch.vue'
import AppStateBlock from '@/components/AppStateBlock.vue'
import MarketMasterDetailWorkspace from '@/components/MarketMasterDetailWorkspace.vue'
import StockAnalysisPanel from '@/components/StockAnalysisPanel.vue'
import RankedStockResultTable from '@/components/ranked-stock/RankedStockResultTable.vue'
import { rankedStockColumns } from '@/components/ranked-stock/types'
import TradeDatePicker from '@/components/TradeDatePicker.vue'
import HelpTip from '@/components/HelpTip.vue'
import HelpTipItem from '@/components/HelpTipItem.vue'
import PageSegmented from '@/components/PageSegmented.vue'
import PageSettingSection from '@/components/PageSettingSection.vue'
import PageSettingItem from '@/components/PageSettingItem.vue'
import PageSettingsDrawer from '@/components/PageSettingsDrawer.vue'
import PageSettingsTrigger from '@/components/PageSettingsTrigger.vue'
import StockGroupBatchActions from '@/components/StockGroupBatchActions.vue'
import StockGroupFavoriteButton from '@/components/StockGroupFavoriteButton.vue'
import AssetProfileSelect from '@/components/asset-search/AssetProfileSelect.vue'
import { usePageSettings } from '@/composables/usePageSettings'
import { useComponentPageSizeSession } from '@/composables/useComponentPageSizeSession'
import { useMarketMasterRatioRuntime } from '@/composables/useMarketMasterRatioRuntime'
import { useTradeDates } from '@/composables/useTradeDates'
import { useKlinePrefs } from '@/composables/useKlinePrefs'
import { useStockAnalysisSelection } from '@/composables/useStockAnalysisSelection'
import { useStockBatchSelection, type StockBatchItem } from '@/composables/useStockBatchSelection'
import { useStockAnalysisSession } from '@/composables/useStockAnalysisSession'
import { useDefaultScoreProfile } from '@/composables/useDefaultScoreProfile'
import {
  composeComponentRuntimeValueOf,
  useStockChartComponentConfig,
} from '@/composables/useStockChartComponentConfig'
import { useLegacyStockChartPreferenceMigration } from '@/composables/useLegacyStockChartPreferenceMigration'
import { downloadCsv } from '@/utils/csv'
import { ElMessage } from 'element-plus'
import LayoutHost from '@/layout/components/LayoutHost.vue'
import { getPageLayout } from '@/layout'
import { useRemoteLayoutConfig } from '@/composables/useRemoteLayoutConfig'
import {
  relatedBoardFirstLoadContext,
  mergeRelatedBoardResults,
  useRelatedBoardFirstLoad,
} from '@/composables/useRelatedBoardFirstLoad'
import { useStockSet } from '@/stores/stockSet'
import { isDefaultStockGroupMember } from '@/utils/stockGroupPresentation'
import { useAuthStore } from '@/stores/auth'
import { hasPermission } from '@/utils/permission'
import type { AssetBrowseParams, ProfileSummary } from '@/components/asset-search/types'
import { getApiErrorCode, getErrorMessage } from '@/utils/error'
import { businessMessage } from '@/utils/displayText'
import { listGroups, type GroupSummary } from '@/api/stockGroup'
import { PAGE_SIZE_OPTIONS } from '@/constants/pagination'
import { isSameSelectedFilter, normalizeAllSelectedFilter } from '@/utils/multiSelectFilter'

// 列表页布局（原型 A）：操作区=头部（标题+控件），主内容区=榜单表格（撑满·表体内滚）。
// 布局声明统一取自 pageRegistry（单一事实源），不再页面内联手写 PageLayout。
const boardLayout = getPageLayout('board')
const {
  effective: boardEffective,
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
  remoteHydrated,
  whenRemoteHydrated,
  saveRemoteUserConfig,
  remoteSaveError,
} = useRemoteLayoutConfig(boardLayout)

// 设置抽屉由 PageSettingsDrawer 按元数据渲染；workspace 宽度、表格与图表均归入本页组件设置。
const drawerConfig = { knobs: layoutKnobs, valueOf, sourceOf, setKnob, componentValueOf, setComponentKnob, componentSourceOf, layerValuesOf, componentLayerValuesOf, componentAllowedLayers, save: saveRemoteUserConfig }
const {
  setCurrentMasterRatioSample,
  componentRuntimeValueOf: masterRuntimeValueOf,
} = useMarketMasterRatioRuntime()
const marketWorkspaceRef = ref<{ openCompactAnalysis: () => boolean } | null>(null)
const chartPreferences = useStockChartComponentConfig({
  componentValueOf,
  setComponentKnob,
  hydrated: remoteHydrated,
})
const componentRuntimeValueOf = composeComponentRuntimeValueOf(
  masterRuntimeValueOf,
  chartPreferences.componentRuntimeValueOf,
)
const router = useRouter()
const route = useRoute()
const stockSet = useStockSet()
const loading = ref(true)
const error = ref('')
const runDate = ref<string>('')
const rows = ref<ScoreRunRow[]>([])
const total = ref(0)
const page = ref(1)
const BOARD_LISTED_OPTIONS = [
  { value: 'main', label: '主板' },
  { value: 'star', label: '科创板' },
  { value: 'gem', label: '创业板' },
]
const BOARD_LISTED_KEYS = BOARD_LISTED_OPTIONS.map((item) => item.value)
const listedBoards = ref<string[]>([...BOARD_LISTED_KEYS])
const listedBoardsDirty = ref(false)
const keyword = ref('')
const relatedBoardKeyword = ref('')
const syncingRunDate = ref(false)
const settingsOpen = ref(false)
const { dataMax, ensureLoaded: ensureTradeDatesLoaded } = useTradeDates()

// 分项达标分模式属榜单业务态偏好，保留在 usePageSettings；
// 列显隐与分页大小属表格组件配置，排名则始终直接使用服务端全市场排名。
const boardDefaults = {
  subScoreMode: 'full' as 'full' | 'brief' | 'hidden',
  defaultListedBoards: [...BOARD_LISTED_KEYS],
  adjustMode: 'qfq' as '' | 'qfq' | 'hfq',
}
const {
  settings,
  isDirty,
  reset,
  save: savePageSettings,
  whenHydrated: whenPageSettingsHydrated,
  legacySnapshot,
} = usePageSettings('board', boardDefaults, { deferUnknownFieldCleanup: true })
const defaultListedBoards = computed<string[]>({
  get: () => normalizeAllSelectedFilter(
    settings.defaultListedBoards,
    BOARD_LISTED_KEYS,
  ),
  set: value => {
    settings.defaultListedBoards = normalizeAllSelectedFilter(value, BOARD_LISTED_KEYS)
  },
})
useLegacyStockChartPreferenceMigration({
  pageKey: 'board', analysisType: 'stock', componentSourceOf, setComponentKnob, whenRemoteHydrated,
  whenPageSettingsHydrated, legacySnapshot,
  saveRemoteUserConfig, remoteSaveFailed: () => remoteSaveError.value, savePageSettings,
})
const { pageSize, changePageSize } = useComponentPageSizeSession({
  resolveDefault: () => componentValueOf('table', 'pageSize'),
  fallback: 50,
  resetPage: () => { page.value = 1 },
  reload: () => profileRef.value && load(),
})
const { validDefault: klineDefaultRange } = useKlinePrefs()
const {
  analysisPanelVisible,
  chartMode,
  compareRange,
  compareMetric,
  benchmarkCode,
  adjustMode,
  visibleCompareMetrics,
  klineRange,
} = useStockAnalysisSession(
  computed(() => ({ ...chartPreferences.stockAnalysis.value, adjustMode: settings.adjustMode })),
  klineDefaultRange,
)

const hiddenColumns = computed<string[]>(() => (componentValueOf('table', 'hiddenColumns') as string[]) ?? [])
function colVisible(key: string): boolean {
  return !hiddenColumns.value.includes(key)
}
function tableBorder(slotId: string): boolean {
  return componentValueOf(slotId, 'border') === true
}
// 评分规则方案（R3/R5/R7）：下拉加载「我的」，搜索抽屉可浏览可见资产；
// 榜单属于“选择即查看”页面，加载公开方案后直接形成只读选项并自动刷新。
const auth = useAuthStore()
const profiles = ref<ScoreProfileSummary[]>([])
const externalProfile = ref<ScoreProfileSummary | null>(null)
const profileRef = ref('')
function profileKey(p: ScoreProfileSummary): string {
  return p.profile_ref || p.id
}

// 「默认加载方案」偏好：在资产抽屉里把某个可见评分方案设为默认后，
// 下次进入本页且自己没有评分方案时，自动装载该方案进下拉框并刷新榜单（前提：没有自己的方案）。
// 复用既有 user_preference 通道（scope=feature / pageKey=board），不新建表/端点/权限。
const defaultPref = useDefaultScoreProfile()
const defaultItemKey = computed(() => defaultPref.value.profile_ref || defaultPref.value.id || '')
const curProfile = computed(() => (
  profiles.value.find((p) => profileKey(p) === profileRef.value)
  ?? (externalProfile.value && profileKey(externalProfile.value) === profileRef.value
    ? externalProfile.value : null)
))
const cacheStatus = ref('')
const boardIncludeSt = ref(true)
const boardProfileVersion = ref<number | null>(null)
const canViewBoardProfiles = computed(() =>
  hasPermission(auth.role, auth.permissions, 'board:view'),
)
const canRecomputeCurrentBoard = computed(() => Boolean(
  curProfile.value
  && hasPermission(auth.role, auth.permissions, 'board:compute')
  && (
    auth.isSystem
    || curProfile.value.source === 'mine'
  )
))
const boardSelectRef = ref<InstanceType<typeof AssetProfileSelect> | null>(null)
async function fetchMineBoardProfiles(): Promise<ScoreProfileSummary[]> {
  if (!canViewBoardProfiles.value) return []
  return listBoardProfiles('mine')
}
function browseBoard(params: AssetBrowseParams) {
  return browseBoardProfiles(params)
}
function copyAnyBoardProfile(item: ProfileSummary) {
  // 榜单方案=评分方案，复制走评分 copy 端点（后端生成唯一 id）
  return copyScoreProfile(item.profile_ref || item.id)
}
function onProfileSelect(key: string) {
  // 任何选择变化（包括清空）都先让旧请求失效，避免无选中时被迟到响应重新写回榜单。
  loadSequence += 1
  clearAnalysisSelection()
  page.value = 1
  profileRef.value = key
  if (externalProfile.value && profileKey(externalProfile.value) !== key) {
    externalProfile.value = null
  }
  if (key) void load()
  else {
    rows.value = []
    total.value = 0
    cacheStatus.value = ''
    loading.value = false
  }
}
// 外部只读项与 mine 列表分离，避免清除后影响默认方案和空状态判断。
function onProfileLoaded(item: ProfileSummary) {
  externalProfile.value = item as ScoreProfileSummary
}
const profilesReady = ref(false)
const tradeDatesReady = ref(false)
let initialLoadStarted = false
async function maybeLoadInitialBoard() {
  if (initialLoadStarted || !profilesReady.value || !tradeDatesReady.value) return
  // 自己无方案且可能已设默认但偏好尚未 hydrated 时，先等远端偏好合并，别急着落空态；
  // 待 hydrated watch 触发后再走（tryApplyDefault 装载默认，或确认无默认后落空态）。
  if (!defaultPref.hydrated.value && canViewBoardProfiles.value) return
  initialLoadStarted = true
  if (profileRef.value) await load()
  else loading.value = false
}

// 组件为列表唯一事实源：经 ready 接收「我的」列表；与交易日初始化汇合后只发起一次首屏请求。
async function onProfilesReady(list: ProfileSummary[]) {
  const recoveredFromError = profilesReady.value && !!error.value
  profiles.value = list as ScoreProfileSummary[]
  profilesReady.value = true
  error.value = ''
  // 自己无方案时尝试装载默认（偏好已 hydrated 则立即生效；否则由下方 watch 兜底）
  tryApplyDefault()
  if (recoveredFromError && profileRef.value) await load()
  else await maybeLoadInitialBoard()
}
// 偏好 hydrated 可能晚于 mine 列表 ready：任一就绪都重试默认装载与首屏汇合
watch([profilesReady, defaultPref.hydrated], () => {
  tryApplyDefault()
  void maybeLoadInitialBoard()
})
function onProfilesLoadFailed(message: string) {
  // 刷新失败时保留已成功加载的摘要与榜单；首屏本来为空，仍会自然进入全页错误态。
  profilesReady.value = true
  error.value = message
  loading.value = false
}
// 复制成功（P2-2）：组件回写完整 summary，并入 profiles 使 curProfile（标题/导出/榜单参数）可解析
function onProfileCopied(item: ProfileSummary) {
  const summary = item as ScoreProfileSummary
  if (!profiles.value.some((p) => profileKey(p) === profileKey(summary))) {
    profiles.value = [summary, ...profiles.value]
  }
}

// 设为/取消默认加载方案：写入用户偏好（reactive 逐字段赋值触发 useUserPreference 双写持久化）。
function onSetDefault(item: ProfileSummary | null) {
  if (!item) {
    defaultPref.reset()
    ElMessage.info('已取消默认加载方案')
    return
  }
  defaultPref.setDefault(item)
  ElMessage.success(`已将「${item.name}」设为默认加载方案`)
}

// 首屏选择：显式共享默认优先；未设置时才回退到第一个「我的方案」。
let defaultApplied = false
let pendingDefaultKey = ''
function tryApplyDefault() {
  if (defaultApplied) return
  if (!canViewBoardProfiles.value) return
  if (!profilesReady.value) return
  if (error.value) return
  if (!defaultPref.hydrated.value) return
  const snap = defaultPref.value
  const key = snap.profile_ref || snap.id
  if (!key) {
    defaultApplied = true
    if (!profileRef.value && profiles.value.length) profileRef.value = profileKey(profiles.value[0])
    return
  }
  defaultApplied = true
  pendingDefaultKey = key
  const mine = profiles.value.find((profile) => profileKey(profile) === key)
  if (mine) {
    profileRef.value = key
    return
  }
  const item: ProfileSummary = {
    id: snap.id,
    profile_ref: snap.profile_ref || undefined,
    name: snap.name,
    version: snap.version,
    is_preset: snap.is_preset,
    source: (snap.source as ProfileSummary['source']) ?? undefined,
    owner_label: snap.owner_label,
    readonly: true,
  }
  boardSelectRef.value?.applyLoaded(item)
}

// 指标注册表：用于把指标 key 映射成中文名（分项达标分徽章）
const registry = ref<IndicatorDef[]>([])
function nameOf(key: string): string {
  return registry.value.find((d) => d.key === key)?.name_cn || key
}
// 分项 key 顺序 = 本次结果第一行 sub_scores 的键序
const subKeys = computed(() => (rows.value[0] ? Object.keys(rows.value[0].sub_scores || {}) : []))
const boardResultColumns = computed(() => rankedStockColumns([
  'rank',
  ...(colVisible('code') ? ['code' as const] : []),
  ...(colVisible('name') ? ['name' as const] : []),
  ...(colVisible('board') ? ['board' as const] : []),
  ...(colVisible('relatedIndustry') ? ['relatedIndustry' as const] : []),
  ...(colVisible('relatedConcept') ? ['relatedConcept' as const] : []),
  ...(colVisible('score') ? ['score' as const] : []),
  ...(colVisible('grade') ? ['grade' as const] : []),
  ...(colVisible('subScores') && displaySubKeys.value.length ? ['subScores' as const] : []),
]).map((column) => ({ ...column, sortable: false })))
const selectedStocks = ref<StockBatchItem[]>([])
const groups = ref<GroupSummary[]>([])
const defaultGroup = computed(() => groups.value.find((group) => group.is_default))
const canUpdateDefaultGroup = computed(() => Boolean(
  defaultGroup.value
  && hasPermission(auth.role, auth.permissions, 'stock-group:member-update'),
))
const {
  isSelected: isBatchSelected,
  toggle: toggleBatchSelected,
  allCurrentSelected,
  someCurrentSelected,
  toggleAllCurrent,
} = useStockBatchSelection(rows, selectedStocks)

async function loadGroups(): Promise<void> {
  if (!hasPermission(auth.role, auth.permissions, 'stock-group:view')) {
    groups.value = []
    return
  }
  try {
    groups.value = await listGroups()
  } catch {
    groups.value = []
  }
}
function isDefaultFavorite(row: ScoreRunRow): boolean {
  return isDefaultStockGroupMember(row.groups)
}
function updateDefaultFavorite(row: ScoreRunRow, active: boolean): void {
  const group = defaultGroup.value
  if (!group) return
  const otherGroups = (row.groups ?? []).filter((item) => item.id !== group.id)
  row.groups = active
    ? [{ id: group.id, name: group.name, color: group.color, is_default: true }, ...otherGroups]
    : otherGroups
  group.member_count = Math.max(0, group.member_count + (active ? 1 : -1))
}
const analysisSourceItems = computed(() => rows.value)
const analysisRefreshRevision = ref(0)
const {
  activeCode: activeAnalysisCode,
  activeItem: activeAnalysisItem,
  items: analysisItems,
  selectionRevision: analysisSelectionRevision,
  isPinned: isAnalysisPinned,
  togglePinned: toggleAnalysisPinned,
  select: selectAnalysisItem,
  activate: activateAnalysisCode,
  remove: removeAnalysisCode,
  clear: clearAnalysisSelection,
} = useStockAnalysisSelection(analysisSourceItems, {
  onLimitReached: (limit) => ElMessage.warning(`最多对比${limit}只股票`),
})
const boardListMeta = computed(() => `${formatNumber(total.value, 'count')} 只 · 点击行切换走势`)

function handleBoardRowClick(item: ScoreRunRow): void {
  selectAnalysisItem(item)
  if (marketWorkspaceRef.value?.openCompactAnalysis()) {
    return
  }
  analysisPanelVisible.value = true
}

function openActiveAnalysisDetail(): void {
  const row = rows.value.find((item) => item.code === activeAnalysisCode.value)
  if (row) gotoStock(row)
}

const displaySubKeys = computed(() => {
  if (settings.subScoreMode === 'hidden') return []
  if (settings.subScoreMode === 'brief') return subKeys.value.slice(0, 3)
  return subKeys.value
})
watch(runDate, () => {
  if (!profileRef.value || syncingRunDate.value) return
  page.value = 1
  clearAnalysisSelection()
  load()
})

function reloadFromFirstPage(): void {
  page.value = 1
  clearAnalysisSelection()
  void load()
}

function onListedBoardsChange(value: string[] | string): void {
  listedBoardsDirty.value = true
  listedBoards.value = normalizeAllSelectedFilter(value, BOARD_LISTED_KEYS)
  reloadFromFirstPage()
}

watch(defaultListedBoards, (value) => {
  if (listedBoardsDirty.value) return
  listedBoards.value = [...value]
  if (profileRef.value) reloadFromFirstPage()
})

function searchKeyword(): void {
  keyword.value = keyword.value.trim()
  relatedBoardKeyword.value = relatedBoardKeyword.value.trim()
  reloadFromFirstPage()
}

function resetStockFilters(): void {
  listedBoards.value = [...defaultListedBoards.value]
  listedBoardsDirty.value = false
  keyword.value = ''
  relatedBoardKeyword.value = ''
  reloadFromFirstPage()
}

function changePage(value: number): void {
  page.value = value
  void load()
}

let loadSequence = 0
const relatedBoardFirstLoad = useRelatedBoardFirstLoad(() => loadBoard(false, true))
const recomputing = ref(false)
const exporting = ref(false)
const boardScope = useResultScope(() => [
  profileRef.value, runDate.value, listedBoards.value, keyword.value, relatedBoardKeyword.value,
])
const canExport = computed(() => Boolean(curProfile.value && total.value > 0 && boardScope.matches.value
  && !loading.value && !error.value && !recomputing.value && !exporting.value))
async function loadBoard(force: boolean, background = false): Promise<boolean> {
  if (!profileRef.value) return false
  const selected = curProfile.value
  if (!selected) {
    if (!background) {
      error.value = '评分方案信息尚未加载完成，请重新选择'
      loading.value = false
    }
    return false
  }
  const requestedScope = boardScope.capture()
  const sequence = ++loadSequence
  if (!background) {
    loading.value = true
    error.value = ''
  }
  try {
    const res = await runBoardProfile({
      ...(selected.profile_ref ? { profile_ref: selected.profile_ref } : { profile_id: selected.id }),
      run_date: runDate.value || undefined,
      page: page.value,
      page_size: pageSize.value,
      listed_boards: listedBoards.value,
      keyword: keyword.value || undefined,
      related_board_keyword: relatedBoardKeyword.value || undefined,
      ...(force ? { force: true } : {}),
    }, { skipGlobalError: true })
    if (sequence !== loadSequence) return false
    if (res.business_code === 'ST_STATUS_NOT_READY') {
      if (!background) {
        error.value = businessMessage(res.st_status_error, 'ST 状态刷新尚未完整发布，请等待完成后重试')
        cacheStatus.value = ''
      }
      return false
    }
    const nextTotal = Number(res.total ?? res.count ?? res.list.length)
    if (!background) {
      const maxPage = Math.max(1, Math.ceil(nextTotal / pageSize.value))
      if (page.value > maxPage) {
        page.value = maxPage
        return loadBoard(false)
      }
    }
    if (background) mergeRelatedBoardResults(rows.value, res.list)
    else rows.value = res.list
    total.value = nextTotal
    relatedBoardFirstLoad.observe(
      res.list,
      relatedBoardFirstLoadContext(res.list, res.run_date),
    )
    cacheStatus.value = res.cache_status || ''
    boardIncludeSt.value = res.include_st !== false
    boardProfileVersion.value = res.profile_version ?? selected.version
    syncingRunDate.value = true
    const sameScope = requestedScope === boardScope.capture()
    runDate.value = res.run_date
    // 服务端把“最新”解析为实际交易日，不能把尚未提交的搜索词登记为已加载。
    if (sameScope) boardScope.accept(boardScope.capture())
    await nextTick()
    syncingRunDate.value = false
    if (!background && !res.list.length) ElMessage.info('无结果（可能该日无数据）')
    if (sequence === loadSequence && pendingDefaultKey === profileRef.value) pendingDefaultKey = ''
    return true
  } catch (e) {
    if (sequence !== loadSequence) return false
    const loadingDefault = pendingDefaultKey !== '' && pendingDefaultKey === profileRef.value
    // 只有后端明确返回“方案不存在/不可见”的业务 404 才清除默认偏好。
    // 服务重启、断网、超时、5xx 或其他权限异常都保留偏好，让用户可以重试。
    if (loadingDefault && getApiErrorCode(e) === 404) {
      const invalidKey = profileRef.value
      pendingDefaultKey = ''
      defaultPref.reset()
      const fallback = profiles.value.find((profile) => profileKey(profile) !== invalidKey)
      profileRef.value = fallback ? profileKey(fallback) : ''
      rows.value = []
      cacheStatus.value = ''
      loading.value = false
      ElMessage.warning(
        fallback
          ? '默认加载方案已不可见，已清除默认设置并切换到第一个我的评分方案'
          : '默认加载方案已不可见（可能已被取消公开或删除），已清除默认设置',
      )
      if (fallback) void loadBoard(false)
      return false
    }
    if (!background) error.value = getErrorMessage(e, force ? '榜单重算失败' : '榜单加载失败')
    return false
  } finally {
    if (!background && sequence === loadSequence) loading.value = false
  }
}

function load() {
  return loadBoard(false)
}

async function refreshBoard(): Promise<void> {
  const completed = await load()
  if (completed) analysisRefreshRevision.value += 1
}

async function recomputeCurrentBoard(): Promise<void> {
  if (!canRecomputeCurrentBoard.value || recomputing.value) return
  recomputing.value = true
  try {
    const completed = await loadBoard(true)
    if (completed) ElMessage.success('所选交易日榜单已重算')
  } finally {
    recomputing.value = false
  }
}

function gotoStock(row: ScoreRunRow) {
  const items = rows.value.map((item) => ({ code: item.code, name: item.name }))
  stockSet.setResultSet(items, '每日榜单', '/board')
  router.push(`/stocks/${row.code}`)
}

function viewSelectedStocks(): void {
  const first = selectedStocks.value[0]
  if (!first) return
  stockSet.setResultSet(selectedStocks.value, '每日榜单勾选集', '/board')
  router.push(`/stocks/${first.code}`)
}

async function exportCsv(): Promise<void> {
  const selected = curProfile.value
  if (!selected || !canExport.value) return
  exporting.value = true
  try {
    const res = await runBoardProfile({
      ...(selected.profile_ref ? { profile_ref: selected.profile_ref } : { profile_id: selected.id }),
      run_date: runDate.value || undefined,
      listed_boards: listedBoards.value,
      keyword: keyword.value || undefined,
      related_board_keyword: relatedBoardKeyword.value || undefined,
      export_all: true,
    }, { skipGlobalError: true })
    if (res.business_code === 'ST_STATUS_NOT_READY') {
      ElMessage.error(businessMessage(res.st_status_error, 'ST 状态刷新尚未完整发布，请等待完成后重试'))
      return
    }
    if (!res.list.length) {
      ElMessage.info('当前筛选无可导出的股票，请刷新榜单')
      return
    }
    const headers = ['全市场排名', '代码', '名称', '板块', '综合分', '评级', ...subKeys.value.map((k) => nameOf(k))]
    const data = res.list.map((r) => [
      r.rank ?? '', r.code, r.name ?? '', r.board ?? '', r.total_score ?? '', r.grade ?? '',
      ...subKeys.value.map((k) => r.sub_scores[k] ?? ''),
    ])
    downloadCsv(
      `每日榜单_${selected.name}_${res.run_date || runDate.value || 'latest'}.csv`,
      headers,
      data,
    )
  } catch (error) {
    ElMessage.error(getErrorMessage(error, '榜单导出失败'))
  } finally {
    exporting.value = false
  }
}

onMounted(async () => {
  loading.value = true
  error.value = ''
  try {
    await auth.ensureLoaded().catch(() => undefined)
    // 日期与指标并行加载；先显示数据最新交易日，再与选择器 ready 汇合，避免首屏重复请求。
    const [registryResult] = await Promise.all([
      getIndicatorRegistry(true),
      ensureTradeDatesLoaded(),
      loadGroups(),
      whenPageSettingsHydrated(),
    ])
    if (!listedBoardsDirty.value) listedBoards.value = [...defaultListedBoards.value]
    registry.value = registryResult.items
    syncingRunDate.value = true
    if (!runDate.value && dataMax.value) runDate.value = dataMax.value
    await nextTick()
    syncingRunDate.value = false
    tradeDatesReady.value = true
    await maybeLoadInitialBoard()
  } catch (e) {
    error.value = getErrorMessage(e, '榜单初始化失败')
    loading.value = false
  }
})
const menuPageTitle = useMenuPageTitle()
</script>

<template>
  <LayoutHost :layout="boardEffective" :component-value-of="componentValueOf">
    <template #action>
    <div class="lh-action">
    <div class="page-head">
      <div>
        <h2 class="app-page-title page-title-row">
          {{ menuPageTitle }}
          <HelpTip title="榜单是怎么排出来的？" :width="420">
            <HelpTipItem question="榜单如何排序">
              <ul>
                <li>选择一个评分规则方案，按该方案的 ST 母集设置对全市场打分，再按综合分降序、代码升序生成稳定排名。</li>
              </ul>
            </HelpTipItem>
            <HelpTipItem question="可以使用哪些方案">
              <ul>
                <li>可使用自己的方案、租户公开方案、全体公开方案或系统内置方案；每条规则由技术指标、权重和布尔/分段/线性达标打分方式组成，权重自动归一到 100%。</li>
              </ul>
            </HelpTipItem>
            <HelpTipItem warning>
              <ul>
                <li>全市场排序不设硬门槛，行情差时前排也可能只是“矮个里的高个”，应关注分数高低而非只看排名。</li>
              </ul>
            </HelpTipItem>
          </HelpTip>
        </h2>
        <p class="page-subtitle">
          <template v-if="runDate">交易日 {{ runDate }} · {{ boardIncludeSt ? '全市场排名含 ST' : '全市场排名不含 ST' }}</template>
          <template v-if="curProfile"> · 规则「{{ curProfile.name }}」 v{{ boardProfileVersion || curProfile.version }}</template>
          <template v-if="cacheStatus"> · {{ cacheStatus === 'cached' ? '已缓存' : '已更新' }}</template>
        </p>
      </div>
      <AppControlRow class="page-head-actions">
        <div class="ops">
          <el-button
            :loading="loading && !recomputing"
            :disabled="recomputing"
            @click="refreshBoard"
          >刷新</el-button>
          <el-button
            v-if="canRecomputeCurrentBoard"
            v-permission="'board:compute'"
            data-testid="board-recompute-current"
            :loading="recomputing"
            :disabled="loading && !recomputing"
            @click="recomputeCurrentBoard"
          >重算当日</el-button>
          <el-button :loading="exporting" :disabled="!canExport" @click="exportCsv">导出 CSV</el-button>
        </div>
        <PageSettingsTrigger :dirty="isDirty || layoutDirty" @click="settingsOpen = true" />
      </AppControlRow>
    </div>

    <!-- 筛选条件（独立一行居左，与全站列表页 filter-card 规范一致；操作按钮留页头） -->
    <el-card shadow="never" class="filter-card">
      <AppAdvancedSearch
        group="board"
        :states="{
          boards: { value: listedBoards, options: BOARD_LISTED_OPTIONS, active: !isSameSelectedFilter(listedBoards, BOARD_LISTED_KEYS), clear: () => onListedBoardsChange([]) },
          keyword: { value: keyword, clear: () => { keyword = ''; searchKeyword() } },
          relatedBoards: { value: relatedBoardKeyword, clear: () => { relatedBoardKeyword = ''; searchKeyword() } },
        }"
      >
        <template #context>
          <AssetProfileSelect
            ref="boardSelectRef"
            :model-value="profileRef"
            asset-label="评分方案"
            :fetch-mine="fetchMineBoardProfiles"
            :browse="browseBoard"
            :copy-item="copyAnyBoardProfile"
            copy-permission="score-profile:save"
            view-permission="board:view"
            placeholder="请选择评分方案"
            select-loaded
            :default-item-key="defaultItemKey"
            test-id="board-profile-select"
            class="app-control-width-wide"
            @update:model-value="onProfileSelect"
            @loaded="onProfileLoaded"
            @ready="onProfilesReady"
            @load-failed="onProfilesLoadFailed"
            @copied-item="onProfileCopied"
            @set-default="onSetDefault"
          />
          <TradeDatePicker v-model="runDate" placeholder="默认最新交易日" />
        </template>
        <template #boards>
          <AppFilterSelect
            :model-value="listedBoards"
            :options="BOARD_LISTED_OPTIONS"
            :visible-tag-count="2"
            all-selected-label="全部板块"
            placeholder="上市板块"
            aria-label="按上市板块筛选"
            data-testid="board-listed-boards"
            @change="onListedBoardsChange"
          />
        </template>
        <template #keyword>
          <AppSearchInput
            v-model="keyword"
            class="app-control-width-long"
            placeholder="代码 / 名称"
            aria-label="搜索股票代码或名称"
            maxlength="50"
            data-testid="board-stock-keyword"
            @search="searchKeyword"
          />
        </template>
        <template #relatedBoards>
          <AppSearchInput
            v-model="relatedBoardKeyword"
            class="app-control-width-long"
            placeholder="行业 / 概念走势"
            aria-label="搜索行业走势或概念走势"
            maxlength="50"
            data-testid="board-related-keyword"
            @search="searchKeyword"
          />
        </template>
        <template #commands>
          <el-button
            data-testid="board-reset-filters"
            :disabled="!keyword && !relatedBoardKeyword && isSameSelectedFilter(listedBoards, defaultListedBoards)"
            @click="resetStockFilters"
          >重置筛选</el-button>
        </template>
      </AppAdvancedSearch>
    </el-card>

    </div>
    </template>

    <template #main>
    <AppStateBlock
      v-if="error"
      state="error"
      :title="rows.length ? '榜单刷新失败' : '榜单加载失败'"
      :description="error"
      retry
      @retry="load"
    />
    <MarketMasterDetailWorkspace
      ref="marketWorkspaceRef"
      v-else
      v-model:analysis-visible="analysisPanelVisible"
      eyebrow="评分榜单"
      :title="runDate || '最新交易日'"
      :meta="boardListMeta"
      list-aria-label="每日榜单结果"
      :default-master-ratio="Number(componentValueOf('workspace', 'masterRatio') ?? 45)"
      :master-ratio-profiles="componentValueOf('workspace', 'masterRatioProfiles')"
      analysis-drawer-title="股票走势分析"
      @master-ratio-sample-change="setCurrentMasterRatioSample"
      data-testid="board-market-workspace"
    >
      <template #list>
      <AppStateBlock
        v-if="loading && !rows.length"
        state="loading"
        title="正在加载榜单…"
      />
      <RankedStockResultTable
        v-else
        :rows="rows"
        :columns="boardResultColumns"
        :loading="loading"
        :border="tableBorder('table')"
        :active-code="activeAnalysisCode"
        :is-pinned="isAnalysisPinned"
        :score-keys="displaySubKeys"
        :label-of="nameOf"
        :return-path="route.fullPath"
        :st-as-of-date="runDate"
        :name-leading-controls="canUpdateDefaultGroup && defaultGroup ? 1 : 0"
        :pagination="{ currentPage: page, pageSize, total, pageSizes: PAGE_SIZE_OPTIONS }"
        @page-change="changePage"
        @size-change="changePageSize"
        @row-click="handleBoardRowClick"
        @toggle-analysis="toggleAnalysisPinned"
      >
        <template #leading-columns>
        <AppTableColumn role="structural">
          <template #header>
            <el-checkbox
              :model-value="allCurrentSelected"
              :indeterminate="someCurrentSelected"
              aria-label="选择当前榜单全部股票"
              @change="toggleAllCurrent"
            />
          </template>
          <template #default="{ row }">
            <span @click.stop>
              <el-checkbox
                :model-value="isBatchSelected(row.code)"
                :aria-label="`${isBatchSelected(row.code) ? '取消选择' : '选择'}：${row.name || row.code}`"
                @change="() => toggleBatchSelected(row)"
              />
            </span>
          </template>
        </AppTableColumn>
        </template>
        <template #name-leading="{ row }">
          <StockGroupFavoriteButton
            v-if="canUpdateDefaultGroup && defaultGroup && row?.code"
            :group-id="defaultGroup.id"
            :code="row.code"
            :name="row.name"
            :active="isDefaultFavorite(row)"
            :default-date="runDate || dataMax || ''"
            :data-testid="`board-favorite-${row.code}`"
            @changed="updateDefaultFavorite(row, $event)"
          />
        </template>
      </RankedStockResultTable>
      </template>
      <template #analysis>
        <StockAnalysisPanel
          v-model:mode="chartMode"
          v-model:compare-range="compareRange"
          v-model:compare-metric="compareMetric"
          v-model:benchmark-code="benchmarkCode"
          v-model:kline-range="klineRange"
          :active="activeAnalysisItem"
          :items="analysisItems"
          :selection-revision="analysisSelectionRevision"
          :compare-metrics="visibleCompareMetrics"
          :adjust-mode="adjustMode"
          :end-date="runDate"
          :slot2="chartPreferences.preferences.value.slot2"
          :slot3="chartPreferences.preferences.value.slot3"
          :height-ratios="chartPreferences.currentRatios.value"
          v-model:return-measurement-mode="chartPreferences.returnMeasurementMode.value"
          v-model:kline-period="chartPreferences.klinePeriod.value"
          :refresh-revision="analysisRefreshRevision"
          @activate="activateAnalysisCode"
          @remove="removeAnalysisCode"
          @open-detail="openActiveAnalysisDetail"
          @ratio-draft="chartPreferences.handleRatioDraft"
          @ratio-commit="chartPreferences.handleRatioCommit"
          @workspace-resize="chartPreferences.handleWorkspaceResize"
        />
      </template>
    </MarketMasterDetailWorkspace>
    </template>

    <template #footer>
      <StockGroupBatchActions
        v-model="selectedStocks"
        :groups="groups"
        :default-date="runDate || dataMax || ''"
        @view="viewSelectedStocks"
        @changed="loadGroups"
      />
    </template>

    <template #overlays>
    <PageSettingsDrawer
      v-model="settingsOpen"
      title="每日榜单"
      :dirty="isDirty || layoutDirty"
      page-key="board"
      :config="drawerConfig"
      :component-runtime-value-of="componentRuntimeValueOf"
      @reset="reset(); resetLayout()"
    >
      <template #business>
        <PageSettingSection section-key="market-caliber" title="行情口径">
          <PageSettingItem label="复权模式">
            <PageSegmented v-model="settings.adjustMode" aria-label="复权模式" :options="[
              { label: '不复权', value: '' },
              { label: '前复权', value: 'qfq' },
              { label: '后复权', value: 'hfq' },
            ]" />
          </PageSettingItem>
        </PageSettingSection>
        <PageSettingSection section-key="default-results" title="默认结果">
          <PageSettingItem label="默认上市板块">
            <AppFilterSelect
              v-model="defaultListedBoards"
              :options="BOARD_LISTED_OPTIONS"
              :visible-tag-count="2"
              all-selected-label="全部板块"
              placeholder="默认上市板块"
              aria-label="默认上市板块"
              data-testid="board-default-listed-boards"
            />
          </PageSettingItem>
          <PageSettingItem label="分项达标分">
            <PageSegmented v-model="settings.subScoreMode" aria-label="分项达标分" :options="[
              { label: '全显', value: 'full' },
              { label: '精简', value: 'brief' },
              { label: '隐藏', value: 'hidden' },
            ]" />
          </PageSettingItem>
        </PageSettingSection>
      </template>
    </PageSettingsDrawer>
    </template>
  </LayoutHost>
</template>

<style scoped>
.page-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: var(--app-space-2);
}
.page-title-row {
  display: flex;
  align-items: center;
}
.ops {
  display: flex;
  align-items: center;
  gap: var(--app-space-2);
  flex-wrap: wrap;
}
.score {
  color: var(--app-danger-text);
  font-size: var(--app-font-size-section-title);
}
.muted {
  color: var(--app-placeholder-text);
}
.clickable :deep(.el-table__row) {
  cursor: pointer;
}
</style>
