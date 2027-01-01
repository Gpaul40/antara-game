import * as THREE from 'three'

type V = [number, number, number]

/** Collects quads into one merged geometry. Vertex colour carries baked shade. */
class Mesh3 {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = []
  quad(a: V, b: V, c: V, d: V, sh = 1, normals?: V[], uvs?: number[]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l
    const base = this.pos.length / 3
    ;[a, b, c, d].forEach((p, i) => {
      this.pos.push(...p)
      const n = normals ? normals[i] : ([nx, ny, nz] as V)
      this.nor.push(...n); this.col.push(sh, sh, sh)
      if (uvs) this.uv.push(uvs[i * 2], uvs[i * 2 + 1])
      else {
        const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz)
        if (ay > ax && ay > az) this.uv.push(p[0] / 4, p[2] / 4)
        else if (ax > az) this.uv.push(p[2] / 4, p[1] / 4)
        else this.uv.push(p[0] / 4, p[1] / 4)
      }
    })
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  /** Axis-aligned box from min to max corner. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, sh = 1, bottom = false) {
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], sh)
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], sh)
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], sh)
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], sh)
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], sh)
    if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], sh * 0.6)
  }
  /** Lathe ring stack: [radius, y] pairs, with optional fluting. */
  lathe(cx: number, cz: number, prof: [number, number][], seg: number, flute = 0, sh = 1) {
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], sl = (r0 - r1) / (Math.hypot(y1 - y0, r0 - r1) || 1)
      for (let i = 0; i < seg; i++) {
        const t0 = (i / seg) * Math.PI * 2, t1 = ((i + 1) / seg) * Math.PI * 2
        const f0 = i % 2 ? 1 - flute : 1, f1 = (i + 1) % 2 ? 1 - flute : 1
        const p = (r: number, t: number, y: number): V => [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r]
        const n = (t: number): V => [Math.cos(t), sl, Math.sin(t)]
        const s0 = sh * (f0 < 1 ? 0.62 : 1), w = Math.max(r0, r1) * Math.PI * 2 / 4
        this.quad(p(r0 * f1, t1, y0), p(r0 * f0, t0, y0), p(r1 * f0, t0, y1), p(r1 * f1, t1, y1), s0,
          flute ? undefined : [n(t1), n(t0), n(t0), n(t1)],
          [((i + 1) / seg) * w, y0 / 4, (i / seg) * w, y0 / 4, (i / seg) * w, y1 / 4, ((i + 1) / seg) * w, y1 / 4])
      }
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setIndex(this.idx)
    return g
  }
}

export interface Proto { stone: THREE.BufferGeometry; gold: THREE.BufferGeometry; glow: THREE.BufferGeometry; h: number; w: number; d: number }

