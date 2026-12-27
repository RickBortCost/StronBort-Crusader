/** La campagna sulla pergamena: una tappa per missione. */
import { LORDS, MISSIONS } from './data'
import { HISTORY } from './history'
import { OTHERS } from './otherside'
import spots from './menu/tappe.json'
import parchment from './menu/campagna.webp'
import { bonusCount, clockText, hasBonus, medal, parOf, records } from './records'

let chosen = -1
export function renderJourney(card: HTMLElement, open: number, play: (n: number) => void, other: (n: number) => void) {
  card.classList.add('wide')
  const reached = Math.min(open, MISSIONS.length - 1)
  if (chosen < 0 || chosen > open) chosen = reached
  const el = document.createElement('div')
  el.className = 'journey'
  const paint = () => {
    const m = MISSIONS[chosen], best = records()[`m${chosen}`], par = parOf(chosen), foes = m.lords?.map(l => LORDS[l].name).join(', '), fact = HISTORY[chosen]
    const marks = [m.desert && 'deserto', m.sky === 'notte' && 'notte', m.sky === 'inverno' && 'inverno', m.army && 'esercito già pronto'].filter(Boolean).join(' · ')
    el.innerHTML = `<div class="scroll"><div class="sheet" style="background-image:url(${parchment})">${MISSIONS.map((o, i) => {
      const t = records()[`m${i}`], state = i > open ? 'shut' : t !== undefined ? medal(i, t) : i === open ? 'next' : 'open'
      return `<button data-stop="${i}" class="${state}${i === chosen ? ' on' : ''}" style="left:${spots[i][0]}%;top:${spots[i][1]}%" aria-label="${i > open ? `${i + 1}. Bloccata` : `${i + 1}. ${o.name}`}"><b>${i > open ? '' : i + 1}</b>${hasBonus(i) ? '<i>★</i>' : ''}</button>`
    }).join('')}</div></div><div class="stop"><h2>${chosen + 1}. ${m.name}</h2><p class="when">${fact.place} · ${fact.year}</p><p><b>Voi siete</b> ${fact.you}.</p><p>${m.brief}</p>${foes ? `<p><b>Contro</b> ${foes}${fact.serves ? `, ${fact.serves}` : ''}${marks ? ` · ${marks}` : ''}</p>` : marks ? `<p>${marks}</p>` : ''}
      <p>${hasBonus(chosen) ? '★' : '☆'} ${m.bonus.text}</p><p>${best !== undefined ? `<b>${clockText(best)}</b>, medaglia ${medal(chosen, best) === 'bronzo' ? 'di ' : 'd’'}${medal(chosen, best)} · ` : ''}oro entro ${clockText(par)}, argento entro ${clockText(par * 2)}</p><p class="truth"><b>La storia vera.</b> ${fact.truth}</p></div>`
    const go = document.createElement('button')
    go.className = 'go'
    go.textContent = best !== undefined ? 'Rigiocate la missione' : 'Iniziate la missione'
    go.onclick = () => play(chosen)
    el.querySelector('.truth')!.before(go)
    // vinta la missione, la si può rigiocare dall'altra parte
    const side = OTHERS[chosen], done = side && records()[`o${chosen}`]
    if (side) {
      const turn = document.createElement('button')
      turn.className = 'go turn'
      turn.disabled = best === undefined
      turn.innerHTML = `Dall’altra parte: ${side.name}<small>${best === undefined ? 'si apre vincendo la missione' : `voi siete ${side.you}${done !== undefined ? ` · vinta in ${clockText(done)}` : ''}`}</small>`
      turn.onclick = () => other(chosen)
      go.after(turn)
    }
  }
  const centre = () => {
    const box = el.querySelector<HTMLElement>('.scroll')!, on = el.querySelector<HTMLElement>('.on')
    if (on) box.scrollTo(on.offsetLeft - box.clientWidth / 2, on.offsetTop - box.clientHeight / 2)
  }
  el.onclick = e => {
    const n = (e.target as HTMLElement).closest<HTMLElement>('[data-stop]')?.dataset.stop
    if (n === undefined || +n > open) return
    const { scrollTop, scrollLeft } = el.querySelector('.scroll')!
    chosen = +n
    paint()
    el.querySelector('.scroll')!.scrollTo(scrollLeft, scrollTop)
  }
  paint()
  const note = document.createElement('p')
  note.textContent = `${Math.min(open, MISSIONS.length)}/${MISSIONS.length} missioni · ${bonusCount()} obiettivi secondari: ognuno dà il 4% di scorte in più. Luoghi, date ed esiti sono veri; i signori avversari e le loro battute sono inventati.`
  card.append(note, el)
  centre()
}
