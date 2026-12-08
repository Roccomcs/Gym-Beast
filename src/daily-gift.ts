import type { Profile } from './domain'
import { goods } from './shop-catalog'
import { api, db, local, sync } from './store'

export const dailyInterval = 7 * 24 * 60 * 60 * 1000
export const potions = [
  { id: 'small', name: 'Poción pequeña', price: 75, amount: 15, effect: 'life', art: 'small' },
  { id: 'medium', name: 'Poción mediana', price: 150, amount: 35, effect: 'life', art: 'medium' },
  { id: 'large', name: 'Poción grande', price: 400, amount: 100, effect: 'life', art: 'large' },
  { id: 'xp-small', name: 'Poción de EXP pequeña', price: 75, amount: 25, effect: 'xp', art: 'small' },
  { id: 'xp-medium', name: 'Poción de EXP mediana', price: 150, amount: 50, effect: 'xp', art: 'medium' },
  { id: 'xp-large', name: 'Poción de EXP grande', price: 400, amount: 150, effect: 'xp', art: 'large' },
  { id: 'gold-small', name: 'Poción de oro pequeña', price: 0, amount: 40, effect: 'gold', art: 'small' },
  { id: 'gold-medium', name: 'Poción de oro mediana', price: 0, amount: 80, effect: 'gold', art: 'medium' },
  { id: 'gold-large', name: 'Poción de oro grande', price: 0, amount: 160, effect: 'gold', art: 'large' },
] as const
export type Potion = typeof potions[number]
export type PotionId = Potion['id']
export const prizeTypes = ['gold-small', 'gold-medium', 'gold-large', 'xp-small', 'xp-medium', 'xp-large', 'life', 'buddy', 'biome', 'egg'] as const
export type PrizeType = typeof prizeTypes[number]
export type GiftEvent = { id: string; at: number; companion: string; kind: PrizeType | 'gold' | 'xp' | 'small' | 'medium' | 'large' | 'potion-gold' | 'heal' | 'potion-buy' | 'potion-xp'; amount?: number; item?: string }
export type GiftAction = 'claim' | 'potion-buy' | 'heal'
const weights = [13, 9, 4, 13, 8, 4, 4, 15, 15, 15]

export function lastGift(events: GiftEvent[]) {
  return [...events].reverse().find(event => event.kind !== 'potion-gold' && event.kind !== 'heal' && event.kind !== 'potion-xp' && event.kind !== 'potion-buy')
}

export function potionCount(events: GiftEvent[], id: PotionId) {
  return events.reduce((count, event) => count + (event.kind === id || (event.kind === 'potion-buy' && event.item === id) ? 1 :
    (event.kind === 'potion-gold' || event.kind === 'heal' || event.kind === 'potion-xp') && event.item === id ? -1 : 0), 0)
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
  return (profile.giftEvents ?? []).reduce((gold, event) => gold + (['gold', 'potion-gold'].includes(event.kind) ? event.amount ?? 0 :
    event.kind === 'potion-buy' ? -(event.amount ?? 0) : 0), 0)
}

async function mergeGiftEvents(owner: string, events: GiftEvent[]) {
  if (events.length === 0) return
  await db.transaction('rw', db.items, async () => {
    const row = await db.items.get([owner, 'profile', 'self'])
    if (!row) return
    const profile = row.data as Profile
    const merged = new Map((profile.giftEvents ?? []).map(event => [event.id, event]))
    for (const event of events) merged.set(event.id, event)
    if (merged.size === (profile.giftEvents ?? []).length) return
    const purchases = new Set(profile.purchases)
    for (const event of events) if (event.item && ['egg','buddy','biome'].includes(event.kind)) purchases.add(event.item)
    await db.items.put({ ...row, data: { ...profile, purchases: [...purchases],
      giftEvents: [...merged.values()].sort((a,b) => a.at - b.at || a.id.localeCompare(b.id)) } })
  })
}

export async function refreshGiftInventory(owner: string) {
  if (owner === local || !api || !navigator.onLine) return
  const { data: auth } = await api.auth.getSession()
  if (auth.session?.user.id !== owner) return
  const { data, error } = await api.rpc('sync_record', { p_kind: 'profile', p_id: 'self' })
  if (error) throw error
  await mergeGiftEvents(owner, (data?.data as Profile | undefined)?.giftEvents ?? [])
}

export async function giftAction(owner: string, action: GiftAction, companion: string, potion?: Potion, balance?: (profile: Profile) => Promise<number>) {
  if (owner !== local) {
    if (!api || !navigator.onLine) throw new Error('Conectate para usar el regalo semanal y las pociones.')
    const { data: auth } = await api.auth.getSession()
    if (auth.session?.user.id !== owner) throw new Error('Volvé a iniciar sesión para usar este premio.')
    const result = await api.rpc('daily_gift_action', { p_action: action, p_companion: companion, p_potion: potion?.id ?? null })
    if (result.error?.code === 'PGRST202') {
      throw new Error('El regalo semanal y las pociones todavía no están habilitados para cuentas sincronizadas.')
    }
    if (result.error?.message === 'Gift cooling down') {
      await refreshGiftInventory(owner).catch(() => undefined)
      throw new Error('Ya reclamaste el regalo. Revisá el contador.')
    }
    if (result.error?.message === 'Potion unavailable') {
      await refreshGiftInventory(owner).catch(() => undefined)
      throw new Error('Esa poción ya no está disponible en tu bolsa.')
    }
    if (result.error || !result.data) throw new Error('No pudimos confirmar el regalo o la poción. Revisá tu conexión y tu saldo.')
    const event = result.data as GiftEvent
    await mergeGiftEvents(owner, [event]).catch(() => undefined)
    void sync(owner).catch(() => undefined)
    return event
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
      if (event.kind === 'life') event.amount = 25
    } else {
      if (!potion) throw new Error('Elegí una poción.')
      if (action === 'potion-buy' && (!potion.price || !balance || await balance(profile) < potion.price)) throw new Error('Te falta oro.')
      if (action === 'heal' && potionCount(events, potion.id) < 1) throw new Error('No te quedan pociones de ese tamaño.')
      event = { ...base, kind: action === 'heal' && potion.effect !== 'life' ? (potion.effect === 'gold' ? 'potion-gold' : 'potion-xp') : action, item: potion.id, amount: action === 'heal' ? potion.amount : potion.price }
    }
    const purchases = action === 'claim' && event.item ? [...(profile.purchases ?? []), event.item] : profile.purchases
    await db.items.put({ ...row, version: row.version + 1, data: {
      ...profile, starter: profile.starter ?? profile.companion, purchases, giftEvents: [...events, event],
    } })
    return event
  })
}
