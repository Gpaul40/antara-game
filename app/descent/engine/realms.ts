export type RealmId = 'city' | 'zeus' | 'poseidon' | 'hades' | 'hermes' | 'kronos'
type RGB = [number, number, number]

export interface Realm {
  name: string
  /** What the door costs and what it pays, shown above it. */
  bargain: string
  /** Colour of every flame in this realm. */
  fire: RGB
  /** Tint for sky and air. */
  tint: RGB
  lamp: number; fog: number; rain: number; flood: number
  speed: number; drain: number; worth: number
  css: string
}

export const REALMS: Record<RealmId, Realm> = {
  city: { name: 'The City', bargain: '', fire: [1, 0.55, 0.2], tint: [1, 1, 1], lamp: 1, fog: 1, rain: 1, flood: 0, speed: 1, drain: 1, worth: 1, css: '#e8b765' },
  zeus: { name: 'Zeus', bargain: 'Lightning. Double glory', fire: [0.5, 0.68, 1.15], tint: [1.15, 1.25, 1.75], lamp: 0.9, fog: 1.2, rain: 1.8, flood: 0, speed: 1.05, drain: 1, worth: 2, css: '#a9c8ff' },
  poseidon: { name: 'Poseidon', bargain: 'Great waves. Slow burn', fire: [0.16, 0.85, 0.92], tint: [0.55, 1.35, 1.45], lamp: 0.75, fog: 1.1, rain: 1.3, flood: 1, speed: 1, drain: 0.6, worth: 1, css: '#6fdde0' },
  hades: { name: 'Hades', bargain: 'Darkness. Triple glory', fire: [0.12, 1, 0.42], tint: [0.4, 0.95, 0.62], lamp: 0.4, fog: 1.7, rain: 0, flood: 0.35, speed: 0.95, drain: 1.35, worth: 3, css: '#62e39a' },
  hermes: { name: 'Hermes', bargain: 'Wild speed. More laurels', fire: [1, 0.5, 0.36], tint: [2.7, 1.25, 1.35], lamp: 0.85, fog: 0.7, rain: 0, flood: 0, speed: 1.38, drain: 1, worth: 1, css: '#ffbfa6' },
  kronos: { name: 'Kronos', bargain: 'Falling temples. Fast Kairos', fire: [1.1, 0.2, 0.08], tint: [2.1, 0.75, 0.62], lamp: 1, fog: 1.3, rain: 0.2, flood: 0, speed: 0.95, drain: 1, worth: 1.5, css: '#ff8a6b' },
}
export const GODS = ['zeus', 'poseidon', 'hades', 'hermes', 'kronos'] as const satisfies readonly RealmId[]
export type God = (typeof GODS)[number]

export type Kind = 'arch' | 'aqueduct' | 'doors' | 'bolt' | 'wave' | 'soul' | 'column' | 'titan' | 'harpy' | 'urn' | 'beacon' | 'rock' | 'talos' | 'hydra' | 'gorgon' | 'king'
/** `x`, `a` and `b` mean different things to each kind: see `gap`. */
export interface Hazard { kind: Kind; z: number; x: number; a: number; b: number; gone: boolean; hit: boolean; near: number; woke: boolean; offer?: God[]
  /** For anything that flies: height, sideways speeds, and hits left to take. */
  y: number; vx: number; vy: number; hp: number }
export interface Laurel { z: number; x: number; y: number; hit: boolean; missed: boolean; pop: number }
export type Point = [z: number, x: number, y: number]
export interface Leg { hazards: Hazard[]; laurels: Laurel[]; path: Point[]; end: number }

export const PITCH = 22
/** Centres of the three doors at a crossroads. */
export const DOORS = [-5.4, 0, 5.4]
const LANES = [-5.6, 0, 5.6], LEG = 18
/** Half the depth of each hazard along the avenue. */
export const DEPTH: Record<Kind, number> = { arch: 2.6, aqueduct: 1.3, doors: 1.4, bolt: 0.5, wave: 1, soul: 0.7, column: 0.9, titan: 1.6, harpy: 0.9, urn: 1, beacon: 1, rock: 1, talos: 1.8, hydra: 1, gorgon: 1.8, king: 2 }

