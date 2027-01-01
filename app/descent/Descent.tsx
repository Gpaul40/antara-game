'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { CloakId, Engine, Hud, Power } from './engine/engine'
import { REALMS, type God } from './engine/realms'
import s from './descent.module.css'

const STEPS = ['Blockout', 'Cloth', 'Geometry', 'Character', 'Materials', 'Light', 'Fog', 'Rain', 'Reflections']

const WARDROBE: { id: CloakId; name: string; colour: string; god?: God; how: string }[] = [
  { id: 'ivory', name: 'Ivory', colour: '#e9e0cf', how: '' },
  { id: 'storm', name: 'Storm', colour: '#28427a', god: 'zeus', how: 'Survive Zeus' },
  { id: 'tide', name: 'Tide', colour: '#1a7f86', god: 'poseidon', how: 'Survive Poseidon' },
  { id: 'emerald', name: 'Emerald', colour: '#157a4e', god: 'hades', how: 'Survive Hades' },
  { id: 'dawn', name: 'Dawn', colour: '#d9a08e', god: 'hermes', how: 'Survive Hermes' },
  { id: 'ember', name: 'Ember', colour: '#8a1a20', god: 'kronos', how: 'Survive Kronos' },
  { id: 'olympian', name: 'Olympian', colour: '#c8973d', how: 'Survive all five' },
]

