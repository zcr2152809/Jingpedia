import type { Assets } from './assets.ts'
import type { Entry } from './content.ts'
import { h, listing } from './base.ts'
import { z } from 'zod'
const str = z.string().min(1),
  point = z.number().min(0).max(100)
const hotspot = z.object({ title: str, description: str, target: str.optional() })
const part = z.object({
  node: str,
  also: z.array(str).optional(),
  label: str,
  description: str,
  target: str.optional(),
})
const slider = z
  .object({
    clip: str,
    min: z.number(),
    max: z.number(),
    initial: z.number(),
    unit: z.string().default(''),
  })
  .refine(
    ({ min, max, initial }) => min < max && min <= initial && initial <= max,
    '滑杆范围或初始位置无效',
  )
const xyz = z.tuple([z.number(), z.number(), z.number()])
const flight = z.object({
  frame: str,
  radius: z.number().positive(),
  pose: z.array(z.number()),
  views: z
    .array(
      z
        .object({
          label: str,
          eye: xyz,
          target: xyz,
        })
        .refine(({ eye, target }) => eye.some((v, i) => v !== target[i]), '机位与目标不能重合'),
    )
    .min(1),
})
export type FlightConfig = z.infer<typeof flight>
const gallery = z.array(z.object({ src: str, alt: str, caption: str.optional() })).min(1)
const image = (src: string, alt: string) =>
  `<a class="zoom" href="${h(src)}"><img loading="lazy" decoding="async" src="${h(src)}" alt="${h(alt)}"></a>`
