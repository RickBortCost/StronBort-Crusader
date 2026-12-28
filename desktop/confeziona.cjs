// Pacchetti: installatore per Windows, AppImage per Linux. Senza certificato l'eseguibile non è firmato: Windows avvisa chi lo apre.
const demo = process.env.DEMO === '1', name = demo ? 'Emberfief Demo' : 'Emberfief'
module.exports = {
  appId: demo ? 'com.rickbortcost.emberfief.demo' : 'com.rickbortcost.emberfief',
  productName: name,
  // il nome decide anche la cartella dei salvataggi: demo e gioco completo restano separati
  extraMetadata: { name: demo ? 'emberfief-demo' : 'emberfief', productName: name },
  copyright: '© 2026 Riccardo Bortolussi',
  directories: { output: 'pacchetti' },
  publish: null,
  files: ['main.cjs', 'gioco/**'],
  icon: 'gioco/icon-512.png',
  electronLanguages: ['it', 'en-US', 'en-GB'],
  artifactName: `${demo ? 'Emberfief-Demo' : 'Emberfief'}-\${version}-\${os}-\${arch}.\${ext}`,
  win: { target: [{ target: 'nsis', arch: ['x64'] }] },
  nsis: { oneClick: false, allowToChangeInstallationDirectory: true, deleteAppDataOnUninstall: false },
  linux: { target: [{ target: 'AppImage', arch: ['x64'] }], category: 'Game' },
  // l'eseguibile non deve poter servire ad altro: niente Node da riga di comando, niente debug, solo il nostro archivio
  electronFuses: { runAsNode: false, enableNodeOptionsEnvironmentVariable: false, enableNodeCliInspectArguments: false, enableEmbeddedAsarIntegrityValidation: true, onlyLoadAppFromAsar: true, grantFileProtocolExtraPrivileges: false },
}
