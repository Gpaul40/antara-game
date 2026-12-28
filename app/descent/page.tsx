import type { Metadata } from 'next'
import Descent from './Descent'

export const metadata: Metadata = {
  title: 'The Descent - Antara International',
  description: 'Leap from the temple and glide the avenue of Antara.',
}

export default function Page() {
  return <Descent />
}
