import * as THREE from 'three'

export type Weather = 'clear' | 'rain' | 'fog' | 'sunset'
export type TrackId = 'neon-city' | 'coastal-highway' | 'mountain-pass' | 'desert-circuit' | 'grand-prix'

export type TrackDefinition = {
  id: TrackId
  name: string
  subtitle: string
  accent: string
  surface: 'asphalt' | 'wet' | 'gravel' | 'sand'
  laps: number
  points: THREE.Vector3[]
}

const v = (x: number, z: number) => new THREE.Vector3(x, 0, z)

export const TRACKS: TrackDefinition[] = [
  { id: 'neon-city', name: 'NEON CITY', subtitle: 'Midnight / Sector 07', accent: '#48e9ff', surface: 'wet', laps: 3, points: [v(-42, 4), v(-32, -26), v(-4, -41), v(27, -35), v(48, -12), v(41, 17), v(19, 35), v(-13, 39), v(-41, 26), v(-49, 8)] },
  { id: 'coastal-highway', name: 'COASTAL HIGHWAY', subtitle: 'Pacific Divide / 06:12', accent: '#ffba6b', surface: 'asphalt', laps: 2, points: [v(-45, 8), v(-28, -22), v(2, -32), v(30, -26), v(48, -3), v(39, 24), v(13, 36), v(-17, 31), v(-42, 22)] },
  { id: 'mountain-pass', name: 'MOUNTAIN PASS', subtitle: 'Kuro Ridge / Elevation 1800', accent: '#c7a4ff', surface: 'gravel', laps: 2, points: [v(-36, 12), v(-28, -12), v(-8, -31), v(17, -37), v(36, -19), v(44, 7), v(26, 26), v(2, 36), v(-21, 29), v(-43, 17)] },
  { id: 'desert-circuit', name: 'DESERT CIRCUIT', subtitle: 'Red Basin / 42°C', accent: '#f08b54', surface: 'sand', laps: 2, points: [v(-43, 1), v(-27, -27), v(4, -38), v(35, -27), v(47, 0), v(28, 29), v(-2, 39), v(-31, 27)] },
  { id: 'grand-prix', name: 'GRAND PRIX', subtitle: 'Apex International / GP-01', accent: '#f2e56d', surface: 'asphalt', laps: 3, points: [v(-46, 4), v(-35, -24), v(-4, -31), v(7, -14), v(36, -22), v(47, -2), v(35, 19), v(12, 13), v(2, 35), v(-24, 32), v(-38, 19)] },
]

export type TrackPose = { position: THREE.Vector3; tangent: THREE.Vector3; normal: THREE.Vector3; distance: number }

export class TrackWorld {
  readonly scene = new THREE.Scene()
  readonly definition: TrackDefinition
  readonly curve: THREE.CatmullRomCurve3
  readonly length: number
  readonly checkpointDistances: number[]
  readonly spawn = new THREE.Vector3()
  private readonly roadWidth = 10
  private readonly rain?: THREE.Points
  private readonly animatedSigns: THREE.Mesh[] = []
  private time = 0

  constructor(id: TrackId, shadowMapSize: number) {
    this.definition = TRACKS.find(t => t.id === id) ?? TRACKS[0]
    this.curve = new THREE.CatmullRomCurve3(this.definition.points, true, 'catmullrom', 0.44)
    this.length = this.curve.getLength()
    this.checkpointDistances = [0.18, 0.38, 0.6, 0.82].map(v => v * this.length)
    this.scene.background = new THREE.Color(this.definition.id === 'neon-city' ? '#070b1e' : '#101421')
    this.scene.fog = new THREE.Fog(this.scene.background as THREE.Color, this.definition.id === 'neon-city' ? 55 : 90, 190)
    this.spawn.copy(this.pose(1.5).position).addScaledVector(this.pose(1.5).normal, -1.2)

    this.scene.add(this.makeSky())
    this.scene.add(new THREE.HemisphereLight('#b3cfff', '#0c1022', 1.2))
    const sun = new THREE.DirectionalLight(this.definition.id === 'neon-city' ? '#78a7ff' : '#ffd8a8', this.definition.id === 'neon-city' ? 1.35 : 2.0)
    sun.position.set(-35, 58, 22); sun.castShadow = true; sun.shadow.mapSize.set(shadowMapSize, shadowMapSize); sun.shadow.camera.left = -70; sun.shadow.camera.right = 70; sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70; sun.shadow.bias = -0.0003
    this.scene.add(sun, sun.target)
    this.buildGround()
    this.buildRoad()
    this.buildScenery()
    this.buildStartGate()
    if (this.definition.id === 'neon-city' || this.definition.surface === 'wet') this.rain = this.buildRain()
  }

  pose(distance: number, lateral = 0): TrackPose {
    const d = ((distance % this.length) + this.length) % this.length
    const t = d / this.length
    const position = this.curve.getPointAt(t)
    const before = this.curve.getPointAt((t - 0.001 + 1) % 1)
    const after = this.curve.getPointAt((t + 0.001) % 1)
    const tangent = after.sub(before).normalize()
    const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
    position.addScaledVector(normal, lateral)
    return { position, tangent, normal, distance: d }
  }

