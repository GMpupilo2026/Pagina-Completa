/* Tesorería del Metropolitano 2026 (metropolitano-tesoreria.html).
 *
 * Pedido del dueño (28/11/2026): «una página aparte para que el tesorero de
 * la federación pueda ir revisando también la información de pagos, donde se
 * vea la información de la persona detallada y que le quede fácil descargar y
 * verificar todo». Tesorería ve y descarga todo y deja su visto bueno o una
 * nota en cada pago; no cambia el estado del pago ni manda correos (eso es de
 * administración, en metropolitano-inscritos.html).
 *
 * Quién entra lo decide la base: metropolitano_tesoreria_pagos() solo contesta
 * a administración y a quien está en la lista de tesorería
 * (metropolitano_tesoreria), y el storage solo le deja bajar los comprobantes y
 * los documentos de exoneración. La lista la arma administración aquí mismo.
 *
 * Los pagos van por envío: un comprobante paga a toda una delegación, así que
 * cada tarjeta es un envío con su total y, adentro, cada persona con su detalle.
 * Ver «La página de tesorería» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = window.MetropolitanoReglas;
  const BUCKET = "metropolitano-2026";
  const PAGO = {
    por_revisar: { texto: "Por revisar", clase: "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100" },
    verificado: { texto: "Verificado", clase: "bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-100" },
    rechazado: { texto: "Rechazado", clase: "bg-red-100 text-red-900 dark:bg-red-900 dark:text-red-100" },
    no_aplica: { texto: "Sin costo", clase: "bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-100" },
  };
  const DOC = { cedula: "Cédula", dimex: "DIMEX", pasaporte: "Pasaporte", otro: "Documento" };
  let filas = [];
  let soyAdmin = false;

  const codigo = (x) => "MET-" + String(x.numero).padStart(4, "0");
  const nombre = (x) => x.nombre + " " + x.apellidos;
  const bajar = async (ruta) => { const { data, error } = await window.sb.storage.from(BUCKET).download(ruta); if (error) throw error; return data; };
  const el = (tag, clase, texto) => { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; };
  const metodo = (m) => (m && R.METODOS[m] ? R.METODOS[m].nombre : "—");
  // La fecha y la hora del depósito, en hora de Costa Rica.
  const deposito = (x) => !x.pago_fecha ? "Sin fecha"
    : window.HoraCR.fecha(x.pago_fecha) + (x.pago_hora ? ", " + window.HoraCR.hora(x.pago_fecha + "T" + String(x.pago_hora).slice(0, 5) + ":00-06:00") : " (sin hora)");
  const colones = (n) => R.colones(Number(n) || 0);

  /* ---------- los envíos: un comprobante, una o varias personas ---------- */
  function envios() {
    const m = new Map();
    filas.forEach((x) => { const k = x.grupo || x.id; if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
    return [...m.values()].map((ps) => {
      ps.sort((a, b) => (b.es_delegado ? 1 : 0) - (a.es_delegado ? 1 : 0) || a.numero - b.numero);
      const activas = ps.filter((x) => x.estado === "activa");
      const p = ps.find((x) => x.comprobante) || ps[0];
      return {
        clave: ps[0].grupo || ps[0].id, personas: ps, principal: p, anulado: !activas.length,
        usd: activas.reduce((s, x) => s + Number(x.monto_usd || 0), 0), crc: activas.reduce((s, x) => s + Number(x.monto_crc || 0), 0),
        iva: activas.reduce((s, x) => s + Number(x.iva_usd || 0), 0),
        estado: (activas.find((x) => x.pago_estado !== "no_aplica") || p).pago_estado,
        revisado: ps.every((x) => x.tesoreria_revisado_en), nota: ps.map((x) => x.tesoreria_nota).find(Boolean) || "",
        quien: ps.map((x) => x.tesoreria_revisado_por).find(Boolean) || "", cuando: ps.map((x) => x.tesoreria_revisado_en).find(Boolean) || null,
      };
    }).sort((a, b) => a.principal.numero - b.principal.numero);
  }

  function filtrados() {
    const t = $("f-texto").value.trim().toLowerCase(), e = $("f-estado").value, m = $("f-metodo").value, ts = $("f-tesoreria").value, anuladas = $("f-anuladas").checked;
    return envios().filter((v) => {
      if (!anuladas && v.anulado) return false;
      if (e && v.estado !== e) return false;
      if (m && v.principal.pago_metodo !== m) return false;
      if (ts === "sin" && v.revisado) return false;
      if (ts === "si" && !v.revisado) return false;
      if (t) {
        const hay = v.personas.map((x) => [codigo(x), nombre(x), x.documento, x.correo, x.telefono, x.delegacion, x.pago_referencia].join(" ")).join(" ").toLowerCase();
        if (!hay.includes(t)) return false;
      }
      return true;
    });
  }

  /* ---------- las cifras de arriba ---------- */
  function cifras(lista) {
    const conPago = lista.filter((v) => !v.anulado && v.estado !== "no_aplica" && v.usd > 0);
    const suma = (vs, k) => vs.reduce((s, v) => s + v[k], 0);
    const ver = conPago.filter((v) => v.estado === "verificado");
    const datos = [
      ["Envíos con pago", conPago.length], ["Por revisar", conPago.filter((v) => v.estado === "por_revisar").length],
      ["Verificados", ver.length], ["Rechazados", conPago.filter((v) => v.estado === "rechazado").length],
      ["Con visto bueno de tesorería", conPago.filter((v) => v.revisado).length], ["Sin visto bueno", conPago.filter((v) => !v.revisado).length],
      ["Esperado (sin rechazados)", R.dinero(suma(conPago.filter((v) => v.estado !== "rechazado"), "usd")) + " · " + colones(suma(conPago.filter((v) => v.estado !== "rechazado"), "crc"))],
      ["Verificado", R.dinero(suma(ver, "usd")) + " · " + colones(suma(ver, "crc"))],
    ];
    const caja = $("cifras"); caja.textContent = "";
    datos.forEach(([k, v]) => { const d = el("div", "bg-white dark:bg-brand-900 rounded-xl shadow-sm p-3"); d.append(el("p", "text-xs text-brand-500 dark:text-brand-300", k), el("p", "text-lg font-bold text-brand-800 dark:text-white", String(v))); caja.append(d); });
  }

  /* ---------- cada envío ---------- */
  function fila(dl, k, v) { if (v == null || v === "") return; const d = el("div"); d.append(el("dt", "text-xs text-brand-500 dark:text-brand-300", k), el("dd", "font-semibold break-words", String(v))); dl.append(d); }

  function tarjeta(v) {
    const p = v.principal;
    const art = el("article", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 space-y-3" + (v.anulado ? " opacity-60" : ""));
    art.dataset.envio = v.clave;
    const cab = el("div", "flex flex-wrap items-start justify-between gap-2");
    const tit = el("h2", "font-semibold text-brand-800 dark:text-white");
    tit.textContent = v.personas.map(codigo).join(", ") + " · " + (p.delegacion ? "Delegación " + p.delegacion + " (" + v.personas.length + (v.personas.length === 1 ? " persona" : " personas") + ")" : nombre(p));
    const ins = el("div", "flex flex-wrap gap-1");
    ins.append(el("span", "inline-block rounded px-2 py-0.5 text-xs font-semibold " + PAGO[v.estado].clase, "Pago: " + PAGO[v.estado].texto));
    ins.append(el("span", "inline-block rounded px-2 py-0.5 text-xs font-semibold " + (v.revisado ? "bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-100" : "bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-100"),
      v.revisado ? "✓ Visto bueno de tesorería" : "Sin visto bueno de tesorería"));
    if (v.anulado) ins.append(el("span", "inline-block rounded px-2 py-0.5 text-xs font-semibold bg-red-100 text-red-900 dark:bg-red-900 dark:text-red-100", "Anulada"));
    cab.append(tit, ins);
    art.append(cab);

    // El pago.
    const dl = el("dl", "grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-sm");
    fila(dl, "Monto", R.dinero(v.usd) + " · " + colones(v.crc));
    if (v.iva > 0) fila(dl, "IVA incluido", R.dinero(v.iva));
    fila(dl, "Método", metodo(p.pago_metodo));
    fila(dl, "Fecha y hora del depósito", deposito(p));
    fila(dl, "Referencia", p.pago_referencia || "—");
    fila(dl, "Pagó", p.delegacion ? nombre(p) + " (delegado)" : nombre(p));
    fila(dl, "Correo", p.correo);
    fila(dl, "Teléfono", p.telefono);
    fila(dl, "Se inscribió", window.HoraCR.fechaHora(p.creado));
    const codigos = v.personas.filter((x) => x.codigo_descuento).map((x) => x.codigo_descuento + " (" + x.descuento_pct + " %, " + codigo(x) + ")");
    if (codigos.length) fila(dl, "Códigos de descuento", codigos.join("; "));
    if (p.nota_organizacion) fila(dl, "Nota de administración", p.nota_organizacion);
    art.append(dl);

    // Los archivos: el comprobante y la exoneración del IVA.
    const arch = el("div", "flex flex-wrap gap-4 items-start");
    if (p.comprobante) { const c = el("div"); c.append(el("p", "text-xs text-brand-500 dark:text-brand-300 mb-1", "Comprobante")); c.append(window.Adjuntos.celda([p.comprobante], bajar, codigo(p) + " " + nombre(p), "comprobante")); arch.append(c); }
    const f = p.factura;
    if (f && f.exoneracion && f.exoneracion.documento) { const c = el("div"); c.append(el("p", "text-xs text-brand-500 dark:text-brand-300 mb-1", "Documento de exoneración del IVA")); c.append(window.Adjuntos.celda([f.exoneracion.documento], bajar, codigo(p) + " " + nombre(p), "exoneracion")); arch.append(c); }
    if (arch.childElementCount) art.append(arch);

    // La factura electrónica.
    if (f) {
      const df = el("dl", "grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-sm rounded-xl bg-brand-50 dark:bg-brand-950 p-3");
      const cap = el("p", "col-span-full font-semibold text-sm", "Factura electrónica"); df.append(cap);
      fila(df, "Identificación", (f.tipo || "") + " " + (f.identificacion || ""));
      fila(df, "Nombre o razón social", f.nombre);
      fila(df, "Correo para la factura", f.correo);
      fila(df, "Dirección", [f.provincia, f.canton, f.distrito, f.senas].filter(Boolean).join(", "));
      if (f.exoneracion) fila(df, "Exoneración del IVA", f.exoneracion.porcentaje + " % · documento " + f.exoneracion.numero + " · " + f.exoneracion.institucion + " · " + f.exoneracion.ley);
      art.append(df);
    }

    // Cada persona del envío, con su detalle.
    const det = el("details", "text-sm");
    det.append(el("summary", "cursor-pointer font-semibold", v.personas.length === 1 ? "Ver el detalle de la persona" : "Ver el detalle de las " + v.personas.length + " personas"));
    const tabla = el("table", "w-full mt-2 text-sm");
    const capt = el("caption", "sr-only", "Personas del envío " + codigo(p)); tabla.append(capt);
    const th = el("thead"); const tr = el("tr");
    ["Código", "Nombre", "Rol", "Documento", "Correo", "Teléfono", "Lo que pidió", "Monto"].forEach((c) => { const x = el("th", "text-left text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300 p-1", c); x.scope = "col"; tr.append(x); });
    th.append(tr); tabla.append(th);
    const tb = el("tbody");
    v.personas.forEach((x) => {
      const r = el("tr", "border-t border-brand-100 dark:border-brand-800 align-top");
      const pidio = [(x.torneos || []).map((t) => (R.TORNEOS[t] || { nombre: t }).nombre).join(" y "),
        x.parqueo ? "Parqueo " + (x.parqueo_dias || []).length + " día(s): " + R.dinero(x.parqueo_usd) : "",
        Number(x.comidas_usd) > 0 ? "Alimentación: " + R.dinero(x.comidas_usd) : "", x.hospedaje ? "Hospedaje" : ""].filter(Boolean).join(" · ");
      [codigo(x) + (x.estado === "anulada" ? " (anulada)" : ""), (x.titulo ? x.titulo + " " : "") + nombre(x), R.rolDe(x.rol, x.sexo),
        x.documento ? (DOC[x.documento_tipo] || "Documento") + " " + x.documento : "—", x.correo || "—", x.telefono || "—", pidio || "—", R.dinero(Number(x.monto_usd) || 0)]
        .forEach((t) => r.append(el("td", "p-1 break-words", t)));
      tb.append(r);
    });
    tabla.append(tb);
    const envolt = el("div", "overflow-x-auto"); envolt.append(tabla); det.append(envolt);
    art.append(det);

    // El visto bueno de tesorería.
    const tes = el("div", "flex flex-wrap items-end gap-3 border-t border-brand-100 dark:border-brand-800 pt-3");
    const lab = el("label", "flex items-center gap-2 text-sm font-semibold");
    const cb = el("input"); cb.type = "checkbox"; cb.checked = v.revisado; cb.dataset.vistoBueno = "";
    lab.append(cb, document.createTextNode(" Visto bueno de tesorería (lo encontré en el estado de cuenta)"));
    const nota = el("input", "flex-1 min-w-[12rem] bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded px-2 py-1 text-sm");
    nota.maxLength = 500; nota.placeholder = "Nota de tesorería (opcional)"; nota.value = v.nota; nota.dataset.notaTesoreria = "";
    nota.setAttribute("aria-label", "Nota de tesorería sobre el envío " + codigo(p));
    const g = el("button", "bg-accent-500 hover:bg-accent-600 text-brand-900 text-sm font-semibold px-3 py-1.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "Guardar");
    g.type = "button";
    g.addEventListener("click", () => guardar(v, cb.checked, nota.value));
    tes.append(lab, nota, g);
    if (v.revisado && v.cuando) tes.append(el("p", "w-full text-xs text-brand-500 dark:text-brand-300", "Visto bueno de " + (v.quien || "tesorería") + " el " + window.HoraCR.fechaHora(v.cuando) + "."));
    art.append(tes);
    return art;
  }

  async function guardar(v, revisado, nota) {
    const { data, error } = await window.sb.rpc("metropolitano_tesoreria_revisar", { p_id: v.principal.id, p_revisado: revisado, p_nota: nota });
    if (error) { window.Avisos.avisar("No se pudo guardar: " + error.message, { tipo: "error" }); return; }
    (data || []).forEach((d) => { const x = filas.find((y) => y.id === d.id); if (x) Object.assign(x, d); });
    window.Avisos.avisar("Guardado: " + v.personas.map(codigo).join(", ") + (revisado ? ", con visto bueno de tesorería." : ", sin visto bueno."));
    pintar();
  }

  function pintar() {
    const lista = filtrados();
    cifras(envios());
    const caja = $("envios"); caja.textContent = "";
    $("cuenta").textContent = lista.length === 1 ? "1 envío" : lista.length + " envíos";
    if (!lista.length) { caja.append(el("p", "text-sm text-brand-500 dark:text-brand-300", "No hay envíos con esos filtros.")); return; }
    lista.forEach((v) => caja.append(tarjeta(v)));
  }

  /* ---------- descargar ---------- */
  function descargar(blob, nombreArchivo) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nombreArchivo;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  // Un Excel con una fila por persona: el pago de su envío y su detalle.
  $("bajar-excel").addEventListener("click", () => {
    const cab = ["Código", "Envío", "Estado de la inscripción", "Delegación", "Apellidos", "Nombre", "Rol", "Documento", "Correo", "Teléfono", "Torneos", "Parqueo USD", "Alimentación USD",
      "Monto USD", "Monto CRC", "IVA USD", "Código de descuento", "Descuento %", "Método", "Referencia", "Fecha del depósito", "Hora del depósito", "Estado del pago",
      "Factura: identificación", "Factura: nombre", "Factura: correo", "Exoneración del IVA", "Nota de administración", "Visto bueno de tesorería", "Nota de tesorería", "Se inscribió"];
    const cuerpo = [];
    filtrados().forEach((v) => v.personas.forEach((x) => {
      const f = v.principal.factura;
      cuerpo.push([codigo(x), codigo(v.principal), x.estado, x.delegacion || "", x.apellidos, x.nombre, R.rolDe(x.rol, x.sexo), x.documento || "", x.correo || "", x.telefono || "",
        (x.torneos || []).join(", "), window.TablaExcel.numero(Number(x.parqueo_usd) || 0), window.TablaExcel.numero(Number(x.comidas_usd) || 0),
        window.TablaExcel.numero(Number(x.monto_usd) || 0), window.TablaExcel.numero(Number(x.monto_crc) || 0), window.TablaExcel.numero(Number(x.iva_usd) || 0),
        x.codigo_descuento || "", x.descuento_pct || "", metodo(v.principal.pago_metodo), v.principal.pago_referencia || "", v.principal.pago_fecha || "",
        v.principal.pago_hora ? String(v.principal.pago_hora).slice(0, 5) : "", PAGO[x.pago_estado].texto,
        f ? (f.tipo || "") + " " + (f.identificacion || "") : "", f ? f.nombre || "" : "", f ? f.correo || "" : "",
        f && f.exoneracion ? f.exoneracion.porcentaje + " % · " + f.exoneracion.numero : "", x.nota_organizacion || "",
        x.tesoreria_revisado_en ? "Sí, " + window.HoraCR.fechaHora(x.tesoreria_revisado_en) : "No", x.tesoreria_nota || "", window.HoraCR.fechaHora(x.creado)]);
    }));
    window.TablaExcel.bajar("Metropolitano 2026 - pagos para tesorería.xlsx", [{ nombre: "Pagos", filas: [cab, ...cuerpo] }]);
  });
  // Todos los comprobantes (de los envíos que se ven) en un .zip, cada uno con el código y el nombre.
  $("bajar-zip").addEventListener("click", async () => {
    const b = $("bajar-zip"), antes = b.textContent;
    const lista = filtrados().filter((v) => v.principal.comprobante);
    if (!lista.length) { window.Avisos.avisar("No hay comprobantes en los envíos que se ven."); return; }
    b.disabled = true;
    const partes = [];
    try {
      for (let i = 0; i < lista.length; i++) {
        const p = lista[i].principal;
        b.textContent = "Bajando " + (i + 1) + " de " + lista.length + "…";
        const blob = await bajar(p.comprobante);
        const ext = (p.comprobante.match(/\.([a-z0-9]+)$/i) || [, "bin"])[1];
        partes.push({ nombre: codigo(p) + " - " + window.Adjuntos.nombreSeguro(p.apellidos + ", " + p.nombre) + " - comprobante." + ext, bytes: new Uint8Array(await blob.arrayBuffer()) });
      }
      descargar(new Blob([window.TablaExcel.zip(partes)], { type: "application/zip" }), "Metropolitano 2026 - comprobantes.zip");
    } catch (e) {
      window.Avisos.avisar("No se pudo bajar un comprobante: " + (e.message || e), { tipo: "error" });
    } finally { b.disabled = false; b.textContent = antes; }
  });

  /* ---------- quién es de tesorería (solo administración) ---------- */
  async function cargarLista() {
    const { data, error } = await window.sb.rpc("metropolitano_tesoreria_ver");
    if (error) return;
    soyAdmin = true;
    $("lista-tesoreria").classList.remove("hidden");
    const ul = $("tesoreria-personas"); ul.textContent = "";
    if (!data.length) ul.append(el("li", "text-sm text-brand-500 dark:text-brand-300", "Todavía no hay nadie: agrega al tesorero con su correo."));
    data.forEach((t) => {
      const li = el("li", "flex flex-wrap items-center gap-2 text-sm");
      li.append(el("span", "font-semibold", t.nombre), el("span", "text-brand-500 dark:text-brand-300", t.correo || ""));
      if (t.correo) {
        const r = el("button", "border border-brand-300 dark:border-brand-600 text-xs font-semibold px-2 py-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "Reenviar la invitación");
        r.type = "button"; r.setAttribute("aria-label", "Reenviar la invitación a " + t.nombre);
        r.addEventListener("click", () => invitar(t.correo, "", r));
        li.append(r);
      }
      const q = el("button", "border border-brand-300 dark:border-brand-600 text-xs font-semibold px-2 py-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "Quitar");
      q.type = "button"; q.setAttribute("aria-label", "Quitar a " + t.nombre + " de tesorería");
      q.addEventListener("click", async () => {
        if (!(await window.Avisos.confirmar(t.nombre + " deja de ver los pagos del Metropolitano.", { titulo: "¿Quitar de tesorería?", aceptar: "Quitar de tesorería", peligro: true }))) return;
        const r = await window.sb.rpc("metropolitano_tesoreria_quitar", { p_persona: t.persona_id });
        if (r.error) { window.Avisos.avisar("No se pudo quitar: " + r.error.message, { tipo: "error" }); return; }
        cargarLista();
      });
      li.append(q); ul.append(li);
    });
  }
  /* Agregar (o volver a invitar) por correo: la Edge Function metropolitano-tesoreria-invitar
     crea la cuenta si no existe, la agrega a la lista y le manda la invitación para entrar
     directo (pedido del dueño, 28/11/2026). */
  async function invitar(correo, nombre, boton) {
    const antes = boton.textContent; boton.disabled = true; boton.textContent = "Mandando…";
    try {
      const { data, error } = await window.sb.functions.invoke("metropolitano-tesoreria-invitar", { body: { correo, nombre } });
      let msg = data && data.error;
      if (error && !msg) { try { msg = (await error.context.json()).error; } catch (e) { msg = error.message; } }
      if (msg || !data || !data.ok) { window.Avisos.avisar("No se pudo: " + (msg || "intenta de nuevo en un momento"), { tipo: "error" }); return false; }
      window.Avisos.avisar((data.nueva ? "Se creó su cuenta y quedó en tesorería. " : "Quedó en tesorería. ")
        + (data.correo_enviado ? "Le llegó la invitación a " + correo + (data.con_contrasena ? ", con su usuario y una contraseña provisional." : ".")
          : "Pero la invitación no salió: " + (data.error_correo || "revisa el correo") + "."), { tipo: data.correo_enviado ? "ok" : "error" });
      cargarLista();
      return true;
    } finally { boton.disabled = false; boton.textContent = antes; }
  }
  $("tesoreria-agregar").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const correo = $("tesoreria-correo").value.trim();
    if (!correo) return;
    if (await invitar(correo, $("tesoreria-nombre").value.trim(), ev.submitter || $("tesoreria-agregar").querySelector("button[type=submit]"))) {
      $("tesoreria-correo").value = ""; $("tesoreria-nombre").value = "";
    }
  });

  /* ---------- arranque ---------- */
  ["f-texto", "f-estado", "f-metodo", "f-tesoreria", "f-anuladas"].forEach((id) => $(id).addEventListener("input", pintar));
  async function cargar() {
    const { data, error } = await window.sb.rpc("metropolitano_tesoreria_pagos");
    if (error) return error;
    filas = Array.isArray(data) ? data : [];
    $("actualizado").textContent = "Al " + window.HoraCR.fechaHora(new Date()) + ".";
    pintar();
    return null;
  }
  $("actualizar").addEventListener("click", cargar);
  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html"; return; }
    const error = await cargar();
    $("loading").classList.add("hidden");
    if (error) { $("denegado").classList.remove("hidden"); return; }
    $("app").classList.remove("hidden");
    cargarLista();
  }
  // Para el verificador: si es administración.
  window.MetroTesoreria = { soyAdmin: () => soyAdmin };
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
