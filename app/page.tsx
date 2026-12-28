'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import Image from 'next/image'
import Link from 'next/link'

const DIFFICULTY = {
  hard: { label: 'THE COLLECTOR', pairs: 0, time: 150, columns: 16, discount: 30, code: 'NBZANTARACJ30', shopUrl: 'https://antarainternational.com/discount/NBZANTARACJ30' },
} as const

type Difficulty = keyof typeof DIFFICULTY

interface Card {
  id: number
  pairId: number
  imageUrl: string
  isFlipped: boolean
  isMatched: boolean
}

interface LeaderboardData {
  scores: Array<{ name: string; city: string; time: number; moves: number }>
  attempts: number
  cities: Record<string, number>
}

function toRoman(n: number): string {
  if (n <= 0) return ''
  const vals = [1000,900,500,400,100,90,50,40,10,9,5,4,1]
  const syms = ['M','CM','D','CD','C','XC','L','XL','X','IX','V','IV','I']
  let result = ''
  for (let i = 0; i < vals.length; i++) {
    while (n >= vals[i]) { result += syms[i]; n -= vals[i] }
  }
  return result
}

function formatCount(n: number): string {
  if (n >= 1000) {
    const k = n / 1000
    return (k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)) + 'k'
  }
  return String(n)
}

type GameState = 'intro' | 'loading' | 'peek' | 'playing' | 'level_complete' | 'won' | 'lost'

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function generateCards(images: string[], numPairs: number): Card[] {
  const pool = images.slice(0, numPairs)
  const pairs = pool.flatMap((imageUrl, i) => [
    { id: i * 2,     pairId: i, imageUrl, isFlipped: false, isMatched: false },
    { id: i * 2 + 1, pairId: i, imageUrl, isFlipped: false, isMatched: false },
  ])
  return shuffle(pairs)
}

