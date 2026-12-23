// Lo corre herramientas/verificar-encargado-pareo.js con `node --experimental-strip-types`: prueba las cuentas del
// encargado de pareo (supabase/functions/centroamericano-encargado-pareo/analisis.ts).
import { analizar, anotarTiempo, avisosDe, buscarNombre, leerBorrador, revisarBorrador, claveNombre, leerRonda, resultadoDe } from "../../supabase/functions/centroamericano-encargado-pareo/analisis.ts";

import { arbitroDe, FALTAS, mensajes, porArbitro, tabletDe } from "../../supabase/functions/centroamericano-encargado-pareo/bitacora.ts";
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

console.log("Quien vuelve, y las mesas fijas:");
const des = (o) => ({ id: "d1", ronda: 2, codigo: "MET-0001", nombre: "Beto", nombres: ["Beto"], cargado_en: null, confirmado_en: null, ...o });
const R1 = { ronda: 1, partidas: [p(1, "Ana", "Beto", "1 - 0"), p(2, "Caro", "Dani", "0 - 1"), p(3, "Eli", "Fito", "1 - 0")], libres: [] };
const R2 = { ronda: 2, partidas: [p(1, "Ana", "Dani", "1 - 0"), p(2, "Eli", "Caro", "1 - 0")], libres: [{ nombre: "Beto", tipo: "sin" }, { nombre: "Fito", tipo: "sin" }] };
const con2 = { ...base, rondas: [R1, R2], descansos: [des({ cargado_en: "x" })], decisiones: [dec(2, "Fito", "sacar", "x")] };
let v = analizar(con2);
igual("quien descansó o se sacó de UNA ronda vuelve en la que sigue", v.regresos.map((x) => [x.jugador, x.hecho]), [["Beto", false], ["Fito", false]]);
igual("y es un paso que falta antes de emparejar", [v.listo, v.pasos.at(-1).texto], [false, "Jugadores por volver a incluir en Swiss-Manager: 2"]);
v = analizar({ ...con2, decisiones: [...con2.decisiones, dec(3, "Fito", "sigue", "x"), dec(3, "Beto", "sigue", "x")] });
igual("marcados los dos, ya se puede emparejar", [v.regresos.every((x) => x.hecho), v.listo], [true, true]);
igual("un retirado no vuelve, y quien descansa otra vez tampoco", analizar({ ...con2, descansos: [des(), des({ id: "d2", ronda: 3 })], decisiones: [dec(2, "Fito", "retirar", "x")] }).regresos, []);
igual("a quien salió emparejado aunque estaba fuera no hay que volver a incluirlo", analizar({ ...con2, decisiones: [...con2.decisiones, dec(2, "Ana", "sacar", "x")] }).regresos.some((x) => x.jugador === "Ana"), false);
igual("la mesa fija: avisa solo de quien salió en otra", analizar({ ...con2, fijas: [{ clave: "ana", jugador: "Ana", mesa: 1 }, { clave: "eli", jugador: "Eli", mesa: 1 }] }).revision.filter((x) => /fija/.test(x.texto)).map((x) => x.texto), ["Eli tiene fija la mesa 1 y salió en la 2."]);

