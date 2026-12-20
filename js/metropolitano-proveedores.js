/* Los proveedores y la limpieza del Metropolitano 2026, en
 * metropolitano-inscritos.html: cada uno en su ventana, que abre su ficha de
 * las cifras.
 *
 * Pedido del dueño (19/12/2026): «agrega una ficha que se llame proveedores,
 * que podamos agregar el proveedor, lo que vende, lo que pagan por el puesto,
 * y otra de limpieza similar». Y después (19/12/2026): «agrega una ficha de
 * patrocinadores igual que proveedores».
 *
 * Una sola tabla, public.metropolitano_proveedores, con `area`:
 *   - «proveedor»: vende en el torneo y le paga a la organización por el
 *     puesto (ingreso);
 *   - «patrocinador»: aporta a la organización (ingreso);
 *   - «limpieza»: la organización le paga (gasto).
 * Solo administración la lee y la escribe, y cada cambio queda en la bitácora
 * de auditoría. Un monto en colones se pasa a dólares con el tipo de cambio de
 * venta del día en que se anota, y ese queda guardado (como en el balance).
 *
 * El balance (js/metropolitano-balance.js) los suma solo con lineas(): el
 * puesto de un proveedor y el aporte de un patrocinador entran como ingreso
 * cuando están pagados, y la limpieza
 * sale como gasto siempre. resumen(area) da lo que dicen sus fichas. Cuando la
 * lista cambia, avisa con el evento «metropolitano-proveedores» para que la
 * página vuelva a pintar las cifras y el balance.
 *
 * La ventana de limpieza muestra además el rol del personal de apoyo (los
 * días, los horarios y los puestos que mandó el dueño el 19/12/2026, en
 * ROL_APOYO). El monto de cada fila se puede cambiar («Cambiar monto»): al
 * anotar a alguien muchas veces todavía no se sabe cuánto se le paga.
 *
 * Todo lo que escribe la persona va por textContent. Ver «Proveedores y
 * limpieza del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const R = window.MetropolitanoReglas;
  const $ = (id) => document.getElementById(id);
  let filas = null; // null: todavía no se leyeron
  let errorLectura = "";

  const AREAS = {
    proveedor: {
      caja: "proveedores", nombre: "Proveedor", detalle: "Lo que vende", monto: "Lo que paga por el puesto",
      pagado: "Ya pagó el puesto", pendiente: "Todavía no paga el puesto", tipo: "ingreso",
      ejemplo: "Café, repostería, libros de ajedrez…", vacio: "Todavía no hay proveedores. Agrega el primero arriba.",
      agregar: "Agregar el proveedor", nota: "Opcional: dónde va el puesto, cómo se paga…",
      concepto: "Puesto de ", cobrado: "cobrado ", falta: "falta cobrar ", tabla: "Proveedores del Metropolitano 2026",
      intro: "Quienes venden en el torneo y le pagan a la organización por su puesto. Lo que ya pagaron entra solo al balance como ingreso. Solo administración ve esta lista, y cada cambio queda en la bitácora.",
    },
    patrocinador: {
      caja: "patrocinadores", nombre: "Patrocinador", detalle: "Lo que aporta o recibe", monto: "Lo que aporta",
      pagado: "Ya lo aportó", pendiente: "Todavía no lo aporta", tipo: "ingreso",
      ejemplo: "Logo en la camiseta, premios en especie…", vacio: "Todavía no hay patrocinadores. Agrega el primero arriba.",
      agregar: "Agregar el patrocinador", nota: "Opcional: contacto, cómo y cuándo paga…",
      concepto: "Patrocinio de ", cobrado: "cobrado ", falta: "falta cobrar ", tabla: "Patrocinadores del Metropolitano 2026",
      intro: "Quienes patrocinan el torneo y lo que aportan. Lo que ya aportaron entra solo al balance como ingreso; un aporte en especie se anota con monto 0. Solo administración ve esta lista, y cada cambio queda en la bitácora.",
    },
    limpieza: {
      caja: "limpieza", nombre: "Quién limpia", detalle: "Lo que hace", monto: "Lo que se le paga",
      pagado: "Ya se le pagó", pendiente: "Todavía no se le paga", tipo: "gasto",
      ejemplo: "Limpieza de la sala y los baños, los 5 días…", vacio: "Todavía no hay nadie de limpieza. Agrega el primero arriba.",
      agregar: "Agregar a limpieza", nota: "Opcional: horario, cómo se le paga…",
      concepto: "Limpieza: ", cobrado: "pagado ", falta: "falta pagar ", tabla: "Limpieza del Metropolitano 2026",
      intro: "Quienes hacen la limpieza y lo que se les paga. Entra solo al balance como gasto (esté pagado o no, como los premios). Solo administración ve esta lista, y cada cambio queda en la bitácora.",
    },
  };

  /* El rol del personal de apoyo (entrada y limpieza), tal como lo mandó el
     dueño el 19/12/2026. Horas de Costa Rica. */
  const SALA = "Sala de torneo y baños de jugadores", BANOS = "Baños de acompañantes y espacios";
  const ROL_APOYO = [
    { dia: "Jueves 24 de diciembre", antes: true, horario: "1:00 p.m. – 4:00 p.m.", personas: 2 },
    { dia: "Viernes 25 de diciembre", antes: true, horario: "1:00 p.m. – 4:00 p.m.", personas: 2 },
    { dia: "Sábado 26 de diciembre", puestos: [SALA, BANOS], personas: 3 },
    { dia: "Domingo 27 de diciembre", puestos: [SALA, BANOS, "Apoyo en las otras áreas"], personas: 4 },
    { dia: "Lunes 28 de diciembre", puestos: [SALA, BANOS, "Apoyo en las otras áreas (ese día llega más gente)"], personas: 4 },
    { dia: "Martes 29 de diciembre", puestos: [SALA, BANOS, "Apoyo en las otras áreas (ese día llega más gente)"], personas: 4 },
    { dia: "Miércoles 30 de diciembre", puestos: [SALA, BANOS, "Apoyo en las otras áreas (ese día llega más gente)"], personas: 4 },
  ];
  const ENTRADA = "7:30 a.m. – 5:00 p.m.", LIMPIEZA = "8:00 a.m. – 5:00 p.m.";

  function rolApoyo() {
    const d = el("details", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 mb-4");
    d.id = "limpieza-rol"; d.open = true;
    const turnos = ROL_APOYO.reduce((t, x) => t + x.personas, 0);
    d.append(el("summary", "font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded",
      "Rol del personal de apoyo: " + turnos + " turnos en " + ROL_APOYO.length + " días"));
    const env = el("div", "overflow-x-auto mt-3");
    const t = el("table", "w-full text-sm");
    t.append(el("caption", "sr-only", "Rol del personal de apoyo del Metropolitano 2026"));
    const th = el("thead", "text-left text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300 border-b border-brand-200 dark:border-brand-700");
    const trh = el("tr");
    ["Día", "Entrada", "Limpieza", "Personas"].forEach((x) => { const c = el("th", "p-2", x); c.scope = "col"; trh.append(c); });
    th.append(trh);
    const tb = el("tbody");
    ROL_APOYO.forEach((x) => {
      const tr = el("tr", "border-b border-brand-100 dark:border-brand-800 align-top");
      const dia = el("th", "p-2 text-left font-semibold whitespace-nowrap", x.dia); dia.scope = "row";
      if (x.antes) dia.append(el("span", "block text-xs font-normal text-brand-600 dark:text-brand-300", "Antes del torneo"));
      const entrada = el("td", "p-2", x.antes ? "—" : "1 persona · " + ENTRADA);
      const limpieza = el("td", "p-2");
      if (x.antes) limpieza.textContent = x.personas + " personas · " + x.horario;
      else {
        limpieza.append(el("span", "block", x.puestos.length + " personas · " + LIMPIEZA));
        const ol = el("ol", "list-decimal ms-5 text-brand-600 dark:text-brand-300");
        x.puestos.forEach((q) => ol.append(el("li", "", q)));
        limpieza.append(ol);
      }
      tr.append(dia, entrada, limpieza, el("td", "p-2 font-semibold", String(x.personas)));
      tb.append(tr);
    });
    t.append(th, tb); env.append(t); d.append(env);
    d.append(el("p", "text-xs text-brand-500 dark:text-brand-300 mt-2", "Horas de Costa Rica. La entrada abre a las 7:30 a.m.; la limpieza empieza a las 8:00 a.m."));
    return d;
  }

  const usdDe = (f) => (f.moneda === "CRC" ? Number(f.monto) / Number(f.tipo_cambio) : Number(f.monto));
  // En colones: lo anotado en colones, exacto; lo anotado en dólares, al tipo de cambio de hoy.
  const crcDe = (f) => Math.round(f.moneda === "CRC" ? Number(f.monto) : Number(f.monto) * R.TIPO_CAMBIO);
  const redondear = (v) => Math.round(v * 100) / 100;
  const textoMonto = (f) => (f.moneda === "CRC" ? R.colones(Number(f.monto)) + " (" + R.dinero(redondear(usdDe(f))) + ")" : R.ambos(Number(f.monto)));

  async function leer() {
    if (!window.sb) { filas = []; return; }
    const { data, error } = await window.sb.from("metropolitano_proveedores").select("*").order("creado_en").order("id").range(0, 999);
    if (error) { errorLectura = error.message; filas = []; return; }
    errorLectura = ""; filas = data || [];
  }

  // Lo de un área: cuántos, cuánto en total, cuánto ya pagado y cuánto falta.
  function resumen(area) {
    const de = (filas || []).filter((f) => f.area === area);
    const total = redondear(de.reduce((s, f) => s + usdDe(f), 0));
    const pagado = redondear(de.filter((f) => f.pagado).reduce((s, f) => s + usdDe(f), 0));
    const totalCrc = de.reduce((s, f) => s + crcDe(f), 0), pagadoCrc = de.filter((f) => f.pagado).reduce((s, f) => s + crcDe(f), 0);
    return { n: de.length, total, pagado, pendiente: redondear(total - pagado), totalCrc, pagadoCrc, pendienteCrc: totalCrc - pagadoCrc, leido: filas !== null };
  }

  // Para el balance: los puestos y patrocinios pagados (ingreso) y la limpieza (gasto).
  function lineas() {
    const out = [];
    (filas || []).forEach((f) => {
      const A = AREAS[f.area]; if (!A) return;
      if (A.tipo === "ingreso" && !f.pagado) return;
      out.push({ tipo: A.tipo, concepto: A.concepto + f.nombre + (f.detalle ? " (" + f.detalle + ")" : ""), usd: usdDe(f), crc: crcDe(f), auto: true });
    });
    return out;
  }

  function el(tag, clase, texto) { const e = document.createElement(tag); if (clase) e.className = clase; if (texto !== undefined) e.textContent = texto; return e; }
  const CAMPO = "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
  function campo(etiqueta, control, ancho) {
    const d = el("div", ancho || "");
    const l = el("label", "block text-xs font-semibold mb-1", etiqueta); l.htmlFor = control.id;
    d.append(l, control); return d;
  }

  function pintarArea(area) {
    const A = AREAS[area], caja = $(A.caja);
    if (!caja) return;
    caja.textContent = "";
    const r = resumen(area);
    caja.append(el("p", "text-sm text-brand-600 dark:text-brand-300 mb-3 max-w-3xl", A.intro));
    if (errorLectura) caja.append(el("p", "text-sm font-semibold text-red-700 dark:text-red-300 mb-2", "No se pudo leer la lista: " + errorLectura));
    const cifra = el("p", "text-sm font-semibold text-brand-800 dark:text-white mb-3");
    cifra.dataset.resumen = area;
    cifra.textContent = (r.n === 1 ? "1 anotado" : r.n + " anotados") + " · total " + R.ambos(r.total, r.totalCrc) + " · " + A.cobrado + R.ambos(r.pagado, r.pagadoCrc)
      + (r.pendiente > 0 ? " · " + A.falta + R.ambos(r.pendiente, r.pendienteCrc) : "");
    caja.append(cifra);
    if (area === "limpieza") caja.append(rolApoyo());
    caja.append(formulario(area));

    const envoltura = el("div", "overflow-x-auto bg-white dark:bg-brand-900 rounded-2xl shadow-md");
    const tabla = el("table", "w-full text-sm");
    const cap = el("caption", "sr-only", A.tabla);
    const thead = el("thead", "text-left text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300 border-b border-brand-200 dark:border-brand-700");
    const trh = el("tr");
    [A.nombre, A.detalle, A.monto, "Pago", ""].forEach((t, i) => { const th = el("th", "p-3"); th.scope = "col"; if (i === 4) th.append(el("span", "sr-only", "Acciones")); else th.textContent = t; trh.append(th); });
    thead.append(trh);
    const tb = el("tbody"); tb.id = A.caja + "-filas";
    const de = (filas || []).filter((f) => f.area === area);
    if (!de.length) {
      const tr = el("tr"), td = el("td", "p-3 text-brand-500 dark:text-brand-300", A.vacio); td.colSpan = 5; tr.append(td); tb.append(tr);
    }
    de.forEach((f) => {
      const tr = el("tr", "border-b border-brand-100 dark:border-brand-800"); tr.dataset.proveedor = String(f.id);
      const c1 = el("td", "p-3 align-top"); c1.append(el("span", "block font-semibold", f.nombre));
      if (f.telefono) c1.append(el("span", "block text-xs text-brand-600 dark:text-brand-300", f.telefono));
      if (f.nota) c1.append(el("span", "block text-xs text-brand-600 dark:text-brand-300", f.nota));
      const c2 = el("td", "p-3 align-top", f.detalle || "—");
      const c3 = el("td", "p-3 align-top whitespace-nowrap");
      c3.append(el("span", "block font-semibold", textoMonto(f)));
      const cambiar = el("button", "text-xs underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded", "Cambiar monto");
      cambiar.type = "button"; cambiar.id = "prov-monto-" + f.id; cambiar.setAttribute("aria-label", "Cambiar el monto de «" + f.nombre + "»");
      cambiar.addEventListener("click", () => cambiarMonto(f, cambiar));
      c3.append(cambiar);
      const c4 = el("td", "p-3 align-top");
      const casilla = el("input"); casilla.type = "checkbox"; casilla.checked = !!f.pagado; casilla.id = "prov-pagado-" + f.id;
      const etiqueta = el("label", "flex items-center gap-2 text-sm"); etiqueta.htmlFor = casilla.id;
      etiqueta.append(casilla, el("span", "", f.pagado ? A.pagado : A.pendiente));
      casilla.addEventListener("change", () => marcarPagado(f, casilla));
      c4.append(etiqueta);
      const c5 = el("td", "p-3 align-top");
      const b = el("button", "text-xs underline text-red-700 dark:text-red-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded", "Borrar");
      b.type = "button"; b.setAttribute("aria-label", "Borrar a «" + f.nombre + "»");
      b.addEventListener("click", () => borrar(f, b));
      c5.append(b);
      tr.append(c1, c2, c3, c4, c5); tb.append(tr);
    });
    tabla.append(cap, thead, tb); envoltura.append(tabla); caja.append(envoltura);
  }

  function formulario(area) {
    const A = AREAS[area], p = A.caja + "-";
    const f = el("form", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 mb-4 flex flex-wrap items-end gap-3");
    f.id = p + "form";
    const nombre = el("input", CAMPO); nombre.id = p + "nombre"; nombre.required = true; nombre.maxLength = 160;
    const detalle = el("input", CAMPO); detalle.id = p + "detalle"; detalle.maxLength = 300; detalle.placeholder = A.ejemplo;
    const monto = el("input", CAMPO); monto.id = p + "monto"; monto.type = "number"; monto.min = "0"; monto.step = "0.01"; monto.required = true; monto.inputMode = "decimal";
    const moneda = el("select", CAMPO); moneda.id = p + "moneda";
    [["CRC", "Colones (₡)"], ["USD", "Dólares ($)"]].forEach(([v, t]) => { const o = el("option", "", t); o.value = v; moneda.append(o); });
    const telefono = el("input", CAMPO); telefono.id = p + "telefono"; telefono.maxLength = 40; telefono.inputMode = "tel";
    const nota = el("input", CAMPO); nota.id = p + "nota"; nota.maxLength = 500; nota.placeholder = A.nota;
    const pagadoCaja = el("input"); pagadoCaja.type = "checkbox"; pagadoCaja.id = p + "pagado";
    const pagado = el("label", "flex items-center gap-2 text-sm pb-2"); pagado.htmlFor = pagadoCaja.id; pagado.append(pagadoCaja, el("span", "", A.pagado));
    const enviar = el("button", "bg-brand-800 hover:bg-brand-700 text-white font-semibold px-4 py-2 rounded-lg text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 disabled:opacity-60", A.agregar);
    enviar.type = "submit"; enviar.id = p + "agregar";
    const cambio = el("p", "w-full text-xs text-brand-500 dark:text-brand-300");
    const rotular = () => { cambio.textContent = moneda.value === "CRC" ? "Se pasa a dólares con el tipo de cambio de venta de hoy (₡" + R.TIPO_CAMBIO.toLocaleString("es-CR") + " por dólar), y ese queda guardado." : ""; };
    moneda.addEventListener("change", rotular); rotular();
    f.append(campo(A.nombre, nombre, "min-w-[12rem] grow"), campo(A.detalle, detalle, "grow min-w-[14rem]"), campo(A.monto, monto, "w-36"),
      campo("Moneda", moneda, "w-36"), campo("Teléfono", telefono, "w-36"), campo("Nota", nota, "grow min-w-[12rem]"), pagado, enviar, cambio);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = Number(monto.value);
      if (!nombre.value.trim() || !(v >= 0) || monto.value === "") { window.Avisos.avisar("Falta el nombre o el monto.", { tipo: "error" }); return; }
      enviar.disabled = true;
      try {
        const fila = { area, nombre: nombre.value.trim(), detalle: detalle.value.trim() || null, monto: redondear(v), moneda: moneda.value,
          tipo_cambio: moneda.value === "CRC" ? R.TIPO_CAMBIO : null, pagado: pagadoCaja.checked, telefono: telefono.value.trim() || null, nota: nota.value.trim() || null };
        const { error } = await window.sb.from("metropolitano_proveedores").insert(fila);
        if (error) { window.Avisos.avisar("No se pudo agregar: " + error.message, { tipo: "error" }); return; }
        window.Avisos.avisar("Agregado: " + fila.nombre + ".");
        await recargar();
        const otro = $(p + "nombre"); if (otro) otro.focus();
      } finally { enviar.disabled = false; }
    });
    return f;
  }

  async function marcarPagado(f, casilla) {
    casilla.disabled = true;
    const { error } = await window.sb.from("metropolitano_proveedores").update({ pagado: casilla.checked }).eq("id", f.id);
    if (error) { casilla.checked = !casilla.checked; casilla.disabled = false; window.Avisos.avisar("No se pudo guardar: " + error.message, { tipo: "error" }); return; }
    await recargar();
    const otra = $("prov-pagado-" + f.id); if (otra) otra.focus();
  }

  // El monto, en la misma moneda (y, en colones, con el tipo de cambio que ya tenía).
  async function cambiarMonto(f, boton) {
    const valor = await window.Avisos.pedir("Nuevo monto para «" + f.nombre + "», en " + (f.moneda === "CRC" ? "colones" : "dólares") + ".",
      { titulo: "Cambiar el monto", etiqueta: f.moneda === "CRC" ? "Monto en colones (₡)" : "Monto en dólares ($)", valor: String(Number(f.monto)), inputmode: "decimal", aceptar: "Guardar el monto" });
    if (valor === null) return;
    const v = Number(String(valor).replace(/\s/g, "").replace(",", "."));
    if (!(v >= 0) || String(valor).trim() === "") { window.Avisos.avisar("El monto tiene que ser un número de 0 en adelante.", { tipo: "error" }); return; }
    boton.disabled = true;
    const { error } = await window.sb.from("metropolitano_proveedores").update({ monto: redondear(v) }).eq("id", f.id);
    if (error) { boton.disabled = false; window.Avisos.avisar("No se pudo guardar: " + error.message, { tipo: "error" }); return; }
    await recargar();
    const otro = $("prov-monto-" + f.id); if (otro) otro.focus();
  }

  async function borrar(f, boton) {
    const ok = await window.Avisos.confirmar("Se borra a «" + f.nombre + "» (" + textoMonto(f) + "). No se puede deshacer, pero queda en la bitácora de auditoría.",
      { titulo: "¿Borrar de la lista?", aceptar: "Borrar", peligro: true });
    if (!ok) return;
    boton.disabled = true;
    const { error } = await window.sb.from("metropolitano_proveedores").delete().eq("id", f.id);
    if (error) { boton.disabled = false; window.Avisos.avisar("No se pudo borrar: " + error.message, { tipo: "error" }); return; }
    await recargar();
    const otro = $(AREAS[f.area].caja + "-nombre"); if (otro) otro.focus();
  }

  function pintar() { Object.keys(AREAS).forEach(pintarArea); }
  async function recargar() {
    await leer(); pintar();
    window.dispatchEvent(new Event("metropolitano-proveedores"));
  }

  let pedido = null;
  // La página lo llama al cargar las inscripciones: se lee una vez.
  function iniciar() { if (!pedido) pedido = recargar(); return pedido; }

  window.MetropolitanoProveedores = { iniciar, resumen, lineas, AREAS };
})();

/*! rev bfb5bbb0d2d82f9f */