export default function AntaraGame() {
  const [gameState, setGameState] = useState<GameState>('intro')
  const [difficulty, setDifficulty] = useState<Difficulty>('hard')
  const [cards, setCards] = useState<Card[]>([])
  const [images, setImages] = useState<string[]>([])
  const [imageError, setImageError] = useState<string | null>(null)
  const [flippedIds, setFlippedIds] = useState<number[]>([])
  const [matchedPairs, setMatchedPairs] = useState(0)
  const [timeLeft, setTimeLeft] = useState(0)
  const [moves, setMoves] = useState(0)
  const [isChecking, setIsChecking] = useState(false)
  const [streak, setStreak] = useState(0)
  const [peekCountdown, setPeekCountdown] = useState(3)
  const [bestTime, setBestTime] = useState<number | null>(null)
  const [activePairs, setActivePairs] = useState(0)
  const [activeCols, setActiveCols] = useState(16)
  const [level, setLevel] = useState(1)
  const [levelImages, setLevelImages] = useState<string[]>([])
  const [leaderboard, setLeaderboard] = useState<LeaderboardData | null>(null)
  const [playerCity, setPlayerCity] = useState<string>('')
  const [winName, setWinName] = useState<string>('')
  const [scoreSubmitted, setScoreSubmitted] = useState(false)
  const cardsRef = useRef(cards)
  cardsRef.current = cards

  useEffect(() => {
    try {
      const stored = localStorage.getItem(`antara-best-${difficulty}`)
      setBestTime(stored ? Number(stored) : null)
    } catch { setBestTime(null) }
  }, [difficulty])

  // Fetch leaderboard whenever intro is shown
  useEffect(() => {
    if (gameState === 'intro') {
      fetch('/api/leaderboard')
        .then(r => r.json())
        .then(setLeaderboard)
        .catch(() => {})
    }
  }, [gameState])

  // Auto-detect player city via IP
  useEffect(() => {
    fetch('https://ipapi.co/json/')
      .then(r => r.json())
      .then(d => setPlayerCity(d.city || ''))
      .catch(() => {})
  }, [])

  const loadImages = useCallback(async () => {
    setGameState('loading')
    setImageError(null)
    try {
      const res = await fetch('/api/instagram')
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      if (!data.images || data.images.length < 8) throw new Error('Not enough images')
      setImages(data.images)
      setGameState('intro')
    } catch (e) {
      setImageError(String(e))
      setGameState('intro')
    }
  }, [])

  useEffect(() => { loadImages() }, [loadImages])

  const startGame = useCallback((diff: Difficulty) => {
    const cfg = DIFFICULTY[diff]
    const shuffled = shuffle(images)
    const numPairs = Math.floor(shuffled.length / 2)
    const lvl1Images = shuffled.slice(0, numPairs)
    const cols = 16
    setDifficulty(diff)
    setActivePairs(numPairs)
    setActiveCols(cols)
    setLevel(1)
    setLevelImages(shuffled) // store all shuffled images for level 2
    setCards(generateCards(lvl1Images, numPairs).map(c => ({ ...c, isFlipped: true })))
    setFlippedIds([])
    setMatchedPairs(0)
    setTimeLeft(cfg.time)
    setMoves(0)
    setIsChecking(false)
    setStreak(0)
    setPeekCountdown(3)
    setScoreSubmitted(false)
    setWinName('')
    setGameState('peek')

    // Record attempt
    fetch('/api/leaderboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'attempt', city: playerCity || 'Unknown' }),
    }).catch(() => {})
  }, [images, playerCity])

  const startLevel2 = useCallback(() => {
    const shuffled = levelImages
    const numPairs = Math.floor(shuffled.length / 2)
    const lvl2Images = shuffled.slice(numPairs)
    setLevel(2)
    setActivePairs(numPairs)
    setMatchedPairs(0)
    setCards(generateCards(lvl2Images, numPairs).map(c => ({ ...c, isFlipped: true })))
    setFlippedIds([])
    setIsChecking(false)
    setStreak(0)
    setPeekCountdown(3)
    setGameState('peek')
  }, [levelImages])

  // Peek countdown
  useEffect(() => {
    if (gameState !== 'peek') return
    if (peekCountdown <= 0) {
      setCards(prev => prev.map(c => ({ ...c, isFlipped: false })))
      setGameState('playing')
      return
    }
    const id = setTimeout(() => setPeekCountdown(p => p - 1), 1000)
    return () => clearTimeout(id)
  }, [gameState, peekCountdown])

  // Timer
  useEffect(() => {
    if (gameState !== 'playing') return
    if (timeLeft <= 0) { setGameState('lost'); return }
    const id = setInterval(() => setTimeLeft(t => t - 1), 1000)
    return () => clearInterval(id)
  }, [gameState, timeLeft])

  // Win / level-complete check
  useEffect(() => {
    const cfg = DIFFICULTY[difficulty]
    if (gameState === 'playing' && activePairs > 0 && matchedPairs === activePairs) {
      if (level === 1) {
        setGameState('level_complete')
      } else {
        setGameState('won')
        try {
          const elapsed = cfg.time - timeLeft
          const stored = localStorage.getItem(`antara-best-${difficulty}`)
          if (!stored || elapsed < Number(stored)) {
            localStorage.setItem(`antara-best-${difficulty}`, String(elapsed))
            setBestTime(elapsed)
          }
        } catch { /* ignore */ }
      }
    }
  }, [matchedPairs, gameState, difficulty, timeLeft, activePairs, level])

  const handleCardClick = useCallback((cardId: number) => {
    if (isChecking || gameState !== 'playing') return
    const card = cardsRef.current.find(c => c.id === cardId)
    if (!card || card.isFlipped || card.isMatched) return

    setCards(prev => prev.map(c => c.id === cardId ? { ...c, isFlipped: true } : c))

    setFlippedIds(prev => {
      if (prev.length >= 2) return prev
      const next = [...prev, cardId]
      if (next.length === 2) {
        setMoves(m => m + 1)
        setIsChecking(true)
        const [a, b] = next.map(id => cardsRef.current.find(c => c.id === id)!)
        if (a.pairId === b.pairId) {
          setTimeout(() => {
            setCards(all => all.map(c =>
              next.includes(c.id) ? { ...c, isMatched: true, isFlipped: true } : c
            ))
            setMatchedPairs(m => m + 1)
            setTimeLeft(t => t + 10)
            setStreak(s => s + 1)
            setFlippedIds([])
            setIsChecking(false)
          }, 400)
        } else {
          setStreak(0)
          setTimeout(() => {
            setCards(all => all.map(c =>
              next.includes(c.id) ? { ...c, isFlipped: false } : c
            ))
            setFlippedIds([])
            setIsChecking(false)
          }, 900)
        }
      }
      return next
    })
  }, [isChecking, gameState])

  const submitScore = useCallback(() => {
    if (!winName.trim()) return
    const elapsed = DIFFICULTY[difficulty].time - timeLeft
    fetch('/api/leaderboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'score',
        name: winName.trim(),
        city: playerCity || 'Unknown',
        time: elapsed,
        moves,
      }),
    })
      .then(() => setScoreSubmitted(true))
      .catch(() => setScoreSubmitted(true))
  }, [winName, playerCity, difficulty, timeLeft, moves])

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  const cfg = DIFFICULTY[difficulty]
  const hasImages = images.length >= 8

  // ── LOADING ────────────────────────────────────────────────
  if (gameState === 'loading') return (
    <div className="intro-screen">
      <div className="intro-content">
        <div className="brand-logo">ANTARA INTERNATIONAL</div>
        <div className="loading-spinner" />
        <p className="game-subtitle">Loading The Edit&hellip;</p>
      </div>
    </div>
  )

  // ── INTRO ──────────────────────────────────────────────────
  if (gameState === 'intro') return (
    <div className="intro-screen">
      <div className="intro-content">
        <div className="brand-logo">ANTARA INTERNATIONAL</div>

        {/* HIGHSCORES */}
        {leaderboard && leaderboard.scores.length > 0 && (
          <div className="leaderboard-section">
            <p className="lb-title">Highscores</p>
            {leaderboard.scores.map((s, i) => (
              <div key={i} className="lb-row">
                <span className="lb-rank">{toRoman(i + 1)}</span>
                <span className="lb-name">{s.name}</span>
                <span className="lb-city">{s.city}</span>
                <span className="lb-time">{fmt(s.time)} · {s.moves} moves</span>
              </div>
            ))}
          </div>
        )}

        <h1 className="game-title">THE EDIT</h1>
        <p className="game-subtitle">A memory challenge for those who move with intention.</p>
        {imageError && (
          <div className="error-banner">
            <p>Add your photos to the <strong>public/cards</strong> folder to play.</p>
            <button className="retry-btn" onClick={loadImages}>Retry</button>
          </div>
        )}
        <div className="game-rules">
          <p>Match all pairs to complete the challenge.</p>
          <p>Beat it in time &mdash; win 30% off your next order.</p>
        </div>

        {/* Attempts count */}
        {leaderboard && leaderboard.attempts > 0 && (
          <p className="attempts-count">
            <strong>{leaderboard.attempts.toLocaleString()}</strong> attempts made worldwide
          </p>
        )}

        {/* Attempts by city */}
        {leaderboard && Object.keys(leaderboard.cities).length > 0 && (
          <div className="cities-grid">
            {Object.entries(leaderboard.cities)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 12)
              .map(([city, count]) => (
                <span key={city} className="city-item">
                  {city}<span>{formatCount(count)}</span>
                </span>
              ))}
          </div>
        )}

        <div className="single-level-display">
          <div className="diff-btn active single-level">
            <span className="diff-name">THE COLLECTOR</span>
            <span className="diff-discount">30% OFF</span>
            <span className="diff-detail">2 levels · {images.length > 0 ? Math.floor(images.length / 2) : '—'} pairs each · +10s per match</span>
          </div>
        </div>
        {bestTime !== null && (
          <div className="best-time">Best: {fmt(bestTime)} elapsed</div>
        )}
        <button
          className="start-btn"
          onClick={() => startGame(difficulty)}
          disabled={!hasImages}
          style={!hasImages ? { opacity: 0.4, cursor: 'not-allowed' } : {}}
        >
          {hasImages ? 'BEGIN' : 'ADD PHOTOS TO PLAY'}
        </button>
        <Link className="descent-link" href="/descent">New: carry stolen fire through The Descent</Link>
      </div>
    </div>
  )

  // ── PEEK ───────────────────────────────────────────────────
  if (gameState === 'peek') return (
    <div className="peek-screen">
      <div className="peek-overlay">
        <div className="peek-message">
          <div className="brand-logo">ANTARA</div>
          <p className="peek-text">STUDY THE BOARD</p>
          <div className="peek-countdown">{peekCountdown}</div>
        </div>
      </div>
      <div className="cards-grid peek-grid" style={{ '--cols': activeCols } as React.CSSProperties}>
        {cards.map(card => (
          <div key={card.id} className="card flipped">
            <div className="card-inner">
              <div className="card-back"><span className="card-back-logo">A</span></div>
              <div className="card-front card-front-img">
                <Image src={card.imageUrl} alt="" fill sizes="15vw" className="card-photo" unoptimized />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )

  // ── LEVEL COMPLETE ─────────────────────────────────────────
  if (gameState === 'level_complete') return (
    <div className="result-screen won-screen">
      <div className="particles">
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i} className="particle" style={{ '--i': i } as React.CSSProperties} />
        ))}
      </div>
      <div className="result-content">
        <div className="brand-logo">ANTARA INTERNATIONAL</div>
        <div className="result-icon won-icon">&#10022;</div>
        <h1 className="result-title">LEVEL 1 COMPLETE.</h1>
        <p className="result-subtitle">Halfway there. Stay sharp.</p>
        <div className="win-stats">
          <div className="win-stat"><span>{fmt(timeLeft)}</span><label>Time Left</label></div>
          <div className="win-stat-divider" />
          <div className="win-stat"><span>{moves}</span><label>Moves</label></div>
        </div>
        <p className="discount-note" style={{ marginTop: '1rem' }}>Your timer carries over to Level 2</p>
        <button className="start-btn" style={{ marginTop: '1.5rem' }} onClick={startLevel2}>BEGIN LEVEL 2</button>
      </div>
    </div>
  )


  if (gameState === 'won') {
    const elapsed = cfg.time - timeLeft
    return (
      <div className="result-screen won-screen">
        <div className="particles">
          {Array.from({ length: 20 }).map((_, i) => (
            <div key={i} className="particle" style={{ '--i': i } as React.CSSProperties} />
          ))}
        </div>
        <div className="result-content">
          <div className="brand-logo">ANTARA INTERNATIONAL</div>
          <div className="result-icon won-icon">&#10022;</div>
          <h1 className="result-title">YOU PREVAILED.</h1>
          <p className="result-subtitle">Quiet confidence. Well played.</p>
          <div className="win-stats">
            <div className="win-stat"><span>{fmt(elapsed)}</span><label>Time</label></div>
            <div className="win-stat-divider" />
            <div className="win-stat"><span>{moves}</span><label>Moves</label></div>
          </div>

          {/* Score submission */}
          {!scoreSubmitted ? (
            <div className="score-form">
              <p className="score-form-title">Add to Highscores</p>
              <input
                className="score-input"
                placeholder="Your name"
                value={winName}
                onChange={e => setWinName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && submitScore()}
                maxLength={24}
                autoComplete="off"
              />
              {playerCity && (
                <p className="score-city-label">{playerCity}</p>
              )}
              <button
                className="score-submit"
                onClick={submitScore}
                disabled={!winName.trim()}
              >
                Submit
              </button>
            </div>
          ) : (
            <p className="score-submitted">✓ You&apos;re on the board</p>
          )}

          <div className="discount-block">
            <p className="discount-label">Your Reward</p>
            <p className="discount-value">{cfg.discount}% OFF — Unlocked</p>
            <p className="discount-note">Discount applied automatically at checkout &middot; Single use &middot; Valid 48 hours</p>
          </div>
          <a className="shop-btn shop-btn-reward" href={cfg.shopUrl}>
            CLAIM {cfg.discount}% OFF — SHOP NOW
          </a>
          <button className="play-again-btn" onClick={() => setGameState('intro')}>PLAY AGAIN</button>
        </div>
      </div>
    )
  }

  // ── LOST ───────────────────────────────────────────────────
  if (gameState === 'lost') return (
    <div className="result-screen lost-screen">
      <div className="result-content">
        <div className="brand-logo">ANTARA INTERNATIONAL</div>
        <div className="result-icon">&#9632;</div>
        <h1 className="result-title">TIME EXPIRED.</h1>
        <p className="result-subtitle">The disciplined return. The rest move on.</p>
        <div className="lost-progress">
          <div className="lost-progress-bar" style={{ width: `${(matchedPairs / activePairs) * 100}%` }} />
        </div>
        <p className="pairs-info">{matchedPairs} of {activePairs} pairs matched</p>
        <button className="start-btn" onClick={() => startGame(difficulty)}>TRY AGAIN</button>
        <button className="play-again-btn" onClick={() => setGameState('intro')}>BACK</button>
      </div>
    </div>
  )

  // ── PLAYING ────────────────────────────────────────────────
  const progress = matchedPairs / activePairs

  return (
    <div className="game-screen">
      <header className="game-header">
        <div className="brand-logo-sm">ANTARA</div>
        <div className="game-stats">
          <div className="level-badge">LVL {level}/2</div>
          <div className={`timer${timeLeft < 60 ? ' urgent' : ''}`}>{fmt(timeLeft)}</div>
          <div className="pairs-stat">{matchedPairs}/{activePairs}</div>
          <div className="moves-stat">{moves} moves</div>
          {streak >= 3 && <div className="streak">{streak}x</div>}
        </div>
      </header>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="cards-grid" style={{ '--cols': activeCols } as React.CSSProperties}>
        {cards.map(card => (
          <div
            key={card.id}
            className={`card${card.isFlipped || card.isMatched ? ' flipped' : ''}${card.isMatched ? ' matched' : ''}`}
            onClick={() => handleCardClick(card.id)}
          >
            <div className="card-inner">
              <div className="card-back">
                <span className="card-back-logo">A</span>
              </div>
              <div className="card-front card-front-img">
                <Image
                  src={card.imageUrl}
                  alt=""
                  fill
                  sizes="15vw"
                  className="card-photo"
                  unoptimized
                />
                {card.isMatched && <div className="card-matched-overlay" />}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
