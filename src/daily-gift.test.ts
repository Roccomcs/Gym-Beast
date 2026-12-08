import { expect, test } from 'vitest'
import type { Profile } from './domain'
import { dailyInterval, lastGift, potionCount, prizeChoices } from './daily-gift'
import { goods } from './shop-catalog'

const profile: Profile = { name: 'Ari', starter: 'Dragón', companion: 'Dragón', theme: 'dark',
  unit: 'kg', weekStart: 1, timezone: 'America/Buenos_Aires' }

test('excluye el personaje inicial y los premios únicos ya adquiridos', () => {
  const choices = prizeChoices({ ...profile, purchases: ['pet-tiger', 'biome:wolf', 'egg:Oso'] })
  const items = choices.flatMap(choice => choice.items.map(item => item.id))
  for (const owned of ['egg:Dragón', 'pet-tiger', 'biome:wolf', 'egg:Oso']) expect(items).not.toContain(owned)
  expect(choices.map(choice => choice.weight)).toEqual([13, 9, 4, 13, 8, 4, 4, 15, 15, 15])
  expect(prizeChoices({ ...profile, purchases: goods.map(item => item.id) }).map(choice => choice.kind))
    .toEqual(['gold-small', 'gold-medium', 'gold-large', 'xp-small', 'xp-medium', 'xp-large', 'life'])
})

test('comprar o usar una poción no vuelve a contar las siete días', () => {
  const rolled = { id: 'prize', at: 1000, companion: 'Dragón', kind: 'small' } as const
  const bought = { id: 'purchase', at: 2000, companion: 'Dragón', kind: 'potion-buy', item: 'small' } as const
  const used = { id: 'heal', at: 3000, companion: 'Dragón', kind: 'heal', item: 'small' } as const
  expect(lastGift([rolled, bought, used])?.at).toBe(1000)
  expect(potionCount([rolled, bought, used], 'small')).toBe(1)
  expect(dailyInterval).toBe(604_800_000)
})
