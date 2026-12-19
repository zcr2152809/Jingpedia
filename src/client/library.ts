import { h, listing, type Summary } from '../lib/base.ts'
type Result = Summary & { sections?: { id: string; text: string }[]; snippet?: string; anchor?: string }
const info = document.documentElement.dataset
const base = info.base || ''
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
function mark(text: string, q: string) {
  if (!q) return h(text)
  return text
    .split(new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'))
    .map((v, i) => (i % 2 ? '<mark>' + h(v) + '</mark>' : h(v)))
    .join('')
}
function row(e: Result, q = '') {
  return listing(e, mark(e.title, q), mark(e.snippet || e.description, q), e.anchor)
}
async function entries(dev = false): Promise<Result[]> {
  return (await fetch(base + (dev ? '/search.json' : '/entries.json'))).json()
}
function plain(str: string) {
  const el = document.createElement('textarea')
  el.innerHTML = str.replace(/<[^>]+>/g, '')
  return el.value
}
const previewSize = 5
function suggestion(e: Result, q: string) {
  return `<a href="${h(e.url + (e.anchor || ''))}"><strong>${mark(e.title, q)}</strong><small>${h(e.path)}</small></a>`
}

export function initSearch() {
  const input = $<HTMLInputElement>('.search input')
  const form = input.form!
  const popup = form.querySelector<HTMLElement>('.suggestions')
  const status = $('.suggestions [role=status], .result-info [role=status]')
  const results = $('.suggestions .matches, #results')
  const dev = info.dev === 'true'
  let dataRequest: Promise<Result[]> | undefined
  let epoch = 0
  let timer = 0
  let ime = false
  async function apply() {
    const ticket = ++epoch
    const q = input.value.trim()
    const lower = q.toLowerCase()
    if (popup) popup.hidden = !q
    else $('#clear').hidden = !q
    results.replaceChildren()
    if (!q) {
      status.textContent = '请在上方输入关键词。'
      return
    }
    status.textContent = '正在搜索…'
    let data: Result[]
    try {
      data = await (dataRequest ??= entries(dev))
    } catch {
      dataRequest = undefined
      if (ticket === epoch) status.textContent = '无法加载条目数据，请刷新后重试。'
      return
    }
    if (ticket !== epoch) return
    const contains = (s: string) => s.toLowerCase().includes(lower)
    const exact = (e: Result) => [e.title, ...e.aliases].some((s) => s.toLowerCase() === lower)
    let list = data
    let notice = ''
    if (data.length) {
      const basic = (e: Result) =>
        [e.title, e.english || '', ...e.aliases, e.description].some(contains)
      if (dev) {
        list = list.flatMap((e) => {
          const section = e.sections?.find((s) => contains(s.text))
          if (!section) return basic(e) ? [e] : []
          const start = Math.max(0, section.text.toLowerCase().indexOf(lower) - 28)
          return [
            {
              ...e,
              snippet: section.text.slice(start, start + 100),
              anchor: section.id ? '#' + encodeURIComponent(section.id) : '',
            },
          ]
        })
      } else {
        try {
          const file = base + '/pagefind/pagefind.js'
          const pf = await import(file)
          await pf.options({ baseUrl: base + '/' })
          const found = await pf.search(q)
          // Pagefind can match isolated characters of a continuous Chinese keyword.
          const wholeKeyword = /^\p{Script=Han}{2,}$/u.test(q)
          const map = new Map(list.map((e) => [decodeURI(e.url), e]))
          if (ticket !== epoch) return
          const hits = new Map<string, Result>()
          // Do not download every matched page fragment to show a few suggestions.
          const matches = popup ? found.results.slice(0, previewSize) : found.results
          for (const hit of matches) {
            const d = await hit.data()
            if (ticket !== epoch) return
            const e = map.get(decodeURI(d.url.split('#')[0]))
            if (e && (!wholeKeyword || d.content.includes(q))) {
              const sub = d.sub_results?.find(
                (s: any) => s.url.includes('#') && contains(plain(s.excerpt)),
              )
              hits.set(e.id, {
                ...e,
                snippet: plain(sub?.excerpt || d.excerpt),
                anchor: sub?.url.slice(sub.url.indexOf('#')),
              })
            }
          }
          for (const e of list) if (basic(e) && !hits.has(e.id)) hits.set(e.id, e)
          list = [...hits.values()]
        } catch {
          notice = '全文索引加载失败，已改用标题、英文名、别名和摘要。'
          list = list.filter(basic)
        }
      }
      list.sort((a, b) => Number(exact(b)) - Number(exact(a)))
    }
    if (ticket !== epoch) return
    status.textContent =
      notice + (!list.length ? '没有找到匹配的条目' : popup ? '匹配条目' : `找到 ${list.length} 篇条目`)
    results.innerHTML = popup
      ? list
          .slice(0, previewSize)
          .map((e) => suggestion(e, q))
          .join('')
      : list.map((e) => row(e, q)).join('')
  }

  function cancel() {
    clearTimeout(timer)
    epoch++
  }
  function sync() {
    cancel()
    if (!popup) {
      const q = input.value.trim()
      const search = q ? '?' + new URLSearchParams({ q }) : ''
      if (search !== location.search) history.replaceState(null, '', location.pathname + search)
    }
    void apply()
  }
  input.addEventListener('compositionstart', () => {
    ime = true
    cancel()
  })
  input.addEventListener('compositionend', () => {
    ime = false
    sync()
  })
  input.oninput = () => {
    if (ime) return
    cancel()
    if (!input.value.trim()) sync()
    else {
      if (popup) popup.hidden = true
      timer = window.setTimeout(sync, 120)
    }
  }
  form.onsubmit = (e) => {
    if (popup && !ime && input.value.trim()) return
    e.preventDefault()
    if (ime) return
    input.focus()
    sync()
  }
  document.addEventListener('keydown', (e) => {
    if (ime || e.isComposing || e.keyCode === 229) return
    if (!form.contains(e.target as Node) && !results.contains(e.target as Node)) return
    if (e.key === 'Escape') {
      e.preventDefault()
      input.value = ''
      input.focus()
      sync()
      input.blur()
      return
    }
    if (!['ArrowDown', 'ArrowUp'].includes(e.key) || popup?.hidden) return
    const links = [...results.querySelectorAll('a')]
    if (!links.length) return
    e.preventDefault()
    const i = links.indexOf(e.target as HTMLAnchorElement)
    const next = e.key === 'ArrowDown' ? i + 1 : i <= 0 ? links.length - 1 : i - 1
    links[next % links.length].focus()
  })
  if (popup) {
    // Searching from an article must preserve its URL, anchor and reading position.
    const dismiss = () => {
      cancel()
      popup.hidden = true
    }
    document.addEventListener('pointerdown', (e) => {
      if (!form.contains(e.target as Node)) dismiss()
    })
    document.addEventListener('focusin', (e) => {
      if (!form.contains(e.target as Node)) dismiss()
    })
    input.onfocus = () => {
      if (input.value.trim() && popup.hidden) sync()
    }
    return
  }
  function restore() {
    input.value = new URLSearchParams(location.search).get('q') || ''
    sync()
  }
  $('#clear').onclick = () => {
    input.value = ''
    sync()
    input.focus()
  }
  window.addEventListener('popstate', restore)
  restore()
  if (!location.search) input.focus()
}
