import { initSearch } from './library.ts'
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const theme = $<HTMLSelectElement>('#theme')
theme.value = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
theme.onchange = () => {
  document.documentElement.dataset.theme = theme.value
  try {
    localStorage.setItem('jing-theme', theme.value)
  } catch {}
}
function revealEntry(container: HTMLElement) {
  const link = container.querySelector('[aria-current]')
  if (!link || !container.clientHeight) return
  const bounds = container.getBoundingClientRect()
  const row = link.getBoundingClientRect()
  if (row.top < bounds.top || row.bottom > bounds.bottom) {
    container.scrollTop += row.top - bounds.top - (bounds.height - row.height) / 2
  }
}
revealEntry($('.tree'))
document.querySelectorAll<HTMLButtonElement>('[aria-controls="drawer"]').forEach((button) => {
  button.onclick = () => {
    const drawer = $<HTMLDialogElement>('#drawer')
    drawer.showModal()
    revealEntry(drawer)
  }
})
$('[data-close]').onclick = () => $<HTMLDialogElement>('#drawer').close()
if ($('#missing')) $('#missing').textContent = location.pathname
document.addEventListener('keydown', (e) => {
  if (
    e.isComposing ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.key !== '/' ||
    /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName) ||
    $('dialog[open]')
  )
    return
  e.preventDefault()
  $('.search input').focus({ preventScroll: true })
})
initSearch()
async function copy(button: HTMLElement, text: string) {
  if (button.hasAttribute('data-feedback')) return
  button.setAttribute('data-feedback', '')
  const old = Array.from(button.childNodes)
  try {
    await navigator.clipboard.writeText(text)
    button.textContent = '已复制'
  } catch {
    button.textContent = '复制失败'
  }
  setTimeout(() => {
    button.replaceChildren(...old)
    button.removeAttribute('data-feedback')
  }, 1400)
}
document
  .querySelectorAll<HTMLElement>('[data-copy]')
  .forEach(
    (b) =>
      (b.onclick = () =>
        copy(b, location.origin + location.pathname + '#' + encodeURIComponent(b.dataset.copy!))),
  )
document.querySelectorAll<HTMLElement>('pre:has(code)').forEach((pre) => {
  const btn = document.createElement('button')
  btn.textContent = '复制'
  btn.onclick = () => copy(btn, pre.querySelector('code')!.textContent || '')
  pre.prepend(btn)
})
const headings = [...document.querySelectorAll<HTMLElement>('.prose h2[id],.prose h3[id]')]
function track() {
  const current = headings.findLast((e) => e.getBoundingClientRect().top < 150) ?? headings[0]
  document
    .querySelectorAll<HTMLAnchorElement>('.toc div a')
    .forEach((link) =>
      link.classList.toggle('active', decodeURIComponent(link.hash.slice(1)) === current?.id),
    )
}
if (headings.length) {
  track()
  window.addEventListener('scroll', track, { passive: true })
}
window.addEventListener('beforeprint', () =>
  document.querySelectorAll('main details:not([open])').forEach((d) => {
    d.setAttribute('data-print', '')
    d.setAttribute('open', '')
  }),
)
window.addEventListener('afterprint', () =>
  document.querySelectorAll('[data-print]').forEach((d) => {
    d.removeAttribute('open')
    d.removeAttribute('data-print')
  }),
)