export function rng(seed: string): () => number {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

const box = (x: number, y: number, x0: number, x1: number, y0: number, y1: number) => {
  const dx = Math.max(x0 - x, x - x1), dy = Math.max(y0 - y, y - y1)
  return Math.max(dx, dy) < 0 ? Math.max(dx, dy) : Math.hypot(Math.max(dx, 0), Math.max(dy, 0))
}
export const soulAt = (h: Hazard, t: number): [number, number] => [h.x + Math.sin(t * 0.9 + h.b) * 2.2, h.a + Math.sin(t * 1.7 + h.b * 2) * 0.6]
/** What the player's fire can break, and what it takes. */
export const BREAKS: Partial<Record<Kind, number>> = { harpy: 1, soul: 1, urn: 1, beacon: 1, rock: 1, column: 2, titan: 4, talos: 8, hydra: 8, gorgon: 8, king: 8 }
/** How far a falling column has tipped, from upright (0) to its resting angle. */
export const tip = (h: Hazard, dist: number) => h.a * Math.pow(Math.min(1, Math.max(0, (82 - dist) / 52)), 2.2)

/** Distance in metres from a point on the hazard's plane to its nearest solid part. Negative means inside. */
export function gap(h: Hazard, x: number, y: number, t: number, dist: number): number {
  switch (h.kind) {
    case 'arch': return Math.min(box(x, y, -13, -5.6, -1, 19.6), box(x, y, 5.6, 13, -1, 19.6), box(x, y, -5.6, 5.6, 14.6, 19.6))
    case 'aqueduct': return Math.min(box(x, y, -13, 13, 8.8, 10.9), ...[-12, -4.1, 4.1, 12].map(c => box(x, y, c - 0.95, c + 0.95, -1, 9)))
    case 'doors': return Math.min(box(x, y, -3.1, -2.3, -1, 24), box(x, y, 2.3, 3.1, -1, 24), box(x, y, 7.7, 13, -1, 24), box(x, y, -13, -7.7, -1, 24), box(x, y, -13, 13, 9.2, 24))
    case 'bolt': return Math.abs(x - h.x) - 0.35
    case 'wave': return y - h.a
    case 'soul': { const [sx, sy] = soulAt(h, t); return Math.hypot(x - sx, Math.max(0, Math.abs(y - sy) - 1.6)) - 0.6 }
    case 'harpy': return Math.hypot((x - h.x) * 0.7, y - h.y) - 0.7
    case 'rock': return Math.hypot(x - h.x, y - h.y) - 1.2
    case 'urn': return Math.hypot(x - h.x, y - h.y) - 1.5
    case 'beacon': return 99
    case 'talos': case 'hydra': case 'gorgon': case 'king': return 99
    case 'titan': return box(x, y, h.x - 3, h.x + 3, -1, 40)
    case 'column': {
      const an = tip(h, dist), dx = Math.sin(an) * -h.x, dy = Math.cos(an), bx = h.x * 11
      const s = Math.min(22, Math.max(0, (x - bx) * dx + y * dy))
      return Math.hypot(x - bx - dx * s, y - dy * s) - 0.95
    }
  }
}

/** Every third leg is a battle. Its avenue grows until the boss falls, and only then do doors appear. */
export const isBoss = (depth: number) => depth % 3 === 2

/** Lays out one leg of the city, from a crossroads to the next. The same seed always gives the same leg.
 *  An `arena` is open road with no doors, and a `gate` is the short run to the doors after a battle. */
export function plan(seed: string, start: number, realm: RealmId, depth: number, part: 'leg' | 'arena' | 'gate' = 'leg', k = 0): Leg {
  const r = rng(`${seed}/${depth}/${realm}${part === 'leg' ? '' : part + k}`), len = part === 'leg' ? LEG : part === 'arena' ? 12 : 7, end = start - PITCH * len
  const hazards: Hazard[] = [], path: Point[] = [], laurels: Laurel[] = []
  const add = (kind: Kind, z: number, x = 0, a = 0, b = 0) => { const h: Hazard = { kind, z, x, a, b, gone: false, hit: false, near: 99, woke: false, y: 0, vx: 0, vy: 0, hp: BREAKS[kind] ?? 0 }; hazards.push(h); return h }
  const flying = (kind: 'harpy' | 'urn', z: number, x: number, y: number) => { const h = add(kind, z, x, 0, r() * 6.28); h.y = y; return h }
  const slot = (n: number) => start - PITCH * n
  const arch = (n: number) => { const x = r() * 5 - 2.5; add('arch', slot(n)); path.push([slot(n), x, 5 + r() * 5]) }
  const aqueduct = (n: number, over = r() > 0.6) => { add('aqueduct', slot(n)); path.push([slot(n), over ? r() * 9 - 4.5 : [-7.6, 0, 7.6][Math.floor(r() * 3)] * 0.94, over ? 14 : 4.4]) }
  const hard = Math.min(1, depth / 5), boss = part !== 'leg'
  let step = 25

  if (part === 'gate') {
    // Nothing but laurels: a breath after the battle
  } else if (part === 'arena') {
    for (let n = 1, s = k % 2 ? 1 : -1; n < len; n += 2, s = -s) { const x = s * (2 + r() * 4), y = 4 + r() * 8; path.push([slot(n), x, y]); flying('urn', slot(n + 1), s * (1.5 + r() * 4), 4 + r() * 8) }
  } else if (realm === 'city') {
    path.push([slot(6), 4, 9]); aqueduct(9, false); path.push([slot(11), -4.5, 10]); arch(13)
    flying('urn', slot(7) + 6, 1, 8); flying('harpy', slot(12), 3, 9); flying('harpy', slot(15), -4, 8)
  } else if (realm === 'zeus') {
    let lane = Math.floor(r() * 3)
    const every = 40 - 14 * hard
    for (let z = slot(3); z > end + 75; z -= every) {
      const o = [lane - 1, lane, lane + 1].filter(l => l >= 0 && l < 3 && l !== lane || (l === lane && r() < 0.25))
      lane = o[Math.floor(r() * o.length)]
      for (let l = 0; l < 3; l++) if (l !== lane && (Math.abs(l - lane) === 1 || r() < 0.5 + hard * 0.5)) add('bolt', z, LANES[l], 0, r() * 9)
      path.push([z + 4, LANES[lane] * 0.95, 4 + r() * 9], [z - 4, LANES[lane] * 0.95, 4 + r() * 9])
    }
  } else if (realm === 'poseidon') {
    for (const n of [1, 6, 11, 16]) {
      // Each wave rolls towards the figure, so they meet about 30 m nearer than it starts
      const z = slot(n), a = 6 + r() * (2.5 + 3 * hard), m = z + 31, x = r() * 11 - 5.5
      if (n > 1) { add('wave', z, 0, a); path.push([m + 9, x, a + 2.8], [m - 9, x, a + 2.8]) }
      if (n < 16) aqueduct(n + 1, false)
    }
  } else if (realm === 'hades') {
    const every = 30 - 10 * hard
    for (let z = slot(3); z > end + 70; z -= every) {
      const sx = r() * 11 - 5.5, sy = 4 + r() * 8, n = 2 + Math.floor(r() * (2 + 2.5 * hard))
      path.push([z, sx, sy])
      for (let k = 0, tries = 0; k < n && tries < 30; tries++) {
        const x = r() * 15 - 7.5, y = 3 + r() * 10
        if (Math.abs(x - sx) < 4.6 && Math.abs(y - sy) < 4.4) continue
        add('soul', z + r() * 6 - 3, x, y, r() * 6.28); k++
      }
    }
  } else if (realm === 'hermes') {
    step = 17
    for (let n = 3, k = Math.floor(r() * 2); n < 15; n += 4 - 0.5 * hard, k++) {
      const m = Math.round(n)
      if (k % 2) arch(m); else aqueduct(m)
      path.push([slot(m + 2), (k % 4 < 2 ? 1 : -1) * (3 + r() * 3.5), 4 + r() * 10])
    }
  } else if (realm === 'kronos') {
    const titan = 6 + Math.floor(r() * 6), every = 46 - 15 * hard
    let s = r() > 0.5 ? 1 : -1
    for (let z = slot(3); z > end + 75; z -= every) {
      if (Math.abs(z - slot(titan)) < every * 0.75) continue
      const low = r() > 0.5, a = low ? 1.36 : 1.02 + r() * 0.08
      add('column', z, s, a)
      path.push(low ? [z, s * 1.5, 8 + r() * 3] : [z, -s * 5.8, 4])
      s = r() > 0.3 ? -s : s
    }
    const side = r() > 0.5 ? 1 : -1
    add('titan', slot(titan)); path.push([slot(titan) + 10, side * 6.1, 9], [slot(titan) - 8, side * 6.1, 9])
  }
  if (realm !== 'city' && !boss) {
    // Harpies hunt in every god's realm, in growing flocks
    for (let k = 0, flock = 1 + Math.floor(depth * 0.7 + r()); k < Math.min(7, flock); k++) flying('harpy', start - 120 - r() * (PITCH * LEG - 190), r() * 12 - 6, 4 + r() * 9)
    for (const n of [5, 11]) flying('urn', slot(n + r() * 3), r() * 11 - 5.5, 4 + r() * 8)
    for (let k = 0, s = r() > 0.5 ? 1 : -1; k < 3; k++, s = -s) add('beacon', slot(3 + k * 4) - PITCH / 2 - 5, s * 7.7)
  }
  if (part !== 'arena') path.push([end + 48, 0, 5], [end - 8, 0, 5])
  path.sort((p, q) => q[0] - p[0])
  hazards.sort((p, q) => q.z - p.z)
  for (const p of path) if (p[2] > 15 && p[0] < -110) p[2] = 15
  const first = part === 'arena' ? 12 : realm === 'city' ? 95 : 34
  for (let z = start - first; z > end + (part === 'arena' ? 0 : 40); z -= step) { const [x, y] = along(path, z); laurels.push({ z, x, y, hit: false, missed: false, pop: 0 }) }

  if (part === 'arena') return { hazards, laurels, path, end }
  const pool = GODS.filter(g => g !== realm), offer: God[] = []
  while (offer.length < 3) offer.push(pool.splice(Math.floor(r() * pool.length), 1)[0])
  add('doors', end).offer = offer
  return { hazards, laurels, path, end }
}

/** The line a perfect flight would take. */
export function along(p: Point[], z: number): [number, number] {
  let i = 0
  while (i < p.length - 2 && p[i + 1][0] > z) i++
  let t = Math.min(1, Math.max(0, (p[i][0] - z) / (p[i][0] - p[i + 1][0] || 1))); t = t * t * (3 - 2 * t)
  return [p[i][1] + (p[i + 1][1] - p[i][1]) * t, p[i][2] + (p[i + 1][2] - p[i][2]) * t]
}
