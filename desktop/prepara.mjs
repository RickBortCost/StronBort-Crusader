// Costruisce il gioco (due lingue) dentro desktop/gioco. DEMO=1 per la versione dimostrativa.
import { execFileSync } from 'node:child_process'
import { copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url)), env = { ...process.env, USCITA: 'desktop/gioco' }
for (const more of [['--emptyOutDir'], ['--mode', 'en']]) execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', ...more], { cwd: root, env, stdio: 'inherit' })
copyFileSync(root + 'LICENSE', root + 'desktop/gioco/LICENSE')
