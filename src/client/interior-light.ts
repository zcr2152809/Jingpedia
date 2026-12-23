import { HemisphereLight, RectAreaLight, type Object3D } from 'three'
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js'

// Load the area-light lookup tables once, only for interiors with a light layout.
RectAreaLightUniformsLib.init()

type AreaSource = {
  position: [number, number, number]
  rotation: [number, number, number]
  width: number
  height: number
  color: number
  intensity: number
}

export function lightInterior(frame: Object3D, sources: AreaSource[]) {
  // Keep the sky, bounce and glazing in room space while the section tilts.
  frame.add(new HemisphereLight(0xf9fcff, 0xc9c6c1, 2.65))
  for (const source of sources) {
    const light = new RectAreaLight(source.color, source.intensity, source.width, source.height)
    light.position.fromArray(source.position)
    light.rotation.set(...source.rotation)
    frame.add(light)
  }
}
