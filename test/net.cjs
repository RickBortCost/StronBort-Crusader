/** Prove di rete in browser veri: LAN in quattro (con uscita e rientro) e WebRTC in tre. */
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const PORT = 5198

async function main() {
  const { startServer } = await import('../server/lan.mjs')
  const server = startServer(PORT)
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  let failed = 0
  const open = async () => {
    const page = await (await browser.newContext({ viewport: { width: 640, height: 420 }, locale: 'it-IT' })).newPage()
    page.setDefaultTimeout(20000)
    page.on('pageerror', e => errors.push(e.message))
    // vista fissa: quattro scene 3D senza scheda grafica fermerebbero la macchina. VISTA=3d per provarla
    await page.addInitScript(view => { localStorage.setItem('regni-di-brace-avviso', '1'); localStorage.setItem('regni-di-brace-opzioni', JSON.stringify({ quality: 'bassa', view })) }, process.env.VISTA ?? '2d')
    await page.goto(`http://localhost:${PORT}`)
    await press(page, /^Multigiocatore/)
    return page
  }
  const press = (page, name) => page.locator('#card').getByRole('button', { name }).first().click()
  const playing = page => page.locator('#overlay').waitFor({ state: 'hidden' })
  const goal = page => page.locator('#stats').innerText()
  const host = async (humans, extra = []) => {
    const h = await open()
    await press(h, 'Ospita')
    for (let i = 2; i < humans; i++) await press(h, /^Giocatori/)
    for (const name of extra) await press(h, name)
    await press(h, 'Crea partita')
    return h
  }
  const join = async room => {
    const p = await open()
    await press(p, 'Partecipa')
    await p.locator('#card input').fill(room)
    await press(p, 'Entra')
    return p
  }

  const tests = {
    'LAN: in quattro, uno esce e rientra al suo posto': async () => {
      const h = await host(4, [/^Modalità/])
      const room = await h.locator('#card h1').nth(1).innerText()
      const a = await join(room), b = await join(room)
      await h.getByText('Collegati: 3/4').waitFor()
      const c = await join(room)
      await Promise.all([h, a, b, c].map(playing))
      // ognuno vede come rivali gli altri tre
      for (const [i, p] of [h, a, b, c].entries()) {
        await p.waitForFunction(() => /rocche da abbattere/.test(document.querySelector('#stats').textContent))
        const text = await goal(p)
        for (const n of [1, 2, 3, 4]) assert.equal(text.includes(`giocatore ${n}`), n !== i + 1, `${i + 1}: ${text}`)
      }
      await a.close()
      await h.getByText(/giocatore 2 si è scollegato/).first().waitFor()
      const back = await join(room)
      await playing(back); await playing(h)
      assert.ok(!(await goal(back)).includes('giocatore 2'))
    },
    'LAN: si può iniziare e proseguire senza tutti': async () => {
      const h = await host(3, [/Barone Fango/])
      const room = await h.locator('#card h1').nth(1).innerText()
      const a = await join(room)
      await press(h, 'Inizia in 2')
      await playing(h); await playing(a)
      // i nomi arrivano col primo stato mandato da chi ospita: su una macchina carica può volerci un attimo
      await a.waitForFunction(() => /Dama di Ferro.*Barone Fango/s.test(document.querySelector('#stats').textContent))
      await a.close()
      await press(h, /^Continua senza/)
      await playing(h)
    },
    'WebRTC: un codice per ogni ospite': async () => {
      const h = await host(3, [/^Collegamento/])
      const pages = [h]
      for (let n = 1; n < 3; n++) {
        const offer = h.locator('#card textarea').first()
        await h.waitForFunction(([n]) => document.querySelector('#card').textContent.includes(`Collegati: ${n}/3`) && document.querySelector('#card textarea')?.value.length > 50, [n])
        const p = await open()
        await press(p, 'Partecipa'); await press(p, /^Collegamento/)
        await p.locator('#card textarea').fill(await offer.inputValue())
        await press(p, 'Crea risposta')
        await p.waitForFunction(() => document.querySelectorAll('#card textarea')[1]?.value.length > 50)
        await h.locator('#card textarea').nth(1).fill(await p.locator('#card textarea').nth(1).inputValue())
        await press(h, 'Collega')
        pages.push(p)
      }
      await Promise.all(pages.map(playing))
      await pages[2].waitForFunction(() => /abbatti la rocca/.test(document.querySelector('#stats').textContent))
    },
  }
  try {
    for (const [name, run] of Object.entries(tests)) {
      if (!name.includes(process.env.ONLY ?? '')) continue
      try {
        await run()
        assert.deepEqual(errors, [])
        console.log('ok  ', name)
      } catch (e) { failed++; errors.length = 0; console.log('NO  ', name, '\n', e.message) }
    }
  } finally {
    await browser.close()
    server.close()
  }
  process.exit(failed ? 1 : 0)
}
main().catch(e => { console.error(e); process.exit(1) })
