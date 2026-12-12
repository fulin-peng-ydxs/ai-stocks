import { createTextVNode, onActivated, onBeforeUnmount, onDeactivated, ref } from 'vue'
import { ElMessageBox, type ElMessageBoxOptions } from 'element-plus'

/** 持有当前组件的危险操作确认框；停用或卸载时只取消本次确认，不关闭其他业务弹窗。 */
export function useScopedConfirmation() {
  const pending = ref(false)
  let active = true
  let current: { cancel?: () => void } | undefined

  function cancel() {
    const previous = current
    current = undefined
    pending.value = false
    previous?.cancel?.()
  }

  async function confirm(message: string, title: string,
    options: Omit<ElMessageBoxOptions, 'message' | 'title' | 'callback' | 'confirmButtonClass'>
      & { confirmButtonType: 'danger' }): Promise<boolean> {
    if (!active || pending.value) return false
    const request: { cancel?: () => void } = {}
    current = request
    pending.value = true
    try {
      // Element Plus 提供本实例的动作句柄；不用全局 close() 影响其他确认框。
      await ElMessageBox.confirm(({ cancel: close }) => {
        request.cancel = close
        return createTextVNode(message)
      }, title, { ...options, confirmButtonType: 'danger' })
      return active && current === request
    } catch {
      return false
    } finally {
      if (current === request) {
        current = undefined
        pending.value = false
      }
    }
  }

  onActivated(() => { active = true })
  const deactivate = () => { active = false; cancel() }
  onDeactivated(deactivate)
  onBeforeUnmount(deactivate)

  return { pending, confirm, cancel }
}
