export const encode = (path: string) => path.split('/').map(encodeURIComponent).join('/')
export const url = (id: string) => (id ? '/entry/' + encode(id) + '/' : '/')
export const h = (v: unknown = '') =>
  String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
export type Summary = {
  id: string
  title: string
  url: string
  path: string
  description: string
  aliases: string[]
  english?: string
  updated?: string
  entry: boolean
}
export const compare = (a: string, b: string) => a.localeCompare(b, 'zh-Hans-CN', { numeric: true })

// Server-rendered lists and search results use the same typography and date placement.
// Title and excerpt are already escaped, and may include highlighted search matches.
export function listing(e: Summary, titleHtml: string, excerptHtml: string, anchor = '', children = '') {
  const date = e.updated ? `<time datetime="${e.updated}">${e.updated}</time>` : ''
  return `<div class="row"><a href="${h(e.url + anchor)}">
    <strong>${titleHtml}</strong>${date}<small>${h(e.path)}</small>
    ${excerptHtml ? `<span>${excerptHtml}</span>` : ''}
  </a>${children}</div>`
}
