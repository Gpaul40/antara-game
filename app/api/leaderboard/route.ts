import { NextRequest, NextResponse } from 'next/server'
import { put, list } from '@vercel/blob'

interface Score {
  name: string
  city: string
  time: number
  moves: number
  timestamp: string
}

interface AttemptRecord {
  city: string
  timestamp: string
}

// Placeholder scores still in storage from before launch. They were not set by
// players, so they are never shown.
const PLACEHOLDER_SCORES = new Set([
  '2026-05-12T10:23:14.000Z',
  '2026-05-18T14:47:22.000Z',
  '2026-05-24T09:12:08.000Z',
  '2026-06-01T16:33:41.000Z',
  '2026-06-07T11:55:19.000Z',
])

export async function GET() {
  try {
    const [scoreBlobs, attemptBlobs] = await Promise.all([
      list({ prefix: 'scores/', limit: 100 }),
      list({ prefix: 'attempts/', limit: 1000 }),
    ])

    const stored: Score[] = await Promise.all(
      scoreBlobs.blobs.map(b => fetch(b.url, { cache: 'no-store' }).then(r => r.json()))
    )
    const scores = stored
      .filter(s => !PLACEHOLDER_SCORES.has(s.timestamp))
      .sort((a, b) => a.time - b.time)

    const attempts = attemptBlobs.blobs.length

    const cities: Record<string, number> = {}
    await Promise.all(
      attemptBlobs.blobs.map(b =>
        fetch(b.url, { cache: 'no-store' })
          .then(r => r.json())
          .then((a: AttemptRecord) => {
            if (a.city !== 'Unknown') cities[a.city] = (cities[a.city] || 0) + 1
          })
      )
    )

    return NextResponse.json({ scores: scores.slice(0, 5), attempts, cities })
  } catch (e) {
    console.error('leaderboard read failed', e)
    return NextResponse.json({ scores: [], attempts: 0, cities: {} })
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const ts = Date.now()

    if (body.type === 'attempt') {
      const city = (body.city || 'Unknown').trim()
      await put(`attempts/${ts}.json`, JSON.stringify({ city, timestamp: new Date().toISOString() }), {
        access: 'public',
        contentType: 'application/json',
      })
    } else if (body.type === 'score') {
      const { name, city, time, moves } = body
      if (name && city && typeof time === 'number' && typeof moves === 'number') {
        const score: Score = {
          name: String(name).trim().toUpperCase().slice(0, 24),
          city: String(city).trim().slice(0, 32),
          time,
          moves,
          timestamp: new Date().toISOString(),
        }
        await put(`scores/${ts}.json`, JSON.stringify(score), {
          access: 'public',
          contentType: 'application/json',
        })
      }
    }

    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
