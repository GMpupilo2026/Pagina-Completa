/* Las partidas de los tableros DGT del Metropolitano 2026, de la transmisión
 * pública de Lichess que arma Pareo para DGT. Una sola copia para la sala de
 * control de las cámaras (metropolitano-camaras.html, donde administración
 * elige qué mesas ve el público) y la página pública de la transmisión
 * (metropolitano-en-vivo.html, que las muestra).
 *
 * Todo sale de la API pública de Lichess (sin cuenta, con CORS), y de la
 * transmisión PÚBLICA: esa ya lleva el retraso que se eligió en Pareo para
 * DGT, así que lo que se muestra nunca va más adelante que eso.
 *
 *   MetroLichess.idDe(texto)        → { tour } o { ronda } (8 letras) o null:
 *                                     un enlace de lichess.org/broadcast/… o
 *                                     el número solo
 *   await MetroLichess.tourDe(texto) → el número de la transmisión (tour)
 *   await MetroLichess.rondaActual(tour) → { id, nombre, url } o null
 *   await MetroLichess.partidas(rondaId) → [{ mesa, blancas, negras,
 *                                     resultado, url, pgn }], por mesa (el
 *                                     pgn, para que las escenas de la sala
 *                                     de control dibujen el tablero)
 *   MetroLichess.incrustar(url)     → la dirección para un <iframe>, o null
 *
 * La mesa sale de la etiqueta [Board] del PGN (Pareo para DGT la pone, ver
 * js/pareo/dgt.js); sin ella, el orden de las partidas en la ronda.
 *
 * Ver «Partidas, rondas y clasificación junto con las cámaras» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroLichess = (function () {
  "use strict";
  const API = "https://lichess.org";
  const ID = /^[A-Za-z0-9]{8}$/;

  function idDe(texto) {
    const t = String(texto || "").trim();
    if (ID.test(t)) return { tour: t };
    let u;
    try { u = new URL(t); } catch (e) { return null; }
    if (!/(^|\.)lichess\.org$/i.test(u.hostname)) return null;
    const partes = u.pathname.split("/").filter(Boolean);
    if (partes[0] !== "broadcast") return null;
    // /broadcast/{tour-slug}/{tour}  ·  /broadcast/{tour-slug}/{ronda-slug}/{ronda}[/{partida}]
    if (partes.length === 3 && ID.test(partes[2])) return { tour: partes[2] };
    if (partes.length >= 4 && ID.test(partes[3])) return { ronda: partes[3] };
    return null;
  }

  async function pedir(ruta, comoTexto) {
    const r = await fetch(API + ruta, { headers: { Accept: comoTexto ? "application/x-chess-pgn" : "application/json" } });
    if (!r.ok) throw new Error(r.status === 404 ? "Lichess no encuentra esa transmisión." : "Lichess respondió " + r.status + ".");
    return comoTexto ? r.text() : r.json();
  }

  async function tourDe(texto) {
    const id = idDe(texto);
    if (!id) throw new Error("Ese no es un enlace de una transmisión de Lichess (lichess.org/broadcast/…).");
    if (id.tour) return id.tour;
    const j = await pedir("/api/broadcast/-/-/" + id.ronda);
    if (!j || !j.tour || !ID.test(j.tour.id || "")) throw new Error("Lichess no dijo de qué transmisión es esa ronda.");
    return j.tour.id;
  }

  // La ronda que Lichess muestra por defecto (la que se juega, o la última).
  async function rondaActual(tour) {
    if (!ID.test(tour || "")) return null;
    const j = await pedir("/api/broadcast/" + tour);
    const rondas = (j && j.rounds) || [];
    const r = rondas.find((x) => x.id === j.defaultRoundId) || rondas.find((x) => x.ongoing)
      || rondas.filter((x) => x.finished).pop() || rondas[0];
    return r ? { id: r.id, nombre: r.name || "", url: r.url || "" } : null;
  }

  function etiqueta(pgn, nombre) {
    const m = pgn.match(new RegExp('^\\[' + nombre + ' "([^"]*)"\\]', "m"));
    return m ? m[1] : "";
  }

  async function partidas(rondaId) {
    if (!ID.test(rondaId || "")) return [];
    const texto = await pedir("/api/broadcast/round/" + rondaId + ".pgn", true);
    const juegos = texto.split(/\n\s*\n(?=\[Event )/).map((x) => x.trim()).filter(Boolean);
    return juegos.map((pgn, i) => ({
      mesa: Number(etiqueta(pgn, "Board")) || i + 1,
      blancas: etiqueta(pgn, "White"),
      negras: etiqueta(pgn, "Black"),
      resultado: etiqueta(pgn, "Result"),
      url: etiqueta(pgn, "GameURL") || etiqueta(pgn, "ChapterURL"),
      pgn,
    })).filter((p) => incrustar(p.url)).sort((a, b) => a.mesa - b.mesa);
  }

  // Solo direcciones de transmisiones de lichess.org: nada de afuera entra a un iframe.
  function incrustar(url) {
    let u;
    try { u = new URL(url); } catch (e) { return null; }
    if (u.protocol !== "https:" || !/^(www\.)?lichess\.org$/i.test(u.hostname) || !/^\/broadcast\/[\w-]+\/[\w-]+\/[A-Za-z0-9]{8}(\/[A-Za-z0-9]{8})?$/.test(u.pathname)) return null;
    return "https://lichess.org/embed" + u.pathname;
  }

  return { idDe, tourDe, rondaActual, partidas, incrustar };
})();

/*! rev bfb5bbb0d2d82f9f */
