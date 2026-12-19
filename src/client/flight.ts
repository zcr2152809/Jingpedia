import { Euler, Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import type { FlightConfig } from '../lib/components.ts'
import { flightCollision } from './flight-collision.ts'

export function mountFlight(
  view: HTMLElement,
  frame: Object3D,
  config: FlightConfig,
  signal: AbortSignal,
  assemble: (inside: boolean) => void,
  draw: () => void,
) {
  const stage = view.querySelector<HTMLElement>('.stage')!
  const canvas = stage.querySelector('canvas')!
  const panel = view.querySelector<HTMLElement>('.controls')!
  const tools = panel.querySelector<HTMLElement>('.tools')!
  const toggle = document.createElement('button')
  toggle.dataset.act = 'flight'
  toggle.className = 'primary'
  toggle.textContent = '灰尘视角'
  tools.prepend(toggle)
  const nav = document.createElement('div')
  nav.className = 'flight-nav'
  nav.hidden = true
  const help = document.createElement('span')
  help.textContent = '拖动环顾 · WASD 移动 · Q 降 E 升 · Shift 慢速'
  nav.append(help)
  panel.prepend(nav)
  const pad = document.createElement('div')
  pad.className = 'flight-pad'
  pad.hidden = true
  stage.append(pad)
  const camera = new PerspectiveCamera()
  const euler = new Euler(0, 0, 0, 'YXZ')
  const basis = new Quaternion()
  const keys = new Set<string>()
  const contacts = new Map<number, string>()
  const velocity = new Vector3(),
    desired = new Vector3(),
    step = new Vector3()
  let active = false,
    raf = 0,
    last = 0,
    scale = 1
  let move: ReturnType<typeof flightCollision> | undefined
  let drag: { id: number; x: number; y: number } | undefined
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const label = canvas.getAttribute('aria-label')
  const tabIndex = canvas.getAttribute('tabindex')
  function resize(aspect: number) {
    camera.aspect = aspect
    camera.fov = Math.min(79, (360 / Math.PI) * Math.atan(1.24 / aspect))
    // Keep all four near-plane corners inside the sphere at the widest FOV.
    camera.near = config.radius * scale * 0.44
    camera.far = scale * 100
    camera.updateProjectionMatrix()
  }
  function aim() {
    euler.x = Math.max(-1.565, Math.min(1.565, euler.x))
    camera.quaternion.setFromEuler(euler).premultiply(basis)
  }
  function stop() {
    keys.clear()
    contacts.clear()
    drag = undefined
    velocity.setScalar(0)
    cancelAnimationFrame(raf)
    raf = last = 0
  }
  function reset(i = 0) {
    stop()
    const preset = config.views[i]
    camera.position.fromArray(preset.eye).applyMatrix4(frame.matrixWorld)
    const n = desired.fromArray(preset.target).sub(step.fromArray(preset.eye)).normalize()
    euler.set(Math.asin(n.y), Math.atan2(-n.x, -n.z), 0)
    aim()
    canvas.focus({ preventScroll: true })
    draw()
  }
  for (const [i, preset] of config.views.entries()) {
    const btn = document.createElement('button')
    btn.textContent = preset.label
    btn.onclick = () => reset(i)
    nav.append(btn)
  }
  function toggleMode() {
    stop()
    active = !active
    toggle.textContent = active ? '返回俯瞰' : '灰尘视角'
    view.toggleAttribute('data-flying', active)
    pad.hidden = nav.hidden = !active
    assemble(active)
    if (active) {
      frame.updateWorldMatrix(true, true)
      frame.getWorldQuaternion(basis)
      scale = frame.getWorldScale(step).x
      move ??= flightCollision(frame, config.radius * scale)
      resize(stage.clientWidth / Math.max(1, stage.clientHeight))
      canvas.tabIndex = 0
      canvas.setAttribute(
        'aria-label',
        '灰尘视角，拖动或用方向键环顾，WASD 移动，Q 下降，E 上升，Esc 返回俯瞰',
      )
      reset()
    } else {
      if (label == null) canvas.removeAttribute('aria-label')
      else canvas.setAttribute('aria-label', label)
      if (tabIndex == null) canvas.removeAttribute('tabindex')
      else canvas.setAttribute('tabindex', tabIndex)
      toggle.focus({ preventScroll: true })
      draw()
    }
  }
  toggle.onclick = toggleMode
  function held(key: string) {
    if (keys.has(key)) return 1
    for (const action of contacts.values()) if (action === key) return 1
    return 0
  }
  function tick(now: number) {
    raf = 0
    const dt = last ? Math.min(0.06, (now - last) / 1000) : 1 / 60
    last = now
    const turn = held('ArrowLeft') - held('ArrowRight')
    const pitch = held('ArrowUp') - held('ArrowDown')
    euler.y += turn * dt * 1.65
    euler.x += pitch * dt * 1.65
    aim()
    // Move level while looking up or down. Vertical movement is independent.
    const x = held('KeyD') - held('KeyA'),
      z = held('KeyS') - held('KeyW')
    const c = Math.cos(euler.y),
      s = Math.sin(euler.y)
    desired
      .set(c * x + s * z, held('KeyE') - held('KeyQ'), c * z - s * x)
      .normalize()
      .applyQuaternion(basis)
      .multiplyScalar((held('ShiftLeft') || held('ShiftRight') ? 0.19 : 1.1) * scale)
    velocity.lerp(desired, reduced.matches ? 1 : 1 - Math.exp(-dt * 14))
    if (velocity.lengthSq() > 0.000001) {
      // Bound the number of collision substeps even for a very small sphere.
      step
        .copy(velocity)
        .multiplyScalar(dt)
        .clampLength(0, config.radius * scale * 64)
      move!(camera.position, step)
    }
    draw()
    if (turn || pitch || velocity.lengthSq() > 0.000001) wake()
    else last = 0
  }
  function wake() {
    if (!raf) raf = requestAnimationFrame(tick)
  }
  view.addEventListener(
    'keydown',
    (e) => {
      if (!active || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape' && !document.fullscreenElement) {
        e.preventDefault()
        toggleMode()
      } else if (/^(Key[WASDQE]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(e.code)) {
        e.preventDefault()
        keys.add(e.code)
        wake()
      }
    },
    { signal },
  )
  window.addEventListener('keyup', (e) => keys.delete(e.code), { signal })
  view.addEventListener(
    'focusout',
    (e) => {
      if (!view.contains(e.relatedTarget as Node | null)) stop()
    },
    { signal },
  )
  window.addEventListener('blur', stop, { signal })
  document.addEventListener('visibilitychange', stop, { signal })
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (!active || drag || e.button !== 0) return
      canvas.focus({ preventScroll: true })
      canvas.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
    },
    { signal },
  )
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (drag?.id !== e.pointerId) return
      const k = Math.PI / Math.min(780, Math.max(270, canvas.clientWidth * 0.86))
      euler.y -= (e.clientX - drag.x) * k
      euler.x -= (e.clientY - drag.y) * k
      drag.x = e.clientX
      drag.y = e.clientY
      aim()
      draw()
    },
    { signal },
  )
  canvas.addEventListener(
    'lostpointercapture',
    (e) => {
      if (e.pointerId === drag?.id) drag = undefined
    },
    { signal },
  )
  for (const [key, label, text] of [
    ['KeyW', '前进', '↑'],
    ['KeyA', '左移', '←'],
    ['KeyS', '后退', '↓'],
    ['KeyD', '右移', '→'],
    ['KeyE', '上升', '升'],
    ['KeyQ', '下降', '降'],
  ]) {
    const button = document.createElement('button')
    button.textContent = text
    button.setAttribute('aria-label', label)
    button.style.gridArea = key
    button.onpointerdown = (e) => {
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      contacts.set(e.pointerId, key)
      wake()
    }
    button.onlostpointercapture = (e) => contacts.delete(e.pointerId)
    button.oncontextmenu = (e) => e.preventDefault()
    pad.append(button)
  }
  signal.addEventListener(
    'abort',
    () => {
      stop()
      pad.remove()
      view.removeAttribute('data-flying')
    },
    { once: true },
  )
  return {
    get active() {
      return active
    },
    reset,
    camera,
    resize,
    stop,
  }
}
