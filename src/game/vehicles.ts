import * as THREE from 'three'

export type VehicleClass = 'street' | 'sports' | 'supercar' | 'hypercar' | 'racing'
export type UpgradeKey = 'engine' | 'turbo' | 'brakes' | 'tyres' | 'suspension' | 'transmission' | 'aero'
export type UpgradeLevels = Record<UpgradeKey, number>

export type VehicleSpec = {
  id: string
  name: string
  class: VehicleClass
  tagline: string
  color: string
  accent: string
  maxSpeed: number
  acceleration: number
  mass: number
  torque: number
  grip: number
  brake: number
  steering: number
  drag: number
  downforce: number
  gears: number[]
}

export const VEHICLES: VehicleSpec[] = [
  { id: 'specter', name: 'SPECTER X', class: 'hypercar', tagline: 'The limit is a suggestion.', color: '#d8dde7', accent: '#40e8ff', maxSpeed: 96, acceleration: 30, mass: 1420, torque: 920, grip: 1.34, brake: 25, steering: 1.16, drag: 0.0022, downforce: 0.0008, gears: [3.2, 2.1, 1.55, 1.18, 0.92, 0.72, 0.58] },
  { id: 'vanta', name: 'VANTA GT', class: 'supercar', tagline: 'Blacktop, made personal.', color: '#191d2c', accent: '#ff9c38', maxSpeed: 88, acceleration: 27, mass: 1510, torque: 760, grip: 1.26, brake: 23, steering: 1.08, drag: 0.0024, downforce: 0.00072, gears: [3.1, 2.05, 1.5, 1.14, 0.9, 0.7] },
  { id: 'pulse', name: 'PULSE RS', class: 'racing', tagline: 'Brake late. Leave early.', color: '#ef405b', accent: '#ffe56a', maxSpeed: 83, acceleration: 29, mass: 1190, torque: 690, grip: 1.42, brake: 28, steering: 1.24, drag: 0.0027, downforce: 0.0011, gears: [3.4, 2.2, 1.62, 1.25, 0.98, 0.78] },
  { id: 'sable', name: 'SABLE S', class: 'sports', tagline: 'Everyday escape velocity.', color: '#2c7fd8', accent: '#b7e9ff', maxSpeed: 75, acceleration: 22, mass: 1540, torque: 540, grip: 1.12, brake: 20, steering: 1.0, drag: 0.0029, downforce: 0.0004, gears: [3.3, 2.1, 1.48, 1.1, 0.86, 0.68] },
  { id: 'circuit', name: 'CIRCUIT 4', class: 'street', tagline: 'Your first clean line.', color: '#f4f3ef', accent: '#a678ff', maxSpeed: 63, acceleration: 18, mass: 1610, torque: 430, grip: 1.0, brake: 18, steering: 0.94, drag: 0.0032, downforce: 0.0002, gears: [3.5, 2.25, 1.55, 1.14, 0.9, 0.7] },
]

export const DEFAULT_UPGRADES: UpgradeLevels = { engine: 0, turbo: 0, brakes: 0, tyres: 0, suspension: 0, transmission: 0, aero: 0 }

export function applyUpgrades(spec: VehicleSpec, levels: UpgradeLevels): VehicleSpec {
  const e = 1 + levels.engine * 0.045
  const t = 1 + levels.turbo * 0.055
  const b = 1 + levels.brakes * 0.06
  const ty = 1 + levels.tyres * 0.045
  const s = 1 + levels.suspension * 0.035
  const tr = 1 + levels.transmission * 0.025
  const a = 1 + levels.aero * 0.06
  return {
    ...spec,
    maxSpeed: spec.maxSpeed * (1 + levels.engine * 0.014 + levels.transmission * 0.01),
    acceleration: spec.acceleration * e * t,
    torque: spec.torque * e * t,
    brake: spec.brake * b,
    grip: spec.grip * ty * s,
    steering: spec.steering * s,
    drag: spec.drag / tr,
    downforce: spec.downforce * a,
  }
}

export type CarVisual = {
  root: THREE.Group
  wheels: THREE.Group[]
  frontWheels: THREE.Group[]
  brakeLights: THREE.MeshStandardMaterial[]
  headlights: THREE.MeshStandardMaterial[]
  exhaust: THREE.MeshStandardMaterial
  accent: THREE.MeshStandardMaterial
}

function mat(color: string, roughness = 0.35, metalness = 0.45): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness })
}

function addBox(group: THREE.Group, size: [number, number, number], position: [number, number, number], material: THREE.Material, bevel = 0.08): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
  mesh.position.set(...position)
  if (bevel > 0) mesh.geometry.computeVertexNormals()
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}

