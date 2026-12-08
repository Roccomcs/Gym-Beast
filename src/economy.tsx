import {localRewards} from './local-rewards'
import { recordPetPlan } from './weekly-plan'
import { useRef, useState } from 'react'
import { ExerciseDemonstration } from './movement'
import { catalog } from './domain'
import { useLiveQuery } from 'dexie-react-hooks'
import { Companion, companions, companionStages } from './companion'
import { FamiliarArt } from './familiar-art'
import { Habitat } from './habitat'
import type { PetPlan, PetVitals } from './pet-progress'
import { biomeArt, goods, outfitFor, type ShopGood } from './shop-catalog'
import { api, db, list, local, save, sync, type Item, type Reward } from './store'
import type { Profile } from './domain'
import { giftAction, localGiftDelta, potionCount, potions, type Potion } from './daily-gift'
import { PrizeArt } from './prize-art'
import './shop.css'

const filters = [
  { label: 'Huevos', slot: 'egg', art: 'egg' },
  { label: 'Familiares', slot: 'buddy', art: 'buddy' },
  { label: 'Biomas', slot: 'biome', art: 'biome' },
  { label: 'Pociones', slot: 'potion', art: 'medium' },
] as const
// Preserve the balance of players who bought items before retirement.
const retiredPrices: Record<string, number> = { 'bandana': 40, 'medalla': 80, 'gold-chain': 120, 'silver-chain': 90, 'obsidian-chain': 140, 'sun-glasses': 80, 'sport-glasses': 95, 'box-red': 110, 'box-gold': 170, 'grip-gloves': 85, "boca": 100, "river": 100, "racing": 100, "independiente": 100, "san-lorenzo": 100, "argentina": 140, "real-madrid": 140, "barcelona": 140, "liverpool": 140, "manchester-city": 140, "manchester-united": 140, "bayern": 140, "psg": 140, "milan": 140, "juventus": 140, "tank-lime": 60, "tank-iron": 65, "tank-sunset": 70, "dryfit": 75, "gym-bro": 85, "hoodie": 120, "jogger": 75, "shorts": 60, "track-pants": 90, "tech-shorts": 85, "watch": 130, "sport-watch": 95, "gym-cap": 65, "retro-cap": 80, "lunar-crown": 240, "gold-crown": 240, "magic-wand": 180 }

const goldBalance = (rewards: Reward[], profile: Profile) => rewards.reduce((total, entry) => total + (entry.gold ?? 0), 0) -
  (profile.purchases ?? []).reduce((total, id) => total + ((profile.giftEvents ?? []).some(event => event.item === id) ? 0 : goods.find(item => item.id === id)?.price ?? retiredPrices[id] ?? 0), 0)


export {localRewards} from './local-rewards'

