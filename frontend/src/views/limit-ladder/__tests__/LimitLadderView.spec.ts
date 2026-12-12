// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h, reactive, ref, type Component } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import type { LimitLadderResult } from '@/api/limitLadder'
import { useAuthStore } from '@/stores/auth'
import { useLimitLadderSessionStore } from '@/stores/limitLadderSession'

const pageSettingsHarness = vi.hoisted(() => ({
  settings: null as Record<string, unknown> | null,
}))

vi.mock('@/api/limitLadder', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/limitLadder')>()
  return {
    ...actual,
    exportLimitLadder: vi.fn(),
    getLimitLadder: vi.fn(),
    listLimitLadderTradeDates: vi.fn(),
    recomputeLimitLadder: vi.fn(),
  }
})

vi.mock('@/composables/usePageSettings', () => ({
  usePageSettings: (_pageKey: string, defaults: Record<string, unknown>) => {
    const settings = reactive(structuredClone(defaults))
    pageSettingsHarness.settings = settings
    return {
      settings,
      isDirty: ref(false),
      reset: vi.fn(),
      hydrated: ref(true),
      whenHydrated: () => Promise.resolve(),
      remoteError: ref(false),
      saving: ref(false),
      saveError: ref(false),
      save: vi.fn(),
    }
  },
}))

vi.mock('@/composables/useRemoteLayoutConfig', () => ({
  useRemoteLayoutConfig: () => ({
    effective: {},
    knobs: [],
    setKnob: vi.fn(),
    valueOf: vi.fn(),
    sourceOf: vi.fn(),
    layerValuesOf: vi.fn(),
    isDirty: ref(false),
    resetAll: vi.fn(),
    componentValueOf: vi.fn(),
    setComponentKnob: vi.fn(),
    componentSourceOf: vi.fn(),
    componentLayerValuesOf: vi.fn(),
    componentAllowedLayers: vi.fn(),
  }),
}))

vi.mock('@/composables/useKlinePrefs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/composables/useKlinePrefs')>()
  return {
    ...actual,
    useKlinePrefs: () => ({ validDefault: ref(120) }),
  }
})

import * as limitLadderApi from '@/api/limitLadder'
import LimitLadderView from '@/views/LimitLadderView.vue'
import LimitLadderFilters from '../LimitLadderFilters.vue'

const LimitLadderStub = defineComponent({
  name: 'LimitLadder',
  props: {
    result: { type: Object, default: null },
    error: { type: String, default: '' },
    forbidden: { type: Boolean, default: false },
    loading: { type: Boolean, default: false },
    filters: { type: Object, default: () => ({}) },
    cardSort: { type: String, default: '' },
    cardSortOrder: { type: String, default: '' },
  },
  setup(props) {
    return () => h('section', {
      'data-testid': 'limit-ladder-state-probe',
      'data-business-code': (props.result as LimitLadderResult | null)?.business_code ?? '',
      'data-snapshot-status': (props.result as LimitLadderResult | null)?.snapshot_status ?? '',
      'data-error': props.error,
      'data-forbidden': String(props.forbidden),
      'data-loading': String(props.loading),
      'data-filters': JSON.stringify(props.filters),
      'data-card-sort': props.cardSort,
      'data-card-sort-order': props.cardSortOrder,
    })
  },
})

const stubs = {
  AppControlRow: false,
  LayoutHost: {
    template: '<main><slot name="action"/><slot name="main"/><slot name="overlays"/></main>',
  },
  MarketMasterDetailWorkspace: defineComponent({
    name: 'MarketMasterDetailWorkspace',
    props: {
      eyebrow: { type: String, default: '' },
      title: { type: String, required: true },
    },
    setup(props, { expose, slots }) {
      expose({
        openCompactAnalysis: () => false,
        closeCompactAnalysis: () => undefined,
      })
      return () => h('section', {
        'data-eyebrow': props.eyebrow,
        'data-title': props.title,
      }, [slots.list?.(), slots.analysis?.()])
    },
  }),
  LimitLadder: LimitLadderStub,
  StockAnalysisPanel: true,
  PageDrawer: true,
  PageSettingsDrawer: true,
  PageSettingsTrigger: true,
}
const mountedWrappers: VueWrapper[] = []

