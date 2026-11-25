/* Comprueba js/planilla-reconstruir.js: de lo escrito en las planillas de una
 * mesa a la partida, salvando todo lo que se pueda y dejando como ilegible lo que
 * ya no tiene salida. Sin navegador ni red: las planillas son de verdad (ver
 * lib/planillas-reales.js) y las fotos, palabras armadas como las de Google
 * Vision (lib/planilla-sintetica.js).
 *
 *   - las dos planillas de la mesa 11 dan la partida entera, toda leída tal cual;
 *   - la de negras sola (con su error en la 16) da una partida entera y legal, con
 *     lo corregido marcado;
 *   - la mesa 7 (inglés con «P» de peón + español, que no coinciden en varias
 *     jugadas) sale entera, corrigiendo con las dos a la vez;
 *   - a una planilla le falta un renglón: con la otra al lado, la partida es la misma;
 *   - lo que anotan los niños: las capturas con la pieza capturada («AxA», «fxP») y las piezas en minúscula;
 *     y si una planilla deja de coincidir, la partida no sale más larga que lo escrito;
 *   - un borrón en medio se cruza sin perder jugadas (y lo que se puso ahí queda dudoso);
 *     una planilla manchada de ahí en adelante no se rellena con jugadas inventadas;
 *   - el pie impreso de la hoja no es de la partida, y con dos planillas se leen las dos hasta el final;
 *   - una foto en perspectiva (renglones que crecen, columnas inclinadas) y una hoja con un renglón repetido;
 *     la forma larga de los niños («Ce7xAd5»);
 *   - desde que todo es basura, se corta: «ilegible desde» la jugada justa, con lo que
 *     dice la planilla de ahí en adelante, y el PGN termina en «*» con el aviso;
 *   - la foto: las celdas de cada planilla salen por los números impresos, con la foto
 *     girada hasta 12°, números que no se leyeron, jugadas en dos palabras y el
 *     encabezado con números que estorban; sin números, se lee por filas.
 *
 * Uso: node herramientas/verificar-planilla-reconstruir.js   (tarda cerca de un minuto)
 */
"use strict";
const { Chess } = require("chess.js");
const R = require("../js/planilla-reconstruir.js");
const PR = require("./lib/planillas-reales.js");
const { palabrasDePlanillas } = require("./lib/planilla-sintetica.js");

let fallos = 0, pruebas = 0;
function ok(nombre, cond, detalle) {
    pruebas++;
    if (cond) { console.log("  ✓ " + nombre); return; }
    fallos++;
    console.log("  ✗ " + nombre + (detalle ? "\n      " + detalle : ""));
}
const fenFinal = (r) => { const g = new Chess(); r.jugadas.forEach((j) => g.move(j.san)); return g.fen(); };
const cuenta = (r, e) => r.jugadas.filter((j) => j.estado === e).length;
const FIN_MESA11 = "8/p1kn4/1pp1pb1p/3p2pP/3P2P1/1N2PN2/PPP1K3/8 w - - 2 27";

