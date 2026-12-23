// Lo corre herramientas/verificar-encargado-pareo.js con `node --experimental-strip-types`: prueba las cuentas del
// encargado de pareo (supabase/functions/centroamericano-encargado-pareo/analisis.ts).
import { analizar, buscarNombre, claveNombre, leerRonda, resultadoDe } from "../../supabase/functions/centroamericano-encargado-pareo/analisis.ts";

import { sinRival } from "../../supabase/functions/_compartido/inscritos-fed.ts";

let fallos = 0;
const igual = (nombre, hallado, esperado) => {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a === b) console.log("  ✓ " + nombre); else { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos++; }
};
const p = (mesa, blancas, negras, resultado = "") => ({ mesa, blancas, negras, resultado });
const base = { total: 9, registro: [], ausentes: [], descansos: [], decisiones: [] };
const dec = (ronda, jugador, decision, hecho_en = null) => ({ ronda, clave: claveNombre(jugador), jugador, decision, nota: "", por: "Eva", decidido_en: "2026-12-26T15:00:00Z", hecho_en, hecho_por: null });

// La tabla de chess-results: la forma, copiada de una ronda real; los nombres, inventados. Con y sin el enlace del jugador
// (chess-results lo quita a los días de terminado el torneo).
const tabla = (nombre) => `<table class="CRs1"><tr><th>M.</th><th>No.</th><th></th><th>White</th><th>Pts.</th><th>Resultado</th><th>Pts.</th><th></th><th>Black</th><th>No.</th></tr>
<tr class="CRng2"><td>1</td><td>1</td><td>GM</td>${nombre(1, "Uno, Ana")}<td>2</td> <td>+ - -</td><td>2</td> <td></td>${nombre(4, "Cuatro, Luis")}<td>4</td></tr>
<tr class="CRng1"><td>2</td><td>2</td><td></td>${nombre(2, "Dos, Eva")}<td>2</td> <td>&frac12; - &frac12;</td><td>2</td> <td></td>${nombre(5, "Cinco, Leo")}<td>5</td></tr>
<tr class="CRng2"><td>3</td><td>3</td><td></td>${nombre(3, "Tres, Sol")}<td>0</td> <td>1</td><td & colsp & class="CRc"></td> <td></td><td>bye</td><td>&nbsp;</td></tr>
<tr class="CRng1"><td>4</td><td>6</td><td></td>${nombre(6, "Seis, Paz")}<td>0</td> <td>0</td><td & colsp & class="CRc"></td> <td></td><td>sin emparejar</td><td>&nbsp;</td></tr></table>`;
const ESPERADA = { ronda: 3, partidas: [p(1, "Uno, Ana", "Cuatro, Luis", "+ - -"), p(2, "Dos, Eva", "Cinco, Leo", "½ - ½")], libres: [{ nombre: "Tres, Sol", tipo: "bye" }, { nombre: "Seis, Paz", tipo: "sin" }] };
igual("lee la ronda de chess-results con los enlaces de los jugadores", leerRonda(tabla((n, t) => `<td><a class="CRdb" href="tnr1.aspx?lan=2&art=9&snr=${n}">${t}</a></td>`), 3, sinRival), ESPERADA);
igual("y sin ellos", leerRonda(tabla((n, t) => `<td class="CR">${t}</td>`), 3, sinRival), ESPERADA);
igual("sin tabla, esa ronda no tiene emparejamiento", leerRonda("<h2>Emparejamientos/Resultados</h2>", 9, sinRival), null);
let tiro = false; try { leerRonda('<table class="CRs1"><tr><td>Otra cosa</td></tr></table>', 1); } catch { tiro = true; }
igual("una tabla que no se entiende es un error, no «no hay ronda»", tiro, true);
igual("todos los resultados posibles", ["1 - 0", "0 - 1", "½ - ½", "+ - -", "- - +", "- - -", ""].map(resultadoDe), ["1-0", "0-1", "1/2", "1f-0f", "0f-1f", "0f-0f", ""]);

