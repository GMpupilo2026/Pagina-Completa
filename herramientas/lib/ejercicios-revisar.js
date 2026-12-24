/* Qué tiene de malo un archivo de «Ejercicios de la ronda» (los de
 * data/…-ejercicios.json): cada posición y cada línea con chess.js, y nada más
 * que la categoría y, como mucho, un apellido. Se publican sin que nadie los
 * mire antes, así que esto es lo único que hay entre Stockfish y la página. Lo
 * usan verificar-centroamericano-ejercicios.js y
 * verificar-metropolitano-ejercicios-datos.js.
 *
 *   problemas(datos, { categoria: RegExp, maximo }) → ["ronda 3, ejercicio 2: …"]
 */
"use strict";
const path = require("path");
const { Chess } = require(path.join(__dirname, "..", "..", "js", "vendor", "chess.js"));
const jugar = (g, u) => g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });

const CLAVES = new Set(["categoria", "fen", "solucion", "despues", "tema", "mate", "logro"]);
const TEMAS = new Set(["mate", "dama", "corona", "torre", "pieza", "calidad", "ataque"]);
function problemas(datos, op) {
  const out = [];
  if (!datos || typeof datos.rondas !== "object") return ["no trae «rondas»"];
  Object.keys(datos.rondas).forEach((k) => {
    const lista = datos.rondas[k];
    if (!/^([1-9]|1[0-9]|20)$/.test(k)) out.push("ronda «" + k + "»");
    if (!Array.isArray(lista) || lista.length > op.maximo) { out.push("ronda " + k + ": no es una lista de 0 a " + op.maximo); return; }
    const fens = new Set();
    lista.forEach((e, i) => {
      const yo = "ronda " + k + ", ejercicio " + (i + 1) + ": ";
      Object.keys(e).forEach((c) => { if (!CLAVES.has(c)) out.push(yo + "trae «" + c + "» (solo categoría, posición, línea, tema y apellido)"); });
      if (!op.categoria.test(e.categoria || "")) out.push(yo + "categoría «" + e.categoria + "»");
      if (fens.has(e.fen)) out.push(yo + "posición repetida");
      fens.add(e.fen);
      let g;
      try { g = new Chess(e.fen); } catch (x) { g = null; }
      if (!g || g.fen().split(" ")[0] !== String(e.fen).split(" ")[0] || g.game_over()) { out.push(yo + "posición que chess.js no acepta o ya terminada"); return; }
      if (!Array.isArray(e.solucion) || !e.solucion.length || e.solucion.length % 2 !== 1 || e.solucion.length > 5) { out.push(yo + "la línea tiene que ser de 1, 3 o 5 jugadas"); return; }
      for (const u of e.solucion) if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u) || !jugar(g, u)) { out.push(yo + "jugada ilegal en la solución: " + u); return; }
      if (!Array.isArray(e.despues) || e.despues.length > 6) out.push(yo + "«despues» no es una lista corta");
      else for (const u of e.despues) if (!jugar(g, u)) { out.push(yo + "jugada ilegal en lo que sigue: " + u); break; }
      if (!TEMAS.has(e.tema)) out.push(yo + "tema «" + e.tema + "»");
      if ((e.tema === "mate") !== Number.isInteger(e.mate) || (e.tema === "mate" && (e.mate < 1 || e.mate > 9))) out.push(yo + "el mate y su número no cuadran");
      // Si la línea pide el mate entero, termina en mate.
      if (e.tema === "mate" && e.solucion.length === 2 * e.mate - 1) {
        const h = new Chess(e.fen);
        e.solucion.forEach((u) => jugar(h, u));
        if (!h.in_checkmate()) out.push(yo + "dice mate en " + e.mate + " y la línea no termina en mate");
      }
      if (e.logro != null && (typeof e.logro !== "string" || !/^[^,<>]{2,40}$/.test(e.logro.trim()))) out.push(yo + "«logro» no es solo un apellido: " + e.logro);
    });
  });
  return out;
}

module.exports = { problemas };

/*! rev bfb5bbb0d2d82f9f */
