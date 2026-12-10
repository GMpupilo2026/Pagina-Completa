/* Ajedrez Integral — la cuenta de los materiales del Metropolitano 2026.
 *
 * Una sola copia para las dos páginas que la muestran: la del equipo
 * (metropolitano-materiales.html, que además edita la lista) y la de solo
 * mirar (metropolitano-materiales-ver.html#k=…). También la usa el
 * verificador, en Node.
 *
 * La cuenta:
 *   · En cada mesa caben 4 jugadores: dos partidas, una al lado de la otra
 *     (dato del dueño, 10/12/2026). Mesas de cada torneo = jugadores / 4,
 *     redondeado hacia arriba: cada torneo en sus propias mesas, así que una
 *     mesa con una sola partida cuenta entera. Con un número impar, quien
 *     tiene el bye no juega, pero la partida de más sirve de repuesto y no
 *     cambia de un día para otro.
 *   · Por eso «por mesa» es por mesa de verdad: 2 juegos, 2 relojes, 4
 *     sillas y 1 mantel por mesa.
 *   · Mesas a la vez = el momento en que más torneos se juegan juntos, sacado
 *     del horario de las bases (MetropolitanoReglas.rondas, con lo que dura
 *     cada ronda). Con el horario de 2026: el A, el B y el U14 coinciden
 *     del 27 al 30 (el 27 a las 16:00, por ejemplo); el Blitz (30/12, 16:00) se juega solo, así que
 *     cuenta por su lado y gana el que pida más.
 *   · Cada material «por mesa» = mesas a la vez × cuántas por mesa, más el
 *     repuesto, redondeado hacia arriba. «Fijo» es la cantidad escrita.
 *   · Además, cada material puede llevar cantidades de más, a mano y con su
 *     motivo (12 sillas para arbitraje, 50 para el público): se suman tal
 *     cual, sin repuesto (pedido del dueño, 10/12/2026).
 *   · Faltan = lo que hace falta − las que ya hay (nunca negativo).
 *
 * Lo que hace falta no se guarda en la base: depende de los inscritos, y se
 * vuelve a contar cada vez que se abre la página (y cada minuto).
 *
 * Ver «Los materiales del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.
 */