export function PetShop({ owner, profile, rewards, pets, petPlans, date, target }: {
  owner: string; profile: Profile; rewards: Reward[]; pets: Map<string, PetVitals>; petPlans: PetPlan[]; date: string; target: number
}) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [petName, setPetName] = useState('')
  const [namingSpecies, setNamingSpecies] = useState<string>()
  const [filter, setFilter] = useState(0)
  const [page, setPage] = useState(0)
  const shelf = useRef<HTMLDivElement>(null)
  const acquired = profile.purchases ?? []
  const initial = profile.starter ?? profile.companion
  const bonus = owner === local && localStorage.getItem(testGoldKey) === 'yes' ? testGold : 0
  const confirmed = useLiveQuery(() => db.syncState.get(owner), [owner])
  const gold = owner === local ? bonus + goldBalance(rewards, profile) + localGiftDelta(profile) : confirmed?.balance?.gold ?? goldBalance(rewards, profile)
  const owned = companions.filter(name => name === initial || acquired.includes('egg:' + name))
  const activeOutfit = outfitFor(profile, profile.companion)
  const familiar = activeOutfit.find(item => item.slot === 'buddy')
  const visible = goods.filter(item => item.id !== 'egg:' + initial && item.slot === filters[filter].slot)
  const showingPotions = filters[filter].slot === 'potion'
  const shopPotions = potions.filter(potion => potion.price > 0)
  const productCount = showingPotions ? shopPotions.length : visible.length
  const pages = Array.from({ length: Math.ceil(productCount / 4) }, (_, index) => index * 4)
  function selectPage(index: number) {
    if (shelf.current) shelf.current.scrollLeft = index * shelf.current.clientWidth
    setPage(index)
  }
  async function update(next: Profile) {
    setBusy(true)
    try { await save(owner, 'profile', 'self', next); setMessage('Cambios guardados.') }
    catch { setMessage('No pudimos guardar el cambio.') }
    finally { setBusy(false) }
  }
  async function equip(item: ShopGood) {
    setBusy(true)
    try {
      await db.transaction('rw', db.items, db.operations, db.syncState, db.tombstones, async () => {
        const row = await db.items.get([owner, 'profile', 'self'])
        if (!row) throw new Error('Perfil ausente')
        const current = row.data as Profile
        const holder = companions.find(name => outfitFor(current, name).some(good => good.id === item.id))
        if (holder && holder !== current.companion) {
          setMessage('Primero quitáselo a ' + (current.petNames?.[holder] || holder) + '.')
          return
        }
        const outfits: NonNullable<Profile['petOutfits']> = Object.fromEntries(companions.flatMap(name => {
          const items = outfitFor(current, name)
          return items.length || name === current.companion ? [[name, Object.fromEntries(items.map(good => [good.slot, good.id]))]] : []
        }))
        outfits[current.companion][item.slot] = holder ? null : item.id
        await save(owner, 'profile', 'self', { ...current, equipped: undefined, petGear: {},
          petOutfits: outfits })
        setMessage(holder ? 'Objeto quitado.' : 'Objeto equipado.')
      })
    } catch { setMessage('No pudimos guardar el equipamiento.') }
    finally { setBusy(false) }
  }
  async function buyPotion(potion: Potion) {
    if (busy) return
    setBusy(true)
    try {
      await giftAction(owner, 'potion-buy', profile.companion, potion, async current => {
        const earned = localRewards(await list(owner, 'session'), await list(owner, 'set'))
        return bonus + goldBalance(earned, current) + localGiftDelta(current)
      })
      setMessage('Compraste ' + potion.name.toLowerCase() + '.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'No pudimos comprar la poción.') }
    finally { setBusy(false) }
  }
  async function buy(item: ShopGood) {
    if (busy || acquired.includes(item.id) || gold < item.price) return
    if (owner === local) {
      setBusy(true)
      try {
        const result = await db.transaction('rw', db.items, async () => {
          const row = (await list(owner, 'profile')).find(entry => entry.id === 'self')
          if (!row) throw new Error('Perfil local ausente')
          const purchased = row.data.purchases ?? []
          if (purchased.includes(item.id)) return 'Ya lo tenés.'
          const earned = localRewards(await list(owner, 'session'), await list(owner, 'set'))
          if (bonus + goldBalance(earned, row.data) + localGiftDelta(row.data) < item.price) return 'Te falta oro para esta compra.'
          await db.items.put({ ...row, version: row.version + 1, data: { ...row.data, purchases: [...purchased, item.id] } })
          return 'Compraste ' + item.name + '.'
        })
        setMessage(result)
        if (result.startsWith('Compraste ') && item.slot === 'egg') { setPetName(''); setNamingSpecies(item.id.slice(4)) }
      } catch { setMessage('No pudimos guardar la compra.') }
      finally { setBusy(false) }
      return
    }
    if (!api || !navigator.onLine) { setMessage('Conectate para comprar con tu cuenta.'); return }
    setBusy(true)
    try {
      await sync(owner)
      const result = await api.rpc('buy_pet_good', { p_good: item.id })
      if (result.error) throw result.error
      await sync(owner)
      setMessage('Compraste ' + item.name + '.')
      if (item.slot === 'egg') { setPetName(''); setNamingSpecies(item.id.slice(4)) }
    } catch { setMessage('No pudimos confirmar la compra. Revisá el saldo y la conexión.') }
    finally { setBusy(false) }
  }
  return <div className="magic-shop">
    <section className="shop-masthead">
      <h1>Tienda mágica</h1>
      <p className="shop-balance" data-testid="shop-balance"><PrizeArt kind="gold"/> <span className="sr-only">Saldo: </span>{gold}<span className="sr-only"> de oro</span></p>
      <p role="status" className="shop-feedback">{message}</p>
    </section>
    {namingSpecies && <div className="pet-naming-backdrop"><form className="panel shop-pet-name" role="dialog"
      aria-modal="true" aria-label="Nombrar nuevo compañero" onSubmit={event => {
        event.preventDefault()
        if (!petName.trim() || busy) return
        setBusy(true)
        void (async () => {
          try {
            const row = await db.items.get([owner, 'profile', 'self'])
            if (!row) throw new Error('Perfil ausente')
            const current = row.data as Profile
            await save(owner, 'profile', 'self', { ...current,
              petNames: { ...current.petNames, [namingSpecies]: petName.trim() } })
            setNamingSpecies(undefined)
            setPetName('')
          } catch { setMessage('No pudimos guardar el nombre. Probá de nuevo.') }
          finally { setBusy(false) }
        })()
      }}>
      <label>Nombre para tu {namingSpecies.toLowerCase()}<input autoFocus autoComplete="off"
        value={petName} maxLength={30} required onChange={event => setPetName(event.target.value)}/></label>
      <button disabled={busy || !petName.trim()}>Guardar nombre</button>
    </form></div>}
    <section className="shop-catalog" aria-label="Catálogo de la tienda">
      <div className="shop-tools">
        <div className="shop-filters" role="group" aria-label="Categorías">
          {filters.map(({ art, label }, index) =>
            <button key={label} type="button" className="secondary" aria-pressed={filter === index}
              onClick={() => { selectPage(0); setFilter(index) }}><PrizeArt kind={art}/>{label}</button>)}
        </div>
      </div>
      {!productCount && <p className="panel">No encontramos artículos con estos filtros.</p>}
      <div className="shop-shelf" ref={shelf} onScroll={event => {
        const strip = event.currentTarget
        setPage(Math.round(strip.scrollLeft / strip.clientWidth))
      }}>
        {pages.map(offset => <div className={showingPotions ? "shop-grid shop-potions" : "shop-grid"} key={offset}>
        {showingPotions ? shopPotions.slice(offset, offset + 4).map(potion => {
          const count = potionCount(profile.giftEvents ?? [], potion.id)
          return <article className="shop-row" key={potion.id} data-potion={potion.id} data-potion-effect={potion.effect}>
            <div className="shop-display"><PrizeArt kind={potion.art}/></div>
            <h3>{potion.name}</h3>
            <p className="shop-price">+{potion.amount} {potion.effect === 'life' ? 'de vida' : 'EXP'} · Tenés {count}</p>
            <button type="button" disabled={busy || gold < potion.price} onClick={() => void buyPotion(potion)}>Comprar · {potion.price}</button>
          </article>
        }) : visible.slice(offset, offset + 4).map(item => {
          const own = acquired.includes(item.id)
          const equipped = activeOutfit.some(good => good.id === item.id)
          const holder = owned.find(name => name !== profile.companion && outfitFor(profile, name).some(good => good.id === item.id))
          const eggSpecies = item.slot === 'egg' ? item.id.slice(4) : ''
          return <article className="shop-row" key={item.id} data-equipped={equipped}>
            <div className="shop-display">{eggSpecies ? <Companion name={eggSpecies} xp={0}/> : item.slot === 'biome' ? <img className="shop-biome-art" src={biomeArt(item.art)} alt=""/> : <FamiliarArt item={item}/>}</div>
            <h3>{item.name}</h3>
            <p className="shop-price">{own ? equipped ? 'Equipado' : 'Comprado' : <><PrizeArt kind="gold"/> {item.price} de oro</>}</p>
            {own ? eggSpecies ? <small>En tu equipo</small> :
              <button className="secondary" disabled={busy || !!holder} onClick={() => void equip(item)}>
                {holder ? 'Lo usa ' + (profile.petNames?.[holder] || holder) : equipped ? 'Quitar' : 'Equipar'}
              </button> :
              <button disabled={busy || gold < item.price} onClick={() => void buy(item)}>Comprar</button>}
          </article>
        })}
        </div>)}
      </div>
      {pages.length > 1 && <div className="shop-pages" role="group" aria-label="Páginas de productos">
        {pages.map((_, index) => <button key={index} type="button" aria-label={'Página ' + (index + 1)}
          aria-current={index === page ? 'page' : undefined} onClick={() => selectPage(index)}/>)}
      </div>}
    </section>
    <section className="shop-team" aria-label="Tu equipo">
      <h2>Tu equipo</h2>
      <div className="shop-fitting-stage">
        <Companion name={profile.companion} xp={pets.get(profile.companion)?.xp ?? 0}/>
        {familiar && <span className="shop-familiar" data-art={familiar.art} aria-label={familiar.name}>
          <FamiliarArt item={familiar}/>
        </span>}
      </div>
      {owned.length > 1 && <div className="shop-team-picker" aria-label="Elegir compañero">
        {owned.map(name => <button type="button" className="secondary" key={name} disabled={busy}
          aria-label={'Elegir ' + name} aria-pressed={name === profile.companion}
          onClick={() => {
            if (name === profile.companion) return
            void update({ ...profile, starter: initial, companion: name,
              petPlans: recordPetPlan(petPlans, { from: date, target, companion: name }),
            })
          }}>
          <Companion name={name} xp={pets.get(name)?.xp ?? 0}/>
        </button>)}
      </div>}
    </section>
  </div>
}

const testGoldKey = 'gymbeast-local-shop-test-gold'
const testGold = 10000

export function LocalPetTools({ profile }: { profile: Profile }) {
  const [trainingPreview, setTrainingPreview] = useState(false)
  const [previewExercise, setPreviewExercise] = useState<string>('bench-barbell')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewPet, setPreviewPet] = useState(profile.companion)
  const [previewStage, setPreviewStage] = useState(1)
  const [credited, setCredited] = useState(() => localStorage.getItem(testGoldKey) === 'yes')
  return <><section className="panel pet-gallery">
      <button type="button" className="secondary" aria-expanded={previewOpen} aria-controls="pet-gallery-preview"
        onClick={() => setPreviewOpen(!previewOpen)}>Galería local de mascotas</button>
      <div id="pet-gallery-preview" hidden={!previewOpen}>
        {previewOpen && <>
          <p>Probá cualquier mascota y etapa. Tocala para ver su reacción.</p>
          <div className="input-grid">
            <label>Mascota de muestra<select value={previewPet} onChange={event => setPreviewPet(event.target.value)}>
              {companions.map(name => <option key={name}>{name}</option>)}
            </select></label>
            <label>Etapa de muestra<select value={previewStage} onChange={event => setPreviewStage(Number(event.target.value))}>
              {companionStages.map((stage, index) => <option key={stage.name} value={index}>{stage.name}</option>)}
            </select></label>
          </div>
          <div className="actions tabs" aria-label="Vista de la muestra">
            <button type="button" className={trainingPreview ? 'secondary' : ''} aria-pressed={!trainingPreview} onClick={() => setTrainingPreview(false)}>Escena</button>
            <button type="button" className={trainingPreview ? '' : 'secondary'} aria-pressed={trainingPreview} onClick={() => setTrainingPreview(true)}>Entrenamiento</button>
          </div>
          {trainingPreview ? <>
            <label>Ejercicio de muestra<select value={previewExercise} onChange={event => setPreviewExercise(event.target.value)}>
              {catalog.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select></label>
            <ExerciseDemonstration key={previewPet + previewStage + previewExercise} id={previewExercise} pet={previewPet} petXp={companionStages[previewStage].xp}/>
          </> : <Habitat key={previewPet + previewStage} name={previewPet} xp={companionStages[previewStage].xp} health={100}
            outfit={outfitFor(profile, previewPet)} preview/>}
        </>}
      </div>
    </section>
    <section className="panel">
      <button type="button" className="secondary" disabled={credited} onClick={() => {
        localStorage.setItem(testGoldKey, 'yes')
        setCredited(true)
      }}>{credited ? 'Oro de prueba acreditado' : 'Acreditar 10.000 de oro de prueba'}</button>
    </section>
  </>
}
