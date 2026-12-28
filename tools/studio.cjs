/**
 * Ritrae i modelli del gioco:
 *   SPRITE_DIR=cartella node tools/studio.cjs disegni jobs.json [0/4]     i fogli della vista 2D (jobs.json: render_sprites.py --elenco)
 *   RENDER_DIR=cartella node tools/studio.cjs ritratti                    icone e figure grandi
 * SOLO=a,b per rifare solo quelli.
 */
const fs = require('fs'), path = require('path'), { chromium } = require('playwright')
const [what, list, slice = '0/1'] = process.argv.slice(2), [part, parts] = slice.split('/').map(Number)
const DOOR = +(process.env.PORTA || 5199)
const dir = what === 'disegni' ? process.env.SPRITE_DIR : process.env.RENDER_DIR, only = process.env.SOLO?.split(',')
const index = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/3d/indice.json')))
const models = new Set(index.models), men = new Set(index.men)
const ATTACK = [0, 3, 7, 4, 1, 5, 6, 2], MOUNTED = ['cavaliere', 'incursore', 'arcierecavallo', 'sipahi', 'keshik', 'nomade'], MACHINE = ['ariete', 'balista', 'catapulta', 'mangano', 'trabucco', 'torreassedio', 'carovana', 'pavese', 'balistatorre']