function pendingResult(commandId: string, taskId: string): LimitLadderResult {
  return {
    trade_date: '2026-08-28',
    business_code: 'SNAPSHOT_PENDING',
    snapshot_status: 'calculating',
    stored_snapshot_status: 'calculating',
    has_snapshot: false,
    filters: {},
    snapshot: null,
    requested_window_start_date: null,
    requested_window_trade_days: 31,
    dynamic_window_status: 'pending',
    task: {
      command_id: commandId,
      task_id: taskId,
      status: 'running',
      source: 'auto_first_load',
    },
    summary: { stock_count: 0, highest_board: null, first_board_count: 0 },
    hotspots: { industry: [], concept: [] },
    layers: [],
  }
}

function readyResult(): LimitLadderResult {
  return {
    ...pendingResult('command-ready', 'task-ready'),
    business_code: 'READY',
    snapshot_status: 'valid',
    stored_snapshot_status: 'valid',
    has_snapshot: true,
    snapshot: {
      snapshot_id: 'snapshot-ready',
      trade_date: '2026-08-28',
      computed_at: '2026-08-28T18:00:00',
      stock_count: 0,
      has_approx_st: false,
      coverage: {},
    },
    dynamic_window_status: 'ready',
    task: null,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

async function mountView(
  initialPath = '/limit-ladder?date=2026-08-28',
  prepare?: () => void,
) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/limit-ladder', component: LimitLadderView },
      { path: '/stocks/:code', component: { template: '<div />' } },
    ],
  })
  await router.push(initialPath)
  await router.isReady()

  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.role = 'system'
  auth.permissions = ['limit-ladder:view', 'limit-ladder:recompute']
  auth.menusStatus = 'ready'
  prepare?.()

  const wrapper = shallowMount(LimitLadderView as Component, {
    global: {
      plugins: [pinia, router, ElementPlus],
      directives: { permission: {} },
      stubs,
    },
  })
  await flushPromises()
  mountedWrappers.push(wrapper)
  return wrapper
}

function stateProbe(wrapper: Awaited<ReturnType<typeof mountView>>) {
  return wrapper.get('[data-testid="limit-ladder-state-probe"]')
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  localStorage.clear()
  sessionStorage.clear()
  pageSettingsHarness.settings = null
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })
  vi.mocked(limitLadderApi.listLimitLadderTradeDates).mockResolvedValue({
    dates: ['2026-08-28'],
    latest_candidate_date: '2026-08-28',
    latest_complete_date: '2026-08-28',
    latest_candidate_coverage: {},
    latest_candidate_ready: true,
  })
})

