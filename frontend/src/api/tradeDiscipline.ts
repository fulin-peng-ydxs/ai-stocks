import http from './client'

export type RuleManagementStatus = 'unpublished' | 'active' | 'archived'
export type RuleEffectiveStatus = 'unpublished' | 'active' | 'archived'
export type CheckinAssessment = 'complied' | 'partial' | 'breached'
export interface RuleLifecycleEvent {
  event_type: 'publish' | 'archive' | 'restore'
  event_seq: number
  version_no: number
  occurred_at: string
  activated_at: string
  effective_from_trade_date: string
}

export interface RuleLifecycleCommandResult {
  rule_id: string
  event_type: 'archive' | 'restore'
  event_seq: number
  version_no: number
  effective_from_trade_date: string
}

export interface RuleVersionSummary {
  version_no: number
  name: string
  capital: string
}

export interface TradeDisciplineRule {
  id: string
  name: string | null
  status: RuleManagementStatus
  latest_version_no: number | null
  draft_revision?: number | null
  proposed_name?: string | null
  source_version_no?: number | null
  management_status: RuleManagementStatus
  latest_management_event: RuleLifecycleEvent | null
  has_pending_management_action: boolean
  effective_status: RuleEffectiveStatus
  effective_event_seq: number | null
  effective_from_trade_date: string | null
  effective_version: RuleVersionSummary | null
  created_at?: string
  updated_at?: string
}

export type ConditionFilter = 'any' | 'exclude' | 'only'
export type ConditionFact = 'yes' | 'no' | 'unknown'
export type ChecklistCategory = string
export interface StockChecklistItem {
  item_id: string
  /** other 仅用于读取旧快照，新保存时统一规范为 technical。 */
  category: ChecklistCategory
  category_label?: string | null
  text: string
  display_order: number
}
export interface StockChecklistResult {
  item_id: string
  status: ConditionFact
}

export interface DraftStockRule {
  checklist_items?: StockChecklistItem[]
  price_min?: string | null
  price_max?: string | null
  st_filter?: ConditionFilter
  loss_filter?: ConditionFilter
  st_risk_filter?: ConditionFilter
  detail_id: string | null
  name: string | null
  max_capital: string | null
  content: string | null
  display_order: number
  enabled: boolean
}

export type ActionType = 'buy' | 'sell'
export type ActionSubtype = string

export interface ActionSubtypeOption {
  name: string
  label?: string
  action_type: ActionType
  builtin: boolean
}

export interface DraftActionRule {
  detail_id: string | null
  name: string | null
  action_type: ActionType | null
  action_subtype: ActionSubtype | null
  action_subtype_label?: string | null
  content: string | null
  display_order: number
  enabled: boolean
}

export interface RuleDraft {
  restrict_financial_report_months?: boolean
  max_positions?: number | null
  rule_id: string
  draft_revision: number
  name: string | null
  proposed_name?: string | null
  capital: string | null
  source_version_no: number | null
  stock_rules: DraftStockRule[]
  action_rules: DraftActionRule[]
}

export interface RuleVersionDetail {
  restrict_financial_report_months?: boolean
  max_positions?: number | null
  rule_id: string
  version_no: number
  name: string
  capital: string
  stock_rules: DraftStockRule[]
  action_rules: DraftActionRule[]
}

export interface TradeDisciplineRuleDetail extends TradeDisciplineRule {
  draft: RuleDraft | null
  latest_version: RuleVersionDetail | null
  effective_version: RuleVersionDetail | null
}

export interface RuleDraftPayload {
  restrict_financial_report_months?: boolean
  max_positions?: number | null
  name: string | null
  capital: string | null
  stock_rules: DraftStockRule[]
  action_rules: DraftActionRule[]
}

export interface StockOption {
  code: string
  name: string
  board: string | null
  industry: string | null
  list_date?: string | null
  delist_date?: string | null
  is_st?: boolean | null
  st_as_of_date?: string | null
}

export interface StockOptionPage {
  q: string
  limit: number
  list: StockOption[]
}

