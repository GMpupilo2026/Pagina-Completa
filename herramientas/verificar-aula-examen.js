/* El examen del seminario de árbitros del Aula de Arbitraje
   (js/aula-arbitraje/examen-seminario-215.js) y su corrección
   (js/aula-arbitraje/examen.js), sin navegador.

   Lo que comprueba:
   - los puntos: cada pregunta suma lo que dice, y el examen, 100; cada ítem
     tiene su respuesta dentro de sus opciones y su explicación; ningún id se
     repite y ningún texto trae HTML;
   - la corrección: la respuesta modelo saca 100 y aprueba; en blanco, 0; una
     opción equivocada, 0; los números aceptan coma («0,43»); en «múltiple»,
     marcar de más da 0; el orden da la parte proporcional; un pareo con un
     jugador repetido da 0, y el de P-30 da cada grupo por separado;
   - ninguna posición se inventa: cada FEN es legal (chess.js) y lo que dice
     cada respuesta pasa en el tablero: el enroque y 1…Cg4 de P-1, 9.Cxa5
     ilegal y 9.Ah6 legal (P-4), 42.Cxb4 ilegal y 42.Dxb4 la única captura
     (P-6), 1.a8=D ahoga (P-8), 50.Rc6 ahoga (P-11), 1.a7 mate y única jugada
     del peón (P-12), la captura al paso y la posición muerta tras 2.b3
     (P-14, recorriendo todas las posiciones), 1…a4 ilegal (P-15), dxe1=D
     (P-17), las repeticiones de P-18 (2, no 3), 0-0-0 ilegal tras Axc1 y
     Txc1 legal (P-19), y A jaque, B ahogado, C rey solo y D mate en P-20,
     con la serie que termina en mate de A;
   - las cuentas: la norma de P-24 con js/normas-titulo.js (8 titulados, 7
     GM, 2470, piso 2200, 2510, norma sí), el Elo mínimo de P-25 (2492 da la
     norma y 2491 no), el Elo de P-28 con la tabla de FIDE, el orden inicial
     de P-29 (Elo, título, nombre) y el BH-C1 y el SB de P-34.
   Ver «El examen del seminario de árbitros» en docs/decisiones/juegos-y-torneos.md.

       node herramientas/verificar-todo.js aula-examen                       */
"use strict";
const path = require("path");
const { Chess } = require("chess.js");
const EX = require(path.join(__dirname, "..", "js", "aula-arbitraje", "examen.js"));
const X = require(path.join(__dirname, "..", "js", "aula-arbitraje", "examen-seminario-215.js"));
const NT = require(path.join(__dirname, "..", "js", "normas-titulo.js"));
const MP = require("./lib/mate-posible");

let fallos = 0;
function igual(nombre, hallado, esperado) {
    const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
    if (a === b) console.log("  ✓ " + nombre);
    else { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos++; }
}
const items = EX.items(X);
const item = (id) => items.find((i) => i.id === id);
const preg = (n) => X.preguntas.find((p) => p.n === n);
const ES_A_EN = { R: "K", D: "Q", T: "R", A: "B", C: "N" };
const ingles = (s) => s.replace(/^[RDTAC]/, (c) => ES_A_EN[c]).replace(/=([DTAC])/, (m, c) => "=" + ES_A_EN[c]).replace(/0-0-0/, "O-O-O").replace(/0-0/, "O-O");
function jugar(fen, jugadas) {
    const g = new Chess(fen);
    for (const s of jugadas) if (!g.move(ingles(s), { sloppy: true })) return { g, ilegal: s };
    return { g, ilegal: null };
}
const legal = (fen, s) => !jugar(fen, [s]).ilegal;

console.log("\n=== Puntos y forma ===");
igual("37 preguntas, como el examen en papel", X.preguntas.length, 37);
igual("cada pregunta suma sus puntos", X.preguntas.filter((p) => Math.abs(p.items.reduce((a, i) => a + i.puntos, 0) - p.puntos) > 1e-9).map((p) => p.n), []);
igual("el examen vale 100 puntos", Math.round(X.preguntas.reduce((a, p) => a + p.puntos, 0) * 100) / 100, 100);
igual("ningún id de ítem se repite", items.length - new Set(items.map((i) => i.id)).size, 0);
igual("cada opción correcta existe", items.filter((i) => i.tipo === "opcion" && !(i.correcta >= 0 && i.correcta < i.opciones.length)).map((i) => i.id), []);
igual("cada ítem trae su explicación", items.filter((i) => !i.explicacion).map((i) => i.id), []);
const textos = JSON.stringify(X);
igual("ningún texto trae HTML", /<[a-z\/!]/i.test(textos), false);
igual("para aprobar: 80", X.aprobar, 80);

