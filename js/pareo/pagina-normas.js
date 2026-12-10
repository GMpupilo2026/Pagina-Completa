/* ===== Pareo Integral — la página (pareo.html): las normas de título =====
 *
 * Al final de la ficha Clasificación: quién hizo norma de GM, IM, WGM o WIM,
 * artículo por artículo, qué le falta en la última ronda a quien todavía
 * puede, los datos que piden el IT1 (certificado de norma) y el IT3 (informe
 * del torneo) para imprimir, y las normas de árbitro y la categoría del
 * torneo. La lógica está en js/pareo/normas.js.
 *
 * El juicio de la norma es js/normas-titulo.js, código con licencia
 * (CODIGO_CON_LICENCIA en worker.js): se pide recién con «Revisar las
 * normas», después de cargar la sesión (supabase-client.js escribe la
 * cookie que mira el worker). Sin la licencia, el worker manda un aviso que
 * anota el archivo en window.__codigoNegado y acá se dice qué falta. Ver
 * «Las normas de título dentro de Pareo» en docs/decisiones/juegos-y-torneos.md.
 *
 * Es una parte de la página de Pareo Integral partida por zonas (ver
 * «Pareo Integral: la página partida por zonas»).
 */
(function () {
  "use strict";

  const Pagina = window.PareoPagina;
  const { T, E, C, $, el, tx, estado, guardar, t, puntosTexto } = Pagina;
  const N = window.PareoNormas;
  const RUTA_NT = "js/normas-titulo.js";
  const OK = "ok", SIN_LICENCIA = "licencia";

  // Pide el cálculo con licencia una sola vez. "ok" | "licencia" | "error".
  let carga = null;
  function cargarCalculo() {
    if (window.NormasTitulo) return Promise.resolve("ok");
    if (carga) return carga;
    carga = (async () => {
      try {
        await window.PareoVer.cargarSupabase();
        if (window.SesionCursos && window.SesionCursos.renovar) await window.SesionCursos.renovar();
      } catch (e) { /* sin sesión: el worker dirá que falta */ }
      const r = await new Promise((listo) => {
        const s = document.createElement("script");
        s.src = RUTA_NT;
        s.addEventListener("load", () => listo(window.NormasTitulo ? OK : SIN_LICENCIA));
        s.addEventListener("error", () => listo("error"));
        document.head.appendChild(s);
      });
      if (r !== "ok") { carga = null; window.__codigoNegado = []; }
      return r;
    })();
    return carga;
  }

  // Lo que cambia el juicio: los resultados, los jugadores y la exención.
  const firma = (v) => JSON.stringify([v.rondas.map((R) => R.mesas.map((m) => [m.b, m.n, m.r])), v.jugadores.map((j) => [j.id, j.fed, j.titulo, j.eloFide, j.elo, j.sexo]), !!v.normasExento]);
  const listaTitulos = (xs) => (xs.length ? xs.join(", ") : tx("normasNinguna"));

  function pintarNormas() {
    const v = t();
    const caja = $("pi-normas");
    if (!caja) return;
    caja.replaceChildren();
    if (E.esDeEquipos(v) || !v.jugadores.length) return;
    const sec = el("section", { class: "mt-6", "aria-labelledby": "pi-normas-titulo" },
      el("h3", { id: "pi-normas-titulo", class: "font-serif text-lg font-bold mb-1", texto: tx("normasTitulo") }));
    caja.append(sec);
    if (!N.sirveParaNormas(v)) { sec.append(el("p", { class: C.nota, texto: tx("normasNoSirve") })); pintarArbitro(caja, v); return; }
    sec.append(el("p", { class: C.nota + " mb-2", texto: tx("normasAyuda") }));

    const exento = el("input", { id: "pi-normas-exento", type: "checkbox", class: "mr-2", checked: !!v.normasExento });
    exento.addEventListener("change", () => { v.normasExento = exento.checked; guardar(); estado.normas = null; pintarNormas(); $("pi-normas-exento").focus(); });
    const revisar = el("button", { type: "button", id: "pi-normas-revisar", class: C.boton }, tx("normasRevisar"));
    const IT3 = el("button", { type: "button", id: "pi-normas-it3", class: C.botonSec, onclick: () => imprimirIT3(v) }, tx("normasIT3"));
    const resultado = el("div", { id: "pi-normas-resultado", class: "mt-3", role: "status", "aria-live": "polite" });
    sec.append(el("label", { for: "pi-normas-exento", class: "flex items-center text-sm mb-2" }, exento, tx("normasExento")),
      el("div", { class: "flex flex-wrap gap-3" }, revisar, IT3), resultado);
    revisar.addEventListener("click", async () => {
      revisar.disabled = true;
      resultado.replaceChildren(el("p", { class: C.nota, texto: tx("normasCargando") }));
      const r = await cargarCalculo();
      revisar.disabled = false;
      if (r !== "ok") { pintarSinCalculo(resultado, r); return; }
      estado.normas = { firma: firma(v), filas: N.evaluarTorneo(v, window.NormasTitulo) };
      pintarResultado(resultado, v);
    });
    if (estado.normas && estado.normas.firma === firma(v) && window.NormasTitulo) pintarResultado(resultado, v);
    pintarArbitro(caja, v);
  }

  function pintarSinCalculo(caja, r) {
    if (r === "licencia") {
      caja.replaceChildren(el("p", { class: "text-sm font-semibold", "data-normas": "licencia", texto: tx("normasSinLicencia") + " " },
        el("a", { href: "normas-titulo.html", class: "underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", texto: tx("normasVerHerramienta") })));
    } else caja.replaceChildren(el("p", { class: "text-sm font-semibold", "data-normas": "error", texto: tx("normasError") }));
  }

  function pintarResultado(caja, v) {
    const NT = window.NormasTitulo;
    const filas = estado.normas.filas;
    caja.replaceChildren();
    if (!filas.length) { caja.append(el("p", { class: C.nota, "data-normas": "nadie", texto: tx("normasNadie") })); return; }
    const ul = el("ul", { id: "pi-normas-lista", class: "space-y-3" });
    for (const f of filas) {
      const li = el("li", { class: "rounded-xl border border-brand-200 dark:border-brand-700 p-3", "data-id": f.id }, el("p", { class: "font-semibold", texto: f.nombre }));
      if (f.conNorma.length) {
        for (const x of f.titulos.filter((y) => y.norma)) {
          li.append(el("p", { class: "text-sm", "data-norma": x.titulo },
            el("span", { "aria-hidden": "true" }, "✅ "),
            tx("normasLogro", { t: x.titulo }) + (x.mejor.valeComo > x.mejor.n ? " (" + tx("normasValeComo", { n: x.mejor.valeComo }) + ")" : "") + " · Ra " + x.mejor.ra + " · Rp " + x.mejor.rp + " ",
            el("button", { type: "button", class: C.mini, "data-it1": x.titulo, onclick: () => imprimirIT1(v, f.id, x.titulo) }, tx("normasIT1", { t: x.titulo }))));
        }
      } else {
        // La más cerca: la de menor diferencia entre el rendimiento y lo que pide.
        const cerca = f.titulos.filter((x) => x.mejor).sort((a, b) => (NT.NORMAS[a.titulo].rp - a.mejor.rp) - (NT.NORMAS[b.titulo].rp - b.mejor.rp))[0];
        if (cerca) {
          li.append(el("p", { class: "text-sm", "data-cerca": cerca.titulo, texto: tx("normasCerca", { t: cerca.titulo, rp: cerca.mejor.rp, min: NT.NORMAS[cerca.titulo].rp })
            + (cerca.mejor.faltan ? " " + tx("normasFaltaron", { p: puntosTexto(cerca.mejor.faltan) }) : "") }));
        }
      }
      const esc = N.escenarios(v, NT, f.id);
      if (esc) li.append(el("p", { class: "text-sm font-semibold", "data-escenarios": "", texto: tx("normasUltima", { g: listaTitulos(esc[0].normas), d: listaTitulos(esc[1].normas), p: listaTitulos(esc[2].normas) }) }));
      // El detalle de la norma lograda o de la más cerca, artículo por artículo.
      const ver = f.titulos.find((x) => x.norma) || f.titulos.filter((x) => x.mejor).sort((a, b) => (NT.NORMAS[a.titulo].rp - a.mejor.rp) - (NT.NORMAS[b.titulo].rp - b.mejor.rp))[0];
      if (ver && ver.mejor) {
        const d = el("details", { class: "mt-1 text-sm" }, el("summary", { class: "cursor-pointer font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", texto: tx("normasDetalle", { t: ver.titulo }) }));
        d.append(el("ul", { class: "mt-1 space-y-1" }, ver.mejor.chequeos.map((c) => el("li", { "data-art": c.art, "data-ok": String(!!c.ok) },
          el("span", { "aria-hidden": "true" }, c.ok ? "✅ " : "❌ "),
          el("strong", { texto: c.art + " (" + tx(c.ok ? "normasCumple" : "normasNoCumple") + "): " }), c.texto))));
        if (ver.mejor.ignoradas && ver.mejor.ignoradas.length) d.append(el("p", { class: "mt-1", texto: tx("normasIgnoradas", { r: ver.mejor.ignoradas.map((x) => tx("itRonda") + " " + x.ronda + ", " + x.por).join("; ") }) }));
        li.append(d);
      }
      ul.append(li);
    }
    caja.append(ul);
    if (filas[0].revisar) caja.append(el("div", { class: "mt-3 text-sm" }, el("p", { class: "font-semibold", texto: tx("normasRevisarTu") }),
      el("ul", { class: "list-disc pl-5" }, filas[0].revisar.map((x) => el("li", { texto: x })))));
  }

  // Las normas de árbitro y la categoría del torneo (js/normas-torneo.js,
  // abierto): con el ritmo, que no se lee del texto libre del torneo.
  function pintarArbitro(caja, v) {
    if (!window.NormasTorneo) return;
    const sec = el("section", { class: "mt-6", "aria-labelledby": "pi-normas-arbitro-titulo" },
      el("h3", { id: "pi-normas-arbitro-titulo", class: "font-serif text-lg font-bold mb-1", texto: tx("normasArbitroTitulo") }));
    const numero = (id, valor, min, max, campo) => {
      const i = el("input", { id, type: "number", min: String(min), max: String(max), step: "1", inputmode: "numeric", class: C.campoChico + " w-24", value: String(valor) });
      i.addEventListener("change", () => { const n = Math.round(Number(i.value)); if (n >= min && n <= max) { v[campo] = n; guardar(); } pintarNormas(); const x = $(id); if (x) x.focus(); });
      return el("label", { for: id, class: "flex flex-col text-sm" }, el("span", { class: "font-semibold", texto: tx(campo === "normasMinutos" ? "normasMinutos" : "normasPorDia") }), i);
    };
    const estandar = el("input", { id: "pi-normas-estandar", type: "checkbox", class: "mr-2", checked: v.normasEstandar !== false });
    estandar.addEventListener("change", () => { v.normasEstandar = estandar.checked; guardar(); pintarNormas(); $("pi-normas-estandar").focus(); });
    sec.append(el("div", { class: "flex flex-wrap items-end gap-3 mb-2" },
      numero("pi-normas-minutos", Number(v.normasMinutos) || 120, 1, 600, "normasMinutos"),
      numero("pi-normas-pordia", Number(v.normasPorDia) || 1, 1, 9, "normasPorDia"),
      el("label", { for: "pi-normas-estandar", class: "flex items-center text-sm" }, estandar, tx("normasEstandar"))));
    const r = N.normasDeArbitro(v, window.NormasTorneo);
    const linea = (clave, x, dato) => el("li", { "data-arbitro": dato },
      el("strong", { texto: tx(clave) + ": " }),
      tx(x.estado === "si" ? "normasSi" : x.estado === "una" ? "normasUna" : "normasNo")
        + (x.via ? " — " + x.via : "") + (x.faltan && x.faltan.length ? " — " + x.faltan.join("; ") : ""));
    sec.append(el("ul", { id: "pi-normas-arbitro", class: "text-sm space-y-1" },
      linea("normasAF", r.af, "af"), linea("normasAI", r.ai, "ai"), linea("normasCatC", r.catC, "catC")),
      el("p", { class: "text-sm mt-1", texto: tx("normasCertificados", { n: r.certificados }) }));
    if (r.elo && r.elo.aviso) sec.append(el("p", { class: "text-sm mt-1", texto: r.elo.aviso }));
    if (Pagina.idioma === "en") sec.append(el("p", { class: C.nota + " mt-1", texto: tx("normasArbitroNota") }));
    caja.append(sec);
  }

  // ---------- Las hojas para imprimir (con la marca de agua de la página) ----------
  const fila = (k, valor) => el("tr", {}, el("th", { scope: "row", class: "text-left pr-4", texto: tx(k) }), el("td", { texto: valor == null ? "" : String(valor) }));
  function hojaCon(titulo, ...nodos) {
    const hoja = el("div", { class: "pi-plantilla-hoja" }, el("h1", { class: "pi-plantilla-titulo", texto: titulo }), ...nodos,
      el("p", { class: "text-sm mt-4", texto: tx("normasFormularioNota") }));
    Pagina.empezarHoja($("pi-plantilla"), hoja);
    Pagina.imprimirCon("pi-imprimiendo-plantilla");
  }
  const fechas = (d) => [d.fechaInicio, d.fechaFin].filter(Boolean).join(" – ");

  function imprimirIT3(v) {
    const d = N.datosIT3(v);
    hojaCon(tx("normasIT3Titulo"), el("table", { class: "pi-tabla", "data-hoja": "it3" }, el("tbody", {},
      fila("itTorneo", d.nombre), fila("itCiudad", d.ciudad), fila("itFed", d.federacion), fila("itFechas", fechas(d)),
      fila("itSistema", d.sistema), fila("itRondas", d.rondas), fila("itRitmo", d.ritmo),
      fila("itArbitro", d.arbitro), fila("itAdjunto", d.arbitroAdjunto),
      fila("itJugadores", d.jugadores), fila("itConElo", d.conElo), fila("itPromedioElo", d.promedioElo || ""),
      fila("itFederaciones", d.federaciones.map(([f, n]) => f + " " + n).join(", ")),
      fila("itTitulos", d.titulos.map(([x, n]) => x + " " + n).join(", ")))));
  }

  function imprimirIT1(v, id, titulo) {
    const d = N.datosIT1(v, window.NormasTitulo, id, titulo);
    if (!d) return;
    const res = (p) => (p.jugada ? puntosTexto(p.puntos) : tx("itNoJugada"));
    hojaCon(tx("normasIT1Titulo", { t: titulo }),
      el("p", { class: "font-semibold", texto: v.nombre || "" }),
      el("table", { class: "pi-tabla mb-3", "data-hoja": "it1-jugador" }, el("tbody", {},
        fila("itJugador", d.jugador.nombre), fila("itIdFide", d.jugador.fideId), fila("itFed", d.jugador.fed),
        fila("itTitulo", d.jugador.titulo), fila("itNacimiento", d.jugador.nacimiento), fila("itElo", d.jugador.elo || ""))),
      el("table", { class: "pi-tabla", "data-hoja": "it1" },
        el("thead", {}, el("tr", {}, ["itRonda", "itRival", "itTitulo", "itFed", "itElo", "itResultado", "itCuenta"].map((k) => el("th", { scope: "col", texto: tx(k) })))),
        el("tbody", {}, d.rondas.map((p) => el("tr", {},
          el("td", { class: "num", texto: p.ronda }), el("td", { texto: p.rival ? p.rival.nombre : "—" }),
          el("td", { texto: p.rival ? p.rival.titulo : "" }), el("td", { texto: p.rival ? p.rival.fed : "" }),
          el("td", { class: "num", texto: p.rival && p.rival.elo ? p.rival.elo : "" }), el("td", { class: "num", texto: res(p) }),
          el("td", { texto: tx(p.cuenta ? "normasSi" : "normasNo") }))))),
      el("table", { class: "pi-tabla mt-3", "data-hoja": "it1-totales" }, el("tbody", {},
        fila("itPartidas", d.valeComo && d.valeComo !== d.partidas ? d.partidas + " (" + tx("normasValeComo", { n: d.valeComo }) + ")" : d.partidas),
        fila("itPuntos", puntosTexto(d.puntos)), fila("itRa", d.ra), fila("itRp", d.rp))));
  }

  Object.assign(Pagina, { pintarNormas });
})();

/*! rev bfb5bbb0d2d82f9f */
