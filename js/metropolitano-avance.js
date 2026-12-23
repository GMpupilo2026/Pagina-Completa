/* El código de metropolitano-avance.html: la vista de SOLO LECTURA de la
 * organización del Torneo Metropolitano 2026, para la federación.
 *
 * Se abre con un enlace secreto y sin cuenta (…/metropolitano-avance.html#k=
 * <64 hex>). El secreto va detrás del #, que no viaja al servidor ni queda en
 * sus registros. Los enlaces los crea y los apaga la administración desde
 * metropolitano-organizacion.html.
 *
 * Todo llega de una vez de public.metropolitano_org_avance(token), que ya
 * decide qué se ve (sin notas internas ni historial). Esta página no tiene un
 * solo control que cambie algo: solo filtra lo que pinta. Se vuelve a leer
 * cada minuto.
 *
 * Sin enlace, solo entra administración (js/admin-siempre.js): el botón de la
 * barra del Metropolitano llega aquí sin él. Lo decide la base.
 *
 * Con enlace, los pedidos van SIN sesión, con fetch y la clave pública (como la página de
 * la familia): quien lo abre en un navegador donde tiene sesión de la Academia
 * no manda su identidad, y la base no le pide la verificación en dos pasos.
 *
 * El ritmo (cuántas hay que cerrar por día y cuántas se cerraron) sale de
 * js/metropolitano-checklist.js, la misma cuenta que ve el equipo. También se
 * ve de quién se espera respuesta y qué tarea bloquea a otra; no los montos.
 *
 * Ver «La vista de la federación» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const H = window.HoraCR;
  const INICIO = "2026-12-26";
  const token = (/[#&]k=([0-9a-f]{64})/.exec(location.hash) || [])[1] || "";

  let tareas = [];
  let recientes = [];
  let filtro = "todo";
  const seccionesCerradas = new Set();

  const plano = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const diasHasta = (dia) => {
    const [a, m, d] = dia.split("-").map(Number);
    const [ha, hm, hd] = H.hoy().split("-").map(Number);
    return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(ha, hm - 1, hd)) / 86400000);
  };
  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  }

  async function pedir() {
    if (!token) return window.AdminSiempre.avance();
    const clave = window.SUPABASE_ANON_KEY;
    const r = await fetch(window.SUPABASE_URL + "/rest/v1/rpc/metropolitano_org_avance", {
      method: "POST",
      headers: { apikey: clave, Authorization: "Bearer " + clave, "Content-Type": "application/json" },
      body: JSON.stringify({ p_token: token }),
    });
    if (!r.ok) throw new Error("La base respondió " + r.status);
    return r.json();
  }
  async function cargar() {
    const d = await pedir();
    if (!d || !d.ok) return null;
    tareas = d.tareas || [];
    recientes = d.recientes || [];
    return d;
  }

  function urgencia(t) {
    if (t.hecho) return "hecha";
    if (!t.para) return "";
    const n = diasHasta(t.para);
    return n < 0 ? "vencida" : n <= 7 ? "pronto" : "";
  }
  function textoFecha(t) {
    if (!t.para) return "Sin fecha";
    const n = diasHasta(t.para);
    let s = "Para el " + H.fecha(t.para, { weekday: "short", day: "numeric", month: "short" });
    if (!t.hecho && n < 0) s += " · vencida hace " + -n + (n === -1 ? " día" : " días");
    else if (!t.hecho && n === 0) s += " · es hoy";
    else if (!t.hecho && n <= 7) s += " · faltan " + n + (n === 1 ? " día" : " días");
    return s;
  }
  function pasa(t) {
    if (filtro === "urgentes" && !["vencida", "pronto"].includes(urgencia(t))) return false;
    if (filtro === "pendientes" && t.hecho) return false;
    if (filtro === "hechas" && !t.hecho) return false;
    if (filtro === "esperando" && (t.hecho || !t.espera_de)) return false;
    if (filtro === "bloqueadas" && (t.hecho || !(t.bloqueada_por || []).length)) return false;
    const q = plano($("buscar").value.trim());
    if (q && !plano([t.titulo, t.detalle, t.seccion, t.responsable, t.externo].join(" ")).includes(q)) return false;
    return true;
  }
  const seccionesEnOrden = () => { const s = []; tareas.forEach((t) => { if (!s.includes(t.seccion)) s.push(t.seccion); }); return s; };

  function pintar() {
    cifras();
    pintarLista();
    pintarSecciones();
    pintarRecientes();
  }

  function cifras() {
    const caja = $("cifras"); caja.textContent = "";
    const hechas = tareas.filter((t) => t.hecho).length;
    const pct = tareas.length ? Math.round((hechas / tareas.length) * 100) : 0;
    const urg = tareas.filter((t) => ["vencida", "pronto"].includes(urgencia(t))).length;
    const dias = Math.max(0, diasHasta(INICIO));
    [[String(dias), "días para la ronda 1"], [pct + " %", "hecho (" + hechas + " de " + tareas.length + ")"],
      [String(tareas.length - hechas), "por hacer"], [String(urg), "urgentes o vencidas"]].forEach(([v, k]) => {
      const d = el("div", "mo-cifra");
      d.append(el("b", null, v), el("span", null, k));
      caja.append(d);
    });
    const b = $("barra");
    b.setAttribute("aria-valuenow", String(pct));
    b.firstElementChild.style.width = pct + "%";
    const r = window.MetropolitanoChecklist.ritmo(tareas, H.hoy(), H.dia);
    $("ritmo").textContent = r.texto;
    $("ritmo").classList.toggle("mal", !r.alcanza);
  }

  function pintarLista() {
    const caja = $("lista"); caja.textContent = "";
    let visibles = 0;
    seccionesEnOrden().forEach((s) => {
      const todas = tareas.filter((t) => t.seccion === s);
      const muestra = todas.filter(pasa);
      if (!muestra.length) return;
      visibles += muestra.length;
      const hechas = todas.filter((t) => t.hecho).length;
      const det = el("details", "mo-sec mo-panel");
      det.open = !seccionesCerradas.has(s) || filtro !== "todo" || !!$("buscar").value.trim();
      det.addEventListener("toggle", () => { if (det.open) seccionesCerradas.delete(s); else seccionesCerradas.add(s); });
      const sum = el("summary");
      sum.append(el("h3", null, s), el("span", "mo-cuenta", hechas + " de " + todas.length));
      const mini = el("div", "mo-mini"), lleno = el("i");
      lleno.style.width = (todas.length ? (hechas / todas.length) * 100 : 0) + "%";
      mini.append(lleno); sum.append(mini);
      det.append(sum);
      const ul = el("ul", "mo-items");
      ul.setAttribute("aria-label", s);
      muestra.forEach((t) => ul.append(fila(t)));
      det.append(ul);
      caja.append(det);
    });
    if (!visibles) caja.append(el("p", "mo-panel mo-vacio", "Ninguna tarea coincide con lo que elegiste."));
  }

  // Cada tarea, sin casilla: un sello escrito dice si está hecha o pendiente.
  function fila(t) {
    const li = el("li", "mo-item mo-solo-ver" + (t.hecho ? " mo-hecha" : ""));
    const sello = el("span", "mo-sello" + (t.hecho ? " hecha" : ""), t.hecho ? "✓" : "");
    sello.setAttribute("aria-hidden", "true");
    const cuerpo = el("div", "mo-txt");
    const tit = el("p", "mo-titulo");
    tit.append(el("span", "sr-only", t.hecho ? "Hecha: " : "Pendiente: "), document.createTextNode(t.titulo));
    cuerpo.append(tit);
    if (t.detalle) cuerpo.append(el("p", "mo-det", t.detalle));
    const chips = el("div", "mo-chips");
    const u = urgencia(t);
    chips.append(el("span", "mo-chip" + (u ? " " + u : ""), t.hecho ? "Hecha" : textoFecha(t)));
    if (t.externo) chips.append(el("span", "mo-chip externo", "Le corresponde a: " + t.externo));
    chips.append(el("span", "mo-chip responsable", t.responsable ? "Responsable: " + t.responsable : "Sin responsable todavía"));
    if (!t.hecho && t.espera_de) chips.append(el("span", "mo-chip espera", "⏳ Esperando a: " + t.espera_de + (t.espera_volver ? " · volver a preguntar el " + H.fecha(t.espera_volver, { day: "numeric", month: "short" }) : "")));
    if (!t.hecho && (t.bloqueada_por || []).length) chips.append(el("span", "mo-chip bloqueada", "🔒 Bloqueada por: " + t.bloqueada_por.map((x) => "«" + x + "»").join(", ")));
    cuerpo.append(chips);
    if (t.hecho && t.hecho_en) cuerpo.append(el("p", "mo-quien", "✓ Cumplida el " + H.fechaHora(t.hecho_en, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) + (t.hecho_por ? " · la marcó " + t.hecho_por : "")));
    li.append(sello, cuerpo);
    return li;
  }

  function pintarSecciones() {
    const ul = $("secciones"); ul.textContent = "";
    seccionesEnOrden().forEach((s) => {
      const todas = tareas.filter((t) => t.seccion === s);
      const hechas = todas.filter((t) => t.hecho).length;
      const li = el("li", "mo-area");
      const fila1 = el("p", "mo-area-fila");
      fila1.append(el("span", null, s), el("span", "mo-cuenta", hechas + " de " + todas.length));
      const mini = el("div", "mo-mini"), lleno = el("i");
      lleno.style.width = (todas.length ? (hechas / todas.length) * 100 : 0) + "%";
      mini.append(lleno);
      li.append(fila1, mini);
      ul.append(li);
    });
  }

  function pintarRecientes() {
    const ol = $("recientes"); ol.textContent = "";
    if (!recientes.length) { ol.append(el("li", "mo-persona-dato", "Todavía no se ha cumplido ninguna tarea.")); return; }
    recientes.forEach((r) => {
      const li = el("li");
      li.append(el("strong", null, r.titulo));
      li.append(el("span", "mo-cuando", H.fechaHora(r.en, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) + (r.quien ? " · " + r.quien : "")));
      ol.append(li);
    });
  }

  function alDia(d) {
    $("al-dia").textContent = "Al día: " + H.fechaHora(d.al_dia, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  }

  function ponerFiltro(f) {
    filtro = f;
    document.querySelectorAll(".filtro").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filtro === f)));
    pintar();
  }

  function denegar() {
    $("loading").classList.add("hidden");
    $("app").classList.add("hidden");
    $("denegado").classList.remove("hidden");
  }

  async function iniciar() {
    let d = null;
    if (token || await window.AdminSiempre.soy()) { try { d = await cargar(); } catch (e) { d = null; } }
    if (!d) { denegar(); return; }
    $("loading").classList.add("hidden");
    $("app").classList.remove("hidden");
    $("para-quien").textContent = token ? "Enlace para: " + d.para + "." : "Lo ves porque administras la plataforma. Para compartirlo, crea un enlace en «Organización».";
    alDia(d);
    document.querySelectorAll(".filtro").forEach((b) => b.addEventListener("click", () => ponerFiltro(b.dataset.filtro)));
    let tq;
    $("buscar").addEventListener("input", () => { clearTimeout(tq); tq = setTimeout(pintar, 200); });
    ponerFiltro("todo");
    setInterval(async () => {
      if (document.hidden) return;
      try {
        const n = await cargar();
        if (!n) { denegar(); return; }   // apagaron el enlace
        alDia(n); pintar();
      } catch (e) { /* la próxima vez */ }
    }, 60000);
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
