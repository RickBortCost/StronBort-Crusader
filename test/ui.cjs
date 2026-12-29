/** Prove dell'interfaccia in un browser vero: `npm run build && npm run test:ui`. */
const { chromium, devices } = require('playwright')
const { spawn } = require('node:child_process')
const assert = require('node:assert/strict')
const { AsyncLocalStorage } = require('node:async_hooks')
const WINTER = 460   // secondi: il primo inverno
const PORT = +(process.env.PORTA || 5199), URL = `http://localhost:${PORT}`

/** Partita preparata: borgo con mercato, ponte, porta, torre ferita e nove soldati. */
const prepare = () => {
  const s = JSON.parse(localStorage.getItem('regni-di-brace'))
  let id = s.nextId
  const [kx, ky] = [s.buildings[0].x, s.buildings[0].y]
  const add = (kind, dx, dy, hp) => s.buildings.push({ id: id++, kind, x: kx + dx, y: ky + dy, hp, active: true, owner: 0 })
  add('caserma', -4, 6, 300); add('ponte', 0, 7, 300); add('torre', 3, 7, 200); add('mercato', -5, 0, 150)
  const kinds = ['arciere', 'arciere', 'arciere', 'lanciere', 'lanciere', 'spadaccino', 'cavaliere', 'balista', 'catapulta']
  kinds.forEach((kind, i) => {
    const x = kx - 4 + i % 5 * 2, y = ky + 10 + Math.floor(i / 5) * 2, tile = y * (s.size ?? 128) + x
    s.units.push({ id: id++, kind, x, y, hp: 40, cd: 0, goal: null, owner: 0, tile, post: tile, wait: 0, kills: i ? 0 : 3 })
  })
  Object.assign(s.players[0].res, { legno: 500, pietra: 500, oro: 500, pane: 500 })
  s.players[0].pop = 40; s.nextId = id; s.timer = 9999
  delete s.mission   // altrimenti con queste scorte sarebbe già vinta
  return JSON.stringify(s)
}

