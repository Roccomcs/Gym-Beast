import { createRoot, type Root } from 'react-dom/client'
import { Companion } from '../src/companion'
import { companionStages } from '../src/pet-progress'

export type ArtSample = { id: string; name: string; stage: number }
let root: Root | undefined

// Development-only fixture served by Vite during the visual review.
export function showCompanionArt(cases: ArtSample[]) {
  if (!root) {
    const element = document.createElement('div')
    element.id = 'companion-art-preview'
    document.body.append(element)
    root = createRoot(element)
  }
  root.render(<div style={{ position: 'absolute', top: 0, left: 0, width: '100%', minHeight: '100vh', zIndex: 10000, background: '#131316', padding: 16 }}>
    <div className="art-review-sheet" style={{ display: 'grid', gridTemplateColumns: cases.length === 1 ? '1fr' : cases.length === 5 ? 'repeat(5, 1fr)' : 'repeat(6, 1fr)', gap: 8 }}>
      {cases.map(sample => <div key={sample.id} data-art-review-case={sample.id} style={{ minWidth: 0, border: '1px solid #55515d', background: '#242429', padding: 8 }}>
        <p style={{ fontSize: 13, color: '#f7ce68' }}>{sample.name} · {companionStages[sample.stage].name}</p>
        <div className="art-review-character" style={{ width: cases.length === 1 ? 352 : '100%', margin: 'auto' }}>
          <Companion name={sample.name} xp={companionStages[sample.stage].xp}/>
        </div>
      </div>)}
    </div>
  </div>)
}
