#!/usr/bin/env python3
"""Pone en el <head> de cada página lo que hace falta para instalar la app.

Son tres etiquetas y un script, en todas las páginas del sitio:

    <meta name="theme-color">     el color de la barra del sistema
    <link rel="manifest">         lo que le dice al celular que esto se instala
    <link rel="apple-touch-icon"> el icono en iPhone, que no lee el manifest
    <script src="js/pwa.js">      registra el service worker
    <script src="js/navegacion.js"> la barra de «cargando la página siguiente»
                                  (ver «La navegación se siente inmediata»)
    <script src="js/errores.js">  avisa a Sentry de los errores de la gente;
                                  SÍNCRONO a propósito: tiene que estar
                                  escuchando antes de que corran los scripts
                                  del final del <body> (ver js/errores.js)

Van en TODAS y no solo en la portada porque la gente entra por donde sea —un
enlace a un curso, el que le mandaron por WhatsApp— y el celular solo ofrece
instalar si la página por la que entró lo declara.

Se puede correr todas las veces que se quiera: reconoce lo que puso una corrida
anterior por las marcas y lo reemplaza en vez de duplicarlo.

    python3 herramientas/pwa-cabecera.py [--quitar]
"""
import glob
import os
import re
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INICIO = "<!-- app: inicio -->"
FIN = "<!-- app: fin -->"

# Estas quedan fuera: no son páginas del sitio.
#   - inscripcion.html tiene su propio diseño y su propio CSS;
#   - offline.html ya las trae escritas a mano (es la que se enseña sin red);
#   - libro-de-diagnostico-accesible.html, guia-del-profesor-accesible.html,
#     fichas-de-estudio-accesible.html, ponte-a-prueba-accesible.html (y la
#     de sus versiones para imprimir), los accesibles de los diez volúmenes
#     de «Mide tu fuerza» (mide-tu-fuerza-accesible.html,
#     mide-tu-fuerza-2-accesible.html…), rompe-el-estancamiento-accesible.html,
#     ganar-con-poco-accesible.html, cambiar-o-no-cambiar-accesible.html,
#     ideas-que-ganan-partidas-accesible.html,
#     los-cimientos-del-ajedrez-accesible.html, peonita-accesible.html,
#     peonita-trucos-accesible.html, coachess-resumen-accesible.html y
#     peonita-rey-accesible.html son
#     documentos que se descargan y se abren sueltos, hasta por correo y sin
#     red: declarar un manifest que no va a poder cargar es peor que no
#     declararlo. Esta lista tiene que decir lo mismo que la de
#     verificar-pwa.js, y una vez no lo decía: el verificador ya exceptuaba el
#     libro y el generador se lo ponía igual en cada corrida;
#   - el material de estudio de las lecciones y lo que se vende en material/
#     son documentos, no páginas.
FUERA = {"inscripcion.html", "offline.html", "formulario.html",
         "libro-de-diagnostico-accesible.html",
         "guia-del-profesor-accesible.html",
         "fichas-de-estudio-accesible.html",
         "ponte-a-prueba-accesible.html",
         "ponte-a-prueba-versiones-accesible.html",
         "mide-tu-fuerza-accesible.html",
         "mide-tu-fuerza-2-accesible.html",
         "mide-tu-fuerza-3-accesible.html",
         "mide-tu-fuerza-4-accesible.html",
         "mide-tu-fuerza-5-accesible.html",
         "mide-tu-fuerza-6-accesible.html",
         "mide-tu-fuerza-7-accesible.html",
         "mide-tu-fuerza-8-accesible.html",
         "mide-tu-fuerza-9-accesible.html",
         "mide-tu-fuerza-10-accesible.html",
         "rompe-el-estancamiento-accesible.html",
         "ganar-con-poco-accesible.html",
         "cambiar-o-no-cambiar-accesible.html", "ideas-que-ganan-partidas-accesible.html",
         "los-cimientos-del-ajedrez-accesible.html",
         "peonita-accesible.html",
         "peonita-trucos-accesible.html",
         "peonita-rey-accesible.html",
         "coachess-resumen-accesible.html"}
CARPETAS_FUERA = ("cursos/recursos/", "cursos/protegido/", "material/", "herramientas/", "node_modules/")


