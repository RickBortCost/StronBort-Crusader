"""Le voci dei signori: battute incise da un modello che recita, una volta sola, fuori dal gioco.

Servono: pip install chatterbox-tts kokoro-onnx faster-whisper librosa soundfile "setuptools<81"
         e ffmpeg; in VOCI_DIR/mod i file kokoro-v1.0.onnx e voices-v1.0.bin
         (github.com/thewh1teagle/kokoro-onnx, versione model-files-v1.0).
Uso:     VOCI_DIR=/percorso python tools/voci.py [signore …]
Riprende da dove si era fermato. Le voci di partenza sono sintetiche: nessuna persona reale è imitata.
Ogni ripresa è riascoltata da Whisper: se il testo non torna, o l'intonazione è piatta o si spezza, se ne fa un'altra.
Scrive public/voci/*.mp3 e src/voci.json (testo → numero della battuta).
"""
import json, os, re, subprocess, sys, difflib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TMP = Path(os.environ['VOCI_DIR'])
OUT = Path(os.environ.get('USCITA', ROOT / 'public/voci'))

# timbro (Kokoro) e recitazione: enfasi e aderenza al ritmo (Chatterbox)
LORDS = {
    'fango': ('am_onyx', .95, .75, .35, 'Oh, buongiorno a tutti! Venite, venite pure avanti. Oggi si mangia, si beve, e poi, se proprio dobbiamo, si combatte. Ma con calma, che ho appena finito di pranzare!'),
    'ferro': ('bf_emma', .92, .6, .4, 'Ascoltatemi bene, perché non lo ripeterò. Queste mura le ho costruite pietra su pietra, e nessuno le ha mai passate. Restate al vostro posto, e tenete alta la testa.'),
    'corvo': ('am_fenrir', .95, .8, .35, 'Lo sentite questo silenzio? È quello che resta quando passano i miei cavalieri. Non abbiate fretta di scappare. Tanto, vi troverei comunque.'),
    'visir': ('bm_george', .88, .6, .35, 'Il vento cancella ogni passo, amico mio. Chi ha pazienza vede cadere anche le montagne. Sedetevi, bevete il mio tè, e ditemi: quanto vale, per voi, la pace?'),
    'cenere': ('af_kore', .84, .5, .4, 'Ho visto molti banchetti finire in silenzio. La fame arriva piano, figlio mio, senza bussare. Pregate, se volete. Io aspetterò qui fuori, con le mie campane.'),
    'volpe': ('am_puck', 1.0, .7, .35, 'Ah, finalmente ci conosciamo! No, non alzatevi. So già tutto di voi: i conti, gli amici, perfino il vino che bevete. Allora, parliamo di affari?'),
    'pascia': ('bm_fable', .9, .6, .35, 'Benvenuti nella mia tenda, amici. Sedetevi sui cuscini, la cena arriva. Parleremo con calma della vostra rocca, e di quanto presto me la consegnerete.'),
    'jarl': ('am_echo', .98, .85, .35, 'Ah, ah! Finalmente qualcuno che non scappa! Versate da bere, ragazzi, e fate spazio sulla panca. Stasera si mangia, domani si rompono un paio di porte!'),
    'khan': ('am_liam', .93, .7, .35, 'Ho dormito sotto più stelle di quante ne possiate contare. Il mio cavallo conosce la strada di casa vostra. Io, per ora, mi limito a seguirlo.'),
    'siniscalco': ('bm_lewis', .9, .55, .4, 'Ho servito vostro padre per trent’anni, mio signore. Conosco ogni pietra di questo castello. Venite, vi mostro i granai, e poi parliamo di quello che ci aspetta domani.'),
    # i soldati: battute corte, dette in fretta
    'fante': ('am_michael', 1.0, .85, .35, 'Eccomi, capo! Ho lo scudo, ho la spada, e ho anche fame. Ditemi solo da che parte andare, che al resto ci pensiamo noi, come sempre!'),
    'tiratore': ('am_eric', 1.02, .65, .35, 'Li vedo laggiù, dietro la palizzata. Il vento viene da destra, non tanto forte. Datemi un momento, e il primo cade prima ancora di sentire la corda.'),
    'cavaliere': ('bm_daniel', .98, .75, .35, 'In sella, signori! Il sole è alto e la strada è libera. Oggi si cavalca per il nostro castello, e nessuno di noi resterà indietro!'),
    'macchinista': ('am_adam', .98, .8, .35, 'Piano, piano con quella fune! Se si spezza, voliamo via tutti quanti. Ecco, così. Adesso spingete, forza, che queste ruote non girano da sole!'),
    'ombra': ('af_nicole', .95, .55, .4, 'Parlate piano, vi prego. Le pareti ascoltano. Io entro dalla finestra, voi restate qui, e quando si spegne la luce, contate fino a dieci.'),
}
ALL = ('fango', 'ferro', 'corvo', 'visir', 'cenere', 'volpe', 'pascia', 'jarl', 'khan')
# quel che si legge è diverso da quel che si recita
SPOKEN = {'Eccovi # monete. Ora lasciatemi in pace.': 'Eccovi le vostre monete. Ora, lasciatemi in pace!',
          'Con chi tradisce non si parla.': 'Con chi tradisce, non si parla.'}


