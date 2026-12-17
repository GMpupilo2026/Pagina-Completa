/* Comprueba js/normas-torneo.js (NormasTorneo): con la lista de inscritos de
   un torneo, qué normas de jugador son posibles en teoría (B.01), si da norma
   de AF y de AI (B.06.1) y si es un torneo de categoría C o D para la
   clasificación de árbitros (B.06.3). Lo usa la sección «Titulados y normas»
   de metropolitano-inscritos.html.

   Un campo armado para cada regla, en la punta: con lo justo, sí; con uno
   menos (un titulado, un participante, un punto de Elo, un minuto), no.

   Ver «Titulados y normas del Metropolitano» en docs/decisiones/juegos-y-torneos.md.

   Uso:  node herramientas/verificar-normas-torneo.js */
"use strict";
const N = require("../js/normas-torneo.js");

let fallos = 0;
function ok(nombre, cond, extra) {
  if (cond) console.log("  ✓ " + nombre);
  else { console.log("  ✗ " + nombre + (extra ? "\n      " + JSON.stringify(extra) : "")); fallos++; }
}
const j = (titulo, fed, elo, sexo) => ({ titulo, fed, elo, sexo: sexo || "m" });
const RITMO_A = { rondas: 9, minutos: 120, porDia: 2, estandar: true };

// Un campo que da para norma de IM: 3 IM extranjeros, 2 FM más (5 titulados),
// 4 de fuera de Costa Rica y los 9 de más Elo por encima de 2230 de promedio.
function campoIM() {
  return [j("IM", "CUB", 2420), j("IM", "MEX", 2400), j("IM", "ESA", 2380), j("FM", "CRC", 2300), j("FM", "PAN", 2280),
    j("", "CRC", 2200), j("", "CRC", 2150), j("", "CRC", 2100), j("", "CRC", 2080), j("", "CRC", 1900)];
}

console.log("Los umbrales, iguales a los de js/normas-titulo.js (que es código con licencia y la página no carga)");
{
  const NT = require("../js/normas-titulo.js");
  Object.keys(NT.NORMAS).forEach((k) => ok("norma de " + k + ": piso, promedio y títulos que valen",
    JSON.stringify(N.NORMAS[k]) === JSON.stringify({ piso: NT.NORMAS[k].piso, promedio: NT.NORMAS[k].promedio, valen: NT.NORMAS[k].valen }), [N.NORMAS[k], NT.NORMAS[k]]));
  ok("las mismas normas", JSON.stringify(Object.keys(N.NORMAS)) === JSON.stringify(Object.keys(NT.NORMAS)));
  ok("los mismos títulos que cuentan y el mismo Elo para quien no tiene", JSON.stringify(N.CON_TITULO) === JSON.stringify(NT.CON_TITULO) && N.SIN_ELO === NT.SIN_ELO);
}

