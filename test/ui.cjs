/** Prove dell'interfaccia in un browser vero: `npm run build && npm run test:ui`. */
const { chromium, devices } = require('playwright')
const { spawn } = require('node:child_process')
const assert = require('node:assert/strict')
const PORT = 5199, URL = `http://localhost:${PORT}`

/** Partita preparata: borgo con mercato, ponte, porta, torre ferita e nove soldati. */
const prepare = () => {
  const s = JSON.parse(localStorage.getItem('regni-di-brace'))
  let id = s.nextId
  const [kx, ky] = [s.buildings[0].x, s.buildings[0].y]
  const add = (kind, dx, dy, hp) => s.buildings.push({ id: id++, kind, x: kx + dx, y: ky + dy, hp, active: true, owner: 0 })
  add('caserma', -4, 6, 300); add('ponte', 0, 7, 300); add('torre', 3, 7, 200); add('mercato', -5, 0, 150)
  const kinds = ['arciere', 'arciere', 'arciere', 'lanciere', 'lanciere', 'spadaccino', 'cavaliere', 'balista', 'catapulta']
  kinds.forEach((kind, i) => {
    const x = kx - 4 + i % 5 * 2, y = ky + 10 + Math.floor(i / 5) * 2, tile = y * 128 + x
    s.units.push({ id: id++, kind, x, y, hp: 40, cd: 0, goal: null, owner: 0, tile, post: tile, wait: 0, kills: i ? 0 : 3 })
  })
  Object.assign(s.players[0].res, { legno: 500, pietra: 500, oro: 500, pane: 500 })
  s.players[0].pop = 40; s.nextId = id; s.timer = 9999
  delete s.mission   // altrimenti con queste scorte sarebbe già vinta
  return JSON.stringify(s)
}

async function main() {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  let failed = 0
  try {
    for (let i = 0; ; i++) {
      try { if ((await fetch(URL)).ok) break } catch { /* non ancora pronto */ }
      if (i > 50) throw new Error('Il server non risponde')
      await new Promise(r => setTimeout(r, 200))
    }
    const open = async (opts = {}, state, options) => {
      const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, ...opts })).newPage()
      page.errors = []
      page.setDefaultTimeout(15000)
      page.on('pageerror', e => page.errors.push(e.message))
      await page.addInitScript(([s, o]) => {
        if (s) localStorage.setItem('regni-di-brace', s)
        if (o) localStorage.setItem('regni-di-brace-opzioni', o)
      }, [state, options])
      await page.goto(URL)
      return page
    }
    const press = (page, name) => page.getByRole('button', { name }).first().click()
    const read = page => page.evaluate(() => { dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('regni-di-brace')) })

    const first = await open()
    await press(first, /^Campagna/); await press(first, /^1\./)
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
      'la missione parte con la guida': async () => {
        assert.ok(await first.locator('#tutorial').isVisible())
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
      'un danno fa scattare l’allarme': async () => {
        const s = JSON.parse(state)
        s.buildings.find(b => b.kind === 'caserma').fire = 12
        const page = await open({}, JSON.stringify(s))
        await press(page, /^Continua/)
        await page.locator('#alarm').waitFor({ state: 'visible', timeout: 10000 })
        await page.locator('#alarm').click()
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-fuoco.png` })
        return page
      },
      'su telefono i pannelli restano nello schermo': async () => {
        const page = await resume(devices['iPhone 13'])
        await press(page, /^Esercito/); await press(page, /^Tutti/)
        await page.locator('#army header b').waitFor()
        for (const id of ['#army', '#build', '#boxmode']) {
          const box = await page.locator(id).boundingBox(), view = page.viewportSize()
          assert.ok(box && box.x >= 0 && box.x + box.width <= view.width + 1 && box.y + box.height <= view.height + 1, `${id} esce dallo schermo`)
        }
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ui-mob.png` })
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
    }
    // pagine separate: le prove non dipendono l'una dall'altra
    await Promise.all(Object.entries(tests).map(async ([name, run]) => {
      try {
        const page = await run()
        assert.deepEqual(page.errors, [])
        console.log('ok  ', name)
      } catch (e) { failed++; console.log('NO  ', name, '\n', e.message) }
    }))
  } finally {
    await browser.close()
    server.kill()
  }
  process.exit(failed ? 1 : 0)
}
main().catch(e => { console.error(e); process.exit(1) })
