import * as THREE from 'three'

/* The figure is modelled here in code: a distance field body, skinned to a small skeleton,
   with a cloth-simulated cloak pinned to the shoulders and wrists. Bind pose is a T facing -Z. */

type V = [number, number, number]
const B = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, armL: 5, foreL: 6, handL: 7, armR: 8, foreR: 9, handR: 10, thighL: 11, shinL: 12, footL: 13, thighR: 14, shinR: 15, footR: 16 }
type BoneName = keyof typeof B
const JOINT: Record<BoneName, [V, BoneName | null]> = {
  hips: [[0, 1, 0], null], spine: [[0, 1.12, 0], 'hips'], chest: [[0, 1.3, 0], 'spine'], neck: [[0, 1.5, 0.01], 'chest'], head: [[0, 1.6, 0], 'neck'],
  armL: [[-0.19, 1.45, 0], 'chest'], foreL: [[-0.47, 1.45, 0], 'armL'], handL: [[-0.73, 1.45, 0], 'foreL'],
  armR: [[0.19, 1.45, 0], 'chest'], foreR: [[0.47, 1.45, 0], 'armR'], handR: [[0.73, 1.45, 0], 'foreR'],
  thighL: [[-0.1, 0.96, 0], 'hips'], shinL: [[-0.105, 0.52, 0], 'thighL'], footL: [[-0.105, 0.09, 0.01], 'shinL'],
  thighR: [[0.1, 0.96, 0], 'hips'], shinR: [[0.105, 0.52, 0], 'thighR'], footR: [[0.105, 0.09, 0.01], 'shinR'],
}
const NAMES = Object.keys(B) as BoneName[]
// region: 0 top, 1 trouser, 2 skin, 3 hair, 4 shoe
interface Cap { a: V; b: V; ra: number; rb: number; bone: number; reg: number; flat: number }
const CAPS: Cap[] = []
const cap = (a: V, b: V, ra: number, rb: number, bone: BoneName, reg: number, flat = 1) => CAPS.push({ a, b, ra, rb, bone: B[bone], reg, flat })
cap([-0.1, 1.38, 0], [0.1, 1.38, 0], 0.135, 0.135, 'chest', 0, 1.25)
cap([-0.13, 1.45, 0.01], [0.13, 1.45, 0.01], 0.085, 0.085, 'chest', 0)
cap([-0.045, 1.12, 0], [-0.07, 1.3, 0], 0.115, 0.125, 'spine', 0, 1.25)
cap([0.045, 1.12, 0], [0.07, 1.3, 0], 0.115, 0.125, 'spine', 0, 1.25)
cap([-0.06, 1, 0.005], [0.06, 1, 0.005], 0.128, 0.128, 'hips', 1, 1.15)
cap([0, 1.48, 0.01], [0, 1.62, -0.005], 0.062, 0.056, 'neck', 2)
cap([0, 1.71, 0.01], [0, 1.76, 0.012], 0.098, 0.098, 'head', 3)
cap([0, 1.65, -0.045], [0, 1.72, -0.03], 0.058, 0.08, 'head', 2)
cap([0, 1.685, -0.12], [0, 1.72, -0.108], 0.014, 0.008, 'head', 2)
for (const [s, S] of [[-1, 'L'], [1, 'R']] as const) {
  cap([s * 0.19, 1.45, 0], [s * 0.22, 1.45, 0], 0.08, 0.074, `arm${S}`, 0)
  cap([s * 0.22, 1.45, 0], [s * 0.45, 1.45, 0.005], 0.066, 0.054, `arm${S}`, 0)
  cap([s * 0.47, 1.45, 0.005], [s * 0.58, 1.45, 0], 0.052, 0.05, `fore${S}`, 0)
  cap([s * 0.58, 1.45, 0], [s * 0.71, 1.45, 0], 0.05, 0.038, `fore${S}`, 0)
  cap([s * 0.74, 1.45, 0], [s * 0.81, 1.45, 0], 0.036, 0.034, `hand${S}`, 2)
  cap([s * 0.81, 1.45, -0.02], [s * 0.9, 1.445, -0.02], 0.017, 0.012, `hand${S}`, 2)
  cap([s * 0.81, 1.45, 0.012], [s * 0.91, 1.443, 0.012], 0.017, 0.012, `hand${S}`, 2)
  cap([s * 0.76, 1.445, -0.03], [s * 0.82, 1.43, -0.062], 0.017, 0.012, `hand${S}`, 2)
  cap([s * 0.1, 0.94, 0], [s * 0.105, 0.55, 0], 0.102, 0.076, `thigh${S}`, 1)
  cap([s * 0.105, 0.52, 0], [s * 0.105, 0.34, 0.014], 0.074, 0.072, `shin${S}`, 1)
  cap([s * 0.105, 0.34, 0.014], [s * 0.105, 0.13, 0.008], 0.072, 0.058, `shin${S}`, 1)
  cap([s * 0.105, 0.06, 0.03], [s * 0.112, 0.045, -0.15], 0.052, 0.042, `foot${S}`, 4, 0.9)
}

