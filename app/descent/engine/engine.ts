import * as THREE from 'three'
import { bannerTexture, cloakTextures, hash, roadTextures, signTexture, stoneTextures } from './textures'
import * as A from './architecture'
import { bodyGeometry, Cloak, Figure, statueGeometry } from './figure'
import { beamMaterial, flameMaterial, lampLit, Post, rainMaterial, skyMaterial, U, windowMaterial } from './shaders'

export const STAGES = [
  ['Blockout', 'Grey boxes, before any craft'],
  ['Cloth Simulation', 'The cloak catches the wind'],
  ['Procedural Geometry', 'Columns, arches and temples'],
  ['Rigged Character', 'The figure moves like a body'],
  ['PBR Materials', 'Marble, silk and gold'],
  ['Emissive Light', 'Windows and fire bowls wake'],
  ['Volumetric Fog', 'Firelight hangs in the air'],
  ['Rain Particles', 'Rain streaks past as you dive'],
  ['Planar Reflections', 'The avenue mirrors the city'],
] as const

export type Phase = 'ledge' | 'flight' | 'landing' | 'walk' | 'done' | 'lost'
export interface Hud { phase: Phase; rings: number; total: number; lives: number; progress: number }
interface Box { z0: number; z1: number; x0: number; x1: number; y0: number; y1: number }

const PITCH = 22, FRONT = 13.6, SLOTS = 17, LEDGE = 32
const COURSE = 1430

export class Engine {
  r: THREE.WebGLRenderer
  stage = 8
  onHud: (h: Hud) => void = () => {}
  onSlow: () => void = () => {}
  phase: Phase = 'ledge'
  auto = false
  steer = { x: 0, y: 0 }