console.log("Los nombres:");
const T = ["Pérez Mora, Ana", "Perez Solano, Ana", "Vega Ruiz, Luis Diego"];
igual("mismo nombre en otro orden y sin tildes", buscarNombre(["Ana Perez Mora"], T), "Pérez Mora, Ana");
igual("un nombre que contiene al otro, si es el único", buscarNombre(["Luis Vega"], T), "Vega Ruiz, Luis Diego");
igual("si puede ser dos personas, no se adivina", buscarNombre(["Ana Pérez"], T), null);

console.log("Los resultados:");
const r1 = { ronda: 1, partidas: [p(1, "Ana", "Beto", "1 - 0"), p(2, "Caro", "Dani", "+ - -"), p(3, "Eli", "Fito", "0 - 1")], libres: [] };
const reg = (ronda, mesa, resultado, ocurrio = "2026-12-26T16:00:00Z") => ({ ronda, mesa, resultado, arbitro: "Árbitro", ocurrio });
let a = analizar({ ...base, rondas: [{ ...r1, partidas: [...r1.partidas, p(4, "Gus", "Hugo"), p(5, "Iris", "Juan")] }],
  registro: [reg(1, 1, "0-1"), reg(1, 3, "1-0", "2026-12-26T16:00:00Z"), reg(1, 3, "0-1", "2026-12-26T16:05:00Z"), reg(1, 5, "1-0")] });
igual("el estado de cada mesa (vale lo último que anotó el árbitro)", a.resultados[0].mesas.map((m) => m.estado), ["no-coincide", "incomparecencia", "bien", "falta", "sin-publicar"]);
igual("con eso no se puede emparejar", [a.listo, a.faltan.length, a.noCoinciden.length], [false, 2, 1]);

console.log("Los ausentes:");
a = analizar({ ...base, rondas: [{ ronda: 1, partidas: [p(1, "Ana", "Beto", "1 - 0"), p(2, "Caro", "Dani", "+ - -"), p(3, "Eli", "Fito", "- - -"), p(4, "Gus", "Hugo"), p(5, "Iris", "Juan", "1 - 0")], libres: [] }],
  ausentes: [{ ronda: 1, jugador: "Hugo" }, { ronda: 1, jugador: "Juan" }] });
igual("quien perdió por incomparecencia, los dos si faltaron ambos, y el que no ha llegado (sin resultado)", a.porDecidir.map((x) => [x.jugador, x.seguro]), [["Dani", true], ["Eli", true], ["Fito", true], ["Hugo", false]]);
igual("sin decidirlos no está listo", a.pasos[2].ok, false);
a = analizar({ ...base, rondas: [r1], decisiones: [dec(2, "Dani", "sacar")] });
igual("sacarlo lo pone en la lista de la que sigue, por hacer", a.noEmparejar.map((x) => [x.jugador, x.tipo, x.hecho]), [["Dani", "sacar", false]]);
igual("y falta hacerlo en Swiss-Manager", [a.pasos[2].ok, a.pasos[3].ok, a.listo], [true, false, false]);
igual("hecho: ya se puede emparejar", analizar({ ...base, rondas: [r1], decisiones: [dec(2, "Dani", "sacar", "x")] }).listo, true);
igual("«sigue jugando» no lo saca", analizar({ ...base, rondas: [r1], decisiones: [dec(2, "Dani", "sigue")] }).noEmparejar, []);
const r2 = { ronda: 2, partidas: [p(1, "Ana", "Caro", "1 - 0"), p(2, "Fito", "Beto", "1 - 0")], libres: [{ nombre: "Eli", tipo: "bye" }, { nombre: "Dani", tipo: "sin" }] };
igual("«sacar» vale una ronda y «retirar», todas las que siguen", [["sacar", 0], ["retirar", 1]].map(([d, n]) => analizar({ ...base, rondas: [r1, r2], decisiones: [dec(2, "Dani", d)] }).noEmparejar.length === n), [true, true]);
igual("«sigue» en una ronda posterior deshace el retiro", analizar({ ...base, rondas: [r1, r2], decisiones: [dec(2, "Dani", "retirar"), dec(3, "Dani", "sigue")] }).noEmparejar, []);
igual("en la última ronda no hay siguiente", (({ siguiente, porDecidir, noEmparejar, pasos }) => [siguiente, porDecidir, noEmparejar, pasos])(analizar({ ...base, total: 1, rondas: [r1] })), [null, [], [], []]);