(function (raiz) {
  "use strict";
  const ORDEN = ["A", "B", "U14", "BLITZ"];

  const JUGADORES_POR_MESA = 4;
  const jugadoresDe = (n) => Math.max(0, Number(n) || 0);
  const partidasDe = (jugadores) => Math.ceil(jugadoresDe(jugadores) / 2);
  const mesasDe = (jugadores) => Math.ceil(jugadoresDe(jugadores) / JUGADORES_POR_MESA);

  /* inscritos: { A: 40, B: 61, U14: 22, BLITZ: 90 }. Devuelve las mesas de
     cada torneo, las que se juegan a la vez y cuándo pasa eso. */
  function mesas(inscritos, R) {
    const reglas = R || raiz.MetropolitanoReglas;
    const porTorneo = {}, partidas = {};
    ORDEN.forEach((t) => { porTorneo[t] = mesasDe((inscritos || {})[t]); partidas[t] = partidasDe((inscritos || {})[t]); });
    const rondas = ORDEN.flatMap((t) => reglas.rondas(t)).map((r) => ({ torneo: r.torneo, ini: Date.parse(r.inicio), fin: Date.parse(r.fin), inicio: r.inicio }));
    let max = 0, cuando = null, juntos = [];
    // El máximo de una suma de intervalos se da siempre al empezar alguno.
    rondas.forEach((r) => {
      const ahi = [...new Set(rondas.filter((o) => o.ini <= r.ini && r.ini < o.fin).map((o) => o.torneo))];
      const suma = ahi.reduce((s, t) => s + porTorneo[t], 0);
      if (suma > max) { max = suma; cuando = r.inicio; juntos = ORDEN.filter((t) => ahi.includes(t)); }
    });
    return { porTorneo, partidas, aLaVez: max, cuando, juntos };
  }

  const extrasDe = (m) => (Array.isArray(m.extras) ? m.extras : []).filter((e) => e && Number(e.cantidad) > 0);
  const sumaExtras = (m) => extrasDe(m).reduce((s, e) => s + Math.floor(Number(e.cantidad)), 0);

  function necesita(m, aLaVez) {
    const base = m.calculo === "por_mesa" ? aLaVez * Number(m.por_mesa || 0) : Number(m.cantidad || 0);
    // Se redondea con un margen para que 30 × 1,05 dé 32 y no 31,5000001 → 32 por error de coma flotante.
    return Math.ceil(base * (1 + Number(m.repuesto || 0) / 100) - 1e-9) + sumaExtras(m);
  }

  function filas(materiales, aLaVez) {
    return (materiales || []).map((m) => {
      const n = necesita(m, aLaVez);
      const tenemos = Number(m.tenemos || 0);
      return Object.assign({}, m, { necesita: n, faltan: Math.max(0, n - tenemos), sobran: Math.max(0, tenemos - n) });
    });
  }

  /* Cómo se cuenta, dicho en palabras, para la tabla y para el lector de pantalla. */
  function comoSeCuenta(m) {
    const rep = Number(m.repuesto) ? " + " + m.repuesto + " % de repuesto" : "";
    const mas = extrasDe(m).map((e) => " + " + Math.floor(Number(e.cantidad)) + " para " + String(e.para).trim()).join("");
    if (m.calculo === "por_mesa") {
      const x = Number(m.por_mesa);
      const num = String(x).replace(".", ",");
      return (x === 1 ? "1 por mesa" : num + " por mesa") + rep + mas;
    }
    return "Cantidad fija" + rep + mas;
  }

  /* ===================== Lo que pintan las dos páginas ===================== */
  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  }
  const NOMBRE = { A: "Metropolitano A", B: "Metropolitano B", U14: "U14", BLITZ: "Blitz" };
  const jug = (n) => (n === 1 ? "1 jugador" : n + " jugadores");
  const mes = (n) => (n === 1 ? "1 mesa" : n + " mesas");

  /* Las cifras de arriba: las mesas de cada torneo y las que se juegan a la vez. */
  function pintarResumen(caja, datos) {
    const R = raiz.MetropolitanoReglas, H = raiz.HoraCR;
    const c = mesas(datos.inscritos || {}, R);
    caja.textContent = "";
    ORDEN.forEach((t) => {
      const d = el("div", "mo-cifra");
      d.append(el("b", "", String(c.porTorneo[t])), el("span", "", mes(c.porTorneo[t]).replace(/^\d+ /, "") + " del " + NOMBRE[t] + " · " + jug(Number((datos.inscritos || {})[t] || 0)) + ", " + (c.partidas[t] === 1 ? "1 partida" : c.partidas[t] + " partidas")));
      caja.append(d);
    });
    const d = el("div", "mo-cifra mo-cifra-total");
    d.append(el("b", "", String(c.aLaVez)), el("span", "", "mesas a la vez, de " + JUGADORES_POR_MESA + " jugadores cada una: lo que cuenta"));
    caja.append(d);
    let cuando = "Todavía no hay jugadores inscritos.";
    if (c.aLaVez && c.cuando) {
      const quien = c.juntos.map((t) => NOMBRE[t]);
      const lista = quien.length > 1 ? quien.slice(0, -1).join(", ") + " y " + quien[quien.length - 1] : quien[0];
      const momento = H ? H.fechaHora(c.cuando, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }) : c.cuando;
      cuando = "El momento con más mesas: " + momento + ", cuando " + (quien.length > 1 ? "se juegan juntos el " + lista : "se juega el " + lista) + ".";
    }
    return { calculo: c, texto: cuando };
  }

  /* La tabla. `acciones(fila, celda)` la pone la página del equipo (Editar,
     Quitar); la de solo mirar no pasa nada y no tiene la columna. */
  function pintarTabla(tabla, datos, acciones) {
    const c = mesas(datos.inscritos || {}, raiz.MetropolitanoReglas);
    const lista = filas(datos.materiales, c.aLaVez);
    tabla.textContent = "";
    tabla.append(el("caption", "sr-only", "Materiales: cuántos hacen falta, cuántos hay y cuántos faltan"));
    const thead = el("thead"), tr = el("tr");
    ["Material", "Cómo se cuenta", "Hace falta", "Ya hay", "Estado"].concat(acciones ? ["Cambiar"] : []).forEach((x, i) => {
      const th = el("th", i >= 2 && i <= 3 ? "mo-num" : "", x); th.scope = "col"; tr.append(th);
    });
    thead.append(tr); tabla.append(thead);
    const tb = el("tbody");
    if (!lista.length) {
      const f = el("tr"), td = el("td", "mo-persona-dato", "Todavía no hay materiales en la lista.");
      td.colSpan = acciones ? 6 : 5; f.append(td); tb.append(f);
    }
    lista.forEach((m) => {
      const f = el("tr", m.faltan ? "mo-falta" : "mo-completo");
      f.dataset.id = m.id;
      const th = el("th", "mo-mat"); th.scope = "row";
      th.append(el("span", "mo-persona-nombre", m.nombre));
      if (m.detalle) th.append(el("span", "mo-det", m.detalle));
      const est = el("td", "mo-estado-mat");
      est.append(el("span", "mo-chip " + (m.faltan ? "vencida" : "hecha"), m.faltan ? "Faltan " + m.faltan : m.sobran ? "Completo (" + m.sobran + " de más)" : "Completo"));
      f.append(th, el("td", "mo-det", comoSeCuenta(m)), el("td", "mo-num", String(m.necesita)), el("td", "mo-num", String(m.tenemos || 0)), est);
      if (acciones) { const td = el("td", "mo-acciones-mat"); acciones(m, td); f.append(td); }
      tb.append(f);
    });
    tabla.append(tb);
    return lista;
  }

  const api = { ORDEN, JUGADORES_POR_MESA, partidasDe, mesasDe, sumaExtras, mesas, necesita, filas, comoSeCuenta, pintarResumen, pintarTabla };
  raiz.MetroMateriales = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
