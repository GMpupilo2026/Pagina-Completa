/* Lo que el visor de partidas (js/centroamericano-partidas.js, una sola copia
 * para las dos páginas) necesita saber de la página del Metropolitano 2026:
 * qué transmite, cómo se llama cada torneo y en qué idioma está. Se carga
 * ANTES que ese módulo. Las transmisiones se las da js/metropolitano-2026.js,
 * que las lee de «Torneos», con PaginaPartidas.poner(lista, idioma).
 *
 * Los datos salen de Lichess, pero quien mira no sale de la página ni ve la de
 * Lichess: lo pidió el dueño el 26/12/2026. Ver «Las partidas del
 * Metropolitano, en su propio visor» en docs/decisiones/juegos-y-torneos.md.
 */
window.PaginaPartidas = (function () {
  "use strict";
  const TORNEOS = window.MetropolitanoReglas.TORNEOS;
  const ORDEN = Object.keys(TORNEOS);
  const LOCALES = { es: "es-CR", en: "en-US", fr: "fr-FR" };
  // El código de la FIDE → el del país (ISO), para decir su nombre en el idioma de la página.
  const ISO = { ARG: "AR", BOL: "BO", BRA: "BR", CAN: "CA", CHI: "CL", COL: "CO", CRC: "CR", CUB: "CU", DOM: "DO", ECU: "EC", ESA: "SV", ESP: "ES", FRA: "FR",
    GUA: "GT", HON: "HN", ITA: "IT", JAM: "JM", MEX: "MX", NCA: "NI", PAN: "PA", PAR: "PY", PER: "PE", PUR: "PR", URU: "UY", USA: "US", VEN: "VE" };
  // De dónde salió la evaluación: la trae la transmisión, no este aparato.
  const TEXTOS = {
    es: { evalLichess: "Evaluación de la computadora" },
    en: { evalLichess: "Computer evaluation" },
    fr: { evalLichess: "Évaluation de l'ordinateur" },
  };
  let lista = [], idioma = "es";

  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  function poner(nuevas, enIdioma) {
    const cambio = JSON.stringify(nuevas) !== JSON.stringify(lista), otro = enIdioma !== idioma;
    lista = nuevas;
    idioma = enIdioma;
    if (cambio && window.CentroamericanoPartidas) window.CentroamericanoPartidas.cargarEvento(true).catch(() => { /* al abrir se vuelve a pedir */ });
    if (otro) document.dispatchEvent(new Event("cac-idioma"));
  }

  return {
    poner, el, ZONA: "America/Costa_Rica", categoriasEnBotones: true, tablerosPrimero: true,
    idioma: () => idioma,
    transmisiones: () => lista,
    categoriaDeTorneo: (t, e) => {
      const suya = lista.find((x) => x.categoria && x.url.split("/").pop() === t.id);
      return suya ? suya.categoria : e.categoria || "";
    },
    categoria: (c) => (TORNEOS[c] ? TORNEOS[c].nombre : ""),
    ordenGrupo: (c) => { const i = ORDEN.indexOf(c); return i < 0 ? ORDEN.length : i; },
    pais: (f) => {
      if (!ISO[f]) return f;
      try { return new Intl.DisplayNames([idioma], { type: "region" }).of(ISO[f]) || f; } catch (e) { return f; }
    },
    plano: (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim(),
    textos: () => ({ locale: LOCALES[idioma], modalidades: {} }),
    textosPartidas: () => TEXTOS[idioma] || TEXTOS.es,
    datos: () => null, jugadores: () => [], repintar: () => {},
    anunciar: (texto) => { const p = document.getElementById("partidas-aviso"); if (p) p.textContent = texto; },
  };
})();

/*! rev bfb5bbb0d2d82f9f */
