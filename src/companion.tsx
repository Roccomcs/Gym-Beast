import { companionStages, stageIndex } from './pet-progress'
import { petSources as sources } from './pet-species'
export { starters, companions } from './pet-species'

export { companionStages } from './pet-progress'

export function companionStage(_name: string, xp: number) {
  const index = stageIndex(xp)
  return { index, stage: companionStages[index], next: companionStages[index + 1] }
}

export function Companion({ name, xp, stage = 'adulta' }: {
  name: string; xp?: number; stage?: 'bebé' | 'joven' | 'adulta'
}) {
  const cell = xp === undefined ? (stage === 'bebé' ? 1 : stage === 'joven' ? 2 : 4) : companionStage(name, xp).index
  const species = sources[name] ?? 'dragon'
  return <span aria-hidden="true" className="dragon-stage" data-companion={name} data-form={cell} style={{
    backgroundImage: 'url(/' + species + '-stages.webp)',
    backgroundPosition: (cell % 3) * 50 + '% ' + (cell >= 3 ? '100%' : '0%'),
  }}/>
}
