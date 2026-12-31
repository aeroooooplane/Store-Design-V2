import * as THREE from 'three'
import { glassTopAt } from './glass-height.ts'
import { glazing } from './room-builder.ts'
import { subtractPlanRegions, isDoorClosed } from '@store/shared'
import type { FixtureSolid, DoorGeometry, Point, Space, ShopType } from '@store/shared'

// Partition pieces are already cut around cabinets. Subtract only through openings,
// up to the lintel, from each piece. Flush panels leave all solids untouched.
export function cutPassages(
  solid: FixtureSolid,
  openings: readonly DoorGeometry[],
): FixtureSolid[] {
  let cells = [solid]
  for (const { door, cut, h } of openings) {
    if (door.kind === 'access') continue
    // Glass replaces the solid above the leaf all the way to the top of its host.
    const openingHeight = door.kind === 'glass' ? h.height : door.height
    cells = cells.flatMap((cell) => {
      if (cell.bottom >= openingHeight) return [cell]
      const { minX: x, minZ: z, maxX: r, maxZ: b } = cell.rect
      const outline: Point[] = cell.polygon ?? [
        [x, z],
        [r, z],
        [r, b],
        [x, b],
      ]
      const top = Math.min(cell.top, openingHeight)
      const rest: FixtureSolid[] = subtractPlanRegions(outline, [cut]).map((polygon) => ({
        polygon,
        rect: cell.rect,
        bottom: cell.bottom,
        top,
      }))
      if (top < cell.top) rest.push({ ...cell, bottom: top })
      return rest
    })
  }
  return cells
}

