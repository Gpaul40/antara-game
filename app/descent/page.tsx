import type { Metadata } from 'next'
import Descent from './Descent'

export const metadata: Metadata = {
  title: 'The Descent - Antara International',
  description: 'You stole fire from the gods. Carry it through the city of Antara, and choose which god to face.',
}

export default function Page() {
  return <Descent />
}
