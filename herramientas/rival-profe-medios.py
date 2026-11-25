#!/usr/bin/env python3
"""La voz y los cuadros del profe rival (js/rival-profe.js): de los originales
a lo que se publica, y la lista de lo que hay.

1. Las grabaciones del profe: herramientas/rival-profe/grabaciones/<id>.<ext>
   (cualquier formato que lea ffmpeg: .m4a del celular, .mp3, .wav, .ogg,
   .opus…), una por frase, con el `id` de la frase en js/rival-profe.js.
   Salen en audio/rival-profe/<id>.mp3: mono, sin retumbo grave (highpass),
   sin el zumbido de la corriente (muescas en 60, 120… 480 Hz), con un
   quitarruido muy suave (afftdn nr=8) y sin el siseo de arriba de 9 kHz,
   con una PUERTA de ruido que apaga el fondo del cuarto entre palabras sin
   tocar la voz (agate), sin el silencio del principio y del final, un poco
   comprimidas, y con el volumen parejo entre una y otra: se mide el promedio
   y se sube o baja a -17 dB, con un limitador para que no sature. A 128 kbps.
   El 21/11 el profe comparó de oído cinco arreglos y escogió este: el
   quitarruido de antes (afftdn + loudnorm) dejaba la voz metálica, y loudnorm
   en una sola pasada subía el ruido en las pausas. Ese mismo día, oído en
   el sitio, todavía «había un ruido de fondo»: era el zumbido de 60 Hz, que
   la puerta solo apaga entre palabras; en una segunda comparación escogió
   la versión con las muescas y el quitarruido suave. Si cambia el arreglo, se
   vuelven a convertir todas solas (la huella del arreglo va en
   herramientas/rival-profe/grabaciones/.arreglo). Necesita ffmpeg en el PATH.
2. Los cuadros para animar la cara: herramientas/avatar-profe-<profe>/cuadros/
   (los de Oscar y los de Sebas los dibuja primero herramientas/rival-profe-cuadros.py)
   <cara>-ojos.png (ojos cerrados: parpadea) y <cara>-boca.png (boca abierta:
   habla), dibujados IGUAL al original de esa cara salvo los ojos o la boca y
   del mismo tamaño. Salen en img/avatar-profe-<profe>/cuadros/*.webp a 480 px
   de alto, como los avatares (herramientas/avatar-profe-oscar.py).
3. js/rival-profe-medios.js: qué grabaciones y qué cuadros existen, y dónde
   está la cabeza en cada cara (el encuadre: en la partida se ve solo ella), para que la
   página no pida archivos que no están.

Lo que se publica sin su original se borra. Nada de esto se edita a mano.

    py -3 herramientas/rival-profe-medios.py
    node herramientas/sello-estampar.js

Ver «El profe Oscar como rival» en docs/decisiones/juegos-y-torneos.md.
"""
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
GRABACIONES = RAIZ / "herramientas" / "rival-profe" / "grabaciones"
AUDIO = RAIZ / "audio" / "rival-profe"
PROFES = ["oscar", "pame", "karina", "sebas"]
ALTO = 480
SILENCIO = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05"
# El zumbido de la corriente (60 Hz y sus múltiplos) se corta con muescas
# finas en esas frecuencias: la voz casi no tiene nada justo ahí.
ZUMBIDO = ",".join(f"bandreject=f={h}:width_type=q:w=12" for h in range(60, 481, 60))
FILTRO = (f"highpass=f=100:poles=2,highpass=f=100:poles=2,{ZUMBIDO},afftdn=nr=8:nf=-42,lowpass=f=9000,"
          f"agate=threshold=0.02:ratio=4:attack=5:release=200,{SILENCIO},areverse,{SILENCIO},areverse,"
          "acompressor=threshold=-20dB:ratio=2.5:attack=10:release=150")
PROMEDIO = -17      # dB: volumen medio de cada frase
FINAL = "alimiter=limit=0.9:level=disabled"
KBPS = "128k"

