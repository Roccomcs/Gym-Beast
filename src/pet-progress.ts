import { dateKey, weekDates, type Schedule, type Session } from './domain'
import type { GiftEvent } from './daily-gift'
import { weekStatus } from './weekly-plan'

export const companionStages = [
  { name: 'Huevo', xp: 0 }, { name: 'Bebé', xp: 100 }, { name: 'Cría', xp: 300 },
  { name: 'Adolescente', xp: 700 }, { name: 'Adulto', xp: 1500 }, { name: 'Titán', xp: 3250 },
]

export const stageIndex = (xp: number) => companionStages.reduce((latest, stage, index) => xp >= stage.xp ? index : latest, 0)

export type PetPlan = { from: string; target: number; companion: string }
export type PetVitals = { xp: number; health: number }
export const initialVitals: PetVitals = { xp: 0, health: 100 }

type TrainingRow<T> = { id: string; data: T }
type PetReward = { session_id: string; companion?: string | null; xp: number }

export function petProgress(today: string, zone: string, companion: string, plans: PetPlan[],
  sessions: TrainingRow<Session>[], schedules: TrainingRow<Schedule>[], rewards: PetReward[], gifts: GiftEvent[] = []) {
  const pets = new Map<string, PetVitals>()
  const byId = new Map(sessions.map(row => [row.id, row.data]))
  const timeline = [...plans].sort((a, b) => a.from.localeCompare(b.from))
  const weekOf = (date: string) => weekDates(date, 1)[0]
  const todayWeek = weekOf(today)
  const first = [today, ...timeline.map(plan => plan.from), ...schedules.map(row => row.data.date)].sort()[0]
  const gains = new Map<string, { at: number; id: string; companion: string; xp: number; life: number }[]>()
  function add(date: string, gain: { at: number; id: string; companion: string; xp: number; life: number }) {
    if (date > today) return
    const week = weekOf(date)
    const items = gains.get(week) ?? []
    items.push(gain)
    gains.set(week, items)
  }
  for (const reward of rewards) {
    const session = byId.get(reward.session_id)
    if (!reward.companion || !session?.ended || session.incomplete) continue
    add(session.date || dateKey(new Date(session.started), zone), {
      at: session.ended, id: reward.session_id, companion: reward.companion, xp: reward.xp, life: 0,
    })
  }
  for (const event of gifts) {
    if (event.kind !== 'xp' && event.kind !== 'potion-xp' && event.kind !== 'life' && event.kind !== 'heal') continue
    add(dateKey(new Date(event.at), zone), {
      at: event.at, id: event.id, companion: event.companion,
      xp: ['xp', 'potion-xp'].includes(event.kind) ? event.amount ?? 0 : 0, life: ['xp', 'potion-xp'].includes(event.kind) ? 0 : event.amount ?? 0,
    })
  }

  const firstWeek = [...gains.keys(), weekOf(first)].sort()[0]
  for (let monday = firstWeek; monday <= todayWeek; monday = new Date(Date.parse(monday) + 604800000).toISOString().slice(0, 10)) {
    const orderedGains = (gains.get(monday) ?? []).sort((a,b) => a.at - b.at || a.id.localeCompare(b.id))
    for (const gain of orderedGains) {
      const current = pets.get(gain.companion) ?? initialVitals
      const xp = current.xp + gain.xp
      pets.set(gain.companion, { xp, health: stageIndex(xp) > stageIndex(current.xp) ? 100 : Math.min(100, current.health + gain.life) })
    }

    if (monday === todayWeek) break
    const status = weekStatus(monday, timeline, sessions, schedules, rewards)
    if (!status.missed) continue
    const name = status.plan?.companion ?? companion
    const current = pets.get(name) ?? initialVitals
    if (current.health === 0) continue
    const health = Math.max(0, current.health - 50)
    const xp = health === 0 ? companionStages[Math.max(0, stageIndex(current.xp) - 1)].xp : current.xp
    pets.set(name, { xp, health })
  }
  return pets
}
