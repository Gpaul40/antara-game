'use client'

import { useEffect, useRef } from 'react'
import styles from './film.module.css'

const SRC = '/film/v/index.m3u8'

function clock(s: number) {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const x = Math.floor(s % 60)
  return `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`
}

export default function Player({ chapters }: { chapters: [string, number][] }) {
  const ref = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = ref.current
    if (!video) return
    let destroy: (() => void) | undefined
    let gone = false

    import('hls.js').then(({ default: Hls }) => {
      if (gone) return
      if (Hls.isSupported()) {
        const hls = new Hls({ maxBufferLength: 40, maxMaxBufferLength: 120 })
        hls.loadSource(SRC)
        hls.attachMedia(video)
        destroy = () => hls.destroy()
      } else {
        // Safari on iPhone plays the stream natively.
        video.src = SRC
      }
    })

    return () => {
      gone = true
      destroy?.()
    }
  }, [])

  const jump = (t: number) => {
    const video = ref.current
    if (!video) return
    video.currentTime = t
    void video.play()
    video.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <>
      <video ref={ref} className={styles.video} controls playsInline preload="metadata" poster="/film/poster.jpg">
        <track kind="subtitles" src="/film/antara.vtt" srcLang="en" label="English" />
      </video>
      <ol className={styles.chapters} aria-label="Chapters">
        {chapters.map(([name, t]) => (
          <li key={t}>
            <button type="button" onClick={() => jump(t)}>
              <span>{name}</span>
              <time>{clock(t)}</time>
            </button>
          </li>
        ))}
      </ol>
    </>
  )
}
