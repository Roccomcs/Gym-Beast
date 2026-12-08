import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { X } from 'lucide-react'
import type { Profile } from './domain'
import { dailyInterval, giftAction, lastGift, prizeChoices, prizeLabel, type GiftEvent } from './daily-gift'
import { Companion } from './companion'
import { FamiliarArt } from './familiar-art'
import { biomeArt, goods } from './shop-catalog'
import { PrizeArt } from './prize-art'
import './daily-gift.css'

const colors = { 'gold-small': "#805329", 'gold-medium': "#935f27", 'gold-large': "#734b21", 'xp-small': "#284766", 'xp-medium': "#294c78", 'xp-large': "#34447a", gold:'#8b4d24', xp:'#284c77', small:'#623248', medium:'#79324c', large:'#5c243c',
  life:'#912e52', buddy:'#305c60', biome:'#284875', egg:'#594282' }
const labels = { 'gold-small': "Poción de oro pequeña", 'gold-medium': "Poción de oro mediana", 'gold-large': "Poción de oro grande", 'xp-small': "Poción de EXP pequeña", 'xp-medium': "Poción de EXP mediana", 'xp-large': "Poción de EXP grande", gold: 'Oro', xp: 'EXP', life: 'Vida', small: 'Poción pequeña', medium: 'Poción mediana', large: 'Poción grande',
  buddy: 'Familiar', biome: 'Bioma', egg: 'Personaje' }