console.log("Normas de jugador (B.01)");
{
  const e = N.evaluar(campoIM(), RITMO_A);
  ok("campo de IM: la de IM es posible", e.jugador.IM.estado === "si", e.jugador.IM.faltan);
  ok("campo de IM: la de GM no (no hay 3 GM)", e.jugador.GM.estado === "no" && e.jugador.GM.faltan.some((x) => /hay [0-2] jugadores? GM; pide 3 \(falta/.test(x)), e.jugador.GM.faltan);
  ok("sin jugadoras, la de WIM no es posible", e.jugador.WIM.estado === "no" && e.jugador.WIM.faltan.some((x) => /ninguna jugadora/.test(x)), e.jugador.WIM.faltan);
  const conMujer = campoIM(); conMujer[9] = j("", "CRC", 1900, "f");
  ok("con una jugadora sin título, la de WIM sí", N.evaluar(conMujer, RITMO_A).jugador.WIM.estado === "si");

  // Ritmos (B.01 1.1.3 y la resolución del Consejo de FIDE del 13/11/2026).
  const conMin = (m, campo) => N.evaluar(campo || campoIM(), Object.assign({}, RITMO_A, { minutos: m }));
  const sin2400 = () => campoIM().map((x) => Object.assign({}, x, { elo: Math.min(x.elo, 2399) }));
  ok("120 minutos: la norma vale sin restricción", conMin(120).jugador.IM.estado === "si" && conMin(120).ritmo.clase === "normal");
  const r90 = conMin(90);
  ok("60 + 30 (90 minutos): posible, una sola así por título", r90.jugador.IM.estado === "una" && /13\/11\/2026/.test(r90.jugador.IM.via) && /una sola/.test(r90.jugador.IM.una), r90.jugador.IM);
  ok("119 minutos cuenta como el 60 + 30", conMin(119).jugador.IM.estado === "una");
  ok("89 minutos con alguien de 2400: no (el 45 + 30 lo pide sin nadie de 2400)", conMin(89).jugador.IM.estado === "no" && /2400/.test(conMin(89).jugador.IM.faltan.join()), conMin(89).jugador.IM.faltan);
  ok("45 + 30 (75 minutos) sin nadie de 2400: una sola así por título", conMin(75, sin2400()).jugador.IM.estado === "una" && conMin(75, sin2400()).ritmo.nombre === "45 + 30");
  ok("74 minutos: no", conMin(74, sin2400()).jugador.IM.estado === "no" && /120/.test(conMin(74, sin2400()).jugador.IM.faltan.join()));
  ok("tres rondas en un día: no (1.1.3)", N.evaluar(campoIM(), Object.assign({}, RITMO_A, { porDia: 3 })).jugador.IM.estado === "no");
  ok("tres rondas en un día con 60 + 30: tampoco", N.evaluar(campoIM(), Object.assign({}, RITMO_A, { minutos: 90, porDia: 3 })).jugador.IM.estado === "no");
  ok("8 rondas: no (1.4.1)", N.evaluar(campoIM(), Object.assign({}, RITMO_A, { rondas: 8 })).jugador.IM.estado === "no");

  const pocosTit = campoIM(); pocosTit[4] = j("CM", "PAN", 2280);
  ok("un CM no cuenta como titulado: 4 de 5, no (1.4.5)", N.evaluar(pocosTit, RITMO_A).jugador.IM.faltan.some((x) => /4 titulados/.test(x)));
  const dosIM = campoIM(); dosIM[2] = j("FM", "ESA", 2380);
  ok("2 IM: no, pide 3 del título o mayor (1.4.5)", N.evaluar(dosIM, RITMO_A).jugador.IM.faltan.some((x) => /hay 2 jugadores GM, IM; pide 3 \(falta 1\), 1\.4\.5/.test(x)));

  const local = campoIM(); local[4] = j("FM", "CRC", 2280);
  ok("3 de fuera de la federación más numerosa: no (1.4.4)", N.evaluar(local, RITMO_A).jugador.IM.faltan.some((x) => /3 jugadores de fuera/.test(x)));
  const dosFeds = [j("IM", "CUB", 2420), j("IM", "CUB", 2400), j("IM", "CUB", 2380), j("FM", "CUB", 2300), j("FM", "CRC", 2280),
    j("", "CRC", 2200), j("", "CRC", 2150), j("", "CRC", 2100), j("", "CRC", 2080), j("", "CRC", 1900)];
  ok("dos federaciones: no (1.4.3)", N.evaluar(dosFeds, RITMO_A).jugador.IM.faltan.some((x) => /2 federaciones/.test(x)));

  // El promedio: los 9 de más Elo, con el piso (2050 para IM) solo al de menos.
  const flojo = campoIM().map((x, i) => (i >= 5 ? Object.assign({}, x, { elo: 1500 }) : x));
  const p = N.promedioTope(flojo, 9, 2050);
  ok("promedio tope con el piso a uno solo: (2420+2400+2380+2300+2280+1500·3+2050)/9", p === Math.floor((2420 + 2400 + 2380 + 2300 + 2280 + 1500 * 3 + 2050) / 9 + 0.5), p);
  ok("promedio bajo: la de IM no, y dice qué hay, qué pide y cuánto falta (1.4.8)", N.evaluar(flojo, RITMO_A).jugador.IM.faltan.some((x) => x === "los 9 de más Elo promedian " + p + "; pide 2230 de promedio (faltan " + (2230 - p) + " puntos), 1.4.8"), N.evaluar(flojo, RITMO_A).jugador.IM.faltan);
  ok("sin Elo cuenta 1400", N.promedioTope([j("", "CRC", 0), j("", "CRC", 2000), j("", "CRC", 0)], 2, 0) === 1700);
  ok("menos de 10 jugadores: no hay 9 rivales", N.evaluar(campoIM().slice(0, 9), RITMO_A).jugador.IM.estado === "no");
}

console.log("Normas de árbitro (B.06.1)");
{
  const e = N.evaluar(campoIM(), RITMO_A);
  ok("con norma de jugador posible, la de AI vale por 4.8.3", e.ai.estado === "si" && /4\.8\.3/.test(e.ai.via), e.ai);
  ok("y la de AF también (3.12)", e.af.estado === "si");
  ok("la categoría D es la de AI (B.06.3, 1.3.4)", e.catD.estado === e.ai.estado);

  const nacional = Array.from({ length: 20 }, (_, i) => j("", "CRC", 1500 + i));
  const en = N.evaluar(nacional, RITMO_A);
  ok("nacional con 20 con Elo: AF sí, AI no", en.af.estado === "si" && en.ai.estado === "no", { af: en.af, ai: en.ai });
  ok("19 con Elo: AF no (3.8.1)", N.evaluar(nacional.slice(0, 19), RITMO_A).af.estado === "no");
  const r90 = N.evaluar(campoIM(), Object.assign({}, RITMO_A, { minutos: 90 }));
  ok("60 + 30: AI y AF, una sola así por título", r90.ai.estado === "una" && r90.af.estado === "una" && /13\/11\/2026/.test(r90.af.via), { ai: r90.ai, af: r90.af });
  ok("30 + 30 (60 minutos) con 20 con Elo: la de AF sigue (no pide ritmo de norma de jugador)", N.evaluar(nacional, Object.assign({}, RITMO_A, { minutos: 60, porDia: 3 })).af.estado === "si");
  ok("un certificado por cada 25 jugadores (2.7.1)", N.evaluar(nacional.concat(nacional.slice(0, 5)), RITMO_A).certificados === 1
    && N.evaluar(nacional.concat(nacional.slice(0, 6)), RITMO_A).certificados === 2);
  ok("6 rondas: AF una vez (3.10.1)", N.evaluar(nacional, Object.assign({}, RITMO_A, { rondas: 6 })).af.estado === "una");

  // 4.9.1: 100 jugadores, 3 federaciones, 30 % con Elo, 7 rondas (una vez).
  const grande = Array.from({ length: 100 }, (_, i) => j("", ["CRC", "PAN", "NCA"][i % 3], i < 30 ? 1600 : 0));
  const eg = N.evaluar(grande, Object.assign({}, RITMO_A, { minutos: 90 }));
  ok("100 jugadores, 3 federaciones, 30 % con Elo: AI una vez (4.9.1)", eg.ai.estado === "una" && /4\.9\.1/.test(eg.ai.via), eg.ai);
  ok("99 jugadores: no", N.evaluar(grande.slice(0, 99), RITMO_A).ai.estado === "no");
  const g29 = grande.map((x, i) => (i === 29 ? Object.assign({}, x, { elo: 0 }) : x));
  ok("29 % con Elo: no", N.evaluar(g29, RITMO_A).ai.estado === "no");
  ok("blitz: ni AI ni categoría C", (() => { const b = N.evaluar(campoIM(), Object.assign({}, RITMO_A, { estandar: false })); return b.ai.estado === "no" && b.catC.estado === "no"; })());
}

console.log("Elo (reglamento de Elo 1.1)");
{
  const sub = (elo, m) => N.evaluar([j("", "CRC", elo), j("", "CRC", 1500), j("", "CRC", 0)], { rondas: 9, minutos: m, porDia: 3 }).elo;
  ok("60 minutos con uno de 1800: sus partidas no se valoran", sub(1800, 60).noSeValoran === 1 && /1800 o más/.test(sub(1800, 60).aviso), sub(1800, 60));
  ok("60 minutos con uno de 1799: se valoran todas", sub(1799, 60).noSeValoran === 0 && !sub(1799, 60).aviso);
  ok("60 + 30 (90 minutos): se valora a todos, también al de 2400 (resolución)", sub(2450, 90).noSeValoran === 0);
  ok("120 minutos: se valora a todos", sub(2700, 120).noSeValoran === 0);
}

console.log("Categoría C (B.06.3, 1.3.3.2c)");
{
  // 151 jugadores, 114 con Elo (75 %), 20 titulados de 3 federaciones.
  const feds = ["CRC", "PAN", "GUA"];
  const campo = Array.from({ length: 151 }, (_, i) => j(i < 20 ? "FM" : "", feds[i % 3], i < 114 ? 1800 : 0));
  const e = N.evaluar(campo, { rondas: 9, estandar: true });
  ok("151, 75 %, 20 titulados de 3 federaciones: sí", e.catC.estado === "si", e.catC.faltan);
  ok("150 participantes: no (pide más de 150)", N.evaluar(campo.slice(0, 150), { rondas: 9, estandar: true }).catC.faltan.some((x) => /150 participantes/.test(x)));
  const c19 = campo.map((x, i) => (i === 0 ? Object.assign({}, x, { titulo: "CM" }) : x));
  ok("19 titulados (un CM no cuenta): no", N.evaluar(c19, { rondas: 9, estandar: true }).catC.faltan.some((x) => /19 titulados/.test(x)));
  const c74 = campo.map((x, i) => (i === 113 ? Object.assign({}, x, { elo: 0 }) : x));
  ok("74 % con Elo: no", N.evaluar(c74, { rondas: 9, estandar: true }).catC.faltan.some((x) => /74 %/.test(x)));
  const dos = campo.map((x, i) => (i < 20 ? Object.assign({}, x, { fed: i % 2 ? "CRC" : "PAN" }) : x));
  ok("titulados de 2 federaciones: no", N.evaluar(dos, { rondas: 9, estandar: true }).catC.faltan.some((x) => /titulados son de 2/.test(x)));
  ok("8 rondas: no", N.evaluar(campo, { rondas: 8, estandar: true }).catC.estado === "no");
}

console.log(fallos ? "\n✗ " + fallos + " fallo(s)" : "\n✓ Todo bien");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
