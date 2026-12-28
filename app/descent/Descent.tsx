'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { Engine, Hud } from './engine/engine'
import s from './descent.module.css'

const STEPS = ['Blockout', 'Cloth', 'Geometry', 'Character', 'Materials', 'Light', 'Fog', 'Rain', 'Reflections']

export default function Descent() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<Engine | null>(null)
  const [load, setLoad] = useState(0)
  const [error, setError] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [hud, setHud] = useState<Hud | null>(null)
  const [stage, setStage] = useState(8)
  const [workshop, setWorkshop] = useState(false)
  const ready = load >= 1

  useEffect(() => {
    const el = canvas.current!
    const q = new URLSearchParams(window.location.search)
    const capture = q.has('capture')
    const touch = window.matchMedia('(pointer: coarse)').matches
    let live = true
    let e: Engine | null = null
    const fit = () => { if (e && !capture) e.resize(el.clientWidth, el.clientHeight) }
    const hide = () => { if (!e || capture) return; if (document.hidden) e.stop(); else { e.stop(); e.start() } }
    ;(async () => {
      try {
        const { Engine: E } = await import('./engine/engine')
        await document.fonts.load("400 80px 'Cormorant Garamond'").catch(() => {})
        if (!live) return
        e = new E(el, q.has('low') || (touch && !q.has('high')))
        engine.current = e
        e.onHud = setHud
        await e.build(p => { if (live) setLoad(p) })
        if (capture) { (window as unknown as { descent: Engine }).descent = e; return }
        fit(); e.start()
      } catch (err) {
        if (live) { console.error(err); setError(true) }
      }
    })()
    window.addEventListener('resize', fit); document.addEventListener('visibilitychange', hide)
    return () => { live = false; window.removeEventListener('resize', fit); document.removeEventListener('visibilitychange', hide); e?.dispose(); engine.current = null }
  }, [])

  const act = useCallback(() => { if (playing) engine.current?.jump() }, [playing])
  const restart = useCallback(() => { engine.current?.reset() }, [])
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
      if (ev.code === 'Space' || ev.code === 'Enter') act()
      down.add(ev.code); steer()
    }
    const ku = (ev: KeyboardEvent) => { down.delete(ev.code); steer() }
    const blur = () => { down.clear(); steer() }
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('blur', blur)
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur) }
  }, [playing, act])

  // Mouse steers from the centre of the screen. Touch steers from where the finger landed.
  const origin = useRef<[number, number] | null>(null)
  const move = (ev: React.PointerEvent) => {
    const e = engine.current
    if (!e || !playing) return
    if (ev.pointerType === 'mouse') { e.steer.x = (ev.clientX / window.innerWidth - 0.5) * 3; e.steer.y = -(ev.clientY / window.innerHeight - 0.5) * 3 }
    else if (origin.current) { e.steer.x = (ev.clientX - origin.current[0]) / 60; e.steer.y = -(ev.clientY - origin.current[1]) / 60 }
  }
  const lift = (ev: React.PointerEvent) => { origin.current = null; if (engine.current && ev.pointerType !== 'mouse') engine.current.steer = { x: 0, y: 0 } }

  const phase = hud?.phase ?? 'ledge'
  return (
    <main className={s.stage}>
      <canvas ref={canvas} className={s.canvas} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}
        onPointerDown={ev => { origin.current = [ev.clientX, ev.clientY]; act() }} />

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
              <p className={s.lead}>Leap from the temple. Glide the avenue. Gather the laurels.</p>
              <button className={s.cta} onClick={() => { engine.current?.reset(); setPlaying(true) }}>Begin</button>
              <p className={s.hint}>Move the mouse, use the arrow keys, or drag a finger to steer.</p>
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

      {playing && (
        <>
          <header className={s.hud}>
            <span className={s.mark}>ANTARA</span>
            <span className={s.count} aria-label={`${hud?.rings ?? 0} of ${hud?.total ?? 0} laurels`}>{hud?.rings ?? 0}<small> / {hud?.total ?? 0} laurels</small></span>
            <span className={s.lives} aria-label={`${hud?.lives ?? 0} lives left`}>{[0, 1, 2].map(i => <i key={i} className={i < (hud?.lives ?? 0) ? s.on : ''} />)}</span>
          </header>
          <div className={s.track}><i style={{ transform: `scaleX(${hud?.progress ?? 0})` }} /></div>
          {phase === 'ledge' && <button className={s.jump} onClick={act}><b>Leap</b><span>Tap, click or press space</span></button>}
          {(phase === 'done' || phase === 'lost') && (
            <div className={s.end}>
              <h2 className={s.title}>{phase === 'done' ? 'You have arrived' : 'The wind let go'}</h2>
              <p className={s.lead}>{hud?.rings} of {hud?.total} laurels gathered</p>
              <button className={s.cta} onClick={restart}>Fly again</button>
              <Link className={s.back} href="/">Play The Edit for 30% off</Link>
              <a className={s.back} href="https://antarainternational.com" target="_blank" rel="noopener noreferrer">Shop ANTARA</a>
            </div>
          )}
          <div className={s.workshop}>
            <button className={s.toggle} aria-expanded={workshop} onClick={() => setWorkshop(w => !w)}>{workshop ? 'Close' : 'How it was built'}</button>
            {workshop && (
              <div className={s.steps}>
                {STEPS.map((n, i) => <button key={n} aria-pressed={stage === i} onClick={() => pick(i)}>{n}</button>)}
              </div>
            )}
          </div>
        </>
      )}
    </main>
  )
}