export function component(
  name: string,
  p: Record<string, string>,
  a: Assets,
  target: (id: string) => Entry,
): string {
  const prop = (key: string) => {
    if (!p[key]) throw Error(name + ' 缺少参数 ' + key)
    return p[key]
  }
  const src = () => a.file(prop('src'))
  const caption = (fallback = '') => {
    const parts = [p.caption || fallback, p.credit].filter(Boolean).map(h)
    if (p.source) {
      const url = z.url({ protocol: /^https?$/ }).parse(p.source)
      parts.push(`<a href="${h(url)}">来源</a>`)
    }
    return parts.length ? `<figcaption>${parts.join(' · ')}</figcaption>` : ''
  }
  const link = (id?: string) => {
    if (!id) return ''
    const t = target(id)
    return ` <a href="${t.url}">${h(t.title)} ↗</a>`
  }
  switch (name) {
    case 'EntryCard': {
      const e = target(prop('target'))
      return listing(e, h(e.title) + ' ↗', h(e.description))
    }
    case 'Figure': {
      const pic = image(src(), p.alt || '插图')
      return p.inline ? pic : `<figure>${pic}${caption()}</figure>`
    }
    case 'Gallery': {
      const items = gallery.parse(a.json(prop('src')))
      return `<figure class="gallery" tabindex="0" aria-label="图集"><div class="slides">${items.map((i) => `<div>${image(a.file(i.src), i.alt)}<figcaption>${h(i.caption || i.alt)}</figcaption></div>`).join('')}</div><div class="tools" hidden></div>${caption()}</figure>`
    }
    case 'Audio': {
      const file = src()
      return `<figure class="box"><strong>${h(prop('title'))}</strong><audio controls preload="metadata" src="${file}"></audio><figcaption>${h(prop('transcript'))}　<a href="${file}" download>下载音频</a></figcaption></figure>`
    }
    case 'Video': {
      const file = src()
      return `<figure><video controls playsinline preload="metadata" src="${file}" poster="${a.file(prop('poster'))}">${p.captions ? `<track kind="subtitles" default label="中文" srclang="zh" src="${a.file(p.captions)}">` : ''}</video>${caption()}<a href="${file}" download>下载视频</a></figure>`
    }
    case 'Diagram': {
      const items = z
        .array(hotspot.extend({ x: point, y: point }))
        .min(1)
        .parse(a.json(prop('hotspots')))
      return `<figure class="diagram"><div class="map"><img src="${src()}" alt="${h(prop('alt'))}">${items.map((v, i) => `<button aria-label="${h(v.title)}" style="left:${v.x}%;top:${v.y}%">${i + 1}</button>`).join('')}</div>${caption()}<ol>${items.map((v) => `<li><strong>${h(v.title)}</strong>　${h(v.description)}${link(v.target)}</li>`).join('')}</ol></figure>`
    }
    case 'Timeline': {
      const items = z
        .array(hotspot.extend({ time: str }))
        .parse(a.json(prop('src')))
        .sort((a, b) => a.time.localeCompare(b.time, 'zh', { numeric: true }))
      return `<ol class="timeline">${items.map((t) => `<li><details><summary>${h(t.time)}　${h(t.title)}</summary>${h(t.description)}${link(t.target)}</details></li>`).join('')}</ol>`
    }
    case 'Simulation': {
      if (p.type !== 'wave') throw Error('已注册的模拟类型为 wave')
      const f = z.coerce
          .number()
          .min(0.25)
          .max(5)
          .parse(p.frequency ?? 1),
        amp = z.coerce
          .number()
          .min(0)
          .max(1)
          .parse(p.amplitude ?? 0.75)
      const d = Array.from(
        { length: 481 },
        (_, i) => i + ',' + (80 - 70 * amp * Math.sin((2 * Math.PI * f * i) / 240)).toFixed(2),
      ).join(' ')
      return `<figure class="wave box"><svg viewBox="0 0 480 160" role="img" aria-label="正弦波静态示意"><polyline points="${d}" fill="none" stroke="currentColor"/></svg><canvas width="960" height="320" hidden></canvas>
      <div class="tools" hidden><label>频率<input type="range" min=".25" max="5" step=".25" value="${f}"><output></output></label><label>振幅<input type="range" min="0" max="1" step=".05" value="${amp}"><output></output></label><button>暂停</button><button>复位</button></div>
      ${caption('横轴为两秒。频率表示每秒的周期数，振幅表示波峰到中线的距离。')}</figure>`
    }
    case 'Chart': {
      const data = z
        .array(z.record(str, z.union([z.string(), z.number(), z.null()])))
        .parse(a.json(prop('src')))
      const x = prop('x'),
        y = prop('y'),
        xl = h(p.xLabel || x),
        yl = h(p.yLabel || y)
      if (!['line', 'bar'].includes(p.type)) throw Error('图表 type 应为 line 或 bar')
      const ok = data.length && data.every((r) => r[x] != null && typeof r[y] === 'number')
      return `<figure class="chart box" data-type="${p.type}"><strong>${yl}</strong>${ok ? '<output aria-live="polite">移动指针或聚焦数据点查看数值</output>' : '<p>数据为空、缺列或数值无效，请检查 ' + h(x) + ' 和 ' + h(y) + '</p>'}
      <details open><summary>数据表</summary><table><thead><tr><th>${xl}</th><th>${yl}</th></tr></thead><tbody>${data.map((r) => `<tr><td>${h(r[x] ?? '—')}</td><td>${h(r[y] ?? '—')}</td></tr>`).join('')}</tbody></table></details>${caption(xl)}</figure>`
    }
    case 'Model3D': {
      const { src: file, names, animations } = a.model(prop('src'))
      const config = p.parts
        ? z
            .object({
              parts: z.array(part),
              sliders: z.array(slider).min(1).optional(),
              flight: flight.optional(),
            })
            .parse(a.json(p.parts))
        : { parts: [] }
      const { parts, sliders, flight: fly } = config
      const used = new Set<string>()
      function resolveNode(node: string) {
        const choices = names.filter((n) =>
          node.includes('/') ? n === node : n.split('/').at(-1) === node,
        )
        if (choices.length !== 1) throw Error('模型节点缺失或重名，请使用唯一节点路径 ' + node)
        return choices[0]
      }
      function bindPart(node: string) {
        const path = resolveNode(node)
        if (used.has(path)) throw Error('部件重复绑定模型节点 ' + node)
        used.add(path)
        return path
      }
      const bound = parts.map((v) => {
        const t = v.target ? target(v.target) : null
        return {
          ...v,
          node: bindPart(v.node),
          also: v.also?.map(bindPart),
          url: t?.url,
          title: t?.title,
        }
      })
      const clips = new Set<string>()
      for (const { clip } of sliders ?? []) {
        if (clips.has(clip) || animations.filter((name) => name === clip).length !== 1)
          throw Error('滑杆对应的动画片段缺失或重名 ' + clip)
        clips.add(clip)
      }
      const manual = sliders ? ` data-sliders="${h(JSON.stringify(sliders))}"` : ''
      let flightAttr = ''
      if (fly) {
        if (
          !sliders ||
          fly.pose.length !== sliders.length ||
          sliders.some(({ min, max }, i) => fly.pose[i] < min || fly.pose[i] > max)
        )
          throw Error('漫游姿态需要按顺序给出每条滑杆范围内的值')
        flightAttr = ` data-flight="${h(JSON.stringify({ ...fly, frame: resolveNode(fly.frame) }))}"`
      }
      return `<figure class="viewer box" data-src="${file}" data-parts="${h(JSON.stringify(bound))}"${manual}${flightAttr}><div class="stage"><img class="poster" src="${a.file(prop('poster'))}" alt="${h(prop('alt'))}"><button class="load primary">加载三维模型</button></div>
      <div role="status" class="status"></div><div class="controls"></div>${sliders ? '' : caption(p.alt)}<details class="parts" ${parts.length ? '' : 'hidden'}><summary>部件列表</summary>${bound.map((v, i) => `<div><button data-part="${i}">${h(v.label)}</button> ${h(v.description)} ${v.url ? `<a href="${v.url}">${h(v.title)} ↗</a>` : ''}</div>`).join('')}</details>${sliders ? caption(p.alt) : ''}</figure>`
    }
    default:
      throw Error('未注册组件 ' + name)
  }
}