ids_frases = set(re.findall(r'\{ id: "([a-z0-9-]+)"', (RAIZ / "js" / "rival-profe.js").read_text(encoding="utf-8")))
caras = set(re.findall(r'\{ id: "([a-z0-9-]+)", frase:', (RAIZ / "js" / "avatar-profe-oscar.js").read_text(encoding="utf-8")))

# 1. Las grabaciones
AUDIO.mkdir(parents=True, exist_ok=True)
voces = []
fuentes = sorted(p for p in GRABACIONES.glob("*") if p.is_file() and not p.name.startswith(".")) if GRABACIONES.exists() else []
if fuentes and not shutil.which("ffmpeg"):
    sys.exit("Falta ffmpeg en el PATH para convertir las grabaciones.")
HUELLA = GRABACIONES / ".arreglo"
huella = hashlib.sha256(f"{FILTRO}|{PROMEDIO}|{FINAL}|{KBPS}".encode()).hexdigest()[:16]
cambio_arreglo = not HUELLA.exists() or HUELLA.read_text(encoding="utf-8").strip() != huella
for fuente in fuentes:
    if fuente.stem not in ids_frases:
        print(f"  ! {fuente.name}: no hay ninguna frase con id «{fuente.stem}» en js/rival-profe.js (no se usa)")
        continue
    destino = AUDIO / (fuente.stem + ".mp3")
    if cambio_arreglo or not destino.exists() or destino.stat().st_mtime < fuente.stat().st_mtime:
        with tempfile.TemporaryDirectory() as tmp:
            limpio = Path(tmp) / "limpio.wav"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(fuente), "-af", FILTRO,
                            "-ac", "1", "-ar", "48000", str(limpio)], check=True)
            medida = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(limpio), "-af", "volumedetect",
                                     "-f", "null", "-"], capture_output=True, text=True).stderr
            media = float(re.search(r"mean_volume: (-?[0-9.]+) dB", medida).group(1))
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(limpio),
                            "-af", f"volume={PROMEDIO - media:.2f}dB,{FINAL}",
                            "-ar", "44100", "-codec:a", "libmp3lame", "-b:a", KBPS,
                            "-map_metadata", "-1", str(destino)], check=True)
    voces.append(fuente.stem)
HUELLA.write_text(huella + "\n", encoding="utf-8")
for viejo in AUDIO.glob("*.mp3"):
    if viejo.stem not in voces:
        viejo.unlink()
print(f"{len(voces)} de {len(ids_frases)} frases con grabación en {AUDIO.relative_to(RAIZ)}")

# 2. Los cuadros. Los del profe Oscar y los del profe Sebas los dibuja herramientas/rival-profe-cuadros.py
#    sobre sus originales (no se guardan en git: pesan 32 MB y salen iguales).
import importlib.util
_spec = importlib.util.spec_from_file_location("rival_profe_cuadros", RAIZ / "herramientas" / "rival-profe-cuadros.py")
_mod = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(_mod); _mod.main()
cuadros = {}
for profe in PROFES:
    origen = RAIZ / "herramientas" / f"avatar-profe-{profe}" / "cuadros"
    salida = RAIZ / "img" / f"avatar-profe-{profe}" / "cuadros"
    hechos = []
    for png in sorted(origen.glob("*.png")) if origen.exists() else []:
        m = re.fullmatch(r"(.+)-(ojos|boca)", png.stem)
        if not m or m.group(1) not in caras:
            print(f"  ! {png.relative_to(RAIZ)}: se llama <cara>-ojos.png o <cara>-boca.png, con una cara de js/avatar-profe-oscar.js")
            continue
        salida.mkdir(parents=True, exist_ok=True)
        im = Image.open(png).convert("RGBA")
        ancho = round(im.width * ALTO / im.height)
        im.resize((ancho, ALTO), Image.LANCZOS).save(salida / (png.stem + ".webp"), "WEBP", quality=82, method=6)
        hechos.append(png.stem)
    if salida.exists():
        for viejo in salida.glob("*.webp"):
            if viejo.stem not in hechos:
                viejo.unlink()
    if hechos:
        cuadros[profe] = hechos
        print(f"{len(hechos)} cuadros en {salida.relative_to(RAIZ)}")

