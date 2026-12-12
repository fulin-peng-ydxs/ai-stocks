// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createTextVNode, defineComponent, h, KeepAlive, ref } from 'vue'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { useScopedConfirmation } from '../useScopedConfirmation'

const options = { type: 'warning' as const, confirmButtonType: 'danger' as const,
  confirmButtonText: '确认执行', cancelButtonText: '取消', closeOnClickModal: false }

describe('组件作用域的危险确认框', () => {
  it('只取消所属确认框，其他确认框仍保持可操作', async () => {
    let scoped!: ReturnType<typeof useScopedConfirmation>
    let cancelOther: (() => void) | undefined
    const wrapper = mount(defineComponent({ setup() {
      scoped = useScopedConfirmation()
      return () => h('div')
    } }), { global: { plugins: [ElementPlus], stubs: { transition: false } } })
    const owned = scoped.confirm('本工作区的命令', '所属确认', options)
    const other = ElMessageBox.confirm(({ cancel }) => {
      cancelOther = cancel
      return createTextVNode('另一个工作区的命令')
    }, '其他确认', options).catch(() => undefined)
    try {
      await flushPromises()
      expect(document.body.textContent).toContain('所属确认')
      expect(document.body.textContent).toContain('其他确认')
      scoped.cancel()
      expect(await owned).toBe(false)
      await expect.poll(() => document.body.textContent).not.toContain('所属确认')
      expect(document.body.textContent).toContain('其他确认')
    } finally {
      scoped.cancel()
      cancelOther?.()
      await other
      wrapper.unmount()
    }
  })

  it.each(['deactivate', 'unmount'])('%s时关闭真实弹窗并废弃原确认', async action => {
    let scoped!: ReturnType<typeof useScopedConfirmation>
    const visible = ref(true)
    const Child = defineComponent({ setup() {
      scoped = useScopedConfirmation()
      return () => h('div', '工作区')
    } })
    const wrapper = mount(defineComponent({ setup: () => () => h(KeepAlive, null, {
      default: () => visible.value ? h(Child) : h('div', '其他页面'),
    }) }), { global: { plugins: [ElementPlus], stubs: { transition: false } } })
    const decision = scoped.confirm('不可撤销的命令', '生命周期确认', options)
    try {
      await flushPromises()
      expect(scoped.pending.value).toBe(true)
      expect(await scoped.confirm('重复', '重复确认', options)).toBe(false)
      if (action === 'unmount') wrapper.unmount()
      else { visible.value = false; await flushPromises() }
      expect(await decision).toBe(false)
      expect(scoped.pending.value).toBe(false)
      expect(await scoped.confirm('停用后调用', '无效确认', options)).toBe(false)
      await expect.poll(() => document.body.textContent).not.toContain('生命周期确认')
    } finally { scoped.cancel(); if (action !== 'unmount') wrapper.unmount() }
  })
})
