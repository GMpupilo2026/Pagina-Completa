/* ===== Lo que un torneo puede dar, según quiénes juegan (sin pantalla) =====
 *
 * Antes de jugar, con la lista de inscritos: qué normas de jugador son
 * posibles EN TEORÍA (FIDE B.01), si da norma de Árbitro FIDE y de Árbitro
 * Internacional (B.06.1, vigente desde el 1/3/2026) y en qué categoría de
 * torneo cae para la clasificación de árbitros (B.06.3, vigente desde el
 * 1/7/2026). La pidió el dueño (9/12/2026) para el Metropolitano: «la
 * cantidad de titulados, qué normas da cada torneo y si se logra aplicar
 * como categoría C».
 *
 * Normas de jugador: son condiciones NECESARIAS del campo, no la norma. Todo
 * se cuenta sobre el campo entero (el que busca la norma no puede jugar
 * contra sí mismo, así que es una cota por arriba): si el campo no llega,
 * nadie puede hacer la norma; si llega, depende del pareo y los resultados.
 *   1.1.3  2 horas por jugador contando 60 jugadas, y no más de 2 rondas
 *          por día. Desde la resolución del Consejo de FIDE del 13/11/2026
 *          (FC 6030/2026, rige ya; la Asamblea extraordinaria del 27/12
 *          puede cambiarla) también dan normas el 60 + 30 (90 minutos) y el
 *          45 + 30 (75 minutos) si no juega nadie de 2400 o más, con 2 rondas
 *          por día como mucho, pero de esos torneos vale UNA sola norma por
 *          título (también las de árbitro): estado «una», con `una` diciendo
 *          por qué;
 *   1.4.1a 9 partidas (las rondas del torneo);
 *   1.4.3  y 1.4.4: dos federaciones además de la del jugador, como mucho
 *          3/5 de su federación y 2/3 de una sola. Juntas: al menos 4
 *          jugadores de fuera de la federación más numerosa (si el que busca
 *          es de ella, 5 de 9 como mucho de la suya, así que 4 de afuera; si
 *          no, 6 de 9 como mucho de esa, así que 3 rivales más él);
 *   1.4.5  la mitad con título (sin CM ni WCM) y un tercio, mínimo 3, con el
 *          de la norma o mayor;
 *   1.4.6 a 1.4.8: el promedio de los rivales. Se toma el de los N de más
 *          Elo (N = rondas), con el piso solo al de menos, sin Elo = 1400:
 *          ningún jugador puede tener rivales de promedio más alto.
 * Los umbrales son los de js/normas-titulo.js (ver abajo por qué van copiados).
 *
 * Normas de árbitro: la misma lectura que herramientas/normas_arbitro.py
 * (que mira torneos ya jugados en FIDE). Esa no sabe el ritmo; esta sí, y
 * para 4.8.3 («un jugador podría en teoría hacer una norma») pide que el
 * ritmo dé normas. Si cambia B.06.1, cambiar las dos.
 *   AF  3.8.1 suizo con 20 jugadores con Elo; 3.10 siete rondas (5 o 6, una
 *       vez); 3.12 lo que vale para AI vale para AF;
 *   AI  4.8.3 internacional con norma de jugador posible, o 4.9.1 (una vez):
 *       100 jugadores, 3 federaciones, 30 % con Elo y 7 rondas; 4.10 nueve
 *       rondas (7 u 8, una vez).
 * Categorías de torneo (B.06.3, 1.3):
 *   D  las mismas condiciones mínimas que una norma de AI (1.3.4);
 *   C  (1.3.3.2c) 9 rondas o más, más de 150 participantes, 75 % con Elo y
 *      20 titulados (GM, WGM, IM, WIM, FM, WFM) de al menos 3 federaciones,
 *      solo o como festival (varios torneos a la vez), valorado para Elo
 *      estándar. Las otras vías de C (eventos continentales, todos contra
 *      todos de promedio 2500) no se dan acá.
 * Cuántas normas de árbitro: un certificado por cada 25 jugadores o fracción
 * (B.06.1, 2.7.1), y cada árbitro saca una sola de un mismo festival o de
 * torneos con fechas que se solapan (2.10): `certificados`.
 * Elo (reglamento de Elo 1.1, contando 60 jugadas): con menos de 120 minutos
 * no se valoran las partidas de quien tenga 2400 o más; con menos de 90, las
 * de quien tenga 1800 o más: `elo.noSeValoran`.
 * Un árbitro D pasa a C (5.4) con dos torneos C como principal o adjunto
 * principal, o uno C y tres D, en los últimos cinco años.
 *
 *   NormasTorneo.evaluar(jugadores, torneo)
 *     jugadores: [{ titulo, fed, elo, sexo }]   (elo: el estándar; 0 o vacío = sin Elo;
 *       sexo "f" o "m", para las normas femeninas)
 *     torneo: { rondas, minutos (por jugador con 60 jugadas), porDia (máximo
 *       de rondas en un día), sistema: "suizo"|"todos", estandar (valorado
 *       para Elo estándar) }
 *     → { cuentas, jugador: { GM: { posible, faltan }, … }, af, ai, catD, catC }
 *   Cada { estado, faltan: [texto] }; estado "si" | "una" (vale una vez por
 *   solicitud) | "no".
 */
