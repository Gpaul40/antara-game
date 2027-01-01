import * as THREE from 'three'
import { bannerTexture, cloakTextures, hash, markTexture, roadTextures, signTexture, stoneTextures } from './textures'
import * as A from './architecture'
import { bodyGeometry, Cloak, Figure, statueGeometry } from './figure'
import { along, BREAKS, DEPTH, DOORS, gap, GODS, isBoss, PITCH, plan, REALMS, soulAt, tip, type God, type Hazard, type Kind, type Laurel, type Point, type RealmId } from './realms'
import { aegisMaterial, beamMaterial, boltMaterial, flameMaterial, lampLit, portalMaterial, Post, rainMaterial, skyMaterial, soulMaterial, U, windowMaterial } from './shaders'
import { Sound } from './sound'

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

export type Phase = 'ledge' | 'flight' | 'lost'
export const POWERS = ['fire', 'aegis', 'dash', 'kairos'] as const
export type Power = (typeof POWERS)[number]
export interface Hud {
  phase: Phase; score: number; metres: number; laurels: number; mult: number; flame: number
  /** How ready each power is, 0 to 1, and which are running. */
  ready: Record<Power, number>; active: Record<Power, boolean>
  /** A power worth using right now, until the player has learned it. */
  hint: Power | null
  /** Strength left in Talos, 0 to 1. */
  boss: number | null
  realm: RealmId
  /** Realms flown through from door to door in this run. */
  visited: God[]
  /** The three gods ahead, once their doors are close enough to read. */
  doors: God[] | null
  cause: string
  toast: { id: number; text: string; big: boolean }
}

export const CLOAKS = {
  ivory: ['#e9e0cf', '#c4933f', '#6e4a14'], storm: ['#16274a', '#cfd8e6', '#cfd8e6'], tide: ['#0f5257', '#d9c48a', '#d9c48a'], emerald: ['#0d4a30', '#d3a552', '#d3a552'],
  dawn: ['#d9a08e', '#a5702a', '#6b3a22'], ember: ['#5c1014', '#d79a4a', '#d79a4a'], olympian: ['#c8973d', '#4a2c08', '#2d1a04'],
} as const
export type CloakId = keyof typeof CLOAKS

const CAUSES: Record<Kind, string> = {
  arch: 'You met the arch at full speed', aqueduct: 'The aqueduct did not move', doors: 'You hesitated at the crossroads', bolt: 'Zeus does not miss twice',
  wave: 'Poseidon pulled you under', soul: 'The shades of Hades kept your fire', column: 'A temple of Kronos fell on you', titan: 'You flew into a titan',
  harpy: 'The harpies tore the fire from your hand', urn: '', beacon: '', rock: 'Talos found his mark', talos: 'You flew into Talos',
}

const FRONT = 13.6, SLOTS = 17, LEDGE = 32
const CAP: Record<Kind, number> = { arch: 10, aqueduct: 10, doors: 3, bolt: 40, wave: 6, soul: 40, column: 14, titan: 3, harpy: 24, urn: 12, beacon: 12, rock: 16, talos: 1 }

