import * as THREE from 'three'
import { bannerTexture, cloakTextures, hash, letterTexture, markTexture, roadTextures, signTexture, stoneTextures } from './textures'
import * as A from './architecture'
import { bodyGeometry, Cloak, Figure, statueGeometry } from './figure'
import { along, BREAKS, DEPTH, DOORS, gap, GODS, isBoss, PITCH, plan, REALMS, rng, soulAt, tip, type God, type Hazard, type Kind, type Laurel, type Point, type RealmId } from './realms'
import { BOON_IDS, BOONS, BOSSES, FORMS, isFoe, UNFORGED, type BoonId, type BossId, type Forge } from './rise'
import { NONE, open, progress, RELICS, WORD, type LabourId, type Quest, type RelicId, type Tally } from './quest'
import { aegisMaterial, beamMaterial, boltMaterial, flameMaterial, gazeMaterial, lampLit, portalMaterial, Post, rainMaterial, skyMaterial, soulMaterial, U, windowMaterial } from './shaders'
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
  /** The battle under way, with the strength its boss has left, 0 to 1. */
  boss: { id: BossId; name: string; tip: string; hp: number } | null
  /** Three gifts to choose between. The world waits while they are on offer. */
  offer: { id: BoonId; level: number }[] | null
  boons: Partial<Record<BoonId, number>>
  /** Progress to the next gift, 0 to 1. */
  favour: number
  /** Index into FORMS, and bosses beaten in this run. */
  form: number; slain: BossId[]
  realm: RealmId
  /** Realms flown through from door to door in this run. */
  visited: God[]
  /** The three gods ahead, once their doors are close enough to read. */
  doors: God[] | null
  cause: string
  toast: { id: number; text: string; big: boolean }
  /** A quieter line, for labours, letters and records. */
  notice: { id: number; text: string }
  /** What this flight has done towards the labours. */
  tally: Tally
  /** Letters of ANTARA found today, relics found in this flight, and laurels won from jars. */
  letters: number; found: RelicId[]; bonus: number
  /** Metres ahead of the ghost, or behind it if negative. */
  lead: number | null
}

export const CLOAKS = {
  ivory: ['#e9e0cf', '#c4933f', '#6e4a14'], storm: ['#16274a', '#cfd8e6', '#cfd8e6'], tide: ['#0f5257', '#d9c48a', '#d9c48a'], emerald: ['#0d4a30', '#d3a552', '#d3a552'],
  dawn: ['#d9a08e', '#a5702a', '#6b3a22'], ember: ['#5c1014', '#d79a4a', '#d79a4a'], lion: ['#a8743a', '#3a1f0c', '#2a1508'], night: ['#0c0d16', '#e4c27a', '#e4c27a'], olympian: ['#c8973d', '#4a2c08', '#2d1a04'],
} as const
export type CloakId = keyof typeof CLOAKS

const CAUSES: Record<Kind, string> = {
  arch: 'You met the arch at full speed', aqueduct: 'The aqueduct did not move', doors: 'You hesitated at the crossroads', bolt: 'Zeus does not miss twice',
  wave: 'Poseidon pulled you under', soul: 'The shades of Hades kept your fire', column: 'A temple of Kronos fell on you', titan: 'You flew into a titan',
  harpy: 'The harpies tore the fire from your hand', urn: '', beacon: '', rock: 'You were struck down', talos: '', hydra: '', gorgon: '', king: '',
}

