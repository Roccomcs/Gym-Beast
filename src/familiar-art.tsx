import { Companion } from './companion'
import { useId } from 'react'
import type { ShopGood } from './shop-catalog'

export function FamiliarArt({ item }: { item: ShopGood }) {
  const id = useId()
  const metal = 'url(#' + id + ')'
  const trim = item.secondary
  const ink = '#281627'
  const shine = '#fff0c8'
  if (item.art === 'fish' || item.art === 'tiger') return <Companion name={item.art === 'fish' ? 'Ajolote' : 'Tigre'} stage="bebé"/>
  if (item.id.startsWith('buddy:')) return <img className="familiar-art" src={'/familiars/' + item.art + '.webp'} alt=""/>
  let drawing
  switch (item.art) {
    case 'flame':
      drawing = <>
        <path fill={metal} d="M7 24 8 18 13 13 14 19 20 11 22 3 27 10 29 16 31 12 35 21 33 27 27 30 15 30Z"/>
        <path fill={trim} d="M12 26 15 19 18 22 23 16 27 21 30 24 26 29 16 29Z"/>
        <path d="M17 24h2m5 0h2" strokeWidth="2.5"/>
      </>
      break
    case 'moon':
      drawing = <>
        <path fill={metal} d="M23 3 16 9 14 16 17 22 24 25 32 22 37 17 35 25 28 30 17 31 8 27 5 20 6 13 12 6Z"/>
        <path fill="none" stroke={trim} d="m10 21 3 4 8 2m-5-14 5-3"/>
        <path fill={shine} d="m27 8 2-4 2 4 4 1-4 2-2 4-2-4-4-2Z"/>
      </>
      break
    case 'slime':
      drawing = <>
        <path fill={metal} d="M4 23 7 18 11 16 14 8 20 5 26 7 29 12 31 17 36 21 37 25 33 29 24 30 10 30 5 27Z"/>
        <path fill={trim} fillOpacity=".55" d="m6 25 10 3 11-1 8-3-2 5-17 1-8-2Z"/>
        <path d="M13 15 17 10 20 9" fill="none" stroke={shine}/>
        <path strokeWidth="3" d="M16 21h1m9 0h1"/>
      </>
      break
    default: return null
  }
  return <svg className="familiar-art" viewBox="0 0 40 32" aria-hidden="true" stroke={ink} strokeWidth="1.3" strokeLinejoin="round">
    <defs><linearGradient id={id} x2=".75" y2="1">
      <stop stopColor={shine}/>
      <stop offset=".24" stopColor={item.primary}/>
      <stop offset=".65" stopColor={item.primary}/>
      <stop offset="1" stopColor={trim}/>
    </linearGradient></defs>
    {drawing}
  </svg>
}
