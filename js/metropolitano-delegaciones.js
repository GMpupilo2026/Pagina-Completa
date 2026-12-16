/* Las delegaciones del Metropolitano 2026, juntas (pedido del dueño,
 * 16/12/2026: «a todos los que se inscriben por delegación, hacerlos en
 * grupos para poder identificarlos más fácil y hacerme un resumen total por
 * delegación con montos, hospedajes, parqueos»).
 *
 * Una delegación es su envío y los que se le agregaron después: la clave es
 * `agregado_a || grupo`, la misma con la que «Delegaciones» las cuenta en
 * las cifras de arriba. Aquí solo se suma lo que ya trae cada fila (el monto
 * que calculó la base, lo que pagó de licencia y de parqueo, el hospedaje que
 * pidió): nada se vuelve a calcular. Cuentan las inscripciones activas.
 *
 * La usa metropolitano-inscritos.html: la tabla «Resumen por delegación», su
 * CSV y los títulos de la lista agrupada por delegación. Ver «Las
 * delegaciones, juntas y con su resumen» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const R = window.MetropolitanoReglas;

  const clave = (x) => x.agregado_a || x.grupo || null;
  const num = (v) => Number(v) || 0;
  // Las noches entre el día que llega y el que se va («25 al 31» son 6 noches).
  const noches = (desde, hasta) => {
    const a = Date.parse(desde + "T12:00:00Z"), b = Date.parse(hasta + "T12:00:00Z");
    return Number.isFinite(a) && Number.isFinite(b) && b > a ? Math.round((b - a) / 86400000) : 0;
  };
  // El parqueo se cobró exacto en colones (el precio por día va de ₡50 en ₡50), pero la
  // fila guarda los dólares: se vuelve a colones con su tipo de cambio y se redondea a
  // ₡50, porque la conversión de ida y vuelta deja ₡7 498 donde se cobraron ₡7 500.
  const parqueoCrc = (x) => Math.round(num(x.parqueo_usd) * (num(x.tipo_cambio) || 460) / 50) * 50;

  /* Una entrada por delegación, ordenadas por nombre. Las filas anuladas no cuentan. */
  function resumir(filas) {
    const grupos = new Map();
    filas.forEach((x) => {
      const k = clave(x);
      if (!k || x.estado !== "activa") return;
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(x);
    });
    return [...grupos.entries()].map(([k, l]) => {
      const raiz = l.filter((x) => x.grupo === k);
      const del = raiz.find((x) => x.es_delegado) || l.find((x) => x.es_delegado) || raiz[0] || l[0];
      const nombre = (raiz.find((x) => x.delegacion) || l.find((x) => x.delegacion) || {}).delegacion || "Sin nombre";
      const r = {
        clave: k, nombre: nombre.trim(), personas: l.length, envios: new Set(l.map((x) => x.grupo)).size,
        delegado: { nombre: [del.nombre, del.apellidos].filter(Boolean).join(" "), telefono: del.telefono || "", correo: del.correo || "", codigo: "MET-" + String(del.numero).padStart(4, "0") },
        roles: {}, torneos: { A: 0, B: 0, U14: 0, BLITZ: 0 },
        usd: 0, crc: 0, iva: 0, verificadoUsd: 0, porRevisarUsd: 0, rechazadoUsd: 0, pagos: {},
        licencias: 0, licenciaCrc: 0,
        hospedaje: { personas: 0, camas: 0, nochesCama: 0, desde: "", hasta: "", espera: 0 },
        comida: { personas: 0, usd: 0, talVez: 0 },
        parqueo: { vehiculos: 0, dias: 0, usd: 0, crc: 0, placas: [] },
        tesoreria: l.every((x) => !num(x.monto_usd) || x.tesoreria_revisado_en),
        filas: l,
      };
      l.forEach((x) => {
        r.roles[x.rol] = (r.roles[x.rol] || 0) + 1;
        if (x.rol === "jugador") (x.torneos || []).forEach((t) => { if (t in r.torneos) r.torneos[t]++; });
        r.usd += num(x.monto_usd); r.crc += num(x.monto_crc); r.iva += num(x.iva_usd);
        r.pagos[x.pago_estado] = (r.pagos[x.pago_estado] || 0) + 1;
        if (x.pago_estado === "verificado") r.verificadoUsd += num(x.monto_usd);
        else if (x.pago_estado === "por_revisar") r.porRevisarUsd += num(x.monto_usd);
        else if (x.pago_estado === "rechazado") r.rechazadoUsd += num(x.monto_usd);
        if (num(x.licencia_crc)) { r.licencias++; r.licenciaCrc += num(x.licencia_crc); }
        if (x.hospedaje) {
          const camas = 1 + num(x.acompanantes), n = noches(x.hospedaje_desde, x.hospedaje_hasta);
          r.hospedaje.personas++; r.hospedaje.camas += camas; r.hospedaje.nochesCama += camas * n;
          if (x.hospedaje_desde && (!r.hospedaje.desde || x.hospedaje_desde < r.hospedaje.desde)) r.hospedaje.desde = x.hospedaje_desde;
          if (x.hospedaje_hasta && x.hospedaje_hasta > r.hospedaje.hasta) r.hospedaje.hasta = x.hospedaje_hasta;
        } else if (x.hospedaje_espera) r.hospedaje.espera++;
        if ((x.comidas || []).length) { r.comida.personas++; r.comida.usd += num(x.comidas_usd); }
        else if (x.alimentacion === "tal_vez") r.comida.talVez++;
        if (x.parqueo) {
          r.parqueo.vehiculos++; r.parqueo.dias += (x.parqueo_dias || []).length;
          r.parqueo.usd += num(x.parqueo_usd); r.parqueo.crc += parqueoCrc(x);
          r.parqueo.placas.push(x.placa + (x.placa2 ? " o " + x.placa2 : ""));
        }
      });
      // Redondeos de centavos que deja la suma.
      ["usd", "iva", "verificadoUsd", "porRevisarUsd", "rechazadoUsd"].forEach((c) => { r[c] = Math.round(r[c] * 100) / 100; });
      r.comida.usd = Math.round(r.comida.usd * 100) / 100; r.parqueo.usd = Math.round(r.parqueo.usd * 100) / 100;
      return r;
    }).sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));
  }

  /* La suma de todas, para la fila de totales. */
  function total(lista) {
    const t = { personas: 0, roles: {}, torneos: { A: 0, B: 0, U14: 0, BLITZ: 0 }, usd: 0, crc: 0, verificadoUsd: 0, porRevisarUsd: 0, rechazadoUsd: 0,
      licencias: 0, licenciaCrc: 0, hospedaje: { personas: 0, camas: 0, nochesCama: 0, espera: 0 }, comida: { personas: 0, usd: 0, talVez: 0 }, parqueo: { vehiculos: 0, dias: 0, usd: 0, crc: 0 } };
    lista.forEach((r) => {
      t.personas += r.personas;
      Object.entries(r.roles).forEach(([k, v]) => { t.roles[k] = (t.roles[k] || 0) + v; });
      Object.keys(t.torneos).forEach((k) => { t.torneos[k] += r.torneos[k]; });
      ["usd", "crc", "verificadoUsd", "porRevisarUsd", "rechazadoUsd", "licencias", "licenciaCrc"].forEach((k) => { t[k] += r[k]; });
      ["personas", "camas", "nochesCama", "espera"].forEach((k) => { t.hospedaje[k] += r.hospedaje[k]; });
      ["personas", "usd", "talVez"].forEach((k) => { t.comida[k] += r.comida[k]; });
      ["vehiculos", "dias", "usd", "crc"].forEach((k) => { t.parqueo[k] += r.parqueo[k]; });
    });
    ["usd", "verificadoUsd", "porRevisarUsd", "rechazadoUsd"].forEach((k) => { t[k] = Math.round(t[k] * 100) / 100; });
    t.comida.usd = Math.round(t.comida.usd * 100) / 100; t.parqueo.usd = Math.round(t.parqueo.usd * 100) / 100;
    return t;
  }

  const ROLES = [["jugador", "jugador", "jugadores"], ["entrenador", "entrenador", "entrenadores"], ["delegado", "delegado", "delegados"],
    ["acompanante", "acompañante", "acompañantes"], ["arbitro", "árbitro", "árbitros"]];
  const textoRoles = (roles) => ROLES.filter(([k]) => roles[k]).map(([k, uno, varios]) => roles[k] + " " + (roles[k] === 1 ? uno : varios)).join(", ");
  const textoTorneos = (t) => Object.keys(t).filter((k) => t[k]).map((k) => (R.TORNEOS[k] ? R.TORNEOS[k].corto : k) + " " + t[k]).join(" · ");
  const fechaCorta = (d) => (d ? window.HoraCR.fecha(d, { day: "numeric", month: "short" }) : "");
  const PAGO = { verificado: "verificado", por_revisar: "por revisar", rechazado: "rechazado", no_aplica: "sin costo" };
  const textoPagos = (p) => Object.keys(PAGO).filter((k) => p[k]).map((k) => p[k] + " " + PAGO[k]).join(", ");
  const textoHospedaje = (h) => !h.personas ? (h.espera ? "No; " + h.espera + " en lista de espera" : "No")
    : h.camas + (h.camas === 1 ? " cama" : " camas") + " · " + h.nochesCama + " noches-cama" + (h.desde ? " · " + fechaCorta(h.desde) + " al " + fechaCorta(h.hasta) : "") + (h.espera ? " · " + h.espera + " en espera" : "");
  const textoComida = (c) => (c.personas ? c.personas + (c.personas === 1 ? " persona" : " personas") + " · " + R.dinero(c.usd) : "No") + (c.talVez ? " · " + c.talVez + " aún no saben" : "");
  const textoParqueo = (p) => (p.vehiculos ? p.vehiculos + (p.vehiculos === 1 ? " vehículo" : " vehículos") + " · " + p.dias + " días · " + R.colones(p.crc) : "No");
  const textoLicencias = (r) => (r.licencias ? r.licencias + " · " + R.colones(r.licenciaCrc) : "—");

  const celda = (tr, partes, clase, th) => {
    const td = document.createElement(th ? "th" : "td");
    if (th) td.scope = "row";
    td.className = "p-2 align-top text-left " + (clase || "");
    partes.filter((p) => p !== null && p !== "").forEach((p, i) => {
      const s = document.createElement("span"); s.className = "block" + (i ? " text-xs text-brand-600 dark:text-brand-300" : " font-semibold");
      s.textContent = p; td.append(s);
    });
    tr.append(td); return td;
  };

  /* La tabla, en `caja`. `verEnLista(r)` lleva a la delegación en la lista de abajo. */
  function pintar(caja, filas, opciones) {
    const o = opciones || {};
    caja.textContent = "";
    const lista = resumir(filas), t = total(lista);
    const h = document.createElement("h2"); h.className = "font-serif text-xl font-bold text-brand-800 dark:text-white mb-1";
    h.textContent = "Resumen por delegación";
    const intro = document.createElement("p"); intro.className = "text-xs text-brand-500 dark:text-brand-300 mb-3 max-w-3xl";
    intro.textContent = lista.length
      ? lista.length + (lista.length === 1 ? " delegación" : " delegaciones") + " con " + t.personas + " personas activas (cuentan también los que se agregaron después). El total es lo que se le dijo a cada persona que pagara: ya trae la licencia FCA, el parqueo, la alimentación y el IVA, que se desglosan al lado."
      : "Todavía no hay inscripciones de delegación.";
    caja.append(h, intro);
    if (!lista.length) return;
    const barra = document.createElement("div"); barra.className = "flex flex-wrap gap-2 mb-3";
    const bCsv = document.createElement("button"); bCsv.type = "button"; bCsv.id = "delegaciones-csv";
    bCsv.className = "border border-brand-300 dark:border-brand-600 font-semibold px-4 py-2 rounded-lg text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    bCsv.textContent = "⬇ Resumen por delegación (CSV)";
    bCsv.addEventListener("click", () => o.csv && o.csv(...tablaCsv(lista, t), "Metropolitano 2026 - resumen por delegación.csv"));
    barra.append(bCsv); caja.append(barra);

    const envoltura = document.createElement("div"); envoltura.className = "overflow-x-auto bg-white dark:bg-brand-900 rounded-2xl shadow-md";
    const tabla = document.createElement("table"); tabla.className = "w-full text-sm"; tabla.id = "delegaciones-tabla";
    const cap = document.createElement("caption"); cap.className = "sr-only"; cap.textContent = "Resumen por delegación del Metropolitano 2026";
    const thead = document.createElement("thead"); thead.className = "text-left text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300 border-b border-brand-200 dark:border-brand-700";
    const trh = document.createElement("tr");
    ["Delegación", "Personas", "Total", "Pago", "Licencias FCA", "Hospedaje", "Alimentación", "Parqueo"].forEach((c) => {
      const th = document.createElement("th"); th.scope = "col"; th.className = "p-2"; th.textContent = c; trh.append(th);
    });
    thead.append(trh);
    const tbody = document.createElement("tbody");
    lista.forEach((r) => {
      const tr = document.createElement("tr"); tr.className = "border-b border-brand-100 dark:border-brand-800"; tr.dataset.delegacion = r.clave;
      const th = celda(tr, [r.nombre, "Delegado: " + r.delegado.nombre + " (" + r.delegado.codigo + ")", r.delegado.telefono, r.envios > 1 ? r.envios + " envíos (agregaron gente después)" : ""], "min-w-[12rem]", true);
      if (o.verEnLista) {
        const b = document.createElement("button"); b.type = "button";
        b.className = "text-xs underline mt-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
        b.textContent = "Ver en la lista"; b.setAttribute("aria-label", "Ver la delegación " + r.nombre + " en la lista");
        b.addEventListener("click", () => o.verEnLista(r)); th.append(b);
      }
      celda(tr, [String(r.personas), textoRoles(r.roles), textoTorneos(r.torneos)]);
      celda(tr, [r.usd ? R.dinero(r.usd) : "Sin costo", r.crc ? R.colones(r.crc) : "", r.iva ? "incluye IVA " + R.dinero(r.iva) : ""], "whitespace-nowrap");
      celda(tr, [textoPagos(r.pagos), r.porRevisarUsd ? "Falta revisar " + R.dinero(r.porRevisarUsd) : "", r.rechazadoUsd ? "Rechazado " + R.dinero(r.rechazadoUsd) : "",
        r.usd ? (r.tesoreria ? "✓ Visto bueno de tesorería" : "Sin el visto bueno de tesorería") : ""]);
      celda(tr, [textoLicencias(r)]);
      celda(tr, [textoHospedaje(r.hospedaje)]);
      celda(tr, [textoComida(r.comida)]);
      celda(tr, [textoParqueo(r.parqueo), r.parqueo.placas.join(", ")]);
      tbody.append(tr);
    });
    const tfoot = document.createElement("tfoot"); tfoot.className = "bg-brand-50 dark:bg-brand-950 font-semibold";
    const trt = document.createElement("tr"); trt.dataset.total = "";
    celda(trt, ["Total (" + lista.length + ")"], "", true);
    celda(trt, [String(t.personas), textoRoles(t.roles), textoTorneos(t.torneos)]);
    celda(trt, [R.dinero(t.usd), R.colones(t.crc)], "whitespace-nowrap");
    celda(trt, ["Verificado " + R.dinero(t.verificadoUsd), t.porRevisarUsd ? "Falta revisar " + R.dinero(t.porRevisarUsd) : "", t.rechazadoUsd ? "Rechazado " + R.dinero(t.rechazadoUsd) : ""]);
    celda(trt, [textoLicencias(t)]);
    celda(trt, [textoHospedaje(t.hospedaje)]);
    celda(trt, [textoComida(t.comida)]);
    celda(trt, [textoParqueo(t.parqueo)]);
    tfoot.append(trt);
    tabla.append(cap, thead, tbody, tfoot); envoltura.append(tabla); caja.append(envoltura);
  }

  /* El CSV: una fila por delegación y la de totales, con cada cifra en su columna. */
  function tablaCsv(lista, t) {
    const cabeza = ["Delegación", "Delegado", "Código del delegado", "Teléfono", "Correo", "Envíos", "Personas", "Jugadores", "Entrenadores", "Delegados (solo delegado)", "Acompañantes", "Árbitros",
      "Metropolitano A", "Metropolitano B", "U14", "Blitz", "Total USD", "Total CRC", "IVA USD", "Verificado USD", "Por revisar USD", "Rechazado USD", "Estado de los pagos", "Visto bueno de tesorería",
      "Licencias FCA", "Licencias CRC", "Con hospedaje (personas)", "Camas", "Noches-cama", "Hospedaje desde", "Hospedaje hasta", "En espera del hospedaje",
      "Con alimentación (personas)", "Alimentación USD", "Aún no saben si comen", "Vehículos", "Días de parqueo", "Parqueo CRC", "Parqueo USD", "Placas"];
    const fila = (r) => [r.nombre, r.delegado.nombre, r.delegado.codigo, r.delegado.telefono, r.delegado.correo, r.envios, r.personas,
      r.roles.jugador || 0, r.roles.entrenador || 0, r.roles.delegado || 0, r.roles.acompanante || 0, r.roles.arbitro || 0,
      r.torneos.A, r.torneos.B, r.torneos.U14, r.torneos.BLITZ, r.usd.toFixed(2), r.crc, r.iva.toFixed(2), r.verificadoUsd.toFixed(2), r.porRevisarUsd.toFixed(2), r.rechazadoUsd.toFixed(2),
      textoPagos(r.pagos), r.usd ? (r.tesoreria ? "Sí" : "No") : "", r.licencias, r.licenciaCrc,
      r.hospedaje.personas, r.hospedaje.camas, r.hospedaje.nochesCama, r.hospedaje.desde, r.hospedaje.hasta, r.hospedaje.espera,
      r.comida.personas, r.comida.usd.toFixed(2), r.comida.talVez, r.parqueo.vehiculos, r.parqueo.dias, r.parqueo.crc, r.parqueo.usd.toFixed(2), r.parqueo.placas.join(", ")];
    const totales = ["Total", "", "", "", "", "", t.personas, t.roles.jugador || 0, t.roles.entrenador || 0, t.roles.delegado || 0, t.roles.acompanante || 0, t.roles.arbitro || 0,
      t.torneos.A, t.torneos.B, t.torneos.U14, t.torneos.BLITZ, t.usd.toFixed(2), t.crc, "", t.verificadoUsd.toFixed(2), t.porRevisarUsd.toFixed(2), t.rechazadoUsd.toFixed(2), "", "",
      t.licencias, t.licenciaCrc, t.hospedaje.personas, t.hospedaje.camas, t.hospedaje.nochesCama, "", "", t.hospedaje.espera,
      t.comida.personas, t.comida.usd.toFixed(2), t.comida.talVez, t.parqueo.vehiculos, t.parqueo.dias, t.parqueo.crc, t.parqueo.usd.toFixed(2), ""];
    return [cabeza, lista.map(fila).concat([totales])];
  }

  /* El renglón de título de una delegación en la lista agrupada. */
  const tituloLista = (r) => r.nombre + " · " + r.personas + (r.personas === 1 ? " persona" : " personas") + " · delegado " + r.delegado.nombre
    + (r.delegado.telefono ? " (" + r.delegado.telefono + ")" : "") + " · " + (r.usd ? R.dinero(r.usd) + (r.crc ? " / " + R.colones(r.crc) : "") : "sin costo") + " · " + textoPagos(r.pagos);

  window.MetropolitanoDelegaciones = { clave, resumir, total, pintar, tablaCsv, tituloLista };
})();

/*! rev bfb5bbb0d2d82f9f */
