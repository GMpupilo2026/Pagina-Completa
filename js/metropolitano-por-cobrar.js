/* Los carros que el portón del Metropolitano 2026 dejó pasar sin parqueo
 * apartado, para llamarlos y cobrarles después.
 *
 * Una sola copia para las dos páginas donde se cobra: la lista del acceso
 * vehicular (metropolitano-parqueo.html) y la tesorería
 * (metropolitano-tesoreria.html). Llena la sección #por-cobrar con lo que da
 * metropolitano_parqueo_por_cobrar(); a quien la base no se lo da (el usuario
 * del portón: 42501) la sección no le sale. Marcar «Ya pagó» o quitar un carro
 * lo hacen solo administración y tesorería, y lo decide la base.
 *
 * Ver «El portón, con usuarios y de forma horizontal» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const caja = document.getElementById("por-cobrar");
  if (!caja || !window.sb) return;
  const CADA = 30000;
  let datos = null;
  let verPagados = false;

  function el(etiqueta, clase, texto) {
    const e = document.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  const colones = (n) => "₡" + String(n).replace(/\B(?=(\d{3})+$)/g, " ");
  const diaCorto = (d) => window.HoraCR.fecha(d, { weekday: "short", day: "numeric", month: "short" });

  // El WhatsApp con el mensaje ya escrito: 8 números son de Costa Rica.
  function whatsapp(x) {
    const n = x.telefono.replace(/\D/g, "");
    const sinpe = window.MetropolitanoReglas && window.MetropolitanoReglas.METODOS && window.MetropolitanoReglas.METODOS.sinpe;
    const texto = "Hola, " + x.nombre + ". Te escribimos de la organización del Torneo Metropolitano 2026: el vehículo con placa " + x.placa
      + " usó el parqueo el " + diaCorto(x.dia) + " y quedó pendiente el pago de " + colones(x.monto_crc) + "."
      + (sinpe ? " Puedes pagarlo por SINPE Móvil (" + sinpe.datos[0] + ") y mandarnos el comprobante por aquí." : "") + " ¡Muchas gracias!";
    return "https://wa.me/" + (n.length === 8 ? "506" + n : n) + "?text=" + encodeURIComponent(texto);
  }

  function boton(texto, etiqueta, al) {
    const b = el("button", "metro-boton", texto);
    b.type = "button"; b.setAttribute("aria-label", etiqueta);
    b.addEventListener("click", async () => {
      b.disabled = true;
      try { await al(); } catch (e) { window.Avisos.avisar(e.message || "No se pudo.", { tipo: "error" }); }
      b.disabled = false;
    });
    return b;
  }

  async function rpc(nombre, args) {
    const { data, error } = await window.sb.rpc(nombre, args);
    if (error) throw new Error("No se pudo: " + error.message);
    if (data && data.ok === false) throw new Error(data.error);
    await cargar();
  }

  function fila(x) {
    const li = el("li", "bg-white dark:bg-brand-900 rounded-2xl shadow p-3 flex flex-wrap items-center justify-between gap-3 border-l-8 " + (x.cobrado_en ? "border-green-700" : "border-accent-500"));
    li.dataset.placa = x.placa;
    const izq = el("div", "min-w-0");
    izq.append(el("p", "font-mono text-xl font-extrabold tracking-wider text-brand-800 dark:text-white", x.placa),
      el("p", "text-sm text-brand-700 dark:text-brand-200", x.nombre + (x.codigo ? " · " + x.codigo : "") + " · " + x.telefono),
      el("p", "text-sm text-brand-600 dark:text-brand-300", diaCorto(x.dia) + ", " + window.HoraCR.hora(x.entro) + (x.por ? " · lo anotó " + x.por : "")),
      el("p", "text-sm font-bold " + (x.cobrado_en ? "text-green-800 dark:text-green-300" : "text-brand-800 dark:text-white"), x.cobrado_en ? "✓ Pagó " + colones(x.monto_crc) + " (" + window.HoraCR.fechaHora(x.cobrado_en, { dateStyle: "medium", timeStyle: "short" }) + ")" : "Debe " + colones(x.monto_crc)));
    const der = el("div", "flex flex-wrap gap-2");
    if (!x.cobrado_en) {
      const a = el("a", "inline-block bg-green-800 hover:bg-green-900 text-white font-semibold text-sm px-4 py-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "WhatsApp");
      a.href = whatsapp(x); a.target = "_blank"; a.rel = "noopener"; a.setAttribute("aria-label", "Escribirle por WhatsApp a " + x.nombre + ", placa " + x.placa);
      der.append(a);
    }
    if (datos.puede_cobrar) {
      der.append(x.cobrado_en
        ? boton("No había pagado", "Volver a poner por cobrar la placa " + x.placa, () => rpc("metropolitano_parqueo_manual_cobrado", { p_id: x.id, p_cobrado: false }))
        : boton("Ya pagó", "Marcar que ya pagó la placa " + x.placa, () => rpc("metropolitano_parqueo_manual_cobrado", { p_id: x.id, p_cobrado: true })));
      if (!x.cobrado_en) der.append(boton("Quitar", "Quitar de la lista la placa " + x.placa, async () => {
        if (await window.Avisos.confirmar("La placa " + x.placa + " de " + x.nombre + " sale de la lista y ya no se le cobra el " + diaCorto(x.dia) + ".", { titulo: "¿Quitar este carro?", aceptar: "Quitar de la lista", peligro: true })) await rpc("metropolitano_parqueo_manual_quitar", { p_id: x.id });
      }));
    }
    li.append(izq, der);
    return li;
  }

  let pintado = "";
  function pintar() {
    const firma = JSON.stringify([datos, verPagados]);
    if (firma === pintado) return;
    pintado = firma;
    const foco = caja.contains(document.activeElement) ? document.activeElement.getAttribute("aria-label") : null;
    const debe = datos.filas.filter((x) => !x.cobrado_en), pagados = datos.filas.filter((x) => x.cobrado_en);
    const suma = (l) => l.reduce((s, x) => s + x.monto_crc, 0);
    caja.textContent = "";
    caja.append(el("h2", "font-serif text-2xl font-bold text-brand-800 dark:text-white", "Parqueos por cobrar"),
      el("p", "text-sm text-brand-600 dark:text-brand-300 mb-2", "Los carros sin parqueo apartado que el portón dejó pasar."),
      el("p", "font-semibold mb-2", datos.filas.length ? "Por cobrar: " + debe.length + " (" + colones(suma(debe)) + ") · Pagados: " + pagados.length + " (" + colones(suma(pagados)) + ")" : "Todavía no hay ninguno."));
    const ul = el("ul", "space-y-2");
    debe.concat(verPagados ? pagados : []).forEach((x) => ul.append(fila(x)));
    caja.append(ul);
    if (pagados.length) {
      const b = el("button", "metro-boton mt-2", verPagados ? "Esconder los pagados" : "Ver los pagados");
      b.type = "button"; b.setAttribute("aria-expanded", String(verPagados)); b.setAttribute("aria-label", b.textContent);
      b.addEventListener("click", () => { verPagados = !verPagados; pintar(); const c = [...caja.querySelectorAll("button")].pop(); if (c) c.focus(); });
      caja.append(b);
    }
    if (foco) { const b = [...caja.querySelectorAll("button, a")].find((x) => x.getAttribute("aria-label") === foco); if (b) b.focus(); }
  }

  async function cargar() {
    const { data, error } = await window.sb.rpc("metropolitano_parqueo_por_cobrar");
    if (error || !data || !Array.isArray(data.filas)) return !(error && error.code === "42501");   // sin permiso: no se vuelve a preguntar
    const primera = !datos;
    datos = data;
    caja.classList.remove("hidden");
    pintar();
    if (primera && location.hash === "#por-cobrar") caja.scrollIntoView();
    return true;
  }

  (async () => {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) return;
    if (await cargar()) setInterval(() => { if (!document.hidden) cargar(); }, CADA);
  })();
})();

/*! rev bfb5bbb0d2d82f9f */
