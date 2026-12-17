export function markdownSection(source: string, key: string): {
  body: string
  block: string
  replaceBody: (body: string) => string
}
export function tableRows(text: string, columns: number, options?: {
  allowEmptyTable?: boolean
  allowBlank?: number[]
}): string[][]
export function escapeTableCell(value: string): string
