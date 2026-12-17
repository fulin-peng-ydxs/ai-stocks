// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { defineComponent, h, KeepAlive, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import ElementPlus, { ElMessageBox } from 'element-plus'
import TradeLedgerWorkspace from '../TradeLedgerWorkspace.vue'
import TradeOperationEditor from '../TradeOperationEditor.vue'
import FixedDecimalInput from '../FixedDecimalInput.vue'
import AppControlRow from '@/components/AppControlRow.vue'
import { ledgerEventPayload, type LedgerContext } from '@/api/tradeLedger'
import { useAuthStore } from '@/stores/auth'
import { useStockSet } from '@/stores/stockSet'

const api = vi.hoisted(() => ({ context: vi.fn(), initialize: vi.fn(), submit: vi.fn(), preview: vi.fn(), history: vi.fn(), revision: vi.fn(), withdraw: vi.fn(), reset: vi.fn() }))
vi.mock('@/api/tradeLedger', async (original) => ({
  ...await original<typeof import('@/api/tradeLedger')>(),
  getLedgerContext: api.context, initializeLedger: api.initialize, resetLedger: api.reset,
  submitLedger: api.submit, previewLedger: api.preview, getLedgerHistory: api.history, getLedgerRevision: api.revision, withdrawLedger: api.withdraw,
}))
const version = { rule_id: 'r', version_no: 1, name: '趋势纪律', capital: '100000',
  stock_rules: [{ detail_id: 's', name: '趋势选股', enabled: true, display_order: 1, max_capital: null, content: null }],
  action_rules: [{ detail_id: 'a', name: '回踩买入', action_type: 'buy' as const, action_subtype: 'open_position', enabled: true, display_order: 1, content: null }] }