console.log("\n=== Corrección ===");
const modelo = EX.respuestaModelo(X);
const rm = EX.calificar(X, modelo);
igual("la respuesta modelo saca 100 y aprueba", [rm.puntos, rm.aprobado], [100, true]);
const rv = EX.calificar(X, {});
igual("en blanco: 0, todo «blanco»", [rv.puntos, rv.preguntas.every((p) => p.items.every((i) => i.estado === "blanco"))], [0, true]);
igual("una opción equivocada vale 0", EX.puntosDe(item("p1-1a"), 0), 0);
igual("los números aceptan coma, punto y espacios", [EX.puntosDe(item("p28-b"), "0,43"), EX.puntosDe(item("p28-b"), "0.43"), EX.puntosDe(item("p25-b"), "20 184"), EX.puntosDe(item("p28-f"), "2412")], [0.5, 0.5, 1, 0]);
igual("leerNumero: «67½» y texto suelto", [EX.leerNumero("67½"), EX.leerNumero("dos")], [67.5, null]);
igual("múltiple: 2 buenas = 1; 1 buena y 1 mala = 0,5; tres marcadas = 0", [EX.puntosDe(item("p32-a"), [1, 5]), EX.puntosDe(item("p32-a"), [1, 0]), EX.puntosDe(item("p32-a"), [1, 3, 5])], [1, 0.5, 0]);
const ord = item("p29-a").correcto.slice();
[ord[2], ord[3]] = [ord[3], ord[2]]; // Krush antes que Cori
igual("orden: con Cori y Krush cambiadas, 9 de 11 puestos → 1,5 de 2", EX.puntosDe(item("p29-a"), ord), 1.5);
const p29 = JSON.parse(JSON.stringify(modelo["p29-b"]));
p29.mesas = p29.mesas.map((m) => [m[1], m[0]]);
igual("pareo con colores: con los colores al revés, 0", EX.puntosDe(item("p29-b"), p29), 0);
igual("pareo con un jugador en dos mesas: 0", EX.puntosDe(item("p30"), { mesas: [[1, 5], [1, 2], [8, 0], [6, 7], [9, 4], [10, 11]] }), 0);
igual("P-30 por grupos: sin el flotante bien (4-9, 3-1…), solo los grupos de 2, 0,5 y 0", EX.puntosDe(item("p30"), { mesas: [[1, 5], [3, 8], [2, 0], [6, 7], [9, 4], [10, 11]] }), 2);
igual("P-30 sin color: 6-2 vale como 2-6", EX.puntosDe(item("p30"), { mesas: [[5, 1], [2, 3], [0, 8], [7, 6], [4, 9], [11, 10]] }), 4);

