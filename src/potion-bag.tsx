import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import type { Profile } from './domain'
import { giftAction, potionCount, potions, refreshGiftInventory, type Potion } from './daily-gift'
import { PrizeArt } from './prize-art'
import './potion-bag.css'

export function PotionBag({ owner, profile, health }: { owner: string; profile: Profile; health: number }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState<Potion>()
  const [effect, setEffect] = useState<{ potion: Potion; amount: number; id: string }>()
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const inventory = potions.map(potion => ({ potion, count: potionCount(profile.giftEvents ?? [], potion.id) }))
    .filter(entry => entry.count > 0)
  const companion = profile.petNames?.[profile.companion] || profile.companion

  async function usePotion(potion: Potion) {
    if (pending.current || (potion.effect === 'life' && health >= 100)) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const event = await giftAction(owner, 'heal', profile.companion, potion)
      const amount = event.amount ?? potion.amount
      setEffect({ potion, id: event.id, amount: potion.effect === 'life' ? Math.min(amount, 100 - health) : amount })
      dialog.current?.close()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No pudimos usar la poción.')
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <>
    <button ref={trigger} type="button" className="potion-bag-trigger" aria-label="Abrir bolsa de pociones" onClick={() => {
      setEffect(undefined)
      setSelected(undefined)
      setError('')
      dialog.current?.showModal()
      setRefreshing(true)
      void refreshGiftInventory(owner).catch(() => setError('No pudimos actualizar la bolsa. Mostramos el inventario guardado.'))
        .finally(() => setRefreshing(false))
    }}><img src="/rewards/potion-bag-0.png" alt="" draggable={false}/>{inventory.length > 0 && <span>{inventory.reduce((sum, item) => sum + item.count, 0)}</span>}</button>
    <dialog ref={dialog} className="potion-bag-drawer" aria-labelledby="potion-bag-title"
      onCancel={event => { if (busy) event.preventDefault() }} onClose={() => trigger.current?.focus()}>
      <header><span className="potion-bag-art" aria-hidden="true"><img src="/rewards/potion-bag-0.png" alt=""/><img src="/rewards/potion-bag-1.png" alt=""/></span><div><h2 id="potion-bag-title">Bolsa de pociones</h2><p>Para {companion}</p></div>
        <button type="button" className="secondary" aria-label="Cerrar bolsa" disabled={busy} onClick={() => dialog.current?.close()}><X aria-hidden="true"/></button>
      </header>
      {refreshing && inventory.length === 0 ? <p role="status">Actualizando bolsa…</p> : inventory.length === 0 ? <p>Todavía no tenés pociones. <Link to="/tienda" onClick={() => dialog.current?.close()}>Ir a la tienda</Link></p> :
        <ul>{inventory.map(({ potion, count }) => <li key={potion.id}>
          <button type="button" className="secondary potion-bag-item" data-potion-effect={potion.effect} aria-pressed={selected?.id === potion.id}
            disabled={busy || refreshing || (potion.effect === 'life' && health >= 100)} onClick={() => setSelected(potion)}>
            <PrizeArt kind={potion.effect === 'life' ? potion.art : potion.id as Extract<typeof potion.id, `gold-${string}` | `xp-${string}`>}/><span><strong>{potion.name}</strong><small>+{potion.amount} {potion.effect === 'life' ? 'de vida' : potion.effect === 'gold' ? 'de oro' : 'EXP'}{potion.effect === 'life' && health >= 100 ? ' · Vida llena' : ''}</small></span><b>×{count}</b>
          </button>
        </li>)}</ul>}
      {error && <p role="alert">{error}</p>}
      {selected && <button className="potion-bag-confirm" type="button" disabled={busy || !inventory.some(entry => entry.potion.id === selected.id)}
        onClick={() => void usePotion(selected)}>{busy ? 'Aplicando…' : 'Usar poción'}</button>}
    </dialog>
    {effect && <div key={effect.id} className="potion-scene-effect" data-effect={effect.potion.effect}>
      <span className="potion-flying"><PrizeArt kind={effect.potion.art}/></span>
      <span className="potion-particles" aria-hidden="true">{[-2,-1,0,1,2].map((spark, index) =>
        <span key={spark} style={{ left: 50 + spark * 12 + '%', animationDelay: .5 + index * .07 + 's' }}>
          {effect.potion.effect === 'life' ? '♥' : '✦'}</span>)}</span>
      <span className="potion-result" role="status">+{effect.amount} {effect.potion.effect === 'life' ? 'de vida' : effect.potion.effect === 'gold' ? 'de oro' : 'EXP'}</span>
    </div>}
  </>
}