function capD(c: Cap, x: number, y: number, z: number): number {
  const fz = z * c.flat, ax = c.a[0], ay = c.a[1], az = c.a[2] * c.flat
  const bx = c.b[0] - ax, by = c.b[1] - ay, bz = c.b[2] * c.flat - az
  let t = ((x - ax) * bx + (y - ay) * by + (fz - az) * bz) / (bx * bx + by * by + bz * bz)
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const dx = x - ax - bx * t, dy = y - ay - by * t, dz = fz - az - bz * t
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (c.ra + (c.rb - c.ra) * t)
}
function sdf(x: number, y: number, z: number): number {
  let s = 0
  const k = 42
  for (const c of CAPS) { const d = capD(c, x, y, z); if (d < 0.2) s += Math.exp(-k * d) }
  let d = s > 0 ? -Math.log(s) / k : 0.2
  // Curls, belt and folds, only near the surface
  if (d < 0.05) {
    if (y > 1.69 && z > -0.06) d -= 0.007 * Math.sin(x * 95 + y * 30) * Math.sin(y * 88) * Math.cos(z * 90)
    if (Math.abs(y - 1.065) < 0.016) d -= 0.008
    if (y > 0.12 && y < 0.95 && Math.abs(x) < 0.3) d += 0.0026 * Math.sin(y * 34 + x * 24 + z * 30) * Math.sin(y * 13 + x * 40) * (y < 0.3 || (y > 0.45 && y < 0.62) ? 1.6 : 0.5)
    if (y > 1.36 && Math.abs(x) > 0.25 && Math.abs(x) < 0.7) d += 0.003 * Math.sin(Math.abs(x) * 85 + z * 22)
  }
  return d
}

