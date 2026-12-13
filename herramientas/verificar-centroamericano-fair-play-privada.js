#!/usr/bin/env node
/*
 * La copia PRIVADA de Lichess de Pareo para DGT, leída por Fair Play cuando una mesa no tiene LiveChess ni planilla
 * (supabase/functions/centroamericano-fair-play/lichess-privada.ts). Ver «La copia privada para Fair Play» en
 * docs/decisiones/juegos-y-torneos.md.
 *
 * Sin navegador y sin red: un doble de Lichess (globalThis.fetch) que responde con un torneo, una ronda y su PGN.
 * Comprueba:
 *   - el analizador de PGN: los nombres, la mesa (Board), el resultado, las jugadas sin comentarios, variantes, números
 *     ni anotaciones, y que «*» (la partida sigue) no cuente como terminada;
 *   - partidaPrivada(): encuentra la partida por los dos nombres sin importar el orden («Ana Mora» = «Mora Solís, Ana»),
 *     solo si está terminada, y nada de otra ronda;
 *   - tableroPrivada(): la jugada de la mesa en la ronda anterior (para el tablero sin limpiar);
 *   - una clave que Lichess no acepta (401) no se traga: lanza.
 *
 *   node herramientas/verificar-centroamericano-fair-play-privada.js
 */
"use strict";
const path = require("path");
const { pathToFileURL } = require("url");

const RAIZ = path.join(__dirname, "..");
const MODULO = path.join(RAIZ, "supabase", "functions", "centroamericano-fair-play", "lichess-privada.ts");

const PGN_RONDA_1 = `[Event "Pareo · árbitros"]
[Site "https://lichess.org/broadcast/x/y"]
[Round "1"]
[Board "3"]
[White "Guevara Ruiz, Santiago"]
[Black "Mora Solís, Ana"]
[Result "1-0"]

1. e4 {[%clk 0:03:00]} e5 2. Nf3 (2. f4 exf4) 2... Nc6 $1 3. Bb5 a6!? 1-0

[Event "Pareo · árbitros"]
[Round "1"]
[Board "4"]
[White "Pérez, Luis"]
[Black "Rojas, Eva"]
[Result "*"]

1. d4 d5 *

[Event "Pareo · árbitros"]
[Round "1"]
[Board "5"]
[White "Vargas, Jorge"]
[Black "Solano, Rita"]
[Result "1/2-1/2"]

1. c4 c5 1/2-1/2
`;
const PGN_RONDA_2 = `[Event "Pareo · árbitros"]
[Round "2"]
[Board "3"]
[White "Guevara Ruiz, Santiago"]
[Black "Mora Solís, Ana"]
[Result "0-1"]

1. d4 d5 0-1
`;

// Un doble de Lichess: un torneo («Sub-10 · árbitros») con dos rondas, y la clave «buena» de este verificador.
const TOKEN_OK = "tok-buena-123456";
const TOKEN_MALO = "tok-mala-654321";
let pedidos = [];
globalThis.fetch = async (url, opts) => {
  const u = new URL(url);
  pedidos.push(u.pathname);
  const auth = (opts?.headers || {}).Authorization || "";
  if (auth !== "Bearer " + TOKEN_OK) return new Response("no", { status: 401 });
  if (u.pathname === "/api/broadcast/TORNEO01") {
    return Response.json({ tour: { id: "TORNEO01", name: "Sub-10 · árbitros" }, rounds: [{ id: "RONDA_1", name: "Round 1" }, { id: "RONDA_2", name: "Round 2" }] });
  }
  if (u.pathname === "/api/broadcast/round/RONDA_1.pgn") return new Response(PGN_RONDA_1, { status: 200 });
  if (u.pathname === "/api/broadcast/round/RONDA_2.pgn") return new Response(PGN_RONDA_2, { status: 200 });
  return new Response("no", { status: 404 });
};

let fallos = 0;
const ok = (nombre, cond, detalle = "") => {
  if (cond) console.log("  ✓ " + nombre);
  else { fallos++; console.log("  ✗ " + nombre + (detalle ? " — " + detalle : "")); }
};

(async () => {
  const m = await import(pathToFileURL(MODULO).href);
  const priv = { enlace: "TORNEO01", token: TOKEN_OK };

  console.log("Analizador de PGN");
  const juegos = m.partidasDePgn(PGN_RONDA_1);
  ok("separa las tres partidas", juegos.length === 3, "salieron " + juegos.length);
  const g1 = juegos[0] || {};
  ok("lee los nombres y la mesa (Board)", g1.blancas === "Guevara Ruiz, Santiago" && g1.negras === "Mora Solís, Ana" && g1.mesa === 3);
  ok("las jugadas van sin comentarios, variantes, números ni anotaciones",
    JSON.stringify(g1.moves) === JSON.stringify(["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"]), JSON.stringify(g1.moves));
  ok("el resultado de la etiqueta", g1.resultado === "1-0");
  ok("«*» deja el resultado en «*» (la partida sigue)", (juegos[1] || {}).resultado === "*");
  ok("½-½ se escribe 1/2-1/2", (juegos[2] || {}).resultado === "1/2-1/2");

  console.log("Partida terminada por los dos nombres");
  const p1 = await m.partidaPrivada(priv, 1, "Guevara Ruiz, Santiago", "Mora Solís, Ana");
  ok("encuentra la partida terminada de la mesa 3", !!p1 && p1.moves.length === 6);
  const p2 = await m.partidaPrivada(priv, 1, "Santiago Guevara", "Ana Mora");
  ok("acepta los nombres en otro orden («Ana Mora», «Santiago Guevara»)", !!p2 && p2.resultado === "1-0");
  const p3 = await m.partidaPrivada(priv, 1, "Pérez, Luis", "Rojas, Eva");
  ok("una partida que sigue («*») no se toma", p3 === null);
  const p4 = await m.partidaPrivada(priv, 2, "Guevara Ruiz, Santiago", "Mora Solís, Ana");
  ok("la ronda 2 trae su propio resultado (0-1)", !!p4 && p4.resultado === "0-1");
  const p5 = await m.partidaPrivada(priv, 3, "Guevara Ruiz, Santiago", "Mora Solís, Ana");
  ok("una ronda que la copia no tiene: nada", p5 === null);
  const p6 = await m.partidaPrivada(priv, 1, "Guevara Ruiz, Santiago", "Vargas, Jorge");
  ok("dos jugadores que no son la misma mesa: nada", p6 === null);

  console.log("La mesa en la ronda anterior (tablero sin limpiar)");
  const t3 = await m.tableroPrivada(priv, 1, 3);
  ok("devuelve la mesa 3 de la ronda 1", !!t3 && t3.mesa === 3);
  const t9 = await m.tableroPrivada(priv, 1, 9);
  ok("una mesa que no está: nada", t9 === null);

  console.log("La clave");
  let lanzo = "";
  try { await m.partidaPrivada({ enlace: "TORNEO01", token: TOKEN_MALO }, 1, "Guevara Ruiz, Santiago", "Mora Solís, Ana"); }
  catch (e) { lanzo = e.message; }
  ok("una clave que Lichess no acepta lanza (no se traga el error)", /no aceptó la clave/.test(lanzo), lanzo || "no lanzó");

  console.log("");
  if (fallos) { console.log(fallos + " comprobación(es) fallaron."); process.exit(1); }
  console.log("Todo bien: el lector de la copia privada de Lichess se comporta como debe.");
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