console.log("\n=== Posiciones (chess.js) ===");
const conFen = X.preguntas.filter((p) => p.fen).map((p) => [p.n, p.fen]).concat(items.filter((i) => i.fen).map((i) => [i.id, i.fen]));
igual("todas las posiciones son legales", conFen.filter(([, f]) => MP.legal(f)).map(([n, f]) => n + ": " + MP.legal(f)), []);
const F = (n) => preg(n).fen;
igual("P-1: 0-0 y después 1…Cg4 son legales", jugar(F("P-1"), ["0-0", "Cg4"]).ilegal, null);
igual("P-4: 9.Ca5 es ilegal y 9.Ah6 es legal; el caballo de c3 tiene jugadas", [legal(F("P-4"), "Ca5"), legal(F("P-4"), "Ah6"), new Chess(F("P-4")).moves({ square: "c3" }).length > 0], [false, true, true]);
const g6 = new Chess(F("P-6"));
igual("P-6: 42.Cxb4 es ilegal, el caballo no tiene jugadas y la única captura en b4 es 42.Dxb4", [legal(F("P-6"), "Cxb4"), g6.moves({ square: "c2" }).length, g6.moves({ verbose: true }).filter((m) => m.to === "b4").map((m) => m.san)], [false, 0, ["Qxb4"]]);
igual("P-8: 1.a8=D ahoga y 1.a8=C no", [jugar(F("P-8"), ["a8=D"]).g.in_stalemate(), jugar(F("P-8"), ["a8=C"]).g.in_stalemate()], [true, false]);
igual("P-10: 1…Tf1 y 1…Tf2+ son legales", [legal(F("P-10"), "Tf1"), legal(F("P-10"), "Tf2+")], [true, true]);
igual("P-11: 50.Rc6 ahoga", jugar(F("P-11"), ["Rc6"]).g.in_stalemate(), true);
const g12 = new Chess(F("P-12"));
igual("P-12: la única jugada del peón de a6 es 1.a7, y es mate", [g12.moves({ square: "a6" }), jugar(F("P-12"), ["a7"]).g.in_checkmate()], [["a7#"], true]);
igual("P-14: se puede capturar al paso (2.gxh6)", legal(F("P-14"), "gxh6"), true);
const tras14 = jugar(F("P-14"), ["b3"]).g.fen();
igual("P-14: después de 2.b3 ningún bando puede dar mate (posición muerta)", [MP.sinMate(tras14, "w").probado, MP.sinMate(tras14, "b").probado], [true, true]);
igual("P-15: 1…a4 es ilegal", legal(F("P-15"), "a4"), false);
igual("P-16: las blancas tienen material para dar mate (no es rey solo)", MP.sinMate(F("P-16"), "w").probado, false);
igual("P-17: 35…dxe1=D es legal", legal(F("P-17"), "dxe1=D"), true);
{
    const clave = (g) => g.fen().split(" ").slice(0, 4).join(" ");
    const g = new Chess(F("P-18")), vistas = {};
    const serie = ["Axf7+", "Rd8", "Ab3", "Re8", "Af7+", "Rd8", "Ab3", "Re8", "Af7+"];
    let ok = true;
    for (const s of serie) { if (!g.move(ingles(s), { sloppy: true })) ok = false; const k = clave(g); vistas[k] = (vistas[k] || 0) + 1; }
    igual("P-18: la serie es legal y la posición después de 19.Af7+ se dio 2 veces, no 3", [ok, vistas[clave(g)]], [true, 2]);
}
igual("P-19: 18…Axc1 es legal; después 19.0-0-0 no existe y 19.Txc1 sí", [legal(F("P-19"), "Axc1"), jugar(F("P-19"), ["Axc1", "0-0-0"]).ilegal, jugar(F("P-19"), ["Axc1", "Txc1"]).ilegal], [true, "0-0-0", null]);
const [A, B, C, D] = ["p20-a", "p20-b", "p20-c", "p20-d"].map((id) => new Chess(item(id).fen));
igual("P-20: A jaque sin mate, B ahogado, C jaque, D mate", [A.in_check() && !A.in_checkmate(), B.in_stalemate(), C.in_check() && !C.in_checkmate(), D.in_checkmate()], [true, true, true, true]);
const sm = item("p20-a").mate;
igual("P-20 A: la serie de las negras termina en mate (comprobarSerie)", MP.comprobarSerie(item("p20-a").fen, sm.serie.replace(/\d+\.(\.\.)?/g, " ").split(/\s+/).filter(Boolean).map(ingles), "b").ok, true);
igual("P-20 C: las negras, con el rey solo, no pueden dar mate", MP.sinMate(item("p20-c").fen, "b").probado, true);

