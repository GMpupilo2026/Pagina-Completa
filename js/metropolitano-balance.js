/* El balance del Metropolitano 2026 en metropolitano-inscritos.html: cuánto
 * entra, cuánto sale y cuánto falta para cubrirlo todo.
 *
 * Pedido del dueño (10/12/2026): «hacerme una suma total de los ingresos y de
 * los gastos para saber cuándo las inscripciones van cubriendo todo y cuánto
 * falta; poder agregar manual gastos e ingresos».
 *
 * Lo que la página ya sabe se suma solo:
 *   - ingreso: lo cobrado y verificado de las inscripciones activas (la misma
 *     cuenta que la ficha «Cobrado y verificado»);
 *   - gasto: los premios de los cuatro torneos (MetropolitanoReglas.PREMIOS) y
 *     el IVA de lo cobrado, que es de Hacienda y no de la organización;
 *   - gasto: los árbitros inscritos (rol «arbitro»), con lo que el dueño
 *     fijó el 10/12/2026: ₡180 000 cada nacional y $250 cada extranjero
 *     (origen «fuera»); a todos, el almuerzo de Angie de cada día del menú, y a
 *     los extranjeros además el desayuno y la cena. Los precios salen del menú
 *     (MetropolitanoAlimentacion); del desayuno, la opción más cara. Lo que va
 *     en colones se pasa a dólares al tipo de cambio de hoy, porque la cuenta
 *     cambia con cada árbitro que se inscribe. El árbitro principal, Oscar
 *     Angulo Cubero (pedido del dueño, 16/12/2026), es distinto: la
 *     federación le paga ₡800 000 y la organización le da las tres comidas
 *     de cada día, como a un extranjero (ARBITRO_PRINCIPAL, por su ID FIDE).
 *   - los puestos pagados de los proveedores (ingreso) y la limpieza (gasto),
 *     de js/metropolitano-proveedores.js (pedido del dueño, 19/12/2026).
 * Lo demás (el albergue, la comida del resto, un patrocinio) se anota a
 * mano en public.metropolitano_movimientos (solo administración; cada cambio
 * queda en la bitácora). Un monto en colones se pasa a dólares con el tipo de
 * cambio de venta del día en que se anota, y ese queda guardado: el balance no
 * se mueve con el dólar.
 *
 * Los pagos por revisar no cuentan en el saldo: se dice aparte cuánto quedaría
 * si se verifican todos. El color nunca va solo: «Faltan $X» o «Cubierto» va
 * escrito.
 *
 * metropolitano-inscritos.js llama a MetropolitanoBalance.inscripciones(act)
 * cada vez que pinta las cifras. Ver «El balance del Metropolitano» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const R = window.MetropolitanoReglas;
  const $ = (id) => document.getElementById(id);
  let act = [];
  let movimientos = null; // null: todavía no se leyeron
  let errorLectura = "";
  let pedido = null;

  const usdDe = (m) => (m.moneda === "CRC" ? Number(m.monto) / Number(m.tipo_cambio) : Number(m.monto));
  const redondear = (v) => Math.round(v * 100) / 100;
  const dinero = (v) => (v < 0 ? "−" : "") + R.dinero(Math.abs(redondear(v)));
  const enColones = (v) => (Math.round(v) < 0 ? "−" : "") + R.colones(Math.abs(Math.round(v)));
  /* Una línea en colones (19/12/2026): lo que se cobró o se anotó en colones va
     exacto (`crc`); lo demás, al tipo de cambio de hoy. */
  const crcDe = (l) => (l.crc === undefined ? l.usd * R.TIPO_CAMBIO : l.crc);
  const colones = (v) => "₡" + Number(v).toLocaleString("es-CR", { maximumFractionDigits: 2 });

  async function leer() {
    const { data, error } = await window.sb.from("metropolitano_movimientos").select("*").order("fecha").order("id").range(0, 999);
    if (error) { errorLectura = error.message; movimientos = []; return; }
    errorLectura = ""; movimientos = data || [];
  }

  // El tipo de cambio de venta del BCCR de hoy (el mismo de la inscripción).
  async function tipoDeCambio() {
    try {
      const { data, error } = await window.sb.rpc("metropolitano_tipo_cambio");
      if (!error && data && typeof data === "object") {
        R.fijarTipoCambio(data.venta, data.fecha);
        // Las fichas pasan las comidas de colones a dólares con este mismo tipo de cambio.
        window.dispatchEvent(new Event("metropolitano-tipo-cambio"));
      }
    } catch (e) { /* sin la base, el de las bases */ }
  }

  function inscripciones(lista) {
    act = lista || [];
    if (!pedido) pedido = Promise.all([leer(), tipoDeCambio()]).then(pintar);
    else if (movimientos) pintar();
  }

  /* Los árbitros: honorarios y comidas de Angie (ver la cabecera). */
  const HONORARIO_NACIONAL_CRC = 180000, HONORARIO_EXTRANJERO_USD = 250;
  /* Los árbitros que entran sin cobrar (sí reciben las comidas), por el id de
     su inscripción: Jean Carlo Quesada Arauz, n.º 155 (pedido del dueño,
     10/12/2026). */
  const SIN_HONORARIO = ["8a92d189-a688-41a8-846d-342fdf1131e4"];
  /* El árbitro principal: su honorario propio y las tres comidas de cada día
     (pedido del dueño, 16/12/2026). Va por su ID FIDE, porque se inscribe
     después de escribir esto y el id de la inscripción todavía no existe. */
  const ARBITRO_PRINCIPAL = { fide_id: "6501435", honorario_crc: 800000 };
  const esPrincipal = (x) => String(x.fide_id || "") === ARBITRO_PRINCIPAL.fide_id;
  const deAfuera = (x) => (x.origen ? x.origen === "fuera" : !/^costa rica$/i.test(String(x.pais_residencia || "")));
  function arbitros() {
    const arb = act.filter((x) => x.rol === "arbitro");
    const principal = arb.filter(esPrincipal);
    const gratis = arb.filter((x) => SIN_HONORARIO.includes(x.id) && !esPrincipal(x));
    const cobran = arb.filter((x) => !SIN_HONORARIO.includes(x.id) && !esPrincipal(x));
    const ext = arb.filter((x) => deAfuera(x) && !esPrincipal(x)).length;
    const extCobran = cobran.filter(deAfuera).length, nacCobran = cobran.length - extCobran;
    const crcAUsd = (crc) => crc / R.TIPO_CAMBIO;
    const n = (k, uno, varios) => k + " " + (k === 1 ? uno : varios);
    const out = [];
    if (nacCobran) out.push({ concepto: n(nacCobran, "árbitro nacional", "árbitros nacionales") + " × " + R.colones(HONORARIO_NACIONAL_CRC), usd: crcAUsd(nacCobran * HONORARIO_NACIONAL_CRC) });
    if (extCobran) out.push({ concepto: n(extCobran, "árbitro extranjero", "árbitros extranjeros") + " × " + R.dinero(HONORARIO_EXTRANJERO_USD), usd: extCobran * HONORARIO_EXTRANJERO_USD });
    principal.forEach((x) => out.push({ concepto: "Árbitro principal (" + x.nombre + " " + x.apellidos + ") × " + R.colones(ARBITRO_PRINCIPAL.honorario_crc), usd: crcAUsd(ARBITRO_PRINCIPAL.honorario_crc) }));
    if (gratis.length) out.push({ concepto: "Sin cobrar (solo las comidas): " + gratis.map((x) => x.nombre + " " + x.apellidos).join(", "), usd: 0 });
    const A = window.MetropolitanoAlimentacion;
    if (!A || !arb.length) return out;
    const almuerzos = A.DIAS.filter((d) => d.almuerzo).length, cenas = A.DIAS.filter((d) => d.cena).length;
    const desayunos = A.DIAS.length, precioDesayuno = Math.max(...A.DESAYUNOS.map((d) => d.precio));
    out.push({ concepto: "Almuerzos de Angie para " + n(arb.length, "árbitro", "árbitros") + ": " + almuerzos + " días × " + R.colones(A.PRECIO_ALMUERZO),
      usd: crcAUsd(arb.length * almuerzos * A.PRECIO_ALMUERZO) });
    const tresComidas = ext + principal.length;
    const quienes = [ext ? n(ext, "árbitro extranjero", "árbitros extranjeros") : "", principal.length ? "el árbitro principal" : ""].filter(Boolean).join(" y ");
    if (tresComidas) out.push({ concepto: "Desayunos y cenas de Angie para " + quienes + ": " + desayunos + " desayunos × " + R.colones(precioDesayuno) + " y " + cenas + " cenas × " + R.colones(A.PRECIO_CENA),
      usd: crcAUsd(tresComidas * (desayunos * precioDesayuno + cenas * A.PRECIO_CENA)) });
    return out;
  }

  /* Las líneas del balance: las automáticas primero, luego las anotadas. */
  function lineas() {
    const verificadas = act.filter((x) => x.pago_estado === "verificado");
    const cobrado = verificadas.reduce((s, x) => s + Number(x.monto_usd || 0), 0);
    const iva = verificadas.reduce((s, x) => s + Number(x.iva_usd || 0), 0);
    const crc = (campo) => verificadas.reduce((s, x) => s + R.crcDe(x, campo), 0);
    const premios = Object.keys(R.PREMIOS).map((t) => [t, R.PREMIOS[t].reduce((s, p) => s + p[1], 0)]);
    const out = [{ tipo: "ingreso", concepto: "Inscripciones cobradas y verificadas (" + verificadas.length + ")", usd: cobrado, crc: crc("monto_usd"), auto: true }];
    premios.forEach(([t, v]) => out.push({ tipo: "gasto", concepto: "Premios del " + (R.TORNEOS[t] ? R.TORNEOS[t].nombre : t) + " (de las bases)", usd: v, auto: true }));
    if (iva > 0) out.push({ tipo: "gasto", concepto: "IVA de lo cobrado (es de Hacienda)", usd: iva, crc: crc("iva_usd"), auto: true });
    arbitros().forEach((l) => out.push(Object.assign({ tipo: "gasto", auto: true }, l)));
    // Los puestos de los proveedores (ingreso, ya pagados) y la limpieza (gasto): js/metropolitano-proveedores.js (19/12/2026).
    if (window.MetropolitanoProveedores) window.MetropolitanoProveedores.lineas().forEach((l) => out.push(l));
    (movimientos || []).forEach((m) => out.push({ tipo: m.tipo, concepto: m.concepto, usd: usdDe(m), crc: m.moneda === "CRC" ? Number(m.monto) : undefined, mov: m }));
    return out;
  }

  function el(tag, clase, texto) { const e = document.createElement(tag); if (clase) e.className = clase; if (texto !== undefined) e.textContent = texto; return e; }

  function pintar() {
    const caja = $("balance"); if (!caja) return;
    caja.textContent = "";
    const ls = lineas();
    const ingresos = ls.filter((l) => l.tipo === "ingreso").reduce((s, l) => s + l.usd, 0);
    const gastos = ls.filter((l) => l.tipo === "gasto").reduce((s, l) => s + l.usd, 0);
    const saldo = redondear(ingresos - gastos);
    const enCrc = (tipo) => ls.filter((l) => l.tipo === tipo).reduce((s, l) => s + crcDe(l), 0);
    const ingresosCrc = enCrc("ingreso"), gastosCrc = enCrc("gasto"), saldoCrc = ingresosCrc - gastosCrc;
    const porRevisar = act.filter((x) => x.pago_estado === "por_revisar");
    const pendiente = porRevisar.reduce((s, x) => s + Number(x.monto_usd || 0) - Number(x.iva_usd || 0), 0);
    const pendienteCrc = porRevisar.reduce((s, x) => s + R.crcDe(x, "monto_usd") - R.crcDe(x, "iva_usd"), 0);
    const cubierto = saldo >= 0;

    const marco = el("div", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4");
    marco.append(el("h2", "font-serif text-xl font-bold text-brand-800 dark:text-white mb-1", "Balance: ingresos y gastos"));
    marco.append(el("p", "text-xs text-brand-500 dark:text-brand-300 mb-3 max-w-3xl",
      "Lo cobrado y verificado, los premios, el IVA, los árbitros inscritos (honorarios y comidas de Angie), lo pagado por los proveedores y los patrocinadores, y la limpieza se suman solos; lo demás se anota abajo: no anotes a mano a los árbitros, sus comidas, los proveedores, los patrocinadores ni la limpieza. Los pagos por revisar no cuentan hasta verificarlos."));
    if (errorLectura) marco.append(el("p", "text-sm font-semibold text-red-700 dark:text-red-300 mb-2", "No se pudieron leer los gastos e ingresos anotados: " + errorLectura));

    // Las tres cifras.
    const grilla = el("div", "grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3");
    const cifra = (titulo, valor, crc, clase, extra) => {
      const d = el("div", "rounded-xl p-3 " + clase);
      d.append(el("p", "text-xs font-semibold", titulo), el("p", "text-2xl font-bold", valor), el("p", "text-sm font-semibold", enColones(crc)));
      if (extra) d.append(el("p", "text-xs font-bold", extra));
      grilla.append(d); return d;
    };
    cifra("Ingresos", dinero(ingresos), ingresosCrc, "bg-brand-50 dark:bg-brand-950 text-brand-800 dark:text-white");
    cifra("Gastos", dinero(gastos), gastosCrc, "bg-brand-50 dark:bg-brand-950 text-brand-800 dark:text-white");
    const s = cifra("Saldo", dinero(saldo), saldoCrc, "border-2 " + (cubierto
      ? "bg-green-100 border-green-700 text-green-900 dark:bg-green-900 dark:border-green-400 dark:text-green-100"
      : "bg-red-100 border-red-700 text-red-900 dark:bg-red-900 dark:border-red-400 dark:text-red-100"),
    cubierto ? "✓ Cubierto: sobran " + R.ambos(saldo, saldoCrc) : "Faltan " + R.ambos(-saldo, -saldoCrc) + " para cubrirlo todo");
    s.dataset.balance = cubierto ? "cubierto" : "faltan";
    s.setAttribute("aria-live", "polite");
    marco.append(grilla);

    // La barra: cuánto de los gastos ya cubren los ingresos.
    const pct = gastos > 0 ? Math.min(100, Math.round((ingresos / gastos) * 100)) : 100;
    const barra = el("div", "h-3 rounded-full bg-brand-100 dark:bg-brand-800 overflow-hidden mb-1");
    barra.setAttribute("role", "progressbar"); barra.setAttribute("aria-valuemin", "0"); barra.setAttribute("aria-valuemax", "100"); barra.setAttribute("aria-valuenow", String(pct));
    barra.setAttribute("aria-label", "Los ingresos cubren el " + pct + " % de los gastos");
    const lleno = el("i", "block h-full " + (cubierto ? "bg-green-700 dark:bg-green-300" : "bg-red-700 dark:bg-red-300")); lleno.style.width = pct + "%";
    barra.append(lleno); marco.append(barra);
    marco.append(el("p", "text-xs text-brand-600 dark:text-brand-300 mb-3", "Los ingresos cubren el " + pct + " % de los gastos."
      + (porRevisar.length ? (porRevisar.length === 1 ? " Si se verifica el pago por revisar: " : " Si se verifican los " + porRevisar.length + " pagos por revisar: ") + R.ambos(redondear(pendiente), pendienteCrc) + " sin el IVA, el saldo quedaría en " + R.ambos(redondear(saldo + pendiente), saldoCrc + pendienteCrc) + "." : "")));

    // El detalle, línea por línea.
    const det = el("details", "mb-3");
    det.append(el("summary", "text-sm font-semibold cursor-pointer underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded", "Ver cada ingreso y cada gasto (" + ls.length + ")"));
    const envoltura = el("div", "overflow-x-auto mt-2");
    const tabla = el("table", "w-full text-sm");
    const cab = el("thead"); const trc = el("tr", "text-left text-xs text-brand-500 dark:text-brand-300 border-b border-brand-100 dark:border-brand-800");
    ["Tipo", "Concepto", "Fecha", "Monto", ""].forEach((t) => trc.append(el("th", "p-2", t))); cab.append(trc); tabla.append(cab);
    const tb = el("tbody");
    ls.forEach((l) => {
      const tr = el("tr", "border-b border-brand-100 dark:border-brand-800");
      tr.append(el("td", "p-2 font-semibold", l.tipo === "ingreso" ? "Ingreso" : "Gasto"));
      const c = el("td", "p-2"); c.append(el("span", "block", l.concepto));
      if (l.auto) c.append(el("span", "block text-xs text-brand-500 dark:text-brand-300", "Se suma solo"));
      if (l.mov && l.mov.nota) c.append(el("span", "block text-xs text-brand-500 dark:text-brand-300", l.mov.nota));
      tr.append(c);
      tr.append(el("td", "p-2 text-xs whitespace-nowrap", l.mov ? window.HoraCR.fecha(l.mov.fecha) : ""));
      const m = el("td", "p-2 whitespace-nowrap"); m.append(el("span", "block font-semibold", (l.tipo === "gasto" ? "−" : "+") + R.dinero(redondear(l.usd))));
      if (l.mov && l.mov.moneda === "CRC") m.append(el("span", "block text-xs", colones(l.mov.monto) + " a ₡" + Number(l.mov.tipo_cambio).toLocaleString("es-CR")));
      else m.append(el("span", "block text-xs", enColones(crcDe(l))));
      tr.append(m);
      const a = el("td", "p-2");
      if (l.mov) {
        const b = el("button", "text-xs underline text-red-700 dark:text-red-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded", "Borrar");
        b.type = "button"; b.setAttribute("aria-label", "Borrar «" + l.concepto + "»");
        b.addEventListener("click", () => borrar(l.mov, b));
        a.append(b);
      }
      tr.append(a); tb.append(tr);
    });
    tabla.append(tb); envoltura.append(tabla); det.append(envoltura); marco.append(det);

    marco.append(formulario());
    caja.append(marco);
  }

  const CAMPO = "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
  function campo(etiqueta, control, ancho) {
    const d = el("div", ancho || "");
    const l = el("label", "block text-xs font-semibold mb-1", etiqueta); l.htmlFor = control.id;
    d.append(l, control); return d;
  }

  function formulario() {
    const f = el("form", "flex flex-wrap items-end gap-3 border-t border-brand-100 dark:border-brand-800 pt-3");
    f.append(el("h3", "w-full text-sm font-bold text-brand-800 dark:text-white", "Anotar un gasto o un ingreso"));
    const tipo = el("select", CAMPO); tipo.id = "bal-tipo";
    [["gasto", "Gasto"], ["ingreso", "Ingreso"]].forEach(([v, t]) => { const o = el("option", "", t); o.value = v; tipo.append(o); });
    const concepto = el("input", CAMPO); concepto.id = "bal-concepto"; concepto.required = true; concepto.maxLength = 200; concepto.placeholder = "Albergue, alimentación, árbitros, patrocinio…";
    const monto = el("input", CAMPO); monto.id = "bal-monto"; monto.type = "number"; monto.min = "0.01"; monto.step = "0.01"; monto.required = true; monto.inputMode = "decimal";
    const moneda = el("select", CAMPO); moneda.id = "bal-moneda";
    [["USD", "Dólares ($)"], ["CRC", "Colones (₡)"]].forEach(([v, t]) => { const o = el("option", "", t); o.value = v; moneda.append(o); });
    const fecha = el("input", CAMPO); fecha.id = "bal-fecha"; fecha.type = "date"; fecha.required = true; fecha.value = window.HoraCR.hoy();
    const nota = el("input", CAMPO); nota.id = "bal-nota"; nota.maxLength = 500; nota.placeholder = "Opcional: factura, a quién, cómo se pagó";
    const enviar = el("button", "bg-brand-700 hover:bg-brand-800 text-white font-semibold rounded-lg px-4 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 disabled:opacity-60");
    enviar.type = "submit";
    const cambio = el("p", "w-full text-xs text-brand-500 dark:text-brand-300");
    const rotular = () => {
      enviar.textContent = tipo.value === "gasto" ? "Anotar el gasto" : "Anotar el ingreso";
      cambio.textContent = moneda.value === "CRC" ? "Se pasa a dólares con el tipo de cambio de venta de hoy (₡" + R.TIPO_CAMBIO.toLocaleString("es-CR") + " por dólar), y ese queda guardado." : "";
    };
    tipo.addEventListener("change", rotular); moneda.addEventListener("change", rotular); rotular();
    f.append(campo("Tipo", tipo, "w-32"), campo("Concepto", concepto, "grow min-w-[14rem]"), campo("Monto", monto, "w-32"),
      campo("Moneda", moneda, "w-36"), campo("Fecha", fecha, "w-40"), campo("Nota", nota, "grow min-w-[12rem]"), enviar, cambio);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = Number(monto.value);
      if (!concepto.value.trim() || !(v > 0)) { window.Avisos.avisar("Falta el concepto o el monto.", { tipo: "error" }); return; }
      enviar.disabled = true;
      try {
        const fila = { tipo: tipo.value, concepto: concepto.value.trim(), monto: redondear(v), moneda: moneda.value,
          tipo_cambio: moneda.value === "CRC" ? R.TIPO_CAMBIO : null, fecha: fecha.value || window.HoraCR.hoy(), nota: nota.value.trim() || null };
        const { error } = await window.sb.from("metropolitano_movimientos").insert(fila);
        if (error) { window.Avisos.avisar("No se pudo anotar: " + error.message, { tipo: "error" }); return; }
        window.Avisos.avisar((fila.tipo === "gasto" ? "Gasto" : "Ingreso") + " anotado: " + fila.concepto + ".");
        await leer(); pintar();
        const otro = $("bal-concepto"); if (otro) otro.focus();
      } finally { enviar.disabled = false; }
    });
    return f;
  }

  async function borrar(m, boton) {
    const ok = await window.Avisos.confirmar("Se borra «" + m.concepto + "» (" + (m.moneda === "CRC" ? colones(m.monto) : R.dinero(Number(m.monto))) + ") del balance. No se puede deshacer, pero queda en la bitácora de auditoría.",
      { titulo: "¿Borrar este " + (m.tipo === "gasto" ? "gasto" : "ingreso") + "?", aceptar: "Borrar", peligro: true });
    if (!ok) return;
    boton.disabled = true;
    const { error } = await window.sb.from("metropolitano_movimientos").delete().eq("id", m.id);
    if (error) { boton.disabled = false; window.Avisos.avisar("No se pudo borrar: " + error.message, { tipo: "error" }); return; }
    await leer(); pintar();
    const otro = $("bal-concepto"); if (otro) otro.focus();
  }

  // Lo que la ficha «Árbitros» dice que se invierte en ellos: honorarios y comidas de Angie (19/12/2026).
  function gastoArbitros(lista) {
    const antes = act; act = lista || act;
    try { return redondear(arbitros().reduce((s, l) => s + l.usd, 0)); } finally { act = antes; }
  }
  // Cuando cambian los proveedores o la limpieza, el balance se vuelve a pintar.
  window.addEventListener("metropolitano-proveedores", () => { if (movimientos) pintar(); });

  window.MetropolitanoBalance = { inscripciones, gastoArbitros };
})();

/*! rev bfb5bbb0d2d82f9f */
