// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { ElMessageBox } from 'element-plus'
import { useCommandGuard } from '../useCommandGuard'
import { useProfileCommands } from '../useProfileCommands'
import { reactive } from 'vue'
import { mount } from '@vue/test-utils'

describe('独立命令', () => {
  it('确认期间互斥，条件失效不执行，异常后解锁', async () => {
    const guard = useCommandGuard()
    let valid = true
    const execute = vi.fn(async () => {})
    const pending = guard.run('a', () => valid, execute, async () => true)
    const concurrent = guard.run('b', () => true, execute)
    valid = false
    await Promise.all([pending, concurrent])
    expect(execute).not.toHaveBeenCalled()
    await expect(guard.run('a', () => true, async () => { throw new Error('失败') })).rejects.toThrow('失败')
    expect(guard.busy.value).toBe(false)
    await guard.run('a', () => true, execute)
    expect(execute).toHaveBeenCalledOnce()
  })

  it('组件卸载后即使异步确认成功也不能提交', async () => {
    let guard!: ReturnType<typeof useCommandGuard>
    const wrapper = mount({ setup() {
      guard = useCommandGuard()
      return () => null
    } })
    const execute = vi.fn(async () => {})
    const pending = guard.run('delete', () => true, execute, async () => true)
    wrapper.unmount()
    await pending
    expect(execute).not.toHaveBeenCalled()
  })

  it.each(['delete', 'private'] as const)('确认 %s 后不对新方案执行', async action => {
    const dialog = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never)
    try {
      const target = reactive({ ref: 'a', name: '方案', visibility: 'public' as const, editable: true, deletable: true, tenant: true, public: true })
      let commands!: ReturnType<typeof useProfileCommands>
      const host = mount({ setup() {
        commands = useProfileCommands(() => target)
        return () => null
      } })
      const submit = vi.fn(async () => {})
      const pending = commands.run(action, submit)
      target.ref = 'b'
      await pending
      expect(submit).not.toHaveBeenCalled()
      await commands.run(action, submit)
      expect(submit).toHaveBeenCalledWith('b', expect.any(Function))
      host.unmount()
    } finally { dialog.mockRestore() }
  })
})