console.log("\n=== Cuentas ===");
{
    const filas = preg("P-24").tabla.filas;
    const titulo = (n) => (/^(GM|IM)\s/.exec(n) || [])[1] || "";
    const partidas = filas.map((f) => ({ rival: { nombre: f[1], titulo: titulo(f[1]), elo: Number(f[2]), fed: f[3] }, puntos: f[6] === "½" ? 0.5 : Number(f[6]) }));
    const r = NT.chequear("GM", { fed: "ARG" }, partidas, {});
    const sinAjuste = Math.round(partidas.reduce((a, p) => a + p.rival.elo, 0) / 9);
    igual("P-24: 6 de 9, promedio sin ajuste 2470, con el piso 2510 y norma de GM", [r.puntos, sinAjuste, r.ra, r.norma], [6, item("p24-e").correcta, item("p24-h").correcta, true]);
    igual("P-24: titulados, de ARG, extranjeros y GM", [partidas.filter((p) => p.rival.titulo).length, partidas.filter((p) => p.rival.fed === "ARG").length, partidas.filter((p) => p.rival.fed !== "ARG").length, partidas.filter((p) => p.rival.titulo === "GM").length],
        [item("p24-a").correcta, item("p24-b").correcta, item("p24-c").correcta, item("p24-d").correcta]);
    igual("P-24: 6 de 9 es el 67 % (dp 125): hace falta 2475", 2600 - NT.DP[NT.porcentaje(6, 9)], item("p24-f").correcta);
}
{
    const ra = 2600 - NT.DP[NT.porcentaje(5.5, 9)];
    const conRival = (e) => { const ps = Array.from({ length: 8 }, (x, i) => ({ rival: { nombre: "R" + i, titulo: "GM", elo: 2523, fed: ["ESP", "FRA", "GER", "ITA"][i % 4] }, puntos: i < 6 ? 0.5 : 1 })); ps.push({ rival: { nombre: "R9", titulo: "GM", elo: e, fed: "POR" }, puntos: 0.5 }); return NT.chequear("GM", { fed: "CRC" }, ps, {}); };
    igual("P-25: con 5,5 de 9 hace falta 2520, y los 8 rivales suman 20 184", [ra, 2523 * 8], [item("p25-a").correcta, item("p25-b").correcta]);
    const r92 = conRival(2492), r91 = conRival(2491);
    igual("P-25: con 2492 el promedio da 2520 y hay norma; con 2491, 2519 y no", [r92.puntos, r92.ra, r92.norma, r91.ra, r91.norma], [5.5, 2520, true, 2519, false]);
    igual("P-25: la respuesta es 2492", item("p25-c").correcta, 2492);
}
{
    // La tabla de FIDE de lo esperado (8.1.2 de las regulaciones de Elo): diferencia → puntuación del de más Elo.
    const TABLA = [[3, .50], [10, .51], [17, .52], [25, .53], [32, .54], [39, .55], [46, .56], [53, .57], [61, .58], [68, .59], [76, .60]];
    const d = 2428 - 2377, pd = Math.round((1 - TABLA.find((t) => d <= t[0])[1]) * 100) / 100;
    const we = Math.round(10 * pd * 100) / 100, dif = Math.round((6 - we) * 100) / 100;
    igual("P-28: d, PD, We, W−We, K y el Elo nuevo", [d, pd, we, dif, 20, 2377 + Math.round(20 * dif)],
        ["p28-a", "p28-b", "p28-c", "p28-d", "p28-e", "p28-f"].map((id) => item(id).correcta));
}
{
    const filas = preg("P-29").tabla.filas;
    const RANGO = { GM: 1, IM: 2, WGM: 3, FM: 4, WIM: 5, CM: 6, WFM: 7, WCM: 8, "": 9 };
    const orden = filas.map((f, i) => ({ i, t: f[0], n: f[1], e: Number(f[2]) })).sort((a, b) => b.e - a.e || RANGO[a.t] - RANGO[b.t] || a.n.localeCompare(b.n, "es"));
    igual("P-29: el orden inicial sale de Elo, título y nombre", orden.map((o) => o.i), item("p29-a").correcto);
    const s = orden.map((o) => o.i); // s[k] = jugadora del puesto k+1
    const esperado = [[s[5], s[0]], [s[1], s[6]], [s[7], s[2]], [s[3], s[8]], [s[9], s[4]]];
    igual("P-29: pareo 6-1, 2-7, 8-3, 4-9, 10-5 y la 11 libre", [item("p29-b").grupos[0].pares, item("p29-b").grupos[0].bye], [esperado, s[10]]);
}
{
    const filas = preg("P-34").tabla.filas.map((f) => ({ pts: Number(f[4].replace(",", ".")), res: Number(f[6]) }));
    const bh = filas.map((f) => f.pts).sort((a, b) => a - b).slice(1).reduce((a, b) => a + b, 0);
    const sb = filas.reduce((a, f) => a + f.pts * f.res, 0);
    igual("P-34: BH-C1 67,5 y SB 53,5", [bh, sb], [item("p34-a2").correcta, item("p34-b").correcta]);
}

console.log(fallos ? "\n✗ " + fallos + " comprobación(es) fallaron." : "\n✓ El examen del seminario está bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