function context(extra: Partial<LedgerContext> = {}): LedgerContext {
  return { trade_date: '2026-10-23', account_revision: 1, initialized_on: '2026-10-23',
    can_edit: true, latest_trade_date: null, current_revision_no: 0, snapshot: null,
    rules: [version], opening_positions: [], opening_cash: null, positions: [], cash: null, ...extra,
    has_resettable_records: extra.has_resettable_records ?? extra.initialized_on !== null }
}
function mountWorkspace(props = {}, editorStub = true, navigation = { role: 'normal', permissions: [] as string[] }) {
  const pinia = createPinia()
  const auth = useAuthStore(pinia)
  auth.role = navigation.role
  auth.permissions = navigation.permissions
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/', component: { template: '<div />' } },
    { path: '/trade-discipline', component: { template: '<div />' } },
    { path: '/stocks/:code', name: 'stock-detail', component: { template: '<div />' } },
  ] })
  return mount(TradeLedgerWorkspace, { props: { mode: 'checkin', tradeDate: '2026-10-23', canSubmit: true, ...props },
    global: { plugins: [pinia, ElementPlus, router], directives: { permission: {} },
      stubs: { StockOptionSelect: true, TradeOperationEditor: editorStub, AppDatePicker: true, TradeDatePicker: true } } })
}
beforeEach(() => {
  vi.clearAllMocks()
  api.initialize.mockReset()
  api.reset.mockReset()
  api.context.mockResolvedValue(context())
  api.history.mockResolvedValue({ total: 0, list: [] })
  api.preview.mockResolvedValue({ trade_date: '2026-10-23', assessment: 'complied', events: [], positions: [],
    rules: [version], omissions: [], evaluations: [], peak_positions: 0 })
  api.submit.mockResolvedValue({})
})
describe('账户日结简化填报', () => {
  it.each([
    ['尚未初始化', { initialized_on: null, account_revision: 0, has_resettable_records: false }, false],
    ['重置后只剩账户修订号', { initialized_on: null, account_revision: 20, has_resettable_records: false }, false],
    ['只剩交易规则', { initialized_on: null, rules: [version], has_resettable_records: false }, false],
    ['空仓期初账户', { positions: [], has_resettable_records: true }, true],
    ['当前日期无持仓但有其他历史', { initialized_on: null, positions: [], has_resettable_records: true }, true],
  ] as const)('重置按钮按后端完整数据范围判断：%s', async (_name, extra, enabled) => {
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
    api.context.mockResolvedValue(context(extra as Partial<LedgerContext>))
    const wrapper = mountWorkspace({ mode: 'positions' })
    try {
      await flushPromises()
      const reset = wrapper.get('[data-testid="ledger-reset"]')
      expect(reset.attributes('disabled') === undefined).toBe(enabled)
      await reset.trigger('click')
      await flushPromises()
      expect(confirm).toHaveBeenCalledTimes(enabled ? 1 : 0)
      expect(api.reset).not.toHaveBeenCalled()
    } finally { wrapper.unmount(); confirm.mockRestore() }
  })

  it('持仓页重置须二次确认，取消不写入，成功后回到期初录入并通知摘要刷新', async () => {
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel').mockResolvedValue('confirm' as never)
    const wrapper = mountWorkspace({ mode: 'positions' })
    try {
      await flushPromises()
      const button = wrapper.get('[data-testid="ledger-reset"]')
      await button.trigger('click')
      await flushPromises()
      expect(api.reset).not.toHaveBeenCalled()
      api.reset.mockResolvedValue({ account_revision: 2 })
      api.context.mockResolvedValue(context({ initialized_on: null, account_revision: 2, can_edit: false }))
      await button.trigger('click')
      await flushPromises()
      expect(confirm).toHaveBeenCalledWith(expect.any(Function), '重置全部交易记录',
        expect.objectContaining({ confirmButtonType: 'danger', confirmButtonText: '确认重置' }))
      expect(api.reset).toHaveBeenCalledExactlyOnceWith(1)
      expect(wrapper.find('[data-testid="ledger-initialize"]').exists()).toBe(true)
      expect(wrapper.get('[data-testid="ledger-reset"]').attributes('disabled')).toBeDefined()
      expect(wrapper.emitted('submitted')).toHaveLength(1)
    } finally { wrapper.unmount(); confirm.mockRestore() }
  })

  it('重置失败进入待核对状态，无填报权限时隐藏重置入口', async () => {
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    api.reset.mockRejectedValue(new Error('账户已变化'))
    const wrapper = mountWorkspace({ mode: 'positions' })
    try {
      await flushPromises()
      await wrapper.get('[data-testid="ledger-reset"]').trigger('click')
      await flushPromises()
      expect(wrapper.text()).toContain('账户已变化')
      expect(wrapper.text()).toContain('重置结果待核对')
      expect(wrapper.find('[data-testid="ledger-initialize"]').exists()).toBe(false)
      expect(wrapper.emitted('submitted')).toBeUndefined()
      await wrapper.setProps({ canSubmit: false })
      expect(wrapper.find('[data-testid="ledger-reset"]').exists()).toBe(false)
    } finally { wrapper.unmount(); confirm.mockRestore() }
  })

  it('二次确认期间刷新账户使原重置确认失效', async () => {
    let accept!: () => void
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockImplementation(() => new Promise(resolve => {
      accept = () => resolve('confirm' as never)
    }))
    const wrapper = mountWorkspace({ mode: 'positions' })
    try {
      await flushPromises()
      await wrapper.get('[data-testid="ledger-reset"]').trigger('click')
      await (wrapper.vm as unknown as { load: () => Promise<void> }).load()
      accept()
      await flushPromises()
      expect(api.reset).not.toHaveBeenCalled()
    } finally { wrapper.unmount(); confirm.mockRestore() }
  })

  it('重置提交期间阻止重复点击和离开，失败后解除忙态', async () => {
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    let reject!: (reason: Error) => void
    api.reset.mockImplementation(() => new Promise((_resolve, fail) => { reject = fail }))
    const wrapper = mountWorkspace({ mode: 'positions' })
    try {
      await flushPromises()
      await wrapper.get('[data-testid="ledger-reset"]').trigger('click')
      await flushPromises()
      expect(wrapper.get('[data-testid="ledger-reset"]').classes()).toContain('is-loading')
      await wrapper.get('[data-testid="ledger-reset"]').trigger('click')
      expect(api.reset).toHaveBeenCalledTimes(1)
      expect(await (wrapper.vm as unknown as { requestLeave: () => Promise<boolean> }).requestLeave()).toBe(false)
      reject(new Error('网络中断'))
      await flushPromises()
      expect(wrapper.get('[data-testid="ledger-reset"]').classes()).not.toContain('is-loading')
    } finally { wrapper.unmount(); confirm.mockRestore() }
  })

  it('初始化请求只禁用重置按钮，不显示重置加载态', async () => {
    api.context.mockResolvedValue(context({ initialized_on: null, account_revision: 0, can_edit: false }))
    let finish!: (value: LedgerContext) => void
    api.initialize.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const wrapper = mountWorkspace({ mode: 'positions' })
    try {
      await flushPromises()
      await wrapper.findComponent({ name: 'ElCheckbox' }).setValue(true)
      const initialize = wrapper.findAll('button').find(button => button.text() === '确认期初持仓')!
      await initialize.trigger('click')
      await flushPromises()
      expect(api.initialize).toHaveBeenCalledTimes(1)
      expect(initialize.classes()).toContain('is-loading')
      const reset = wrapper.get('[data-testid="ledger-reset"]')
      expect(reset.attributes('disabled')).toBeDefined()
      expect(reset.classes()).not.toContain('is-loading')
      await reset.trigger('click')
      expect(api.reset).not.toHaveBeenCalled()
    } finally { finish(context()); await flushPromises(); wrapper.unmount() }
  })

  it.each([true, false])('重置超时后隐藏旧事实，只读核对恢复实际账户（已重置=%s）', async resetApplied => {
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    const held = context({ positions: [{ stock_code: '600000.SH', stock_name: '浦发银行',
      quantity: '100', available_quantity: '100', cost: '1000', rule_id: null, stock_rule_id: null }] })
    api.context.mockResolvedValue(held)
    api.reset.mockRejectedValue(Object.assign(new Error('timeout'), { isAxiosError: true, code: 'ECONNABORTED' }))
    const wrapper = mountWorkspace({ mode: 'positions' })
    try {
      await flushPromises()
      expect(wrapper.text()).toContain('浦发银行')
      await wrapper.get('[data-testid="ledger-reset"]').trigger('click')
      await flushPromises()
      expect(wrapper.text()).toContain('重置结果待核对')
      expect(wrapper.text()).not.toContain('浦发银行')
      expect(wrapper.text()).not.toContain('已提交持仓')
      expect(wrapper.emitted('records-uncertain')).toHaveLength(1)
      expect(api.context).toHaveBeenCalledTimes(1)
      expect(wrapper.get('[data-testid="ledger-reset"]').attributes('disabled')).toBeDefined()
      api.context.mockResolvedValue(resetApplied
        ? context({ initialized_on: null, account_revision: 2, can_edit: false }) : held)
      await wrapper.findAll('button').find(button => button.text() === '核对账户状态')!.trigger('click')
      await flushPromises()
      expect(api.context).toHaveBeenCalledTimes(2)
      expect(api.reset).toHaveBeenCalledTimes(1)
      expect(wrapper.emitted('submitted')).toHaveLength(1)
      expect(wrapper.text()).not.toContain('重置结果待核对')
      expect(wrapper.find('[data-testid="ledger-initialize"]').exists()).toBe(resetApplied)
      if (!resetApplied) expect(wrapper.text()).toContain('浦发银行')
    } finally { wrapper.unmount(); confirm.mockRestore() }
  })

  it('核对请求失败继续隐藏旧记录，再次核对不重发删除请求', async () => {
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    api.reset.mockRejectedValue(new Error('网络中断'))
    const wrapper = mountWorkspace({ mode: 'positions' })
    try {
      await flushPromises()
      await wrapper.get('[data-testid="ledger-reset"]').trigger('click')
      await flushPromises()
      api.context.mockRejectedValue(new Error('仍然离线'))
      await wrapper.findAll('button').find(button => button.text() === '核对账户状态')!.trigger('click')
      await flushPromises()
      expect(wrapper.text()).toContain('重置结果待核对')
      expect(wrapper.text()).toContain('仍然离线')
      expect(wrapper.find('[data-testid="ledger-initialize"]').exists()).toBe(false)
      expect(wrapper.emitted('submitted')).toBeUndefined()
      api.context.mockResolvedValue(context({ initialized_on: null, account_revision: 2 }))
      await wrapper.findAll('button').find(button => button.text() === '核对账户状态')!.trigger('click')
      await flushPromises()
      expect(wrapper.find('[data-testid="ledger-initialize"]').exists()).toBe(true)
      expect(api.reset).toHaveBeenCalledTimes(1)
    } finally { wrapper.unmount(); confirm.mockRestore() }
  })

  it('确认等待期参与离开保护，离开先取消确认且不发送重置请求', async () => {
    let accept!: () => void
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockImplementation(() => new Promise(resolve => {
      accept = () => resolve('confirm' as never)
    }))
    const wrapper = mountWorkspace({ mode: 'positions' })
    try {
      await flushPromises()
      await wrapper.get('[data-testid="ledger-reset"]').trigger('click')
      const exposed = wrapper.vm as unknown as { isDirty: () => boolean; requestLeave: () => Promise<boolean> }
      expect(exposed.isDirty()).toBe(true)
      expect(await exposed.requestLeave()).toBe(true)
      expect(exposed.isDirty()).toBe(false)
      accept()
      await flushPromises()
      expect(api.reset).not.toHaveBeenCalled()
    } finally { wrapper.unmount(); confirm.mockRestore() }
  })

  it.each([{ mode: 'history' as const }, { canSubmit: false }])('确认期间上下文变化废弃原确认（%o）', async changes => {
    let accept!: () => void
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockImplementation(() => new Promise(resolve => {
      accept = () => resolve('confirm' as never)
    }))
    const wrapper = mountWorkspace({ mode: 'positions' })
    try {
      await flushPromises()
      await wrapper.get('[data-testid="ledger-reset"]').trigger('click')
      await wrapper.setProps(changes)
      accept()
      await flushPromises()
      expect(api.reset).not.toHaveBeenCalled()
    } finally { wrapper.unmount(); confirm.mockRestore() }
  })

  it('KeepAlive停用后迟到的确认失效，再激活后必须重新确认', async () => {
    const decisions: (() => void)[] = []
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockImplementation(() => new Promise(resolve => {
      decisions.push(() => resolve('confirm' as never))
    }))
    const visible = ref(true)
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { template: '<div />' } }] })
    const Host = defineComponent({ setup: () => () => h(KeepAlive, null, { default: () => visible.value
      ? h(TradeLedgerWorkspace, { mode: 'positions', tradeDate: '2026-10-23', canSubmit: true }) : h('div', '其他页面') }) })
    const wrapper = mount(Host, { global: { plugins: [createPinia(), ElementPlus, router], directives: { permission: {} },
      stubs: { StockOptionSelect: true, TradeOperationEditor: true, TradeDatePicker: true } } })
    try {
      await flushPromises()
      await wrapper.get('[data-testid="ledger-reset"]').trigger('click')
      visible.value = false
      await flushPromises()
      decisions[0]!()
      await flushPromises()
      expect(api.reset).not.toHaveBeenCalled()
      visible.value = true
      await flushPromises()
      api.reset.mockResolvedValue({ account_revision: 2 })
      await wrapper.get('[data-testid="ledger-reset"]').trigger('click')
      decisions[1]!()
      await flushPromises()
      expect(api.reset).toHaveBeenCalledTimes(1)
    } finally { wrapper.unmount(); confirm.mockRestore() }
  })

  it('首次加载中的空账户工作区不触发未保存拦截', async () => {
    let finish!: (value: LedgerContext) => void
    api.context.mockReturnValue(new Promise<LedgerContext>(resolve => { finish = resolve }))
    const confirm = vi.spyOn(ElMessageBox, 'confirm')
    const wrapper = mountWorkspace()
    try {
      const exposed = wrapper.vm as unknown as { isDirty: () => boolean; requestLeave: () => Promise<boolean> }
      expect(exposed.isDirty()).toBe(false)
      expect(await exposed.requestLeave()).toBe(true)
      expect(confirm).not.toHaveBeenCalled()
    } finally {
      finish(context())
      await flushPromises()
      wrapper.unmount()
      confirm.mockRestore()
    }
  })

  it('真实成交输入在父子装配后自动计算金额并保留后续费用更新', async () => {
    api.context.mockResolvedValue(context({ rules: [{ ...version, stock_rules: [
      ...version.stock_rules, { ...version.stock_rules[0]!, detail_id: 'second', name: '第二选股' },
    ] }] }))
    const wrapper = mountWorkspace({}, false)
    try {
      await flushPromises()
      await wrapper.get('button[aria-label="添加买入操作"]').trigger('click')
      const editor = wrapper.getComponent(TradeOperationEditor)
      editor.getComponent({ name: 'AppSelect' }).vm.$emit('update:modelValue', 's')
      await flushPromises()
      const inputs = editor.findAll('.operation-field--amount input')
      expect(inputs).toHaveLength(4)
      await inputs[0]!.setValue('10.1234')
      await inputs[1]!.setValue('3')
      await inputs[3]!.setValue('0.50')
      expect((inputs[2]!.element as HTMLInputElement).value).toBe('30.37')
      expect(editor.props('modelValue')[0]).toMatchObject({ price: '10.1234', quantity: '3',
        amount: '30.37', amount_mode: 'auto', fee: '0.50' })
      await inputs[2]!.setValue('30.38')
      editor.getComponent({ name: 'AppSelect' }).vm.$emit('update:modelValue', 'second')
      await flushPromises()
      expect((inputs[2]!.element as HTMLInputElement).value).toBe('30.38')
      expect(editor.props('modelValue')[0]).toMatchObject({ amount_mode: 'manual', stock_rule_id: 'second' })
    } finally { wrapper.unmount() }
  })

  it('已提交预览完整展示两套规则及各自遗漏，默认没有禁用编辑表单', async () => {
    const second = { ...version, rule_id: 'second', name: '投资-股息分红' }
    const snapshot: NonNullable<LedgerContext['snapshot']> = {
      trade_date: '2026-10-23', events: [], positions: [], opening_positions: [],
      rules: [version, second], omissions: [
        { kind: 'missed_buy', stock_code: '600356.SH', stock_name: '恒丰纸业', rule_id: 'r' },
        { kind: 'missed_sell', stock_code: '600873.SH', stock_name: '梅花生物', rule_id: 'second' },
      ], evaluations: ['r', 'second'].map(rule_id => ({ rule_id, rule_name: rule_id,
        assessment: 'breached', complete: true, issues: [], warnings: [] })),
      assessment: 'breached', complete: true, peak_positions: 2, buy_amount: '0', sell_amount: '0',
      fee: '0', net_outflow: '0', cash: null, realized_pnl: null, review_note: null,
    }
    api.context.mockResolvedValue(context({ rules: [version, second], snapshot, current_revision_no: 2 }))
    const wrapper = mountWorkspace()
    try {
      await flushPromises()
      const groups = wrapper.findAll('[data-testid="ledger-rule-record"]')
      expect(groups).toHaveLength(2)
      expect(groups[0]!.text()).toContain('恒丰纸业')
      expect(groups[0]!.text()).not.toContain('梅花生物')
      expect(groups[1]!.text()).toContain('投资-股息分红')
      expect(groups[1]!.text()).toContain('应卖未卖')
      expect(groups[1]!.text()).toContain('梅花生物')
      expect(groups.every(group => group.text().includes('未履约'))).toBe(true)
      expect(wrapper.findComponent(TradeOperationEditor).exists()).toBe(false)
      expect(wrapper.find('textarea').exists()).toBe(false)
      const toolbar = wrapper.get('[role="toolbar"][aria-label="当日记录操作"]')
      expect(toolbar.get('.app-tab-toolbar__actions').findAll('button').map(button => button.text()))
        .toEqual(['修正最新记录', '撤回最新日结'])
      expect(toolbar.get('.app-tab-toolbar__description').text()).toContain('r2')
      expect(toolbar.get('.app-tab-toolbar__description').find('button').exists()).toBe(false)
      await wrapper.findAll('button').find(button => button.text() === '修正最新记录')!.trigger('click')
      expect(wrapper.findComponent(TradeOperationEditor).props('disabled')).toBe(false)
      expect(wrapper.get('.ledger-primary .ledger-assessment').findAll('[data-testid="ledger-rule-record"]')).toHaveLength(2)
      expect(wrapper.get('.ledger-assessment > header').text()).toBe('已保存的核对结果')
      expect(wrapper.get('.ledger-assessment').classes()).toContain('is-panel-bordered')
      expect(wrapper.get('.ledger-assessment').findAll('[data-testid="ledger-rule-record"]').every(record => record.classes().includes('is-borderless'))).toBe(true)
      expect(wrapper.get('.ledger-supplements').find('[data-testid="ledger-record"]').exists()).toBe(false)
      expect(toolbar.find('button').exists()).toBe(false)
      const footer = wrapper.get('.app-workspace-pane__footer')
      expect(footer.findAll('button').map(button => button.text())).toEqual(['取消修正', '提交修正'])
      expect(footer.findAll('button')[1]!.attributes('disabled')).toBeDefined()
      await footer.findAll('button')[0]!.trigger('click')
      await flushPromises()
      expect(wrapper.findComponent(TradeOperationEditor).exists()).toBe(false)
      expect(wrapper.findAll('[data-testid="ledger-rule-record"]')).toHaveLength(2)
      expect(wrapper.find('.app-workspace-pane__footer').exists()).toBe(false)
      expect(api.submit).not.toHaveBeenCalled()
    } finally { wrapper.unmount() }
  })
  it('遗漏和持仓调整选股保留接口ST状态，不在父组件重建时丢失', async () => {
    const wrapper = mountWorkspace()
    const stock = { code: '600356.SH', name: '恒丰纸业', board: '主板', industry: '造纸',
      is_st: false, st_as_of_date: '2026-10-23' }
    try {
      await flushPromises()
      for (const label of ['添加遗漏事项', '记录持仓调整']) {
        await wrapper.findAll('button').find(button => button.text() === label)!.trigger('click')
      }
      const selectors = wrapper.findAllComponents({ name: 'StockOptionSelect' })
      for (const selector of selectors) selector.vm.$emit('update:modelValue', stock)
      await flushPromises()
      expect(selectors).toHaveLength(2)
      for (const selector of selectors) expect(selector.props('modelValue')).toEqual(stock)
      expect(api.submit).not.toHaveBeenCalled()
    } finally { wrapper.unmount() }
  })

  it('重新打开遗漏按交易日回填ST状态，切换日期清除旧结果', async () => {
    const snapshot: NonNullable<LedgerContext['snapshot']> = {
      trade_date: '2026-10-23', events: [], positions: [], opening_positions: [],
      omissions: [{ kind: 'missed_buy', stock_code: '600356.SH', stock_name: '恒丰纸业', rule_id: 'r' }],
      rules: [version], assessment: 'breached', complete: true, peak_positions: 0,
      buy_amount: '0', sell_amount: '0', fee: '0', net_outflow: '0', cash: null,
      realized_pnl: null, review_note: null, evaluations: [],
    }
    const stock = { code: '600356.SH', name: '恒丰纸业', board: null, industry: null,
      is_st: false, st_as_of_date: '2026-10-23' }
    api.context.mockResolvedValue(context({ snapshot, stock_options: [stock] }))
    const wrapper = mountWorkspace()
    try {
      await flushPromises()
      expect(wrapper.findComponent({ name: 'StockOptionSelect' }).exists()).toBe(false)
      await wrapper.findAll('button').find(button => button.text() === '修正最新记录')!.trigger('click')
      expect(wrapper.findComponent({ name: 'StockOptionSelect' }).props('modelValue')).toEqual(stock)
      api.context.mockResolvedValue(context({ trade_date: '2026-10-26',
        snapshot: { ...snapshot, trade_date: '2026-10-26' },
        stock_options: [{ ...stock, is_st: true, st_as_of_date: '2026-10-26' }] }))
      await wrapper.setProps({ tradeDate: '2026-10-26' })
      await flushPromises()
      await wrapper.findAll('button').find(button => button.text() === '修正最新记录')!.trigger('click')
      expect(wrapper.findComponent({ name: 'StockOptionSelect' }).props('modelValue')).toMatchObject({
        is_st: true, st_as_of_date: '2026-10-26',
      })
    } finally { wrapper.unmount() }
  })
  it('部分规则快捷确认后，未确认项显示待打卡且可继续填写当日记录', async () => {
    const second = { ...version, rule_id: 'second', name: '分红纪律' }
    const partial: NonNullable<LedgerContext['snapshot']> = {
      trade_date: '2026-10-23', events: [], positions: [], opening_positions: [], omissions: [],
      rules: [version, second], confirmed_rule_ids: ['r'], assessment: null, complete: false,
      peak_positions: 0, buy_amount: '0', sell_amount: '0', fee: '0', net_outflow: '0',
      cash: null, realized_pnl: null, review_note: null,
      evaluations: [
        { rule_id: 'r', rule_name: version.name, assessment: 'complied', complete: true,
          confirmed: true, issues: [], warnings: [] },
        { rule_id: 'second', rule_name: second.name, assessment: null, complete: false,
          confirmed: false, issues: [], warnings: [] },
      ],
    }
    api.context.mockResolvedValue(context({ snapshot: partial, rules: [version, second],
      latest_trade_date: '2026-10-23', current_revision_no: 1 }))
    const wrapper = mountWorkspace({ preferredRuleId: 'second' })
    try {
      await flushPromises()
      expect(wrapper.text()).toContain('待打卡')
      expect(wrapper.findComponent(TradeOperationEditor).exists()).toBe(false)
      await wrapper.findAll('button').find(button => button.text() === '继续填写当日记录')!.trigger('click')
      expect(wrapper.findComponent(TradeOperationEditor).props('disabled')).toBe(false)
      expect(wrapper.findComponent(TradeOperationEditor).props('version').rule_id).toBe('second')
      expect(api.submit).not.toHaveBeenCalled()
    } finally { wrapper.unmount() }
  })

  it.each(['代码', '股票名称'])('持仓%s跳转个股详情，集合去重且保留持仓日期的返回入口', async column => {
    const position = { stock_code: '600873.SH', stock_name: '梅花生物', quantity: '400',
      available_quantity: '400', cost: '4000', market_value: '4000', unrealized_pnl: '0',
      quote_date: '2026-10-23', rule_id: 'r', stock_rule_id: 's' }
    api.context.mockResolvedValue(context({ positions: [position,
      { ...position, stock_rule_id: 'another-group' },
      { ...position, stock_code: '600356.SH', stock_name: '恒丰纸业' },
    ] }))
    const wrapper = mountWorkspace({ mode: 'positions' }, true, { role: 'normal', permissions: ['stocks:view'] })
    try {
      await flushPromises()
      const links = wrapper.findAll('a[href="/stocks/600356.SH"]')
      expect(links.map(link => link.text())).toEqual(['600356.SH', '恒丰纸业'])
      await links[column === '代码' ? 0 : 1]!.trigger('click')
      await flushPromises()
      expect(wrapper.vm.$router.currentRoute.value.path).toBe('/stocks/600356.SH')
      const collection = useStockSet(wrapper.vm.$pinia)
      expect(collection.items).toEqual([
        { code: '600873.SH', name: '梅花生物' }, { code: '600356.SH', name: '恒丰纸业' },
      ])
      expect(collection.returnPath).toBe('/trade-discipline?tab=positions&trade_date=2026-10-23')
      expect(collection.label).toBe('交易纪律持仓')
      expect(api.submit).not.toHaveBeenCalled()
    } finally { wrapper.unmount() }
  })

  it('没有个股查看权限时保持普通文字，授权变化即时更新链接', async () => {
    api.context.mockResolvedValue(context({ positions: [{ stock_code: '600873.SH', stock_name: '梅花生物',
      quantity: '400', available_quantity: '400', cost: null, market_value: null, unrealized_pnl: null,
      quote_date: null, rule_id: 'r', stock_rule_id: 's' }] }))
    const wrapper = mountWorkspace({ mode: 'positions' })
    try {
      await flushPromises()
      expect(wrapper.findAll('a[href^="/stocks/"]')).toHaveLength(0)
      expect(wrapper.text()).toContain('600873.SH')
      expect(wrapper.text()).toContain('梅花生物')
      const auth = useAuthStore(wrapper.vm.$pinia)
      auth.permissions = ['stocks:view']
      await flushPromises()
      expect(wrapper.findAll('a[href="/stocks/600873.SH"]')).toHaveLength(2)
      auth.permissions = []
      auth.role = 'system'
      await flushPromises()
      expect(wrapper.findAll('a[href="/stocks/600873.SH"]')).toHaveLength(2)
      auth.role = 'normal'
      await flushPromises()
      expect(wrapper.findAll('a[href^="/stocks/"]')).toHaveLength(0)
    } finally { wrapper.unmount() }
  })

  it('移除手动核对按钮后，完整成交仍自动预览且可直接提交', async () => {
    vi.useFakeTimers()
    const wrapper = mountWorkspace()
    try {
      await flushPromises()
      expect(wrapper.get('.app-workspace-pane__footer').findAll('button')).toHaveLength(1)
      expect(wrapper.text()).not.toContain('核对持仓与规则')
      wrapper.findComponent(TradeOperationEditor).vm.$emit('update:modelValue', [{
        event_id: 'auto-preview', stock_code: '600000.SH', stock_name_snapshot: '浦发银行', side: 'buy',
        stock_rule_id: 's', action_rule_id: 'a', price: '10', quantity: '100', amount: '1000',
        fee: '5', operated_at: '2026-10-23T10:00:00', note: null, display_order: 1,
      }])
      await flushPromises()
      await vi.advanceTimersByTimeAsync(700)
      await flushPromises()
      expect(api.preview).toHaveBeenCalledTimes(1)
      expect(api.preview.mock.calls[0][0].events[0]).toMatchObject({ price: '10', quantity: '100', fee: '5' })
      expect(wrapper.get('.ledger-assessment > header').text()).toBe('预计核对结果')
      expect(wrapper.get('.ledger-assessment').findComponent({ name: 'TradeLedgerRecord' }).props('borderPlacement')).toBe('none')
      expect(api.submit).not.toHaveBeenCalled()
      await wrapper.get('.app-workspace-pane__footer button').trigger('click')
      await flushPromises()
      expect(api.submit).toHaveBeenCalledTimes(1)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })
  it('只展示累计盈亏并按正负着色，不误用剩余持仓浮盈亏', async () => {
    api.context.mockResolvedValue(context({ positions: [
      ...['45.00', '-45.00', '0.00', null].map((pnl, index) => ({ stock_code: `60000${index}.SH`,
        stock_name: `股票${index}`, quantity: '100', available_quantity: '100', cost: '1000',
        market_value: '1000', total_pnl: pnl, unrealized_pnl: '999.00', quote_date: '2026-10-23', rule_id: 'r', stock_rule_id: 's' })),
    ] }))
    const wrapper = mountWorkspace({ mode: 'positions' })
    try {
      await flushPromises()
      expect(wrapper.get('.up').text()).toBe('+45.00')
      expect(wrapper.get('.down').text()).toBe('-45.00')
      expect(wrapper.get('.muted').text()).toBe('数据不完整')
      expect(wrapper.findAll('.up, .down')).toHaveLength(2)
      const headers = wrapper.findAll('th.is-right')
      expect(headers.map(node => node.find('.app-table-column-header__label').text())).toEqual([
        '数量', '可卖数量', '总成本', '市值', '累计盈亏',
      ])
      expect(wrapper.text()).not.toContain('999.00')
      expect(wrapper.text()).not.toContain('浮动盈亏')
      expect(headers.slice(2).map(node => node.find('.app-table-column-header__meta').text())).toEqual(['元', '元', '元'])
    } finally { wrapper.unmount() }
  })
  it('累计亏损展示东方环宇完整买卖结果，合并持仓保留全部规则归属', async () => {
    api.context.mockResolvedValue(context({ rules: [version, { ...version, rule_id: 'second', name: '分红纪律' }],
      positions: [{ stock_code: '603706.SH', stock_name: '东方环宇', quantity: '100',
        available_quantity: '100', cost: '2432.25', market_value: '2154.00',
        unrealized_pnl: '-278.25', total_pnl: '-1070.00', quote_date: '2026-11-20',
        rule_id: null, stock_rule_id: null, rule_ids: ['r', 'second'] }] }))
    const wrapper = mountWorkspace({ mode: 'positions' })
    try {
      await flushPromises()
      expect(wrapper.get('.down').text()).toBe('-1,070.00')
      expect(wrapper.text()).not.toContain('-278.25')
      expect(wrapper.text()).toContain('趋势纪律、分红纪律')
    } finally { wrapper.unmount() }
  })
  it.each(['cancel', 'success', 'failure', 'stale'] as const)('撤回确认使用统一弹窗，%s 分支不遗留抽屉或丢失失败反馈', async outcome => {
    const snapshot: NonNullable<LedgerContext['snapshot']> = { trade_date: '2026-10-23', events: [], positions: [],
      opening_positions: [], omissions: [], rules: [version], assessment: 'complied', complete: true,
      peak_positions: 0, buy_amount: '0', sell_amount: '0', fee: '0', net_outflow: '0',
      cash: null, realized_pnl: null, review_note: null, evaluations: [] }
    api.context.mockResolvedValue(context({ snapshot, latest_trade_date: '2026-10-23', current_revision_no: 1 }))
    const confirm = vi.spyOn(ElMessageBox, 'confirm')
    let finishConfirmation: (() => void) | undefined
    if (outcome === 'cancel') confirm.mockRejectedValue('cancel')
    else if (outcome === 'stale') confirm.mockImplementation(() => new Promise(resolve => { finishConfirmation = () => resolve('confirm' as never) }))
    else confirm.mockResolvedValue('confirm' as never)
    if (outcome === 'failure') api.withdraw.mockRejectedValue(new Error('账户已变化，请刷新后重试'))
    else api.withdraw.mockResolvedValue({})
    const wrapper = mountWorkspace()
    try {
      await flushPromises()
      await wrapper.findAll('button').find(node => node.text() === '撤回最新日结')!.trigger('click')
      await flushPromises()
      if (outcome === 'stale') {
        await wrapper.setProps({ tradeDate: '2026-10-26' })
        await flushPromises()
        finishConfirmation!()
        await flushPromises()
      }
      expect(confirm).toHaveBeenCalledWith(expect.any(Function), '撤回最新日结', expect.objectContaining({
        confirmButtonText: '确认撤回', cancelButtonText: '取消', confirmButtonType: 'danger', closeOnClickModal: false,
      }))
      expect(wrapper.findAllComponents({ name: 'AppDetailDrawer' }).some(drawer => drawer.attributes('title') === '撤回最新日结')).toBe(false)
      if (outcome === 'cancel' || outcome === 'stale') expect(api.withdraw).not.toHaveBeenCalled()
      else { expect(api.withdraw).toHaveBeenCalledTimes(1); expect(api.withdraw).toHaveBeenCalledWith('2026-10-23', 1) }
      if (outcome === 'success') expect(wrapper.emitted('submitted')).toHaveLength(1)
      if (outcome === 'failure') {
        expect(wrapper.text()).toContain('账户已变化，请刷新后重试')
        expect(wrapper.emitted('submitted')).toBeUndefined()
        expect(wrapper.findAll('button').find(node => node.text() === '撤回最新日结')!.attributes('disabled')).toBeUndefined()
      }
    } finally {
      confirm.mockRestore()
      wrapper.unmount()
    }
  })
  it('空白草稿不作为已录成交，唯一候选默认选中，关联只追加核对不重复记账', async () => {
    const second = { ...version, rule_id: 'second', name: '第二套规则' }
    api.context.mockResolvedValue(context({ rules: [version, second] }))
    const wrapper = mountWorkspace()
    await flushPromises()
    const firstEditor = wrapper.findComponent(TradeOperationEditor)
    const draft = { event_id: 'one-fill', stock_code: '', stock_name_snapshot: '', side: 'buy',
      stock_rule_id: 's', action_rule_id: 'a', price: '10', quantity: '100', amount: '1000',
      fee: '0', operated_at: '2026-10-23T10:00:00', note: null, display_order: 1 }
    firstEditor.vm.$emit('update:modelValue', [draft])
    const target = wrapper.get('.ledger-entry-context').findComponent({ name: 'AppSelect' })
    target.vm.$emit('update:modelValue', 'second')
    target.vm.$emit('change', 'second')
    await flushPromises()
    expect(wrapper.find('[data-testid="ledger-link-trade-row"]').exists()).toBe(false)
    firstEditor.vm.$emit('update:modelValue', [{ ...draft, stock_code: '600000.SH', stock_name_snapshot: '浦发银行' }])
    await flushPromises()
    const row = wrapper.get('[data-testid="ledger-link-trade-row"]')
    expect(row.findComponent({ name: 'ElSelect' }).props('modelValue')).toBe('one-fill')
    expect(row.text()).toContain('浦发银行 · 买入 · 10:00:00')
    await row.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="ledger-link-trade-row"]').exists()).toBe(false)
    const secondEditor = wrapper.findAllComponents(TradeOperationEditor).find(editor => editor.props('version').rule_id === 'second')!
    expect(secondEditor.props('modelValue')).toEqual([expect.objectContaining({ event_id: 'one-fill', linked: true })])
    await wrapper.findAll('button').find(node => node.text() === '提交当日记录')!.trigger('click')
    await flushPromises()
    const events = api.submit.mock.calls[0][0].events
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ event_id: 'one-fill', rule_id: 'r', rule_checks: [expect.objectContaining({ rule_id: 'second' })] })
    wrapper.unmount()
  })
  it('多个成交不擅自选择，移除选中成交后清理失效引用', async () => {
    api.context.mockResolvedValue(context({ rules: [version, { ...version, rule_id: 'second', name: '第二套规则' }] }))
    const wrapper = mountWorkspace({ preferredRuleId: 'second' })
    await flushPromises()
    const target = wrapper.get('.ledger-entry-context').findComponent({ name: 'AppSelect' })
    target.vm.$emit('update:modelValue', 'r')
    target.vm.$emit('change', 'r')
    const editor = wrapper.findComponent(TradeOperationEditor)
    const draft = { event_id: 'one', stock_code: '600000.SH', stock_name_snapshot: '浦发银行', side: 'buy',
      stock_rule_id: 's', action_rule_id: 'a', price: '10', quantity: '100', amount: '1000',
      fee: '0', operated_at: '2026-10-23T10:00:00', note: null, display_order: 1 }
    const other = { ...draft, event_id: 'two', display_order: 2 }
    editor.vm.$emit('update:modelValue', [draft, other])
    await flushPromises()
    const source = () => wrapper.get('[data-testid="ledger-link-trade-row"]').findComponent({ name: 'AppSelect' })
    expect(source().findComponent({ name: 'ElSelect' }).props('modelValue')).toBe('')
    source().vm.$emit('update:modelValue', 'one')
    await flushPromises()
    editor.vm.$emit('update:modelValue', [other])
    await flushPromises()
    expect(source().findComponent({ name: 'ElSelect' }).props('modelValue')).toBe('two')
    editor.vm.$emit('update:modelValue', [])
    await flushPromises()
    expect(wrapper.find('[data-testid="ledger-link-trade-row"]').exists()).toBe(false)
    wrapper.unmount()
  })
  it('摘要与日期共用顶部工具行，规则选择归入左侧成交面板且切换保留已有编辑器', async () => {
    api.context.mockResolvedValue(context({ rules: [version, { ...version, rule_id: 'second', name: '第二套规则' }] }))
    const wrapper = mountWorkspace()
    await flushPromises()
    const toolbar = wrapper.get('.app-workspace-pane__toolbar')
    expect(toolbar.findComponent({ name: 'TradeDatePicker' }).exists()).toBe(true)
    expect(toolbar.get('.ledger-summary').text()).toContain('期初持仓 0 只')
    expect(toolbar.findComponent({ name: 'AppSelect' }).exists()).toBe(false)
    const selector = wrapper.get('.ledger-entry-context').findComponent({ name: 'AppSelect' })
    expect(selector.exists()).toBe(true)
    expect(selector.findComponent({ name: 'ElSelect' }).props('emptyValues')).toEqual([null, undefined])
    selector.vm.$emit('update:modelValue', 'second')
    await flushPromises()
    selector.vm.$emit('change', 'second')
    await flushPromises()
    expect(wrapper.findAllComponents(TradeOperationEditor).map(editor => editor.props('version').rule_id)).toContain('second')
    expect(wrapper.find('.ledger-primary [data-testid="ledger-trades-panel"] .ledger-entry-context').exists()).toBe(true)
    expect(wrapper.findAllComponents(TradeOperationEditor).every(editor => editor.props('borderPlacement') === 'none')).toBe(true)
    wrapper.unmount()
  })
  it.each([
    ['未初始化', {}, { initialized_on: null }],
    ['持仓页', { mode: 'positions' }, {}],
    ['历史只读', {}, { can_edit: false }],
    ['无填报权限', { canSubmit: false }, {}],
  ])('%s不显示填写区操作规则入口', async (_name, props, extra) => {
    api.context.mockResolvedValue(context(extra))
    const wrapper = mountWorkspace(props)
    await flushPromises()
    expect(wrapper.find('.ledger-entry-context [aria-label="操作适用规则"]').exists()).toBe(false)
    expect(wrapper.find('.app-workspace-pane__footer').exists()).toBe(false)
    wrapper.unmount()
  })
  it('没有遗漏和调整时不渲染空框，新增后展开字段，删除后收起', async () => {
    const wrapper = mountWorkspace()
    await flushPromises()
    const panels = () => wrapper.findAllComponents({ name: 'TradeDisciplineSectionPanel' })
      .filter(panel => ['漏买漏卖', '持仓与资金调整'].includes(panel.props('title')))
    expect(panels()).toHaveLength(2)
    expect(panels().every(panel => !panel.find('[data-testid="trade-discipline-section-body"]').exists())).toBe(true)
    const addOmission = wrapper.findAll('button').find(node => node.text() === '添加遗漏事项')!
    await addOmission.trigger('click')
    await addOmission.trigger('click')
    const omissionRows = () => wrapper.findAll('[data-testid="ledger-omission-row"]')
    expect(omissionRows().map(row => row.find('.el-form-item__label').text())).toEqual(['事项 1', '事项 2'])
    omissionRows()[1]!.findComponent({ name: 'AppSelect' }).vm.$emit('update:modelValue', 'missed_sell')
    await flushPromises()
    await wrapper.get('[data-testid="ledger-omission-row"] button').trigger('click')
    expect(omissionRows()).toHaveLength(1)
    expect(omissionRows()[0]!.find('.el-form-item__label').text()).toBe('事项 1')
    expect(omissionRows()[0]!.findComponent({ name: 'AppSelect' }).findComponent({ name: 'ElSelect' }).props('modelValue')).toBe('missed_sell')
    await omissionRows()[0]!.get('button').trigger('click')
    expect(panels().every(panel => !panel.find('[data-testid="trade-discipline-section-body"]').exists())).toBe(true)
    wrapper.unmount()
  })
  it('遗漏和调整行共用表单尺寸，删除只移除对应记录', async () => {
    const wrapper = mountWorkspace()
    await flushPromises()
    for (const label of ['添加遗漏事项', '记录持仓调整', '记录资金变动']) {
      await wrapper.findAll('button').find(node => node.text() === label)!.trigger('click')
    }
    const rows = wrapper.findAllComponents(AppControlRow).filter(row => row.attributes('data-testid')?.startsWith('ledger-'))
    expect(rows).toHaveLength(3)
    for (const row of rows) {
      expect(row.attributes('data-control-row')).toBe('default')
      expect(row.props('align')).toBe('start')
    }
    expect(wrapper.find('[aria-label="删除调整 1"]').exists()).toBe(true)
    await rows[0]!.find('button').trigger('click')
    expect(wrapper.find('[data-testid="ledger-omission-row"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="ledger-adjustment-row"]')).toHaveLength(2)
    await wrapper.get('[aria-label="删除调整 1"]').trigger('click')
    expect(wrapper.findAll('[data-testid="ledger-adjustment-row"]')).toHaveLength(1)
    wrapper.unmount()
  })
  it('修正持仓调整数量时丢弃旧派生成本，送股切换也清除旧成本和减少方向', async () => {
    expect(ledgerEventPayload({ event_id: 'adjust', kind: 'position', rule_id: null,
      cost_price: '10', quantity: '200', amount: '1000' } as never).amount).toBeNull()
    const wrapper = mountWorkspace()
    await flushPromises()
    await wrapper.findAll('button').find(node => node.text() === '记录持仓调整')!.trigger('click')
    const formItem = (label: string) => wrapper.findAllComponents({ name: 'ElFormItem' }).find(node => node.props('label') === label)
    formItem('成本价（元/股，选填）')!.findComponent(FixedDecimalInput).vm.$emit('update:modelValue', '10')
    formItem('变动')!.findComponent({ name: 'AppSelect' }).vm.$emit('update:modelValue', 'sell')
    const category = formItem('调整类别')!.findComponent({ name: 'AppSelect' })
    category.vm.$emit('update:modelValue', 'bonus')
    category.vm.$emit('change', 'bonus')
    await flushPromises()
    expect(formItem('变动')).toBeUndefined()
    expect(formItem('成本价（元/股，选填）')).toBeUndefined()
    await wrapper.findAll('button').find(node => node.text() === '提交当日记录')!.trigger('click')
    await flushPromises()
    expect(api.submit.mock.calls[0][0].events[0]).toMatchObject({ side: 'buy', cost_price: null, amount: null })
    wrapper.unmount()
  })
  it('期初成本价随数量自动计算总成本，清空不当作零，提交原始单价', async () => {
    api.context.mockResolvedValue(context({ initialized_on: null, account_revision: 0 }))
    api.initialize.mockRejectedValue(new Error('保留草稿'))
    const wrapper = mountWorkspace()
    await flushPromises()
    await wrapper.findAll('button').find(node => node.text() === '添加期初股票')!.trigger('click')
    wrapper.findComponent({ name: 'StockOptionSelect' }).vm.$emit('update:modelValue', { code: '600000.SH', name: '浦发银行' })
    const inputs = wrapper.findAllComponents(FixedDecimalInput)
    inputs[0]!.vm.$emit('update:modelValue', '3')
    inputs[1]!.vm.$emit('update:modelValue', '10.1234')
    await flushPromises()
    expect(wrapper.text()).toContain('总成本：30.37 元')
    inputs[0]!.vm.$emit('update:modelValue', '6')
    await flushPromises()
    expect(wrapper.text()).toContain('总成本：60.74 元')
    inputs[1]!.vm.$emit('update:modelValue', null)
    await flushPromises()
    expect(wrapper.text()).toContain('总成本：未录入')
    inputs[1]!.vm.$emit('update:modelValue', '0')
    wrapper.findComponent({ name: 'ElCheckbox' }).vm.$emit('update:modelValue', true)
    await flushPromises()
    await wrapper.findAll('button').find(node => node.text() === '确认期初持仓')!.trigger('click')
    await flushPromises()
    expect(api.initialize.mock.calls[0][0].positions).toEqual([{ stock_code: '600000.SH', quantity: '6', cost_price: '0' }])
    wrapper.unmount()
  })
  it('资金类别决定方向，只有其他调整需要选择方向', async () => {
    const wrapper = mountWorkspace()
    await flushPromises()
    await wrapper.findAll('button').find(node => node.text() === '记录资金变动')!.trigger('click')
    const formItem = (label: string) => wrapper.findAllComponents({ name: 'ElFormItem' }).find(node => node.props('label') === label)
    expect(formItem('方向')).toBeUndefined()
    const category = formItem('变动类别')!.findComponent({ name: 'AppSelect' })
    category.vm.$emit('update:modelValue', 'withdrawal')
    category.vm.$emit('change', 'withdrawal')
    await flushPromises()
    expect(formItem('方向')).toBeUndefined()
    category.vm.$emit('update:modelValue', 'other')
    category.vm.$emit('change', 'other')
    await flushPromises()
    expect(formItem('方向')).toBeDefined()
    wrapper.unmount()
  })
  it('未补齐成交时展开错误卡片并保留填写，不发送保存请求', async () => {
    const wrapper = mountWorkspace({}, false)
    await flushPromises()
    const editor = wrapper.findComponent(TradeOperationEditor)
    await editor.get('[aria-label="添加买入操作"]').trigger('click')
    await flushPromises()
    await editor.get('[data-testid="operation-card-toggle"]').trigger('click')
    await wrapper.findAll('button').find(node => node.text() === '提交当日记录')!.trigger('click')
    await flushPromises()
    expect(api.submit).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('操作 1：信息未完整')
    expect(editor.get('[data-testid="operation-card-toggle"]').attributes('aria-expanded')).toBe('true')
    wrapper.unmount()
  })
  it('快捷入口指定第二套规则时，新增操作归入指定规则', async () => {
    const second = { ...version, rule_id: 'second', name: '第二套规则' }
    api.context.mockResolvedValue(context({ rules: [version, second] }))
    const wrapper = mountWorkspace({ preferredRuleId: 'second' })
    await flushPromises()
    expect(wrapper.findComponent(TradeOperationEditor).props('version').rule_id).toBe('second')
    wrapper.findComponent(TradeOperationEditor).vm.$emit('update:modelValue', [{
      client_key: 'fill-second', stock_code: '600000.SH', stock_name_snapshot: '浦发银行', side: 'buy',
      stock_rule_id: 's', action_rule_id: 'a', price: '10', quantity: '100', amount: '1000',
      fee: '0', operated_at: '2026-10-23T10:00:00', note: null, display_order: 1,
    }])
    await flushPromises()
    await wrapper.findAll('button').find(node => node.text() === '提交当日记录')!.trigger('click')
    await flushPromises()
    expect(api.submit.mock.calls[0][0].events[0].rule_id).toBe('second')
    wrapper.unmount()
  })
  it('显示已撤回属于高级条件，收起后保留摘要并可独立清除', async () => {
    const wrapper = mountWorkspace({ mode: 'history' })
    await flushPromises()
    const field = wrapper.get('[data-search-field="withdrawn"]')
    expect(field.attributes('style')).toContain('display: none')
    expect(wrapper.get('.app-advanced-search__commands').text()).not.toContain('显示已撤回')
    await wrapper.get('[data-search-toggle]').trigger('click')
    expect(field.attributes('style') || '').not.toContain('display: none')
    await field.findComponent({ name: 'ElCheckbox' }).setValue(true)
    await flushPromises()
    expect(api.history.mock.calls.at(-1)![2].include_withdrawn).toBe(true)
    await wrapper.get('[data-search-toggle]').trigger('click')
    expect(wrapper.get('.app-advanced-search__summary').text()).toContain('包含已撤回')
    await wrapper.get('.app-advanced-search__summary .el-tag__close').trigger('click')
    await flushPromises()
    expect(api.history.mock.calls.at(-1)![2].include_withdrawn).toBe(false)
    wrapper.unmount()
  })
  it('空条件禁用重置筛选，有高级条件时可重置并恢复禁用', async () => {
    const wrapper = mountWorkspace({ mode: 'history' })
    try {
      await flushPromises()
      const reset = wrapper.findAll('button').find(node => node.text() === '重置筛选')!
      expect(reset.attributes('disabled')).toBeDefined()
      await wrapper.get('[data-search-toggle]').trigger('click')
      await wrapper.get('[data-search-field="withdrawn"]').findComponent({ name: 'ElCheckbox' }).setValue(true)
      await flushPromises()
      expect(reset.attributes('disabled')).toBeUndefined()
      await reset.trigger('click')
      await flushPromises()
      expect(api.history.mock.calls.at(-1)![2].include_withdrawn).toBe(false)
      expect(reset.attributes('disabled')).toBeDefined()
    } finally { wrapper.unmount() }
  })
  it('历史数字列与详情费用按数字对齐，变动类型作为可阅读的业务事实展示', async () => {
    const row = { trade_date: '2026-10-23', current_revision_no: 1, withdrawn: false,
      snapshot: { trade_date: '2026-10-23', rules: [], omissions: [], evaluations: [],
        events: [
          { kind: 'cash', direction: 'in', operated_at: '2026-10-23T09:00:00', amount: '10000', fee: '0' },
          { kind: 'trade', side: 'buy', operated_at: '2026-10-23T10:00:00', stock_name_snapshot: '浦发银行', quantity: '100', amount: '1000', fee: '5' },
          { kind: 'position', side: 'buy', operated_at: '2026-10-23T11:00:00', stock_name_snapshot: '浦发银行', quantity: '10', fee: '0' },
        ], assessment: 'complied', operation_count: 1, buy_amount: '1000', sell_amount: '0', fee: '5', peak_positions: 1 } }
    api.history.mockResolvedValue({ total: 1, list: [row] })
    api.revision.mockResolvedValue(row)
    const wrapper = mountWorkspace({ mode: 'history' })
    try {
      await flushPromises()
      expect(wrapper.findAll('th.is-right').map(node => node.text())).toEqual([
        '操作数', '买入额元', '卖出额元', '持仓峰值', '修订',
      ])
      expect(wrapper.find('.app-table-column--action').exists()).toBe(false)
      await wrapper.findAll('button').find(node => node.text() === '2026-10-23')!.trigger('click')
      await flushPromises()
      const records = wrapper.findComponent({ name: 'TradeLedgerRecord' })
      const tables = records.findAllComponents({ name: 'AppDataTable' })
      const details = tables[0]!
      expect(details.findAll('th.is-right').map(node => node.find('.app-table-column-header__label').text()))
        .toEqual(['成交价', '数量', '金额', '费用'])
      const typeHeader = details.findAll('th').find(node => node.text() === '变动类型')!
      expect(typeHeader.classes()).toContain('is-center')
      expect(records.get('[data-testid="ledger-record-adjustments"]').text()).toContain('资金流入')
      expect(records.get('[data-testid="ledger-record-adjustments"]').text()).toContain('持仓调整·买入')
      expect(details.find('.app-table-column--action').exists()).toBe(false)
      expect(api.submit).not.toHaveBeenCalled()
    } finally { wrapper.unmount() }
  })

  it('撤回历史可显式查看，详情说明不参与持仓统计且没有修正入口', async () => {
    const row = { trade_date: '2026-10-23', current_revision_no: 1, withdrawn: true,
      snapshot: { trade_date: '2026-10-23', events: [], rules: [], omissions: [], evaluations: [],
        assessment: 'complied', buy_amount: '0', sell_amount: '0', fee: '0', peak_positions: 0 } }
    api.history.mockImplementation((_page, _size, filters) => Promise.resolve({ total: filters.include_withdrawn ? 1 : 0,
      list: filters.include_withdrawn ? [row] : [] }))
    api.revision.mockResolvedValue(row)
    const wrapper = mountWorkspace({ mode: 'history' })
    await flushPromises()
    wrapper.findAllComponents({ name: 'ElCheckbox' }).find(node => node.text() === '显示已撤回')!.vm.$emit('update:modelValue', true)
    await flushPromises()
    expect(api.history.mock.calls.at(-1)![2].include_withdrawn).toBe(true)
    expect(wrapper.text()).toContain('已撤回')
    await wrapper.findAll('button').find(node => node.text() === '2026-10-23')!.trigger('click')
    await flushPromises()
    expect(api.revision).toHaveBeenCalledWith('2026-10-23', 1)
    expect(wrapper.text()).toContain('不参与持仓及统计')
    expect(wrapper.text()).not.toContain('前往修正最新记录')
    wrapper.unmount()
  })
  it('保存期间阻止离开，避免写入未结束时切换账户上下文', async () => {
    let finish!: (value: object) => void
    api.submit.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const wrapper = mountWorkspace()
    await flushPromises()
    await wrapper.findAll('button').find(node => node.text() === '提交当日记录')!.trigger('click')
    expect(wrapper.get('.ledger-entry-context').findComponent({ name: 'AppSelect' }).findComponent({ name: 'ElSelect' }).props('disabled')).toBe(true)
    expect(wrapper.get('.app-workspace-pane__footer').text()).not.toContain('核对持仓与规则')
    expect(wrapper.get('.app-workspace-pane__footer button').attributes('disabled')).toBeDefined()
    const exposed = wrapper.vm as unknown as { isDirty: () => boolean; requestLeave: () => Promise<boolean> }
    expect(exposed.isDirty()).toBe(true)
    expect(await exposed.requestLeave()).toBe(false)
    finish({})
    await flushPromises()
    wrapper.unmount()
  })
  it('起算日前不显示未来持仓和填报按钮', async () => {
    api.context.mockResolvedValue(context({ initialized_on: '2026-10-26', can_edit: false }))
    const wrapper = mountWorkspace()
    await flushPromises()
    expect(wrapper.text()).toContain('该日期早于账本起算日')
    expect(wrapper.findAll('button').some(node => node.text() === '提交当日记录')).toBe(false)
    wrapper.unmount()
  })
  it('无自评或持仓数输入，手填仅承载真实成交和遗漏', async () => {
    const wrapper = mountWorkspace({}, false)
    await flushPromises()
    expect(wrapper.text()).toContain('漏买漏卖')
    expect(wrapper.text()).not.toContain('履约自评')
    expect(wrapper.text()).not.toContain('未履约原因')
    const editor = wrapper.getComponent(TradeOperationEditor)
    await editor.get('button[aria-label="添加买入操作"]').trigger('click')
    expect(editor.text()).toContain('同时间顺序')
    expect(editor.text()).not.toContain('履约状态')
    expect(wrapper.findAll('input').some(input => input.attributes('aria-label') === '当日最大同时持仓数')).toBe(false)
    wrapper.unmount()
  })
  it('空仓初始化需显式确认，不能自动把未初始化解释为空仓', async () => {
    api.context.mockResolvedValue(context({ initialized_on: null, can_edit: false, account_revision: 0 }))
    const wrapper = mountWorkspace()
    await flushPromises()
    const button = wrapper.findAll('button').find(node => node.text() === '确认期初持仓')!
    expect(button.attributes('disabled')).toBeDefined()
    await button.trigger('click')
    expect(api.initialize).not.toHaveBeenCalled()
    wrapper.findComponent({ name: 'ElCheckbox' }).vm.$emit('update:modelValue', true)
    await flushPromises()
    await button.trigger('click')
    await flushPromises()
    expect(api.initialize).toHaveBeenCalledWith({ trade_date: '2026-10-23', expected_revision: 0, positions: [], cash: null })
    wrapper.unmount()
  })
  it('提交只发送成交事实、稳定标识和并发版本，不发送客户端履约结论', async () => {
    const wrapper = mountWorkspace()
    await flushPromises()
    wrapper.findComponent(TradeOperationEditor).vm.$emit('update:modelValue', [{
      client_key: 'fill-1', stock_code: '600000.SH', stock_name_snapshot: '浦发银行', side: 'buy',
      stock_rule_id: 's', action_rule_id: 'a', price: '10', quantity: '100', amount: '1000',
      fee: '0', operated_at: '2026-10-23T10:00:00', note: null, display_order: 1,
      compliance_status: 'complied', selection_facts: { is_st: false },
    }])
    await flushPromises()
    await wrapper.findAll('button').find(node => node.text() === '提交当日记录')!.trigger('click')
    await flushPromises()
    const payload = api.submit.mock.calls[0][0]
    expect(payload.expected_account_revision).toBe(1)
    expect(payload.events[0]).toMatchObject({ event_id: 'fill-1', rule_id: 'r', amount_mode: 'auto' })
    expect(payload).not.toHaveProperty('assessment')
    expect(payload.events[0]).not.toHaveProperty('compliance_status')
    expect(payload.events[0]).not.toHaveProperty('selection_facts')
    wrapper.unmount()
  })
  it('历史日只读，保存失败保留草稿以便重试', async () => {
    api.context.mockResolvedValue(context({ can_edit: false, latest_trade_date: '2026-10-24' }))
    const historical = mountWorkspace()
    await flushPromises()
    expect(historical.text()).toContain('历史记录只读')
    expect(historical.findAll('button').some(node => node.text() === '提交当日记录')).toBe(false)
    historical.unmount()
    api.context.mockResolvedValue(context())
    api.submit.mockRejectedValue(new Error('并发冲突'))
    const wrapper = mountWorkspace()
    await flushPromises()
    wrapper.findAllComponents({ name: 'ElInput' }).at(-1)!.vm.$emit('update:modelValue', '保留复盘内容')
    await flushPromises()
    await wrapper.findAll('button').find(node => node.text() === '提交当日记录')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('并发冲突')
    expect((wrapper.vm as unknown as { isDirty: () => boolean }).isDirty()).toBe(true)
    wrapper.unmount()
  })
})
