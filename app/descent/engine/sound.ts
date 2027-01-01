import type { RealmId } from './realms'

// Greek Dorian on D, rising two octaves: each laurel in a chain plays the next string
const SCALE = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 17, 19, 21, 22, 24]
const ROOT: Record<RealmId, number> = { city: 0, zeus: 5, poseidon: -2, hades: -5, hermes: 7, kronos: -7 }

/** All sound is synthesised here: a lyre, frame drums, wind and thunder. */
export class Sound {
  private c: AudioContext | null = null
  private out!: GainNode; private wet!: GainNode; private wind!: GainNode; private windF!: BiquadFilterNode; private drone: OscillatorNode[] = []; private droneG!: GainNode
  private lyre!: AudioBuffer; private noise!: AudioBuffer
  private beat = 0; private next = 0; private root = 0; private silent = false

  /** Browsers only allow sound after a tap, so this runs from the Begin button. */
  start() {
    if (this.c) { void this.c.resume(); return }
    const c = this.c = new AudioContext()
    this.out = c.createGain(); this.out.gain.value = this.silent ? 0 : 0.7
    const comp = c.createDynamicsCompressor(); this.out.connect(comp).connect(c.destination)
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const n = this.noise.getChannelData(0); for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1
    // One plucked string at 293.66 Hz (Karplus-Strong), repitched for the rest
    const len = c.sampleRate * 1.8, N = Math.round(c.sampleRate / 293.66); this.lyre = c.createBuffer(1, len, c.sampleRate)
    const d = this.lyre.getChannelData(0); for (let i = 0; i < N; i++) d[i] = (Math.random() * 2 - 1) * 0.6
    for (let i = N; i < len; i++) d[i] = (d[i - N] + d[Math.max(0, i - N - 1)]) * 0.498
    const hall = c.createConvolver(), ir = c.createBuffer(2, c.sampleRate * 2.6, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.2) }
    hall.buffer = ir; this.wet = c.createGain(); this.wet.gain.value = 0.35; this.wet.connect(hall).connect(this.out)
    const w = c.createBufferSource(); w.buffer = this.noise; w.loop = true
    this.windF = c.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.Q.value = 0.7; this.wind = c.createGain(); this.wind.gain.value = 0
    w.connect(this.windF).connect(this.wind).connect(this.out); w.start()
    this.droneG = c.createGain(); this.droneG.gain.value = 0.05; const lp = c.createBiquadFilter(); lp.frequency.value = 420; this.droneG.connect(lp).connect(this.out)
    for (const f of [73.42, 110, 146.83]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = f % 9; o.connect(this.droneG); o.start(); this.drone.push(o) }
    this.next = c.currentTime + 0.1
  }
  mute(m: boolean) { this.silent = m; if (this.c) this.out.gain.setTargetAtTime(m ? 0 : 0.7, this.c.currentTime, 0.05) }
  pause() { void this.c?.suspend() }
  resume() { void this.c?.resume() }
  dispose() { void this.c?.close(); this.c = null }

  private hiss(t: number, len: number, gain: number, type: BiquadFilterType, from: number, to: number) {
    const c = this.c!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise; f.type = type; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len)
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len)
    s.connect(f).connect(g); g.connect(this.out); g.connect(this.wet); s.start(t, Math.random()); s.stop(t + len)
  }
  private drum(t: number, f: number, gain: number, len = 0.32) {
    const c = this.c!, o = c.createOscillator(), g = c.createGain()
    o.frequency.setValueAtTime(f * 1.9, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06)
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + len)
    o.connect(g); g.connect(this.out); g.connect(this.wet); o.start(t); o.stop(t + len)
  }
  private string(semi: number, gain: number, at = 0) {
    const c = this.c!, s = c.createBufferSource(), g = c.createGain()
    s.buffer = this.lyre; s.playbackRate.value = Math.pow(2, semi / 12); g.gain.value = gain
    s.connect(g); g.connect(this.out); g.connect(this.wet); s.start(c.currentTime + at)
  }

  /** Called every frame: wind follows speed, and the drums thicken as the multiplier climbs. */
  tick(speed: number, mult: number, flying: boolean, still: boolean) {
    const c = this.c; if (!c || c.state !== 'running') return
    const t = c.currentTime, k = Math.min(1, speed / 45)
    this.wind.gain.setTargetAtTime((flying ? 0.05 + 0.22 * k * k : 0.03) * (still ? 0.3 : 1), t, 0.15); this.windF.frequency.setTargetAtTime(still ? 180 : 260 + 900 * k, t, 0.15)
    if (this.next < t - 0.3) this.next = t
    while (this.next < t + 0.12) {
      const b = this.beat++ % 8, at = Math.max(t, this.next)
      if (flying) {
        if (b === 0 || b === 3 || (b === 6 && mult > 2)) this.drum(at, 58, b ? 0.42 : 0.6)
        if (mult > 1 && (b === 2 || b === 5)) this.drum(at, 150, 0.16, 0.14)
        if (mult > 3 && b % 2) this.hiss(at, 0.05, 0.09, 'highpass', 6000, 7000)
        if (mult > 5) this.drum(at, 200 + (b % 3) * 40, 0.09, 0.09)
      }
      this.next += (still ? 0.42 : 0.2) - Math.min(0.03, mult * 0.004)
    }
  }
  laurel(chain: number) { if (this.c) { const s = SCALE[Math.min(SCALE.length - 1, chain % 24)]; this.string(s + this.root, 0.5); if (chain && chain % 5 === 0) this.string(s + this.root + 7, 0.35, 0.07) } }
  hubris() { if (this.c) this.hiss(this.c.currentTime, 0.35, 0.3, 'bandpass', 500, 3200) }
  cast() { if (this.c) { this.hiss(this.c.currentTime, 0.28, 0.32, 'bandpass', 2600, 380); this.drum(this.c.currentTime, 90, 0.3, 0.16) } }
  smash(big: boolean) { if (this.c) { this.drum(this.c.currentTime, big ? 46 : 110, big ? 0.8 : 0.4, big ? 0.6 : 0.2); this.hiss(this.c.currentTime, big ? 0.7 : 0.22, 0.35, 'highpass', 3800, 900); this.string(this.root + (big ? 7 : 12), 0.3) } }
  aegis() { if (this.c) [0, 7, 14].forEach((s, i) => this.string(s + this.root, 0.35, i * 0.03)) }
  dash() { if (this.c) this.hiss(this.c.currentTime, 0.7, 0.5, 'bandpass', 300, 2800) }
  gift() { if (this.c) [0, 7, 12, 16, 19, 24].forEach((s, i) => this.string(s + this.root, 0.42, i * 0.07)) }
  evolve() { if (this.c) { const t = this.c.currentTime; this.hiss(t, 1.8, 0.45, 'bandpass', 180, 5200); this.drum(t, 36, 1, 1.3); [0, 7, 12, 19, 24, 28, 31].forEach((s, i) => this.string(s + this.root, 0.4, 0.1 + i * 0.09)) } }
  roar() { if (this.c) { const t = this.c.currentTime; this.hiss(t, 1.5, 0.6, 'lowpass', 1100, 70); this.drum(t, 30, 1, 1.4); [-12, -11, -6].forEach(s => this.string(s + this.root, 0.5)) } }
  aim() { if (this.c) this.hiss(this.c.currentTime, 0.9, 0.2, 'bandpass', 700, 4200) }
  denied() { if (this.c) this.drum(this.c.currentTime, 120, 0.12, 0.08) }
  hit() { if (this.c) { this.drum(this.c.currentTime, 42, 1, 0.7); this.hiss(this.c.currentTime, 0.4, 0.5, 'lowpass', 1800, 120) } }
  thunder() { if (this.c) { this.hiss(this.c.currentTime, 0.12, 0.35, 'highpass', 3000, 900); this.hiss(this.c.currentTime + 0.03, 1.5, 0.45, 'lowpass', 700, 60) } }
  fall() { if (this.c) { this.drum(this.c.currentTime, 34, 0.9, 0.9); this.hiss(this.c.currentTime, 0.9, 0.4, 'lowpass', 900, 80) } }
  kairos(on: boolean) { if (this.c) for (let i = 0; i < 4; i++) this.string((on ? [0, 7, 12, 19] : [12, 7, 3, 0])[i] + this.root, 0.3, i * 0.06) }
  realm(id: RealmId) {
    this.root = ROOT[id]; const c = this.c; if (!c) return
    this.drone.forEach((o, i) => o.frequency.setTargetAtTime([73.42, 110, 146.83][i] * Math.pow(2, this.root / 12), c.currentTime, 0.4))
    this.hiss(c.currentTime, 1.3, 0.4, 'bandpass', 200, 2600); this.drum(c.currentTime, 38, 0.9, 1.1)
    ;[0, 3, 7, 12].forEach((s, i) => this.string(s + this.root, 0.35, 0.05 * i))
  }
  dies() { if (this.c) [12, 10, 7, 3, 0].forEach((s, i) => this.string(s + this.root - 12, 0.4, i * 0.16)) }
}