console.log("\n=== Lo escrito, sin lo que no distingue una jugada ===");
ok("número de jugada, «x», jaque y espacios fuera; enroque con ceros; la «P» de peón", JSON.stringify(["14. Cxe3+", "0-0-0", "o-o", "Pe4", "Pxf5", "e8=D#"].map(R.normalizar)) === JSON.stringify(["Ce3", "OOO", "OO", "e4", "f5", "e8D"]));
ok("una confusión de la letra cuesta menos que un cambio cualquiera («5»/«s», «0»/«O»)", R.distancia("Cf5", "Cfs") < 1 && R.distancia("Cf5", "Cf6") === 1);
ok("una jugada se puede haber escrito en inglés o en español, y sin desambiguar", ["Nbd2", "Cbd2", "Nd2", "Cd2"].every((f) => R.formasDe("Nbd2").includes(R.normalizar(f))));
{
    const cortas = new Set();
    R.formasDe("Nbd2", null, cortas);
    ok("…y las formas sin desambiguar («Nd2», «Cd2») quedan aparte: son las que cuestan un poco", JSON.stringify([...cortas].sort()) === JSON.stringify(["Cd2", "Nd2"]), JSON.stringify([...cortas]));
}
// El pie impreso, sin foto: tres renglones en blanco y después cosas que no son jugadas.
{
    const conPie = PR.mesa11.blancas.concat(["", "", "", "", "", "", "50x2/", "", "8815-6898", "jcoprint"]);
    const r = R.reconstruir(Chess, [conPie]);
    ok("una planilla con el pie impreso después de renglones en blanco da la partida entera, sin «ilegible»", r.ilegibleDesde === null && r.jugadas.length === 52, JSON.stringify([r.ilegibleDesde, r.jugadas.length]));
    // …pero lo que sí parece una jugada después del hueco no se tira: la partida sigue ahí
    const conHueco = PR.mesa11.blancas.slice(0, 40).concat(["", "", "", ""], PR.mesa11.blancas.slice(40));
    const r2 = R.reconstruir(Chess, [conHueco]);
    ok("…y lo que viene después de dos renglones en blanco y SÍ son jugadas no se tira como pie: sigue ahí, para completarlo", r2.jugadas.length + (r2.resto[0] || []).length === 52 && (r2.resto[0] || []).includes("Rc7"), JSON.stringify([r2.ilegibleDesde, r2.jugadas.length, r2.resto]));
}

console.log("\n=== Partidas de verdad ===");
const dos11 = R.reconstruir(Chess, [PR.mesa11.blancas, PR.mesa11.negras]);
ok("mesa 11, las dos planillas: la partida entera (52 medias jugadas) y la posición final de la partida", dos11.ilegibleDesde === null && dos11.jugadas.length === 52 && fenFinal(dos11) === FIN_MESA11, JSON.stringify([dos11.ilegibleDesde, dos11.jugadas.length, fenFinal(dos11)]));
ok("mesa 11: la jugada 16 (donde no coinciden) sale como en la planilla de blancas, Thf1 Thf8", dos11.jugadas[30].san === "Rhf1" && dos11.jugadas[31].san === "Rhf8");
ok("mesa 11: y queda como corregida, porque una de las planillas decía otra cosa", dos11.jugadas[30].estado === "corregida" && dos11.jugadas[29].estado === "leida");
ok("mesa 11: cada jugada dice qué estaba escrito en cada planilla", JSON.stringify(dos11.jugadas[0].escrito) === JSON.stringify(["e4", "e4"]));

const negras11 = R.reconstruir(Chess, [PR.mesa11.negras]);
ok("mesa 11, solo la planilla de negras (con su error): una partida entera y legal", negras11.ilegibleDesde === null && negras11.jugadas.length === 52);
ok("…y lo que no está tal cual en la planilla queda marcado (corregido o dudoso)", cuenta(negras11, "corregida") + cuenta(negras11, "dudosa") >= 2);

const m7 = R.reconstruir(Chess, [PR.mesa7.blancas, PR.mesa7.negras]);
ok("mesa 7, inglés con «P» de peón y español: la partida entera (92 medias jugadas)", m7.ilegibleDesde === null && m7.jugadas.length === 92, JSON.stringify([m7.ilegibleDesde, m7.jugadas.length]));
ok("mesa 7: donde no coinciden (15: «Pf5» y «f4») gana la jugada legal que siguen las dos", m7.jugadas[28].san === "f4" && m7.jugadas[29].san === "exf4");
ok("mesa 7: termina como la partida (torre negra en g3, peón en h4)", /6r1/.test(fenFinal(m7).split(" ")[0].split("/")[5]) || fenFinal(m7).split(" ")[0].split("/")[4].endsWith("p"), fenFinal(m7));
ok("mesa 7: «Nd7» escrito en las dos cuando podían ir los dos caballos queda dudoso, con la otra posibilidad", m7.jugadas.some((j) => j.estado === "dudosa" && j.alternativa));

const corrida = PR.mesa11.negras.slice(0, 18).concat(PR.mesa11.negras.slice(20));
const conCorrida = R.reconstruir(Chess, [PR.mesa11.blancas, corrida]);
ok("a la planilla de negras le falta el renglón 10: con la de blancas al lado, la partida es la misma", conCorrida.ilegibleDesde === null && fenFinal(conCorrida) === FIN_MESA11);