/** Naive surface nets over the distance field. */
export function bodyGeometry(cell: number): THREE.BufferGeometry {
  const lo: V = [-1, -0.03, -0.27], nx = Math.ceil(2 / cell) + 1, ny = Math.ceil(1.95 / cell) + 1, nz = Math.ceil(0.52 / cell) + 1
  const f = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = lo[0] + i * cell, y = lo[1] + j * cell, z = lo[2] + k * cell
    f[at(i, j, k)] = (Math.abs(x) > 0.32 && (y < 1.3 || y > 1.62)) ? 0.2 : sdf(x, y, z)
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), P: number[] = [], N: number[] = [], C: number[] = [], SI: number[] = [], SW: number[] = [], I: number[] = []
  const tint: V[] = [[0.016, 0.017, 0.021], [0.013, 0.013, 0.016], [0.56, 0.34, 0.22], [0.025, 0.016, 0.011], [0.75, 0.7, 0.6]]
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0
    const v: number[] = []
    for (let c = 0; c < 8; c++) { const q = f[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; v.push(q); if (q < 0) m |= 1 << c }
    if (m === 0 || m === 255) continue
    let sx = 0, sy = 0, sz = 0, n = 0
    for (let a = 0; a < 8; a++) for (const e of [1, 2, 4]) {
      const b = a | e
      if (b === a || (v[a] < 0) === (v[b] < 0)) continue
      const t = v[a] / (v[a] - v[b])
      sx += (a & 1) + (e === 1 ? t : 0); sy += ((a >> 1) & 1) + (e === 2 ? t : 0); sz += (a >> 2) + (e === 4 ? t : 0); n++
    }
    const x = lo[0] + (i + sx / n) * cell, y = lo[1] + (j + sy / n) * cell, z = lo[2] + (k + sz / n) * cell, h = 0.004
    let gx = sdf(x + h, y, z) - sdf(x - h, y, z), gy = sdf(x, y + h, z) - sdf(x, y - h, z), gz = sdf(x, y, z + h) - sdf(x, y, z - h)
    const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l
    id[at(i, j, k)] = P.length / 3
    P.push(x, y, z); N.push(gx, gy, gz)
    const w = new Float32Array(17)
    let best = 9, reg = 0
    for (const c of CAPS) {
      const d = capD(c, x, y, z)
      if (d < best) { best = d; reg = c.reg }
      const q = 1 / Math.pow(Math.max(0.012, d + 0.03), 4)
      if (q > w[c.bone]) w[c.bone] = q
    }
    // Keep each leg on its own side
    if (x < 0) { w[B.thighR] = w[B.shinR] = w[B.footR] = 0 } else { w[B.thighL] = w[B.shinL] = w[B.footL] = 0 }
    const o = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4), t = o.reduce((s, q) => s + w[q], 0)
    SI.push(...o); SW.push(...o.map(q => w[q] / t))
    let col = tint[reg]
    if (Math.abs(y - 1.065) < 0.015 && Math.abs(x) < 0.3) col = [0.8, 0.52, 0.18]
    C.push(...col)
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d) }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = f[at(i, j, k)] < 0
    if (s !== f[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s)
    if (s !== f[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s)
    if (s !== f[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(P.flatMap((_, i) => (i % 3 === 0 ? [P[i] * 3, P[i + 1] * 3] : [])), 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4))
  g.setIndex(I)
  return g
}

type Pose = Partial<Record<BoneName, V>>
const POSES: Record<string, Pose> = {
  stand: { armL: [0.12, 0, 1.32], armR: [0.12, 0, -1.32], foreL: [0, -0.25, 0.06], foreR: [0, 0.25, -0.06], thighL: [0, 0, -0.05], thighR: [0, 0, 0.05], head: [0.02, 0, 0] },
  glide: { spine: [0.1, 0, 0], chest: [0.12, 0, 0], neck: [0.3, 0, 0], head: [0.42, 0, 0], armL: [0, 0.06, 0.12], armR: [0, -0.06, -0.12], foreL: [0, 0, 0.1], foreR: [0, 0, -0.1], thighL: [-0.05, 0, 0.03], thighR: [-0.12, 0, -0.03], shinL: [-0.08, 0, 0], shinR: [-0.2, 0, 0], footL: [-1, 0, 0], footR: [-1, 0, 0] },
  crouch: { spine: [-0.35, 0, 0], chest: [-0.3, 0, 0], neck: [0.2, 0, 0], armL: [0.3, 0, 0.75], armR: [0.5, 0, -1], foreL: [0, -0.6, 0], foreR: [0, 0.6, 0], thighL: [1.35, 0, -0.12], thighR: [0.55, 0, 0.12], shinL: [-1.7, 0, 0], shinR: [-1.75, 0, 0], footL: [0.35, 0, 0], footR: [-0.45, 0, 0] },
  statue: { chest: [0.02, 0.12, 0.04], hips: [0, -0.06, -0.05], head: [-0.05, 0.4, 0], armL: [0.1, 0, 1.25], foreL: [0, -0.8, 0], armR: [0, 0.3, 0.55], foreR: [0, 0.25, 0.5], thighL: [0.22, 0.1, -0.08], shinL: [-0.38, 0, 0], thighR: [0, 0, 0.08] },
}

export class Figure {
  root = new THREE.Group()
  bones: THREE.Bone[] = []
  skin: THREE.SkinnedMesh
  extras = new THREE.Group()
  blocks: THREE.Mesh[] = []
  wings: THREE.Mesh[] = []
  private weights: Record<string, number> = { stand: 1, glide: 0, crouch: 0 }

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, gold: THREE.Material, block: THREE.Material) {
    for (const n of NAMES) {
      const b = new THREE.Bone(), [p, par] = JOINT[n]
      b.name = n
      if (par) { const q = JOINT[par][0]; b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); this.bones[B[par]].add(b) } else b.position.set(...p)
      this.bones.push(b)
    }
    this.skin = new THREE.SkinnedMesh(geo, mat)
    this.skin.frustumCulled = false; this.skin.castShadow = true
    this.skin.add(this.bones[0])
    this.skin.updateMatrixWorld(true)
    this.skin.bind(new THREE.Skeleton(this.bones))
    this.root.add(this.skin)
    this.addGold(gold)
    this.addBlocks(block)
  }
  bone(n: BoneName) { return this.bones[B[n]] }

  private addGold(gold: THREE.Material) {
    const leaf = new THREE.SphereGeometry(1, 7, 5); leaf.scale(0.013, 0.034, 0.005)
    const mk = (n: BoneName, g: THREE.BufferGeometry, p: V, r: V = [0, 0, 0]) => {
      const m = new THREE.Mesh(g, gold), j = JOINT[n][0]
      m.position.set(p[0] - j[0], p[1] - j[1], p[2] - j[2]); m.rotation.set(...r); m.castShadow = true
      this.bone(n).add(m); this.goldParts.push(m); return m
    }
    for (let i = 0; i < 26; i++) for (const s of [-1, 1]) {
      const a = (i / 26) * Math.PI * 2, R = 0.112
      if (Math.abs(a - Math.PI * 1.5) < 0.3) continue
      const m = mk('head', leaf, [Math.cos(a) * R, 1.755 + s * 0.014, 0.01 + Math.sin(a) * R])
      m.rotation.set(0, -a, 0); m.rotateX((Math.cos(a) > 0 ? 1 : -1) * 0.9); m.rotateZ(-0.35)
    }
    const disc = new THREE.CylinderGeometry(0.036, 0.042, 0.018, 18)
    for (const s of [-1, 1]) mk('chest', disc, [s * 0.15, 1.51, 0.055], [1.1, 0, 0])
    for (const [s, S] of [[-1, 'L'], [1, 'R']] as const) mk(`fore${S}`, new THREE.CylinderGeometry(0.046, 0.05, 0.05, 18, 1, false), [s * 0.69, 1.45, 0], [0, 0, Math.PI / 2])
  }
  goldParts: THREE.Mesh[] = []

  private addBlocks(mat: THREE.Material) {
    const box = (n: BoneName, lo: V, hi: V, wing = false) => {
      const g = new THREE.BoxGeometry(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), m = new THREE.Mesh(g, mat), j = JOINT[n][0]
      m.position.set((lo[0] + hi[0]) / 2 - j[0], (lo[1] + hi[1]) / 2 - j[1], (lo[2] + hi[2]) / 2 - j[2])
      this.bone(n).add(m); (wing ? this.wings : this.blocks).push(m)
    }
    box('hips', [-0.18, 0.92, -0.12], [0.18, 1.12, 0.12]); box('chest', [-0.24, 1.12, -0.14], [0.24, 1.52, 0.14]); box('head', [-0.13, 1.56, -0.13], [0.13, 1.84, 0.13])
    for (const [s, S] of [[-1, 'L'], [1, 'R']] as const) {
      const x = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a])
      const bx = (n: BoneName, a: number, b: number, y0: number, y1: number, d: number, w = false, dz = 0) => { const [p, q] = x(a, b); box(n, [p, y0, -d + dz], [q, y1, d + dz], w) }
      bx(`arm${S}`, 0.24, 0.48, 1.38, 1.52, 0.07); bx(`fore${S}`, 0.48, 0.74, 1.39, 1.51, 0.06); bx(`hand${S}`, 0.74, 0.9, 1.38, 1.52, 0.07)
      bx(`thigh${S}`, 0.02, 0.18, 0.52, 0.92, 0.09); bx(`shin${S}`, 0.03, 0.18, 0.1, 0.52, 0.08); bx(`foot${S}`, 0.03, 0.18, 0, 0.12, 0.13, false, -0.05)
      // Blocky cloak: slabs of decreasing length out to the wrist
      for (let i = 0; i < 7; i++) {
        const a = i * 0.115, n = (i < 2 ? 'chest' : i < 4 ? `arm${S}` : `fore${S}`) as BoneName
        bx(n, a, a + 0.115, 0.35 + i * 0.1 + (i % 2) * 0.05, 1.5, 0.035, true, 0.18)
      }
    }
  }

  /** Blend poses towards the given targets, then add life: breathing, wind tremor, stride. */
  update(dt: number, target: { stand: number; glide: number; crouch: number }, time: number, walk: number, bank: number, pitch: number) {
    const k = 1 - Math.exp(-dt * 5.5)
    for (const p of ['stand', 'glide', 'crouch'] as const) this.weights[p] += (target[p] - this.weights[p]) * k
    const w = this.weights, sum = w.stand + w.glide + w.crouch || 1, g = w.glide / sum
    for (const n of NAMES) {
      let x = 0, y = 0, z = 0
      for (const p in w) { const e = POSES[p][n]; if (e) { x += e[0] * w[p]; y += e[1] * w[p]; z += e[2] * w[p] } }
      this.bone(n).rotation.set(x / sum, y / sum, z / sum)
    }
    const s = Math.sin(time * 5.4), R = (n: BoneName) => this.bone(n).rotation
    R('thighL').x += s * 0.42 * walk; R('thighR').x -= s * 0.42 * walk
    R('shinL').x -= Math.max(0, -Math.cos(time * 5.4)) * 0.75 * walk; R('shinR').x -= Math.max(0, Math.cos(time * 5.4)) * 0.75 * walk
    R('armL').x -= s * 0.3 * walk; R('armR').x += s * 0.3 * walk; R('chest').y += s * 0.07 * walk
    R('armL').z += g * (Math.sin(time * 9.1) * 0.012 + bank * 0.16); R('armR').z += g * (Math.sin(time * 8.3) * 0.012 + bank * 0.16)
    R('armL').x += g * pitch * 0.2; R('armR').x += g * pitch * 0.2
    R('thighL').x += g * Math.sin(time * 3.1) * 0.05; R('thighR').x += g * Math.sin(time * 2.7 + 1) * 0.05
    R('head').y += g * -bank * 0.35; R('chest').x += (1 - g) * Math.sin(time * 1.7) * 0.012
    this.bone('hips').position.y = 1 - (w.crouch / sum) * 0.42 + Math.abs(Math.sin(time * 5.4)) * 0.02 * walk
    return g
  }
}