const POWERS: { id: Power; name: string; key: string; what: string; icon: string }[] = [
  { id: 'fire', name: 'Fire', key: 'Space', what: 'Throw fire', icon: 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-2 1-4 2-5 0 2 1 3 2 3 1-3 0-6 2-10z' },
  { id: 'dash', name: 'Dash', key: 'E', what: 'Smash through', icon: 'M4 5l7 7-7 7M12 5l7 7-7 7' },
  { id: 'aegis', name: 'Aegis', key: 'Q', what: 'Block a hit', icon: 'M12 3l8 3c0 7-2 12-8 15-6-3-8-8-8-15zM12 7v10M8 11h8' },
  { id: 'kairos', name: 'Kairos', key: 'R', what: 'Slow time', icon: 'M6 3h12M6 21h12M7 3c0 5 4 6 5 9 1-3 5-4 5-9M7 21c0-5 4-6 5-9 1 3 5 4 5 9' },
]

interface Save { best: number; day: string; today: number; survived: God[]; cloak: CloakId; muted: boolean }
const BLANK: Save = { best: 0, day: '', today: 0, survived: [], cloak: 'ivory', muted: false }
const KEY = 'antara-descent'
const read = (): Save => { try { return { ...BLANK, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return BLANK } }
const write = (v: Save) => { try { localStorage.setItem(KEY, JSON.stringify(v)) } catch { /* private browsing: play on without saving */ } }
const owns = (v: Save, id: CloakId) => { const c = WARDROBE.find(w => w.id === id)!; return id === 'ivory' || (c.god ? v.survived.includes(c.god) : v.survived.length === 5) }
/** The city changes at midnight in Melbourne. */
const day = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(new Date())
const n = (v: number) => v.toLocaleString('en-AU')
const list = (g: God[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(g.map(x => REALMS[x].name))

export default function Descent() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<Engine | null>(null)
  const [load, setLoad] = useState(0)
  const [error, setError] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [hud, setHud] = useState<Hud | null>(null)
  const [stage, setStage] = useState(8)
  const [workshop, setWorkshop] = useState(false)
  const [save, setSave] = useState<Save>(BLANK)
  const [result, setResult] = useState<{ record: boolean; won: CloakId[] } | null>(null)
  const [shared, setShared] = useState('')
  const saved = useRef<Save>(BLANK)
  const ready = load >= 1

  const keep = useCallback((v: Save) => { saved.current = v; setSave(v); write(v) }, [])
  /** Banks the run: best scores, and any cloak earned on the way. */
  const settle = useCallback((h: Hud) => {
    const was = saved.current, survived = [...new Set([...was.survived, ...h.visited])], d = day()
    const now: Save = { ...was, survived, best: Math.max(was.best, h.score), day: d, today: Math.max(was.day === d ? was.today : 0, h.score) }
    keep(now); setShared('')
    setResult({ record: h.score > was.best, won: WARDROBE.filter(w => owns(now, w.id) && !owns(was, w.id)).map(w => w.id) })
  }, [keep])

  useEffect(() => {
    const el = canvas.current!
    const q = new URLSearchParams(window.location.search)
    const capture = q.has('capture')
    const touch = window.matchMedia('(pointer: coarse)').matches
    let live = true
    let e: Engine | null = null
    const fit = () => { if (e && !capture) e.resize(el.clientWidth, el.clientHeight) }
    const hide = () => { if (!e || capture) return; e.stop(); if (document.hidden) e.sound.pause(); else { e.sound.resume(); e.start() } }
    ;(async () => {
      try {
        const { Engine: E } = await import('./engine/engine')
        await document.fonts.load("400 80px 'Cormorant Garamond'").catch(() => {})
        if (!live) return
        e = new E(el, q.has('low') || (touch && !q.has('high')))
        engine.current = e
        let last = ''
        e.onHud = h => { if (h.phase === 'lost' && last !== 'lost') settle(h); last = h.phase; setHud(h) }
        const mine = read(); saved.current = mine; setSave(mine)
        e.seed = q.get('seed') ?? day(); e.sound.mute(mine.muted)
        await e.build(p => { if (live) setLoad(p) })
        if (mine.cloak !== 'ivory' && owns(mine, mine.cloak)) e.wear(mine.cloak)
        if (capture) { (window as unknown as { descent: Engine }).descent = e; return }
        fit(); e.start()
      } catch (err) {
        if (live) { console.error(err); setError(true) }
      }
    })()
    window.addEventListener('resize', fit); document.addEventListener('visibilitychange', hide)
    return () => { live = false; window.removeEventListener('resize', fit); document.removeEventListener('visibilitychange', hide); e?.dispose(); engine.current = null }
  }, [settle])

  const fly = useCallback(() => {
    const e = engine.current
    if (!e) return
    e.seed = new URLSearchParams(window.location.search).get('seed') ?? day()
    e.sound.start(); e.setStage(8, false); setStage(8); setWorkshop(false); setResult(null); e.reset(); e.steer = { x: 0, y: 0 }
  }, [])
  const act = useCallback((id: Power = 'fire') => {
    const e = engine.current
    if (!e || !playing) return
    if (e.phase === 'ledge') e.jump(); else e.power(id)
  }, [playing])
  const again = useCallback(() => { fly(); engine.current?.jump() }, [fly])
  const wear = useCallback((id: CloakId) => { engine.current?.wear(id); keep({ ...saved.current, cloak: id }) }, [keep])
  const mute = useCallback(() => { const m = !saved.current.muted; engine.current?.sound.mute(m); keep({ ...saved.current, muted: m }) }, [keep])
  const share = async () => {
    if (!hud) return
    const text = `I carried the fire ${n(hud.metres)} m${hud.visited.length ? ` through ${list(hud.visited)}` : ''} and scored ${n(hud.score)} in The Descent by ANTARA. Everyone flies the same city today.`
    const url = `${window.location.origin}/descent`
    try {
      if (navigator.share) { await navigator.share({ text, url }); return }
      await navigator.clipboard.writeText(`${text} ${url}`); setShared('Copied, ready to paste')
    } catch (err) { if ((err as Error).name !== 'AbortError') setShared('Sharing is blocked in this browser') }
  }
  const pick = useCallback((n: number) => { setStage(n); engine.current?.setStage(n) }, [])

  useEffect(() => {
    if (!playing) return
    const down = new Set<string>()
    const steer = () => {
      const e = engine.current, on = (...k: string[]) => (k.some(x => down.has(x)) ? 1 : 0)
      if (e) { e.steer.x = on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA'); e.steer.y = on('ArrowUp', 'KeyW') - on('ArrowDown', 'KeyS') }
    }
    const kd = (ev: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(ev.code)) ev.preventDefault()
      if (!ev.repeat && (ev.code === 'Space' || ev.code === 'Enter')) {
        if (engine.current?.phase === 'lost') { if (ev.target === document.body) again() } else if (!(ev.target instanceof HTMLButtonElement)) act()
      }
      const power = ({ KeyQ: 'aegis', KeyE: 'dash', KeyR: 'kairos' } as Record<string, Power>)[ev.code]
      if (power && !ev.repeat && !ev.ctrlKey && !ev.metaKey && engine.current?.phase === 'flight') act(power)
      down.add(ev.code); steer()
    }
    const ku = (ev: KeyboardEvent) => { down.delete(ev.code); steer() }
    const blur = () => { down.clear(); steer() }
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('blur', blur)
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur) }
  }, [playing, act, again])

  // Mouse steers from the centre of the screen. Touch steers from where the first finger landed.
  const origin = useRef<{ id: number; x: number; y: number; t: number; far: boolean } | null>(null)
  const move = (ev: React.PointerEvent) => {
    const e = engine.current
    if (!e || !playing) return
    if (ev.pointerType === 'mouse') { e.steer.x = (ev.clientX / window.innerWidth - 0.5) * 3; e.steer.y = -(ev.clientY / window.innerHeight - 0.5) * 3 }
    else if (origin.current?.id === ev.pointerId) {
      const o = origin.current, x = ev.clientX - o.x, y = ev.clientY - o.y
      if (Math.hypot(x, y) > 12) o.far = true
      e.steer.x = x / 60; e.steer.y = -y / 60
    }
  }
  const lift = (ev: React.PointerEvent) => {
    const o = origin.current
    if (!o || o.id !== ev.pointerId) return
    origin.current = null
    if (engine.current) engine.current.steer = { x: 0, y: 0 }
    if (ev.type === 'pointerup' && !o.far && ev.timeStamp - o.t < 220 && engine.current?.phase === 'flight') act()
  }

  // A finger down starts steering. A click, a quick tap or a second finger throws fire.
  const press = (ev: React.PointerEvent) => {
    if (ev.pointerType === 'mouse') { if (ev.button === 0) act(); return }
    const second = origin.current !== null
    if (!second) origin.current = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: ev.timeStamp, far: false }
    if (second) act()
    else if (engine.current?.phase === 'ledge') { origin.current!.far = true; act() }
  }

  const phase = hud?.phase ?? 'ledge', realm = REALMS[hud?.realm ?? 'city']
  const wardrobe = (
    <div className={s.wardrobe} role="group" aria-label="Cloak">
      {WARDROBE.map(w => {
        const mine = owns(save, w.id)
        return (
          <button key={w.id} disabled={!mine} aria-pressed={save.cloak === w.id} onClick={() => wear(w.id)} aria-label={mine ? `${w.name} cloak` : `${w.name} cloak, locked. ${w.how}`}>
            <i style={{ background: w.colour }} /><b>{w.name}</b><span>{mine ? (save.cloak === w.id ? 'Worn' : 'Wear') : w.how}</span>
          </button>
        )
      })}
    </div>
  )
  return (
    <main className={s.stage} style={{ '--fire': realm.css } as React.CSSProperties}>
      <canvas ref={canvas} className={s.canvas} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift} onPointerDown={press} />

      {!playing && (
        <div className={`${s.cover} ${ready ? s.clear : ''}`}>
          <p className={s.brand}>ANTARA INTERNATIONAL</p>
          <h1 className={s.title}>The Descent</h1>
          {error ? (
            <>
              <p className={s.lead}>This device can&rsquo;t draw the 3D city. The memory challenge works everywhere.</p>
              <Link className={s.cta} href="/">Play The Edit</Link>
            </>
          ) : ready ? (
            <>
              <p className={s.lead}>You stole fire from the gods. Carry it as far as you can.</p>
              <button className={s.cta} onClick={() => { fly(); setPlaying(true) }}>Begin</button>
              <p className={s.hint}>Move the mouse, use the arrow keys, or drag a finger to steer.</p>
              {save.best > 0 && <p className={s.hint}>Your best {n(save.best)}{save.day === day() && save.today < save.best ? `, today ${n(save.today)}` : ''}</p>}
              {save.survived.length > 0 && wardrobe}
              <Link className={s.back} href="/">Back to The Edit</Link>
            </>
          ) : (
            <>
              <p className={s.lead}>Raising the city</p>
              <div className={s.bar} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(load * 100)}><i style={{ transform: `scaleX(${load})` }} /></div>
            </>
          )}
        </div>
      )}

      {playing && hud && (
        <>
          {phase !== 'lost' && <header className={s.hud}>
            <div>
              <b className={s.score}>{n(hud.score)}</b>
              <span className={s.mult} data-on={hud.mult > 1}>&times;{hud.mult}</span>
            </div>
            <div className={s.right}>
              <span className={s.metres}>{n(hud.metres)} m</span>
              <button className={s.sound} onClick={mute}>{save.muted ? 'Sound off' : 'Sound on'}</button>
            </div>
            <div className={s.flame} data-low={hud.flame < 0.28} role="meter" aria-label="Fire" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(hud.flame * 100)}><i style={{ transform: `scaleX(${hud.flame})` }} /></div>
          </header>}

          {phase === 'ledge' && (
            <button className={s.jump} onClick={() => act()}><b>Leap</b><span>Laurels and urns feed the fire.</span><span>Use your powers to fight back.</span></button>
          )}
          {phase === 'flight' && hud.toast.id > 0 && <p key={hud.toast.id} className={`${s.toast} ${hud.toast.big ? s.big : ''}`} aria-live="polite">{hud.toast.text}</p>}
          {hud.doors && (
            <div className={s.doors}>
              {hud.doors.map(g => <p key={g} style={{ '--fire': REALMS[g].css } as React.CSSProperties}><b>{REALMS[g].name}</b><span>{REALMS[g].bargain}</span></p>)}
            </div>
          )}
          {phase === 'flight' && hud.boss !== null && (
            <div className={s.boss} role="meter" aria-label="Talos" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(hud.boss * 100)}>
              <b>Talos</b><i><em style={{ transform: `scaleX(${hud.boss})` }} /></i><span>Burn out his heart</span>
            </div>
          )}
          {phase === 'flight' && (
            <div className={s.powers} role="group" aria-label="Powers">
              {POWERS.map(p => {
                const r = hud.ready[p.id]
                return (
                  <button key={p.id} className={s.power} data-id={p.id} data-ready={r >= 1} data-active={hud.active[p.id]} data-hint={hud.hint === p.id} aria-label={`${p.name}: ${p.what}`}
                    style={{ '--k': `${r * 360}deg` } as React.CSSProperties} onPointerDown={ev => { ev.preventDefault(); act(p.id) }} onClick={ev => { if (ev.detail === 0) act(p.id) }}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={p.icon} /></svg>
                    <b>{p.name}</b><kbd>{p.key}</kbd>
                    {hud.hint === p.id && <span>{p.what}</span>}
                  </button>
                )
              })}
            </div>
          )}

          {phase === 'lost' && (
            <div className={s.end}>
              <h2 className={s.title}>{n(hud.score)}</h2>
              <p className={s.lead}>{hud.cause}, {n(hud.metres)} m from the temple.</p>
              <p className={s.hint}>{result?.record ? 'A new personal best' : `Your best is ${n(save.best)}`}</p>
              {result && result.won.length > 0 && <p className={s.won}>{result.won.map(id => WARDROBE.find(w => w.id === id)!.name).join(' and ')} cloak earned</p>}
              <button className={s.cta} onClick={again} autoFocus>Fly again</button>
              <div className={s.links}>
                <button className={s.back} onClick={share}>Share your flight</button>
                <Link className={s.back} href="/">Play The Edit for 30% off</Link>
                <a className={s.back} href="https://antarainternational.com" target="_blank" rel="noopener noreferrer">Shop ANTARA</a>
              </div>
              <p className={s.hint} role="status">{shared || 'Everyone flies the same city today. A new one opens at midnight, Melbourne time.'}</p>
              {wardrobe}
            </div>
          )}
          {phase === 'ledge' && (
            <div className={s.workshop}>
              <button className={s.toggle} aria-expanded={workshop} onClick={() => setWorkshop(w => !w)}>{workshop ? 'Close' : 'How it was built'}</button>
              {workshop && (
                <div className={s.steps}>
                  {STEPS.map((x, i) => <button key={x} aria-pressed={stage === i} onClick={() => pick(i)}>{x}</button>)}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </main>
  )
}
