import type { CheckinAssessment } from '@/api/tradeDiscipline'

const assessmentLabels: Record<CheckinAssessment, string> = {
  complied: '已履约',
  partial: '部分履约',
  breached: '未履约',
}

export const checkinAssessmentOptions = (Object.keys(assessmentLabels) as CheckinAssessment[])
  .map(value => ({ value, label: assessmentLabels[value] }))

export function checkinAssessmentLabel(assessment: CheckinAssessment): string {
  return assessmentLabels[assessment]
}

export function checkinAssessmentTagType(
  assessment: CheckinAssessment,
): 'success' | 'warning' | 'danger' {
  if (assessment === 'complied') return 'success'
  return assessment === 'partial' ? 'warning' : 'danger'
}
