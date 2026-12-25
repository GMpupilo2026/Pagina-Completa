/* «Publicar pareos y partidas» del Metropolitano 2026
 * (metropolitano-publicar.html): donde administración elige qué se ve en la
 * página pública (metropolitano-pareos.html). Tres partes:
 *
 *   1. Pareos: por torneo, qué rondas (ninguna, las marcadas, o todas y las
 *      nuevas salen solas) y qué datos. metropolitano_pareos_poner() lo deja
 *      EXACTAMENTE como llega: siempre se mandan los cuatro torneos.
 *   2. Agregar partidas: PGN pegado, de un archivo o de la transmisión de
 *      Lichess (solo las terminadas). Cada una se lee con chess.js
 *      (js/pareo/partida.js) y se revisa antes de guardar; con la ronda y la
 *      mesa, los nombres, el Elo y el resultado que falten se completan de
 *      chess-results. Una partida que no se puede leer no se guarda.
 *   3. Partidas guardadas: mostrar, ocultar, destacar, corregir y borrar.
 *
 * Quién puede lo dice la base (soy_admin() en cada función y en la RLS).
 * Ver «Pareos y partidas del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const M = window.MetroPareos, R = window.MetropolitanoReglas, el = M.el;
  const DATOS = [["resultados", "Resultados"], ["elo", "Elo"], ["federacion", "Federación"], ["clasificacion", "Clasificación"]];
  const RESULTADOS = [["1-0", "1 – 0"], ["0-1", "0 – 1"], ["1/2-1/2", "½ – ½"], ["*", "Sin resultado"]];
  const CAMPO = "w-full rounded-lg border border-brand-300 dark:border-brand-600 bg-white dark:bg-brand-900 px-3 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

  let publico = {};       // lo que hay en la base
  let cr = {};            // torneo → { clasificacion, rondas } de chess-results
  let guardadas = [];     // todas las partidas de la base
  let porRevisar = [];    // las del PGN, o la que se corrige

  const totalRondas = (t) => (t === "BLITZ" ? 11 : R.rondas(t).length);

  // ------------------------------------------------------------- 1. los pareos

  function pintarTorneos() {
    $("pub-torneos").replaceChildren(...M.ORDEN.map((t) => {
      const o = publico[t] || { rondas: [], resultados: true, elo: true, federacion: true, clasificacion: true };
      const modo = o.rondas === "todas" ? "todas" : (o.rondas || []).length ? "elegir" : "ninguna";
      const f = el("fieldset", "metro-caja space-y-3");
      f.dataset.torneo = t;
      M.pintarTorneo(f, t);
      f.style.borderLeft = ".5rem solid " + R.TORNEOS[t].color;
      f.append(el("legend", "font-bold text-lg px-1", R.TORNEOS[t].nombre));
      const cajas = el("div", "mp-fila pl-7");
      [["todas", "Todas las rondas (las nuevas salen solas)"], ["elegir", "Solo las que marque"], ["ninguna", "Ninguna"]].forEach(([v, texto]) => {
        const l = el("label", "flex items-center gap-2");
        const i = el("input", "w-5 h-5");
        i.type = "radio"; i.name = "modo-" + t; i.value = v; i.checked = v === modo;
        i.addEventListener("change", () => { cajas.hidden = v !== "elegir"; cambio(); });
        l.append(i, texto);
        f.append(l);
        if (v === "elegir") f.append(cajas);
      });
      cajas.hidden = modo !== "elegir";
      for (let n = 1; n <= totalRondas(t); n++) {
        const l = el("label", "metro-boton inline-flex items-center gap-1");
        const i = el("input", "w-4 h-4");
        i.type = "checkbox"; i.dataset.ronda = n; i.checked = Array.isArray(o.rondas) && o.rondas.includes(n);
        i.addEventListener("change", cambio);
        l.append(i, el("span", "sr-only", "Ronda"), String(n));
        cajas.append(l);
      }
      const datos = el("div", "border-t border-brand-200 dark:border-brand-700 pt-3");
      datos.append(el("p", "font-semibold mb-1", "Qué datos se ven"));
      const fila = el("div", "flex flex-wrap gap-x-5 gap-y-2");
      DATOS.forEach(([k, texto]) => {
        const l = el("label", "flex items-center gap-2");
        const i = el("input", "w-5 h-5");
        i.type = "checkbox"; i.dataset.dato = k; i.checked = o[k] === true;
        i.addEventListener("change", cambio);
        l.append(i, texto);
        fila.append(l);
      });
      datos.append(fila);
      const listas = el("p", "text-sm");
      listas.dataset.listas = "";
      f.append(datos, listas);
      return f;
    }));
    pintarListas();
  }

  function pintarListas() {
    $("pub-torneos").querySelectorAll("fieldset").forEach((f) => {
      const d = cr[f.dataset.torneo], ns = d ? (d.rondas || []).map((r) => r.ronda) : [];
      f.querySelector("[data-listas]").textContent = !d ? "" : d.error && !ns.length ? "chess-results no contestó por este torneo."
        : ns.length ? "Con pareo en chess-results: " + (ns.length === 1 ? "ronda " : "rondas ") + ns.join(", ") + "." : "Todavía sin pareo en chess-results.";
    });
  }

  const cambio = () => { $("pub-estado").textContent = "Hay cambios sin publicar."; };

  function elegido() {
    const p = {};
    $("pub-torneos").querySelectorAll("fieldset").forEach((f) => {
      const t = f.dataset.torneo, modo = f.querySelector("input[type=radio]:checked").value;
      p[t] = { chess: R.TORNEOS[t].chessResults,
        rondas: modo === "todas" ? "todas" : modo === "ninguna" ? [] : [...f.querySelectorAll("[data-ronda]:checked")].map((i) => Number(i.dataset.ronda)) };
      f.querySelectorAll("[data-dato]").forEach((i) => { p[t][i.dataset.dato] = i.checked; });
    });
    return p;
  }

  async function publicar() {
    $("pub-guardar").disabled = true;
    $("pub-estado").textContent = "Publicando…";
    const { data, error } = await window.sb.rpc("metropolitano_pareos_poner", { p: elegido() });
    $("pub-guardar").disabled = false;
    if (error) { $("pub-estado").textContent = "No se publicó: " + error.message; return; }
    publico = data;
    $("pub-estado").textContent = "Publicado.";
  }

  async function leerChessResults() {
    $("pub-cr").textContent = "Leyendo chess-results…";
    const torneos = {};
    M.ORDEN.forEach((t) => { torneos[t] = R.TORNEOS[t].chessResults; });
    const { data, error } = await window.sb.functions.invoke("metropolitano-chess-results", { body: { accion: "escenas", torneos } });
    if (error || !data || !data.ok) { $("pub-cr").textContent = "No se pudo leer chess-results ahora. Igual puedes elegir y publicar."; return; }
    cr = data.torneos;
    $("pub-cr").textContent = "";
    pintarListas();
    // Lo que se estaba revisando se completa con lo que acaba de llegar.
    if (porRevisar.length) { porRevisar.forEach(completar); pintarRevision(); }
  }

  // ------------------------------------------------------------- 2. agregar partidas

  // Un texto con varias partidas: cada una empieza en una etiqueta que viene después de jugadas.
  function separar(texto) {
    const juegos = [];
    let actual = [], jugadas = false;
    String(texto).replace(/\r/g, "").split("\n").forEach((l) => {
      const etiqueta = /^\s*\[\w+\s+"/.test(l);
      if (etiqueta && jugadas) { juegos.push(actual.join("\n")); actual = []; jugadas = false; }
      if (!etiqueta && l.trim()) jugadas = true;
      actual.push(l);
    });
    if (jugadas) juegos.push(actual.join("\n"));
    return juegos;
  }

  const entero = (x, max) => { const n = parseInt(x, 10); return n >= 1 && n <= max ? n : null; };
  const nombreValido = (x) => { const s = String(x || "").trim(); return /^(\?+|N\.?N\.?)?$/i.test(s) ? "" : s.slice(0, 100); };

  // Lo que falte, de chess-results, por la ronda y la mesa.
  function completar(p) {
    const d = cr[p.torneo], r = d && (d.rondas || []).find((x) => x.ronda === p.ronda);
    const m = r && r.mesas.find((x) => x.mesa === p.mesa);
    if (!m || !m.negras) return;
    // Con los nombres ya puestos, solo si es la misma mesa: el Elo o el resultado de otra gente no se mezcla.
    const igual = (a, b) => a.toLowerCase().slice(0, 5) === b.toLowerCase().slice(0, 5);
    if ((p.blancas && !igual(p.blancas, m.blancas.nombre)) || (p.negras && !igual(p.negras, m.negras.nombre))) return;
    const elo = (no) => { const j = ((d.clasificacion || {}).jugadores || []).find((x) => x.no === no); return (j && j.elo) || null; };
    if (!p.blancas) p.blancas = m.blancas.nombre;
    if (!p.negras) p.negras = m.negras.nombre;
    p.elo_blancas = p.elo_blancas || elo(m.blancas.no);
    p.elo_negras = p.elo_negras || elo(m.negras.no);
    if (p.resultado === "*") p.resultado = ({ "1-0": "1-0", "0-1": "0-1", "½-½": "1/2-1/2" })[String(m.resultado).replace(/\s/g, "")] || "*";
  }

  function leerPgn(texto) {
    const torneo = $("pgn-torneo").value, fija = Number($("pgn-ronda").value) || null;
    return separar(texto).map((g) => {
      const l = window.PareoPartida.leer(g, window.Chess), h = l.encabezados;
      const [ronda, mesa] = String(h.Round || "").split(".");
      const p = { torneo, ronda: fija || entero(ronda, 11), mesa: entero(h.Board, 300) || entero(mesa, 300),
        blancas: nombreValido(h.White), negras: nombreValido(h.Black), elo_blancas: entero(h.WhiteElo, 3500), elo_negras: entero(h.BlackElo, 3500),
        resultado: RESULTADOS.some(([v]) => v === l.resultado) ? l.resultado : "*", jugadas: l.jugadas.join(" "), nota: "",
        falla: l.ok ? "" : h.FEN ? "Empieza desde una posición: solo se leen partidas desde el inicio." : "No se pudo leer: revisa desde la jugada " + l.fallaEn + "." };
      completar(p);
      return p;
    });
  }

  function revisar() {
    porRevisar = leerPgn($("pgn-texto").value);
    const malas = porRevisar.filter((p) => p.falla).length;
    $("pgn-estado").textContent = !porRevisar.length ? "No hay ninguna partida en ese texto."
      : (porRevisar.length === 1 ? "1 partida." : porRevisar.length + " partidas.") + (malas ? " " + malas + " con error: esas no se guardan." : " Todas se leen bien.");
    pintarRevision();
  }

  const yaGuardada = (p) => !p.id && p.mesa && guardadas.find((g) => g.torneo === p.torneo && g.ronda === p.ronda && g.mesa === p.mesa);

  function campo(i, p, k, etiqueta, tipo, alCambiar) {
    const caja = el("div"), id = "rev-" + i + "-" + k;
    const l = el("label", "block text-sm font-semibold mb-1", etiqueta);
    l.htmlFor = id;
    let e;
    if (Array.isArray(tipo)) {
      e = el("select", CAMPO);
      tipo.forEach(([v, texto]) => { const o = el("option", "", texto); o.value = v; e.append(o); });
    } else {
      e = el("input", CAMPO);
      e.type = tipo;
      if (tipo === "number") e.min = 1;
      if (tipo === "text") e.maxLength = k === "nota" ? 300 : 100;
    }
    e.id = id;
    e.value = p[k] == null ? "" : p[k];
    e.addEventListener("change", () => {
      p[k] = tipo === "number" || k === "ronda" ? Number(e.value) || null : e.value.trim();
      if (alCambiar) alCambiar(id);
    });
    caja.append(l, e);
    return caja;
  }

  function pintarRevision() {
    const lista = $("pgn-lista");
    lista.replaceChildren(...porRevisar.map((p, i) => {
      const c = el("div", "metro-caja space-y-3");
      c.dataset.revision = i;
      const n = p.jugadas ? Math.ceil(p.jugadas.split(" ").length / 2) : 0;
      c.append(el("h3", "", (p.id ? "Corregir la partida" : "Partida " + (i + 1)) + " · " + n + (n === 1 ? " jugada" : " jugadas")));
      if (p.falla) { c.append(el("p", "metro-error", p.falla)); return c; }
      // La ronda o la mesa cambian de quién es: se completa otra vez y se repinta.
      const otra = (id) => { completar(p); pintarRevision(); if ($(id)) $(id).focus(); };
      const rejilla = el("div", "grid grid-cols-2 sm:grid-cols-4 gap-3");
      rejilla.append(
        campo(i, p, "torneo", "Torneo", M.ORDEN.map((t) => [t, R.TORNEOS[t].nombre]), otra),
        campo(i, p, "ronda", "Ronda", [["", "Elige"]].concat(Array.from({ length: totalRondas(p.torneo) }, (_, k) => [k + 1, String(k + 1)])), otra),
        campo(i, p, "mesa", "Mesa", "number", otra), campo(i, p, "resultado", "Resultado", RESULTADOS));
      const quienes = el("div", "grid sm:grid-cols-2 gap-3");
      [["blancas", "Blancas"], ["negras", "Negras"]].forEach(([k, texto]) => {
        const f = el("div", "grid grid-cols-[1fr_6rem] gap-2");
        f.append(campo(i, p, k, texto, "text"), campo(i, p, "elo_" + k, "Elo", "number"));
        quienes.append(f);
      });
      c.append(rejilla, quienes, campo(i, p, "nota", "Comentario que se ve en la página (opcional)", "text"));
      if (yaGuardada(p)) c.append(el("p", "text-sm font-semibold", "Ya hay una partida guardada de esa ronda y esa mesa: esta la reemplaza."));
      const fila = el("div", "mp-fila");
      const b = el("button", "metro-boton", "Ver en el tablero");
      b.type = "button";
      b.addEventListener("click", () => M.abrirPartida(Object.assign({}, p, { ronda: p.ronda || "?" })));
      fila.append(b);
      if (!p.id) {
        const q = el("button", "metro-boton", "No guardar esta");
        q.type = "button";
        q.addEventListener("click", () => { porRevisar.splice(i, 1); pintarRevision(); $("pgn-revisar").focus(); });
        fila.append(q);
      }
      c.append(fila);
      return c;
    }));
    const buenas = porRevisar.filter((p) => !p.falla);
    $("pgn-pie").classList.toggle("hidden", !buenas.length);
    const corrige = buenas.length === 1 && !!buenas[0].id;
    $("pgn-visible").closest("label").classList.toggle("hidden", corrige);
    $("pgn-guardar").textContent = corrige ? "Guardar la corrección" : buenas.length === 1 ? "Guardar la partida" : "Guardar las " + buenas.length + " partidas";
  }

  function limpiarRevision() { porRevisar = []; pintarRevision(); }

  async function guardar() {
    const buenas = porRevisar.filter((p) => !p.falla);
    const falta = porRevisar.findIndex((p) => !p.falla && (!p.ronda || !p.blancas || !p.negras));
    if (falta >= 0) {
      const p = porRevisar[falta], k = !p.ronda ? "ronda" : !p.blancas ? "blancas" : "negras";
      window.Avisos.avisar("A la partida " + (falta + 1) + " le falta " + ({ ronda: "la ronda", blancas: "quién llevó las blancas", negras: "quién llevó las negras" })[k] + ".");
      $("rev-" + falta + "-" + k).focus();
      return;
    }
    // Dos del mismo envío en la misma mesa: la segunda taparía a la primera sin avisar.
    const mesas = buenas.filter((p) => p.mesa).map((p) => p.torneo + "-" + p.ronda + "-" + p.mesa);
    const doble = mesas.find((m, i) => mesas.indexOf(m) !== i);
    if (doble) { const [t, r, m] = doble.split("-"); window.Avisos.avisar("Hay dos partidas del " + R.TORNEOS[t].nombre + " en la ronda " + r + ", mesa " + m + ". Cambia la mesa de una o quítala."); return; }
    const visible = $("pgn-visible").checked;
    $("pgn-guardar").disabled = true;
    const { data, error } = await window.sb.rpc("metropolitano_partidas_guardar", { p: buenas.map(({ falla, ...p }) => (p.id ? p : { ...p, visible })) });
    if (error) {
      $("pgn-guardar").disabled = false;
      window.Avisos.avisar(error.code === "23505" ? "No se guardó: ya hay otra partida en esa ronda y esa mesa." : "No se guardó: " + error.message);
      return;
    }
    // Una que ya existía y estaba oculta conserva su estado: con la casilla puesta, también se muestra.
    let aviso = "";
    await leerGuardadas();
    if (visible) {
      const ids = buenas.map(yaGuardada).filter((g) => g && !g.visible).map((g) => g.id);
      if (ids.length) { const r = await window.sb.rpc("metropolitano_partidas_marcar", { p_ids: ids, p_visible: true, p_destacada: null }); if (r.error) aviso = " Algunas siguen ocultas: " + r.error.message; else await leerGuardadas(); }
    }
    $("pgn-guardar").disabled = false;
    const corrige = !!buenas[0].id;
    limpiarRevision();
    $("pgn-texto").value = "";
    $("pgn-archivo").value = "";
    // Vale para esta tanda: la siguiente vuelve a guardarse oculta.
    $("pgn-visible").checked = false;
    $("pgn-estado").textContent = (corrige ? "Corrección guardada." : data === 1 ? "1 partida guardada." : data + " partidas guardadas.") + (!corrige && !visible ? " Las nuevas están ocultas: muéstralas abajo." : "") + aviso;
    pintarGuardadas();
    $("pub-guardadas").focus();
  }

  async function traerLichess() {
    const b = $("pgn-traer");
    b.disabled = true;
    $("pgn-estado").textContent = "Leyendo Lichess…";
    try {
      const L = window.MetroLichess, id = L.idDe($("pgn-lichess").value);
      if (!id) throw new Error("Ese no es un enlace de una transmisión de Lichess (lichess.org/broadcast/…).");
      const ronda = id.ronda || ((await L.rondaActual(id.tour)) || {}).id;
      if (!ronda) throw new Error("Esa transmisión todavía no tiene rondas.");
      const todas = await L.partidas(ronda), listas = todas.filter((p) => /^(1-0|0-1|1\/2-1\/2)$/.test(p.resultado));
      if (!listas.length) throw new Error(todas.length ? "Ninguna de esas partidas ha terminado." : "Esa ronda no tiene partidas.");
      // La mesa de Lichess va escrita en el PGN, para que quede aunque no traiga [Board].
      $("pgn-texto").value = listas.map((p) => (/^\[Board "/m.test(p.pgn) ? "" : '[Board "' + p.mesa + '"]\n') + p.pgn).join("\n\n");
      revisar();
    } catch (e) { $("pgn-estado").textContent = e.message; }
    b.disabled = false;
  }

  // ------------------------------------------------------------- 3. las guardadas

  async function leerGuardadas() {
    const todas = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await window.sb.from("metropolitano_partidas").select("*").order("torneo").order("ronda", { ascending: false }).order("mesa").order("id").range(desde, desde + 999);
      if (error) { $("lis-estado").textContent = "No se pudieron leer las partidas: " + error.message; return; }
      todas.push(...data);
      if (data.length < 1000) break;
    }
    guardadas = todas;
  }

  const filtradas = () => guardadas.filter((p) => (!$("lis-torneo").value || p.torneo === $("lis-torneo").value) && (!$("lis-ronda").value || p.ronda === Number($("lis-ronda").value)));

  async function marcar(ids, visible, destacada, foco) {
    const { error } = await window.sb.rpc("metropolitano_partidas_marcar", { p_ids: ids, p_visible: visible, p_destacada: destacada });
    if (error) { window.Avisos.avisar("No se guardó: " + error.message); }
    await leerGuardadas();
    pintarGuardadas();
    if (foco && $(foco)) $(foco).focus();
  }

  function pintarGuardadas() {
    const ps = filtradas(), visibles = ps.filter((p) => p.visible).length;
    $("lis-estado").textContent = !guardadas.length ? "Todavía no hay partidas guardadas." : !ps.length ? "Ninguna partida con ese filtro."
      : (ps.length === 1 ? "1 partida" : ps.length + " partidas") + ": " + visibles + (visibles === 1 ? " se ve" : " se ven") + " en la página y " + (ps.length - visibles) + (ps.length - visibles === 1 ? " está oculta." : " están ocultas.");
    $("lis-mostrar").disabled = visibles === ps.length;
    $("lis-ocultar").disabled = !visibles;
    $("lis").replaceChildren(...ps.map((p) => {
      const li = el("li", "metro-caja space-y-2");
      M.pintarTorneo(li, p.torneo);
      li.dataset.partida = p.id;
      li.style.borderLeft = ".5rem solid " + R.TORNEOS[p.torneo].color;
      const quien = p.blancas + " contra " + p.negras;
      const arriba = el("p", "text-sm font-semibold", M.donde(p) + " · " + (p.visible ? "Se ve en la página" : "Oculta") + (p.destacada ? " · ★ Destacada" : ""));
      li.append(arriba, el("p", "font-bold", p.blancas + "  " + (M.resultado(p.resultado) || "–") + "  " + p.negras));
      if (p.nota) li.append(el("p", "text-sm", p.nota));
      const fila = el("div", "mp-fila");
      const b = (k, texto, hacer) => {
        const x = el("button", "metro-boton", texto);
        x.type = "button"; x.id = "lis-" + k + "-" + p.id;
        x.setAttribute("aria-label", texto + ": " + quien);
        x.addEventListener("click", () => hacer(x.id));
        fila.append(x);
      };
      b("ver", p.visible ? "Ocultar" : "Mostrar en la página", (f) => marcar([p.id], !p.visible, null, f));
      b("estrella", p.destacada ? "Quitar de destacadas" : "Destacar", (f) => marcar([p.id], null, !p.destacada, f));
      b("tablero", "Ver en el tablero", () => M.abrirPartida(p));
      b("corregir", "Corregir", () => {
        porRevisar = [{ id: p.id, torneo: p.torneo, ronda: p.ronda, mesa: p.mesa, blancas: p.blancas, negras: p.negras, elo_blancas: p.elo_blancas, elo_negras: p.elo_negras, resultado: p.resultado, jugadas: p.jugadas, nota: p.nota || "", falla: "" }];
        pintarRevision();
        $("pgn-estado").textContent = "";
        $("rev-0-torneo").focus();
      });
      b("borrar", "Borrar", async () => {
        if (!(await window.Avisos.confirmar("Se borra la partida de " + quien + ". No se puede recuperar; para que solo deje de verse, usa «Ocultar».", { titulo: "¿Borrar la partida?", aceptar: "Borrar la partida", peligro: true }))) return;
        const { error } = await window.sb.rpc("metropolitano_partida_borrar", { p_id: p.id });
        if (error) { window.Avisos.avisar("No se borró: " + error.message); return; }
        await leerGuardadas();
        pintarGuardadas();
        $("pub-guardadas").focus();
      });
      li.append(fila);
      return li;
    }));
  }

  // ------------------------------------------------------------- arranque

  function opciones(sel, lista) { sel.replaceChildren(...lista.map(([v, texto]) => { const o = el("option", "", texto); o.value = v; return o; })); }

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html"; return; }
    // Quién puede, lo dice la base: a quien no administra, la RLS no le da ninguna fila.
    const res = await window.sb.from("metropolitano_pareos").select("publico").maybeSingle();
    $("loading").classList.add("hidden");
    if (res.error || !res.data) { $("denegado").classList.remove("hidden"); return; }
    publico = res.data.publico || {};
    $("app").classList.remove("hidden");
    const torneos = M.ORDEN.map((t) => [t, R.TORNEOS[t].nombre]), rondas = Array.from({ length: 11 }, (_, i) => [i + 1, "Ronda " + (i + 1)]);
    opciones($("pgn-torneo"), torneos);
    opciones($("pgn-ronda"), [["", "La que diga el PGN"]].concat(rondas));
    opciones($("lis-torneo"), [["", "Todos"]].concat(torneos));
    opciones($("lis-ronda"), [["", "Todas"]].concat(rondas));
    pintarTorneos();
    $("pub-guardar").addEventListener("click", publicar);
    $("pgn-revisar").addEventListener("click", revisar);
    $("pgn-traer").addEventListener("click", traerLichess);
    $("pgn-guardar").addEventListener("click", guardar);
    $("pgn-cancelar").addEventListener("click", () => { limpiarRevision(); $("pgn-estado").textContent = ""; $("pgn-revisar").focus(); });
    $("pgn-archivo").addEventListener("change", async (e) => { const a = e.target.files[0]; if (a) { $("pgn-texto").value = await a.text(); revisar(); } });
    $("lis-torneo").addEventListener("change", pintarGuardadas);
    $("lis-ronda").addEventListener("change", pintarGuardadas);
    $("lis-mostrar").addEventListener("click", () => marcar(filtradas().filter((p) => !p.visible).map((p) => p.id), true, null, "lis-ocultar"));
    $("lis-ocultar").addEventListener("click", () => marcar(filtradas().filter((p) => p.visible).map((p) => p.id), false, null, "lis-mostrar"));
    leerChessResults();
    await leerGuardadas();
    pintarGuardadas();
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
