import fs from 'node:fs'
import path from 'node:path'
import { encode } from './base.ts'

export function relative(dir: string, ref: string) {
  const raw = decodeURIComponent(ref).replaceAll('\\', '/')
  if (
    !raw ||
    /^\/|[:\0?#]/.test(raw) ||
    raw.split('/').some((v) => v !== '.' && v !== '..' && (v.startsWith('.') || /[. ]$/.test(v)))
  )
    throw Error('请使用本地相对路径 ' + ref)
  const id = path.posix.join(dir, raw).replace(/\/$/, '')
  if (
    id === '.' ||
    /^\.\.($|\/)/.test(id) ||
    id.split('/').some((s) => s.startsWith('.') || s.endsWith('.') || s.endsWith(' '))
  )
    throw Error('路径越界或隐藏文件 ' + ref)
  return id
}
export function safeFile(root: string, id: string) {
  const file = path.resolve(root, id)
  const rel = path.relative(root, file)
  if (!rel || path.isAbsolute(rel) || rel.split(path.sep).includes('..'))
    throw Error('路径越界 ' + id)
  let cursor = root
  for (const part of rel.split(path.sep)) {
    cursor = path.join(cursor, part)
    if (!fs.existsSync(cursor)) throw Error('缺少文件 ' + id + '，请检查名称或补齐文件')
    if (fs.lstatSync(cursor).isSymbolicLink()) throw Error('不允许符号链接 ' + id)
  }
  if (!fs.statSync(file).isFile()) throw Error('需要文件 ' + id)
  return file
}
export class Assets {
  files = new Map<string, string>()
  constructor(
    public root: string,
    public dir: string,
    private readonly jsonSources?: Set<string>,
    private readonly basePath = '',
  ) {}
  protected resolve(ref: string, dir = this.dir) {
    return relative(dir, ref)
  }
  file(ref: string, dir = this.dir) {
    const id = this.resolve(ref, dir)
    if (
      !/\.(?:png|webp|avif|jpe?g|gif|svg|wav|ogg|mp3|m4a|flac|mp4|webm|vtt|glb|gltf|bin|json|csv|pdf)$/i.test(
        id,
      )
    )
      throw Error('资源格式不支持 ' + id)
    const src = safeFile(this.root, id)
    const actual = fs.realpathSync.native(src)
    if (path.relative(fs.realpathSync.native(this.root), actual).split(path.sep).join('/') !== id)
      throw Error('请核对资源路径大小写 ' + id)
    this.files.set('media/' + id, src)
    return this.basePath + '/media/' + encode(id)
  }
  json(ref: string) {
    if (!/\.json$/i.test(ref)) throw Error('需要 JSON 文件 ' + ref)
    const source = safeFile(this.root, this.resolve(ref))
    this.jsonSources?.add(source)
    return JSON.parse(fs.readFileSync(source, 'utf8'))
  }
  model(ref: string) {
    const src = this.file(ref)
    const id = relative(this.dir, ref)
    const data = fs.readFileSync(safeFile(this.root, id))
    let json = data
    if (id.endsWith('.glb')) {
      if (
        data.toString('ascii', 0, 4) !== 'glTF' ||
        data.readUInt32LE(4) !== 2 ||
        data.readUInt32LE(8) !== data.length ||
        data.toString('ascii', 16, 20) !== 'JSON'
      )
        throw Error('损坏的 GLB 文件 ' + id)
      json = data.subarray(20, 20 + data.readUInt32LE(12))
    }
    const g = JSON.parse(json.toString('utf8'))
    if (g.asset?.version !== '2.0' || !g.scenes?.[g.scene ?? 0]?.nodes?.length || !g.meshes?.length)
      throw Error('需要非空 glTF 2.0 场景')
    for (const ext of new Set<string>([
      ...(g.extensionsRequired ?? []),
      ...(g.extensionsUsed ?? []),
    ])) {
      if (
        /draco|meshopt|basisu/i.test(ext) ||
        (g.extensionsRequired?.includes(ext) &&
          !['KHR_materials_unlit', 'KHR_texture_transform', 'KHR_mesh_quantization'].includes(ext))
      )
        throw Error('缺少解码器或不支持必需扩展 ' + ext)
    }
    for (const item of [...(g.buffers ?? []), ...(g.images ?? [])]) {
      if (
        item.uri &&
        !/^data:(image\/(png|jpeg|webp)|application\/(octet-stream|gltf-buffer));base64,/.test(
          item.uri,
        )
      ) {
        this.file(item.uri, path.posix.dirname(id))
      }
    }
    const names: string[] = []
    const walk = (n: number, parent: string, seen: Set<number>) => {
      if (seen.has(n) || !g.nodes[n]) throw Error('无效节点层次')
      const node = g.nodes[n],
        name = parent + (node.name || '#' + n)
      names.push(name)
      for (const child of node.children ?? []) walk(child, name + '/', new Set([...seen, n]))
    }
    for (const n of g.scenes[g.scene ?? 0].nodes) walk(n, '', new Set())
    const animations: string[] = (g.animations ?? []).map(
      (clip: { name?: string }, i: number) => clip.name || '#' + i,
    )
    return { src, names, animations }
  }
}