console.log("El pareo antes de publicarlo:");
const pegada = "Mesa\tNo.\tBlancas\tElo\tResultado\tNegras\tNo.\n1\t4\tDani\t1500\t\tEli\t5\n2\t2\tBeto\t\t\tAna\t1\n3\t3\tCaro\t\t\tbye\t\n";
const b3 = leerBorrador(pegada, 3, sinRival);
igual("la tabla pegada", b3, { ronda: 3, partidas: [p(1, "Dani", "Eli"), p(2, "Beto", "Ana")], libres: [{ nombre: "Caro", tipo: "bye" }] });
igual("con «;» y «Nombre» dos veces", leerBorrador('"M.";"Nombre";"Pts";"Nombre"\r\n1;Dani;1;Eli\r\n', 3, sinRival).partidas, [p(1, "Dani", "Eli")]);
const revisado = revisarBorrador({ ...con2, fijas: [{ clave: "eli", jugador: "Eli", mesa: 2 }] }, b3).revision.map((x) => x.nivel + ": " + x.texto);
igual("dice el rival repetido, la mesa fija y quien falta porque vuelve", revisado.sort(), ["mal: Beto y Ana ya jugaron entre sí en la ronda 1.", "mal: Eli tiene fija la mesa 2 y salió en la 1.", "mal: Fito vuelve en esta ronda y no está en el pareo."].sort());
igual("a un retirado emparejado lo dice", revisarBorrador({ ...con2, decisiones: [dec(2, "Dani", "retirar", "x"), dec(3, "Fito", "sacar")] }, b3).revision.some((x) => x.nivel === "mal" && /^Dani salió emparejado/.test(x.texto)), true);
const falla = (f) => { try { f(); return ""; } catch (e) { return e.message; } };
igual("la lista de otro torneo es un error", /de otro/.test(falla(() => revisarBorrador(con2, { ronda: 3, partidas: [p(1, "Zoe", "Yan")], libres: [] }))), true);
igual("sin la fila de títulos es un error que dice qué hacer", /fila de títulos/.test(falla(() => leerBorrador("1\tDani\tEli", 3, sinRival))), true);
igual("con títulos y sin partidas, también", /ninguna partida/.test(falla(() => leerBorrador("Mesa\tBlancas\tNegras\n", 3, sinRival))), true);
// El TRF de la FIDE, con sus columnas: número 5-8, nombre 15-47, y cada ronda de a 10 desde la 92 (rival, color, resultado).
const trf = (n, nombre, rondas) => ("001 " + String(n).padStart(4) + " m    " + nombre.padEnd(33) + " ").padEnd(89) + rondas.map(([r, c, x]) => "  " + String(r).padStart(4, r ? " " : "0") + " " + c + " " + x).join("");
const TRF = ["012 Torneo", trf(1, "Ana", [[2, "w", "1"], [4, "b", " "]]), trf(2, "Beto", [[1, "b", "0"], [0, "-", "Z"]]), trf(3, "Caro", [[4, "w", "0"], [0, "-", "U"]]), trf(4, "Dani", [[3, "b", "1"], [1, "w", " "]])].join("\r\n");
igual("la línea del TRF cae en sus columnas", [TRF.split("\r\n")[1].slice(91, 99), TRF.split("\r\n")[1].slice(101, 109)], ["   2 w 1", "   4 b  "]);
igual("el archivo TRF, sin número de mesa", leerBorrador(TRF, 2, sinRival), { ronda: 2, partidas: [p(0, "Dani", "Ana")], libres: [{ nombre: "Beto", tipo: "sin" }, { nombre: "Caro", tipo: "bye" }] });
igual("un TRF sin esa ronda es un error", /no trae el emparejamiento de la ronda 3/.test(falla(() => leerBorrador(TRF, 3, sinRival))), true);

console.log("Los tiempos:");
const T0 = "2026-12-26T17:00:00.000Z", mas = (min) => new Date(Date.parse(T0) + min * 60000).toISOString();
let ts = [anotarTiempo([], 1, false, T0)];
igual("la primera vez que se ve no es exacta", [ts[0].publicada_exacta, ts[0].completa_en], [false, null]);
igual("sin cambios y recién vista, no se guarda nada", anotarTiempo(ts, 1, false, new Date(Date.parse(T0) + 20000).toISOString()), null);
ts = [anotarTiempo(ts, 1, false, mas(1))]; ts = [anotarTiempo(ts, 1, true, mas(2))];
igual("mirándola, el último resultado es exacto", [ts[0].completa_en, ts[0].completa_exacta, ts[0].publicada_en], [mas(2), true, T0]);
igual("y la ronda que sigue también", anotarTiempo(ts, 2, false, mas(4)).publicada_exacta, true);
igual("si nadie miró un rato, es «a más tardar»", anotarTiempo(ts, 2, false, mas(40)).publicada_exacta, false);
igual("si se borra un resultado, deja de estar completa", anotarTiempo(ts, 1, false, mas(3)).completa_en, null);

console.log("Los avisos al celular:");
const cl = (a, c) => avisosDe(a, "Torneo A", c || null).map((x) => x.clave);
const completo = { ...base, rondas: [R1] };
igual("listo para emparejar", avisosDe(analizar(completo), "Torneo A", null), [{ clave: "listo|2", titulo: "Ya puedes emparejar", cuerpo: "Torneo A: la ronda 2 está lista para el pareo." }]);
igual("con todos los resultados y algo pendiente, dice qué", avisosDe(analizar({ ...completo, descansos: [des()] }), "Torneo A", null).map((x) => [x.clave, /por sacar en Swiss-Manager: 1/.test(x.cuerpo)]), [["pendiente|2", true]]);
const unaMenos = { ...completo, rondas: [{ ...R1, partidas: [...R1.partidas.slice(0, 2), p(3, "Eli", "Fito")] }] };
igual("falta una sola mesa: dice cuál", avisosDe(analizar(unaMenos), "Torneo A", null).map((x) => x.cuerpo), ["Torneo A, ronda 1: falta la mesa 3 (Eli y Fito)."]);
igual("faltan dos: todavía no avisa", cl(analizar({ ...completo, rondas: [{ ...R1, partidas: [R1.partidas[0], p(2, "Caro", "Dani"), p(3, "Eli", "Fito")] }] })), []);
igual("un descanso confirmado después del último resultado es de última hora", cl(analizar({ ...completo, descansos: [des({ confirmado_en: "2026-12-26T18:00:00.123+00:00" })] }), T0), ["pendiente|2", "descanso|d1"]);
igual("uno de antes no", cl(analizar({ ...completo, descansos: [des({ confirmado_en: "2026-12-26T10:00:00+00:00" })] }), T0), ["pendiente|2"]);
igual("después de la última ronda no dice que hay que emparejar", cl(analizar({ ...completo, total: 1 })), []);

