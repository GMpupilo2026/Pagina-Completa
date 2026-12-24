/* «Ejercicios de la ronda» en la página del Centroamericano 2026: la ficha, la
 * línea de «Hoy en el torneo» y sus datos (data/centroamericano-ejercicios.json,
 * de herramientas/centroamericano-ejercicios.js). La ventana y cómo se
 * resuelven están en js/ejercicios-ronda.js, la misma del Metropolitano. Ver
 * «Los ejercicios de la ronda» en docs/decisiones/juegos-y-torneos.md.
 *
 * - La ficha «Ejercicios de la ronda» (#ficha-ejercicios) se enciende en
 *   cuanto hay alguno, y una línea en «Hoy en el torneo» avisa de los de la
 *   última ronda.
 */
(function () {
  "use strict";

  const V = window.CentroamericanoVivo;
  if (!V || !window.EjerciciosRonda) return;
  const el = V.el;

  function pintarAfuera(r, tx) {
    const f = document.getElementById("ficha-ejercicios");
    if (f && r) {
      if (f.tagName !== "A") {
        const a = document.createElement("a");
        a.id = "ficha-ejercicios";
        a.href = "#ejercicios";
        a.dataset.color = f.dataset.color || "verde";
        a.className = "cac-ficha h-full flex flex-col rounded-3xl bg-white dark:bg-brand-900 shadow-md p-4 sm:p-6 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#ce1328]";
        [...f.childNodes].forEach((n) => a.appendChild(n));
        f.replaceWith(a);
      }
      const pie = document.querySelector("#ficha-ejercicios > span:last-child");
      // Ya va en el idioma elegido: que el traductor de la página no lo toque.
      if (pie) { pie.className = "mt-auto pt-3 sm:pt-4 text-xs sm:text-sm font-bold cac-accion"; pie.dataset.noTraducir = ""; pie.textContent = tx.ficha(r); }
    }
    const hoy = document.getElementById("hoy-ejercicios");
    if (hoy) {
      hoy.hidden = !r;
      if (r) {
        const a = el("a", "cac-accion underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ce1328]");
        a.href = "#ejercicios";
        a.appendChild(el("span", "", "🧩 ")).setAttribute("aria-hidden", "true");
        a.appendChild(document.createTextNode(tx.hoy(r)));
        hoy.replaceChildren(a);
      }
    }
  }

  const E = window.EjerciciosRonda.montar({
    datos: "data/centroamericano-ejercicios.json",
    clave: "cac_ejercicios_resueltos",
    idioma: V.idioma,
    categoria: V.categoria,
    boton: "cac-jugador-boton",
    principal: "cac-boton",
    afuera: pintarAfuera,
  });
  if (!E) return;
  document.addEventListener("cac-idioma", E.repintar);
  window.CentroamericanoEjercicios = E;
})();

/*! rev bfb5bbb0d2d82f9f */
