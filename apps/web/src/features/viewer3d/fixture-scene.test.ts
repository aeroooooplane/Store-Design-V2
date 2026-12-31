import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { Fixture, LayoutItem } from '@store/shared'
import { fixtureHidesItem, fixtureSceneMeshes, pickVisibleFixture } from './fixture-scene.ts'

const wall: Fixture = {
  id: 'wall-2',
  kind: 'hollow_partition',
  cx: 2,
  cz: 2,
  w: 2,
  d: 2,
  h: 3,
  finish: 'matte_white_gypsum',
  outline: [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0],
    [0, 0],
    [0, 0.5],
    [-0.5, 0.5],
  ],
}
const material = new THREE.MeshBasicMaterial()
const fromTop = (x: number, z: number) =>
  new THREE.Raycaster(new THREE.Vector3(x, 4, z), new THREE.Vector3(0, -1, 0))

describe('多边形墙面基层的三维实体和点选', () => {
  it('只有实际轮廓被选中，凹角保持空白，材质和构件 ID 保留', () => {
    const solids = fixtureSceneMeshes([wall], [], material)
    const layer = new THREE.Group().add(...solids)
    expect(solids).toHaveLength(1)
    expect(solids[0]?.userData).toMatchObject({
      fixtureId: 'wall-2',
      wallBaseFinish: 'matte_white_gypsum',
    })
    expect(pickVisibleFixture(fromTop(1.5, 2.5), layer, [])).toBe(wall.id)
    expect(pickVisibleFixture(fromTop(2.5, 2.5), layer, [])).toBeNull()
    const obstruction = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), material)
    obstruction.position.set(1.5, 3.5, 2.5)
    expect(pickVisibleFixture(fromTop(1.5, 2.5), layer, [obstruction])).toBeNull()
  })

  it('配件柜穿过基层实面时保留真实开槽，柜外仍能选中', () => {
    const cabinet: LayoutItem = {
      id: 'cab',
      assetId: null,
      function: 'side_cabinet',
      name: '柜',
      cx: 1.4,
      cz: 2.4,
      w: 0.4,
      d: 0.5,
      h: 3.2,
      rotation: 0,
      placeholder: true,
      locked: false,
    }
    const layer = new THREE.Group().add(...fixtureSceneMeshes([wall], [cabinet], material))
    expect(pickVisibleFixture(fromTop(1.4, 2.4), layer, [])).toBeNull()
    expect(pickVisibleFixture(fromTop(1.8, 2.4), layer, [])).toBe(wall.id)
  })
})

describe('墙面基层与内嵌画面点选', () => {
  const fixture: Fixture = {
    id: 'base',
    kind: 'hollow_partition',
    cx: 3,
    cz: 0.25,
    w: 5,
    d: 0.5,
    h: 3,
  }
  const layer = new THREE.Group().add(...fixtureSceneMeshes([fixture], [], material))
  function pick(x: number, y: number, dz = 0, reverse = false, angle = 0) {
    const hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.69, 0.96, 0.05),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    hitBox.userData['itemId'] = 'screen'
    hitBox.position.set(3, 1.92, 0.475 + dz)
    const target = new THREE.Vector3(x, y, 0.5)
    const origin = new THREE.Vector3(x + angle, y, reverse ? -2 : 3)
    const ray = new THREE.Raycaster(origin, target.sub(origin).normalize())
    return pickVisibleFixture(ray, layer, [hitBox])
  }
  it('正视、斜视及轻微舍入偏差下优先命中齐平模型', () => {
    expect(pick(3, 1.92)).toBeNull()
    expect(pick(3.7, 1.92, 0, false, 1.2)).toBeNull()
    expect(pick(3, 1.92, -0.0004)).toBeNull()
    expect(pick(3, 1.92, 0.05)).toBeNull()
  })
  it('原墙可见时阻挡点击，隐藏后允许选背板，背板后方的设备仍不可选', () => {
    const ray = new THREE.Raycaster(new THREE.Vector3(3, 1.92, -3), new THREE.Vector3(0, 0, 1))
    const outer = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 0.2), material)
    outer.userData['boundaryWall'] = true
    outer.position.set(3, 1.5, -0.1)
    expect(pickVisibleFixture(ray, layer, [outer])).toBeNull()
    expect(pickVisibleFixture(ray, layer, [outer], true)).toBe('base')
    expect(fixtureHidesItem(ray, layer, 3.45)).toBe(true)
    expect(fixtureHidesItem(ray, layer, 3)).toBe(false)
  })
  it('保留空白基层可选，不能穿墙选择背面或被挡住的物件', () => {
    expect(pick(2, 1.92)).toBe('base')
    expect(pick(3, 2.5)).toBe('base')
    expect(pick(3, 1.92, 0, true)).toBe('base')
    expect(pick(3, 1.92, -0.02)).toBe('base')
  })
})
