/* ===== Pareo para DGT — la cámara automática de la sala (para OBS) =====
 *
 * Lo pidió el dueño el 10/12/2026 (octava tanda de la transmisión del
 * Metropolitano): con «Cámara automática», la sala muestra UNA mesa grande a
 * la vez y pasa sola a otra, para que quien transmite no tenga que estar
 * eligiendo mesa con 60 tableros andando.
 *
 * A qué mesa va, en orden:
 *   1. Se queda en la de ahora al menos `cadaMs` (cambiar a cada rato marea).
 *      Solo un mate a la vista en otra mesa (peso 3 de las mesas para mirar)
 *      la saca antes, y no antes de `minimoMs`.
 *   2. Cumplido el tiempo, a la mesa para mirar más urgente que no sea la de
 *      ahora (las mismas de la franja de la sala: mate a la vista, vuelco,
 *      apuro de tiempo).
 *   3. Si no hay ninguna, a la siguiente en orden (categoría y mesa), dando la
 *      vuelta: así todas salen alguna vez.
 * Las terminadas no se eligen mientras haya alguna en juego.
 *
 *   DgtCamara.elegir({ mesas, actual, desde, ahora, cadaMs, minimoMs }) → { dir, desde, porque }
 *     mesas: [{ dir, orden, mesa, terminada, destacar: { peso, texto, q } | null }]
 *
 * Lógica pura, para el navegador y Node (lo prueba verificar-pareo-dgt-lector.js).
 */
(function (raiz) {
  "use strict";

  const CADA_MS = 20000, MINIMO_MS = 6000;

  const enOrden = (a, b) => (a.orden - b.orden) || (a.mesa - b.mesa);
  const urgencia = (a, b) => (b.destacar.peso - a.destacar.peso) ||
    (a.destacar.q != null && b.destacar.q != null ? a.destacar.q - b.destacar.q : 0) || enOrden(a, b);

  function elegir(o) {
    const cada = o.cadaMs || CADA_MS, minimo = o.minimoMs || MINIMO_MS, ahora = o.ahora;
    const todas = (o.mesas || []).slice().sort(enOrden);
    if (!todas.length) return { dir: null, desde: ahora, porque: "" };
    const vivas = todas.filter((m) => !m.terminada);
    const lista = vivas.length ? vivas : todas;
    const actual = lista.find((m) => m.dir === o.actual) || null;
    const lleva = actual ? ahora - (o.desde || 0) : Infinity;
    const para = lista.filter((m) => m.destacar && m.dir !== o.actual).sort(urgencia);
    const quedarse = (m) => ({ dir: m.dir, desde: o.desde, porque: m.destacar ? m.destacar.texto : "" });
    const ir = (m) => ({ dir: m.dir, desde: ahora, porque: m.destacar ? m.destacar.texto : "" });
    if (actual && lleva < cada) {
      if (para.length && para[0].destacar.peso >= 3 && !(actual.destacar && actual.destacar.peso >= 3) && lleva >= minimo) return ir(para[0]);
      return quedarse(actual);
    }
    if (para.length) return ir(para[0]);
    // La siguiente en orden después de la de ahora (o de donde estaba, si ya no está).
    const previa = todas.find((m) => m.dir === o.actual);
    const siguiente = previa ? lista.find((m) => enOrden(m, previa) > 0) || lista[0] : lista[0];
    return ir(siguiente);
  }

  const api = { CADA_MS, MINIMO_MS, elegir };
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.DgtCamara = api;
})(typeof self !== "undefined" ? self : this);

/*! rev bfb5bbb0d2d82f9f */