const FRONT = 13.6, SLOTS = 17, LEDGE = 32
const CAP: Record<Kind, number> = { arch: 10, aqueduct: 10, doors: 3, bolt: 40, wave: 6, soul: 40, column: 14, titan: 3, harpy: 24, urn: 12, beacon: 12, rock: 24, talos: 1, hydra: 6, gorgon: 1, king: 1 }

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
  private shots: { p: THREE.Vector3; t: Hazard | null; life: number; dmg: number }[] = []; private fallen = 0
  /** What the player has bought between runs. */
  forge: Forge = { ...UNFORGED }
  /** Set by the page before each flight: labours under way, relics owned, letters already found today, a score to pass, and a past flight to race. */
  quests: Quest[] = []; relics: RelicId[] = []; letters = 0; goal: { score: number; text: string } | null = null; ghost: number[] = []
  /** This flight, as x, y and z in tenths of a metre, twice a second. */
  trail: number[] = []
  onBuzz: (pattern: number | number[]) => void = () => {}
  private prizes: { jar: boolean; z: number; x: number; y: number; done: boolean }[] = []
  private tally: Tally = { ...NONE }; private told = new Set<LabourId>(); private found: RelicId[] = []; private bonus = 0; private notice = { id: 0, text: '' }; private freeze = 0
  private battle: { def: (typeof BOSSES)[number]; foes: Hazard[]; max: number; wait: number; rage: boolean; n: number; road: number; round: number } | null = null
  private gazes: { x: number; y: number; flat: boolean; t: number; hit: boolean }[] = []
  private boons: Partial<Record<BoonId, number>> = {}; private offer: Hud['offer'] = null; private xp = 0; private level = 0; private gifts = 0; private giftWait = 0
  private form = 0; private slain: BossId[] = []; private ascend = 0; private arrow = 0; private risen = false
  private plumes = new THREE.Group(); private halo!: THREE.Mesh; private plumeM!: THREE.MeshStandardMaterial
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
    this.instanced('gorgon', statue, lampLit(new THREE.MeshStandardMaterial({ color: 0x6f9a80, metalness: 0.25, roughness: 0.5, vertexColors: true, emissive: 0x06160c, envMapIntensity: 1.5 })), this.clay, 1)
    this.instanced('king', statue, lampLit(new THREE.MeshStandardMaterial({ color: 0x2b2430, metalness: 0.9, roughness: 0.3, vertexColors: true, emissive: 0x2a0503, envMapIntensity: 2.4 })), this.clay, 1)
    this.effect('soul', statue, soulMaterial(), CAP.soul)
    const pale = soulMaterial(); pale.uniforms.uFire = { value: new THREE.Vector3(0.95, 0.85, 0.62) }; this.effect('ghost', statue, pale, 1)
    const body = bodyGeometry(lowTex ? 0.022 : 0.0165); await rest(0.92)
    this.figure = new Figure(body, this.mats.body, this.mats.fgold, this.blockDark)
    this.swaps.push({ m: this.figure.skin, full: this.mats.body, clay: this.clayDark })
    this.cloak = new Cloak(this.mats.cloak, lowTex ? 24 : 30)
    this.swaps.push({ m: this.cloak.mesh, full: this.mats.cloak, clay: this.clayCloak })
    this.buildAir()
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), this.sky); sky.frustumCulled = false; sky.renderOrder = 10
    this.scene.add(sky, this.hemi, this.moon, this.moon.target, this.detail, this.blocks, this.acro, this.acroB, this.emissive, this.beams, this.figure.root, this.cloak.mesh, this.torch, this.aegis, this.plumes); this.aegis.renderOrder = 18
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
    if (name === 'bolt' || name === 'veil' || name === 'gaze') o.setColorAt(0, new THREE.Color(0, 0, 0))
    this.inst[name] = o; this.scene.add(o); return o
  }

  /** Appends the next leg of the city and forgets what is far behind. */
  private extend(realm: RealmId, part: 'leg' | 'arena' | 'gate' = 'leg', k = 0) {
    const z = this.doorZ, leg = plan(this.seed, z, realm, this.depth, part, k), back = this.pos.z + 60
    this.hazards = [...this.hazards.filter(h => h.z < back), ...leg.hazards]
    this.laurels = [...this.laurels.filter(l => l.z < back), ...leg.laurels]
    this.path = [...this.path.filter(p => p[0] < back + 60), ...leg.path]
    const r = rng(`${this.seed}/${this.depth}/${realm}/prize`), P = this.pos.z + 20, prize = (jar: boolean, at: number) => { const [x, y] = along(leg.path, at); this.prizes.push({ jar, z: at, x, y, done: false }) }
    this.prizes = this.prizes.filter(o => o.z < P && !o.done)
    if (part === 'leg' && this.letters < WORD.length) prize(false, z - PITCH * (this.depth ? 5 + r() * 8 : 10.4))
    // Every fallen boss leaves a jar, and now and then one waits along the way
    if (part === 'gate' || (part === 'leg' && this.depth > 0 && r() < 0.3)) prize(true, z - PITCH * (part === 'gate' ? 4 : 3 + r() * 11))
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
    this.instanced('jar', A.urn().gold, lampLit(new THREE.MeshStandardMaterial({ color: 0x8e2f52, metalness: 0.75, roughness: 0.28, vertexColors: true, side: THREE.DoubleSide, emissive: 0xff2a6a, emissiveIntensity: 0.07, envMapIntensity: 2 })), this.clay, 4)
    for (const c of new Set(WORD)) this.effect('letter' + c, new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ map: letterTexture(c), color: new THREE.Color(3.4, 2.5, 1.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), 2)
    const urn = A.urn(), lamp2 = A.lampPost()
    this.instanced('urn', urn.gold, this.mats.gold, this.clay, CAP.urn)
    this.instanced('beaconS', lamp2.stone, this.mats.stone, this.clay, CAP.beacon); this.instanced('beaconG', lamp2.gold, this.mats.gold, this.clay, CAP.beacon)
    const plume = lampLit(new THREE.MeshStandardMaterial({ color: 0x4a3830, metalness: 0.5, roughness: 0.45, vertexColors: true, side: THREE.DoubleSide, emissive: 0x3a0d06, envMapIntensity: 1.4 }))
    this.instanced('harpy', A.harpyBody(), plume, this.clay, CAP.harpy); this.instanced('wingR', A.harpyWing(1), plume, this.clay, CAP.harpy); this.instanced('wingL', A.harpyWing(-1), plume, this.clay, CAP.harpy)
    this.instanced('rock', new THREE.IcosahedronGeometry(1.15, 1), new THREE.MeshStandardMaterial({ color: 0x3a241c, roughness: 0.9, emissive: 0xff3a08, emissiveIntensity: 0.16, flatShading: true }), this.clay, CAP.rock)
    this.effect('heart', new THREE.SphereGeometry(0.75, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1.1, 0.15) }), 2)
    this.effect('gaze', new THREE.BoxGeometry(1, 1, 1, 1, 1, 24), gazeMaterial(), 4)
    this.effect('venom', new THREE.IcosahedronGeometry(1.1, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.6, 0.35) }), 24)
    const scales = lampLit(new THREE.MeshStandardMaterial({ color: 0x4f8a4c, metalness: 0.2, roughness: 0.5, vertexColors: true, side: THREE.DoubleSide, emissive: 0x08200c, envMapIntensity: 1.5 }))
    this.instanced('serpent', A.serpent(), scales, this.clay, 20); this.instanced('coil', A.coil(), scales, this.clay, 170)
    this.instanced('crown', A.laurelRing(), this.mats.gold, this.clay, 1)
    this.plumeM = new THREE.MeshStandardMaterial({ color: 0xe8a94a, metalness: 0.9, roughness: 0.3, vertexColors: true, side: THREE.DoubleSide, emissive: 0xff9a2e, emissiveIntensity: 0.5, envMapIntensity: 2 })
    for (const s of [1, -1] as const) this.plumes.add(new THREE.Mesh(A.harpyWing(s).rotateX(0.72), this.plumeM))
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.016, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.2, 1) })); this.plumes.add(this.halo)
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
    this.cast = this.shield = this.shieldWait = this.rush = this.rushWait = this.fallen = 0; this.shots = []; this.hint = null
    this.battle = null; this.gazes = []; this.boons = {}; this.offer = null; this.xp = this.level = this.gifts = this.giftWait = this.form = this.ascend = this.arrow = 0; this.slain = []; this.risen = false
    this.prizes = []; this.tally = { ...NONE }; this.told.clear(); this.found = []; this.bonus = this.freeze = 0; this.trail = []; this.passed = false; this.notice = { id: this.notice.id, text: '' }
    this.hazards = []; this.laurels = []; this.path = [[30, 0, LEDGE + 1.2], [-6, 0, LEDGE + 1.2]]; this.dustP = []
    U.uWave.value = 1e4
    this.extend('city'); this.air(1); this.sound.realm('city'); this.emit()
  }
  jump() { if (this.phase === 'ledge') { this.phase = 'flight'; this.phaseT = 0; this.vel.set(0, 3.4, -7); this.emit() } }
  /** Kairos, the opportune moment: the world slows and laurels drift to the hand. */
  kairos() {
    if (this.phase !== 'flight' || this.charge < 1 || this.still > 0) return
    this.still = this.stillFor; this.charge = 0; this.sound.kairos(true); this.say('Kairos', true)
  }
  /** Presses one of the four power buttons. */
  power(id: Power) {
    if (this.phase !== 'flight' || this.offer) return
    const free = this.still > 0 && this.has('kairos') >= 3
    if (id === 'kairos') { if (this.charge < 1) this.sound.denied(); else { this.learned.add(id); this.kairos() } }
    else if (id === 'aegis') {
      if (this.shieldWait > 0 && !(free && this.shield <= 0)) return this.sound.denied()
      this.shield = this.shieldFor; this.shieldWait = this.shieldRest; this.sound.aegis()
      if (this.has('aegis') >= 3) {
        U.uWave.value = this.pos.z; this.shake = 0.6
        for (const h of [...this.hazards]) if (!h.gone && BREAKS[h.kind] && h.kind !== 'beacon' && this.pos.z - h.z > -2 && this.pos.z - h.z < (isFoe(h.kind) ? 90 : 48)) this.smash(h, isFoe(h.kind) ? 2 : 9)
      }
    } else if (id === 'dash') {
      if (this.rushWait > 0 && !(free && this.rush <= 0)) return this.sound.denied()
      this.rush = this.rushFor; this.rushWait = this.rushRest; this.shake = Math.max(this.shake, 0.35); this.sound.dash()
    } else {
      // Fire is thrown from your own flame, so every shot is a bet
      if (this.cast > 0 || this.flame < 0.08) return this.sound.denied()
      this.cast = 0.26; if (!free) this.flame -= 0.028
      for (let i = 0, n = 1 + Math.min(2, this.has('fire')); i < n; i++) this.shoot(i - (n - 1) / 2)
      this.sound.cast()
    }
    this.learned.add(id); this.emit()
  }
  private has(id: BoonId) { return this.boons[id] ?? 0 }
  /** Each form recharges a little faster than the last. */
  private get swift() { return 1 - this.form * 0.07 }
  private get stillFor() { return this.has('kairos') >= 3 ? 7 : this.has('kairos') ? 5 : 3.4 }
  private get shieldFor() { return this.has('aegis') ? 3 : 2 }
  private get shieldRest() { return (this.has('aegis') >= 2 ? 6 : 9) * this.swift }
  private get rushFor() { return this.has('dash') >= 2 ? 1.5 : 0.75 }
  private get rushRest() { return (this.has('dash') ? 4.5 : 6.5) * this.swift }
  private get damage() { return (1 + this.forge.might * 0.15) * (1 + this.form * 0.15) * (this.has('fire') >= 3 ? 2 : 1) }
  private shoot(spread = 0) { const p = this.torch.position.clone().setZ(this.pos.z - 1.5); p.x += spread * 1.6; this.shots.push({ p, t: this.target(), life: 1.1, dmg: this.damage }) }
  private feed(n: number) { this.flame = Math.min(1, this.flame + n) }
  private stir(n: number) { if (this.still <= 0) this.charge = Math.min(1, this.charge + n * (this.has('kairos') >= 2 ? 1.6 : 1)) }

  /** Favour fills with every laurel and kill, and each time it is full the gods offer a gift. */
  private please(n: number) {
    this.xp += n
    if (this.xp >= this.need) { this.xp -= this.need; this.level++; this.gifts++ }
  }
  private get need() { return (13 + this.level * 6) * (1 - this.forge.favour * 0.07) }
  private present() {
    const open = BOON_IDS.filter(id => this.has(id) < BOONS[id].levels.length && !(id === 'feather' && this.risen)), pool = [...open], pick: BoonId[] = []
    this.gifts--
    if (!open.length) { this.feed(1); this.say('The gods feed your fire'); return }
    // A power one step from evolving is always among the gifts
    const due = open.find(id => BOONS[id].evolved && this.has(id) === 2)
    if (due) pick.push(...pool.splice(pool.indexOf(due), 1))
    for (let i = 0; pick.length < 3 && pool.length; i++) pick.push(...pool.splice(Math.floor(hash(this.time * 13 + this.level * 7.7 + i * 3.1) * pool.length), 1))
    this.offer = pick.map(id => ({ id, level: this.has(id) + 1 })); this.sound.gift(); this.emit()
    if (this.auto) this.choose(0)
  }
  /** Takes one of the gifts on offer, and sets the world moving again. */
  choose(i: number) {
    const g = this.offer?.[i]
    if (!g) return
    this.boons = { ...this.boons, [g.id]: g.level }; this.offer = null; this.giftWait = 1.6; this.stillAmt = 1; this.safe = Math.max(this.safe, 1)
    const b = BOONS[g.id], evolved = b.evolved && g.level === b.levels.length
    if (evolved) { this.count('evolve'); this.sound.evolve(); this.flash.set(0.5, 0.3, 0.1); U.uWave.value = this.pos.z; this.say(b.evolved!, true) } else { this.sound.laurel(9); this.say(b.name) }
  }

  /** The thing ahead that thrown fire will seek: threats first, then whatever is nearest. */
  target(): Hazard | null {
    let best: Hazard | null = null, score = 1e9
    for (const h of this.hazards) {
      const dist = this.pos.z - h.z
      if (h.gone || !BREAKS[h.kind] || dist < 3 || dist > (isFoe(h.kind) ? 100 : 75)) continue
      if (this.shots.reduce((n, s) => n + (s.t === h ? s.dmg : 0), 0) >= h.hp) continue
      const [x, y] = this.centre(h), off = Math.hypot(x - this.pos.x, y - this.pos.y)
      const s = dist + off * 2.2 + (isFoe(h.kind) ? -10 : h.kind === 'beacon' || h.kind === 'titan' ? 30 : h.kind === 'urn' && this.battle ? 60 : 0)
      if (s < score) { score = s; best = h }
    }
    return best
  }
  private centre(h: Hazard): [number, number] {
    return h.kind === 'soul' ? soulAt(h, this.time) : h.kind === 'harpy' || h.kind === 'urn' || h.kind === 'rock' || isFoe(h.kind) ? [h.x, h.y] : h.kind === 'beacon' ? [h.x, 9] : h.kind === 'column' ? [0, 7] : [h.x, 21]
  }

  /** Fire, or a dashing body, lands on something that can break. */
  private smash(h: Hazard, power = 1) {
    const [x, y] = this.centre(h), big = isFoe(h.kind) || h.kind === 'titan' || h.kind === 'column'
    h.hp -= power; this.burst(x, y, h.z, big ? 14 : 22); this.sound.smash(big)
    if (h.hp > 0) { this.earn(25); if (isFoe(h.kind)) { this.feed(0.003); this.flash.set(0.06, 0.03, 0.01); this.wound() } this.emit(); return }
    h.gone = true; this.chain++; if (h.kind !== 'rock') this.please(h.kind === 'urn' ? 1 : 2)
    if (isFoe(h.kind)) { h.woke = this.strength > 0; this.shake = 0.8; this.feed(0.08); this.wound(); return }
    if (h.kind === 'harpy' || h.kind === 'urn' || h.kind === 'beacon') this.count(h.kind)
    if (h.kind === 'harpy') { this.feed(0.045); this.say(`Harpy +${this.earn(150)}`) }
    else if (h.kind === 'urn') { this.feed(0.16); this.say('Ambrosia') }
    else if (h.kind === 'beacon') { h.woke = true; this.stir(0.3); this.feed(0.06); U.uWave.value = this.pos.z; this.say(`Beacon lit +${this.earn(200)}`) }
    else { this.slot0 = NaN; if (h.kind === 'titan') this.gates.delete(h.z); this.say(`Broken +${this.earn(h.kind === 'titan' ? 500 : 120)}`) }
  }

  private flyShots(w: number) {
    const to = new THREE.Vector3()
    for (const s of this.shots) {
      s.life -= w
      if (s.t && !s.t.gone) {
        const [x, y] = this.centre(s.t); to.set(x, y, s.t.z).sub(s.p)
        const step = 125 * w, d = to.length()
        if (d <= step + 1.5) {
          s.life = 0; this.smash(s.t, s.dmg)
          if (this.has('fire') >= 3) { this.burst(x, y, s.t.z, 20); for (const h of [...this.hazards]) if (h !== s.t && !h.gone && BREAKS[h.kind] && !isFoe(h.kind) && Math.abs(h.z - s.p.z) < 12 && this.pos.z > h.z) this.smash(h, 2) }
        } else s.p.addScaledVector(to, step / d)
      } else s.p.z -= 125 * w
      if (hash(this.time * 50 + s.p.z) > 0.3) this.dustP.push({ p: s.p.clone(), v: new THREE.Vector3((hash(s.p.z) - 0.5) * 4, 1, this.vel.z), life: 0.25, r: s.p.z })
    }
    this.shots = this.shots.filter(s => s.life > 0)
  }

  private get strength() { return this.battle ? this.battle.foes.reduce((n, f) => n + Math.max(0, f.hp), 0) : 0 }
  private spawn(kind: Kind, z: number, x: number, y = 0, more: Partial<Hazard> = {}) { const h: Hazard = { kind, z, x, a: 0, b: this.time, gone: false, hit: false, near: 99, woke: false, y, vx: 0, vy: 0, hp: BREAKS[kind] ?? 0, ...more }; this.hazards.push(h); return h }

  /** Opens a battle. The four take turns, and come back stronger. */
  private challenge() {
    const n = Math.floor(this.depth / 3), def = BOSSES[n % 4], round = Math.floor(n / 4), hp = def.hp * Math.pow(3, round), z = this.pos.z - 110
    const foes = def.id === 'hydra' ? [-1, 0, 1].map(k => this.spawn('hydra', z, k * 7.5, 15, { a: k * 7.5, b: k * 2.1, hp: hp / 3 })) : [this.spawn(def.id, z, 0, 21, { b: 0, hp })]
    this.battle = { def, foes, max: hp, wait: 2.2, rage: false, n: 0, road: 0, round }; this.fallen = 0; this.sound.roar(); this.shake = 1
  }
  /** Checks a boss after it is hurt: half beaten it changes, and fully beaten it falls. */
  private wound() {
    const b = this.battle
    if (!b) return
    if (!b.rage && this.strength < b.max * 0.5 && this.strength > 0) {
      b.rage = true; b.wait = 1.4; this.sound.roar(); this.shake = 1; this.flash.set(0.35, 0.08, 0.03); this.say(b.def.rage)
      if (b.def.id === 'hydra') for (const a of [-3.7, 3.7]) b.foes.push(this.spawn('hydra', b.foes[0].z, a, 9, { a, b: a, hp: b.max * 0.12 }))
    }
    if (this.strength > 0) { this.emit(); return }
    const cut = Math.floor((this.pos.z - 80) / PITCH) * PITCH, keep = <T extends { z: number }>(v: T[]) => v.filter(h => h.z > cut)
    this.battle = null; this.gazes = []; this.fallen = 0.001; this.slain = [...this.slain, b.def.id]; this.count('boss'); this.freeze = 0.2; this.onBuzz([70, 40, 160])
    this.hazards = [...keep(this.hazards.filter(h => !isFoe(h.kind) && h.kind !== 'rock')), ...b.foes.filter(f => !f.woke)]; this.laurels = keep(this.laurels); this.path = this.path.filter(p => p[0] > cut)
    this.doorZ = cut; this.extend(this.realm, 'gate')
    this.feed(0.5); this.charge = 1; this.shake = 1; this.flash.set(0.5, 0.25, 0.08); this.sound.fall(); this.chain += 10; this.earn(2000 + 1000 * this.slain.length)
    this.giftWait = 3.4; this.gifts++; this.say(`${b.def.name} falls`, true)
    if (this.form < FORMS.length - 1) this.ascend = 2
  }

  /** Runs the boss: it holds its distance ahead and picks its attacks. */
  private fight(w: number) {
    this.glare(w)
    const b = this.battle, P = this.pos
    if (!b) return
    const t = this.time, f0 = b.foes[0], id = b.def.id, far = Math.max(P.z - 130, Math.min(f0.z, P.z - b.def.far))
    for (const f of b.foes) {
      f.z = far; f.b += w
      if (id === 'hydra') { f.x = f.a + Math.sin(t * 1.1 + f.a) * 2.4; f.y = 15 + Math.sin(t * 1.5 + f.a * 2) * 2.8; f.vx = Math.max(0, f.vx - w * 2) }
      else { f.x = id === 'talos' ? 0 : Math.sin(t * 0.5) * 2.5; f.y = id === 'king' ? 27 : 21 }
    }
    if (P.z - this.doorZ < 210) this.extend(this.realm, 'arena', ++b.road)
    if (id === 'talos' && Math.floor(f0.b * 1.6) !== Math.floor((f0.b - w) * 1.6)) this.shake = Math.max(this.shake, 0.22)
    b.wait -= w
    if (b.wait > 0 || P.z - far > b.def.far + 20) return
    const n = b.n++, angry = b.rage ? 0.72 : 1, pace = angry * Math.max(0.6, 1 - this.depth * 0.018), r = (k: number) => hash(t * 31 + k * 7.3)
    /** Throws something to cross the figure's path, `off` metres from where it is heading. */
    const hurl = (x: number, y: number, speed: number, venom: number, off = 0) => {
      const s = (P.z - far - 3) / (speed - this.vel.z), aim = r(1) < 0.72 ? 0.6 : 0
      const tx = Math.max(-7.8, Math.min(7.8, P.x + this.vel.x * s * aim + off + (r(2) - 0.5) * 3)), ty = Math.max(2.5, Math.min(14, P.y + this.vel.y * s * aim * 0.5 + (r(3) - 0.5) * 2))
      this.spawn('rock', far + 3, x, y, { a: venom, vx: (tx - x) / s, vy: (ty - y) / s })
    }
    if (id === 'talos') {
      for (const off of b.rage && n % 2 ? [-4.6, 0, 4.6] : [0]) hurl(-3, 24, 26, 0, off)
      this.sound.fall(); b.wait = 1.35 * pace
    } else if (id === 'hydra') {
      const up = b.foes.filter(f => !f.gone), f = up[n % up.length]
      f.vx = 1; hurl(f.x, f.y, 30, 1); if (b.rage && up.length > 1) { const g = up[(n + 1) % up.length]; g.vx = 1; hurl(g.x, g.y, 30, 1, n % 2 ? 4 : -4) }
      this.sound.cast(); b.wait = (up.length > 3 ? 0.85 : 1.05) * pace
    } else if (id === 'gorgon') {
      if (n % 3 === 2) { for (const s of [-1, 1]) this.spawn('harpy', far + 8, s * 5, 13, { b: r(s) * 6 }); b.wait = 1.5 * pace }
      else {
        this.gazes.push({ x: P.x, y: 0, flat: false, t: 0, hit: false })
        if (b.rage) this.gazes.push({ x: P.x > 0 ? P.x - 6.2 : P.x + 6.2, y: 0, flat: false, t: 0, hit: false })
        this.sound.aim(); b.wait = 2.1 * pace
      }
    } else {
      const k = n % 4
      if (k === 0 || (b.rage && k === 2)) { const open = Math.floor(r(4) * 3); for (let l = 0; l < 3; l++) if (l !== open) this.spawn('bolt', P.z - 86, DOORS[l], 0, { b: r(l) * 9 }); b.wait = 1.7 * pace }
      else if (k === 1) { this.spawn('column', P.z - 92, r(5) > 0.5 ? 1 : -1, 0, { a: r(6) > 0.5 ? 1.36 : 1.05 }); b.wait = 1.7 * pace }
      else { this.gazes.push({ x: 0, y: P.y, flat: true, t: 0, hit: false }); this.sound.aim(); b.wait = 1.9 * pace }
    }
  }
  /** Walls of light follow the figure, settle, and then burn. */
  private glare(w: number) {
    const P = this.pos
    for (const g of this.gazes) {
      const was = g.t; g.t += w
      if (g.t < 0.62) { if (g.flat) g.y += (Math.max(3, Math.min(13, P.y)) - g.y) * Math.min(1, w * 5); else if (g === this.gazes[0]) g.x += (P.x - g.x) * Math.min(1, w * 5) }
      if (was < 1.05 && g.t >= 1.05) { this.sound.thunder(); this.shake = Math.max(this.shake, 0.5) }
      if (g.t < 1.05 || g.t > 1.45 || g.hit || (g.flat ? Math.abs(P.y - g.y) > 1.7 : Math.abs(P.x - g.x) > 1.8)) continue
      g.hit = true
      if (this.shield > 0) { const foe = this.battle?.foes[0]; this.parry(g.flat ? 'Parried' : 'Reflected'); if (foe && !g.flat) this.smash(foe, 4 * this.damage) }
      else if (this.safe <= 0 && this.rush <= 0) this.strike(g.flat ? 'The scythe of Kronos found you' : 'You met the eyes of Medusa')
    }
    this.gazes = this.gazes.filter(g => g.t < 1.7)
  }
  /** Gifts, free arrows and the change into a greater form, each when its moment comes. */
  private grow(dt: number) {
    if (this.ascend > 0 && this.ascend < 1.1 && this.form < Math.min(FORMS.length - 1, this.slain.length)) {
      this.form++; this.sound.evolve(); this.flash.set(0.7, 0.45, 0.15); U.uWave.value = this.pos.z; this.say(FORMS[this.form], true)
    }
    const k = this.has('hunt')
    if (k && (this.arrow -= dt) <= 0) { this.arrow = [2, 1.3, 0.8][k - 1]; if (this.target()) this.shoot() }
    this.giftWait = Math.max(0, this.giftWait - dt)
    if (this.gifts > 0 && this.giftWait <= 0 && this.ascend <= 0 && this.phaseT > 2) this.present()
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
    this.onHud({ phase: this.phase, score: Math.round(this.score), metres: Math.max(0, Math.round(-this.pos.z)), laurels: this.got, mult: this.mult, flame: this.flame, ready: { fire: this.flame < 0.08 ? 0 : 1 - Math.max(0, this.cast) / 0.26, aegis: this.shield > 0 ? this.shield / this.shieldFor : 1 - Math.min(1, this.shieldWait / this.shieldRest), dash: this.rush > 0 ? this.rush / this.rushFor : 1 - Math.min(1, this.rushWait / this.rushRest), kairos: this.still > 0 ? Math.min(1, this.still / this.stillFor) : this.charge },
      active: { fire: false, aegis: this.shield > 0, dash: this.rush > 0, kairos: this.still > 0 }, hint: this.hint, boss: this.battle ? { id: this.battle.def.id, name: this.battle.def.name, tip: this.battle.def.tip, hp: this.strength / this.battle.max } : null, offer: this.offer, boons: this.boons, favour: Math.min(1, this.xp / this.need), form: this.form, slain: this.slain, realm: this.realm, visited: this.visited, doors: this.phase === 'flight' && d < 190 && d > 6 ? h?.offer ?? null : null, cause: this.cause, toast: this.toast, notice: this.notice, tally: { ...this.tally }, letters: this.letters, found: this.found, bonus: this.bonus, lead: this.lead })
  }

  private burst(x: number, y: number, z: number, n: number) {
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, r = 1.75; this.dustP.push({ p: new THREE.Vector3(x + Math.cos(a) * r, y + Math.sin(a) * r, z), v: new THREE.Vector3(Math.cos(a) * 3 + (hash(i + this.time) - 0.5) * 3, Math.sin(a) * 3 + hash(i * 3) * 2, this.vel.z * 0.75 - hash(i * 9) * 5), life: 1, r: i }) }
    if (this.dustP.length > 160) this.dustP.splice(0, this.dustP.length - 160)
  }

  update(dt: number) {
    // While the gods wait for an answer, only the flames move
    if (this.offer) { this.time += dt * 0.02; return }
    if (this.freeze > 0) { this.freeze -= dt; dt *= 0.1 }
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
      const launch = Math.min(1, t / 2.6), pace = R.speed * Math.min(1.85, 1.06 + this.depth * 0.055)
      V.x += (ix * (12.5 + this.form * 0.5) - V.x) * Math.min(1, dt * 4.2)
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
      this.gather(); this.collect(); this.meet(z0, w); this.fight(w); this.flyShots(w); this.teach(); this.grow(dt); this.chase()
      this.flame = Math.max(0, this.flame - w * Math.min(0.34, 0.034 + this.depth * 0.0115 + Math.max(0, this.depth - 8) * 0.012) * R.drain * launch * (1 - this.has('hearth') * 0.12) * (1 - this.forge.ember * 0.05))
      if (this.flame <= 0 && this.has('feather') && !this.risen) {
        this.risen = true; this.flame = 0.7; this.safe = 2.5; this.shield = 2.5; this.cause = ''; this.flash.set(0.9, 0.5, 0.15); this.sound.evolve(); U.uWave.value = P.z; this.say('Risen from the ashes', true)
      }
      if (this.flame <= 0 && this.phase === 'flight') { this.cause ||= 'The fire burned out'; this.phase = 'lost'; this.phaseT = 0; this.still = 0; this.gazes = []; this.sound.dies(); this.emit() }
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
    // Wings and a halo mark what the thief has become
    const g = this.form, G = this.plumes; G.visible = g > 0 && this.stage >= 3
    if (G.visible) {
      const s = [0, 0.3, 0.5, 0.62, 0.74][g] * (1 + this.ascend * 0.5), beat = Math.sin(this.time * 3.1) * 0.13 + 0.16 + this.climb * 0.2
      G.position.copy(this.pos); G.position.y += 0.2; G.position.z += 0.15; G.rotation.set(0.1 + this.climb * 0.5, 0, -this.bank * 0.78)
      ;[1, -1].forEach((k, i) => { const m = G.children[i]; m.scale.set(s, s, -s); m.rotation.z = k * beat })
      this.halo.visible = g > 2; this.halo.position.set(0, 0.52, -0.62); this.halo.scale.setScalar(g > 3 ? 1.35 : 1)
      this.plumeM.emissiveIntensity = 0.08 + g * 0.07 + this.ascend * 2
    }
    this.ascend = Math.max(0, this.ascend - w * 0.7)
    this.aegis.visible = this.shield > 0 || this.rush > 0
    if (this.aegis.visible) { this.aegis.position.copy(this.pos).y -= 0.1; this.aegis.scale.set(1.5, 1.25, this.rush > 0 ? 2.6 : 1.5); (this.aegis.material as THREE.ShaderMaterial).uniforms.uAmt.value = this.rush > 0 ? 0.28 : Math.min(1, this.shield * 3) }
    this.embers += w * f * 16 * this.prone
    while (this.embers > 1) { this.embers--; const k = this.time * 97 + this.embers * 13; this.dustP.push({ p: hand.clone(), v: new THREE.Vector3((hash(k) - 0.5) * 3, hash(k + 1) * 3, this.vel.z * 0.55), life: 0.32 * hash(k + 2) + 0.12, r: k }) }
  }

  private count(id: LabourId, n = 1) { this.tally[id] += n; this.check() }
  private tell(text: string) { this.notice = { id: this.notice.id + 1, text }; this.sound.aegis(); this.onBuzz(20); this.emit() }
  /** Announces each labour the moment it is finished. */
  private check() {
    for (const q of this.quests) if (!this.told.has(q.id) && progress(q, this.tally) >= q.need) { this.told.add(q.id); this.tell(`Labour done: ${q.text}. +${q.pay} laurels`) }
  }
  /** Keeps the record of this flight, and watches for the moment it passes an old one. */
  private chase() {
    const t = this.tally, n = Math.floor(this.phaseT * 2)
    t.metres = Math.max(0, Math.round(-this.pos.z)); t.chain = Math.max(t.chain, this.mult); this.check()
    while (this.trail.length <= n * 3 && this.trail.length < 3600) this.trail.push(...this.pos.toArray().map(v => Math.round(v * 10)))
    if (this.goal && this.score > this.goal.score) { this.tell(this.goal.text); this.goal = null }
    if (this.ghost.length && this.lead === null && !this.passed) { this.passed = true; if (-this.pos.z * 10 > -this.ghost[this.ghost.length - 1]) this.tell('You outflew your ghost') }
  }
  private passed = false
  /** Where the ghost is now, while it still flies. */
  private shade(): [number, number, number] | null {
    const g = this.ghost, t = this.phaseT * 2, i = Math.floor(t) * 3, k = t % 1
    return this.phase !== 'flight' || i + 5 >= g.length ? null : [0, 1, 2].map(a => (g[i + a] + (g[i + 3 + a] - g[i + a]) * k) / 10) as [number, number, number]
  }
  private get lead() { const g = this.shade(); return g ? Math.round(g[2] - this.pos.z) : null }
  /** Letters and jars are taken by flying through them. */
  private collect() {
    const P = this.pos
    for (const o of this.prizes) {
      if (o.done || P.z > o.z) continue
      o.done = true
      if (Math.hypot(P.x - o.x, P.y - o.y) > 2.9 + (this.still > 0 ? 3 : 0)) continue
      this.burst(o.x, o.y, o.z, 40); U.uWave.value = P.z
      if (!o.jar) { this.letters++; this.tell(this.letters === WORD.length ? 'You found all six letters' : `Letter ${WORD[this.letters - 1]} found, ${WORD.length - this.letters} to go`); continue }
      const p = open([...this.relics, ...this.found]); this.sound.gift(); this.flash.set(0.35, 0.1, 0.2)
      if (p.kind === 'hope') { this.feed(1); this.charge = 1; this.shieldWait = this.rushWait = 0; this.say('Hope', true) }
      else {
        this.bonus += p.laurels
        if (p.kind === 'laurels') this.say(p.hoard ? `The hoard of Croesus +${p.laurels}` : `+${p.laurels} laurels`, false)
        else { const name = RELICS.find(x => x.id === p.id)!.name; if (!p.again) { this.found.push(p.id); this.sound.evolve() } this.say(p.again ? `${name} again, +${p.laurels} laurels` : name) }
      }
      this.count('jar')
    }
  }

  private gather() {
    const P = this.pos, reach = this.still > 0 ? 7 : [2.4, 3.6, 5, 7.5][this.has('midas')]
    for (const g of this.laurels) {
      if (g.hit || g.missed || P.z > g.z) continue
      if (Math.hypot(P.x - g.x, P.y - g.y) < reach) {
        const before = this.mult
        g.hit = true; this.got++; this.count('laurel'); this.chain++; this.feed(0.042 * (this.has('lyre') >= 2 ? 1.5 : 1)); this.please(1); this.stir(this.realm === 'kronos' ? 0.16 : 0.085)
        this.earn(50); this.burst(g.x, g.y, g.z, 26); this.sound.laurel(this.chain); U.uWave.value = P.z
        if (this.mult > before) this.say(`\u00d7${this.mult}`, this.mult === 9); else this.emit()
      } else { g.missed = true; if (!this.has('lyre')) this.chain = Math.max(0, this.chain - 5); this.emit() }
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
          if (h.kind === 'urn' || (this.rush > 0 && BREAKS[h.kind] && h.kind !== 'titan')) { this.smash(h, 9); continue }
          if (this.rush > 0 && this.has('dash') >= 3 && h.kind !== 'doors') { h.hit = true; this.shake = 0.7; this.burst(P.x, P.y, P.z - 2, 30); this.sound.smash(true); this.say(`Comet +${this.earn(300)}`); continue }
          if (this.shield > 0 && h.kind !== 'doors') { h.hit = true; this.parry('Parried') }
          else if (this.safe <= 0) { h.hit = true; this.strike(h.kind === 'rock' && this.battle ? `${this.battle.def.name} struck you down` : CAUSES[h.kind]) }
        }
      }
      if (P.z >= h.z - d || this.phase !== 'flight') continue
      h.gone = true
      if (h.kind === 'doors') { this.enter(h); break }
      if (h.kind !== 'urn' && h.kind !== 'beacon' && !h.hit && h.near < 1.5 && this.safe <= 0) {
        this.chain += 2; this.stir(0.12); this.please(1)
        this.sound.hubris(); this.count('hubris'); this.say(`Hubris +${this.earn(100)}`)
      }
    }
  }
  private move(w: number) {
    const P = this.pos
    for (const h of this.hazards) {
      const dist = P.z - h.z
      if (h.gone || dist > 150 || isFoe(h.kind)) continue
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
    this.hint = !this.learned.has('fire') && soon(['harpy', 'urn', 'talos', 'hydra'], 75) ? 'fire' : !this.learned.has('aegis') && soon(['bolt', 'rock', 'wave', 'soul', 'column'], 40) ? 'aegis' : !this.learned.has('dash') && soon(['harpy', 'soul', 'column'], 34) ? 'dash' : !this.learned.has('kairos') && this.charge >= 1 ? 'kairos' : null
    if (this.hint !== was) this.emit()
  }
  private parry(word: string) { this.stir(0.2); this.chain += 2; this.please(1); this.shake = 0.5; this.flash.set(0.16, 0.11, 0.04); this.sound.smash(true); this.say(`${word} +${this.earn(200)}`) }
  private strike(cause: string) {
    this.flame = Math.max(0, this.flame - Math.min(0.95, 0.3 + this.depth * 0.04) * (1 - this.has('skin') * 0.15) * (1 - this.forge.bronze * 0.06)); this.chain = 0; this.hurt = 1; this.safe = 1.1; this.shake = 1; this.vel.z *= 0.35
    this.cause = this.flame <= 0 ? cause : ''; this.freeze = 0.07; this.onBuzz(60)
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
    this.sound.realm(god); this.extend(god, isBoss(this.depth) ? 'arena' : 'leg')
    if (isBoss(this.depth)) this.challenge()
    this.say(this.battle ? (this.battle as { def: { name: string } }).def.name : REALMS[god].name, true)
  }

  /** Writes every hazard near the figure into its instanced mesh. */
  private place() {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), e = new THREE.Euler(), col = new THREE.Color(), I = this.inst, quarter = Math.PI / 2
    const names = ['archS', 'archG', 'aqueductS', 'aqueductG', 'doorsS', 'doorsG', 'columnS', 'columnG', 'colossus', 'wave', 'soul', 'bolt', 'veil', 'eye', 'harpy', 'wingR', 'wingL', 'urn', 'beaconS', 'beaconG', 'rock', 'shot', 'heart', 'gorgon', 'king', 'serpent', 'coil', 'crown', 'gaze', 'venom', 'jar', 'ghost', ...[...new Set(WORD)].map(c => 'letter' + c)]
    for (const n of names) I[n].count = 0
    const put = (n: string, x: number, y: number, z: number, rx: number, ry: number, rz: number, s = 1, sy = s) => { const m = I[n]; if (m.count >= m.instanceMatrix.count) return -1; m.setMatrixAt(m.count, M.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), sc.set(s, sy, s))); return m.count++ }
    const eyes = (h: Hazard, y: number, S = 17) => { for (const s of [-1, 1]) put('eye', h.x + (s * 0.033 + 0.037) * S, 1.735 * S + y, h.z + (0.1 - s * 0.013) * S, 0, 0, 0, S) }
    /** A serpent from its root to its head, in rings along a rearing curve. */
    const serpent = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, S: number, n: number, nod: number) => {
      const at = (t: number): [number, number, number] => { const u = t * t * (3 - 2 * t); return [x0 + (x1 - x0) * u + Math.sin(t * 5 + this.time * 1.8 + x0) * S * 0.45 * Math.sin(t * Math.PI), y0 + (y1 - y0) * Math.sin(t * Math.PI / 2), z0 + (z1 - z0) * t * t] }
      for (let i = 0; i < n; i++) { const a = at(i / n), b = at((i + 1) / n), dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz), m = I.coil; if (m.count >= m.instanceMatrix.count) break; const k = S * (1.02 - 0.42 * i / n); m.setMatrixAt(m.count++, M.compose(p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dx / len, dy / len, dz / len)), sc.set(k, k, len * 0.86))) }
      const look = Math.max(-0.5, Math.min(0.5, (this.pos.x - x1) * 0.03)); put('serpent', x1, y1, z1, 0.15 + nod, look, 0, S)
      for (const s of [-1, 1]) put('eye', x1 + (s * 0.74 + look * 0.75) * S, y1 + 0.3 * S, z1 + 0.72 * S, 0, 0, 0, 6 * S)
    }
    for (const g of this.gazes) {
      const z = this.battle?.foes[0].z ?? this.pos.z - 60, burn = g.t >= 1.05 ? Math.max(0, 1 - (g.t - 1.05) / 0.6) : 0, size = burn ? 0.3 + 0.7 * burn : 0.09, glow = burn ? burn * 0.3 : 0.045 + 0.02 * Math.sin(this.time * 40), m = I.gaze
      if (m.count >= 4) break
      const at = (z + this.pos.z + 12) / 2, long = this.pos.z + 12 - z
      m.setMatrixAt(m.count, M.compose(p.set(g.flat ? 0 : g.x, g.flat ? g.y : 9, at), q.identity(), sc.set(g.flat ? 24 : 3.4 * size, g.flat ? 3 * size : 18, long)))
      m.setColorAt(m.count++, g.flat ? col.setRGB(1.5 * glow, 0.35 * glow, 0.12 * glow) : col.setRGB(0.35 * glow, 1.5 * glow, 0.5 * glow))
    }
    for (const o of this.prizes) {
      if (o.done || this.pos.z - o.z > 260) continue
      const y = o.y + Math.sin(this.time * 2 + o.z) * 0.2
      if (o.jar) { put('jar', o.x, y, o.z, 0, this.time * 1.6, 0.16, 1.7); put('shot', o.x, y + 1.9, o.z, 0, 0, 0, 1) } else put('letter' + WORD[Math.min(WORD.length - 1, this.letters)], o.x, y, o.z, 0, Math.sin(this.time * 1.8) * 0.35, 0)
    }
    const g = this.shade()
    if (g && this.pos.z - g[2] > 3.5) put('ghost', g[0], g[1] - 0.4, g[2] + 0.6, -1.12, 0, 0, 1)
    for (const s of this.shots) put('shot', s.p.x, s.p.y, s.p.z, 0, 0, 0, 1.1)
    for (const h of this.hazards) {
      const dist = this.pos.z - h.z
      if (dist < -30 || dist > 330) continue
      if (isFoe(h.kind)) {
        // Alive they stride; beaten they topple away from the figure
        const f = h.gone ? Math.min(1, this.fallen) ** 2 * 1.5 : 0
        if (h.gone && (this.fallen <= 0 || this.battle)) continue
        if (h.kind === 'hydra') { const sink = f * 16, rear = h.vx * 2.5; serpent(h.a * 0.55, -3 - sink, h.z - 11, h.x, h.y - sink, h.z + rear, 3.3, 12, Math.sin(h.b * 2) * 0.12 - h.vx * 0.3); continue }
        const S = h.kind === 'king' ? 23 : 17, mesh = h.kind === 'talos' ? 'colossus' : h.kind, y = h.gone ? -0.5 : Math.abs(Math.sin(h.b * (h.kind === 'talos' ? 5 : 2.4))) * 0.7 - 0.5
        put(mesh, h.x, y, h.z, 0, Math.PI, 0, S)
        if (f) { I[mesh].setMatrixAt(I[mesh].count - 1, M.compose(p.set(h.x, y, h.z), q.setFromEuler(e.set(-f, Math.PI, 0, 'XYZ')), sc.setScalar(S))); continue }
        eyes(h, y, S); put('heart', h.x + 0.035 * S, 1.32 * S + y, h.z + 0.12 * S, 0, 0, 0, (1 + Math.sin(this.time * 9) * 0.14) * S / 17)
        const top = 1.76 * S + y
        if (h.kind === 'king') put('crown', h.x + 0.6, top + 1.2, h.z + 0.6, 1.35, 0, this.time * 0.3, 1.35)
        if (h.kind === 'gorgon') for (let k = 0; k < 13; k++) { const a = -0.55 + k / 12 * 4.25, wave = Math.sin(this.time * 2.6 + k * 1.7), R = 5.2 + (k % 3) * 1; serpent(h.x + 0.6 + Math.cos(a) * 1.1, top + Math.sin(a) * 0.9, h.z + 0.4, h.x + 0.6 + Math.cos(a + wave * 0.16) * R, top + Math.sin(a + wave * 0.16) * R * 0.85, h.z + 2.4 + wave, 0.66, 7, wave * 0.3) }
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
      if (h.kind === 'rock') { if (h.a === 1) put('venom', h.x, h.y, h.z, 0, 0, 0, 1 + Math.sin(this.time * 20 + h.b) * 0.12); else { put('rock', h.x, h.y, h.z, this.time * 5, this.time * 3, 0); put('shot', h.x, h.y, h.z - 0.6, 0, 0, 0, 1.7) } continue }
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
    for (const n of ['veil', 'bolt', 'gaze']) if (I[n].instanceColor) I[n].instanceColor!.needsUpdate = true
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
