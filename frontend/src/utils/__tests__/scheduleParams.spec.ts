import { describe, expect, it } from 'vitest'
import { scheduleParams } from '@/utils/scheduleParams'

describe('调度参数编辑', () => {
  it.each([{ codes: ['309121'] }, { limit: 2 }])('保留未展示的板块范围 %o', (scope) => {
    const stored = {
      ...scope, mode: 'update', only: ['bar'], board_type: 'concept', force_members: false,
      date_start: '2024-01-02', date_end: '2024-01-03', concurrency: 2,
    }
    const initial = { mode: 'update', only: ['bar'], board_type: 'concept' }
    const edit = { type: 'board', stored, initial }
    expect(scheduleParams(edit, 'board', { ...initial })).toEqual(stored)
    const changed = scheduleParams(edit, 'board', { mode: 'update', only: ['members', 'bar'] })
    expect(changed).not.toHaveProperty('board_type')
    expect(changed).toMatchObject({ ...scope, only: ['members', 'bar'], concurrency: 2 })
    expect(stored.board_type).toBe('concept')
    expect(scheduleParams(edit, 'verify', {})).toEqual({})
    expect(scheduleParams(null, 'board', {})).toEqual({})
  })

  it('保留个股方案专用参数，允许显式清除代码和切换方案', () => {
    const initial = { recipe: 'share_capital_history', codes: ['600000.SH'] }
    const edit = { type: 'stock_ingest', initial, stored: { ...initial, gaps_only: true } }
    expect(scheduleParams(edit, edit.type, { recipe: initial.recipe })).toEqual({
      recipe: initial.recipe, gaps_only: true,
    })
    expect(scheduleParams(edit, edit.type, { recipe: 'daily_update' })).toEqual({ recipe: 'daily_update' })
  })
})