export function doorMeshes(doors: readonly DoorGeometry[], material: THREE.Material) {
  const result: THREE.Mesh[] = []
  for (const { door: d, a, yaw, leaves, h, backing } of doors) {
    const fire = d.kind === 'fire',
      passage = d.kind !== 'access'
    const local = new THREE.Group()
    local.position.set(a[0], d.sill, a[1])
    local.rotation.y = -yaw
    function box(
      parent: THREE.Object3D,
      x: number,
      y: number,
      z: number,
      w: number,
      height: number,
      depth: number,
      metal?: number | 'glass',
    ) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, height, depth),
        metal === 'glass'
          ? glazing
          : metal === undefined
            ? material
            : new THREE.MeshStandardMaterial({ color: metal, roughness: 0.65 }),
      )
      mesh.position.set(x, y, z)
      mesh.castShadow = fire && metal !== 'glass'
      mesh.receiveShadow = true
      mesh.userData['fixtureId'] = d.id
      mesh.userData['doorId'] = d.id
      if (metal === undefined) mesh.userData['surface'] = d.fixtureId ? 'partition' : 'wall'
      else if (metal === 'glass') mesh.userData['doorGlass'] = true
      else mesh.userData['ownsMaterial'] = true
      parent.add(mesh)
      result.push(mesh)
      return mesh
    }
    if (passage && (backing === 'glass' || d.kind === 'glass') && d.height < h.height) {
      box(
        local,
        d.width / 2,
        (d.height + h.height) / 2,
        -0.008,
        d.width,
        h.height - d.height,
        0.016,
        'glass',
      ).userData['transom'] = true
    } else if (passage && backing === 'wall' && d.height < h.height) {
      box(
        local,
        d.width / 2,
        (h.height + d.height) / 2,
        -h.depth / 2,
        d.width,
        h.height - d.height,
        h.depth,
      )
    }
    // Widths here are graphic details for the preview, not fabrication specifications.
    const tone = 0x4a4a48
    // Local +Z points into the room. The front skin, not the middle of the slab,
    // coincides with the host face. Only the pull hardware stands proud.
    const thickness = Math.min(0.032, h.depth)
    const trim = fire ? -0.001 : 0.001
    for (const x of [0, d.width])
      box(
        local,
        x,
        d.height / 2,
        trim,
        fire ? 0.008 : passage ? 0.018 : 0.005,
        d.height,
        0.002,
        tone,
      )
    for (const y of passage ? [d.height] : [0, d.height])
      box(local, d.width / 2, y, trim, d.width, 0.005, 0.002, tone)
    // Keep a blind back plate behind an open service hatch, never a passage.
    if (!passage && !isDoorClosed(d))
      box(local, d.width / 2, d.height / 2, 0.0004, d.width, d.height, 0.0006, tone)
    for (const { pivot, dx, angle } of leaves) {
      const panel = new THREE.Group()
      local.add(panel)
      panel.position.x = pivot
      panel.rotation.y = !isDoorClosed(d) ? -angle : 0
      const hand = Math.sign(dx),
        length = Math.abs(dx)
      if (d.kind === 'glass') {
        // Thin transparent leaf, metal rails and paired vertical pull handles.
        box(
          panel,
          dx / 2,
          d.height / 2,
          0,
          Math.max(length - 0.008, 0.001),
          Math.max(0.001, d.height - 0.012),
          0.012,
          'glass',
        )
        for (const y of [0.028, d.height - 0.028])
          box(panel, dx / 2, y, 0, length, 0.038, 0.018, tone)
        const gripX = dx - hand * Math.min(0.09, length * 0.22),
          mid = d.height * 0.48,
          grip = Math.min(0.46, d.height * 0.55)
        for (const face of [-1, 1]) {
          box(panel, gripX, mid, face * 0.042, 0.022, grip, 0.022, tone)
          for (const sign of [-1, 1])
            box(panel, gripX, mid + sign * grip * 0.4, face * 0.021, 0.016, 0.016, 0.042, tone)
        }
      } else if (fire) {
        // Hinge on the leading skin for each swing direction.
        const centre = ((d.swing === 'out' ? -1 : 1) * thickness) / 2
        panel.position.z = d.swing === 'in' ? -thickness : 0
        box(
          panel,
          dx / 2,
          d.height / 2,
          centre,
          Math.max(length - 0.007, 0.001),
          Math.max(0.001, d.height - 0.005),
          thickness,
        ).userData['fireSlab'] = true
        const y = d.height * 0.48
        for (const face of [-1, 1]) {
          const x = dx - hand * Math.min(0.08, length * 0.2)
          box(panel, x, y, centre + (thickness / 2 + 0.009) * face, 0.035, 0.12, 0.022, tone)
          box(
            panel,
            x - hand * 0.045,
            y + 0.015,
            centre + (thickness / 2 + 0.028) * face,
            0.115,
            0.016,
            0.016,
            tone,
          )
        }
        for (const k of [0.15, 0.5, 0.85])
          box(panel, 0, d.height * k, centre, 0.012, 0.1, Math.min(thickness, 0.022), tone)
      } else {
        // A thin flush leaf pivots at the same hinge as its plan arc.
        box(panel, dx / 2, d.height / 2, 0, length, d.height, 0.001)
        if (d.leaves === 2 && dx > 0)
          box(panel, dx, d.height / 2, 0.001, 0.004, d.height, 0.002, tone)
        box(panel, dx - hand * 0.045, d.height * 0.5, 0.002, 0.012, 0.026, 0.002, tone)
      }
    }
    local.updateMatrixWorld(true)
    for (const mesh of result.filter((m) => m.userData['doorId'] === d.id)) {
      mesh.geometry.applyMatrix4(mesh.matrixWorld)
      mesh.removeFromParent()
      mesh.position.set(0, 0, 0)
      mesh.updateMatrixWorld(true)
    }
  }
  return result
}

/** Refit from original mesh dimensions on every preview, never from the previous scale. */
export function fitDoorGlass(
  root: THREE.Group,
  doors: readonly DoorGeometry[],
  space: Space,
  shop: ShopType,
  showFacade: boolean,
) {
  for (const { door, a, b, h, backing } of doors) {
    if (door.fixtureId !== null || (door.kind !== 'glass' && backing !== 'glass')) continue
    const top = showFacade ? Math.min(h.height, glassTopAt(space, shop, a, b)) : h.height
    const full = h.height - door.height
    for (const mesh of root.children) {
      if (mesh.userData['doorId'] !== door.id) continue
      if (mesh.userData['transom'] && full > 0) {
        const remaining = top - door.height
        mesh.visible = remaining > 0.0001
        mesh.scale.y = mesh.visible ? remaining / full : 1
        // The assembled mesh uses world-space vertices. Keep the bottom edge at the leaf head.
        mesh.position.y = door.height * (1 - mesh.scale.y)
      } else if (door.kind === 'glass') {
        // An unusually low lintel also constrains the displayed leaf and its fittings.
        mesh.scale.y = Math.min(1, top / door.height)
      }
    }
  }
}
