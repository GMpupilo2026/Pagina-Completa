/* La barra para pasar de una página del Metropolitano 2026 a otra: inscritos,
 * acreditación, tesorería, guarda de dispositivos, celulares de la
 * organización, la sala de control de las cámaras, acceso vehicular, albergue,
 * inscritos para el pareo, la organización y los materiales, por grupos, y al final los
 * enlaces a las páginas públicas del torneo.
 *
 * Pedido del dueño (6/12/2026): «que desde cualquiera de esas se pueda pasar a
 * otra». Antes cada página enlazaba a unas pocas, a mano, y no siempre de
 * vuelta. Esta es la única copia de la lista: cada página solo carga el
 * script, y la barra se pone al principio de <main>, debajo de las migas, la
 * página de hoy marcada (aria-current) y sin enlace.
 *
 * Se ve aunque la página diga que no tienes permiso: así quien es del equipo
 * y no administra puede ir a la que sí le toca. Qué puede ver cada uno lo
 * sigue decidiendo la base, no la barra.
 *
 * Ver «Pasar de una página del Metropolitano a otra» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  /* Por grupos, en el orden en que se usan: lo de las inscripciones, lo del
     día del torneo, lo de la organización y, al final, las páginas públicas
     (las que se comparten; esas no llevan la barra, solo se enlazan). Pedido
     del dueño (9/12/2026): «que yo pueda ver todos los enlaces, de forma
     ordenada, desde acá». */
  const GRUPOS = [
    ["Inscripciones", [
      ["metropolitano-inscritos.html", "📋", "Inscritos"],
      ["metropolitano-pareo.html", "♟️", "Inscritos para el pareo"],
      ["metropolitano-tesoreria.html", "💰", "Tesorería"],
      ["metropolitano-control.html", "🛡️", "Control de Fair Play"],
    ]],
    ["El día del torneo", [
      ["metropolitano-acreditacion.html", "🎫", "Acreditación"],
      ["metropolitano-guarda.html", "🛍️", "Guarda de dispositivos"],
      ["metropolitano-porton.html", "🚧", "Portón: revisar placa"],
      ["metropolitano-parqueo.html", "🚗", "Acceso vehicular"],
      ["metropolitano-albergue.html", "🛏️", "Albergue"],
      ["metropolitano-organizacion.html#internet", "📶", "Internet del Estadio"],
    ]],
    ["Organización", [
      ["metropolitano-organizacion.html", "✅", "Organización"],
      ["metropolitano-dispositivos.html", "📱", "Celulares"],
      ["metropolitano-camaras.html", "🎛️", "Sala de control de las cámaras"],
      ["metropolitano-grabacion.html", "🎞️", "Revisar la grabación"],
      ["metropolitano-materiales.html", "📦", "Materiales"],
      ["metropolitano-publicar.html", "📰", "Publicar pareos y partidas"],
    ]],
    ["Páginas públicas", [
      ["metropolitano-2026.html", "🏆", "Página del torneo"],
      ["inscripcion-metropolitano.html", "📝", "Formulario de inscripción"],
      ["metropolitano-pareos.html", "♟️", "Pareos y partidas"],
      ["metropolitano-en-vivo.html", "📺", "Transmisión en vivo"],
      ["metropolitano-avance.html", "📈", "Avance de la organización"],
      ["metropolitano-alimentacion.html", "🍽️", "Alimentación"],
      ["metropolitano-conferencias.html", "🎤", "Conferencias"],
    ]],
  ];

  function poner() {
    const main = document.getElementById("main-content");
    if (!main || document.getElementById("metro-paginas")) return;
    const aqui = (location.pathname.split("/").pop() || "").replace(/\.html$/, "");
    const nav = document.createElement("nav");
    nav.id = "metro-paginas";
    nav.setAttribute("aria-label", "Páginas del Metropolitano 2026");
    nav.className = "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4";
    GRUPOS.forEach(([titulo, paginas], i) => {
      const grupo = document.createElement("section");
      const h = document.createElement("p");
      h.id = "metro-paginas-g" + i;
      h.className = "text-xs font-bold uppercase tracking-wide mb-1";
      h.textContent = titulo;
      grupo.setAttribute("aria-labelledby", h.id);
      const ul = document.createElement("ul");
      ul.className = "flex flex-wrap gap-2";
      paginas.forEach(([href, emoji, nombre]) => {
        const li = document.createElement("li");
        const actual = href.replace(/\.html$/, "") === aqui;
        const a = document.createElement(actual ? "span" : "a");
        a.className = "metro-boton inline-flex items-center gap-1";
        if (actual) a.setAttribute("aria-current", "page");
        else a.href = href;
        const ico = document.createElement("span");
        ico.setAttribute("aria-hidden", "true");
        ico.textContent = emoji;
        a.append(ico, nombre);
        li.append(a);
        ul.append(li);
      });
      grupo.append(h, ul);
      nav.append(grupo);
    });
    main.prepend(nav);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", poner);
  else poner();
})();

/*! rev bfb5bbb0d2d82f9f */
