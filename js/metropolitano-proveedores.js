/* Los proveedores, los patrocinadores y la limpieza, control y orden del Metropolitano 2026, en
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
 * La ventana de «Limpieza, control y orden» (pedido del dueño, 23/12/2026)
 * lleva además, por persona, lo que gana por hora (tarifa_hora) y sus turnos
 * (el día, las horas, el puesto y si lleva almuerzo), que se cambian con
 * «Horas y pago». Con tarifa, el monto son las horas por la tarifa y se
 * guarda en el mismo cambio; sin tarifa se pone a mano con «Cambiar monto».
 * El rol del personal, día por día, se arma de esos turnos (rolApoyo).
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
  let editando = null; // el id de quien tiene abierto «Horas y pago»
  let rolAbierto = true;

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
      caja: "limpieza", nombre: "Persona", detalle: "Lo que hace", monto: "Lo que se le paga",
      pagado: "Ya se le pagó", pendiente: "Todavía no se le paga", tipo: "gasto",
      ejemplo: "Limpieza, entrada, control y orden…", vacio: "Todavía no hay nadie en la lista. Agrega a la primera persona arriba.",
      agregar: "Agregar a la lista", nota: "Opcional: cómo se le paga…", porHora: true,
      concepto: "Limpieza, control y orden: ", cobrado: "pagado ", falta: "falta pagar ", tabla: "Limpieza, control y orden del Metropolitano 2026",
      intro: "Quienes hacen la limpieza, cuidan la entrada y llevan el control y el orden, con sus horas y lo que ganan por hora. Entra solo al balance como gasto (esté pagado o no, como los premios). Solo administración ve esta lista, y cada cambio queda en la bitácora.",
    },
  };

  /* Los días en que trabaja el personal: dos antes del torneo y los cinco del
     torneo. Las horas son de Costa Rica. */
  const DIAS = [
    ["2026-12-24", "Jueves 24 de diciembre", true], ["2026-12-25", "Viernes 25 de diciembre", true],
    ["2026-12-26", "Sábado 26 de diciembre"], ["2026-12-27", "Domingo 27 de diciembre"], ["2026-12-28", "Lunes 28 de diciembre"],
    ["2026-12-29", "Martes 29 de diciembre"], ["2026-12-30", "Miércoles 30 de diciembre"],
  ];
  const PUESTOS = [["entrada", "Entrada"], ["limpieza", "Limpieza"], ["apoyo", "Apoyo en otras áreas"], ["control", "Control y orden"]];
  const POR_DEFINIR = "horas por definir";

  const turnosDe = (f) => (Array.isArray(f.turnos) ? f.turnos : []);
  const minutos = (h) => { const m = /^(\d{2}):(\d{2})/.exec(h || ""); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  // Las horas de un turno: 0 si le falta alguna de las dos.
  function horasDe(t) { const de = minutos(t.de), a = minutos(t.a); return de === null || a === null || a <= de ? 0 : (a - de) / 60; }
  const sumaHoras = (turnos) => turnos.reduce((s, t) => s + horasDe(t), 0);
  const textoHoras = (n) => n.toLocaleString("es-CR", { maximumFractionDigits: 2 }) + (n === 1 ? " hora" : " horas");
  function hora12(h) { const m = minutos(h), H = Math.floor(m / 60); return (H % 12 || 12) + ":" + String(m % 60).padStart(2, "0") + (H < 12 ? " a.m." : " p.m."); }
  const horario = (t) => (t.de && t.a ? hora12(t.de) + " – " + hora12(t.a) : POR_DEFINIR);
  const enMoneda = (v, moneda) => (moneda === "CRC" ? R.colones(v) : R.dinero(v));

  // El rol de cada día, armado de los turnos: quién está, dónde y a qué horas.
  function rolApoyo() {
    const gente = (filas || []).filter((f) => f.area === "limpieza");
    const d = el("details", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 mb-4");
    d.id = "limpieza-rol"; d.open = rolAbierto;
    d.addEventListener("toggle", () => { rolAbierto = d.open; });
    const delDia = (dia, puestos) => gente.flatMap((f) => turnosDe(f).filter((t) => t.dia === dia && (!puestos || puestos.includes(t.puesto))).map((t) => ({ f, t })));
    const turnos = DIAS.reduce((n, [dia]) => n + delDia(dia).length, 0);
    const conGente = DIAS.filter(([dia]) => delDia(dia).length).length;
    d.append(el("summary", "font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded",
      "Rol del personal: " + (turnos === 1 ? "1 turno" : turnos + " turnos") + " en " + (conGente === 1 ? "1 día" : conGente + " días")));
    const env = el("div", "overflow-x-auto mt-3");
    const t = el("table", "w-full text-sm");
    t.append(el("caption", "sr-only", "Rol del personal del Metropolitano 2026"));
    const th = el("thead", "text-left text-xs uppercase tracking-wide text-brand-500 dark:text-brand-300 border-b border-brand-200 dark:border-brand-700");
    const trh = el("tr");
    ["Día", "Entrada", "Limpieza", "Control y orden", "Personas", "Almuerzos"].forEach((x) => { const c = el("th", "p-2", x); c.scope = "col"; trh.append(c); });
    th.append(trh);
    const tb = el("tbody");
    DIAS.forEach(([dia, nombre, antes]) => {
      const tr = el("tr", "border-b border-brand-100 dark:border-brand-800 align-top"); tr.dataset.dia = dia;
      const c1 = el("th", "p-2 text-left font-semibold whitespace-nowrap", nombre); c1.scope = "row";
      if (antes) c1.append(el("span", "block text-xs font-normal text-brand-600 dark:text-brand-300", "Antes del torneo"));
      tr.append(c1);
      [["entrada"], ["limpieza", "apoyo"], ["control"]].forEach((puestos) => {
        const c = el("td", "p-2"), l = delDia(dia, puestos);
        if (!l.length) c.textContent = "—";
        else {
          const ul = el("ul", "space-y-1");
          l.forEach((x) => {
            const li = el("li"); li.append(el("span", "block", x.f.nombre),
              el("span", "block text-xs text-brand-600 dark:text-brand-300", horario(x.t) + (x.t.puesto === "apoyo" ? " · apoyo en otras áreas" : "")));
            ul.append(li);
          });
          c.append(ul);
        }
        tr.append(c);
      });
      const todos = delDia(dia);
      tr.append(el("td", "p-2 font-semibold", String(new Set(todos.map((x) => x.f.id)).size)),
        el("td", "p-2 font-semibold", String(todos.filter((x) => x.t.almuerzo).length)));
      tb.append(tr);
    });
    t.append(th, tb); env.append(t); d.append(env);
    d.append(el("p", "text-xs text-brand-500 dark:text-brand-300 mt-2",
      "Horas de Costa Rica. Sale de las horas de cada persona: se cambian abajo, en «Horas y pago». Del 26 al 30, la limpieza se reparte la sala de torneo con los baños de jugadores, y los baños de acompañantes con los espacios."));
    return d;
  }

  // «Horas y pago» de una persona: lo que gana por hora y, por día, las horas,
  // el puesto y el almuerzo. Va en su propia fila, debajo de la suya.
  function editorHoras(f) {
    const pre = "prov-horas-" + f.id + "-";
    const form = el("form", "sticky left-3 max-w-[calc(100vw-6rem)] bg-brand-50 dark:bg-brand-950 rounded-xl p-4"); form.id = pre + "form"; form.noValidate = true;
    form.setAttribute("aria-label", "Horas y pago de " + f.nombre);
    const tarifa = el("input", CAMPO); tarifa.id = pre + "tarifa"; tarifa.type = "number"; tarifa.min = "0"; tarifa.step = "0.01"; tarifa.inputMode = "decimal";
    if (f.tarifa_hora !== null && f.tarifa_hora !== undefined) tarifa.value = String(Number(f.tarifa_hora));
    form.append(campo("Lo que gana por hora, en " + (f.moneda === "CRC" ? "colones (₡)" : "dólares ($)"), tarifa, "max-w-xs mb-3"));
    const lista = el("div", "space-y-2");
    const renglones = DIAS.map(([dia, nombre], i) => {
      const t = turnosDe(f).find((x) => x.dia === dia);
      const g = el("fieldset", "flex flex-wrap items-end gap-3 border-t border-brand-200 dark:border-brand-700 pt-2");
      g.append(el("legend", "sr-only", nombre));
      const casilla = (id, texto, marcada, ancho) => {
        const c = el("input"); c.type = "checkbox"; c.id = pre + id + "-" + i; c.checked = marcada;
        const l = el("label", "flex items-center gap-2 text-sm pb-2 " + (ancho || "")); l.htmlFor = c.id; l.append(c, el("span", "", texto)); g.append(l); return c;
      };
      const trabaja = casilla("trabaja", nombre, !!t, "w-full sm:w-56 font-semibold");
      const reloj = (id, texto, valor) => { const c = el("input", CAMPO + " dark:[color-scheme:dark]"); c.type = "time"; c.id = pre + id + "-" + i; c.value = valor || ""; g.append(campo(texto, c, "w-36")); return c; };
      const de = reloj("de", "Desde", t && t.de), a = reloj("a", "Hasta", t && t.a);
      const puesto = el("select", CAMPO); puesto.id = pre + "puesto-" + i;
      PUESTOS.forEach(([v, x]) => { const o = el("option", "", x); o.value = v; puesto.append(o); });
      const suyo = turnosDe(f)[0]; puesto.value = t ? t.puesto : suyo ? suyo.puesto : "limpieza";
      g.append(campo("Puesto", puesto, "w-48"));
      const almuerzo = casilla("almuerzo", "Almuerzo", !!(t && t.almuerzo));
      const activar = () => { [de, a, puesto, almuerzo].forEach((c) => { c.disabled = !trabaja.checked; }); };
      trabaja.addEventListener("change", activar); activar();
      lista.append(g);
      return { nombre, trabaja, de, a, leer: () => ({ dia, de: de.value || null, a: a.value || null, puesto: puesto.value, almuerzo: almuerzo.checked }) };
    });
    form.append(lista);
    const leidos = () => renglones.filter((x) => x.trabaja.checked).map((x) => x.leer());
    const conTarifa = () => tarifa.value !== "" && Number(tarifa.value) >= 0;
    const total = el("p", "text-sm font-semibold mt-3"); total.id = pre + "total"; total.setAttribute("aria-live", "polite");
    const sumar = () => {
      const h = sumaHoras(leidos());
      total.textContent = textoHoras(h) + (conTarifa() ? " × " + enMoneda(Number(tarifa.value), f.moneda) + " = " + enMoneda(redondear(h * Number(tarifa.value)), f.moneda)
        : ". Sin el pago por hora, el monto queda como está.");
    };
    form.addEventListener("input", sumar); form.addEventListener("change", sumar); sumar();
    const BOTON = " font-semibold px-4 py-2 rounded-lg text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 disabled:opacity-60";
    const guardar = el("button", "bg-brand-800 hover:bg-brand-700 text-white" + BOTON, "Guardar horas y pago"); guardar.type = "submit";
    const cancelar = el("button", "border border-brand-300 dark:border-brand-600" + BOTON, "Cancelar"); cancelar.type = "button";
    const botones = el("div", "flex flex-wrap gap-3 mt-3"); botones.append(guardar, cancelar);
    form.append(total, botones);
    const volver = () => { const b = $("prov-horas-" + f.id); if (b) b.focus(); };
    cancelar.addEventListener("click", () => { editando = null; pintarArea(f.area); volver(); });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const mal = (texto, control) => { window.Avisos.avisar(texto, { tipo: "error" }); control.focus(); };
      if (tarifa.validity.badInput || (tarifa.value !== "" && !conTarifa())) return mal("El pago por hora tiene que ser un número de 0 en adelante.", tarifa);
      for (const x of renglones.filter((y) => y.trabaja.checked)) {
        if (!x.de.value !== !x.a.value) return mal(x.nombre + ": falta la hora de entrada o la de salida.", x.de.value ? x.a : x.de);
        if (x.de.value && minutos(x.a.value) <= minutos(x.de.value)) return mal(x.nombre + ": la salida tiene que ser después de la entrada.", x.a);
      }
      const turnos = leidos(), cambio = { turnos, tarifa_hora: conTarifa() ? redondear(Number(tarifa.value)) : null };
      if (conTarifa()) cambio.monto = redondear(sumaHoras(turnos) * cambio.tarifa_hora);
      guardar.disabled = true;
      const { error } = await window.sb.from("metropolitano_proveedores").update(cambio).eq("id", f.id);
      if (error) { guardar.disabled = false; window.Avisos.avisar("No se pudo guardar: " + error.message, { tipo: "error" }); return; }
      editando = null;
      window.Avisos.avisar("Guardado: " + f.nombre + ", " + textoHoras(sumaHoras(turnos)) + ".");
      await recargar(); volver();
    });
    return form;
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
      if (A.porHora && turnosDe(f).length) {
        const almuerzos = turnosDe(f).filter((t) => t.almuerzo).length, sinHora = turnosDe(f).filter((t) => !horasDe(t)).length;
        c1.append(el("span", "block text-xs text-brand-600 dark:text-brand-300", textoHoras(sumaHoras(turnosDe(f)))
          + (sinHora ? " · " + (sinHora === 1 ? "1 día" : sinHora + " días") + " con " + POR_DEFINIR : "")
          + " · " + (almuerzos === 0 ? "sin almuerzo" : almuerzos === 1 ? "1 almuerzo" : almuerzos + " almuerzos")));
      }
      const c2 = el("td", "p-3 align-top", f.detalle || "—");
      const c3 = el("td", "p-3 align-top whitespace-nowrap");
      c3.append(el("span", "block font-semibold", textoMonto(f)));
      const porHora = A.porHora && f.tarifa_hora !== null && f.tarifa_hora !== undefined;
      if (porHora) c3.append(el("span", "block text-xs text-brand-600 dark:text-brand-300", enMoneda(Number(f.tarifa_hora), f.moneda) + " por hora"));
      if (A.porHora) {
        const horas = el("button", "block text-xs underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded", "Horas y pago");
        horas.type = "button"; horas.id = "prov-horas-" + f.id; horas.setAttribute("aria-label", "Horas y pago de «" + f.nombre + "»");
        horas.setAttribute("aria-expanded", String(editando === f.id));
        horas.addEventListener("click", () => {
          editando = editando === f.id ? null : f.id; pintarArea(area);
          const foco = $(editando === null ? horas.id : horas.id + "-tarifa"); if (foco) foco.focus();
        });
        c3.append(horas);
      }
      const cambiar = el("button", "text-xs underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded", "Cambiar monto");
      cambiar.type = "button"; cambiar.id = "prov-monto-" + f.id; cambiar.setAttribute("aria-label", "Cambiar el monto de «" + f.nombre + "»");
      cambiar.addEventListener("click", () => cambiarMonto(f, cambiar));
      if (!porHora) c3.append(cambiar); // con pago por hora, el monto sale de las horas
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
      if (A.porHora && editando === f.id) {
        const tr2 = el("tr", "border-b border-brand-100 dark:border-brand-800"), td = el("td", "p-3"); td.colSpan = 5;
        td.append(editorHoras(f)); tr2.append(td); tb.append(tr2);
      }
    });
    tabla.append(cap, thead, tb); envoltura.append(tabla); caja.append(envoltura);
  }

  function formulario(area) {
    const A = AREAS[area], p = A.caja + "-";
    const f = el("form", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 mb-4 flex flex-wrap items-end gap-3");
    f.id = p + "form";
    const nombre = el("input", CAMPO); nombre.id = p + "nombre"; nombre.required = true; nombre.maxLength = 160;
    const detalle = el("input", CAMPO); detalle.id = p + "detalle"; detalle.maxLength = 300; detalle.placeholder = A.ejemplo;
    const monto = el("input", CAMPO); monto.id = p + "monto"; monto.type = "number"; monto.min = "0"; monto.step = "0.01"; monto.required = !A.porHora; monto.inputMode = "decimal";
    const moneda = el("select", CAMPO); moneda.id = p + "moneda";
    [["CRC", "Colones (₡)"], ["USD", "Dólares ($)"]].forEach(([v, t]) => { const o = el("option", "", t); o.value = v; moneda.append(o); });
    const telefono = el("input", CAMPO); telefono.id = p + "telefono"; telefono.maxLength = 40; telefono.inputMode = "tel";
    const nota = el("input", CAMPO); nota.id = p + "nota"; nota.maxLength = 500; nota.placeholder = A.nota;
    const pagadoCaja = el("input"); pagadoCaja.type = "checkbox"; pagadoCaja.id = p + "pagado";
    const pagado = el("label", "flex items-center gap-2 text-sm pb-2"); pagado.htmlFor = pagadoCaja.id; pagado.append(pagadoCaja, el("span", "", A.pagado));
    const enviar = el("button", "bg-brand-800 hover:bg-brand-700 text-white font-semibold px-4 py-2 rounded-lg text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 disabled:opacity-60", A.agregar);
    enviar.type = "submit"; enviar.id = p + "agregar";
    const cambio = el("p", "w-full text-xs text-brand-500 dark:text-brand-300");
    const rotular = () => { cambio.textContent = (A.porHora ? "Las horas de cada día se ponen después, en «Horas y pago». " : "") + (moneda.value === "CRC" ? "Se pasa a dólares con el tipo de cambio de venta de hoy (₡" + R.TIPO_CAMBIO.toLocaleString("es-CR") + " por dólar), y ese queda guardado." : ""); };
    moneda.addEventListener("change", rotular); rotular();
    f.append(campo(A.nombre, nombre, "min-w-[12rem] grow"), campo(A.detalle, detalle, "grow min-w-[14rem]"), campo(A.porHora ? "Lo que gana por hora" : A.monto, monto, A.porHora ? "w-44" : "w-36"),
      campo("Moneda", moneda, "w-36"), campo("Teléfono", telefono, "w-36"), campo("Nota", nota, "grow min-w-[12rem]"), pagado, enviar, cambio);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = Number(monto.value);
      if (!nombre.value.trim() || !(v >= 0) || (monto.value === "" && !A.porHora)) { window.Avisos.avisar("Falta el nombre o el monto.", { tipo: "error" }); return; }
      enviar.disabled = true;
      try {
        const fila = { area, nombre: nombre.value.trim(), detalle: detalle.value.trim() || null, monto: redondear(v), moneda: moneda.value,
          tipo_cambio: moneda.value === "CRC" ? R.TIPO_CAMBIO : null, pagado: pagadoCaja.checked, telefono: telefono.value.trim() || null, nota: nota.value.trim() || null };
        // Por hora: entra sin horas (monto 0) y se le ponen en «Horas y pago».
        if (A.porHora) { fila.tarifa_hora = monto.value === "" ? null : fila.monto; fila.monto = 0; }
        const { error } = await window.sb.from("metropolitano_proveedores").insert(fila);
        if (error) { window.Avisos.avisar("No se pudo agregar: " + error.message, { tipo: "error" }); return; }
        window.Avisos.avisar("Agregado: " + fila.nombre + "." + (A.porHora ? " Falta ponerle las horas en «Horas y pago»." : ""));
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
