// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import { computed, provide, reactive, ref, type Component } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useStockSet } from '@/stores/stockSet'

const layoutMockState = vi.hoisted(() => ({
  hiddenColumnsBySlot: {} as Record<string, string[]>,
  visibleItems: undefined as string[] | undefined,
}))

// 路由实例跨用例复用；恢复 spy，避免下例挂载时的初始化导航进入前一例留下的 spy。
afterEach(() => vi.restoreAllMocks())

vi.mock('@/composables/useRemoteLayoutConfig', () => ({
  useRemoteLayoutConfig: (layout: unknown) => ({
    effective: ref(layout),
    knobs: [],
    setKnob: vi.fn(),
    valueOf: vi.fn(),
    sourceOf: vi.fn(),
    isDirty: ref(false),
    resetAll: vi.fn(),
    componentValueOf: vi.fn((slot: string, field: string) => {
      if (field === 'visibleItems') return layoutMockState.visibleItems
      if (field === 'hiddenColumns') return layoutMockState.hiddenColumnsBySlot[slot] ?? []
      if (field === 'pageSize') return 50
      if (field === 'border') return false
      return ''
    }),
    setComponentKnob: vi.fn(),
    componentSourceOf: vi.fn(),
    layerValuesOf: vi.fn(),
    componentLayerValuesOf: vi.fn(),
    remoteHydrated: ref(true),
    whenRemoteHydrated: vi.fn().mockResolvedValue(undefined),
  }),
}))

vi.mock('@/composables/usePageSettings', () => ({
  usePageSettings: (_key: string, defaults: Record<string, unknown>) => ({
    settings: reactive(structuredClone(defaults)),
    isDirty: ref(false),
    reset: vi.fn(),
    hydrated: ref(true),
    whenHydrated: vi.fn().mockResolvedValue(undefined),
  }),
}))

vi.mock('@/composables/useTradeDates', () => ({
  useTradeDates: () => ({
    dataMin: ref('2024-01-01'),
    dataMax: ref('2024-12-31'),
    ensureLoaded: vi.fn().mockResolvedValue(undefined),
    prevTradeDate: vi.fn((value: string) => value),
  }),
}))

vi.mock('@/composables/useKlinePrefs', () => ({
  ALL_DAYS: 99999,
  useKlinePrefs: () => {
    const prefs = reactive({ defaultPeriod: 120, periods: [60, 120], includeAll: true })
    return { validDefault: computed(() => prefs.defaultPeriod), prefs,
      options: computed(() => prefs.periods.map(value => ({ value, label: `近 ${value} 日` }))),
      isDirty: ref(false), setPeriods: vi.fn(), reset: vi.fn() }
  },
}))

vi.mock('@/utils/csv', () => ({ downloadCsv: vi.fn() }))

vi.mock('@/api/scoreProfile', () => ({
  getIndicatorRegistry: vi.fn(),
  listScoreProfiles: vi.fn(),
  browseScoreProfiles: vi.fn(),
  copyScoreProfile: vi.fn(),
}))
vi.mock('@/api/userPreferences', () => ({
  listUserPreferences: vi.fn().mockResolvedValue({ items: [] }),
  putUserPreference: vi.fn().mockResolvedValue(undefined),
  deleteUserPreference: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/api/stockGroup', () => ({
  listGroups: vi.fn().mockResolvedValue([]),
  addMembers: vi.fn(),
  createGroup: vi.fn(),
  removeMembers: vi.fn(),
}))
vi.mock('@/api/board', () => ({
  listBoardProfiles: vi.fn(),
  runBoardProfile: vi.fn(),
  computeBoard: vi.fn(),
}))
vi.mock('@/api/data', () => ({
  getDataStatus: vi.fn(),
  getUpdateLogs: vi.fn(),
  listTasks: vi.fn(),
  getOverview: vi.fn(),
  getCatalog: vi.fn(),
  getDimensions: vi.fn(),
  getStockQuality: vi.fn(),
  getDataQuality: vi.fn(),
  fixQualityIssue: vi.fn(),
  ignoreQualityIssue: vi.fn(),
  restoreQualityMonitoring: vi.fn(),
  resetQualityIssue: vi.fn(),
  recoverQualityBatch: vi.fn(),
  ignoreQualityBatch: vi.fn(),
  markDelisted: vi.fn(),
  getDelistingInfo: vi.fn(),
  createTask: vi.fn(),
  getTask: vi.fn(),
  getTaskLogs: vi.fn(),
  resumeTask: vi.fn(),
  cancelTask: vi.fn(),
  listSchedules: vi.fn(),
  listScheduleOptions: vi.fn(),
  createSchedule: vi.fn(),
  updateSchedule: vi.fn(),
  setScheduleEnabled: vi.fn(),
  deleteSchedule: vi.fn(),
  runSchedule: vi.fn(),
  listScheduleTriggerEvents: vi.fn(),
  taskDisplayLabel: vi.fn((taskType: string) => taskType),
  TASK_LABEL: { update: '每日更新' },
  STATUS_LABEL: { running: '运行中', done: '已完成' },
  LAYER_DESC: { L1: '入库契约', L2: '字段契约', L3: '正确性契约', L4: '覆盖契约' },
  LAYER_ISSUE_SUMMARY: {
    L1: (issues: number) => `${issues} 项待处理`,
    L2: (issues: number) => `${issues} 只未达标`,
    L3: (issues: number) => `${issues} 项待处理`,
    L4: (issues: number) => `累计 ${issues} 个交易日缺口/滞后`,
  },
  ISSUE_TYPES_ACTIVE: ['history_data_gap', 'data_gap'],
  sortQualityIssueTypes: (types: string[]) => types,
  ISSUE_TYPE_LABEL: {
    history_data_gap: '历史日线缺口',
    data_gap: '缺口', null_close: '行情·收盘价为空(丢弃)',
    price_volume_mismatch: '行情·价量口径错配',
    board_index_gap: '板块指数·未更新到最新',
  },
  SEVERITY_LABEL: { high: '高' },
  ISSUE_STATUS_LABEL: { open: '未处理', fixing: '修复中' },
  ISSUE_LAYER: { data_gap: 'L4' },
  LAYER_LABEL: { L4: '覆盖鲜活' },
  RECOVER_ACTION_LABEL: { data_gap: '恢复' },
  BOARD_ISSUE_ITEMS: [],
}))
vi.mock('@/api/screening', () => ({
  copyProfile: vi.fn(),
  deleteProfile: vi.fn(),
  getProfile: vi.fn(),
  getProfileVersions: vi.fn(),
  listProfiles: vi.fn(),
  browseProfiles: vi.fn(),
  runScreen: vi.fn(),
  rankScreen: vi.fn(),
  saveProfile: vi.fn(),
  setProfileVisibility: vi.fn(),
}))
vi.mock('@/api/backtest', () => ({
  runBacktest: vi.fn(),
  prepareBacktest: vi.fn(),
  listRuns: vi.fn(),
  getRun: vi.fn(),
  deleteRun: vi.fn(),
  runRobust: vi.fn(),
  setRunVisibility: vi.fn(),
}))
vi.mock('@/api/tradeProfile', () => ({ listTradeProfiles: vi.fn() }))
vi.mock('@/api/stocks', () => ({ getBars: vi.fn() }))
vi.mock('@/api/training', () => ({
  startSession: vi.fn(),
  getSession: vi.fn(),
  listSessions: vi.fn(),
  growth: vi.fn(),
  revealNext: vi.fn(),
  placeTrade: vi.fn(),
  cancelIntent: vi.fn(),
  settleRound: vi.fn(),
  saveReview: vi.fn(),
  deleteSession: vi.fn(),
}))

import * as scoreApi from '@/api/scoreProfile'
import * as boardApi from '@/api/board'
import * as dataApi from '@/api/data'
import * as screeningApi from '@/api/screening'
import * as backtestApi from '@/api/backtest'
import * as tradeApi from '@/api/tradeProfile'
import * as trainingApi from '@/api/training'
import * as csvUtils from '@/utils/csv'
import BoardView from '@/views/BoardView.vue'
import OverviewView from '@/views/data/OverviewView.vue'
import IngestView from '@/views/data/IngestView.vue'
import QualityView from '@/views/data/QualityView.vue'
import ScheduleView from '@/views/data/ScheduleView.vue'
import AppDetailDrawer from '@/components/AppDetailDrawer.vue'
import AppSelect from '@/components/AppSelect.vue'
import ScreenView from '@/views/ScreenView.vue'
import AppForm from '@/components/AppForm.vue'
import BacktestView from '@/views/BacktestView.vue'
import TrainingView from '@/views/TrainingView.vue'
import LayoutHost from '@/layout/components/LayoutHost.vue'
import PageDrawer from '@/components/PageDrawer.vue'
import AssetProfileSelect from '@/components/asset-search/AssetProfileSelect.vue'
import AssetSearchDrawer from '@/components/asset-search/AssetSearchDrawer.vue'
import RankedStockWorkbench from '@/components/ranked-stock/RankedStockWorkbench.vue'
import AppAdvancedSearch from '@/components/AppAdvancedSearch.vue'
import { SEARCH_COMPONENT_VALUE } from '@/layout/searchContext'

const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/', component: { template: '<div />' } },
    { path: '/stocks/:code', component: { template: '<div />' } },
    { path: '/data/ingest', component: { template: '<div />' } },
    { path: '/data/quality', component: { template: '<div />' } },
  ],
})

const stubs = {
  ElSelect: {
    props: ['modelValue', 'multiple'],
    emits: ['update:modelValue', 'change'],
    template: `
      <select
        :multiple="multiple"
        :value="modelValue"
        @change="$emit('update:modelValue', $event.target.value); $emit('change', $event.target.value)"
      >
        <slot />
      </select>
    `,
  },
  ElOption: {
    props: ['label', 'value'],
    template: '<option :value="value">{{ label || value }}<slot /></option>',
  },
  ElTable: {
    template: '<table><tbody><slot /></tbody><slot name="empty" /></table>',
  },
  ElTableColumn: true,
  LayoutHost: {
    template: `
      <div>
        <slot name="action"/>
        <slot name="summary"/>
        <slot name="core"/>
        <slot name="panorama"/>
        <slot name="quality"/>
        <slot name="filters"/>
        <slot name="workspace"/>
        <slot name="main"/>
        <slot name="footer"/>
        <slot name="overlays"/>
      </div>
    `,
  },
  AppDataTable: {
    props: ['loading', 'data', 'rowKey'],
    emits: ['row-click'],
    template: `
      <div class="app-data-table" :data-loading="String(Boolean(loading))" :data-row-key="rowKey">
        <button
          v-if="data?.length"
          class="first-data-row"
          @click="$emit('row-click', data[0])"
        >
          打开首行
        </button>
        <slot/><slot name="empty"/>
      </div>
    `,
  },
  AppControlRow: { template: '<div><slot/></div>' },
  AppControlItem: { template: '<label><slot name="label"/><slot/></label>' },
  TradeDatePicker: { template: '<input />' },
  PageSettingsDrawer: true,
  PageSettingsTrigger: true,
  PageSettingSection: { template: '<section><slot/></section>' },
  PageSegmented: true,
  PageToggleRow: true,
  HelpTip: { props: ['testId'], template: '<span :data-testid="testId"><slot/></span>' },
  AssetProfileLabel: { template: '<span>{{ name }}</span>', props: ['name'] },
  AssetVisibilityActions: true,
  AssetVisibilityTag: true,
  StockChartWorkspace: true,
  EquityChart: true,
  GrowthChart: true,
  KlineRangeSelect: true,
  KlineSettingSection: true,
  StockAnalysisPanel: true,
  teleport: true,
}

async function mountView(
  component: Component,
  authOptions: { role?: string; permissions?: string[] } = {},
  extraStubs: Record<string, Component | boolean> = {},
) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.role = authOptions.role ?? 'system'
  auth.permissions = authOptions.permissions
    ?? ['screen:run', 'screen-profile:view', 'backtest:run', 'training:start']
  auth.menusStatus = 'ready'
  await router.push('/')
  await router.isReady()
  const wrapper = mount(component, {
    attachTo: document.body,
    global: {
      plugins: [pinia, router, ElementPlus],
      stubs: { ...stubs, ...extraStubs },
      directives: { permission: {} },
    },
  })
  await flushPromises()
  await wrapper.vm.$nextTick()
  return wrapper
}

function runningTrainingSession(): trainingApi.RunningView {
  return {
    id: 'keyboard-test', status: 'running', mode: 'single', n_rounds: 1,
    window_days: 20, initial_capital: 100000, fee_enabled: false, cur_round: 0,
    round: { seq: 0, cursor_idx: 0, window_days: 20, status: 'running', is_last_day: false,
      cash: 100000, pos_shares: 100, pos_hands: 1, pos_avg_price: 10, cur_close: 10,
      pos_value: 1000, equity: 101000, unrealized_pnl: 0, realized_pnl: 0,
      pending: null, bars: [], markers: [], trades: [], lot_size: 100, board: null },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  layoutMockState.hiddenColumnsBySlot = {}
  layoutMockState.visibleItems = undefined
  localStorage.clear()
  document.body.innerHTML = ''
  vi.mocked(dataApi.listSchedules).mockResolvedValue({
    jobs: [], total: 0, page: 1, size: 20, task_types: ['verify'], issue_types: [],
  } as any)
  vi.mocked(dataApi.listScheduleTriggerEvents).mockResolvedValue({ events: [] })
  vi.mocked(dataApi.listScheduleOptions).mockResolvedValue({ list: [] })
  ;(scoreApi.getIndicatorRegistry as ReturnType<typeof vi.fn>).mockResolvedValue({
    items: [
      { key: 'bull_arrange', name_cn: '多头排列', dtype: 'bool', enabled: true, params: [] },
      { key: 'rs_pct', name_cn: '相对强度', dtype: 'number', enabled: true, params: [] },
    ],
  })
  ;(scoreApi.listScoreProfiles as ReturnType<typeof vi.fn>).mockResolvedValue([
    { id: 'score1', name: '评分方案', version: 1, source: 'mine' },
  ])
  ;(boardApi.listBoardProfiles as ReturnType<typeof vi.fn>).mockResolvedValue([
    { id: 'board1', name: '榜单方案', version: 1, source: 'preset' },
  ])
  ;(dataApi.getCatalog as ReturnType<typeof vi.fn>).mockResolvedValue({ summary: {}, tables: [] })
  ;(dataApi.getDimensions as ReturnType<typeof vi.fn>).mockResolvedValue({ dimensions: [] })
  ;(dataApi.getStockQuality as ReturnType<typeof vi.fn>).mockResolvedValue({ list: [], total: 0 })
  ;(dataApi.getDataStatus as ReturnType<typeof vi.fn>).mockResolvedValue({})
  ;(dataApi.getUpdateLogs as ReturnType<typeof vi.fn>).mockResolvedValue({ list: [], total: 0, tables: [] })
  ;(dataApi.listTasks as ReturnType<typeof vi.fn>).mockResolvedValue({ tasks: [], total: 0 })
  ;(screeningApi.listProfiles as ReturnType<typeof vi.fn>).mockResolvedValue([])
  ;(backtestApi.prepareBacktest as ReturnType<typeof vi.fn>).mockResolvedValue({ duplicate: null })
  ;(backtestApi.listRuns as ReturnType<typeof vi.fn>).mockResolvedValue({ runs: [] })
  ;(tradeApi.listTradeProfiles as ReturnType<typeof vi.fn>).mockResolvedValue([
    { id: 'trade1', name: '买卖方案', version: 1, source: 'mine' },
  ])
  ;(trainingApi.growth as ReturnType<typeof vi.fn>).mockResolvedValue([])
})

