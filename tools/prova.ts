// Prova la campagna con un giocatore automatico: npx esbuild tools/prova.ts --bundle --platform=node --format=esm --outfile=/tmp/prova.mjs && node /tmp/prova.mjs <da> <a> [passo] [secondi] [signore] [seme]
import { Game } from '../src/game'
import { MISSIONS, LORDS } from '../src/data'
import { encode, missionTerrain } from '../src/maps'
import { layoutFor } from '../src/state'
import { think } from '../src/bot'
// un giocatore medio: l'intelligenza del computer sul regno 0, senza rendite regalate e col siniscalco che costruisce
const [from, to, step, limit] = [+process.argv[2], +process.argv[3], +(process.argv[4] ?? 1), +(process.argv[5] ?? 2700)]
const who = (process.argv[6] ?? 'corvo') as 'corvo', seed = +(process.argv[7] ?? 1)
for (let i = from; i < to; i += step) {
  const m = MISSIONS[i]
  const mode = m.goal.conquest ? 'conquista' : 'solo'
  const field = missionTerrain(m, i, layoutFor(mode, 1 + (m.lords?.length ?? 0))), map = field ? encode(field) : undefined
  const army = m.army && Object.entries(m.army).flatMap(([kind, n]) => Array.from({ length: n! }, () => ({ kind, kills: 0 })))
  const g = new Game(undefined, m.difficulty ?? 'normale', mode, { seed, lords: m.lords, desert: m.desert, mission: i, map: map || undefined, sky: m.sky, walled: m.walled, ports: m.ports, force: m.force, wait: m.wait, open: m.open, army, treasure: Math.round(i / 2), rules: { war: i > 1, world: i > 2, tactics: i > 3 } } as any)
  const me: any = { p: 0, lord: who, think: 0, attack: LORDS[who].firstAttack, told: {} }
  g.command(0, { k: 'steward', on: true } as any)
  const say = g.say.bind(g); (g as any).say = (b: any, k: any) => { if (b !== me) say(b, k); else b.said = k }
  const t = Date.now(), inc = LORDS[who].income
  let ep = 0
  while (g.s.time < limit && !g.s.over && Date.now() - t < 55000) {
    if (!g.s.players[0].out) { const none = !g.s.bots; const hard = g.s.difficulty; if (none) g.s.bots = []; g.s.difficulty = 'normale'; think(g, me, .05); g.s.difficulty = hard; if (none) delete g.s.bots; for (const r of ['legno', 'pietra', 'oro'] as const) g.s.players[0].res[r] = Math.max(0, g.s.players[0].res[r] - inc * .05) }
    // chi deve fare prigionieri ha bisogno di una prigione
    if (m.goal.prigionieri && g.s.time > 90 && !g.owned(0).some(b => b.kind === 'prigione')) { const k = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === 0)!, w = g.s.time * 7; g.command(0, { k: 'build', kind: 'prigione', x: Math.round(k.x + Math.cos(w) * 7), y: Math.round(k.y + Math.sin(w) * 7) } as any) }
    g.tick(.05); if (g.s.episode && !ep) ep = Math.round(g.s.episode.at)
  }
  const hp = (o: number) => Math.round(g.s.buildings.find(b => b.kind === 'rocca' && b.owner === o)?.hp ?? 0), win = g.s.over ? (g.s.over === 'vittoria' && (g.s.winner === undefined || g.s.winner === 0) ? 'VINTA' : 'PERSA') : 'in corso'
  console.log([i, m.name, win, Math.round(g.s.time / 60) + 'min', 'episodio ' + (ep || '-'), 'onda ' + g.s.wave, 'rocche ' + hp(0) + ' vs ' + (m.lords?.map((_, k) => hp(k + 1)).join() ?? '-'), 'persi ' + g.s.stats[0].lost + ' reclute ' + g.s.stats[0].recruited, 'pop ' + Math.round(g.s.players[0].pop), JSON.stringify(g.progress?.() ?? ''), Math.round((Date.now() - t) / 1000) + 's'].join(' | '))
}
