import { describe, expect, it } from 'vitest'
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three'
import { flightCollision } from '../../src/client/flight-collision.ts'

describe('灰尘视角', () => {
  it('从任意一侧快速接近斜窗时都停在玻璃前，沿窗移动仍然可行', () => {
    const pane = new Mesh(new PlaneGeometry(4, 4), new MeshBasicMaterial({ transparent: true }))
    pane.rotation.y = Math.PI / 4
    pane.position.set(3, 0, -1)
    const move = flightCollision(pane, 0.01)
    for (const side of [1, -1]) {
      const eye = pane.localToWorld(new Vector3(0, 0, side))
      move(eye, new Vector3(0.6, 0, -2 * side).applyQuaternion(pane.quaternion))
      pane.worldToLocal(eye)
      expect(eye.z).toBeCloseTo(0.01 * side, 5)
      expect(eye.x).toBeCloseTo(0.6, 4)
    }
  })

  it('可以通过门洞，无法挤过比直径窄的缝', () => {
    for (const width of [0.012, 0.025]) {
      const doorway = new Group()
      for (const side of [-1, 1]) {
        const wall = new Mesh(new PlaneGeometry(1, 2).toNonIndexed())
        wall.position.x = (side * (1 + width)) / 2
        doorway.add(wall)
      }
      const move = flightCollision(doorway, 0.01)
      const eye = new Vector3(0, 0, 1)
      move(eye, new Vector3(0, 0, -2))
      if (width < 0.02) expect(eye.z).toBeGreaterThan(0)
      else expect(eye.z).toBeCloseTo(-1, 5)
    }
  })
})
