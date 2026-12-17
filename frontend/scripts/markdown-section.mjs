/** 只允许一个完整的标记区。写回时保留标记和区外正文。 */
export function markdownSection(source, key) {
  const start = `<!-- ${key}:start -->`
  const end = `<!-- ${key}:end -->`
  const left = source.indexOf(start)
  const right = source.indexOf(end)
  if (left < 0 || right < left || left !== source.lastIndexOf(start) || right !== source.lastIndexOf(end)) {
    throw new Error(`${key} 标记缺失、重复或顺序错误`)
  }
  const begin = left + start.length
  return {
    body: source.slice(begin, right),
    block: source.slice(left, right + end.length),
    replaceBody: (body) => source.slice(0, begin) + body + source.slice(right),
  }
}

/** 机器清单每行都有首尾竖线。保留单元格内的转义字符，按反斜线奇偶判断列边界。 */
export function tableRows(text, columns, { allowEmptyTable = false, allowBlank = [] } = {}) {
  const rows = text.trim().split(/\r?\n/).map((line, index) => {
    const cells = []
    let start = 1
    let escaped = false
    for (let i = 1; i < line.length; i++) {
      const char = line[i]
      if (char === '|' && !escaped) {
        cells.push(line.slice(start, i).trim())
        start = i + 1
      }
      escaped = char === '\\' && !escaped
    }
    if (!line.startsWith('|') || start !== line.length || cells.length !== columns || cells.some((cell, col) =>
      !cell && (index < 2 || !allowBlank.includes(col)))) {
      throw new Error(`应为完整的 ${columns} 列清单行：${line}`)
    }
    return cells
  })
  if (rows.length < (allowEmptyTable ? 2 : 3) || !rows[1].every(cell => /^:?-+:?$/.test(cell))) {
    throw new Error('清单缺少表头、分隔行或数据')
  }
  return rows.slice(2)
}

export function escapeTableCell(value) {
  return value.replaceAll('\\', '\\\\').replaceAll('|', '\\|').replace(/[\r\n]+/g, ' ')
}
