/* El código de metropolitano-pareo.html: la lista de inscritos de cada torneo
 * del Metropolitano 2026, para quien hace el pareo.
 *
 * Un Excel por torneo en el formato de la lista de Elo de la FCA para
 * Swiss-Manager (la hoja «EloCR» con ID_No, Name, Sex, Fed, Clubnumber,
 * ClubName, Birthday, Rtg_Nat, Fide_No, Rtg_Int, Title y K), que es como el
 * dueño lo pidió (6/12/2026).
 *
 * La usan administración y el equipo organizador
 * (interno.metropolitano_en_equipo()): la lista sale de
 * metropolitano_pareo_lista, con lo justo para el pareo, porque el equipo no
 * lee las inscripciones. Son los jugadores con la inscripción activa y el pago
 * no rechazado; la casilla deja solo los que tienen el pago al día.
 *
 * De dónde sale cada columna:
 *   - ID_No: el carné de la FCA, de su lista oficial por el ID FIDE (pedido
 *     del dueño, 6/12/2026), como texto para que no pierda los ceros de
 *     adelante («0001»). Sin ID FIDE o fuera de la lista de la FCA, vacío.
 *   - Name: el de FIDE si lo tiene, si no «Apellidos, Nombre».
 *   - Sex: «m» o «f», como la lista de la FCA.
 *   - Fed, Fide_No, Title: los de la inscripción. ClubName: la delegación o el
 *     club. Clubnumber va vacío.
 *   - Birthday: el año, como la lista de la FCA (la base no da la fecha entera).
 *   - Rtg_Int: el Elo FIDE estándar en los clásicos y el de blitz en el blitz.
 *   - Rtg_Nat y K: el Elo nacional y su factor K de la lista oficial de la FCA
 *     (Edge Function licencia-fca, por ID FIDE), la misma del carné. Sin ID
 *     FIDE, o si la FCA no contesta, van vacíos y la página lo dice.
 *
 * La misma página sirve para el enlace sin cuenta
 * (metropolitano-pareo-enlace.html#t=…, con <body data-enlace>): la lista sale
 * de metropolitano_pareo_lista_enlace(token), con fetch y la clave pública,
 * sin sesión. En la página con cuenta, administración enciende, copia, cambia
 * o apaga ese enlace; el resto del equipo solo ve si está encendido.
 *
 * Cada torneo lleva el enlace a su página de chess-results y la comparación
 * con su lista inicial de ahí (pedido del dueño, 9/12/2026): quién ya está
 * cargado en Swiss-Manager (con su número inicial), quién falta —con un
 * Excel de solo esos, para cargarlos sin repetir a nadie— y quién está en
 * chess-results sin estar en la lista. La lista la lee la Edge Function
 * metropolitano-chess-results (chess-results no manda CORS); el cruce se hace
 * aquí, primero por el ID FIDE y si no por el nombre. Al final, una lista
 * aparte con los de chess-results que no están en nuestro sistema, de todos
 * los torneos juntos y con su Excel (pedido del dueño, 9/12/2026): los que no
 * aparecen entre los inscritos, y aparte los que sí están pero inscritos en
 * otro torneo.
 *
 * Arriba de los torneos, «Cambios para el pareo» (pedido del dueño,
 * 22/12/2026): las notas de la organización (nota_pareo) sobre inscritos que
 * hay que sacar o mover en Swiss-Manager, con dónde aparece cada uno todavía
 * en chess-results. Quien ya no juega viene en la lista solo por su nota, con
 * los torneos vacíos: no entra en ninguna tabla ni en ningún Excel.
 *
 * Ver «La lista para el pareo», «El enlace sin cuenta de la lista para el
 * pareo» y «La lista para el pareo, contra chess-results» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = window.MetropolitanoReglas;
  const COLUMNAS = ["ID_No", "Name", "Sex", "Fed", "Clubnumber", "ClubName", "Birthday", "Rtg_Nat", "Fide_No", "Rtg_Int", "Title", "K"];
  const codigo = (x) => "MET-" + String(x.numero).padStart(4, "0");
  const idFide = (x) => String(x.fide_id || "").replace(/\D+/g, "").replace(/^0+/, "");

  // Con el enlace sin cuenta: el token va detrás del #, que no viaja al servidor.
  const ENLACE = document.body.hasAttribute("data-enlace");
  const token = () => ((location.hash.match(/(?:^#|&)t=([0-9a-f]{64})(?:&|$)/) || [])[1] || "");
  const URL_ENLACE = (t) => location.origin + "/metropolitano-pareo-enlace.html#t=" + t;

  let filas = [];          // los jugadores que da la base
  let fca = {};            // ID FIDE → { carnet, elo, k } de la lista de la FCA
  let fcaEstado = "";      // lo que se dice de la lista de la FCA
  let cr = { estado: "cargando", torneos: {}, al: null, error: "" };   // las listas iniciales de chess-results, por tnr

  const URL_CR = (tnr) => "https://chess-results.com/tnr" + tnr + ".aspx?lan=2";

  /* ----- chess-results ----- */
  async function cargarChessResults() {
    cr = { estado: "cargando", torneos: {}, al: null, error: "" };
    pintarCr();
    const tnrs = Object.keys(R.TORNEOS).map((t) => R.TORNEOS[t].chessResults).filter(Boolean);
    let r;
    try {
      if (ENLACE) {
        const clave = window.SUPABASE_ANON_KEY;
        const res = await fetch(window.SUPABASE_URL + "/functions/v1/metropolitano-chess-results", {
          method: "POST",
          headers: { apikey: clave, Authorization: "Bearer " + clave, "Content-Type": "application/json" },
          body: JSON.stringify({ tnrs: tnrs, token: token() }),
        });
        r = await res.json().catch(() => null);
        if (!res.ok && !(r && r.error)) throw new Error("La función respondió " + res.status);
      } else {
        const { data, error } = await window.sb.functions.invoke("metropolitano-chess-results", { body: { tnrs: tnrs } });
        if (error) {
          let msg = error.message;
          try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (_) { /* el mensaje genérico */ }
          throw new Error(msg);
        }
        r = data;
      }
      if (!r || r.ok !== true) throw new Error((r && r.error) || "sin respuesta");
      cr = { estado: "ok", torneos: r.torneos || {}, al: new Date(), error: "" };
    } catch (e) {
      cr = { estado: "error", torneos: {}, al: null, error: e.message || String(e) };
    }
  }

  // «Zúñiga Arias, Yariela Sofía» → ["arias","sofia","yariela","zuniga"]: el orden y la coma no cuentan.
  const palabras = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, " ").trim().split(" ").filter((w) => w.length > 1).sort();
  const nombresDe = (x) => [x.nombre_fide, x.apellidos + ", " + x.nombre].filter(Boolean).map(palabras).filter((p) => p.length);
  const contiene = (grande, chico) => chico.length >= 2 && chico.every((w) => grande.includes(w));

  /* El cruce de un torneo: cada inscrito con su fila de chess-results (por el
     ID FIDE; si no, el mismo nombre; si no, un nombre que contenga al otro y
     sea el único así) y los de chess-results que nadie reclamó. Con todos los
     inscritos del torneo, no solo los de la casilla: alguien con el pago sin
     verificar ya cargado no «sobra» en chess-results. */
  function cruce(t) {
    const lect = cr.estado === "ok" ? cr.torneos[String(R.TORNEOS[t].chessResults)] : null;
    if (!lect || !lect.ok) return null;
    const libres = new Set(lect.jugadores.map((_, i) => i));
    const enCr = new Map();          // numero del inscrito → jugador de chess-results
    const todos = filas.filter((x) => (x.torneos || []).includes(t));
    const tomar = (x, i) => { enCr.set(x.numero, lect.jugadores[i]); libres.delete(i); };
    const pasada = (prueba) => todos.forEach((x) => {
      if (enCr.has(x.numero)) return;
      const hallados = [...libres].filter((i) => prueba(x, lect.jugadores[i]));
      if (hallados.length === 1) tomar(x, hallados[0]);
    });
    pasada((x, j) => !!idFide(x) && j.fideId === idFide(x));
    pasada((x, j) => { const pj = palabras(j.nombre).join(" "); return nombresDe(x).some((p) => p.join(" ") === pj); });
    pasada((x, j) => { const pj = palabras(j.nombre); return nombresDe(x).some((p) => contiene(p, pj) || contiene(pj, p)); });
    return { enCr, sobran: lect.jugadores.filter((_, i) => libres.has(i)), total: lect.jugadores.length };
  }

  /* Los de chess-results que no están en la lista de su torneo, de todos los
     torneos juntos. A cada uno se le busca en TODOS los inscritos (mismas tres
     pruebas que el cruce): si aparece, está inscrito en otro torneo; si no, no
     está en nuestro sistema. null si no se pudo leer ningún torneo. */
  function noInscritos() {
    const filasCr = [];
    let leidos = 0;
    Object.keys(R.TORNEOS).forEach((t) => {
      const c = cruce(t);
      if (!c) return;
      leidos++;
      c.sobran.forEach((j) => {
        const pj = palabras(j.nombre), pjt = pj.join(" ");
        const unico = (prueba) => { const h = filas.filter((x) => prueba(x)); return h.length === 1 ? h[0] : null; };
        const x = (j.fideId && unico((x) => idFide(x) === j.fideId))
          || unico((x) => nombresDe(x).some((p) => p.join(" ") === pjt))
          || unico((x) => nombresDe(x).some((p) => contiene(p, pj) || contiene(pj, p)));
        filasCr.push({ t: t, j: j, x: x || null });
      });
    });
    if (!leidos) return null;
    const orden = Object.keys(R.TORNEOS);
    return filasCr.sort((a, b) => (inscrito(a) ? 1 : 0) - (inscrito(b) ? 1 : 0) || orden.indexOf(a.t) - orden.indexOf(b.t) || a.j.no - b.j.no);
  }

  // Quien ya no juega viene en la lista solo por su nota, sin torneos.
  const inscrito = (f) => !!(f.x && (f.x.torneos || []).length);
  const enSistema = (f) => f.x && !inscrito(f) ? "Ya no juega (" + codigo(f.x) + "): ver «Cambios para el pareo»"
    : f.x ? "Inscrito en " + (f.x.torneos || []).map((u) => (R.TORNEOS[u] ? R.TORNEOS[u].nombre : u)).join(" y ") + " (" + codigo(f.x) + ")"
    : "No está";

  function bajarNoInscritos() {
    const l = noInscritos() || [];
    window.TablaExcel.bajar("Metropolitano 2026 - en chess-results y no en el sistema.xlsx", [{ nombre: "No inscritos",
      filas: [["Torneo", "No.", "Nombre", "ID FIDE", "Fed", "Elo FIDE", "Título", "En nuestro sistema"],
        ...l.map((f) => [R.TORNEOS[f.t].nombre, f.j.no, f.j.nombre, f.j.fideId || "", f.j.fed || "", f.j.elo || "", f.j.titulo || "", enSistema(f)])] }]);
    $("estado").textContent = "Se bajó la lista de los que están en chess-results y no en el sistema: " + l.length + (l.length === 1 ? " fila." : " filas.");
  }

  // La lista aparte, al final de la página.
  function pintarNoInscritos() {
    let sec = $("cr-sobran");
    const l = noInscritos();
    if (!l) { if (sec) sec.remove(); return; }
    if (!sec) {
      sec = document.createElement("section"); sec.id = "cr-sobran"; sec.setAttribute("aria-labelledby", "cr-sobran-titulo");
      sec.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 mt-4";
      $("torneos").after(sec);
    }
    sec.textContent = "";
    const cab = document.createElement("div"); cab.className = "flex flex-wrap items-center justify-between gap-3";
    const izq = document.createElement("div"); izq.className = "flex-1 min-w-[16rem]";
    const h = document.createElement("h2"); h.id = "cr-sobran-titulo"; h.className = "font-serif text-2xl font-bold text-brand-800 dark:text-white";
    h.textContent = "En chess-results pero no en nuestro sistema";
    const fuera = l.filter((f) => !inscrito(f)).length, otro = l.length - fuera;
    const p = document.createElement("p"); p.id = "cr-sobran-cuenta"; p.className = "text-sm text-brand-600 dark:text-brand-300";
    p.textContent = !l.length ? "Todos los que están en chess-results están en la lista de su torneo."
      : (fuera === 1 ? "1 no está" : fuera + " no están") + " entre los inscritos (con la inscripción activa y el pago no rechazado)" +
        (otro ? " · " + otro + (otro === 1 ? " está inscrito en otro torneo" : " están inscritos en otro torneo") : "") + ".";
    izq.append(h, p);
    cab.append(izq);
    if (l.length) {
      const b = document.createElement("button"); b.type = "button"; b.id = "cr-sobran-bajar"; b.className = claseBoton2;
      const ico = document.createElement("span"); ico.setAttribute("aria-hidden", "true"); ico.textContent = "⬇️ ";
      b.append(ico, "Bajar esta lista en Excel");
      b.addEventListener("click", bajarNoInscritos);
      cab.append(b);
    }
    sec.append(cab);
    if (!l.length) return;
    const envoltura = document.createElement("div"); envoltura.className = "overflow-x-auto mt-3";
    const tabla = document.createElement("table"); tabla.className = "w-full text-sm text-left";
    const cap = document.createElement("caption"); cap.className = "sr-only"; cap.textContent = "Jugadores en chess-results que no están en la lista de su torneo"; tabla.append(cap);
    const thead = document.createElement("thead"), trh = document.createElement("tr"); trh.className = "border-b border-brand-200 dark:border-brand-700";
    ["Torneo", "N.º", "Nombre", "ID FIDE", "Fed", "Elo FIDE", "Título", "En nuestro sistema"].forEach((c) => celda(trh, c, "font-semibold whitespace-nowrap", true));
    thead.append(trh); tabla.append(thead);
    const tbody = document.createElement("tbody");
    l.forEach((f) => {
      const tr = document.createElement("tr"); tr.className = "border-b border-brand-100 dark:border-brand-800";
      celda(tr, R.TORNEOS[f.t].nombre, "whitespace-nowrap");
      celda(tr, String(f.j.no), "whitespace-nowrap");
      celda(tr, f.j.nombre, "");
      celda(tr, f.j.fideId || "", "whitespace-nowrap");
      celda(tr, f.j.fed || "", "whitespace-nowrap");
      celda(tr, f.j.elo ? String(f.j.elo) : "", "whitespace-nowrap");
      celda(tr, f.j.titulo || "", "whitespace-nowrap");
      celda(tr, enSistema(f), f.x ? (inscrito(f) ? "" : "font-semibold") : "font-semibold whitespace-nowrap");
      tbody.append(tr);
    });
    tabla.append(tbody); envoltura.append(tabla); sec.append(envoltura);
  }

  /* ----- Cambios para el pareo ----- */
  // Dónde aparece alguien en chess-results ahora mismo; "" mientras no se sepa.
  function dondeEnCr(x) {
    if (cr.estado !== "ok") return "";
    const id = idFide(x), nombres = nombresDe(x).map((p) => p.join(" "));
    let sinLeer = 0;
    const en = [];
    Object.keys(R.TORNEOS).forEach((t) => {
      const lect = cr.torneos[String(R.TORNEOS[t].chessResults)];
      if (!lect || !lect.ok) { sinLeer++; return; }
      const j = lect.jugadores.find((y) => id && y.fideId === id) || lect.jugadores.find((y) => nombres.includes(palabras(y.nombre).join(" ")));
      if (j) en.push(R.TORNEOS[t].nombre + " (n.º " + j.no + ")");
    });
    if (en.length) return "En chess-results aparece en: " + en.join(", ") + ".";
    return sinLeer ? "" : "En chess-results no aparece en ningún torneo.";
  }

  function pintarCambios() {
    const l = filas.filter((x) => x.nota_pareo)
      .sort((a, b) => String(b.nota_pareo_en || "").localeCompare(String(a.nota_pareo_en || "")) || a.numero - b.numero);
    let sec = $("cambios");
    if (!l.length) { if (sec) sec.remove(); return; }
    if (!sec) {
      sec = document.createElement("section"); sec.id = "cambios"; sec.setAttribute("aria-labelledby", "cambios-titulo");
      sec.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 mb-4 border-2 border-accent-500";
      $("cr-caja").before(sec);
    }
    sec.textContent = "";
    const h = document.createElement("h2"); h.id = "cambios-titulo"; h.className = "font-serif text-2xl font-bold text-brand-800 dark:text-white";
    h.textContent = "Cambios para el pareo (" + l.length + ")";
    const ul = document.createElement("ul"); ul.className = "mt-2 space-y-3";
    l.forEach((x) => {
      const li = document.createElement("li"); li.dataset.cambio = x.numero;
      const parrafo = (texto, clase) => { if (!texto) return; const p = document.createElement("p"); p.className = clase; p.textContent = texto; li.append(p); };
      parrafo(x.nombre_fide || (x.apellidos + ", " + x.nombre), "font-semibold text-brand-800 dark:text-white");
      parrafo(x.nota_pareo, "text-brand-800 dark:text-white");
      parrafo([codigo(x), idFide(x) ? "ID FIDE " + idFide(x) : "", x.nota_pareo_en ? "anotado el " + fechaHora(x.nota_pareo_en) : ""].filter(Boolean).join(" · "), "text-sm text-brand-600 dark:text-brand-300");
      parrafo(dondeEnCr(x), "text-sm font-semibold text-brand-700 dark:text-brand-200");
      ul.append(li);
    });
    sec.append(h, ul);
  }

  function pintarCr() {
    const caja = $("cr-estado");
    if (!caja) return;
    const boton = $("cr-revisar");
    boton.disabled = cr.estado === "cargando";
    caja.textContent = cr.estado === "cargando" ? "Revisando quién ya está en chess-results…"
      : cr.estado === "error" ? "No se pudo revisar chess-results: " + cr.error + ". Vuelve a intentarlo en un rato."
      : "Chess-results revisado a las " + window.HoraCR.hora(cr.al).replace(/\.$/, "") + ". Quien se cargue en Swiss-Manager aparece al volver a revisar.";
  }

  function cajaCr() {
    if ($("cr-caja")) return;
    const sec = document.createElement("div");
    sec.id = "cr-caja";
    sec.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 mb-4 flex flex-wrap items-center justify-between gap-3";
    const p = document.createElement("p"); p.id = "cr-estado"; p.className = "text-sm text-brand-700 dark:text-brand-200";
    p.setAttribute("role", "status"); p.setAttribute("aria-live", "polite");
    const b = document.createElement("button"); b.type = "button"; b.id = "cr-revisar";
    b.className = "border border-brand-300 dark:border-brand-600 font-semibold px-4 py-2 rounded-lg hover:bg-brand-50 dark:hover:bg-brand-800 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    b.textContent = "Volver a revisar chess-results";
    b.addEventListener("click", async () => { await cargarChessResults(); pintar(); });
    sec.append(p, b);
    $("torneos").before(sec);
  }

  // Sin sesión: un profe que abre el enlace en su navegador no manda su identidad.
  async function pedirSinCuenta(fn, args) {
    const clave = window.SUPABASE_ANON_KEY;
    const r = await fetch(window.SUPABASE_URL + "/rest/v1/rpc/" + fn, {
      method: "POST",
      headers: { apikey: clave, Authorization: "Bearer " + clave, "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    if (!r.ok) throw new Error("La base respondió " + r.status);
    return r.json();
  }

  async function cargarConEnlace() {
    const t = token();
    if (!t) return "denegado";
    let r;
    try { r = await pedirSinCuenta("metropolitano_pareo_lista_enlace", { p_token: t }); }
    catch (e) { $("estado").textContent = "No se pudo leer la lista de inscritos: " + e.message; return "error"; }
    if (!r || r.ok !== true) return "denegado";
    filas = Array.isArray(r.lista) ? r.lista : [];
    return "ok";
  }

  async function cargar() {
    if (ENLACE) return cargarConEnlace();
    // Una función que devuelve un solo jsonb: no la corta el tope de mil filas.
    const { data, error } = await window.sb.rpc("metropolitano_pareo_lista");
    if (error) {
      if (error.code === "42501") return "denegado";
      $("estado").textContent = "No se pudo leer la lista de inscritos: " + error.message;
      return "error";
    }
    filas = Array.isArray(data) ? data : [];
    return "ok";
  }

  async function cargarFca() {
    const ids = filas.map(idFide).filter((x) => x.length >= 3);
    if (!ids.length) { fcaEstado = ""; return; }
    $("fca").textContent = "Buscando el Elo nacional en la lista de la FCA…";
    const r = await window.PareoEloNacional.licencias(ids);
    if (!r.ok) {
      fca = {};
      fcaEstado = "La lista de la FCA no contestó: el carné (ID_No), el Elo nacional (Rtg_Nat) y el K van vacíos. Vuelve a cargar la página más tarde.";
      return;
    }
    fca = r.licencias || {};
    const fecha = r.fecha ? window.HoraCR.fecha(r.fecha, { day: "numeric", month: "long", year: "numeric" }) : "";
    fcaEstado = "El carné (ID_No), el Elo nacional (Rtg_Nat) y el K salen de la lista oficial de la FCA" + (fecha ? " del " + fecha : "") + ", por el ID FIDE.";
  }

  // Los jugadores de un torneo, en el orden de la hoja: por Elo, y a igual Elo por nombre.
  function jugadoresDe(t) {
    const soloAlDia = $("solo-al-dia").checked;
    return filas
      .filter((x) => (x.torneos || []).includes(t) && (!soloAlDia || x.pago_al_dia === true))
      .map((x) => Object.assign({}, x, { elo: t === "BLITZ" ? x.elo_blitz : x.elo_estandar, nombreHoja: x.nombre_fide || (x.apellidos + ", " + x.nombre) }))
      .sort((a, b) => (Number(b.elo) || 0) - (Number(a.elo) || 0) || String(a.nombreHoja).localeCompare(String(b.nombreHoja), "es"));
  }

  // Una fila de la hoja, en el orden de COLUMNAS. El carné va como texto («0001»).
  function filaHoja(x) {
    const n = fca[idFide(x)] || {};
    return [n.carnet ? { texto: n.carnet } : "", x.nombreHoja, x.sexo === "f" ? "f" : "m", x.federacion || (x.origen === "cr" ? "CRC" : ""), "", x.delegacion || x.club || "",
      x.nacimiento_anio || "", n.elo || "", idFide(x) || "", x.elo || "", x.titulo || "", n.k || ""];
  }

  // soloFaltan: solo los que todavía no están en chess-results, para cargarlos sin repetir a nadie.
  function bajar(t, soloFaltan) {
    let l = jugadoresDe(t);
    if (soloFaltan) { const c = cruce(t); if (!c) return; l = l.filter((x) => !c.enCr.has(x.numero)); }
    window.TablaExcel.bajar("Metropolitano 2026 - " + R.TORNEOS[t].nombre + " - " + (soloFaltan ? "faltan en chess-results" : "inscritos") + " para Swiss-Manager.xlsx",
      [{ nombre: "EloCR", filas: [COLUMNAS, ...l.map(filaHoja)] }]);
    $("estado").textContent = "Se bajó el Excel de " + R.TORNEOS[t].nombre + (soloFaltan ? " con los que faltan en chess-results: " : " con ") + l.length + (l.length === 1 ? " jugador." : " jugadores.");
  }

  const claseBoton2 = "border border-brand-300 dark:border-brand-600 font-semibold px-4 py-2.5 rounded-lg hover:bg-brand-50 dark:hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

  const celda = (tr, texto, clase, th) => { const c = document.createElement(th ? "th" : "td"); c.className = "px-2 py-1.5 " + (clase || ""); c.textContent = texto; if (th) c.scope = "col"; tr.append(c); return c; };

  function pintar() {
    $("fca").textContent = fcaEstado;
    cajaCr(); pintarCr(); pintarCambios();
    const caja = $("torneos"); caja.textContent = "";
    pintarNoInscritos();
    Object.keys(R.TORNEOS).forEach((t) => {
      const T = R.TORNEOS[t], l = jugadoresDe(t), pendientes = l.filter((x) => x.pago_al_dia !== true).length;
      const sinCarne = l.filter((x) => !(fca[idFide(x)] || {}).carnet).length;
      const sinNacional = l.filter((x) => !(fca[idFide(x)] || {}).elo).length;
      const sec = document.createElement("section");
      sec.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4";
      sec.setAttribute("aria-labelledby", "t-" + t);
      const cab = document.createElement("div"); cab.className = "flex flex-wrap items-center justify-between gap-3";
      const izq = document.createElement("div"); izq.className = "flex-1 min-w-[16rem]";
      const h = document.createElement("h2"); h.id = "t-" + t; h.className = "font-serif text-2xl font-bold text-brand-800 dark:text-white"; h.textContent = T.nombre;
      const p = document.createElement("p"); p.className = "text-sm text-brand-600 dark:text-brand-300";
      p.textContent = l.length + (l.length === 1 ? " jugador" : " jugadores") + (pendientes ? " · " + pendientes + " con el pago sin verificar" : "") + (l.length && sinCarne ? " · " + sinCarne + " sin carné de la FCA" : "") + (l.length && sinNacional ? " · " + sinNacional + " sin Elo nacional" : "");
      const c = cruce(t);
      const enlace = document.createElement("a");
      enlace.href = URL_CR(T.chessResults); enlace.target = "_blank"; enlace.rel = "noopener";
      enlace.className = "inline-block mt-1 text-sm font-semibold underline underline-offset-2 text-brand-700 dark:text-accent-400 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
      enlace.dataset.chessResults = t;
      enlace.append("Ver " + T.nombre + " en chess-results");
      const sr = document.createElement("span"); sr.className = "sr-only"; sr.textContent = " (se abre en otra pestaña)";
      const flecha = document.createElement("span"); flecha.setAttribute("aria-hidden", "true"); flecha.textContent = " ↗";
      enlace.append(sr, flecha);
      const pc = document.createElement("p"); pc.className = "text-sm text-brand-700 dark:text-brand-200"; pc.dataset.cruce = t;
      if (c) {
        const faltan = l.filter((x) => !c.enCr.has(x.numero)).length;
        pc.textContent = "En chess-results: " + c.total + (c.total === 1 ? " cargado" : " cargados") + " · " +
          (faltan ? (faltan === 1 ? "falta 1 de esta lista" : "faltan " + faltan + " de esta lista") : "no falta nadie de esta lista") +
          (c.sobran.length ? " · " + c.sobran.length + (c.sobran.length === 1 ? " está en chess-results y no en la lista" : " están en chess-results y no en la lista") : "");
      } else if (cr.estado === "ok") {
        const lect = cr.torneos[String(T.chessResults)];
        pc.textContent = "No se pudo leer este torneo en chess-results" + (lect && lect.error ? ": " + lect.error : "") + ".";
      }
      izq.append(h, p, enlace, pc);
      const b = document.createElement("button"); b.type = "button"; b.dataset.bajar = t; b.disabled = !l.length;
      b.className = "bg-brand-800 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold px-4 py-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
      const ico = document.createElement("span"); ico.setAttribute("aria-hidden", "true"); ico.textContent = "⬇️ ";
      b.append(ico, "Bajar el Excel de " + T.nombre);
      b.addEventListener("click", () => bajar(t));
      const botones = document.createElement("div"); botones.className = "flex flex-col gap-2";
      botones.append(b);
      const faltanL = c ? l.filter((x) => !c.enCr.has(x.numero)) : [];
      if (faltanL.length && faltanL.length < l.length) {
        const bf = document.createElement("button"); bf.type = "button"; bf.dataset.bajarFaltan = t; bf.className = claseBoton2;
        bf.textContent = "Bajar solo los que faltan en chess-results (" + faltanL.length + ")";
        bf.addEventListener("click", () => bajar(t, true));
        botones.append(bf);
      }
      cab.append(izq, botones);
      sec.append(cab);
      if (l.length) {
        const det = document.createElement("details"); det.className = "mt-3";
        const sum = document.createElement("summary"); sum.className = "cursor-pointer text-sm font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        sum.textContent = "Ver la lista";
        const envoltura = document.createElement("div"); envoltura.className = "overflow-x-auto mt-2";
        const tabla = document.createElement("table"); tabla.className = "w-full text-sm text-left";
        const cap = document.createElement("caption"); cap.className = "sr-only"; cap.textContent = "Inscritos en " + T.nombre; tabla.append(cap);
        const thead = document.createElement("thead"), trh = document.createElement("tr"); trh.className = "border-b border-brand-200 dark:border-brand-700";
        // «En chess-results» va primero: es lo que se mira para poner al día Swiss-Manager, y a la derecha quedaba cortado.
        (c ? ["En chess-results"] : []).concat(["Carné", "Nombre", "Sexo", "Fed", "Club o delegación", "Año", "Elo nac.", "ID FIDE", "Elo FIDE", "Título", "K", "Código", "Pago"]).forEach((c) => celda(trh, c, "font-semibold whitespace-nowrap", true));
        thead.append(trh); tabla.append(thead);
        const tbody = document.createElement("tbody");
        l.forEach((x) => {
          const tr = document.createElement("tr"); tr.className = "border-b border-brand-100 dark:border-brand-800";
          if (c) { const j = c.enCr.get(x.numero); celda(tr, j ? "Sí, n.º " + j.no : "Falta", "whitespace-nowrap " + (j ? "" : "font-semibold")); }
          filaHoja(x).forEach((v, j) => { if (j !== 4) celda(tr, String(v && v.texto !== undefined ? v.texto : v), j === 1 || j === 5 ? "" : "whitespace-nowrap"); });
          celda(tr, codigo(x), "whitespace-nowrap");
          celda(tr, x.pago_al_dia === true ? "Al día" : "Sin verificar", "whitespace-nowrap " + (x.pago_al_dia === true ? "" : "font-semibold"));
          tbody.append(tr);
        });
        tabla.append(tbody); envoltura.append(tabla); det.append(sum, envoltura); sec.append(det);
      }
      if (c && c.sobran.length) {
        const det2 = document.createElement("details"); det2.className = "mt-2"; det2.dataset.sobran = t;
        const sum2 = document.createElement("summary"); sum2.className = "cursor-pointer text-sm font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        sum2.textContent = "Ver quién está en chess-results y no en la lista (" + c.sobran.length + ")";
        const nota = document.createElement("p"); nota.className = "text-xs text-brand-500 dark:text-brand-300 mt-1";
        nota.textContent = "Puede ser alguien sin inscripción activa, con el pago rechazado, cargado en el torneo que no es, o con el nombre escrito distinto y sin ID FIDE. Están también, con todos los torneos juntos, en «En chess-results pero no en nuestro sistema», al final de la página.";
        const ul = document.createElement("ul"); ul.className = "text-sm mt-1 list-disc pl-5";
        c.sobran.forEach((j) => { const li = document.createElement("li"); li.textContent = "n.º " + j.no + " · " + j.nombre + (j.fideId ? " · ID FIDE " + j.fideId : "") + (j.fed ? " · " + j.fed : ""); ul.append(li); });
        det2.append(sum2, nota, ul); sec.append(det2);
      }
      caja.append(sec);
    });
  }

  /* ----- El enlace sin cuenta (solo en la página con cuenta) ----- */
  const fechaHora = (x) => window.HoraCR.fecha(x, { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

  async function pintarEnlace() {
    const caja = $("enlace-caja");
    if (!caja) return;
    const { data, error } = await window.sb.rpc("metropolitano_pareo_enlace_estado");
    if (error || !data) { caja.classList.add("hidden"); return; }
    caja.classList.remove("hidden");
    const e = data;
    $("enlace-situacion").textContent = e.encendido
      ? "Encendido desde el " + fechaHora(e.creado) + (e.visto_at ? ". Se abrió por última vez el " + fechaHora(e.visto_at) + "." : ". Todavía nadie lo ha abierto.")
      : "Apagado: nadie entra sin cuenta.";
    $("enlace-acciones").classList.toggle("hidden", !e.puede_manejar);
    $("enlace-solo-admin").classList.toggle("hidden", !!e.puede_manejar);
    $("enlace-encender").textContent = e.encendido ? "Copiar el enlace" : "Encender y copiar el enlace";
    $("enlace-cambiar").classList.toggle("hidden", !e.encendido);
    $("enlace-apagar").classList.toggle("hidden", !e.encendido);
    if (!e.encendido) { $("enlace-url").value = ""; $("enlace-url-caja").classList.add("hidden"); }
  }

  async function pedirEnlace(renovar) {
    const { data, error } = await window.sb.rpc("metropolitano_pareo_enlace", { p_renovar: renovar });
    if (error || !data || !data.token) { window.Avisos.avisar("No se pudo " + (renovar ? "cambiar" : "encender") + " el enlace: " + (error ? error.message : "la base no lo devolvió.")); return; }
    const url = URL_ENLACE(data.token);
    $("enlace-url").value = url;
    $("enlace-url-caja").classList.remove("hidden");
    try { await navigator.clipboard.writeText(url); $("enlace-copiado").textContent = renovar ? "Enlace nuevo copiado. El anterior ya no sirve." : "Enlace copiado."; }
    catch (_) { $("enlace-copiado").textContent = "Cópialo del cuadro: el navegador no dejó copiarlo solo."; }
    await pintarEnlace();
  }

  function prepararEnlace() {
    if (!$("enlace-caja")) return;
    $("enlace-encender").addEventListener("click", () => pedirEnlace(false));
    $("enlace-cambiar").addEventListener("click", async () => {
      if (!(await window.Avisos.confirmar("Quien tenga el enlace de ahora deja de entrar. Vas a tener que mandar el nuevo.", { titulo: "¿Cambiar el enlace?", aceptar: "Cambiar el enlace", peligro: true }))) return;
      pedirEnlace(true);
    });
    $("enlace-apagar").addEventListener("click", async () => {
      if (!(await window.Avisos.confirmar("Nadie vuelve a entrar sin cuenta hasta que lo enciendas otra vez, y entonces será un enlace nuevo.", { titulo: "¿Apagar el enlace?", aceptar: "Apagar el enlace", peligro: true }))) return;
      const { error } = await window.sb.rpc("metropolitano_pareo_enlace_apagar");
      if (error) { window.Avisos.avisar("No se pudo apagar el enlace: " + error.message); return; }
      $("enlace-copiado").textContent = "Enlace apagado.";
      await pintarEnlace();
    });
  }

  $("solo-al-dia").addEventListener("change", () => { $("estado").textContent = ""; pintar(); });

  async function iniciar() {
    if (!ENLACE) {
      const { data } = await window.sb.auth.getSession();
      if (!data.session) { window.location.href = "login.html"; return; }
    }
    // Quién puede, lo dice la base: la lista contesta 42501 a quien no es del equipo.
    const res = await cargar();
    $("loading").classList.add("hidden");
    if (res === "denegado") { $("denegado").classList.remove("hidden"); return; }
    $("app").classList.remove("hidden");
    if (res !== "ok") return;
    pintar();
    if (!ENLACE) { prepararEnlace(); pintarEnlace(); }
    await Promise.all([cargarFca(), cargarChessResults()]);
    pintar();
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
