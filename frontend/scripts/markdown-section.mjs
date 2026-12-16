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