igual("«ya había faltado» cuenta las rondas de antes, no la misma", analizar({ ...base, rondas: [r1, { ronda: 2, partidas: [p(1, "Dani", "Ana", "- - +"), p(2, "Beto", "Eli", "+ - -")], libres: [] }] }).porDecidir.map((x) => [x.jugador, x.ausencias]), [["Dani", [1]], ["Eli", []]]);

console.log("Los descansos:");
const desc = (ronda, nombre, cargado_en = null) => ({ id: "d" + ronda, ronda, codigo: "MET-0007", nombre, nombres: [nombre], cargado_en });
a = analizar({ ...base, rondas: [r1], descansos: [desc(2, "Beto"), desc(4, "Ana")] });
igual("el de la ronda que sigue no se empareja; el de otra, todavía sí", a.noEmparejar.map((x) => [x.jugador, x.tipo, x.descanso]), [["Beto", "descanso", "d2"]]);
igual("un ausente que ya pidió descanso no queda por decidir", analizar({ ...base, rondas: [r1], descansos: [desc(2, "Dani")] }).pasos[2].ok, true);
igual("antes de la ronda 1 ya salen los descansos de la 1", analizar({ ...base, rondas: [], descansos: [desc(1, "Ana")] }).noEmparejar.map((x) => x.jugador), ["Ana"]);

console.log("El emparejamiento que salió:");
const rev = (o) => analizar({ ...base, ...o }).revision.map((x) => x.nivel + ": " + x.texto);
igual("un descanso y uno sacado que salieron emparejados", rev({ rondas: [r1, { ...r2, libres: [] }], descansos: [desc(2, "Beto")], decisiones: [dec(2, "Caro", "sacar")] }),
  ["mal: Caro salió emparejado, y no debía jugar esta ronda. Sacado de la ronda 2.", "mal: Beto salió emparejado, y no debía jugar esta ronda. Pidió descanso (MET-0007)."]);
igual("dos que ya jugaron; si fue por incomparecencia, no cuenta", rev({ rondas: [r1, { ronda: 2, partidas: [p(1, "Beto", "Ana"), p(2, "Dani", "Caro")], libres: [] }] }), ["mal: Beto y Ana ya jugaron entre sí en la ronda 1."]);
igual("el bye a quien ya ganó sin jugar", rev({ rondas: [r1, { ronda: 2, partidas: [p(1, "Ana", "Fito")], libres: [{ nombre: "Caro", tipo: "bye" }] }] }), ["mal: Caro recibió el bye, y ya había ganado sin jugar en la ronda 1."]);
igual("alguien sin emparejar que nadie explicó", rev({ rondas: [r1, r2] }), ["aviso: Dani quedó sin emparejar, y aquí no hay un descanso ni una decisión que lo explique."]);
igual("tres seguidas con el mismo color", rev({ rondas: [1, 2, 3].map((n) => ({ ronda: n, partidas: [p(1, "Ana", "Rival " + n, "1 - 0")], libres: [] })) }), ["aviso: Ana lleva tres partidas seguidas con blancas."]);

if (fallos) { console.log("\n✗ " + fallos + " fallo(s)"); process.exit(1); }
console.log("\n✓ analisis.ts: todo en orden");

/*! rev bfb5bbb0d2d82f9f */
