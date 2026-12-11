/* La página pública de la transmisión del Metropolitano 2026
 * (metropolitano-en-vivo.html): debajo del video, las partidas, las rondas y
 * la clasificación que administración publicó en la sala de control
 * (metropolitano-camaras.html, js/metropolitano-camaras-publico.js).
 *
 * - Qué se publicó lo dice la base: metropolitano_transmision_publico(), que
 *   puede llamar cualquiera, con la clave pública (la misma de
 *   js/supabase-client.js, escrita acá como en js/arbitros-publico.js: ese
 *   cliente obliga a cargar la librería entera para dos llamadas).
 * - Las partidas: la transmisión pública de Lichess de cada torneo, que ya
 *   lleva el retraso de Pareo para DGT (js/metropolitano-lichess.js). «Todas»
 *   es la ronda entera incrustada (Lichess trae su lista de partidas); si se
 *   eligieron mesas, una partida incrustada por mesa.
 * - Las rondas y la clasificación: chess-results no deja incrustar sus
 *   páginas, así que las lee la Edge Function metropolitano-chess-results
 *   (accion «publico»), que solo lee lo publicado, y esta página las pinta.
 *   Todo lo que viene de afuera va por textContent.
 * - Se vuelve a preguntar cada 2 minutos con la pestaña a la vista; las
 *   partidas incrustadas solo se rehacen si cambia cuáles son.
 * - La pantalla completa es la de #escenario, no la del video: el video y,
 *   al lado, las partidas. Al entrar, las partidas se mudan de su sección al
 *   escenario y al salir vuelven (con moveBefore donde existe, para que
 *   Lichess no se recargue). En el iPhone no hay pantalla completa de un
 *   elemento: ahí queda la del video solo.
 *
 * Ver «Partidas, rondas y clasificación junto con las cámaras» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const CADA = 120000;
  const BASE = "https://bgtijpimpcokxatxxbki.supabase.co";
  const CLAVE = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJndGlqcGltcGNva3hhdHh4YmtpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5ODczMjksImV4cCI6MjEwNDU2MzMyOX0.h-AcAEQNaYMVo5UVtdWqUCTYgiSLFKDgXsn3lnbAhmQ";
  const R = () => window.MetropolitanoReglas;
  const ORDEN = ["A", "B", "U14", "BLITZ"];
  let publico = {};
  let tablas = {};          // t → { clasificacion, rondas, error }
  let leido = null;
  let elegido = null;       // el torneo a la vista
  const rondaVista = {};    // t → la ronda elegida en sus botones
  let marcos = "";          // la firma de las partidas incrustadas, para no rehacerlas

  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  const hayAlgo = (o) => !!o && ((o.lichess && (o.mesas === "todas" || (Array.isArray(o.mesas) && o.mesas.length)))
    || (Array.isArray(o.rondas) && o.rondas.length) || o.clasificacion === true);
  const conAlgo = () => ORDEN.filter((t) => hayAlgo(publico[t]));
  const nombre = (t) => (R() && R().TORNEOS[t] ? R().TORNEOS[t].nombre : t);

  async function rpc(nombreFn) {
    const r = await fetch(BASE + "/rest/v1/rpc/" + nombreFn, {
      method: "POST",
      headers: { apikey: CLAVE, Authorization: "Bearer " + CLAVE, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!r.ok) throw new Error("La base respondió " + r.status);
    return r.json();
  }

  async function leerTablas() {
    const necesita = conAlgo().some((t) => (publico[t].rondas || []).length || publico[t].clasificacion === true);
    if (!necesita) { tablas = {}; return; }
    const r = await fetch(BASE + "/functions/v1/metropolitano-chess-results", {
      method: "POST",
      headers: { apikey: CLAVE, Authorization: "Bearer " + CLAVE, "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "publico" }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !j.ok) throw new Error((j && j.error) || "No se pudo leer chess-results.");
    tablas = j.torneos || {};
    leido = j.leido || null;
  }

  // ------------------------------------------------------------- las partidas

  async function pintarPartidas(t, lugar) {
    const o = publico[t];
    if (!o.lichess || !(o.mesas === "todas" || (Array.isArray(o.mesas) && o.mesas.length))) return;
    const caja = el("div", "space-y-2");
    caja.append(el("h3", "font-serif text-xl font-bold", "Partidas en vivo"));
    const nota = el("p", "text-sm text-brand-700 dark:text-brand-200");
    caja.append(nota);
    const rejilla = el("div", "grid md:grid-cols-2 gap-4");
    caja.append(rejilla);
    lugar.append(caja);
    try {
      const ronda = await window.MetroLichess.rondaActual(o.lichess);
      if (!ronda) { nota.textContent = "La transmisión de las partidas todavía no empieza."; return; }
      let lista;
      if (o.mesas === "todas") {
        const src = window.MetroLichess.incrustar(ronda.url);
        lista = src ? [{ src, titulo: ronda.nombre + " · todas las mesas", ancho: true }] : [];
      } else {
        const ps = await window.MetroLichess.partidas(ronda.id);
        lista = ps.filter((p) => o.mesas.includes(p.mesa)).map((p) => ({ src: window.MetroLichess.incrustar(p.url), titulo: "Mesa " + p.mesa + " · " + p.blancas + " – " + p.negras }));
      }
      nota.textContent = lista.length
        ? ronda.nombre + ". Las partidas van con el mismo retraso de la transmisión de los tableros."
        : ronda.nombre + ": las mesas elegidas todavía no tienen partida.";
      for (const p of lista) {
        const fig = el("figure", "space-y-1" + (p.ancho ? " md:col-span-2" : ""));
        const f = document.createElement("iframe");
        f.src = p.src;
        f.title = p.titulo;
        f.loading = "lazy";
        f.className = "w-full rounded-xl bg-brand-100 dark:bg-brand-900 border-0 " + (p.ancho ? "aspect-[16/10]" : "aspect-[4/3]");
        f.setAttribute("allowfullscreen", "");
        fig.append(f, el("figcaption", "text-sm font-semibold", p.titulo));
        rejilla.append(fig);
      }
    } catch (e) {
      nota.textContent = "No se pudieron traer las partidas de Lichess: " + (e.message || "sin conexión") + ". Se vuelve a intentar sola.";
    }
  }

  // ------------------------------------------------------------- las rondas y la clasificación

  function tabla(cabeza, filas, titulo) {
    const envoltura = el("div", "overflow-x-auto rounded-xl bg-white dark:bg-brand-900 shadow-md");
    const tb = el("table", "w-full text-sm");
    const cap = el("caption", "sr-only", titulo);
    const thead = el("thead", "bg-brand-800 text-white");
    const tr = el("tr");
    for (const [txt, clase] of cabeza) { const th = el("th", "px-3 py-2 text-left font-semibold " + (clase || ""), txt); th.scope = "col"; tr.append(th); }
    thead.append(tr);
    const tbody = el("tbody");
    filas.forEach((f, i) => {
      const fila = el("tr", i % 2 ? "bg-brand-50 dark:bg-brand-950" : "");
      for (const [txt, clase] of f) fila.append(el("td", "px-3 py-1.5 " + (clase || ""), txt));
      tbody.append(fila);
    });
    tb.append(cap, thead, tbody);
    envoltura.append(tb);
    return envoltura;
  }

  const conTitulo = (j) => (j && j.titulo ? j.titulo + " " : "") + ((j && j.nombre) || "");

  function pintarRondas(t, lugar) {
    const pub = (publico[t].rondas || []).slice().sort((a, b) => a - b);
    if (!pub.length) return;
    const datos = tablas[t] || {};
    const caja = el("div", "space-y-2");
    caja.append(el("h3", "font-serif text-xl font-bold", "Rondas"));
    const listas = (datos.rondas || []).filter((r) => pub.includes(r.ronda));
    if (!listas.length) {
      caja.append(el("p", "text-sm text-brand-700 dark:text-brand-200", datos.error ? "No se pudo leer chess-results: " + datos.error + ". Se vuelve a intentar sola." : "Las rondas publicadas todavía no tienen pareo en chess-results."));
      lugar.append(caja);
      return;
    }
    if (!listas.some((r) => r.ronda === rondaVista[t])) rondaVista[t] = listas[listas.length - 1].ronda;
    if (listas.length > 1) {
      const botones = el("div", "flex flex-wrap gap-2");
      botones.setAttribute("role", "group");
      botones.setAttribute("aria-label", "Elige la ronda de " + nombre(t));
      for (const r of listas) {
        const b = el("button", "px-3 py-1.5 rounded-full text-sm font-semibold border border-brand-800 dark:border-brand-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 aria-pressed:bg-brand-800 aria-pressed:text-white", "Ronda " + r.ronda);
        b.type = "button";
        b.setAttribute("aria-pressed", String(r.ronda === rondaVista[t]));
        b.addEventListener("click", () => { rondaVista[t] = r.ronda; pintar(); });
        botones.append(b);
      }
      caja.append(botones);
    }
    const r = listas.find((x) => x.ronda === rondaVista[t]);
    caja.append(tabla([["Mesa", "w-14"], ["Blancas"], ["Resultado", "text-center"], ["Negras"]],
      r.mesas.map((m) => [[String(m.mesa)], [conTitulo(m.blancas)], [m.resultado || "–", "text-center font-semibold whitespace-nowrap"], [m.negras ? conTitulo(m.negras) : "(bye)"]]),
      "Pareo y resultados de la ronda " + r.ronda + " de " + nombre(t)));
    lugar.append(caja);
  }

  function pintarClasificacion(t, lugar) {
    if (publico[t].clasificacion !== true) return;
    const datos = tablas[t] || {};
    const caja = el("div", "space-y-2");
    caja.append(el("h3", "font-serif text-xl font-bold", "Clasificación"));
    const c = datos.clasificacion;
    const jug = (c && c.jugadores) || [];
    if (!jug.length || jug.every((j) => !j.puntos || j.puntos === "0")) {
      caja.append(el("p", "text-sm text-brand-700 dark:text-brand-200", datos.error && !jug.length ? "No se pudo leer chess-results: " + datos.error + ". Se vuelve a intentar sola." : "La clasificación aparece después de la ronda 1."));
      lugar.append(caja);
      return;
    }
    if (c.ronda) caja.append(el("p", "text-sm text-brand-700 dark:text-brand-200", "Después de la ronda " + c.ronda + "."));
    caja.append(tabla([["Puesto", "w-16"], ["Nombre"], ["Fed."], ["Elo", "text-right"], ["Puntos", "text-right"]],
      jug.map((j) => [[String(j.puesto || "")], [conTitulo(j)], [j.fed || ""], [j.elo ? String(j.elo) : "", "text-right"], [j.puntos || "0", "text-right font-semibold"]]),
      "Clasificación de " + nombre(t)));
    lugar.append(caja);
  }

  // ------------------------------------------------------------- la pantalla completa

  const escenario = $("escenario");
  const pedirPantalla = escenario && (escenario.requestFullscreen || escenario.webkitRequestFullscreen);
  const enPantalla = () => !!escenario && (document.fullscreenElement || document.webkitFullscreenElement) === escenario;

  function mover(nodo, destino, antes) {
    try {
      if (destino.moveBefore) { destino.moveBefore(nodo, antes || null); return; }
    } catch (e) { /* abajo, a la antigua */ }
    destino.insertBefore(nodo, antes || null);
  }

  // Donde van las partidas: al lado del video en pantalla completa; si no, primero en su sección.
  function colocarPartidas(nodo) {
    if (enPantalla()) mover(nodo, $("escenario-partidas"), null);
    else mover(nodo, $("publico-panel"), $("publico-panel").firstChild);
  }

  function cambioDePantalla() {
    const dentro = enPantalla();
    escenario.classList.toggle("en-pantalla", dentro);
    const p = document.querySelector("[data-partidas]");
    if (p) colocarPartidas(p);
    if (!dentro) $("pantalla-completa").focus();
  }

  function alternarPantalla() {
    if (enPantalla()) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      return;
    }
    if (pedirPantalla) {
      const r = pedirPantalla.call(escenario);
      if (r && r.catch) r.catch(() => { /* el navegador no la dio: queda como está */ });
      return;
    }
    const v = $("video");
    if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
  }

  if (escenario) {
    if (!pedirPantalla) $("pantalla-completa").lastChild.textContent = " Pantalla completa";
    $("pantalla-completa").addEventListener("click", alternarPantalla);
    $("salir-pantalla").addEventListener("click", alternarPantalla);
    $("video").addEventListener("dblclick", alternarPantalla);
    document.addEventListener("fullscreenchange", cambioDePantalla);
    document.addEventListener("webkitfullscreenchange", cambioDePantalla);
  }

  // ------------------------------------------------------------- todo junto

  function pintar() {
    const ts = conAlgo();
    $("publico").classList.toggle("hidden", !ts.length);
    if (!ts.length) {
      marcos = "";
      const p = document.querySelector("[data-partidas]");
      if (p) p.remove();
      return;
    }
    if (!ts.includes(elegido)) elegido = ts[0];
    const barra = $("publico-torneos");
    barra.textContent = "";
    barra.classList.toggle("hidden", ts.length < 2);
    for (const t of ts) {
      const b = el("button", "px-4 py-2 rounded-lg font-semibold border border-brand-800 dark:border-brand-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 aria-pressed:bg-brand-800 aria-pressed:text-white", nombre(t));
      b.type = "button";
      b.setAttribute("aria-pressed", String(t === elegido));
      b.addEventListener("click", () => { elegido = t; pintar(); });
      barra.append(b);
    }
    const panel = $("publico-panel");
    // Las partidas incrustadas se rehacen solo si cambió cuáles son (o el torneo).
    // Pueden estar en su sección o al lado del video, en la pantalla completa.
    const firma = elegido + "|" + JSON.stringify([publico[elegido].lichess, publico[elegido].mesas]);
    let partidas = document.querySelector("[data-partidas]");
    const nuevas = !partidas || marcos !== firma;
    const resto = el("div", "space-y-6");
    resto.dataset.tablas = "";
    pintarRondas(elegido, resto);
    pintarClasificacion(elegido, resto);
    const viejo = panel.querySelector("[data-tablas]");
    if (viejo) viejo.remove();
    if (nuevas) {
      if (partidas) partidas.remove();
      partidas = el("div");
      partidas.dataset.partidas = "";
      colocarPartidas(partidas);
      marcos = firma;
      pintarPartidas(elegido, partidas);
    }
    panel.append(resto);
    $("publico-leido").textContent = leido && resto.childNodes.length ? ("Rondas y clasificación de chess-results, leídas el " + window.HoraCR.fechaHora(leido) + ".").replace(/\.\.$/, ".") : "";
  }

  async function actualizar() {
    try {
      publico = (await rpc("metropolitano_transmision_publico")) || {};
    } catch (e) {
      return;   // sin conexión: queda lo de antes
    }
    try { await leerTablas(); } catch (e) { for (const t of conAlgo()) tablas[t] = Object.assign({}, tablas[t], { error: e.message }); }
    pintar();
  }

  if (!window.MetroLichess) return;
  actualizar();
  setInterval(() => { if (document.visibilityState === "visible") actualizar(); }, CADA);
})();

/*! rev bfb5bbb0d2d82f9f */