const borron = PR.mesa11.blancas.slice();
borron[20] = "~"; borron[21] = "%%";
const conBorron = R.reconstruir(Chess, [borron]);
ok("un borrón en la jugada 11 no corta la partida ni hace perder jugadas: siguen las 52", conBorron.ilegibleDesde === null && conBorron.jugadas.length === 52, JSON.stringify([conBorron.ilegibleDesde, conBorron.jugadas.length]));
ok("…y lo que se puso en el borrón queda dudoso (nada en la planilla lo respalda)", conBorron.jugadas[20].estado === "dudosa" && conBorron.jugadas[21].estado === "dudosa");
const manchada = R.reconstruir(Chess, [PR.mesa11.blancas.slice(0, 24).concat(Array(20).fill("~"))]);
ok("una planilla manchada desde la media jugada 25 no se rellena con jugadas inventadas: ilegible desde ahí", manchada.ilegibleDesde === 24 && manchada.jugadas.length === 24, JSON.stringify([manchada.ilegibleDesde, manchada.jugadas.length]));

console.log("\n=== Cómo anotan los niños (las planillas reales del Centroamericano) ===");
// La partida de la mesa 11 jugada con chess.js, para reescribir su planilla como la anotaría otro niño.
const jugada11 = (() => { const g = new Chess(); return dos11.jugadas.map((j) => g.move(j.san)); })();
const ES_ = { n: "C", b: "A", r: "T", q: "D", k: "R", p: "P" };
const piezaPorPieza = jugada11.map((m, i) => (m.captured ? (m.piece === "p" ? m.from[0] : ES_[m.piece]) + "x" + ES_[m.captured] + (/[+#]$/.test(m.san) ? "+" : "") : PR.mesa11.blancas[i]));
// como en la mesa 8 del Sub-12 (ronda 4): una planilla anota «AxA», la otra la casilla
const ppp = R.reconstruir(Chess, [piezaPorPieza, PR.mesa11.blancas]);
ok("las capturas anotadas con la pieza capturada («AxA», «DxC», «fxP») se entienden: con la otra planilla al lado, la misma partida y sin correcciones", fenFinal(ppp) === FIN_MESA11 && cuenta(ppp, "corregida") + cuenta(ppp, "dudosa") <= 1, JSON.stringify([fenFinal(ppp), cuenta(ppp, "corregida"), cuenta(ppp, "dudosa")]));
const pppSola = R.reconstruir(Chess, [piezaPorPieza]);
ok("…y sola (es ambigua: «CxP» puede ser más de una captura) da una partida legal que no se estira ni se corta", pppSola.jugadas.length === 52 && pppSola.ilegibleDesde === null, JSON.stringify([pppSola.jugadas.length, pppSola.ilegibleDesde]));
const minus = PR.mesa11.blancas.map((t) => t.replace(/^[TCADR]/, (x) => x.toLowerCase()));
const min = R.reconstruir(Chess, [minus]);
ok("una planilla con las piezas en minúscula («ad3», «cxe3», «thf1») sale entera y nada como corregido (al final, sin jugadas que desempaten, a lo sumo 3 dudosas)", fenFinal(min) === FIN_MESA11 && cuenta(min, "corregida") === 0 && cuenta(min, "dudosa") <= 3, JSON.stringify([cuenta(min, "corregida"), cuenta(min, "dudosa")]));
// Dos planillas que desde la media jugada 25 dejan de coincidir (una anota algo que no se entiende): la partida
// sale de la que sí se entiende, sin estirarse más allá de lo escrito.
const raras = PR.mesa11.negras.slice(0, 24).concat(PR.mesa11.negras.slice(24).map((t, i) => ["Wq", "Zk", "Yy", "Xj"][i % 4] + t.slice(-1)));
const desf = R.reconstruir(Chess, [PR.mesa11.blancas, raras]);
ok("si una planilla deja de coincidir, la partida nunca sale más larga que lo escrito", desf.jugadas.length <= 52 && fenFinal(desf) === FIN_MESA11, JSON.stringify([desf.jugadas.length, desf.ilegibleDesde]));

console.log("\n=== Lo que ya no tiene salida queda ilegible ===");
const BASURA = ["qz", "Lw", "m3m", "zz", "uu", "k9", "pp", "XX", "Ww", "yy", "j7", "vv", "ññ", "rr", "w1", "oz", "gg", "kk", "ll", "ww", "zq", "hh"];
const ilegible = R.reconstruir(Chess, [PR.mesa11.blancas.slice(0, 30).concat(BASURA)]);
ok("basura desde la media jugada 31: se salvan las 30 primeras y es ilegible desde ahí", ilegible.ilegibleDesde === 30 && ilegible.jugadas.length === 30, JSON.stringify([ilegible.ilegibleDesde, ilegible.jugadas.length]));
ok("…lo que dice la planilla desde ahí se devuelve tal cual, sin inventarle jugadas", JSON.stringify(ilegible.resto) === JSON.stringify([BASURA]));
const ilegibleDos = R.reconstruir(Chess, [PR.mesa11.blancas.slice(0, 30).concat(BASURA), PR.mesa11.negras.slice(0, 30).concat(BASURA.slice().reverse())]);
ok("con las dos planillas ilegibles desde el mismo punto, lo mismo", ilegibleDos.ilegibleDesde === 30);
const todaBasura = R.reconstruir(Chess, [BASURA]);
ok("una planilla que es basura desde el principio no da jugadas que nadie escribió", todaBasura.jugadas.length <= 1 && todaBasura.ilegibleDesde !== null, JSON.stringify(todaBasura.jugadas.map((j) => j.san)));
const pgn = R.aPgn(Chess, ilegible, { White: "A", Black: "B" });
const g = new Chess();
ok("el PGN de lo salvado se puede abrir, termina en «*» y dice desde dónde es ilegible", g.load_pgn(pgn) && g.history().length === 30 && /\{Desde aquí la planilla es ilegible \(jugada 16\)\.\} \*\s*$/.test(pgn), pgn.slice(-120));
const vacia = R.reconstruir(Chess, [["", ""], []]);
ok("sin nada escrito, lo dice y no inventa nada", vacia.jugadas.length === 0 && vacia.ilegibleDesde === 0);

console.log("\n=== Las celdas de la foto ===");
const iguales = (r, hojas) => r.metodo === "numeros" && JSON.stringify(r.hojas) === JSON.stringify(hojas);
const hojas7 = [PR.mesa7.blancas, PR.mesa7.negras];
ok("las dos planillas, cada celda en su media jugada (la 1 no se mezcla con la 21 ni con la 41)", iguales(R.hojasDeLaFoto(palabrasDePlanillas(hojas7)), hojas7));
ok("con la foto girada de −12° a 12°", [-12, -8, -4, 4, 8, 12].every((giro) => iguales(R.hojasDeLaFoto(palabrasDePlanillas(hojas7, { giro })), hojas7)));
ok("con números impresos que el lector no vio y jugadas que llegan en dos palabras", iguales(R.hojasDeLaFoto(palabrasDePlanillas(hojas7, { giro: 5, sinNumeros: [1, 2, 20, 21, 33, 41, 60], partir: true })), hojas7));
ok("una sola planilla en la foto", iguales(R.hojasDeLaFoto(palabrasDePlanillas([PR.mesa11.negras], { giro: -3 })), [PR.mesa11.negras]));
const sinNumeros = palabrasDePlanillas([PR.mesa11.blancas.slice(0, 8)]).filter((w) => !/^\d{1,2}$/.test(w.text));
const porFilas = R.hojasDeLaFoto(sinNumeros);
ok("sin números impresos, se lee por filas (y lo dice)", porFilas.metodo === "filas" && porFilas.hojas.length === 1);

console.log("\n=== De la foto a la partida ===");
const foto = R.hojasDeLaFoto(palabrasDePlanillas([PR.mesa11.blancas, PR.mesa11.negras], { giro: 4, partir: true, sinNumeros: [5, 30] }));
const deFoto = R.reconstruir(Chess, foto.hojas);
ok("la foto girada de la mesa 11 da la partida entera", deFoto.ilegibleDesde === null && fenFinal(deFoto) === FIN_MESA11);

console.log("\n=== Una lectura de verdad de Google Vision (Pareo, 17/11) ===");
// Vision juntó celdas en una palabra: el número impreso con la jugada, las Blancas con las Negras, la jugada con el
// número del bloque de al lado. Metidas enteras, la planilla se corría un renglón y la partida se cortaba en 13 medias.
const LR = require("./lib/lectura-real-pareo.js");
const real = R.hojasDeLaFoto(LR.palabras);
const celdas = real.hojas[0] || [];
ok("«60-06» (el 6 impreso, 0-0 y lo de las Negras) queda en la fila 6: 0-0 en las Blancas", celdas[10] === "0-0" && celdas[11] === "6", celdas.slice(10, 12).join(" | "));
ok("«CeSCxes» se parte en las dos jugadas de la fila 12", celdas[22] === "CeS" && celdas[23] === "Cxes", celdas.slice(22, 24).join(" | "));
ok("«1d4» pierde el 1 impreso; «24» (era c4) no pierde el 2", celdas[0] === "d4" && celdas[2] === "24", celdas.slice(0, 3).join(" | "));
const deReal = R.reconstruir(Chess, real.hojas);
const sanes = deReal.jugadas.map((j) => j.san);
// 6… Cc6 no se puede saber de esta foto: Vision leyó solo «6» y es una sola planilla
const saben = LR.partida.map((s, i) => (i === 11 ? null : s));
ok("las 8 primeras jugadas salen como la partida de verdad (menos 6… Cc6, de la que Vision leyó solo «6»)", saben.every((s, i) => s === null || sanes[i] === s), sanes.slice(0, 16).join(" "));
ok("«C6» con la C mayúscula es un caballo (1… Cf6), no el peón c6: en español la C mayúscula es el caballo", sanes[1] === "Nf6", sanes[1]);
ok("y sigue más allá de la jugada 8 (antes se cortaba en la 7 de las negras)", sanes.length >= 20, String(sanes.length));

console.log("\n=== Otra de verdad: las dos planillas en una foto nítida (Centroamericano, 18/11) ===");
// Con la foto buena, el lector daba 22 de 29: 1.e4 por «+4» (la f a mano leída como +), y por eso 3.c3 donde las dos
// hojas dicen e3; 10.De1 porque Vision le pegó el 2 de «De2» al 0-0 de al lado («20-0»); y 13… e6 Qe3 metidas
// entre Cxc6 y Dxc6 porque tres celdas de las blancas salieron mal («Pet», «C6», «Dec»).
const LR2 = require("./lib/lectura-real-pareo-2.js");
const real2 = R.hojasDeLaFoto(LR2.palabras);
ok("encuentra las dos planillas", real2.hojas.length === 2, String(real2.hojas.length));
ok("«De» | «20-0» vuelve a ser «De2» | «0-0» (el 2 era de las blancas)", real2.hojas[0][18] === "De2" && real2.hojas[0][19] === "0-0", real2.hojas[0].slice(18, 20).join(" | "));
const rec2 = R.reconstruir(Chess, real2.hojas);
const sanes2 = rec2.jugadas.map((j) => j.san);
ok("1.f4 (la planilla dice «+4»: la f a mano con la raya), no 1.e4", sanes2[0] === "f4", sanes2[0]);
ok("3.e3, como dicen las dos planillas (con 1.e4 no se podía y salía c3)", sanes2[4] === "e3", sanes2[4]);
ok("10.De2, no De1", sanes2[18] === "Qe2", sanes2[18]);
const hasta = LR2.partida.findIndex((s, i) => sanes2[i] !== s);
ok("las primeras 27 medias jugadas salen exactas (hasta 14.Cd2, sin jugadas metidas en la 13)", hasta === -1 || hasta >= 27, hasta + ": " + sanes2.slice(20, 30).join(" "));
const bien2 = LR2.partida.filter((s, i) => sanes2[i] === s).length;
ok("y lee la partida casi entera: 52 o más de las 55 medias jugadas (el 18/11, 22; hasta el 22/11, 47)", bien2 >= 52, bien2 + "/" + LR2.partida.length);
// Lo del 22/11 («está cometiendo demasiados errores»): el pie impreso de la hoja entraba como jugadas en el renglón
// 60, la partida completa terminaba «ilegible» y desde la jugada 18 se seguía una sola de las dos hojas.
ok("la partida sale COMPLETA: el pie impreso de la hoja (la imprenta, el teléfono) no es de la partida ni la vuelve «ilegible»", rec2.ilegibleDesde === null && sanes2.length === 55 && sanes2[54] === "Rd2", JSON.stringify([rec2.ilegibleDesde, sanes2.length, sanes2[54], rec2.resto]));
ok("desde la jugada 18 se siguen leyendo LAS DOS hojas (antes, con el pie adentro, la de las blancas se abandonaba ahí)", rec2.jugadas.slice(36, 54).every((j) => j.escrito.length === 2), JSON.stringify(rec2.jugadas.slice(36, 54).map((j) => j.escrito.length)));
ok("«D+» | «3D7» vuelve a ser «D+3» | «D7»: 18.Df3 Dd7 (la f a mano leída como «+», con su 3 pegado a las negras)", real2.hojas[0][34] === "D+3" && real2.hojas[0][35] === "D7" && sanes2[34] === "Qf3" && sanes2[35] === "Qd7", real2.hojas[0].slice(34, 36).join(" | ") + " → " + sanes2.slice(34, 36).join(" "));
ok("14… Tfe8, no Tde8: con «fe8» escrito, la torre es la de f (escribir «Te8» sin desambiguar cuesta un poco)", sanes2[27] === "Rfe8", sanes2[27]);
{
    // Sin foto: la partida hasta 14.Cd2 escrita tal cual y, en la celda siguiente, «fe8» (sin la T).
    const g = new Chess();
    const celdas = LR2.partida.slice(0, 27).map((s) => g.move(s) && R.normalizar(s)).concat(["fe8"]);
    const r = R.reconstruir(Chess, [celdas]);
    ok("…también con una sola hoja: «fe8» es Tfe8, y la otra torre (Tde8) no queda ni como alternativa", r.jugadas[27] && r.jugadas[27].san === "Rfe8" && r.jugadas[27].alternativa !== "Rde8", JSON.stringify(r.jugadas[27]));
}
ok("22… Ted8 y 25… Tab8, que con una sola hoja salían Tae8 y h5", sanes2[43] === "Red8" && sanes2[49] === "Rab8", sanes2[43] + " " + sanes2[49]);

console.log("\n=== La partida larga que sigue en otra planilla ===");
// Una partida de 126 medias jugadas (63 jugadas), todas legales y elegidas por chess.js (lib/partida-larga.js): la
// planilla 1 se llena hasta la jugada 60 y las tres últimas van en la planilla 2, que vuelve a empezar en el renglón 1.
const larga = require("./lib/partida-larga.js").partidaLarga(Chess);
const hoja1 = larga.hoja1, hoja2 = larga.hoja2;
const seguida = R.encadenar([[hoja1, hoja1], [hoja2, hoja2]]);
ok("la planilla 2 se pega después de la 1: su renglón 1 es la jugada 61", seguida.length === 2 && seguida.every((c) => c.length === 126 && c[120] === hoja2[0]), JSON.stringify(seguida.map((c) => c.length)));
const fotoLarga = R.encadenar([R.hojasDeLaFoto(palabrasDePlanillas([hoja1, hoja1], { giro: 3 })).hojas, R.hojasDeLaFoto(palabrasDePlanillas([hoja2, hoja2], { giro: -2 })).hojas]);
ok("desde las dos fotos (cada una con las dos planillas, torcidas) quedan las mismas celdas, en orden", JSON.stringify(fotoLarga) === JSON.stringify(seguida));
const deFotoLarga = R.reconstruir(Chess, fotoLarga);
ok("y sale la partida entera, las 126 medias jugadas, hasta la posición final", deFotoLarga.ilegibleDesde === null && deFotoLarga.jugadas.length === 126 && fenFinal(deFotoLarga) === larga.fen, JSON.stringify([deFotoLarga.ilegibleDesde, deFotoLarga.jugadas.length]));
const sinPegar = R.reconstruir(Chess, [hoja1, hoja2], { haz: 40 });
ok("sin pegarlas (la planilla 2 leída como otra copia desde la jugada 1) NO sale: por eso se encadenan", !(sinPegar.jugadas.length === 126 && fenFinal(sinPegar) === larga.fen), String(sinPegar.jugadas.length));
const conCorta = R.encadenar([[hoja1.slice(0, 116), hoja1], [hoja2, hoja2]]);
ok("si el lector no vio las últimas jugadas de la planilla 1, la 2 no se corre: sigue empezando en la 61", conCorta[0].length === 126 && conCorta[0][116] === "" && conCorta[0][119] === "" && conCorta[0][120] === hoja2[0]);
const temprano = R.encadenar([[hoja1.slice(0, 60)], [hoja1.slice(60)]]);
ok("quien cambió de hoja antes de llenarla (jugada 30) sigue donde lo dejó, sin huecos", temprano.length === 1 && temprano[0].length === 120 && temprano[0][60] === hoja1[60]);
const unaYDos = R.encadenar([[hoja1], [hoja2, hoja2]]);
ok("una sola planilla al principio y dos en la continuación: la segunda copia queda a la misma altura", unaYDos.length === 2 && unaYDos[1].length === 126 && unaYDos[1][0] === "" && unaYDos[1][120] === hoja2[0]);
const tres = R.encadenar([[Array(120).fill("e4")], [Array(120).fill("e5")], [["Cf3", "Cc6"]]]);
ok("con tres planillas, la tercera empieza en la jugada 121", tres[0].length === 242 && tres[0][240] === "Cf3");
ok("una foto de continuación sin nada escrito no cambia nada, y sin fotos no hay copias", JSON.stringify(R.encadenar([[hoja1], [], [["", ""]]])) === JSON.stringify([hoja1]) && R.encadenar([]).length === 0);

console.log("\n=== Una foto en perspectiva, con un renglón repetido (Eliminatoria de Pérez Zeledón, 22/11) ===");
// La foto se tomó de lado: los renglones de abajo son más altos que los de arriba y las columnas de números se
// inclinan sin que los renglones giren. El lector daba 11 medias jugadas de 61.
const LR3 = require("./lib/lectura-real-pareo-3.js");
const real3 = R.hojasDeLaFoto(LR3.palabras);
ok("encuentra las dos planillas, de 32 y 31 renglones", real3.hojas.length === 2 && real3.hojas[0].length === 63 && real3.hojas[1].length === 61, JSON.stringify(real3.hojas.map((h) => h.length)));
ok("la hoja derecha no queda corrida un renglón: el encabezado «BLANCAS / NEGRAS» no es la jugada 1 (los renglones de abajo son más altos: el ajuste lleva curva)", !real3.hojas.some((h) => h.some((c) => /BLANCAS|NEGRAS/.test(c))) && real3.hojas[1][2] === "of3" && real3.hojas[1][3] === "Ach", real3.hojas[1].slice(0, 4).join(" | "));
ok("las Negras de la hoja izquierda caen en SU renglón (5… Cc6, 8… Ac8, 10… Ab7, 12… Tc8): el renglón se mide con la columna de al lado, no se supone la foto girada", real3.hojas[0][9] === "Cc6" && real3.hojas[0][15] === "Ac8" && real3.hojas[0][19] === "Ab7" && real3.hojas[0][23] === "Tc8", [9, 15, 19, 23].map((i) => real3.hojas[0][i]).join(" | "));
ok("un número impreso repetido o mal leído no entra a la celda de al lado («e5», no «e522»)", real3.hojas[0][1] === "e5" && real3.hojas[0][45] === "a4", real3.hojas[0][1] + " | " + real3.hojas[0][45]);
const rec3 = R.reconstruir(Chess, real3.hojas);
const sanes3 = rec3.jugadas.map((j) => j.san);
const bien3 = LR3.partida.filter((s, i) => sanes3[i] === s).length;
ok("la partida sale entera: 58 o más de las 61 medias jugadas (antes, 11) y sin «ilegible»", bien3 >= 58 && rec3.ilegibleDesde === null, bien3 + "/" + LR3.partida.length + " ilegible " + rec3.ilegibleDesde);
ok("el renglón 4 repetido de la hoja izquierda se salta: 4.Cc3 Cc6, como en la derecha", sanes3[6] === "Nc3" && sanes3[7] === "Nc6", sanes3.slice(6, 8).join(" "));
ok("termina en el mate de la planilla, 31.Da6#", sanes3[60] === "Qa6#", String(sanes3[60]));
// La guía del haz: sin comparar lo que viene en una hoja y en la otra, el camino que se salta el renglón repetido
// se cae del haz antes de ganar.
const sinGuia = R.reconstruir(Chess, real3.hojas, { peso: 0 }).jugadas.map((j) => j.san);
ok("…y eso depende de ordenar el haz por lo que dicen las dos hojas más adelante (sin esa guía salen menos de 50)", LR3.partida.filter((s, i) => sinGuia[i] === s).length < 50, String(LR3.partida.filter((s, i) => sinGuia[i] === s).length));

console.log("\n=== Si la planilla termina en mate, la partida también ===");
{
    const vac = (h) => h.map((c) => (c === "_" ? "" : c));
    const r = R.reconstruir(Chess, [vac(PR.pz_r2_m07.una), vac(PR.pz_r2_m07.otra)]);
    const g = new Chess(); r.jugadas.forEach((j) => g.move(j.san));
    ok("«Td1» con dos torres posibles y «Td8#» al final: sale 22.Tad1, la única con la que Td8 es mate", r.ilegibleDesde === null && g.in_checkmate() && r.jugadas[42].san === "Rad1", JSON.stringify([r.ilegibleDesde, g.in_checkmate(), r.jugadas[42] && r.jugadas[42].san, r.jugadas.length]));
    // sin el «#» escrito no hay por qué preferirla: no se inventa un mate
    const sinMarca = (h) => vac(h).map((c) => c.replace(/#|\+\+/g, ""));
    const r2 = R.reconstruir(Chess, [sinMarca(PR.pz_r2_m07.una), sinMarca(PR.pz_r2_m07.otra)]);
    ok("…y sin «#» en la planilla no se busca el mate (sale la de menor costo, como antes)", r2.jugadas[42].san === "Rdd1", String(r2.jugadas[42] && r2.jugadas[42].san));
}

console.log("\n=== La forma larga de los niños ===");
{
    const g = new Chess("r1bqkb1r/ppp1nppp/2n5/3Bp3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 5");
    const m = g.moves({ verbose: true }).find((x) => x.san === "Nxd5");
    const f = R.formasDe(m.san, m);
    ok("«Ce7xAd5», «Ce7d5» y «Ne7xBd5» son formas de Cxd5; y «e2-e4» de e4", ["Ce7xAd5", "Ce7d5", "Ne7xBd5", "CxA"].every((t) => f.includes(R.normalizar(t))) && R.formasDe("e4", { piece: "p", from: "e2", to: "e4", flags: "b" }).includes(R.normalizar("e2-e4")), JSON.stringify(f));
}
ok("una «k» en medio es la «x» mal leída («Dkf6», «CKC»); al principio sigue siendo el rey («Kf1»)", R.normalizar("Dkf6") === "Df6" && R.normalizar("CKC") === "CC" && R.normalizar("Kf1") === "Kf1");
{
    const g = new Chess();
    const larga = dos11.jugadas.map((j) => { const m = g.move(j.san); return /[kq]/.test(m.flags) ? (m.flags === "k" ? "0-0" : "0-0-0") : (m.piece === "p" ? "" : ES_[m.piece]) + m.from + (m.captured ? "x" + (m.captured === "p" ? "" : ES_[m.captured]) : "") + m.to; });
    const r = R.reconstruir(Chess, [larga]);
    ok("una planilla entera en forma larga («Cg1f3», «Af5xAd3») da la misma partida, sin nada corregido (al final, sin jugadas que desempaten, unas pocas dudosas)", fenFinal(r) === FIN_MESA11 && r.jugadas.length === 52 && cuenta(r, "corregida") === 0 && cuenta(r, "dudosa") <= 6, JSON.stringify([r.jugadas.length, cuenta(r, "corregida"), cuenta(r, "dudosa"), larga.slice(8, 12)]));
}

console.log(`\n${pruebas - fallos}/${pruebas} comprobaciones bien.`);
if (fallos) { console.log(`✗ ${fallos} fallaron.`); process.exit(1); }
console.log("✓ Todo bien.");

/*! rev bfb5bbb0d2d82f9f */
