import { h } from '../lib/base.ts'
for (const a of document.querySelectorAll<HTMLAnchorElement>('.zoom')) {
  const img = a.querySelector('img')!
  a.onclick = (e) => {
    e.preventDefault()
    const modal = document.createElement('dialog')
    modal.className = 'lightbox'
    modal.innerHTML = `<div class="tools"><button>缩小</button><button>放大</button><button>关闭</button></div><div><img src="${h(a.href)}" alt="${h(img.alt)}"></div>`
    document.body.append(modal)
    const buttons = modal.querySelectorAll('button')
    let scale = 1
    function zoom(d: number) {
      scale = Math.max(0.5, Math.min(4, scale + d))
      const pic = modal.querySelector('img')!
      pic.style.width = scale * 80 + 'vw'
      pic.style.maxHeight = scale * 75 + 'vh'
    }
    buttons[0].onclick = () => zoom(-0.25)
    buttons[1].onclick = () => zoom(0.25)
    buttons[2].onclick = () => modal.close()
    modal.onclose = () => {
      modal.remove()
      a.focus()
    }
    modal.showModal()
  }
  function fail() {
    a.textContent = img.alt + ' · 图片无法显示，请检查文件'
  }
  img.onerror = fail
  if (img.complete && !img.naturalWidth) fail()
}
for (const g of document.querySelectorAll<HTMLElement>('.gallery')) {
  const slides = [...g.querySelectorAll<HTMLElement>('.slides>div')]
  const tools = g.querySelector<HTMLElement>('.tools')!
  tools.hidden = false
  let index = 0
  const buttons = slides.map((s, i) => {
    const b = document.createElement('button')
    const img = s.querySelector('img')
    if (img) {
      img.loading = 'eager'
      b.append(img.cloneNode())
      img.addEventListener('error', () => {
        b.disabled = true
        show(index)
      })
    } else b.disabled = true
    b.onclick = () => show(i)
    tools.append(b)
    return b
  })
  const count = document.createElement('output')
  tools.append(count)
  function show(i: number, d = 1) {
    for (let j = 0; j < slides.length; j++) {
      index = (i + j * d + slides.length * 2) % slides.length
      if (!buttons[index].disabled) break
    }
    buttons.forEach((b, n) => {
      b.setAttribute('aria-pressed', String(index === n))
      slides[n].hidden = n !== index
    })
    count.textContent =
      index + 1 + ' / ' + slides.length + (buttons.some((b) => b.disabled) ? ' · 有图片无法读取' : '')
  }
  g.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      const d = e.key === 'ArrowLeft' ? -1 : 1
      show(index + d, d)
    }
  }
  show(0)
}
for (const d of document.querySelectorAll('.diagram')) {
  const items = d.querySelectorAll('li')
  d.querySelectorAll('button').forEach(
    (b, i) =>
      (b.onclick = () => {
        items.forEach((li, j) => (li.hidden = i !== j))
        d.querySelectorAll('button').forEach((btn, j) =>
          btn.setAttribute('aria-pressed', String(i === j)),
        )
      }),
  )
}
for (const w of document.querySelectorAll<HTMLElement>('.wave')) {
  const canvas = w.querySelector('canvas')!,
    ctx = canvas.getContext('2d')
  if (!ctx) continue
  canvas.hidden = false
  w.querySelector('svg')!.style.display = 'none'
  w.querySelector<HTMLElement>('.tools')!.hidden = false
  const [freq, amp] = w.querySelectorAll('input'),
    [hz, value] = w.querySelectorAll('output')
  const [toggle, reset] = w.querySelectorAll('button')
  let playing = !matchMedia('(prefers-reduced-motion:reduce)').matches,
    time = 0,
    frame = 0,
    last = 0,
    visible = false
  function paint(now = 0) {
    cancelAnimationFrame(frame)
    if (now && last) time += (now - last) / 1000
    last = now
    const f = +freq.value,
      a = +amp.value
    hz.value = f + ' Hz'
    value.value = String(a)
    ctx!.clearRect(0, 0, 960, 320)
    const style = getComputedStyle(canvas)
    ctx!.strokeStyle = style.getPropertyValue('--mute')
    ctx!.globalAlpha = 0.45
    ctx!.lineWidth = 1
    ctx!.beginPath()
    for (let x = 0; x <= 960; x += 120) {
      ctx!.moveTo(x, 0)
      ctx!.lineTo(x, 320)
    }
    ctx!.moveTo(0, 160)
    ctx!.lineTo(960, 160)
    ctx!.stroke()
    ctx!.beginPath()
    ctx!.globalAlpha = 1
    ctx!.strokeStyle = style.color
    ctx!.lineWidth = 4
    for (let x = 0; x < 960; x++)
      ctx!.lineTo(x, 160 - 138 * a * Math.sin(Math.PI * 2 * f * (x / 480 - time)))
    ctx!.stroke()
    toggle.textContent = playing ? '暂停' : '播放'
    if (playing && visible && !document.hidden) frame = requestAnimationFrame(paint)
  }
  toggle.onclick = () => {
    playing = !playing
    paint()
  }
  reset.onclick = () => {
    freq.value = freq.defaultValue
    amp.value = amp.defaultValue
    time = 0
    paint()
  }
  amp.oninput = freq.oninput = () => paint()
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    paint()
  }).observe(w)
  document.addEventListener('visibilitychange', () => paint())
  document.querySelector('#theme')?.addEventListener('change', () => paint())
  paint()
}
for (const chart of document.querySelectorAll<HTMLElement>('.chart:has(output)')) {
  const data = [...chart.querySelectorAll('tbody tr')].map((tr) => ({
    x: tr.children[0].textContent!,
    y: Number(tr.children[1].textContent),
  }))
  const bar = chart.dataset.type === 'bar',
    min = Math.min(0, ...data.map((v) => v.y)),
    max = Math.max(0, ...data.map((v) => v.y))
  const y = (v: number) => 184 - ((v - min) * 162) / (max - min || 1)
  const nums = data.map((v) => Number(v.x)),
    start = Math.min(...nums),
    span = Math.max(...nums) - start
  const x = (i: number) =>
    !bar && span ? 56 + (488 * (nums[i] - start)) / span : 40 + ((i + 0.5) * 520) / data.length
  const width = 270 / data.length
  const details = chart.querySelector('details')!
  details.open = false
  details.insertAdjacentHTML(
    'beforebegin',
    `<svg viewBox="0 0 600 230" aria-label="交互图表"><path d="M36 12V190M36 ${y(0)}H580" stroke="currentColor" fill="none"/>${bar ? '' : `<polyline fill="none" stroke="var(--accent)" stroke-width="3" points="${data.map((v, i) => x(i) + ',' + y(v.y)).join(' ')}"/>`}${data.map((v, i) => `<g tabindex="0" aria-label="${h(v.x)}，${v.y}">${bar ? `<rect x="${x(i) - width / 2}" width="${width}" y="${Math.min(y(v.y), y(0))}" height="${Math.max(2, Math.abs(y(0) - y(v.y)))}"/>` : `<circle cx="${x(i)}" cy="${y(v.y)}" r="7"/>`}<text x="${x(i)}" y="213" text-anchor="middle">${h(v.x)}</text></g>`).join('')}</svg>`,
  )
  chart.querySelectorAll<SVGGElement>('g').forEach((g, i) => {
    g.onfocus = g.onmouseenter = () => {
      chart.querySelector('output')!.value = data[i].x + ' → ' + data[i].y
    }
  })
}
for (const viewer of document.querySelectorAll<HTMLElement>('.viewer')) {
  const btn = viewer.querySelector<HTMLButtonElement>('.load')!
  btn.onclick = async () => {
    if (btn.disabled) return
    btn.disabled = true
    btn.textContent = '加载中…'
    try {
      const { openViewer } = await import('./viewer.ts')
      await openViewer(viewer)
    } catch (e) {
      viewer.querySelector('.status')!.textContent = '加载失败。' + String(e)
      btn.disabled = false
      btn.textContent = '重试'
    }
  }
}
