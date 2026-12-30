import type { Metadata } from 'next'
import Player from './Player'
import styles from './film.module.css'

const title = 'ANTARA, an animated film'
const description =
  'A boy who can only weave crooked frees the last piece of wind in the world. A 98 minute animated film from Antara International, Melbourne.'

export const metadata: Metadata = {
  metadataBase: new URL('https://antara-game.vercel.app'),
  title,
  description,
  openGraph: { title, description, type: 'video.movie', images: [{ url: '/film/poster.jpg', width: 1920, height: 1080 }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/film/poster.jpg'] },
}

const chapters: [string, number][] = [
  ['The coat', 0],
  ['The King who cut the wind', 300],
  ['The grey island', 427],
  ['Something in the cellar', 899],
  ['Colour', 1200],
  ['The boat called Perhaps', 1413],
  ['Running on glass', 1967],
  ['Lost parcels', 2049],
  ['The whale', 2257],
  ['The labyrinth', 2414],
  ['The three sisters', 2979],
  ['What Antara remembers', 3284],
  ['The pier', 3515],
  ['A net of knots', 3615],
  ['The nursery', 3869],
  ['The last thread', 4394],
  ['The letter', 4561],
  ['Weaving the sky', 4781],
  ['The wind comes back', 4950],
  ['Blue thread', 5343],
  ['The memorial', 5542],
]

export default function Page() {
  return (
    <main className={styles.main}>
      <h1 className={styles.title}>ANTARA</h1>
      <p className={styles.sub}>An animated film. 1 hour 38 minutes.</p>
      <Player chapters={chapters} />
      <section className={styles.story}>
        <p>
          The night before his grandfather&rsquo;s memorial, Theo rips the last coat the old tailor ever made. The power
          goes out, his grandmother lights a candle, and she tells him a story.
        </p>
        <p>
          Once there was an island where the wind had been cut out of the sky. Nothing moved, and every colour had gone
          grey. The only person who could help was a boy who had never woven a straight line in his life.
        </p>
      </section>
      <section className={styles.notes}>
        <p>
          αντάρα (antára) is a Greek word for mist and turmoil. The story, its people and its island are invented.
        </p>
        <p>
          Drawn, animated and scored in code. The voices are synthetic. Subtitles are available in the player.
        </p>
        <p>
          <a href="https://antarainternational.com">antarainternational.com</a>
        </p>
      </section>
    </main>
  )
}
