import { Box3, Mesh, Object3D, Triangle, Vector3 } from 'three'

// Build once from the assembled pose, including transparent and single-sided
// surfaces. A closest-point test works from either side, even at a glass edge.
export function flightCollision(root: Object3D, radius: number) {
  // Index the expanded bounds once, so each substep only visits one cell.
  const bounds = new Box3().setFromObject(root)
  const size = Math.max(radius * 4, bounds.getSize(new Vector3()).length() / 48)
  const cells = new Map<string, Triangle[]>()
  const key = (x: number, y: number, z: number) => x + ',' + y + ',' + z
  root.traverse((obj) => {
    if (!(obj instanceof Mesh)) return
    const {
      index,
      attributes: { position },
    } = obj.geometry
    const points = Array.from({ length: position.count }, (_, i) =>
      new Vector3().fromBufferAttribute(position, i).applyMatrix4(obj.matrixWorld),
    )
    const vertex = (i: number) => points[index ? index.getX(i) : i]
    for (let i = 0; i < (index?.count ?? points.length); i += 3) {
      const tri = new Triangle(vertex(i), vertex(i + 1), vertex(i + 2))
      if (!tri.getArea()) continue
      const { min, max } = bounds
        .makeEmpty()
        .expandByPoint(tri.a)
        .expandByPoint(tri.b)
        .expandByPoint(tri.c)
        .expandByScalar(radius)
      min.divideScalar(size).floor()
      max.divideScalar(size).floor()
      for (let x = min.x; x <= max.x; x++)
        for (let y = min.y; y <= max.y; y++)
          for (let z = min.z; z <= max.z; z++) {
            const k = key(x, y, z)
            const cell = cells.get(k)
            if (cell) cell.push(tri)
            else cells.set(k, [tri])
          }
    }
  })
  const next = new Vector3(),
    normal = new Vector3(),
    step = new Vector3()
  const r2 = radius * radius
  return function move(position: Vector3, displacement: Vector3) {
    // Keep each step shorter than the radius even with a slow render or a
    // very thin pane. Resolve contacts along their normals to slide on walls.
    const count = Math.max(1, Math.ceil(displacement.length() / (radius * 0.5)))
    step.copy(displacement).divideScalar(count)
    for (let i = 0; i < count; i++) {
      next.copy(position).add(step)
      for (let pass = 0; pass < 6; pass++) {
        const nearby = cells.get(
          key(Math.floor(next.x / size), Math.floor(next.y / size), Math.floor(next.z / size)),
        )
        let free = true
        for (const tri of nearby ?? []) {
          tri.closestPointToPoint(next, normal)
          normal.subVectors(next, normal)
          const d2 = normal.lengthSq()
          if (d2 >= r2) continue
          if (!d2) return
          next.addScaledVector(normal, (radius * 1.00001) / Math.sqrt(d2) - 1)
          free = false
        }
        if (free) {
          position.copy(next)
          break
        }
        // A cramped corner may have no feasible correction. Keep the last
        // valid position instead of pushing the camera through a surface.
        if (pass === 5 || next.distanceToSquared(position) > r2) return
      }
    }
  }
}
