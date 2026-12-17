type Params = Record<string, unknown>

export interface ScheduleEdit {
  type: string
  stored: Params
  initial: Params
}

/** 只将表单实际变更的字段写回原任务，保留 API 专用范围和显式 false 等配置。 */
export function scheduleParams(edit: ScheduleEdit | null, type: string, current: Params): Params {
  if (!edit || edit.type !== type || edit.initial.recipe !== current.recipe) return current
  const result = { ...edit.stored }
  for (const key of new Set([...Object.keys(edit.initial), ...Object.keys(current)])) {
    if (JSON.stringify(edit.initial[key]) === JSON.stringify(current[key])) continue
    if (key in current) result[key] = current[key]
    else delete result[key]
  }
  return result
}
