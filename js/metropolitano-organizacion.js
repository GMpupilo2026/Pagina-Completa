/* El código de metropolitano-organizacion.html: la checklist del equipo
 * organizador del Torneo Metropolitano 2026.
 *
 * Quién entra lo decide la base: el equipo (metropolitano_equipo) y
 * administración. La página solo pinta; cada cambio es una función de la base
 * que valida y deja su línea en el historial:
 *   - metropolitano_tarea_marcar: cualquiera del equipo marca o desmarca.
 *   - metropolitano_tarea_nota: cualquiera escribe la nota de una tarea.
 *   - metropolitano_tarea_asignar: quien coordina asigna a cualquiera; los
 *     demás se toman una tarea sin responsable o sueltan la suya.
 *   - metropolitano_tarea_guardar: quien coordina crea, edita o archiva.
 *   - metropolitano_equipo_fijar / _quitar / _buscar: solo administración.
 * La lista se vuelve a leer cada minuto (si nadie está escribiendo), para ver
 * lo que marcan los demás.
 *
 * Ver «La organización del Metropolitano 2026» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const H = window.HoraCR;
  const INICIO = "2026-12-26";

  let tareas = [];
  let historial = [];
  let gente = {};          // id -> { nombre, coordina, es_admin, en_equipo, yo }
  let yo = null, coordino = false, soyAdmin = false;
  let filtro = "todo";
  const abiertas = { nota: new Set(), hist: new Set(), editar: new Set() };
  const seccionesCerradas = new Set();

  const plano = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const nombre = (id) => (id && gente[id] ? gente[id].nombre : id ? "Alguien que ya no está" : "");
  const corto = (id) => nombre(id).split(" ")[0];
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
  function boton(texto, clase, alHacer) {
    const b = el("button", clase || "text-sm font-semibold text-accent-700 dark:text-accent-300 underline underline-offset-2 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", texto);
    b.type = "button";
    b.addEventListener("click", alHacer);
    return b;
  }

  /* ---------------------------------------------------------------- datos */
  async function cargar() {
    const [r1, r2, r3] = await Promise.all([
      window.sb.rpc("metropolitano_equipo_ver"),
      window.sb.from("metropolitano_tareas").select("*").eq("activa", true).order("orden").range(0, 999),
      window.sb.from("metropolitano_tareas_historial").select("*").order("en", { ascending: false }).range(0, 999),
    ]);
    if (r1.error) throw r1.error;
    if (r2.error) throw r2.error;
    if (r3.error) throw r3.error;
    gente = {};
    (r1.data || []).forEach((p) => { gente[p.persona_id] = p; if (p.yo) yo = p.persona_id; });
    tareas = r2.data || [];
    historial = r3.data || [];
  }

  async function llamar(fn, args, listo) {
    $("estado").textContent = "Guardando…";
    const { error } = await window.sb.rpc(fn, args);
    if (error) {
      $("estado").textContent = "";
      window.Avisos.avisar(error.message || "No se pudo guardar.", { tipo: "error" });
      return false;
    }
    try { await cargar(); } catch (e) { /* se pinta lo que hay */ }
    pintar();
    $("estado").textContent = listo || "Guardado. Lo ve todo el equipo.";
    return true;
  }

  /* ---------------------------------------------------------------- urgencia */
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
    if (filtro === "mias" && t.responsable_id !== yo) return false;
    if (filtro === "libres" && (t.responsable_id || t.hecho)) return false;
    if (filtro === "urgentes" && !["vencida", "pronto"].includes(urgencia(t))) return false;
    if (filtro === "pendientes" && t.hecho) return false;
    if (filtro === "hechas" && !t.hecho) return false;
    const p = $("persona").value;
    if (p && t.responsable_id !== p && t.hecho_por !== p) return false;
    const q = plano($("buscar").value.trim());
    if (q && !plano([t.titulo, t.detalle, t.nota, t.seccion, nombre(t.responsable_id)].join(" ")).includes(q)) return false;
    return true;
  }

  /* ---------------------------------------------------------------- pintar */
  function pintar() {
    const foco = document.activeElement && document.activeElement.id;
    cifras();
    pintarPersonas();
    pintarLista();
    pintarEquipo();
    pintarActividad();
    if (foco && $(foco)) $(foco).focus();
  }

  function cifras() {
    const caja = $("cifras"); caja.textContent = "";
    const hechas = tareas.filter((t) => t.hecho).length;
    const pct = tareas.length ? Math.round((hechas / tareas.length) * 100) : 0;
    const urg = tareas.filter((t) => ["vencida", "pronto"].includes(urgencia(t))).length;
    const mias = tareas.filter((t) => t.responsable_id === yo && !t.hecho).length;
    const dias = Math.max(0, diasHasta(INICIO));
    [["Días para la ronda 1", String(dias)], ["Hecho", pct + " % (" + hechas + " de " + tareas.length + ")"],
      ["Urgentes o vencidas", String(urg)], ["Mis tareas por hacer", String(mias)]].forEach(([k, v]) => {
      const d = el("div", "bg-white dark:bg-brand-900 rounded-xl shadow p-3");
      d.append(el("p", "text-xs text-brand-500 dark:text-brand-300", k), el("p", "text-xl font-bold text-brand-800 dark:text-white tabular-nums", v));
      caja.append(d);
    });
  }

  function miembros() {
    return Object.values(gente).filter((p) => p.en_equipo).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }

  function pintarPersonas() {
    const sel = $("persona"), antes = sel.value;
    while (sel.options.length > 1) sel.remove(1);
    miembros().forEach((p) => { const o = el("option", null, p.nombre + (p.yo ? " (tú)" : "")); o.value = p.persona_id; sel.append(o); });
    sel.value = gente[antes] ? antes : "";
  }

  function pintarLista() {
    const caja = $("lista"); caja.textContent = "";
    const secciones = [];
    tareas.forEach((t) => { if (!secciones.includes(t.seccion)) secciones.push(t.seccion); });
    let visibles = 0;
    secciones.forEach((s, i) => {
      const todas = tareas.filter((t) => t.seccion === s);
      const muestra = todas.filter(pasa);
      if (!muestra.length) return;
      visibles += muestra.length;
      const hechas = todas.filter((t) => t.hecho).length;
      const det = el("details", "bg-white dark:bg-brand-900 rounded-2xl shadow-md");
      det.open = !seccionesCerradas.has(s) || filtro !== "todo" || !!$("buscar").value.trim() || !!$("persona").value;
      det.addEventListener("toggle", () => { if (det.open) seccionesCerradas.delete(s); else seccionesCerradas.add(s); });
      const sum = el("summary", "cursor-pointer p-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
      sum.append(el("h3", "font-serif text-lg font-bold text-brand-800 dark:text-white", s),
        el("span", "text-sm text-brand-600 dark:text-brand-300 tabular-nums", hechas + " de " + todas.length + " hechas"));
      const barra = el("div", "w-full h-1.5 rounded bg-brand-100 dark:bg-brand-800 overflow-hidden");
      const lleno = el("div", "h-full bg-green-700 dark:bg-green-500");
      lleno.style.width = (todas.length ? (hechas / todas.length) * 100 : 0) + "%";
      barra.append(lleno); sum.append(barra);
      det.append(sum);
      const ul = el("ul", "divide-y divide-brand-100 dark:divide-brand-800");
      ul.setAttribute("aria-label", s);
      muestra.forEach((t) => ul.append(fila(t)));
      det.append(ul);
      caja.append(det);
      det.dataset.seccion = String(i);
    });
    if (!visibles) caja.append(el("p", "bg-white dark:bg-brand-900 rounded-2xl shadow p-6 text-center text-brand-600 dark:text-brand-300",
      filtro === "mias" ? "No tienes tareas asignadas. Mira «Sin responsable» y tómate una." : "Ninguna tarea coincide con lo que elegiste."));
  }

  const CHIP = "inline-block text-xs font-semibold px-2 py-0.5 rounded-full ";
  const CHIPS = {
    vencida: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200",
    pronto: "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100",
    hecha: "bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-200",
    normal: "bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-100",
    plataforma: "bg-teal-100 text-teal-900 dark:bg-teal-900/50 dark:text-teal-100",
    responsable: "border border-brand-300 text-brand-800 dark:border-brand-600 dark:text-brand-100",
  };

  function fila(t) {
    const li = el("li", "p-4 flex gap-3");
    li.id = "tarea-" + t.id;
    const cb = el("input", "mt-1 w-5 h-5 shrink-0 accent-green-700 cursor-pointer");
    cb.type = "checkbox"; cb.id = "c-" + t.id; cb.checked = !!t.hecho;
    cb.addEventListener("change", () => {
      llamar("metropolitano_tarea_marcar", { p_id: t.id, p_hecho: cb.checked }, cb.checked ? "Marcada como hecha." : "Vuelve a estar pendiente.");
    });
    const cuerpo = el("div", "grow min-w-0 space-y-1");
    const lb = el("label", "font-semibold cursor-pointer " + (t.hecho ? "line-through text-brand-500 dark:text-brand-400" : "text-brand-800 dark:text-white"), t.titulo);
    lb.htmlFor = cb.id;
    cuerpo.append(lb);
    if (t.detalle) cuerpo.append(el("p", "text-sm text-brand-600 dark:text-brand-300", t.detalle));

    const chips = el("div", "flex flex-wrap gap-1.5 items-center");
    const u = urgencia(t);
    chips.append(el("span", CHIP + (CHIPS[u] || CHIPS.normal), t.hecho ? "Hecha" : textoFecha(t)));
    if (t.plataforma) chips.append(el("span", CHIP + CHIPS.plataforma, "En la plataforma"));
    chips.append(el("span", CHIP + CHIPS.responsable, t.responsable_id ? "Responsable: " + nombre(t.responsable_id) + (t.responsable_id === yo ? " (tú)" : "") : "Sin responsable"));
    cuerpo.append(chips);
    if (t.hecho && t.hecho_por) cuerpo.append(el("p", "text-xs text-green-800 dark:text-green-300", "✓ La marcó " + nombre(t.hecho_por) + " el " + H.fechaHora(t.hecho_en, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })));
    if (t.nota && !abiertas.nota.has(t.id)) cuerpo.append(el("p", "text-sm bg-brand-50 dark:bg-brand-950 rounded-lg px-3 py-2 whitespace-pre-line", "Nota: " + t.nota));

    // Las acciones
    const acc = el("div", "flex flex-wrap items-center gap-x-4 gap-y-2 pt-1");
    if (coordino) {
      const id = "resp-" + t.id;
      const lab = el("label", "text-sm flex items-center gap-2");
      lab.htmlFor = id;
      lab.append(el("span", "text-brand-600 dark:text-brand-300", "Asignar a"));
      const sel = el("select", "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
      sel.id = id;
      const o0 = el("option", null, "Sin responsable"); o0.value = ""; sel.append(o0);
      miembros().forEach((p) => { const o = el("option", null, p.nombre + (p.yo ? " (tú)" : "")); o.value = p.persona_id; sel.append(o); });
      sel.value = t.responsable_id || "";
      sel.addEventListener("change", () => llamar("metropolitano_tarea_asignar", { p_id: t.id, p_persona: sel.value || null },
        sel.value ? "Asignada a " + nombre(sel.value) + "." : "Quedó sin responsable."));
      lab.append(sel); acc.append(lab);
    } else if (!t.responsable_id && !t.hecho) {
      acc.append(boton("Me encargo yo", null, () => llamar("metropolitano_tarea_asignar", { p_id: t.id, p_persona: yo }, "Ahora es tuya.")));
    } else if (t.responsable_id === yo) {
      acc.append(boton("Soltar esta tarea", null, () => llamar("metropolitano_tarea_asignar", { p_id: t.id, p_persona: null }, "La soltaste: quedó sin responsable.")));
    }
    const bNota = boton(abiertas.nota.has(t.id) ? "Cerrar la nota" : t.nota ? "Cambiar la nota" : "Escribir una nota", null, () => alternar("nota", t.id));
    bNota.id = "bn-" + t.id; bNota.setAttribute("aria-expanded", String(abiertas.nota.has(t.id)));
    acc.append(bNota);
    const suyos = historial.filter((h) => h.tarea_id === t.id);
    const bHist = boton(abiertas.hist.has(t.id) ? "Cerrar el historial" : "Historial (" + suyos.length + ")", null, () => alternar("hist", t.id));
    bHist.id = "bh-" + t.id; bHist.setAttribute("aria-expanded", String(abiertas.hist.has(t.id)));
    acc.append(bHist);
    if (coordino) {
      const bEd = boton(abiertas.editar.has(t.id) ? "Cerrar" : "Editar", null, () => alternar("editar", t.id));
      bEd.id = "be-" + t.id; bEd.setAttribute("aria-expanded", String(abiertas.editar.has(t.id)));
      acc.append(bEd);
    }
    cuerpo.append(acc);

    if (abiertas.nota.has(t.id)) cuerpo.append(formNota(t));
    if (abiertas.hist.has(t.id)) cuerpo.append(listaHistorial(suyos, false));
    if (abiertas.editar.has(t.id)) cuerpo.append(formTarea(t));

    li.append(cb, cuerpo);
    return li;
  }

  function alternar(que, id) {
    if (abiertas[que].has(id)) abiertas[que].delete(id); else abiertas[que].add(id);
    pintar();
  }

  function campo(etiqueta, control) {
    const l = el("label", "block text-sm space-y-1");
    l.append(el("span", "block font-semibold", etiqueta), control);
    return l;
  }
  const CAJA = "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
  const PRIMARIO = "bg-brand-800 hover:bg-brand-700 text-white font-semibold px-4 py-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

  function formNota(t) {
    const f = el("form", "space-y-2 pt-2");
    const ta = el("textarea", CAJA); ta.id = "nota-" + t.id; ta.rows = 3; ta.maxLength = 1000; ta.value = t.nota || "";
    f.append(campo("Nota (la ve todo el equipo)", ta));
    const b = el("button", PRIMARIO, "Guardar la nota"); b.type = "submit";
    f.append(b);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      abiertas.nota.delete(t.id);
      if (!(await llamar("metropolitano_tarea_nota", { p_id: t.id, p_nota: ta.value }, "Nota guardada."))) abiertas.nota.add(t.id);
    });
    setTimeout(() => ta.focus(), 0);
    return f;
  }

  const VERBO = { creo: "creó la tarea", marco: "la marcó como hecha", desmarco: "la volvió a dejar pendiente", asigno: "se la asignó a", solto: "la dejó sin responsable",
    tomo: "se encargó de ella", nota: "escribió una nota", edito: "la editó", archivo: "la archivó", reactivo: "la volvió a activar" };

  function listaHistorial(lineas, conTarea) {
    const ol = el("ol", conTarea ? "space-y-2" : "space-y-1 pt-2 text-sm border-l-2 border-brand-200 dark:border-brand-700 pl-3");
    if (!lineas.length) { ol.append(el("li", "text-brand-500 dark:text-brand-300", "Todavía nadie ha tocado esta tarea.")); return ol; }
    lineas.forEach((h) => {
      const li = el("li", "text-brand-700 dark:text-brand-200");
      const t = conTarea ? tareas.find((x) => x.id === h.tarea_id) : null;
      li.append(el("strong", null, nombre(h.persona_id)), document.createTextNode(" " + VERBO[h.accion] + (h.accion === "asigno" && h.detalle ? " " + h.detalle : "")));
      if (t) li.append(document.createTextNode(": «" + t.titulo + "»"));
      if (h.accion === "nota" && h.detalle && !conTarea) li.append(el("span", "block text-brand-600 dark:text-brand-300 whitespace-pre-line", "«" + h.detalle + "»"));
      li.append(el("span", "block text-xs text-brand-500 dark:text-brand-400", H.fechaHora(h.en, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })));
      ol.append(li);
    });
    return ol;
  }

  /* ---------------------------------------------------------------- crear y editar (quien coordina) */
  function formTarea(t) {
    const nueva = !t;
    const pref = nueva ? "n-" : "e-" + t.id + "-";
    const f = el("form", "space-y-3 pt-3 grid");
    const tit = el("input", CAJA); tit.id = pref + "titulo"; tit.maxLength = 300; tit.required = true; tit.value = t ? t.titulo : "";
    const det = el("textarea", CAJA); det.id = pref + "detalle"; det.rows = 2; det.maxLength = 1000; det.value = t ? t.detalle || "" : "";
    const sec = el("input", CAJA); sec.id = pref + "seccion"; sec.maxLength = 80; sec.required = true; sec.value = t ? t.seccion : "";
    sec.setAttribute("list", "lista-secciones");
    const para = el("input", CAJA); para.id = pref + "para"; para.type = "date"; para.value = t && t.para ? t.para : "";
    const plat = el("input", "w-4 h-4 accent-green-700"); plat.type = "checkbox"; plat.id = pref + "plataforma"; plat.checked = !!(t && t.plataforma);
    const lp = el("label", "flex items-center gap-2 text-sm"); lp.append(plat, document.createTextNode("Ya está construida en la plataforma"));
    f.append(campo("Tarea", tit), campo("Detalle (opcional)", det), campo("Sección", sec), campo("Fecha límite", para), lp);
    const dl = el("datalist"); dl.id = "lista-secciones";
    [...new Set(tareas.map((x) => x.seccion))].forEach((s) => { const o = el("option"); o.value = s; dl.append(o); });
    f.append(dl);
    const fila2 = el("div", "flex flex-wrap gap-3 items-center");
    const b = el("button", PRIMARIO, nueva ? "Agregar la tarea" : "Guardar los cambios"); b.type = "submit";
    fila2.append(b);
    if (!nueva) fila2.append(boton("Archivar esta tarea", "text-sm font-semibold text-red-800 dark:text-red-300 underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", async () => {
      const ok = await window.Avisos.confirmar("«" + t.titulo + "» deja de verse en la lista. Su historial se guarda.", { titulo: "Archivar la tarea", aceptar: "Archivar", peligro: true });
      if (ok) { abiertas.editar.delete(t.id); llamar("metropolitano_tarea_guardar", { p: { id: t.id, seccion: t.seccion, titulo: t.titulo, detalle: t.detalle, para: t.para, plataforma: t.plataforma, activa: false } }, "Tarea archivada."); }
    }));
    f.append(fila2);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const p = { seccion: sec.value, titulo: tit.value, detalle: det.value, para: para.value || null, plataforma: plat.checked, activa: true };
      if (!nueva) p.id = t.id;
      if (nueva) {
        if (await llamar("metropolitano_tarea_guardar", { p }, "Tarea agregada.")) cerrarNueva();
      } else {
        abiertas.editar.delete(t.id);
        if (!(await llamar("metropolitano_tarea_guardar", { p }, "Cambios guardados."))) abiertas.editar.add(t.id);
      }
    });
    return f;
  }

  function cerrarNueva() {
    $("form-nueva").classList.add("hidden"); $("form-nueva").textContent = "";
    $("nueva").setAttribute("aria-expanded", "false");
  }

  /* ---------------------------------------------------------------- el equipo */
  function pintarEquipo() {
    const ul = $("equipo"); ul.textContent = "";
    const hace7 = Date.now() - 7 * 86400000;
    miembros().forEach((p) => {
      const li = el("li", "space-y-1");
      const cab = el("p", "font-semibold text-brand-800 dark:text-white");
      cab.textContent = p.nombre + (p.yo ? " (tú)" : "");
      if (p.coordina) cab.append(el("span", CHIP + CHIPS.normal + " ml-2", p.es_admin ? "Administra" : "Coordina"));
      const asign = tareas.filter((t) => t.responsable_id === p.persona_id);
      const pend = asign.filter((t) => !t.hecho).length;
      const marco = tareas.filter((t) => t.hecho_por === p.persona_id).length;
      const suyos = historial.filter((h) => h.persona_id === p.persona_id);
      const semana = suyos.filter((h) => new Date(h.en).getTime() >= hace7).length;
      li.append(cab, el("p", "text-sm text-brand-600 dark:text-brand-300",
        pend + (pend === 1 ? " por hacer" : " por hacer") + " · " + marco + (marco === 1 ? " marcada" : " marcadas") + " · " + semana + (semana === 1 ? " cambio" : " cambios") + " esta semana"));
      if (suyos[0]) li.append(el("p", "text-xs text-brand-500 dark:text-brand-400", "Lo último: " + H.fechaHora(suyos[0].en, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })));
      const acc = el("div", "flex flex-wrap gap-3");
      acc.append(boton("Ver sus tareas", null, () => { $("persona").value = p.persona_id; ponerFiltro("todo"); }));
      if (soyAdmin && !p.es_admin) {
        acc.append(boton(p.coordina ? "Quitar «coordina»" : "Que coordine", null, () =>
          llamar("metropolitano_equipo_fijar", { p_persona: p.persona_id, p_coordina: !p.coordina }, p.coordina ? corto(p.persona_id) + " ya no asigna tareas." : corto(p.persona_id) + " ahora asigna y crea tareas.")));
        acc.append(boton("Sacar del equipo", "text-sm font-semibold text-red-800 dark:text-red-300 underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", async () => {
          const ok = await window.Avisos.confirmar(p.nombre + " deja de ver esta página. Lo que marcó y su historial se quedan; sus tareas sin hacer quedan sin responsable.", { titulo: "Sacar del equipo", aceptar: "Sacar del equipo", peligro: true });
          if (ok) llamar("metropolitano_equipo_quitar", { p_persona: p.persona_id }, p.nombre + " ya no es del equipo.");
        }));
      }
      li.append(acc);
      ul.append(li);
    });
  }

  let tBusca;
  async function buscarPersona() {
    const ul = $("encontrados"); ul.textContent = "";
    const q = $("buscar-persona").value.trim();
    if (q.length < 2) return;
    const { data, error } = await window.sb.rpc("metropolitano_equipo_buscar", { p_texto: q });
    if (error) { ul.append(el("li", "text-sm text-red-800 dark:text-red-300", error.message)); return; }
    const fuera = (data || []).filter((p) => !(gente[p.persona_id] && gente[p.persona_id].en_equipo));
    if (!fuera.length) { ul.append(el("li", "text-sm text-brand-500 dark:text-brand-300", "No hay más cuentas de profesor con ese nombre.")); return; }
    fuera.forEach((p) => {
      const li = el("li", "flex items-center justify-between gap-2 text-sm");
      li.append(el("span", null, p.nombre));
      li.append(boton("Agregar", null, async () => {
        if (await llamar("metropolitano_equipo_fijar", { p_persona: p.persona_id, p_coordina: false }, p.nombre + " ya es del equipo.")) {
          $("buscar-persona").value = ""; ul.textContent = "";
        }
      }));
      ul.append(li);
    });
  }

  function pintarActividad() {
    const ol = $("actividad"); ol.textContent = "";
    ol.append(...listaHistorial(historial.slice(0, 25), true).childNodes);
  }

  /* ---------------------------------------------------------------- controles */
  function ponerFiltro(f) {
    filtro = f;
    document.querySelectorAll(".filtro").forEach((b) => {
      const on = b.dataset.filtro === f;
      b.setAttribute("aria-pressed", String(on));
      b.classList.toggle("bg-brand-800", on); b.classList.toggle("text-white", on);
    });
    pintar();
  }

  function escribiendo() {
    const a = document.activeElement;
    return (a && /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) && a.type !== "checkbox") || abiertas.nota.size || abiertas.editar.size || !$("form-nueva").classList.contains("hidden");
  }

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    const session = data.session;
    if (!session) { window.location.href = "login.html"; return; }
    try { await cargar(); } catch (e) {
      $("loading").classList.add("hidden");
      $("denegado").classList.remove("hidden");
      return;
    }
    const mio = gente[yo] || {};
    coordino = !!mio.coordina; soyAdmin = !!mio.es_admin;
    $("loading").classList.add("hidden");
    $("app").classList.remove("hidden");
    $("quien-soy").textContent = "Entraste como " + (mio.nombre || "parte del equipo") + (soyAdmin ? ": administras, así que asignas tareas y armas el equipo." : coordino ? ": coordinas, así que asignas y creas tareas." : ". Toma las tareas que vayas a hacer con «Me encargo yo».");
    if (coordino) {
      $("nueva").classList.remove("hidden");
      $("nueva").addEventListener("click", () => {
        const f = $("form-nueva");
        if (!f.classList.contains("hidden")) { cerrarNueva(); return; }
        f.classList.remove("hidden"); f.textContent = "";
        f.append(...formTarea(null).childNodes);
        $("nueva").setAttribute("aria-expanded", "true");
        $("n-titulo").focus();
      });
      $("form-nueva").addEventListener("submit", async (e) => {
        e.preventDefault();
        const p = { seccion: $("n-seccion").value, titulo: $("n-titulo").value, detalle: $("n-detalle").value, para: $("n-para").value || null, plataforma: $("n-plataforma").checked, activa: true };
        if (await llamar("metropolitano_tarea_guardar", { p }, "Tarea agregada.")) cerrarNueva();
      });
    }
    if (soyAdmin) {
      $("form-equipo").classList.remove("hidden");
      $("form-equipo").addEventListener("submit", (e) => e.preventDefault());
      $("buscar-persona").addEventListener("input", () => { clearTimeout(tBusca); tBusca = setTimeout(buscarPersona, 300); });
    }
    document.querySelectorAll(".filtro").forEach((b) => b.addEventListener("click", () => ponerFiltro(b.dataset.filtro)));
    $("persona").addEventListener("change", pintar);
    let tq;
    $("buscar").addEventListener("input", () => { clearTimeout(tq); tq = setTimeout(pintar, 200); });
    ponerFiltro("todo");
    setInterval(async () => {
      if (document.hidden || escribiendo()) return;
      try { await cargar(); pintar(); } catch (e) { /* la próxima vez */ }
    }, 60000);
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