afterEach(() => {
  mountedWrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  vi.restoreAllMocks()
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('LimitLadderView polling deadline', () => {
  it('排队到服务端期限停止轮询，重新排队必须显式发送标志', async () => {
    const waiting = { ...pendingResult('cmd-wait', ''), business_code: 'SNAPSHOT_WAITING', snapshot_status: 'waiting',
      queue: { queued_at: new Date().toISOString(), deadline_at: new Date(Date.now() + 5000).toISOString(),
        waited_seconds: 0, remaining_seconds: 5, blocking_task: null } }
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(waiting)
    const wrapper = await mountView()
    await vi.advanceTimersByTimeAsync(5000)
    expect(stateProbe(wrapper).attributes('data-business-code')).toBe('SNAPSHOT_QUEUE_TIMEOUT')
    const calls = vi.mocked(limitLadderApi.getLimitLadder).mock.calls.length
    await vi.advanceTimersByTimeAsync(60_000)
    expect(limitLadderApi.getLimitLadder).toHaveBeenCalledTimes(calls)
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(pendingResult('cmd-retry', 'task-new'))
    wrapper.findComponent(LimitLadderStub).vm.$emit('retry')
    await flushPromises()
    expect(limitLadderApi.getLimitLadder).toHaveBeenLastCalledWith(
      '2026-08-28', expect.any(Object), { retryQueue: true },
    )
    expect(stateProbe(wrapper).attributes('data-snapshot-status')).toBe('calculating')
  })

  it('排队超过两分钟仍跟踪，开始计算后独立计时并自动展示结果', async () => {
    const waiting = { ...pendingResult('command-1', ''),
      business_code: 'SNAPSHOT_WAITING', snapshot_status: 'waiting' }
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(waiting)
    const wrapper = await mountView()
    await vi.advanceTimersByTimeAsync(180_000)
    expect(stateProbe(wrapper).attributes('data-error')).toBe('')
    expect(stateProbe(wrapper).attributes('data-snapshot-status')).toBe('waiting')
    const calls = vi.mocked(limitLadderApi.getLimitLadder).mock.calls.length
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(pendingResult('command-1', 'task-1'))
    await vi.advanceTimersToNextTimerAsync()
    expect(stateProbe(wrapper).attributes('data-snapshot-status')).toBe('calculating')
    expect(limitLadderApi.getLimitLadder).toHaveBeenCalledTimes(calls + 1)
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(readyResult())
    await vi.advanceTimersByTimeAsync(1_500)
    expect(stateProbe(wrapper).attributes('data-business-code')).toBe('READY')
    const doneCalls = vi.mocked(limitLadderApi.getLimitLadder).mock.calls.length
    await vi.advanceTimersByTimeAsync(150_000)
    expect(limitLadderApi.getLimitLadder).toHaveBeenCalledTimes(doneCalls)
    expect(stateProbe(wrapper).attributes('data-error')).toBe('')
  })

  it('清理历史查询参数，业务默认修改后即时投影到当前筛选和层内排序', async () => {
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(readyResult())
    const wrapper = await mountView()

    expect(wrapper.vm.$route.fullPath).toBe('/limit-ladder')
    const settings = pageSettingsHarness.settings!
    settings.cardSort = 'industry'
    settings.cardSortOrder = 'asc'
    settings.window = 20
    settings.boards = ['main', 'gem']
    settings.ignoreSt = false
    await flushPromises()

    const state = stateProbe(wrapper)
    expect(state.attributes('data-card-sort')).toBe('industry')
    expect(state.attributes('data-card-sort-order')).toBe('asc')
    expect(JSON.parse(state.attributes('data-filters') ?? '{}')).toMatchObject({
      window: 20,
      boards: ['main', 'gem'],
      ignoreSt: false,
    })
    expect(limitLadderApi.getLimitLadder).toHaveBeenLastCalledWith(
      '2026-08-28',
      expect.objectContaining({ window: 20, boards: ['main', 'gem'], ignoreSt: false }),
    )
  })

  it('详情返回只通过当前 Tab 会话恢复现场并清理一次性 URL 标记', async () => {
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(readyResult())
    const wrapper = await mountView('/limit-ladder?restore=1', () => {
      useLimitLadderSessionStore().saveReturnState({
        tradeDate: '2026-08-28',
        filters: {
          window: 60,
          boards: ['gem'],
          ignoreSt: false,
          oneWordOnly: true,
          keyword: '测试',
          hotspotType: null,
          hotspotKey: null,
        },
        cardSort: 'industry',
        cardSortOrder: 'asc',
        selectedCode: '',
        anchorCode: '',
      })
    })

    expect(wrapper.vm.$route.fullPath).toBe('/limit-ladder')
    const state = stateProbe(wrapper)
    expect(state.attributes('data-card-sort')).toBe('industry')
    expect(state.attributes('data-card-sort-order')).toBe('asc')
    expect(JSON.parse(state.attributes('data-filters') ?? '{}')).toMatchObject({
      window: 60,
      boards: ['gem'],
      ignoreSt: false,
      oneWordOnly: true,
      keyword: '测试',
    })
  })

  it('导出要求已应用当前搜索词且有匹配股票', async () => {
    const data = readyResult()
    data.summary.stock_count = 1
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(data)
    const wrapper = await mountView()
    const button = wrapper.get('[data-testid="limit-ladder-export"]')
    expect(button.attributes('disabled')).toBe('false')
    const bar = wrapper.findComponent(LimitLadderFilters)
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(readyResult())
    bar.vm.$emit('update:filters', { ...bar.props('filters'), keyword: '无匹配' })
    await flushPromises()
    expect(limitLadderApi.getLimitLadder).toHaveBeenLastCalledWith('2026-08-28', expect.objectContaining({ keyword: '无匹配' }))
    expect(button.attributes('disabled')).toBe('true')
  })

  it('工具栏排序只更新当前 Tab 会话，不改写用户默认设置', async () => {
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(readyResult())
    const wrapper = await mountView()
    const ladder = wrapper.findComponent(LimitLadderFilters)
    expect(ladder.element.closest('[data-eyebrow]')).toBeNull()

    ladder.vm.$emit('update:cardSort', 'industry')
    ladder.vm.$emit('update:cardSortOrder', 'asc')
    await flushPromises()

    const state = stateProbe(wrapper)
    expect(state.attributes('data-card-sort')).toBe('industry')
    expect(state.attributes('data-card-sort-order')).toBe('asc')
    expect(pageSettingsHarness.settings).toMatchObject({
      cardSort: 'limitUps',
      cardSortOrder: 'desc',
    })
    expect(useLimitLadderSessionStore().returnState).toMatchObject({
      cardSort: 'industry',
      cardSortOrder: 'asc',
    })
  })

  it('列表栏复用统一层级，以业务名为蓝色辅助行、日期为主标题', async () => {
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(readyResult())
    const wrapper = await mountView()

    const workspace = wrapper.get('[data-testid="limit-ladder-workspace"]')
    expect(workspace.attributes('data-eyebrow')).toBe('涨停梯队')
    expect(workspace.attributes('data-title')).toBe('2026-08-28')
  })

  it('有权限时保留重算当日并按所选日期提交', async () => {
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(readyResult())
    vi.mocked(limitLadderApi.recomputeLimitLadder).mockResolvedValue({
      command_id: 'command-recompute',
      task_id: 'task-recompute',
      status: 'requested',
      reused: false,
    })
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    const wrapper = await mountView()

    const button = wrapper.get('[data-testid="limit-ladder-recompute"]')
    await button.trigger('click')
    await flushPromises()

    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining('2026-08-28'),
      '重算当日',
      expect.objectContaining({ confirmButtonText: '确认重算' }),
    )
    expect(limitLadderApi.recomputeLimitLadder).toHaveBeenCalledWith('2026-08-28')
  })

  it('重算写任务占用时只由页面展示一次业务提示', async () => {
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(readyResult())
    vi.mocked(limitLadderApi.recomputeLimitLadder).mockRejectedValue({
      uiMessage: '已有写任务在运行（stock_ingest），请等待其完成后再重算',
    })
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    const error = vi.spyOn(ElMessage, 'error')
    const wrapper = await mountView()

    await wrapper.get('[data-testid="limit-ladder-recompute"]').trigger('click')
    await flushPromises()

    expect(error).toHaveBeenCalledTimes(1)
    expect(error).toHaveBeenCalledWith(
      '已有写任务在运行（stock_ingest），请等待其完成后再重算',
    )
  })

  it('偏好和交易日尚未初始化完成时保持加载态，不闪现无快照失败态', async () => {
    const datesRequest = deferred<Awaited<ReturnType<typeof limitLadderApi.listLimitLadderTradeDates>>>()
    vi.mocked(limitLadderApi.listLimitLadderTradeDates).mockReturnValue(datesRequest.promise)
    vi.mocked(limitLadderApi.getLimitLadder).mockResolvedValue(readyResult())

    const wrapper = await mountView()
    expect(wrapper.get('app-state-block-stub').attributes('state')).toBe('loading')
    expect(wrapper.find('[data-testid="limit-ladder-state-probe"]').exists()).toBe(false)

    datesRequest.resolve({
      dates: ['2026-08-28'],
      latest_candidate_date: '2026-08-28',
      latest_complete_date: '2026-08-28',
      latest_candidate_coverage: {},
      latest_candidate_ready: true,
    })
    await flushPromises()
    expect(stateProbe(wrapper).attributes('data-loading')).toBe('false')
    expect(stateProbe(wrapper).attributes('data-business-code')).toBe('READY')
  })

  it.each([
    [new Error('查询失败 SQL: SELECT secret FROM source'), '天梯加载失败，请稍后重试', '重算提交失败，请稍后重试'],
    [{ uiMessage: '等待来源更新后重试', message: 'TimeoutError' }, '等待来源更新后重试', '等待来源更新后重试'],
  ])('天梯加载和重算共用业务错误转换：%s', async (failure, loadMessage, actionMessage) => {
    vi.mocked(limitLadderApi.getLimitLadder).mockRejectedValueOnce(failure)
    const wrapper = await mountView()
    expect(stateProbe(wrapper).attributes('data-error')).toBe(loadMessage)
    vi.mocked(limitLadderApi.recomputeLimitLadder).mockRejectedValueOnce(failure)
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    const error = vi.spyOn(ElMessage, 'error')
    await wrapper.get('[data-testid="limit-ladder-recompute"]').trigger('click')
    await flushPromises()
    expect(error).toHaveBeenCalledWith(actionMessage)
    expect(stateProbe(wrapper).attributes('data-loading')).toBe('false')
  })

  it('403 转为无权限状态，不退化成普通可重试错误', async () => {
    vi.mocked(limitLadderApi.getLimitLadder).mockRejectedValue({
      response: { status: 403 },
      uiMessage: '无权查看连板天梯',
    })
    const wrapper = await mountView()

    expect(stateProbe(wrapper).attributes('data-forbidden')).toBe('true')
    expect(stateProbe(wrapper).attributes('data-error')).toBe('')
  })

  it('120 秒触发页面超时并停止后续请求', async () => {
    vi.mocked(limitLadderApi.getLimitLadder)
      .mockResolvedValue(pendingResult('command-1', 'task-1'))
    const wrapper = await mountView()

    await vi.advanceTimersByTimeAsync(120_000)
    await flushPromises()
    expect(stateProbe(wrapper).attributes('data-error')).toContain('计算任务等待超时')

    const callsAtTimeout = vi.mocked(limitLadderApi.getLimitLadder).mock.calls.length
    await vi.advanceTimersByTimeAsync(60_000)
    await flushPromises()
    expect(limitLadderApi.getLimitLadder).toHaveBeenCalledTimes(callsAtTimeout)
  })

  it('deadline 后到达的慢响应不能覆盖超时状态', async () => {
    const slowRequest = deferred<LimitLadderResult>()
    vi.mocked(limitLadderApi.getLimitLadder)
      .mockResolvedValueOnce(pendingResult('command-1', 'task-1'))
      .mockImplementationOnce(() => slowRequest.promise)
    const wrapper = await mountView()

    await vi.advanceTimersByTimeAsync(1_500)
    expect(limitLadderApi.getLimitLadder).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(118_500)
    expect(stateProbe(wrapper).attributes('data-error')).toContain('计算任务等待超时')

    slowRequest.resolve(readyResult())
    await flushPromises()
    expect(stateProbe(wrapper).attributes('data-business-code')).toBe('SNAPSHOT_PENDING')
    expect(stateProbe(wrapper).attributes('data-snapshot-status')).toBe('calculating')
    expect(stateProbe(wrapper).attributes('data-error')).toContain('计算任务等待超时')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(limitLadderApi.getLimitLadder).toHaveBeenCalledTimes(2)
  })

  it('同 command 的 task_id 变化不会重置页面 deadline', async () => {
    const slowRequest = deferred<LimitLadderResult>()
    vi.mocked(limitLadderApi.getLimitLadder)
      .mockResolvedValueOnce(pendingResult('command-1', 'task-1'))
      .mockResolvedValueOnce(pendingResult('command-1', 'task-2'))
      .mockImplementationOnce(() => slowRequest.promise)
    const wrapper = await mountView()

    await vi.advanceTimersByTimeAsync(119_999)
    expect(limitLadderApi.getLimitLadder).toHaveBeenCalledTimes(3)
    expect(stateProbe(wrapper).attributes('data-error')).toBe('')
    await vi.advanceTimersByTimeAsync(1)
    expect(stateProbe(wrapper).attributes('data-error')).toContain('计算任务等待超时')
  })

  it('后台反复创建新 command 也不能重置页面 120 秒 deadline', async () => {
    const slowRequest = deferred<LimitLadderResult>()
    vi.mocked(limitLadderApi.getLimitLadder)
      .mockResolvedValueOnce(pendingResult('command-1', 'task-1'))
      .mockResolvedValueOnce(pendingResult('command-2', 'task-2'))
      .mockImplementationOnce(() => slowRequest.promise)
    const wrapper = await mountView()

    await vi.advanceTimersByTimeAsync(120_000)
    expect(limitLadderApi.getLimitLadder).toHaveBeenCalledTimes(3)
    expect(stateProbe(wrapper).attributes('data-error')).toContain('计算任务等待超时')
  })
})
