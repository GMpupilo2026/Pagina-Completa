/* La inscripción al Metropolitano 2026 en PDF, para quien la mandó: al
 * terminar, «Descargar la inscripción (PDF)». Al delegado le sirve para su
 * federación o su club: cada persona con su código, su rol, sus torneos, su
 * hospedaje y lo que paga, el total y el estado del pago (pedido del dueño,
 * 29/11/2026).
 *
 * Lo dibuja js/reporte-pdf.js con la marca de agua de Ajedrez Integral
 * (js/marca-agua.js), como todo documento que sale del sitio. NO lleva el
 * enlace para corregir: es un secreto, y este PDF se comparte.
 *
 *   MetroInscripcionPDF.documento({ delegacion, personas, total, metodo, fecha })
 *     → el documento neutral de ReportePDF
 *   MetroInscripcionPDF.descargar(lo mismo) → baja el PDF
 * Cada persona: { codigo, datos (lo que se mandó a la base), precio (R.precio) }. */
(function (G) {
  "use strict";
  const R = G.MetropolitanoReglas || (typeof require === "function" ? require("./metropolitano-reglas.js") : null);
  // «25/12», en hora de Costa Rica (un día de calendario no pasa por Date).
  const diaMes = (d) => (d ? String(d).slice(8, 10) + "/" + String(d).slice(5, 7) : "");
  const quien = (d) => [d.nombre, d.apellidos].filter(Boolean).join(" ");

  function hospedaje(d) {
    if (d.tit_hospedaje === true) return "De la organización";
    if (d.tit_hospedaje === false) return "Se queda en otro lado";
    if (d.hospedaje) return "Del " + diaMes(d.hospedaje_desde) + " al " + diaMes(d.hospedaje_hasta) + (d.acompanantes ? " (+" + d.acompanantes + ")" : "");
    if (d.hospedaje_espera) return "Lista de espera";
    return "No";
  }
  const torneos = (d) => (d.torneos || []).map((t) => (R.TORNEOS[t] ? R.TORNEOS[t].corto : t)).join(", ") || "—";
  const rol = (d) => (d.es_delegado ? (d.rol === "delegado" ? "Delegado" : "Delegado y " + R.rolDe(d.rol, d.sexo).toLowerCase()) : R.rolDe(d.rol, d.sexo) || d.rol);

  function documento(o) {
    const personas = o.personas || [];
    const del = o.delegacion || "";
    const bloques = [];
    bloques.push({ tipo: "titulo", texto: personas.length > 1 ? "Las " + personas.length + " personas" : "La persona inscrita" });
    bloques.push({ tipo: "tabla", encabezados: ["Código", "Nombre", "Rol", "Torneos", "Hospedaje", "Monto"], anchos: [1.15, 2.6, 1.35, 1.25, 1.75, 1],
      filas: personas.map((x) => [x.codigo || "", quien(x.datos), rol(x.datos), torneos(x.datos), hospedaje(x.datos), R.dinero(Number(x.precio && x.precio.usd) || 0)]),
      envolver: true, cebra: true });
    bloques.push({ tipo: "titulo", texto: "El pago" });
    const total = Number(o.total) || 0;
    bloques.push({ tipo: "parrafo", texto: total > 0 ? "Total: " + R.dinero(total) + (o.metodo && R.METODOS[o.metodo] ? ", por " + R.METODOS[o.metodo].nombre.toLowerCase() : "") + "." : "La inscripción no tiene costo." });
    if (total > 0) bloques.push({ tipo: "parrafo", texto: "Estado: por revisar. La organización revisa el comprobante y avisa por correo cuando quede verificado." });
    const detalle = [];
    personas.forEach((x) => (x.precio && x.precio.lineas || []).forEach((l) => detalle.push(quien(x.datos) + " — " + l.texto + ": " + R.dinero(l.usd))));
    if (detalle.length) { bloques.push({ tipo: "subtitulo", texto: "El detalle" }); bloques.push({ tipo: "lista", items: detalle }); }
    bloques.push({ tipo: "nota", texto: "Para corregir algo (el teléfono, la emergencia, el viaje, las fechas, la foto o el comprobante), usa el enlace que llegó por correo. Dudas: metropolitano@fcacostarica.com, con el código." });
    return {
      titulo: "Inscripción al Torneo Metropolitano 2026",
      subtitulo: [del ? "Delegación: " + del : quien((personas[0] || {}).datos || {}), o.fecha ? "Enviada el " + o.fecha : ""].filter(Boolean).join(" · "),
      autor: "Ajedrez Integral",
      pie: "Torneo Metropolitano 2026 · Federación Costarricense de Ajedrez",
      bloques,
    };
  }

  function nombreArchivo(o) {
    const base = o.delegacion || quien(((o.personas || [])[0] || {}).datos || {}) || "inscripcion";
    return "Inscripcion Metropolitano 2026 - " + String(base).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ._-]+/g, "").trim().slice(0, 60) + ".pdf";
  }

  // Sin la marca no sale (como todo PDF del sitio).
  async function descargar(o) {
    const doc = documento(o);
    doc.marca = await G.MarcaAgua.preparar();
    const blob = await G.ReportePDF.generar(doc);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nombreArchivo(o);
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return a.download;
  }

  const api = { documento, descargar, nombreArchivo };
  if (typeof window !== "undefined") window.MetroInscripcionPDF = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
