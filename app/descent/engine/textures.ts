import * as THREE from 'three'

/** Deterministic hash and tileable noise, so every visit builds the same city. */
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}
function hash2(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function vnoise(x: number, y: number, per: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y)
  let fx = x - xi, fy = y - yi
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy)
  const x0 = ((xi % per) + per) % per, x1 = (x0 + 1) % per
  const y0 = ((yi % per) + per) % per, y1 = (y0 + 1) % per
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed)
  const c = hash2(x0, y1, seed), d = hash2(x1, y1, seed)
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}
export function fbm(u: number, v: number, per: number, oct: number, seed: number): number {
  let s = 0, a = 0.5, p = per
  for (let i = 0; i < oct; i++) { s += a * vnoise(u * p, v * p, p, seed + i); a *= 0.5; p *= 2 }
  return s
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)

function dataTex(data: Uint8Array, n: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, n, n, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}
function normalFrom(h: Float32Array, n: number, k: number): THREE.DataTexture {
  const d = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const l = h[y * n + ((x + n - 1) % n)], r = h[y * n + ((x + 1) % n)]
    const b = h[((y + n - 1) % n) * n + x], t = h[((y + 1) % n) * n + x]
    const nx = (l - r) * k, ny = (b - t) * k, il = 1 / Math.hypot(nx, ny, 1), i = (y * n + x) * 4
    d[i] = (nx * il * 0.5 + 0.5) * 255; d[i + 1] = (ny * il * 0.5 + 0.5) * 255
    d[i + 2] = (il * 0.5 + 0.5) * 255; d[i + 3] = 255
  }
  return dataTex(d, n, false)
}

export interface Pbr { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }

/** Weathered limestone ashlar. One tile covers 4 metres. */
export function stoneTextures(n = 512): Pbr {
  const col = new Uint8Array(n * n * 4), rough = new Uint8Array(n * n * 4), h = new Float32Array(n * n)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, i = (y * n + x) * 4
    const big = fbm(u, v, 3, 5, 11), fine = fbm(u, v, 24, 3, 23), streak = fbm(u, v * 0.125, 24, 3, 31)
    const row = Math.floor(v * 5), fv = v * 5 - row
    const cu = u * 2 + (row % 2) * 0.5, cx = Math.floor(cu), fu = cu - cx
    const d = Math.min(Math.min(fv, 1 - fv) * 0.8, Math.min(fu, 1 - fu) * 2)
    const joint = Math.min(1, d / 0.03), tone = hash2(((cx % 2) + 2) % 2, row, 5) * 22 - 11
    const vein = Math.pow(1 - Math.abs(fbm(u, v, 4, 5, 77) * 2 - 1), 9)
    const base = 168 + tone + (big - 0.5) * 90 + (fine - 0.5) * 34 - streak * 44 - vein * 34
    const g = base * (0.5 + 0.5 * joint)
    col[i] = clamp(g * 1.02); col[i + 1] = clamp(g * 0.97); col[i + 2] = clamp(g * 0.89); col[i + 3] = 255
    h[y * n + x] = joint * 0.55 + fine * 0.3 + big * 0.35
    const r = 0.62 + (fine - 0.5) * 0.35 + (1 - joint) * 0.25 - vein * 0.12
    rough[i + 1] = clamp(r * 255); rough[i + 3] = 255
  }
  return { map: dataTex(col, n, true), normalMap: normalFrom(h, n, 3.2), roughnessMap: dataTex(rough, n, false) }
}

