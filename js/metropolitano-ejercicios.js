/* «Ejercicios de la ronda» en la página del Metropolitano 2026: sus datos
 * (data/metropolitano-ejercicios.json, de herramientas/metropolitano-ejercicios.js),
 * la ficha de «¡Se viene lo mejor!» y el aviso de «Hoy en el torneo». La
 * ventana y cómo se resuelven están en js/ejercicios-ronda.js, la misma del
 * Centroamericano. Ver «Los ejercicios de la ronda» en
 * docs/decisiones/juegos-y-torneos.md.
 *
 * - Mientras no hay ninguno, la ficha queda como está en el HTML, con su
 *   candado. Con los primeros se enciende sola.
 * - pintar(idioma) la llama js/metropolitano-2026.js al abrir la página y en
 *   cada cambio de idioma.
 */
(function () {
  "use strict";
  if (!window.EjerciciosRonda) return;

  const TX = {
    es: { titulo: "Ejercicios de la ronda", texto: "Posiciones de las partidas del torneo con una sola jugada que gana. ¿Cuántas resuelves?" },
    en: { titulo: "Round puzzles", texto: "Positions from the tournament games with only one winning move. How many can you solve?" },
    fr: { titulo: "Exercices de la ronde", texto: "Des positions des parties du tournoi avec un seul coup gagnant. Combien en résous-tu ?" },
  };
  let idioma = "es", E = null;
  const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; };

  function afuera(ronda, tx) {
    if (!ronda) return;
    const caja = document.getElementById("ficha-ejercicios"), hoy = document.getElementById("hoy-ejercicios");
    if (caja) {
      const t = TX[idioma] || TX.es;
      const a = el("a", "metro-ficha");
      a.href = "#ejercicios"; a.dataset.tono = "2";
      const icono = el("span", "metro-ficha-emoji", "🧩"); icono.setAttribute("aria-hidden", "true");
      a.append(icono, el("span", "metro-ficha-titulo", t.titulo), el("span", "metro-ficha-texto", t.texto), el("span", "metro-ficha-accion", tx.ficha(ronda)));
      cambiar(caja, a);
    }
    if (hoy) {
      const a = el("a", "underline hover:text-accent-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded");
      a.href = "#ejercicios";
      const icono = el("span", "", "🧩 "); icono.setAttribute("aria-hidden", "true");
      a.append(icono, tx.hoy(ronda));
      hoy.hidden = false;
      cambiar(hoy, a);
    }
  }
  // Se vuelve a pintar cada diez minutos: si no cambió nada, no se toca (quien
  // tenía el foco ahí no lo pierde).
  function cambiar(caja, a) {
    caja.setAttribute("data-no-traducir", "");
    const ya = caja.firstElementChild;
    if (ya && ya.outerHTML === a.outerHTML) return;
    const foco = caja.contains(document.activeElement);
    caja.replaceChildren(a);
    if (foco) a.focus();
  }

  function pintar(nuevo) {
    idioma = nuevo;
    if (E) { E.repintar(); return; }
    E = window.EjerciciosRonda.montar({
      datos: "data/metropolitano-ejercicios.json",
      clave: "metro_ejercicios_resueltos",
      idioma: () => idioma,
      categoria: (c) => (window.MetropolitanoReglas.TORNEOS[c] || {}).nombre || "",
      boton: "metro-boton",
      principal: "metro-boton metro-ejercicio-siguiente",
      afuera,
    });
  }

  window.MetroEjercicios = { pintar };
})();

/*! rev bfb5bbb0d2d82f9f */