/** Building kit. The facade looks down +X and sits at x = 0; the mass extends to -X. */
class Kit {
  s = new Mesh3(); g = new Mesh3(); w = new Mesh3(); n = 0
  column(x: number, z: number, y: number, h: number, r: number, sh = 1) {
    const s = this.s
    s.box(x - r * 1.4, y, z - r * 1.4, x + r * 1.4, y + r * 0.5, z + r * 1.4, sh * 0.9)
    s.lathe(x, z, [[r * 1.25, y + r * 0.5], [r * 1.05, y + r * 0.9]], 12, 0, sh * 0.9)
    s.lathe(x, z, [[r, y + r * 0.9], [r * 0.97, y + h * 0.45], [r * 0.82, y + h - r * 1.5]], 20, 0.13, sh)
    this.g.lathe(x, z, [[r * 0.86, y + h - r * 1.5], [r * 0.9, y + h - r * 1.3]], 12)
    s.lathe(x, z, [[r * 0.84, y + h - r * 1.3], [r * 1.32, y + h - r * 0.55]], 12, 0, sh)
    s.box(x - r * 1.45, y + h - r * 0.55, z - r * 1.45, x + r * 1.45, y + h, z + r * 1.45, sh, true)
  }
  /** Stepped entablature with dentils, wrapping the front edge. */
  cornice(x: number, y: number, z0: number, z1: number, back: number, sc = 1, dentil = true) {
    const s = this.s
    s.box(back, y, z0 - 0.05 * sc, x + 0.05 * sc, y + 0.5 * sc, z1 + 0.05 * sc, 0.95, true)
    s.box(back, y + 0.5 * sc, z0 - 0.2 * sc, x + 0.2 * sc, y + 0.62 * sc, z1 + 0.2 * sc, 1, true)
    if (dentil) {
      const n = Math.round((z1 - z0) / (0.55 * sc)), st = (z1 - z0) / n
      for (let i = 0; i < n; i++) s.box(x, y + 0.62 * sc, z0 + (i + 0.2) * st, x + 0.32 * sc, y + 0.86 * sc, z0 + (i + 0.75) * st, 0.92)
    }
    s.box(back, y + 0.62 * sc, z0, x, y + 0.86 * sc, z1, 0.55)
    s.box(back, y + 0.86 * sc, z0 - 0.5 * sc, x + 0.55 * sc, y + 1.08 * sc, z1 + 0.5 * sc, 1, true)
    this.g.box(back, y + 1.08 * sc, z0 - 0.56 * sc, x + 0.6 * sc, y + 1.15 * sc, z1 + 0.56 * sc, 1)
  }
  window(x: number, y: number, z: number, w: number, h: number, arch = false, hood = true) {
    const s = this.s, r = 0.32, seed = (this.n++ * 0.6180339) % 1
    // Glow pane: colour red channel holds the seed used to decide which windows are lit.
    this.w.quad([x - r, y, z + w / 2], [x - r, y, z - w / 2], [x - r, y + h, z - w / 2], [x - r, y + h, z + w / 2], seed, undefined, [0, 0, 1, 0, 1, 1, 0, 1])
    s.quad([x - r, y, z + w / 2], [x, y, z + w / 2], [x, y, z - w / 2], [x - r, y, z - w / 2], 0.8)
    s.quad([x - r, y, z - w / 2], [x, y, z - w / 2], [x, y + h, z - w / 2], [x - r, y + h, z - w / 2], 0.55)
    s.quad([x, y, z + w / 2], [x - r, y, z + w / 2], [x - r, y + h, z + w / 2], [x, y + h, z + w / 2], 0.55)
    s.quad([x - r, y + h, z - w / 2], [x, y + h, z - w / 2], [x, y + h, z + w / 2], [x - r, y + h, z + w / 2], 0.4)
    s.box(x, y - 0.18, z - w / 2 - 0.2, x + 0.22, y, z + w / 2 + 0.2, 1, true)
    s.box(x, y, z - w / 2 - 0.16, x + 0.08, y + h, z - w / 2, 1); s.box(x, y, z + w / 2, x + 0.08, y + h, z + w / 2 + 0.16, 1)
    if (arch) {
      const n = 7, R = w / 2 + 0.16
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI, b = ((i + 1) / n) * Math.PI, X = x + 0.12
        const p = (t: number, q: number): V => [X, y + h + Math.sin(t) * q * 0.8, z + Math.cos(t) * q]
        s.quad(p(b, R - 0.2), p(b, R + 0.06), p(a, R + 0.06), p(a, R - 0.2), 1)
        this.w.quad([x + 0.03, y + h, z], p(b, R - 0.2), p(a, R - 0.2), [x + 0.03, y + h, z], seed, undefined, [0.5, 0.9, 0.5, 1, 0.5, 1, 0.5, 0.9])
      }
    } else if (hood) {
      s.box(x, y + h, z - w / 2 - 0.26, x + 0.3, y + h + 0.2, z + w / 2 + 0.26, 1, true)
    }
  }
  /** Wall with window holes, built as strips so recesses are real. */
  wall(x: number, back: number, y0: number, y1: number, z0: number, z1: number, wins: { z: number; w: number }[], wy: number, wh: number, sh = 1) {
    const s = this.s, front = (a: number, b: number, c: number, d: number) => {
      if (b - a > 0.001 && d - c > 0.001) s.quad([x, a, d], [x, a, c], [x, b, c], [x, b, d], sh)
    }
    front(y0, wy, z0, z1); front(wy + wh, y1, z0, z1)
    let z = z0
    for (const w of wins) { front(wy, wy + wh, z, w.z - w.w / 2); z = w.z + w.w / 2 }
    front(wy, wy + wh, z, z1)
    s.quad([back, y0, z1], [x, y0, z1], [x, y1, z1], [back, y1, z1], sh * 0.85)
    s.quad([x, y0, z0], [back, y0, z0], [back, y1, z0], [x, y1, z0], sh * 0.85)
  }
  floor(x: number, back: number, y: number, h: number, z0: number, z1: number, n: number, w: number, wh: number, arch = false) {
    const st = (z1 - z0) / n, wins = Array.from({ length: n }, (_, i) => ({ z: z0 + (i + 0.5) * st, w }))
    const wy = y + (h - wh) * 0.42
    this.wall(x, back, y, y + h, z0, z1, wins, wy, wh)
    wins.forEach(q => this.window(x, wy, q.z, w, wh, arch))
  }
  /** Arcade: piers with real arched openings and a lit wall behind. */
  arcade(x: number, back: number, y: number, h: number, z0: number, z1: number, n: number) {
    const s = this.s, st = (z1 - z0) / n, a = st * 0.34, spring = y + h - a - 0.7, dep = 1.1
    for (let i = 0; i < n; i++) {
      const c = z0 + (i + 0.5) * st, l = c - st / 2, r = c + st / 2
      s.box(x - dep, y, l, x, spring, c - a, 1); s.box(x - dep, y, c + a, x, spring, r, 1)
      s.box(x - dep - 0.05, spring - 0.3, l, x + 0.12, spring, c - a + 0.1, 1, true)
      s.box(x - dep - 0.05, spring - 0.3, c + a - 0.1, x + 0.12, spring, r, 1, true)
      const N = 9
      for (let k = 0; k < N; k++) {
        const t0 = Math.PI * (k / N), t1 = Math.PI * ((k + 1) / N)
        const p = (t: number, X: number, R = a): V => [X, spring + Math.sin(t) * R, c + Math.cos(t) * R]
        const top = (t: number): V => [x, y + h, c + Math.cos(t) * a]
        s.quad(p(t1, x), top(t1), top(t0), p(t0, x), 1)
        s.quad(p(t0, x), p(t0, x - dep), p(t1, x - dep), p(t1, x), 0.5)
        s.quad(p(t1, x + 0.1, a), p(t1, x + 0.1, a + 0.28), p(t0, x + 0.1, a + 0.28), p(t0, x + 0.1, a), 1)
      }
      s.quad([x, spring, l + 0.001 + (st / 2 - a)], [x, spring, l], [x, y + h, l], [x, y + h, c - a], 1)
      s.quad([x, spring, r], [x, spring, c + a], [x, y + h, c + a], [x, y + h, r], 1)
      this.w.quad([x - dep - 2.2, y + 0.2, c + a * 0.5], [x - dep - 2.2, y + 0.2, c - a * 0.5], [x - dep - 2.2, y + h * 0.62, c - a * 0.5], [x - dep - 2.2, y + h * 0.62, c + a * 0.5], (i * 0.37 + 0.1) % 1, undefined, [0, 0, 1, 0, 1, 1, 0, 1])
    }
    s.box(back, y, z0, x - dep - 2.3, y + h, z1, 0.45)
    s.quad([x - dep - 2.3, y + 0.02, z1], [x, y + 0.02, z1], [x, y + 0.02, z0], [x - dep - 2.3, y + 0.02, z0], 0.5)
    s.quad([x - dep - 2.3, y + h, z0], [x, y + h, z0], [x, y + h, z1], [x - dep - 2.3, y + h, z1], 0.35)
  }
  pediment(x: number, back: number, y: number, z0: number, z1: number, h: number) {
    const s = this.s, c = (z0 + z1) / 2, A = 0.6
    s.quad([x - 0.5, y, z1], [x - 0.5, y, z0], [x - 0.5, y + h - 0.2, c], [x - 0.5, y + h - 0.2, c], 0.6)
    for (const [za, sg] of [[z0, 1], [z1, -1]] as const) {
      const o = -sg * A
      const p: V[] = [[x + 0.4, y, za + o], [x + 0.4, y + h, c], [x + 0.4, y + h + 0.45, c], [x + 0.4, y + 0.45, za + o]]
      const q = p.map(v => [back, v[1], v[2]] as V)
      if (sg > 0) {
        s.quad(p[1], p[0], p[3], p[2], 1); s.quad(p[3], q[3], q[2], p[2], 0.8); s.quad(q[0], p[0], p[1], q[1], 0.5)
      } else {
        s.quad(p[0], p[1], p[2], p[3], 1); s.quad(p[2], q[2], q[3], p[3], 0.8); s.quad(p[0], q[0], q[1], p[1], 0.5)
      }
    }
    // Relief figures and gilded ornaments
    for (let i = -3; i <= 3; i++) {
      const hh = (h - 0.6) * (1 - Math.abs(i) / 4.2)
      s.lathe(x - 0.35, c + i * (z1 - z0) * 0.105, [[0.34, y], [0.4, y + hh * 0.5], [0.2, y + hh * 0.8], [0.2, y + hh], [0, y + hh + 0.1]], 7, 0, 0.95)
    }
    for (const z of [z0 - A, c, z1 + A]) {
      const yy = z === c ? y + h + 0.45 : y + 0.45
      this.g.lathe(x, z, [[0.35, yy], [0.12, yy + 0.35], [0.42, yy + 0.8], [0, yy + 1.5]], 8)
    }
  }
  parapet(x: number, back: number, y: number, z0: number, z1: number) {
    const s = this.s, n = Math.round((z1 - z0) / 0.7), st = (z1 - z0) / n
    for (let i = 0; i < n; i++) s.lathe(x - 0.2, z0 + (i + 0.5) * st, [[0.1, y], [0.18, y + 0.3], [0.08, y + 0.8]], 6)
    s.box(x - 0.42, y + 0.8, z0, x + 0.05, y + 1, z1, 1, true)
    s.box(back, y - 0.05, z0, x, y + 0.02, z1, 0.7)
  }
  done(h: number, w: number, d: number): Proto { return { stone: this.s.build(), gold: this.g.build(), glow: this.w.build(), h, w, d } }
}

