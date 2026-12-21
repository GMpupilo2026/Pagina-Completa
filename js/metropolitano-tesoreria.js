/* Tesorería del Metropolitano 2026 (metropolitano-tesoreria.html).
 *
 * Pedido del dueño (28/11/2026): «una página aparte para que el tesorero de
 * la federación pueda ir revisando también la información de pagos, donde se
 * vea la información de la persona detallada y que le quede fácil descargar y
 * verificar todo». Tesorería ve y descarga todo y deja su visto bueno o una
 * nota en cada pago; no cambia el estado del pago ni manda correos (eso es de
 * administración, en metropolitano-inscritos.html). Corrección del 29/11/2026
 * («que tesorería pueda cambiar el estado del pago»): ahora también lo deja
 * verificado, rechazado (con el motivo, que le llega a la persona) o por
 * revisar, con el mismo correo que manda administración.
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
  const MC = window.MetropolitanoComprobante;
  const PAGO = {
    por_revisar: { texto: "Por revisar", clase: "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100" },
    verificado: { texto: "Verificado", clase: "bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-100" },
    rechazado: { texto: "Rechazado", clase: "bg-red-100 text-red-900 dark:bg-red-900 dark:text-red-100" },
    no_aplica: { texto: "Sin costo", clase: "bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-100" },
  };
  const DOC = { cedula: "Cédula", dimex: "DIMEX", pasaporte: "Pasaporte", otro: "Documento" };
  let filas = [];
  let soyAdmin = false;
  let yo = null;

  const codigo = (x) => "MET-" + String(x.numero).padStart(4, "0");
  const nombre = (x) => x.nombre + " " + x.apellidos;
  // El descuento del código: «−20 %», o con un porcentaje distinto en cada cosa (desde el
  // 17/12/2026) «sin costo en el parqueo y 30 % de descuento en la inscripción».
  const textoDescuento = (x) => {
    const pcts = R.porcentajesCodigo(x.descuento_pct, x.descuento_aplica, x.descuento_porcentajes);
    return new Set(Object.values(pcts).filter(Boolean)).size > 1 ? R.textoCodigo(x.descuento_pct, x.descuento_aplica, null, x.descuento_porcentajes) : "−" + x.descuento_pct + " %";
  };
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
    datos.forEach(([k, v]) => { const d = el("div", "mo-cifra"); d.append(el("b", null, String(v)), el("span", null, k)); caja.append(d); });
  }

  /* ---------- cada envío ---------- */
  function fila(dl, k, v) { if (v == null || v === "") return; const d = el("div"); d.append(el("dt", "text-xs text-brand-500 dark:text-brand-300", k), el("dd", "font-semibold break-words", String(v))); dl.append(d); }
  const etiqueta = (texto) => el("p", "text-xs font-semibold uppercase tracking-wide text-brand-500 dark:text-brand-300", texto);
  const redondear = (x) => Math.round(x * 100) / 100;
  const enColones = (m) => m && R.METODOS[m] && R.METODOS[m].moneda === "CRC";

  /* Qué está pagando cada persona, para cotejar el monto con el comprobante
     (pedido del dueño, 29/11/2026: «que indique qué está pagando para
     verificar si calza los montos»). Cada torneo a su precio de lista (el de
     PayPal ya trae la comisión), el parqueo, la alimentación y el IVA, todo
     como quedó guardado; lo que no se explica con el precio de lista (un
     código de descuento, el recargo del 30 %, el 10 % senior) sale en su
     propia línea con la diferencia, así el total SIEMPRE es el monto guardado
     y nada se inventa. */
  /* Todo desglosado (pedido del dueño, 21/12/2026: «que desglose todo lo que
     está pagando»): la licencia FCA de un torneo, el 10 % senior y el recargo
     del 30 % de los clásicos, y cada comida, en su propia línea. Antes la
     licencia (₡5 000 = $10.87) caía en la línea de la diferencia y, en un
     cobro corregido a mano, salía con el motivo de la corrección. La licencia
     solo vale ₡0 o ₡5 000 (lo exige la base): si la fila no trae
     `licencia_crc` y lo que falta es justo ₡5 000 al tipo de cambio, es ella.
     El senior y el recargo, igual: se nombran solo si su cuenta calza al
     céntimo con lo guardado; si no, la diferencia queda en su línea. */
  function conceptos(x, metodoPago) {
    const L = [];
    const titulado = R.TITULOS_GRATIS.includes(String(x.titulo || "").toUpperCase());
    const tc = Number(x.tipo_cambio) || R.tipoCambioDe(x);
    const juega = !x.rol || x.rol === "jugador";
    const anioNac = x.nacimiento ? Number(String(x.nacimiento).slice(0, 4)) : null;
    const senior = anioNac ? R.ANIO_TORNEO - anioNac >= R.EDAD_SENIOR : null; // null: no se sabe
    const dia = x.creado ? window.HoraCR.dia(x.creado) : "";
    const conRecargo = juega && !titulado && dia && R.abierto(dia).recargo;
    const clave = metodoPago === "paypal" ? "paypal" : "usd";
    let lista = 0, recargoUsd = 0, seniorUsd = 0;
    (juega ? x.torneos || [] : []).forEach((t) => {
      const T = R.TORNEOS[t];
      if (!T) return;
      const base = titulado ? 0 : T[clave];
      let precio = base;
      const notas = [];
      if (titulado) notas.push("sin costo por título " + String(x.titulo).toUpperCase());
      if (T.clasico && !titulado) {
        // Como en R.precio(): el recargo y el senior sobre el precio de lista, redondeado una vez.
        const factorSenior = senior ? 1 - R.DESCUENTO_SENIOR : 1;
        if (senior) { precio = redondear(base * factorSenior); notas.push("−10 % senior"); }
        else if (senior === null) seniorUsd = redondear(seniorUsd + redondear(base * R.DESCUENTO_SENIOR));
        if (conRecargo) recargoUsd = redondear(recargoUsd + redondear(base * (1 + R.RECARGO) * factorSenior) - precio);
      }
      L.push([T.nombre + (notas.length ? " (" + notas.join(", ") + ")" : "") + (!titulado && metodoPago === "paypal" ? " · precio de PayPal ($" + T.usd + " + comisión)" : ""), precio]);
      lista = redondear(lista + precio);
    });
    const parqueo = Number(x.parqueo_usd) || 0, comidas = Number(x.comidas_usd) || 0, iva = Number(x.iva_usd) || 0, total = Number(x.monto_usd) || 0;
    if (parqueo > 0) { const n = (x.parqueo_dias || []).length; L.push(["Parqueo" + (n ? ", " + n + (n === 1 ? " día" : " días") : ""), parqueo]); lista = redondear(lista + parqueo); }
    if (comidas > 0) {
      const menu = (Array.isArray(x.menu) ? x.menu : []).filter((m) => Number(m.usd) > 0);
      const sumaMenu = redondear(menu.reduce((s, m) => s + Number(m.usd), 0));
      if (menu.length && Math.abs(sumaMenu - comidas) < 0.01) menu.forEach((m) => L.push([({ desayuno: "Desayuno", almuerzo: "Almuerzo", cena: "Cena" }[m.comida] || "Comida") + (m.nombre ? ": " + m.nombre : "") + (m.dias ? " (" + m.dias + (Number(m.dias) === 1 ? " día" : " días") + ")" : ""), redondear(Number(m.usd))]));
      else L.push(["Alimentación", comidas]);
      lista = redondear(lista + comidas);
    }
    const licenciaUsd = (crc) => (tc ? redondear(crc / tc) : 0);
    let licCrc = x.licencia_crc != null ? Number(x.licencia_crc) || 0 : 0;
    let diferencia = redondear(total - iva - lista - licenciaUsd(licCrc));
    const calza = (a, b) => b !== 0 && Math.abs(a - b) < 0.01;
    // Sin el dato de la base: ¿la diferencia es la licencia, con o sin el recargo?
    if (x.licencia_crc == null && total > 0 && R.LICENCIA_CRC) {
      const lic = licenciaUsd(R.LICENCIA_CRC);
      if (calza(diferencia, lic) || calza(diferencia - lic, recargoUsd) || calza(diferencia - lic, -seniorUsd)) { licCrc = R.LICENCIA_CRC; diferencia = redondear(diferencia - lic); }
    }
    const extras = [];
    if (calza(diferencia, recargoUsd)) { extras.push(["Recargo del 30 % por inscripción tardía (en los clásicos)", recargoUsd]); diferencia = 0; }
    else if (calza(diferencia, -seniorUsd)) { extras.push(["Descuento senior del 10 % (en los clásicos)", -seniorUsd]); diferencia = 0; }
    extras.forEach((e) => L.push(e));
    if (Math.abs(diferencia) >= 0.01) {
      L.push([x.codigo_descuento && diferencia < 0 ? "Código de descuento " + x.codigo_descuento + " (" + textoDescuento(x) + ")"
        : x.cobro_a_mano ? "Corrección a mano de tesorería (ver el motivo abajo)"
        : x.codigo_descuento ? "Código de descuento " + x.codigo_descuento + " (" + textoDescuento(x) + ")"
        : diferencia > 0 && conRecargo ? "Recargo del 30 % por inscripción tardía"
          : diferencia < 0 ? "Descuento sobre el precio de lista" : "Ajuste sobre el precio de lista", diferencia]);
    }
    if (iva > 0) L.push(["IVA 13 % (factura electrónica)", iva]);
    if (licCrc > 0) L.push(["Licencia FCA de un torneo (" + colones(licCrc) + ")", licenciaUsd(licCrc)]);
    if (!L.length) L.push([!juega ? "Sin costo: se inscribe como " + R.rolDe(x.rol, x.sexo).toLowerCase() : "Sin costo", 0]);
    return { lineas: L, total };
  }

  // El recuadro «Lo que debe calzar»: el monto esperado en la moneda del método,
  // los datos del depósito y el desglose por persona.
  function cotejo(v) {
    const p = v.principal, crc = enColones(p.pago_metodo);
    const caja = el("section", "rounded-xl border-2 border-accent-400 dark:border-accent-500 bg-brand-50 dark:bg-brand-950 p-4 space-y-3");
    caja.dataset.cotejo = "";
    caja.setAttribute("aria-label", "Lo que debe calzar con el estado de cuenta, envío " + codigo(p));
    const arriba = el("div", "grid sm:grid-cols-2 gap-x-6 gap-y-3");
    const esperado = el("div");
    esperado.append(etiqueta("Debe calzar con el comprobante"));
    const grande = el("p", "text-3xl font-bold text-brand-800 dark:text-white leading-tight", crc ? colones(v.crc) : R.dinero(v.usd));
    grande.dataset.esperado = "";
    esperado.append(grande, el("p", "text-sm text-brand-600 dark:text-brand-300", (crc ? "Equivale a " + R.dinero(v.usd) : "Equivale a " + colones(v.crc)) + " · " + metodo(p.pago_metodo)));
    const dl = el("dl", "grid grid-cols-2 gap-x-4 gap-y-2 text-sm content-start");
    fila(dl, "Fecha y hora del depósito", deposito(p));
    fila(dl, "Referencia", p.pago_referencia || "—");
    arriba.append(esperado, dl);
    caja.append(arriba);

    // El desglose: una tabla, con un subtítulo por persona si el envío es de varias.
    const varias = v.personas.length > 1;
    const tabla = el("table", "w-full text-sm");
    tabla.append(el("caption", "sr-only", "Qué está pagando el envío " + codigo(p)));
    const th = el("thead"), trh = el("tr");
    [["Qué está pagando", "text-left"], ["Monto", "text-right"]].forEach(([t, a]) => { const c = el("th", a + " text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300 pb-1", t); c.scope = "col"; trh.append(c); });
    th.append(trh); tabla.append(th);
    const tb = el("tbody");
    const linea = (texto, usd, clase, sangria) => { const r = el("tr", "border-t border-brand-200 dark:border-brand-800 " + (clase || "")); r.append(el("td", "py-1 pr-3 break-words" + (sangria ? " pl-4" : ""), texto),el("td", "py-1 text-right whitespace-nowrap tabular-nums", (usd < 0 ? "−" : "") + R.dinero(Math.abs(usd)))); tb.append(r); };
    v.personas.forEach((x) => {
      if (x.estado !== "activa") {
        if (varias) { const r = el("tr", "border-t border-brand-200 dark:border-brand-800"); r.append(el("td", "py-1 pr-3 line-through text-brand-500 dark:text-brand-300", codigo(x) + " " + nombre(x)), el("td", "py-1 text-right text-xs text-brand-500 dark:text-brand-300", "anulada, no cuenta")); tb.append(r); }
        return;
      }
      const c = conceptos(x, p.pago_metodo);
      if (varias) { const r = el("tr", "border-t border-brand-200 dark:border-brand-800"); const td = el("td", "pt-2 pb-1 font-semibold", codigo(x) + " · " + nombre(x) + " (" + R.rolDe(x.rol, x.sexo).toLowerCase() + ")"); td.colSpan = 2; r.append(td); tb.append(r); }
      c.lineas.forEach(([t, u]) => linea(t, u, "", varias));
      if (varias) linea("Subtotal de " + x.nombre, c.total, "font-semibold");
    });
    tabla.append(tb);
    const tf = el("tfoot"), rt = el("tr", "border-t-2 border-brand-400 dark:border-brand-500 font-bold");
    rt.append(el("td", "pt-2 pr-3", "Total del envío"), el("td", "pt-2 text-right whitespace-nowrap tabular-nums", R.dinero(v.usd) + (crc ? " = " + colones(v.crc) : "")));
    tf.append(rt); tabla.append(tf);
    const envolt = el("div", "overflow-x-auto"); envolt.append(tabla);
    caja.append(envolt);
    const notas = [];
    if (p.pago_metodo === "paypal") notas.push("Con PayPal el precio ya trae la comisión, como dicen las bases.");
    // El tipo de cambio con que se calculó la inscripción (el de venta del BCCR de ese día; antes del 5/12/2026, el de las bases).
    if (crc) notas.push("En colones, al tipo de cambio de venta del Banco Central del día en que se inscribió: ₡" + (Number(p.tipo_cambio) || R.TIPO_CAMBIO) + " por dólar (la licencia y el parqueo van exactos en colones).");
    else if (p.pago_metodo === "dolares") notas.push("La comisión de la transferencia la cubre quien se inscribe: puede entrar un poco menos.");
    if (notas.length) caja.append(el("p", "text-xs text-brand-600 dark:text-brand-300", notas.join(" ")));
    // La nota de cada corrección a mano del envío (la de la persona principal o la de otra, como sumar parqueo):
    // el motivo va aquí y no en el desglose, que dice qué se paga.
    v.personas.filter((x) => x.cobro_a_mano && x.cobro_a_mano.en && (x === p || x.estado === "activa")).forEach((x) => {
      const am = x.cobro_a_mano;
      const n = el("p", "text-xs font-semibold text-brand-700 dark:text-brand-200", "Cobro " + (varias && x !== p ? "de " + codigo(x) + " " : "") + "corregido a mano por " + (am.por_nombre || "tesorería") + " el "
        + window.HoraCR.fechaHora(am.en) + ". Motivo: " + (am.motivo || "—"));
      n.dataset.cobroAMano = ""; caja.append(n);
    });
    if (!v.anulado) caja.append(corregirCobro(v));
    if (!v.anulado) { const s = sumarParqueo(v); if (s) caja.append(s); }
    return caja;
  }

  /* Sumar días de parqueo (pedido del dueño, 17/12/2026: «agrega el botón para
     sumar días de parqueo»). El caso: alguien con parqueo del 27 al 30 pagó
     aparte el 26 y no había cómo agregarlo. Solo a quien ya tiene parqueo y
     solo suma. El monto que se muestra es una estimación con el precio del
     parqueo; el que vale lo calcula metropolitano_tesoreria_parqueo() con las
     reglas de la inscripción (invitado y árbitro sin costo, el código de
     descuento) y revisa el cupo de cada día. */
  let PARQUEO = null;
  const listaDias = (dias) => { const d = (dias || []).slice().sort(); return d.length ? (d.length === 1 ? "1 día: " : d.length + " días: ") + new Intl.ListFormat("es", { type: "conjunction" }).format(d.map(diaCorto)) : "ningún día"; };
  function estimarParqueo(x, n) {
    const crcDia = PARQUEO && Number(PARQUEO.precio_crc_dia);
    if (!crcDia || !n) return null;
    if ((x.parqueo_dias || []).length && !(Number(x.parqueo_usd) > 0)) return { usd: 0, crc: 0 };
    const pct = R.porcentajesCodigo(x.descuento_pct, x.descuento_aplica, x.descuento_porcentajes).parqueo;
    const lista = redondear(n * crcDia / (Number(x.tipo_cambio) || R.TIPO_CAMBIO));
    return { usd: redondear(lista - redondear(lista * pct / 100)), crc: Math.round(n * crcDia * (100 - pct) / 100) };
  }
  function sumarParqueo(v) {
    const personas = v.personas.filter((x) => x.estado === "activa" && x.parqueo && R.DIAS_PARQUEO.some((d) => !(x.parqueo_dias || []).includes(d)));
    if (!personas.length) return null;
    const det = el("details", "border-t border-brand-200 dark:border-brand-800 pt-2 text-sm"); det.dataset.sumarParqueo = "";
    det.append(el("summary", "cursor-pointer font-semibold", "Sumar días de parqueo"));
    const form = el("form", "mt-2 space-y-3");
    const quedan = {};
    ((PARQUEO && PARQUEO.dias) || []).forEach((d) => { quedan[d.dia] = d.quedan; });
    let sel = null;
    if (personas.length > 1) {
      sel = el("select", campo); sel.dataset.parqueoPersona = "";
      personas.forEach((x) => { const o = el("option", null, codigo(x) + " · " + nombre(x)); o.value = x.id; sel.append(o); });
      const l = el("label", "flex flex-col gap-1 text-xs font-semibold"); l.append(document.createTextNode("Persona"), sel); form.append(l);
    }
    const tiene = el("p", "text-xs text-brand-600 dark:text-brand-300"); tiene.dataset.parqueoTiene = "";
    const fs = el("fieldset", "space-y-1");
    fs.append(el("legend", "text-xs font-semibold mb-1", "Días que se suman"));
    const caja = el("div", "flex flex-wrap gap-x-4 gap-y-1"); fs.append(caja);
    const cuanto = el("p", "text-sm font-semibold"); cuanto.dataset.parqueoCuanto = ""; cuanto.setAttribute("aria-live", "polite");
    const persona = () => personas.find((x) => x.id === (sel ? sel.value : personas[0].id));
    const marcados = () => [...caja.querySelectorAll("input:checked")].map((c) => c.value);
    const recalcular = () => {
      const x = persona(), n = marcados().length, e = estimarParqueo(x, n);
      cuanto.textContent = !n ? "Marca al menos un día." : !e ? "La base calcula el monto con el precio del parqueo."
        : e.usd === 0 && e.crc === 0 ? "Sin costo: " + (n === 1 ? "el día nuevo no se cobra" : "los días nuevos no se cobran") + ", como su parqueo."
        : "Se suma al cobro, aproximadamente: " + colones(e.crc) + " (" + R.dinero(e.usd) + ")" + (Number(x.iva_usd) > 0 ? ". Lleva factura con IVA: el IVA del parqueo se corrige aparte en «Corregir los datos del cobro»." : ".");
    };
    const dibujar = () => {
      const x = persona();
      tiene.textContent = codigo(x) + " · placa " + [x.placa, x.placa2].filter(Boolean).join(" o ") + " · ya tiene " + listaDias(x.parqueo_dias) + ".";
      caja.textContent = "";
      R.DIAS_PARQUEO.filter((d) => !(x.parqueo_dias || []).includes(d)).forEach((d) => {
        const l = el("label", "inline-flex items-center gap-2");
        const c = el("input"); c.type = "checkbox"; c.value = d; c.dataset.parqueoDia = d;
        const lleno = d in quedan && quedan[d] <= 0;
        if (lleno) c.disabled = true;
        c.addEventListener("change", recalcular);
        l.append(c, document.createTextNode(diaCorto(d) + (lleno ? " (lleno)" : d in quedan ? " (quedan " + quedan[d] + ")" : "")));
        caja.append(l);
      });
      recalcular();
    };
    if (sel) sel.addEventListener("change", dibujar);
    const mot = el("input", campo + " w-full"); mot.maxLength = 500; mot.dataset.parqueoMotivo = "";
    mot.placeholder = "Por ejemplo: pagó el 26 por SINPE el 17/12";
    const lm = el("label", "flex flex-col gap-1 text-xs font-semibold"); lm.append(document.createTextNode("Por qué los sumas (queda anotado)"), mot);
    const g = el("button", "bg-accent-500 hover:bg-accent-600 text-brand-900 text-sm font-semibold px-3 py-1.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "Sumar los días");
    g.type = "submit";
    form.append(tiene, fs, cuanto, lm, g);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const x = persona(), dias = marcados();
      if (!dias.length) { window.Avisos.avisar("Marca qué días de parqueo sumas.", { tipo: "error" }); return; }
      if (!mot.value.trim()) { window.Avisos.avisar("Escribe por qué sumas los días: queda anotado.", { tipo: "error" }); mot.focus(); return; }
      g.disabled = true;
      const { data, error } = await window.sb.rpc("metropolitano_tesoreria_parqueo", { p_id: x.id, p_dias: dias, p_motivo: mot.value });
      g.disabled = false;
      if (error) { window.Avisos.avisar("No se pudieron sumar los días: " + error.message, { tipo: "error" }); return; }
      const fila = filas.find((y) => y.id === data.id);
      if (fila) Object.assign(fila, { parqueo_dias: data.parqueo_dias, parqueo_usd: data.parqueo_usd, monto_usd: data.monto_usd, monto_crc: data.monto_crc, pago_estado: data.pago_estado, cobro_a_mano: data.cobro_a_mano });
      window.Avisos.avisar("Parqueo de " + codigo(x) + ": ahora " + listaDias(data.parqueo_dias) + ". Se sumó "
        + (Number(data.sumado_crc) > 0 ? colones(data.sumado_crc) + " (" + R.dinero(Number(data.sumado_usd)) + ")" : "sin costo") + " al cobro.");
      pintar();
    });
    det.append(form);
    dibujar();
    return det;
  }

  /* Corregir a mano los datos del cobro (pedido del dueño, 29/11/2026: «que
     pueda cambiar manual datos de cobros»): un envío «sin costo» que igual
     pagó, o un depósito con la fecha, la hora, la referencia o el método mal
     puestos. El depósito va en todo el envío y el monto por persona; el motivo
     es obligatorio. Lo valida y lo anota metropolitano_tesoreria_cobro(). */
  const campo = "bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 rounded px-2 py-1 text-sm font-normal";
  function corregirCobro(v) {
    const p = v.principal;
    const det = el("details", "border-t border-brand-200 dark:border-brand-800 pt-2 text-sm"); det.dataset.corregirCobro = "";
    det.append(el("summary", "cursor-pointer font-semibold", "Corregir los datos del cobro"));
    const form = el("form", "mt-2 space-y-3");
    const rotulo = (texto, control) => { const l = el("label", "flex flex-col gap-1 text-xs font-semibold"); l.append(document.createTextNode(texto), control); return l; };
    const sel = el("select", campo); sel.dataset.cobroMetodo = "";
    [["", "—"]].concat(Object.keys(R.METODOS).map((k) => [k, R.METODOS[k].nombre])).forEach(([k, t]) => { const o = el("option", null, t); o.value = k; o.selected = (p.pago_metodo || "") === k; sel.append(o); });
    const ref = el("input", campo); ref.maxLength = 60; ref.value = p.pago_referencia || ""; ref.dataset.cobroReferencia = "";
    const fec = el("input", campo); fec.type = "date"; fec.max = window.HoraCR.hoy(); fec.min = "2026-01-01"; fec.value = p.pago_fecha || ""; fec.dataset.cobroFecha = "";
    const hor = el("input", campo); hor.type = "time"; hor.value = p.pago_hora ? String(p.pago_hora).slice(0, 5) : ""; hor.dataset.cobroHora = "";
    const dep = el("div", "grid grid-cols-2 sm:grid-cols-4 gap-3");
    dep.append(rotulo("Método", sel), rotulo("Referencia", ref), rotulo("Fecha del depósito", fec), rotulo("Hora del depósito", hor));
    form.append(dep);
    // El monto de cada persona activa; los colones se proponen al tipo de cambio de las bases y se pueden cambiar.
    const montos = [];
    v.personas.filter((x) => x.estado === "activa").forEach((x) => {
      const fila = el("div", "grid grid-cols-2 gap-3"); fila.dataset.cobroPersona = x.id;
      const usd = el("input", campo + " tabular-nums"); usd.type = "number"; usd.min = "0"; usd.max = "5000"; usd.step = "0.01"; usd.value = Number(x.monto_usd || 0).toFixed(2);
      const crc = el("input", campo + " tabular-nums"); crc.type = "number"; crc.min = "0"; crc.step = "1"; crc.value = String(Number(x.monto_crc || 0));
      const tc = Number(x.tipo_cambio) || R.TIPO_CAMBIO;
      usd.addEventListener("input", () => { const n = Number(usd.value); if (Number.isFinite(n)) crc.value = String(Math.round(n * tc)); });
      fila.append(rotulo("Monto de " + nombre(x) + " en dólares", usd), rotulo("En colones (₡" + tc + " por dólar)", crc));
      form.append(fila); montos.push({ x, usd, crc });
    });
    const mot = el("input", campo + " w-full"); mot.maxLength = 500; mot.required = true; mot.dataset.cobroMotivo = "";
    mot.placeholder = "Por ejemplo: el código era del 50 %, pagó por SINPE";
    form.append(rotulo("Por qué lo corriges (queda anotado)", mot));
    const g = el("button", "bg-accent-500 hover:bg-accent-600 text-brand-900 text-sm font-semibold px-3 py-1.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "Guardar la corrección");
    g.type = "submit";
    form.append(g);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (!mot.value.trim()) { window.Avisos.avisar("Escribe por qué corriges el cobro: queda anotado.", { tipo: "error" }); mot.focus(); return; }
      if (hor.value && !fec.value) { window.Avisos.avisar("Para poner la hora del depósito hace falta la fecha.", { tipo: "error" }); fec.focus(); return; }
      const lista = montos.map(({ x, usd, crc }) => ({ id: x.id, usd: Math.round(Number(usd.value) * 100) / 100, crc: Math.round(Number(crc.value)) }));
      if (lista.some((m) => !Number.isFinite(m.usd) || !Number.isFinite(m.crc) || m.usd < 0 || m.crc < 0)) { window.Avisos.avisar("Revisa los montos: tienen que ser números de 0 para arriba.", { tipo: "error" }); return; }
      g.disabled = true;
      const { data, error } = await window.sb.rpc("metropolitano_tesoreria_cobro", {
        p_id: p.id, p_metodo: sel.value || null, p_referencia: ref.value, p_fecha: fec.value || null, p_hora: hor.value || null, p_montos: lista, p_motivo: mot.value,
      });
      g.disabled = false;
      if (error) { window.Avisos.avisar("No se pudo corregir el cobro: " + error.message, { tipo: "error" }); return; }
      (data || []).forEach((d) => { const x = filas.find((y) => y.id === d.id); if (x) Object.assign(x, d); });
      window.Avisos.avisar("Cobro corregido: " + v.personas.map(codigo).join(", ") + ".");
      pintar();
    });
    det.append(form);
    return det;
  }

  function tarjeta(v) {
    const p = v.principal;
    const art = el("article", "mo-panel mo-envio p-4 sm:p-5 space-y-4" + (v.anulado ? " opacity-60" : ""));
    art.dataset.envio = v.clave;
    const cab = el("div", "flex flex-wrap items-start justify-between gap-2");
    const tit = el("h2", "mo-envio-titulo");
    tit.textContent = v.personas.map(codigo).join(", ") + " · " + (p.delegacion ? "Delegación " + p.delegacion + " (" + v.personas.length + (v.personas.length === 1 ? " persona" : " personas") + ")" : nombre(p));
    const ins = el("div", "flex flex-wrap gap-1");
    ins.append(el("span", "inline-block rounded px-2 py-0.5 text-xs font-semibold " + PAGO[v.estado].clase, "Pago: " + PAGO[v.estado].texto));
    ins.append(el("span", "inline-block rounded px-2 py-0.5 text-xs font-semibold " + (v.revisado ? "bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-100" : "bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-100"),
      v.revisado ? "✓ Visto bueno de tesorería" : "Sin visto bueno de tesorería"));
    if (v.anulado) ins.append(el("span", "inline-block rounded px-2 py-0.5 text-xs font-semibold bg-red-100 text-red-900 dark:bg-red-900 dark:text-red-100", "Anulada"));
    cab.append(tit, ins);
    art.append(cab);

    // Lo que debe calzar (izquierda) junto al comprobante (derecha): se cotejan de un vistazo.
    const f = p.factura;
    const medio = el("div", "grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] items-start");
    medio.append(cotejo(v));
    const arch = el("div", "flex flex-wrap lg:flex-col gap-4 items-start");
    const tituloArchivo = codigo(p) + " " + nombre(p);
    if (p.comprobante) {
      const todos = MC.rutas(p);
      const c = el("div", "space-y-2"); c.dataset.comprobantes = "";
      c.append(etiqueta(todos.length === 1 ? "Comprobante" : todos.length + " comprobantes"), el("p", "text-xs text-brand-500 dark:text-brand-300 mb-1", "Tócalo para verlo en grande"));
      c.append(window.Adjuntos.celda(todos, bajar, tituloArchivo, "comprobante", { ventana: true, grande: true }));
      c.append(MC.detalle(p, comun(v)));
      // Si pagaron por separado, se agrega otro; cambiar el primero es de administración (la base lo exige igual).
      if (!v.anulado) c.append(adjuntar(v, "Agregar otro comprobante"));
      if (soyAdmin && !v.anulado) c.append(adjuntar(v, "Cambiar el primer comprobante", true));
      arch.append(c);
    } else {
      const c = el("div", "space-y-2"); c.dataset.sinComprobante = "";
      c.append(el("p", "text-sm text-brand-500 dark:text-brand-300", "Sin comprobante."));
      if (!v.anulado) c.append(adjuntar(v, "Adjuntar comprobante"));
      arch.append(c);
    }
    if (f && f.exoneracion && f.exoneracion.documento) { const c = el("div"); c.append(etiqueta("Exoneración del IVA")); c.append(window.Adjuntos.celda([f.exoneracion.documento], bajar, tituloArchivo, "exoneracion", { ventana: true })); arch.append(c); }
    medio.append(arch);
    art.append(medio);

    // Quién pagó.
    const dl = el("dl", "grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-sm");
    fila(dl, "Pagó", p.delegacion ? nombre(p) + " (delegado)" : nombre(p));
    fila(dl, "Correo", p.correo);
    fila(dl, "Teléfono", p.telefono);
    fila(dl, "Se inscribió", window.HoraCR.fechaHora(p.creado));
    if (p.nota_organizacion) fila(dl, "Nota de administración", p.nota_organizacion);
    art.append(dl);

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

    // El estado del pago (pedido del dueño, 29/11/2026). «Sin costo» y anular siguen en administración.
    if (!v.anulado && v.estado !== "no_aplica") art.append(estadoPago(v));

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
    if (v.revisado && v.cuando) tes.append(el("p", "w-full text-xs text-brand-500 dark:text-brand-300", "Visto bueno de " + (v.quien || "tesorería") + " el " + window.HoraCR.fechaHora(v.cuando).replace(/\.?$/, ".")));
    art.append(tes);
    return art;
  }

  /* Adjuntar el comprobante a mano o agregar otro (pedidos del dueño, 29/11/2026):
     un pago que llegó por otro lado o por WhatsApp, o que se pagó por
     separado. El botón y las reglas están en js/metropolitano-comprobante.js
     (una sola copia con la lista de administración). El estado del pago no cambia. */
  const comun = (v) => ({
    id: v.principal.id, clave: v.clave, etiqueta: "el envío " + codigo(v.principal), yo, admin: soyAdmin, hayOtro: !!v.principal.comprobante,
    listo: (data) => { data.forEach((d) => { const x = filas.find((y) => y.id === d.id); if (x) Object.assign(x, d); }); pintar(); },
  });
  function adjuntar(v, texto, reemplazar) {
    return MC.boton(Object.assign(comun(v), { texto, reemplazar: !!reemplazar }));
  }

  /* Cambiar el estado del pago de todo el envío: metropolitano_tesoreria_pago()
     lo deja igual que administración y dispara el mismo correo. Rechazar pide
     el motivo, que es lo que le llega a la persona. */
  function estadoPago(v) {
    const p = v.principal;
    // La fila a la que se le pide el cambio: una activa que se cobra (la base cambia el resto del grupo).
    const objetivo = v.personas.find((x) => x.estado === "activa" && x.pago_estado !== "no_aplica") || p;
    const caja = el("div", "flex flex-wrap items-end gap-3 border-t border-brand-100 dark:border-brand-800 pt-3");
    caja.dataset.estadoPago = "";
    const lab = el("label", "text-sm font-semibold flex flex-col gap-1");
    lab.append(document.createTextNode("Estado del pago"));
    const sel = el("select", "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded px-2 py-1 text-sm font-normal");
    ["por_revisar", "verificado", "rechazado"].forEach((k) => { const o = el("option", null, PAGO[k].texto); o.value = k; o.selected = k === v.estado; sel.append(o); });
    sel.setAttribute("aria-label", "Estado del pago del envío " + codigo(p));
    lab.append(sel);
    const motivo = el("input", "flex-1 min-w-[12rem] bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded px-2 py-1 text-sm");
    motivo.maxLength = 500; motivo.placeholder = "Motivo del rechazo (le llega a la persona)"; motivo.dataset.motivo = "";
    motivo.value = v.estado === "rechazado" ? (p.nota_organizacion || "") : "";
    motivo.setAttribute("aria-label", "Motivo del rechazo del envío " + codigo(p) + " (le llega a la persona)");
    const verMotivo = () => { motivo.hidden = sel.value !== "rechazado"; };
    sel.addEventListener("change", verMotivo); verMotivo();
    const b = el("button", "border border-accent-500 text-sm font-semibold px-3 py-1.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "Cambiar el estado");
    b.type = "button";
    b.addEventListener("click", async () => {
      if (sel.value === "rechazado" && !motivo.value.trim()) { window.Avisos.avisar("Escribe el motivo del rechazo: le llega a la persona.", { tipo: "error" }); motivo.focus(); return; }
      if (sel.value === v.estado && sel.value !== "rechazado") { window.Avisos.avisar("El pago ya está " + PAGO[sel.value].texto.toLowerCase() + "."); return; }
      b.disabled = true;
      const { data, error } = await window.sb.rpc("metropolitano_tesoreria_pago", { p_id: objetivo.id, p_pago_estado: sel.value, p_motivo: sel.value === "rechazado" ? motivo.value : null });
      b.disabled = false;
      if (error) { window.Avisos.avisar("No se pudo cambiar el estado: " + error.message, { tipo: "error" }); return; }
      (data || []).forEach((d) => { const x = filas.find((y) => y.id === d.id); if (x) Object.assign(x, d); });
      window.Avisos.avisar("Pago " + PAGO[sel.value].texto.toLowerCase() + ": " + v.personas.map(codigo).join(", ") + "."
        + (sel.value !== "por_revisar" && sel.value !== v.estado ? " No se mandó ningún correo: el aviso lo manda administración desde la lista de inscritos." : ""));
      pintar();
    });
    caja.append(lab, motivo, b);
    return caja;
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
    const cab = ["Código", "Envío", "Estado de la inscripción", "Delegación", "Apellidos", "Nombre", "Rol", "Documento", "Correo", "Teléfono", "Torneos", "Parqueo USD", "Días de parqueo", "Placas", "Alimentación USD",
      "Monto USD", "Monto CRC", "IVA USD", "Código de descuento", "Descuento %", "Método", "Referencia", "Fecha del depósito", "Hora del depósito", "Estado del pago",
      "Factura: identificación", "Factura: nombre", "Factura: correo", "Exoneración del IVA", "Nota de administración", "Visto bueno de tesorería", "Nota de tesorería", "Se inscribió"];
    const cuerpo = [];
    filtrados().forEach((v) => v.personas.forEach((x) => {
      const f = v.principal.factura;
      cuerpo.push([codigo(x), codigo(v.principal), x.estado, x.delegacion || "", x.apellidos, x.nombre, R.rolDe(x.rol, x.sexo), x.documento || "", x.correo || "", x.telefono || "",
        (x.torneos || []).join(", "), window.TablaExcel.numero(Number(x.parqueo_usd) || 0),
        // Los días de parqueo pagados (pedido del dueño, 29/11/2026), en el mismo texto que el .zip.
        x.parqueo ? textoDias(x) : "", x.parqueo ? [x.placa, x.placa2].filter(Boolean).join(" o ") : "", window.TablaExcel.numero(Number(x.comidas_usd) || 0),
        window.TablaExcel.numero(Number(x.monto_usd) || 0), window.TablaExcel.numero(Number(x.monto_crc) || 0), window.TablaExcel.numero(Number(x.iva_usd) || 0),
        x.codigo_descuento || "", x.descuento_pct || "", metodo(v.principal.pago_metodo), v.principal.pago_referencia || "", v.principal.pago_fecha || "",
        v.principal.pago_hora ? String(v.principal.pago_hora).slice(0, 5) : "", PAGO[x.pago_estado].texto,
        f ? (f.tipo || "") + " " + (f.identificacion || "") : "", f ? f.nombre || "" : "", f ? f.correo || "" : "",
        f && f.exoneracion ? f.exoneracion.porcentaje + " % · " + f.exoneracion.numero : "", x.nota_organizacion || "",
        x.tesoreria_revisado_en ? "Sí, " + window.HoraCR.fechaHora(x.tesoreria_revisado_en) : "No", x.tesoreria_nota || "", window.HoraCR.fechaHora(x.creado)]);
    }));
    window.TablaExcel.bajar("Metropolitano 2026 - pagos para tesoreria.xlsx", [{ nombre: "Pagos", filas: [cab, ...cuerpo] }]);
  });
  /* El texto de los días de parqueo pagados, uno por persona con parqueo
     (pedido del dueño, 29/11/2026: «que en el .zip también salgan los días de
     parqueo»). Vacío si nadie en esos envíos pidió parqueo. */
  const diaCorto = (d) => window.HoraCR.fecha(d, { day: "numeric", month: "short", weekday: "short" });
  // «pagó 2 días: sáb. 26 dic. y dom. 27 dic.»: lo usan el .zip y el Excel.
  function textoDias(x) {
    const d = (x.parqueo_dias || []).slice().sort();
    return d.length ? "pagó " + (d.length === 1 ? "1 día: " : d.length + " días: ") + new Intl.ListFormat("es", { type: "conjunction" }).format(d.map(diaCorto)) : "sin días pagados";
  }
  function diasDeParqueo(envios) {
    const lineas = [];
    envios.forEach((v) => v.personas.filter((x) => x.parqueo && x.estado !== "anulada").forEach((x) => {
      lineas.push(codigo(x) + " (envío " + codigo(v.principal) + ") · " + nombre(x) + " · " + textoDias(x) + " · " + R.dinero(Number(x.parqueo_usd) || 0));
    }));
    const fin = String.fromCharCode(13, 10);
    return lineas.length ? "Metropolitano 2026 · días de parqueo pagados" + fin + fin + lineas.join(fin) + fin : "";
  }
  // Todos los comprobantes (de los envíos que se ven) en un .zip, cada uno con el código y el nombre.
  $("bajar-zip").addEventListener("click", async () => {
    const b = $("bajar-zip"), antes = b.textContent;
    const lista = filtrados().flatMap((v) => MC.rutas(v.principal).map((ruta, i, t) => ({ p: v.principal, ruta, n: t.length > 1 ? " " + (i + 1) : "" })));
    const parqueo = diasDeParqueo(filtrados());
    if (!lista.length && !parqueo) { window.Avisos.avisar("No hay comprobantes en los envíos que se ven."); return; }
    b.disabled = true;
    // Los días de parqueo que pagó cada quien, para cotejarlos con el comprobante.
    const partes = parqueo ? [{ nombre: "Parqueo - días pagados.txt", bytes: new TextEncoder().encode(parqueo) }] : [];
    try {
      for (let i = 0; i < lista.length; i++) {
        const { p, ruta, n } = lista[i];
        b.textContent = "Bajando " + (i + 1) + " de " + lista.length + "…";
        const blob = await bajar(ruta);
        const ext = (ruta.match(/\.([a-z0-9]+)$/i) || [, "bin"])[1];
        partes.push({ nombre: codigo(p) + " - " + window.Adjuntos.nombreSeguro(p.apellidos + ", " + p.nombre) + " - comprobante" + n + "." + ext, bytes: new Uint8Array(await blob.arrayBuffer()) });
      }
      descargar(new Blob([window.TablaExcel.zip(partes)], { type: "application/zip" }), "Metropolitano 2026 - comprobantes.zip");
    } catch (e) {
      window.Avisos.avisar("No se pudo bajar un comprobante: " + (e.message || e), { tipo: "error" });
    } finally { b.disabled = false; b.textContent = antes; }
  });

  /* ---------- la revisión de pagos en Excel (pedido del dueño, 20/12/2026) ----------
     La sube administración a un bucket privado aparte; la base decide quién la
     baja. El nombre dice de cuándo son los datos, en hora de Costa Rica:
     «revision-de-pagos_2026-12-18_2220.xlsx». Se ofrece la más nueva. */
  const REVISION = /^revision-de-pagos_(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})\.xlsx$/;
  let revision = null;
  async function cargarRevision() {
    const { data, error } = await window.sb.storage.from("metropolitano-tesoreria").list("", { limit: 100 });
    revision = error || !Array.isArray(data) ? null : data.filter((a) => REVISION.test(a.name)).sort((a, b) => (a.name < b.name ? 1 : -1))[0] || null;
    $("revision").classList.toggle("hidden", !revision);
    if (!revision) return;
    const [, dia, h, m] = revision.name.match(REVISION);
    const mb = Number(revision.metadata && revision.metadata.size) / 1e6;
    $("revision-fecha").textContent = "Con los datos del " + window.HoraCR.fecha(dia) + ", " + window.HoraCR.hora(dia + "T" + h + ":" + m + ":00-06:00").replace(/\.$/, "") + ".";
    $("bajar-revision").textContent = "⬇ Revisión de pagos" + (mb ? " (" + mb.toFixed(1).replace(".", ",") + " MB)" : "");
  }
  $("bajar-revision").addEventListener("click", async () => {
    const b = $("bajar-revision"), antes = b.textContent;
    b.disabled = true; b.textContent = "Bajando…";
    try {
      const { data, error } = await window.sb.storage.from("metropolitano-tesoreria").download(revision.name);
      if (error) throw error;
      descargar(data, "Metropolitano 2026 - revision de pagos " + revision.name.match(REVISION)[1] + ".xlsx");
    } catch (e) {
      window.Avisos.avisar("No se pudo bajar la revisión: " + (e.message || e), { tipo: "error" });
    } finally { b.disabled = false; b.textContent = antes; }
  });

  /* ---------- quién es de tesorería (solo administración) ---------- */
  async function cargarLista() {
    const { data, error } = await window.sb.rpc("metropolitano_tesoreria_ver");
    if (error) return;
    // La primera vez que se sabe que es administración, las tarjetas suman «Cambiar el primer comprobante».
    if (!soyAdmin) { soyAdmin = true; pintar(); }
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
    // Con el precio y los cupos del parqueo, para «Sumar días de parqueo» (sin ellos, decide la base).
    const [{ data, error }, pq] = await Promise.all([window.sb.rpc("metropolitano_tesoreria_pagos"),
      window.sb.rpc("metropolitano_parqueo_ver").then((r) => r, () => ({ error: true }))]);
    if (error) return error;
    PARQUEO = !pq.error && pq.data && typeof pq.data === "object" ? pq.data : null;
    filas = Array.isArray(data) ? data : [];
    $("actualizado").textContent = "Al " + window.HoraCR.fechaHora(new Date()) + ".";
    pintar();
    return null;
  }
  $("actualizar").addEventListener("click", async () => {
    const error = await cargar();
    if (error) window.Avisos.avisar("No se pudo actualizar: " + (error.message || "intenta de nuevo en un momento"), { tipo: "error" });
  });
  $("fallo-reintentar").addEventListener("click", () => window.location.reload());
  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html"; return; }
    yo = data.session.user.id;
    const error = await cargar();
    $("loading").classList.add("hidden");
    // El candado es solo para quien no tiene permiso (42501). Cualquier otro error se dice como
    // error: del 17 al 18/12/2026 la función estuvo rota y el candado lo escondió.
    if (error && error.code === "42501") { $("denegado").classList.remove("hidden"); return; }
    if (error) {
      $("fallo-detalle").textContent = [error.code, error.message].filter(Boolean).join(": ");
      $("fallo").classList.remove("hidden");
      return;
    }
    $("app").classList.remove("hidden");
    cargarLista();
    cargarRevision();
  }
  // Para el verificador: si es administración.
  window.MetroTesoreria = { soyAdmin: () => soyAdmin };
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
