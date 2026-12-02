#!/usr/bin/env python3
"""Lo que jugó cada jugador de la proyección JDN en los torneos de 2026 de
chess-results, para jdn_actividad (jdn-proyeccion.html, «Actividad 2026»).

Lee la tabla cruzada de cada torneo (tnr<clave>.aspx?art=4), UNA página por
torneo, y saca por jugador: partidas jugadas, puntos, cuántas contra rivales
con Elo, los puntos en esas y la suma del Elo de esos rivales.

  - Suizo: cada ronda viene como «16b1» (el rival por su puesto en esa misma
    tabla, el color y el resultado). El Elo del rival sale de su fila.
  - Todos contra todos: columnas numeradas con el resultado contra cada uno
    («1», «0», «½»; dos vueltas, «1 ½»).
  - Por equipos: chess-results da, por jugador, «Pts.» y «Partidas» (sin
    rivales): se guardan partidas y puntos.
  - Una ganada sin jugar («+», «-»), un bye o la propia casilla («*») no es
    una partida. Un Elo 0 es «sin Elo».

Después cruza cada nombre de chess-results con los de jdn_trayectoria: sin
tildes, minúscula, sin los títulos (GM, IM, FM…) ni «de/del/la/los/y»; todas
las palabras de chess-results (al menos tres) tienen que estar en el nombre
del ICODER, la última puede venir cortada; o los dos nombres iguales. Un
nombre de chess-results que calza con dos personas del ICODER no se usa.

Entradas (en <carpeta>, nada de esto se commitea: son datos de personas):
  torneos.txt    claves de chess-results separadas por coma (los de 2026 de
                 arbitros_cr_cr, los estudiantiles de 2026 de
                 data/ajedrez-estudiantil.json y la final de los JDN)
  nombres.txt    «cédula|nombre» de jdn_trayectoria, uno por línea
Salidas:
  participaciones.csv   lo leído de cada torneo (se puede cortar y seguir:
                        no vuelve a pedir los que ya están)
  actividad.txt         «cédula|tnr|tipo|elo|partidas|puntos|con_elo|
                        puntos_elo|elo_rivales|titulo» de quienes calzan, para
                        cargar con el SQL del final de este archivo

    py -3 herramientas/jdn-actividad/leer.py <carpeta> [--solo-cruzar]

Entre pedido y pedido espera 2,5 s; chess-results contesta 503 si se le pide
seguido, y entonces reintenta con más espera. Ver «Lo que jugó cada uno en
2026 en chess-results» en docs/decisiones/juegos-y-torneos.md."""
import csv
import html
import os
import re
import sys
import time
import unicodedata
import urllib.request

CARPETA = sys.argv[1]
CAB = ['tnr', 'titulo', 'tipo', 'nombre', 'elo', 'partidas', 'puntos', 'con_elo', 'puntos_elo', 'suma_elo_riv']


def txt(c):
    return html.unescape(re.sub(r'<[^>]+>', '', c)).replace('\xa0', ' ').strip()


def num(s):
    s = (s or '').replace(',', '.').replace('½', '.5').strip()
    if s.startswith('.'):
        s = '0' + s
    try:
        return float(s)
    except ValueError:
        return None


RESULTADO = {'1': 1.0, '0': 0.0, '½': 0.5, '=': 0.5}


def pedir(clave):
    url = f'https://chess-results.com/tnr{clave}.aspx?lan=2&art=4&turdet=YES&zeilen=99999'
    for intento in range(4):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
            return urllib.request.urlopen(req, timeout=60).read().decode('utf-8', 'replace')
        except Exception:
            time.sleep(10 * (intento + 1))
    return None


def resumen(f, i_nombre, i_elo, juegos, elo_de):
    elo = num(f[i_elo]) if i_elo is not None and len(f) > i_elo else None
    con = [(elo_de.get(r), p) for r, p in juegos if elo_de.get(r)]
    return (f[i_nombre], elo, len(juegos), sum(p for _, p in juegos), len(con), sum(p for _, p in con), sum(e for e, _ in con))