# 3. El encuadre: en la partida se ve solo la cabeza (si no, con el cuerpo entero
#    en 9 rem la cara es chiquita y el parpadeo y la boca no se notan). La caja
#    toma el 40 % de arriba de la imagen; de lado se centra en el pelo (los
#    pixeles casi negros del 12 % de arriba), que no lo mueven ni un trofeo ni
#    una mano levantada. Va en % del ancho; los cuadros miden igual que su cara.
#    Los dibujos del profe Sebas traen la cabeza más chica (el 22 % del alto,
#    contra el 40 % del profe Oscar): con el mismo encuadre la cara salía a
#    medio tamaño y la boca no se notaba. Para los profes de ACERCAR la imagen
#    va más grande (ese % del alto de la caja en vez de 250) y sube hasta donde
#    empieza el pelo (`arriba`, en % del alto), que no siempre es el borde: el
#    trofeo de «campeones» o el bombillo de «idea» quedan por encima. El pelo
#    se busca como la primera fila con bastante castaño oscuro (ni el oro ni la
#    piel ni el pie negro del trofeo lo son), y el centro se mide en la franja que sigue.
import numpy as np
ACERCAR = {"sebas": 400}
# Donde la cuenta se equivoca, el pelo se mide a mano (en % del alto): el
# trofeo de «campeones» tiene sombras del mismo castaño que el pelo.
A_MANO = {"sebas": {"campeones": 22.0}}
encuadre, arriba = {}, {}
for profe in PROFES:
    centros, tope = {}, {}
    for webp in sorted((RAIZ / "img" / f"avatar-profe-{profe}").glob("*.webp")):
        if webp.stem not in caras:
            continue
        px = np.array(Image.open(webp).convert("RGBA")).astype(int)
        alto, ancho = px.shape[:2]
        desde = 0
        if profe in ACERCAR:
            # castaño oscuro: más rojo que azul. El pie negro del trofeo y la
            # rosca del bombillo son oscuros pero grises, y no cuentan.
            oscuro = (px[:, :, 3] > 40) & (px[:, :, :3].sum(2) < 260) & (px[:, :, 0] - px[:, :, 2] > 18)
            filas = np.where(oscuro.sum(1) >= 0.10 * ancho)[0]
            desde = int(filas[0]) if len(filas) else 0
            if webp.stem in A_MANO.get(profe, {}):
                desde = int(A_MANO[profe][webp.stem] / 100 * alto)
            tope[webp.stem] = round(max(0, desde - 0.012 * alto) / alto * 100, 1)
        franja = px[desde: desde + int(0.12 * alto)]
        pelo = (franja[:, :, 3] > 40) & (franja[:, :, :3].sum(2) < (260 if profe in ACERCAR else 150))
        if pelo.any():
            centros[webp.stem] = round(float(np.where(pelo)[1].mean()) / ancho * 100, 1)
    if centros:
        encuadre[profe] = centros
    if tope:
        arriba[profe] = tope

# 4. La lista
(RAIZ / "js" / "rival-profe-medios.js").write_text(
    "/* Qué grabaciones y qué cuadros del profe rival existen (js/rival-profe.js).\n"
    "   Lo arma herramientas/rival-profe-medios.py; no se edita a mano. */\n"
    "window.RivalProfeMedios = " + json.dumps({"voces": sorted(voces), "cuadros": cuadros, "encuadre": encuadre, "acercar": ACERCAR, "arriba": arriba}, ensure_ascii=False) + ";\n",
    encoding="utf-8", newline="\n")

# rev bfb5bbb0d2d82f9f