export function temple(cols = 6): Proto {
  const k = new Kit(), W = 9.6, D = 15
  for (let i = 0; i < 4; i++) k.s.box(-D, i * 0.4, -W - 0.9 + i * 0.3, 1.4 - i * 0.45, (i + 1) * 0.4, W + 0.9 - i * 0.3, 0.95)
  const y = 1.6, h = 10.5
  for (let i = 0; i < cols; i++) k.column(-0.9, -W + 1 + (i * (2 * W - 2)) / (cols - 1), y, h, 0.72)
  for (let i = 1; i < 4; i++) for (const s of [-1, 1]) k.column(-0.9 - i * 3.6, s * (W - 1), y, h, 0.72, 0.9)
  k.wall(-4.4, -D, y, y + h, -W + 2.4, W - 2.4, [{ z: 0, w: 3.4 }], y + 0.02, 7.4, 0.62)
  k.window(-4.4, y + 0.02, 0, 3.4, 7.4)
  k.g.box(-4.4, y, -2.1, -4.15, y + 7.8, -1.72); k.g.box(-4.4, y, 1.72, -4.15, y + 7.8, 2.1)
  k.cornice(0, y + h, -W, W, -D, 1.5)
  k.pediment(0, -D, y + h + 1.72, -W, W, 4)
  return k.done(18, 2 * W, D)
}
export function stoa(): Proto {
  const k = new Kit(), W = 10.2, D = 13
  k.arcade(0, -D, 0, 6.4, -W, W, 5); k.cornice(0, 6.4, -W, W, -D)
  k.floor(-1.2, -D, 7.55, 5.6, -W, W, 6, 1.3, 3, true)
  for (let i = 0; i < 7; i++) k.column(-0.5, -W + 0.6 + (i * (2 * W - 1.2)) / 6, 7.55, 5.6, 0.36)
  k.cornice(0, 13.15, -W, W, -D); k.parapet(0, -D, 14.3, -W, W)
  k.floor(-3.5, -D, 14.3, 4.2, -W + 1, W - 1, 6, 1.2, 2.2); k.cornice(-3.5, 18.5, -W + 1, W - 1, -D, 0.8)
  return k.done(20, 2 * W, D)
}
export function insula(): Proto {
  const k = new Kit(), W = 10.4, D = 13
  k.arcade(0, -D, 0, 5.6, -W, W, 6); k.cornice(0, 5.6, -W, W, -D, 0.8)
  for (let f = 0; f < 4; f++) {
    const y = 6.5 + f * 4.3
    k.floor(0, -D, y, 4, -W, W, 7, 1.25, 2.3, f === 0)
    k.s.box(-D, y + 4, -W - 0.12, 0.25, y + 4.3, W + 0.12, 1, true)
    if (f % 2) for (let i = 0; i < 3; i++) {
      const z = -W + 3 + i * 7.4
      k.s.box(0, y + 0.5, z - 1.7, 1.15, y + 0.75, z + 1.7, 1, true)
      for (let j = 0; j < 7; j++) k.g.box(1.02, y + 0.75, z - 1.6 + j * 0.52, 1.08, y + 1.6, z - 1.54 + j * 0.52)
      k.g.box(0.98, y + 1.6, z - 1.7, 1.12, y + 1.68, z + 1.7)
    }
  }
  for (const s of [-1, 0, 1]) k.s.box(-0.05, 6.5, s * (W - 0.45) - 0.4, 0.3, 23.7, s * (W - 0.45) + 0.4, 1)
  k.cornice(0, 23.7, -W, W, -D, 1.2); k.parapet(0, -D, 25.1, -W, W)
  return k.done(26, 2 * W, D)
}
export function tholos(): Proto {
  const k = new Kit(), c = -7.4
  for (let i = 0; i < 3; i++) k.s.lathe(c, 0, [[8.8 - i * 0.5, i * 0.5], [8.8 - i * 0.5, i * 0.5 + 0.5], [5, i * 0.5 + 0.5]], 32)
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2 + 0.22; k.column(c + Math.cos(a) * 6.7, Math.sin(a) * 6.7, 1.5, 10, 0.55) }
  k.s.lathe(c, 0, [[5, 1.5], [5, 11.5]], 28, 0, 0.55)
  k.w.quad([c + 5.05, 1.6, 1.3], [c + 5.05, 1.6, -1.3], [c + 5.05, 8, -1.3], [c + 5.05, 8, 1.3], 0.05, undefined, [0, 0, 1, 0, 1, 1, 0, 1])
  k.s.lathe(c, 0, [[6, 11.5], [7.4, 11.5], [7.4, 12.6], [7.9, 12.8], [7.9, 13.2], [6.4, 13.2], [6.4, 16.4], [6.8, 16.6], [6.8, 17]], 32)
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; k.s.lathe(c + Math.cos(a) * 6.5, Math.sin(a) * 6.5, [[0.22, 13.2], [0.2, 16.4]], 7) }
  const dome: [number, number][] = Array.from({ length: 9 }, (_, i) => { const t = (i / 8) * Math.PI / 2; return [6.6 * Math.cos(t), 17 + 5.6 * Math.sin(t)] })
  k.g.lathe(c, 0, dome, 32)
  k.s.lathe(c, 0, [[0.9, 22.4], [0.9, 24], [1.1, 24.1], [0, 25.6]], 12)
  return k.done(25, 17, 15)
}
export function tower(): Proto {
  const k = new Kit(), D = 12
  k.floor(0, -D, 0, 12, -8, 8, 3, 1.7, 6.5, true); k.cornice(0, 12, -8, 8, -D, 1.4)
  for (const s of [-1, 1]) k.s.box(-0.1, 0, s * 7.2 - 0.8, 0.5, 12, s * 7.2 + 0.8, 1)
  for (let f = 0; f < 4; f++) {
    const i = 1 + f * 0.75, y = 13.6 + f * 7.4, w = 8 - i
    k.floor(-i, -D + f, y, 6.4, -w, w, 4 - (f >> 1), 1.1, 3.6, f % 2 === 0)
    for (const s of [-1, 1]) k.column(-i + 0.45, s * (w - 0.6), y, 6.4, 0.45)
    k.cornice(-i + 0.5, y + 6.4, -w, w, -D + f, 0.9)
  }
  k.s.lathe(-7, 0, [[3.4, 43], [3.4, 46], [3.8, 46.2]], 20)
  k.g.lathe(-7, 0, [[3.6, 46.2], [2.6, 48.6], [0.9, 50.5], [0.25, 51], [0.2, 57], [0, 57.4]], 20)
  return k.done(50, 16, D)
}