def lines():
    """Le battute, prese dai sorgenti: {testo: signori che la dicono}. Le cifre diventano #."""
    out = {}
    data = (ROOT / 'src/data.ts').read_text()
    for f in ('boasts', 'banter'):                 # signori e soldati: un blocco a testa
        src = (ROOT / f'src/{f}.ts').read_text()
        src = src[src.index('BOASTS:' if f == 'boasts' else 'REPLIES:'):]
        for lord, block in re.findall(r"\n  (\w+): \{\n(.*?)\n  \},", src, re.S):
            for t in re.findall(r"'([^']+)'", block):
                assert t not in out, t
                out[t] = [lord]
    for f in ('bot', 'world'):
        src = (ROOT / f'src/{f}.ts').read_text()
        for line in src.splitlines():
            for call in re.findall(r"(?:g\.speak\(bot, |\banswer\()(.*)", line):
                for t in re.findall(r"'([^']{4,})'|`([^`]*)`", call.split('return')[0]):
                    out[re.sub(r'\$\{.*?\}', '#', t[0] or t[1])] = ALL
    for lord, t in re.findall(r"\['(\w+)', '([^']+)'\]", (ROOT / 'src/story.ts').read_text()):
        assert t not in out, t
        out[t] = [lord]
    return out


def figure(n):
    """718 -> settecentodiciotto: chi riascolta scrive gli anni in cifre."""
    ones = 'zero uno due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici diciassette diciotto diciannove'.split()
    tens = '- - venti trenta quaranta cinquanta sessanta settanta ottanta novanta'.split()
    if n < 20: return ones[n]
    if n < 100: t, o = tens[n // 10], n % 10; return (t[:-1] if o in (1, 8) else t) + (ones[o] if o else '')
    if n < 1000: return (ones[n // 100] if n > 199 else '') + 'cento' + (figure(n % 100) if n % 100 else '')
    return ('mille' if n < 2000 else figure(n // 1000) + 'mila') + (figure(n % 1000) if n % 1000 else '')


def main():
    import numpy as np, torch, librosa, soundfile as sf
    torch.set_num_threads(int(os.environ.get('FILI', 4)))
    load = torch.load
    torch.load = lambda *a, **k: load(*a, **{**k, 'map_location': 'cpu'})
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS
    from faster_whisper import WhisperModel
    from kokoro_onnx import Kokoro
    said = lines()
    # i numeri già dati restano: sono i nomi dei file. Le battute nuove si accodano
    ids = {t: i for t, i in json.loads((ROOT / 'src/voci.json').read_text()).items() if t in said}
    free = max(ids.values(), default=-1) + 1
    for i, t in enumerate(sorted(t for t in said if t not in ids)):
        ids[t] = free + i
    (ROOT / 'src/voci.json').write_text(json.dumps(ids, ensure_ascii=False, indent=1) + '\n')
    OUT.mkdir(exist_ok=True)
    who = sys.argv[1:] or list(LORDS)
    model = ChatterboxMultilingualTTS.from_pretrained(device=torch.device('cpu'))
    # a volte il modello divaga fino al limite: oltre il tempo di una battuta lenta si tronca, e si riprova
    speak, most = model.t3.inference, [1000]
    model.t3.inference = lambda **k: speak(**{**k, 'max_new_tokens': most[0]})
    ear = WhisperModel('small', device='cpu', compute_type='int8', cpu_threads=4)
    # si confrontano le lettere: apostrofi, h mute, cifre e parole attaccate non sono errori
    plain = lambda t: re.sub(r'[^a-zàèéìòù]', '', re.sub(r'\d{1,4}', lambda m: figure(int(m[0])), t.lower())).replace('h', '')
    for lord in who:
        voice, pace, drama, hold, sample = LORDS[lord]
        ref = TMP / f'ref-{lord}.wav'
        if not ref.exists():
            a, r = Kokoro(str(TMP / 'mod/kokoro-v1.0.onnx'), str(TMP / 'mod/voices-v1.0.bin')).create(sample, voice=voice, speed=pace, lang='it')
            sf.write(ref, a, r)
        for text, lords in said.items():
            dst = OUT / f'{lord}-{ids[text]}.mp3'
            if lord not in lords or dst.exists():
                continue
            words, best = SPOKEN.get(text, text), None
            most[0] = int((len(words) * .13 + 2) * 25)
            for take in range(int(os.environ.get('RIPRESE', 4))):
                torch.manual_seed(take * 100 + int(os.environ.get('SEME', 7)))
                w = model.generate(words.replace('’', "'"), language_id='it', audio_prompt_path=str(ref), exaggeration=drama, cfg_weight=hold).squeeze(0).numpy()
                w, _ = librosa.effects.trim(w, top_db=38)
                wav = TMP / f'{lord}-{ids[text]}-{take}.wav'
                sf.write(wav, w, model.sr)
                heard = ' '.join(s.text for s in ear.transcribe(librosa.resample(w, orig_sr=model.sr, target_sr=16000), language='it')[0])
                match = difflib.SequenceMatcher(None, plain(words), plain(heard)).ratio()
                f0, voiced, _ = librosa.pyin(w, fmin=60, fmax=420, sr=model.sr)
                tone = float(np.std(12 * np.log2(f0[voiced] / np.median(f0[voiced])))) if voiced.any() else 0
                # troppo lunga: il modello ha aggiunto qualcosa
                long = len(w) / model.sr > len(words) * .12 + 1.5
                score = match - long * .4 + min(tone, 4) * .04 - (tone > 6) * .3
                if best is None or score > best[0]:
                    best = (score, wav, match, tone, heard)
                if match > .97 and 2 < tone < 6 and not long:
                    break
            print(f'{dst.stem}\t{best[2]:.2f}\t{best[3]:.1f}\t{words}\t|{best[4]}', flush=True)
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', best[1], '-af', 'loudnorm=I=-17:TP=-1.5,afade=t=in:d=0.02', '-ar', '32000', '-ac', '1', '-b:a', '56k', dst], check=True)


if __name__ == '__main__':
    main()
