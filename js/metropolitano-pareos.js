/* «Pareos y partidas» del Metropolitano 2026 (metropolitano-pareos.html): la
 * página pública con el diseño de las bases. Muestra SOLO lo que administración
 * eligió en metropolitano-publicar.html.
 *
 * - Las partidas y qué hay publicado: metropolitano_pareos_publico(), que puede
 *   llamar cualquiera con la clave pública (la misma de js/supabase-client.js,
 *   escrita acá como en js/metropolitano-en-vivo-publico.js).
 * - Los pareos y la clasificación, de chess-results, por la Edge Function
 *   metropolitano-chess-results (accion «pareos»): lo apagado no sale de ahí.
 * - Se vuelve a leer cada minuto con la pestaña a la vista, y solo se repinta si
 *   algo cambió, para no quitarle a nadie el foco ni el lugar.
 * - La dirección guarda lo que se ve (#t=A&v=pareos&r=3, y &p=<id> con una
 *   partida abierta): ese enlace se puede compartir.
 *
 * Ver «Pareos y partidas del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const M = window.MetroPareos, R = window.MetropolitanoReglas, el = M.el;
  const CADA = 60000;
  const BASE = "https://bgtijpimpcokxatxxbki.supabase.co";
  const CLAVE = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJndGlqcGltcGNva3hhdHh4YmtpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5ODczMjksImV4cCI6MjEwNDU2MzMyOX0.h-AcAEQNaYMVo5UVtdWqUCTYgiSLFKDgXsn3lnbAhmQ";
  const VISTAS = [["pareos", "Pareos"], ["clasificacion", "Clasificación"], ["partidas", "Partidas"]];

  let publico = { pareos: {}, partidas: [] };
  let tablas = {};
  let leido = null, error = "", huella = "", cargado = false;
  const ver = { t: "", v: "", r: 0, p: "" };
  let busqueda = "";

  function leerRuta() {
    const q = new URLSearchParams(location.hash.slice(1));
    ver.t = M.ORDEN.includes(q.get("t")) ? q.get("t") : ver.t;
    ver.v = VISTAS.some(([k]) => k === q.get("v")) ? q.get("v") : ver.v;
    ver.r = Number(q.get("r")) || 0;
    ver.p = q.get("p") || "";
  }
  function escribirRuta() {
    const q = new URLSearchParams();
    q.set("t", ver.t);
    q.set("v", ver.v);
    if (ver.r) q.set("r", ver.r);
    if (ver.p) q.set("p", ver.p);
    history.replaceState(null, "", "#" + q);
  }

  async function pedir(ruta, cuerpo) {
    const r = await fetch(BASE + ruta, {
      method: "POST",
      headers: { apikey: CLAVE, Authorization: "Bearer " + CLAVE, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) throw new Error((j && j.error) || "respuesta " + r.status);
    return j;
  }

  const hayRondas = (t) => { const o = publico.pareos[t]; return !!o && (o.rondas === "todas" || (Array.isArray(o.rondas) && o.rondas.length > 0)); };
  const partidasDe = (t) => publico.partidas.filter((p) => p.torneo === t);
  const vistasDe = (t) => VISTAS.filter(([k]) => (k === "pareos" ? hayRondas(t)
    : k === "clasificacion" ? !!publico.pareos[t] && publico.pareos[t].clasificacion === true : partidasDe(t).length > 0));
  const conAlgo = () => M.ORDEN.filter((t) => vistasDe(t).length);
  const clave = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  function cuando(t, n) {
    const r = t === "BLITZ" ? R.rondas(t)[0] : R.rondas(t).find((x) => x.numero === n);
    if (!r) return "";
    const s = new Date(r.inicio).toLocaleString("es-CR", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "America/Costa_Rica" });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function boton(id, texto, puesto, alTocar, clase) {
    const b = el("button", "mp-boton" + (clase ? " " + clase : ""), texto);
    b.type = "button";
    b.id = id;
    b.setAttribute("aria-pressed", String(puesto));
    b.addEventListener("click", alTocar);
    return b;
  }

  function cabeza(titulo, dato) {
    const c = el("div", "mp-cabeza");
    c.append(el("h2", "", titulo));
    if (dato) c.append(el("p", "", dato));
    return c;
  }

  function abrir(p) {
    ver.p = p.id;
    escribirRuta();
    M.abrirPartida(p, () => { ver.p = ""; escribirRuta(); });
  }

  // Los botones de ronda, de los pareos y de las partidas. Deja puesta la
  // última si la que estaba no tiene nada aquí.
  function elegirRonda(numeros) {
    if (!numeros.includes(ver.r)) ver.r = numeros[numeros.length - 1];
    const caja = $("mp-rondas");
    caja.hidden = numeros.length < 2;
    numeros.forEach((n) => {
      const b = boton("mp-r-" + n, String(n), n === ver.r, () => { ver.r = n; pintar(); }, "mp-ronda");
      b.setAttribute("aria-label", "Ronda " + n);
      caja.append(b);
    });
  }

  // El buscador filtra lo que ya está pintado: cada fila lleva sus nombres. Las
  // partidas llevan además su ronda: sin buscar se ve la elegida, y buscando,
  // las de todas (con 55 por ronda, juntas eran 95 000 px en el celular).
  function filtrar() {
    const q = clave(busqueda).trim();
    const filas = [...$("mp-panel").querySelectorAll("[data-nombres]")];
    let n = 0;
    filas.forEach((f) => { f.hidden = q ? !f.dataset.nombres.includes(q) : !!f.dataset.ronda && Number(f.dataset.ronda) !== ver.r; if (!f.hidden) n++; });
    $("mp-buscar-estado").textContent = q && filas.length ? (n ? (n === 1 ? "1 resultado" : n + " resultados") : "Nadie con ese nombre aquí.") : "";
    ajustar();
  }

  /* En pantalla completa, el pareo entero cabe sin bajar: se prueba con 1 a 5
     columnas y se queda la que deja la letra más grande, midiendo la página de
     verdad (que no haya que bajar y que cada nombre quepa en un renglón). Si así la letra
     queda muy chica, se quita el renglón de la federación y el Elo: lo que se
     busca en la pared es el nombre. Si ni así cabe (un celular acostado), queda
     la lista de siempre, que se baja. */
  const LETRA_MAX = 34, LETRA_MIN = 9, LETRA_COMODA = 15;
  function ajustar() {
    if (relojPuesto()) return;   // la lista está escondida: no hay nada que medir
    const lista = $("mp-panel").querySelector(".mp-mesas");
    if (!lista) return;
    const raiz = document.documentElement;
    const soltar = () => { delete lista.dataset.cabe; delete lista.dataset.sinDatos; lista.removeAttribute("style"); };
    soltar();
    const n = [...lista.children].filter((f) => !f.hidden).length;
    if (!n || !raiz.classList.contains("mp-completa") || !window.matchMedia("(min-width: 768px)").matches) return;
    lista.dataset.cabe = "";
    const nombres = [...lista.querySelectorAll(".mp-nombre")];
    const poner = (columnas, letra) => {
      lista.style.setProperty("--mp-filas", Math.ceil(n / columnas));
      lista.style.fontSize = letra + "px";
    };
    const cabe = (columnas, letra) => {
      poner(columnas, letra);
      return raiz.scrollHeight <= raiz.clientHeight && nombres.every((x) => x.scrollWidth <= x.clientWidth);
    };
    const mejor = () => {
      let m = { letra: 0, columnas: 1 };
      for (let c = 1; c <= Math.min(5, n); c++) {
        // Solo interesa si mejora lo que ya hay; de ahí para arriba, por mitades.
        let bien = Math.max(LETRA_MIN, m.letra + 0.5), mal = LETRA_MAX + 0.5;
        if (bien > LETRA_MAX || !cabe(c, bien)) continue;
        while (mal - bien > 0.5) { const x = (bien + mal) / 2; if (cabe(c, x)) bien = x; else mal = x; }
        m = { letra: bien, columnas: c };
      }
      return m;
    };
    let m = mejor();
    if (m.letra < LETRA_COMODA) {
      lista.dataset.sinDatos = "";
      const sin = mejor();
      if (sin.letra > m.letra) m = sin; else delete lista.dataset.sinDatos;
    }
    if (!m.letra) { soltar(); return; }
    poner(m.columnas, m.letra);
    // Lo que sobra abajo se reparte entre las filas, sin separarlas de más.
    const sobra = raiz.clientHeight - document.getElementById("main-content").getBoundingClientRect().bottom - window.scrollY - 1;
    if (sobra > 0) lista.style.height = Math.min(lista.offsetHeight + sobra, Math.ceil(n / m.columnas) * m.letra * 2.4) + "px";
    if (raiz.scrollHeight > raiz.clientHeight) lista.style.height = "";
  }

  function pintarPareos(t, hoja) {
    const datos = tablas[t] || {};
    const rondas = datos.rondas || [];
    if (!rondas.length) {
      hoja.append(cabeza("Pareos"), el("p", "mp-vacio", !cargado ? "Leyendo los pareos…"
        : error || datos.error ? "No se pudieron leer los pareos en este momento. Se vuelve a intentar solo."
          : "El pareo todavía no sale. Aparece aquí en cuanto se publique."));
      return;
    }
    elegirRonda(rondas.map((x) => x.ronda));
    const r = rondas.find((x) => x.ronda === ver.r);
    hoja.append(cabeza(R.TORNEOS[t].nombre + " · Ronda " + r.ronda, cuando(t, r.ronda)));
    const lista = el("ul", "mp-mesas");
    r.mesas.forEach((m) => {
      const li = el("li", "mp-mesa");
      li.dataset.nombres = clave(m.blancas.nombre + " " + (m.negras ? m.negras.nombre : ""));
      const num = el("span", "mp-num");
      num.append(el("span", "sr-only", "Mesa "), String(m.mesa));
      const res = M.resultado(m.resultado === "bye" ? "" : m.resultado);
      const muestra = publico.pareos[t].resultados === true;
      const s = el("span", "mp-res", !m.negras ? "Bye" : res || (muestra ? "Por jugar" : "vs."));
      if (!res) s.dataset.falta = "";
      li.append(num, M.lado(m.blancas, "b"), s, m.negras ? M.lado(m.negras, "n") : el("span", "mp-lado mp-negras mp-dato", "No juega esta ronda"));
      const p = m.negras && partidasDe(t).find((x) => x.ronda === r.ronda && x.mesa === m.mesa);
      if (p) {
        const b = el("button", "mp-ver", "Ver partida");
        b.type = "button";
        b.id = "mp-ver-" + p.id;
        b.setAttribute("aria-label", "Ver la partida de la mesa " + m.mesa + ": " + p.blancas + " contra " + p.negras);
        b.addEventListener("click", () => abrir(p));
        li.append(b);
      }
      lista.append(li);
    });
    hoja.append(lista);
  }

  /* El reloj gigante: la hora de Costa Rica llenando la pantalla, para la sala.
     La hora no se le cree a la computadora, que puede estar mal puesta: se
     compara con la del servidor (la cabecera Date, que viene en segundos
     enteros) y se corrige si se aparta más de un segundo. Sin conexión, queda
     la última corrección. */
  const CR = "America/Costa_Rica";
  let corrige = 0, latido = null, sincro = null, despierta = null;
  const relojPuesto = () => !$("mp-reloj").hidden;
  async function ponerEnHora() {
    try {
      const antes = Date.now();
      const r = await fetch("robots.txt?hora=" + antes, { method: "HEAD", cache: "no-store" });
      const despues = Date.now(), servidor = Date.parse(r.headers.get("date") || "");
      if (!servidor || despues - antes > 3000) return;
      const aparta = servidor + 500 - (antes + despues) / 2;
      corrige = Math.abs(aparta) > 1000 ? aparta : 0;
      if (relojPuesto()) tic();
    } catch (e) { /* sin conexión */ }
  }
  function tic() {
    clearTimeout(latido);
    const ahora = new Date(Date.now() + corrige);
    const [hora, ...resto] = ahora.toLocaleTimeString("es-CR", { timeZone: CR, hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true }).split(/\s+/);
    $("mp-reloj-hora").replaceChildren(el("span", "mp-reloj-cifras", hora), " ", el("span", "mp-reloj-am", resto.join(" ")));
    const f = ahora.toLocaleDateString("es-CR", { timeZone: CR, weekday: "long", day: "numeric", month: "long", year: "numeric" });
    $("mp-reloj-fecha").textContent = f.charAt(0).toUpperCase() + f.slice(1);
    const c = ver.r && ver.v === "pareos" ? cuando(ver.t, ver.r) : "";
    $("mp-reloj-ronda").textContent = c ? R.TORNEOS[ver.t].nombre + " · Ronda " + ver.r + ": " + c.charAt(0).toLowerCase() + c.slice(1) : "";
    latido = setTimeout(tic, 1000 - (ahora.getTime() % 1000) + 5);
  }
  // Que la pantalla no se apague sola mientras se muestra la hora, donde el navegador deja.
  async function mantenerDespierta() {
    try {
      const w = await navigator.wakeLock.request("screen");
      if (relojPuesto()) despierta = w; else w.release();
    } catch (e) { /* no la da */ }
  }
  function ponerReloj() {
    $("mp-reloj").hidden = false;
    document.documentElement.classList.add("mp-con-reloj");
    M.pintarTorneo($("mp-reloj"), ver.t);
    tic();
    ponerEnHora();
    sincro = setInterval(ponerEnHora, 600000);
    mantenerDespierta();
    M.completa(true);
    $("mp-reloj-volver").focus();
  }
  function quitarReloj() {
    if (!relojPuesto()) return;
    clearTimeout(latido);
    clearInterval(sincro);
    if (despierta) { despierta.release(); despierta = null; }
    $("mp-reloj").hidden = true;
    document.documentElement.classList.remove("mp-con-reloj");
    ajustar();
    $("mp-ver-reloj").focus({ preventScroll: true });
  }

  function pintarClasificacion(t, hoja) {
    const datos = tablas[t] || {}, c = datos.clasificacion, o = publico.pareos[t];
    const jug = (c && c.jugadores) || [];
    if (!jug.length || jug.every((j) => !j.puntos || j.puntos === "0")) {
      hoja.append(cabeza("Clasificación"), el("p", "mp-vacio", !cargado ? "Leyendo la clasificación…"
        : (error || datos.error) && !jug.length ? "No se pudo leer la clasificación en este momento. Se vuelve a intentar sola."
          : "La clasificación aparece después de la ronda 1."));
      return;
    }
    hoja.append(cabeza("Clasificación", c.ronda ? "Después de la ronda " + c.ronda : ""));
    const tabla = el("table", "mp-tabla");
    tabla.append(el("caption", "sr-only", "Clasificación del " + R.TORNEOS[t].nombre));
    const columnas = [["Puesto", (j) => j.puesto || "", "mp-n"], ["Jugador", null], o.federacion ? ["Fed.", (j) => j.fed || ""] : null,
      o.elo ? ["Elo", (j) => j.elo || "–", "mp-n"] : null, ["Puntos", (j) => j.puntos || "0", "mp-n"]].filter(Boolean);
    const thead = el("thead"), tr = el("tr");
    columnas.forEach(([txt, , cl]) => { const th = el("th", cl || "", txt); th.scope = "col"; tr.append(th); });
    thead.append(tr);
    const tbody = el("tbody");
    jug.forEach((j) => {
      const f = el("tr");
      f.dataset.nombres = clave(j.nombre);
      columnas.forEach(([, dato, cl]) => {
        const td = el("td", cl || "", dato ? String(dato(j)) : undefined);
        if (!dato) { td.className = "mp-nombre-celda font-semibold"; if (j.titulo) td.append(el("span", "mp-titulo", j.titulo), " "); td.append(j.nombre); }
        f.append(td);
      });
      tbody.append(f);
    });
    tabla.append(thead, tbody);
    const marco = el("div", "overflow-x-auto");
    marco.append(tabla);
    hoja.append(marco);
  }

  function pintarPartidas(t, hoja) {
    const todas = partidasDe(t);
    elegirRonda([...new Set(todas.map((p) => p.ronda))].sort((a, b) => a - b));
    const n = todas.filter((p) => p.ronda === ver.r).length;
    hoja.append(cabeza("Partidas de la ronda " + ver.r, n === 1 ? "1 partida" : n + " partidas"));
    const lista = el("ul", "mp-partidas");
    // Primero las destacadas; después, de la ronda más nueva a la primera, por mesa.
    todas.slice().sort((a, b) => (b.destacada - a.destacada) || (b.ronda - a.ronda) || ((a.mesa || 999) - (b.mesa || 999))).forEach((p) => {
      const li = el("li");
      li.dataset.nombres = clave(p.blancas + " " + p.negras);
      li.dataset.ronda = p.ronda;
      const b = el("button", "mp-partida");
      b.type = "button";
      b.id = "mp-partida-" + p.id;
      if (p.destacada) b.append(el("span", "mp-ancha mp-destacada", "★ Destacada"));
      b.append(el("span", "mp-ancha mp-chico", "Ronda " + p.ronda + (p.mesa ? " · Mesa " + p.mesa : "")));
      const quienes = el("span", "grid gap-2");
      quienes.append(M.lado({ nombre: p.blancas, elo: p.elo_blancas }, "b"), M.lado({ nombre: p.negras, elo: p.elo_negras }, "n"));
      b.append(quienes, el("span", "mp-res", M.resultado(p.resultado) || "–"));
      if (p.nota) b.append(el("span", "mp-ancha mp-dato", p.nota));
      b.append(el("span", "mp-ancha font-bold text-sm", "Ver en el tablero →"));
      b.addEventListener("click", () => abrir(p));
      li.append(b);
      lista.append(li);
    });
    hoja.append(lista);
  }

  function pintar() {
    const foco = document.activeElement && document.activeElement.id;
    const ts = conAlgo();
    const nada = !ts.length;
    $("mp-nada").classList.toggle("hidden", !nada);
    $("mp-todo").classList.toggle("hidden", nada);
    if (nada) return;
    if (!ts.includes(ver.t)) ver.t = ts[0];
    const vistas = vistasDe(ver.t);
    if (!vistas.some(([k]) => k === ver.v)) ver.v = vistas[0][0];
    const barra = $("mp-torneos");
    barra.replaceChildren(...ts.map((t) => M.pintarTorneo(boton("mp-t-" + t, R.TORNEOS[t].nombre, t === ver.t, () => { ver.t = t; ver.r = 0; pintar(); }), t)));
    M.pintarTorneo($("mp-todo"), ver.t);
    $("mp-vistas").replaceChildren(...vistas.map(([k, nombre]) => boton("mp-v-" + k, nombre, k === ver.v, () => { ver.v = k; pintar(); })));
    $("mp-rondas").replaceChildren();
    $("mp-rondas").hidden = true;
    const hoja = el("section", "mp-hoja");
    hoja.setAttribute("aria-label", R.TORNEOS[ver.t].nombre);
    ({ pareos: pintarPareos, clasificacion: pintarClasificacion, partidas: pintarPartidas })[ver.v](ver.t, hoja);
    $("mp-panel").replaceChildren(hoja);
    $("mp-leido").textContent = leido && ver.v !== "partidas" ? "Datos de chess-results, leídos el " + window.HoraCR.fechaHora(leido).replace(/\.$/, "") + "." : "";
    filtrar();
    escribirRuta();
    if (foco && $(foco) && document.activeElement !== $(foco)) $(foco).focus({ preventScroll: true });
  }

  function abrirDeLaRuta() {
    if (!ver.p || $("mp-ventana")) return;
    const p = publico.partidas.find((x) => x.id === ver.p);
    if (p) abrir(p);
    else { ver.p = ""; escribirRuta(); }
  }

  async function actualizar() {
    try {
      const j = await pedir("/rest/v1/rpc/metropolitano_pareos_publico", {});
      publico = { pareos: j.pareos || {}, partidas: j.partidas || [] };
      error = "";
    } catch (e) {
      if (!cargado) { $("mp-nada-texto").textContent = "No se pudo leer lo publicado. Revisa tu conexión: se vuelve a intentar solo."; pintar(); }
      return;
    }
    // Las partidas no esperan a chess-results.
    if (!cargado) { pintar(); abrirDeLaRuta(); }
    if (M.ORDEN.some((t) => hayRondas(t) || (publico.pareos[t] && publico.pareos[t].clasificacion === true))) {
      try {
        const j = await pedir("/functions/v1/metropolitano-chess-results", { accion: "pareos" });
        if (!j.ok) throw new Error(j.error);
        // Si un torneo no se pudo leer ahora, lo de antes sirve más que nada.
        for (const t of M.ORDEN) if (j.torneos[t] && j.torneos[t].error && tablas[t]) j.torneos[t] = Object.assign({}, tablas[t], { error: j.torneos[t].error });
        tablas = j.torneos;
        leido = j.leido;
      } catch (e) { error = e.message || "sin conexión"; }
    } else tablas = {};
    const nueva = JSON.stringify([publico, tablas, error]);
    const primera = !cargado;
    cargado = true;
    $("mp-nada-texto").textContent = "Todavía no hay nada publicado. Los pareos de la ronda 1 salen aquí en cuanto la organización los publique.";
    if (primera || nueva !== huella) { huella = nueva; pintar(); }
  }

  leerRuta();
  M.botonCompleta($("mp-pantalla"));
  // Salir de la pantalla completa (con el botón o con Escape) quita también el reloj.
  document.addEventListener("mp-completa", () => { if (document.documentElement.classList.contains("mp-completa")) ajustar(); else { quitarReloj(); ajustar(); } });
  $("mp-ver-reloj").addEventListener("click", ponerReloj);
  $("mp-reloj-volver").addEventListener("click", quitarReloj);
  M.botonCompleta($("mp-reloj-salir"));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && relojPuesto()) { tic(); ponerEnHora(); mantenerDespierta(); } });
  window.addEventListener("resize", ajustar);
  if (document.fonts) document.fonts.ready.then(ajustar);
  $("mp-buscar").addEventListener("input", (e) => { busqueda = e.target.value; filtrar(); });
  window.addEventListener("hashchange", () => { leerRuta(); pintar(); abrirDeLaRuta(); });
  actualizar();
  setInterval(() => { if (document.visibilityState === "visible") actualizar(); }, CADA);
})();

/*! rev bfb5bbb0d2d82f9f */