export function DailyGift({ owner, profile }: { owner: string; profile: Profile }) {
  const modal = useRef<HTMLDialogElement>(null)
  const giftButton = useRef<HTMLButtonElement>(null)
  const busy = useRef(false)
  const timeout = useRef<number | undefined>(undefined)
  const [now, setNow] = useState(Date.now)
  const [won, setWon] = useState<GiftEvent>()
  const [message, setMessage] = useState('')
  const [spinning, setSpinning] = useState(false)
  const [angle, setAngle] = useState(0)
  const [duration, setDuration] = useState(0)
  const drag = useRef<{ id: number; last: number; at: number; angle: number; speed: number } | null>(null)
  const [wheel, setWheel] = useState(() => prizeChoices(profile))
  const prizeItem = goods.find(item => item.id === won?.item)
  const previous = lastGift(profile.giftEvents ?? [])
  const last = Math.max(previous?.at ?? 0, won?.at ?? 0)
  const remaining = Math.max(0, Math.ceil((last + dailyInterval - now) / 1000))
  const days = Math.floor(remaining / 86400)
  const clock = (days ? days + 'd ' : '') + [Math.floor(remaining / 3600) % 24, Math.floor(remaining / 60) % 60, remaining % 60]
    .map(value => String(value).padStart(2, '0')).join(':')
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const timer = window.setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [])
  useEffect(() => () => window.clearTimeout(timeout.current), [])
  function open() {
    setWheel(prizeChoices(profile))
    setDuration(0)
    setAngle(0)
    setWon(undefined)
    setMessage('')
    modal.current?.showModal()
  }
  async function spin(origin: number, velocity: number) {
    if (busy.current || remaining) return
    busy.current = true
    setSpinning(true)
    setMessage('')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const direction = velocity < 0 ? -1 : 1
    const lead = reduced ? origin : origin + direction * 270
    if (!reduced) {
      setDuration(700)
      setAngle(lead)
    }
    try {
      const [event] = await Promise.all([
        giftAction(owner, 'claim', profile.companion),
        new Promise(resolve => window.setTimeout(resolve, reduced ? 0 : 180)),
      ])
      const index = wheel.findIndex(choice => choice.kind === event.kind)
      const target = -(Math.max(index, 0) + .5) * 360 / wheel.length
      const strength = Math.min(1, Math.abs(velocity) / .9)
      const turns = 1 + Math.round(6 * strength)
      const remainder = ((direction * (target - lead) % 360) + 360) % 360
      const travelTime = reduced ? 0 : 1050 + Math.round(2550 * strength)
      setDuration(travelTime)
      setAngle(lead + direction * (turns * 360 + remainder))
      timeout.current = window.setTimeout(() => {
        setWon(event)
        setNow(Date.now())
        setSpinning(false)
        busy.current = false
      }, travelTime)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No pudimos reclamar el regalo.')
      setDuration(0)
      setAngle(0)
      setSpinning(false)
      busy.current = false
    }
  }
  const locked = spinning || remaining > 0 || !!won
  function pointerAngle(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - rect.left - rect.width / 2
    const y = event.clientY - rect.top - rect.height / 2
    return Math.hypot(x, y) < rect.width * .12 ? null : Math.atan2(y, x) * 180 / Math.PI
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current
    if (!gesture || event.pointerId !== gesture.id) return
    const next = pointerAngle(event)
    if (next === null) return
    const delta = ((next - gesture.last + 540) % 360) - 180
    if (!delta) return
    const speed = delta / Math.max(8, event.timeStamp - gesture.at)
    gesture.speed = .35 * gesture.speed + .65 * speed
    gesture.angle += delta
    gesture.last = next
    gesture.at = event.timeStamp
    setAngle(gesture.angle)
  }
  function release(event: PointerEvent<HTMLDivElement>) {
    move(event)
    const gesture = drag.current
    if (!gesture || event.pointerId !== gesture.id) return
    drag.current = null
    if (Math.abs(gesture.angle) < 12) { setAngle(0); return }
    const speed = event.timeStamp - gesture.at > 110 ? 0 : gesture.speed
    void spin(gesture.angle, Math.abs(speed) > .01 ? speed : Math.sign(gesture.angle) * .02)
  }

  return <>
    <button ref={giftButton} className="daily-gift-trigger" type="button" data-ready={!remaining} onClick={open}
      aria-label={remaining ? 'Regalo semanal, disponible en ' + clock : 'Regalo semanal disponible'}>
      <span className="gift-frames" aria-hidden="true">
        {[0, 1, 2].map(frame => <img key={frame} src={'/rewards/gift-frame-' + frame + '.png'} alt="" draggable={false}/>)}
      </span>{remaining > 0 && <span className="daily-gift-countdown">{clock}</span>}
    </button>
    <dialog ref={modal} className="daily-gift-dialog" aria-labelledby="daily-gift-title"
      onCancel={event => { if (spinning) event.preventDefault() }} onClose={() => giftButton.current?.focus()}>
      <header><h2 id="daily-gift-title">Regalo semanal</h2><button type="button" disabled={spinning} aria-label="Cerrar regalo semanal" onClick={() => modal.current?.close()}><X/></button></header>
      <div className="daily-wheel-rim" hidden={!!won} role="button" tabIndex={locked ? -1 : 0}
        aria-label="Ruleta del regalo semanal" aria-disabled={locked}
        onKeyDown={event => {
          if (locked || event.repeat || !['Enter', ' '].includes(event.key)) return
          event.preventDefault()
          void spin(angle, .4)
        }}
        onPointerDown={event => {
          if (locked || drag.current || event.button !== 0) return
          const last = pointerAngle(event)
          if (last === null) return
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { id: event.pointerId, last, at: event.timeStamp, angle: 0, speed: 0 }
          setDuration(0)
        }}
        onPointerMove={move} onPointerUp={release} onLostPointerCapture={event => {
          if (drag.current?.id !== event.pointerId) return
          drag.current = null
          setAngle(0)
        }}>
        <span className="daily-wheel-pointer" aria-hidden="true"/>
        <div className="daily-wheel" style={{ transform: 'rotate(' + angle + 'deg)', transitionDuration: duration + 'ms', background: 'conic-gradient(' +
          wheel.map((choice, index) => colors[choice.kind] + ' ' + index * 100 / wheel.length + '% ' + (index + 1) * 100 / wheel.length + '%').join(',') + ')' }}>
          {wheel.map(({ kind }, index) => {
            const radians = (index + .5) * 2 * Math.PI / wheel.length
            return <span className="daily-wheel-prize" key={kind} title={labels[kind]} style={{ left: 50 + 35 * Math.sin(radians) + '%', top: 50 - 35 * Math.cos(radians) + '%' }}><PrizeArt kind={kind}/></span>
          })}
        </div>
        <span className="daily-wheel-hub"><PrizeArt kind="gold"/></span>
      </div>
      <div className="daily-gift-result" aria-live="polite">
        {won ? <section className="daily-prize-wrap daily-prize-popout">
          <span className="daily-sparks" aria-hidden="true">{Array.from({ length: 8 }, (_, index) =>
            <span key={index} style={{ transform: 'rotate(' + index * 45 + 'deg)' }}/>)}</span>
          <div className="daily-prize-art">{prizeItem?.slot === 'egg' ? <Companion name={prizeItem.id.slice(4)} xp={0}/>
            : prizeItem?.slot === 'buddy' ? <FamiliarArt item={prizeItem}/>
            : prizeItem?.slot === 'biome' ? <img className="prize-png" src={biomeArt(prizeItem.art)} alt=""/>
            : <PrizeArt kind={won.kind as keyof typeof colors}/>}</div>
          <h3>¡Premio conseguido!</h3>
          <p className="daily-prize">{prizeLabel(won)}</p>
          <button type="button" onClick={() => modal.current?.close()}>Aceptar</button>
        </section> :
          spinning ? <p>Girando…</p> : remaining > 0 ? <p>Próximo regalo en {clock}</p> : null}
      </div>
      {!won && !spinning && remaining > 0 && previous && <p className="daily-last-prize">Último premio · {prizeLabel(previous)}</p>}
      {message && <p role="alert">{message}</p>}
      {!locked && <p className="daily-wheel-hint">Deslizá la ruleta para girarla</p>}
    </dialog>
  </>
}

