import { computed } from 'vue'
import { useScopedConfirmation } from './useScopedConfirmation'
import { confirmProfileVisibilityReduction, type AssetVisibility } from '@/utils/assetVisibility'
import { useCommandGuard } from './useCommandGuard'

interface ProfileTarget {
  ref: string
  name: string
  visibility: AssetVisibility
  editable: boolean
  deletable: boolean
  tenant: boolean
  public: boolean
}

/** 方案选择可在请求期间变化。只对确认时的方案执行，结果只写回仍选中的方案。 */
export function useProfileCommands(read: () => ProfileTarget) {
  const command = useCommandGuard()
  const confirmation = useScopedConfirmation()
  const canManage = computed(() => !!read().ref && read().editable)
  const available = computed(() => canManage.value && !command.busy.value)
  function run(
    next: AssetVisibility | 'delete',
    execute: (target: string, current: () => boolean) => Promise<void>,
  ) {
    const target = { ...read() }
    const current = () => read().ref === target.ref && read().editable
    const eligible = () => {
      const now = read()
      return canManage.value && current() && now.visibility === target.visibility
        && (next !== 'delete' || now.deletable) && now.name === target.name && next !== now.visibility
        && (next !== 'tenant' || now.tenant) && (next !== 'public' || now.public)
    }
    return command.run(next, eligible, () => execute(target.ref, current), () =>
      next === 'delete'
        ? confirmation.confirm(`确认删除方案「${target.name}」？`, '提示',
          { confirmButtonType: 'danger', type: 'warning' })
        : confirmProfileVisibilityReduction(target.name, target.visibility, next))
  }
  return { ...command, available, run }
}
