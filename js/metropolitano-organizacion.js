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
 * El aspecto (la franja azul marino de las bases, los chips por urgencia) va
 * en css/metropolitano-organizacion.css, con las clases mo-*.
 *
 * Ver «La organización del Metropolitano 2026» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const H = window.HoraCR;
  const INICIO = "2026-12-26";
  /* El modo widget (…/metropolitano-organizacion?widget): la ventanita del
     escritorio con solo lo que falta, por fecha, lo que vence primero arriba.
     La misma página y los mismos datos: el CSS esconde el resto. */
  const WIDGET = new URLSearchParams(location.search).has("widget");
  if (WIDGET) document.documentElement.classList.add("mo-widget");

  let tareas = [];
  let historial = [];
  let adjuntos = [];       // los archivos de cada tarea (bucket metropolitano-organizacion)
  let inscritos = [];      // jugadores por torneo (metropolitano_org_inscritos)
  const BUCKET = "metropolitano-organizacion";
  let gente = {};          // id -> { nombre, coordina, es_admin, en_equipo, yo }
  let yo = null, coordino = false, soyAdmin = false;
  let filtro = "todo";
  const abiertas = { nota: new Set(), hist: new Set(), editar: new Set(), otros: new Set(), adj: new Set() };
  let subiendo = false;
  const seccionesCerradas = new Set();

  /* A quién de AFUERA del equipo le corresponde una tarea: solo un registro
     (esas áreas no entran a la página). Las mismas claves que la base
     (metropolitano_tarea_externo). «Otros» lleva su nombre escrito. */
  const EXTERNOS = { tesoreria: "Tesorería", elo: "Elo", admin_fca: "Administrador FCA", otros: "Otros" };
  const nombreExterno = (t) => (t.externo === "otros" ? t.externo_detalle || "Otros" : EXTERNOS[t.externo] || "");
  // Cada encargado de afuera que se ve en el filtro y en «Fuera del equipo»:
  // los tres fijos y cada «Otros» por su nombre.
  const claveExterno = (t) => (t.externo === "otros" ? "otros:" + (t.externo_detalle || "") : t.externo);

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
    const b = el("button", clase || "mo-enlace", texto);
    b.type = "button";
    b.addEventListener("click", alHacer);
    return b;
  }

  /* ---------------------------------------------------------------- datos */
  async function cargar() {
    const [r1, r2, r3, r4, r5] = await Promise.all([
      window.sb.rpc("metropolitano_equipo_ver"),
      window.sb.from("metropolitano_tareas").select("*").eq("activa", true).order("orden").range(0, 999),
      window.sb.from("metropolitano_tareas_historial").select("*").order("en", { ascending: false }).range(0, 999),
      window.sb.from("metropolitano_tareas_adjuntos").select("*").order("subido_en").range(0, 999),
      window.sb.rpc("metropolitano_org_inscritos"),
    ]);
    if (r1.error) throw r1.error;
    if (r2.error) throw r2.error;
    if (r3.error) throw r3.error;
    // Los archivos y los inscritos no tumban la página: sin ellos, se ve el resto.
    adjuntos = r4.error ? [] : r4.data || [];
    inscritos = r5.error ? [] : r5.data || [];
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
    if (p && p.startsWith("ext:")) { if (!t.externo || claveExterno(t) !== p.slice(4)) return false; }
    else if (p && t.responsable_id !== p && t.hecho_por !== p) return false;
    const q = plano($("buscar").value.trim());
    if (q && !plano([t.titulo, t.detalle, t.nota, t.seccion, nombre(t.responsable_id), nombreExterno(t)].join(" ")).includes(q)) return false;
    return true;
  }

  /* ---------------------------------------------------------------- pintar */
  function pintar() {
    const foco = document.activeElement && document.activeElement.id;
    cifras();
    pintarPersonas();
    pintarLista();
    pintarEquipo();
    pintarExternos();
    pintarInscritos();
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
    [[String(dias), "días para la ronda 1"], [pct + " %", "hecho (" + hechas + " de " + tareas.length + ")"],
      [String(urg), "urgentes o vencidas"], [String(mias), "mis tareas por hacer"]].forEach(([v, k]) => {
      const d = el("div", "mo-cifra");
      d.append(el("b", null, v), el("span", null, k));
      caja.append(d);
    });
    const b = $("barra");
    b.setAttribute("aria-valuenow", String(pct));
    b.firstElementChild.style.width = pct + "%";
  }

  function miembros() {
    return Object.values(gente).filter((p) => p.en_equipo).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }

  function pintarPersonas() {
    const sel = $("persona"), antes = sel.value;
    while (sel.options.length > 1) sel.remove(1);
    while (sel.querySelector("optgroup")) sel.querySelector("optgroup").remove();
    const g1 = el("optgroup"); g1.label = "Del equipo";
    miembros().forEach((p) => { const o = el("option", null, p.nombre + (p.yo ? " (tú)" : "")); o.value = p.persona_id; g1.append(o); });
    sel.append(g1);
    const ext = externosConTareas();
    if (ext.length) {
      const g2 = el("optgroup"); g2.label = "Le corresponde a (fuera del equipo)";
      ext.forEach((x) => { const o = el("option", null, x.nombre); o.value = "ext:" + x.clave; g2.append(o); });
      sel.append(g2);
    }
    sel.value = [...sel.options].some((o) => o.value === antes) ? antes : "";
  }

  // Los encargados de afuera que tienen alguna tarea, en el orden de EXTERNOS
  // y los «Otros» por nombre.
  function externosConTareas() {
    const vistos = new Map();
    tareas.filter((t) => t.externo).forEach((t) => { const k = claveExterno(t); if (!vistos.has(k)) vistos.set(k, { clave: k, nombre: nombreExterno(t), externo: t.externo }); });
    const orden = Object.keys(EXTERNOS);
    return [...vistos.values()].sort((a, b) => orden.indexOf(a.externo) - orden.indexOf(b.externo) || a.nombre.localeCompare(b.nombre, "es"));
  }

  // Lo que falta, por fecha (sin fecha al final): la lista del widget.
  function pintarWidget() {
    const caja = $("lista"); caja.textContent = "";
    const lista = tareas.filter((t) => !t.hecho && pasa(t))
      .sort((a, b) => (a.para || "9999").localeCompare(b.para || "9999") || a.orden - b.orden);
    if (!lista.length) { caja.append(el("p", "mo-panel mo-vacio", filtro === "mias" ? "No tienes tareas pendientes." : "No queda nada pendiente aquí.")); return; }
    const ul = el("ul", "mo-items mo-panel mo-widget-lista");
    ul.setAttribute("aria-label", "Pendientes, lo que vence primero arriba");
    lista.forEach((t) => {
      const li = el("li", "mo-item mo-widget-item");
      li.id = "tarea-" + t.id;
      const cb = el("input"); cb.type = "checkbox"; cb.id = "c-" + t.id;
      cb.addEventListener("change", () => llamar("metropolitano_tarea_marcar", { p_id: t.id, p_hecho: cb.checked }, "Marcada como hecha."));
      const cuerpo = el("div", "mo-txt");
      const lb = el("label", null, t.titulo); lb.htmlFor = cb.id;
      const chips = el("div", "mo-chips");
      const u = urgencia(t);
      chips.append(el("span", "mo-chip" + (u ? " " + u : ""), textoFecha(t)));
      if (t.externo) chips.append(el("span", "mo-chip externo", nombreExterno(t)));
      chips.append(el("span", "mo-chip responsable", t.responsable_id ? corto(t.responsable_id) + (t.responsable_id === yo ? " (tú)" : "") : "Sin responsable"));
      cuerpo.append(lb, chips);
      li.append(cb, cuerpo);
      ul.append(li);
    });
    caja.append(ul);
  }

  function pintarLista() {
    if (WIDGET) { pintarWidget(); return; }
    const caja = $("lista"); caja.textContent = "";
    const secciones = [];
    tareas.forEach((t) => { if (!secciones.includes(t.seccion)) secciones.push(t.seccion); });
    let visibles = 0;
    secciones.forEach((s) => {
      const todas = tareas.filter((t) => t.seccion === s);
      const muestra = todas.filter(pasa);
      if (!muestra.length) return;
      visibles += muestra.length;
      const hechas = todas.filter((t) => t.hecho).length;
      const det = el("details", "mo-sec mo-panel");
      det.open = !seccionesCerradas.has(s) || filtro !== "todo" || !!$("buscar").value.trim() || !!$("persona").value;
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
    if (!visibles) caja.append(el("p", "mo-panel mo-vacio",
      filtro === "mias" ? "No tienes tareas asignadas. Mira «Sin responsable» y tómate una." : "Ninguna tarea coincide con lo que elegiste."));
  }

  function fila(t) {
    const li = el("li", "mo-item" + (t.hecho ? " mo-hecha" : ""));
    li.id = "tarea-" + t.id;
    const cb = el("input");
    cb.type = "checkbox"; cb.id = "c-" + t.id; cb.checked = !!t.hecho;
    cb.addEventListener("change", () => {
      llamar("metropolitano_tarea_marcar", { p_id: t.id, p_hecho: cb.checked }, cb.checked ? "Marcada como hecha." : "Vuelve a estar pendiente.");
    });
    const cuerpo = el("div", "mo-txt");
    const lb = el("label", null, t.titulo);
    lb.htmlFor = cb.id;
    cuerpo.append(lb);
    if (t.detalle) cuerpo.append(el("p", "mo-det", t.detalle));

    const chips = el("div", "mo-chips");
    const u = urgencia(t);
    chips.append(el("span", "mo-chip" + (u ? " " + u : ""), t.hecho ? "Hecha" : textoFecha(t)));
    if (t.plataforma) chips.append(el("span", "mo-chip plataforma", "En la plataforma"));
    if (t.externo) chips.append(el("span", "mo-chip externo", "Le corresponde a: " + nombreExterno(t)));
    const archivos = adjuntos.filter((a) => a.tarea_id === t.id);
    if (archivos.length) chips.append(el("span", "mo-chip adjuntos", "📎 " + archivos.length + (archivos.length === 1 ? " archivo" : " archivos")));
    chips.append(el("span", "mo-chip responsable", t.responsable_id ? "Responsable: " + nombre(t.responsable_id) + (t.responsable_id === yo ? " (tú)" : "") : "Sin responsable"));
    cuerpo.append(chips);
    if (t.hecho && t.hecho_por) cuerpo.append(el("p", "mo-quien", "✓ La marcó " + nombre(t.hecho_por) + " el " + H.fechaHora(t.hecho_en, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })));
    if (t.nota && !abiertas.nota.has(t.id)) cuerpo.append(el("p", "mo-nota", "Nota: " + t.nota));

    // Las acciones
    const acc = el("div", "mo-acciones");
    if (coordino) {
      const id = "resp-" + t.id;
      const lab = el("label", "mo-asignar");
      lab.htmlFor = id;
      lab.append(el("span", null, "Asignar a"));
      const sel = el("select");
      sel.id = id;
      const o0 = el("option", null, "Sin responsable"); o0.value = ""; sel.append(o0);
      miembros().forEach((p) => { const o = el("option", null, p.nombre + (p.yo ? " (tú)" : "")); o.value = p.persona_id; sel.append(o); });
      sel.value = t.responsable_id || "";
      sel.addEventListener("change", () => llamar("metropolitano_tarea_asignar", { p_id: t.id, p_persona: sel.value || null },
        sel.value ? "Asignada a " + nombre(sel.value) + "." : "Quedó sin responsable."));
      lab.append(sel); acc.append(lab);
      // A quién de afuera le corresponde (Tesorería, Elo…): solo un registro.
      const idx = "ext-" + t.id;
      const labx = el("label", "mo-asignar");
      labx.htmlFor = idx;
      labx.append(el("span", null, "Le corresponde a"));
      const selx = el("select");
      selx.id = idx;
      const x0 = el("option", null, "Nadie de afuera"); x0.value = ""; selx.append(x0);
      Object.entries(EXTERNOS).forEach(([k, v]) => { const o = el("option", null, k === "otros" ? "Otros…" : v); o.value = k; selx.append(o); });
      selx.value = abiertas.otros.has(t.id) ? "otros" : t.externo || "";
      selx.addEventListener("change", () => {
        if (selx.value === "otros") { abiertas.otros.add(t.id); pintar(); if ($("otro-" + t.id)) $("otro-" + t.id).focus(); return; }
        abiertas.otros.delete(t.id);
        llamar("metropolitano_tarea_externo", { p_id: t.id, p_externo: selx.value || null, p_detalle: null },
          selx.value ? "Le corresponde a " + EXTERNOS[selx.value] + "." : "Ya no le corresponde a nadie de afuera.");
      });
      labx.append(selx); acc.append(labx);
    } else if (!t.responsable_id && !t.hecho) {
      acc.append(boton("Me encargo yo", null, () => llamar("metropolitano_tarea_asignar", { p_id: t.id, p_persona: yo }, "Ahora es tuya.")));
    } else if (t.responsable_id === yo) {
      acc.append(boton("Soltar esta tarea", null, () => llamar("metropolitano_tarea_asignar", { p_id: t.id, p_persona: null }, "La soltaste: quedó sin responsable.")));
    }
    const bNota = boton(abiertas.nota.has(t.id) ? "Cerrar la nota" : t.nota ? "Cambiar la nota" : "Escribir una nota", null, () => alternar("nota", t.id));
    bNota.id = "bn-" + t.id; bNota.setAttribute("aria-expanded", String(abiertas.nota.has(t.id)));
    acc.append(bNota);
    const bAdj = boton(abiertas.adj.has(t.id) ? "Cerrar los archivos" : "Archivos (" + archivos.length + ")", null, () => alternar("adj", t.id));
    bAdj.id = "ba-" + t.id; bAdj.setAttribute("aria-expanded", String(abiertas.adj.has(t.id)));
    acc.append(bAdj);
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

    if (coordino && abiertas.otros.has(t.id)) cuerpo.append(formOtros(t));
    if (abiertas.nota.has(t.id)) cuerpo.append(formNota(t));
    if (abiertas.adj.has(t.id)) cuerpo.append(listaAdjuntos(t, archivos));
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
    const l = el("label", "mo-campo");
    l.append(el("span", null, etiqueta), control);
    return l;
  }

  // «Otros»: a quién de afuera le corresponde, escrito (ICODER, Cruz Roja…).
  function formOtros(t) {
    const f = el("form", "mo-form");
    const inp = el("input", "mo-caja"); inp.id = "otro-" + t.id; inp.maxLength = 80; inp.required = true;
    inp.placeholder = "Por ejemplo: ICODER, Cruz Roja, Estadio Nacional";
    inp.value = t.externo === "otros" ? t.externo_detalle || "" : "";
    f.append(campo("¿A quién le corresponde?", inp));
    const fila2 = el("div", "mo-acciones");
    const b = el("button", "mo-primario", "Guardar"); b.type = "submit";
    fila2.append(b, boton("Cancelar", null, () => { abiertas.otros.delete(t.id); pintar(); }));
    f.append(fila2);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (await llamar("metropolitano_tarea_externo", { p_id: t.id, p_externo: "otros", p_detalle: inp.value }, "Le corresponde a " + inp.value.trim() + ".")) {
        abiertas.otros.delete(t.id); pintar();
      }
    });
    return f;
  }

  /* Los archivos de una tarea: cada uno con quién lo subió y cuándo, para
     abrirlo o descargarlo (se enseña como blob:, js/adjuntos.js), y «Quitar»
     para quien lo subió o quien coordina. Abajo, para adjuntar más: foto, PDF,
     Word o Excel de hasta 10 MB (la foto del celular se achica antes). */
  const bajar = async (ruta) => { const { data, error } = await window.sb.storage.from(BUCKET).download(ruta); if (error) throw error; return data; };
  function listaAdjuntos(t, archivos) {
    const caja = el("div", "mo-adjuntos");
    if (!archivos.length) caja.append(el("p", "mo-persona-dato", "Todavía no tiene archivos."));
    const ul = el("ul", "mo-adj-lista");
    archivos.forEach((a) => {
      const li = el("li", "mo-adj");
      li.append(window.Adjuntos.celda([a.ruta], bajar, t.titulo));
      const dato = el("div", "mo-adj-dato");
      dato.append(el("span", "mo-adj-nombre", a.nombre),
        el("span", "mo-cuando", "Lo subió " + nombre(a.subido_por) + " el " + H.fechaHora(a.subido_en, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })));
      if (a.subido_por === yo || coordino) {
        const q = boton("Quitar", "mo-enlace mo-peligro", async () => {
          const ok = await window.Avisos.confirmar("«" + a.nombre + "» deja de estar en la tarea y se borra.", { titulo: "Quitar el archivo", aceptar: "Quitar el archivo", peligro: true });
          if (!ok) return;
          const { data: ruta, error } = await window.sb.rpc("metropolitano_adjunto_quitar", { p_id: a.id });
          if (error) { window.Avisos.avisar(error.message, { tipo: "error" }); return; }
          await window.sb.storage.from(BUCKET).remove([ruta]);
          try { await cargar(); } catch (e) { /* se pinta lo que hay */ }
          pintar();
          $("estado").textContent = "Archivo quitado.";
        });
        q.setAttribute("aria-label", "Quitar el archivo " + a.nombre);
        dato.append(q);
      }
      li.append(dato);
      ul.append(li);
    });
    caja.append(ul);
    const id = "adj-" + t.id;
    const lab = el("label", "mo-adj-subir");
    lab.htmlFor = id;
    lab.append(el("span", null, "📎 Adjuntar una foto o un documento"));
    const inp = el("input"); inp.type = "file"; inp.id = id; inp.multiple = true; inp.accept = window.Adjuntos.aceptar(false);
    inp.className = "mo-adj-input";
    inp.addEventListener("change", () => subirArchivos(t, [...inp.files]));
    lab.append(inp);
    caja.append(lab, el("p", "mo-persona-dato", "Foto, PDF, Word o Excel, de 10 MB como máximo. Los ve todo el equipo."));
    return caja;
  }

  async function subirArchivos(t, lista) {
    if (!lista.length) return;
    subiendo = true;
    let listos = 0;
    for (const archivo of lista) {
      $("estado").textContent = "Subiendo «" + archivo.name + "»…";
      try {
        const p = await window.Adjuntos.preparar(archivo, false);
        const id = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
        const ruta = t.id + "/" + id + "/" + p.nombre;
        const st = window.sb.storage.from(BUCKET);
        const up = await st.upload(ruta, p.blob, { contentType: p.tipo, upsert: false });
        if (up.error) throw new Error("No se pudo subir «" + archivo.name + "»: " + up.error.message);
        const { error } = await window.sb.rpc("metropolitano_adjunto_agregar", { p_tarea: t.id, p_ruta: ruta, p_bytes: p.blob.size });
        if (error) { await st.remove([ruta]); throw new Error(error.message); }
        listos += 1;
      } catch (e) {
        window.Avisos.avisar(e.message || "No se pudo subir el archivo.", { tipo: "error" });
      }
    }
    subiendo = false;
    try { await cargar(); } catch (e) { /* se pinta lo que hay */ }
    pintar();
    $("estado").textContent = listos ? (listos === 1 ? "Archivo adjuntado. Lo ve todo el equipo." : listos + " archivos adjuntados. Los ve todo el equipo.") : "";
  }

  function formNota(t) {
    const f = el("form", "mo-form");
    const ta = el("textarea", "mo-caja"); ta.id = "nota-" + t.id; ta.rows = 3; ta.maxLength = 1000; ta.value = t.nota || "";
    f.append(campo("Nota (la ve todo el equipo)", ta));
    const b = el("button", "mo-primario", "Guardar la nota"); b.type = "submit";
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
    tomo: "se encargó de ella", nota: "escribió una nota", edito: "la editó", archivo: "la archivó", reactivo: "la volvió a activar",
    externo: "anotó que le corresponde a", adjunto: "adjuntó", quito_adjunto: "quitó el archivo" };
  // Lo que va después del verbo: a quién se asignó o a quién de afuera le corresponde.
  function complemento(h) {
    if (h.accion === "asigno" && h.detalle) return " " + h.detalle;
    if ((h.accion === "adjunto" || h.accion === "quito_adjunto") && h.detalle) return " «" + h.detalle + "»";
    if (h.accion === "externo") return h.detalle === "(nadie de afuera)" ? "" : " " + h.detalle;
    return "";
  }
  const verbo = (h) => (h.accion === "externo" && h.detalle === "(nadie de afuera)" ? "quitó a quién de afuera le corresponde" : VERBO[h.accion]);

  function listaHistorial(lineas, conTarea) {
    const ol = el("ol", conTarea ? null : "mo-historial");
    if (!lineas.length) { ol.append(el("li", "mo-persona-dato", conTarea ? "Todavía nadie ha marcado ni asignado nada." : "Todavía nadie ha tocado esta tarea.")); return ol; }
    lineas.forEach((h) => {
      const li = el("li");
      const t = conTarea ? tareas.find((x) => x.id === h.tarea_id) : null;
      li.append(el("strong", null, nombre(h.persona_id)), document.createTextNode(" " + verbo(h) + complemento(h)));
      if (t) li.append(document.createTextNode(": «" + t.titulo + "»"));
      if (h.accion === "nota" && h.detalle && !conTarea) li.append(el("span", "mo-det block", "«" + h.detalle + "»"));
      li.append(el("span", "mo-cuando", H.fechaHora(h.en, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })));
      ol.append(li);
    });
    return ol;
  }

  /* ---------------------------------------------------------------- crear y editar (quien coordina) */
  function formTarea(t) {
    const nueva = !t;
    const pref = nueva ? "n-" : "e-" + t.id + "-";
    const f = el("form", "mo-form");
    const tit = el("input", "mo-caja"); tit.id = pref + "titulo"; tit.maxLength = 300; tit.required = true; tit.value = t ? t.titulo : "";
    const det = el("textarea", "mo-caja"); det.id = pref + "detalle"; det.rows = 2; det.maxLength = 1000; det.value = t ? t.detalle || "" : "";
    const sec = el("input", "mo-caja"); sec.id = pref + "seccion"; sec.maxLength = 80; sec.required = true; sec.value = t ? t.seccion : "";
    sec.setAttribute("list", "lista-secciones");
    const para = el("input", "mo-caja"); para.id = pref + "para"; para.type = "date"; para.value = t && t.para ? t.para : "";
    const plat = el("input"); plat.type = "checkbox"; plat.id = pref + "plataforma"; plat.checked = !!(t && t.plataforma);
    const lp = el("label", "mo-casilla"); lp.append(plat, document.createTextNode("Ya está construida en la plataforma"));
    f.append(campo("Tarea", tit), campo("Detalle (opcional)", det), campo("Sección", sec), campo("Fecha límite", para), lp);
    const dl = el("datalist"); dl.id = "lista-secciones";
    [...new Set(tareas.map((x) => x.seccion))].forEach((s) => { const o = el("option"); o.value = s; dl.append(o); });
    f.append(dl);
    const fila2 = el("div", "mo-acciones");
    const b = el("button", "mo-primario", nueva ? "Agregar la tarea" : "Guardar los cambios"); b.type = "submit";
    fila2.append(b);
    if (!nueva) fila2.append(boton("Archivar esta tarea", "mo-enlace mo-peligro", async () => {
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
      const li = el("li");
      const cab = el("p", "mo-persona-nombre");
      cab.textContent = p.nombre + (p.yo ? " (tú)" : "") + " ";
      if (p.coordina) cab.append(el("span", "mo-chip", p.es_admin ? "Administra" : "Coordina"));
      const asign = tareas.filter((t) => t.responsable_id === p.persona_id);
      const pend = asign.filter((t) => !t.hecho).length;
      const marco = tareas.filter((t) => t.hecho_por === p.persona_id).length;
      const suyos = historial.filter((h) => h.persona_id === p.persona_id);
      const semana = suyos.filter((h) => new Date(h.en).getTime() >= hace7).length;
      li.append(cab, el("p", "mo-persona-dato",
        pend + " por hacer · " + marco + (marco === 1 ? " marcada" : " marcadas") + " · " + semana + (semana === 1 ? " cambio" : " cambios") + " esta semana"));
      if (suyos[0]) li.append(el("p", "mo-cuando", "Lo último: " + H.fechaHora(suyos[0].en, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })));
      const acc = el("div", "mo-acciones");
      acc.append(boton("Ver sus tareas", null, () => { $("persona").value = p.persona_id; ponerFiltro("todo"); }));
      if (soyAdmin && !p.es_admin) {
        acc.append(boton(p.coordina ? "Quitar «coordina»" : "Que coordine", null, () =>
          llamar("metropolitano_equipo_fijar", { p_persona: p.persona_id, p_coordina: !p.coordina }, p.coordina ? corto(p.persona_id) + " ya no asigna tareas." : corto(p.persona_id) + " ahora asigna y crea tareas.")));
        acc.append(boton("Sacar del equipo", "mo-enlace mo-peligro", async () => {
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
    if (error) { ul.append(el("li", "mo-det", error.message)); return; }
    const fuera = (data || []).filter((p) => !(gente[p.persona_id] && gente[p.persona_id].en_equipo));
    if (!fuera.length) { ul.append(el("li", "mo-det", "No hay más cuentas de profesor con ese nombre.")); return; }
    fuera.forEach((p) => {
      const li = el("li");
      li.append(el("span", null, p.nombre));
      li.append(boton("Agregar", null, async () => {
        if (await llamar("metropolitano_equipo_fijar", { p_persona: p.persona_id, p_coordina: false }, p.nombre + " ya es del equipo.")) {
          $("buscar-persona").value = ""; ul.textContent = "";
        }
      }));
      ul.append(li);
    });
  }

  /* «Fuera del equipo»: el recordatorio de qué le toca a Tesorería, a Elo, al
     Administrador FCA y a los demás, con lo que vence primero arriba. Solo
     las pendientes (las hechas ya no hay que recordarlas). */
  const MAX_POR_ENCARGADO = 4;
  function pintarExternos() {
    const ul = $("externos"); ul.textContent = "";
    const lista = externosConTareas();
    $("externos-vacio").hidden = lista.length > 0;
    lista.forEach((x) => {
      const suyas = tareas.filter((t) => t.externo && claveExterno(t) === x.clave);
      const pend = suyas.filter((t) => !t.hecho).sort((a, b) => (a.para || "9999").localeCompare(b.para || "9999"));
      const li = el("li");
      li.append(el("p", "mo-persona-nombre", x.nombre),
        el("p", "mo-persona-dato", pend.length + " por hacer · " + (suyas.length - pend.length) + " hechas"));
      if (pend.length) {
        const ol = el("ul", "mo-recuerda");
        pend.slice(0, MAX_POR_ENCARGADO).forEach((t) => {
          const r = el("li");
          const u = urgencia(t);
          r.append(el("span", "mo-chip" + (u ? " " + u : ""), t.para ? H.fecha(t.para, { day: "numeric", month: "short" }) + (u === "vencida" ? " · vencida" : "") : "Sin fecha"),
            document.createTextNode(" " + t.titulo));
          ol.append(r);
        });
        li.append(ol);
      }
      const acc = el("div", "mo-acciones");
      acc.append(boton(pend.length > MAX_POR_ENCARGADO ? "Ver sus " + suyas.length + " tareas" : "Ver sus tareas", null, () => { $("persona").value = "ext:" + x.clave; ponerFiltro("todo"); }));
      li.append(acc);
      ul.append(li);
    });
  }

  /* «Compartir solo para mirar» (solo administración): los enlaces de la vista
     de la federación, metropolitano-avance.html#k=<token>. */
  const enlaceDe = (token) => new URL("metropolitano-avance.html#k=" + token, location.href).href;
  async function pintarEnlaces() {
    const ul = $("enlaces"); ul.textContent = "";
    const { data, error } = await window.sb.rpc("metropolitano_org_enlaces_ver");
    if (error) { ul.append(el("li", "mo-det", error.message)); return; }
    if (!(data || []).length) { ul.append(el("li", "mo-persona-dato", "Todavía no hay ningún enlace.")); return; }
    data.forEach((e) => {
      const li = el("li", "mo-enlace-compartido");
      li.append(el("p", "mo-persona-nombre", e.para),
        el("p", "mo-persona-dato", e.visitas ? "Lo abrieron " + e.visitas + (e.visitas === 1 ? " vez" : " veces") + "; la última, el " + H.fechaHora(e.visto_at, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) + "." : "Todavía nadie lo ha abierto."));
      const inp = el("input", "mo-caja mo-url"); inp.readOnly = true; inp.value = enlaceDe(e.token);
      inp.setAttribute("aria-label", "Enlace para " + e.para);
      inp.addEventListener("focus", () => inp.select());
      li.append(inp);
      const acc = el("div", "mo-acciones");
      acc.append(boton("Copiar el enlace", null, async () => {
        try { await navigator.clipboard.writeText(inp.value); $("estado").textContent = "Enlace copiado: pégalo en el correo o el WhatsApp."; }
        catch (x) { inp.focus(); inp.select(); $("estado").textContent = "Selecciónalo y cópialo con Ctrl+C."; }
      }));
      const abrir = el("a", "mo-enlace", "Abrir la vista");
      abrir.href = inp.value; abrir.target = "_blank"; abrir.rel = "noopener";
      acc.append(abrir);
      acc.append(boton("Apagar", "mo-enlace mo-peligro", async () => {
        const ok = await window.Avisos.confirmar("Quien tenga el enlace de «" + e.para + "» deja de ver el avance. Si después lo necesitan, creas otro.", { titulo: "Apagar el enlace", aceptar: "Apagar el enlace", peligro: true });
        if (!ok) return;
        const r = await window.sb.rpc("metropolitano_org_enlace_apagar", { p_token: e.token });
        if (r.error) { window.Avisos.avisar(r.error.message, { tipo: "error" }); return; }
        $("estado").textContent = "Enlace apagado.";
        pintarEnlaces();
      }));
      li.append(acc);
      ul.append(li);
    });
  }

  /* «Inscritos»: los jugadores que pagan en cada torneo contra los que hacen
     falta para cubrir sus premios (MetropolitanoReglas.coberturaPremios, la
     misma cuenta que la lista de inscritos). Rojo mientras falten, verde al
     llegar, y siempre escrito. La lista con nombres es de administración. */
  function pintarInscritos() {
    const ul = $("inscritos-torneos"); ul.textContent = "";
    const R = window.MetropolitanoReglas;
    if (!inscritos.length) { ul.append(el("li", "mo-persona-dato", "No se pudieron leer los inscritos.")); return; }
    ["A", "B", "U14", "BLITZ"].forEach((tor) => {
      const x = inscritos.find((i) => i.torneo === tor) || { jugadores: 0, pagan: 0, verificados: 0 };
      const c = R.coberturaPremios(tor, x.pagan);
      const premios = R.dinero(c.premios).replace(".00", "");
      const li = el("li", "mo-ins " + (c.cubierto ? "cubierto" : "faltan"));
      li.dataset.torneo = tor;
      const f1 = el("p", "mo-area-fila");
      f1.append(el("span", null, R.TORNEOS[tor].nombre), el("span", "mo-cuenta", c.pagan + " de " + c.minimo));
      const mini = el("div", "mo-mini"), lleno = el("i");
      mini.setAttribute("role", "progressbar"); mini.setAttribute("aria-valuemin", "0"); mini.setAttribute("aria-valuemax", String(c.minimo)); mini.setAttribute("aria-valuenow", String(Math.min(c.pagan, c.minimo)));
      mini.setAttribute("aria-label", R.TORNEOS[tor].nombre + ": " + c.pagan + " de " + c.minimo + " jugadores que pagan");
      lleno.style.width = c.pct + "%"; mini.append(lleno);
      const estado = el("p", "mo-ins-estado", c.cubierto ? "✓ Premios cubiertos (" + premios + ")" : "Faltan " + c.faltan + " para cubrir " + premios + " en premios");
      li.append(f1, mini, estado, el("p", "mo-persona-dato", x.verificados + " con el pago verificado" + (x.jugadores !== x.pagan ? " · " + (x.jugadores - x.pagan) + " titulado(s) gratis" : "")));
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
    document.querySelectorAll(".filtro").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filtro === f)));
    pintar();
  }

  function escribiendo() {
    const a = document.activeElement;
    return (a && /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) && a.type !== "checkbox") || subiendo || abiertas.adj.size || abiertas.nota.size || abiertas.editar.size || !$("form-nueva").classList.contains("hidden");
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
      $("compartir").classList.remove("hidden");
      $("inscritos-enlace").classList.remove("hidden");
      pintarEnlaces();
      $("form-enlace").addEventListener("submit", async (e) => {
        e.preventDefault();
        const { error } = await window.sb.rpc("metropolitano_org_enlace_crear", { p_para: $("enlace-para").value });
        if (error) { window.Avisos.avisar(error.message, { tipo: "error" }); return; }
        $("enlace-para").value = "";
        $("estado").textContent = "Enlace creado: cópialo y mándalo.";
        pintarEnlaces();
      });
    }
    document.querySelectorAll(".filtro").forEach((b) => b.addEventListener("click", () => ponerFiltro(b.dataset.filtro)));
    $("persona").addEventListener("change", pintar);
    let tq;
    $("buscar").addEventListener("input", () => { clearTimeout(tq); tq = setTimeout(pintar, 200); });
    if (WIDGET) {
      document.title = "Pendientes del Metropolitano";
      $("titulo").textContent = "Pendientes del Metropolitano 2026";
      const abrir = el("a", "mo-enlace mo-widget-abrir", "Abrir la organización completa ↗");
      abrir.href = "metropolitano-organizacion.html"; abrir.target = "_blank"; abrir.rel = "noopener";
      $("lista").before(abrir);
    }
    ponerFiltro(WIDGET ? "pendientes" : "todo");
    setInterval(async () => {
      if (document.hidden || escribiendo()) return;
      try { await cargar(); pintar(); } catch (e) { /* la próxima vez */ }
    }, 60000);
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
