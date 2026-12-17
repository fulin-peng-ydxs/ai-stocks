import { computed, getCurrentInstance, onBeforeUnmount, onDeactivated, ref } from 'vue'

/** 同一组互斥命令从确认到回写共用锁。eligible 只判断业务条件，不能包含锁本身。 */
export function useCommandGuard() {
  const active = ref<string | null>(null)
  let generation = 0
  if (getCurrentInstance()) {
    const invalidate = () => { generation++ }
    onDeactivated(invalidate)
    onBeforeUnmount(invalidate)
  }
  const busy = computed(() => active.value !== null)
  function isActive(key: string) {
    return active.value === key
  }
  async function run(
    key: string,
    eligible: () => boolean,
    execute: () => Promise<void>,
    confirm?: () => Promise<boolean>,
  ): Promise<void> {
    if (busy.value || !eligible()) return
    const started = generation
    active.value = key
    try {
      if (confirm && (!await confirm() || started !== generation || !eligible())) return
      await execute()
    } finally {
      active.value = null
    }
  }
  return { busy, isActive, run }
}

/** 列表重新加载、行被替换或状态发生变化后，旧确认不能继续执行。 */
export function useRowCommands<Row extends { id: string }>(
  ready: (row: Row) => boolean,
  allowed: (row: Row, action: string) => boolean,
) {
  const command = useCommandGuard()
  const eligible = (row: Row, action: string) => ready(row) && allowed(row, action)
  return {
    busy: command.busy,
    active: (row: Row, action: string) => command.isActive(`${action}:${row.id}`),
    can: (row: Row, action: string) => !command.busy.value && eligible(row, action),
    run(row: Row, action: string, execute: () => Promise<void>, confirm?: () => Promise<boolean>) {
      return command.run(`${action}:${row.id}`, () => eligible(row, action), execute, confirm)
    },
  }
}