/** Dal nome del disegno alla posa del modello, come in scene.ts. */
function shot(name, res) {
  // le piante rese da Blender con tutte le loro foglie restano migliori
  if (/^(pino|quercia|palma|roccia|cesp|canna)/.test(name)) return null
  if (/@/.test(name)) { const [m, t] = name.split('@'); return { ...shot(m, res), name, time: +t } }      // taverna@1.5: gli organi mobili dopo un secondo e mezzo
  const hound = /^(cane[sm]?)_(\d)_([iw])(\d?)$/.exec(name)      // il cane: otto versi, quattro passi
  if (hound) return { name, model: hound[1], heading: hound[2] * Math.PI / 4, time: hound[3] === 'w' ? hound[4] * Math.PI / 32 : 0, res: res * 2, wide: 46, high: 34, deep: 36 }
  const beast = /^(cerv[oa]p?|cinghialef?|lupos?)_(\d)_([iw])(\d?)$/.exec(name)      // gli animali del bosco: come il cane, ognuno al suo passo
  if (beast) return { name, model: beast[1], heading: beast[2] * Math.PI / 4, time: beast[3] === 'w' ? beast[4] * Math.PI / (beast[1][0] === 'l' ? 32 : beast[1][1] === 'i' ? 28 : 22) : 0, res: res * 2, wide: 62, high: 62, deep: 46 }
  if (!name.includes('_')) return models.has(name) && { name, model: name, res: res * 2, seed: name.startsWith('casa') ? 3 + (+name[4] || 0) * 4 : 0,
    wide: /^(cane|cerv|cingh|lupo|fiori|tronco)/.test(name) ? 60 : name.startsWith('arcata') ? 520 : name.startsWith('gara') ? 330 : name.startsWith('galea') ? 330 : /^(barca|nave|brulotto)/.test(name) ? 250 : /^(barchino|molo|catena|carretta)/.test(name) ? 130 : name.startsWith('porta') ? 170 : name.startsWith('rudere') ? 190 : /^(muro|palizzata|scala|rampa|pino|quercia|palma|roccia|cesp|canna|braciere|stendardo|trappola|pali|ponte|montato|argine|sterro|colmata|fascina|passerella|fondo|pozzo|chiusa|catino|macerie|gogna|giardino)/.test(name) ? 120 : name.startsWith('rocca') || name === 'campo' ? 260 : 190,
    high: name.startsWith('arcata') ? 220 : /^(rocca|torre|mulino|cappella|galea)/.test(name) ? 210 : /^porta/.test(name) ? 200 : 165, deep: name.startsWith('arcata') ? 280 : name.startsWith('rocca') || name === 'campo' ? 190 : name.startsWith('porta') ? 150 : 130 }
  const bits = name.split('_'), folk = bits[0] === 'popolo', figure = folk ? bits.slice(0, 2).join('_') : bits[0], rest = bits.slice(folk ? 2 : 1), code = rest.at(-1), engine = MACHINE.includes(figure)
  if (!men.has(figure)) return null
  const n = +code.replace(/\D/g, '') || 0, big = engine ? 125 : MOUNTED.includes(figure) ? 75 : 55
  const o = { name, figure, turn: rest.length > 1 ? rest[0] * Math.PI / 4 : 0, res: res * 2, wide: /picchiere|lanciere/.test(figure) ? 75 : big, high: engine ? 145 : MOUNTED.includes(figure) ? 95 : /icchiere|lanciere/.test(figure) ? 95 : 62, deep: engine ? 75 : 42, scale: folk ? .95 * 1.15 / 1.2 : .95, a: 0, b: 0, f: 0 }
  if (engine) { const v = 16 * n / 3; if (code[0] === 'a') o.a = o.b = n ? 21 : 19; else { o.a = 1 + Math.floor(v) % 16; o.b = 1 + (Math.floor(v) + 1) % 16; o.f = v % 1 } }
  else if (code === 'i') o.a = o.b = 0
  else if (code[0] === 'w') o.a = o.b = n < 8 ? 1 + 2 * n : 2 + 2 * (n - 8)
  else if (/^p\d/.test(code)) o.a = o.b = n          // una posa qualsiasi, per guardarla
  else if (code[0] === 'a') o.a = o.b = 17 + ATTACK[n]
  else if (folk) o.a = o.b = 17
  else { const dead = code.startsWith('dead'), way = dead ? n : n >> 1; o.a = o.b = 25 + (MOUNTED.includes(figure) ? 0 : way * 3) + (dead ? 2 : n & 1); o.wide += 15; o.deep += 15 }
  return o
}
function portraits() {
  const out = [], PIC = 'rocca casa boscaiolo cava orto caserma officina campo taverna cappella giardino gogna prigione granaio fattoria mulino forno miniera arcaio lanciaio fabbro mercato torre pali trappola braciere stendardo tenda pozzo chiusa catino porto nave galea brulotto catena ponte10 scala3 palizzata5 macerie0 porta0 canile casello locanda cacciatore'.split(' ')
  for (const m of PIC) out.push({ ...shot(m, 1.5), bare: true, res: /^(trappola|braciere|pozzo|chiusa|catino|catena|stendardo|pali|gogna|giardino|scala|palizzata|macerie|ponte|porta)/.test(m) ? 6 : 3.4 })
  for (const [k, g] of [['muro', ''], ['merli', 'm'], ['beccatelli', 'b']]) out.push({ name: k, model: `muro5${g}`, beside: [[`muro4${g}`, -1, 0], [`muro1${g}`, 1, 0]], res: 5, wide: 130, high: 150, deep: 110, bare: true })
  const way = { yaw: Math.PI / 4, pitch: .16, turn: .35, bare: true }
  for (const m of men) if (!m.startsWith('popolo')) { const e = MACHINE.includes(m), h = MOUNTED.includes(m); out.push({ ...way, turn: h || e ? .1 : .35, pitch: e ? .4 : .16, name: m, figure: m, owner: /giannizzero|azap|deli|sipahi|pascia/.test(m) ? 1 : /huscarlo|berserker|jarl/.test(m) ? 2 : /keshik|nomade|khan/.test(m) ? 3 : 0, a: e ? 1 : 0, b: e ? 1 : 0, res: e ? 5 : h ? 9 : 13, wide: e ? 125 : h ? 60 : 40, high: e ? 145 : h ? 72 : 60, deep: e ? 75 : 24 }) }
  return out
}
;(async () => {
  fs.mkdirSync(dir, { recursive: true })
  const all = what === 'disegni' ? JSON.parse(fs.readFileSync(list)).map(j => shot(j[0], j[5])).filter(Boolean) : portraits()
  const todo = all.filter((s, i) => only ? only.includes(s.name) : i % parts === part && !fs.existsSync(path.join(dir, s.name + '.png')))
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), page = await b.newPage()
  page.on('console', m => { if (/TAGLIATO|rror/.test(m.text())) console.log(m.text()) }); page.on('pageerror', e => console.log('ERRORE', e.message))
  const vite = await (await import('vite')).createServer({ root: path.join(__dirname, '..'), logLevel: 'error', cacheDir: 'node_modules/.studio' + part, server: { port: DOOR + part, hmr: false, watch: null } }); await vite.listen()
  await page.goto(`http://localhost:${DOOR + part}/tools/studio.html`); await page.waitForFunction(() => window.ritrai)
  let t = Date.now(), n = 0
  for (const s of todo) {
    const r = await page.evaluate(o => window.ritrai(o), s)
    if (!r) { console.log('VUOTO', s.name); continue }
    fs.writeFileSync(path.join(dir, s.name + '.json'), JSON.stringify([r.ox, r.oy])); fs.writeFileSync(path.join(dir, s.name + '.png'), Buffer.from(r.png, 'base64'))
    if (++n % 50 === 0 || n === todo.length) console.log(n + '/' + todo.length, ((Date.now() - t) / n | 0) + ' ms')
  }
  await b.close(); await vite.close()
})().catch(e => { console.error(e); process.exit(1) })