def analizar(pagina):
    titulo = txt((re.findall(r'<h2>(.*?)</h2>', pagina, re.S) or [''])[0])
    tabla = (re.findall(r'<table class="CRs1".*?</table>', pagina, re.S) or [None])[0]
    if not tabla:
        return titulo, 'sin-tabla', []
    filas = [[txt(c) for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', r, re.S)] for r in re.findall(r'<tr.*?</tr>', tabla, re.S)]
    cab, cuerpo = filas[0], [f for f in filas[1:] if f and f[0].strip().isdigit()]
    col = lambda *n: next((i for i, h in enumerate(cab) if h in n), None)
    i_nombre, i_elo, i_pts = col('Nombre', 'Name'), col('Elo', 'Rtg', 'ELO'), col('Pts.', 'Pts')
    if i_nombre is None:
        return titulo, 'sin-nombre', []
    i_partidas = col('Partidas', 'Games')
    if i_partidas is not None:
        return titulo, 'equipos', [(f[i_nombre], num(f[i_elo]) if i_elo is not None else None, num(f[i_partidas]) or 0, num(f[i_pts]) or 0, 0, 0, 0)
                                   for f in cuerpo if len(f) > max(i_nombre, i_partidas)]
    elo_de = {f[0].strip(): (num(f[i_elo]) if i_elo is not None and len(f) > i_elo else None) for f in cuerpo}
    rondas = [i for i, h in enumerate(cab) if re.match(r'^\d+\.\s*(Rd|Ronda)', h)]
    salida = []
    if rondas:
        for f in cuerpo:
            juegos = []
            for i in rondas:
                m = re.match(r'^\s*(\d+)\s*([wbs])?\s*(1|0|½|=)\s*$', f[i]) if i < len(f) else None
                if m and m.group(1) != '0':
                    juegos.append((m.group(1), RESULTADO[m.group(3)]))
            salida.append(resumen(f, i_nombre, i_elo, juegos, elo_de))
        return titulo, 'suizo', salida
    columnas = [(i, h.strip()) for i, h in enumerate(cab) if h.strip().isdigit()]
    for f in cuerpo:
        juegos = [(rival, RESULTADO[p]) for i, rival in columnas if i < len(f) and rival != f[0].strip()
                  for p in f[i].split() if p in RESULTADO]
        salida.append(resumen(f, i_nombre, i_elo, juegos, elo_de))
    return titulo, 'rr', salida


def leer_todo():
    claves = sorted({c for c in open(os.path.join(CARPETA, 'torneos.txt')).read().strip().split(',') if c})
    salida = os.path.join(CARPETA, 'participaciones.csv')
    hechos = {r['tnr'] for r in csv.DictReader(open(salida, encoding='utf-8'))} if os.path.exists(salida) else set()
    nuevo = not os.path.exists(salida)
    w = csv.writer(open(salida, 'a', encoding='utf-8', newline=''))
    if nuevo:
        w.writerow(CAB)
    pendientes = [c for c in claves if c not in hechos]
    print('torneos', len(claves), 'pendientes', len(pendientes), flush=True)
    for k, clave in enumerate(pendientes):
        pagina = pedir(clave)
        if pagina is None:
            print(k, clave, 'FALLÓ', flush=True)
            continue
        titulo, tipo, filas = analizar(pagina)
        for nombre, elo, partidas, puntos, con, puntos_con, suma in filas:
            w.writerow([clave, titulo, tipo, nombre, '' if not elo else int(elo), int(partidas), puntos, con, puntos_con, int(suma)])
        print(k, clave, tipo, len(filas), titulo[:50], flush=True)
        time.sleep(2.5)


TITULOS = {'gm', 'im', 'fm', 'cm', 'nm', 'wgm', 'wim', 'wfm', 'wcm', 'afm', 'acm', 'agm', 'aim'}
# «No» es lo que el ICODER escribe como segundo apellido de quien no tiene
# («Lucas Giachino No»).
VACIAS = {'de', 'del', 'la', 'las', 'los', 'y', 'no'}


def palabras(nombre):
    s = unicodedata.normalize('NFD', nombre or '').encode('ascii', 'ignore').decode().lower()
    return [p for p in re.sub(r'[^a-z ]', ' ', s).split() if p not in VACIAS and p not in TITULOS]


def cruzar():
    personas = [linea.split('|', 1) for linea in open(os.path.join(CARPETA, 'nombres.txt'), encoding='utf-8').read().splitlines() if '|' in linea]
    indice = {}
    for ced, nombre in personas:
        for p in set(palabras(nombre)):
            indice.setdefault(p, set()).add(ced)
    mias = {ced: palabras(nombre) for ced, nombre in personas}

    def quien(nombre_cr):
        w = palabras(nombre_cr)
        if len(w) < 2:
            return None
        # «Apellidos, Nombres»: también vale con TODOS los apellidos y el
        # PRIMER nombre, aunque chess-results traiga un segundo nombre o una
        # inicial que el ICODER no tiene («Marenco Garcia, Christopher E.»).
        apellidos, nombres = (palabras(nombre_cr.split(',', 1)[0]), palabras(nombre_cr.split(',', 1)[1])) if ',' in nombre_cr else ([], [])
        clave_corta = apellidos + nombres[:1] if apellidos and nombres and len(apellidos) + 1 >= 3 else None
        claves = [w] + ([clave_corta] if clave_corta and clave_corta != w else [])
        buenos = set()
        for k in claves:
            candidatos = set.intersection(*[indice.get(p, set()) for p in k[:-1]])
            for ced in candidatos:
                m = mias[ced]
                ultima = k[-1] in m or (len(k[-1]) >= 4 and any(x.startswith(k[-1]) for x in m))
                iguales = sorted(k) == sorted(m)
                if iguales or (len(k) >= 3 and ultima):
                    buenos.add(ced)
            if len(buenos) == 1:
                break
        return next(iter(buenos)) if len(buenos) == 1 else None

    filas = list(csv.DictReader(open(os.path.join(CARPETA, 'participaciones.csv'), encoding='utf-8')))
    vistos, salida = set(), []
    for r in filas:
        ced = quien(r['nombre'])
        if not ced or (ced, r['tnr']) in vistos:
            continue
        vistos.add((ced, r['tnr']))
        con = int(r['con_elo'] or 0)
        elo_riv = round(int(r['suma_elo_riv'] or 0) / con) if con else ''
        titulo = r['titulo'].replace('|', ' ')[:200] or ('Torneo ' + r['tnr'])
        salida.append('|'.join(str(x) for x in [ced, r['tnr'], r['tipo'], r['elo'] if r['elo'] and int(r['elo']) >= 100 else '',
                                                r['partidas'], r['puntos'], con, r['puntos_elo'] if con else 0, elo_riv, titulo]))
    open(os.path.join(CARPETA, 'actividad.txt'), 'w', encoding='utf-8').write('\n'.join(salida))
    personas_con = len({s.split('|')[0] for s in salida})
    print('participaciones leídas', len(filas), 'cruzadas', len(salida), 'jugadores con actividad', personas_con, flush=True)


if __name__ == '__main__':
    if '--solo-cruzar' not in sys.argv:
        leer_todo()
    cruzar()

# Para cargar actividad.txt (el inicio y el ritmo salen de arbitros_cr_cr, por
# el control escrito: minutos + incremento ≥ 60 es clásico, ≥ 10 rápido, si no
# blitz; un torneo estudiantil que no está ahí, del data/ajedrez-estudiantil.json):
#
#   insert into public.jdn_actividad (identificacion, tnr, torneo, tipo, inicio, ritmo, elo,
#          partidas, puntos, con_elo, puntos_elo, elo_rivales)
#   select a[1], a[2]::int, a[10], a[3], c.inicio, <ritmo de c.control>, nullif(a[4],'')::int,
#          a[5]::int, a[6]::numeric, a[7]::int, a[8]::numeric, nullif(a[9],'')::int
#   from (select string_to_array(x,'|') a from unnest(string_to_array($t$…$t$, E'\n')) x) l
#   left join public.arbitros_cr_cr c on c.clave = a[2]::int
#   on conflict (identificacion, tnr) do update set …;

# rev bfb5bbb0d2d82f9f
