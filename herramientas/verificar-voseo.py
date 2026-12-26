#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Busca voseo en el sitio y, si se le pide, lo pasa a tuteo.

El español del sitio es de tuteo (ver CLAUDE.md). Con el contenido importado de
septiembre entraron unas 1.900 formas de voseo —"podés", "jugá", "fijate"— y se
colaron hasta dentro de los datos estructurados que lee Google.

    python3 herramientas/verificar-voseo.py             # avisa y falla si hay
    python3 herramientas/verificar-voseo.py --arreglar  # lo convierte

**No es quitar la tilde.** El imperativo de tuteo cambia la raíz en muchos
verbos: "pensá" es "piensa", "jugá" es "juega", "hacé" es "haz", "volvé" es
"vuelve", "elegí" es "elige". Y al pegarle el pronombre pasa al revés: el voseo
no lleva tilde ("dejalo") y el tuteo sí ("déjalo"). Por eso la conversión es una
tabla escrita a mano, verbo por verbo, y no una regla.

Lo que NO es voseo y por eso está en la lista blanca: los futuros ("quedará",
"tendrás", "podrá"), los pretéritos de primera persona ("empecé", "aprendí",
"entendí", "tomé"), los nombres propios ("Elistá", "Andrés", "Valdés") y las
palabras que solo terminan parecido ("además", "inglés", "país").
"""
import glob, html, os, re, sys, unicodedata, zipfile

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(RAIZ)

# ---------------------------------------------------------------- la tabla ---
IMPERATIVOS = {
    # -ar: el tuteo es la tercera persona del presente, con cambio de raíz
    # donde el verbo lo pide (contá→cuenta, jugá→juega, pensá→piensa).
    "acercá": "acerca", "activá": "activa", "actuá": "actúa", "agotá": "agota",
    "aguantá": "aguanta", "alcanzá": "alcanza", "amenazá": "amenaza",
    "agregá": "agrega", "analizá": "analiza", "anotá": "anota", "aplicá": "aplica",
    "aprovechá": "aprovecha", "armá": "arma", "atacá": "ataca", "avanzá": "avanza",
    "bloqueá": "bloquea", "buscá": "busca", "calculá": "calcula", "cambiá": "cambia",
    "centralizá": "centraliza", "cerrá": "cierra", "clavá": "clava",
    "colocá": "coloca", "comprobá": "comprueba", "confiá": "confía",
    "conservá": "conserva", "continuá": "continúa", "controlá": "controla",
    "contá": "cuenta", "creá": "crea", "dejá": "deja", "desconfiá": "desconfía",
    "empezá": "empieza", "empujá": "empuja", "encontrá": "encuentra",
    "entrá": "entra", "entregá": "entrega", "entrená": "entrena", "escaneá": "escanea",
    "estudiá": "estudia", "evaluá": "evalúa", "evitá": "evita", "fijá": "fija",
    "fotografiá": "fotografía", "ganá": "gana", "identificá": "identifica",
    "iniciá": "inicia", "intentá": "intenta", "jugá": "juega", "llevá": "lleva",
    "maniobrá": "maniobra", "marcá": "marca", "mejorá": "mejora",
    "memorizá": "memoriza", "mirá": "mira", "observá": "observa", "ocupá": "ocupa",
    "pensá": "piensa", "practicá": "practica", "priorizá": "prioriza",
    "probá": "prueba", "pulsá": "pulsa", "ralentizá": "ralentiza",
    "recargá": "recarga", "rechazá": "rechaza", "recordá": "recuerda",
    "repasá": "repasa", "revisá": "revisa", "tapá": "tapa", "tomá": "toma",
    "trazá": "traza", "usá": "usa", "valorá": "valora", "verificá": "verifica",
    # -er
    "defendé": "defiende", "distraé": "distrae", "escondé": "esconde",
    "hacé": "haz", "leé": "lee", "mantené": "mantén", "proponé": "propón",
    "reconocé": "reconoce", "resolvé": "resuelve", "respondé": "responde",
    "tené": "ten", "volvé": "vuelve",
    # -ir
    "abrí": "abre", "construí": "construye", "convertí": "convierte",
    "cubrí": "cubre", "decidí": "decide", "elegí": "elige", "escribí": "escribe",
    "unite": "únete", "sumate": "súmate", "inscribite": "inscríbete",
    "exprimí": "exprime", "medí": "mide", "preferí": "prefiere", "reducí": "reduce",
    "recorré": "recorre", "repetí": "repite", "reproducí": "reproduce", "seguí": "sigue",
}

PRESENTE = {
    "aceptás": "aceptas", "transformás": "transformas", "adivinás": "adivinas", "autoimponés": "autoimpones",
    "comprendés": "comprendes", "creás": "creas", "defendés": "defiendes",
    "dejás": "dejas", "dudás": "dudas", "ganás": "ganas", "jugás": "juegas",
    "llegás": "llegas", "navegás": "navegas", "pensás": "piensas",
    "podés": "puedes", "ponés": "pones", "practicás": "practicas",
    "querés": "quieres", "recorrés": "recorres", "resolvés": "resuelves",
    "revisás": "revisas", "sabés": "sabes", "sacrificás": "sacrificas",
    "tenés": "tienes", "abrís": "abres", "corregís": "corriges",
    "partís": "partes", "preferís": "prefieres", "recibís": "recibes",
    "restringís": "restringes",
    # subjuntivo
    "abandonés": "abandones",
}

# Imperativo con el pronombre pegado: el voseo no lleva tilde, el tuteo sí.
ENCLITICOS = {
    "actualizalo": "actualízalo", "bloquealo": "bloquéalo", "comprobalo": "compruébalo",
    "contanos": "cuéntanos", "convertila": "conviértela", "dejalo": "déjalo", "dejanos": "déjanos",
    "encontrala": "encuéntrala", "fijate": "fíjate", "hacelo": "hazlo",
    "jugala": "juégala", "jugalos": "juégalos", "marcala": "márcala",
    "reducile": "redúcele", "usalo": "úsalo",
    "respondele": "respóndele", "respondenos": "respóndenos",
    "asegurate": "asegúrate", "comparala": "compárala", "ejecutalo": "ejecútalo",
    "preguntate": "pregúntate", "preparalo": "prepáralo",
}

OTROS = {"sos": "eres"}           # "vos" se trata aparte: puede ser "tú" o "ti"

TABLA = {**IMPERATIVOS, **PRESENTE, **ENCLITICOS, **OTROS}

# --------------------------------------------------------------- detección ---
PAL = re.compile(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+")
FIN = re.compile(r"(ás|és|ís|[áéí])$")
PREPOSICION = re.compile(r"\b(para|a|con|de|en|por|sin|sobre|hacia|entre|contra)\s+$", re.I)

def es_futuro(b):
    """quedará, tendrás, aparecerán: la palabra menos la vocal final es el infinitivo."""
    if b.endswith("á"): r = b[:-1]
    elif b.endswith(("ás", "án")): r = b[:-2]
    else: return False
    return r.endswith(("ar", "er", "ir")) and len(r) > 3

BLANCA = set("""publié qualité vérifié défilé fermé préparé autorisé comptés publicité trouvé délégué invités payé propreté sécurité volés doré marché naturalisés thé solís canadá panamá haití corobicí sarchí sulá sandí martí masís moisés bogotá 
miré pagué más además después jamás quizás atrás detrás través compás interés inglés francés país neerlandés calabrés
así aquí allí ahí allá acá está están estás esté estés japonés portugués marqués revés dirá
demás madrás porqué comité comités subcomité josé café caché también según razón bebé qué holandés escocés parís danés
aperturasmás
elistá andrés valdés josué prevé noé carné mié maní
empecé aprendí entendí leí tomé repasé jugué estudié olvidé
cortés descortés
encontré revisé recargué creé comprometí revelé
dejé llegué terminé
moví saqué enroqué pensé equivoqué encerré
analicé anoté apuré calculé cambié capturé cumplí debí entregué gané perdí quedé recibí relajé
respeté sacrifiqué saludé sentí sufrí transformé usé cambiaré
andré dupré vienés
causé hébergé porté responsabilité utilisés
ojalá
quizá
pococí sarapiquí sinaí poás tibás aserrí
mamá papá bebé
dará hará podrá dispondrá será tendrá tendrás vendrá verá verás sabrás habrá saldrá
pondrá querrá irá
mantendrá obtendrá supondrá intervendrá transpondrá traspondrá podrás
hincapié azerí canadá calviá buxadé
recibiré
estrés poincaré
acerqué arbitré comuniqué diseñé escondí escuché llamé pedí pregunté respondí
encontraré estaré evaluaré frustraré harás haré oirás seguiré seré superaré tendré trataré tomás
""".split())
# La última tanda viene de las revistas de arbitraje (herramientas/revistas-arbitraje/):
# las anécdotas de los autores originales van en primera persona —«me acerqué»,
# «le pedí», «seré», «trataré»— y en pretérito o futuro esas palabras no son voseo.

# Las presentaciones (.pptx) y los documentos (.docx) de cursos/recursos/ son
# lo que el alumno se descarga, y no se revisaban: son un zip, y el detector
# solo leía archivos de texto. Ahí se quedaron casi mil formas de voseo
# —"Pensá", "Recorré", "podés"— en 75 presentaciones mientras esta comprobación
# decía que todo el sitio tuteaba. Por dentro el texto va en <a:t> (PowerPoint)
# o <w:t> (Word), y un mismo renglón puede venir partido en varios de esos
# trozos ("Pen" + "sá") según el formato; por eso se une el párrafo entero
# antes de buscar, y cada párrafo va en su propia línea.
ZIPS = (".pptx", ".docx")
PARRAFO_XML = re.compile(r"<(a|w):p\b.*?</\1:p>", re.S)
TROZO_XML = re.compile(r"<(?:a|w):t(?:\s[^>]*)?>([^<]*)</(?:a|w):t>")

def texto_de_zip(ruta):
    lineas = []
    with zipfile.ZipFile(ruta) as z:
        for nombre in z.namelist():
            if not (nombre.endswith(".xml") and nombre.startswith(("ppt/", "word/"))):
                continue
            xml = z.read(nombre).decode("utf-8", "replace")
            for p in PARRAFO_XML.finditer(xml):
                t = "".join(TROZO_XML.findall(p.group(0)))
                if t.strip():
                    lineas.append(html.unescape(t))
    return "\n".join(lineas)

def texto_visible(ruta):
    if ruta.endswith(ZIPS):
        return texto_de_zip(ruta)
    s = open(ruta, encoding="utf-8").read()
    if ruta.endswith(".html"):
        # Las hojas de estilo no tienen prosa; los <script>, SÍ, y es la que más
        # se lee: en la Academia casi toda la pantalla se arma con JavaScript
        # —los avisos, los botones, los textos de error—, así que saltarse los
        # <script> era dejar sin revisar justo lo que ve quien inició sesión.
        # Así estuvo meses un "Vuelve a Torneos y entrá desde ahí" en
        # torneo.html, y el mismo "entrá" en las seis páginas de partida, sin
        # que esta comprobación dijera nada. Se les quitan las etiquetas igual
        # que al resto, que es inofensivo: lo que el detector mira son palabras
        # acentuadas, y un identificador de JavaScript no las lleva.
        s = re.sub(r"<style\b[^>]*>.*?</style>", " ", s, flags=re.S | re.I)
        s = re.sub(r"<[^>]+>", " ", s)
        s = html.unescape(s)
    return s

def archivos():
    # Las Edge Functions llevan TEXTO QUE LE LLEGA A LAS FAMILIAS —el correo de
    # bienvenida, el aviso de cobro, el informe a la casa— y no se revisaban:
    # se quedaban fuera por la extensión. Es justo donde un voseo no lo ve
    # nadie del equipo, porque ese texto solo aparece en la bandeja de alguien.
    vistos = sorted(set(glob.glob("**/*.html", recursive=True) +
                        glob.glob("js/*.js") + glob.glob("**/*.json", recursive=True) +
                        glob.glob("supabase/functions/**/*.ts", recursive=True) +
                        glob.glob("**/*.pptx", recursive=True) +
                        glob.glob("**/*.docx", recursive=True)))
    # Los .min.js son librerías de fuera, minificadas: no tienen prosa que
    # revisar y sí nombres propios que el detector marca sin razón (pdf.js trae
    # una tabla de fuentes con "Trinité"). Revisarlos es ruido garantizado.
    return [f for f in vistos
            # (los zips pesan más por las imágenes, no por el texto)
            if (f.endswith(ZIPS) or os.path.getsize(f) < 2_000_000)
            and not f.startswith("herramientas/verificar")
            # node_modules son las librerías que se instalan para compilar el
            # CSS o correr las comprobaciones: no son del sitio y vienen llenas
            # de nombres propios que el detector marca sin razón ("Matté").
            # Aparecen solo después de un `npm install` y desaparecen al
            # borrarlas, así que sin esto la revisión falla o no según lo que
            # uno tenga instalado en ese momento.
            and not f.startswith("node_modules" + os.sep)
            and not f.endswith(".min.js")
            # La lista de provincias, cantones y distritos del TSE (generada
            # por herramientas/division-territorial-generar.js): son nombres
            # de lugares —Poás, Tibás, Sarapiquí—, no prosa que alguien escribe.
            and f != os.path.join("js", "division-territorial.js")
            # Los nombres de los jugadores y de los colegios de los juegos
            # estudiantiles, como los publicó chess-results (los arma
            # herramientas/ajedrez-estudiantil.py): Solís, Tomás, Sarchí… Crece
            # solo cada seis horas, así que un nombre nuevo con tilde
            # rompería el PR automático sin que nadie haya escrito nada.
            and f != os.path.join("data", "ajedrez-estudiantil-jugadores.json")
            # El banco de la inscripción de los JDE (herramientas/jde-banco.js)
            # sale de ese mismo archivo: los mismos nombres de colegios y de
            # estudiantes, y se vuelve a armar con él cada mes.
            and f != os.path.join("data", "jde-banco.json")
            # Lo mismo con los torneos de Costa Rica en chess-results de la
            # herramienta arbitros-cr (los nombres de los árbitros y de los
            # torneos tal cual: Solís, Zurquí…). No se publica: está en
            # herramientas/, fuera del sitio.
            and f != os.path.join("herramientas", "datos", "arbitros-cr-chess-results.json")
            # La página del Centroamericano en francés: todo su francés vive
            # en ese archivo («vos», «été», «trié» no son voseo). Lo mismo con las frases
            # del arbitraje en inglés y francés (verificar-centroamericano-idioma.js revisa su español).
            and f != os.path.join("js", "centroamericano-fr.js")
            and f != os.path.join("js", "partidas-fr.js")
            and f != os.path.join("js", "centroamericano-frases.js")
            # Y la del Metropolitano, por lo mismo.
            and f != os.path.join("js", "metropolitano-fr.js")
            and f != os.path.join("js", "inscripcion-metropolitano-fr.js")
            # El menú de Angie trae su francés en el mismo archivo («glacé», «vos repas»).
            and f != os.path.join("js", "metropolitano-alimentacion.js")]

def hallazgos(ruta):
    """Devuelve [(palabra, contexto)] del voseo que quede en el archivo."""
    t = texto_visible(ruta)
    fuera = []
    for m in PAL.finditer(t):
        b = m.group(0).lower()
        if b in TABLA or b == "vos":
            fuera.append((m.group(0), re.sub(r"\s+", " ", t[max(0, m.start() - 45):m.end() + 45])))
            continue
        if len(b) < 3 or not FIN.search(b) or b in BLANCA or es_futuro(b):
            continue
        fuera.append((m.group(0), re.sub(r"\s+", " ", t[max(0, m.start() - 45):m.end() + 45])))
    return fuera

# ------------------------------------------------------------- conversión ---
def igual_caja(original, nuevo):
    if original[:1].isupper():
        return nuevo[:1].upper() + nuevo[1:]
    return nuevo

def arreglar(s):
    cambios = 0
    def cambia(m):
        nonlocal cambios
        b = m.group(0).lower()
        if b not in TABLA:
            return m.group(0)
        cambios += 1
        return igual_caja(m.group(0), TABLA[b])
    # Una sola pasada, palabra por palabra.
    patron = re.compile(r"\b(" + "|".join(sorted(TABLA, key=len, reverse=True)) + r")\b", re.I)
    s = patron.sub(cambia, s)
    # "vos": con preposición delante es "ti" ("un lugar para vos"), si no es "tú".
    def cambia_vos(m):
        nonlocal cambios
        cambios += 1
        antes = s[:m.start()]
        return igual_caja(m.group(0), "ti" if PREPOSICION.search(antes[-14:]) else "tú")
    s = re.sub(r"\bvos\b", cambia_vos, s, flags=re.I)
    return s, cambios

def main():
    modo_arreglo = "--arreglar" in sys.argv
    total = 0
    if modo_arreglo:
        tocados = 0
        for f in archivos():
            # Un .pptx o .docx no se reescribe desde acá: el texto viene
            # partido en trozos y el zip hay que rearmarlo entero. Se avisa
            # abajo, en la revisión, para arreglarlo aparte.
            if f.endswith(ZIPS):
                continue
            s = open(f, encoding="utf-8").read()
            t, n = arreglar(s)
            if n:
                open(f, "w", encoding="utf-8").write(t)
                print(f"{n:5d}  {f}")
                total += n; tocados += 1
        print(f"\n{total} formas convertidas en {tocados} archivos")
        print("Volvé a correr sin --arreglar para comprobar." if False else
              "Corre el script sin --arreglar para comprobar que no quedó ninguna.")
        return 0
    restos = []
    for f in archivos():
        for pal, ctx in hallazgos(f):
            restos.append((f, pal, ctx))
    if not restos:
        print(f"Todo el sitio tutea ({len(archivos())} archivos revisados).")
        return 0
    por_palabra = {}
    for f, pal, ctx in restos:
        por_palabra.setdefault(pal.lower(), []).append((f, ctx))
    print(f"Queda voseo: {len(restos)} ocurrencias, {len(por_palabra)} formas.\n")
    for pal in sorted(por_palabra):
        f, ctx = por_palabra[pal][0]
        print(f"{len(por_palabra[pal]):5d}  {pal:16s} {f}: …{ctx[:80]}…")
    print("\nSi alguna no es voseo (un nombre propio, un futuro), agrégala a BLANCA.")
    return 1

# Solo al correrlo directo: herramientas/novedades-generar.js lo importa para
# usar arreglar() sobre los títulos, sin barrer el sitio.
if __name__ == "__main__":
    sys.exit(main())

# rev bfb5bbb0d2d82f9f