async function main() {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', ...(process.env.SHARD ? ['--bypass-lock'] : [])], { stdio: 'ignore' })   // le parti girano insieme, ognuna col suo server
  // con la porta occupata si proverebbe un'altra versione senza accorgersene
  let gone = false
  server.on('exit', () => { gone = true })
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  let failed = 0
  try {
    for (let i = 0; ; i++) {
      if (gone) throw new Error(`La porta ${PORT} è occupata da un altro programma`)
      try { if (i > 2 && (await fetch(URL)).ok) break } catch { /* non ancora pronto */ }
      if (i > 50) throw new Error('Il server non risponde')
      await new Promise(r => setTimeout(r, 200))
    }
    /** Le finestre aperte dalla prova in corso: si chiudono alla fine, o le partite ancora vive rubano il processore alle prove dopo. */
    const opened = new AsyncLocalStorage()
    const open = async (opts = {}, state, options) => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'it-IT', ...opts })
      opened.getStore()?.push(context)
      const page = await context.newPage()
      page.errors = []
      page.setDefaultTimeout(process.env.CI ? 45000 : 30000)
      page.on('pageerror', e => page.errors.push(e.message))
      page.loads = []
      page.on('load', () => page.loads.push(Math.round(performance.now()))); page.on('crash', () => page.errors.push('finestra caduta'))
      await page.addInitScript(([s, o]) => {
        if (!('avviso' in o)) localStorage.setItem('regni-di-brace-avviso', '1')
        if (s) localStorage.setItem('regni-di-brace', s)
        localStorage.setItem('regni-di-brace-opzioni', JSON.stringify(o))
      }, [state, { view: '2d', ...JSON.parse(options ?? '{}') }])
      await page.goto(URL)
      return page
    }
    const press = (page, name) => page.getByRole('button', { name }).first().click()
    const read = page => page.evaluate(() => { dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('regni-di-brace')) })

    // senza scheda grafica un fotogramma 3D può durare mezzo secondo: si aspetta l'effetto, non un tempo
    const needle = page => page.locator('#needle').evaluate(n => n.style.transform)
    /** Aspetta che la vista abbia girato rispetto a `before` e si sia fermata. */
    const turned = async (page, before) => {
      for (let i = 0, last = before; i < 100; i++) {
        await page.waitForTimeout(300)
        const now = await needle(page)
        if (now !== before && now === last) return
        last = now
      }
      throw new Error(`la vista non ha girato: ${before}`)
    }

    /** La partita quando il nostro signore è in campo: nasce col primo passo della simulazione, che su una macchina lenta si fa attendere. */
    const begun = async page => {
      for (let i = 0; i < 100; i++) {
        const s = await read(page)
        if (s?.units.some(u => u.kind === 'signore' && u.owner === 0)) return s
        await page.waitForTimeout(100)
      }
      throw new Error('il signore non è mai comparso')
    }

    const first = await open()
    await press(first, /^Gioca/); await press(first, /^Campagna/); await press(first, /^1\./); await press(first, /^Iniziate/)
    // la storia si racconta prima, e intanto il tempo è fermo
    await first.locator('#tale').getByText('Oddo').waitFor()
    if (process.env.SHOTS) await first.screenshot({ path: `${process.env.SHOTS}/ui-racconto.png` })
    const told = await first.locator('#tale p').innerText()
    await first.locator('#onward').click()
    assert.notEqual(await first.locator('#tale p').innerText(), told)
    await first.locator('#onward').click()
    await first.locator('#tale').waitFor({ state: 'hidden' })
    await first.waitForTimeout(600)
    await read(first)
    const state = await first.evaluate(prepare)
    const resume = async (opts, options) => {
      const page = await open(opts, state, options)
      await press(page, /^Continua/)
      await page.waitForTimeout(800)
      return page
    }

    const tests = {
      'menu: castello vivo, ritratto, enciclopedia, campagna e battaglia immediata': async () => {
        const page = await open({}, state)
        const shot = n => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/menu-${n}.png` })
        await press(page, /^Continua/)
        assert.ok(await page.locator('#top').isVisible())
        await page.waitForTimeout(500)
        await press(page, /^Menu/); await press(page, /^Menu principale/)
        const card = page.locator('#card .resume')
        await card.locator('img').waitFor()
        assert.match(await card.innerText(), /edifici/)
        assert.equal(await page.locator('#top').isVisible(), false)
        // dietro al menu qualcosa si muove
        const look = () => page.screenshot({ clip: { x: 640, y: 100, width: 600, height: 600 } })
        const before = await look(); await page.waitForTimeout(1500)
        assert.ok(!before.equals(await look()), 'lo sfondo è fermo')
        await shot('titolo')
        await press(page, /^Enciclopedia/); await press(page, /^Macchine/); await press(page, /^Trabucco/)
        await page.locator('.facts').getByText('70', { exact: true }).waitFor()
        await page.waitForFunction(() => document.querySelector('.plate img').naturalWidth > 100)
        await shot('enciclopedia')
        await press(page, /^Indietro/); await press(page, /^Gioca/); await press(page, /^Campagna/)
        await page.locator('.stop').getByText('1. Le mura di San Benedetto').waitFor()
        await press(page, /^Indietro/); await press(page, /^Indietro/)
        await press(page, /^Subito in battaglia/)
        const s = await begun(page)
        assert.deepEqual(s.bots.map(b => b.lord), ['fango'])
        return page
      },
      'si guida un altro popolo, con le sue reclute': async () => {
        const page = await open()
        await press(page, /^Gioca/); await press(page, /^Nuova conquista/); await press(page, /^Uomini del Nord/)
        assert.equal(await page.locator('.folk.on').getAttribute('aria-pressed'), 'true')
        await press(page, /^Inizia/)
        assert.equal((await begun(page)).players[0].people, 'nord')
        await press(page, /^Esercito/)
        await page.locator('#cat-esercito button').filter({ hasText: 'Huscarlo' }).waitFor()
        assert.equal(await page.locator('#cat-esercito button:visible').filter({ hasText: 'Spadaccino' }).count(), 0)
        return page
      },
      'coda di reclute, velocità e pausa con ordini': async () => {
        const s = JSON.parse(state)
        s.buildings.find(b => b.kind === 'caserma').active = true
        Object.assign(s.players[0].res, { oro: 500, lance: 30, archi: 30, pane: 500 }); s.players[0].pop = 40
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        const lances = () => read(page).then(s => s.units.filter(u => u.owner === 0 && u.kind === 'lanciere').length)
        const had = await lances()
        await page.locator('#speed').click()
        assert.match(await page.locator('#speed').innerText(), /2×/)
        await press(page, /^Esercito/)
        await page.locator('#cat-esercito .batch').click()
        await page.locator('#cat-esercito button').filter({ hasText: 'Lanciere' }).click()
        await page.locator('#queue').getByText(/Lanciere \d\/5/).waitFor()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/coda.png` })
        await page.locator('#queue').waitFor({ state: 'hidden' })
        assert.equal(await lances(), had + 5)
        await page.locator('#pause').click()
        await page.locator('#halt').waitFor()
        // l'ultimo stato della simulazione può essere ancora in viaggio: si aspetta che il tempo sia fermo
        let time = -1
        for (let i = 0; i < 40; i++) { const t = (await read(page)).time; if (t === time) break; time = t; await page.waitForTimeout(250) }
        await page.locator('#cat-esercito button').filter({ hasText: 'Lanciere' }).click()
        await page.waitForTimeout(700)
        const now = await read(page)
        assert.equal(now.time, time, 'il tempo scorre in pausa')
        assert.equal(now.players[0].queue[0].n, 5)
        await page.locator('#queue button').click()
        await page.locator('#queue').waitFor({ state: 'hidden' })
        return page
      },
      'col dito: tenendo premuto si apre il menù rapido': async () => {
        const page = await resume({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
        const cdp = await page.context().newCDPSession(page)
        const send = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) })
        await send('touchStart', [195, 422])
        await page.locator('#ring').waitFor()
        await send('touchEnd')
        for (const b of await page.locator('#ring button').all()) {
          const q = await b.boundingBox()
          assert.ok(q.x >= 0 && q.y >= 0 && q.x + q.width <= 390 && q.y + q.height <= 844, JSON.stringify(q))
        }
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cerchio.png` })
        await page.locator('#ring').getByRole('menuitem', { name: 'Dettagli' }).tap()
        await page.locator('#popup').getByRole('heading', { name: 'Rocca' }).waitFor()
        await page.locator('#popup').getByRole('button', { name: 'Chiudi' }).tap()
        // si scivola su una voce e si lascia: gli uomini partono
        await page.locator('#tabs button').filter({ hasText: 'Esercito' }).tap()
        await page.locator('#rows .group button').filter({ hasText: 'Tutti' }).first().tap()
        await send('touchStart', [200, 190]); await page.locator('#ring').waitFor()
        const go = await page.locator('#ring').getByRole('menuitem', { name: 'Attaccate' }).boundingBox()
        await send('touchMove', [go.x + 35, go.y + 35]); await send('touchEnd')
        await page.locator('#ring').waitFor({ state: 'detached' })
        await page.waitForTimeout(400)
        assert.ok((await read(page)).units.filter(u => u.owner === 0 && u.goal !== null).length > 3)
        return page
      },
      'la missione parte con la guida': async () => {
        await first.locator('#tutorial').waitFor()
        assert.match(await first.locator('#stats').innerText(), /Primavera/)
        return first
      },
      'il riquadro conta guerrieri e macchine': async () => {
        const page = await resume()
        await press(page, /^Esercito/); await press(page, /^Tutti/)
        const panel = page.locator('#army')
        await panel.locator('header b').waitFor()
        assert.equal(await panel.locator('header b').innerText(), '9')
        assert.equal(await page.getByRole('button', { name: /Carovana/ }).count(), 0)
        assert.match(await panel.innerText(), /Arciere ★1\s*×3/)
        await panel.locator('[data-kind="arciere"]').click()
        await page.waitForFunction(() => document.querySelector('#army header b')?.textContent === '3')
        await page.keyboard.press('Control+1'); await page.keyboard.press('Escape'); await page.keyboard.press('1')
        await page.waitForFunction(() => document.querySelector('#army header b')?.textContent === '3')
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-pc.png` })
        return page
      },
      'un modello 3D che non arriva si richiede, finché c’è': async () => {
        const page = await open({}, state, JSON.stringify({ view: '3d' }))
        let asked = 0, arrived = false
        await page.route(/rocca\.rdb/, route => {
          if (++asked < 3) return route.abort()
          arrived = true
          return route.continue()
        })
        await page.reload()
        await press(page, /^Continua/)
        for (let i = 0; i < 400 && !arrived; i++) await page.waitForTimeout(200)
        assert(arrived, `richieste: ${asked}`)
        return page
      },
      'mura: merli a tutto il giro, porta aperta agli amici e ghiaccio da rompere': async () => {
        const s = JSON.parse(state), keep = s.buildings[0]
        s.buildings = [keep]; s.rules = { ...s.rules, tactics: true, world: false }; s.time = WINTER
        let id = s.nextId
        const add = (kind, dx, dy, more = {}) => s.buildings.push({ id: id++, kind, x: keep.x + dx, y: keep.y + dy, hp: 200, active: true, owner: 0, ...more })
        for (let i = -6; i <= 6; i++) { add(i ? 'muro' : 'porta', i, 6); add(i ? 'fossato' : 'ponte', i, 7) }
        add('torre', 7, 5)
        for (let i = 1; i < 6; i++) add('muro', -6, i, { up: 2 })
        s.units = s.units.slice(0, 1)
        Object.assign(s.units[0], { x: keep.x, y: keep.y + 5, tile: (keep.y + 5) * (s.size ?? 128) + keep.x, post: (keep.y + 5) * (s.size ?? 128) + keep.x })
        s.nextId = id
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        const shot = async n => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/${n}.png` }) } }
        const spot = (x, y, up = 0) => page.evaluate(([x, y, up]) => { const z = 1.2; return [innerWidth / 2 + (x - y) * 32 * z, innerHeight / 2 + ((x + y - 2) * 16 - up) * z] }, [x, y, up])
        await page.waitForTimeout(800)
        await shot('mura')
        await page.mouse.click(...await spot(2, 6, 20))
        const popup = page.locator('#popup')
        await popup.getByRole('button', { name: /^Merli a tutte/ }).click()
        await popup.getByText(/· merli/).waitFor()
        let now = await read(page)
        assert.ok(now.buildings.filter(b => ['muro', 'porta', 'torre'].includes(b.kind)).every(b => b.up >= 1), 'giro incompleto')
        await popup.getByRole('button', { name: /^Beccatelli a tutte/ }).click()
        await popup.getByText(/· beccatelli/).waitFor()
        await popup.getByRole('button', { name: 'Chiudi' }).click()
        await popup.waitFor({ state: 'hidden' })   // sparisce al fotogramma dopo: prima coprirebbe il fossato
        await shot('beccatelli')
        await page.mouse.click(...await spot(4, 7))
        await popup.getByRole('button', { name: /^Rompi il ghiaccio/ }).click()
        await popup.getByText(/Ghiaccio rotto/).waitFor()
        now = await read(page)
        assert.equal(now.buildings.filter(b => b.kind === 'fossato' && b.thaw > now.time).length, 12)
        await shot('ghiaccio')
        return page
      },
      'scale: senza non si sale, dal riquadro del muro la si posa e il soldato arriva in cima': async () => {
        const s = JSON.parse(state), keep = s.buildings[0]
        s.buildings = [keep]; s.rules = { ...s.rules, tactics: false, world: false }
        let id = s.nextId
        for (let i = -5; i <= 5; i++) s.buildings.push({ id: id++, kind: 'muro', x: keep.x + i, y: keep.y + 7, hp: 300, active: true, owner: 0 })
        const tile = (keep.y + 5) * (s.size ?? 128) + keep.x + 3
        s.units = s.units.slice(0, 1)
        Object.assign(s.units[0], { kind: 'arciere', x: keep.x + 3, y: keep.y + 5, tile, post: tile, goal: null })
        s.nextId = id
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        const spot = (x, y, up = 0) => page.evaluate(([x, y, up]) => { const z = 1.2; return [innerWidth / 2 + (x - y) * 32 * z, innerHeight / 2 + ((x + y - 2) * 16 - up) * z] }, [x, y, up])
        await page.waitForTimeout(800)
        const onWall = async () => { const s = await read(page), u = s.units[0]; return s.buildings.some(b => b.kind === 'muro' && b.x === u.x && b.y === u.y) }
        await page.mouse.click(...await spot(3, 5, 14))
        await page.mouse.click(...await spot(-2, 7, 25), { button: 'right' })
        await page.getByText(/Per salire serve una scala/).waitFor()
        await page.waitForTimeout(3000)
        assert.equal(await onWall(), false, 'salito senza scala')
        await page.keyboard.press('Escape')
        await page.mouse.click(...await spot(1, 7, 20))
        const popup = page.locator('#popup')
        await popup.getByRole('button', { name: /^Scala/ }).click()
        await popup.getByText(/farli salire dalle scale/).waitFor()
        assert.equal((await read(page)).buildings.filter(b => b.kind === 'scala').length, 1)
        await popup.getByRole('button', { name: 'Chiudi' }).click()
        // si tocca il soldato quando ha finito di camminare, e si controlla d'averlo preso
        let u = {}
        for (let i = 0, still = 0; i < 60 && still < 2; i++) {
          const v = (await read(page)).units[0]
          still = v.x === u.x && v.y === u.y && v.goal === null ? still + 1 : 0
          u = v; await page.waitForTimeout(250)
        }
        const taken = () => page.waitForFunction(() => document.querySelector('#army header b')?.textContent === '1' && !document.querySelector('#army').hidden, null, { timeout: 3000 }).then(() => true, () => false)
        for (let i = 0; i < 4; i++) { await page.mouse.click(...await spot(u.x - keep.x, u.y - keep.y, 14)); if (await taken()) break }
        assert.ok(await taken(), 'il soldato non si è fatto selezionare')
        await page.mouse.click(...await spot(-2, 7, 25), { button: 'right' })
        for (let i = 0; i < 100 && !await onWall(); i++) await page.waitForTimeout(400)
        assert.equal(await onWall(), true, 'non è salito')
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/scale.png` })
        return page
      },
      'fossato: tutto il giro delle mura con un comando, e si scava a poco a poco': async () => {
        const s = JSON.parse(state), k = s.buildings[0]
        s.rules = { ...s.rules, world: true, tactics: true }
        for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) if (Math.max(Math.abs(i), Math.abs(j)) === 5)
          s.buildings.push({ id: s.nextId++, kind: i || j !== 5 ? 'muro' : 'porta', x: k.x + 1 + i, y: k.y + 1 + j, hp: 300, active: true, owner: 0 })
        s.players[0].res.legno = s.players[0].res.pietra = 900
        const page = await open({ ...devices['iPhone 13'] }, JSON.stringify(s)), bar = page.locator('#placing')
        await page.getByRole('button', { name: /^Continua/ }).tap()
        await page.locator('#tabs button, button').filter({ hasText: /^Castello/ }).first().tap()
        await page.locator('#rows .group button').filter({ hasText: 'Fossato' }).first().tap()
        await bar.getByRole('button', { name: 'Fossato attorno a tutte le mura' }).tap()
        await bar.getByText(/Giro delle mura: \d+ pezzi/).waitFor()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/giro.png` })
        await bar.getByRole('button', { name: 'Costruisci' }).tap()
        await page.waitForTimeout(400)
        const moat = async () => (await read(page)).buildings.filter(b => b.kind === 'fossato'), all = await moat()
        assert.ok(all.length > 30, `solo ${all.length} caselle`)
        assert.ok(all.some(b => b.dig !== undefined), 'già finito')
        assert.equal((await read(page)).buildings.filter(b => b.kind === 'ponte').length, s.buildings.filter(b => b.kind === 'ponte').length + 1)
        for (let i = 0; i < 60 && !(await moat()).some(b => b.dig === undefined); i++) await page.waitForTimeout(250)
        assert.ok((await moat()).some(b => b.dig === undefined), 'nessuna casella finita')
        return page
      },
      'mura: tutta la cerchia con un gesto, in tre larghezze': async () => {
        const s = JSON.parse(state)
        Object.assign(s.players[0].res, { legno: 2000, pietra: 2000 }); s.timer = 9999
        const page = await open({ ...devices['iPhone 13'] }, JSON.stringify(s)), bar = page.locator('#placing')
        await page.getByRole('button', { name: /^Continua/ }).tap()
        await page.locator('#tabs button, button').filter({ hasText: /^Castello/ }).first().tap()
        await page.locator('#rows .group button').filter({ hasText: /^\s*Muro/ }).first().tap()
        assert.ok(await bar.locator('#placewide').isHidden(), 'la larghezza compare solo per la cerchia')
        await bar.getByRole('button', { name: 'Mura attorno alla rocca' }).tap()
        const pieces = async () => +/(\d+) pezzi/.exec(await bar.getByText(/Cerchia di mura: \d+ pezzi/).textContent())[1], first = await pieces()
        await bar.locator('#placewide').tap()
        await page.waitForTimeout(300)
        assert.notEqual(await pieces(), first)
        // la pianta che segue il terreno, e ritorno: i pulsanti restano dentro il riquadro
        const wide = await pieces()
        await bar.locator('#placeland').tap()
        await page.waitForTimeout(300)
        assert.notEqual(await pieces(), wide)
        assert.ok(await bar.evaluate(e => { const r = e.getBoundingClientRect(); return [...e.querySelectorAll('button')].filter(b => !b.hidden).every(b => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= r.right) }), 'un pulsante esce dal riquadro')
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cinta.png` })
        await bar.getByRole('button', { name: 'Costruisci' }).tap()
        await page.waitForTimeout(400)
        const now = (await read(page)).buildings, n = k => now.filter(b => b.owner === 0 && b.kind === k).length
        assert.ok(n('muro') > 20 && n('porta') >= 1 && n('torre') >= 1, `muro ${n('muro')}, porta ${n('porta')}, torre ${n('torre')}`)
        return page
      },
      'chiusa: dal riquadro allaga il campo': async () => {
        const s = JSON.parse(state), k = s.buildings[0]
        s.rules = { ...s.rules, world: true, tactics: true }; s.timer = 9999; s.springs = true
        s.buildings = s.buildings.slice(0, 1); s.units = []
        for (let i = -3; i <= 5; i++) s.buildings.push({ id: s.nextId++, kind: i === 1 ? 'chiusa' : 'fossato', x: k.x + i, y: k.y + 5, hp: 250, active: true, owner: 0 })
        s.buildings.push({ id: s.nextId++, kind: 'pozzo', x: k.x + 3, y: k.y + 4, hp: 160, active: true, owner: 0 })
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        await page.waitForTimeout(800)
        await page.mouse.click(...await page.evaluate(() => [innerWidth / 2 - 4 * 32 * 1.2, innerHeight / 2 + 4 * 16 * 1.2]))
        await page.locator('#popup').getByRole('button', { name: /^Allaga il campo/ }).click()
        await page.waitForTimeout(500)
        const now = await read(page)
        assert.ok(now.floods?.[0].tiles.length > 20, JSON.stringify(now.floods))
        assert.ok(now.buildings.find(b => b.kind === 'chiusa').leak > now.time)
        return page
      },
      'ponte: alzare, abbassare, da solo': async () => {
        const s = JSON.parse(state), k = s.buildings[0]
        s.rules = { ...s.rules, world: true, tactics: true }; s.timer = 9999
        s.buildings = s.buildings.slice(0, 1); s.units = []
        s.buildings.push({ id: s.nextId++, kind: 'ponte', x: k.x + 1, y: k.y + 5, hp: 200, active: true, owner: 0, auto: true })
        const page = await open({}, JSON.stringify(s)), at = [k.x + 1, k.y + 5]
        await press(page, /^Continua/)
        await page.waitForTimeout(800)
        await page.mouse.click(...await page.evaluate(() => [innerWidth / 2 - 4 * 32 * 1.2, innerHeight / 2 + 4 * 16 * 1.2]))
        const bridge = async () => (await read(page)).buildings.find(b => b.kind === 'ponte' && b.x === at[0] && b.y === at[1])
        await page.locator('#popup').getByRole('button', { name: /^Alza(?! tutti)/ }).click()
        await page.waitForTimeout(300)
        const up = await bridge(); assert.ok(up.raised && !up.auto, JSON.stringify(up))
        await page.locator('#popup').getByRole('button', { name: /^Da solo/ }).click()
        await page.waitForTimeout(900)
        const own = await bridge(); assert.ok(own.auto && !own.raised, JSON.stringify(own))
        return page
      },
      'un danno fa scattare l’allarme': async () => {
        const s = JSON.parse(state)
        s.buildings.find(b => b.kind === 'caserma').fire = 12
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        await page.locator('#alarm').waitFor({ state: 'visible', timeout: 10000 })
        await page.keyboard.press(' ')
        await page.locator('#alarm button').filter({ hasText: /Caserma/ }).click()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-fuoco.png` })
        return page
      },
      'ai posti: col nemico vicino un tocco manda i tiratori sulle mura': async () => {
        const s = JSON.parse(state), k = s.buildings[0], M = s.size ?? 128
        let id = s.nextId
        for (let i = -4; i <= 5; i++) s.buildings.push({ id: id++, kind: 'muro', x: k.x + 7, y: k.y + i, hp: 300, active: true, owner: 0 })
        s.buildings.push({ id: id++, kind: 'scala', x: k.x + 6, y: k.y, hp: 60, active: true, owner: 0 })
        const x = k.x + 18, y = k.y
        s.units.push({ id: id++, kind: 'predone', x, y, hp: 4000, cd: 0, goal: null, owner: -1, tile: y * M + x, post: y * M + x, wait: 0 })
        s.nextId = id
        const page = await open({ ...devices['iPhone 13'] }, JSON.stringify(s))
        await press(page, /^Continua/)
        const call = page.locator('#alarm [data-posts]')
        await call.waitFor()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/posti.png` })
        await call.tap()
        const up = async () => { const s = await read(page), walls = new Set(s.buildings.filter(b => b.owner === 0 && (b.kind === 'muro' || b.kind === 'torre')).map(b => b.y * M + b.x))
          return s.units.filter(u => u.owner === 0 && u.kind === 'arciere' && walls.has(u.goal ?? u.tile)).length }
        for (let i = 0; i < 40 && await up() < 3; i++) await page.waitForTimeout(250)
        assert.equal(await up(), 3)
        await call.waitFor({ state: 'hidden' })
        return page
      },
      'l’addestramento evidenzia il pulsante da premere': async () => {
        const page = await open()
        await press(page, /^Gioca/); await press(page, /^Addestramento/)
        await page.locator('#tutorial').waitFor()
        await page.keyboard.down('d'); await page.waitForTimeout(900); await page.keyboard.up('d')
        await page.locator('#tabs button.hint').filter({ hasText: 'Risorse' }).click()
        await page.locator('#cat-risorse button.hint').filter({ hasText: 'Boscaiolo' }).waitFor()
        assert.match(await page.locator('#tutorialtext').innerText(), /^2\/15/)
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-guida.png` })
        return page
      },
      'conquista contro tre signori, molto facile': async () => {
        const page = await open()
        await press(page, /^Gioca/); await press(page, /^Nuova conquista/)
        await press(page, /^Difficoltà/); await press(page, /Dama di Ferro/); await press(page, /Conte Corvo/)
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-signori.png` })
        await press(page, /^Inizia/)
        await page.waitForTimeout(500)
        const s = await read(page)
        assert.deepEqual(s.bots.map(b => b.p), [1, 2, 3])
        assert.equal(s.difficulty, 'facilissimo')
        assert.match(await page.locator('#stats').innerText(), /rocche da abbattere/)
        return page
      },
      'conquista a mappa: assalto, nebbia, evento e trattative': async () => {
        const page = await open()
        await press(page, /^Gioca/); await press(page, /^Le dodici province/)
        await page.locator('[data-province=trono]').click()
        await page.locator('#card').getByText('troppo lontana').waitFor()
        await page.locator('[data-province=guado]').click()
        await press(page, /^Attaccate Guado/)
        const s = await begun(page)
        assert.equal(s.province, 'guado')
        s.players[0].event = { id: 'raccolto', until: s.time + 40 }
        s.rules.fog = true
        const next = await open({}, JSON.stringify(s))
        await press(next, /^Continua/)
        const gold = s.players[0].res.oro
        await next.locator('#council').getByRole('button', { name: /^Vendete/ }).click()
        await next.locator('#council').waitFor({ state: 'hidden' })
        assert.ok((await read(next)).players[0].res.oro >= gold + 45)
        assert.ok(await next.locator('#fog').isVisible())
        await next.locator('#menu').getByRole('button', { name: 'Menu' }).click()
        await press(next, /^Trattative/)
        await press(next, /^Offrite un tributo/)
        await next.locator('#lord').getByText('Accetto').waitFor()
        return next
      },
      'giostra: campione, posta, tre lance e il conto': async () => {
        const s = JSON.parse(state), [kx, ky] = [s.buildings[0].x, s.buildings[0].y]
        s.buildings.push({ id: s.nextId++, kind: 'campo', x: kx + 5, y: ky + 2, hp: 200, active: true, owner: 0 })
        s.rules = { ...s.rules, world: true, tactics: true }
        for (const u of s.units) u.hp = 200
        const page = await open({}, JSON.stringify(s)), panel = page.locator('#council')
        await press(page, /^Continua/)
        await page.waitForTimeout(800)
        const [x, y] = await page.evaluate(() => [innerWidth / 2 + (7 - 4) * 32 * 1.2, innerHeight / 2 + (7 + 4 - 2) * 16 * 1.2])
        await page.mouse.click(x, y)
        const popup = page.locator('#popup')
        await popup.getByRole('heading', { name: 'Campo di Marte' }).waitFor()
        await popup.getByRole('button', { name: /Il campione: Cavaliere/ }).click()
        await popup.getByRole('button', { name: /Posta: 100/ }).click()
        const gold = (await read(page)).players[0].res.oro
        await popup.getByRole('button', { name: /^In lizza/ }).click()
        await panel.getByText(/Ser Baldo/).waitFor()
        if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/giostra.png` }) }
        assert.ok((await read(page)).players[0].res.oro <= gold - 110, 'posta non pagata')
        // si corre finché c'è da correre: al più cinque volte
        for (let i = 0; i < 5; i++) {
          await panel.getByRole('button', { name: /^Scudo/ }).or(panel.getByText(/è battuto|vince\.|è resa/)).first().waitFor()
          if (!await panel.getByRole('button', { name: /^Scudo/ }).isVisible()) break
          await panel.getByRole('button', { name: /^Scudo/ }).click()
          await panel.getByText('Al galoppo!').waitFor()
        }
        await panel.getByText(/è battuto|vince\.|è resa/).waitFor()
        assert.equal((await read(page)).players[0].feast.joust.step, 'fine')
        return page
      },
      'le città: porte aperte, rivolta e doni': async () => {
        const page = await open()
        const march = m => page.evaluate(m => { localStorage.setItem('regni-di-brace-province', JSON.stringify(m)) }, m)
        const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('regni-di-brace-province')))
        const base = { own: ['brace', 'colle'], army: [], gold: 200, battles: 2, xp: 0, skills: [], touched: [] }
        await march({ ...base, fame: 70, faith: { colle: 60 }, gate: 'guado' })
        await press(page, /^Gioca/); await press(page, /^Le dodici province/)
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/porte.png` })
        await press(page, /^Entrate a Guado/)
        assert.deepEqual((await stored()).own, ['brace', 'colle', 'guado'])
        await page.locator('[data-province=colle]').click()
        await press(page, /^Fate riparare le case/)
        assert.equal((await stored()).faith.colle, 85)
        await press(page, /^Raddoppiate le tasse/)
        await page.getByText('prossima battaglia').waitFor()
        await march({ ...base, fame: -70, faith: { colle: 10 }, unrest: 'colle' })
        await press(page, /^Indietro/); await press(page, /^Le dodici province/)
        await page.locator('#card').getByText('Colle Alto si ribella').waitFor()
        await press(page, /^Domate Colle Alto/)
        const s = await begun(page)
        assert.equal(s.waves, 3); assert.equal(s.players[0].fame, -42)
        return page
      },
      'tra i signori: chi si odia, chi si allea, e la zizzania': async () => {
        const s = JSON.parse(state), [kx, ky] = [s.buildings[0].x, s.buildings[0].y]
        s.mode = 'conquista'; s.humans = 1; s.rules = { war: true, world: true, tactics: true }; s.time = 100
        const blank = () => ({ ...structuredClone(s.players[0]), res: { ...s.players[0].res } })
        s.players = [s.players[0], blank(), blank()]; s.stats = [0, 1, 2].map(() => ({ recruited: 0, lost: 0, razed: 0 }))
        s.bots = ['volpe', 'corvo'].map((lord, i) => ({ p: i + 1, lord, think: 1e9, attack: 1e9 }))
        for (const [i, dx, dy] of [[1, 40, 0], [2, 40, 40]]) s.buildings.push({ id: s.nextId++, kind: 'rocca', x: kx + dx, y: ky + dy, hp: 1500, active: true, owner: i })
        s.bonds = [{ a: 1, b: 2, v: 70, base: 70, state: 'lega', until: 400 }]
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        if (process.env.SHOTS) { await page.waitForTimeout(800); await page.locator('#minimap').screenshot({ path: `${process.env.SHOTS}/lega.png` }) }
        await page.locator('#menu').getByRole('button', { name: 'Menu' }).click()
        await press(page, /^Trattative/)
        await page.locator('#card').getByText(/alleati: attaccano insieme/).first().waitFor()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/trattative.png` })
        await press(page, /^Seminate zizzania/)
        await page.waitForTimeout(600)
        const now = await read(page)
        assert.ok(now.bonds[0].v !== 70 && now.players[0].res.oro < 490)
        return page
      },
      'una pianta si salva, si copia e si espugna': async () => {
        const page = await open({}, state)
        await press(page, /^Continua/)
        await page.waitForTimeout(300)
        await page.mouse.click(640, 400)
        await page.locator('#popup').getByRole('button', { name: /^Piante/ }).click()
        await press(page, /^Salvate il castello/)
        assert.match(await page.locator('#card textarea').inputValue(), /^RDB1-/)
        await press(page, /^Espugnate/)
        await page.waitForTimeout(500)
        const s = await read(page)
        assert.ok(s.fort && s.buildings.filter(b => b.owner === 1).length > 2)
        return page
      },
      'arte della guerra: mina, munizioni, dottrina, spie e scelta della vittoria': async () => {
        const start = await open()
        await press(start, /^Gioca/); await press(start, /^Nuova conquista/)
        await press(start, /^Vittoria/)
        if (process.env.SHOTS) await start.screenshot({ path: `${process.env.SHOTS}/ui-vittoria.png` })
        await press(start, /^Inizia/)
        const s = await begun(start), [kx, ky] = [s.buildings[0].x, s.buildings[0].y], me = s.players[0]
        assert.equal(s.aim, 'oro'); assert.ok(s.rules.tactics)
        s.rules.supply = true
        s.time = 300; me.eventAt = 1e9; Object.assign(me.res, { oro: 900, legno: 900, pietra: 900 })
        const base = s.units.find(u => u.owner === 0)
        const man = (kind, x, y) => { const i = y * (s.size ?? 128) + x; s.units.push({ ...base, id: s.nextId++, kind, x, y, tile: i, post: i, goal: null, hungry: true }) }
        s.units = s.units.filter(u => u.owner !== 0)
        man('geniere', kx + 1, ky + 5); man('trabucco', kx + 3, ky + 5); man('medico', kx + 5, ky + 5)
        for (const [kind, x, y] of [['caserma', -5, -4], ['officina', -5, 0], ['taverna', -5, 5], ['braciere', 5, 2], ['tenda', 5, -3], ['stendardo', 6, 0], ['palizzata', 7, 3], ['palizzata', 7, 4], ['pali', 8, 1]])
          s.buildings.push({ id: s.nextId++, kind, x: kx + x, y: ky + y, hp: 200, active: true, owner: 0 })
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/); await page.waitForTimeout(600)
        await press(page, /^Esercito/); await press(page, /^Tutti/)
        const panel = page.locator('#army')
        await panel.getByRole('button', { name: /^Pietre/ }).click()
        await panel.getByRole('button', { name: /^Giare/ }).waitFor()
        await panel.getByRole('button', { name: /^Mina/ }).click()
        await panel.locator('button.on').filter({ hasText: 'Mina' }).waitFor()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-arte.png` })
        await page.keyboard.press('Escape'); await page.waitForTimeout(200)
        await page.mouse.click(640, 400)
        await page.locator('#popup').getByRole('button', { name: /^Cavalleria/ }).click()
        await page.locator('#popup').getByText(/Dottrina Cavalleria/i).waitFor()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-dottrina.png` })
        await page.locator('#menu').getByRole('button', { name: 'Menu' }).click()
        await press(page, /^Trattative/); await press(page, /^Mandate una spia/)
        await page.waitForTimeout(400)
        const now = await read(page)
        assert.equal(now.players[0].doctrine, 'cavalleria')
        assert.equal(now.players[0].spy.v, 'spia')
        assert.equal(now.units.find(u => u.kind === 'trabucco').ammo, 'fuoco')
        return page
      },
      'col dito: mura a linea, correzione, pizzico, casa e demolizione': async () => {
        const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
        await page.locator('#card').getByRole('button', { name: /^Gioca/ }).tap()
        await page.locator('#card').getByRole('button', { name: /^Assedio a ondate/ }).tap()
        await page.locator('#card').getByRole('button', { name: /^Scudiero/ }).tap()
        await page.waitForTimeout(500)
        const cdp = await page.context().newCDPSession(page)
        const send = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) })
        const drag = async (from, to) => {
          await send('touchStart', from)
          for (let i = 1; i <= 8; i++) { await send('touchMove', from.map((v, k) => v + (to[k] - v) * i / 8)); await page.waitForTimeout(16) }
          await send('touchEnd')
          await page.waitForTimeout(120)
        }
        const count = kind => read(page).then(s => s.buildings.filter(b => b.kind === kind).length)
        const text = () => page.locator('#placetext').innerText()
        const shot = n => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/dito-${n}.png` })
        const tool = async (tab, name) => {
          await page.locator('#tabs button').filter({ hasText: tab }).tap()
          await page.locator('#rows .group button').filter({ hasText: name }).first().tap()
          await page.locator('#placing').waitFor()
        }
        await tool('Castello', 'Muro')
        // i pannelli devono farsi da parte
        await page.locator('#build').waitFor({ state: 'hidden' })
        // un pizzico non lascia mura per strada
        await send('touchStart', [150, 560]); await send('touchMove', [170, 560]); await send('touchStart', [170, 560], [260, 560])
        await send('touchMove', [150, 560], [290, 560]); await send('touchEnd'); await page.waitForTimeout(150)
        assert.match(await text(), /trascinate un dito/)
        await drag([90, 520], [250, 600])
        const first = Number(/×(\d+)/.exec(await text())[1])
        assert.ok(first > 2, await text())
        assert.equal(await count('muro'), 0, 'prima della conferma non si costruisce')
        await drag([250, 600], [290, 620])
        const longer = Number(/×(\d+)/.exec(await text())[1])
        assert.ok(longer > first, `${first} → ${longer}`)
        await shot('mura')
        await page.locator('#placeyes').tap(); await page.waitForTimeout(300)
        assert.equal(await count('muro'), longer)
        await page.locator('#placeno').tap()
        await page.locator('#build').waitFor()
        // la casa compare in vista su un posto valido; confermata, l'anteprima passa al posto accanto
        await tool('Popolo', 'Casa')
        assert.ok(!(await page.locator('#placeyes').getAttribute('class') ?? '').includes('poor'), await text())
        await shot('casa')
        await page.touchscreen.tap(120, 250)
        await page.waitForTimeout(100)
        await page.locator('#placeyes').tap(); await page.waitForTimeout(300)
        await page.locator('#placeyes').tap(); await page.waitForTimeout(300)
        assert.equal(await count('casa'), 2)
        await page.locator('#placeno').tap()
        // demolire chiede conferma: si tocca un muro sullo schermo
        await page.locator('#tabs button').filter({ hasText: 'Demolisci' }).tap()
        for (const p of [[120, 240], [120, 250], [130, 235], [110, 235]]) { 
          await page.touchscreen.tap(...p)
          // su una macchina lenta il pulsante si aggiorna dopo: un altro tocco toglierebbe la scelta
          if (await page.waitForFunction(() => document.querySelector('#placeyes').textContent.includes('('), null, { timeout: 1500 }).then(() => true, () => false)) break
        }
        assert.ok(!await page.locator('#tutorial.tip').isVisible(), 'il consiglio copre il campo mentre si lavora')
        assert.match(await page.locator('#placeyes').innerText(), /\(1\)/)
        assert.equal(await count('casa'), 2)
        await page.locator('#placeyes').tap(); await page.waitForTimeout(300)
        assert.equal(await count('casa'), 1)
        return page
      },
      'vista 3D: si gira e s’inclina, il clic prende rocca e soldati da ogni lato': async () => {
        const page = await open({ viewport: { width: 900, height: 600 } }, state, '{"view":"3d","quality":"bassa"}')
        await press(page, /^Continua/)
        await page.locator('#compass').waitFor({ timeout: 45000 })
        const popup = page.locator('#popup')
        await page.keyboard.press(' ')
        for (const key of ['e', 'e', 'r', 'q']) {
          const before = await needle(page)
          await page.keyboard.press(key)
          if (key !== 'r') await turned(page, before); else await page.waitForTimeout(900)
          await page.mouse.click(450, 300)
          await popup.getByText('Rocca').first().waitFor()
          await page.keyboard.press('Escape')
        }
        const before = await needle(page)
        await page.locator('#needle').click(); await turned(page, before)
        // la minimappa porta sui soldati: scorrere coi tasti dipenderebbe dalla velocità della macchina
        const now = await read(page), side = 2 * (now.size ?? 128), men = now.units.filter(u => u.owner === 0 && u.kind !== 'signore' && u.kind !== 'carovana')
        const mid = f => men.reduce((n, u) => n + f(u), 0) / men.length, size = await page.locator('#minimap').boundingBox()
        await page.mouse.click(size.x + (.5 + mid(u => u.x - u.y) / side) * size.width, size.y + mid(u => u.x + u.y) / side * size.height)
        await page.waitForTimeout(600)
        let taken = 0
        for (let i = 0; i < 6 && taken < 5; i++) {
          await page.mouse.move(5, 90); await page.mouse.down(); await page.mouse.move(670, 420, { steps: 5 }); await page.mouse.up()
          taken = await page.waitForFunction(() => { const n = Number(document.querySelector('#army header b')?.textContent); return n >= 5 && n }, null, { timeout: 4000 }).then(h => h.jsonValue(), () => 0)
        }
        assert.ok(taken >= 5, 'il riquadro prende i soldati')
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tre.png` })
        return page
      },
      'guasti: la grafica persa torna da sola, un errore nel disegno non ferma il gioco, dopo una chiusura brusca si riparte leggeri': async () => {
        const page = await open({ viewport: { width: 590, height: 410 }, hasTouch: true, isMobile: true }, state, '{"view":"3d","quality":"alta"}')
        await press(page, /^Continua/)
        const seen = () => page.waitForFunction(() => !document.querySelector('#tre').hidden && document.querySelector('#veil').hidden, null, { timeout: 90000 })
        await seen()
        // la tela della vista fissa intanto non occupa memoria
        assert.equal(await page.evaluate(() => document.querySelector('#world').width), 1)
        await page.evaluate(() => { const c = document.querySelector('#tre'); c.old = true; c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext() })
        await page.waitForFunction(() => !document.querySelector('#tre').old, null, { timeout: 30000 })
        await page.locator('#toast').getByText('La grafica si è interrotta').waitFor()
        await seen()
        assert.equal(await page.evaluate(() => document.querySelector('#tre').getContext('webgl2').isContextLost()), false)
        assert.match(await page.evaluate(() => localStorage.getItem('emberfief-guasto')), /scheda grafica.* truppe/)
        // un fotogramma va storto: il giro continua
        const turns = await page.evaluate(() => new Promise(done => {
          const good = window.innerWidth; let bad = 1, n = 0, inside = false
          Object.defineProperty(window, 'innerWidth', { configurable: true, get() { if (bad && inside) { bad = 0; throw new Error('prova') } return good } })
          const raf = requestAnimationFrame.bind(window)
          window.requestAnimationFrame = f => { if (!bad && ++n === 6) done(bad); return raf(t => { inside = true; try { f(t) } finally { inside = false } }) }
        }))
        assert.equal(turns, 0)
        assert.deepEqual(page.errors, [])
        assert.match(await page.evaluate(() => localStorage.getItem('emberfief-guasto')), /prova/)
        // chiusura di colpo: resta il segno di chi giocava, e al ritorno la grafica è leggera
        const brusque = await open({}, state)
        await brusque.evaluate(() => { localStorage.removeItem('emberfief-leggero') })
        await brusque.reload()
        assert.equal(await brusque.evaluate(() => localStorage.getItem('emberfief-leggero')), null)
        await brusque.addInitScript(() => { if (!sessionStorage.once) { sessionStorage.once = '1'; localStorage.setItem('emberfief-in-corso', '12 min, 90 truppe') } })
        await brusque.reload()
        await brusque.locator('#toast').getByText('si è chiuso da solo').waitFor()
        assert.equal(await brusque.evaluate(() => localStorage.getItem('emberfief-leggero')), '2')
        await press(brusque, /^Opzioni/)
        await brusque.getByRole('button', { name: /^Memoria grafica.*leggera/s }).waitFor()
        await brusque.getByRole('button', { name: /^Ultimo guasto/ }).waitFor()
        return brusque
      },
      'vista 3D col dito: due dita girano il campo, il muro si traccia dove si tocca': async () => {
        const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, state, '{"view":"3d","quality":"bassa"}')
        await page.locator('#card').getByRole('button', { name: /^Continua/ }).tap()
        await page.waitForFunction(() => !document.querySelector('#left').hidden, null, { timeout: 45000 })
        // i comandi della vista stanno nel ventaglio, e restano a portata finché non lo si chiude
        const start = await needle(page)
        await page.locator('#fanup').tap(); await page.locator('#left').tap(); await turned(page, start)
        assert.equal(await page.locator('#fan.open').count(), 1)
        await page.locator('#fanup').tap()
        const cdp = await page.context().newCDPSession(page)
        const send = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) })
        const before = await needle(page)
        const twist = async (wait, by) => {
          await send('touchStart', [130, 400]); await page.waitForTimeout(wait); await send('touchStart', [130, 400], [270, 400])
          for (let i = 1; i <= 6; i++) await send('touchMove', [130, 400 - i * by], [270, 400 + i * by])
          await send('touchEnd')
        }
        await twist(0, 12); await turned(page, before)
        // anche se il primo dito, fermo, ha già aperto il menù rapido
        const after = await needle(page)
        await twist(900, -12); await turned(page, after)
        assert.equal(await page.locator('#ring').count(), 0)
        await page.locator('#tabs button').filter({ hasText: 'Castello' }).tap()
        await page.locator('#rows .group button').filter({ hasText: 'Muro' }).first().tap()
        await page.locator('#placing').waitFor()
        await send('touchStart', [60, 170])
        for (let i = 1; i <= 8; i++) { await send('touchMove', [60 + i * 20, 170 + i * 2]); await page.waitForTimeout(16) }
        await send('touchEnd')
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tre-dito.png` })
        await page.waitForFunction(() => Number(/×(\d+)/.exec(document.querySelector('#placetext').textContent)?.[1]) > 2)
        return page
      },
      'partite rapide, annulla e replay finale': async () => {
        const page = await open()
        await press(page, /^Gioca/); await press(page, /^Partite rapide/); await press(page, /^Colpo di mano/)
        await page.waitForTimeout(9000)
        assert.match(await page.locator('#stats').innerText(), /abbattete il signore nemico: 9:/)
        await press(page, /^Castello/); await page.locator('#rows .group button').filter({ hasText: 'Muro' }).first().click()
        await page.mouse.move(500, 560); await page.mouse.down(); await page.mouse.move(700, 650, { steps: 12 }); await page.mouse.up()
        const walls = () => read(page).then(s => s.buildings.filter(b => b.kind === 'muro' && b.owner === 0).length)
        assert.ok(await walls() > 2)
        await page.locator('#undo').click()
        for (let i = 0; i < 20 && await walls(); i++) await page.waitForTimeout(200)
        assert.equal(await walls(), 0)
        await press(page, /^Menu/); await press(page, /^Menu principale/)
        const s = await read(page)
        Object.assign(s, { time: 599.5 })
        const end = await open({}, JSON.stringify(s))
        await press(end, /^Continua/)
        await end.locator('#end').waitFor()
        assert.match(await end.locator('#endtext').innerText(), /fallito/)
        // la pagina miniata
        await press(end, /^La cronaca miniata/)
        await end.locator('canvas.page').waitFor()
        assert.match(await end.locator('canvas.page').getAttribute('aria-label'), /Si narra che/)
        if (process.env.PAGINA) require('fs').writeFileSync(process.env.PAGINA, Buffer.from((await end.evaluate(() => document.querySelector('canvas.page').toDataURL('image/jpeg', .9))).split(',')[1], 'base64'))
        await end.getByRole('button', { name: /^Salva la pagina/ }).waitFor()
        return end
      },
      'dall’altra parte: Antiochia si difende da dentro, con la manovra pronta': async () => {
        const page = await open()
        await page.evaluate(() => { localStorage.setItem('regni-di-brace-campagna', '10'); localStorage.setItem('regni-di-brace-primati', '{"m9":77}') })
        await page.reload()
        await press(page, /^Gioca/); await press(page, /^Campagna/)
        await page.locator('.journey [data-stop="9"]').click()
        await press(page, /^Dall’altra parte: Dentro Antiochia/)
        await page.waitForTimeout(2500)
        assert.match(await page.locator('#stats').innerText(), /Dentro Antiochia: reggete ancora (20|19):/)
        const s = await read(page)
        assert.equal(s.other, 9)
        assert.ok(s.buildings.filter(b => b.owner === 0 && b.kind === 'muro').length > 20)
        // la manovra del popolo, coi soldati scelti
        s.units.filter(u => u.owner === 0 && u.kind !== 'signore').slice(0, 4).forEach(u => { u.kind = 'cavaliere' })
        const one = s.units.find(u => u.owner === 0 && u.kind === 'cavaliere')
        s.units.push({ ...one, id: s.nextId++, kind: 'lanciere', owner: 1, hp: 500, y: one.y + 9, tile: one.tile + 9 * 128, post: one.tile + 9 * 128, goal: null })
        const play = await open({}, JSON.stringify(s))
        await press(play, /^Continua/)
        await play.getByRole('button', { name: /^Esercito/ }).first().click()
        await press(play, /^Tutti/)
        await play.locator('#army [data-do="manovra"]').click()
        for (let i = 0; i < 20; i++) { if ((await read(play)).units.some(u => u.drill?.v === 'carica')) return play; await play.waitForTimeout(250) }
        assert.fail('nessuno carica')
      },
      'porto, sbarco, leghe e cronaca dell’assedio': async () => {
        const first = await open()
        await press(first, /^Gioca/); await press(first, /^Partite rapide/); await press(first, /^Colpo di mano/)
        await first.waitForTimeout(1500)
        const s = await read(first), M = s.size ?? 128, keep = s.buildings.find(b => b.kind === 'rocca' && b.owner === 0), X = keep.x + 6
        // un canale a est della rocca, e il porto in riva
        let map = ''
        for (let i = 0; i < M * M; i++) map += i % M >= X && i % M < X + 7 ? '~' : '.'
        const foe = s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)
        Object.assign(s, { map, sites: [], units: s.units.filter(u => u.kind === 'signore' && u.owner), folk: [], timer: 9999, time: 100, sky: 'variabile' })
        s.rules = { ...s.rules, tactics: true, world: true, war: true }; delete s.mission; delete s.quick
        s.buildings = [keep, foe]
        const put = (kind, x, y) => s.buildings.push({ id: s.nextId++, kind, x, y, hp: 200, active: true, owner: 0 })
        put('porto', X - 2, keep.y + 4)
        Object.assign(s.players[0], { pop: 40, eventAt: 1e9 }); Object.assign(s.players[0].res, { legno: 500, pietra: 500, oro: 900, pane: 500 })
        for (let i = 0; i < 6; i++) { const x = X - 4, y = keep.y + 5 + i, tile = y * M + x; s.units.push({ id: s.nextId++, kind: 'spadaccino', x, y, hp: 90, cd: 0, goal: null, owner: 0, tile, post: tile, wait: 0 }) }
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        const popup = page.locator('#popup'), z = 1.2, at = (x, y) => [640 + (x - y) * 32 * z, 400 + ((x + y - 2) * 16 - 16) * z]
        const until = async (test, what) => { for (let i = 0; i < 60; i++) { if (test(await read(page))) return; await page.waitForTimeout(250) } assert.fail(what) }
        await page.waitForTimeout(800)
        await page.mouse.click(...at(4.5, 4.5))
        await popup.getByRole('heading', { name: 'Porto' }).waitFor()
        assert.match(await popup.innerText(), /Pesca al \d+%/)
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-porto.png` })
        await popup.getByRole('button', { name: /^Nave mercantile/ }).click()
        await until(v => v.boats?.some(b => b.kind === 'mercante'), 'la nave non è partita')
        // chi è vicino s'imbarca, e la riva si indica con un tocco
        await popup.getByRole('button', { name: /^Sbarco/ }).click()
        await page.mouse.click(...at(13.5, -1))
        await until(v => v.boats?.some(b => b.kind === 'sbarco'), 'nessuna barca per lo sbarco')
        await until(v => v.boats?.some(b => b.men?.length), 'nessuno sale a bordo')
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-barca.png` })
        assert.deepEqual(page.errors, [])
        // tre signori, due in tregua: ci si allea e si sceglie la rocca
        const w = await read(page)
        const l = JSON.parse(JSON.stringify(w))
        delete l.boats
        l.players.push(JSON.parse(JSON.stringify(l.players[1]))); l.stats.push(JSON.parse(JSON.stringify(l.stats[1])))
        l.bots = [{ ...l.bots[0], p: 1 }, { ...l.bots[0], p: 2, lord: 'corvo' }]
        l.keeps = [[keep.x, keep.y], [foe.x, foe.y], [keep.x, foe.y - 30]]
        l.buildings.push({ ...foe, id: l.nextId++, x: keep.x, y: foe.y - 30, owner: 2 })
        l.pacts = [{ a: 0, b: 1, until: 9999 }]
        const lega = await open({}, JSON.stringify(l))
        await press(lega, /^Continua/); await lega.waitForTimeout(800)
        await press(lega, /^Menu/); await press(lega, /^Trattative/)
        await press(lega, /^Alleatevi/)
        for (let i = 0; i < 20 && !(await read(lega)).sides?.[1]; i++) await lega.waitForTimeout(250)
        assert.equal((await read(lega)).sides[1].team, 0)
        await press(lega, /^Menu/); await press(lega, /^Trattative/)
        await lega.getByRole('heading', { name: 'Assedio congiunto' }).waitFor()
        if (process.env.SHOTS) await lega.screenshot({ path: `${process.env.SHOTS}/ui-leghe.png` })
        await lega.locator('#card button').filter({ hasText: 'tutti contro questa rocca' }).first().click()
        for (let i = 0; i < 20 && !(await read(lega)).joint; i++) await lega.waitForTimeout(250)
        assert.equal((await read(lega)).joint.on, 2)
        return lega
      },
      'il rudere si rifà a metà prezzo, e chi ha perso due volte trova la missione più mite': async () => {
        const s = JSON.parse(state), M = s.size ?? 128, keep = s.buildings.find(b => b.kind === 'rocca' && b.owner === 0), x = keep.x + 5, y = keep.y + 5
        const map = '.'.repeat(M * M)
        Object.assign(s, { map, sites: [], units: s.units.filter(u => u.kind === 'signore'), folk: [], timer: 9999, buildings: s.buildings.filter(b => b.kind === 'rocca'), ruins: [{ kind: 'casa', x, y, n: 2, owner: 0, t: s.time }] })
        delete s.mission; Object.assign(s.players[0].res, { legno: 100, pietra: 100 })
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/); await page.waitForTimeout(800)
        const z = 1.2, spot = [640 + (x + .5 - keep.x - (y + .5 - keep.y)) * 32 * z, 400 + ((x + .5 - keep.x + y + .5 - keep.y - 2) * 16) * z]
        await page.mouse.click(...spot)
        await page.getByText(/Rudere: Casa\. Toccate di nuovo/).waitFor()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-rudere.png` })
        await page.waitForTimeout(500)
        await page.mouse.click(...spot)
        for (let i = 0; i < 40 && !(await read(page)).buildings.some(b => b.kind === 'casa'); i++) await page.waitForTimeout(250)
        const now = await read(page)
        assert.ok(now.buildings.some(b => b.kind === 'casa' && b.x === x && b.y === y), 'la casa non è stata rifatta')
        assert.equal(now.ruins, undefined)
        assert.ok(now.players[0].res.legno > 80, `ha speso troppo: resta ${now.players[0].res.legno}`)
        const camp = await open()
        await camp.evaluate(() => localStorage.setItem('regni-di-brace-sconfitte', '{"m0":3}'))
        await press(camp, /^Gioca/); await press(camp, /^Campagna/); await press(camp, /^1\./); await press(camp, /^Iniziate/); await camp.waitForTimeout(800)
        assert.equal((await read(camp)).ease, 2)
        // dalle Opzioni si toglie
        const plain = await open({}, undefined, '{"help":false}')
        await plain.evaluate(() => localStorage.setItem('regni-di-brace-sconfitte', '{"m0":3}'))
        await press(plain, /^Gioca/); await press(plain, /^Campagna/); await press(plain, /^1\./); await press(plain, /^Iniziate/); await plain.waitForTimeout(800)
        assert.equal((await read(plain)).ease, undefined)
        return page
      },
      'ospedale, carovana con scorta, molo fortificato e fiera di stagione': async () => {
        const first = await open()
        await press(first, /^Gioca/); await press(first, /^Partite rapide/); await press(first, /^Colpo di mano/)
        await first.waitForTimeout(1500)
        const s = await read(first), M = s.size ?? 128, keep = s.buildings.find(b => b.kind === 'rocca' && b.owner === 0), X = keep.x + 8
        let map = ''
        for (let i = 0; i < M * M; i++) map += i % M >= X && i % M < X + 9 ? '~' : '.'
        const foe = s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)
        Object.assign(s, { map, sites: [], folk: [], units: [], timer: 9999, time: 170, sky: 'variabile' })
        s.rules = { ...s.rules, tactics: true, world: true, war: true }; delete s.mission; delete s.quick
        s.buildings = [keep, foe]; s.bots = s.bots.map(b => ({ ...b, think: 9e9, attack: 9e9 }))
        const put = (kind, x, y) => { s.buildings.push({ id: s.nextId++, kind, x: keep.x + x, y: keep.y + y, hp: 150, active: true, owner: 0 }); return s.nextId - 1 }
        const ward = put('ospedale', 4, 4); put('mercato', 0, 5); const inn = put('taverna', 5, 0); put('porto', 6, -4)
        for (let i = 0; i < 4; i++) { const x = keep.x - 2 - i, y = keep.y + 4, tile = y * M + x; s.units.push({ id: s.nextId++, kind: 'lanciere', x, y, tile, post: tile, goal: null, hp: 60, cd: 0, wait: 0, owner: 0 }) }
        s.wounded = [{ id: s.nextId++, kind: 'spadaccino', owner: 0, x: keep.x + 3, y: keep.y + 9, until: 9e8 }]
        Object.assign(s.players[0], { pop: 60, eventAt: 1e9, fairTurn: 1, bazaar: { at: inn, spot: [keep.x - 4, keep.y - 1], season: 1, until: 9e8, sold: [] } }); Object.assign(s.players[0].res, { legno: 500, pietra: 500, oro: 900, pane: 500, ferro: 200 })
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        const popup = page.locator('#popup'), z = 1.2, at = (x, y) => [640 + (x - y) * 32 * z, 400 + ((x + y - 2) * 16 - 16) * z]
        const until = async (test, what) => { for (let i = 0; i < 80; i++) { if (test(await read(page))) return; await page.waitForTimeout(250) } assert.fail(what) }
        const shot = async n => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-${n}.png` }) }
        await page.waitForTimeout(800)
        await page.mouse.click(...at(4.5, 4.5))
        await popup.getByRole('heading', { name: 'Ospedale da campo' }).waitFor()
        await until(v => v.wounded?.[0]?.bed === ward, 'nessuno raccoglie il ferito')
        await popup.getByText(/Spadaccino: in piedi/).waitFor(); await shot('ospedale')
        await page.keyboard.press('Escape'); await popup.waitFor({ state: 'hidden' })
        await page.mouse.click(...at(5.5, .5))
        await popup.getByText(/Fiera d’estate/).waitFor()
        await popup.getByRole('button', { name: /^Spezie/ }).click()
        await until(v => v.players[0].bazaar.sold.includes('spezie'), 'spezie non comprate'); await shot('fiera')
        await page.keyboard.press('Escape'); await popup.waitFor({ state: 'hidden' })
        await page.mouse.click(...at(.5, 5.5))
        await popup.getByRole('button', { name: /^Carovana con scorta/ }).click()
        await until(v => v.units.some(u => u.trip) && v.units.some(u => u.guard), 'carovana non partita')
        await popup.getByText(/La carovana va verso/).waitFor(); await shot('carovana')
        await page.keyboard.press('Escape'); await popup.waitFor({ state: 'hidden' })
        await page.mouse.click(...at(6.5, -3.5))
        await popup.getByRole('button', { name: /^Molo fortificato/ }).first().click()
        await popup.getByRole('button', { name: /^Balista del molo/ }).first().click()
        await popup.getByText(/Balista sul molo/).waitFor(); await shot('molo')
        assert.equal((await read(page)).buildings.find(b => b.kind === 'porto').up, 2)
        return page
      },
      'gara della fiera, torce, passo silenzioso e covo dei briganti': async () => {
        const first = await open()
        await press(first, /^Gioca/); await press(first, /^Partite rapide/); await press(first, /^Colpo di mano/)
        await first.waitForTimeout(1500)
        const s = await read(first), M = s.size ?? 128, keep = s.buildings.find(b => b.kind === 'rocca' && b.owner === 0), foe = s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)
        Object.assign(s, { map: '.'.repeat(M * M), sites: [], folk: [], units: [], timer: 9999, time: 215, sky: 'notte', denAt: 1e9 })
        s.rules = { ...s.rules, tactics: true, world: true, war: true, fog: false }; delete s.mission; delete s.quick
        s.buildings = [keep, foe]; s.bots = s.bots.map(b => ({ ...b, think: 9e9, attack: 9e9 }))
        const put = (kind, x, y) => { s.buildings.push({ id: s.nextId++, kind, x: keep.x + x, y: keep.y + y, hp: 300, active: true, owner: 0 }); return s.nextId - 1 }
        const man = (kind, x, y, o = {}) => { const tile = (keep.y + y) * M + keep.x + x; s.units.push({ id: s.nextId++, kind, x: keep.x + x, y: keep.y + y, tile, post: tile, goal: null, hp: 60, cd: 0, wait: 0, owner: 0, ...o }) }
        const inn = put('taverna', 5, 0); put('locanda', 0, 5); for (let i = 0; i < 5; i++) put('muro', -3, i)
        man('arciere', 3, 4); man('arciere', 4, 4); man('lanciere', 13, 7, { owner: 1, hp: 900 })
        s.dens = [{ id: s.nextId++, x: keep.x + 5, y: keep.y - 5, gold: 80, since: 0, next: 9e8, by: -2, grip: 0 }]
        Object.assign(s.players[0], { pop: 60, eventAt: 1e9, fairTurn: 1, bazaar: { at: inn, spot: [keep.x - 6, keep.y - 1], season: 1, until: 9e8, sold: [] } }); Object.assign(s.players[0].res, { legno: 500, pietra: 500, oro: 900, pane: 500 })
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        const popup = page.locator('#popup'), z = 1.2, at = (x, y) => [640 + (x - y) * 32 * z, 400 + ((x + y - 2) * 16 - 16) * z]
        const until = async (test, what) => { for (let i = 0; i < 80; i++) { if (test(await read(page))) return; await page.waitForTimeout(250) } assert.fail(what) }
        const shot = async n => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-${n}.png` }) }
        await page.waitForTimeout(800)
        await page.mouse.click(...at(1, 1))
        await popup.getByRole('button', { name: /^Torce sulle mura/ }).click()
        await until(v => v.players[0].lights === true, 'torce non accese'); await shot('torce')
        await page.keyboard.press('Escape'); await popup.waitFor({ state: 'hidden' })
        await page.mouse.click(...at(.5, 5.5))
        await popup.getByRole('heading', { name: 'Locanda di posta' }).waitFor()
        await popup.getByText(/i briganti non osano/).waitFor()
        await page.keyboard.press('Escape'); await popup.waitFor({ state: 'hidden' })
        // i due arcieri, col riquadro di selezione; poi in silenzio
        const [a, b] = at(3, 4)
        await page.mouse.move(a - 70, b - 60); await page.mouse.down(); await page.mouse.move(a + 90, b + 40, { steps: 5 }); await page.mouse.up()
        await page.getByRole('button', { name: /^Passo silenzioso/ }).click()
        await until(v => v.units.filter(u => u.sneak).length >= 2, 'nessuno striscia'); await shot('silenzio')
        await page.keyboard.press('Escape')
        await page.mouse.click(...at(5.5, -4.5)); await page.getByText(/^Covo di briganti/).waitFor()
        await page.mouse.click(...at(5.5, .5))
        await popup.getByRole('button', { name: 'Contro: Bravo' }).click()
        const tabs = popup.getByRole('button', { name: 'Azioni', exact: true }); if (await tabs.isVisible()) await tabs.click()
        await shot('gara')
        await popup.getByRole('button', { name: /^Alla gara/ }).click()
        await until(v => v.players[0].contest?.v === 'arco' && v.players[0].contest.to === 1, 'gara non partita')
        const council = page.locator('#council'); await council.getByText(/Le bandierine/).waitFor(); await page.waitForTimeout(700); await shot('bersagli')
        await council.getByRole('button', { name: /^Dritto/ }).click()
        await until(v => !!v.players[0].contest?.last, 'nessuna freccia'); await shot('frecce')
        return page
      },
      'capobanda, casello con pattuglia, canile, parola d’ordine e campione ospite': async () => {
        const first = await open()
        await press(first, /^Gioca/); await press(first, /^Partite rapide/); await press(first, /^Colpo di mano/)
        await first.waitForTimeout(1500)
        const s = await read(first), M = s.size ?? 128, keep = s.buildings.find(b => b.kind === 'rocca' && b.owner === 0), foe = s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)
        Object.assign(s, { map: '.'.repeat(M * M), sites: [], folk: [], units: [], pacts: [], timer: 9999, time: 215, sky: 'notte', denAt: 1e9 })
        s.rules = { ...s.rules, tactics: true, world: true, war: true, fog: false }; delete s.mission; delete s.quick
        s.buildings = [keep, foe]; s.bots = s.bots.map(b => ({ ...b, think: 9e9, attack: 9e9 }))
        const put = (kind, x, y, owner = 0, o = {}) => { s.buildings.push({ id: s.nextId++, kind, x: keep.x + x, y: keep.y + y, hp: 300, active: true, owner, ...o }); return s.nextId - 1 }
        const man = (kind, x, y, o = {}) => { const tile = (keep.y + y) * M + keep.x + x; s.units.push({ id: s.nextId++, kind, x: keep.x + x, y: keep.y + y, tile, post: tile, goal: null, hp: 60, cd: 0, wait: 0, owner: 0, ...o }) }
        const inn = put('taverna', 5, 0), post = put('casello', 0, 5); put('canile', 5, 5)
        // la porta regge finché serve: su una macchina lenta gli uomini di ronda fanno in tempo ad abbatterla
        const gate = put('porta', -4, 4, 1, { hp: 1e6 })
        for (let i = 0; i < 4; i++) man('spadaccino', -2 + (i & 1), 8 + (i >> 1), { hp: 150 })
        const e = { x: foe.x + 5, y: foe.y + 5 }; for (let i = 0; i < 2; i++) { const tile = e.y * M + e.x + i; s.units.push({ id: s.nextId++, kind: 'arciere', x: e.x + i, y: e.y, tile, post: tile, goal: null, hp: 60, cd: 0, wait: 0, owner: 1, kills: 9 }) }
        const den = s.nextId++; s.dens = [{ id: den, x: keep.x + 5, y: keep.y - 5, gold: 80, since: 0, next: 9e8, by: -2, grip: 0, chief: 1 }]
        Object.assign(s.players[0], { pop: 60, eventAt: 1e9, fairTurn: 1, captive: { chief: 4, price: 77, until: 9e8 }, word: { to: 1, until: 9e8 }, bazaar: { at: inn, spot: [keep.x - 6, keep.y - 1], season: 1, until: 9e8, sold: [] } }); Object.assign(s.players[0].res, { legno: 500, pietra: 500, oro: 900, pane: 500 })
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        const popup = page.locator('#popup'), council = page.locator('#council'), z = 1.2, at = (x, y) => [640 + (x - y) * 32 * z, 400 + ((x + y - 2) * 16 - 16) * z]
        const until = async (test, what) => { for (let i = 0; i < 80; i++) { if (test(await read(page))) return; await page.waitForTimeout(250) } assert.fail(what) }
        const shot = async n => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-${n}.png` }) }
        await council.getByRole('heading', { name: 'Mora dei Rovi' }).waitFor(); await shot('prigioniero')
        await council.getByRole('button', { name: /^Fatelo giurare/ }).click()
        await until(v => !v.players[0].captive && v.players[0].oath > v.time, 'nessun giuramento')
        await page.mouse.click(...at(5.5, -4.5))
        await council.getByRole('heading', { name: 'La Gazza' }).waitFor(); await shot('capobanda')
        await council.getByRole('button', { name: /^Pagateli/ }).click()
        await until(v => v.dens[0].pay?.p === 0, 'banda non pagata')
        await page.mouse.click(...at(.5, 5.5))
        await popup.getByText(/Strada sicura al/).waitFor()
        await popup.getByRole('button', { name: /^Mandate una pattuglia/ }).click()
        await until(v => v.units.filter(u => u.beat === post).length === 3, 'nessuna pattuglia')
        await popup.getByRole('button', { name: /^Richiamate la pattuglia/ }).waitFor(); await shot('casello')
        await popup.getByRole('button', { name: /Esoso/ }).click()
        await until(v => v.players[0].rules?.pedaggio === 2, 'tariffa non cambiata')
        await page.keyboard.press('Escape'); await popup.waitFor({ state: 'hidden' })
        await page.mouse.click(...at(5.5, 5.5))
        await popup.getByText(/cani fanno la ronda/).waitFor(); await shot('canile')
        await page.keyboard.press('Escape'); await popup.waitFor({ state: 'hidden' })
        await page.mouse.click(...at(1, 1))
        await popup.getByRole('button', { name: /^Cambiate la parola/ }).click()
        await until(v => v.players[0].wordBack > v.time, 'parola non cambiata')
        await page.keyboard.press('Escape'); await popup.waitFor({ state: 'hidden' })
        // l'uomo rimasto, e poi quelli di ronda, davanti alla porta altrui
        const [a, b] = at(-2, 8)
        await page.mouse.move(a - 90, b - 60); await page.mouse.down(); await page.mouse.move(a + 90, b + 70, { steps: 5 }); await page.mouse.up()
        const say = page.getByRole('button', { name: /^Dite la parola/ }); await say.waitFor(); await shot('parola'); await say.click()
        await until(v => v.buildings.find(o => o.id === gate).ajar > v.time && !v.players[0].word, 'porta chiusa')
        await page.keyboard.press('Escape')
        await page.mouse.click(...at(5.5, .5))
        await popup.getByRole('button', { name: /^Contro: Campione di/ }).click()
        const tabs = popup.getByRole('button', { name: 'Azioni', exact: true }); if (await tabs.isVisible()) await tabs.click()
        await popup.getByRole('button', { name: /^Alla gara/ }).click()
        await until(v => v.players[0].contest?.guest === 1, 'campione non sfidato'); await council.getByText(/campione di/i).first().waitFor(); await shot('ospite')
        return page
      },
      'squadra al pozzo, faro, borghi e classifica della sfida': async () => {
        const first = await open()
        await press(first, /^Gioca/); await press(first, /^Partite rapide/); await press(first, /^Colpo di mano/)
        await first.waitForTimeout(1500)
        const s = await read(first), M = s.size ?? 128, keep = s.buildings.find(b => b.kind === 'rocca' && b.owner === 0), X = keep.x + 8
        let map = ''
        for (let i = 0; i < M * M; i++) map += i % M >= X && i % M < X + 9 ? '~' : '.'
        const foe = s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)
        Object.assign(s, { map, sites: [], folk: [], units: s.units.filter(u => u.kind === 'signore' && u.owner), timer: 9999, time: 100, sky: 'variabile' })
        s.rules = { ...s.rules, tactics: true, world: true, war: true }; delete s.mission; delete s.quick
        s.buildings = [keep, foe]; s.bots = s.bots.map(b => ({ ...b, think: 9e9, attack: 9e9 }))
        const put = (kind, x, y) => s.buildings.push({ id: s.nextId++, kind, x, y, hp: 150, active: true, owner: 0 })
        put('casa', keep.x, keep.y + 5); put('casa', keep.x - 4, keep.y + 5); put('casa', keep.x - 4, keep.y + 9); put('taverna', keep.x, keep.y + 9); put('pozzo', keep.x + 5, keep.y + 5); put('faro', keep.x + 6, keep.y)
        Object.assign(s.players[0], { pop: 60, eventAt: 1e9 }); Object.assign(s.players[0].res, { legno: 500, pietra: 500, oro: 900, pane: 500, ferro: 200 })
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        const popup = page.locator('#popup'), z = 1.2, at = (x, y) => [640 + (x - y) * 32 * z, 400 + ((x + y - 2) * 16 - 16) * z]
        const until = async (test, what) => { for (let i = 0; i < 60; i++) { if (test(await read(page))) return; await page.waitForTimeout(250) } assert.fail(what) }
        await page.waitForTimeout(800)
        await page.mouse.click(...at(5, 5))
        await popup.getByRole('heading', { name: 'Pozzo' }).waitFor()
        await popup.getByRole('button', { name: /^Squadra antincendio/ }).first().click()
        await until(v => v.folk.filter(p => p.squad).length === 3, 'squadra non arrivata')
        await popup.getByText(/3 uomini accorrono/).waitFor()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-pozzo.png` })
        await page.keyboard.press('Escape'); await popup.waitFor({ state: 'hidden' })
        await page.mouse.click(...at(6.5, .5))
        await popup.getByRole('heading', { name: 'Faro' }).waitFor(); await popup.getByText(/Acceso/).waitFor()
        await page.keyboard.press('Escape'); await popup.waitFor({ state: 'hidden' })
        await page.mouse.click(...at(0.5, 5.5))
        await popup.getByText(/Borgo dell’oste/).waitFor(); await page.waitForTimeout(700); assert.ok(await popup.getByText(/Borgo dell’oste/).isVisible())
        assert.equal((await read(page)).players[0].boroughs.length, 1)
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-borgo.png` })
        // la classifica: i signori, un amico che arriva da un collegamento, il collegamento per gli altri
        const menu = await open()
        const board = async p => { const t = p.getByRole('table', { name: 'Classifica della settimana' }); await t.waitFor(); return t.locator('tr').allInnerTexts() }
        await press(menu, /^Gioca/); await press(menu, /^Sfida della settimana/)
        assert.equal((await board(menu)).length, 6)
        await menu.evaluate(() => { const week = Math.floor((Date.now() - Date.UTC(2026, 0, 5)) / 6048e5); localStorage.setItem('regni-di-brace-sfide', JSON.stringify([{ week, name: 'Ada', time: 300 }])); localStorage.setItem('regni-di-brace-nome', '"Ada"'); window.sent = ''; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.sent = t } } }) })
        await press(menu, /^Indietro/); await press(menu, /^Sfida della settimana/)
        const rows = await board(menu); assert.equal(rows.length, 7); assert.match(rows[0], /Ada/)
        if (process.env.SHOTS) await menu.screenshot({ path: `${process.env.SHOTS}/ui-classifica.png` })
        await press(menu, /^Mandate la classifica/)
        const url = await menu.evaluate(() => window.sent); assert.match(url, /#sfida=RDBS/)
        const pal = await open(); assert.equal((await pal.evaluate(() => localStorage.getItem('regni-di-brace-sfide'))) ?? '[]', '[]')
        await pal.evaluate(h => { location.hash = h }, url.split('#')[1])
        assert.match((await board(pal))[0], /Ada/); assert.equal(await pal.evaluate(() => location.hash), '')
        return page
      },
      'campana, tetti di tegole, frecce incendiarie e cantiere': async () => {
        const first = await open()
        await press(first, /^Gioca/); await press(first, /^Partite rapide/); await press(first, /^Colpo di mano/)
        await first.waitForTimeout(1500)
        const s = await read(first), M = s.size ?? 128, keep = s.buildings.find(b => b.kind === 'rocca' && b.owner === 0), X = keep.x + 7
        let map = ''
        for (let i = 0; i < M * M; i++) map += i % M >= X && i % M < X + 7 ? '~' : '.'
        const foe = s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)
        Object.assign(s, { map, sites: [], folk: [], units: s.units.filter(u => u.kind === 'signore' && u.owner), timer: 9999, time: 100, sky: 'variabile' })
        s.rules = { ...s.rules, tactics: true, world: true, war: true }; delete s.mission; delete s.quick
        s.buildings = [keep, foe]; s.bots = s.bots.map(b => ({ ...b, think: 9e9, attack: 9e9 }))
        const put = (kind, x, y) => s.buildings.push({ id: s.nextId++, kind, x, y, hp: 150, active: true, owner: 0 })
        put('casa', keep.x, keep.y + 5); put('casa', keep.x - 4, keep.y + 5); put('cantiere', X - 3, keep.y + 3)
        Object.assign(s.players[0], { pop: 40, eventAt: 1e9 }); Object.assign(s.players[0].res, { legno: 500, pietra: 500, oro: 900, pane: 500, ferro: 200 })
        const ax = keep.x + 1, ay = keep.y + 9, tile = ay * M + ax
        s.units.push({ id: s.nextId++, kind: 'arciere', x: ax, y: ay, hp: 40, cd: 0, goal: null, owner: 0, tile, post: tile, wait: 0 })
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        const popup = page.locator('#popup'), z = 1.2, at = (x, y) => [640 + (x - y) * 32 * z, 400 + ((x + y - 2) * 16 - 16) * z]
        const until = async (test, what) => { for (let i = 0; i < 60; i++) { if (test(await read(page))) return; await page.waitForTimeout(250) } assert.fail(what) }
        await page.waitForTimeout(800)
        // i tetti: a tutte le case insieme
        await page.mouse.click(...at(0.5, 5.5))
        await popup.getByRole('heading', { name: 'Casa' }).waitFor()
        await popup.getByRole('button', { name: /^Tetto di tegole a tutte/i }).click()
        await until(v => v.buildings.filter(b => b.kind === 'casa' && b.up === 1).length === 2, 'tetti non rifatti')
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-tegole.png` })
        // il cantiere ferra gli scafi
        assert.equal(await popup.locator('.grid button:visible').filter({ hasNotText: /\S/ }).count(), 0, 'riquadri vuoti')
        await page.keyboard.press('Escape'); await popup.waitFor({ state: 'hidden' })
        await page.mouse.click(...at(5.4, 4.4))
        await popup.getByRole('heading', { name: 'Cantiere navale' }).waitFor()
        await popup.getByRole('button', { name: /^Scafo ferrato/ }).click()
        await until(v => v.players[0].refit?.v === 'scafo', 'lavoro non cominciato')
        await popup.getByText(/ancora \d+ s di lavoro/).waitFor()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-cantiere.png` })
        // la campana, dal tasto e poi dal pulsante in alto
        await page.keyboard.press('k')
        await until(v => v.players[0].bell !== undefined, 'la campana non suona')
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-campana.png` })
        await page.locator('[data-bell="0"]').click()
        await until(v => v.players[0].bell === undefined, 'la campana non tace')
        // l'arciere accende le frecce
        await page.keyboard.press('Escape')
        await page.keyboard.press('q')
        if (!await page.locator('[data-arrows]').count()) await page.mouse.click(at(1, 9)[0], at(1, 9)[1] - 6)
        await page.locator('[data-arrows="fuoco"]').click()
        await until(v => v.units.find(u => u.kind === 'arciere').ammo === 'fuoco', 'frecce non accese')
        await page.locator('[data-arrows="pietra"]').waitFor()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-incendiarie.png` })
        return page
      },
      'galee, catena, vassalli e filmato della cronaca': async () => {
        const first = await open()
        await press(first, /^Gioca/); await press(first, /^Partite rapide/); await press(first, /^Colpo di mano/)
        await first.waitForTimeout(1500)
        const s = await read(first), M = s.size ?? 128, keep = s.buildings.find(b => b.kind === 'rocca' && b.owner === 0), X = keep.x + 6
        // un canale a est della rocca, e il porto in riva
        let map = ''
        for (let i = 0; i < M * M; i++) map += i % M >= X && i % M < X + 7 ? '~' : '.'
        const foe = s.buildings.find(b => b.kind === 'rocca' && b.owner === 1)
        Object.assign(s, { map, sites: [], units: s.units.filter(u => u.kind === 'signore' && u.owner), folk: [], timer: 9999, time: 100, sky: 'variabile' })
        s.rules = { ...s.rules, tactics: true, world: true, war: true }; delete s.mission; delete s.quick
        s.buildings = [keep, foe]
        const put = (kind, x, y) => s.buildings.push({ id: s.nextId++, kind, x, y, hp: 200, active: true, owner: 0 })
        put('porto', X - 2, keep.y + 4)
        Object.assign(s.players[0], { pop: 40, eventAt: 1e9 }); Object.assign(s.players[0].res, { legno: 500, pietra: 500, oro: 900, pane: 500, ferro: 200 })
        // rocca in pezzi, e niente pietra per rifarla
        foe.hp = 300; s.players[1].res.pietra = 0
        for (let i = 0; i < 6; i++) { const x = X - 4, y = keep.y + 5 + i, tile = y * M + x; s.units.push({ id: s.nextId++, kind: 'spadaccino', x, y, hp: 90, cd: 0, goal: null, owner: 0, tile, post: tile, wait: 0 }) }
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        const popup = page.locator('#popup'), z = 1.2, at = (x, y) => [640 + (x - y) * 32 * z, 400 + ((x + y - 2) * 16 - 16) * z]
        const until = async (test, what) => { for (let i = 0; i < 60; i++) { if (test(await read(page))) return; await page.waitForTimeout(250) } assert.fail(what) }
        await page.waitForTimeout(800)
        await page.mouse.click(...at(4.5, 4.5))
        await popup.getByRole('heading', { name: 'Porto' }).waitFor()
        await popup.getByRole('button', { name: /^Catena del porto/ }).click()
        await until(v => v.buildings.find(b => b.kind === 'porto').chain > 0, 'catena non tesa')
        await popup.getByText(/Catena tesa/).waitFor()
        await popup.getByRole('button', { name: /^Galea da guerra/ }).click()
        await until(v => v.boats?.some(b => b.kind === 'guerra'), 'la galea non è in acqua')
        await popup.getByRole('button', { name: /^All’abbordaggio/ }).click()
        await until(v => v.players[0].board, 'le galee non vanno all’abbordaggio')
        await popup.getByRole('button', { name: /^Rotta delle galee/ }).click()
        await page.mouse.click(...at(8.5, 0))
        await until(v => v.boats?.[0].post !== undefined, 'la galea non ha preso la rotta')
        await page.waitForTimeout(1500)
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-galea.png` })
        // il nemico è alle strette, con un altro signore ancora in piedi: giura, e si governa da Trattative
        const l = JSON.parse(JSON.stringify(await read(page)))
        l.players.push(JSON.parse(JSON.stringify(l.players[1]))); l.stats.push(JSON.parse(JSON.stringify(l.stats[1])))
        l.bots = [{ ...l.bots[0], p: 1 }, { ...l.bots[0], p: 2, lord: 'corvo' }]
        l.keeps = [[keep.x, keep.y], [foe.x, foe.y], [keep.x, foe.y - 30]]
        l.buildings.push({ ...foe, hp: 1500, id: l.nextId++, x: keep.x, y: foe.y - 30, owner: 2 })
        const oath = await open({}, JSON.stringify(l))
        await press(oath, /^Continua/); await oath.waitForTimeout(800)
        await press(oath, /^Menu/); await press(oath, /^Trattative/); if (process.env.SHOTS) await oath.screenshot({ path: `${process.env.SHOTS}/ui-patti.png` }); await press(oath, /^Pretendete il giuramento/)
        for (let i = 0; i < 20 && !(await read(oath)).vassals; i++) await oath.waitForTimeout(250)
        await press(oath, /^Menu/); await press(oath, /^Trattative/)
        await oath.getByText(/Vostro vassallo\. Fedeltà \d+%/).waitFor()
        if (process.env.SHOTS) await oath.screenshot({ path: `${process.env.SHOTS}/ui-vassalli.png` })
        await press(oath, /^Decima pesante/)
        for (let i = 0; i < 20 && (await read(oath)).vassals[0].tithe !== 2; i++) await oath.waitForTimeout(250)
        assert.equal((await read(oath)).vassals[0].tithe, 2)
        // se resta un nemico solo e giura, è vittoria: la cronaca diventa un filmato
        const e = JSON.parse(JSON.stringify(await read(page)))
        const end = await open({}, JSON.stringify(e))
        await press(end, /^Continua/); await end.waitForTimeout(9000)
        await press(end, /^Menu/); await press(end, /^Trattative/); await press(end, /^Pretendete il giuramento/)
        await press(end, /^Rivedi/)
        const reel = end.getByRole('button', { name: 'Fatene un filmato' })
        await reel.click()
        const link = end.getByRole('link', { name: 'Scaricate' })
        await link.waitFor({ timeout: 150000 })
        const film = await link.evaluate(async a => { const b = await (await fetch(a.href)).blob(); return { name: a.download, type: b.type, size: b.size } })
        assert.match(film.name, /\.(webm|mp4)$/); assert.ok(film.size > 20000, `filmato di ${film.size} byte`)
        if (process.env.SHOTS) { const data = await link.evaluate(async a => Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer()))); require('node:fs').writeFileSync(`${process.env.SHOTS}/${film.name}`, Buffer.from(data)); await end.screenshot({ path: `${process.env.SHOTS}/ui-filmato.png` }) }
        return end
      },
      'avviso di copyright: all’avvio, da tastiera, anche a 320 punti': async () => {
        const page = await open({ viewport: { width: 320, height: 640 } }, null, '{"avviso":1}')
        const box = page.getByRole('dialog', { name: 'Avviso di copyright' }), focus = () => page.evaluate(() => document.activeElement.id || document.activeElement.tagName)
        await box.waitFor()
        assert.equal(await focus(), 'avvisotitolo')
        assert.match(await box.innerText(), /Tutti i diritti riservati/)
        // niente scorrimento di lato, bersagli comodi, testo leggibile
        assert.ok(await page.evaluate(() => ['avviso', 'avvisotesto'].every(i => { const e = document.getElementById(i); return e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().right <= innerWidth })))
        assert.ok((await box.getByRole('button').boundingBox()).height >= 44 && (await box.locator('label').boundingBox()).height >= 44)
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-avviso-320.png` })
        // dietro è tutto fermo, e il giro dei tasti resta dentro
        assert.equal(await page.evaluate(() => { const b = document.querySelector('#card button'); b.focus(); return document.activeElement === b }), false)
        const met = []
        for (let i = 0; i < 4; i++) { await page.keyboard.press('Tab'); met.push(await focus()) }
        assert.deepEqual(met, ['avvisotesto', 'A', 'INPUT', 'BUTTON'])
        await page.keyboard.press('Escape'); await box.waitFor({ state: 'hidden' })
        await press(page, /^© 2026 Riccardo Bortolussi/); await box.waitFor()
        await box.getByRole('button', { name: /^Ho letto/ }).click(); await box.waitFor({ state: 'hidden' })
        // torna a ogni avvio, finché non si chiede di non mostrarlo più
        await page.reload(); await box.waitFor()
        await box.getByRole('checkbox').check(); await box.getByRole('button', { name: /^Ho letto/ }).click()
        await page.reload(); await page.getByRole('button', { name: /^Gioca/ }).waitFor()
        assert.equal(await box.count(), 0)
        return page
      },
      'ordini agli edifici: razioni, limiti e piazza': async () => {
        const s = JSON.parse(state), keep = s.buildings[0], me = s.players[0]
        s.buildings = [keep]; s.rules = { ...s.rules, tactics: true, world: true }
        const add = (kind, dx, dy) => s.buildings.push({ id: s.nextId++, kind, x: keep.x + dx, y: keep.y + dy, hp: 200, active: true, owner: 0 })
        add('granaio', -4, 0); add('forno', 0, 5); add('prigione', 5, 0)
        Object.assign(me, { pop: 14, prisoners: 2 }); Object.assign(me.res, { pane: 300, oro: 200, farina: 80 })
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        const popup = page.locator('#popup'), rules = async () => (await read(page)).players[0]
        const pick = async (dx, dy, name) => {
          const shut = popup.getByRole('button', { name: 'Chiudi' })
          if (await shut.isVisible()) await shut.click()
          await page.mouse.click(...await page.evaluate(([x, y]) => { const z = 1.2; return [innerWidth / 2 + (x - y) * 32 * z, innerHeight / 2 + ((x + y - 2) * 16 - 16) * z] }, [dx, dy]))
          await popup.getByRole('heading', { name }).waitFor()
          if (process.env.SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOTS}/ordini-${name}.png` }) }
        }
        const until = async test => { for (let i = 0; i < 20; i++) { if (test(await rules())) return true; await page.waitForTimeout(200) } return false }
        await pick(-3.5, .5, 'Granaio')
        await popup.getByRole('button', { name: 'Razioni: Mezze' }).click()
        assert.ok(await until(p => p.rules?.razioni === 1), 'razioni')
        await pick(.5, 5.5, 'Forno')
        await popup.getByRole('button', { name: 'Limite di pane: 200' }).click()
        await popup.getByRole('button', { name: 'Che pane: Bianco' }).click()
        assert.ok(await until(p => p.caps?.pane === 200 && p.rules.farina === 2), 'forno')
        await popup.getByText('Fermo: magazzino pieno').waitFor()
        await pick(5.5, .5, 'Prigione')
        await popup.getByRole('button', { name: /^Esecuzione in piazza/ }).click()
        assert.ok(await until(p => p.prisoners === 1 && p.boons?.odio), 'piazza')
        assert.ok((await rules()).fame < 0, 'la fama non se ne accorge')
        // tutto il regno in una schermata sola
        await press(page, /^Rapporto/); await page.locator('#card').getByRole('button', { name: /^Governo/ }).click()
        await page.locator('.govern').getByRole('button', { name: 'Razioni: Doppie' }).click()
        assert.ok(await until(p => p.rules.razioni === 3), 'governo')
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/governo.png` })
        // sul telefono il riquadro ha due schede
        const phone = await open({ viewport: { width: 430, height: 900 }, hasTouch: true, isMobile: true }, JSON.stringify(s))
        await press(phone, /^Continua/)
        await phone.waitForTimeout(700)
        const box = phone.locator('#popup')
        for (const lift of [0, 16, 32, -16]) {
          await phone.touchscreen.tap(...await phone.evaluate(up => { const z = window.innerWidth < 700 ? .9 : 1.2; return [innerWidth / 2 + -4 * 32 * z, innerHeight / 2 + (-5 * 16 - up) * z] }, lift))
          await phone.waitForTimeout(500)
          if (await box.isVisible()) break
        }
        await box.getByRole('heading', { name: 'Granaio' }).waitFor()
        if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/ordini-regole.png` })
        await box.getByRole('button', { name: 'Azioni', exact: true }).tap()
        await box.getByRole('button', { name: /^Aprite i granai/ }).waitFor()
        assert.equal(await box.getByRole('button', { name: 'Razioni: Mezze' }).isVisible(), false)
        if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/ordini-telefono.png` })
        return page
      },
      'altro dispositivo: il codice porta i progressi': async () => {
        const page = await open()
        await page.evaluate(() => { localStorage.setItem('regni-di-brace-campagna', '5'); localStorage.setItem('regni-di-brace-primati', '{"m0":77}') })
        await press(page, /^Opzioni/); await press(page, /^Altro dispositivo/); await press(page, /^Preparate il codice/)
        const code = await page.getByLabel('Copiatelo sull’altro dispositivo:').inputValue()
        const other = await open()
        other.on('dialog', d => d.accept())
        await press(other, /^Opzioni/); await press(other, /^Altro dispositivo/)
        await other.getByLabel('Codice ricevuto:').fill(code)
        await other.evaluate(() => { window.prima = true })
        await press(other, /^Usate il codice/)
        await other.waitForFunction(() => !window.prima && document.querySelector('#card button'))
        await press(other, /^Gioca/)
        await other.locator('#card').getByText('5/29 missioni').waitFor()
        await press(other, /^Sfida della settimana/)
        await other.locator('#card').getByText('ancora').first().waitFor()
        return other
      },
      'altro dispositivo: il collegamento unisce i progressi': async () => {
        const sender = await open({ permissions: ['clipboard-read', 'clipboard-write'] })
        await sender.evaluate(() => { localStorage.setItem('regni-di-brace-primati', '{"m0":111,"m1":90}'); localStorage.setItem('regni-di-brace-campagna', '2') })
        await sender.reload()
        await press(sender, /^Opzioni/); await press(sender, /dispositiv/i); await press(sender, /^Mandate i progressi/)
        await sender.locator('#toast').filter({ hasText: 'copiato' }).waitFor()
        const link = await sender.evaluate(() => navigator.clipboard.readText())
        const page = await open()
        await page.evaluate(() => localStorage.setItem('regni-di-brace-primati', '{"m0":150,"m2":70}'))
        page.on('dialog', d => d.accept())
        await Promise.all([page.waitForEvent('load'), page.evaluate(url => { location.hash = new URL(url).hash }, link)])
        const got = await page.evaluate(() => [localStorage.getItem('regni-di-brace-primati'), localStorage.getItem('regni-di-brace-campagna'), location.hash])
        assert.deepEqual([JSON.parse(got[0]), got[1], got[2]], [{ m0: 111, m1: 90, m2: 70 }, '2', ''])
        page.errors.push(...sender.errors)
        return page
      },
      'prima partita: la guida mostra il braciere, i consigli e il primo edificio': async () => {
        const page = await open({ ...devices['iPhone 13'] })
        await press(page, /^Prima partita/)
        await page.locator('#tutorial').waitFor()
        const [w, h] = await page.evaluate(() => [innerWidth, innerHeight]), touch = await page.context().newCDPSession(page)
        const finger = (type, x, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
        for (let i = 0; i < 4 && !(await page.locator('#fan.hint').count()); i++) {
          await finger('touchStart', w * .7, h * .4)
          for (let k = 1; k <= 8; k++) await finger('touchMove', w * (.7 - k * .08), h * .4)
          await finger('touchEnd'); await page.waitForTimeout(300)
        }
        await page.locator('#fan.hint #fanup').waitFor()
        await page.locator('#fanup').tap()
        await page.locator('#tutorialtext').filter({ hasText: 'Consigli' }).waitFor()
        await page.locator('#fanup').tap()
        await page.locator('#tutorialtext').filter({ hasText: 'Boscaiolo' }).waitFor()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-prima.png` })
        await page.reload()
        assert.equal(await page.getByRole('button', { name: /^Prima partita/ }).count(), 0, 'dopo la prima volta sta tra le lezioni')
        return page
      },
      'fotografia: senza comandi, tre carte, e si salva un’immagine': async () => {
        const page = await open({}, state, JSON.stringify({ view: '3d' }))
        // sul server il 3D si disegna senza scheda grafica: un tocco riuscito può restare in coda quasi un minuto
        if (process.env.CI) page.setDefaultTimeout(120000)
        await press(page, /^Continua/)
        await page.locator('#tre').waitFor({ state: 'visible' })
        await page.keyboard.press('Escape'); await press(page, /^Fotografia/)
        for (const id of ['#top', '#hud', '#minimap', '#compass']) assert.equal(await page.locator(id).isVisible(), false, id)
        await page.waitForTimeout(3000)
        for (const paper of ['naturale', 'pergamena', 'incisione']) {
          await page.locator('#photopaper').filter({ hasText: paper }).waitFor()
          if (paper === 'pergamena') { await page.locator('#photopaper').click(); continue }
          const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#photoshoot').click()])
          assert.equal(file.suggestedFilename(), 'emberfief.jpg')
          const path = await file.path(), size = require('node:fs').statSync(path).size
          assert.ok(size > 60000, `immagine vuota: ${size}`)
          if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/foto-${paper}.jpg`)
          if (paper === 'naturale') await page.locator('#photopaper').click()
        }
        await page.locator('#photoend').click()
        assert.equal(await page.locator('#top').isVisible(), true)
        return page
      },
      'lettura: testi grandi e colori distinti': async () => {
        const page = await open(devices['iPhone 14'])
        await press(page, /^Opzioni/)
        const size = () => page.locator('#card button').first().evaluate(b => b.getBoundingClientRect().height)
        const before = await size()
        await press(page, /^Testi/)
        assert.ok(await size() > before * 1.08)
        const wide = await page.locator('#card').evaluate(c => c.scrollWidth - c.clientWidth)
        assert.ok(wide <= 1, `esce di ${wide}`)
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-testi.png` })
        const again = await open({}, state, JSON.stringify({ large: true, distinct: true }))
        assert.equal(await again.evaluate(() => document.body.classList.contains('large')), true)
        await press(again, /^Opzioni/)
        await again.getByRole('button', { name: /^Colori dei regni.*daltonici/ }).waitFor()
        assert.deepEqual(again.errors, [])
        return page
      },
      'imprese: il menu mostra quelle compiute e quelle da compiere': async () => {
        const page = await open()
        await page.evaluate(() => localStorage.setItem('regni-di-brace-imprese', JSON.stringify({ brace: 1766700000000, 'contro-ferro': 1766700000000 })))
        await page.reload()
        await press(page, /^Imprese/)
        assert.equal(await page.locator('.deeds .on').count(), 2)
        assert.equal(await page.locator('.deeds > div').count(), 27)
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-imprese.png` })
        await press(page, /^Indietro/)
        return page
      },
      'al tocco la barra dell’esercito sta in basso': async () => {
        const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
        await page.locator('#card').getByRole('button', { name: /^Gioca/ }).tap()
        await page.locator('#card').getByRole('button', { name: /^Seconda lezione/ }).tap()
        await page.waitForTimeout(1500)
        await page.locator('#tabs button').filter({ hasText: 'Esercito' }).tap()
        await page.locator('#rows .group button').filter({ hasText: 'Tutti' }).first().tap()
        const bar = page.locator('#army.bar')
        await bar.waitFor()
        await page.locator('#build').waitFor({ state: 'hidden' })
        const box = await bar.boundingBox()
        assert.ok(box.y > 844 * .7 && box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box))
        for (const b of await bar.locator('.orders button').all()) assert.ok((await b.boundingBox()).height >= 44)
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/barra.png` })
        await bar.getByRole('button', { name: 'Accerchia' }).tap()
        await page.waitForTimeout(500)
        const s = await read(page)
        assert.ok(s.units.filter(u => u.owner === 0 && u.goal !== null).length >= 13)
        await bar.getByRole('button', { name: /^✕/ }).tap()
        await page.locator('#build').waitFor()
        return page
      },
      'prigione, breccia e obiettivo secondario': async () => {
        const s = JSON.parse(state), [kx, ky] = [s.buildings[0].x, s.buildings[0].y]
        s.mission = 2; s.players[0].prisoners = 3
        s.buildings.push({ id: s.nextId++, kind: 'prigione', x: kx - 2, y: ky - 5, hp: 300, active: true, owner: 0 })
        s.rubble = [{ i: (ky + 9) * (s.size ?? 128) + kx + 1, t: 9999 }, { i: (ky + 9) * (s.size ?? 128) + kx + 2, t: 9999 }]
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        await page.waitForTimeout(800)
        assert.match(await page.locator('#stats').innerText(), /★ non perdete edifici/)
        const at = await page.evaluate(([x, y]) => { const z = 1.2; return [innerWidth / 2 + (x - y) * 32 * z, innerHeight / 2 + ((x + y) - 2) * 16 * z] }, [-1.5, -4.5])
        await page.mouse.click(at[0], at[1])
        await page.locator('#popup').getByText('Prigionieri 3/8').waitFor()
        assert.ok(!(await page.locator('#popup').innerText()).includes('<'), 'codice in vista nel riquadro')
        await page.locator('#popup').getByRole('button', { name: /^Riscatto/ }).click()
        await page.locator('#popup').getByText('Prigionieri 0/8').waitFor()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-prigione.png` })
        return page
      },
      'su telefono i pannelli restano nello schermo': async () => {
        const page = await resume(devices['iPhone 13'])
        await press(page, /^Esercito/); await press(page, /^Tutti/)
        await page.locator('#army.bar .chips b').waitFor()
        for (const id of ['#army', '#realm', '#fanup']) {
          const box = await page.locator(id).boundingBox(), view = page.viewportSize()
          assert.ok(box && box.x >= 0 && box.x + box.width <= view.width + 1 && box.y + box.height <= view.height + 1, `${id} esce dallo schermo`)
        }
        // telefono e tavoletta: il riquadro dell'esercito non copre quello del regno
        for (const size of [page.viewportSize(), { width: 1180, height: 820 }]) {
          await page.setViewportSize(size); await page.waitForTimeout(900)
          const a = await page.locator('#army').boundingBox(), r = await page.locator('#realm').boundingBox()
          assert.ok(r.y + r.height <= a.y + 1, `il regno finisce sull'esercito a ${size.width}: ${r.y + r.height} > ${a.y}`)
        }
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-mob.png` })
        return page
      },
      'su iPhone 16 Pro Max un solo pulsante apre i comandi, niente si sovrappone': async () => {
        let last
        for (const [width, height, safe] of [[440, 956, { st: 62, sb: 34, sl: 0, sr: 0 }], [956, 440, { st: 0, sb: 21, sl: 62, sr: 62 }]]) {
          const page = last = await resume({ viewport: { width, height }, hasTouch: true, isMobile: true })
          // l'isola e la barra di sistema, che qui non ci sono
          await page.evaluate(safe => { for (const [k, v] of Object.entries(safe)) document.documentElement.style.setProperty(`--${k}`, `${v}px`); dispatchEvent(new Event('resize')) }, safe)
          await page.waitForTimeout(500)
          const box = id => page.locator(id).evaluate(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] })
          const apart = (a, b, what) => assert.ok(a[2] <= b[0] + 1 || b[2] <= a[0] + 1 || a[3] <= b[1] + 1 || b[3] <= a[1] + 1, `${what} si sovrappongono (${width}×${height}): ${a.map(Math.round)} e ${b.map(Math.round)}`)
          const inside = (r, what) => assert.ok(r[0] >= safe.sl && r[1] >= safe.st && r[2] <= width - safe.sr && r[3] <= height - safe.sb, `${what} fuori dall'area sicura (${width}×${height}): ${r.map(Math.round)}`)
          const panels = ['#stats', '#build', '#realm', '#minimap', '#fanup']
          for (const [i, a] of panels.entries()) { inside(await box(a), a); for (const b of panels.slice(i + 1)) apart(await box(a), await box(b), `${a} e ${b}`) }
          assert.equal(await page.locator('#pause').evaluate(e => !!e.closest('[inert]')), true, 'da chiuso i comandi non si toccano')
          await page.locator('#fanup').tap(); await page.waitForTimeout(1200)
          const ids = ['#pause', '#speed', '#boxmode', '#fanup', '.petal [aria-label=Menu]', '.petal [aria-label=Rapporto]'], boxes = await Promise.all(ids.map(box))
          boxes.forEach((a, i) => { assert.ok(a[2] - a[0] >= 48, `${ids[i]} è piccolo`); inside(a, ids[i]); boxes.slice(i + 1).forEach((b, k) => apart(a, b, `${ids[i]} e ${ids[i + 1 + k]}`)) })
          if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-rami-${width}.png` })
          await page.locator('#boxmode').tap()
          assert.equal(await page.locator('#fan.open').count(), 0, 'dopo la scelta si chiude')
          await page.waitForFunction(() => document.querySelector('#fanup b').textContent === '▭')
          await page.locator('#fanup').tap(); await page.waitForTimeout(700); await page.locator('.petal [aria-label=Menu]').tap()
          await page.locator('#card').getByRole('button', { name: /^Riprendi/ }).waitFor()
          if (width === 440) await page.close()
        }
        return last
      },
      'consigli: dicono cosa costruire e portano dove si può': async () => {
        const page = await open({ viewport: { width: 1200, height: 760 } })
        await press(page, /^Subito in battaglia/)
        const card = page.locator('#cat-consigli > button').first()
        await card.waitFor()
        assert.match(await card.innerText(), /Boscaiolo/)
        assert.match(await page.locator('#cat-consigli .stage').innerText(), /Accampamento[^]*Villaggio/)
        await card.click(); await page.waitForTimeout(400)
        // il posto proposto è al centro: basta un clic
        await page.mouse.click(600, 380); await page.waitForTimeout(700)
        assert.ok((await read(page)).buildings.some(b => b.kind === 'boscaiolo' && b.owner === 0), 'il boscaiolo si posa al centro della vista')
        await page.keyboard.press('Escape')
        await page.waitForFunction(() => !/Boscaiolo/.test(document.querySelector('#cat-consigli').textContent))
        // il siniscalco costruisce da sé, finché non lo si ritira
        const built = async () => (await read(page)).buildings.filter(b => b.owner === 0).length, before = await built()
        await page.locator('[data-steward][aria-pressed=false]').click()
        await page.locator('[data-steward][aria-pressed=true]').waitFor()
        for (let i = 0; i < 60 && await built() === before; i++) await page.waitForTimeout(250)
        assert.ok(await built() > before, 'il siniscalco non ha costruito')
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/siniscalco.png` })
        await page.locator('[data-steward][aria-pressed=true]').click()
        await page.locator('[data-steward][aria-pressed=false]').waitFor()
        await page.locator('#tabs button').filter({ hasText: 'Popolo' }).click()
        assert.equal(await page.locator('#cat-popolo button').filter({ hasText: 'Casa' }).count(), 1)
        assert.equal(await page.locator('#cat-castello button').filter({ hasText: /^Casa/ }).count(), 0)
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-consigli.png` })
        return page
      },
      'la qualità bassa carica i fogli ridotti': async () => {
        const page = await resume({}, '{"quality":"bassa"}')
        const sheets = await page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(n => /sprites\d/.test(n)))
        assert.ok(sheets.length && sheets.every(n => n.includes('-lo.webp')), sheets.join())
        // i ridotti devono venire dallo stesso atlante dei fogli interi
        const sizes = await page.evaluate(urls => Promise.all(urls.map(async lo => {
          const [a, b] = await Promise.all([lo, lo.replace('-lo', '')].map(async src => { const i = new Image(); i.src = src; await i.decode(); return i.naturalHeight }))
          return [a, Math.ceil(b / 2)]
        })), sheets)
        for (const [a, b] of sizes) assert.equal(a, b, 'fogli ridotti superati: tools/shrink_sprites.py')
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-bassa.png` })
        return page
      },
      'lingua: chi non parla italiano trova l’inglese, e si cambia dalle opzioni': async () => {
        const page = await open({ locale: 'en-GB' })
        // `open` lascia nell'archivio l'avviso già letto, come chi ha giocato prima: resta in italiano
        await page.getByRole('button', { name: /^Opzioni/ }).click()
        await Promise.all([page.waitForURL(/en\.html/), page.getByRole('button', { name: /^Lingua/ }).click()])
        await press(page, /^Play/); await press(page, /^New conquest/); await press(page, /^Start/)
        await page.locator('#stats').getByText('Spring').waitFor()
        await page.getByText('Woodcutter').first().waitFor()      // i consigli arrivano un attimo dopo la partita
        const words = await page.evaluate(() => document.body.innerText)
        assert.ok(/Woodcutter/.test(words) && !/ (il|della|sono|vostr[aeio]) /.test(words), words.slice(0, 400))
        const clean = await browser.newContext({ locale: 'en-GB' }), fresh = await clean.newPage()
        opened.getStore()?.push(clean)
        await fresh.goto(URL); await fresh.waitForURL(/en\.html/)
        return page
      },
      'controller, raggi e gradi: si punta, si sceglie, si vede fin dove arriva': async () => {
        const page = await open({}, undefined, JSON.stringify({ ages: true }))
        await page.evaluate(() => {
          window.pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }
          navigator.getGamepads = () => [window.pad]
          dispatchEvent(new Event('gamepadconnected'))
        })
        const where = () => page.evaluate(() => new DOMMatrix(getComputedStyle(document.getElementById('hand')).transform)).then(m => [m.e, m.f])
        /** Porta il puntatore su un pulsante con la levetta, e preme A. */
        const pick = async target => {
          await target.waitFor()
          for (let i = 0; i < 400; i++) {
            const box = await target.boundingBox(), [x, y] = await where(), dx = box.x + box.width / 2 - x, dy = box.y + box.height / 2 - y, n = Math.hypot(dx, dy)
            if (n < Math.min(box.width, box.height) * .35) break
            const k = n > 200 ? 1 : .45
            await page.evaluate(a => { window.pad.axes = [...a, 0, 0] }, [dx / n * k, dy / n * k]); await page.waitForTimeout(16)
          }
          await page.evaluate(() => { window.pad.axes = [0, 0, 0, 0] }); await page.waitForTimeout(120)
          for (const on of [true, false]) { await page.evaluate(on => { window.pad.buttons[0] = { pressed: on, value: +on } }, on); await page.waitForTimeout(160) }
        }
        await pick(page.getByRole('button', { name: /^Gioca/ }).first())
        await pick(page.getByRole('button', { name: /^Nuova conquista/ }).first())
        await press(page, /^Inizia/)
        await page.locator('#stats').getByText('Primavera').waitFor()
        await press(page, /^Cibo/)
        const hut = page.getByRole('button', { name: /^Capanna dei cacciatori/ }).first()
        await hut.scrollIntoViewIfNeeded(); await pick(hut)
        const [x, y] = await where()
        for (let i = 0; i < 80 && (await where())[1] > y - 300; i++) { await page.evaluate(() => { window.pad.axes = [0, -.6, 0, 0] }); await page.waitForTimeout(16) }
        await page.evaluate(() => { window.pad.axes = [0, 0, 0, 0] })
        await page.locator('#placetext').getByText(/elvaggina/).waitFor()
        await page.waitForTimeout(1500)
        assert.equal(await page.getByText('Il disegno ha un problema').count(), 0)
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-raggio.png` })
        assert.ok(x > 0)
        // coi gradi accesi la taverna aspetta il Villaggio
        await page.keyboard.press('Escape')
        await page.locator('button.shut').first().waitFor({ state: 'attached' })
        assert.equal((await read(page)).rules.ages, true)
        return page
      },
    }
    // pagine separate, quattro alla volta: tutte insieme si rubano il processore. ONLY=testo ne sceglie alcune, SHARD=0/3 un terzo
    const queue = Object.entries(tests).filter(([name]) => name.includes(process.env.ONLY ?? ''))
      .filter((_, i) => { const [k, n] = (process.env.SHARD ?? '0/1').split('/').map(Number); return i % n === k })
    // senza scheda grafica il 3D occupa tutto il processore e ferma le pagine accanto: quelle prove girano dopo, una alla volta
    const heavy = queue.filter(([name]) => /3D|^fotografia/.test(name)), light = queue.filter(t => !heavy.includes(t))
    const work = async list => { for (let t; (t = list.shift());) {
      const [name, run] = t, contexts = []
      try {
        const page = await opened.run(contexts, run)
        assert.deepEqual(page.errors, [])
        console.log('ok  ', name)
      } catch (e) {
        failed++; console.log('NO  ', name, '\n', e.message)
        // che cosa c'era sullo schermo: serve quando succede solo sul server
        for (const page of contexts.flatMap(c => c.pages())) console.log('  finestra:', page.errors, page.loads, await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 300)).catch(e => e.message))
      }
      await Promise.all(contexts.map(c => c.close().catch(() => {})))
    } }
    await Promise.all(Array.from({ length: process.env.CI ? 2 : 4 }, () => work(light)))
    await work(heavy)
  } finally {
    await browser.close()
    server.kill()
  }
  process.exit(failed ? 1 : 0)
}
main().catch(e => { console.error(e); process.exit(1) })
