import type { Kind } from './realms'

/** Everything that makes the player stronger, and the four who stand in the way. */

export type BoonId = 'fire' | 'aegis' | 'dash' | 'kairos' | 'hearth' | 'skin' | 'midas' | 'hunt' | 'lyre' | 'feather'
export interface Boon {
  name: string
  /** What each level adds. For a power, the last level is its evolution. */
  levels: string[]
  /** The name a power takes once it has evolved. */
  evolved?: string
  giver: string
  css: string
}
export const BOONS: Record<BoonId, Boon> = {
  fire: { name: 'Fire', giver: 'Prometheus', css: '#ffb45e', levels: ['Throw two flames at once', 'Throw three flames at once', 'Flames burst, and hit twice as hard'], evolved: 'Phoenix' },
  aegis: { name: 'Aegis', giver: 'Athena', css: '#e8d5a3', levels: ['The shield lasts a second longer', 'The shield returns much sooner', 'Raising it shatters everything near you'], evolved: 'Gorgoneion' },
  dash: { name: 'Dash', giver: 'Hermes', css: '#ffbfa6', levels: ['Dash returns much sooner', 'Dash lasts twice as long', 'Dash through walls, arches and all'], evolved: 'Comet' },
  kairos: { name: 'Kairos', giver: 'Kronos', css: '#ff8a6b', levels: ['Time stays slow for longer', 'Kairos charges much faster', 'Powers never run out while time is slow'], evolved: 'Eternity' },
  hearth: { name: 'Hestia’s Hearth', giver: 'Hestia', css: '#ff9d7a', levels: ['Your fire burns 12% slower', 'Your fire burns 24% slower', 'Your fire burns 36% slower'] },
  skin: { name: 'Skin of Achilles', giver: 'Thetis', css: '#a9c8ff', levels: ['Hits cost 15% less fire', 'Hits cost 30% less fire', 'Hits cost 45% less fire'] },
  midas: { name: 'Hand of Midas', giver: 'Dionysus', css: '#f3cf72', levels: ['Laurels drift to you', 'Laurels drift from further away', 'Laurels cross the avenue to reach you'] },
  hunt: { name: 'Artemis’ Hunt', giver: 'Artemis', css: '#8fe6c0', levels: ['A free arrow of fire every 2 seconds', 'A free arrow every 1.3 seconds', 'A free arrow every 0.8 seconds'] },
  lyre: { name: 'Lyre of Orpheus', giver: 'Apollo', css: '#ffd98a', levels: ['Missing a laurel never breaks your chain', 'Laurels feed half as much fire again'] },
  feather: { name: 'Phoenix Feather', giver: 'Helios', css: '#ff8f4f', levels: ['When your fire dies, rise once from the ashes'] },
}
export const BOON_IDS = Object.keys(BOONS) as BoonId[]

/** Bought with laurels between runs, and kept for good. */
export type ForgeId = 'ember' | 'might' | 'bronze' | 'favour'
export const FORGE: Record<ForgeId, { name: string; what: string }> = {
  ember: { name: 'Deeper ember', what: 'Fire burns 5% slower' },
  might: { name: 'Hotter flame', what: 'Fire hits 15% harder' },
  bronze: { name: 'Bronze skin', what: 'Hits cost 6% less' },
  favour: { name: 'Divine favour', what: 'Gifts come 7% sooner' },
}
export const COSTS = [40, 80, 140, 220, 320]
export type Forge = Record<ForgeId, number>
export const UNFORGED: Forge = { ember: 0, might: 0, bronze: 0, favour: 0 }

/** What the thief becomes, one step for each boss beaten in a run. */
export const FORMS = ['Mortal', 'Hero', 'Demigod', 'Immortal', 'Olympian'] as const

export type BossId = 'talos' | 'hydra' | 'gorgon' | 'king'
export const BOSSES: { id: BossId; name: string; tip: string; rage: string; hp: number; far: number }[] = [
  { id: 'talos', name: 'Talos', tip: 'Dodge the rocks. Burn his heart', rage: 'Talos boils over', hp: 26, far: 62 },
  { id: 'hydra', name: 'The Hydra', tip: 'Burn every head', rage: 'Another head grows', hp: 58, far: 44 },
  { id: 'gorgon', name: 'Medusa', tip: 'Leave her gaze, or turn it back with Aegis', rage: 'Medusa opens her eyes', hp: 110, far: 62 },
  { id: 'king', name: 'Kronos', tip: 'Lightning, falling temples and the scythe', rage: 'Kronos breaks time', hp: 180, far: 74 },
]
export const isFoe = (k: Kind): k is BossId => k === 'talos' || k === 'hydra' || k === 'gorgon' || k === 'king'