export interface CheckinOperation {
  event_id?: string
  amount_mode?: 'auto' | 'manual'
  action_matches?: boolean
  stock_matches?: boolean
  linked?: boolean
  checklist_results?: StockChecklistResult[] | null
  loss_status?: ConditionFact | null
  st_risk_status?: ConditionFact | null
  selection_facts?: { is_st: boolean | null; st_as_of_date: string; loss_status: ConditionFact | null; st_risk_status: ConditionFact | null } | null
  condition_warnings?: string[]
  client_key?: string
  id?: string | null
  stock_code: string
  stock_name_snapshot: string
  is_st?: boolean | null
  st_as_of_date?: string | null
  side: ActionType
  stock_rule_id: string
  action_rule_id: string
  price: string | null
  quantity: string | null
  amount: string | null
  fee: string | null
  operated_at: string | null
  note: string | null
  display_order: number
  stock_rule_name?: string | null
  action_rule_name?: string | null
  action_subtype?: ActionSubtype | null
  financial_complete?: boolean
}

export interface CheckinSummaryRule {
  max_positions?: number | null
  rule_id: string
  rule_name: string
  version_no: number
  effective_from_trade_date: string
  checkin_id: string | null
  current_revision_no: number | null
  status: 'submitted' | 'amended' | null
  assessment: CheckinAssessment | null
  no_operation: boolean | null
}

export interface CheckinSummary {
  trade_date: string
  total: number
  completed: number
  pending: number
  rules: CheckinSummaryRule[]
}

export function listTradeDisciplineRules(
  tradeDate?: string | null,
): Promise<TradeDisciplineRule[]> {
  return http.get('/trade-discipline/rules', {
    params: tradeDate ? { trade_date: tradeDate } : undefined,
  })
}

export function listTradeDisciplineRuleTypes(): Promise<ActionSubtypeOption[]> {
  return http.get('/trade-discipline/rule-types')
}

export function getTradeDisciplineRule(
  ruleId: string,
  tradeDate?: string | null,
): Promise<TradeDisciplineRuleDetail> {
  return http.get(`/trade-discipline/rules/${ruleId}`, {
    params: tradeDate ? { trade_date: tradeDate } : undefined,
  })
}

export function createTradeDisciplineRule(
  payload?: Partial<RuleDraftPayload>,
): Promise<{ id: string }> {
  return http.post('/trade-discipline/rules', payload ?? {})
}

export function openTradeDisciplineRuleDraft(ruleId: string): Promise<RuleDraft> {
  return http.post(`/trade-discipline/rules/${ruleId}/draft/open`)
}

export function saveTradeDisciplineRuleDraft(
  ruleId: string,
  payload: RuleDraftPayload & { expected_revision: number },
): Promise<RuleDraft> {
  return http.put(`/trade-discipline/rules/${ruleId}/draft`, payload)
}

export function discardTradeDisciplineRuleDraft(
  ruleId: string,
): Promise<unknown> {
  return http.delete(`/trade-discipline/rules/${ruleId}/draft`)
}

export function publishTradeDisciplineRule(
  ruleId: string,
  expectedRevision: number,
): Promise<{ changed: boolean; rule_id: string; version_no: number; effective_from_trade_date?: string }> {
  return http.post(`/trade-discipline/rules/${ruleId}/publish`, {
    expected_revision: expectedRevision,
  })
}

export function archiveTradeDisciplineRule(ruleId: string): Promise<RuleLifecycleCommandResult> {
  return http.post(`/trade-discipline/rules/${ruleId}/archive`)
}

export function restoreTradeDisciplineRule(ruleId: string): Promise<RuleLifecycleCommandResult> {
  return http.post(`/trade-discipline/rules/${ruleId}/restore`)
}

export function copyTradeDisciplineRule(
  ruleId: string,
  source: 'published' | 'draft',
): Promise<{ id: string }> {
  return http.post(`/trade-discipline/rules/${ruleId}/copy`, { source })
}

export function deleteTradeDisciplineRule(ruleId: string): Promise<{ rule_id: string }> {
  return http.delete(`/trade-discipline/rules/${ruleId}`)
}

export function getTradeDisciplineSummary(tradeDate: string): Promise<CheckinSummary> {
  return http.get('/trade-discipline/summary', { params: { trade_date: tradeDate } })
}

export function quickNoOperationTradeDisciplineCheckin(
  ruleId: string,
  tradeDate: string,
): Promise<{ checkin_id: string; idempotent: boolean }> {
  return http.post('/trade-discipline/checkins/quick-no-operation', {
    rule_id: ruleId,
    trade_date: tradeDate,
  })
}

export function searchTradeDisciplineStocks(
  q: string,
  limit = 20,
  signal?: AbortSignal,
  tradeDate?: string,
): Promise<StockOptionPage> {
  return http.get('/trade-discipline/stock-options', {
    params: { q, limit, trade_date: tradeDate },
    signal,
  })
}