def paginas():
    todas = sorted(set(glob.glob("**/*.html", recursive=True)))
    salida = []
    for ruta in todas:
        r = ruta.replace(os.sep, "/")
        if os.path.basename(r) in FUERA or r.startswith(CARPETAS_FUERA):
            continue
        salida.append(r)
    return salida


# Las páginas que se instalan como SU PROPIA app (otro nombre, otro ícono y
# arrancan en ellas): la del Centroamericano 2026, para las familias y las
# delegaciones, que no tienen cuenta en la Academia, y la de los celulares de la
# organización del Metropolitano. Lo demás del bloque es igual.
PROPIAS = {
    "centroamericano-2026.html": {
        "manifest": "/manifest-centroamericano-2026.json",
        "icono": "/img/centroamericano-2026/app/apple-touch-icon.png",
        "titulo": "Centroamericano",
    },
    # Los celulares de la organización del Metropolitano 2026: instalada, se abre
    # sin barra de direcciones y se fija con Android (ver «Los celulares de la
    # organización» en docs/decisiones/cuentas-y-formularios.md).
    "metropolitano-dispositivo.html": {
        "manifest": "/manifest-metropolitano-celular.json",
        "icono": "/img/metropolitano-celular/apple-touch-icon.png",
        "titulo": "Celular Metro",
    },
    # El portón del parqueo del Metropolitano, en el celular de quien lo cuida:
    # en pantalla completa y de forma horizontal (ver «El portón, con usuarios y
    # de forma horizontal» en docs/decisiones/cuentas-y-formularios.md).
    "metropolitano-porton.html": {
        "manifest": "/manifest-metropolitano-porton.json",
        "icono": "/img/metropolitano-porton/apple-touch-icon.png",
        "titulo": "Portón Metro",
    },
}


def bloque(ruta):
    """Las direcciones van absolutas: la misma cabecera sirve en la raíz y en
    cursos/academia/, sin tener que contar cuántos '../' hacen falta. Menos el
    script, que se pide relativo para no depender del dominio en local."""
    hondo = ruta.count("/")
    arriba = "../" * hondo
    propia = PROPIAS.get(ruta, {})
    return (
        INICIO
        + '<meta name="theme-color" content="#102a43">'
        + f'<link rel="manifest" href="{propia.get("manifest", "/manifest.json")}">'
        + f'<link rel="apple-touch-icon" href="{propia.get("icono", "/img/app/apple-touch-icon.png")}">'
        + '<meta name="apple-mobile-web-app-capable" content="yes">'
        + f'<meta name="apple-mobile-web-app-title" content="{propia.get("titulo", "Ajedrez")}">'
        + f'<script src="{arriba}js/errores.js"></script>'
        + f'<script src="{arriba}js/pwa.js" defer></script>'
        + f'<script src="{arriba}js/navegacion.js" defer></script>'
        + FIN
    )


def poner(ruta, quitar=False):
    s = open(ruta, encoding="utf-8").read()
    original = s
    # Lo de la corrida anterior se reemplaza EN SU LUGAR, no se manda al final
    # del <head>: la <meta name="theme-color"> tiene que existir antes de que
    # corra el bloque del tema (tema-cabecera.py), que le pone el color del
    # tema. Mandarlo al final la dejaba después, y la barra del celular se
    # quedaba azul con cualquier tema, sin dar ningún error
    # (verificar-temas-plataforma.js lo revisa).
    i = s.find(INICIO)
    if i >= 0:
        j = s.find(FIN, i)
        s = s[:i] + ("" if quitar else bloque(ruta)) + s[j + len(FIN):]
    elif not quitar:
        cierre = s.find("</head>")
        if cierre < 0:
            return None                      # no es una página con <head>
        s = s[:cierre] + bloque(ruta) + s[cierre:]
    if s != original:
        open(ruta, "w", encoding="utf-8").write(s)
        return True
    return False


def main():
    quitar = "--quitar" in sys.argv
    os.chdir(RAIZ)
    tocadas = sin_head = 0
    for ruta in paginas():
        r = poner(ruta, quitar)
        if r is None:
            sin_head += 1
        elif r:
            tocadas += 1
    verbo = "sin la cabecera de app" if quitar else "con la cabecera de app"
    print(f"{len(paginas())} páginas revisadas · {tocadas} {verbo}"
          + (f" · {sin_head} sin <head> (no se tocaron)" if sin_head else ""))


if __name__ == "__main__":
    main()

# rev bfb5bbb0d2d82f9f
