/* El código de metropolitano-albergue.html: las habitaciones del albergue del
 * Estadio Nacional para el Torneo Metropolitano 2026.
 *
 * Solo administración (la base contesta 42501 a cualquier otra cuenta). Todo
 * sale de UNA llamada, metropolitano_albergue_ver(): las 58 habitaciones, cada
 * persona que duerme ahí (quien se inscribió con hospedaje y cada uno de sus
 * acompañantes, y los titulados invitados que se hospedan), con su habitación
 * si ya la tiene, y las asignaciones que quedaron sueltas (alguien anuló o
 * quitó el hospedaje).
 *
 * El mapa repite la geometría de la imagen que se armó con los planos de 2010
 * (E:\Estadio-Nacional-fotos\mapa_albergue.py): el arco de la gradería este,
 * norte a la izquierda, la fachada arriba y la cancha abajo, cada habitación
 * con un ancho según su área. Se pinta para UNA noche: las camas se cuentan
 * noche por noche, como en el cupo del hospedaje.
 *
 * La pantalla solo pinta y propone. Quien decide si cabe es la base
 * (metropolitano_albergue_asignar bloquea la habitación y cuenta noche por
 * noche); confirmar (metropolitano_albergue_confirmar) es lo que hace que la
 * persona la vea en «Mi inscripción»; mover a alguien le quita la
 * confirmación.
 *
 * Ver «El albergue, habitación por habitación» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const SVG = "http://www.w3.org/2000/svg";
  const R = window.MetropolitanoReglas;
  // Las noches del préstamo: de la noche del 25/12 a la del 2/01 (se sale el 3).
  const NOCHES = ["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"];
  const nocheCorta = (d) => window.HoraCR.fecha(d, { weekday: "short", day: "numeric", month: "short" });
  const nocheLarga = (d) => window.HoraCR.fecha(d, { weekday: "long", day: "numeric", month: "long" });
  const diaCorto = (d) => window.HoraCR.fecha(d, { day: "numeric", month: "short" });
  const clave = (p) => p.inscripcion + ":" + p.persona;

  let cuartos = [], personas = [], sueltas = [];
  let noche = NOCHES[2];
  let abierto = null; // el número de la habitación abierta

  const nochesDe = (p) => NOCHES.filter((n) => n >= p.desde && n < p.hasta);
  const duerme = (p, n) => n >= p.desde && n < p.hasta;
  const sexoTexto = (s) => (s === "f" ? "mujer" : s === "m" ? "hombre" : "sin dato de sexo");
  function edad(nac) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(nac || "");
    if (!m) return null;
    // La edad al empezar el torneo (26/12/2026), sin pasar por Date.
    let a = 2026 - Number(m[1]);
    if (Number(m[2]) > 12 || (Number(m[2]) === 12 && Number(m[3]) > 26)) a--;
    return a;
  }
  const rolTexto = (p) => (p.persona > 0 ? "Acompañante" + (p.parentesco ? " (" + p.parentesco + ")" : "") + " de " + p.acompanante_de : (R.rolDe(p.rol, p.sexo) || p.rol));

  // ---------------------------------------------------------------- la cuenta de cada habitación
  const enCuarto = (num) => personas.filter((p) => p.cuarto === num);
  const ocupadasLaNoche = (num, n, sin) => enCuarto(num).filter((p) => duerme(p, n) && clave(p) !== sin).length;
  // ¿Cabe p en la habitación todas sus noches? (la base lo vuelve a contar)
  function cabe(c, p) {
    if (!c.se_presta) return false;
    return nochesDe(p).every((n) => ocupadasLaNoche(c.numero, n, clave(p)) < c.capacidad);
  }
  function sexoDelCuarto(num) {
    const s = new Set(enCuarto(num).filter((p) => duerme(p, noche) && p.sexo).map((p) => p.sexo));
    return s.size === 2 ? "mixta" : s.has("f") ? "mujeres" : s.has("m") ? "hombres" : "";
  }
  // Los espacios con colchonetas (tipo «colchonetas», número C1, C2…) se asignan como una habitación.
  const esZona = (c) => !!c && c.tipo === "colchonetas";
  const cuartoDe = (num) => cuartos.find((c) => c.numero === num);
  const corto = (num) => (esZona(cuartoDe(num)) ? cuartoDe(num).nombre : num);          // «Salón» o «315»
  const lugar = (num) => (esZona(cuartoDe(num)) ? "«" + cuartoDe(num).nombre + "»" : "la " + num); // «quedó en …»
  const lugarLargo = (num) => (esZona(cuartoDe(num)) ? "colchonetas en «" + cuartoDe(num).nombre + "»" : "habitación " + num);
  const habitaciones = () => cuartos.filter((c) => !esZona(c));
  const zonas = () => cuartos.filter(esZona);
  const camasTotal = () => habitaciones().filter((c) => c.se_presta).reduce((a, c) => a + c.capacidad, 0);
  const colchonetasTotal = () => zonas().filter((c) => c.se_presta).reduce((a, c) => a + c.capacidad, 0);
  // Las camas «individuales» (las de 4, 6 y 12) son camarotes: la mitad de las
  // camas están arriba (lo dicen las fotos del 8/12/2026). Abajo, la mitad de la
  // capacidad redondeada hacia arriba; arriba, hacia abajo. Lo mismo cuenta la
  // base en metropolitano_albergue_cama.
  const conCamarotes = (c) => !!c && !esZona(c) && /individuales/i.test(c.camas || "");
  const camasDeLado = (c, lado) => (lado === "abajo" ? Math.ceil(c.capacidad / 2) : Math.floor(c.capacidad / 2));
  const enLadoLaNoche = (num, lado, n) => enCuarto(num).filter((p) => p.cama === lado && duerme(p, n)).length;
  // A quién le conviene la de abajo: los niños pequeños y las personas mayores.
  // Es una sugerencia; quien asigna decide.
  const EDAD_ABAJO = { menor: 12, mayor: 60 };
  function convieneAbajo(p) {
    const e = edad(p.nacimiento);
    return e != null && (e < EDAD_ABAJO.menor || e >= EDAD_ABAJO.mayor);
  }
  const necesitan = (n) => personas.filter((p) => duerme(p, n)).length;
  const asignadasLaNoche = (n) => personas.filter((p) => p.cuarto && duerme(p, n)).length;

  // ---------------------------------------------------------------- leer
  async function cargar() {
    const { data, error } = await window.sb.rpc("metropolitano_albergue_ver");
    if (error) {
      if (error.code === "42501") return "denegado";
      $("estado").textContent = "No se pudo leer el albergue: " + error.message;
      return "error";
    }
    cuartos = (data && data.cuartos) || [];
    personas = (data && data.personas) || [];
    sueltas = (data && data.sueltas) || [];
    pintar();
    return "ok";
  }

  async function llamar(fn, args, hecho) {
    const { data, error } = await window.sb.rpc(fn, args);
    if (error) { window.Avisos.avisar(error.message, { tipo: "error" }); return null; }
    if (hecho) $("estado").textContent = hecho;
    await cargar();
    return data;
  }
  const asignar = (p, num, hecho) => llamar("metropolitano_albergue_asignar", { p_inscripcion: p.inscripcion, p_persona: p.persona, p_cuarto: num || null }, hecho);
  const ponerCama = (p, lado, hecho) => llamar("metropolitano_albergue_cama", { p_inscripcion: p.inscripcion, p_persona: p.persona, p_cama: lado || null }, hecho);
  const confirmar = (lista, si, hecho) => llamar("metropolitano_albergue_confirmar", { p_personas: lista.map((p) => ({ inscripcion: p.inscripcion, persona: p.persona })), p_si: si }, hecho);

  // ---------------------------------------------------------------- piezas
  function el(tag, clase, texto) { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }
  function boton(texto, clase, al, datos) {
    const b = el("button", clase || "metro-boton", texto); b.type = "button";
    Object.assign(b.dataset, datos || {});
    b.addEventListener("click", al);
    return b;
  }
  const BOTON = "bg-brand-800 hover:bg-brand-700 text-white text-sm font-semibold px-3 py-1.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
  const BOTON_SUAVE = "metro-boton focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

  function pintar() {
    if (!NOCHES.includes(noche)) noche = NOCHES[0];
    pintarSueltas(); pintarCifras(); pintarNoches(); pintarMapas(); pintarEspacios(); pintarCuarto(); pintarPendientes(); pintarAsignadas();
  }

  function pintarSueltas() {
    const caja = $("sueltas"); caja.textContent = "";
    caja.classList.toggle("hidden", !sueltas.length);
    if (!sueltas.length) return;
    caja.className = "mb-4 rounded-xl border-2 border-red-700 bg-red-50 dark:bg-red-950 p-3 text-sm";
    caja.append(el("p", "font-semibold text-red-800 dark:text-red-200 mb-1", "Asignadas que ya no se hospedan (anularon o quitaron el hospedaje): libera su lugar."));
    const ul = el("ul", "space-y-1");
    sueltas.forEach((s) => {
      const li = el("li", "flex flex-wrap items-center gap-2");
      li.append(el("span", "", s.codigo + " · " + s.nombre + " — " + lugarLargo(s.cuarto)));
      li.append(boton("Liberar", BOTON_SUAVE, () => asignar(s, null, "Se liberó el lugar de " + s.nombre + ".")));
      ul.append(li);
    });
    caja.append(ul);
  }

  function cifra(titulo, valor, detalle, clase, datos) {
    const d = el("div", "bg-white dark:bg-brand-900 rounded-xl shadow p-3 " + (clase || ""));
    Object.assign(d.dataset, datos || {});
    d.append(el("p", "text-xs font-semibold text-brand-600 dark:text-brand-300", titulo), el("p", "text-2xl font-bold", String(valor)));
    if (detalle) d.append(el("p", "text-xs text-brand-600 dark:text-brand-300", detalle));
    return d;
  }
  function pintarCifras() {
    const caja = $("cifras"); caja.textContent = "";
    const camas = camasTotal(), colch = colchonetasTotal();
    const pico = NOCHES.reduce((a, n) => (necesitan(n) > necesitan(a) ? n : a), NOCHES[0]);
    const maxN = necesitan(pico);
    const sinCuarto = personas.filter((p) => !p.cuarto);
    const asignadas = personas.filter((p) => p.cuarto);
    const sinConf = asignadas.filter((p) => !p.confirmada_en);
    caja.append(
      cifra("Camas en habitaciones", camas, habitaciones().filter((c) => c.se_presta).length + " habitaciones que se prestan", "", { cifra: "camas" }),
      cifra("Colchonetas", colch, zonas().length ? "En " + zonas().length + (zonas().length === 1 ? " espacio" : " espacios") + " fuera de las habitaciones" : "Todavía sin espacios", "", { cifra: "colchonetas" }),
      cifra("Personas que se hospedan", personas.length, maxN ? "La noche con más: " + maxN + " (" + nocheCorta(pico) + ")" : "Nadie todavía", "", { cifra: "personas" }),
      cifra("Por asignar", sinCuarto.length, sinCuarto.length ? "Sin habitación todavía" : "Todas tienen habitación", "", { cifra: "pendientes" }),
      cifra("Asignadas", asignadas.length, "", "", { cifra: "asignadas" }),
      cifra("Sin confirmar", sinConf.length, sinConf.length ? "No saben todavía su habitación" : "", sinConf.length ? "ring-2 ring-accent-500" : "", { cifra: "sin-confirmar" }),
      cifra("Faltan lugares", Math.max(0, maxN - camas - colch), maxN > camas + colch ? "La noche más llena: agrega espacios con colchonetas" : maxN > camas ? "Las que no caben en habitaciones van en colchonetas" : "Alcanzan las habitaciones",
        maxN > camas + colch ? "ring-2 ring-red-700" : "", { cifra: "faltan" }));
    $("confirmar-todas").textContent = sinConf.length === 1 ? "Confirmar la que falta" : sinConf.length ? "Confirmar las " + sinConf.length + " sin confirmar" : "Confirmar todas";
    $("confirmar-todas").disabled = !sinConf.length;
    $("confirmar-todas").classList.toggle("opacity-50", !sinConf.length);
  }

  function pintarNoches() {
    const caja = $("noches"); caja.textContent = "";
    const camas = camasTotal() + colchonetasTotal();
    NOCHES.forEach((n) => {
      const b = boton(nocheCorta(n) + " · " + asignadasLaNoche(n) + "/" + necesitan(n), "px-3 py-1.5 rounded-lg text-sm font-semibold border focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 "
        + (n === noche ? "bg-brand-800 text-white border-brand-800 dark:bg-accent-500 dark:text-brand-900 dark:border-accent-500" : "metro-boton border-brand-300 dark:border-brand-600"), () => { noche = n; pintar(); }, { noche: n });
      b.setAttribute("aria-pressed", n === noche ? "true" : "false");
      b.setAttribute("aria-label", "Noche del " + nocheLarga(n) + ": " + asignadasLaNoche(n) + " asignadas de " + necesitan(n) + " que se hospedan; " + camas + " lugares");
      caja.append(b);
    });
  }

  // ---------------------------------------------------------------- el mapa (la geometría de mapa_albergue.py)
  // Colores claros: el texto oscuro (#1a1a1a) encima pasa de 10:1. El color nunca va solo:
  // cada habitación dice su cuenta escrita, y su aria-label lo dice todo.
  const COLOR = { vacia: "#ffffff", parte: "#cfe8fb", llena: "#7cc0ee", sobre: "#f4a3a3", cerrada: "#d9d9d9" };
  function nivel(c) {
    if (!c.se_presta) return "cerrada";
    const n = ocupadasLaNoche(c.numero, noche);
    return n === 0 ? "vacia" : n > c.capacidad ? "sobre" : n === c.capacidad ? "llena" : "parte";
  }
  function sector(cx, cy, r1, r2, a1, a2) {
    const p = [], pasos = 10;
    for (let k = 0; k <= pasos; k++) { const a = (a1 + (a2 - a1) * k / pasos) * Math.PI / 180; p.push((cx + r2 * Math.cos(a)).toFixed(1) + "," + (cy + r2 * Math.sin(a)).toFixed(1)); }
    for (let k = pasos; k >= 0; k--) { const a = (a1 + (a2 - a1) * k / pasos) * Math.PI / 180; p.push((cx + r1 * Math.cos(a)).toFixed(1) + "," + (cy + r1 * Math.sin(a)).toFixed(1)); }
    return p.join(" ");
  }
  function nodo(tag, attrs, texto) {
    const e = document.createElementNS(SVG, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => e.setAttribute(k, v));
    if (texto != null) e.textContent = texto;
    return e;
  }
  // Después de qué habitación queda el vestíbulo de los ascensores, y cuánto
  // ocupa del arco (en m², como las habitaciones).
  const VESTIBULO = { 3: "311", 4: "409" };
  // Después de qué habitación quedan, del lado de la gradería, las puertas de la
  // salida de emergencia por las gradas. Solo donde se vio: en el 4.º piso,
  // frente a la 414 y la 415; en el 3.er piso falta confirmarla.
  const SALIDA = { 4: "414" };
  const PESO_VESTIBULO = 30;
  const PESO = (c) => { const a = String(c.area || "").split("-").map(Number).filter((x) => x > 0); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 25; };

  function mapaPiso(piso) {
    const lista = cuartos.filter((c) => c.piso === piso).sort((a, b) => a.orden - b.orden);
    const W = 3300, RR = 1500, GROSOR = 250, PAS = 70, A1 = 212, A2 = 328, ESC = 3;
    const cx = W / 2, cy = 110 + RR;
    const svg = nodo("svg", { viewBox: "120 30 3060 1000", class: "w-full h-auto", role: "group", "aria-label": (piso === 3 ? "3.er piso" : "4.º piso") + ", noche del " + nocheLarga(noche) });
    svg.append(nodo("rect", { x: 120, y: 30, width: 3060, height: 1000, fill: "#ffffff" }));
    svg.append(nodo("text", { x: 150, y: 100, "font-size": 60, "font-weight": 700, fill: "#1a1a1a" }, piso === 3 ? "3.er piso · +9,40 m" : "4.º piso · +13,30 m"));
    const enPiso = personas.filter((p) => p.cuarto && duerme(p, noche) && lista.some((c) => c.numero === p.cuarto)).length;
    const capPiso = lista.filter((c) => c.se_presta).reduce((a, c) => a + c.capacidad, 0);
    svg.append(nodo("text", { x: 150, y: 160, "font-size": 40, fill: "#333333" }, enPiso + " de " + capPiso + " camas esta noche"));
    // Escaleras de las puntas y el pasillo.
    [[A1, A1 + ESC], [A2 - ESC, A2]].forEach(([b1, b2]) => svg.append(nodo("polygon", { points: sector(cx, cy, RR - GROSOR, RR, b1, b2), fill: "#eeeeee", stroke: "#888888", "stroke-width": 3 })));
    svg.append(nodo("polygon", { points: sector(cx, cy, RR - GROSOR - PAS, RR - GROSOR, A1, A2), fill: "#f4f4f4", stroke: "#999999", "stroke-width": 2 }));
    // Al salir de los ascensores no hay ninguna habitación de frente: un vestíbulo
    // que da al pasillo, y la numeración sigue a los dos lados (lo vio el dueño el
    // 8/12/2026: en el 3.er piso la 311 a la izquierda y la 312 a la derecha; en
    // el 4.º, la 410 a la derecha).
    const tras = VESTIBULO[piso];
    const total = lista.reduce((a, c) => a + PESO(c), 0) + (tras ? PESO_VESTIBULO : 0);
    const util = (A2 - A1) - 2 * ESC;
    let a = A1 + ESC;
    let aVest = (A1 + A2) / 2;
    let aSalida = null;
    lista.forEach((c) => {
      const g = util * PESO(c) / total;
      const n = ocupadasLaNoche(c.numero, noche);
      const gente = enCuarto(c.numero);
      const todasConf = gente.length > 0 && gente.every((p) => p.confirmada_en);
      const sx = sexoDelCuarto(c.numero);
      const grupo = nodo("g", { role: "button", tabindex: "0", class: "albergue-cuarto", "data-cuarto": c.numero, "data-nivel": nivel(c), "aria-pressed": abierto === c.numero ? "true" : "false",
        "aria-label": "Habitación " + c.numero + ": " + (c.se_presta ? n + " de " + c.capacidad + " esta noche" + (sx ? ", " + sx : "") + (gente.length ? (todasConf ? ", todas confirmadas" : ", con asignaciones sin confirmar") : "") : "no se presta") });
      grupo.append(nodo("polygon", { points: sector(cx, cy, RR - GROSOR, RR, a, a + g), fill: COLOR[nivel(c)], stroke: abierto === c.numero ? "#b45309" : "#333333", "stroke-width": abierto === c.numero ? 12 : 3 }));
      const am = (a + g / 2) * Math.PI / 180;
      const ancho = RR * g * Math.PI / 180;
      const t1 = nodo("text", { x: (cx + (RR - GROSOR * 0.36) * Math.cos(am)).toFixed(1), y: (cy + (RR - GROSOR * 0.36) * Math.sin(am)).toFixed(1), "font-size": ancho > 80 ? 40 : 34, "font-weight": 700, fill: "#1a1a1a", "text-anchor": "middle", "dominant-baseline": "middle" }, c.numero);
      const t2 = nodo("text", { x: (cx + (RR - GROSOR * 0.72) * Math.cos(am)).toFixed(1), y: (cy + (RR - GROSOR * 0.72) * Math.sin(am)).toFixed(1), "font-size": 28, fill: "#1a1a1a", "text-anchor": "middle", "dominant-baseline": "middle" },
        c.se_presta ? n + "/" + c.capacidad + (todasConf ? " ✓" : "") : "—");
      grupo.append(t1, t2);
      if (sx) {
        const t3 = nodo("text", { x: (cx + (RR + 40) * Math.cos(am)).toFixed(1), y: (cy + (RR + 40) * Math.sin(am)).toFixed(1), "font-size": 28, "font-weight": 700, fill: sx === "mixta" ? "#6b21a8" : sx === "mujeres" ? "#9d174d" : "#1e40af", "text-anchor": "middle", "dominant-baseline": "middle" }, sx === "mixta" ? "X" : sx === "mujeres" ? "M" : "H");
        grupo.append(t3);
      }
      const abrir = () => { abierto = abierto === c.numero ? null : c.numero; pintar(); if (abierto) $("cuarto").focus(); };
      grupo.addEventListener("click", abrir);
      grupo.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(); } });
      svg.append(grupo);
      a += g;
      if (c.numero === SALIDA[piso]) aSalida = a;
      if (c.numero === tras) {
        const gv = util * PESO_VESTIBULO / total;
        svg.append(nodo("polygon", { points: sector(cx, cy, RR - GROSOR, RR, a, a + gv), fill: "#f4f4f4", stroke: "#999999", "stroke-width": 2 }));
        aVest = a + gv / 2;
        a += gv;
      }
    });
    // Los ascensores, del lado de la gradería, frente al vestíbulo.
    const ra = aVest * Math.PI / 180, rAsc = RR - GROSOR - PAS - 75;
    const ax = cx + rAsc * Math.cos(ra), ayc = cy + rAsc * Math.sin(ra);
    // Como en las fotos del lobby: dos ascensores frente a frente y, entre ellos,
    // el paso que lleva al pasillo.
    const giro = "rotate(" + (aVest + 90).toFixed(1) + " " + ax.toFixed(1) + " " + ayc.toFixed(1) + ")";
    const enAsc = (dx, dy) => ({ x: (ax + dx).toFixed(1), y: (ayc + dy).toFixed(1) });
    svg.append(nodo("rect", Object.assign(enAsc(-40, -75), { width: 80, height: 120, fill: "#f4f4f4", stroke: "#999999", "stroke-width": 2, transform: giro })));
    [-150, 45].forEach((dx) => {
      svg.append(nodo("rect", Object.assign(enAsc(dx, -40), { width: 105, height: 80, fill: "#fff1d6", stroke: "#7a3e00", "stroke-width": 5, transform: giro })));
      svg.append(nodo("text", Object.assign(enAsc(dx + 52, 0), { "font-size": 30, "font-weight": 700, fill: "#7a3e00", "text-anchor": "middle", "dominant-baseline": "middle", transform: giro }), "▲▼"));
    });
    svg.append(nodo("text", Object.assign(enAsc(0, 75), { "font-size": 30, "font-weight": 700, fill: "#7a3e00", "text-anchor": "middle", "dominant-baseline": "middle", transform: giro }), "ascensores"));
    if (aSalida != null) {
      const rs = aSalida * Math.PI / 180, rS = RR - GROSOR - PAS - 45;
      const sx = cx + rS * Math.cos(rs), sy = cy + rS * Math.sin(rs);
      const giroS = "rotate(" + (aSalida + 90).toFixed(1) + " " + sx.toFixed(1) + " " + sy.toFixed(1) + ")";
      svg.append(nodo("rect", { x: (sx - 190).toFixed(1), y: (sy - 30).toFixed(1), width: 380, height: 60, fill: "#e3f4e6", stroke: "#1b5e20", "stroke-width": 4, transform: giroS }));
      svg.append(nodo("text", { x: sx.toFixed(1), y: sy.toFixed(1), "font-size": 28, "font-weight": 700, fill: "#1b5e20", "text-anchor": "middle", "dominant-baseline": "middle", transform: giroS }, "salida de emergencia"));
    }
    const ay = 110 + GROSOR + PAS;
    // NORTE y SUR, más allá de cada punta del arco.
    [[A1 - 4, "NORTE"], [A2 + 4, "SUR"]].forEach(([ang, t]) => {
      const r = ang * Math.PI / 180;
      svg.append(nodo("text", { x: (cx + (RR - GROSOR / 2) * Math.cos(r)).toFixed(1), y: (cy + (RR - GROSOR / 2) * Math.sin(r)).toFixed(1), "font-size": 46, "font-weight": 700, fill: "#1a1a1a", "text-anchor": "middle", "dominant-baseline": "middle" }, t));
    });
    svg.append(nodo("text", { x: 150, y: 215, "font-size": 34, fill: "#333333" }, "▲ arriba, la fachada este"));
    svg.append(nodo("text", { x: cx, y: ay + 250, "font-size": 34, fill: "#333333", "text-anchor": "middle" }, "▼ gradería y cancha"));
    return svg;
  }

  function pintarMapas() {
    const caja = $("mapas"); caja.textContent = "";
    [3, 4].forEach((p) => { const d = el("div", "rounded-xl overflow-hidden border border-brand-200 dark:border-brand-700"); d.append(mapaPiso(p)); caja.append(d); });
    const ley = $("leyenda"); ley.textContent = "";
    [["vacia", "Vacía"], ["parte", "Con gente"], ["llena", "Llena"], ["sobre", "Sobrecupo (alguien cambió sus fechas)"], ["cerrada", "No se presta"]].forEach(([k, t]) => {
      const s = el("span", "inline-flex items-center gap-1");
      const m = el("span", "inline-block w-4 h-4 rounded border border-brand-700"); m.style.background = COLOR[k];
      s.append(m, document.createTextNode(t)); ley.append(s);
    });
    ley.append(el("span", "", "M mujeres · H hombres · X mixta (esa noche)"));
  }

  // ---------------------------------------------------------------- las colchonetas fuera de las habitaciones
  function pintarEspacios() {
    const caja = $("espacios"); caja.textContent = "";
    const lista = zonas().sort((a, b) => a.orden - b.orden);
    if (!lista.length) { caja.append(el("p", "text-sm text-brand-600 dark:text-brand-300", "Todavía no hay espacios con colchonetas.")); return; }
    lista.forEach((c) => {
      const n = ocupadasLaNoche(c.numero, noche), gente = enCuarto(c.numero);
      const todasConf = gente.length > 0 && gente.every((p) => p.confirmada_en);
      const sx = sexoDelCuarto(c.numero);
      const b = boton("", "text-left rounded-xl border-2 p-3 focus:outline-none focus-visible:ring-4 focus-visible:ring-accent-400 " + (abierto === c.numero ? "border-accent-500" : "border-brand-300 dark:border-brand-600"),
        () => { abierto = abierto === c.numero ? null : c.numero; pintar(); if (abierto) $("cuarto").focus(); }, { cuarto: c.numero, nivel: nivel(c) });
      // Fondo claro fijo (también en modo oscuro): el texto oscuro encima pasa de 10:1.
      b.style.background = COLOR[nivel(c)]; b.style.color = "#1a1a1a";
      b.setAttribute("aria-pressed", abierto === c.numero ? "true" : "false");
      b.setAttribute("aria-label", "Colchonetas en " + c.nombre + ": " + (c.se_presta ? n + " de " + c.capacidad + " esta noche" + (sx ? ", " + sx : "") + (gente.length ? (todasConf ? ", todas confirmadas" : ", con asignaciones sin confirmar") : "") : "no se presta"));
      b.append(el("span", "block font-bold", c.nombre), el("span", "block text-sm", (c.se_presta ? n + "/" + c.capacidad + " esta noche" + (todasConf ? " ✓" : "") : "no se presta") + (sx ? " · " + sx : "")));
      const barra = el("span", "block h-3 rounded mt-2 bg-white border border-brand-700 overflow-hidden");
      const lleno = el("span", "block h-full"); lleno.style.width = Math.min(100, c.capacidad ? Math.round(100 * n / c.capacidad) : 0) + "%"; lleno.style.background = "#1d4ed8";
      barra.append(lleno); b.append(barra);
      caja.append(b);
    });
  }
  $("espacio-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const nombre = $("espacio-nombre").value.trim(), cap = Number($("espacio-capacidad").value);
    const num = await llamar("metropolitano_albergue_espacio_crear", { p_nombre: nombre, p_capacidad: cap }, "Se agregó el espacio «" + nombre + "».");
    if (num) { $("espacio-nombre").value = ""; $("espacio-capacidad").value = ""; }
  });

  // ---------------------------------------------------------------- una habitación
  function filaPersona(p, extra) {
    const li = el("li", "border border-brand-200 dark:border-brand-700 rounded-lg p-2 flex flex-wrap items-center gap-2");
    li.dataset.persona = clave(p);
    const e = edad(p.nacimiento);
    const info = el("div", "flex-1 min-w-[14rem]");
    info.append(el("p", "font-semibold", p.nombre + " · " + p.codigo));
    info.append(el("p", "text-xs text-brand-600 dark:text-brand-300",
      [rolTexto(p), sexoTexto(p.sexo), e != null ? (e < 18 ? "menor de edad (" + e + ")" : e + " años") : "", p.delegacion, "del " + diaCorto(p.desde) + " al " + diaCorto(p.hasta),
        p.pago_estado === "verificado" ? "" : "pago " + (p.pago_estado === "por_revisar" ? "por revisar" : p.pago_estado === "no_aplica" ? "no aplica" : p.pago_estado)].filter(Boolean).join(" · ")));
    li.append(info);
    if (extra) extra(li);
    return li;
  }

  function pintarCuarto() {
    const caja = $("cuarto"); caja.textContent = "";
    const c = cuartos.find((x) => x.numero === abierto);
    caja.classList.toggle("hidden", !c);
    if (!c) return;
    const cab = el("div", "flex flex-wrap items-start justify-between gap-2 mb-2");
    const zona = esZona(c);
    const t = el("h2", "font-serif text-2xl font-bold text-brand-800 dark:text-white", zona ? "Colchonetas: " + c.nombre : "Habitación " + c.numero); t.id = "cuarto-titulo";
    cab.append(t, boton("Cerrar", BOTON_SUAVE, () => { abierto = null; pintar(); }));
    caja.append(cab);
    caja.append(el("p", "text-sm mb-3", (zona ? "Fuera de las habitaciones (" + c.numero + ")" : (c.piso === 3 ? "3.er piso" : "4.º piso") + " · " + c.camas + (c.area ? " · " + c.area + " m²" : "")) + " · capacidad " + c.capacidad
      + (c.se_presta ? "" : " · no se presta") + " · la noche del " + nocheLarga(noche) + ": " + ocupadasLaNoche(c.numero, noche) + " de " + c.capacidad));

    // Capacidad y si se presta.
    const f = el("form", "flex flex-wrap items-end gap-3 mb-3");
    const lc = el("label", "text-xs font-semibold", "Capacidad");
    const cap = el("input", "block w-24 bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1.5 text-sm"); cap.type = "number"; cap.min = "0"; cap.max = zona ? "400" : "20"; cap.value = c.capacidad; cap.id = "cuarto-capacidad";
    lc.append(cap);
    const lp = el("label", "flex items-center gap-2 text-sm"); const pr = el("input"); pr.type = "checkbox"; pr.checked = c.se_presta; pr.id = "cuarto-presta"; lp.append(pr, document.createTextNode("Se presta"));
    const g = el("button", BOTON, zona ? "Guardar el espacio" : "Guardar la habitación"); g.type = "submit";
    f.append(lc, lp, g);
    f.addEventListener("submit", (ev) => { ev.preventDefault(); llamar("metropolitano_albergue_cuarto", { p_numero: c.numero, p_capacidad: Number(cap.value), p_se_presta: pr.checked }, "Se guardó " + (zona ? "«" + c.nombre + "»" : "la habitación " + c.numero) + "."); });
    // Un espacio con colchonetas vacío se puede quitar (las habitaciones no).
    if (zona && !enCuarto(c.numero).length) {
      f.append(boton("Quitar este espacio", BOTON_SUAVE, async () => {
        if (!(await window.Avisos.confirmar("Se quita el espacio «" + c.nombre + "».", { aceptar: "Quitarlo" }))) return;
        const hecho = "Se quitó «" + c.nombre + "».";
        abierto = null;
        await llamar("metropolitano_albergue_espacio_quitar", { p_numero: c.numero }, hecho);
      }));
    }
    caja.append(f);

    const gente = enCuarto(c.numero).sort((a, b) => a.desde.localeCompare(b.desde));
    const camarotes = conCamarotes(c);
    if (camarotes) {
      // Cuántas camas de cada lado quedan esta noche, escrito (no solo con color).
      const ab = enLadoLaNoche(c.numero, "abajo", noche), ar = enLadoLaNoche(c.numero, "arriba", noche);
      const sinDecidir = gente.filter((p) => duerme(p, noche) && !p.cama).length;
      const ca = camasDeLado(c, "abajo"), cr = camasDeLado(c, "arriba");
      const pc = el("p", "text-sm mb-3", "Camarotes, la noche del " + nocheLarga(noche) + ": abajo " + ab + " de " + ca + " · arriba " + ar + " de " + cr
        + (sinDecidir ? " · " + sinDecidir + " sin cama decidida" : ""));
      pc.id = "cuarto-camas";
      caja.append(pc);
      if (ab > ca || ar > cr) {
        caja.append(el("p", "text-sm font-semibold text-red-800 dark:text-red-300 mb-3",
          "Hay más personas de las que caben " + (ab > ca ? "abajo" : "arriba") + " esta noche (bajó la capacidad): cambia a alguien de cama."));
      }
    }
    caja.append(el("h3", "font-semibold mb-1", gente.length ? "Asignadas aquí (" + gente.length + ")" : "Nadie asignado todavía"));
    const ul = el("ul", "space-y-2 mb-3");
    gente.forEach((p) => ul.append(filaPersona(p, (li) => {
      li.append(el("span", "text-xs font-semibold " + (p.confirmada_en ? "text-green-800 dark:text-green-300" : "text-amber-800 dark:text-amber-300"),
        p.confirmada_en ? "✓ Confirmada" : "Sin confirmar"));
      if (!duerme(p, noche)) li.append(el("span", "text-xs", "(no duerme esta noche)"));
      if (camarotes) {
        const lc = el("label", "text-xs font-semibold flex items-center gap-1", "Cama");
        const sc = el("select", "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-sm");
        sc.dataset.cama = clave(p);
        [["", "sin decidir"], ["abajo", "abajo"], ["arriba", "arriba"]].forEach(([v, t]) => sc.append(new Option(t, v, false, (p.cama || "") === v)));
        sc.addEventListener("change", () => ponerCama(p, sc.value, sc.value ? p.nombre + " duerme " + sc.value + " en la " + c.numero + "." : p.nombre + " quedó sin cama decidida."));
        lc.append(sc);
        li.append(lc);
        if (convieneAbajo(p) && p.cama !== "abajo") {
          li.append(el("span", "text-xs font-semibold text-amber-800 dark:text-amber-300", "Le conviene la de abajo (" + edad(p.nacimiento) + " años)"));
        }
      }
      li.append(p.confirmada_en
        ? boton("Deshacer la confirmación", BOTON_SUAVE, () => confirmar([p], false, p.nombre + " quedó sin confirmar."))
        : boton("Confirmar", BOTON, () => confirmar([p], true, "Se confirmó a " + p.nombre + " en " + lugar(c.numero) + ".")));
      li.append(boton("Sacar", BOTON_SUAVE, async () => {
        if (p.confirmada_en && !(await window.Avisos.confirmar(p.nombre + " ya tiene confirmado su lugar en " + lugar(c.numero) + " y lo ve en «Mi inscripción». ¿Sacarla de todos modos?", { aceptar: "Sacarla" }))) return;
        asignar(p, null, "Se sacó a " + p.nombre + " de " + lugar(c.numero) + ".");
      }));
    })));
    caja.append(ul);

    // Agregar a alguien que quepa todas sus noches.
    if (c.se_presta) {
      const caben = personas.filter((p) => !p.cuarto && cabe(c, p));
      const fa = el("form", "flex flex-wrap items-end gap-2");
      const la = el("label", "text-xs font-semibold flex-1 min-w-[16rem]", "Agregar a alguien (solo salen quienes caben todas sus noches)");
      const sel = el("select", "block w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm"); sel.id = "cuarto-agregar";
      sel.append(new Option(caben.length ? "Elige a una persona…" : "Nadie por asignar cabe aquí", ""));
      caben.forEach((p) => sel.append(new Option(p.nombre + " · " + (p.sexo === "f" ? "M" : p.sexo === "m" ? "H" : "?") + " · " + (p.delegacion || "sin delegación") + " · " + diaCorto(p.desde) + "–" + diaCorto(p.hasta), clave(p))));
      la.append(sel);
      const b = el("button", BOTON, "Asignar aquí"); b.type = "submit";
      fa.append(la, b);
      fa.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const p = personas.find((x) => clave(x) === sel.value);
        if (p) asignar(p, c.numero, p.nombre + " quedó en " + lugar(c.numero) + " (sin confirmar).");
      });
      caja.append(fa);
    }
  }

  // ---------------------------------------------------------------- por asignar
  function opcionesCuartos(p, sel, conCompas) {
    sel.append(new Option("Habitación…", ""));
    [3, 4].forEach((piso) => {
      const og = document.createElement("optgroup"); og.label = piso === 3 ? "3.er piso" : "4.º piso";
      cuartos.filter((c) => c.piso === piso && c.se_presta).forEach((c) => {
        const ok = cabe(c, p);
        const libres = Math.min(...nochesDe(p).map((n) => c.capacidad - ocupadasLaNoche(c.numero, n, clave(p))));
        const o = new Option(c.numero + " · " + c.camas + " · " + (ok ? libres + " libre" + (libres === 1 ? "" : "s") : "llena alguna noche") + (sexoDelCuarto(c.numero) ? " · " + sexoDelCuarto(c.numero) : ""), c.numero);
        o.disabled = !ok;
        if (conCompas && libres < conCompas) o.textContent += " (no caben todos)";
        og.append(o);
      });
      sel.append(og);
    });
    const zs = zonas().filter((c) => c.se_presta);
    if (zs.length) {
      const og = document.createElement("optgroup"); og.label = "Colchonetas fuera de las habitaciones";
      zs.forEach((c) => {
        const ok = cabe(c, p);
        const libres = Math.min(...nochesDe(p).map((n) => c.capacidad - ocupadasLaNoche(c.numero, n, clave(p))));
        const o = new Option(c.nombre + " · " + (ok ? libres + " libre" + (libres === 1 ? "" : "s") : "lleno alguna noche") + (sexoDelCuarto(c.numero) ? " · " + sexoDelCuarto(c.numero) : ""), c.numero);
        o.disabled = !ok;
        if (conCompas && libres < conCompas) o.textContent += " (no caben todos)";
        og.append(o);
      });
      sel.append(og);
    }
  }

  function pintarPendientes() {
    const ul = $("pendientes"); ul.textContent = "";
    const q = $("buscar").value.trim().toLowerCase();
    const fs = $("f-sexo").value;
    const lista = personas.filter((p) => !p.cuarto)
      .filter((p) => !q || [p.nombre, p.codigo, p.delegacion, p.acompanante_de].some((t) => String(t || "").toLowerCase().includes(q)))
      .filter((p) => !fs || (fs === "-" ? !p.sexo : p.sexo === fs));
    if (!lista.length) { ul.append(el("li", "text-sm text-brand-600 dark:text-brand-300", personas.some((p) => !p.cuarto) ? "Nadie con ese filtro." : "Todas las personas tienen habitación.")); return; }
    lista.forEach((p) => ul.append(filaPersona(p, (li) => {
      li.classList.add("bg-white", "dark:bg-brand-900");
      // Quienes vienen en la misma inscripción y tampoco tienen habitación: se pueden asignar juntos.
      const compas = personas.filter((x) => x.inscripcion === p.inscripcion && x.persona !== p.persona && !x.cuarto);
      const sel = el("select", "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1.5 text-sm");
      sel.setAttribute("aria-label", "Habitación para " + p.nombre);
      opcionesCuartos(p, sel, compas.length ? compas.length + 1 : 0);
      let juntos = null;
      if (compas.length) {
        const l = el("label", "flex items-center gap-1 text-xs"); juntos = el("input"); juntos.type = "checkbox"; juntos.checked = true;
        l.append(juntos, document.createTextNode("con " + (compas.length === 1 ? compas[0].nombre : "sus " + compas.length + " compañeros de inscripción")));
        li.append(l);
      }
      li.append(sel, boton("Asignar", BOTON, async () => {
        if (!sel.value) { window.Avisos.avisar("Elige la habitación para " + p.nombre + "."); sel.focus(); return; }
        const todos = juntos && juntos.checked ? [p, ...compas] : [p];
        for (const x of todos) {
          const { error } = await window.sb.rpc("metropolitano_albergue_asignar", { p_inscripcion: x.inscripcion, p_persona: x.persona, p_cuarto: sel.value });
          if (error) { window.Avisos.avisar(x.nombre + ": " + error.message, { tipo: "error" }); break; }
        }
        $("estado").textContent = (todos.length > 1 ? todos.length + " personas quedaron" : p.nombre + " quedó") + " en " + lugar(sel.value) + " (sin confirmar).";
        await cargar();
      }));
    })));
  }

  // ---------------------------------------------------------------- asignadas
  function pintarAsignadas() {
    const ul = $("asignadas"); ul.textContent = "";
    const lista = personas.filter((p) => p.cuarto).sort((a, b) => a.cuarto.localeCompare(b.cuarto) || a.nombre.localeCompare(b.nombre));
    if (!lista.length) { ul.append(el("li", "text-sm text-brand-600 dark:text-brand-300", "Nadie asignado todavía.")); return; }
    lista.forEach((p) => ul.append(filaPersona(p, (li) => {
      li.classList.add("bg-white", "dark:bg-brand-900");
      li.insertBefore(el("span", "font-bold " + (esZona(cuartoDe(p.cuarto)) ? "text-sm w-28" : "text-lg w-14"), corto(p.cuarto)), li.firstChild);
      li.append(el("span", "text-xs font-semibold " + (p.confirmada_en ? "text-green-800 dark:text-green-300" : "text-amber-800 dark:text-amber-300"),
        p.confirmada_en ? "✓ Confirmada el " + window.HoraCR.fechaHora(p.confirmada_en) : "Sin confirmar"));
      const sel = el("select", "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1.5 text-sm");
      sel.setAttribute("aria-label", "Mover a " + p.nombre + " a otra habitación");
      opcionesCuartos(p, sel, 0);
      sel.value = p.cuarto;
      sel.addEventListener("change", async () => {
        if (!sel.value || sel.value === p.cuarto) return;
        if (p.confirmada_en && !(await window.Avisos.confirmar(p.nombre + " ya tiene confirmado su lugar en " + lugar(p.cuarto) + ". Al moverla a " + lugar(sel.value) + " queda sin confirmar hasta que la vuelvas a confirmar.", { aceptar: "Moverla" }))) { sel.value = p.cuarto; return; }
        asignar(p, sel.value, p.nombre + " pasó a " + lugar(sel.value) + " (sin confirmar).");
      });
      li.append(sel);
      li.append(p.confirmada_en
        ? boton("Deshacer", BOTON_SUAVE, () => confirmar([p], false, p.nombre + " quedó sin confirmar."))
        : boton("Confirmar", BOTON, () => confirmar([p], true, "Se confirmó a " + p.nombre + ".")));
    })));
  }

  $("confirmar-todas").addEventListener("click", async () => {
    const lista = personas.filter((p) => p.cuarto && !p.confirmada_en);
    if (!lista.length) return;
    if (!(await window.Avisos.confirmar(lista.length === 1 ? "Se confirma 1 persona: desde ya ve su habitación en «Mi inscripción»." : "Se confirman " + lista.length + " personas: desde ya ven su habitación en «Mi inscripción».", { aceptar: lista.length === 1 ? "Confirmarla" : "Confirmar las " + lista.length }))) return;
    const n = await confirmar(lista, true);
    if (n != null) $("estado").textContent = n === 1 ? "Se confirmó 1 persona." : "Se confirmaron " + n + " personas.";
  });
  $("buscar").addEventListener("input", pintarPendientes);
  $("f-sexo").addEventListener("change", pintarPendientes);

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html"; return; }
    const res = await cargar();
    $("loading").classList.add("hidden");
    if (res === "denegado") { $("denegado").classList.remove("hidden"); return; }
    $("app").classList.remove("hidden");
    // La noche que se mira al abrir: la que tiene más gente.
    noche = NOCHES.reduce((a, n) => (necesitan(n) > necesitan(a) ? n : a), NOCHES[2]);
    pintar();
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
