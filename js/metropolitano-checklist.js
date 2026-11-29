/* Lo que comparten la checklist del Metropolitano 2026
 * (metropolitano-organizacion.html) y su vista de solo lectura para la
 * federación (metropolitano-avance.html): el ritmo, los bloqueos, los montos
 * en colones y los documentos que salen de la página (la checklist y la
 * agenda en PDF, la plantilla en CSV).
 *
 * Una sola copia: si cada página contara el ritmo a su manera, la federación
 * vería un número y el equipo otro.
 *
 *   MetropolitanoChecklist.ritmo(tareas, hoy)  → cuántas hay que cerrar por día
 *       y cuántas se cerraron por día en los últimos 7 (con hecho_en).
 *   MetropolitanoChecklist.colones(n, pdf)     → «₡350 000» («¢350 000» en un
 *       PDF: el ₡ no tiene dibujo en Helvetica; el ¢ sí, y así se escribe el
 *       colón a mano en Costa Rica).
 *   MetropolitanoChecklist.documentoChecklist(datos) / documentoAgenda(datos)
 *       → el documento neutral de js/reporte-pdf.js (con la marca de agua).
 *   MetropolitanoChecklist.plantillaCSV(plantilla) → el texto para Excel.
 *
 * Ver «La checklist del 29/11: esperas, dependencias, documentos, montos,
 * agenda y plantillas» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const INICIO = "2026-12-26";        // la ronda 1
  const AGENDA_DESDE = "2026-12-22";  // el montaje
  const AGENDA_HASTA = "2027-01-04";  // la entrega del Estadio

  // Días de calendario de a a b («2026-11-29» → «2026-12-26» = 27).
  function diasEntre(a, b) {
    const [y1, m1, d1] = a.split("-").map(Number);
    const [y2, m2, d2] = b.split("-").map(Number);
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
  }
  const unDecimal = (n) => n.toLocaleString("es-CR", { minimumFractionDigits: n > 0 && n < 10 && n % 1 ? 1 : 0, maximumFractionDigits: 1 });

  /* El ritmo: lo que falta contra los días que quedan, y lo que se cerró en
     los últimos 7 días (hoy incluido). Cuenta las tareas, no el historial:
     una que se marcó y desmarcó no cuenta. `dia` dice el día en Costa Rica de
     un momento (HoraCR.dia), para no depender de la zona de la computadora. */
  function ritmo(tareas, hoy, dia) {
    const pendientes = tareas.filter((t) => !t.hecho).length;
    const dias = Math.max(0, diasEntre(hoy, INICIO));
    const necesario = pendientes ? pendientes / Math.max(1, dias) : 0;
    const hechas7 = tareas.filter((t) => t.hecho && t.hecho_en && (() => { const d = diasEntre(dia(t.hecho_en), hoy); return d >= 0 && d < 7; })()).length;
    const actual = hechas7 / 7;
    let quedarian = 0, terminaEl = null;
    if (pendientes) {
      quedarian = Math.max(0, pendientes - Math.floor(actual * dias));
      if (actual > 0) {
        const [y, m, d] = hoy.split("-").map(Number);
        terminaEl = new Date(Date.UTC(y, m - 1, d + Math.ceil(pendientes / actual))).toISOString().slice(0, 10);
      }
    }
    const alcanza = !pendientes || (actual > 0 && quedarian === 0);
    let texto;
    if (!pendientes) texto = "No queda nada pendiente.";
    else if (!dias) texto = "Faltan " + pendientes + (pendientes === 1 ? " tarea" : " tareas") + " y ya empezó el torneo.";
    else {
      texto = "Faltan " + pendientes + (pendientes === 1 ? " tarea" : " tareas") + " en " + dias + (dias === 1 ? " día" : " días") +
        ": hay que cerrar " + unDecimal(necesario) + " por día. ";
      if (!hechas7) texto += "En los últimos 7 días no se cerró ninguna.";
      else {
        texto += "En los últimos 7 días se cerraron " + hechas7 + " (" + unDecimal(actual) + " por día): ";
        texto += alcanza ? "a ese ritmo se termina a tiempo." : "a ese ritmo, el día de la ronda 1 quedarían " + quedarian + " sin hacer.";
      }
    }
    return { pendientes, dias, necesario, hechas7, actual, quedarian, terminaEl, alcanza, texto };
  }

  // «₡350 000»; en un PDF, «¢350 000». Sin decimales: son colones.
  function colones(n, pdf) {
    if (n == null || n === "" || isNaN(Number(n))) return "";
    const s = String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return (pdf ? "¢" : "₡") + s;
  }

  // Las tareas sin hacer de las que depende esta (las que la bloquean).
  function bloqueos(tareaId, deps, porId) {
    return deps.filter((d) => d.tarea_id === tareaId).map((d) => porId[d.depende_de]).filter((b) => b && b.activa !== false && !b.hecho);
  }

  // Un emoji no tiene dibujo en Helvetica: se quita, con su espacio.
  const sinEmoji = (s) => String(s == null ? "" : s)
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, "")
    .replace(/\s{2,}/g, " ").trim();
  const fechaCorta = (dia) => (dia ? new Date(dia + "T12:00:00-06:00").toLocaleDateString("es-CR", { day: "numeric", month: "short", timeZone: "America/Costa_Rica" }) : "Sin fecha");
  const fechaLarga = (dia) => new Date(dia + "T12:00:00-06:00").toLocaleDateString("es-CR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "America/Costa_Rica" });

  /* La checklist en PDF, para llevar a una reunión de la FCA. Lo mismo que se
     ve en la página: el avance, el ritmo, cada sección con sus tareas (fecha,
     responsable, estado) y el presupuesto si hay montos. Sin las notas.
     datos = { tareas, deps, nombre(id), hoy, dia(ts) } */
  function documentoChecklist(datos) {
    const { tareas, deps, nombre, hoy, dia } = datos;
    const porId = {}; tareas.forEach((t) => { porId[t.id] = t; });
    const hechas = tareas.filter((t) => t.hecho).length;
    const r = ritmo(tareas, hoy, dia);
    const vencidas = tareas.filter((t) => !t.hecho && t.para && diasEntre(hoy, t.para) < 0).length;
    const esperando = tareas.filter((t) => !t.hecho && t.espera_de).length;
    const bloqueadas = tareas.filter((t) => !t.hecho && bloqueos(t.id, deps, porId).length).length;
    const sinResp = tareas.filter((t) => !t.hecho && !t.responsable_id).length;
    const bloques = [];
    bloques.push({ tipo: "titulo", texto: "Cómo va" });
    bloques.push({ tipo: "lista", items: [
      hechas + " de " + tareas.length + " tareas hechas (" + (tareas.length ? Math.round((hechas / tareas.length) * 100) : 0) + " %).",
      r.texto,
      vencidas + (vencidas === 1 ? " tarea vencida" : " tareas vencidas") + ", " + esperando + " esperando respuesta de alguien de afuera y " +
        bloqueadas + (bloqueadas === 1 ? " bloqueada" : " bloqueadas") + " por otra que no se ha hecho.",
      sinResp + (sinResp === 1 ? " tarea pendiente no tiene" : " tareas pendientes no tienen") + " responsable en el equipo.",
    ] });
    const secciones = [];
    tareas.forEach((t) => { if (!secciones.includes(t.seccion)) secciones.push(t.seccion); });
    secciones.forEach((s) => {
      const suyas = tareas.filter((t) => t.seccion === s);
      bloques.push({ tipo: "titulo", texto: sinEmoji(s) + " (" + suyas.filter((t) => t.hecho).length + " de " + suyas.length + ")" });
      bloques.push({
        tipo: "tabla", encabezados: ["Tarea", "Fecha", "Responsable", "Estado"], anchos: [4.2, 1.2, 1.8, 2.6], envolver: true, cebra: true,
        filas: suyas.map((t) => {
          let estado;
          if (t.hecho) estado = "Hecha" + (t.hecho_en ? " el " + fechaCorta(dia(t.hecho_en)) : "");
          else {
            const partes = [];
            if (t.para && diasEntre(hoy, t.para) < 0) partes.push("Vencida");
            const b = bloqueos(t.id, deps, porId);
            if (b.length) partes.push("Bloqueada por: " + b.map((x) => sinEmoji(x.titulo)).join("; "));
            if (t.espera_de) partes.push("Esperando a " + sinEmoji(t.espera_de) + (t.espera_volver ? " (volver a preguntar el " + fechaCorta(t.espera_volver) + ")" : ""));
            estado = partes.length ? partes.join(". ") : "Pendiente";
          }
          const fuera = t.externo ? " · le corresponde a " + sinEmoji(datos.externo ? datos.externo(t) : t.externo) : "";
          return [sinEmoji(t.titulo), fechaCorta(t.para), (t.responsable_id ? sinEmoji(nombre(t.responsable_id)) : "Sin responsable") + fuera, estado];
        }),
      });
    });
    const conMonto = tareas.filter((t) => t.monto_estimado != null || t.monto_real != null);
    if (conMonto.length) {
      bloques.push({ tipo: "titulo", texto: "Presupuesto" });
      const filas = secciones.map((s) => {
        const xs = conMonto.filter((t) => t.seccion === s);
        if (!xs.length) return null;
        return [sinEmoji(s), colones(xs.reduce((a, t) => a + Number(t.monto_estimado || 0), 0), true), colones(xs.reduce((a, t) => a + Number(t.monto_real || 0), 0), true)];
      }).filter(Boolean);
      filas.push(["Total", colones(conMonto.reduce((a, t) => a + Number(t.monto_estimado || 0), 0), true), colones(conMonto.reduce((a, t) => a + Number(t.monto_real || 0), 0), true)]);
      bloques.push({ tipo: "tabla", encabezados: ["Sección", "Estimado", "Real"], anchos: [3, 1.5, 1.5], filas, negritas: [0] });
      bloques.push({ tipo: "nota", texto: "En colones. Solo las tareas que ya tienen un monto anotado (" + conMonto.length + " de " + tareas.length + ")." });
    }
    return {
      titulo: "Organización del Metropolitano 2026",
      subtitulo: "XLVII Torneo Internacional · Estadio Nacional, La Sabana · al " + fechaLarga(hoy),
      bloques, fotos: [],
    };
  }

  /* La agenda de los días del torneo en PDF, un día por título, para tenerla
     impresa en la mesa de la organización.
     datos = { agenda, nombre(id), hoy } */
  function documentoAgenda(datos) {
    const { agenda, nombre, hoy } = datos;
    const bloques = [];
    const dias = [...new Set(agenda.map((a) => a.dia))].sort();
    if (!dias.length) bloques.push({ tipo: "parrafo", texto: "La agenda todavía está vacía." });
    const hhmm = (h) => (h ? String(h).slice(0, 5) : "");
    dias.forEach((d) => {
      bloques.push({ tipo: "titulo", texto: fechaLarga(d).replace(/^./, (c) => c.toUpperCase()) });
      bloques.push({
        tipo: "tabla", encabezados: ["Hora", "Qué", "Dónde", "Encargado", "Voluntarios"], anchos: [1.2, 3.6, 1.6, 1.6, 2.2], envolver: true, cebra: true,
        filas: agenda.filter((a) => a.dia === d).sort((a, b) => String(a.inicio).localeCompare(String(b.inicio))).map((a) => [
          hhmm(a.inicio) + (a.fin ? "–" + hhmm(a.fin) : ""),
          sinEmoji(a.que) + (a.nota ? ". " + sinEmoji(a.nota) : ""),
          sinEmoji(a.lugar || ""), a.encargado_id ? sinEmoji(nombre(a.encargado_id)) : "", sinEmoji(a.personas || ""),
        ]),
      });
    });
    return {
      titulo: "Agenda del Metropolitano 2026",
      subtitulo: "Del montaje (22 de diciembre) a la entrega del Estadio (4 de enero) · al " + fechaLarga(hoy),
      bloques, fotos: [],
    };
  }

  /* La plantilla para Excel: una fila por tarea con las fechas contadas desde
     la ronda 1, y abajo la agenda. Con BOM para que Excel lea las tildes, y
     punto y coma, que es lo que espera Excel en español. */
  function plantillaCSV(plantilla) {
    const c = plantilla.contenido || {};
    const tareas = c.tareas || [];
    const titulo = {}; tareas.forEach((t) => { titulo[t.id] = t.titulo; });
    const celda = (v) => { const s = v == null ? "" : String(v); return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const fila = (xs) => xs.map(celda).join(";");
    const ext = { tesoreria: "Tesorería", elo: "Elo", admin_fca: "Administrador FCA" };
    const lineas = [fila(["Plantilla", plantilla.nombre, "Ronda 1 de esa edición", plantilla.inicio])];
    lineas.push("");
    lineas.push(fila(["Sección", "Tarea", "Detalle", "Días antes de la ronda 1", "Le corresponde a", "Pide el documento", "Monto estimado (₡)", "Monto real (₡)", "Depende de"]));
    tareas.forEach((t) => lineas.push(fila([t.seccion, t.titulo, t.detalle, t.dias_antes, t.externo === "otros" ? t.externo_detalle : ext[t.externo] || "",
      t.pide_adjunto ? "Sí" : "", t.monto_estimado, t.monto_real, (t.depende_de || []).map((id) => titulo[id] || id).join(" | ")])));
    if ((c.agenda || []).length) {
      lineas.push("");
      lineas.push(fila(["Agenda: días desde la ronda 1", "Inicio", "Fin", "Qué", "Dónde", "Voluntarios", "Nota"]));
      c.agenda.forEach((a) => lineas.push(fila([a.dia_desde_ronda1, a.inicio, a.fin, a.que, a.lugar, a.personas, a.nota])));
    }
    return "﻿" + lineas.join("\r\n") + "\r\n";
  }

  const api = { INICIO, AGENDA_DESDE, AGENDA_HASTA, diasEntre, ritmo, colones, bloqueos, documentoChecklist, documentoAgenda, plantillaCSV };
  if (typeof window !== "undefined") window.MetropolitanoChecklist = api;
  if (typeof module !== "undefined") module.exports = api;
})();

/*! rev bfb5bbb0d2d82f9f */