describe('代表性页面四态回归', () => {
  it('榜单与筛选使用相同的评分方案选择器宽度档位', async () => {
    const board = await mountView(BoardView)
    const screen = await mountView(ScreenView)
    const boardSelector = board.findAllComponents(AssetProfileSelect)
      .find((item) => item.props('testId') === 'board-profile-select')!
    const screenSelector = screen.findAllComponents(AssetProfileSelect)
      .find((item) => item.props('testId') === 'screen-score-profile-select')!

    expect(boardSelector.classes()).toContain('app-control-width-wide')
    expect(screenSelector.classes()).toContain('app-control-width-wide')
    board.unmount()
    screen.unmount()
  })

  it('每日榜单三个条件接入高级搜索，独立查询、翻页、摘要清除和重置闭环', async () => {
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      run_date: '2024-12-31', page: 1, page_size: 50, total: 100, count: 0, list: [],
    })
    const commonFields = ref<string[]>()
    const wrapper = await mountView(BoardView, {}, {
      LayoutHost: {
        setup() {
          provide(SEARCH_COMPONENT_VALUE, (_slot, field) => field === 'commonFields' ? commonFields.value : undefined)
          return {}
        },
        template: stubs.LayoutHost.template,
      },
    })
    const advanced = wrapper.getComponent(AppAdvancedSearch)
    expect(advanced.props('group')).toBe('board')
    expect(advanced.findAll('[data-search-field]')).toHaveLength(3)
    expect(advanced.get('[data-search-field="boards"]').isVisible()).toBe(true)
    expect(advanced.get('[data-search-field="keyword"]').isVisible()).toBe(true)
    expect(advanced.get('[data-search-field="relatedBoards"]').isVisible()).toBe(false)
    const search = wrapper.get('input[placeholder="代码 / 名称"]')
    const related = wrapper.get('input[placeholder="行业 / 概念走势"]')
    expect(related.attributes('maxlength')).toBe('50')
    const relatedElement = related.element
    const vm = wrapper.vm as unknown as {
      onListedBoardsChange: (value: string[]) => void
      changePage: (value: number) => void
    }
    const initialCalls = vi.mocked(boardApi.runBoardProfile).mock.calls.length
    await advanced.get('[data-search-toggle]').trigger('click')
    expect(vi.mocked(boardApi.runBoardProfile).mock.calls).toHaveLength(initialCalls)
    vm.onListedBoardsChange(['gem'])
    await flushPromises()
    await search.setValue('科技')
    await search.trigger('keydown', { key: 'Enter' })
    await related.setValue('人工智能')
    await related.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(boardApi.runBoardProfile).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1, listed_boards: ['gem'], keyword: '科技', related_board_keyword: '人工智能',
    }), { skipGlobalError: true })
    vm.changePage(2)
    await flushPromises()
    expect(boardApi.runBoardProfile).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 2, keyword: '科技', related_board_keyword: '人工智能',
    }), { skipGlobalError: true })
    const calls = vi.mocked(boardApi.runBoardProfile).mock.calls.length
    await advanced.get('[data-search-toggle]').trigger('click')
    expect(advanced.get('.app-advanced-search__summary').text()).toContain('人工智能')
    commonFields.value = ['keyword', 'relatedBoards']
    await wrapper.vm.$nextTick()
    expect(advanced.get('[data-search-field="relatedBoards"]').isVisible()).toBe(true)
    expect(advanced.get('[data-search-field="boards"]').isVisible()).toBe(false)
    expect(wrapper.get('input[placeholder="行业 / 概念走势"]').element).toBe(relatedElement)
    expect((related.element as HTMLInputElement).value).toBe('人工智能')
    expect(advanced.get('.app-advanced-search__summary').text()).toContain('创业板')
    expect(vi.mocked(boardApi.runBoardProfile).mock.calls).toHaveLength(calls)
    commonFields.value = undefined
    await wrapper.vm.$nextTick()
    await advanced.get('.app-advanced-search__summary .el-tag__close').trigger('click')
    await flushPromises()
    expect(boardApi.runBoardProfile).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1, listed_boards: ['gem'], keyword: '科技', related_board_keyword: undefined,
    }), { skipGlobalError: true })
    await wrapper.get('[data-testid="board-reset-filters"]').trigger('click')
    await flushPromises()
    expect(boardApi.runBoardProfile).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1, keyword: undefined, related_board_keyword: undefined,
      listed_boards: ['main', 'star', 'gem'],
    }), { skipGlobalError: true })
    expect((search.element as HTMLInputElement).value).toBe('')
    expect((related.element as HTMLInputElement).value).toBe('')
    wrapper.unmount()
  })

  it('每日榜单导出当前筛选条件下的全部结果而不是当前页', async () => {
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      run_date: '2024-12-31', page: 1, page_size: 50, total: 2, count: 1,
      list: [{
        rank: 3, code: '000001.SZ', name: '平安银行', board: '主板',
        total_score: 90, grade: '观察', sub_scores: { rs_pct: 80 },
      }],
    })
    const wrapper = await mountView(BoardView)
    const search = wrapper.get('input[placeholder="代码 / 名称"]')
    await search.setValue('科技')
    await search.trigger('keydown', { key: 'Enter' })
    await wrapper.get('[data-search-toggle]').trigger('click')
    const related = wrapper.get('input[placeholder="行业 / 概念走势"]')
    await related.setValue('人工智能')
    await related.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      run_date: '2024-12-31', page: 1, page_size: 2, total: 2, count: 2,
      list: [
        {
          rank: 3, code: '000001.SZ', name: '平安银行', board: '主板',
          total_score: 90, grade: '观察', sub_scores: { rs_pct: 80 },
        },
        {
          rank: 8, code: '300001.SZ', name: '特锐德', board: '创业板',
          total_score: 82, grade: '关注', sub_scores: { rs_pct: 70 },
        },
      ],
    })

    await wrapper.findAll('button').find((button) => button.text().includes('导出 CSV'))!.trigger('click')
    await flushPromises()

    expect(boardApi.runBoardProfile).toHaveBeenLastCalledWith(expect.objectContaining({
      run_date: '2024-12-31',
      listed_boards: ['main', 'star', 'gem'],
      keyword: '科技',
      related_board_keyword: '人工智能',
      export_all: true,
    }), { skipGlobalError: true })
    expect(csvUtils.downloadCsv).toHaveBeenCalledWith(
      '每日榜单_榜单方案_2024-12-31.csv',
      expect.any(Array),
      expect.arrayContaining([
        expect.arrayContaining([3, '000001.SZ']),
        expect.arrayContaining([8, '300001.SZ']),
      ]),
    )
    wrapper.unmount()
  })

  it('从每日榜单进入详情时同步榜单集合和返回地址', async () => {
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      run_date: '2026-07-25',
      top: 2,
      count: 2,
      list: [
        {
          rank: 1,
          code: '000001.SZ',
          name: '平安银行',
          total_score: 90,
          grade: '龙头候选',
          sub_scores: {},
        },
        {
          rank: 2,
          code: '600000.SH',
          name: '浦发银行',
          total_score: 80,
          grade: '观察',
          sub_scores: {},
        },
      ],
    })
    const push = vi.spyOn(router, 'push')
    const wrapper = await mountView(BoardView)

    expect(wrapper.find('[data-testid="board-recompute-current"]').exists()).toBe(true)
    expect(boardApi.runBoardProfile).toHaveBeenCalledWith(expect.objectContaining({
      profile_id: 'board1',
      run_date: '2024-12-31',
      page: 1,
      page_size: 50,
      listed_boards: ['main', 'star', 'gem'],
    }), { skipGlobalError: true })
    expect(boardApi.runBoardProfile).toHaveBeenCalledTimes(1)

    // 分析区展开时行点击只切换走势，不改变路由。
    await wrapper.get('.first-data-row').trigger('click')
    expect(push).not.toHaveBeenCalledWith('/stocks/000001.SZ')

    // 收起后行点击仍只切换分析；完整详情必须走分析区的次级入口。
    await wrapper.get('[data-testid="market-hide-analysis"]').trigger('click')
    await wrapper.vm.$nextTick()
    await wrapper.get('.first-data-row').trigger('click')
    expect(push).not.toHaveBeenCalledWith('/stocks/000001.SZ')
    ;(wrapper.vm as unknown as { openActiveAnalysisDetail: () => void }).openActiveAnalysisDetail()
    const stockSet = useStockSet()
    expect(stockSet.label).toBe('每日榜单')
    expect(stockSet.codes).toEqual(['000001.SZ', '600000.SH'])
    expect(stockSet.returnPath).toBe('/board')
    expect(push).toHaveBeenCalledWith('/stocks/000001.SZ')
    push.mockRestore()
  })

  it('榜单加载查看公开评分方案后直接选中并自动刷新', async () => {
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      run_date: '2024-12-31',
      top: 50,
      count: 0,
      list: [],
    })
    const wrapper = await mountView(BoardView)
    const select = wrapper.findComponent(AssetProfileSelect)
    expect(select.props('selectLoaded')).toBe(true)

    const publicProfile = {
      id: 'public-score',
      profile_ref: 'ref_public_score',
      name: '公开评分方案',
      version: 2,
      source: 'public',
      visibility: 'public',
      readonly: true,
      is_preset: false,
    }
    select.findComponent(AssetSearchDrawer).vm.$emit('load', publicProfile)
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect(select.props('modelValue')).toBe('ref_public_score')
    expect(boardApi.runBoardProfile).toHaveBeenLastCalledWith(expect.objectContaining({
      profile_ref: 'ref_public_score',
      run_date: '2024-12-31',
    }), { skipGlobalError: true })
  })

  it('本人评分方案可按所选日期重算当日榜单', async () => {
    ;(boardApi.listBoardProfiles as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        id: 'board1', name: '我的榜单方案', version: 1,
        source: 'mine', visibility: 'private', readonly: false,
      },
    ])
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      run_date: '2024-12-31', top: 50, count: 0, list: [],
    })

    const wrapper = await mountView(BoardView, {
      role: 'normal',
      permissions: ['board:view', 'board:compute'],
    })
    const recompute = wrapper.get('[data-testid="board-recompute-current"]')
    await recompute.trigger('click')
    await flushPromises()

    expect(boardApi.runBoardProfile).toHaveBeenCalledTimes(2)
    expect(boardApi.runBoardProfile).toHaveBeenLastCalledWith(expect.objectContaining({
      profile_id: 'board1',
      run_date: '2024-12-31',
      force: true,
    }), { skipGlobalError: true })
  })

  it('他人公开评分方案和无计算权限的本人方案都不显示重算入口', async () => {
    ;(boardApi.listBoardProfiles as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        id: 'public-score', profile_ref: 'ref_public_score', name: '公开评分方案', version: 2,
        source: 'public', visibility: 'public', readonly: true,
      },
    ])
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      run_date: '2024-12-31', top: 50, count: 0, list: [],
    })

    const publicWrapper = await mountView(BoardView, {
      role: 'normal',
      permissions: ['board:view', 'board:compute'],
    })
    expect(publicWrapper.find('[data-testid="board-recompute-current"]').exists()).toBe(false)
    publicWrapper.unmount()

    ;(boardApi.listBoardProfiles as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        id: 'board1', name: '我的榜单方案', version: 1,
        source: 'mine', visibility: 'private', readonly: false,
      },
    ])
    const noPermissionWrapper = await mountView(BoardView, {
      role: 'normal',
      permissions: ['board:view'],
    })
    expect(noPermissionWrapper.find('[data-testid="board-recompute-current"]').exists()).toBe(false)
  })

  it('榜单加载失败显示错误态且不显示表格空态', async () => {
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('board failed'))
    const wrapper = await mountView(BoardView)
    expect(wrapper.text()).toContain('榜单加载失败')
    expect(wrapper.text()).not.toContain('board failed')
  })

  it.each(['查询失败 SQL: SELECT secret FROM st_status', '刷新失败 https://source.invalid/st'])('榜单 ST 拦截和导出不回显技术错误：%s', async st_status_error => {
    vi.mocked(boardApi.runBoardProfile).mockResolvedValue({ run_date: '2024-12-31', top: 50, count: 0,
      business_code: 'ST_STATUS_NOT_READY', st_status_error, list: [] } as any)
    const wrapper = await mountView(BoardView)
    expect(wrapper.text()).toContain('ST 状态刷新尚未完整发布，请等待完成后重试')
    expect(wrapper.text()).not.toContain(st_status_error)
    const error = vi.spyOn(ElMessage, 'error')
    // 已有榜单结果时，导出请求也可能遇到 ST 批次重新发布。
    const calls = vi.mocked(boardApi.runBoardProfile).mock.calls.length
    await (wrapper.vm as any).exportCsv()
    expect(boardApi.runBoardProfile).toHaveBeenCalledTimes(calls)
    vi.mocked(boardApi.runBoardProfile).mockResolvedValueOnce({
      run_date: '2024-12-31', top: 50, count: 1, list: [{ code: '000001' }],
    } as any)
    await (wrapper.vm as any).loadBoard(false)
    await (wrapper.vm as any).exportCsv()
    expect(boardApi.runBoardProfile).toHaveBeenLastCalledWith(expect.objectContaining({ export_all: true }), { skipGlobalError: true })
    expect(error).toHaveBeenCalledWith('ST 状态刷新尚未完整发布，请等待完成后重试')
    wrapper.unmount()
  })

  it('ST 批次未发布时榜单显示明确错误态而不是空榜', async () => {
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      run_date: '2024-12-31',
      top: 50,
      count: 0,
      business_code: 'ST_STATUS_NOT_READY',
      st_status_error: 'ST 点时事实批次状态为 refreshing',
      list: [],
    })
    const wrapper = await mountView(BoardView)
    expect(wrapper.text()).toContain('榜单加载失败')
    expect(wrapper.text()).toContain('ST 点时事实批次状态为 refreshing')
    expect(wrapper.text()).not.toContain('当前条件暂无榜单数据')
  })

  it('默认榜单遇服务瞬时故障时保留默认偏好', async () => {
    localStorage.setItem('ai-stocks-board-default-profile', JSON.stringify({
      profile_ref: 'ref_default_score',
      id: 'default-score',
      name: '默认评分方案',
      version: 3,
      is_preset: false,
      source: 'public',
      owner_label: '其他用户',
      readonly: true,
    }))
    ;(boardApi.listBoardProfiles as ReturnType<typeof vi.fn>).mockResolvedValue([])
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockRejectedValue({
      isAxiosError: true,
      response: { status: 503, data: { msg: '服务暂时不可用，请稍后重试' } },
    })

    const wrapper = await mountView(BoardView)

    expect(boardApi.runBoardProfile).toHaveBeenCalledWith(expect.objectContaining({
      profile_ref: 'ref_default_score',
    }), { skipGlobalError: true })
    expect((wrapper.vm as unknown as { profileRef: string }).profileRef).toBe('ref_default_score')
    expect(wrapper.text()).toContain('服务暂时不可用，请稍后重试')
    expect(JSON.parse(localStorage.getItem('ai-stocks-default-score-profile') || '{}'))
      .toMatchObject({ profile_ref: 'ref_default_score', id: 'default-score' })

    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockRejectedValueOnce({
      apiCode: 404,
      uiMessage: '方案不存在',
    })
    ;(wrapper.vm as unknown as { load: () => Promise<void> }).load()
    await flushPromises()

    expect((wrapper.vm as unknown as { profileRef: string }).profileRef).toBe('')
    expect(JSON.parse(localStorage.getItem('ai-stocks-default-score-profile') || '{}'))
      .toMatchObject({ profile_ref: '', id: '' })
  })

  it('默认榜单被删除或取消可见时才清除默认偏好', async () => {
    const warning = vi.spyOn(ElMessage, 'warning')
    const error = vi.spyOn(ElMessage, 'error')
    localStorage.setItem('ai-stocks-board-default-profile', JSON.stringify({
      profile_ref: 'ref_missing_score',
      id: 'missing-score',
      name: '已失效评分方案',
      version: 1,
      is_preset: false,
      source: 'public',
      owner_label: '其他用户',
      readonly: true,
    }))
    ;(boardApi.listBoardProfiles as ReturnType<typeof vi.fn>).mockResolvedValue([])
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockRejectedValue({
      apiCode: 404,
      uiMessage: '方案不存在',
    })

    const wrapper = await mountView(BoardView)
    await flushPromises()

    expect(boardApi.runBoardProfile).toHaveBeenCalledWith(expect.objectContaining({
      profile_ref: 'ref_missing_score',
    }), { skipGlobalError: true })
    expect(warning).toHaveBeenCalledTimes(1)
    expect(error).not.toHaveBeenCalled()
    expect((wrapper.vm as unknown as { profileRef: string }).profileRef).toBe('')
    expect(JSON.parse(localStorage.getItem('ai-stocks-default-score-profile') || '{}'))
      .toMatchObject({ profile_ref: '', id: '' })
  })

  it('榜单方案列表加载失败结束首屏等待，重试成功后自动加载榜单', async () => {
    ;(boardApi.listBoardProfiles as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error('profiles failed'))
      .mockResolvedValueOnce([{ id: 'board1', name: '榜单方案', version: 1, source: 'mine' }])
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      run_date: '2024-12-31', top: 50, count: 0, list: [],
    })

    const wrapper = await mountView(BoardView)
    expect(wrapper.text()).toContain('榜单加载失败')
    expect(wrapper.text()).not.toContain('profiles failed')

    await wrapper.findComponent(AssetProfileSelect).vm.reload()
    await flushPromises()
    expect(boardApi.runBoardProfile).toHaveBeenCalledWith(expect.objectContaining({ profile_id: 'board1' }), { skipGlobalError: true })
    expect(wrapper.text()).not.toContain('profiles failed')
  })

  it('清空榜单方案会使在途请求失效，迟到响应不得重新写回结果', async () => {
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      run_date: '2024-12-31', top: 50, count: 0, list: [],
    })
    const wrapper = await mountView(BoardView)
    let resolveLate!: (value: unknown) => void
    ;(boardApi.runBoardProfile as ReturnType<typeof vi.fn>).mockImplementationOnce(
      () => new Promise((resolve) => { resolveLate = resolve }),
    )

    ;(wrapper.vm as unknown as { onProfileSelect: (key: string) => void }).onProfileSelect('board1')
    ;(wrapper.vm as unknown as { onProfileSelect: (key: string) => void }).onProfileSelect('')
    resolveLate({
      run_date: '2024-12-31', top: 50, count: 1,
      list: [{ rank: 1, code: '000001.SZ', name: '平安银行', total_score: 90, grade: '观察', sub_scores: {} }],
    })
    await flushPromises()

    expect((wrapper.vm as unknown as { profileRef: string }).profileRef).toBe('')
    expect((wrapper.vm as unknown as { rows: unknown[] }).rows).toEqual([])
  })

  it('调度执行确认期间阻止重复操作，目标被刷新则不提交，失败后可以重试', async () => {
    const wrapper = await mountView(ScheduleView)
    const vm = wrapper.vm as any
    vm.jobs = [{ id: 'test', name: '测试任务', task_type: 'verify', params: {}, enabled: false }]
    const row = vm.jobs[0]
    const dialog = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    try {
      const pending = vm.runNow(row)
      const toggle = vm.toggleEnabled(row)
      vm.jobs = [{ ...row }]
      await Promise.all([pending, toggle])
      expect(dataApi.setScheduleEnabled).not.toHaveBeenCalled()
      expect(dataApi.runSchedule).not.toHaveBeenCalled()
      vi.mocked(dataApi.runSchedule).mockRejectedValueOnce(new Error('busy'))
      await vm.runNow(vm.jobs[0])
      expect(vm.jobBlocked(vm.jobs[0])).toBe(false)
      expect(dataApi.runSchedule).toHaveBeenCalledTimes(1)
    } finally { dialog.mockRestore(); wrapper.unmount() }
  })

  it('调度上游多选回填、跨搜索保留选值并提交完整数组', async () => {
    const parents = [
      { id: 'parent-a', name: '个股采集', enabled: true },
      { id: 'parent-b', name: '板块采集', enabled: false },
    ]
    const wrapper = await mountView(ScheduleView)
    const vm = wrapper.vm as any
    vm.jobs = [{
      id: 'shared-child', name: '共享质检', task_type: 'verify', params: {}, freq_type: null,
      freq_config: {}, trigger_mode: 'dependency', dependency_job_ids: parents.map(p => p.id),
      dependency_jobs: parents, dependency_job_id: 'parent-a', enabled: true,
      trading_day_only: false,
    }]
    vm.openEdit(vm.jobs[0])
    await flushPromises()
    expect(vm.form.dependency_job_ids).toEqual(['parent-a', 'parent-b'])
    expect(vm.dependencyOptions).toEqual(parents)
    vi.mocked(dataApi.listScheduleOptions).mockResolvedValueOnce({ list: [
      { id: 'parent-c', name: '其他采集', enabled: true },
      { id: 'shared-child', name: '自身', enabled: true },
    ] })
    await vm.loadDependencyOptions('其他')
    expect(vm.dependencyOptions.map((p: { id: string }) => p.id))
      .toEqual(['parent-a', 'parent-b', 'parent-c'])
    const select = wrapper.findAllComponents(AppSelect)
      .find(item => item.attributes('data-testid') === 'schedule-dependency-job')!
    expect(select.attributes('multiple')).toBeDefined()
    select.vm.$emit('update:modelValue', ['parent-b', 'parent-c'])
    await flushPromises()
    expect(vm.buildPayload()).toMatchObject({ dependency_job_ids: ['parent-b', 'parent-c'] })
    expect(wrapper.text()).toContain('每个上游满足结果条件后分别触发一次')
    vm.form.dependency_job_ids = []
    expect(vm.buildPayload()).toBeNull()
    vm.form.trigger_mode = 'time'
    vm.form.freq_type = 'daily'
    expect(vm.buildPayload().dependency_job_ids).toEqual([])
    wrapper.unmount()
  })

  it('调度兼容旧单上游，切换编辑对象后不接受旧候选响应', async () => {
    const wrapper = await mountView(ScheduleView)
    const vm = wrapper.vm as any
    let resolveOld!: (value: unknown) => void
    vi.mocked(dataApi.listScheduleOptions).mockReturnValueOnce(
      new Promise<any>((resolve) => { resolveOld = resolve }),
    )
    vm.jobs = [{
      id: 'old-child', name: '旧配置', task_type: 'verify', params: {}, freq_type: null,
      freq_config: {}, trigger_mode: 'dependency', dependency_job_id: 'legacy-parent',
      dependency_job_name: '旧上游', enabled: true, trading_day_only: false,
    }]
    vm.openEdit(vm.jobs[0])
    expect(vm.form.dependency_job_ids).toEqual(['legacy-parent'])
    vm.openCreate()
    resolveOld({ list: [{ id: 'stale-parent', name: '迟到候选', enabled: true }] })
    await flushPromises()
    expect(vm.form.dependency_job_ids).toEqual([])
    expect(vm.dependencyOptions).toEqual([])
    wrapper.unmount()
  })

  it('调度触发记录填满抽屉剩余空间并标明事件范围', async () => {
    const wrapper = await mountView(ScheduleView)
    await (wrapper.vm as any).openTriggerEvents({ id: 'schedule-a', name: '每日质检' })
    await flushPromises()
    const drawer = wrapper.findAllComponents(AppDetailDrawer)
      .find((item) => item.props('title') === '每日质检 · 触发记录')!
    expect(drawer.props('bodyLayout')).toBe('fill')
    expect(drawer.props('bodyScroll')).toBe(false)
    expect(drawer.props('subtitle')).toContain('手动、定时、依赖和自身重试')
    const table = drawer.getComponent('[data-testid="schedule-trigger-events-table"]')
    expect(table.attributes('embedded')).toBeUndefined()
    expect(table.attributes('aria-label')).toBe('调度触发记录表')
    wrapper.unmount()
  })

  it('调度触发记录统一呈现四种来源并区分触发与执行状态', async () => {
    vi.mocked(dataApi.listScheduleTriggerEvents).mockResolvedValueOnce({ events: [
      { id: 'manual', trigger_kind: 'manual', status: 'dispatched', task_id: 'manual-task', task_status: 'failed' },
      { id: 'scheduled', trigger_kind: 'scheduled', status: 'dispatched', task_id: 'scheduled-task', task_status: 'running' },
      { id: 'dependency', trigger_kind: 'dependency', status: 'waiting', source_task_id: 'upstream',
        source_job_name: 'A-每日-更新-基础资料', source_status: 'done' },
      { id: 'retry', trigger_kind: 'retry', retry_count: 2, status: 'exhausted', source_status: 'failed' },
    ] } as any)
    const wrapper = await mountView(ScheduleView, {}, {
      AppDataTable: false, ElTable: false, ElTableColumn: false,
    })
    await (wrapper.vm as any).openTriggerEvents({ id: 'schedule-a', name: '每日质检' })
    await flushPromises()
    const table = wrapper.get('[data-testid="schedule-trigger-events-table"]')
    for (const label of ['手动执行', '定时执行', '任务依赖', '重试 2', '触发状态', '执行状态', '执行任务']) {
      expect(table.text()).toContain(label)
    }
    const rows = table.findAll('tbody tr')
    // 任务名称消费共享 name 角色；结果和规则仍按状态列呈现。
    const headers = table.findAll('thead th')
    expect(headers[0].text()).toBe('上游任务')
    expect(headers[0].classes()).toContain('is-left')
    for (const header of [headers[1], headers[3]]) expect(header.classes()).toContain('is-center')
    expect(rows[2].findAll('td')[0].classes()).toContain('is-left')
    expect(rows[2].findAll('td')[0].text()).toBe('A-每日-更新-基础资料')
    expect(rows[0].findAll('td')[0].text()).toBe('—')
    expect(rows[0].text()).toContain('已触发')
    expect(rows[0].text()).toContain('失败')
    expect(rows[0].text()).not.toContain('任务依赖')
    expect(rows[1].text()).toContain(dataApi.STATUS_LABEL.running)
    expect(rows[2].text()).toContain('等待中')
    expect(rows[3].text()).toContain('已达上限')
    wrapper.unmount()
  })

  it('调度触发记录切换任务和关闭时忽略旧响应', async () => {
    let resolveOld!: (value: unknown) => void
    vi.mocked(dataApi.listScheduleTriggerEvents)
      .mockReturnValueOnce(new Promise<any>((resolve) => { resolveOld = resolve }))
      .mockResolvedValueOnce({ events: [{ id: 'new-event' }] } as any)
    const wrapper = await mountView(ScheduleView)
    const vm = wrapper.vm as any
    const oldRequest = vm.openTriggerEvents({ id: 'schedule-old', name: '旧任务' })
    await vm.openTriggerEvents({ id: 'schedule-new', name: '新任务' })
    resolveOld({ events: [{ id: 'old-event' }] })
    await oldRequest
    expect(vm.triggerEvents.map((event: { id: string }) => event.id)).toEqual(['new-event'])
    let rejectClosed!: (error: Error) => void
    vi.mocked(dataApi.listScheduleTriggerEvents)
      .mockReturnValueOnce(new Promise((_resolve, reject) => { rejectClosed = reject }))
    const closedRequest = vm.loadTriggerEvents()
    vm.eventDrawer = false
    await wrapper.vm.$nextTick()
    rejectClosed(new Error('closed request failed'))
    await closedRequest
    expect(vm.eventError).toBe('')
    expect(vm.eventLoading).toBe(false)
    wrapper.unmount()
  })

  it('数据全景按业务拆分行情参考，异常表、明细筛选与逐股体检各自保留上下文', async () => {
    const base = { database: 'duckdb', category: '行情参考', lifecycle: 'active', fresh: true, open_issues: 0 }
    ;(dataApi.getCatalog as ReturnType<typeof vi.fn>).mockResolvedValue({
      summary: { duckdb: { active_tables: 3 }, postgres: { active_tables: 1 } },
      tables: [
        { ...base, key: 'a', table: 'stock_basic' },
        { ...base, key: 'b', table: 'index_bar', fresh: false, open_issues: 7 },
        { ...base, key: 'c', table: 'stock_intraday_bar' },
        { ...base, key: 'd', table: 'task_log', category: '任务与调度', database: 'postgres' },
        { ...base, key: 'e', table: 'legacy', lifecycle: 'legacy_readonly', fresh: false },
      ],
    })
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockResolvedValue({
      latest_trade_date: null, codes: { active: 0, delisted: 0 }, bar_rows: 0,
      st_status: { ready: false, expected: 1, accurate: 1, refresh_state: { status: 'failed' } },
      quality: { score: 100, open: 7, by_severity: { mid: 7 }, by_layer: [
        { layer: 'L1', name_cn: '入库闸门', total: 1, pass_stocks: 1, pass_rate: 1, issues: 0 },
      ] },
      gaps: { stocks_with_gap: 0, gap_days_total: 0 }, last_scan_at: null,
    })
    const wrapper = await mountView(OverviewView, {}, { PageSegmented: false })
    const vm = wrapper.vm as any
    const pane = wrapper.get('[data-testid="overview-panorama"]')
    expect(pane.findAll('.domain-choice')).toHaveLength(6)
    expect(pane.get('[data-testid="overview-domain-market"]').text()).toContain('2 张表')
    expect(pane.findAll('.table-cell')).toHaveLength(4)
    expect(pane.findAll('.table-cell.flagged')).toHaveLength(1)
    expect(pane.get('[data-testid="overview-choice-basic"]').text()).toContain('指标异常')
    await pane.get('[data-testid="overview-choice-system"]').trigger('click')
    expect(pane.get('[data-testid="overview-domain-system"]').text()).toContain('任务与调度1张表')
    await pane.get('[data-testid="overview-attention-true"]').trigger('click')
    expect(pane.findAll('.domain-choice')).toHaveLength(2)
    expect(pane.get('[data-testid="overview-choice-market"]').attributes('aria-pressed')).toBe('true')
    await pane.get('[data-testid="overview-choice-basic"]').trigger('click')
    expect(pane.text()).toContain('刷新失败，尚未发布')
    await pane.get('[data-testid="overview-choice-market"]').trigger('click')
    const market = pane.get('[data-testid="overview-domain-market"]')
    expect(market.text()).toContain('1 张异常表')
    expect(market.get('.domain-alert').attributes('data-navigation')).toBe('local')
    await market.get('.domain-alert').trigger('click')
    expect(vm.displayedAssets.map((row: any) => row.key)).toEqual(['b'])
    const push = vi.spyOn(router, 'push').mockResolvedValue(undefined)
    const qualityCard = wrapper.get('[data-testid="overview-quality-card"]')
    expect(qualityCard.text()).toContain('未解决质检')
    expect(pane.text()).not.toContain('查看质量台账')
    await qualityCard.findAll('button').find(button => button.text().includes('查看质量台账'))!.trigger('click')
    expect(push).toHaveBeenCalledWith('/data/quality')
    vm.severityActions.find((action: { key: string }) => action.key === 'mid').onClick()
    expect(push).toHaveBeenLastCalledWith({ path: '/data/quality', query: { severity: 'mid' } })
    expect(wrapper.find('#pane-quality').exists()).toBe(false)
    vm.locateWorkspace('stocks')
    await flushPromises()
    expect(wrapper.get('#pane-stocks').text()).toContain('日线四层质量')
    const collapse = wrapper.get('[aria-label="收起日线四层质量"]')
    expect(collapse.classes()).not.toContain('el-button--small')
    expect(collapse.attributes('aria-expanded')).toBe('true')
    await collapse.trigger('click')
    expect(wrapper.get('[aria-label="展开日线四层质量"]').attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('.quality-layer-grid').exists()).toBe(false)
    expect(wrapper.find('[data-testid="overview-stock-table"]').exists()).toBe(true)
    await market.findAll('button').find(button => button.text().includes('查看资产'))!.trigger('click')
    expect(vm.activeWorkspaceTab).toBe('assets')
    expect(vm.displayedAssets.map((row: any) => row.key)).toEqual(['b', 'c'])
    const clear = wrapper.get('[data-testid="overview-clear-domain"]')
    expect(clear.attributes('data-button-kind')).toBeUndefined()
    await clear.trigger('click')
    expect(vm.displayedAssets).toHaveLength(4)
    expect(vm.attentionOnly).toBe(true)
    await pane.get('[data-testid="overview-attention-false"]').trigger('click')
    expect(pane.findAll('.domain-choice')).toHaveLength(6)
    vm.settings.defaultDomain = 'board'
    await wrapper.vm.$nextTick()
    expect(pane.get('[data-testid="overview-choice-market"]').attributes('aria-pressed')).toBe('true')
    vm.settings.visibleDomains = ['user']
    vm.settings.defaultAttentionOnly = true
    await wrapper.vm.$nextTick()
    expect(pane.findAll('.domain-choice')).toHaveLength(1)
    expect(pane.text()).toContain('用户业务数据')
    expect(vm.attentionOnly).toBe(false)
    vm.settings.visibleDomains = []
    await wrapper.vm.$nextTick()
    expect(pane.text()).toContain('页面设置')
    wrapper.unmount()
  })

  it('仅看异常时取整满分仍提示未达标，零样本不计为满分', async () => {
    const layer = { layer: 'L1', name_cn: '入库', total: 5224, pass_stocks: 5223, pass_rate: 5223 / 5224, issues: 1 }
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockResolvedValue({
      latest_trade_date: null, codes: { active: 5224, delisted: 0 }, bar_rows: 0,
      quality: { score: 100, open: 0, by_severity: {}, by_layer: [layer] },
      gaps: { stocks_with_gap: 0, gap_days_total: 0 }, last_scan_at: null,
    })
    const wrapper = await mountView(OverviewView)
    const vm = wrapper.vm as any
    vm.attentionOnly = true
    await wrapper.vm.$nextTick()
    const market = wrapper.get('[data-testid="overview-domain-market"]')
    expect(market.text()).toContain('有未达标股票')
    expect(market.get('.data-metric-value').classes()).toContain('warning')
    await market.get('button.data-metric-action').trigger('click')
    expect(vm.activeWorkspaceTab).toBe('stocks')
    vm.ov.quality.by_layer = [{ ...layer, total: 0, pass_stocks: 0, issues: 0 }]
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="overview-panorama"]').text()).toContain('未检出异常')
    vm.attentionOnly = false
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="overview-domain-market"]').text()).toContain('尚无可检查股票')
    wrapper.unmount()
  })

  it('目录刷新失败撤下旧计数，单一重试恢复，无权时没有重试或空态', async () => {
    const catalog = vi.mocked(dataApi.getCatalog) as ReturnType<typeof vi.fn>
    catalog.mockResolvedValue({
      tables: [{ key: 'a', category: '行情参考', table: 'index_bar', lifecycle: 'active' }],
      summary: { duckdb: { active_tables: 31 }, postgres: { active_tables: 6 } },
    })
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockResolvedValue({
      latest_trade_date: null, codes: { active: 3, delisted: 0 }, bar_rows: 41,
      quality: { score: 100, open: 0, by_severity: {}, by_layer: [] },
      gaps: { stocks_with_gap: 0, gap_days_total: 0 }, last_scan_at: null,
    })
    const wrapper = await mountView(OverviewView, {}, { PageSegmented: false })
    const vm = wrapper.vm as any
    const toolbar = wrapper.get('[data-testid="overview-assets-toolbar"]')
    const retries = () => wrapper.findAll('button').filter(b => b.text() === '重试')
    expect(toolbar.text()).toContain('全部 37')
    catalog.mockRejectedValueOnce({ response: { status: 503 } })
    await vm.loadCatalog()
    await flushPromises()
    expect(toolbar.text()).not.toContain('全部 37')
    expect(toolbar.text()).not.toContain('当前显示')
    expect(wrapper.text()).toContain('数据资产目录刷新失败')
    expect(retries()).toHaveLength(1)
    await retries()[0].trigger('click')
    await flushPromises()
    expect(toolbar.text()).toContain('全部 37')
    vm.attentionOnly = true
    catalog.mockRejectedValueOnce({ response: { status: 403 } })
    await vm.loadCatalog()
    await flushPromises()
    expect(wrapper.text()).toContain('无权限查看数据资产目录')
    expect(wrapper.text()).toContain('请联系系统管理员调整权限')
    expect(retries()).toHaveLength(0)
    expect(wrapper.get('[data-testid="overview-panorama"]').find('.app-state-block--empty').exists()).toBe(false)
    expect(wrapper.get('[data-testid="overview-summary"]').text()).toContain('日线总行数')
    wrapper.unmount()
  })

  it('概览的共享请求失败只提供一次恢复入口，质量与板块不重复报错', async () => {
    vi.mocked(dataApi.getOverview).mockRejectedValueOnce(new Error('failed'))
    const wrapper = await mountView(OverviewView)
    const vm = wrapper.vm as any
    for (const tab of ['board', 'stocks']) {
      vm.locateWorkspace(tab)
      await flushPromises()
      expect(wrapper.findAll('button').filter(b => b.text() === '重试')).toHaveLength(1)
      expect(wrapper.get('#pane-' + tab).text()).toContain('不可用')
    }
    vi.mocked(dataApi.getOverview).mockRejectedValueOnce({ response: { status: 403 } })
    await vm.loadOverview()
    await flushPromises()
    expect(wrapper.text()).toContain('无权限查看数据概览')
    expect(wrapper.text()).not.toContain('重试')
    wrapper.unmount()
  })

  it('旧表重置响应不能覆盖后续全景下钻或检索', async () => {
    const wrapper = await mountView(OverviewView)
    const vm = wrapper.vm as any
    for (const action of ['domain', 'search']) {
      await vm.toggleLegacyAssets(true)
      let resolve!: (value: unknown) => void
      ;(dataApi.getCatalog as ReturnType<typeof vi.fn>).mockReturnValueOnce(new Promise(r => { resolve = r }))
      const pending = vm.resetAssetFilters()
      if (action === 'domain') vm.showAssets('user')
      else vm.assetKeyword = '任务'
      resolve({ summary: {}, tables: [] })
      await pending
      expect(vm.assetDomain).toBe('user')
      expect(vm.showLegacyAssets).toBe(action === 'search')
      expect(vm.assetKeyword).toBe(action === 'search' ? '任务' : '')
      expect(vm.catalogLoading).toBe(false)
    }
    await vm.resetAssetFilters()
    expect(vm.hasAssetFilters).toBe(false)
    wrapper.unmount()
  })

  it('数据概览加载失败显示错误态', async () => {
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('overview failed'))
    const wrapper = await mountView(OverviewView)
    expect(wrapper.text()).toContain('数据概览加载失败')
    expect(wrapper.text()).not.toContain('overview failed')
  })

  it('数据概览加载期间不把尚未返回的板块数据展示为未采集', async () => {
    let resolveOverview!: (value: unknown) => void
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockReturnValue(new Promise((resolve) => { resolveOverview = resolve }))
    const wrapper = await mountView(OverviewView)
    expect(wrapper.text()).toContain('正在加载数据概览')
    expect(wrapper.find('[data-testid="overview-workspace"]').exists()).toBe(true)
    const boardTab = wrapper.findAll('[role="tab"]')
      .find((tab) => tab.text().includes('板块数据'))!
    await boardTab.trigger('click')
    expect(wrapper.text()).toContain('正在加载板块数据')
    expect(wrapper.text()).not.toContain('暂无板块数据')
    expect(wrapper.text()).not.toContain('去采集板块')
    resolveOverview({
      latest_trade_date: null, codes: { active: 0, delisted: 0 }, bar_rows: 0,
      quality: { score: 0, open: 0, by_severity: {}, by_layer: [] },
      gaps: { stocks_with_gap: 0, gap_days_total: 0 }, last_scan_at: null,
    })
    await flushPromises()
    expect(wrapper.text()).not.toContain('正在加载板块数据')
    wrapper.unmount()
  })

  it('概览和逐股质量不等待较慢的目录接口', async () => {
    let resolveCatalog!: (value: unknown) => void
    ;(dataApi.getCatalog as ReturnType<typeof vi.fn>).mockReturnValue(new Promise((resolve) => { resolveCatalog = resolve }))
    const wrapper = await mountView(OverviewView)
    expect(dataApi.getStockQuality).toHaveBeenCalled()
    expect(wrapper.find('[data-testid="overview-kpi-grid"]').exists()).toBe(true)
    expect((wrapper.vm as any).loading).toBe(false)
    expect((wrapper.vm as any).catalogLoading).toBe(true)
    resolveCatalog({ tables: [], summary: {} })
    await flushPromises()
    expect((wrapper.vm as any).refreshing).toBe(false)
    wrapper.unmount()
  })

  it('概览目录失败不隐藏已加载的指标，支持局部重试', async () => {
    ;(dataApi.getCatalog as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('catalog failed'))
    const wrapper = await mountView(OverviewView)
    expect(wrapper.find('[data-testid="overview-kpi-grid"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('数据资产目录加载失败')
    expect(wrapper.text()).not.toContain('数据概览加载失败')
    const overviewCalls = vi.mocked(dataApi.getOverview).mock.calls.length
    await (wrapper.vm as any).loadCatalog()
    await flushPromises()
    expect((wrapper.vm as any).catalogError).toBeUndefined()
    expect(dataApi.getOverview).toHaveBeenCalledTimes(overviewCalls)
    wrapper.unmount()
  })

  it('逐股质量忽略先发后到的过期响应', async () => {
    let resolveOld!: (value: unknown) => void
    ;(dataApi.getStockQuality as ReturnType<typeof vi.fn>)
      .mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve }))
      .mockResolvedValueOnce({ latest_trade_date: '2026-10-22', total: 0, list: [] })
    const wrapper = await mountView(OverviewView)
    await (wrapper.vm as any).loadSq()
    resolveOld({ latest_trade_date: '2026-10-21', total: 0, list: [] })
    await flushPromises()
    expect((wrapper.vm as any).sq.latest_trade_date).toBe('2026-10-22')
    expect((wrapper.vm as any).sqLoading).toBe(false)
    wrapper.unmount()
  })

  it('概览规划维度失败仅阻断规划表并支持局部重试', async () => {
    ;(dataApi.getDimensions as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('dimensions failed'))
    const wrapper = await mountView(OverviewView)
    const vm = wrapper.vm as any
    vm.assetMode = 'planned'
    await flushPromises()
    expect(wrapper.text()).toContain('规划维度加载失败')
    expect(wrapper.find('[data-testid="overview-kpi-grid"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('数据概览加载失败')
    const overviewCalls = vi.mocked(dataApi.getOverview).mock.calls.length
    await vm.loadDimensions()
    await flushPromises()
    expect(vm.dimensionsError).toBeUndefined()
    expect(dataApi.getOverview).toHaveBeenCalledTimes(overviewCalls)
    wrapper.unmount()
  })

  it.each([false, true])('分时概览区分统计详情和具名操作（监控=%s）', async (monitored) => {
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockResolvedValue({
      latest_trade_date: '2026-10-19', codes: { active: 2, delisted: 0 }, bar_rows: 4,
      quality: { score: 100, open: 0, by_severity: {}, by_layer: [] },
      gaps: { stocks_with_gap: 0, gap_days_total: 0 }, last_scan_at: null,
      intraday: {
        bar_rows: monitored ? 720 : 0, stocks: monitored ? 2 : 0,
        monitoring_start: monitored ? '2026-10-16' : null,
        target_end: monitored ? '2026-10-19' : null, archive_end: monitored ? '2026-10-19' : null,
        complete_days: monitored ? 3 : 0, partial_days: 0, missing_days: monitored ? 1 : 0,
        latest_complete_stocks: monitored ? 1 : 0, latest_expected_stocks: monitored ? 2 : 0,
      },
    })
    const wrapper = await mountView(OverviewView)
    const card = wrapper.get('[data-testid="overview-intraday-card"]')
    if (monitored) {
      expect(card.text()).toContain('720')
      expect(card.get('.data-metric-summary').text()).not.toContain('股票交易日')
      expect(card.text()).toContain('目标日完整 50.00%')
      expect(wrapper.text()).not.toContain('分时监控自')
    } else {
      expect(card.text()).toContain('0行')
      expect(card.text()).toContain('尚未开始监控')
    }
    const push = vi.spyOn(router, 'push')
    await card.get('[aria-label="分时归档统计详情"][tabindex="0"]').trigger('click')
    await card.trigger('click')
    expect(push).not.toHaveBeenCalled()
    await card.get('.data-metric-action').trigger('click')
    if (monitored) {
      expect(push).not.toHaveBeenCalled()
      expect((wrapper.vm as any).activeWorkspaceTab).toBe('stocks')
    } else {
      expect(push).toHaveBeenLastCalledWith({ path: '/data/ingest', query: { task_type: 'intraday_ingest' } })
    }
    wrapper.unmount()
  })

  it('概览台账下钻携带股票和类型，已达标状态不跳转', async () => {
    const wrapper = await mountView(OverviewView)
    const push = vi.spyOn(router, 'push')
    ;(wrapper.vm as any).goLayer('L4', { code: '000001.SZ', layers: { L4: { ok: true } } })
    expect(push).not.toHaveBeenCalled()
    ;(wrapper.vm as any).goLayer('L3', { code: '000001.SZ', layers: { L3: { ok: false, breakdown: [{ issue_type: 'price_volume_mismatch', count: 1 }] } } })
    expect(push).toHaveBeenLastCalledWith({ path: '/data/quality', query: { code: '000001.SZ', issue_type: 'price_volume_mismatch' } })
    ;(wrapper.vm as any).gotoStockIntraday('000001.SZ')
    expect(push).toHaveBeenLastCalledWith({ path: '/data/quality', query: { code: '000001.SZ', issue_type: 'intraday_gap,intraday_partial,intraday_invalid' } })
    wrapper.unmount()
  })

  it('概览分时指标遵循已有显示设置，不覆盖用户选择', async () => {
    layoutMockState.visibleItems = ['barRows']
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockResolvedValue({
      latest_trade_date: '2026-10-19', codes: { active: 2, delisted: 0 }, bar_rows: 4,
      quality: { score: 100, open: 0, by_severity: {}, by_layer: [] },
      gaps: { stocks_with_gap: 0, gap_days_total: 0 }, last_scan_at: null,
      intraday: { bar_rows: 720, stocks: 2 },
    })
    const wrapper = await mountView(OverviewView)
    expect(wrapper.find('[data-testid="overview-intraday-card"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('日线总行数')
    expect(layoutMockState.visibleItems).toEqual(['barRows'])
    wrapper.unmount()
  })

  it('概览具名入口固定去向，部分覆盖不取整伪装为百分之百', async () => {
    const wrapper = await mountView(OverviewView)
    const vm = wrapper.vm as any
    const push = vi.spyOn(router, 'push')
    expect(vm.coveragePct(480, 481)).toBeCloseTo(480 / 481 * 100, 10)
    expect(vm.coveragePct(999999, 1000000)).toBe(99.99)
    expect(vm.coveragePct(1000000, 1000000)).toBe(100)
    vm.metricAction('gaps')
    expect(push).toHaveBeenLastCalledWith({ path: '/data/quality', query: { issue_type: 'history_data_gap,stale' } })
    vm.metricAction('st-refresh')
    expect(push).toHaveBeenLastCalledWith({ path: '/data/ingest', query: { task_type: 'stock_ingest', recipe: 'st_status_refresh' } })
    vm.metricAction('board')
    expect(vm.activeWorkspaceTab).toBe('board')
    wrapper.unmount()
  })

  it('数据概览的逐股质量失败只落在局部错误态', async () => {
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockResolvedValue({
      latest_trade_date: '2026-07-16',
      codes: { active: 1, delisted: 0 },
      bar_rows: 1,
      quality: { score: 100, open: 0, by_severity: {}, by_layer: [] },
      gaps: { stocks_with_gap: 0, gap_days_total: 0 },
      last_scan_at: null,
    })
    ;(dataApi.getStockQuality as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('stock quality failed'))
    const wrapper = await mountView(OverviewView)
    const stockTab = wrapper.findAll('[role="tab"]')
      .find((tab) => tab.text().includes('逐股分层体检'))
    expect(stockTab).toBeTruthy()
    await stockTab!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('逐股质量加载失败')
    expect(wrapper.text()).not.toContain('stock quality failed')
    expect(wrapper.text()).not.toContain('数据概览加载失败')
  })

  it('数据概览按实际 L2 字段契约原因区分缺失与数值异常', async () => {
    const wrapper = await mountView(OverviewView)
    const layerCell = (wrapper.vm as any).layerCell as (
      layer: string,
      value: Record<string, unknown>,
    ) => { text: string; tip: string }

    const invalid = layerCell('L2', {
      ok: false,
      mv_invalid_days: 2,
      mv_invalid_lo: '2024-01-03',
      mv_invalid_hi: '2024-01-04',
      mv_invalid_detail: '总市值非正 1 天；总市值低于流通市值（超万分之一容差）1 天',
    })
    expect(invalid.text).toBe('异常')
    expect(invalid.tip).toContain('市值数值异常')
    expect(invalid.tip).toContain('总市值低于流通市值（超万分之一容差）1 天')
    expect(invalid.tip).not.toContain('市值字段缺失')

    const missing = layerCell('L2', { ok: false, mv_detail: '近端缺流通市值' })
    expect(missing.text).toBe('缺')
    expect(missing.tip).toContain('近端缺流通市值')
  })

  it('数据概览 L1/L3 只展示该股票实际命中的问题类型', async () => {
    const wrapper = await mountView(OverviewView)
    const layerCell = (wrapper.vm as any).layerCell as (
      layer: string,
      value: Record<string, unknown>,
    ) => { text: string; tip: string }

    const l1 = layerCell('L1', {
      ok: false,
      issues: 2,
      breakdown: [{ issue_type: 'null_close', count: 2 }],
    })
    expect(l1.tip).toContain('行情·收盘价为空(丢弃) 2 项')
    expect(l1.tip).not.toContain('开高低修补')

    const l3 = layerCell('L3', {
      ok: false,
      issues: 1,
      breakdown: [{ issue_type: 'price_volume_mismatch', count: 1 }],
    })
    expect(l3.tip).toContain('行情·价量口径错配 1 项')
    expect(l3.tip).not.toContain('复权因子')

    const passed = layerCell('L4', { ok: true })
    expect(passed.tip).toContain('当前未发现问题')
    expect(passed.tip).toContain('覆盖契约')
  })

  it('数据资产按双库和规划场景切换列集合且互不串用', async () => {
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockResolvedValue({
      latest_trade_date: '2026-09-08', codes: { active: 1, delisted: 0 }, bar_rows: 1,
      quality: { score: 100, open: 0, by_severity: {}, by_layer: [] },
      gaps: { stocks_with_gap: 0, gap_days_total: 0 }, last_scan_at: null,
    })
    ;(dataApi.getCatalog as ReturnType<typeof vi.fn>).mockResolvedValue({
      summary: {
        duckdb: { active_tables: 28, legacy_tables: 28, unregistered_tables: 0, database_size_bytes: 1 },
        postgres: { active_tables: 60, legacy_tables: 0, unregistered_tables: 0, database_size_bytes: 2 },
      },
      tables: [
        {
          key: 'duckdb:main:daily_bar', database: 'duckdb', schema: 'main', table: 'daily_bar',
          name_cn: '日线行情', category: '行情参考', purpose: '行情', lifecycle: 'active',
          source_of_truth: 'duckdb', metadata_complete: true, ownership_scope: 'market_global',
          data_source: 'AKShare', row_count: 10, rows: 10, row_count_mode: 'estimated',
          storage_bytes: null, latest_time: '2026-09-08', fresh: true, open_issues: 0,
          fields: [], relations: [], measured_at: null,
        },
        {
          key: 'postgres:public:audit_log', database: 'postgres', schema: 'public', table: 'audit_log',
          name_cn: '审计日志', category: '审计与协调', purpose: '审计', lifecycle: 'active',
          source_of_truth: 'postgres', metadata_complete: true, ownership_scope: 'platform_global',
          data_source: '业务服务', row_count: 20, rows: 20, row_count_mode: 'estimated',
          storage_bytes: 2048, latest_time: null, fresh: null, open_issues: 0,
          fields: [], relations: [], measured_at: null,
        },
      ],
    })
    ;(dataApi.getDimensions as ReturnType<typeof vi.fn>).mockResolvedValue({
      dimensions: [
        { dimension: 'shareholders', name_cn: '股东数据', status: 'planned', source: '公开接口', tables: [], descr: '股东人数' },
        { dimension: 'chip_peak', name_cn: '筹码分布', status: 'planned', source: '公开接口', tables: [], descr: '筹码峰' },
      ],
    })

    const wrapper = await mountView(OverviewView)
    const toolbarHtml = wrapper.get('[data-testid="overview-assets-toolbar"]').html()
    const toolbarControlOrder = [
      'overview-asset-mode',
      'overview-asset-category',
      'overview-asset-search',
      'overview-asset-reset-filters',
    ].map((testId) => toolbarHtml.indexOf(testId))
    expect(toolbarControlOrder.every((position) => position >= 0)).toBe(true)
    expect(toolbarControlOrder).toEqual([...toolbarControlOrder].sort((a, b) => a - b))
    // 旧表属于高级条件，不再按历史的平铺工具条顺序断言。
    const legacyField = wrapper.get('[data-search-field="legacy"]')
    expect(legacyField.isVisible()).toBe(false)
    await wrapper.get('[data-search-toggle]').trigger('click')
    expect(legacyField.isVisible()).toBe(true)
    await wrapper.get('[data-search-toggle]').trigger('click')
    expect(wrapper.get('[data-testid="overview-asset-reset-filters"]').attributes('disabled'))
      .toBeDefined()

    const labels = () => wrapper.findAllComponents({ name: 'AppTableColumn' })
      .map((column) => column.props('label')).filter(Boolean)
    expect(labels()).toContain('数据库')
    expect(labels()).toEqual(expect.arrayContaining(['最新业务日', '质量问题', '鲜活度']))
    expect(labels()).not.toContain('归属范围')

    ;(wrapper.vm as any).assetMode = 'duckdb'
    await wrapper.vm.$nextTick()
    expect(labels()).toContain('最新业务日')
    expect(labels()).toContain('质量问题')
    expect(labels()).not.toContain('表及索引空间')

    ;(wrapper.vm as any).assetMode = 'postgres'
    await wrapper.vm.$nextTick()
    expect(labels()).toContain('归属范围')
    expect(labels()).toContain('表及索引空间')
    expect(labels()).not.toContain('鲜活度')

    expect((wrapper.vm as any).formatQualityIssues({ open_issues: null })).toBe('—')
    expect((wrapper.vm as any).formatQualityIssues({ open_issues: 0 })).toBe('0')
    expect((wrapper.vm as any).fieldMetadataSource({
      name_source: 'glossary', description_source: 'generated',
    })).toBe('中文名：公共词典；说明：命名规则生成')

    ;(wrapper.vm as any).assetMode = 'planned'
    await wrapper.vm.$nextTick()
    expect((wrapper.vm as any).displayedAssets.map((item: any) => item.name_cn))
      .toEqual(['股东数据', '筹码分布'])
    expect(labels()).not.toContain('物理表')

    await wrapper.get('[data-testid="overview-asset-reset-filters"]').trigger('click')
    await wrapper.vm.$nextTick()
    expect((wrapper.vm as any).assetMode).toBe('all')
    expect((wrapper.vm as any).assetCategory).toBe('')
    expect((wrapper.vm as any).assetKeyword).toBe('')
    expect((wrapper.vm as any).showLegacyAssets).toBe(false)
  })

  it('数据资产旧表默认隐藏，开启后允许同名双库表并存并支持筛选', async () => {
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockResolvedValue({
      latest_trade_date: null, codes: { active: 0, delisted: 0 }, bar_rows: 0,
      quality: { score: 100, open: 0, by_severity: {}, by_layer: [] },
      gaps: { stocks_with_gap: 0, gap_days_total: 0 }, last_scan_at: null,
    })
    const current = {
      key: 'postgres:public:task_log', database: 'postgres', schema: 'public', table: 'task_log',
      name_cn: '任务日志', category: '任务与调度', purpose: '运行日志', lifecycle: 'active',
      source_of_truth: 'postgres', metadata_complete: true, ownership_scope: 'runtime_global',
      data_source: '业务服务', row_count: 9, rows: 9, row_count_mode: 'estimated',
      storage_bytes: 1024, latest_time: null, fresh: null, open_issues: 0,
      fields: [], relations: [], measured_at: null,
    }
    const legacy = {
      ...current, key: 'duckdb:main:task_log', database: 'duckdb', schema: 'main',
      lifecycle: 'legacy_readonly', source_of_truth: 'postgres', storage_bytes: null,
    }
    ;(dataApi.getCatalog as ReturnType<typeof vi.fn>).mockImplementation(
      ({ include_legacy }: { include_legacy?: boolean } = {}) => Promise.resolve({
        summary: {
          duckdb: { active_tables: 28, legacy_tables: 28, unregistered_tables: 0, database_size_bytes: 1 },
          postgres: { active_tables: 60, legacy_tables: 0, unregistered_tables: 0, database_size_bytes: 2 },
        },
        tables: include_legacy ? [current, legacy] : [current],
      }),
    )

    const wrapper = await mountView(OverviewView)
    expect((wrapper.vm as any).displayedAssets).toHaveLength(1)
    expect((wrapper.vm as any).displayedAssets[0].lifecycle).toBe('active')
    await (wrapper.vm as any).toggleLegacyAssets(true)
    await flushPromises()
    expect(dataApi.getCatalog).toHaveBeenLastCalledWith({ database: 'all', include_legacy: true })
    expect((wrapper.vm as any).displayedAssets.map((item: any) => item.key)).toEqual([
      'postgres:public:task_log', 'duckdb:main:task_log',
    ])

    ;(wrapper.vm as any).assetKeyword = '不存在'
    await wrapper.vm.$nextTick()
    expect((wrapper.vm as any).displayedAssets).toHaveLength(0)
    ;(wrapper.vm as any).assetKeyword = ''
    ;(wrapper.vm as any).assetCategory = '任务与调度'
    await wrapper.vm.$nextTick()
    expect((wrapper.vm as any).displayedAssets).toHaveLength(2)
  })

  it('单表精确统计只刷新当前行，失败时保留原估算值', async () => {
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockResolvedValue({
      latest_trade_date: null, codes: { active: 0, delisted: 0 }, bar_rows: 0,
      quality: { score: 100, open: 0, by_severity: {}, by_layer: [] },
      gaps: { stocks_with_gap: 0, gap_days_total: 0 }, last_scan_at: null,
    })
    const estimated = {
      key: 'duckdb:main:daily_bar', database: 'duckdb', schema: 'main', table: 'daily_bar',
      name_cn: '日线行情', category: '行情参考', purpose: '行情', lifecycle: 'active',
      source_of_truth: 'duckdb', metadata_complete: true, ownership_scope: 'market_global',
      data_source: 'AKShare', row_count: 10, rows: 10, row_count_mode: 'estimated',
      storage_bytes: null, latest_time: null, fresh: false, open_issues: 0,
      fields: [], relations: [], measured_at: null,
    }
    ;(dataApi.getCatalog as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ summary: {}, tables: [estimated] })
      .mockResolvedValueOnce({
        summary: {}, tables: [{ ...estimated, row_count: 12, rows: 12, row_count_mode: 'exact', measured_at: '2026-09-09T01:02:03Z' }],
      })
      .mockRejectedValueOnce(new Error('count failed'))

    const wrapper = await mountView(OverviewView)
    expect((wrapper.vm as any).formatRowCount((wrapper.vm as any).tables[0])).toBe('约 10')
    await (wrapper.vm as any).loadExactCount(estimated)
    await flushPromises()
    expect((wrapper.vm as any).formatRowCount((wrapper.vm as any).tables[0])).toBe('12')
    await (wrapper.vm as any).loadExactCount({ ...estimated, row_count: 12, row_count_mode: 'exact' })
    await flushPromises()
    expect((wrapper.vm as any).tables[0].row_count).toBe(12)
    expect((wrapper.vm as any).exactErrors[estimated.key]).toBe('精确统计失败')
  })

  it.each([1, 99])('板块日期追平但覆盖率不足时不显示整体同步：%s/100', async (barReady) => {
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockResolvedValue({
      latest_trade_date: '2026-08-26',
      codes: { active: 1, delisted: 0 },
      bar_rows: 1,
      board: {
        board_dict: 100, board_member: 1, board_bar: 1, board_fund_flow: 1,
        concept_count: 60, industry_count: 40,
        member_target: 100, member_ready: 100,
        bar_target: 100, bar_ready: barReady,
        fund_target: 100, fund_ready: 100,
        latest_bar_date: '2026-08-26', latest_fund_date: '2026-08-26',
        open_issues: 0, issues_by_type: {}, last_update: null,
      },
      quality: { score: 100, open: 0, by_severity: {}, by_layer: [] },
      gaps: { stocks_with_gap: 0, gap_days_total: 0 },
      last_scan_at: null,
    })

    const wrapper = await mountView(OverviewView)
    const boardTab = wrapper.findAll('[role="tab"]')
      .find((tab) => tab.text().includes('板块数据'))
    expect(boardTab).toBeTruthy()
    await boardTab!.trigger('click')
    await wrapper.vm.$nextTick()

    const rows = (wrapper.vm as any).boardCoverageRows
    expect(rows[1]).toMatchObject({ key: 'bar', latest: '2026-08-26', state: '未齐', stale: true })
    expect(rows[2]).toMatchObject({ key: 'fund', state: '同步', stale: false })
    expect(wrapper.find('[data-testid="overview-board-coverage"]').exists()).toBe(true)
    wrapper.unmount()
  })

  // 多次真实页面装配在 V8 采集下实测约 6.5 秒，使用 15 秒有界集成预算。
  it.each([
    { ignored: 481, barIgnored: 1, label: '缺失已人工确认', confirmed: true },
    { ignored: 480, barIgnored: 1, label: '待补采', confirmed: false },
    { ignored: 481, barIgnored: 0, label: '待补采', confirmed: true },
    { ignored: 0, barIgnored: 0, label: '待补采', confirmed: false },
  ])('板块人工确认单列显示且保留实际覆盖：$ignored / $barIgnored', async ({
    ignored, barIgnored, label, confirmed,
  }) => {
    const board = {
      board_dict: 481, board_member: 1, board_bar: 1, board_fund_flow: 1,
      concept_count: 391, industry_count: 90,
      member_target: 481, member_ready: 481,
      bar_target: 481, bar_ready: 480,
      fund_target: 481, fund_ready: 0,
      latest_bar_date: '2026-10-20', latest_fund_date: '2026-10-16',
      open_issues: 0, issues_by_type: {}, last_update: null,
      coverage_handling: {
        member: { ignored: 0, pending: 0 },
        bar: { ignored: barIgnored, pending: 1 - barIgnored },
        fund: { ignored, pending: 481 - ignored },
      },
    }
    const overview = {
      latest_trade_date: '2026-10-20', board,
      codes: { active: 1, delisted: 0 }, bar_rows: 1,
      quality: { score: 100, open: 0, by_severity: {}, by_layer: [] },
      gaps: { stocks_with_gap: 0, gap_days_total: 0 }, last_scan_at: null,
    }
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockResolvedValue(overview)
    const wrapper = await mountView(OverviewView)
    const boardTab = wrapper.findAll('[role="tab"]').find((tab) => tab.text().includes('板块数据'))!
    await boardTab.trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.board-coverage-tag').text()).toBe(label)
    const fund = (wrapper.vm as any).boardCoverageRows.find((row: any) => row.key === 'fund')
    expect(fund).toMatchObject({
      ready: 0, target: 481, pct: 0, ignored, pending: 481 - ignored,
      latest: '2026-10-16', stale: !confirmed, state: confirmed ? '缺失已人工确认' : '滞后',
    })
    expect(wrapper.get('#pane-board').text()).toContain('暂无待处理的板块问题')
    await wrapper.get('[data-testid="overview-choice-board"]').trigger('click')
    const summary = wrapper.get('[data-testid="overview-domain-board"]')
    expect(summary.text()).toContain('0.00%')
    if (confirmed) expect(summary.text()).toContain('缺失已确认 481')
    else expect(summary.text()).toContain(`待补采 ${481 - ignored}`)
    expect(fund.state).not.toBe('同步')

    // 恢复监控或忽略失效后，刷新必须立即恢复补采提示。
    ;(dataApi.getOverview as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...overview,
      board: { ...board, coverage_handling: {
        ...board.coverage_handling, fund: { ignored: 0, pending: 481 },
      } },
    })
    await (wrapper.vm as any).load()
    await flushPromises()
    expect(wrapper.find('.board-coverage-tag').text()).toBe('待补采')
    const refreshed = (wrapper.vm as any).boardCoverageRows.find((row: any) => row.key === 'fund')
    expect(refreshed).toMatchObject({ state: '滞后', ignored: 0, pending: 481 })
    wrapper.unmount()
  }, 15_000)

  it('缓存的质量台账每次下钻按新条件回到第一页，清除旧股票、等级和问题类型', async () => {
    const request = dataApi.getDataQuality as ReturnType<typeof vi.fn>
    request.mockResolvedValue({ list: [], total: 0, summary: [] })
    const wrapper = await mountView(QualityView)
    const vm = wrapper.vm as any
    await router.push('/data/quality?severity=mid')
    await flushPromises()
    expect(vm.filters.severity).toEqual(['mid'])
    vm.hydrated = false
    await wrapper.vm.$nextTick()
    vm.settings.defaultSeverity = 'high'
    vm.hydrated = true
    await flushPromises()
    expect(vm.filters.severity).toEqual(['mid'])
    await router.push('/')
    vm.page = 3
    vm.filters.code = '600000.SH'
    await router.push('/data/quality?severity=high')
    await flushPromises()
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({
      severity: 'high', status: 'open', code: undefined, issue_type: undefined, page: 1,
    }))
    await router.push('/data/quality?issue_type=board_index_gap')
    await flushPromises()
    expect(vm.filters.issue_type).toEqual(['board_index_gap'])
    expect(vm.filters.severity).toEqual([])
    wrapper.unmount()
  })

  it('未知质量诊断保留原始详情入口，查看不触发修复或改写原始记录', async () => {
    const row = { id: 88, code: '000004.SZ', name: '测试', issue_type: 'new_internal_type',
      status: 'resolved', detail: '{"unexpected_count":3}', severity: 'mid' }
    ;(dataApi.getDataQuality as ReturnType<typeof vi.fn>).mockResolvedValue({
      list: [row], total: 1, summary: [],
    })
    const wrapper = await mountView(QualityView)
    const actions = (wrapper.vm as any).qualityRowActions(row)
    const diagnostic = actions.find((action: any) => action.key === 'diagnostic')
    expect(diagnostic.permission).toBe('data-quality:view')
    await diagnostic.onClick()
    await flushPromises()
    expect(document.body.textContent).toContain('诊断详情')
    expect(document.body.textContent).toContain('诊断格式暂不支持')
    expect(document.body.textContent).not.toContain('unexpected_count')
    const technical = document.querySelector<HTMLButtonElement>('button[aria-label="展开技术详情"]')!
    technical.click()
    await flushPromises()
    expect(document.body.textContent).toContain('unexpected_count:3')
    expect(document.body.textContent).toContain('问题类型编码new_internal_type')
    expect(dataApi.fixQualityIssue).not.toHaveBeenCalled()
    expect(row.detail).toBe('{"unexpected_count":3}')
    wrapper.unmount()
  })

  it.each([
    { status: 'available', can_repair: true, label: '补采复检', recheck: false },
    { status: 'deferred', can_repair: false, label: '重新核验', recheck: true },
  ])('分时台账在同一修复入口显示 $label 并透传复查策略', async (availability) => {
    const row = { id: 89, code: '603758.SH', issue_type: 'intraday_partial', status: 'open',
      detail: '{}', severity: 'mid', intraday: { ...availability, reason: '来源暂待更新' } }
    ;(dataApi.getDataQuality as ReturnType<typeof vi.fn>).mockResolvedValue({
      list: [row], total: 1, summary: [],
    })
    ;(dataApi.fixQualityIssue as ReturnType<typeof vi.fn>).mockResolvedValue({ task_id: 'fix-intraday' })
    ;(dataApi.getTask as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'fix-intraday', task_type: 'fix', status: 'failed', message: '复检未通过',
      params: { issue_type: 'intraday_partial' },
      result: { ok: false, total: 1, scope_completed: 0, failed: 0, deferred: 1 },
    })
    const wrapper = await mountView(QualityView)
    const actions = (wrapper.vm as any).qualityRowActions(row)
    const recovery = actions.filter((action: any) => action.key === 'recover')
    expect(recovery).toHaveLength(1)
    expect(recovery[0].label).toBe(availability.label)
    const existingMessages = new Set(document.querySelectorAll('.el-message'))
    await recovery[0].onClick()
    expect(dataApi.fixQualityIssue).toHaveBeenCalledWith(89, availability.recheck)
    const messages = [...document.querySelectorAll('.el-message')].filter(node => !existingMessages.has(node))
    expect(messages).toHaveLength(2)
    expect(messages[0].classList.contains('el-message--info')).toBe(true)
    expect(messages[0].textContent).toContain(`正在${availability.label}`)
    expect(messages[1].classList.contains('el-message--warning')).toBe(true)
    expect(messages[1].textContent).toContain('等待源更新或复查 1 条')
    ElMessage.closeAll()
    wrapper.unmount()
  })

  it('退市资料只接纳最后选择的股票，列表更新后旧弹窗不能提交', async () => {
    const list = [1, 2].map(id => ({ id, code: String(id), status: 'open', issue_type: 'data_gap' }))
    vi.mocked(dataApi.getDataQuality).mockResolvedValue({ list, total: 2, summary: [] } as any)
    const wrapper = await mountView(QualityView)
    const vm = wrapper.vm as any
    let resolve!: (value: unknown) => void
    vi.mocked(dataApi.getDelistingInfo).mockReturnValueOnce(new Promise<any>(r => { resolve = r }))
      .mockResolvedValueOnce({ code: '2', delist_date: '2025-02-01' } as any)
    const first = vm.openDelist(vm.data.list[0])
    await vm.openDelist(vm.data.list[1])
    resolve({ code: '1', delist_date: '2025-01-01' })
    await first
    expect(vm.delistDate).toBe('2025-02-01')
    vm.delistReason = '核验'
    expect(vm.canConfirmDelist).toBe(true)
    vm.data = { list: [] }
    await vm.confirmDelist()
    expect(dataApi.markDelisted).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('立即质检与单条及批量修复双向互斥', async () => {
    vi.mocked(dataApi.getDataQuality).mockResolvedValue({
      list: [{ id: 1, code: '1', status: 'open', issue_type: 'data_gap' }], batch_open_count: 1, total: 1, summary: [],
    } as any)
    const wrapper = await mountView(QualityView)
    const vm = wrapper.vm as any
    vm.filters.code = '1'
    await vm.load()
    expect(vm.canBatch).toBe(true)
    vm.verifyRunning = true
    expect(vm.canBatch).toBe(false)
    await vm.fixOne(vm.data.list[0])
    expect(dataApi.fixQualityIssue).not.toHaveBeenCalled()
    vm.verifyRunning = false
    vm.batching = true
    await vm.runVerify()
    expect(dataApi.createTask).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('人工退市已解决记录仍能修正并等待写任务完成', async () => {
    ;(dataApi.getDataQuality as ReturnType<typeof vi.fn>).mockResolvedValue({
      list: [{ id: 8, code: '000004.SZ', name: '测试', issue_type: 'history_data_gap', status: 'resolved', detail: '', severity: 'mid' }], total: 1, summary: [],
    })
    ;(dataApi.getDelistingInfo as ReturnType<typeof vi.fn>).mockResolvedValue({ code: '000004.SZ', delist_date: '2025-01-02', delist_date_manual: true, delist_date_reported: null, last_bar_date: '2024-12-30' })
    ;(dataApi.markDelisted as ReturnType<typeof vi.fn>).mockResolvedValue({ task_id: 'manual-delist' })
    ;(dataApi.getTask as ReturnType<typeof vi.fn>).mockResolvedValue({ status: 'done', message: '已更新并复检' })
    const wrapper = await mountView(QualityView)
    // 共用表格在该测试集被 stub，直接调用传给 AppRowActions 的动作，再验证真实弹窗。
    const actions = (wrapper.vm as any).qualityRowActions((wrapper.vm as any).data.list[0])
    expect(actions[0].label).toBe('修正退市标记')
    await actions[0].onClick()
    await flushPromises()
    expect(document.body.textContent).toContain('最后行情：2024-12-30')
    const reason = document.querySelector<HTMLTextAreaElement>('textarea[placeholder="退市依据，或撤销错误标记的原因"]')!
    reason.value = '核对正式退市日期'
    reason.dispatchEvent(new Event('input', { bubbles: true }))
    await wrapper.vm.$nextTick()
    Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent?.includes('确认更新'))!.click()
    await flushPromises()
    expect(dataApi.markDelisted).toHaveBeenCalledWith(8, '2025-01-02', '核对正式退市日期')
    expect(dataApi.getTask).toHaveBeenCalledWith('manual-delist', { silent: true })
  })

  it('数据质量加载失败显示错误态', async () => {
    ;(dataApi.getDataQuality as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('quality failed'))
    const wrapper = await mountView(QualityView)
    expect(wrapper.text()).toContain('数据质量加载失败')
    expect(wrapper.text()).not.toContain('quality failed')
  })

  it('数据质量已有列表刷新失败后由错误态接管，不继续展示旧表格', async () => {
    ;(dataApi.getDataQuality as ReturnType<typeof vi.fn>).mockResolvedValue({
      list: [{
        id: 1,
        severity: 'high',
        code: '600000.SH',
        name: '浦发银行',
        trade_date: '2026-08-20',
        issue_type: 'data_gap',
        detail: '缺少行情',
        status: 'open',
        detected_at: '2026-08-20 12:00:00',
      }],
      total: 1,
      summary: [],
    })
    const wrapper = await mountView(QualityView)
    expect(wrapper.find('.app-data-table').exists()).toBe(true)

    ;(dataApi.getDataQuality as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('refresh failed'))
    const search = wrapper.find('[data-search-field="keyword"] input')
    await search.setValue('600000')
    await search.trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(wrapper.text()).toContain('数据质量刷新失败')
    expect(wrapper.text()).not.toContain('refresh failed')
    expect(wrapper.find('.app-data-table').exists()).toBe(false)
  })

  it('质检范围内没有待处理记录时，即使有其他状态记录也禁止批量处置', async () => {
    ;(dataApi.getDataQuality as ReturnType<typeof vi.fn>).mockResolvedValue({
      list: [], total: 5, batch_open_count: 0, summary: [],
    })
    const wrapper = await mountView(QualityView)
    const search = wrapper.find('[data-search-field="keyword"] input')
    await search.setValue('309121')
    await search.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    for (const label of ['一键恢复', '一键标记正常']) {
      const button = wrapper.findAll('button').find(item => item.text().includes(label))!
      expect(button.attributes('disabled')).toBeDefined()
    }
  })

  it('数据质量批量标记正常复用范围弹窗并提交整体忽略', async () => {
    ;(dataApi.getDataQuality as ReturnType<typeof vi.fn>).mockResolvedValue({
      list: [], total: 0, batch_open_count: 2, summary: [],
    })
    ;(dataApi.ignoreQualityBatch as ReturnType<typeof vi.fn>).mockResolvedValue({
      count: 2, status: 'ignored', ignore_scope: 'object',
    })
    const wrapper = await mountView(QualityView)
    const search = wrapper.find('[data-search-field="keyword"] input')
    await search.setValue('309121')
    const batchButton = wrapper.findAll('button')
      .find((button) => button.text().includes('一键标记正常'))!
    expect(batchButton.attributes('disabled')).toBeDefined()
    await search.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(batchButton.attributes('disabled')).toBeUndefined()
    await batchButton.trigger('click')
    await flushPromises()

    expect(document.body.textContent).toContain('仅忽略本次（推荐）')
    expect(document.body.textContent).toContain('整体忽略')
    const objectOption = Array.from(document.querySelectorAll<HTMLElement>('.el-radio'))
      .find((item) => item.textContent?.includes('整体忽略'))!
    objectOption.click()
    await wrapper.vm.$nextTick()
    document.querySelector<HTMLButtonElement>('[data-testid="quality-ignore-confirm"]')!.click()
    await flushPromises()

    expect(dataApi.ignoreQualityBatch).toHaveBeenCalledWith({ code: '309121' }, 'object')
  })

  it('结构体检将行情目标日缺口展示为提醒而非失败', async () => {
    ;(dataApi.getDataQuality as ReturnType<typeof vi.fn>).mockResolvedValue({
      list: [], total: 0, summary: [],
    })
    ;(dataApi.createTask as ReturnType<typeof vi.fn>).mockResolvedValue({ task_id: 'task-checkup-1' })
    ;(dataApi.getTask as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'task-checkup-1', task_type: 'checkup', status: 'done', progress: 1,
      message: '体检通过：1 项提醒', params: {}, created_at: '', updated_at: '',
      result: {
        checkup: {
          passed: 1, warning_count: 1, warnings: ['个股行情覆盖至结果日期'],
          total: 2, all_ok: true, fails: [],
          groups: [{
            group: 'G. 个股走势关联板块',
            checks: [
              {
                name: '个股行情覆盖至结果日期', ok: true, status: 'warn',
                detail: '目标日未覆盖 17 条', help: '该日期差异本身不否定结果。',
              },
              {
                name: '基准目标日行情完整', ok: true, status: 'pass',
                detail: '目标日未覆盖 0 条',
              },
            ],
          }],
        },
      },
    })

    const wrapper = await mountView(QualityView)
    const checkupButton = wrapper.findAll('button')
      .find((button) => button.text().includes('结构体检'))!
    await checkupButton.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('体检通过，1 项提醒')
    const warningRow = wrapper.findAll('.app-summary-disclosure-card').find((row) => row.text().includes('个股行情覆盖至结果日期'))!
    expect(warningRow.text()).toContain('提醒')
    expect(warningRow.text()).toContain('目标日未覆盖 17 条')
    await warningRow.get('button.app-summary-disclosure-card__summary').trigger('click')
    expect(warningRow.get('.checkup-help').text()).toContain('该日期差异本身不否定结果。')
    expect(wrapper.text()).not.toContain('1 项未通过')
  })

  it('立即质检轮询超时后自动重试，运行中防重复提交并按失败终态提示', async () => {
    vi.useFakeTimers()
    const warning = vi.spyOn(ElMessage, 'warning')
    const error = vi.spyOn(ElMessage, 'error')
    const success = vi.spyOn(ElMessage, 'success')
    ;(dataApi.getDataQuality as ReturnType<typeof vi.fn>).mockResolvedValue({
      list: [], total: 0, summary: [],
    })
    ;(dataApi.createTask as ReturnType<typeof vi.fn>).mockResolvedValue({ task_id: 'task-verify-1' })
    ;(dataApi.getTask as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce({
        isAxiosError: true,
        code: 'ECONNABORTED',
        message: 'timeout of 30000ms exceeded',
      })
      .mockResolvedValueOnce({
        id: 'task-verify-1', task_type: 'verify', status: 'failed', progress: 1,
        message: '质检扫描失败', params: {}, created_at: '', updated_at: '',
      })

    const wrapper = await mountView(QualityView)
    const verifyButton = wrapper.findAll('button').find((button) => button.text().includes('立即质检'))!
    expect(verifyButton.classes()).toContain('el-button--primary')
    expect(verifyButton.classes()).not.toContain('is-plain')
    await verifyButton.trigger('click')
    await verifyButton.trigger('click')
    await flushPromises()

    expect(dataApi.createTask).toHaveBeenCalledTimes(1)
    expect(dataApi.getTask).toHaveBeenNthCalledWith(1, 'task-verify-1', { silent: true })
    expect(verifyButton.attributes('disabled')).toBeDefined()
    expect(warning).toHaveBeenCalledWith('状态查询暂时超时，后台任务仍在运行，正在自动重试')

    await vi.advanceTimersByTimeAsync(1_000)
    await flushPromises()

    expect(dataApi.getTask).toHaveBeenCalledTimes(2)
    expect(error).toHaveBeenCalledWith('质检扫描失败')
    expect(success).not.toHaveBeenCalledWith('质检扫描失败')
    expect(verifyButton.attributes('disabled')).toBeUndefined()

    wrapper.unmount()
    vi.useRealTimers()
  })

  it('任务中心自动轮询静默失败时保留 ready 列表，不切换整区错误态', async () => {
    vi.useFakeTimers()
    const activeResult = {
      tasks: [{
        id: 'task-1',
        task_type: 'update',
        status: 'running',
        progress: 0.5,
        message: '执行中',
        params: {},
        created_at: '2026-07-20 10:00:00',
        updated_at: '2026-07-20 10:01:00',
      }],
      total: 1,
    }
    ;(dataApi.listTasks as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(activeResult)
      .mockRejectedValueOnce(new Error('poll failed'))

    const wrapper = await mountView(IngestView)
    const taskTables = wrapper.findAll('.app-data-table')
    expect(taskTables[0].attributes('data-loading')).toBe('false')

    await vi.advanceTimersByTimeAsync(2_000)
    await flushPromises()
    expect(dataApi.listTasks).toHaveBeenCalledTimes(2)
    expect(taskTables[0].attributes('data-loading')).toBe('false')
    expect(wrapper.text()).not.toContain('任务中心刷新失败')
    expect(wrapper.findAll('.app-data-table').length).toBeGreaterThan(0)

    wrapper.unmount()
    vi.useRealTimers()
  })

  it('打开已完成任务日志时只静默刷新一次任务表', async () => {
    const doneTask: import('@/api/data').AsyncTask = {
      id: 'task-done-1',
      task_type: 'update',
      status: 'done',
      progress: 1,
      message: '已完成',
      params: {},
      created_at: '2026-07-20 10:00:00',
      updated_at: '2026-07-20 10:01:00',
    }
    ;(dataApi.listTasks as ReturnType<typeof vi.fn>).mockResolvedValue({
      tasks: [doneTask], total: 1,
    })
    ;(dataApi.getTask as ReturnType<typeof vi.fn>).mockResolvedValue(doneTask)
    ;(dataApi.getTaskLogs as ReturnType<typeof vi.fn>).mockResolvedValue({ logs: [] })

    const wrapper = await mountView(IngestView)
    vi.mocked(dataApi.listTasks).mockClear()
    vi.mocked(dataApi.getUpdateLogs).mockClear()
    type TaskPage = Awaited<ReturnType<typeof dataApi.listTasks>>
    let resolveTaskRefresh!: (value: TaskPage) => void
    vi.mocked(dataApi.listTasks).mockImplementationOnce(() => new Promise<TaskPage>((resolve) => {
      resolveTaskRefresh = (value) => resolve(value)
    }))

    await (wrapper.vm as any).openLogs(doneTask.id)
    await flushPromises()

    const taskTable = wrapper.findAll('.app-data-table')[0]
    expect(taskTable.attributes('data-row-key')).toBe('id')
    expect(taskTable.attributes('data-loading')).toBe('false')
    resolveTaskRefresh({ tasks: [doneTask], total: 1 })
    await flushPromises()
    expect(dataApi.listTasks).toHaveBeenCalledTimes(1)
    expect(dataApi.getUpdateLogs).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('采集与结果维护入口共用页面密度操作行，并保留执行参数入口', async () => {
    const wrapper = await mountView(IngestView, {}, {
      AppControlRow: false,
      LayoutHost: { template: '<main><slot name="body" /><slot name="overlays" /></main>' },
    })
    try {
      const actions = wrapper.findAll('.act-actions')
      expect(actions).toHaveLength(6)
      for (const row of actions) {
        expect(row.attributes('data-control-row')).toBe('default')
        expect(row.find('.el-button--small').exists()).toBe(false)
      }
      await wrapper.get('[data-testid="manual-stock-board-correlation"]').trigger('click')
      await flushPromises()
      expect(wrapper.findComponent(AppForm).props('size')).toBe('default')
      expect(wrapper.text()).toContain('按以上参数执行')
    } finally {
      wrapper.unmount()
    }
  })

  it('任务终止等待提示复用任务结果展示，技术原文仍保留在数据中', async () => {
    const wrapper = await mountView(IngestView)
    const row = { id: 'cancelling', task_type: 'board', status: 'running', params: {},
      cancel_requested_at: '2026-11-14T10:00:00', message: '查询失败 SQL: SELECT secret FROM source' }
    const action = (wrapper.vm as any).taskRowActions(row).find((item: any) => item.key === 'waiting')
    expect(action.visible).toBe(true)
    expect(action.disabled).toBe(true)
    expect(action.tooltip).not.toContain('SELECT')
    expect(action.tooltip).toBeTruthy()
    expect(row.message).toContain('SELECT')
    wrapper.unmount()
  })

  it('任务中心按失败和中断状态使用不同恢复动作', async () => {
    const wrapper = await mountView(IngestView)
    const failedActions = (wrapper.vm as any).taskRowActions({
      id: 'failed-1', task_type: 'board', status: 'failed', params: {},
      capability: { can_resume: true, checkpoint: { phase: 'members' } },
    })
    const interruptedActions = (wrapper.vm as any).taskRowActions({
      id: 'interrupted-1', task_type: 'board', status: 'interrupted', params: {},
      capability: { can_resume: true },
    })

    expect(failedActions.find((action: any) => action.key === 'resume')?.label).toBe('重试未完成项')
    expect(interruptedActions.find((action: any) => action.key === 'resume')?.label).toBe('继续任务')
    wrapper.unmount()
  })

  it('筛选结果区初始显示引导空态', async () => {
    const wrapper = await mountView(ScreenView)
    expect(wrapper.text()).toContain('运行后在这里展示筛选结果')
    wrapper.unmount()
  })

  it('筛选编辑与执行工具栏使用相同页面密度，结果区独立于表单', async () => {
    const wrapper = await mountView(ScreenView, {}, { AppControlRow: false })
    try {
      const editor = wrapper.get('[data-testid="screen-profile-editor"]')
      const toolbar = wrapper.get('[data-testid="screen-run-controls"]')
      expect(wrapper.findComponent(AppForm).props('size')).toBe('default')
      expect(toolbar.element.closest('form')).toBeNull()
      expect(toolbar.attributes('data-control-row')).toBe('default')
      expect(wrapper.get('.run-table-wrap').element.closest('form')).toBeNull()
      const add = editor.findAll('button').find(button => button.text() === '指标条件')!
      await add.trigger('click')
      const condition = editor.findAll('[data-testid="screen-condition-row"]').at(-1)!
      expect(condition.attributes('data-control-row')).toBe('default')
      await editor.get('input[placeholder="方案名称"]').setValue('保留中的方案')
      await editor.findAll('button').find(button => button.text() === '表达式条件')!.trigger('click')
      expect((editor.get('input[placeholder="方案名称"]').element as HTMLInputElement).value)
        .toBe('保留中的方案')
      expect(toolbar.attributes('data-control-row')).toBe('default')
    } finally { wrapper.unmount() }
  })

  it('筛选运行失败落到结果区错误态', async () => {
    ;(screeningApi.runScreen as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('screen failed'))
    const wrapper = await mountView(ScreenView)
    const run = wrapper.findAll('button').find((button) => button.text().includes('运行筛选'))
    expect(run).toBeTruthy()
    await run!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('筛选运行失败')
    expect(wrapper.text()).not.toContain('screen failed')
  })

  it('筛选空结果再次运行时显示加载态', async () => {
    let resolveRerun: ((value: unknown) => void) | undefined
    ;(screeningApi.runScreen as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        run_date: '2026-08-01', count: 0, exclude_st: true, hits: [],
      })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveRerun = resolve }))
    const wrapper = await mountView(ScreenView)
    const run = wrapper.findAll('button').find((button) => button.text().includes('运行筛选'))

    await run!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('当前条件暂无命中')

    await run!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('正在运行筛选')
    expect(wrapper.text()).not.toContain('当前条件暂无命中')

    resolveRerun?.({ run_date: '2026-08-01', count: 0, exclude_st: true, hits: [] })
    await flushPromises()
    wrapper.unmount()
  })

  it('筛选 CSV 对齐榜单字段并只导出可见走势板块名称', async () => {
    layoutMockState.hiddenColumnsBySlot.result = ['relatedConcept']
    ;(screeningApi.runScreen as ReturnType<typeof vi.fn>).mockResolvedValue({
      run_date: '2026-08-28',
      count: 1,
      exclude_st: true,
      hits: [{
        code: '000001.SZ',
        name: '平安银行',
        board: '主板',
        total_score: 90,
        grade: '观察',
        sub_scores: { rs_pct: 80 },
        is_st: false,
        score_status: 'ranked',
        related_boards: {
          as_of_date: '2026-08-28',
          benchmark: { code: '399001.SZ', name: '深证成指', fallback: false },
          industry: {
            board_code: '881001', name: '银行', score: 0.82,
            corr_20: 0.86, corr_60: 0.76, sample_20: 20, sample_60: 58,
            confidence: 'high',
          },
          concept: {
            board_code: '885001', name: '中特估', score: 0.55,
            corr_20: 0.6, corr_60: 0.48, sample_20: 19, sample_60: 50,
            confidence: 'medium',
          },
        },
      }],
    })
    const wrapper = await mountView(ScreenView)
    await wrapper.findAll('button').find((button) => button.text().includes('运行筛选'))!.trigger('click')
    await flushPromises()
    const workbench = wrapper.findComponent(RankedStockWorkbench)
    expect(workbench.props('heightMode')).toBe('adaptive')
    expect((workbench.props('columns') as { key: string }[]).map((column) => column.key)).toEqual([
      'rank', 'code', 'name', 'board', 'relatedIndustry', 'score', 'grade', 'subScores',
    ])
    expect(workbench.props('scoreKeys')).toEqual(['rs_pct'])
    await wrapper.findAll('button').find((button) => button.text().includes('导出 CSV'))!.trigger('click')

    expect(csvUtils.downloadCsv).toHaveBeenCalledWith(
      '筛选结果_2026-08-28.csv',
      ['全市场排名', '代码', '名称', '板块', '行业走势', '行业走势截止日', '行业走势状态', '综合分', '评级', '相对强度', '评分状态'],
      [['', '000001.SZ', '平安银行', '主板', '银行', '2026-08-28', '当日', 90, '观察', 80, 'ranked']],
    )
    const serialized = JSON.stringify((csvUtils.downloadCsv as ReturnType<typeof vi.fn>).mock.calls[0])
    expect(serialized).not.toContain('中特估')
    expect(serialized).not.toContain('corr_20')
    expect(serialized).not.toContain('0.82')
    wrapper.unmount()
  })

  it('筛选初始化失败显示配置错误态而不是空构建器', async () => {
    ;(scoreApi.getIndicatorRegistry as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('registry failed'))
    const wrapper = await mountView(ScreenView)
    expect(wrapper.text()).toContain('筛选配置加载失败')
    expect(wrapper.text()).not.toContain('registry failed')
  })

  // 「加载查看」（R5/§7.0）：组件 emit loaded 后页面经 onScreenSelect 载入该公开方案详情进编辑器
  // 做只读展示（list 形态临时项高亮为选中态，与评分页同口径）。
  it('筛选页加载查看公开方案：按 profile_ref 页面级载入只读详情', async () => {
    ;(screeningApi.getProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'pub1',
      profile_ref: 'ref_pub1',
      name: '公开筛选方案',
      version: 3,
      is_preset: false,
      visibility: 'public',
      readonly: true,
      expression: { op: 'AND', children: [{ type: 'col', field: 'bull_arrange', cmp: '==', value: true }] },
    })
    const wrapper = await mountView(ScreenView)
    const selector = wrapper.findComponent(AssetProfileSelect)
    expect(selector.exists()).toBe(true)
    selector.vm.$emit('loaded', {
      id: 'pub1',
      profile_ref: 'ref_pub1',
      name: '公开筛选方案',
      version: 3,
      source: 'public',
      readonly: true,
    })
    await flushPromises()
    // 直接调 getProfile(profile_ref) 页面级载入
    expect(screeningApi.getProfile).toHaveBeenCalledWith('ref_pub1')
    // 载入后 loadedProfile 只读 → 运行按 profile_ref 而非脏表达式
    const run = wrapper.findAll('button').find((button) => button.text().includes('运行筛选'))
    await run!.trigger('click')
    await flushPromises()
    expect(screeningApi.runScreen).toHaveBeenCalledWith(
      expect.objectContaining({ profile_id: 'ref_pub1' }), { skipGlobalError: true },
    )
    expect(screeningApi.runScreen).not.toHaveBeenCalledWith(
      expect.objectContaining({ expression: expect.anything() }), { skipGlobalError: true },
    )
  })

  it('筛选页只读公开态运行按所查看方案 profile_ref，不用当前脏表达式', async () => {
    ;(screeningApi.getProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'pub2',
      profile_ref: 'ref_pub2',
      name: '另一公开方案',
      version: 1,
      is_preset: false,
      visibility: 'tenant',
      readonly: true,
      expression: { op: 'AND', children: [{ type: 'col', field: 'bull_arrange', cmp: '==', value: true }] },
    })
    const wrapper = await mountView(ScreenView)
    wrapper.findComponent(AssetProfileSelect).vm.$emit('loaded', {
      id: 'pub2',
      profile_ref: 'ref_pub2',
      name: '另一公开方案',
      version: 1,
      source: 'tenant',
      readonly: true,
    })
    await flushPromises()
    const run = wrapper.findAll('button').find((button) => button.text().includes('运行筛选'))
    await run!.trigger('click')
    await flushPromises()
    expect(screeningApi.runScreen).toHaveBeenCalledWith(
      expect.objectContaining({ profile_id: 'ref_pub2' }), { skipGlobalError: true },
    )
  })

  it('筛选页移除本人名下系统内置预览后同步清空条件与结果，列表刷新失败也不残留参数', async () => {
    ;(screeningApi.listProfiles as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('刷新失败'))
    const summary = {
      id: 'pub-remove', profile_ref: 'ref_pub_remove', name: '待移除筛选方案', version: 1,
      is_preset: true, source: 'preset', readonly: false,
    }
    ;(screeningApi.getProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...summary,
      is_preset: true, visibility: 'public',
      expression: { op: 'AND', children: [{ type: 'col', field: 'bull_arrange', cmp: '==', value: true }] },
    })
    const wrapper = await mountView(ScreenView)
    const selector = wrapper.findComponent(AssetProfileSelect)
    selector.vm.$emit('loaded', summary)
    await flushPromises()
    expect((wrapper.vm as any).rows).toHaveLength(1)

    selector.vm.$emit('tempRemoved', { ...summary, profile_ref: 'other_screen' }, false)
    await flushPromises()
    expect((wrapper.vm as any).curRef).toBe(summary.profile_ref)
    expect((wrapper.vm as any).rows).toHaveLength(1)
    selector.vm.$emit('tempRemoved', summary, true)
    await flushPromises()
    expect((wrapper.vm as any).curRef).toBe('')
    expect((wrapper.vm as any).loadedProfile).toBeNull()
    expect((wrapper.vm as any).rows).toEqual([])
    expect((wrapper.vm as any).complexAst).toBeNull()
    expect((wrapper.vm as any).result).toBeNull()
  })

  it('筛选方案切换成功后清除上一方案结果，详情失败则不提前清除', async () => {
    ;(screeningApi.getProfile as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: 'a', profile_ref: 'ref_a', name: '方案A', version: 1, is_preset: false,
      visibility: 'private', readonly: false,
      expression: { op: 'AND', children: [{ type: 'col', field: 'bull_arrange', cmp: '==', value: true }] },
    })
    ;(screeningApi.runScreen as ReturnType<typeof vi.fn>).mockResolvedValue({
      run_date: '2026-08-01', count: 1, exclude_st: true,
      hits: [{ code: '000001.SZ', name: '旧结果股票', total_score: 90, grade: '观察', is_st: false }],
    })
    const wrapper = await mountView(ScreenView)
    const selector = wrapper.findComponent(AssetProfileSelect)
    selector.vm.$emit('loaded', { id: 'a', profile_ref: 'ref_a', name: '方案A', version: 1, readonly: false })
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text().includes('运行筛选'))!.trigger('click')
    await flushPromises()
    expect((wrapper.vm as any).result?.hits).toHaveLength(1)

    ;(screeningApi.getProfile as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('切换失败'))
    selector.vm.$emit('loaded', { id: 'b', profile_ref: 'ref_b', name: '方案B', version: 1, readonly: true })
    await flushPromises()
    expect((wrapper.vm as any).result?.hits).toHaveLength(1)

    ;(screeningApi.getProfile as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: 'b', profile_ref: 'ref_b', name: '方案B', version: 1, is_preset: false,
      visibility: 'public', readonly: true,
      expression: { op: 'AND', children: [{ type: 'col', field: 'bull_arrange', cmp: '==', value: true }] },
    })
    selector.vm.$emit('loaded', { id: 'b', profile_ref: 'ref_b', name: '方案B', version: 1, readonly: true })
    await flushPromises()
    expect((wrapper.vm as any).result).toBeNull()
  })

  it('筛选页载入自己的可写方案显示删除按钮', async () => {
    ;(screeningApi.getProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'mine1',
      name: '我的筛选方案',
      version: 2,
      is_preset: false,
      visibility: 'private',
      readonly: false,
      expression: { op: 'AND', children: [{ type: 'col', field: 'bull_arrange', cmp: '==', value: true }] },
    })
    const wrapper = await mountView(ScreenView)
    wrapper.findComponent(AssetProfileSelect).vm.$emit('loaded', {
      id: 'mine1',
      name: '我的筛选方案',
      version: 2,
      source: 'mine',
      readonly: false,
    })
    await flushPromises()
    // 限定编辑器头作用域：页面另有条件行的行内删除按钮，不能按全页文本匹配
    const edHead = wrapper.find('.ed-head')
    expect(edHead.findAll('button').find((b) => b.text().trim() === '删除')).toBeTruthy()
  })

  it('筛选页载入只读公开方案不显示删除按钮', async () => {
    ;(screeningApi.getProfile as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'pub1',
      profile_ref: 'ref_pub1',
      name: '公开筛选方案',
      version: 3,
      is_preset: false,
      visibility: 'public',
      readonly: true,
      expression: { op: 'AND', children: [{ type: 'col', field: 'bull_arrange', cmp: '==', value: true }] },
    })
    const wrapper = await mountView(ScreenView)
    wrapper.findComponent(AssetProfileSelect).vm.$emit('loaded', {
      id: 'pub1',
      profile_ref: 'ref_pub1',
      name: '公开筛选方案',
      version: 3,
      source: 'public',
      readonly: true,
    })
    await flushPromises()
    // 只读公开态：编辑器头不应出现删除按钮（条件行的行内删除按钮属另一作用域，不参与断言）
    const edHead = wrapper.find('.ed-head')
    expect(edHead.findAll('button').find((b) => b.text().trim() === '删除')).toBeFalsy()
  })

  it('回测运行失败落到结果区错误态', async () => {
    ;(backtestApi.runBacktest as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('backtest failed'))
    const wrapper = await mountView(BacktestView)
    const selectors = wrapper.findAllComponents(AssetProfileSelect)
    selectors.find((select) => select.props('testId') === 'backtest-score-select')!
      .vm.$emit('update:modelValue', 'score1')
    selectors.find((select) => select.props('testId') === 'backtest-trade-select')!
      .vm.$emit('update:modelValue', 'trade1')
    await flushPromises()
    const run = wrapper.findAll('button').find((button) => button.text().includes('运行回测'))
    expect(run).toBeTruthy()
    await run!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('回测运行失败')
    expect(wrapper.text()).not.toContain('backtest failed')
  })

  it('回测方案首次加载失败由字段错误态接管，不与空选择框并存', async () => {
    ;(scoreApi.listScoreProfiles as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('score profiles failed'))
    const wrapper = await mountView(BacktestView)
    const scoreSelector = wrapper.findAllComponents(AssetProfileSelect)
      .find((select) => select.props('testId') === 'backtest-score-select')!
    expect(wrapper.text()).toContain('评分方案加载失败')
    expect(wrapper.text()).not.toContain('score profiles failed')
    expect(scoreSelector.find('[data-testid="backtest-score-select-select"]').exists()).toBe(false)
    expect(scoreSelector.find('.app-state-block__inline-error').exists()).toBe(true)
    expect(wrapper.text()).toContain('运行回测')
  })

  it.each([
    [new Error('查询失败 SQL: SELECT secret FROM training'), '开局失败'],
    [{ uiMessage: '训练样本不足，请调整范围' }, '训练样本不足，请调整范围'],
  ])('训练开局错误过滤技术文本并释放忙碌状态：%s', async (failure, expected) => {
    vi.mocked(trainingApi.startSession).mockRejectedValueOnce(failure)
    const error = vi.spyOn(ElMessage, 'error')
    const wrapper = await mountView(TrainingView)
    const button = wrapper.findAll('button').find(item => item.text() === '开始训练')!
    await button.trigger('click')
    await flushPromises()
    expect(trainingApi.startSession).toHaveBeenCalledWith(expect.any(Object), { skipGlobalError: true })
    expect(error).toHaveBeenCalledWith(expected)
    expect(button.attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('训练开局摘要跟随本次模式和默认参数，调整入口共用设置抽屉且提交口径一致', async () => {
    const wrapper = await mountView(TrainingView, {}, {
      PageSettingsDrawer: { template: '<div><slot name="business"/></div>' },
    })
    const vm = wrapper.vm as any
    const summary = wrapper.get('[aria-label="本次训练参数"]')
    const roundCountField = () => wrapper.findAllComponents({ name: 'PageSettingItem' })
      .find(field => field.props('label') === '回合数（只）')
    expect(roundCountField()).toBeUndefined()
    expect(summary.text()).not.toContain('回合 ·')
    expect(summary.text()).toContain('每回合 20 个交易日')
    expect(summary.text()).toContain('初始资金 100,000.00 元')

    vm.sessionConfig.mode = 'multi'
    vm.sessionConfig.range_start = '2024-01-01'
    vm.sessionConfig.range_end = '2024-12-31'
    vm.sessionConfig.boards = ['主板', '创业板']
    vm.settings.n_rounds = 7
    vm.settings.window_days = 15
    vm.settings.initial_capital = 250000.5
    await flushPromises()
    expect(summary.text()).toContain('7 回合')
    expect(roundCountField()).toBeDefined()
    expect(summary.text()).toContain('每回合 15 个交易日')
    expect(summary.text()).toContain('初始资金 250,000.50 元')
    expect(vm.settings.mode).toBe('single')
    expect(vm.settings.boards).toEqual([])

    await summary.find('button').trigger('click')
    expect(vm.settingsOpen).toBe(true)
    vm.settingsOpen = false
    await flushPromises()
    // 保留输入并覆盖失败态，避免测试开局响应把页面切走后无法检查摘要。
    vi.mocked(trainingApi.startSession).mockRejectedValueOnce(new Error('test start failed'))
    await wrapper.findAll('button').find(button => button.text() === '开始训练')!.trigger('click')
    await flushPromises()
    expect(trainingApi.startSession).toHaveBeenCalledWith(expect.objectContaining({
      mode: 'multi', range_start: '2024-01-01', range_end: '2024-12-31',
      n_rounds: 7, window_days: 15, initial_capital: 250000.5,
      filters: { exclude_st: true, boards: ['主板', '创业板'] },
    }), { skipGlobalError: true })
    expect(summary.text()).toContain('7 回合')
    expect(vm.sessionConfig.range_start).toBe('2024-01-01')
    vm.sessionConfig.mode = 'single'
    await flushPromises()
    expect(summary.text()).not.toContain('7 回合')
    expect(roundCountField()).toBeUndefined()
    expect(summary.text()).toContain('每回合 15 个交易日')
    wrapper.unmount()
  })

  it('训练三阶段共用宿主，设置抽屉解析到页面追加目标', async () => {
    const warning = vi.spyOn(console, 'warn')
    // jsdom 核对真实宿主提供的追加目标；遮罩、开关和焦点由浏览器用例验证。
    const wrapper = await mountView(TrainingView, {}, {
      LayoutHost: false, PageSettingsDrawer: false,
      ElDrawer: { name: 'ElDrawer', props: ['appendTo', 'modelValue'], template: '<section v-if="modelValue"><slot /></section>' },
    })
    try {
      const host = wrapper.findComponent(LayoutHost).element
      const drawer = wrapper.findComponent(PageDrawer).vm.$
      const vm = wrapper.vm as any
      const completed = { id: 'completed-layout', status: 'completed', mode: 'single', n_rounds: 1,
        initial_capital: 100000, fee_enabled: false, total_return: 0, score: 80, grade: 'A', win_rate: 0,
        max_drawdown: 0, n_trades: 0, review_note: '', created_at: '', completed_at: '', rounds: [] }
      for (const view of [null, runningTrainingSession(), completed]) {
        vm.view = view
        vm.settingsOpen = true
        await flushPromises()
        expect(wrapper.findAllComponents(LayoutHost)).toHaveLength(1)
        expect(wrapper.findComponent(LayoutHost).element).toBe(host)
        expect(wrapper.findComponent(PageDrawer).vm.$).toBe(drawer)
        expect(wrapper.findComponent({ name: 'ElDrawer' }).props('appendTo')).toBe(host)
        vm.settingsOpen = false
        await flushPromises()
      }
      expect(warning.mock.calls.flat().join('\n')).not.toContain('[PageDrawer] 未找到 LayoutHost')
    } finally {
      wrapper.unmount()
      warning.mockRestore()
    }
  })

  it('训练键盘与按钮共享权限、输入边界和异步互斥', async () => {
    const running = runningTrainingSession()
    vi.mocked(trainingApi.startSession).mockResolvedValue(running as trainingApi.RunningView)
    let resolve!: (value: trainingApi.RunningView) => void
    vi.mocked(trainingApi.revealNext).mockImplementation(() => new Promise(done => { resolve = done }))
    const wrapper = await mountView(TrainingView)
    await wrapper.findAll('button').find(button => button.text() === '开始训练')!.trigger('click')
    await flushPromises()
    const press = (target: EventTarget, init: KeyboardEventInit = {}) => target.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true, ...init }),
    )
    press(document.body, { ctrlKey: true })
    press(document.body, { isComposing: true })
    press(wrapper.get('input').element)
    expect(trainingApi.revealNext).not.toHaveBeenCalled()
    press(document.body)
    press(document.body)
    await wrapper.findAll('button').find(button => button.text().includes('下一交易日'))!.trigger('click')
    expect(trainingApi.revealNext).toHaveBeenCalledTimes(1)
    expect(trainingApi.revealNext).toHaveBeenCalledWith('keyboard-test', 0, { skipGlobalError: true })
    expect(wrapper.findAll('button').find(button => button.text() === '退出训练')!.attributes('disabled')).toBeDefined()
    resolve(running as trainingApi.RunningView)
    await flushPromises()
    const auth = useAuthStore()
    auth.role = 'user'; auth.permissions = []
    press(document.body)
    expect(trainingApi.revealNext).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    press(document.body)
    expect(trainingApi.revealNext).toHaveBeenCalledTimes(1)
  })

  it.each([0, -0.000001, -0.01, null])('训练结算按可见回撤判色并格式化成交数量：%s', async drawdown => {
    const wrapper = await mountView(TrainingView)
    ;(wrapper.vm as any).view = {
      id: 'numeric-display-case', status: 'completed', mode: 'multi',
      n_rounds: 1234, initial_capital: 100000, fee_enabled: true,
      total_return: 0, score: 85, grade: 'A', win_rate: 0,
      max_drawdown: drawdown, n_trades: 12345, review_note: '',
      created_at: '2026-11-02T10:00:00', completed_at: '2026-11-02T11:00:00', rounds: [],
    }
    await flushPromises()
    const kpis = wrapper.findAll('.kpi')
    const value = kpis.find(node => node.find('label').text() === '最大回撤')!.get('b')
    expect(value.text()).toBe(drawdown == null ? '—' : drawdown === -0.01 ? '-1.00%' : '0.00%')
    expect(value.classes().includes('down')).toBe(drawdown === -0.01)
    expect(value.classes()).not.toContain('up')
    expect(kpis.find(node => node.find('label').text() === '成交笔数')!.text()).toContain('12,345')
    expect(kpis.find(node => node.find('label').text() === '回合数')!.text()).toContain('1,234')
    wrapper.unmount()
  })

  it('训练历史加载失败显示错误态', async () => {
    ;(trainingApi.listSessions as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('history failed'))
    const wrapper = await mountView(TrainingView)
    expect(wrapper.text()).toContain('训练历史加载失败')
    expect(wrapper.text()).not.toContain('history failed')
  })
})
