import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { h } from '../lib/base.ts'
import type { FlightConfig } from '../lib/components.ts'
import type { mountFlight } from './flight.ts'
type Part = {
  node: string
  also?: string[]
  label: string
  description: string
  url?: string
  title?: string
}
type Slider = { clip: string; min: number; max: number; initial: number; unit: string }
type Mesh = T.Mesh<T.BufferGeometry, T.Material | T.Material[]>
function release(root: T.Object3D) {
  const resources = new Set<{ dispose: () => void }>()
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh || obj instanceof T.Points || obj instanceof T.Line)) return
    resources.add(obj.geometry)
    if (obj instanceof T.SkinnedMesh) resources.add(obj.skeleton)
    for (const m of [obj.material].flat()) {
      resources.add(m)
      for (const v of Object.values(m))
        if (v instanceof T.Texture) {
          if (typeof ImageBitmap !== 'undefined' && v.image instanceof ImageBitmap) v.image.close()
          resources.add(v)
        }
    }
  })
  resources.forEach((r) => r.dispose())
}
export async function openViewer(view: HTMLElement) {
  const q = <E extends HTMLElement = HTMLElement>(s: string) => view.querySelector<E>(s)!
  const stage = q('.stage'),
    panel = q('.controls'),
    poster = q('.poster'),
    load = q<HTMLButtonElement>('.load'),
    status = q('.status')
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true })
  if (!context) throw Error('此环境无法启用 WebGL 2，请检查浏览器图形加速。')
  const renderer = new T.WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
    // Keep millimetre-scale finishes distinct from their backing at room overview distances.
    logarithmicDepthBuffer: !!view.dataset.flight,
  })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(40, 1, 0.01, 1000)
  const events = new AbortController(),
    { signal } = events
  const parts: Part[] = JSON.parse(view.dataset.parts!)
  let flight: ReturnType<typeof mountFlight> | undefined
  const flightConfig: FlightConfig | undefined = view.dataset.flight
    ? JSON.parse(view.dataset.flight)
    : undefined
  const sliders: Slider[] | undefined = view.dataset.sliders
    ? JSON.parse(view.dataset.sliders)
    : undefined
  let controls: OrbitControls | undefined,
    mixer: T.AnimationMixer | undefined,
    resize: ResizeObserver | undefined,
    visibility: IntersectionObserver | undefined
  let frame = 0,
    disposed = false,
    playing = false,
    visible = true,
    last = 0
  let clearTint = () => {}
  function close(reason = '') {
    if (disposed) return
    disposed = true
    events.abort()
    cancelAnimationFrame(frame)
    resize?.disconnect()
    visibility?.disconnect()
    controls?.dispose()
    mixer?.stopAllAction()
    clearTint()
    release(scene)
    renderer.dispose()
    renderer.forceContextLoss()
    canvas.remove()
    if (document.fullscreenElement === view) void document.exitFullscreen()
    poster.hidden = load.hidden = load.disabled = false
    panel.replaceChildren()
    q('.parts').removeAttribute('open')
    view.querySelectorAll('[data-part]').forEach((b) => b.removeAttribute('aria-pressed'))
    status.textContent = reason
    load.textContent = reason ? '重试' : '加载三维模型'
    for (const key of ['camera', 'pose', 'time', 'selected', 'playing', 'rendering'])
      delete view.dataset[key]
  }
  canvas.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault()
      close('图形上下文已丢失，请重试。')
    },
    { signal },
  )
  window.addEventListener('pagehide', () => close(), { signal })
  try {
    const manager = new T.LoadingManager()
    let missing = false
    manager.onError = () => {
      missing = true
    }
    const gltf = await new GLTFLoader(manager).loadAsync(view.dataset.src!, (e) => {
      if (!disposed && e.total)
        load.textContent = '加载 ' + Math.round((e.loaded * 100) / e.total) + '%'
    })
    const root = gltf.scene
    if (disposed) {
      release(root)
      return
    }
    scene.add(root)
    if (missing) throw Error('模型贴图或缓冲区不可用')
    const player = (mixer = new T.AnimationMixer(root))
    const clips = gltf.animations.filter((a) => a.duration > 0)
    // Separate, paused tracks can be scrubbed in any order. No frame loop is needed.
    const tracks = sliders?.map((spec) => {
      const clip = clips.find((c) => c.name === spec.clip)
      if (!clip) throw Error('模型缺少动画片段 ' + spec.clip)
      const duration = clip.duration
      const act = player.clipAction(clip).setLoop(T.LoopOnce, 1).play()
      act.paused = act.clampWhenFinished = true
      const label = document.createElement('label')
      label.innerHTML = `<span>${h(spec.clip)}</span><input type="range" min="${spec.min}" max="${spec.max}" step="any" aria-label="${h(spec.clip)}"><output></output>`
      const input = label.querySelector('input')!
      const output = label.querySelector('output')!
      function set(value: number) {
        input.value = String(value)
        act.time = ((value - spec.min) * duration) / (spec.max - spec.min)
        output.textContent = Number(value.toFixed(1)) + spec.unit
        input.setAttribute('aria-valuetext', output.textContent)
      }
      input.oninput = () => {
        set(input.valueAsNumber)
        player.update(0)
        paint()
      }
      set(spec.initial)
      return { label, set, value: () => input.valueAsNumber, reset: () => set(spec.initial) }
    })
    if (tracks) {
      player.update(0)
      camera.fov = 28
    }
    const box = new T.Box3().setFromObject(root, true)
    const center = box.getCenter(new T.Vector3()),
      size = box.getSize(new T.Vector3()),
      radius = size.length() / 2
    if (!Number.isFinite(radius) || radius <= 0) throw Error('空场景或无效尺寸')
    function findNode(path: string) {
      let parent: T.Object3D = root
      for (const name of path.split('/')) {
        const obj = parent.children.find(
          (o) =>
            o.userData.name === name ||
            o.name === name ||
            '#' + gltf.parser.associations.get(o)?.nodes === name,
        )
        if (!obj) throw Error('找不到部件 ' + path)
        parent = obj
      }
      return parent
    }
    const groups = parts.map((p) => [p.node, ...(p.also ?? [])].map(findNode))
    const nodes = groups.map((group) => group[0])
    const owners = new Map<T.Object3D, number>()
    groups.forEach((group, i) => group.forEach((node) => owners.set(node, i)))
    const flightFrame = flightConfig && findNode(flightConfig.frame)
    const undersideParts = [...owners.keys()].filter((o) =>
      Number.isFinite(o.userData.visibleBelowY),
    )
    const localEye = new T.Vector3()
    if (flightFrame && Array.isArray(flightFrame.userData.interiorLights)) {
      const { lightInterior } = await import('./interior-light.ts')
      if (disposed) return
      lightInterior(flightFrame, flightFrame.userData.interiorLights)
    } else {
      const sun = new T.DirectionalLight(0xfff3d9, 2.6)
      sun.position.set(4, 7, 8)
      const fill = new T.DirectionalLight(0xd2eaff, 1.5)
      fill.position.set(-5, 1, -3)
      scene.add(new T.HemisphereLight(0xf7ffff, 0xffe4be, 2), sun, fill)
    }
    poster.hidden = load.hidden = true
    stage.append(canvas)
    status.textContent = ''
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    camera.near = radius / 1000
    camera.far = radius * 200
    const orbit = (controls = new OrbitControls(camera, canvas))
    orbit.minDistance = radius * 0.06
    orbit.maxDistance = radius * 40
    orbit.zoomToCursor = !!tracks
    const coarse = !tracks && matchMedia('(pointer:coarse)').matches
    if (coarse) {
      orbit.enabled = false
      canvas.style.touchAction = 'pan-y'
    }
    const zoomButtons = tracks
      ? ''
      : '<button data-act="in">放大</button><button data-act="out">缩小</button>'
    panel.innerHTML = `<div class="tools"><button data-act="reset">复位</button>${zoomButtons}<button data-act="full">全屏</button>${coarse ? '<button data-act="touch">启用手势</button>' : ''}<button data-act="close">关闭模型</button></div><div class="anim"></div><div class="partInfo" hidden></div>`
    if (tracks) {
      const anim = q('.anim')
      panel.prepend(anim)
      anim.append(...tracks.map((track) => track.label))
      canvas.setAttribute('aria-label', '拖动旋转，滚轮缩放，右键拖动平移。触屏用双指缩放或平移。')
    }
    const pins = parts.map((p, i) => {
      const pin = document.createElement('button')
      pin.className = 'pin'
      pin.textContent = p.label
      pin.onclick = () => pickPart(i)
      stage.append(pin)
      signal.addEventListener('abort', () => pin.remove())
      return pin
    })
    let active = -1,
      action: T.AnimationAction | undefined,
      time = 0,
      speed = 1,
      duration = 0,
      loop = true
    let selectedNode: T.Object3D | undefined
    const eye = () => (flight?.active ? flight.camera : camera)
    function paint() {
      if (disposed) return
      if (flightFrame && undersideParts.length) {
        // Compare against the tilted model's ceiling, including orbit and zoom.
        // Layer 0 controls both rendering and raycasts without undoing manual hiding.
        const y = flight?.active
          ? -Infinity
          : flightFrame.worldToLocal(localEye.copy(camera.position)).y
        for (const part of undersideParts) {
          const show = y < part.userData.visibleBelowY
          if (part.layers.isEnabled(0) !== show)
            part.traverse((o) => (show ? o.layers.enable(0) : o.layers.disable(0)))
        }
      }
      renderer.render(scene, eye())
      pins.forEach((pin, i) => {
        if (
          active !== i ||
          !selectedNode ||
          flight?.active ||
          !selectedNode.layers.test(camera.layers)
        ) {
          pin.hidden = true
          return
        }
        const projected = selectedNode.getWorldPosition(new T.Vector3()).project(camera)
        pin.hidden =
          Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1 || Math.abs(projected.z) > 1
        pin.style.left = (projected.x + 1) * 50 + '%'
        pin.style.top = (1 - projected.y) * 50 + '%'
        const p = parts[i]
        if (p.url) pin.onclick = () => location.assign(p.url!)
      })
      view.dataset.camera = eye()
        .position.toArray()
        .map((n) => n.toFixed(4))
        .join(',')
      view.dataset.pose = JSON.stringify(nodes.map((o) => o.quaternion.toArray()))
      view.dataset.time = String(time)
    }
    let atHome = true
    orbit.addEventListener('start', () => {
      atHome = false
    })
    function fit() {
      atHome = true
      const angle = T.MathUtils.degToRad(camera.fov / 2)
      const direction = (
        tracks ? new T.Vector3(0.37, 0.31, 1) : new T.Vector3(0.22, 0.42, 1)
      ).normalize()
      const right = new T.Vector3().crossVectors(camera.up, direction).normalize()
      const up = new T.Vector3().crossVectors(direction, right)
      let dist = radius
      if (tracks) {
        // Empty corners of a bounding box waste most of the space around a sparse model.
        const vertex = new T.Vector3()
        const scale = 1.12 / Math.tan(angle)
        root.updateMatrixWorld(true)
        root.traverse((obj) => {
          if (!(obj instanceof T.Mesh)) return
          const positions = obj.geometry.getAttribute('position')
          for (let i = 0; i < positions.count; i++) {
            vertex.fromBufferAttribute(positions, i).applyMatrix4(obj.matrixWorld).sub(center)
            const size = Math.max(
              Math.abs(vertex.dot(right)) / camera.aspect,
              Math.abs(vertex.dot(up)),
            )
            dist = Math.max(dist, vertex.dot(direction) + scale * size)
          }
        })
      } else
        for (const x of [-0.5, 0.5])
          for (const y of [-0.5, 0.5])
            for (const z of [-0.5, 0.5]) {
              const corner = size.clone().multiply(new T.Vector3(x, y, z))
              const required = Math.max(
                Math.abs(corner.dot(right)) / camera.aspect,
                Math.abs(corner.dot(up)),
              )
              dist = Math.max(dist, corner.dot(direction) + (1.14 * required) / Math.tan(angle))
            }
      camera.position.copy(direction).multiplyScalar(dist).add(center)
      orbit.target.copy(center)
      orbit.update()
      paint()
    }
    function resizeCanvas() {
      const w = Math.max(1, stage.clientWidth),
        height = Math.max(1, stage.clientHeight)
      camera.aspect = w / height
      flight?.resize(camera.aspect)
      camera.updateProjectionMatrix()
      renderer.setSize(w, height, false)
      if (tracks && atHome && !flight?.active) fit()
      else paint()
    }
    resizeCanvas()
    if (!tracks) fit()
    resize = new ResizeObserver(resizeCanvas)
    resize.observe(stage)
    orbit.addEventListener('change', paint)
    function btn(act: string, fn: () => void) {
      q('button[data-act="' + act + '"]').onclick = fn
    }
    btn('reset', () => {
      if (flight?.active) {
        showPart(-1)
        flight.reset()
        return
      }
      if (tracks) {
        for (const track of tracks) track.reset()
        player.update(0)
        for (const [mesh, original] of meshes) mesh.visible = original
        showPart(-1)
      }
      fit()
    })
    btn('close', () => close())
    function zoom(f: number) {
      const delta = camera.position.clone().sub(orbit.target).multiplyScalar(f)
      camera.position.copy(orbit.target).add(delta)
      orbit.update()
    }
    if (!tracks) {
      btn('in', () => zoom(0.8))
      btn('out', () => zoom(1.25))
    }
    btn('full', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen()
        else await view.requestFullscreen()
      } catch {
        status.textContent = '全屏不可用，请使用浏览器缩放。'
      }
    })
    document.addEventListener(
      'fullscreenchange',
      () => {
        q('[data-act=full]').textContent = document.fullscreenElement === view ? '退出全屏' : '全屏'
        resizeCanvas()
      },
      { signal },
    )
    if (coarse)
      btn('touch', () => {
        orbit.enabled = !orbit.enabled
        canvas.style.touchAction = orbit.enabled ? 'none' : 'pan-y'
        q('[data-act=touch]').textContent = orbit.enabled ? '恢复滚动' : '启用手势'
      })
    function seek(value: number) {
      if (!action) return
      time = Math.min(duration, Math.max(0, value))
      action.time = time
      player.update(0)
      q<HTMLInputElement>('.seek').value = String(time)
      q('.clock').textContent = time.toFixed(2) + ' / ' + duration.toFixed(1) + ' s'
      paint()
    }
    function tick(now: number) {
      if (!playing || disposed || !visible || document.hidden) return
      const next = time + (last ? (now - last) / 1000 : 0) * speed
      last = now
      seek(next >= duration && loop ? next % duration : next)
      if (time >= duration) {
        playing = false
        schedule()
      } else frame = requestAnimationFrame(tick)
    }
    function schedule() {
      last = 0
      cancelAnimationFrame(frame)
      const run = playing && visible && !document.hidden
      view.dataset.playing = String(playing)
      view.dataset.rendering = String(run)
      if (action) q('.play').textContent = playing ? '暂停' : '播放'
      if (run) frame = requestAnimationFrame(tick)
    }
    visibility = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (!visible) flight?.stop()
      schedule()
    })
    visibility.observe(stage)
    document.addEventListener('visibilitychange', schedule, { signal })
    if (!tracks && clips.length) {
      q('.anim').innerHTML =
        `<div class="tools"><select aria-label="动画片段" class="clip">${clips.map((a, i) => `<option value="${i}">${h(a.name || '片段 ' + (i + 1))}</option>`).join('')}</select><button class="play">播放</button><button class="start">回到起点</button><input class="seek" type="range" aria-label="动画时间轴" min="0" step=".001"><span class="clock"></span><select aria-label="播放速度" class="speed">${[0.25, 0.5, 1, 1.5, 2].map((n) => `<option value="${n}" ${n === 1 ? 'selected' : ''}>${n}×</option>`).join('')}</select><label><input class="loop" type="checkbox" checked>循环</label></div>`
      const clip = q<HTMLSelectElement>('.clip'),
        slider = q<HTMLInputElement>('.seek')
      function choose() {
        playing = false
        player.stopAllAction()
        const selected = clips[+clip.value]
        duration = selected.duration
        slider.max = String(duration)
        action = player.clipAction(selected).reset().setLoop(T.LoopOnce, 1).play()
        action.clampWhenFinished = true
        action.paused = true
        seek(0)
        schedule()
      }
      clip.onchange = choose
      choose()
      slider.oninput = () => {
        playing = false
        schedule()
        seek(+slider.value)
      }
      q('.play').onclick = () => {
        if (time >= duration) seek(0)
        playing = !playing
        schedule()
      }
      q('.start').onclick = () => {
        playing = false
        schedule()
        seek(0)
      }
      q('.loop').onchange = () => (loop = q<HTMLInputElement>('.loop').checked)
      q('.speed').onchange = () => (speed = +q<HTMLSelectElement>('.speed').value)
    }
    const meshes = new Map<Mesh, boolean>()
    root.traverse((o) => {
      if (o instanceof T.Mesh) meshes.set(o, o.visible)
    })
    const belongs = (mesh: T.Object3D, ancestor: T.Object3D): boolean =>
      mesh === ancestor || (!!mesh.parent && belongs(mesh.parent, ancestor))
    if (flightConfig && flightFrame && tracks) {
      const { mountFlight } = await import('./flight.ts')
      if (disposed) return
      const sky = new T.Color(0xf1f7ff)
      let saved: number[] = []
      flight = mountFlight(
        view,
        flightFrame,
        flightConfig,
        signal,
        (inside) => {
          orbit.enabled = !inside
          scene.background = inside ? sky : null
          if (inside) saved = tracks.map((t) => t.value())
          tracks.forEach((t, i) => t.set((inside ? flightConfig.pose : saved)[i]))
          player.update(0)
          for (const [mesh, original] of meshes) mesh.visible = original
          showPart(-1)
        },
        paint,
      )
    }
    function pickPart(i: number, pickedNode = nodes[i]) {
      if (flightConfig && i >= 0 && active === i) {
        for (const [mesh, visible] of meshes) mesh.visible = visible
        showPart(-1)
      } else showPart(i, pickedNode)
    }
    function showPart(i: number, pickedNode = nodes[i]) {
      clearTint()
      active = i
      selectedNode = pickedNode
      const info = q('.partInfo')
      info.hidden = i < 0
      const p = parts[i]
      view
        .querySelectorAll<HTMLElement>('[data-part]')
        .forEach((b, n) => b.setAttribute('aria-pressed', String(n === i)))
      view.dataset.selected = p?.node ?? ''
      if (i < 0) {
        paint()
        return
      }
      const changes = new Map<Mesh, Mesh['material']>()
      function tint(m: T.Material) {
        const copy = m.clone() as T.MeshStandardMaterial
        if (copy.emissive) copy.emissive.setHex(0x8b4500)
        else if (copy.color) copy.color.setHex(0xffbd4a)
        return copy
      }
      const inPart = (mesh: Mesh) => groups[i].some((node) => belongs(mesh, node))
      for (const mesh of meshes.keys())
        if (inPart(mesh)) {
          changes.set(mesh, mesh.material)
          mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map(tint)
            : tint(mesh.material)
        }
      clearTint = () => {
        for (const [mesh, m] of changes) {
          ;[mesh.material].flat().forEach((t) => t.dispose())
          mesh.material = m
        }
        changes.clear()
      }
      info.innerHTML = `<strong>${h(p.label)}</strong>　${h(p.description)} ${p.url ? `<a href="${p.url}">${h(p.title)} ↗</a>` : ''}<div class="tools"><button data-act="hide">隐藏部件</button><button data-act="solo">单独显示</button><button data-act="all">恢复全部</button><button data-act="cancel">取消选择</button></div>`
      const filter = (mode: string) => {
        selectedNode = mode === 'hide' ? undefined : pickedNode
        for (const [m, original] of meshes) {
          const inside = inPart(m)
          m.visible =
            mode === 'all' ? original : mode === 'solo' ? inside : inside ? false : m.visible
        }
        paint()
      }
      btn('hide', () => filter('hide'))
      btn('solo', () => filter('solo'))
      btn('all', () => filter('all'))
      btn('cancel', () => {
        filter('all')
        showPart(-1)
      })
      paint()
    }
    view.querySelectorAll<HTMLButtonElement>('[data-part]').forEach((b, i) =>
      b.addEventListener(
        'click',
        () => {
          pickPart(i)
          if (
            tracks &&
            stage.getBoundingClientRect().top <
              (document.querySelector('header')?.offsetHeight ?? 0)
          ) {
            stage.scrollIntoView({ block: 'start' })
          }
        },
        { signal },
      ),
    )
    const ray = new T.Raycaster()
    let down: T.Vector2 | undefined
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        down = e.isPrimary && e.button === 0 ? new T.Vector2(e.clientX, e.clientY) : undefined
      },
      { signal },
    )
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (down && down.distanceTo(new T.Vector2(e.clientX, e.clientY)) > 4) down = undefined
      },
      { signal },
    )
    canvas.addEventListener(
      'pointerup',
      (e) => {
        if (!down || !nodes.length) return
        down = undefined
        const rect = canvas.getBoundingClientRect()
        const pointer = new T.Vector2(
          ((e.clientX - rect.left) * 2) / rect.width - 1,
          1 - ((e.clientY - rect.top) * 2) / rect.height,
        )
        const visibleMeshes = [...meshes.keys()].filter((m) => m.visible)
        function pick(point: T.Vector2) {
          ray.setFromCamera(point, eye())
          const hit = ray.intersectObjects(visibleMeshes, false)[0]
          // Pick the most specific part, even if the enclosing wheel is listed first.
          let part: T.Object3D | null = hit?.object ?? null
          while (part && !owners.has(part)) part = part.parent
          return part
        }
        const direct = pick(pointer)
        let part = direct
        if (e.pointerType === 'touch' && tracks && !flight?.active) {
          // Help fingers reach small repeated parts. Verify visibility along a second ray
          // and never take a tap from another, unrelated part in front of the target.
          let nearest = 11
          for (const group of groups) {
            if (group.length < 2) continue
            for (const node of group) {
              if (direct && !belongs(node, direct)) continue
              const p = node.getWorldPosition(new T.Vector3()).project(camera)
              const distance = Math.hypot(
                ((p.x - pointer.x) * rect.width) / 2,
                ((p.y - pointer.y) * rect.height) / 2,
              )
              if (
                distance < nearest &&
                Math.abs(p.z) < 1 &&
                pick(new T.Vector2(p.x, p.y)) === node
              ) {
                part = node
                nearest = distance
              }
            }
          }
        }
        const picked = part ? owners.get(part)! : -1
        if (active >= 0 && picked < 0) for (const [m, v] of meshes) m.visible = v
        pickPart(picked, part ?? undefined)
      },
      { signal },
    )
    paint()
  } catch (error) {
    close('无法显示模型，请检查文件与贴图。' + (error instanceof Error ? error.message : ''))
  }
}