  nearestDistance(position: THREE.Vector3): { distance: number; lateral: number } {
    let bestD = Infinity; let bestDistance = 0
    const samples = 160
    for (let i = 0; i < samples; i += 1) {
      const d = (i / samples) * this.length
      const p = this.pose(d).position
      const sq = p.distanceToSquared(position)
      if (sq < bestD) { bestD = sq; bestDistance = d }
    }
    const pose = this.pose(bestDistance)
    return { distance: bestDistance, lateral: position.clone().sub(pose.position).dot(pose.normal) }
  }

  update(dt: number, weather: Weather): void {
    this.time += dt
    for (const sign of this.animatedSigns) {
      const material = sign.material as THREE.MeshStandardMaterial
      material.emissiveIntensity = 2.2 + Math.sin(this.time * 4 + sign.position.x) * 0.65
    }
    if (this.rain) {
      this.rain.visible = weather === 'rain' || weather === 'fog' || this.definition.surface === 'wet'
      const pos = this.rain.geometry.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < pos.count; i += 1) {
        let y = pos.getY(i) - dt * (weather === 'rain' ? 26 : 15)
        if (y < 0) y = 18 + (i % 17) * 0.9
        pos.setY(i, y)
      }
      pos.needsUpdate = true
    }
    const fog = this.scene.fog as THREE.Fog | null
    if (fog) { fog.near = weather === 'fog' ? 22 : 55; fog.far = weather === 'fog' ? 92 : 190 }
  }

  private buildGround(): void {
    const groundColor = this.definition.id === 'desert-circuit' ? '#6e3d25' : this.definition.id === 'mountain-pass' ? '#18352d' : '#090d1a'
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), new THREE.MeshStandardMaterial({ color: groundColor, roughness: 0.96, metalness: 0.02 }))
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.18; ground.receiveShadow = true; this.scene.add(ground)
  }

  private buildRoad(): void {
    const roadMat = new THREE.MeshStandardMaterial({ color: this.definition.surface === 'wet' ? '#182232' : '#252a35', roughness: this.definition.surface === 'wet' ? 0.25 : 0.74, metalness: this.definition.surface === 'wet' ? 0.22 : 0.05 })
    const curbMat = new THREE.MeshStandardMaterial({ color: '#e8eaf0', roughness: 0.5, metalness: 0.1 })
    const laneMat = new THREE.MeshStandardMaterial({ color: '#f7edb4', emissive: '#a89b3a', emissiveIntensity: 0.4, roughness: 0.45 })
    const steps = 180
    for (let i = 0; i < steps; i += 1) {
      const d = (i / steps) * this.length
      const p = this.pose(d)
      const next = this.pose(d + this.length / steps)
      const segmentLength = p.position.distanceTo(next.position) + 0.35
      const road = new THREE.Mesh(new THREE.BoxGeometry(this.roadWidth, 0.16, segmentLength), roadMat)
      road.position.copy(p.position); road.position.y = -0.08; road.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), p.tangent); road.receiveShadow = true; this.scene.add(road)
      if (i % 3 === 0) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, segmentLength * 0.55), laneMat)
        stripe.position.copy(p.position).addScaledVector(p.tangent, segmentLength * 0.05); stripe.position.y = 0.02; stripe.quaternion.copy(road.quaternion); this.scene.add(stripe)
      }
      if (i % 2 === 0) {
        for (const side of [-1, 1]) {
          const curb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, segmentLength), curbMat)
          curb.position.copy(p.position).addScaledVector(p.normal, side * (this.roadWidth * 0.5 + 0.22)); curb.position.y = 0.01; curb.quaternion.copy(road.quaternion); curb.receiveShadow = true; this.scene.add(curb)
        }
      }
    }
  }

  private buildScenery(): void {
    const random = mulberry(1701 + this.definition.id.length)
    const buildingColors = ['#121a3b', '#1e2448', '#0d2840', '#2b1847']
    for (let i = 0; i < 48; i += 1) {
      const angle = random() * Math.PI * 2
      const radius = 29 + random() * 55
      const x = Math.cos(angle) * radius; const z = Math.sin(angle) * radius
      const height = this.definition.id === 'neon-city' ? 4 + random() * 24 : 1.4 + random() * 7
      const w = 2.5 + random() * 5
      const building = new THREE.Mesh(new THREE.BoxGeometry(w, height, w), new THREE.MeshStandardMaterial({ color: this.definition.id === 'desert-circuit' ? '#9e5a36' : buildingColors[i % buildingColors.length], roughness: 0.78, metalness: 0.18 }))
      building.position.set(x, height / 2 - 0.18, z); building.castShadow = true; building.receiveShadow = true; this.scene.add(building)
      if (this.definition.id === 'neon-city' && i % 2 === 0) {
        const signMat = new THREE.MeshStandardMaterial({ color: '#5deaff', emissive: i % 4 === 0 ? '#ff3ac8' : '#2bdfff', emissiveIntensity: 3, roughness: 0.28 })
        const sign = new THREE.Mesh(new THREE.BoxGeometry(w * 0.68, 0.14, 0.04), signMat); sign.position.set(x, height * 0.62, z - w / 2 - 0.03); this.scene.add(sign); this.animatedSigns.push(sign)
      }
    }
    const props = this.definition.id === 'desert-circuit' ? 22 : 36
    for (let i = 0; i < props; i += 1) {
      const d = random() * this.length; const side = random() > 0.5 ? 1 : -1; const p = this.pose(d, side * (9 + random() * 5))
      if (this.definition.id === 'mountain-pass') this.addRock(p.position, 0.5 + random() * 1.9, random)
      else if (this.definition.id === 'desert-circuit') this.addCactus(p.position, 0.7 + random() * 1.7)
      else this.addLightPole(p.position, p.normal, side, random)
    }
    if (this.definition.id === 'coastal-highway') {
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(230, 230), new THREE.MeshStandardMaterial({ color: '#0e5270', roughness: 0.18, metalness: 0.42, emissive: '#062d45', emissiveIntensity: 0.25 }))
      sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.1, -82); this.scene.add(sea)
    }
  }

  private addLightPole(position: THREE.Vector3, normal: THREE.Vector3, side: number, random: () => number): void {
    const pole = new THREE.Group(); pole.position.copy(position)
    const metal = new THREE.MeshStandardMaterial({ color: '#39445a', metalness: 0.8, roughness: 0.3 })
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 3.8, 8), metal); post.position.y = 1.9; pole.add(post)
    const glow = new THREE.MeshStandardMaterial({ color: '#e8f7ff', emissive: random() > 0.5 ? '#48e9ff' : '#ffb34f', emissiveIntensity: 4, roughness: 0.2 })
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.11), glow); lamp.position.set(-side * 0.24, 3.78, 0); pole.add(lamp)
    const light = new THREE.PointLight(random() > 0.5 ? '#45dfff' : '#ff9b45', 1.4, 13); light.position.set(0, 3.5, 0); pole.add(light)
    pole.rotation.y = Math.atan2(normal.x, normal.z); this.scene.add(pole)
  }

  private addRock(position: THREE.Vector3, scale: number, random: () => number): void {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(scale, 1), new THREE.MeshStandardMaterial({ color: '#384b4b', roughness: 0.95, metalness: 0.03 }))
    rock.position.copy(position); rock.position.y = scale * 0.6; rock.scale.y = 0.8 + random() * 0.8; rock.rotation.set(random(), random(), random()); rock.castShadow = true; this.scene.add(rock)
  }

  private addCactus(position: THREE.Vector3, scale: number): void {
    const mat = new THREE.MeshStandardMaterial({ color: '#456744', roughness: 0.9 })
    const cactus = new THREE.Group(); cactus.position.copy(position); cactus.scale.setScalar(scale)
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.8, 8), mat); stem.position.y = 0.9; cactus.add(stem)
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.72, 8), mat); arm.position.set(0.35, 1.0, 0); arm.rotation.z = Math.PI / 2; cactus.add(arm); cactus.castShadow = true; this.scene.add(cactus)
  }

  private buildStartGate(): void {
    const p = this.pose(0); const gate = new THREE.Group(); gate.position.copy(p.position); gate.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), p.tangent)
    const steel = new THREE.MeshStandardMaterial({ color: '#5d667e', metalness: 0.85, roughness: 0.22 })
    const accent = new THREE.MeshStandardMaterial({ color: this.definition.accent, emissive: this.definition.accent, emissiveIntensity: 4, metalness: 0.3, roughness: 0.2 })
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.22, 5.6, 0.22), steel); left.position.set(-5.4, 2.8, 0); gate.add(left)
    const right = left.clone(); right.position.x = 5.4; gate.add(right)
    const beam = new THREE.Mesh(new THREE.BoxGeometry(11, 0.28, 0.25), accent); beam.position.y = 5.4; gate.add(beam); this.scene.add(gate)
    for (let i = -4; i <= 4; i += 1) {
      const tile = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.025, 0.75), new THREE.MeshStandardMaterial({ color: (i + 4) % 2 ? '#eff4ff' : '#151a25', roughness: 0.55 }))
      tile.position.copy(p.position).addScaledVector(p.normal, i * 1.1); tile.position.y = 0.04; tile.quaternion.copy(gate.quaternion); this.scene.add(tile)
    }
  }

  private buildRain(): THREE.Points {
    const count = 540; const positions = new Float32Array(count * 3); const random = mulberry(41)
    for (let i = 0; i < count; i += 1) { positions[i * 3] = (random() - 0.5) * 170; positions[i * 3 + 1] = random() * 20; positions[i * 3 + 2] = (random() - 0.5) * 170 }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#8ad7ff', transparent: true, opacity: 0.44, size: 0.14, sizeAttenuation: true }))
    points.position.y = 1; this.scene.add(points); return points
  }

  private makeSky(): THREE.Mesh {
    const color = this.definition.id === 'neon-city' ? '#050a1b' : '#28334d'
    const sky = new THREE.Mesh(new THREE.SphereGeometry(230, 24, 16), new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, fog: false }))
    sky.renderOrder = -1; return sky
  }
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
