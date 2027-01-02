/** Reasons to fly once more: labours, Pandora's jars and their relics, the daily letters and the daily gift.
 *  Everything here is earned by playing. Nothing is sold, and nothing is taken away for missing a day. */

export type LabourId = 'laurel' | 'harpy' | 'hubris' | 'urn' | 'beacon' | 'boss' | 'metres' | 'chain' | 'evolve' | 'jar'
export type Tally = Record<LabourId, number>
export const NONE: Tally = { laurel: 0, harpy: 0, hubris: 0, urn: 0, beacon: 0, boss: 0, metres: 0, chain: 0, evolve: 0, jar: 0 }

const s = (n: number, one: string, many: string) => (n === 1 ? one : many.replace('#', String(n)))
/** `one` marks a labour that has to be done within a single flight. */
const LABOURS: Record<LabourId, { text: (n: number) => string; tiers: number[]; one?: boolean }> = {
  laurel: { text: n => `Gather ${n} laurels`, tiers: [25, 80, 150, 300] },
  harpy: { text: n => `Burn ${n} harpies`, tiers: [4, 15, 40, 90] },
  metres: { text: n => `Fly ${n.toLocaleString('en-AU')} m in one flight`, tiers: [700, 1500, 2500, 4000], one: true },
  urn: { text: n => `Take ambrosia from ${n} urns`, tiers: [4, 12, 30, 70] },
  chain: { text: n => `Reach \u00d7${n} in one flight`, tiers: [4, 6, 8, 9], one: true },
  jar: { text: n => s(n, 'Open one of Pandora\u2019s jars', 'Open # of Pandora\u2019s jars'), tiers: [1, 3, 8, 20] },
  boss: { text: n => s(n, 'Beat a boss', 'Beat # bosses'), tiers: [1, 3, 8, 20] },
  hubris: { text: n => `Skim past danger ${n} times`, tiers: [4, 15, 40, 100] },
  beacon: { text: n => `Light ${n} beacons`, tiers: [2, 8, 20, 50] },
  evolve: { text: n => s(n, 'Evolve a power', 'Evolve # powers'), tiers: [1, 3, 8, 20] },
}
const ORDER = Object.keys(LABOURS) as LabourId[]
/** The three labours under way, how often each kind has been finished, and how many in all. */
export interface Labours { active: { id: LabourId; had: number }[]; tier: Partial<Record<LabourId, number>>; done: number; next: number }
export const FIRST: Labours = { active: ORDER.slice(0, 3).map(id => ({ id, had: 0 })), tier: {}, done: 0, next: 3 }

export interface Quest { id: LabourId; text: string; need: number; had: number; pay: number }
export const quests = (l: Labours): Quest[] => l.active.map(({ id, had }) => {
  const t = l.tier[id] ?? 0, { tiers, text } = LABOURS[id], need = tiers[Math.min(t, tiers.length - 1)]
  return { id, need, text: text(need), had, pay: 20 + 15 * Math.min(t, 4) }
})
export const progress = (q: Quest, t: Tally) => Math.min(q.need, (LABOURS[q.id].one ? Math.max(q.had, t[q.id]) : q.had + t[q.id]))
/** Carries a flight's tally into the labours, and swaps each finished one for the next. */
export function advance(l: Labours, t: Tally): { labours: Labours; finished: Quest[] } {
  const qs = quests(l), finished = qs.filter(q => progress(q, t) >= q.need), tier = { ...l.tier }
  let next = l.next
  const busy = new Set<LabourId>(l.active.map(a => a.id))
  const active = qs.map(q => {
    if (!finished.includes(q)) return { id: q.id, had: progress(q, t) }
    tier[q.id] = (tier[q.id] ?? 0) + 1
    while (busy.has(ORDER[next % ORDER.length])) next++
    const id = ORDER[next++ % ORDER.length]
    busy.add(id); return { id, had: 0 }
  })
  return { labours: { active, tier, done: l.done + finished.length, next: next % ORDER.length }, finished }
}

export const RELICS = [
  { id: 'apple', name: 'Apple of the Hesperides', rarity: 0 }, { id: 'thread', name: 'Ariadne\u2019s Thread', rarity: 0 }, { id: 'sandals', name: 'Sandals of Hermes', rarity: 0 }, { id: 'bow', name: 'Bow of Odysseus', rarity: 0 },
  { id: 'mask', name: 'Mask of Agamemnon', rarity: 1 }, { id: 'helm', name: 'Helm of Hades', rarity: 1 }, { id: 'belt', name: 'Belt of Hippolyta', rarity: 1 },
  { id: 'fleece', name: 'The Golden Fleece', rarity: 2 }, { id: 'bolt', name: 'The First Thunderbolt', rarity: 2 },
] as const
export type RelicId = (typeof RELICS)[number]['id']
export const RARITY = ['Common', 'Rare', 'Legendary']

export type Prize = { kind: 'relic'; id: RelicId; again: boolean; laurels: number } | { kind: 'laurels'; laurels: number; hoard: boolean } | { kind: 'hope' }
/** What is inside a jar. The first ever opened always holds a relic. */
export function open(owned: readonly RelicId[], r: () => number = Math.random): Prize {
  const roll = owned.length ? r() : 0.2
  if (roll < 0.06) return { kind: 'laurels', laurels: 150, hoard: true }
  if (roll < 0.5) {
    // Half the time the jar makes sure it is one still missing
    const fresh = r() < 0.5 && owned.length < RELICS.length, w = RELICS.map(x => (fresh && owned.includes(x.id) ? 0 : [5, 3, 1.5][x.rarity]))
    let k = r() * w.reduce((a, b) => a + b, 0), i = 0
    while (i < w.length - 1 && (k -= w[i]) > 0) i++
    const { id, rarity } = RELICS[i], again = owned.includes(id)
    return { kind: 'relic', id, again, laurels: again ? [15, 30, 60][rarity] : 0 }
  }
  return roll < 0.8 ? { kind: 'laurels', laurels: 10 + Math.floor(r() * 5) * 5, hoard: false } : { kind: 'hope' }
}

export const WORD = 'ANTARA'
/** Laurels for finding all six letters in a day. */
export const WORD_PAY = 100
/** Laurels for each of seven days played. The days need not be in a row. */
export const DAYS = [20, 30, 40, 50, 60, 80, 150]
/** Labours for the cloak of Heracles. */
export const TWELVE = 12
