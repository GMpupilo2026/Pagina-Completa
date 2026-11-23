#!/usr/bin/env python3
"""Elige qué ejercicios de la base abierta de Lichess (CC0) conviene SUMAR a
la tabla «Ejercicios Lichess» de Supabase, la que alimenta el banco grande de
Ejercicios por tema (js/banco-grande.js, public.ejercicios_a_mi_nivel).

POR QUÉ NO SE CARGA TODA
La base completa son 6,2 millones (≈1,6 GB en Postgres). De esos, 2,7 millones
son «de calidad», y aun esos serían ≈700 MB, casi el doble de todo lo demás
que guarda la Academia. Y no hace falta: donde al alumno se le acaban los
ejercicios es en casillas puntuales (un tema a una dificultad), no en todas.

QUÉ SE SUMA
Se mira cada casilla (tema de la página × tramo del selector de dificultad:
0-599, 600-799, …, 2600 para arriba) y se completa hasta POR_CASILLA
ejercicios de calidad, tomando primero los más jugados. Donde Lichess no
tiene tantos, entran todos los que haya. Calidad es lo mismo que pide
ejercicios_a_mi_nivel (popularidad ≥ 85 y al menos 500 partidas jugadas) y
además una desviación del rating ≤ 90: uno poco jugado o con la dificultad
todavía moviéndose puede estar mal medido o tener una segunda solución.

CADA UNO SE COMPRUEBA
Se reproduce con python-chess desde la posición de Lichess: la jugada del
rival y cada jugada de la solución tienen que ser legales, y si dice ser de
mate tiene que terminar en mate. El que no cuadra no entra. (La página lo
vuelve a comprobar con chess.js antes de mostrarlo.)

USO (nada de esto va al repositorio: son cientos de MB)
    pip install zstandard chess
    curl -O https://database.lichess.org/lichess_db_puzzle.csv.zst
    python3 herramientas/lichess-sumar.py lichess_db_puzzle.csv.zst tabla.json salida.jsonl

  tabla.json es lo que YA hay en la tabla, bajado de la API REST de Supabase
  con la clave pública del sitio: una lista de
  {PuzzleId, Rating, Popularity, NbPlays, Themes}.
  salida.jsonl trae una fila por línea, con las once columnas de la tabla.

La carga a la base se hace aparte y a mano (ver «El banco grande: ejercicios
a tu nivel sin tope» en docs/decisiones/entrenamiento.md): la tabla no tiene
política de escritura, a propósito.
"""
import bisect
import collections
import csv
import io
import json
import sys
from pathlib import Path

import chess
import zstandard

RAIZ = Path(__file__).resolve().parent.parent
POR_CASILLA = 500
# Los escalones del selector de dificultad (DESDE_OPCIONES en js/entreno-temas.js).
ESCALONES = [0, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600]
COLUMNAS = ['PuzzleId', 'FEN', 'Moves', 'Rating', 'RatingDeviation', 'Popularity',
            'NbPlays', 'Themes', 'GameUrl', 'OpeningTags', 'DailyDate']


def tramo(rating):
    return ESCALONES[bisect.bisect_right(ESCALONES, rating) - 1]


def temas_de_la_pagina():
    """Los temas de Ejercicios por tema que traen dificultad (los de Lichess)."""
    d = json.loads((RAIZ / 'entreno' / 'data' / 'temas.json').read_text(encoding='utf-8'))
    return {k for k, ids in d['themes'].items()
            if k != 'mix' and any(isinstance(d['puzzles'][i].get('rating'), int) for i in ids)}


def cuadra(fila):
    """La jugada del rival y la solución son legales; un «mate» termina en mate."""
    try:
        b = chess.Board(fila['FEN'])
        jugadas = fila['Moves'].split()
        if len(jugadas) < 2:
            return False
        for uci in jugadas:
            mv = chess.Move.from_uci(uci)
            if mv not in b.legal_moves:
                return False
            b.push(mv)
        return b.is_checkmate() or 'mate' not in fila['Themes'].split()
    except Exception:
        return False


def main():
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    fuente, tabla, salida = sys.argv[1:]
    claves = temas_de_la_pagina()

    ya = set()
    casillas = collections.Counter()
    for x in json.loads(Path(tabla).read_text(encoding='utf-8')):
        ya.add(x['PuzzleId'])
        if x['Popularity'] >= 85 and x['NbPlays'] >= 500:
            for t in (x['Themes'] or '').split():
                if t in claves:
                    casillas[(t, tramo(x['Rating']))] += 1

    candidatos = []
    lector = zstandard.ZstdDecompressor().stream_reader(open(fuente, 'rb'))
    for fila in csv.DictReader(io.TextIOWrapper(lector, encoding='utf-8')):
        if fila['PuzzleId'] in ya:
            continue
        if int(fila['Popularity']) >= 85 and int(fila['NbPlays']) >= 500 and int(fila['RatingDeviation']) <= 90:
            candidatos.append(fila)
    # Los más jugados primero; a igual cantidad, por id (para que dé siempre lo mismo).
    candidatos.sort(key=lambda f: (-int(f['NbPlays']), f['PuzzleId']))
    print(f'{len(ya)} ya en la tabla · {len(candidatos)} candidatos de calidad que no están')

    elegidos = descartados = 0
    with open(salida, 'w', encoding='utf-8') as out:
        for fila in candidatos:
            tr = tramo(int(fila['Rating']))
            suyos = [t for t in fila['Themes'].split() if t in claves]
            if not any(casillas[(t, tr)] < POR_CASILLA for t in suyos):
                continue
            if not cuadra(fila):
                descartados += 1
                continue
            for t in suyos:
                casillas[(t, tr)] += 1
            registro = {c: (fila.get(c) or None) for c in COLUMNAS}
            for c in ('Rating', 'RatingDeviation', 'Popularity', 'NbPlays'):
                registro[c] = int(fila[c])
            out.write(json.dumps(registro, ensure_ascii=False) + '\n')
            elegidos += 1

    cortas = sum(1 for t in claves for e in ESCALONES if casillas[(t, e)] < POR_CASILLA)
    print(f'{elegidos} para sumar · {descartados} descartados por no cuadrar')
    print(f'{cortas} de {len(claves) * len(ESCALONES)} casillas siguen con menos de {POR_CASILLA}: '
          'Lichess no tiene más de calidad ahí')


if __name__ == '__main__':
    main()

# rev bfb5bbb0d2d82f9f