/** Ceremonial arch that spans the avenue. Opening half-width and height are returned for collision. */
export function archGate() {
  const k = new Kit(), s = k.s, a = 5.6, spring = 9, H = 19, d = 2.2
  for (const g of [-1, 1]) {
    const z0 = g > 0 ? a : -12.4, z1 = g > 0 ? 12.4 : -a
    s.box(-d, 0, z0, d, spring, z1); s.box(-d - 0.3, 0, z0 - 0.3, d + 0.3, 1.6, z1 + 0.3, 0.9)
    s.box(-d - 0.2, spring - 0.6, z0 - 0.2, d + 0.2, spring, z1 + 0.2, 1, true)
    s.box(-d, spring, g > 0 ? a : -12.4, d, H - 3, g > 0 ? 12.4 : -a)
    for (const x of [-d - 0.5, d + 0.5]) for (const z of [z0 + 1, z1 - 1]) k.column(x, z, 1.6, H - 4.6, 0.62)
    for (const x of [-1, 1]) k.g.lathe(x * (d + 0.02), g * 9, [[1.1, 11], [1.3, 11.2], [1.1, 11.4]], 16)
  }
  const N = 16
  for (let i = 0; i < N; i++) {
    const t0 = Math.PI * i / N, t1 = Math.PI * (i + 1) / N
    const p = (t: number, x: number, R = a): V => [x, spring + Math.sin(t) * R * 1.05, Math.cos(t) * R]
    const top = (t: number, x: number): V => [x, H - 3, Math.cos(t) * a]
    s.quad(p(t1, d), top(t1, d), top(t0, d), p(t0, d)); s.quad(p(t0, -d), top(t0, -d), top(t1, -d), p(t1, -d))
    s.quad(p(t0, d), p(t0, -d), p(t1, -d), p(t1, d), 0.6)
    for (const x of [1, -1]) {
      const X = x * (d + 0.14), q: V[] = [p(t1, X), p(t1, X, a + 0.5), p(t0, X, a + 0.5), p(t0, X)]
      if (x < 0) q.reverse()
      k.g.quad(q[0], q[1], q[2], q[3])
    }
  }
  s.box(-d - 1.2, H - 3, -12.8, d + 1.2, H - 2.4, 12.8, 1, true)
  s.box(-d - 0.6, H - 2.4, -12.4, d + 0.6, H, 12.4, 0.95); s.box(-d - 1.4, H, -13, d + 1.4, H + 0.5, 13, 1, true)
  k.g.box(-d - 1.45, H + 0.5, -13.05, d + 1.45, H + 0.62, 13.05)
  return k.done(H, 25, 5)
}
/** Low aqueduct: fly over the deck or between the piers. */
export function aqueduct() {
  const k = new Kit(), s = k.s
  for (const z of [-12, -4.1, 4.1, 12]) { s.box(-1.1, 0, z - 0.9, 1.1, 6, z + 0.9); s.box(-1.3, 5.6, z - 1.1, 1.3, 6, z + 1.1, 1, true) }
  for (const [c, a] of [[-8.05, 3.05], [0, 3.2], [8.05, 3.05]]) for (let i = 0; i < 12; i++) {
    const t0 = Math.PI * i / 12, t1 = Math.PI * (i + 1) / 12
    const p = (t: number, x: number): V => [x, 6 + Math.sin(t) * a * 0.9, c + Math.cos(t) * a], T = (t: number, x: number): V => [x, 9.6, c + Math.cos(t) * a]
    s.quad(p(t1, 1.1), T(t1, 1.1), T(t0, 1.1), p(t0, 1.1)); s.quad(p(t0, -1.1), T(t0, -1.1), T(t1, -1.1), p(t1, -1.1)); s.quad(p(t0, 1.1), p(t0, -1.1), p(t1, -1.1), p(t1, 1.1), 0.55)
  }
  for (const z of [-12, -4.1, 4.1, 12]) s.box(-1.1, 6, z - 1, 1.1, 9.6, z + 1)
  s.box(-1.6, 9.6, -13, 1.6, 10, 13, 1, true); k.parapet(1.5, 1.1, 10, -13, 13); k.parapet(-1.1, -1.5, 10, -13, 13)
  return k.done(11, 26, 3)
}
/** Lamp: bronze fire bowl on a marble column. */
export function lampPost() {
  const k = new Kit()
  k.s.box(-0.5, 0, -0.5, 0.5, 0.7, 0.5); k.column(0, 0, 0.7, 3.1, 0.24)
  k.g.lathe(0, 0, [[0.2, 3.8], [0.16, 4], [0.62, 4.4], [0.7, 4.62], [0.55, 4.55], [0, 4.45]], 16)
  return k.done(4.6, 1, 1)
}
export function rostrum(): Proto {
  const k = new Kit()
  k.s.box(-14, 0, -11, -1, 30, 11, 0.8); k.cornice(0, 30, -11, 11, -14, 1.6)
  k.s.box(-14, 31.8, -11.6, 0.6, 32, 11.6, 1)
  return k.done(32, 22, 14)
}
export function cypress(): THREE.BufferGeometry {
  const m = new Mesh3(), n = 15
  const prof: [number, number][] = Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return [Math.sin(Math.pow(t, 0.55) * Math.PI) * 0.95 * (1 + (i % 2) * 0.16) + 0.04, 0.5 + t * 8.6] })
  m.lathe(0, 0, prof, 22, 0.17, 0.9)
  return m.build()
}
export function laurelRing(): THREE.BufferGeometry {
  const m = new Mesh3(), R = 1.75
  for (let i = 0; i < 40; i++) {
    if (Math.abs(i - 10) < 1) continue // small gap at the crown, like a real wreath
    const a = (i / 40) * Math.PI * 2, dir = Math.cos(a) > 0 ? 1 : -1
    for (const s of [-1, 1]) {
      const t = a + dir * 0.13, r1 = R + s * 0.36, c = Math.cos, q = Math.sin
      const P: V = [c(a) * R, q(a) * R, 0], T: V = [c(t) * r1, q(t) * r1, s * 0.1]
      const mid = a + dir * 0.09, A: V = [c(mid) * (R + s * 0.1), q(mid) * (R + s * 0.1), 0.09], B: V = [c(mid - dir * 0.07) * (R + s * 0.26), q(mid - dir * 0.07) * (R + s * 0.26), -0.09]
      m.quad(P, A, T, B); m.quad(B, T, A, P)
    }
  }
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * Math.PI * 2, b = (i + 1) / 48 * Math.PI * 2, r = 0.035
    const p = (t: number, o: number, z: number): V => [Math.cos(t) * (R + o), Math.sin(t) * (R + o), z]
    m.quad(p(a, -r, r), p(b, -r, r), p(b, r, r), p(a, r, r)); m.quad(p(a, r, -r), p(b, r, -r), p(b, -r, -r), p(a, -r, -r))
  }
  return m.build()
}
/** Hecate's crossroads: a wall across the avenue with three doors. */
export function crossroads(): Proto {
  const k = new Kit(), s = k.s, H = 9.2, d = 1.3
  for (const [a, b] of [[-13, -7.7], [-3.1, -2.3], [2.3, 3.1], [7.7, 13]]) {
    s.box(-d, 0, a, d, H, b)
    for (const x of [-d - 0.35, d + 0.35]) k.column(x, b > 4 ? a + 0.5 : a < -4 ? b - 0.5 : (a + b) / 2, 0, H, 0.42)
  }
  s.box(-d, H, -13, d, H + 1.6, 13, 0.95, true)
  k.cornice(d + 0.5, H + 1.2, -13, 13, -d - 0.5, 1.1)
  for (const c of [-5.4, 0, 5.4]) for (const x of [-d - 0.06, d + 0.06]) {
    k.g.box(x - 0.08, 0, c - 2.42, x + 0.08, H, c - 2.24); k.g.box(x - 0.08, 0, c + 2.24, x + 0.08, H, c + 2.42); k.g.box(x - 0.08, H - 0.2, c - 2.42, x + 0.08, H, c + 2.42, 1, true)
    k.g.lathe(x, c, [[0, H + 0.2], [0.5, H + 0.5], [0.5, H + 0.7], [0, H + 1]], 12)
  }
  return k.done(H + 2.6, 26, 3)
}
/** Amphora of ambrosia. */
export function urn(): Proto {
  const k = new Kit()
  k.g.lathe(0, 0, [[0.2, -1.1], [0.34, -1], [0.16, -0.85], [0.5, -0.45], [0.78, 0.15], [0.7, 0.55], [0.3, 0.8], [0.24, 1.15], [0.42, 1.3], [0.3, 1.28], [0, 1.2]], 20)
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) {
    const p = (t: number): V => [s * (0.3 + Math.sin(t) * 0.52), 0.35 + (1 - Math.cos(t)) * 0.38, 0], a = p(i / 8 * Math.PI), b = p((i + 1) / 8 * Math.PI)
    k.g.quad([a[0], a[1], -0.07], [a[0], a[1], 0.07], [b[0], b[1], 0.07], [b[0], b[1], -0.07])
  }
  return k.done(2.4, 1.6, 1.6)
}
/** Harpy's body, flying towards +Z. */
export function harpyBody(): THREE.BufferGeometry {
  const m = new Mesh3()
  m.lathe(0, 0, [[0, -1.5], [0.1, -1.2], [0.3, -0.5], [0.4, 0.1], [0.3, 0.55], [0.15, 0.75], [0.22, 0.95], [0.17, 1.2], [0.05, 1.5], [0, 1.6]], 10)
  for (let i = -2; i <= 2; i++) m.quad([i * 0.06 - 0.05, -1.2, 0], [i * 0.06 + 0.05, -1.2, 0], [i * 0.22 + 0.09, -2.4, 0], [i * 0.22 - 0.09, -2.4, 0], 0.7)
  return m.build().rotateX(Math.PI / 2)
}
/** One feathered wing, rooted at the origin and reaching sideways, its feathers hanging down and back. */
export function harpyWing(side: 1 | -1): THREE.BufferGeometry {
  const m = new Mesh3(), at = (x: number, y: number, z: number): V => [x * side, y * 0.57 + z * 0.82, z * 0.57 - y * 0.82]
  // Two overlapping rows: long flight feathers, and short coverts over the arm
  for (const [n, len, lift] of [[13, 1, 0], [11, 0.5, 0.05]]) for (let i = 0; i < n; i++) {
    const t = i / (n - 1), x = 0.1 + t * 1.9, z = 0.3 + Math.sin(t * 2.4) * 0.5, l = (0.95 + Math.sin(t * 2.3 + 0.3) * 0.75) * len, a = t * t * 1.25, y = lift + 0.006 * i
    const dx = Math.sin(a) * l, dz = -Math.cos(a) * l, wx = Math.cos(a) * 0.14, wz = Math.sin(a) * 0.14, g = 0.72 + 0.28 * (i % 2)
    m.quad(at(x - wx, y, z - wz), at(x + wx, y, z + wz), at(x + dx * 0.8 + wx, y, z + dz * 0.8 + wz), at(x + dx * 0.8 - wx, y, z + dz * 0.8 - wz), g)
    m.quad(at(x + dx * 0.8 - wx, y, z + dz * 0.8 - wz), at(x + dx * 0.8 + wx, y, z + dz * 0.8 + wz), at(x + dx, y, z + dz), at(x + dx, y, z + dz), g)
  }
  return m.build()
}
/** A serpent's head looking along +Z, jaws apart. */
export function serpent(): THREE.BufferGeometry {
  const m = new Mesh3()
  // Cross-sections from the neck to the snout: z, half width, top, bottom
  const skull: [number, number, number, number][] = [[-1.1, 0.62, 0.55, -0.55], [-0.5, 0.95, 0.72, -0.4], [0.1, 1.02, 0.78, -0.22], [0.6, 0.78, 0.58, -0.12], [1.3, 0.56, 0.34, -0.1], [2, 0.5, 0.3, -0.12], [2.4, 0.3, 0.1, -0.16]]
  const jaw: [number, number, number, number][] = [[-0.5, 0.8, -0.3, -0.85], [0.3, 0.74, -0.55, -1.15], [1.1, 0.5, -0.92, -1.35], [1.8, 0.36, -1.2, -1.5], [2.05, 0.15, -1.32, -1.46]]
  const shell = (rows: [number, number, number, number][], sh: number) => {
    const n = 12, ring = ([z, w, hi, lo]: [number, number, number, number]) => Array.from({ length: n + 1 }, (_, i): V => { const a = i / n * Math.PI * 2, s = Math.sin(a); return [Math.cos(a) * w, (hi + lo) / 2 + Math.sign(s) * Math.pow(Math.abs(s), 0.75) * (hi - lo) / 2, z] })
    for (let k = 0; k < rows.length - 1; k++) { const a = ring(rows[k]), b = ring(rows[k + 1]); for (let i = 0; i < n; i++) m.quad(a[i], a[i + 1], b[i + 1], b[i], sh * (i % 2 ? 1 : 0.8)) }
    const end = ring(rows[rows.length - 1]); for (let i = 0; i < n / 2; i++) m.quad(end[i], end[i + 1], end[n - i - 1], end[n - i], sh * 0.8)
  }
  shell(skull, 1); shell(jaw, 0.75)
  // Dark throat between the jaws
  m.quad([-0.7, -0.15, 0.2], [0.7, -0.15, 0.2], [0.6, -0.9, 0.2], [-0.6, -0.9, 0.2], 0.05)
  for (const s of [-1, 1]) {
    // Brow ridge, fangs, and a frill of spines swept back
    m.quad([s * 0.5, 0.72, 0.9], [s * 0.95, 0.5, 0.75], [s * 1.15, 0.78, -0.5], [s * 0.5, 0.98, -0.4], 1.2)
    for (const [x, z, l] of [[0.4, 1.95, 0.75], [0.52, 1.45, 0.45], [0.6, 1, 0.35]]) for (const r of [0, 1.57]) { const c = Math.cos(r) * 0.09, d = Math.sin(r) * 0.09; m.quad([s * x - c, -0.1, z - d], [s * x + c, -0.1, z + d], [s * x, -0.1 - l, z], [s * x, -0.1 - l, z], 2.4) }
    for (let k = 0; k < 4; k++) { const a = 0.05 + k * 0.42, c = Math.cos(a) * s, d = Math.sin(a), l = 2.1 - Math.abs(k - 1.4) * 0.3; m.quad([0.7 * c, 0.55 * d, -0.5], [0.9 * c, 0.75 * d + 0.1, -0.15], [l * c, l * d, -1.5], [l * c, l * d, -1.5], 1.1); m.quad([0.8 * c, 0.65 * d, -0.4], [0.62 * Math.cos(a + 0.42) * s, 0.65 * Math.sin(a + 0.42), -0.4], [l * 0.72 * Math.cos(a + 0.2) * s, l * 0.72 * Math.sin(a + 0.2), -1.2], [l * c, l * d, -1.5], 0.5) }
  }
  return m.build()
}
/** One scaled ring of a serpent's neck, along Z. */
export function coil(): THREE.BufferGeometry {
  const m = new Mesh3()
  m.lathe(0, 0, [[0.66, -0.62], [0.96, -0.5], [0.9, 0], [0.7, 0.62]], 16, 0.16)
  return m.build().rotateX(Math.PI / 2)
}
/** A free column, base at the origin, ready to topple. */
export function pillar(): Proto {
  const k = new Kit()
  k.column(0, 0, 0, 22, 1)
  return k.done(22, 2, 2)
}
/** A breaking wave of unit height that spans the avenue and curls towards +Z. */
export function wave(): THREE.BufferGeometry {
  const prof = [[-7, 0], [-4.6, 0.16], [-2.8, 0.42], [-1.5, 0.72], [-0.5, 0.94], [0.5, 1], [1.35, 0.93], [1.75, 0.8], [1.5, 0.74], [0.9, 0.78], [0.3, 0.66], [0.1, 0.45], [0.35, 0.22], [1.1, 0.05], [2.4, 0]]
  const n = 44, pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = []
  prof.forEach(([z, y], j) => { for (let i = 0; i <= n; i++) {
    const x = (i / n - 0.5) * 27, w = Math.sin(i * 0.9 + j * 0.4) * 0.16 + Math.sin(i * 0.37) * 0.3, foam = j >= 4 && j <= 9 ? 0.55 + 0.45 * Math.abs(Math.sin(i * 2.3 + j * 1.7)) : 0.1 + 0.08 * Math.abs(Math.sin(i * 1.3 + j))
    pos.push(x, y * (1 + Math.sin(i * 0.61) * 0.05), z + w); col.push(foam * 0.8, foam * 0.97, foam); uv.push(i / 4, j / 4)
  } })
  for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; idx.push(a, b, a + 1, a + 1, b, b + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx); g.computeVertexNormals()
  return g
}
