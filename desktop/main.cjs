// L'applicazione per computer: una finestra che mostra il gioco, senza accesso al sistema e senza rete (tranne WebRTC tra giocatori).
const { app, BrowserWindow, Menu, protocol, session, shell } = require('electron')
const { createReadStream } = require('node:fs')
const { stat } = require('node:fs/promises')
const { extname, join, normalize, sep } = require('node:path')
const { Readable } = require('node:stream')

const ROOT = join(__dirname, 'gioco'), HOME = 'app://emberfief/'
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8' }
/** Fuori si aprono solo le pagine del progetto. */
const OUTSIDE = 'https://github.com/RickBortCost/'
const ALLOWED = new Set(['fullscreen', 'clipboard-sanitized-write'])

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }])

/** Un file del gioco, anche a pezzi: la musica si chiede così. */
async function serve(request) {
  const url = new URL(request.url)
  let path
  try { path = decodeURIComponent(url.pathname) } catch { return new Response(null, { status: 400 }) }
  const file = normalize(join(ROOT, path === '/' ? 'index.html' : path))
  if (url.host !== 'emberfief' || request.method !== 'GET' || !file.startsWith(ROOT + sep)) return new Response(null, { status: 403 })
  let size
  try { const s = await stat(file); if (!s.isFile()) throw 0; size = s.size } catch { return new Response(null, { status: 404 }) }
  const headers = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff' }
  const part = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? '')
  const start = part ? Number(part[1]) : 0, end = part?.[2] ? Math.min(Number(part[2]), size - 1) : size - 1
  if (part && start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
  if (part) headers['content-range'] = `bytes ${start}-${end}/${size}`
  headers['content-length'] = String(size ? end - start + 1 : 0)
  return new Response(size ? Readable.toWeb(createReadStream(file, { start, end })) : null, { status: part ? 206 : 200, headers })
}

function open() {
  const win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 800, minHeight: 560, show: false, backgroundColor: '#17130f', title: app.getName(),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, webviewTag: false, spellcheck: false, devTools: !app.isPackaged },
  })
  win.once('ready-to-show', () => { win.maximize(); win.show() })
  win.on('page-title-updated', e => e.preventDefault())
  win.webContents.on('before-input-event', (e, key) => {
    if (key.type === 'keyDown' && (key.key === 'F11' || key.alt && key.key === 'Enter')) { win.setFullScreen(!win.isFullScreen()); e.preventDefault() }
  })
  void win.loadURL(HOME)
  return win
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { const [win] = BrowserWindow.getAllWindows(); if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  app.on('web-contents-created', (_, page) => {
    page.on('will-navigate', (e, url) => { if (!url.startsWith(HOME)) e.preventDefault() })
    page.on('will-attach-webview', e => e.preventDefault())
    page.setWindowOpenHandler(({ url }) => { if (url.startsWith(OUTSIDE)) void shell.openExternal(url); return { action: 'deny' } })
  })
  app.on('window-all-closed', () => app.quit())
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    protocol.handle('app', serve)
    const s = session.defaultSession
    s.setPermissionRequestHandler((_, what, done) => done(ALLOWED.has(what)))
    s.setPermissionCheckHandler((_, what) => ALLOWED.has(what))
    // la pagina usa solo i propri file: ogni altra richiesta si ferma qui
    s.webRequest.onBeforeRequest((d, done) => done({ cancel: !/^(app|blob|data|devtools):/.test(d.url) }))
    open()
  })
}
