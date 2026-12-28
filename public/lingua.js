// La lingua si decide prima di caricare il gioco. Chi ha già giocato qui resta in italiano; la scelta si cambia in Opzioni.
(function () {
  var here = document.documentElement.lang, want = null, played = false
  try {
    want = localStorage.getItem('emberfief-lingua')
    for (var i = 0; i < localStorage.length; i++) if (localStorage.key(i).indexOf('regni-di-brace') === 0) played = true
  } catch (e) { /* archivio non disponibile */ }
  if (want !== 'it' && want !== 'en') {
    // chi apre direttamente la pagina inglese la tiene
    want = here === 'en' ? 'en' : played || (navigator.languages || [navigator.language]).some(function (l) { return /^it/i.test(l) }) ? 'it' : 'en'
  }
  if (want !== here) location.replace((want === 'en' ? 'en.html' : 'index.html') + location.search + location.hash)
})()
