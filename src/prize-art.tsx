import type { PrizeType } from './daily-gift'

export function PrizeArt({ kind }: { kind: PrizeType | 'gold' | 'xp' | 'small' | 'medium' | 'large' }) {
  return <img className="prize-png" style={{ filter: kind.startsWith('xp-') ? 'hue-rotate(205deg)' : kind.startsWith('gold-') ? 'hue-rotate(45deg)' : undefined }} src={'/rewards/' + kind.replace(/^(gold|xp)-/, '') + '.png'} alt="" draggable={false}/>
}