console.log("La bitácora de los árbitros:");
const AH = Date.parse("2026-12-26T18:00:00Z"), tb = (id, arbitro, a, b, m = {}) => ({ id, arbitro, mesa_desde: a, mesa_hasta: b, vence: "2027-01-05T00:00:00Z", revocada: false, ...m });
const TB = [tb("t1", "Ana Árbitra", 1, 10), tb("t2", "Beto Juez", 11, 20), tb("t3", "Caro", 21, 30, { revocada: true })];
const en = (m = {}) => ({ id: "e1", ronda: 2, mesa: 3, arbitro: "Ana Árbitra", asignacion_id: "t1", faltas: ["planilla"], nota: "", por: "Eva", creada: "", avisada_en: null, aviso_id: null, resuelta_en: null, resuelta_por: null, ...m });
igual("sin resultado anotado, la mesa es de quien la tiene hoy", arbitroDe([], TB, 2, 12, AH), "Beto Juez");
igual("manda quien anotó el resultado ESA ronda, aunque hoy la tenga otro", arbitroDe([{ ronda: 2, mesa: 12, arbitro: "Ana Árbitra", ocurrio: "1" }], TB, 2, 12, AH), "Ana Árbitra");
igual("un enlace apagado o vencido no cuenta", [arbitroDe([], TB, 2, 25, AH), arbitroDe([], [tb("t9", "Z", 1, 5, { vence: "2026-12-01T00:00:00Z" })], 2, 3, AH)], [null, null]);
igual("si la tienen dos árbitros no se adivina", arbitroDe([], [...TB, tb("t4", "Dani", 1, 5)], 2, 3, AH), null);
igual("el aviso va a su tablet; si esa ya no sirve, a la otra con su nombre", [tabletDe(TB, "Ana Árbitra", "t1", AH)?.id, tabletDe([tb("t0", "ana arbitra", 1, 5), tb("t1", "Ana Árbitra", 1, 5, { revocada: true })], "Ana Árbitra", "t1", AH)?.id, tabletDe(TB, "Caro", "t3", AH)], ["t1", "t0", null]);
igual("el texto dice ronda, mesa, qué falta y la nota", mensajes([en({ id: "e2", mesa: 5, faltas: ["firma-blancas", "otro"], nota: "Se borró la hora" }), en()]).map((m) => m.texto), ["De pareo: ronda 2, mesa 3: falta la planilla; ronda 2, mesa 5: falta la firma de las blancas, Se borró la hora. Tráelo o corrígelo en la mesa de pareo."]);
igual("una nota privada o algo entregado nunca se manda", mensajes([en({ faltas: [], nota: "Llegó tarde" }), en({ resuelta_en: "x" })]), []);
const muchas = mensajes(Array.from({ length: 30 }, (_, i) => en({ id: "e" + i, mesa: i + 1, nota: "x".repeat(i % 5 ? 0 : 300), faltas: ["planilla", "firma-negras"] })));
igual("muchas mesas se parten en avisos de 500 letras sin perder ninguna", [muchas.length > 1, muchas.every((m) => m.texto.length <= 500), muchas.flatMap((m) => m.ids).length], [true, true, 30]);
igual("lo más largo que se puede anotar cabe en un aviso", mensajes([en({ ronda: 99, mesa: 9999, faltas: Object.keys(FALTAS), nota: "x".repeat(300) })])[0].texto.endsWith("mesa de pareo."), true);
const PA = porArbitro([en(), en({ id: "e2", faltas: [], nota: "Llegó tarde" }), en({ id: "e3", arbitro: "Zoe", asignacion_id: null })], TB, [{ arbitro: "ana arbitra" }], AH);
igual("salen todos los árbitros, cada uno una vez, con lo que debe", PA.map((a) => [a.nombre, a.pendientes, a.tablet, a.entradas.length]), [["Ana Árbitra", 1, true, 2], ["Beto Juez", 0, true, 0], ["Zoe", 1, false, 1]]);
igual("el mensaje para copiar no lleva la nota privada", PA[0].texto.includes("tarde"), false);

if (fallos) { console.log("\n✗ " + fallos + " fallo(s)"); process.exit(1); }
console.log("\n✓ analisis.ts: todo en orden");

/*! rev bfb5bbb0d2d82f9f */