export function createCarVisual(spec: VehicleSpec): CarVisual {
  const root = new THREE.Group()
  root.name = `${spec.id}-vehicle`
  const shell = mat(spec.color, 0.24, 0.84)
  const dark = mat('#090d17', 0.2, 0.35)
  const glass = new THREE.MeshPhysicalMaterial({ color: '#091421', roughness: 0.08, metalness: 0.18, transmission: 0.08, transparent: true, opacity: 0.94 })
  const accent = mat(spec.accent, 0.22, 0.7)
  const black = mat('#05070c', 0.82, 0.08)
  const chrome = mat('#b9c4d4', 0.18, 0.95)
  const headlight = mat('#e8fbff', 0.15, 0.3); headlight.emissive.set('#a9f6ff'); headlight.emissiveIntensity = 6
  const brake = mat('#ff263e', 0.24, 0.2); brake.emissive.set('#ff102c'); brake.emissiveIntensity = 2
  const exhaust = mat('#74efff', 0.28, 0.35); exhaust.emissive.set('#25dfff'); exhaust.emissiveIntensity = 2

  const chassis = new THREE.Group()
  chassis.position.y = 0.44
  addBox(chassis, [1.95, 0.35, 4.2], [0, 0, 0], shell)
  addBox(chassis, [1.62, 0.12, 2.9], [0, 0.2, -0.28], accent, 0)
  addBox(chassis, [1.72, 0.22, 2.28], [0, 0.3, 0.18], dark)
  const canopy = new THREE.Mesh(new THREE.CapsuleGeometry(0.64, 1.18, 6, 16), glass)
  canopy.scale.set(1.0, 0.46, 1.18); canopy.rotation.x = Math.PI / 2; canopy.position.set(0, 0.79, 0.16); canopy.castShadow = true; chassis.add(canopy)
  addBox(chassis, [1.75, 0.14, 0.55], [0, 0.43, -1.6], dark)
  addBox(chassis, [1.72, 0.14, 0.42], [0, 0.41, 1.68], accent)
  // Aero blades make the silhouette read at chase-camera distance.
  addBox(chassis, [2.28, 0.08, 0.14], [0, 0.88, 1.82], accent, 0)
  addBox(chassis, [0.12, 0.3, 0.92], [-0.86, 0.66, 1.54], dark, 0)
  addBox(chassis, [0.12, 0.3, 0.92], [0.86, 0.66, 1.54], dark, 0)
  root.add(chassis)

  const wheels: THREE.Group[] = []
  const frontWheels: THREE.Group[] = []
  for (const [x, z, front] of [[-0.98, -1.35, true], [0.98, -1.35, true], [-0.98, 1.35, false], [0.98, 1.35, false]] as [number, number, boolean][]) {
    const steer = new THREE.Group(); steer.position.set(x, 0.43, z)
    const wheel = new THREE.Group(); wheel.rotation.z = Math.PI / 2
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 20), black); tire.castShadow = true; tire.receiveShadow = true; wheel.add(tire)
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.255, 12), chrome); rim.castShadow = true; wheel.add(rim)
    steer.add(wheel); root.add(steer); wheels.push(wheel)
    if (front) frontWheels.push(steer)
  }
  const front = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.13, 0.08), headlight); front.position.set(0, 0.55, -2.07); front.rotation.x = -0.08; root.add(front)
  const rear = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 0.08), brake); rear.position.set(0, 0.56, 2.07); root.add(rear)
  const tailAccent = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.1), brake); tailAccent.position.set(0, 0.68, 1.99); root.add(tailAccent)
  const exhaustMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.16, 12), exhaust); exhaustMesh.rotation.x = Math.PI / 2; exhaustMesh.position.set(0, 0.35, 2.12); root.add(exhaustMesh)

  return { root, wheels, frontWheels, brakeLights: [brake], headlights: [headlight], exhaust, accent }
}

export function animateCarVisual(car: CarVisual, input: { steer: number; wheelSpin: number; suspension: number; braking: boolean; throttle: number; boost: boolean }, dt: number): void {
  for (const wheel of car.wheels) wheel.rotation.x -= input.wheelSpin * dt
  for (const wheel of car.frontWheels) wheel.rotation.y = input.steer * 0.34
  car.root.userData.suspension = input.suspension
  car.root.children[0]!.position.y = input.suspension
  for (const light of car.brakeLights) light.emissiveIntensity = input.braking ? 6 : 1.2
  car.exhaust.emissiveIntensity = input.boost ? 10 : 1.5 + input.throttle * 2
}

export function classLabel(value: VehicleClass): string {
  return value === 'hypercar' ? 'HYPERCAR' : value.toUpperCase()
}
