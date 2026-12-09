#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Arma sitemap.xml con las páginas que SÍ se indexan.

No se escribe a mano: lee los .html del sitio y deja fuera todo lo que lleva
<meta name="robots" content="noindex"> y todo lo de cursos/protegido/. Así, si
mañana una página se cierra o se abre, basta con volver a correrlo:

    python3 herramientas/sitemap.py
"""
import glob, os, re, subprocess, datetime
import sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "lib"))
from direccion_publica import direccion

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITIO = "https://ajedrez-integral.com"
os.chdir(RAIZ)

# Cuánto pesa cada rincón del sitio, para que el rastreo empiece por lo que importa.
def prioridad(ruta):
    if ruta == "index.html": return "1.0"
    if ruta in ("cursos.html", "articulos.html", "sobre-oscar.html"): return "0.9"
    if ruta.startswith("cursos/"): return "0.8"
    if ruta.startswith("articulos/"): return "0.7"
    return "0.6"

def fecha(ruta):
    """La fecha del último commit que la tocó; si no hay git, la del archivo."""
    try:
        salida = subprocess.run(["git", "log", "-1", "--format=%cs", "--", ruta],
                                capture_output=True, text=True, timeout=20)
        if salida.returncode == 0 and salida.stdout.strip():
            return salida.stdout.strip()
    except Exception:
        pass
    return datetime.date.fromtimestamp(os.path.getmtime(ruta)).isoformat()

# node_modules son las librerías que se instalan para compilar el CSS o correr
# las comprobaciones (está en .gitignore): no son páginas del sitio. Sin esta
# línea, el sitemap le ofrecía a Google media docena de páginas internas de
# playwright — y no daba ningún error, solo aparecía en el archivo.
# Las fuentes de las revistas de arbitraje (cuerpo.html, template.html) son
# pedazos que generar.js arma en un PDF: no se publican (herramientas/ está en
# .assetsignore). Es la misma lista de verificar-metadatos.py.
FUERA = ("cursos/protegido/", "node_modules/", "herramientas/revistas-arbitraje/")

paginas = []
for ruta in sorted(glob.glob("**/*.html", recursive=True)):
    if ruta.replace(os.sep, "/").startswith(FUERA):
        continue
    texto = open(ruta, encoding="utf-8").read()
    if re.search(r'<meta name="robots"[^>]*noindex', texto):
        continue
    paginas.append(ruta)

lineas = ['<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for ruta in paginas:
    # La dirección final, sin .html: la que lleva .html contesta con un 307.
    url = direccion(ruta)
    lineas += ["  <url>",
               f"    <loc>{url}</loc>",
               f"    <lastmod>{fecha(ruta)}</lastmod>",
               f"    <priority>{prioridad(ruta)}</priority>",
               "  </url>"]
lineas.append("</urlset>")
open("sitemap.xml", "w", encoding="utf-8").write("\n".join(lineas) + "\n")
print(f"sitemap.xml: {len(paginas)} páginas")

# rev bfb5bbb0d2d82f9f
