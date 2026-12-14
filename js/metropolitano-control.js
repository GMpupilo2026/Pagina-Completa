/* El código de metropolitano-control.html: el control de Fair Play de los jugadores del
 * Torneo Metropolitano 2026, para quien administra.
 *
 * Marca a un jugador para control (metropolitano_fp_marcar, con un motivo), anula un control
 * marcado por error (metropolitano_fp_anular) y crea los enlaces de los encargados
 * (metropolitano_fp_enlaces, con su QR: js/qr-svg.js). El número de emergencia no se muestra
 * aquí: lo ve solo el encargado con su enlace, en metropolitano-fair-play.html.
 *
 * Quien administra lee las inscripciones y los controles por la base (su RLS). Ver «Fair Play del
 * Metropolitano, etapa 1» en docs/decisiones/juegos-y-torneos.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = window.MetropolitanoReglas;
  let inscritos = [];
  let controles = [];
  let enlaces = [];

  const codigo = (x) => "MET-" + String(x.numero).padStart(4, "0");
  const nombreDe = (x) => x.apellidos + ", " + x.nombre;

  function texto(t, clase) { const s = document.createElement("span"); s.textContent = t; if (clase) s.className = clase; return s; }

  async function leerTodo(tabla, columnas, filtro) {
    const todas = [];
    for (let desde = 0; ; desde += 1000) {
      let q = window.sb.from(tabla).select(columnas).range(desde, desde + 999);
      if (filtro) q = filtro(q);
      const { data, error } = await q;
      if (error) throw error;
      todas.push(...data);
      if (data.length < 1000) break;
    }
    return todas;
  }

  async function cargar() {
    inscritos = await leerTodo("metropolitano_inscripciones", "id, numero, nombre, apellidos, fide_id, torneos, estado", (q) => q.order("numero"));
    controles = await leerTodo("metropolitano_fp_controles", "id, inscripcion_id, torneo, motivo, estado, marcado, contactado, contactado_por, nota, anulado_motivo", (q) => q.order("marcado", { ascending: false }));
    const { data, error } = await window.sb.from("metropolitano_fp_enlaces").select("id, nombre, vence, revocada, creada, ultimo_uso").order("creada", { ascending: false });
    if (error) throw error;
    enlaces = data;
    pintarControles();
    pintarEnlaces();
  }

  const porId = (id) => inscritos.find((x) => x.id === id);

  function buscar() {
    const q = $("buscar").value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    const ul = $("candidatos");
    ul.textContent = "";
    if (q.length < 2) return;
    const hallados = inscritos.filter((x) => x.estado !== "anulada" && [nombreDe(x), x.fide_id, codigo(x)].join(" ")
      .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().includes(q)).slice(0, 25);
    if (!hallados.length) { $("estado-marcar").textContent = "No hay ninguna inscripción con eso."; return; }
    $("estado-marcar").textContent = hallados.length + " encontrados";
    for (const x of hallados) {
      const li = document.createElement("li");
      li.className = "flex flex-wrap items-center gap-2 justify-between bg-brand-50 dark:bg-brand-950 rounded-lg p-3";
      li.append(texto(codigo(x) + " · " + nombreDe(x) + (x.fide_id ? " · FIDE " + x.fide_id : ""), "font-semibold text-sm"));
      const acciones = document.createElement("div");
      acciones.className = "flex flex-wrap gap-2";
      for (const t of x.torneos) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "bg-brand-800 hover:bg-brand-700 text-white text-sm font-semibold px-3 py-1.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        b.textContent = "Marcar para control (" + (R && R.TORNEOS && R.TORNEOS[t] ? R.TORNEOS[t].corto : t) + ")";
        b.addEventListener("click", () => marcar(x, t));
        acciones.append(b);
      }
      li.append(acciones);
      ul.append(li);
    }
  }

  async function marcar(x, torneo) {
    if (controles.some((c) => c.inscripcion_id === x.id && c.estado === "pendiente")) {
      window.Avisos.avisar("Ese jugador ya tiene un control pendiente.", { tipo: "error" });
      return;
    }
    const motivo = await window.Avisos.pedir("¿Por qué se marca a " + nombreDe(x) + " para control? Queda anotado en la bitácora.", { titulo: "Motivo del control", etiqueta: "Motivo", aceptar: "Marcar" });
    if (!motivo || !motivo.trim()) return;
    const { error } = await window.sb.rpc("metropolitano_fp_marcar", { p_inscripcion: x.id, p_torneo: torneo, p_motivo: motivo.trim() });
    if (error) { window.Avisos.avisar("No se pudo marcar: " + error.message, { tipo: "error" }); return; }
    $("estado-marcar").textContent = "Marcado. El encargado ya lo ve con su enlace.";
    await cargar();
    buscar();
  }

  async function anular(c) {
    const motivo = await window.Avisos.pedir("¿Por qué se anula este control? Queda anotado.", { titulo: "Anular el control", etiqueta: "Motivo", aceptar: "Anular", peligro: true });
    if (!motivo || !motivo.trim()) return;
    const { error } = await window.sb.rpc("metropolitano_fp_anular", { p_id: c.id, p_motivo: motivo.trim() });
    if (error) { window.Avisos.avisar("No se pudo anular: " + error.message, { tipo: "error" }); return; }
    await cargar();
  }

  function pintarControles() {
    const raiz = $("controles");
    raiz.textContent = "";
    if (!controles.length) { raiz.append(texto("Todavía no hay controles marcados.", "text-sm text-brand-500 dark:text-brand-300")); return; }
    const estados = { pendiente: "Pendiente", contactado: "Responsable avisada", anulado: "Anulado" };
    for (const c of controles) {
      const x = porId(c.inscripcion_id);
      const art = document.createElement("article");
      art.className = "bg-white dark:bg-brand-900 rounded-xl shadow p-3 space-y-1";
      art.append(texto((x ? nombreDe(x) : "Inscripción") + " · " + c.torneo + " · " + estados[c.estado], "font-semibold text-sm"));
      art.append(texto("Motivo: " + c.motivo, "block text-sm"));
      if (c.estado === "contactado") art.append(texto("Avisó: " + (c.contactado_por || "") + (c.nota ? " · " + c.nota : ""), "block text-xs"));
      if (c.estado === "anulado") art.append(texto("Anulado: " + (c.anulado_motivo || ""), "block text-xs"));
      if (c.estado === "pendiente") {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "mt-1 text-sm font-semibold text-red-700 dark:text-red-300 underline underline-offset-2";
        b.textContent = "Anular este control";
        b.addEventListener("click", () => anular(c));
        art.append(b);
      }
      raiz.append(art);
    }
  }

  function pintarEnlaces() {
    const raiz = $("enlaces");
    raiz.textContent = "";
    const ahora = Date.now();
    for (const e of enlaces) {
      const vigente = !e.revocada && new Date(e.vence).getTime() > ahora;
      const art = document.createElement("article");
      art.className = "bg-brand-50 dark:bg-brand-950 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2";
      const estado = e.revocada ? "apagado" : vigente ? "vigente hasta " + new Date(e.vence).toLocaleString("es-CR", { timeZone: "America/Costa_Rica" }) : "vencido";
      art.append(texto(e.nombre + " · " + estado + (e.ultimo_uso ? " · usado por última vez el " + new Date(e.ultimo_uso).toLocaleString("es-CR", { timeZone: "America/Costa_Rica" }) : ""), "text-sm font-semibold"));
      if (vigente) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "text-sm font-semibold text-red-700 dark:text-red-300 underline underline-offset-2";
        b.textContent = "Apagar este enlace";
        b.addEventListener("click", () => apagar(e));
        art.append(b);
      }
      raiz.append(art);
    }
  }

  async function apagar(e) {
    const ok = await window.Avisos.confirmar("El encargado " + e.nombre + " ya no podrá entrar con ese QR.", { titulo: "Apagar el enlace", aceptar: "Apagar", peligro: true });
    if (!ok) return;
    const { error } = await window.sb.from("metropolitano_fp_enlaces").update({ revocada: true }).eq("id", e.id);
    if (error) { window.Avisos.avisar("No se pudo apagar: " + error.message, { tipo: "error" }); return; }
    await cargar();
  }

  async function crearEnlace(ev) {
    ev.preventDefault();
    const nombre = $("enlace-nombre").value.trim();
    const dias = Math.min(30, Math.max(1, Math.round(Number($("enlace-dias").value) || 10)));
    if (!nombre) { $("estado-enlace").textContent = "Pon el nombre de la persona encargada."; return; }
    const vence = new Date(Date.now() + dias * 86400000).toISOString();
    const { data, error } = await window.sb.from("metropolitano_fp_enlaces").insert({ nombre, vence }).select("token, nombre, vence").single();
    if (error) { $("estado-enlace").textContent = "No se pudo crear: " + error.message; return; }
    const url = location.origin + "/metropolitano-fair-play.html#" + data.token;
    $("estado-enlace").textContent = "Enlace de " + nombre + " creado. Mándaselo solo a esa persona.";
    const raiz = $("enlaces");
    const box = document.createElement("div");
    box.className = "bg-white dark:bg-brand-900 rounded-lg p-3 space-y-2";
    box.append(texto("Enlace de " + nombre + ":", "text-sm font-semibold"));
    const a = document.createElement("a");
    a.href = url;
    a.className = "block break-all text-xs underline";
    a.textContent = url;
    box.append(a);
    if (window.QrSvg) {
      const qr = window.QrSvg.dibujar(url, "QR de Fair Play de " + nombre, { marca: true });
      if (qr) box.append(qr);
    }
    raiz.prepend(box);
    $("enlace-nombre").value = "";
    await cargar();
  }

  function activarBusqueda() {
    let t = null;
    $("buscar").addEventListener("input", () => { clearTimeout(t); t = setTimeout(buscar, 200); });
  }

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    const session = data.session;
    if (!session) { window.location.href = "login.html"; return; }
    const { data: perfil } = await window.sb.from("profiles").select("is_admin").eq("id", session.user.id).maybeSingle();
    $("loading").classList.add("hidden");
    if (!(perfil && perfil.is_admin)) { $("denegado").classList.remove("hidden"); return; }
    try { await cargar(); } catch (e) { window.Avisos.avisar("No se pudieron leer los datos: " + e.message, { tipo: "error" }); }
    $("app").classList.remove("hidden");
    activarBusqueda();
    $("nuevo-enlace").addEventListener("submit", crearEnlace);
    $("buscar").focus();
  }

  iniciar();
})();


/*! rev bfb5bbb0d2d82f9f */