export class Engine {
  r: THREE.WebGLRenderer
  stage = 8
  onHud: (h: Hud) => void = () => {}
  onSlow: () => void = () => {}
  phase: Phase = 'ledge'
  auto = false
  paused = false
  steer = { x: 0, y: 0 }
  readonly sound = new Sound()
  /** Everyone who flies with the same seed flies through the same city. */
  seed = 'antara'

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
  private hazards: Hazard[] = []; private laurels: Laurel[] = []; private path: Point[] = []; private gates = new Set<number>()
  private marks!: THREE.InstancedBufferAttribute; private torch = new THREE.PointLight(0xffffff, 0, 34, 2); private fire!: THREE.InstancedMesh
  private realm: RealmId = 'city'; private depth = 0; private visited: God[] = []; private doorZ = 0
  private flame = 1; private score = 0; private chain = 0; private got = 0; private charge = 0; private still = 0; private stillAmt = 0; private cause = ''
  private toast = { id: 0, text: '', big: false }
  private flash = new THREE.Vector3(); private lampAmt = 1; private fogAmt = 1; private rainAmt = 1; private embers = 0
  private cast = 0; private shield = 0; private shieldWait = 0; private rush = 0; private rushWait = 0; private learned = new Set<Power>(); private hint: Power | null = null
  private shots: { p: THREE.Vector3; t: Hazard | null; life: number }[] = []; private boss: Hazard | null = null; private bossHp = 1; private hurl = 0; private fallen = 0
  private aegis = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), aegisMaterial())
  private dust!: THREE.InstancedMesh; private dustP: { p: THREE.Vector3; v: THREE.Vector3; life: number; r: number }[] = []

  private time = 0; private pos = new THREE.Vector3(); private vel = new THREE.Vector3(); private bank = 0; private climb = 0; private spread = 0; private prone = 0
  private camPos = new THREE.Vector3(); private look = new THREE.Vector3(); private camReady = false
  private phaseT = 0; private hurt = 0; private safe = 0; private fade = 0; private shake = 0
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
    this.buildCity(); await rest(0.62)
    this.buildLandmark(); this.buildStreet(); await rest(0.72)
    const statue = statueGeometry(lowTex ? 0.045 : 0.034); await rest(0.8)
    this.instanced('statue', statue, this.mats.marble, this.clay, 2 * SLOTS)
    // Bronze, like the Colossus of Rhodes
    this.instanced('colossus', statue, lampLit(new THREE.MeshStandardMaterial({ color: 0x9a6a38, metalness: 0.85, roughness: 0.42, vertexColors: true, envMapIntensity: 1.3 })), this.clay, 12)
    this.effect('soul', statue, soulMaterial(), CAP.soul)
    const body = bodyGeometry(lowTex ? 0.022 : 0.0165); await rest(0.92)
    this.figure = new Figure(body, this.mats.body, this.mats.fgold, this.blockDark)
    this.swaps.push({ m: this.figure.skin, full: this.mats.body, clay: this.clayDark })
    this.cloak = new Cloak(this.mats.cloak, lowTex ? 24 : 30)
    this.swaps.push({ m: this.cloak.mesh, full: this.mats.cloak, clay: this.clayCloak })
    this.buildAir()
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), this.sky); sky.frustumCulled = false; sky.renderOrder = 10
    this.scene.add(sky, this.hemi, this.moon, this.moon.target, this.detail, this.blocks, this.acro, this.acroB, this.emissive, this.beams, this.figure.root, this.cloak.mesh, this.torch, this.aegis); this.aegis.renderOrder = 18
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

  private effect(name: string, g: THREE.BufferGeometry, m: THREE.Material, n: number) {
    const o = new THREE.InstancedMesh(g, m, n); o.count = 0; o.frustumCulled = false; o.renderOrder = 16
    // Shaders that read the instance colour need the attribute from the first draw
    if (name === 'bolt' || name === 'veil') o.setColorAt(0, new THREE.Color(0, 0, 0))
    this.inst[name] = o; this.scene.add(o); return o
  }

  /** Appends the next leg of the city and forgets what is far behind. */
  private extend(realm: RealmId) {
    const z = this.doorZ, leg = plan(this.seed, z, realm, this.depth), back = this.pos.z + 60
    this.hazards = [...this.hazards.filter(h => h.z < back), ...leg.hazards]
    this.laurels = [...this.laurels.filter(l => l.z < back), ...leg.laurels]
    this.path = [...this.path.filter(p => p[0] < back + 60), ...leg.path]
    this.doorZ = leg.end
    this.gates = new Set(this.hazards.filter(h => h.kind === 'arch' || h.kind === 'aqueduct' || h.kind === 'doors' || (h.kind === 'titan' && !h.gone)).map(h => h.z)); this.slot0 = NaN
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
    const arch = A.archGate(), aq = A.aqueduct(), cross = A.crossroads(), pillar = A.pillar()
    for (const [n, p] of [['arch', arch], ['aqueduct', aq], ['doors', cross], ['column', pillar]] as const) { this.instanced(n + 'S', p.stone, this.mats.stone, this.clay, CAP[n]); this.instanced(n + 'G', p.gold, this.mats.gold, this.clay, CAP[n]) }
    const urn = A.urn(), lamp2 = A.lampPost()
    this.instanced('urn', urn.gold, this.mats.gold, this.clay, CAP.urn)
    this.instanced('beaconS', lamp2.stone, this.mats.stone, this.clay, CAP.beacon); this.instanced('beaconG', lamp2.gold, this.mats.gold, this.clay, CAP.beacon)
    const plume = lampLit(new THREE.MeshStandardMaterial({ color: 0x4a3830, metalness: 0.5, roughness: 0.45, vertexColors: true, side: THREE.DoubleSide, emissive: 0x3a0d06, envMapIntensity: 1.4 }))
    this.instanced('harpy', A.harpyBody(), plume, this.clay, CAP.harpy); this.instanced('wingR', A.harpyWing(1), plume, this.clay, CAP.harpy); this.instanced('wingL', A.harpyWing(-1), plume, this.clay, CAP.harpy)
    this.instanced('rock', new THREE.IcosahedronGeometry(1.15, 1), new THREE.MeshStandardMaterial({ color: 0x3a241c, roughness: 0.9, emissive: 0xff3a08, emissiveIntensity: 0.16, flatShading: true }), this.clay, CAP.rock)
    this.effect('heart', new THREE.SphereGeometry(0.75, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1.1, 0.15) }), 1)
    this.effect('shot', new THREE.PlaneGeometry(1.5, 2).translate(0, 0.2, 0), flameMaterial(1.1), 40)
    this.instanced('wave', A.wave(), lampLit(new THREE.MeshStandardMaterial({ color: 0x9be9ee, roughness: 0.16, metalness: 0.1, vertexColors: true, side: THREE.DoubleSide, emissive: 0x0f7f8c, emissiveIntensity: 0.55, envMapIntensity: 2.2 })), this.clayCloak, CAP.wave)
    const veil = this.effect('veil', new THREE.PlaneGeometry(4.5, 9.2).translate(0, 4.6, 0), portalMaterial(markTexture()), 9)
    this.marks = new THREE.InstancedBufferAttribute(new Float32Array(9), 1); veil.geometry.setAttribute('glyph', this.marks)
    this.effect('bolt', new THREE.PlaneGeometry(5, 46, 1, 1).translate(0, 23, 0), boltMaterial(), CAP.bolt)
    this.effect('eye', new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshBasicMaterial(), 60)
    this.fire = this.effect('fire', new THREE.PlaneGeometry(1.5, 2).translate(0, 0.7, 0), flameMaterial(0.8), 1)
    this.instanced('ring', A.laurelRing(), lampLit(new THREE.MeshStandardMaterial({ color: 0xffb84f, metalness: 1, roughness: 0.25, emissive: 0xff8a1e, emissiveIntensity: 0.32, side: THREE.DoubleSide, vertexColors: true, envMapIntensity: 2 })), this.clayCloak, 40)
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
    const gate = this.gates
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
      const g = gate.has(z) && this.hazards.find(v => v.z === z)
      if (g && g.kind === 'arch') { block(-9, z, 7, 19, 5); block(9, z, 7, 19, 5); block(0, z, 12, 4.4, 5, 15) }
      else if (g && g.kind === 'aqueduct') { for (const x of [-12, -4.1, 4.1, 12]) block(x, z, 2, 9, 2.2); block(0, z, 26, 2, 3, 9) }
    }
    this.blockI.count = nb; this.blockI.instanceMatrix.needsUpdate = true
  }

  reset() {
    this.phase = 'ledge'; this.phaseT = 0; this.hurt = 0; this.safe = 0; this.fade = 0; this.camReady = false
    this.pos.set(0, LEDGE + 1.2, 0.75); this.vel.set(0, 0, 0); this.bank = this.climb = 0; this.spread = 0; this.prone = 0
    this.realm = 'city'; this.depth = 0; this.visited = []; this.doorZ = 0; this.flame = 1; this.score = this.chain = this.got = this.charge = this.still = 0; this.cause = ''
    this.cast = this.shield = this.shieldWait = this.rush = this.rushWait = this.fallen = 0; this.shots = []; this.boss = null; this.hint = null
    this.hazards = []; this.laurels = []; this.path = [[30, 0, LEDGE + 1.2], [-6, 0, LEDGE + 1.2]]; this.dustP = []
    U.uWave.value = 1e4
    this.extend('city'); this.air(1); this.sound.realm('city'); this.emit()
  }
  jump() { if (this.phase === 'ledge') { this.phase = 'flight'; this.phaseT = 0; this.vel.set(0, 3.4, -7); this.emit() } }
  /** Kairos, the opportune moment: the world slows and laurels drift to the hand. */
  kairos() {
    if (this.phase !== 'flight' || this.charge < 1 || this.still > 0) return
    this.still = 3.4; this.charge = 0; this.sound.kairos(true); this.say('Kairos', true)
  }
  /** Presses one of the four power buttons. */
  power(id: Power) {
    if (this.phase !== 'flight') return
    if (id === 'kairos') { if (this.charge < 1) this.sound.denied(); else { this.learned.add(id); this.kairos() } }
    else if (id === 'aegis') {
      if (this.shieldWait > 0) return this.sound.denied()
      this.shield = 2; this.shieldWait = 9; this.sound.aegis()
    } else if (id === 'dash') {
      if (this.rushWait > 0) return this.sound.denied()
      this.rush = 0.75; this.rushWait = 6.5; this.shake = Math.max(this.shake, 0.35); this.sound.dash()
    } else {
      // Fire is thrown from your own flame, so every shot is a bet
      if (this.cast > 0 || this.flame < 0.08) return this.sound.denied()
      this.cast = 0.26; this.flame -= 0.028; this.shots.push({ p: this.torch.position.clone().setZ(this.pos.z - 1.5), t: this.target(), life: 1.1 }); this.sound.cast()
    }
    this.learned.add(id); this.emit()
  }
  /** The thing ahead that thrown fire will seek: threats first, then whatever is nearest. */
  target(): Hazard | null {
    let best: Hazard | null = null, score = 1e9
    for (const h of this.hazards) {
      const dist = this.pos.z - h.z
      if (h.gone || !BREAKS[h.kind] || dist < 3 || dist > (h.kind === 'talos' ? 90 : 75)) continue
      if (this.shots.filter(s => s.t === h).length >= h.hp) continue
      const [x, y] = this.centre(h), off = Math.hypot(x - this.pos.x, y - this.pos.y)
      const s = dist + off * 2.2 + (h.kind === 'talos' ? 25 : h.kind === 'beacon' || h.kind === 'titan' ? 30 : 0)
      if (s < score) { score = s; best = h }
    }
    return best
  }
  private centre(h: Hazard): [number, number] {
    return h.kind === 'soul' ? soulAt(h, this.time) : h.kind === 'harpy' || h.kind === 'urn' || h.kind === 'rock' ? [h.x, h.y] : h.kind === 'beacon' ? [h.x, 9] : h.kind === 'column' ? [0, 7] : [h.x, 21]
  }

  /** Fire, or a dashing body, lands on something that can break. */
  private smash(h: Hazard, power = 1) {
    const [x, y] = this.centre(h), big = h.kind === 'talos' || h.kind === 'titan' || h.kind === 'column'
    h.hp -= power; this.burst(x, y, h.z, big ? 14 : 22); this.sound.smash(big)
    if (h.hp > 0) { this.earn(25); if (h === this.boss) this.flash.set(0.12, 0.05, 0.02); this.emit(); return }
    h.gone = true; this.chain++
    if (h.kind === 'harpy') { this.flame = Math.min(1, this.flame + 0.045); this.say(`Harpy +${this.earn(150)}`) }
    else if (h.kind === 'urn') { this.flame = Math.min(1, this.flame + 0.16); this.say('Ambrosia') }
    else if (h.kind === 'beacon') { h.woke = true; this.charge = this.still > 0 ? 0 : Math.min(1, this.charge + 0.3); this.flame = Math.min(1, this.flame + 0.06); U.uWave.value = this.pos.z; this.say(`Beacon lit +${this.earn(200)}`) }
    else if (h.kind === 'talos') {
      this.fallen = 0.001; this.boss = null; this.flame = 1; this.charge = 1; this.shake = 1; this.flash.set(0.5, 0.25, 0.08); this.sound.fall(); this.earn(2000); this.chain += 10
      for (const r of this.hazards) if (r.kind === 'rock') r.gone = true
      this.say('Talos falls', true)
    } else { this.slot0 = NaN; if (h.kind === 'titan') this.gates.delete(h.z); this.say(`Broken +${this.earn(h.kind === 'titan' ? 500 : 120)}`) }
  }

  private flyShots(w: number) {
    const to = new THREE.Vector3()
    for (const s of this.shots) {
      s.life -= w
      if (s.t && !s.t.gone) {
        const [x, y] = this.centre(s.t); to.set(x, y, s.t.z).sub(s.p)
        const step = 125 * w, d = to.length()
        if (d <= step + 1.5) { s.life = 0; this.smash(s.t) } else s.p.addScaledVector(to, step / d)
      } else s.p.z -= 125 * w
      if (hash(this.time * 50 + s.p.z) > 0.3) this.dustP.push({ p: s.p.clone(), v: new THREE.Vector3((hash(s.p.z) - 0.5) * 4, 1, this.vel.z), life: 0.25, r: s.p.z })
    }
    this.shots = this.shots.filter(s => s.life > 0)
  }

  /** Talos strides backwards ahead of the figure and hurls burning rock at where it is going. */
  private duel(w: number) {
    const b = this.boss, P = this.pos
    if (!b) return
    if (P.z < b.z - 4) { this.boss = null; return }
    b.b += w
    const stop = this.doorZ + 105
    if (P.z - b.z < 62) b.z = Math.max(stop, P.z - 62)
    if (Math.floor(b.b * 1.6) !== Math.floor((b.b - w) * 1.6)) this.shake = Math.max(this.shake, 0.22)
    this.hurl -= w
    if (this.hurl > 0 || P.z - b.z > 75 || P.z - b.z < 30) return
    const angry = 1 - b.hp / this.bossHp
    this.hurl = Math.max(0.62, 1.35 - this.depth * 0.03 - angry * 0.45)
    const t = (P.z - b.z) / (26 - this.vel.z), x = b.x - 3, y = 24, aim = hash(this.time * 31) < 0.7 ? 1 : 0
    const tx = Math.max(-7.5, Math.min(7.5, P.x + this.vel.x * t * 0.6 * aim + (hash(this.time * 17) - 0.5) * 5)), ty = Math.max(2.5, Math.min(14, P.y + this.vel.y * t * 0.3 * aim))
    this.hazards.push({ kind: 'rock', z: b.z + 3, x, a: 0, b: this.time, gone: false, hit: false, near: 99, woke: false, y, vx: (tx - x) / t, vy: (ty - y) / t, hp: 1 }); this.sound.fall()
  }

  wear(id: CloakId) {
    const [a, b, c] = CLOAKS[id], t = cloakTextures(a, b, c), m = this.mats.cloak
    m.map?.dispose(); m.roughnessMap?.dispose(); m.map = t.map; m.roughnessMap = m.metalnessMap = t.orm
  }
  private say(text: string, big = false) { this.toast = { id: this.toast.id + 1, text, big }; this.emit() }
  private get mult() { return Math.min(9, 1 + Math.floor(this.chain / 5)) }
  private earn(n: number) { const p = Math.round(n * this.mult * REALMS[this.realm].worth); this.score += p; return p }

  /** Eases the colour and weather of the air towards the current realm. */
  private air(k: number) {
    const r = REALMS[this.realm], m = (a: number, b: number) => a + (b - a) * k, v = new THREE.Vector3()
    U.uFire.value.lerp(v.fromArray(r.fire), k); U.uTint.value.lerp(v.fromArray(r.tint), k); U.uFlood.value = m(U.uFlood.value, r.flood)
    this.lampAmt = m(this.lampAmt, r.lamp); this.fogAmt = m(this.fogAmt, r.fog); this.rainAmt = m(this.rainAmt, r.rain)
  }
  setStage(n: number, wipe = true) { if (n === this.stage) return; this.wipeFrom = this.stage; this.stage = n; this.wipeT = wipe ? 0 : 1 }
  private emit() {
    const d = this.pos.z - this.doorZ, h = this.hazards.find(v => v.kind === 'doors' && !v.gone)
    this.onHud({ phase: this.phase, score: Math.round(this.score), metres: Math.max(0, Math.round(-this.pos.z)), laurels: this.got, mult: this.mult, flame: this.flame, ready: { fire: this.flame < 0.08 ? 0 : 1 - Math.max(0, this.cast) / 0.26, aegis: this.shield > 0 ? this.shield / 2 : 1 - this.shieldWait / 9, dash: this.rush > 0 ? this.rush / 0.75 : 1 - this.rushWait / 6.5, kairos: this.still > 0 ? this.still / 3.4 : this.charge },
      active: { fire: false, aegis: this.shield > 0, dash: this.rush > 0, kairos: this.still > 0 }, hint: this.hint, boss: this.boss ? this.boss.hp / this.bossHp : null, realm: this.realm, visited: this.visited, doors: this.phase === 'flight' && d < 190 && d > 6 ? h?.offer ?? null : null, cause: this.cause, toast: this.toast })
  }

  private burst(x: number, y: number, z: number, n: number) {
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, r = 1.75; this.dustP.push({ p: new THREE.Vector3(x + Math.cos(a) * r, y + Math.sin(a) * r, z), v: new THREE.Vector3(Math.cos(a) * 3 + (hash(i + this.time) - 0.5) * 3, Math.sin(a) * 3 + hash(i * 3) * 2, this.vel.z * 0.75 - hash(i * 9) * 5), life: 1, r: i }) }
    if (this.dustP.length > 160) this.dustP.splice(0, this.dustP.length - 160)
  }

  update(dt: number) {
    // Kairos slows the world but not the hand that steers
    const w = dt * (1 - 0.6 * this.stillAmt)
    this.time += w; this.phaseT += dt
    const P = this.pos, V = this.vel, t = this.phaseT, R = REALMS[this.realm], z0 = P.z
    let gl = 0, st = 1
    this.fade = Math.min(1, this.fade + dt * 1.2); this.flash.multiplyScalar(Math.exp(-dt * 5))
    this.safe = Math.max(0, this.safe - dt); this.hurt = Math.max(0, this.hurt - dt * 1.8); this.shake = Math.max(0, this.shake - dt * 2.2)
    if (this.still > 0) { this.still -= dt; if (this.still <= 0) { this.still = 0; this.sound.kairos(false); this.emit() } }
    this.stillAmt += ((this.still > 0 ? 1 : 0) - this.stillAmt) * Math.min(1, dt * 7)
    U.uWave.value -= w * 150
    this.cast = Math.max(0, this.cast - dt); this.shield = Math.max(0, this.shield - dt); this.shieldWait = Math.max(0, this.shieldWait - dt); this.rush = Math.max(0, this.rush - dt); this.rushWait = Math.max(0, this.rushWait - dt)
    this.air(Math.min(1, dt * 2.4))
    let ix = Math.max(-1, Math.min(1, this.steer.x)), iy = Math.max(-1, Math.min(1, this.steer.y))
    if (this.phase === 'ledge') { this.spread += (0.02 - this.spread) * dt * 3; if (this.auto && t > 1.6) this.jump() }
    else if (this.phase === 'flight') {
      gl = 1; st = 0
      if (this.auto) { const [ax, ay] = along(this.path, P.z + V.z * 0.42); ix = Math.max(-1, Math.min(1, (ax - P.x) * 0.45)); iy = Math.max(-1, Math.min(1, (ay - P.y) * 0.45)) }
      const launch = Math.min(1, t / 2.6), pace = R.speed * Math.min(1.6, 1.06 + this.depth * 0.055)
      V.x += (ix * 12.5 - V.x) * Math.min(1, dt * 4.2)
      if (t < 0.45) V.y -= 13 * dt
      else { const first = P.z > -110, [, ay] = along(this.path, P.z - 18), dive = first ? Math.max(-19, (ay - P.y) * 1.15) : iy * 11.5 - 0.3; V.y += (dive + (first ? iy * 4 : 0) - V.y) * Math.min(1, dt * 3.2) }
      const sp = (7 + launch * 20.5) * pace - V.y * 0.42
      V.z += (-sp - (this.rush > 0 ? 34 : 0) - V.z) * Math.min(1, dt * (this.rush > 0 ? 9 : 2.6))
      P.x += V.x * dt; P.y += V.y * dt; P.z += V.z * w
      // The sky closes in above the crossroads so that a door must be chosen
      const near = P.z - this.doorZ, top = near < 75 ? 5.6 + Math.max(0, near - 14) * 0.3 : 16.5
      const side = near < 14 ? 6.6 : 8
      if (P.x < -side) { P.x = -side; V.x = Math.max(0, V.x) } else if (P.x > side) { P.x = side; V.x = Math.min(0, V.x) }
      if (P.y < 2) { P.y = 2; V.y = Math.max(0, V.y) } else if (P.y > top && P.z < -110) { P.y = Math.max(top, P.y - dt * 16); V.y = Math.min(0, V.y) }
      this.spread += (1 - this.spread) * Math.min(1, dt * 3.2)
      this.score += (z0 - P.z) * R.worth
      this.gather(); this.meet(z0, w); this.duel(w); this.flyShots(w); this.teach()
      this.flame = Math.max(0, this.flame - w * Math.min(0.1, 0.03 + this.depth * 0.007) * R.drain * launch)
      if (this.flame <= 0 && this.phase === 'flight') { this.cause ||= 'The fire burned out'; this.phase = 'lost'; this.phaseT = 0; this.still = 0; this.sound.dies(); this.emit() }
      if (Math.floor(this.time * 8) !== Math.floor((this.time - w) * 8)) this.emit()
    } else { gl = 1; st = 0; V.multiplyScalar(1 - dt * 1.5); V.y -= dt * 3; P.addScaledVector(V, dt); P.y = Math.max(1.4, P.y); this.fade = Math.max(0.35, 1 - t * 0.6); this.move(w) }
    this.sound.tick(-V.z, this.mult, this.phase === 'flight', this.still > 0)

    this.bank += (Math.max(-1, Math.min(1, V.x / 11)) * gl - this.bank) * Math.min(1, dt * 4.5)
    this.climb += (Math.max(-0.95, Math.min(0.5, V.y / 24)) * gl - this.climb) * Math.min(1, dt * 4)
    this.prone += (gl - this.prone) * Math.min(1, dt * 3.6)
    const O = this.figure.root
    O.rotation.order = 'ZXY'; O.rotation.set(-1.12 * this.prone + this.climb * 0.95, 0, -this.bank * 0.78)
    this.figure.update(dt, { stand: st, glide: gl, crouch: 0 }, this.time, 0, this.bank, this.climb)
    O.position.set(0, -1.2, 0).applyQuaternion(O.quaternion).add(P)
    this.cloak.step(dt, this.figure, P, V, this.spread, this.time)
    this.carry(w)
    this.rainOff.x += 0.6 * w; this.rainOff.y -= 17 * w
    this.stream(); this.place(); this.updateRings(w); this.updateCamera(dt, P.z - z0)
    if (this.wipeT < 1) this.wipeT = Math.min(1, this.wipeT + dt / 0.75)
  }

  /** The stolen fire: a flame in the right hand that lights the city around it. */
  private carry(w: number) {
    const O = this.figure.root, f = this.flame, hand = new THREE.Vector3()
    O.updateMatrixWorld(true); hand.setFromMatrixPosition(this.figure.bone('handR').matrixWorld)
    const s = f <= 0 ? 0.001 : 0.3 + 0.55 * f
    this.fire.count = 1; this.fire.setMatrixAt(0, new THREE.Matrix4().makeScale(s, s, s).setPosition(hand)); this.fire.instanceMatrix.needsUpdate = true
    this.torch.color.setRGB(...U.uFire.value.toArray() as [number, number, number]); this.torch.position.set(hand.x * 0.6 + this.pos.x * 0.4, hand.y + 1.6, hand.z - 3)
    if (this.fallen > 0) this.fallen += w * 0.9
    this.aegis.visible = this.shield > 0 || this.rush > 0
    if (this.aegis.visible) { this.aegis.position.copy(this.pos).y -= 0.1; this.aegis.scale.set(1.5, 1.25, this.rush > 0 ? 2.6 : 1.5); (this.aegis.material as THREE.ShaderMaterial).uniforms.uAmt.value = this.rush > 0 ? 0.28 : Math.min(1, this.shield * 3) }
    this.embers += w * f * 16 * this.prone
    while (this.embers > 1) { this.embers--; const k = this.time * 97 + this.embers * 13; this.dustP.push({ p: hand.clone(), v: new THREE.Vector3((hash(k) - 0.5) * 3, hash(k + 1) * 3, this.vel.z * 0.55), life: 0.32 * hash(k + 2) + 0.12, r: k }) }
  }

  private gather() {
    const P = this.pos, reach = this.still > 0 ? 7 : 2.4
    for (const g of this.laurels) {
      if (g.hit || g.missed || P.z > g.z) continue
      if (Math.hypot(P.x - g.x, P.y - g.y) < reach) {
        const before = this.mult
        g.hit = true; this.got++; this.chain++; this.flame = Math.min(1, this.flame + 0.042)
        if (this.still <= 0) this.charge = Math.min(1, this.charge + (this.realm === 'kronos' ? 0.16 : 0.085))
        this.earn(50); this.burst(g.x, g.y, g.z, 26); this.sound.laurel(this.chain); U.uWave.value = P.z
        if (this.mult > before) this.say(`\u00d7${this.mult}`, this.mult === 9); else this.emit()
      } else { g.missed = true; this.chain = Math.max(0, this.chain - 5); this.emit() }
    }
  }

  /** Moves the hazards and settles what the figure hit, grazed or chose this frame. */
  private meet(z0: number, w: number) {
    const P = this.pos
    this.move(w)
    for (const h of this.hazards) {
      if (h.gone) continue
      const d = DEPTH[h.kind]
      if (P.z <= h.z + d && z0 >= h.z - d) {
        const g = gap(h, P.x, P.y, this.time, 0)
        h.near = Math.min(h.near, g)
        if (g < 0.5 && !h.hit) {
          if (h.kind === 'urn' || (this.rush > 0 && BREAKS[h.kind] && h.kind !== 'talos' && h.kind !== 'titan')) { this.smash(h, 9); continue }
          if (this.shield > 0 && h.kind !== 'doors') { h.hit = true; this.charge = this.still > 0 ? 0 : Math.min(1, this.charge + 0.2); this.chain += 2; this.shake = 0.5; this.flash.set(0.16, 0.11, 0.04); this.sound.smash(true); this.say(`Parried +${this.earn(200)}`) }
          else if (this.safe <= 0) this.strike(h)
        }
      }
      if (P.z >= h.z - d || this.phase !== 'flight') continue
      h.gone = true
      if (h.kind === 'doors') { this.enter(h); break }
      if (h.kind !== 'urn' && h.kind !== 'beacon' && !h.hit && h.near < 1.5 && this.safe <= 0) {
        this.chain += 2; this.charge = this.still > 0 ? 0 : Math.min(1, this.charge + 0.12)
        this.sound.hubris(); this.say(`Hubris +${this.earn(100)}`)
      }
    }
  }
  private move(w: number) {
    const P = this.pos
    for (const h of this.hazards) {
      const dist = P.z - h.z
      if (h.gone || dist > 150) continue
      if (h.kind === 'wave') h.z += 9 * w
      if (h.kind === 'harpy' && dist < 120 && dist > 0) {
        // Harpies stoop on the figure and only commit to a line at the last moment
        h.z += 13 * w
        if (dist > 11) { const k = Math.min(1, w * 2.2), turn = 5.5 + this.depth * 0.25; h.vx += (Math.max(-turn, Math.min(turn, (P.x - h.x) * 1.6)) - h.vx) * k; h.vy += (Math.max(-turn, Math.min(turn, (P.y - h.y) * 1.6)) - h.vy) * k }
        h.x += h.vx * w; h.y += h.vy * w
      }
      if (h.kind === 'rock') { h.z += 26 * w; h.x += h.vx * w; h.y += h.vy * w }
      const wake = h.kind === 'bolt' ? 46 : h.kind === 'column' ? 31 : -1
      if (!h.woke && dist < wake) {
        h.woke = true
        if (h.kind === 'bolt') { this.sound.thunder(); this.flash.set(0.05, 0.07, 0.13) } else { this.sound.fall(); this.shake = Math.max(this.shake, 0.6); this.burst(h.x * -7, 2, h.z, 20) }
      }
    }
  }
  /** Lights up the right button the first time it would save the player. */
  private teach() {
    const soon = (k: Kind[], d: number) => this.hazards.some(h => !h.gone && !h.hit && k.includes(h.kind) && this.pos.z - h.z < d && this.pos.z - h.z > 2)
    const was = this.hint
    this.hint = !this.learned.has('fire') && soon(['harpy', 'urn', 'talos'], 75) ? 'fire' : !this.learned.has('aegis') && soon(['bolt', 'rock', 'wave', 'soul', 'column'], 40) ? 'aegis' : !this.learned.has('dash') && soon(['harpy', 'soul', 'column'], 34) ? 'dash' : !this.learned.has('kairos') && this.charge >= 1 ? 'kairos' : null
    if (this.hint !== was) this.emit()
  }
  private strike(h: Hazard) {
    h.hit = true; this.flame = Math.max(0, this.flame - Math.min(0.5, 0.3 + this.depth * 0.03)); this.chain = 0; this.hurt = 1; this.safe = 1.1; this.shake = 1; this.vel.z *= 0.35
    this.cause = this.flame <= 0 ? CAUSES[h.kind] : ''
    this.sound.hit(); this.emit()
  }
  private enter(h: Hazard) {
    let i = 0
    DOORS.forEach((x, k) => { if (Math.abs(this.pos.x - x) < Math.abs(this.pos.x - DOORS[i])) i = k })
    const god = h.offer![i]
    const from = this.realm
    if (from !== 'city' && !this.visited.includes(from)) this.visited = [...this.visited, from]
    this.realm = god; this.depth++
    this.flash.fromArray(REALMS[god].fire).multiplyScalar(0.8); this.shake = 0.5; this.flame = Math.min(1, this.flame + 0.2)
    U.uWave.value = this.pos.z; this.score += 250 * this.depth
    this.sound.realm(god); this.extend(god)
    if (isBoss(this.depth)) { this.boss = this.hazards.find(v => v.kind === 'talos' && !v.gone) ?? null; this.bossHp = this.boss?.hp ?? 1; this.hurl = 1.5; this.fallen = 0 }
    this.say(this.boss ? 'Talos' : REALMS[god].name, true)
  }

  /** Writes every hazard near the figure into its instanced mesh. */
  private place() {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), e = new THREE.Euler(), col = new THREE.Color(), I = this.inst, quarter = Math.PI / 2
    const names = ['archS', 'archG', 'aqueductS', 'aqueductG', 'doorsS', 'doorsG', 'columnS', 'columnG', 'colossus', 'wave', 'soul', 'bolt', 'veil', 'eye', 'harpy', 'wingR', 'wingL', 'urn', 'beaconS', 'beaconG', 'rock', 'shot', 'heart']
    for (const n of names) I[n].count = 0
    const put = (n: string, x: number, y: number, z: number, rx: number, ry: number, rz: number, s = 1, sy = s) => { const m = I[n]; if (m.count >= m.instanceMatrix.count) return -1; m.setMatrixAt(m.count, M.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), sc.set(s, sy, s))); return m.count++ }
    const eyes = (h: Hazard, y: number) => { for (const s of [-1, 1]) put('eye', h.x + (s * 0.033 + 0.037) * 17, 1.735 * 17 + y, h.z + (0.1 - s * 0.013) * 17, 0, 0, 0, 17) }
    for (const s of this.shots) put('shot', s.p.x, s.p.y, s.p.z, 0, 0, 0, 1.1)
    for (const h of this.hazards) {
      const dist = this.pos.z - h.z
      if (dist < -30 || dist > 330) continue
      if (h.kind === 'talos') {
        // Alive he strides; beaten he topples away from the figure
        const f = h.gone ? Math.min(1, this.fallen) ** 2 * 1.5 : 0, y = h.gone ? -0.5 : Math.abs(Math.sin(h.b * 5)) * 0.7 - 0.5
        if (h.gone && this.fallen <= 0) continue
        put('colossus', h.x, y, h.z, 0, Math.PI, 0, 17); if (f) { I.colossus.setMatrixAt(I.colossus.count - 1, M.compose(p.set(h.x, y, h.z), q.setFromEuler(e.set(-f, Math.PI, 0, 'XYZ')), sc.setScalar(17))) }
        else { eyes(h, y); put('heart', h.x + 0.6, 22.4 + y, h.z + 2, 0, 0, 0, 1 + Math.sin(this.time * 9) * 0.14) }
        continue
      }
      if (h.kind === 'beacon') { put('beaconS', h.x, 0, h.z, 0, 0, 0, 1.9); put('beaconG', h.x, 0, h.z, 0, 0, 0, 1.9); if (h.woke) put('shot', h.x, 9.4, h.z, 0, 0, 0, 3.2); continue }
      if (h.gone && BREAKS[h.kind] && h.hp <= 0) continue
      if (h.kind === 'harpy') {
        if (dist > 190) continue
        const roll = -h.vx * 0.07, flap = Math.sin(this.time * 9 + h.b) * 0.65 + 0.15
        put('harpy', h.x, h.y, h.z, h.vy * 0.04, 0, roll, 1.35); put('wingR', h.x, h.y + 0.1, h.z, 0, 0, roll + flap, 1.35); put('wingL', h.x, h.y + 0.1, h.z, 0, 0, roll - flap, 1.35)
        for (const s of [-1, 1]) put('eye', h.x + s * 0.19, h.y + 0.18, h.z + 1.5, 0, 0, 0, 3.2)
        continue
      }
      if (h.kind === 'urn') { put('urn', h.x, h.y + Math.sin(this.time * 2 + h.b) * 0.25, h.z, 0, this.time * 1.3, 0.12, 1.15); continue }
      if (h.kind === 'rock') { put('rock', h.x, h.y, h.z, this.time * 5, this.time * 3, 0); put('shot', h.x, h.y, h.z - 0.6, 0, 0, 0, 1.7); continue }
      if (h.kind === 'arch' || h.kind === 'aqueduct') { put(h.kind + 'S', 0, 0, h.z, 0, quarter, 0); put(h.kind + 'G', 0, 0, h.z, 0, quarter, 0) }
      else if (h.kind === 'doors') {
        put('doorsS', 0, 0, h.z, 0, quarter, 0); put('doorsG', 0, 0, h.z, 0, quarter, 0)
        DOORS.forEach((x, i) => {
          put('colossus', x, 11.6, h.z, 0, Math.PI, 0, 6)
          const c = put('veil', x, 0, h.z, 0, 0, 0)
          if (c >= 0) { const god = h.offer![i]; I.veil.setColorAt(c, col.setRGB(...REALMS[god].fire)); this.marks.setX(c, GODS.indexOf(god)) }
        })
      }
      else if (h.kind === 'column') { const a = tip(h, dist); put('columnS', h.x * 11, 0, h.z, 0, 0, h.x * a); put('columnG', h.x * 11, 0, h.z, 0, 0, h.x * a) }
      else if (h.kind === 'titan') { put('colossus', h.x, -0.5, h.z, 0, Math.PI, 0, 17); eyes(h, -0.5) }
      else if (h.kind === 'wave') put('wave', 0, 0, h.z, 0, 0, 0, 1, h.a)
      else if (h.kind === 'soul') { const [x, y] = soulAt(h, this.time); if (dist < 200) put('soul', x, y - 2.3, h.z, 0, Math.PI + Math.sin(this.time + h.b) * 0.5, 0, 2.5) }
      else if (dist < 200 && dist > -6) { const c = put('bolt', h.x, 0, h.z, 0, 0, 0); if (c >= 0) I.bolt.setColorAt(c, col.setRGB(h.woke ? 1 : 0, 0, 0)) }
    }
    for (const n of names) I[n].instanceMatrix.needsUpdate = true
    for (const n of ['veil', 'bolt']) if (I[n].instanceColor) I[n].instanceColor!.needsUpdate = true
    this.marks.needsUpdate = true
  }

  private updateRings(dt: number) {
    const m = this.inst.ring, M = new THREE.Matrix4(), q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), s = new THREE.Vector3(), p = new THREE.Vector3()
    m.count = 0
    for (const g of this.laurels) {
      if (g.hit) g.pop += dt * 3
      if (g.z > this.pos.z + 12 || g.z < this.pos.z - 300 || g.pop >= 1 || m.count >= 40) continue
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

  private updateCamera(dt: number, dz: number) {
    const P = this.pos, tall = this.w / this.h < 0.8, g = this.prone, c = new THREE.Vector3(), l = new THREE.Vector3(), t = this.phaseT
    if (this.phase === 'ledge') { c.set(P.x + 0.5, P.y + 1.15, P.z + (tall ? 5 : 4.2)); l.set(P.x, P.y - 0.4, P.z - 12) }
    else {
      c.set(P.x * 0.96, P.y + 2.5 + this.climb * -1, P.z + (tall ? 4.5 : 4.9)); l.set(P.x * 0.9 + this.vel.x * 0.1, P.y - 2.6 + this.vel.y * 0.3, P.z - 16)
      if (t < 1.5 && this.phase === 'flight') { const k = 1 - t / 1.5; c.y += k * 0.6; l.y -= k * 5 }
    }
    if (!this.camReady) { this.camPos.copy(c); this.look.copy(l); this.camReady = true }
    // The camera rides with the figure along the avenue and eases on the other axes
    const e = 1 - Math.exp(-dt * 6), ez = 1 - Math.exp(-dt * 14)
    this.camPos.z += dz; this.look.z += dz
    this.camPos.x += (c.x - this.camPos.x) * e; this.camPos.y += (c.y - this.camPos.y) * e; this.camPos.z += (c.z - this.camPos.z) * ez
    this.look.x += (l.x - this.look.x) * e; this.look.y += (l.y - this.look.y) * e; this.look.z += (l.z - this.look.z) * ez
    const sh = this.shake * 0.16 + g * 0.012, T = this.time * 31
    this.cam.position.set(this.camPos.x + Math.sin(T) * sh, Math.max(0.35, this.camPos.y + Math.cos(T * 1.3) * sh), this.camPos.z)
    this.cam.up.set(-this.bank * 0.13, 1, 0).normalize(); this.cam.lookAt(this.look)
    const f = (tall ? 70 : 58) + g * Math.min(14, Math.max(0, -this.vel.z - 18) * 0.42) + this.stillAmt * 7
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
    U.uLamp.value = s >= 5 ? 72 * this.lampAmt * (0.4 + 0.6 * this.flame) : 0; this.torch.intensity = s >= 5 ? 45 * this.flame : 0; this.fire.visible = s >= 5; U.uGlow.value = s >= 5 ? 0.45 + 0.55 * this.lampAmt * this.flame : 0; U.uWet.value = s >= 7 ? 1 : s >= 4 ? 0.3 : 0; U.uRain.value = s >= 7 ? Math.min(1, this.rainAmt) : 0; this.rainM.uniforms.uAmt.value = this.rainAmt; { const c = U.uFire.value; this.signM.color.setRGB(c.x * 5.2, c.y * 4.6, c.z * 3.8); (this.inst.eye.material as THREE.MeshBasicMaterial).color.setRGB(c.x * 9, c.y * 9, c.z * 9); (this.dust.material as THREE.MeshBasicMaterial).color.setRGB(c.x * 3.6, c.y * 3.6, c.z * 3.2) } U.uReflect.value = s >= 8 ? 1 : 0
    this.sky.uniforms.uNight.value = night ? 1 : 0
    this.scene.environmentIntensity = night ? (s === 4 ? 1.6 : 1.15) : 0
    this.hemi.color.set(night ? 0x4d6796 : 0xb9c8e6); this.hemi.groundColor.set(night ? 0x15110e : 0x3c4558); this.hemi.intensity = night ? 0.5 : 1.7
    this.moon.color.set(night ? 0x9fbcf0 : 0xffffff); this.moon.intensity = night ? 2.1 : 2.1
    this.mats.far.emissiveIntensity = s >= 5 ? 0.2 : 0
    const f = this.post.fog.uniforms; f.uClayAmt.value = night ? 0 : 1; f.uVol.value = s >= 6 ? 1 : 0; f.uBase.value = this.fogAmt
  }

  private draw(s: number, slot: number | null) {
    this.look9(s)
    const r = this.r, c = this.cam, P = this.pos
    this.road.position.z = this.roadBlock.position.z = -Math.floor(-P.z / PITCH) * PITCH - 220
    this.moon.position.set(P.x - 34, P.y + 48, P.z - 104); this.moon.target.position.set(P.x, Math.min(P.y, 8), P.z - 20)
    const az = P.z - 420
    for (const o of [this.acro, this.acroB, this.beams]) o.position.z = az
    this.rainM.uniforms.uVel.value.copy(this.vel); this.rainM.uniforms.uOff.value.copy(this.rainOff)
    U.uTime.value = this.time
    this.beam.uniforms.uAmt.value = 0.8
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
    this.post.finish(c, { bloom: s >= 5 ? 0.42 : s === 4 ? 0.1 : 0, speed: this.prone * Math.min(1.5, Math.max(0, -this.vel.z - 16) / 16) * (1 - this.stillAmt) + (this.rush > 0 ? 1.2 : 0), still: this.stillAmt, flash: this.flash, hurt: this.hurt, fade: this.fade, night: s >= 4 ? 1 : 0 }, slot)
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
      if (!this.paused) this.update(dt)
      this.render()
    }
    this.raf = requestAnimationFrame(loop)
  }
  stop() { cancelAnimationFrame(this.raf) }
  dispose() {
    this.disposed = true; this.stop(); this.sound.dispose(); this.post.dispose(); this.mirror.dispose()
    this.scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); if (m.material) for (const k of [m.material].flat()) k.dispose() })
    this.r.dispose()
  }
}
