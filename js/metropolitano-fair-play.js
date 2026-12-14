/* metropolitano-fair-play.html: la pantalla del encargado de Fair Play del Torneo Metropolitano 2026.
 *
 * Sin cuenta: entra con el QR que le da quien administra (metropolitano-control.html). El token va
 * después del «#» (así no viaja en las visitas ni queda en los registros del servidor) y lo valida la
 * Edge Function metropolitano-fair-play. Ahí se ve solo lo de los controles pendientes: el nombre del
 * jugador, el motivo, y el número de a quién avisar (la emergencia, o la responsable si es menor).
 *
 * El texto del WhatsApp se arma aquí, con el nombre del jugador y del torneo, y se abre en el
 * WhatsApp de quien lo manda (wa.me): nada sale solo. Ver «Fair Play del Metropolitano, etapa 1»
 * en docs/decisiones/juegos-y-torneos.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const token = (location.hash || "").replace(/^#(t=)?/, "").trim();
  // El token no se guarda en el navegador: sale del enlace cada vez.

  function sinEnlace(texto) {
    $("sin-enlace").textContent = texto;
    $("sin-enlace").hidden = false;
    $("estado").textContent = "";
  }

  function texto(t, clase) { const s = document.createElement("span"); s.textContent = t; if (clase) s.className = clase; return s; }

  // Un número de WhatsApp: solo dígitos. Un número de Costa Rica de 8 dígitos lleva el 506 delante.
  function numeroWhatsApp(tel) {
    let d = String(tel || "").replace(/\D/g, "");
    if (String(tel || "").trim().startsWith("00")) d = d.slice(2);
    if (d.length === 8) d = "506" + d;
    return d;
  }

  function mensaje(c) {
    const persona = c.avisar.quien === "Responsable"
      ? "la persona responsable de quien juega"
      : "la persona de contacto para emergencias de quien juega";
    return "Buenas. Le escribo de parte de la organización del Torneo Metropolitano 2026. " +
      c.jugador.split(", ").reverse().join(" ") + " juega el torneo y, por una revisión de rutina de Fair Play, " +
      "necesitamos hablar con " + persona + ". Le agradecemos que nos responda por este medio. Gracias.";
  }

  function tarjeta(c, enlace) {
    const art = document.createElement("article");
    art.className = "bg-white dark:bg-brand-900 rounded-xl shadow-md p-4 space-y-2";
    const cab = document.createElement("h2");
    cab.className = "font-serif text-xl font-bold text-brand-800 dark:text-white";
    cab.textContent = c.jugador + " · " + c.torneo;
    art.append(cab);
    art.append(texto("Motivo: " + c.motivo, "block text-sm"));
    const contacto = c.avisar;
    art.append(texto("A avisar: " + contacto.quien.toLowerCase() + (contacto.nombre ? " · " + contacto.nombre : "") +
      (contacto.parentesco ? " (" + contacto.parentesco + ")" : "") + " · " + contacto.telefono, "block text-sm font-semibold"));
    const numero = numeroWhatsApp(contacto.telefono);
    if (numero) {
      const a = document.createElement("a");
      a.href = "https://wa.me/" + numero + "?text=" + encodeURIComponent(mensaje(c));
      a.target = "_blank";
      a.rel = "noopener";
      a.className = "inline-block bg-brand-800 hover:bg-brand-700 text-white font-semibold px-4 py-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
      a.textContent = "Escribir por WhatsApp";
      art.append(a);
    }
    const hecho = document.createElement("button");
    hecho.type = "button";
    hecho.className = "ml-2 mt-2 bg-white dark:bg-brand-950 border border-brand-300 dark:border-brand-700 text-brand-800 dark:text-brand-100 font-semibold px-4 py-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    hecho.textContent = "Ya la avisé";
    hecho.addEventListener("click", () => avisado(c, enlace, art));
    art.append(hecho);
    return art;
  }

  async function llamar(accion, cuerpo) {
    let { data, error } = await window.sb.functions.invoke("metropolitano-fair-play", { body: Object.assign({ action: accion, token }, cuerpo || {}) });
    if (error && error.context && typeof error.context.json === "function") {
      try { const j = await error.context.json(); if (j && j.error) error = new Error(j.error); } catch (e) { /* sin cuerpo */ }
    }
    if (error || !data || data.error) throw new Error((error && error.message) || (data && data.error) || "No se pudo hacer.");
    return data;
  }

  async function avisado(c, enlace, art) {
    const nota = window.Avisos ? await window.Avisos.pedir("¿Qué pasó al avisar? (opcional)", { titulo: "Anotar el aviso", etiqueta: "Nota", aceptar: "Guardar" }) : "";
    if (nota === null) return;
    try {
      await llamar("contactado", { control: c.control, nota: nota || "" });
      art.remove();
      $("estado").textContent = "Anotado. Ese control ya no aparece en tu lista.";
      if (!$("controles").children.length) $("estado").textContent = "No hay controles pendientes.";
    } catch (e) {
      window.Avisos.avisar("No se pudo anotar: " + e.message, { tipo: "error" });
    }
  }

  async function iniciar() {
    if (!/^[0-9a-f]{64}$/.test(token)) {
      sinEnlace("Esta pantalla se abre con el QR de Fair Play que te da quien administra el Metropolitano. Escanéalo otra vez o pide uno nuevo.");
      return;
    }
    $("estado").textContent = "Cargando…";
    let data;
    try {
      data = await llamar("leer");
    } catch (e) {
      sinEnlace(e.message);
      return;
    }
    $("estado").textContent = "";
    $("fp-nombre").textContent = "Encargado: " + data.nombre;
    document.title = "Fair Play de " + data.nombre + " — Metropolitano 2026 | Ajedrez Integral";
    $("fp-app").hidden = false;
    const raiz = $("controles");
    if (!data.controles.length) {
      $("estado").textContent = "No hay controles pendientes por ahora. Esta lista se actualiza cuando la abres de nuevo.";
      return;
    }
    for (const c of data.controles) raiz.append(tarjeta(c, token));
  }

  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