/** Dark paving with a gold key inlay down the centre. One tile covers 22 metres. mask: r puddle, g roughness, b metal. */
export function roadTextures(n = 1024) {
  const col = new Uint8Array(n * n * 4), mask = new Uint8Array(n * n * 4), h = new Float32Array(n * n)
  const key = ['11111111', '10000000', '10111110', '10100010', '10101110', '10100000', '10111111', '10000000']
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, i = (y * n + x) * 4, mx = (u - 0.5) * 22, mz = v * 22
    const row = Math.floor(v * 10), fv = v * 10 - row, cu = u * 8 + (row % 2) * 0.5, cx = Math.floor(cu), fu = cu - cx
    const d = Math.min(Math.min(fv, 1 - fv) * 2.2, Math.min(fu, 1 - fu) * 2.75)
    const joint = Math.min(1, d / 0.05)
    const big = fbm(u, v, 5, 5, 41), fine = fbm(u, v, 48, 3, 53)
    const crack = Math.pow(1 - Math.abs(fbm(u, v, 6, 5, 91) * 2 - 1), 34)
    const vein = Math.pow(1 - Math.abs(fbm(u, v, 7, 6, 63) * 2 - 1), 14)
    const ax = Math.abs(mx)
    let gold = 0
    if (ax < 0.62) {
      const kx = Math.floor(((mx + 0.62) / 1.24) * 8), kz = Math.floor((mz / 22) * 17.7419 * 8 * (18 / 17.7419))
      gold = key[Math.min(7, kx)][((kz % 8) + 8) % 8] === '1' ? 1 : 0
    }
    if ((ax > 0.78 && ax < 0.9) || (ax > 7.3 && ax < 7.5) || (ax > 7.72 && ax < 7.8)) gold = 1
    gold *= fine > 0.27 ? 1 : 0.25
    const tone = hash2(((cx % 8) + 8) % 8, row, 9) * 18
    const g = (40 + tone + (big - 0.5) * 34 + (fine - 0.5) * 16 + vein * 46) * (0.45 + 0.55 * joint) * (1 - crack * 0.7)
    col[i] = clamp(g * 0.98 * (1 - gold) + gold * 214); col[i + 1] = clamp(g * (1 - gold) + gold * 164)
    col[i + 2] = clamp(g * 1.08 * (1 - gold) + gold * 88); col[i + 3] = 255
    const height = joint * 0.5 + big * 0.7 + fine * 0.14 - crack * 0.6
    h[y * n + x] = height
    const puddle = Math.min(1, Math.max(0, (0.66 - big - joint * 0.06) * 5))
    mask[i] = puddle * 255
    mask[i + 1] = clamp((0.5 + (fine - 0.5) * 0.3 + (1 - joint) * 0.2 - gold * 0.18) * 255)
    mask[i + 2] = gold * 255; mask[i + 3] = 255
  }
  return { map: dataTex(col, n, true), normalMap: normalFrom(h, n, 3.5), mask: dataTex(mask, n, false) }
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  return [c, c.getContext('2d')!]
}
function canvasTex(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
const SERIF = "'Cormorant Garamond', Georgia, serif"

function spaced(g: CanvasRenderingContext2D, s: string, x: number, y: number, gap: number) {
  const w = [...s].map(c => g.measureText(c).width), total = w.reduce((a, b) => a + b, 0) + gap * (s.length - 1)
  let px = x - total / 2
  g.textAlign = 'left'
  ;[...s].forEach((c, i) => { g.fillText(c, px, y); px += w[i] + gap })
}

function meander(g: CanvasRenderingContext2D, x0: number, y0: number, len: number, size: number, vertical: boolean) {
  const n = Math.round(len / size), s = len / n
  g.save(); g.translate(x0, y0); if (vertical) g.rotate(Math.PI / 2)
  g.lineWidth = s * 0.125
  g.beginPath()
  for (let i = 0; i < n; i++) {
    const x = i * s, p = (a: number, b: number) => g.lineTo(x + a * s, b * s)
    if (i === 0) g.moveTo(x, s * 0.94)
    p(0.06, 0.94); p(0.06, 0.06); p(0.81, 0.06); p(0.81, 0.7); p(0.31, 0.7); p(0.31, 0.38); p(0.56, 0.38)
    g.moveTo(x + s * 0.06, s * 0.94); p(1.06, 0.94)
  }
  g.stroke()
  g.lineWidth = s * 0.07
  g.strokeRect(-s, -s * 0.22, len + 2 * s, s * 1.44)
  g.restore()
}

/** Cloak with a gold key border and the wordmark. */
export function cloakTextures(cloth = '#e9e0cf', gold = '#c4933f', word = '#6e4a14') {
  const n = 1024
  const paint = (bg: string, gold: string, word: string, weave: boolean) => {
    const [c, g] = canvas(n, n)
    g.fillStyle = bg; g.fillRect(0, 0, n, n)
    if (weave) for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(90,74,50,${0.012 + 0.02 * hash(i)})`
      g.fillRect(hash(i * 3) * n, 0, 1 + hash(i * 5) * 3, n)
    }
    g.strokeStyle = g.fillStyle = gold
    meander(g, 0, n - 92, n, 64, false)
    meander(g, 66, 0, n, 42, true); meander(g, n - 24, 0, n, 42, true)
    g.font = `500 104px ${SERIF}`
    g.fillStyle = word; spaced(g, 'ANTARA', n / 2, 600, 30)
    return c
  }
  return {
    map: canvasTex(paint(cloth, gold, word, true)),
    // g = roughness, b = metalness
    orm: canvasTex(paint('rgb(0,176,0)', 'rgb(0,84,235)', 'rgb(0,120,60)', false), false),
  }
}

export function bannerTexture(): THREE.Texture {
  const [c, g] = canvas(256, 1024)
  g.fillStyle = '#14233f'; g.fillRect(0, 0, 256, 1024)
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(0,0,0,${0.09 * hash(i)})`; g.fillRect(hash(i * 7) * 256, 0, 2, 1024) }
  g.strokeStyle = g.fillStyle = '#d3a552'
  g.lineWidth = 3; g.strokeRect(14, 14, 228, 996)
  meander(g, 26, 930, 204, 51, false); meander(g, 26, 44, 204, 51, false)
  g.save(); g.translate(128, 500); g.rotate(-Math.PI / 2); g.font = `400 128px ${SERIF}`; g.textBaseline = 'middle'
  spaced(g, 'ANTARA', 0, 0, 26); g.restore()
  return canvasTex(c)
}

export function signTexture(): THREE.Texture {
  const [c, g] = canvas(192, 1024)
  g.fillStyle = '#000'; g.fillRect(0, 0, 192, 1024)
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `400 170px ${SERIF}`
  g.fillStyle = '#fff'
  ;[...'ANTARA'].forEach((ch, i) => g.fillText(ch, 96, 110 + i * 161))
  g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(8, 8, 176, 1008)
  return canvasTex(c)
}
/** One glowing letter inside a thin ring. */
export function letterTexture(ch: string): THREE.Texture {
  const [c, g] = canvas(256, 256)
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256)
  g.fillStyle = g.strokeStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `400 190px ${SERIF}`
  g.fillText(ch, 128, 138); g.lineWidth = 5; g.beginPath(); g.arc(128, 128, 120, 0, 6.3); g.stroke()
  return canvasTex(c)
}
/** White marks of the five gods in a row, in the order of GODS. */
export function markTexture(): THREE.Texture {
  const [c, g] = canvas(1280, 256)
  g.fillStyle = '#000'; g.fillRect(0, 0, 1280, 256)
  g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 11; g.lineCap = g.lineJoin = 'round'
  const line = (o: number, ...p: number[]) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(o + p[i], p[i + 1]); g.stroke() }
  // Zeus: thunderbolt
  g.beginPath(); for (const [x, y] of [[150, 28], [84, 140], [122, 140], [100, 228], [178, 106], [136, 106], [166, 28]]) g.lineTo(x, y); g.fill()
  // Poseidon: trident
  line(256, 128, 226, 128, 34); line(256, 76, 50, 76, 96, 92, 120, 164, 120, 180, 96, 180, 50); for (const x of [76, 128, 180]) line(256, x - 13, 60, x, 38, x + 13, 60)
  // Hades: bident under a crown of flame
  line(512, 128, 226, 128, 138); g.beginPath(); g.arc(640, 86, 50, 0.1, Math.PI - 0.1); g.stroke(); line(512, 78, 90, 84, 34); line(512, 178, 90, 172, 34); line(512, 100, 178, 156, 178)
  // Hermes: winged staff
  line(768, 128, 226, 128, 40); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(896 + s * 8, 72 + i * 18); g.quadraticCurveTo(896 + s * 60, 84 + i * 14, 896 + s * (102 - i * 20), 44 + i * 26); g.stroke() }
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(896, 212); g.bezierCurveTo(896 + s * 62, 190, 896 + s * 50, 150, 896, 142); g.stroke() }
  // Kronos: sickle
  g.beginPath(); g.moveTo(1108, 226); g.lineTo(1124, 158); g.stroke()
  g.beginPath(); g.moveTo(1112, 162); g.bezierCurveTo(1050, 60, 1170, 0, 1230, 96); g.bezierCurveTo(1170, 46, 1106, 84, 1138, 156); g.fill()
  return canvasTex(c)
}
