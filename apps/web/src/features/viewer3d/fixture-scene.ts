import * as THREE from 'three'
import { EPSILON_M, fixtureOutline, fixtureSolids } from '@store/shared'
import { cutPassages } from './door-scene.ts'
import type { DoorGeometry, Fixture, LayoutItem } from '@store/shared'
import { prism } from './scene-geometry.ts'

export function fixtureSceneMeshes(
  fixtures: readonly Fixture[],
  items: readonly LayoutItem[],
  material: THREE.Material,
  doors: readonly DoorGeometry[] = [],
) {
  return fixtures.flatMap((fixture) =>
    fixtureSolids(fixture, items)
      .flatMap((cell) =>
        cutPassages(
          cell,
          doors.filter((g) => g.door.fixtureId === fixture.id),
        ),
      )
      .map(({ rect, polygon, bottom, top }) => {
        const height = top - bottom
        const geometry = polygon
          ? prism(polygon, bottom, height)
          : new THREE.BoxGeometry(rect.maxX - rect.minX, height, rect.maxZ - rect.minZ)
        if (!polygon) {
          geometry.translate(
            (rect.minX + rect.maxX) / 2,
            bottom + height / 2,
            (rect.minZ + rect.maxZ) / 2,
          )
        }
        const mesh = new THREE.Mesh(geometry, material)
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.userData['surface'] = 'partition'
        mesh.userData['wallBaseFinish'] = fixture.finish
        mesh.userData['fixtureId'] = fixture.id
        return mesh
      }),
  )
}

function meshes(root: THREE.Object3D, hideBoundaryWalls = false) {
  root.updateWorldMatrix(true, true)
  const visible: THREE.Object3D[] = []
  root.traverseVisible((object) => {
    if (hideBoundaryWalls && (object.userData['boundaryWall'] || object.userData['glass'])) return
    if (object instanceof THREE.Mesh) visible.push(object)
  })
  return visible
}

/** Only the nearest visible solid segment can open the fixture's properties. */
export function pickVisibleFixture(
  ray: THREE.Raycaster,
  fixtures: THREE.Object3D,
  occluders: readonly THREE.Object3D[],
  hideBoundaryWalls = false,
): string | null {
  const hit = ray.intersectObjects(meshes(fixtures), false)[0]
  const id: unknown = hit?.object.userData['fixtureId']
  if (!hit || typeof id !== 'string') return null
  const blocked = occluders.some((root) => {
    const other = ray.intersectObjects(meshes(root, hideBoundaryWalls), false)[0]
    if (!other) return false
    // Recessed pictures sit on the wall face. Their pick box ends exactly at that
    // face, so a depth tie belongs to the item. Walls behind the item still occlude it
    // when viewed from the other side.
    if (typeof other.object.userData['itemId'] === 'string')
      return other.distance <= hit.distance + EPSILON_M
    return other.distance < hit.distance - 0.0001
  })
  return blocked ? null : id
}

// If a room wall masks the fixture, the hardscape picker can decline both.
// The fallback item picker must still respect the solid between it and the camera.
export function fixtureHidesItem(
  ray: THREE.Raycaster,
  fixtures: THREE.Object3D,
  itemDistance: number,
) {
  const face = ray.intersectObjects(meshes(fixtures), false)[0]
  return !!face && face.distance + EPSILON_M < itemDistance
}

export function fixtureSelectionLine(fixture: Fixture) {
  const points = fixtureOutline(fixture).map(([x, z]) => new THREE.Vector3(x, fixture.h + 0.003, z))
  const geometry = new THREE.BufferGeometry().setFromPoints(points)
  const material = new THREE.LineBasicMaterial({ color: '#d2a42c' })
  return new THREE.LineLoop(geometry, material)
}
