import { expect, test } from 'vitest'
import { outfitFor } from '../src/shop-catalog'

test('una compra antigua duplicada conserva un único dueño al cambiar la mascota activa', () => {
  const profile = { companion: 'Dragón', starter: 'Dragón',
    petOutfits: { Dragón: { buddy: 'pet-tiger' }, Lobo: { buddy: 'pet-tiger', biome: 'biome:wolf' } } }
  expect(outfitFor(profile, 'Dragón').map(g => g.id)).toEqual(['pet-tiger'])
  expect(outfitFor(profile, 'Lobo').map(g => g.id)).toEqual(['biome:wolf'])
  expect(outfitFor({ ...profile, companion: 'Lobo' }, 'Lobo').map(g => g.id)).toEqual(['biome:wolf'])
})

test('un objeto desequipado queda disponible para otra mascota', () => {
  const profile = { companion: 'Lobo', starter: 'Dragón',
    petOutfits: { Dragón: { buddy: null }, Lobo: { buddy: 'pet-tiger' } } }
  expect(outfitFor(profile, 'Dragón')).toEqual([])
  expect(outfitFor(profile, 'Lobo').map(g => g.id)).toEqual(['pet-tiger'])
})
