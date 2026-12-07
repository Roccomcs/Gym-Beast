import type { PrizeType } from './daily-gift'

export function PrizeArt({ kind }: { kind: PrizeType }) {
  return <img className="prize-png" src={'/rewards/' + kind + '.png'} alt="" draggable={false}/>
}