/** Marble statue geometry: the same body, posed and baked. */
export function statueGeometry(cell = 0.034): THREE.BufferGeometry {
  const m = new THREE.MeshBasicMaterial(), fig = new Figure(bodyGeometry(cell), m, m, m)
  for (const n of NAMES) { const e = POSES.statue[n]; fig.bone(n).rotation.set(...((e ?? [0, 0, 0]) as V)) }
  fig.root.updateMatrixWorld(true)
  const g = fig.skin.geometry, p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), out = new Float32Array(p.count * 3), col = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); fig.skin.applyBoneTransform(i, v)
    out.set([v.x, v.y, v.z], i * 3); col.set([1, 1, 1], i * 3); uv.set([v.x * 0.4, v.y * 0.4], i * 2)
  }
  const o = new THREE.BufferGeometry()
  o.setAttribute('position', new THREE.BufferAttribute(out, 3)); o.setAttribute('color', new THREE.BufferAttribute(col, 3)); o.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  o.setIndex(g.index); o.computeVertexNormals()
  return o
}

/** Position-based cloth, simulated in a frame that travels with the figure. */
export class Cloak {
  mesh: THREE.Mesh
  private n: number; private p: Float32Array; private q: Float32Array; private f: Float32Array
  private con: [number, number, number, number][] = []
  private rest: Float32Array
  private pins: THREE.Vector3[]
  private pos: THREE.BufferAttribute
  private started = false
  private goal: Float32Array
  constructor(mat: THREE.Material, n = 30) {
    this.n = n
    const c = n * n, uv = new Float32Array(c * 2), idx: number[] = []
    this.p = new Float32Array(c * 3); this.q = new Float32Array(c * 3); this.f = new Float32Array(c * 3); this.rest = new Float32Array(c); this.goal = new Float32Array(c * 3)
    this.pins = Array.from({ length: n }, () => new THREE.Vector3())
    const L = 1.56, R: V[] = []
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = i / (n - 1), v = j / (n - 1)
      // Sides are cut shorter than the back, with a soft rounded hem
      const len = L * (1 - 0.34 * Math.pow(Math.abs(u - 0.5) * 2, 2.2))
      R.push([(u - 0.5) * (1.72 + 0.3 * v), -v * len, 0]); this.rest[j * n + i] = v * len
      uv[(j * n + i) * 2] = u; uv[(j * n + i) * 2 + 1] = 1 - v
      if (i < n - 1 && j < n - 1) { const a = j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1) }
    }
    const add = (a: number, b: number, k: number) => this.con.push([a, b, Math.hypot(R[a][0] - R[b][0], R[a][1] - R[b][1]), k])
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = j * n + i
      if (i < n - 1) add(a, a + 1, 1)
      if (j < n - 1) add(a, a + n, 1)
      if (i < n - 1 && j < n - 1) { add(a, a + n + 1, 0.35); add(a + 1, a + n, 0.35) }
      if (i < n - 2) add(a, a + 2, 0.12)
      if (j < n - 2) add(a, a + 2 * n, 0.12)
    }
    const g = new THREE.BufferGeometry()
    this.pos = new THREE.BufferAttribute(new Float32Array(c * 3), 3); this.pos.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.pos); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals()
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = true
  }

  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3()
  /** spread 0 gathers the cloak at the shoulders, 1 stretches it along the arms. */
  step(dt: number, fig: Figure, origin: THREE.Vector3, vel: THREE.Vector3, spread: number, time: number) {
    const n = this.n, p = this.p, q = this.q
    fig.root.updateMatrixWorld(true)
    const W = (name: BoneName, x: number, y: number, z: number, o: THREE.Vector3) => o.set(x, y, z).applyMatrix4(fig.bone(name).matrixWorld).sub(origin)
    // Anchor line: wrist, elbow, shoulder, nape, shoulder, elbow, wrist
    const line = [W('foreL', -0.24, 0.02, 0.055, new THREE.Vector3()), W('foreL', 0, 0.02, 0.065, new THREE.Vector3()), W('chest', -0.17, 0.2, 0.085, new THREE.Vector3()), W('chest', 0, 0.2, 0.115, new THREE.Vector3()), W('chest', 0.17, 0.2, 0.085, new THREE.Vector3()), W('foreR', 0, 0.02, 0.065, new THREE.Vector3()), W('foreR', 0.24, 0.02, 0.055, new THREE.Vector3())]
    const at = (t: number, o: THREE.Vector3) => { const k = Math.min(5, Math.floor(t)); return o.copy(line[k]).lerp(line[k + 1], t - k) }
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1)
      at(u * 6, this.a)
      at(2 + u * 2, this.b)
      // Gathered folds when standing
      const fold = Math.sin(u * Math.PI * 9) * 0.028
      this.c.set(0, 0, fold + 0.02).applyQuaternion(fig.root.quaternion); this.b.add(this.c)
      this.pins[i].copy(this.b).lerp(this.a, spread)
    }
    if (!this.started) {
      this.started = true
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = (j * n + i) * 3, u = i / (n - 1), pin = this.pins[i]
        p[k] = q[k] = pin.x * (1 + j * 0.03); p[k + 1] = q[k + 1] = pin.y - this.rest[j * n + i]; p[k + 2] = q[k + 2] = pin.z + 0.02 + Math.sin(u * 28) * 0.03 * (j / n)
      }
    }
    const caps: [THREE.Vector3, THREE.Vector3, number][] = [
      [W('hips', 0, 0, 0, new THREE.Vector3()), W('chest', 0, 0.12, 0, new THREE.Vector3()), 0.165],
      [W('head', 0, 0.02, 0, new THREE.Vector3()), W('head', 0, 0.16, 0, new THREE.Vector3()), 0.115],
      [W('thighL', 0, 0, 0, new THREE.Vector3()), W('shinL', 0, 0, 0, new THREE.Vector3()), 0.115], [W('thighR', 0, 0, 0, new THREE.Vector3()), W('shinR', 0, 0, 0, new THREE.Vector3()), 0.115],
      [W('shinL', 0, 0, 0, new THREE.Vector3()), W('footL', 0, 0, 0, new THREE.Vector3()), 0.09], [W('shinR', 0, 0, 0, new THREE.Vector3()), W('footR', 0, 0, 0, new THREE.Vector3()), 0.09],
      [W('armL', 0, 0, 0, new THREE.Vector3()), W('foreL', 0, 0, 0, new THREE.Vector3()), 0.075], [W('armR', 0, 0, 0, new THREE.Vector3()), W('foreR', 0, 0, 0, new THREE.Vector3()), 0.075],
    ]
    // Open wing the cloth relaxes towards in flight: along the back, arched between spine and wrists
    const goal = this.goal, down = new THREE.Vector3(0, -1, 0).applyQuaternion(fig.root.quaternion), back = new THREE.Vector3(0, 0, 1).applyQuaternion(fig.root.quaternion), right = new THREE.Vector3(1, 0, 0).applyQuaternion(fig.root.quaternion)
    if (spread > 0.05) for (let j = 1; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, a = this.pins[i], u = (i / (n - 1) - 0.5) * 2, v = j / (n - 1), len = this.rest[k]
      const arch = Math.sin(v * 2.6) * (0.1 + 0.2 * Math.pow(Math.sin(Math.abs(u) * Math.PI), 2)) + Math.sin(time * 7.5 - v * 7 + u * 3) * 0.05 * v, out = u * 0.16 * v
      goal[k * 3] = a.x + down.x * len + back.x * arch + right.x * out; goal[k * 3 + 1] = a.y + down.y * len + back.y * arch + right.y * out; goal[k * 3 + 2] = a.z + down.z * len + back.z * arch + right.z * out
    }
    const sub = 2, h = Math.min(dt, 1 / 30) / sub, F = this.f
    for (let it = 0; it < sub; it++) {
      const t = time + it * h
      // Air loads per cell
      F.fill(0)
      const gust = 1 + 0.35 * Math.sin(t * 2.3) + 0.2 * Math.sin(t * 5.1)
      const shape = spread * spread * 95
      const wx = -vel.x * 0.5 + Math.sin(t * 1.3) * 0.7, wy = -vel.y * 0.35 + spread * 1.5, wz = -vel.z * 0.2 + (1 - spread) * 0.9 * gust
      for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
        const a = (j * n + i) * 3, b = a + 3, c = a + n * 3, d = c + 3
        const ux = p[d] - p[a], uy = p[d + 1] - p[a + 1], uz = p[d + 2] - p[a + 2], vx = p[c] - p[b], vy = p[c + 1] - p[b + 1], vz = p[c + 2] - p[b + 2]
        let mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx
        const l = Math.hypot(mx, my, mz) || 1e-6; mx /= l; my /= l; mz /= l
        const tb = Math.sin(i * 0.55 + t * 13 + j * 0.8) * (0.4 + (j / n) * 2.1) * (0.25 + spread)
        const s = ((wx - (p[a] - q[a]) / h) * mx + (wy + tb - (p[a + 1] - q[a + 1]) / h) * my + (wz - (p[a + 2] - q[a + 2]) / h) * mz) * 1.55
        for (const k of [a, b, c, d]) { F[k] += s * mx; F[k + 1] += s * my; F[k + 2] += s * mz }
      }
      for (let k = n; k < n * n; k++) {
        const i = k * 3
        for (let e = 0; e < 3; e++) {
          const cur = p[i + e], v = (cur - q[i + e]) * 0.988
          q[i + e] = cur
          const pull = shape * (goal[i + e] - cur)
          p[i + e] = cur + Math.max(-0.12, Math.min(0.12, v + (F[i + e] + pull + (e === 1 ? -9.8 : e === 2 ? wz * 1.1 : 0)) * h * h))
        }
      }
      for (let i = 0; i < n; i++) { const k = i * 3, a = this.pins[i]; p[k] = q[k] = a.x; p[k + 1] = q[k + 1] = a.y; p[k + 2] = q[k + 2] = a.z }
      for (let s = 0; s < 7; s++) {
        for (const [a, b, r, k] of this.con) {
          const i = a * 3, j = b * 3, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d = Math.hypot(dx, dy, dz) || 1e-6
          const wa = a < n ? 0 : 1, wb = b < n ? 0 : 1
          if (wa + wb === 0) continue
          // Gathered cloth may fold freely but never stretches
          if (k < 1 && k > 0.2 && d < r) continue
          const m = ((d - r) / d) * k / (wa + wb)
          p[i] += dx * m * wa; p[i + 1] += dy * m * wa; p[i + 2] += dz * m * wa
          p[j] -= dx * m * wb; p[j + 1] -= dy * m * wb; p[j + 2] -= dz * m * wb
        }
      }
      const floor = 0.025 - origin.y
      for (let k = n; k < n * n; k++) {
        const i = k * 3, pin = this.pins[k % n], mx = this.rest[k] * 1.06
        let dx = p[i] - pin.x, dy = p[i + 1] - pin.y, dz = p[i + 2] - pin.z
        const d = Math.hypot(dx, dy, dz)
        if (d > mx) { const s = mx / d; p[i] = pin.x + dx * s; p[i + 1] = pin.y + dy * s; p[i + 2] = pin.z + dz * s }
        for (const [a, b, r] of caps) {
          const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z
          let s = ((p[i] - a.x) * bx + (p[i + 1] - a.y) * by + (p[i + 2] - a.z) * bz) / (bx * bx + by * by + bz * bz)
          s = s < 0 ? 0 : s > 1 ? 1 : s
          dx = p[i] - a.x - bx * s; dy = p[i + 1] - a.y - by * s; dz = p[i + 2] - a.z - bz * s
          const l = Math.hypot(dx, dy, dz)
          if (l < r && l > 1e-5) { const m = r / l - 1; p[i] += dx * m; p[i + 1] += dy * m; p[i + 2] += dz * m }
        }
        if (p[i + 1] < floor) { p[i + 1] = floor; q[i] += (p[i] - q[i]) * 0.5; q[i + 2] += (p[i + 2] - q[i + 2]) * 0.5 }
      }
    }
    ;(this.pos.array as Float32Array).set(p); this.pos.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
    this.mesh.position.copy(origin)
  }
}
