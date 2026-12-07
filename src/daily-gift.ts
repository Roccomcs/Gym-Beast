import type { Profile } from './domain'
import { goods } from './shop-catalog'
import { api, db, local, sync } from './store'

export const dailyInterval = 24 * 60 * 60 * 1000
export const potions = [
  { id: 'small', name: 'Poción pequeña', price: 75, amount: 15, effect: 'life', art: 'small' },
  { id: 'medium', name: 'Poción mediana', price: 150, amount: 35, effect: 'life', art: 'medium' },
  { id: 'large', name: 'Poción grande', price: 400, amount: 100, effect: 'life', art: 'large' },
  { id: 'xp-small', name: 'Poción de EXP pequeña', price: 75, amount: 25, effect: 'xp', art: 'small' },
  { id: 'xp-medium', name: 'Poción de EXP mediana', price: 150, amount: 50, effect: 'xp', art: 'medium' },
  { id: 'xp-large', name: 'Poción de EXP grande', price: 400, amount: 150, effect: 'xp', art: 'large' },
] as const
export type Potion = typeof potions[number]
export type PotionId = Potion['id']
export const prizeTypes = ['gold', 'xp', 'small', 'medium', 'large', 'life', 'buddy', 'biome', 'egg'] as const
export type PrizeType = typeof prizeTypes[number]
export type GiftEvent = { id: string; at: number; companion: string; kind: PrizeType | 'heal' | 'potion-buy' | 'potion-xp'; amount?: number; item?: string }
export type GiftAction = 'claim' | 'potion-buy' | 'heal'
const weights = [34, 25, 14, 9, 6, 5, 3.5, 2.5, 1]

export function lastGift(events: GiftEvent[]) {
  return [...events].reverse().find(event => event.kind !== 'heal' && event.kind !== 'potion-xp' && event.kind !== 'potion-buy')
}

export function potionCount(events: GiftEvent[], id: PotionId) {
  return events.reduce((count, event) => count + (event.kind === id || (event.kind === 'potion-buy' && event.item === id) ? 1 :
    (event.kind === 'heal' || event.kind === 'potion-xp') && event.item === id ? -1 : 0), 0)
}

export function prizeChoices(profile: Profile) {
  const owned = new Set([...(profile.purchases ?? []), 'egg:' + (profile.starter ?? profile.companion)])
  return prizeTypes.map((kind, index) => ({
    kind, weight: weights[index], items: goods.filter(item => item.slot === kind && !owned.has(item.id)),
  })).filter(choice => !['buddy', 'biome', 'egg'].includes(choice.kind) || choice.items.length)
}

export function prizeLabel(event: GiftEvent) {
  if (event.kind === 'gold') return '+' + event.amount + ' de oro'
  if (event.kind === 'xp') return '+' + event.amount + ' EXP'
  if (event.kind === 'life') return '+' + event.amount + ' de vida'
  return goods.find(good => good.id === event.item)?.name ?? potions.find(potion => potion.id === event.kind)?.name ?? ''
}

export function localGiftDelta(profile: Profile) {
  return (profile.giftEvents ?? []).reduce((gold, event) => gold + (event.kind === 'gold' ? event.amount ?? 0 :
    event.kind === 'potion-buy' ? -(event.amount ?? 0) : 0), 0)
}

export async function giftAction(owner: string, action: GiftAction, companion: string, potion?: Potion, balance?: (profile: Profile) => Promise<number>) {
  if (owner !== local) {
    if (!api || !navigator.onLine) throw new Error('Conectate para usar el regalo diario y las pociones.')
    await sync(owner)
    const result = await api.rpc('daily_gift_action', { p_action: action, p_companion: companion, p_potion: potion?.id ?? null })
    if (result.error?.code === 'PGRST202') {
      throw new Error('El regalo diario y las pociones todavía no están habilitados para cuentas sincronizadas.')
    }
    if (result.error || !result.data) throw new Error('No pudimos confirmar el regalo o la poción. Revisá tu conexión y tu saldo.')
    void sync(owner).catch(() => undefined)
    return result.data as GiftEvent
  }
  return db.transaction('rw', db.items, async () => {
    const row = await db.items.get([owner, 'profile', 'self'])
    if (!row) throw new Error('No encontramos tu perfil.')
    const profile = row.data as Profile
    const events = profile.giftEvents ?? []
    const at = Date.now()
    const base = { id: crypto.randomUUID(), at, companion }
    let event: GiftEvent
    if (action === 'claim') {
      const last = lastGift(events)
      if (last && at - last.at < dailyInterval) throw new Error('El regalo todavía está en cuenta regresiva.')
      const choices = prizeChoices(profile)
      let ticket = Math.random() * choices.reduce((sum, choice) => sum + choice.weight, 0)
      const selected = choices.find(choice => (ticket -= choice.weight) < 0) ?? choices[0]
      event = { ...base, kind: selected.kind }
      if (selected.items.length) event.item = selected.items[Math.floor(Math.random() * selected.items.length)].id
      if (event.kind === 'gold') event.amount = 40
      if (event.kind === 'xp' || event.kind === 'life') event.amount = 25
    } else {
      if (!potion) throw new Error('Elegí una poción.')
      if (action === 'potion-buy' && (!balance || await balance(profile) < potion.price)) throw new Error('Te falta oro.')
      if (action === 'heal' && potionCount(events, potion.id) < 1) throw new Error('No te quedan pociones de ese tamaño.')
      event = { ...base, kind: action === 'heal' && potion.effect === 'xp' ? 'potion-xp' : action, item: potion.id, amount: action === 'heal' ? potion.amount : potion.price }
    }
    const purchases = action === 'claim' && event.item ? [...(profile.purchases ?? []), event.item] : profile.purchases
    await db.items.put({ ...row, version: row.version + 1, data: {
      ...profile, starter: profile.starter ?? profile.companion, purchases, giftEvents: [...events, event],
    } })
    return event
  })
}