  private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(64, 1, 0.1, 1800); private mcam = new THREE.PerspectiveCamera()
  private post: Post; private mirror: THREE.WebGLRenderTarget
  private hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1); private moon = new THREE.DirectionalLight(0xffffff, 1)
  private sky = skyMaterial(); private rainM = rainMaterial(); private beam = beamMaterial(); private rain!: THREE.Mesh; private beams = new THREE.Group()
  private figure!: Figure; private cloak!: Cloak
  private detail = new THREE.Group(); private blocks = new THREE.Group(); private acro = new THREE.Group(); private acroB = new THREE.Group(); private emissive = new THREE.Group()
  private road!: THREE.Mesh; private roadBlock!: THREE.Mesh
  private mats!: Record<'stone' | 'gold' | 'marble' | 'leaf' | 'body' | 'cloak' | 'banner' | 'road' | 'fgold' | 'far', THREE.MeshStandardMaterial>
  private clay!: THREE.MeshStandardMaterial; private clayDark!: THREE.MeshStandardMaterial; private clayCloak!: THREE.MeshStandardMaterial; private clayRoad!: THREE.MeshStandardMaterial
  private blockM!: THREE.MeshLambertMaterial; private blockDark!: THREE.MeshLambertMaterial
  private signM!: THREE.MeshBasicMaterial
  private swaps: { m: THREE.Mesh; full: THREE.Material; clay: THREE.Material }[] = []
  private protos: { p: A.Proto; s: THREE.InstancedMesh; g: THREE.InstancedMesh; w: THREE.InstancedMesh }[] = []
  private inst: Record<string, THREE.InstancedMesh> = {}
  private blockI!: THREE.InstancedMesh
  private slot0 = NaN
  private boxes: Box[] = []; private rings: { z: number; x: number; y: number; hit: boolean; pop: number }[] = []; private path: [number, number, number][] = []
  private gates: { z: number; kind: 'arch' | 'aqueduct' }[] = []
  private dust!: THREE.InstancedMesh; private dustP: { p: THREE.Vector3; v: THREE.Vector3; life: number; r: number }[] = []

  private time = 0; private pos = new THREE.Vector3(); private vel = new THREE.Vector3(); private bank = 0; private climb = 0; private spread = 0; private prone = 0
  private camPos = new THREE.Vector3(); private look = new THREE.Vector3(); private camReady = false
  private phaseT = 0; private lives = 3; private got = 0; private hurt = 0; private safe = 0; private fade = 0; private walk = 0; private shake = 0
  private wipeFrom = 8; private wipeT = 1
  private raf = 0; private last = 0; private slow = 0; private ratio = 1; private w = 1; private h = 1
  private rainOff = new THREE.Vector3()
  private disposed = false

  constructor(canvas: HTMLCanvasElement, private low: boolean) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false })
    this.r.outputColorSpace = THREE.LinearSRGBColorSpace
    this.r.toneMapping = THREE.NoToneMapping
    this.r.shadowMap.enabled = !low; this.r.shadowMap.type = THREE.PCFShadowMap
    this.r.autoClear = true
    this.post = new Post(this.r, low ? 0 : 4)
    this.mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    U.uMirror.value = this.mirror.texture
    this.ratio = low ? 1 : 1.5
  }

  /** Builds the world in steps so the loading bar can move. */
  async build(progress: (p: number) => void) {
    const rest = async (p: number) => { progress(p); await new Promise(r => setTimeout(r, 0)); if (this.disposed) throw new Error('disposed') }
    const lowTex = this.low
    const stone = stoneTextures(lowTex ? 256 : 512); await rest(0.15)
    const road = roadTextures(lowTex ? 512 : 1024); await rest(0.4)
    const cl = cloakTextures()
    const S = (o: THREE.MeshStandardMaterialParameters) => lampLit(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, envMapIntensity: 0.6, ...o }))
    this.mats = {
      stone: S({ ...stone, metalness: 0 }),
      far: S({ ...stone, metalness: 0, emissive: 0xffa04a, emissiveMap: stone.map, emissiveIntensity: 0.2 }),
      marble: S({ map: stone.map, roughness: 0.34, metalness: 0, color: 0xffffff }),
      gold: S({ color: 0xc9923f, metalness: 1, roughness: 0.34, envMapIntensity: 1.5 }),
      fgold: S({ color: 0xe0a94c, metalness: 1, roughness: 0.24, vertexColors: false, envMapIntensity: 2 }),
      leaf: S({ color: 0x1b2c1c, roughness: 0.85 }),
      body: S({ roughness: 0.86, side: THREE.FrontSide, envMapIntensity: 0.9 }),
      cloak: S({ map: cl.map, roughnessMap: cl.orm, metalnessMap: cl.orm, metalness: 1, roughness: 1, vertexColors: false, envMapIntensity: 0.9 }),
      banner: S({ map: bannerTexture(), roughness: 0.8, vertexColors: false }),
      road: lampLit(new THREE.MeshStandardMaterial({ map: road.map, normalMap: road.normalMap, normalScale: new THREE.Vector2(0.55, 0.55), roughnessMap: road.mask, metalnessMap: road.mask, metalness: 1, roughness: 1, envMapIntensity: 0.5 }), true),
    }
    const C = (c: number, vc = true) => new THREE.MeshStandardMaterial({ color: c, roughness: 1, vertexColors: vc, side: THREE.DoubleSide })
    this.clay = C(0x8291ac); this.clayDark = new THREE.MeshStandardMaterial({ color: 0x1b2130, roughness: 0.7 }); this.clayCloak = C(0xc6cbd6, false); this.clayRoad = C(0x39404f, false)
    this.blockM = new THREE.MeshLambertMaterial({ color: 0x8b9ab8 }); this.blockDark = new THREE.MeshLambertMaterial({ color: 0x1d2333 })
    this.signM = new THREE.MeshBasicMaterial({ map: signTexture(), color: new THREE.Color(5.2, 2.5, 0.75), side: THREE.DoubleSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })
    this.buildCourse(); this.buildCity(); await rest(0.62)
    this.buildLandmark(); this.buildStreet(); await rest(0.72)
    const statue = statueGeometry(lowTex ? 0.045 : 0.034); await rest(0.8)
    this.instanced('statue', statue, this.mats.marble, this.clay, 2 * SLOTS)
    const body = bodyGeometry(lowTex ? 0.022 : 0.0165); await rest(0.92)
    this.figure = new Figure(body, this.mats.body, this.mats.fgold, this.blockDark)
    this.swaps.push({ m: this.figure.skin, full: this.mats.body, clay: this.clayDark })
    this.cloak = new Cloak(this.mats.cloak, lowTex ? 24 : 30)
    this.swaps.push({ m: this.cloak.mesh, full: this.mats.cloak, clay: this.clayCloak })
    this.buildAir()
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), this.sky); sky.frustumCulled = false; sky.renderOrder = 10
    this.scene.add(sky, this.hemi, this.moon, this.moon.target, this.detail, this.blocks, this.acro, this.acroB, this.emissive, this.beams, this.figure.root, this.cloak.mesh)
    this.moon.castShadow = !this.low; this.moon.shadow.mapSize.set(2048, 2048); this.moon.shadow.bias = -0.0006; this.moon.shadow.normalBias = 0.06
    const sc = this.moon.shadow.camera; sc.left = sc.bottom = -48; sc.right = sc.top = 48; sc.near = 1; sc.far = 220
    this.environment()
    this.reset(); await rest(1)
  }

  private environment() {
    const s = new THREE.Scene(), m = skyMaterial(), g = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 20), m)
    m.vertexShader = 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
    s.add(g)
    // Warm glow of the avenue below and to the sides
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 1.4, 24, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.34, 0.17, 0.07), side: THREE.DoubleSide })); glow.position.y = -1.1; s.add(glow)
    const p = new THREE.PMREMGenerator(this.r); this.scene.environment = p.fromScene(s, 0.02).texture; p.dispose()
  }

  private instanced(name: string, g: THREE.BufferGeometry, full: THREE.Material, clay: THREE.Material, n: number, parent: THREE.Object3D = this.detail) {
    const m = new THREE.InstancedMesh(g, full, n)
    m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true
    this.inst[name] = m; parent.add(m); this.swaps.push({ m, full, clay })
    return m
  }

  /** Waypoints, gates, laurels and collision boxes for one run. */
  private buildCourse() {
    this.path = [[30, 0, LEDGE + 1.2], [-6, 0, LEDGE + 1.2], [-120, 0, 11]]
    const kinds = ['aqueduct', 'arch', 'aqueduct', 'arch', 'arch', 'aqueduct', 'arch', 'aqueduct', 'arch'] as const
    kinds.forEach((kind, i) => {
      const z = -PITCH * (9 + i * 6)
      this.gates.push({ z, kind })
      const over = i % 3 === 2, side = hash(i * 7 + 2) > 0.5 ? 1 : -1
      if (kind === 'arch') {
        this.path.push([z + 62, side * 5.5, 7 + hash(i) * 7], [z, 0, 7.4])
        for (const s of [-1, 1]) this.boxes.push({ z0: z - 3, z1: z + 3, x0: s > 0 ? 5.6 : -13, x1: s > 0 ? 13 : -5.6, y0: 0, y1: 19.6 })
        this.boxes.push({ z0: z - 3, z1: z + 3, x0: -5.6, x1: 5.6, y0: 14.6, y1: 19.6 })
      } else {
        this.path.push([z + 62, side * 6, 8 + hash(i + 40) * 6], [z, over ? side * 3 : 0, over ? 14.5 : 4.3])
        for (const x of [-12, -4.1, 4.1, 12]) this.boxes.push({ z0: z - 1.4, z1: z + 1.4, x0: x - 1, x1: x + 1, y0: 0, y1: 9.6 })
        this.boxes.push({ z0: z - 1.6, z1: z + 1.6, x0: -13, x1: 13, y0: 8.7, y1: 11 })
      }
    })
    this.path.push([-COURSE, 0, 6], [-COURSE - 400, 0, 6])
    for (let z = -95; z > -COURSE + 20; z -= 44) { const [x, y] = this.at(z); this.rings.push({ z, x, y, hit: false, pop: 0 }) }
  }
  private at(z: number): [number, number] {
    const p = this.path
    let i = 0
    while (i < p.length - 2 && p[i + 1][0] > z) i++
    let t = Math.min(1, Math.max(0, (p[i][0] - z) / (p[i][0] - p[i + 1][0]))); t = t * t * (3 - 2 * t)
    return [p[i][1] + (p[i + 1][1] - p[i][1]) * t, p[i][2] + (p[i + 1][2] - p[i][2]) * t]
  }

  private buildCity() {
    const glow = windowMaterial(), list = [A.temple(), A.stoa(), A.insula(), A.tholos(), A.tower()]
    for (const p of list) {
      const n = SLOTS * 4, k = `p${this.protos.length}`
      const s = this.instanced(k + 's', p.stone, this.mats.stone, this.clay, n), g = this.instanced(k + 'g', p.gold, this.mats.gold, this.clay, n)
      const w = new THREE.InstancedMesh(p.glow, glow, n); w.frustumCulled = false; w.count = 0; this.detail.add(w)
      this.protos.push({ p, s, g, w })
    }
    this.blockI = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), this.blockM, SLOTS * 44)
    this.blockI.frustumCulled = false; this.blockI.castShadow = this.blockI.receiveShadow = true; this.blocks.add(this.blockI)
  }

  private buildLandmark() {
    const put = (p: A.Proto, x: number, y: number, z: number, s: number, ry = -Math.PI / 2) => {
      for (const [g, m, c] of [[p.stone, this.mats.far, this.clay], [p.gold, this.mats.gold, this.clay]] as const) {
        const q = new THREE.Mesh(g, m); q.position.set(x, y, z); q.scale.setScalar(s); q.rotation.y = ry; q.receiveShadow = true; this.acro.add(q); this.swaps.push({ m: q, full: m, clay: c })
      }
      const w = new THREE.InstancedMesh(p.glow, windowMaterial(), 1); w.setMatrixAt(0, new THREE.Matrix4()); w.position.set(x, y, z); w.scale.setScalar(s); w.rotation.y = ry; this.acro.add(w)
      const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), this.blockM); b.scale.set(p.w * s, p.h * s, p.d * s); b.position.set(x, y, z - (p.d * s) / 2); this.acroB.add(b)
    }
    // Stairway and terraces up to the great temple
    for (let i = 0; i < 12; i++) {
      const w = 120 - i * 5, g = new THREE.BoxGeometry(w, 3, 90 - i * 4)
      const c = new Float32Array(g.attributes.position.count * 3).fill(0.85); g.setAttribute('color', new THREE.BufferAttribute(c, 3))
      const uv = g.attributes.uv as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w / 5, uv.getY(k) * 0.8)
      const m = new THREE.Mesh(g, this.mats.stone); m.position.set(0, i * 3 - 1.4, -30 - i * 2); m.receiveShadow = true; this.acro.add(m); this.swaps.push({ m, full: this.mats.stone, clay: this.clay })
      const b = new THREE.Mesh(g, this.blockM); b.position.copy(m.position); this.acroB.add(b)
    }
    const t = A.temple(8), tw = A.tower()
    // -Math.PI/2 turns the facade towards +Z, facing the avenue
    put(t, 0, 34, -22, 2.7); put(tw, -38, 16, -16, 1.35); put(tw, 38, 16, -16, 1.35)
    this.scene.add(this.acro, this.acroB)
  }

  private buildStreet() {
    const lamp = A.lampPost()
    this.instanced('lampS', lamp.stone, this.mats.stone, this.clay, 2 * SLOTS); this.instanced('lampG', lamp.gold, this.mats.gold, this.clay, 2 * SLOTS)
    this.instanced('cypress', A.cypress(), this.mats.leaf, this.clay, 4 * SLOTS)
    const plinth = new THREE.BoxGeometry(1.7, 1.9, 1.7).translate(0, 0.95, 0); plinth.setAttribute('color', new THREE.BufferAttribute(new Float32Array(plinth.attributes.position.count * 3).fill(1), 3))
    this.instanced('plinth', plinth, this.mats.marble, this.clay, 2 * SLOTS)
    this.instanced('banner', new THREE.PlaneGeometry(1.9, 7.6, 1, 1), this.mats.banner, this.clayCloak, 2 * SLOTS)
    const arch = A.archGate(), aq = A.aqueduct()
    for (const [n, p] of [['arch', arch], ['aqueduct', aq]] as const) { this.instanced(n + 'S', p.stone, this.mats.stone, this.clay, 10); this.instanced(n + 'G', p.gold, this.mats.gold, this.clay, 10) }
    this.instanced('ring', A.laurelRing(), lampLit(new THREE.MeshStandardMaterial({ color: 0xffb84f, metalness: 1, roughness: 0.25, emissive: 0xff8a1e, emissiveIntensity: 0.32, side: THREE.DoubleSide, vertexColors: true, envMapIntensity: 2 })), this.clayCloak, this.rings.length)
    const base = A.rostrum()
    for (const [g, m] of [[base.stone, this.mats.stone], [base.gold, this.mats.gold]] as const) { const q = new THREE.Mesh(g, m); q.rotation.y = Math.PI / 2; q.position.z = -0.1; q.receiveShadow = q.castShadow = true; this.detail.add(q); this.swaps.push({ m: q, full: m, clay: this.clay }) }
    const bb = new THREE.Mesh(new THREE.BoxGeometry(23, LEDGE, 14).translate(0, LEDGE / 2, 7), this.blockM); this.blocks.add(bb)
    const pl = new THREE.PlaneGeometry(PITCH, 660).rotateX(-Math.PI / 2), uv = pl.attributes.uv as THREE.BufferAttribute, wide = new THREE.PlaneGeometry(400, 1400).rotateX(-Math.PI / 2)
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 30)
    this.road = new THREE.Mesh(pl, this.mats.road); this.road.receiveShadow = true; this.swaps.push({ m: this.road, full: this.mats.road, clay: this.clayRoad })
    // Pavement strips continue under the buildings
    const side = new THREE.Mesh(wide, new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.9 })); side.position.y = -0.03
    this.road.add(side); this.scene.add(this.road)
    this.roadBlock = new THREE.Mesh(wide, new THREE.MeshLambertMaterial({ color: 0x3a4152 })); this.scene.add(this.roadBlock)
    const flame = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.5, 2).translate(0, 0.9, 0), flameMaterial(), 2 * SLOTS); flame.frustumCulled = false; this.inst.flame = flame; this.emissive.add(flame)
    const sign = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.5, 8), this.signM, SLOTS); sign.frustumCulled = false; this.inst.sign = sign; this.emissive.add(sign)
    this.dust = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.09, 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.2, 0.7), side: THREE.DoubleSide }), 160); this.dust.frustumCulled = false; this.dust.count = 0; this.scene.add(this.dust)
  }

  private buildAir() {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), n = this.low ? 2200 : 5200, s = new Float32Array(n * 4)
    g.index = q.index; g.attributes.position = q.attributes.position
    for (let i = 0; i < n * 4; i++) s[i] = hash(i * 1.37 + 5)
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n
    this.rain = new THREE.Mesh(g, this.rainM); this.rain.frustumCulled = false; this.rain.renderOrder = 20; this.scene.add(this.rain)
    for (const [x, tilt] of [[-38, 0.34], [38, -0.34], [-16, 0.1], [16, -0.1]]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(15, 1.6, 300, 28, 1, true).translate(0, 150, 0), this.beam); c.position.set(x, 62, -40); c.rotation.z = tilt; c.renderOrder = 15; this.beams.add(c)
    }
  }

  /** Recycles buildings as the figure travels, so the avenue never ends. */
  private stream() {
    const s0 = Math.floor(-(this.pos.z + 34) / PITCH)
    if (s0 === this.slot0) return
    this.slot0 = s0
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color()
    for (const o of this.protos) o.s.count = o.g.count = o.w.count = 0
    for (const k of ['lampS', 'lampG', 'cypress', 'plinth', 'statue', 'banner', 'flame', 'sign']) this.inst[k].count = 0
    let nb = 0
    const add = (m: THREE.InstancedMesh, x: number, y: number, z: number, ry: number, sx = 1, sy = sx, sz = sx) => { q.setFromAxisAngle(Y, ry); m.setMatrixAt(m.count, M.compose(p.set(x, y, z), q, sc.set(sx, sy, sz))); m.instanceMatrix.needsUpdate = true; return m.count++ }
    const block = (x: number, z: number, w: number, h: number, d: number, y = 0) => { q.identity(); if (nb >= SLOTS * 44) return; this.blockI.setMatrixAt(nb++, M.compose(p.set(x, y, z), q, sc.set(w, h, d))) }
    const gate = new Set(this.gates.map(g => g.z))
    for (let i = 0; i < SLOTS; i++) {
      const s = s0 + i, z = -s * PITCH
      if (s < 0) continue
      for (const side of [-1, 1]) {
        const h = hash(s * 2 + (side > 0 ? 1 : 0) + 17), ry = side < 0 ? 0 : Math.PI
        const place = (idx: number, x: number, sy: number, sxz = 1) => {
          const o = this.protos[idx], t = 0.78 + hash(s * 5 + side + idx) * 0.34
          col.setRGB(t, t * (0.96 + 0.04 * h), t * (0.9 + 0.1 * h))
          for (const m of [o.s, o.g, o.w]) { const c = add(m, x, 0, z, ry, sxz, sy, sxz); if (m === o.s) { m.setColorAt(c, col); m.instanceColor!.needsUpdate = true } }
          return o.p.h * sy
        }
        const order = [2, 0, 1, 2, 3, 1, 4, 2, 0, 1], idx = order[(s * 3 + (side > 0 ? 4 : 0) + Math.floor(h * 2.99)) % order.length]
        const H = place(idx, side * FRONT, 0.92 + h * 0.2)
        const H2 = place(hash(s * 3 + side) > 0.55 ? 4 : 2, side * (FRONT + 21), 1.15 + hash(s * 9 + side) * 0.65)
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) block(side * (FRONT + 2.6 + a * 5.2), z - 7 + b * 7, 4.9, H * (0.45 + 0.55 * hash(s * 31 + a * 7 + b * 3 + side)), 6.6)
        block(side * (FRONT + 24), z, 11, H2, 18)
        const lz = z - PITCH / 2
        add(this.inst.lampS, side * 9.6, 0, lz, 0); add(this.inst.lampG, side * 9.6, 0, lz, 0); add(this.inst.flame, side * 9.6, 4.5, lz, 0)
        block(side * 9.6, lz, 0.5, 4.6, 0.5)
        if (!gate.has(z)) {
          if ((s + (side > 0 ? 1 : 0)) % 2) { add(this.inst.plinth, side * 10.9, 0, z, 0); add(this.inst.statue, side * 10.9, 1.9, z, side < 0 ? -Math.PI / 2 : Math.PI / 2, 1.75); block(side * 10.9, z, 1.6, 5, 1.6) }
          else for (const o of [-3.4, 3.4]) { add(this.inst.cypress, side * 11.2, 0, z + o, h * 6, 1, 0.8 + 0.35 * hash(s + o)); block(side * 11.2, z + o, 1.5, 7, 1.5) }
        }
        if (hash(s * 11 + side) > 0.45) add(this.inst.banner, side * (FRONT - 0.72), 10.4, z + (h > 0.5 ? 5.6 : -5.6), side < 0 ? Math.PI / 2 : -Math.PI / 2)
        else if (s % 3 === 1 && this.inst.sign.count < SLOTS) add(this.inst.sign, side * (FRONT - 1.6), 12, z + 7, 0)
      }
      if (gate.has(z)) { const g = this.gates.find(v => v.z === z)!; if (g.kind === 'arch') { block(-9, z, 7, 19, 5); block(9, z, 7, 19, 5); block(0, z, 12, 4.4, 5, 15) } else { for (const x of [-12, -4.1, 4.1, 12]) block(x, z, 2, 9, 2.2); block(0, z, 26, 2, 3, 9) } }
    }
    this.blockI.count = nb; this.blockI.instanceMatrix.needsUpdate = true
  }

  reset() {
    this.phase = 'ledge'; this.phaseT = 0; this.lives = 3; this.got = 0; this.hurt = 0; this.safe = 0; this.fade = 0; this.walk = 0; this.camReady = false; this.slot0 = NaN
    this.pos.set(0, LEDGE + 1.2, 0.75); this.vel.set(0, 0, 0); this.bank = this.climb = 0; this.spread = 0; this.prone = 0
    for (const g of this.rings) { g.hit = false; g.pop = 0 }
    const M = new THREE.Matrix4()
    for (const k of ['arch', 'aqueduct'] as const) for (const s of ['S', 'G']) {
      const m = this.inst[k + s]; m.count = 0
      for (const g of this.gates) if (g.kind === k) m.setMatrixAt(m.count++, M.makeRotationY(Math.PI / 2).setPosition(0, 0, g.z))
      m.instanceMatrix.needsUpdate = true
    }
    this.emit()
  }
  jump() { if (this.phase === 'ledge') { this.phase = 'flight'; this.phaseT = 0; this.vel.set(0, 3.4, -7); this.emit() } }
  setStage(n: number, wipe = true) { if (n === this.stage) return; this.wipeFrom = this.stage; this.stage = n; this.wipeT = wipe ? 0 : 1 }
  private emit() { this.onHud({ phase: this.phase, rings: this.got, total: this.rings.length, lives: this.lives, progress: Math.min(1, Math.max(0, -this.pos.z / COURSE)) }) }

  private burst(x: number, y: number, z: number, n: number) {
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, r = 1.75; this.dustP.push({ p: new THREE.Vector3(x + Math.cos(a) * r, y + Math.sin(a) * r, z), v: new THREE.Vector3(Math.cos(a) * 3 + (hash(i + this.time) - 0.5) * 3, Math.sin(a) * 3 + hash(i * 3) * 2, this.vel.z * 0.75 - hash(i * 9) * 5), life: 1, r: i }) }
    if (this.dustP.length > 160) this.dustP.splice(0, this.dustP.length - 160)
  }

  update(dt: number) {
    this.time += dt; this.phaseT += dt
    const P = this.pos, V = this.vel, t = this.phaseT
    let gl = 0, cr = 0, st = 1
    this.fade = Math.min(1, this.fade + dt * 1.2)
    this.safe = Math.max(0, this.safe - dt); this.hurt = Math.max(0, this.hurt - dt * 1.8); this.shake = Math.max(0, this.shake - dt * 2.2)
    let ix = Math.max(-1, Math.min(1, this.steer.x)), iy = Math.max(-1, Math.min(1, this.steer.y))
    if (this.phase === 'ledge') { this.spread += (0.02 - this.spread) * dt * 3; if (this.auto && t > 1.6) this.jump() }
    else if (this.phase === 'flight') {
      gl = 1; st = 0
      if (this.auto) { const [ax, ay] = this.at(P.z - 24); ix = Math.max(-1, Math.min(1, (ax - P.x) * 0.28)); iy = Math.max(-1, Math.min(1, (ay - P.y) * 0.28)) }
      const launch = Math.min(1, t / 2.6)
      V.x += (ix * 12.5 - V.x) * Math.min(1, dt * 3.4)
      if (t < 0.45) V.y -= 13 * dt
      else { const [, ay] = this.at(P.z - 18), dive = P.z > -110 ? Math.max(-19, (ay - P.y) * 1.15) : iy * 11 - 0.6; V.y += (dive + (P.z > -110 ? iy * 4 : 0) - V.y) * Math.min(1, dt * 2.6) }
      const sp = 7 + launch * 20.5 - V.y * 0.42
      V.z += (-sp - V.z) * Math.min(1, dt * 1.9)
      P.addScaledVector(V, dt)
      if (P.x < -8) { P.x = -8; V.x = Math.max(0, V.x) } else if (P.x > 8) { P.x = 8; V.x = Math.min(0, V.x) }
      if (P.y < 2) { P.y = 2; V.y = Math.max(0, V.y) } else if (P.y > 24 && P.z < -110) { P.y = 24; V.y = Math.min(0, V.y) }
      this.spread += (1 - this.spread) * Math.min(1, dt * 3.2)
      for (const g of this.rings) if (!g.hit && P.z <= g.z && P.z > g.z - 3) {
        if (Math.hypot(P.x - g.x, P.y - g.y) < 2.7) { g.hit = true; this.got++; this.burst(g.x, g.y, g.z, 30); this.emit() }
      }
      if (this.safe <= 0) for (const b of this.boxes) if (P.z < b.z1 + 0.6 && P.z > b.z0 - 0.6 && P.x > b.x0 - 0.65 && P.x < b.x1 + 0.65 && P.y > b.y0 && P.y < b.y1 + 0.3) {
        this.lives--; this.hurt = 1; this.safe = 1.8; this.shake = 1; V.z *= 0.3; this.emit()
        if (this.lives <= 0) { this.phase = 'lost'; this.phaseT = 0; this.emit() }
        break
      }
      if (P.z < -COURSE) { this.phase = 'landing'; this.phaseT = 0; this.emit() }
      if (Math.floor(this.time * 5) !== Math.floor((this.time - dt) * 5)) this.emit()
    } else if (this.phase === 'landing') {
      // Flare: rise upright, brake, touch down in a crouch
      const k = Math.min(1, t / 1.9)
      V.x += (-P.x * 1.4 - V.x) * Math.min(1, dt * 3); V.z += ((k < 1 ? -27 * (1 - k * k * 0.9) : 0) - V.z) * Math.min(1, dt * (k < 1 ? 3 : 9))
      V.y += (Math.max(-9, (1.2 - P.y) * 2.1) - V.y) * Math.min(1, dt * 4)
      P.addScaledVector(V, dt); if (P.y < 1.2) { P.y = 1.2; V.y = 0 }
      gl = k < 0.45 ? 1 : 0; st = k > 0.45 && t < 1.75 ? 1 : 0; cr = t >= 1.75 && t < 2.9 ? 1 : 0; if (t >= 2.9) st = 1
      this.spread += ((t < 1.7 ? 1 : 0.02) - this.spread) * Math.min(1, dt * (t < 1.7 ? 3 : 2.4))
      if (t > 1.75 && t - dt <= 1.75) this.shake = 0.5
      if (t > 3.5) { this.phase = 'walk'; this.phaseT = 0; this.emit() }
    } else if (this.phase === 'walk' || this.phase === 'done') {
      this.walk += (1 - this.walk) * Math.min(1, dt * 2.2); V.set(0, 0, -1.45 * this.walk); P.addScaledVector(V, dt); this.spread += (0.02 - this.spread) * dt * 2
      if (this.phase === 'walk' && t > 3) { this.phase = 'done'; this.emit() }
    } else { gl = 1; st = 0; V.multiplyScalar(1 - dt * 1.5); V.y -= dt * 3; P.addScaledVector(V, dt); P.y = Math.max(1.4, P.y); this.fade = Math.max(0.25, 1 - t * 0.7) }

    this.bank += (Math.max(-1, Math.min(1, V.x / 11)) * gl - this.bank) * Math.min(1, dt * 4.5)
    this.climb += (Math.max(-0.95, Math.min(0.5, V.y / 24)) * gl - this.climb) * Math.min(1, dt * 4)
    this.prone += (gl - this.prone) * Math.min(1, dt * 3.6)
    const R = this.figure.root
    R.rotation.order = 'ZXY'; R.rotation.set(-1.12 * this.prone + this.climb * 0.95, 0, -this.bank * 0.78)
    this.figure.update(dt, { stand: st, glide: gl, crouch: cr }, this.time, this.walk, this.bank, this.climb)
    R.position.set(0, -1.2, 0).applyQuaternion(R.quaternion).add(P)
    this.cloak.step(dt, this.figure, P, V, this.spread, this.time)
    this.rainOff.x += 0.6 * dt; this.rainOff.y -= 17 * dt
    this.stream(); this.updateRings(dt); this.updateCamera(dt)
    if (this.wipeT < 1) this.wipeT = Math.min(1, this.wipeT + dt / 0.75)
  }

  private updateRings(dt: number) {
    const m = this.inst.ring, M = new THREE.Matrix4(), q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), s = new THREE.Vector3(), p = new THREE.Vector3()
    m.count = 0
    for (const g of this.rings) {
      if (g.hit) g.pop += dt * 3
      if (g.z > this.pos.z + 12 || g.z < this.pos.z - 300 || g.pop >= 1) continue
      q.setFromAxisAngle(Z, Math.sin(this.time * 1.1 + g.z) * 0.1)
      m.setMatrixAt(m.count++, M.compose(p.set(g.x, g.y, g.z), q, s.setScalar((1 + g.pop * 0.7) * (g.hit ? 1 - g.pop : 1))))
    }
    m.instanceMatrix.needsUpdate = true
    const d = this.dust; d.count = 0
    const e = new THREE.Euler()
    this.dustP = this.dustP.filter(o => o.life > 0)
    for (const o of this.dustP) { o.life -= dt * 0.8; o.v.y -= dt * 4; o.v.multiplyScalar(1 - dt * 0.8); o.p.addScaledVector(o.v, dt); d.setMatrixAt(d.count++, M.compose(o.p, q.setFromEuler(e.set(o.r + this.time * 7, o.r * 2 + this.time * 5, 0)), s.setScalar(Math.max(0.01, o.life)))) }
    d.instanceMatrix.needsUpdate = true
  }

  private updateCamera(dt: number) {
    const P = this.pos, tall = this.w / this.h < 0.8, g = this.prone, c = new THREE.Vector3(), l = new THREE.Vector3(), t = this.phaseT
    if (this.phase === 'ledge') { c.set(P.x + 0.5, P.y + 1.15, P.z + (tall ? 5 : 4.2)); l.set(P.x, P.y - 0.4, P.z - 12) }
    else if (this.phase === 'flight' || this.phase === 'lost') {
      c.set(P.x * 0.96, P.y + 2.5 + this.climb * -1, P.z + (tall ? 4.5 : 4.9)); l.set(P.x * 0.9 + this.vel.x * 0.1, P.y - 2.6 + this.vel.y * 0.3, P.z - 16)
      if (t < 1.5 && this.phase === 'flight') { const k = 1 - t / 1.5; c.y += k * 0.6; l.y -= k * 5 }
    } else { const k = Math.min(1, this.phase === 'landing' ? t / 3 : 1); c.set(P.x + 0.7 * k, P.y + 1.75 - 1.35 * k, P.z + 5 - 0.6 * k); l.set(P.x, P.y - 1.4 + 1.9 * k, P.z - 14) }
    if (!this.camReady) { this.camPos.copy(c); this.look.copy(l); this.camReady = true }
    // The camera rides with the figure along the avenue and eases on the other axes
    const e = 1 - Math.exp(-dt * 6), ez = 1 - Math.exp(-dt * 14)
    this.camPos.z += this.vel.z * dt; this.look.z += this.vel.z * dt
    this.camPos.x += (c.x - this.camPos.x) * e; this.camPos.y += (c.y - this.camPos.y) * e; this.camPos.z += (c.z - this.camPos.z) * ez
    this.look.x += (l.x - this.look.x) * e; this.look.y += (l.y - this.look.y) * e; this.look.z += (l.z - this.look.z) * ez
    const sh = this.shake * 0.16 + g * 0.012, T = this.time * 31
    this.cam.position.set(this.camPos.x + Math.sin(T) * sh, Math.max(0.35, this.camPos.y + Math.cos(T * 1.3) * sh), this.camPos.z)
    this.cam.up.set(-this.bank * 0.13, 1, 0).normalize(); this.cam.lookAt(this.look)
    const f = (tall ? 70 : 58) + g * Math.max(0, -this.vel.z - 18) * 0.42
    this.cam.aspect = this.w / this.h
    if (Math.abs(this.cam.fov - f) > 0.01 || true) { this.cam.fov = f; this.cam.updateProjectionMatrix() }
    this.cam.updateMatrixWorld()
  }

  /** Switches the picture to one of the nine build stages. */
  private look9(s: number) {
    const night = s >= 4
    for (const o of this.swaps) o.m.material = night ? o.full : o.clay
    this.detail.visible = this.acro.visible = this.road.visible = s >= 2; this.blocks.visible = this.acroB.visible = this.roadBlock.visible = s < 2
    this.cloak.mesh.visible = s >= 1; for (const w of this.figure.wings) w.visible = s < 1
    for (const b of this.figure.blocks) b.visible = s < 3
    this.figure.skin.geometry.setDrawRange(0, s >= 3 ? Infinity : 0)
    for (const b of this.figure.goldParts) { b.visible = s >= 3; b.material = night ? this.mats.fgold : this.clayCloak }
    this.emissive.visible = s >= 5; this.beams.visible = s >= 6; this.rain.visible = s >= 7
    U.uLamp.value = s >= 5 ? 95 : 0; U.uGlow.value = s >= 5 ? 1 : 0; U.uWet.value = s >= 7 ? 1 : s >= 4 ? 0.3 : 0; U.uRain.value = s >= 7 ? 1 : 0; U.uReflect.value = s >= 8 ? 1 : 0
    this.sky.uniforms.uNight.value = night ? 1 : 0
    this.scene.environmentIntensity = night ? (s === 4 ? 1.6 : 1.15) : 0
    this.hemi.color.set(night ? 0x4d6796 : 0xb9c8e6); this.hemi.groundColor.set(night ? 0x15110e : 0x3c4558); this.hemi.intensity = night ? 0.5 : 1.7
    this.moon.color.set(night ? 0x9fbcf0 : 0xffffff); this.moon.intensity = night ? 2.1 : 2.1
    this.mats.far.emissiveIntensity = s >= 5 ? 0.2 : 0
    const f = this.post.fog.uniforms; f.uClayAmt.value = night ? 0 : 1; f.uVol.value = s >= 6 ? 1 : 0
  }

  private draw(s: number, slot: number | null) {
    this.look9(s)
    const r = this.r, c = this.cam, P = this.pos
    this.road.position.z = this.roadBlock.position.z = -Math.floor(-P.z / PITCH) * PITCH - 220
    this.moon.position.set(P.x - 34, P.y + 48, P.z - 104); this.moon.target.position.set(P.x, Math.min(P.y, 8), P.z - 20)
    const az = Math.max(-(COURSE + 230), P.z - 420)
    for (const o of [this.acro, this.acroB, this.beams]) o.position.z = az
    this.rainM.uniforms.uVel.value.copy(this.vel); this.rainM.uniforms.uOff.value.copy(this.rainOff)
    U.uTime.value = this.time
    this.beam.uniforms.uAmt.value = 0.35 + 0.65 * Math.min(1, (P.z - az) / 420)
    if (s >= 8) {
      // Render the city from below the paving, then project it back on
      const m = this.mcam, d = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion)
      m.position.set(c.position.x, -c.position.y, c.position.z); m.up.set(up.x, -up.y, up.z); m.lookAt(m.position.x + d.x, m.position.y - d.y, m.position.z + d.z)
      m.projectionMatrix.copy(c.projectionMatrix); m.projectionMatrixInverse.copy(c.projectionMatrixInverse); m.near = c.near; m.far = c.far; m.updateMatrixWorld()
      U.uMirrorMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse)
      this.road.visible = this.rain.visible = false
      const keep = U.uMirror.value; U.uMirror.value = null
      r.setRenderTarget(this.mirror); r.clear(); r.render(this.scene, m)
      U.uMirror.value = keep; this.road.visible = this.rain.visible = true
      r.shadowMap.autoUpdate = false
    }
    r.setRenderTarget(this.post.hdr); r.clear(); r.render(this.scene, c); r.shadowMap.autoUpdate = true
    this.post.finish(c, { bloom: s >= 5 ? 0.42 : s === 4 ? 0.1 : 0, speed: this.prone * Math.min(1, Math.max(0, -this.vel.z - 16) / 16), hurt: this.hurt, fade: this.fade, night: s >= 4 ? 1 : 0 }, slot)
  }
  render() {
    if (this.wipeT < 1) { this.draw(this.wipeFrom, 0); this.draw(this.stage, 1); this.post.wipe(this.wipeT) } else this.draw(this.stage, null)
  }

  resize(w: number, h: number, ratio = Math.min(window.devicePixelRatio || 1, this.ratio)) {
    this.w = w; this.h = h
    this.r.setPixelRatio(ratio); this.r.setSize(w, h, false)
    const a = Math.max(2, Math.floor(w * ratio)), b = Math.max(2, Math.floor(h * ratio)), k = this.low ? 0.35 : 0.5
    this.post.size(a, b); this.mirror.setSize(Math.max(2, Math.floor(a * k)), Math.max(2, Math.floor(b * k)))
  }
  start() {
    this.last = performance.now()
    const loop = (n: number) => {
      this.raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (n - this.last) / 1000); this.last = n
      // Ease resolution down on slower devices
      this.slow = this.slow * 0.97 + dt * 0.03
      if (this.time > 2 && this.slow > 1 / 38 && this.ratio > 0.6) { this.ratio = Math.max(0.6, Math.min(this.ratio, window.devicePixelRatio || 1) * 0.82); this.slow = 0.016; this.resize(this.w, this.h); this.onSlow() }
      this.update(dt); this.render()
    }
    this.raf = requestAnimationFrame(loop)
  }
  stop() { cancelAnimationFrame(this.raf) }
  dispose() {
    this.disposed = true; this.stop(); this.post.dispose(); this.mirror.dispose()
    this.scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); if (m.material) for (const k of [m.material].flat()) k.dispose() })
    this.r.dispose()
  }
}
