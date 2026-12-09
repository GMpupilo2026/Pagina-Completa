/* La barra para pasar de una página del Metropolitano 2026 a otra: inscritos,
 * acreditación, tesorería, guarda de dispositivos, celulares de la
 * organización, la sala de control de las cámaras, acceso vehicular, albergue,
 * inscritos para el pareo, la organización y los materiales.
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
  const PAGINAS = [
    ["metropolitano-inscritos.html", "📋", "Inscritos"],
    ["metropolitano-acreditacion.html", "🎫", "Acreditación"],
    ["metropolitano-tesoreria.html", "💰", "Tesorería"],
    ["metropolitano-guarda.html", "🛍️", "Guarda de dispositivos"],
    ["metropolitano-dispositivos.html", "📱", "Celulares"],
    ["metropolitano-camaras.html", "🎛️", "Cámaras"],
    ["metropolitano-parqueo.html", "🚗", "Acceso vehicular"],
    ["metropolitano-albergue.html", "🛏️", "Albergue"],
    ["metropolitano-pareo.html", "♟️", "Inscritos para el pareo"],
    ["metropolitano-organizacion.html", "✅", "Organización"],
    ["metropolitano-materiales.html", "📦", "Materiales"],
  ];

  function poner() {
    const main = document.getElementById("main-content");
    if (!main || document.getElementById("metro-paginas")) return;
    const aqui = (location.pathname.split("/").pop() || "").replace(/\.html$/, "");
    const nav = document.createElement("nav");
    nav.id = "metro-paginas";
    nav.setAttribute("aria-label", "Páginas del Metropolitano 2026");
    nav.className = "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4";
    const ul = document.createElement("ul");
    ul.className = "flex flex-wrap gap-2";
    PAGINAS.forEach(([href, emoji, nombre]) => {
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
    nav.append(ul);
    main.prepend(nav);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", poner);
  else poner();
})();

/*! rev bfb5bbb0d2d82f9f */
