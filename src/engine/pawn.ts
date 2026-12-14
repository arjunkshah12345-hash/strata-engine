import * as THREE from 'three'

const capsule = new THREE.CapsuleGeometry(.29, 1.12, 6, 12)
const visor = new THREE.SphereGeometry(.1, 12, 8)

export function makeCharacter(color: string) {
  const root = new THREE.Group()
  root.name = 'pawn'
  const body = new THREE.Mesh(capsule, new THREE.MeshStandardMaterial({ color, roughness: .55, metalness: .04 }))
  body.position.y = .85
  body.castShadow = body.receiveShadow = true
  const face = new THREE.Mesh(visor, new THREE.MeshStandardMaterial({ color: '#1b2430', roughness: .35, metalness: .1 }))
  face.position.set(0, 1.28, -.2)
  face.castShadow = false
  root.add(body, face)
  return root
}

export function disposeCharacter(root: THREE.Object3D) {
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    const materials = [object.material].flat()
    for (const material of materials) material.dispose()
  })
  root.removeFromParent()
}
