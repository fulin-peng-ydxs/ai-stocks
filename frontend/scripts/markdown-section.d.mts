export function markdownSection(source: string, key: string): {
  body: string
  block: string
  replaceBody: (body: string) => string
}
