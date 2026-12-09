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
 * Ver «La lista para el pareo» y «El enlace sin cuenta de la lista para el
 * pareo» en docs/decisiones/cuentas-y-formularios.md.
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

  function bajar(t) {
    const l = jugadoresDe(t);
    window.TablaExcel.bajar("Metropolitano 2026 - " + R.TORNEOS[t].nombre + " - inscritos para Swiss-Manager.xlsx",
      [{ nombre: "EloCR", filas: [COLUMNAS, ...l.map(filaHoja)] }]);
    $("estado").textContent = "Se bajó el Excel de " + R.TORNEOS[t].nombre + " con " + l.length + (l.length === 1 ? " jugador." : " jugadores.");
  }

  const celda = (tr, texto, clase, th) => { const c = document.createElement(th ? "th" : "td"); c.className = "px-2 py-1.5 " + (clase || ""); c.textContent = texto; if (th) c.scope = "col"; tr.append(c); return c; };

  function pintar() {
    $("fca").textContent = fcaEstado;
    const caja = $("torneos"); caja.textContent = "";
    Object.keys(R.TORNEOS).forEach((t) => {
      const T = R.TORNEOS[t], l = jugadoresDe(t), pendientes = l.filter((x) => x.pago_al_dia !== true).length;
      const sinCarne = l.filter((x) => !(fca[idFide(x)] || {}).carnet).length;
      const sinNacional = l.filter((x) => !(fca[idFide(x)] || {}).elo).length;
      const sec = document.createElement("section");
      sec.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4";
      sec.setAttribute("aria-labelledby", "t-" + t);
      const cab = document.createElement("div"); cab.className = "flex flex-wrap items-center justify-between gap-3";
      const izq = document.createElement("div");
      const h = document.createElement("h2"); h.id = "t-" + t; h.className = "font-serif text-2xl font-bold text-brand-800 dark:text-white"; h.textContent = T.nombre;
      const p = document.createElement("p"); p.className = "text-sm text-brand-600 dark:text-brand-300";
      p.textContent = l.length + (l.length === 1 ? " jugador" : " jugadores") + (pendientes ? " · " + pendientes + " con el pago sin verificar" : "") + (l.length && sinCarne ? " · " + sinCarne + " sin carné de la FCA" : "") + (l.length && sinNacional ? " · " + sinNacional + " sin Elo nacional" : "");
      izq.append(h, p);
      const b = document.createElement("button"); b.type = "button"; b.dataset.bajar = t; b.disabled = !l.length;
      b.className = "bg-brand-800 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold px-4 py-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
      const ico = document.createElement("span"); ico.setAttribute("aria-hidden", "true"); ico.textContent = "⬇️ ";
      b.append(ico, "Bajar el Excel de " + T.nombre);
      b.addEventListener("click", () => bajar(t));
      cab.append(izq, b);
      sec.append(cab);
      if (l.length) {
        const det = document.createElement("details"); det.className = "mt-3";
        const sum = document.createElement("summary"); sum.className = "cursor-pointer text-sm font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        sum.textContent = "Ver la lista";
        const envoltura = document.createElement("div"); envoltura.className = "overflow-x-auto mt-2";
        const tabla = document.createElement("table"); tabla.className = "w-full text-sm text-left";
        const cap = document.createElement("caption"); cap.className = "sr-only"; cap.textContent = "Inscritos en " + T.nombre; tabla.append(cap);
        const thead = document.createElement("thead"), trh = document.createElement("tr"); trh.className = "border-b border-brand-200 dark:border-brand-700";
        ["Carné", "Nombre", "Sexo", "Fed", "Club o delegación", "Año", "Elo nac.", "ID FIDE", "Elo FIDE", "Título", "K", "Código", "Pago"].forEach((c) => celda(trh, c, "font-semibold whitespace-nowrap", true));
        thead.append(trh); tabla.append(thead);
        const tbody = document.createElement("tbody");
        l.forEach((x) => {
          const tr = document.createElement("tr"); tr.className = "border-b border-brand-100 dark:border-brand-800";
          filaHoja(x).forEach((v, j) => { if (j !== 4) celda(tr, String(v && v.texto !== undefined ? v.texto : v), j === 1 || j === 5 ? "" : "whitespace-nowrap"); });
          celda(tr, codigo(x), "whitespace-nowrap");
          celda(tr, x.pago_al_dia === true ? "Al día" : "Sin verificar", "whitespace-nowrap " + (x.pago_al_dia === true ? "" : "font-semibold"));
          tbody.append(tr);
        });
        tabla.append(tbody); envoltura.append(tabla); det.append(sum, envoltura); sec.append(det);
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
    await cargarFca();
    pintar();
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
