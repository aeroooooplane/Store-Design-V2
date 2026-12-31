import { expect, it } from 'vitest'
import {
  glassPanes,
  normalizeSpace,
  opaqueWallSpace,
  SpaceSchema,
  wallSegments,
} from '@store/shared'
import * as THREE from 'three'
import { buildRoom } from '../../viewer3d/room-builder.ts'
import { sketchToSpace, spaceToSketch } from './space-sketch.ts'

const room = SpaceSchema.parse({
  schemaVersion: 1,
  shopType: 'side_hall',
  boundary: [
    [0, 0],
    [6.94, 0],
    [6.94, 4.627],
    [0, 4.627],
  ],
  height: 3.2,
  entrances: [{ a: [0.431, 0], b: [1.242, 0], kind: 'main' }],
  openEdges: [],
  obstacles: [],
  glassEdges: [{ a: [0.39, 0], b: [4.902, 0] }],
})
it('玻璃避开入口，保留实体边界，三维透明，重新加载不丢失窄段', () => {
  const sketch = spaceToSketch('side_hall', room).sketch
  expect(sketch.glass).toEqual([
    { edge: 0, start: 390, end: 431 },
    { edge: 0, start: 1242, end: 4902 },
  ])
  const saved = sketchToSpace(sketch, room)
  if (!saved.success) throw saved.error
  const restored = SpaceSchema.parse(JSON.parse(JSON.stringify(normalizeSpace(saved.data))))
  expect(restored.openEdges).toEqual([])
  expect(restored.entrances).toEqual(room.entrances)
  expect(glassPanes(restored)).toHaveLength(2)
  expect(wallSegments(restored, 'side_hall')).toEqual(wallSegments(room, 'side_hall'))
  expect(wallSegments(opaqueWallSpace(restored), 'side_hall')[0]?.b[0]).toBeCloseTo(0.39)
  const group = new THREE.Group()
  buildRoom(group, restored, 'side_hall', new THREE.MeshBasicMaterial())
  const panes = group.children.filter((m) => m.userData['glass'])
  expect(panes).toHaveLength(2)
  expect(panes[0]).toMatchObject({ material: { transparent: true, depthWrite: false } })
  expect(new THREE.Box3().setFromObject(panes[0]!).getSize(new THREE.Vector3()).x).toBeCloseTo(
    0.041,
    5,
  )
})
