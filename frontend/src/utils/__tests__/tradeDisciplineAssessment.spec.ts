import { describe, expect, it } from 'vitest'
import {
  checkinAssessmentLabel,
  checkinAssessmentOptions,
  checkinAssessmentTagType,
} from '../tradeDisciplineAssessment'

describe('账本履约结果展示', () => {
  it.each([
    ['complied', '已履约', 'success'],
    ['partial', '部分履约', 'warning'],
    ['breached', '未履约', 'danger'],
  ] as const)('历史筛选和记录标签共用 %s 的口径', (value, label, type) => {
    expect(checkinAssessmentOptions).toContainEqual({ value, label })
    expect(checkinAssessmentLabel(value)).toBe(label)
    expect(checkinAssessmentTagType(value)).toBe(type)
  })
})