(function (raiz) {
  "use strict";
  // Los umbrales de B.01. Son los de js/normas-titulo.js, que es código con
  // licencia (solo se sirve a quien tiene «Normas de título») y esta página no
  // puede cargar: verificar-normas-torneo.js comprueba que sean idénticos.
  const NORMAS = {
    GM: { piso: 2200, promedio: 2380, valen: ["GM"] },
    IM: { piso: 2050, promedio: 2230, valen: ["GM", "IM"] },
    WGM: { piso: 2000, promedio: 2180, valen: ["GM", "IM", "WGM"] },
    WIM: { piso: 1850, promedio: 2030, valen: ["GM", "IM", "WGM", "WIM"] },
  };
  const CON_TITULO = ["GM", "IM", "WGM", "WIM", "FM", "WFM"]; // 1.4.5, sin CM ni WCM
  const SIN_ELO = 1400;

  const TITULOS = ["GM", "IM", "WGM", "WIM", "FM", "WFM", "CM", "WCM"];
  const tituloDe = (j) => { const t = String(j.titulo || "").toUpperCase().trim(); return TITULOS.includes(t) ? t : ""; };
  const eloDe = (j) => { const e = Number(j.elo); return Number.isFinite(e) && e > 0 ? e : 0; };
  const fedDe = (j) => String(j.fed || "").toUpperCase().trim();
  const plural = (n, uno, varios) => n + " " + (n === 1 ? uno : varios);
  // Cada motivo dice qué hay, qué pide la regla y cuánto falta: «hay 2
  // jugadores GM; pide 3 (falta 1), 1.4.5». Antes decía «2 jugadores GM
  // (pide 3)» debajo de «Qué falta», y se leía como que faltaban 2.
  const faltaN = (n, unidad) => " (" + (n === 1 ? "falta 1" : "faltan " + n) + (unidad ? " " + (n === 1 ? unidad[0] : unidad[1]) : "") + ")";
  const hay = (lo, pide, falta, art, unidad) => "hay " + lo + "; pide " + pide + faltaN(falta, unidad) + (art ? ", " + art : "");
  const PUNTOS = ["punto", "puntos"];

  function cuentas(jugadores) {
    const n = jugadores.length;
    const conElo = jugadores.filter((j) => eloDe(j) > 0).length;
    const porFed = {};
    jugadores.forEach((j) => { const f = fedDe(j); if (f) porFed[f] = (porFed[f] || 0) + 1; });
    const feds = Object.entries(porFed).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const mayor = feds[0] ? feds[0][1] : 0;
    const porTitulo = {};
    jugadores.forEach((j) => { const t = tituloDe(j); if (t) porTitulo[t] = (porTitulo[t] || 0) + 1; });
    const conTitulo = jugadores.filter((j) => CON_TITULO.includes(tituloDe(j)));
    const fedsTitulados = new Set(conTitulo.map(fedDe).filter(Boolean)).size;
    return {
      n, conElo, pctElo: n ? Math.floor((conElo / n) * 100) : 0, federaciones: feds.map(([f, k]) => ({ fed: f, jugadores: k })),
      fueraDeLaMayor: n - mayor, porTitulo, titulados: Object.values(porTitulo).reduce((s, k) => s + k, 0),
      tituladosNorma: conTitulo.length, fedsTitulados, eloMax: jugadores.reduce((m, j) => Math.max(m, eloDe(j)), 0),
    };
  }

  // El promedio más alto que pueden tener los rivales de alguien: los N de más
  // Elo, con el piso de la norma al de menos Elo (1.4.6), redondeado (1.4.7).
  function promedioTope(jugadores, rondas, piso) {
    if (jugadores.length < rondas + 1) return null; // el que la busca y sus N rivales
    const elos = jugadores.map((j) => eloDe(j) || SIN_ELO).sort((a, b) => b - a).slice(0, rondas);
    elos[elos.length - 1] = Math.max(elos[elos.length - 1], piso);
    return Math.floor(elos.reduce((s, e) => s + e, 0) / elos.length + 0.5);
  }

  // El ritmo, para las normas: «normal» (120 minutos con 60 jugadas, B.01
  // 1.1.3), «corto» (60 + 30 o 45 + 30 sin nadie de 2400, resolución del
  // Consejo de FIDE del 13/11/2026: una sola norma así por título) o «no».
  const RESOLUCION = "resolución del Consejo de FIDE del 13/11/2026";
  function claseRitmo(t, c) {
    if (t.minutos >= 120) return { clase: "normal" };
    if (t.minutos >= 90) return { clase: "corto", nombre: "60 + 30" };
    if (t.minutos >= 75 && c.eloMax < 2400) return { clase: "corto", nombre: "45 + 30" };
    if (t.minutos >= 75) return { clase: "no", falta: "el ritmo da " + t.minutos + " minutos por jugador con 60 jugadas: el 45 + 30 solo da normas si no juega nadie de 2400 o más, y hay quien tiene " + c.eloMax + " (pide 90, 60 + 30, " + RESOLUCION + ")" };
    return { clase: "no", falta: "el ritmo da " + t.minutos + " minutos por jugador con 60 jugadas (pide 120, 1.1.3; o 90, el 60 + 30, o 75, el 45 + 30 sin nadie de 2400, " + RESOLUCION + ")" };
  }
  const textoUna = (r) => "Ritmo " + r.nombre + ": de los torneos con este ritmo vale una sola norma por título (" + RESOLUCION + ")";

  function normaJugador(cual, jugadores, c, t, rit) {
    const N = NORMAS[cual], faltan = [];
    if (!t.estandar) faltan.push("no es de Elo estándar");
    if (rit.clase === "no") faltan.push(rit.falta);
    if (t.porDia > 2) faltan.push("se juegan " + t.porDia + " rondas en un día; pide 2 como mucho (" + (t.porDia - 2 === 1 ? "sobra 1" : "sobran " + (t.porDia - 2)) + "), 1.1.3");
    if (t.rondas < 9) faltan.push(hay(plural(t.rondas, "ronda", "rondas"), 9, 9 - t.rondas, "1.4.1"));
    const r = Math.max(t.rondas, 9);
    const mitad = Math.ceil(r / 2), tercio = Math.max(3, Math.ceil(r / 3));
    if (c.federaciones.length < 3) faltan.push(hay(plural(c.federaciones.length, "federación", "federaciones"), "3, la del jugador y dos más", 3 - c.federaciones.length, "1.4.3"));
    if (c.fueraDeLaMayor < 4) faltan.push(hay(plural(c.fueraDeLaMayor, "jugador", "jugadores") + " de fuera de la federación más numerosa", 4, 4 - c.fueraDeLaMayor, "1.4.4"));
    if (c.tituladosNorma < mitad) faltan.push(hay(plural(c.tituladosNorma, "titulado", "titulados") + " sin contar CM ni WCM", mitad + ", la mitad de los rivales", mitad - c.tituladosNorma, "1.4.5"));
    const valen = N.valen.reduce((s, k) => s + (c.porTitulo[k] || 0), 0);
    if (valen < tercio) faltan.push(hay(plural(valen, "jugador", "jugadores") + " " + N.valen.join(", "), tercio, tercio - valen, "1.4.5"));
    // Alguien que la pueda buscar: sin ese título ni uno mayor y, las femeninas,
    // una jugadora (si la lista no trae el sexo, no se descarta a nadie).
    const femenina = cual === "WGM" || cual === "WIM";
    const conSexo = jugadores.some((j) => j.sexo);
    const buscan = jugadores.filter((j) => !N.valen.includes(tituloDe(j)) && (!femenina || !conSexo || j.sexo === "f")).length;
    if (!buscan) faltan.push(femenina ? "ninguna jugadora puede buscarla" : "nadie puede buscarla: todos tienen ese título o uno mayor");
    const prom = promedioTope(jugadores, r, N.piso);
    if (prom === null) faltan.push(hay(plural(jugadores.length, "jugador", "jugadores"), (r + 1) + ", el que la busca y sus " + r + " rivales", r + 1 - jugadores.length));
    else if (prom < N.promedio) faltan.push("los " + r + " de más Elo promedian " + prom + "; pide " + N.promedio + " de promedio" + faltaN(N.promedio - prom, PUNTOS) + ", 1.4.8");
    if (faltan.length) return { estado: "no", faltan, promedio: prom, valen };
    if (rit.clase === "corto") return { estado: "una", faltan, via: textoUna(rit), una: "posible en teoría, una sola así por título", promedio: prom, valen };
    return { estado: "si", faltan, promedio: prom, valen };
  }

  function evaluar(jugadores, torneo) {
    const t = Object.assign({ rondas: 9, minutos: 120, porDia: 1, sistema: "suizo", estandar: true }, torneo || {});
    const lista = (jugadores || []).filter(Boolean);
    const c = cuentas(lista);
    const r = claseRitmo(t, c);
    const jugador = {};
    Object.keys(NORMAS).forEach((k) => { jugador[k] = normaJugador(k, lista, c, t, r); });
    const algunaNorma = Object.values(jugador).some((j) => j.estado !== "no");
    const internacional = c.federaciones.length >= 3;

    // ---- AI (4.8.3, 4.9.1, 4.10) ----
    const ai = { estado: "no", faltan: [], via: "" };
    if (!t.estandar) ai.faltan.push("no es de Elo estándar: solo valen los mundiales y continentales de rápido y blitz (4.8.4)");
    else if (t.rondas < 7) ai.faltan.push(hay(plural(t.rondas, "ronda", "rondas"), "9, o 7 u 8 una vez", 7 - t.rondas, "4.10"));
    else {
      const via491 = c.n >= 100 && internacional && c.pctElo >= 30;
      if (algunaNorma) { ai.via = "Internacional con norma de jugador posible (4.8.3)"; ai.estado = t.rondas >= 9 ? "si" : "una"; }
      else if (via491) { ai.via = "100 jugadores, 3 federaciones y 30 % con Elo (4.9.1): vale una vez por solicitud"; ai.estado = "una"; }
      else {
        ai.faltan.push("ninguna norma de jugador es posible con este campo (4.8.3)");
        const f491 = [];
        if (c.n < 100) f491.push(hay(plural(c.n, "jugador", "jugadores"), 100, 100 - c.n));
        if (!internacional) f491.push(hay(plural(c.federaciones.length, "federación", "federaciones"), 3, 3 - c.federaciones.length));
        if (c.pctElo < 30) f491.push(hay(c.pctElo + " % con Elo", "30 %", 30 - c.pctElo, "", PUNTOS));
        ai.faltan.push("y para 4.9.1: " + f491.join("; "));
      }
      if (ai.estado !== "no" && t.rondas < 9) ai.via += "; " + t.rondas + " rondas: solo una así por solicitud (4.10.1)";
    }
    // Del 60 + 30 o el 45 + 30, una sola norma por título, también de árbitro.
    const corto = (x) => { if (x.estado !== "no" && r.clase === "corto") { x.estado = "una"; x.una = "sí, una sola de este ritmo por título"; x.via = (x.via ? x.via + "; " : "") + textoUna(r); } };
    corto(ai);

    // ---- AF (3.8 a 3.12) ----
    const af = { estado: "no", faltan: [] };
    if (ai.estado !== "no") { af.estado = "si"; af.via = "Lo que vale para AI vale para AF (3.12)"; }
    else if (!t.estandar) af.faltan.push("rápido o blitz: vale una vez con 30 jugadores con Elo y 9 rondas (3.9.2)");
    else {
      const minimo = t.sistema === "todos" ? 8 : 20;
      if (c.conElo < minimo) af.faltan.push(hay(plural(c.conElo, "jugador", "jugadores") + " con Elo", minimo, minimo - c.conElo, "3.8"));
      if (t.rondas < 5) af.faltan.push(hay(plural(t.rondas, "ronda", "rondas"), "7, o 5 o 6 una vez", 5 - t.rondas, "3.10"));
      if (!af.faltan.length) af.estado = t.rondas >= 7 ? "si" : "una";
      if (af.estado === "una" && t.rondas < 7) af.via = t.rondas + " rondas: solo una así por solicitud (3.10.1)";
    }
    corto(af);

    // ---- Categoría C (B.06.3, 1.3.3.2c) ----
    const catC = { estado: "no", faltan: [] };
    if (!t.estandar) catC.faltan.push("no es de Elo estándar");
    if (t.rondas < 9) catC.faltan.push(hay(plural(t.rondas, "ronda", "rondas"), 9, 9 - t.rondas));
    if (c.n <= 150) catC.faltan.push(hay(plural(c.n, "participante", "participantes"), "más de 150", 151 - c.n));
    if (c.pctElo < 75) catC.faltan.push(hay(c.pctElo + " % con Elo", "75 %", 75 - c.pctElo, "", PUNTOS));
    if (c.tituladosNorma < 20) catC.faltan.push(hay(plural(c.tituladosNorma, "titulado", "titulados") + " GM, WGM, IM, WIM, FM o WFM", 20, 20 - c.tituladosNorma));
    if (c.fedsTitulados < 3) catC.faltan.push("los titulados son de " + plural(c.fedsTitulados, "federación", "federaciones") + "; pide 3" + faltaN(3 - c.fedsTitulados));
    if (!catC.faltan.length) catC.estado = "si";

    // Elo (reglamento de Elo 1.1): quién no se valora con este ritmo.
    const elo = { noSeValoran: 0, aviso: "" };
    // El 60 + 30 y el 45 + 30 (sin nadie de 2400) se valoran para todos (resolución del 13/11/2026).
    if (t.estandar && t.minutos < 120 && r.clase !== "corto") {
      const tope = t.minutos < 90 ? 1800 : 2400;
      elo.noSeValoran = lista.filter((j) => eloDe(j) >= tope).length;
      if (elo.noSeValoran) elo.aviso = plural(elo.noSeValoran, "jugador", "jugadores") + " con " + tope + " o más: con " + t.minutos + " minutos por jugador sus partidas no se valoran para Elo (pide " + (tope === 1800 ? 90 : 120) + ", art. 1.1 del reglamento de Elo)";
    }

    return { cuentas: c, ritmo: r, elo, certificados: Math.ceil(c.n / 25), jugador, af, ai, catD: { estado: ai.estado, faltan: ai.faltan, via: ai.via }, catC };
  }

  const api = { evaluar, cuentas, promedioTope, TITULOS, NORMAS, CON_TITULO, SIN_ELO };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.NormasTorneo = api;
})(typeof self !== "undefined" ? self : this);

/*! rev bfb5bbb0d2d82f9f */
