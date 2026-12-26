/* «Transmitir sin LiveChess» de «Pareo para DGT» (pareo-dgt.html, sección 5):
 * la página lee tableros DGT de verdad, sin LiveChess, y empuja las partidas
 * a Lichess.
 *
 * Lo que se rompe callado acá: un tablero de la cadena que no se encuentra
 * porque su respuesta al ping chocó con la de otro, y esa mesa no sale en la
 * transmisión; una respuesta con la suma mal pedida otra vez con 0x83 en vez
 * de 0x84, y esas jugadas se pierden; una jugada leída a medio hacer (la
 * dama que pasa por c2 camino a c4, el enroque que empieza por la torre) que
 * queda anotada; el reloj de las blancas anotado como el de las negras; un
 * tablero con las blancas del lado del conector, leído al revés.
 *
 * Sin navegador: js/pareo/dgt-lector.js contra una cadena de tableros
 * virtuales (js/pareo/dgt-tablero.js, los mismos que LiveChess acepta), con
 * las 64 partidas modelo de js/estilo-modelos.js: los pings que chocan, las
 * respuestas con la suma rota, las piezas en el orden desordenado que
 * describe DGT, consultas que cortan una jugada por la mitad, jugadas
 * corregidas y el reloj. Con navegador: la página con un puerto COM de
 * mentira (tres tableros virtuales en cadena) y una Lichess de mentira que
 * recibe lo que se empuja.
 *
 * Ver «Transmitir sin LiveChess» en docs/decisiones/juegos-y-torneos.md.
 *
 *   python3 -m http.server 8777     (desde la raíz del sitio)
 *   node herramientas/verificar-pareo-dgt-lector.js [--sin-navegador]
 */
const fs = require("fs");
const { chromium } = require("./lib/playwright-con-sesion");
const L = require("../js/pareo/dgt-lector.js");
const T = require("../js/pareo/dgt-tablero.js");
const { Chess } = require("../js/vendor/chess.js");
const MODELOS = require("../js/estilo-modelos.js");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre);
}
function cierto(nombre, cond, detalle) {
  if (cond) console.log("  ✓ " + nombre);
  else { console.log("  ✗ " + nombre + (detalle ? "\n      " + detalle : "")); fallos += 1; }
}

// Al azar, pero siempre el mismo azar: si algo falla, falla igual la próxima vez.
function azar(semilla) {
  let s = semilla >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// Una cadena de tableros virtuales en un mismo cable. Si varios contestan a la
// vez el ping general, llega uno solo (los demás chocaron), y con `rotas` una
// parte de las respuestas llega con un byte cambiado.
function cadenaVirtual(tabs, opciones) {
  const o = opciones || {};
  const r = azar(o.semilla || 1);
  const flujo = L.crearFlujo();
  const cola = [];
  const puerto = {
    escritos: [],
    async escribir(b) {
      puerto.escritos.push(b.slice());
      // Con `eco`, el adaptador devuelve lo que manda la computadora (pasó con
      // la primera cadena de verdad).
      if (o.eco) cola.push(...flujo.empujar(b.slice()));
      let resp = [];
      for (const t of tabs) resp.push(...t.recibir(b));
      if (b[0] === 0x87 && b[1] === 0 && b[2] === 0 && resp.length > 1) resp = [resp[Math.floor(r() * resp.length)]];
      for (const m of resp) {
        const copia = m.slice();
        if (o.rotas && r() < o.rotas && copia.length > 6) copia[5 + Math.floor(r() * (copia.length - 6))] ^= 0x01;
        cola.push(...flujo.empujar(copia));
      }
    },
    async esperar() { return cola.shift() || null; },
  };
  return puerto;
}
const rapida = { espera: 5, ventanaPing: 5, dormir: async () => {} };

function pruebaPiezas() {
  console.log("=== Los mensajes (js/pareo/dgt-lector.js) ===");
  const f = L.crearFlujo();
  const msg = T.mensajeBus(0x05, [0x4e, 0x11], [0x41, 0x34]);
  igual("un mensaje que llega en pedazos se junta entero", [f.empujar(msg.slice(0, 2)), f.empujar(msg.slice(2, 5)), f.empujar(msg.slice(5))], [[], [], [msg]]);
  igual("lo que no empieza como mensaje (un choque) se tira hasta encontrar uno", L.crearFlujo().empujar([0x12, 0x00, 0x33].concat(msg)), [msg]);
  igual("la respuesta de bus: código, dirección y datos, con la suma comprobada", L.leerBus(msg), { codigo: 0x85, dir: 10001, datos: [0x41, 0x34] });
  const mala = msg.slice(); mala[5] ^= 1;
  igual("con un byte cambiado, la suma no da y se descarta", L.leerBus(mala), null);
  igual("el pedido: comando, dirección y suma (la del ejemplo de DGT: 81 10 06 → 17)", L.pedido(0x81, (0x10 << 7) | 0x06), [0x81, 0x10, 0x06, 0x17]);

  const rel = L.leerReloj(T.bwtime({ izquierda: 4 * 60 + 58, derecha: 3600 + 65, turno: "derecha", corriendo: true }));
  igual("el reloj: horas, minutos y segundos en BCD de cada lado, y de quién es el turno",
    [rel.izquierda.segundos, rel.derecha.segundos, rel.turno, rel.corriendo, rel.sinReloj], [298, 3665, "derecha", true, false]);
  // Contra los relojes de verdad (26/12/2026), no contra el simulador: con 0x10 baja el de la derecha y con 0x08 el de la izquierda.
  const cruda = (bit) => { const m = T.bwtime({ izquierda: 298, derecha: 300, turno: null, corriendo: true }); const i = m.length - 1; m[i] = (m[i] & ~0x18) | bit; return L.leerReloj(m).turno; };
  igual("los bits del turno, como los manda el reloj de verdad", [cruda(0x10), cruda(0x08)], ["derecha", "izquierda"]);
  igual("sin reloj conectado, se dice", L.leerReloj(T.bwtime(null)).sinReloj, true);
  igual("un acuse del reloj (0x0a) no son tiempos", L.leerReloj([0x0a, 0x10, 0x01, 0, 0, 0, 0]), null);
  igual("la memoria: una pieza, el tiempo del reloj que se paró (0x70 la izquierda) y las marcas",
    L.leerMemoria([0x6a, 0x41, 52, 0x70, 0x04, 0x58, 0x60, 0x02, 0x03, 0x6f]),
    [{ tipo: "marca", marca: "encendido" }, { tipo: "pieza", casilla: 52, pieza: 1 }, { tipo: "reloj", lado: "izquierda", segundos: 298 }, { tipo: "reloj", lado: "derecha", segundos: 123 }, { tipo: "marca", marca: "inicio" }]);
}

// La memoria con lo que hacen las personas: roces, una pieza que pasa por otras
// casillas, una lectura equivocada. Con partidasDeMemoria, una sola jugada falsa
// dejaba trabado el resto (26/12/2026: cinco mesas del Metropolitano).
function pruebaCaminos() {
  console.log("\n=== La memoria leída por caminos ===");
  let sd = 7;
  const r = () => (sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, ri = (n) => Math.floor(r() * n);
  const num = (f) => { const o = []; for (const c of f.split(" ")[0]) { if (c === "/") continue; if (/\d/.test(c)) for (let i = 0; i < +c; i++) o.push(0); else o.push(".PRNBKQprnbkq".indexOf(c)); } return o; };
  const libres = (b) => b.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
  const eventosDe = (js, nivel, conReloj, giro) => {
    const ch = new Chess(), b = num(ch.fen()), ev = [{ tipo: "marca", marca: giro ? "inicio-rotado" : "inicio" }];
    const poner = (c, p) => { if (b[c] !== p) { b[c] = p; ev.push({ tipo: "pieza", casilla: giro ? 63 - c : c, pieza: p }); } };
    js.forEach((san, k) => {
      ch.move(san);
      const y = num(ch.fen()), dif = b.map((p, i) => (p !== y[i] ? i : -1)).filter((i) => i >= 0), pone = dif.filter((i) => y[i]);
      if (r() < nivel) { const oc = b.map((p, i) => (p ? i : -1)).filter((i) => i >= 0), c = oc[ri(oc.length)], p = b[c]; poner(c, 0); const w = libres(b)[ri(20)]; poner(w, p); poner(w, 0); poner(c, p); }
      for (const i of dif) if (!y[i]) poner(i, 0);
      if (r() < nivel) { const w = libres(b).filter((i) => !y[i]); for (let q = 0; q < 2; q++) { const c = w[ri(w.length)]; poner(c, y[pone[0]]); poner(c, 0); } }
      if (r() < nivel / 2) poner(pone[0], 1 + ri(12));
      for (const i of pone) { if (b[i] !== y[i]) poner(i, 0); poner(i, y[i]); }
      if (conReloj) ev.push({ tipo: "reloj", lado: k % 2 ? "derecha" : "izquierda", segundos: 5400 - k });
    });
    return ev;
  };
  const limpia = (js) => js.join(" ").replace(/[+#]/g, "");
  const ids = Object.keys(MODELOS).filter((id) => (MODELOS[id].jugadas || []).length >= 20).slice(0, 12);
  for (const conReloj of [true, false]) {
    const mal = ids.filter((id, i) => { const x = L.partidasPorCaminos(Chess, eventosDe(MODELOS[id].jugadas, 0.4, conReloj, i % 2 === 1)).pop(); return !x || limpia(x.jugadas) !== limpia(MODELOS[id].jugadas) || !x.llega; });
    igual("con roces y lecturas equivocadas salen las doce partidas enteras" + (conReloj ? "" : ", también sin reloj"), mal, []);
  }
  const una = L.partidasPorCaminos(Chess, eventosDe(MODELOS[ids[0]].jugadas, 0.4, true, false))[0];
  igual("con el reloj de cada jugada, y de qué lado juegan las blancas", [una.blancasA, una.tiempos.slice(0, 4)], ["izquierda", [5400, 5399, 5398, 5397]]);
  const dos = L.partidasPorCaminos(Chess, eventosDe(["e4", "e5", "Nf3"], 0, true, false).concat(eventosDe(["d4", "d5"], 0, true, false)));
  igual("dos partidas seguidas salen por separado", dos.map((x) => x.jugadas.join(" ")), ["e4 e5 Nf3", "d4 d5"]);
  const p = L.crearPartida(Chess, { guardada: { jugadas: ["e4", "c5"], tiempos: [], resultado: "1-0", rotado: false } });
  igual("elegida por una persona, entra en una partida terminada sin tocar el resultado", [p.ponerDeMemoria(dos[0]), p.ponerDeMemoria(dos[0], true), p.jugadas(), p.resultado()], [false, true, ["e4", "e5", "Nf3"], "1-0"]);
}

async function pruebaCadena() {
  console.log("\n=== Una cadena de 40 tableros: encontrarlos todos ===");
  const tabs = Array.from({ length: 40 }, (_, i) => T.crear({ serie: String(10001 + i) }));
  const io = cadenaVirtual(tabs, { semilla: 7 });
  const hallados = await L.crearCadena(io, rapida).encontrar();
  igual("aunque las respuestas al ping general choquen, los encuentra a los 40", hallados, tabs.map((t) => Number(t.serie)));
  cierto("usando «ignorar el próximo ping» (0x8a) con los que ya contestaron", io.escritos.some((b) => b[0] === 0x8a));
  igual("los que ya conocía se preguntan uno por uno, sin esperar al ping general",
    (await L.crearCadena(cadenaVirtual(tabs.slice(0, 3)), rapida).encontrar([10001, 10002, 10003])), [10001, 10002, 10003]);
  igual("un número que no contesta no se agrega", await L.crearCadena(cadenaVirtual(tabs.slice(0, 2)), rapida).encontrar([10001, 15000]), [10001, 10002]);

  // Al recargar con varias cadenas: los grupos de la vez pasada. De un grupo
  // de otra cadena se pregunta solo a dos; con todo el grupo propio, basta
  // una vuelta de ping general.
  const generales = (io2) => io2.escritos.filter((x) => x[0] === 0x87 && x[1] === 0 && x[2] === 0).length;
  const pingsA = (io2, dirs) => io2.escritos.filter((x) => x[0] === 0x87 && dirs.includes((x[1] << 7) | x[2])).length;
  const ajenos = [11001, 11002, 11003, 11004, 11005, 11006];
  const propios = tabs.slice(0, 4).map((t) => Number(t.serie));
  const ioG = cadenaVirtual(tabs.slice(0, 4));
  igual("con los grupos de la vez pasada, encuentra los de esta cadena", await L.crearCadena(ioG, rapida).encontrar(ajenos.concat(propios), { grupos: [ajenos, propios] }), propios);
  igual("de un grupo de otra cadena pregunta solo a dos, no a los seis", pingsA(ioG, ajenos), 2);
  igual("con todo su grupo, una sola vuelta de ping general (antes, tres)", generales(ioG), 1);
  const ioS = cadenaVirtual(tabs.slice(0, 4));
  await L.crearCadena(ioS, rapida).encontrar(propios);
  igual("sin grupos, las tres vueltas de siempre", generales(ioS), 3);
  const ioN = cadenaVirtual(tabs.slice(0, 5));
  igual("un tablero nuevo en la cadena aparece igual en esa vuelta", await L.crearCadena(ioN, rapida).encontrar(propios, { grupos: [propios] }), tabs.slice(0, 5).map((t) => Number(t.serie)));
  const ioF = cadenaVirtual(tabs.slice(0, 3));
  await L.crearCadena(ioF, rapida).encontrar(propios, { grupos: [propios] });
  igual("si falta uno del grupo (otra cadena, otro orden), vuelve a las tres vueltas", generales(ioF), 3);

  // La primera cadena de verdad (2/11): los cuatro se encontraban y después
  // ninguno contestaba. El eco de «83 23 36 3c» (al 4534) parecía un mensaje
  // de 4534 bytes y se tragaba las respuestas.
  const reales = [4534, 4875, 7362, 15712].map((n) => T.crear({ serie: String(n), reloj: { izquierda: 300, derecha: 300, turno: null } }));
  const conEco = L.crearCadena(cadenaVirtual(reales, { semilla: 5, eco: true }), rapida);
  const dirsEco = await conEco.encontrar();
  igual("con un adaptador que devuelve el eco de cada pedido, los encuentra", dirsEco, [4534, 4875, 7362, 15712]);
  const leidos = [];
  for (const d of dirsEco) leidos.push([(await conEco.tablero(d)).casillas, await conEco.cambios(d), (await conEco.reloj(d)).reloj]);
  cierto("y después cada uno contesta: el tablero entero, los cambios y el reloj",
    leidos.every(([c, cb, rl]) => c && c.length === 64 && cb && Array.isArray(cb.eventos) && rl && rl.izquierda.segundos === 300), JSON.stringify(leidos.map(([c, cb, rl]) => [c && c.length, cb && cb.error, rl && rl.izquierda])));
  const f = L.crearFlujo();
  const respuesta = T.mensajeBus(0x03, [0x23, 0x36], Array(64).fill(0));
  igual("el eco de un pedido no se toma por el comienzo de un mensaje", f.empujar(L.pedido(0x82, 4534).concat(respuesta)), [respuesta]);
  igual("ni un mensaje con la suma mal: se busca el siguiente", L.crearFlujo().empujar([0x83, 0x00, 0x06, 0x01, 0x02, 0x7f].concat(respuesta)), [respuesta]);
  // El 6445 de la primera cadena de verdad tenía la memoria llena: 2829 bytes,
  // unos 3 s a 9600 baudios. La página preguntaba encima a los 0,3 s.
  const largo = T.mensajeBus(0x05, [0x4e, 0x11], [0x41, 0x34]);
  const lento = {
    inicio: 0, entregado: false,
    async escribir() { this.inicio = Date.now(); this.entregado = false; },
    recibiendo() { return Date.now() - this.inicio < 150; },
    async esperar(ms) {
      const listo = this.inicio + 150;
      if (Date.now() < listo) await new Promise((r) => setTimeout(r, Math.min(ms, listo - Date.now())));
      if (Date.now() >= listo && !this.entregado) { this.entregado = true; return largo; }
      return null;
    },
  };
  const cbLargo = await L.crearCadena(lento, { espera: 20 }).cambios(10001);
  igual("un mensaje largo que sigue llegando se espera entero (no se le pregunta encima)", [cbLargo.error, (cbLargo.eventos || []).length], [undefined, 1]);
}

// Las 64 partidas en tableros virtuales de una cadena, leídas por el lector
// como lo hace la página: cada tanto 0x83 (con 1 o 2 jugadas nuevas) y 0x81.
async function pruebaPartidas() {
  console.log("\n=== Las 64 partidas modelo por la cadena, con reloj y respuestas rotas ===");
  const lista = Object.values(MODELOS);
  const tabs = lista.map((_, i) => T.crear({ serie: String(10001 + i), reloj: { izquierda: 300, derecha: 300, turno: null } }));
  const r = azar(3);
  const cad = L.crearCadena(cadenaVirtual(tabs, { semilla: 11, rotas: 0.08 }), rapida);
  const dirs = await cad.encontrar();
  const juegos = lista.map(() => new Chess());
  const lect = lista.map(() => L.crearPartida(Chess));
  const tiempos = lista.map(() => []);
  for (let i = 0; i < tabs.length; i++) lect[i].tablero((await cad.tablero(dirs[i])).casillas);
  let perdidas = 0;
  const largo = Math.max(...lista.map((m) => m.jugadas.length));
  for (let ply = 0; ply < largo; ply++) {
    for (let i = 0; i < tabs.length; i++) {
      if (ply >= lista[i].jugadas.length) continue;
      const mv = juegos[i].move(lista[i].jugadas[ply]);
      const lado = mv.color === "w" ? "izquierda" : "derecha";
      tabs[i].reloj[lado] = Math.max(0, tabs[i].reloj[lado] - 1 - Math.floor(r() * 9));   // un reloj no baja de cero
      tiempos[i].push(tabs[i].reloj[lado]);
      tabs[i].jugar(mv, juegos[i].fen());
      tabs[i].apretar(lado);
      if (r() < 0.55 && ply < lista[i].jugadas.length - 1) continue;   // a veces llegan dos jugadas juntas
      const c = await cad.cambios(dirs[i]);
      if (c.error) { perdidas += 1; continue; }
      lect[i].memoria(c.eventos);
      if (r() < 0.3) { const rr = await cad.reloj(dirs[i]); if (!rr.error) lect[i].reloj(rr.reloj); }
    }
  }
  const malas = [];
  for (let i = 0; i < tabs.length; i++) {
    const c = await cad.cambios(dirs[i]);
    if (!c.error) lect[i].memoria(c.eventos);
    if (lect[i].jugadas().join(" ") !== juegos[i].history().join(" ")) malas.push(i + ": " + lect[i].jugadas().length + " de " + juegos[i].history().length);
    else if (JSON.stringify(lect[i].tiempos()) !== JSON.stringify(tiempos[i])) malas.push(i + ": el reloj");
  }
  igual("con la suma rota en el 8 % de las respuestas, ninguna tanda de jugadas se pierde (0x84 la repite)", perdidas, 0);
  cierto("las 64 partidas llegan jugada a jugada, y cada una con el tiempo que le quedaba a quien la hizo", !malas.length, malas.slice(0, 5).join(" | "));
  const txt = lect[0].texto();
  cierto("el PGN lleva el reloj de cada jugada como lo lee Lichess: { [%clk 0:04:57] }", /^1\. \S+ \{ \[%clk 0:0\d:\d\d\] \} \S+ \{ \[%clk 0:0\d:\d\d\] \}/.test(txt), txt.slice(0, 80));
}

// La partida que perdió sus primeras jugadas (26/12/2026, ronda 1 del
// Metropolitano): sigue desde lo que el tablero tiene encima, o entera si la
// memoria del tablero la tiene.
function pruebaSeguirDesde() {
  console.log("\n=== Seguir una partida que perdió las primeras jugadas ===");
  const cas = (fen, giro) => { const o = []; for (const ch of fen.split(" ")[0]) { if (ch === "/") continue; if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) o.push(0); else o.push(".PRNBKQprnbkq".indexOf(ch)); } return giro ? o.reverse() : o; };
  const INI = new Chess().fen();
  const apertura = "e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4".split(" ");
  for (const giro of [false, true]) {
    const como = giro ? " (las blancas del otro lado)" : "";
    const nueva = (n) => { const ch = new Chess(), p = L.crearPartida(Chess); p.tablero(cas(INI, giro)); apertura.slice(0, n).forEach((m) => ch.move(m)); p.tablero(cas(ch.fen(), giro)); return { ch, p }; };
    const mover = (x, m) => { x.ch.move(m); x.p.tablero(cas(x.ch.fen(), giro)); };
    const a = nueva(12);
    igual("con doce jugadas perdidas no reconoce ninguna" + como, [a.p.jugadas(), a.p.trabadaDesde() !== null], [[], true]);
    igual("sigue desde ahí, sin nada que no coincida" + como, [a.p.seguirDesdeAqui(), a.p.diferencias(), a.p.trabadaDesde()], [true, [], null]);
    ["O-O", "Nf6", "e5"].forEach((m) => mover(a, m));
    igual("les tocaba a las blancas: se anotan las tres, con el enroque" + como, [a.p.jugadas(), a.p.fen().split(" ")[0]], [["O-O", "Nf6", "e5"], a.ch.fen().split(" ")[0]]);
    const b = nueva(11);
    b.p.seguirDesdeAqui();
    mover(b, "exd4");
    igual("les tocaba a las negras: su jugada pasa a la posición inicial" + como, [b.p.jugadas(), b.p.desde().split(" ")[0]], [[], b.ch.fen().split(" ")[0]]);
    ["O-O", "Nf6"].forEach((m) => mover(b, m));
    igual("y desde ahí empiezan las blancas" + como, b.p.jugadas(), ["O-O", "Nf6"]);
    // Se guarda y sigue al recargar la página.
    const c = L.crearPartida(Chess, { guardada: JSON.parse(JSON.stringify(b.p.guardar())) });
    igual("al recargar sigue igual" + como, [c.jugadas(), c.fen(), c.desde()], [b.p.jugadas(), b.p.fen(), b.p.desde()]);
  }
  const r = L.crearPartida(Chess), rch = new Chess();
  r.tablero(cas(INI)); apertura.forEach((m) => rch.move(m)); r.tablero(cas(rch.fen())); r.seguirDesdeAqui(); r.tablero(cas(INI));
  igual("si se vuelven a armar las piezas sin haber jugado, empieza desde el principio", [r.desde(), r.fen()], [null, INI]);
  const q = L.crearPartida(Chess); q.tablero(cas(INI)); q.tablero(cas("rnbq1bnr/8/8/8/8/8/8/RNBQKBNR"));
  igual("sin un rey de cada color no se sigue", [q.seguirDesdeAqui(), q.fen()], [false, INI]);
  const u = L.crearPartida(Chess), uch = new Chess(); u.tablero(cas(INI)); ["e4", "e5"].forEach((m) => { uch.move(m); u.tablero(cas(uch.fen())); });
  apertura.slice(2).forEach((m) => uch.move(m)); u.tablero(cas(uch.fen()));
  igual("con jugadas ya anotadas no se cambia la posición inicial", [u.seguirDesdeAqui(), u.jugadas()], [false, ["e4", "e5"]]);
  const w = L.crearPartida(Chess, { guardada: u.guardar() }); w.tablero(cas(uch.fen()));
  igual("salvo que lo pida una persona: se sueltan y sigue desde ahí", [w.seguirDesdeAqui(true), w.jugadas(), w.diferencias(), w.desde().split(" ")[0]], [true, [], [], uch.fen().split(" ")[0]]);
  // ¿Puede ser la misma partida más adelante, o están armando la siguiente?
  const m1 = (fen) => { const x = L.crearPartida(Chess), c = new Chess(); x.tablero(cas(INI)); ["e4", "d5", "exd5", "Qxd5", "Nc3", "Qd8", "Bc4", "Bg4", "f3", "Bxf3", "Qxf3"].forEach((j) => { c.move(j); x.tablero(cas(c.fen())); }); x.tablero(cas(fen)); return x.puedeSerMasAdelante(); };
  igual("más adelante sí; las piezas armadas otra vez, los reyes juntos o sin un rey, no",
    [m1("r3k2r/ppp2ppp/8/3q4/3P4/8/PP3PPP/R2QK2R w - - 0 1"), m1(INI), m1("8/8/8/3kK3/8/8/8/8 w - - 0 1"), m1("4k3/8/8/8/8/8/8/8 w - - 0 1")], [true, false, false, false]);
  // Los relojes cruzados (una partida guardada con las blancas del otro lado) se corrigen solos a la tercera jugada.
  const cz = L.crearPartida(Chess, { guardada: { jugadas: ["e4"], tiempos: [500], horas: [1], resultado: "*", rotado: false, blancasA: "derecha" } }), cch = new Chess(); cch.move("e4");
  const jugada = (m, lado, s) => { cch.move(m); cz.tablero(cas(cch.fen())); cz.relojParado(lado, s); cz.relojParado(lado, s); return cz.blancasA(); };
  igual("relojes cruzados: a la tercera jugada seguida se dan vuelta y los tiempos ajenos se sueltan",
    [jugada("e5", "derecha", 490), jugada("Nf3", "izquierda", 480), jugada("Nc6", "derecha", 470), cz.tiempos()], ["derecha", "derecha", "izquierda", [null, null, null, 470]]);
  igual("una partida de la memoria que no termina en lo que hay encima no entra", [u.ponerDeMemoria({ jugadas: ["d4", "d5", "c4", "e6"], tiempos: [] }), u.jugadas()], [false, ["e4", "e5"]]);
  igual("la que sí, entra entera", [u.ponerDeMemoria({ jugadas: apertura, tiempos: apertura.map((_, i) => 100 - i), blancasA: "derecha" }), u.jugadas(), u.diferencias(), u.tiempos()[11], u.blancasA()], [true, apertura, [], 89, "derecha"]);
  const v = L.crearPartida(Chess); v.tablero(cas(INI)); v.tablero(cas(uch.fen()));
  igual("si mientras se leía la memoria jugaron dos más, entra igual y con esas dos", [v.ponerDeMemoria({ jugadas: apertura.slice(0, 10), tiempos: [] }), v.jugadas()], [true, apertura]);
  uch.move("O-O"); u.tablero(cas(uch.fen()));
  igual("y sigue con la próxima jugada", u.jugadas().slice(-1), ["O-O"]);
  const P = require("../js/pareo/dgt.js"), jug = (no) => ({ no, nombre: "J" + no });
  const pgn = P.pgn({ torneo: "T", ronda: 1, mesas: [{ mesa: 1, blancas: jug(1), negras: jug(2) }, { mesa: 2, blancas: jug(3), negras: jug(4) }] }, { jugadas: { 1: { texto: "*", resultado: "*", desde: "8/8/8/8/8/8/8/K1k5 w - - 0 1" }, 2: { texto: "1. e4 *", resultado: "*" } } });
  igual("en el PGN va con su posición (SetUp y FEN), y la otra mesa sin ella", [(pgn.match(/\[SetUp "1"\]\n\[FEN "8\/8\/8\/8\/8\/8\/8\/K1k5 w - - 0 1"\]/g) || []).length, (pgn.match(/\[FEN /g) || []).length], [1, 1]);
}

// Bajar las partidas que quedaron en la memoria de un tablero (0x86), sin
// haber armado ningún torneo.
async function pruebaMemoria() {
  console.log("\n=== Las partidas de la memoria del tablero ===");
  const tab = T.crear({ serie: "10001", reloj: { izquierda: 300, derecha: 300, turno: null } });
  const cad = L.crearCadena(cadenaVirtual([tab], { semilla: 4, rotas: 0.3 }), rapida);
  await cad.encontrar();
  tab.recibir([0x4a]); tab.recibir(L.pedido(0x85, 10001));   // la marca de comienzo (la pone LiveChess)
  const a = new Chess();
  const tiempos = [];
  for (const [m, seg] of [["e4", 298], ["e5", 297], ["Bc4", 290], ["Nc6", 288], ["Qh5", 280], ["Nf6", 270], ["Qxf7#", 275]]) {
    const mv = a.move(m), lado = mv.color === "w" ? "izquierda" : "derecha";
    tab.reloj[lado] = seg; tiempos.push(seg);
    tab.jugar(mv, a.fen()); tab.apretar(lado);
  }
  tab.ponerFen("8/8/8/8/8/8/8/8 w - - 0 1");                  // recogen las piezas
  tab.ponerFen(new Chess().fen());                            // y arman la siguiente
  const b = new Chess();
  for (const m of ["d4", "d5", "c4"]) tab.jugar(b.move(m), b.fen());
  const r = await cad.memoria(10001);
  const ps = r.eventos ? L.partidasDeMemoria(Chess, r.eventos) : [];
  igual("con respuestas rotas, se vuelve a pedir y salen las dos partidas, cada una con lo suyo",
    ps.map((x) => [x.jugadas.join(" "), x.resultado, x.rehechas]), [[a.history().join(" "), "1-0", 0], [b.history().join(" "), "*", 0]]);
  igual("la primera, con el reloj de cada jugada (lo que quedó al apretar)", ps[0] && ps[0].tiempos, tiempos);
  igual("y en PGN, con %clk", ps[0] && L.textoPgn(ps[0].jugadas, ps[0].tiempos, ps[0].resultado).slice(0, 49), "1. e4 { [%clk 0:04:58] } e5 { [%clk 0:04:57] } 2.");

  // Eventos a mano: las blancas del otro lado, y un apagón a media partida.
  const piezas = (fen) => { const out = []; for (const ch of fen.split(" ")[0]) { if (ch === "/") continue; if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) out.push(0); else out.push(".PRNBKQprnbkq".indexOf(ch)); } return out; };
  const cambios = (fa, fb, giro) => {
    const x = piezas(fa), y = piezas(fb), ev = [];
    for (let i = 0; i < 64; i++) if (x[i] !== y[i] && !y[i]) ev.push({ tipo: "pieza", casilla: giro ? 63 - i : i, pieza: 0 });
    for (let i = 0; i < 64; i++) if (x[i] !== y[i] && y[i]) ev.push({ tipo: "pieza", casilla: giro ? 63 - i : i, pieza: y[i] });
    return ev;
  };
  const jugadas = (lista, giro, ch) => { const ev = []; for (const m of lista) { const antes = ch.fen(); ch.move(m); ev.push(...cambios(antes, ch.fen(), giro)); } return ev; };
  const g = new Chess();
  const girada = [{ tipo: "marca", marca: "inicio-rotado" }].concat(jugadas(["Nf3", "d5", "g3"], true, g));
  igual("con las blancas del otro lado (la marca 0x7a)", L.partidasDeMemoria(Chess, girada).map((x) => x.jugadas.join(" ")), ["Nf3 d5 g3"]);
  const h = new Chess();
  const apagon = [{ tipo: "marca", marca: "inicio" }].concat(jugadas(["e4", "c5"], false, h), [{ tipo: "marca", marca: "encendido" }],
    cambios("8/8/8/8/8/8/8/8 w - - 0 1", h.fen(), false), jugadas(["Nf3", "d6"], false, h));
  igual("se apagó a media partida: al encender vuelve a contar lo que tiene encima y la partida sigue", L.partidasDeMemoria(Chess, apagon).map((x) => x.jugadas.join(" ")), ["e4 c5 Nf3 d6"]);
  const k = new Chess();
  const salto = [{ tipo: "marca", marca: "inicio" }].concat(jugadas(["e4", "e5"], false, k));
  const antesDelSalto = k.fen();
  ["Nf3", "Nc6", "Bb5"].forEach((m) => k.move(m));
  salto.push(...cambios(antesDelSalto, k.fen(), false), ...jugadas(["a6"], false, k));
  const rs = L.partidasDeMemoria(Chess, salto)[0];
  const fin = new Chess(); (rs ? rs.jugadas : []).forEach((m) => fin.move(m));
  igual("tres jugadas que el tablero vio de golpe se rehacen, la partida sigue, y dice que el orden puede no ser ese (Ab5 antes de Cf3 también llega)",
    [fin.fen().split(" ")[0], rs && rs.jugadas.length, rs && rs.rehechas, rs && rs.dudoso], [k.fen().split(" ")[0], 6, 3, true]);
  const m1 = new Chess(), m2 = new Chess();
  const sinMarca = [{ tipo: "marca", marca: "inicio" }].concat(jugadas(["e4", "e5"], false, m1), cambios(m1.fen(), m2.fen(), false), jugadas(["d4"], false, m2));
  igual("si el tablero no deja la marca de posición inicial, la partida nueva empieza igual al armar las piezas", L.partidasDeMemoria(Chess, sinMarca).map((x) => x.jugadas.join(" ")), ["e4 e5", "d4"]);
  igual("sin jugadas (solo armaron las piezas), no hay partida", L.partidasDeMemoria(Chess, [{ tipo: "marca", marca: "inicio" }]), []);
}

// Las piezas como las ve un tablero de verdad (lo describe DGT): lo nuevo
// antes que lo viejo, la dama que pasa por las casillas del medio, la pieza
// comida que nunca se ve vacía, el enroque que empieza por la torre; y las
// consultas que llegan cuando sea, también a mitad de una jugada.
function eventosDesordenados(mv, r) {
  const ev = [];
  const pz = (casilla, codigo) => ev.push({ tipo: "pieza", casilla: T.campo(casilla), pieza: codigo });
  const PZ = { p: 1, r: 2, n: 3, b: 4, k: 5, q: 6 };
  const cod = (color, tipo) => PZ[tipo] + (color === "w" ? 0 : 6);
  const f = mv.flags;
  if (f.includes("k") || f.includes("q")) {
    const fila = mv.color === "w" ? "1" : "8";
    const [rd, rh] = f.includes("k") ? ["h" + fila, "f" + fila] : ["a" + fila, "d" + fila];
    pz(rd, 0); pz(rh, cod(mv.color, "r"));                 // primero la torre: parece una jugada entera
    if (r() < 0.5) ev.push({ corte: true });
    pz(mv.to, cod(mv.color, "k")); pz(mv.from, 0);
    return ev;
  }
  const propia = cod(mv.color, mv.promotion || mv.piece);
  if ("qrb".includes(mv.piece) && r() < 0.7) {
    // Pasa por las casillas del medio: cada una se ve ocupada y después vacía.
    const df = Math.sign(mv.to.charCodeAt(0) - mv.from.charCodeAt(0)), dr = Math.sign(mv.to[1] - mv.from[1]);
    let c = mv.from.charCodeAt(0) + df, fi = Number(mv.from[1]) + dr;
    let antes = mv.from;
    while (String.fromCharCode(c) + fi !== mv.to) {
      const sq = String.fromCharCode(c) + fi;
      pz(sq, propia); pz(antes, 0);
      if (r() < 0.15) ev.push({ corte: true });
      antes = sq; c += df; fi += dr;
    }
    pz(mv.to, propia); pz(antes, 0);
  } else {
    pz(mv.to, propia);                                     // lo nuevo antes que lo viejo
    if (r() < 0.2) ev.push({ corte: true });
    pz(mv.from, 0);
  }
  if (f.includes("e")) pz(mv.to[0] + mv.from[1], 0);
  return ev;
}

function pruebaDesorden() {
  console.log("\n=== Las piezas en el orden de un tablero de verdad ===");
  const r = azar(5);
  const malas = [];
  let jugadas = 0, cortes = 0;
  for (const [id, m] of Object.entries(MODELOS)) {
    const ch = new Chess();
    const lec = L.crearPartida(Chess);
    lec.tablero(T.volcado(ch.fen()).slice(3));
    let tanda = [];
    for (const san of m.jugadas) {
      const mv = ch.move(san);
      for (const e of eventosDesordenados(mv, r)) {
        if (e.corte) { lec.memoria(tanda); tanda = []; cortes += 1; continue; }
        tanda.push(e);
      }
      tanda.push({ tipo: "reloj", lado: mv.color === "w" ? "izquierda" : "derecha", segundos: 200 });
      if (r() < 0.6) { lec.memoria(tanda); tanda = []; }
      jugadas += 1;
    }
    lec.memoria(tanda);
    if (lec.jugadas().join(" ") !== ch.history().join(" ")) malas.push(id + " (" + lec.jugadas().length + "/" + ch.history().length + ")");
  }
  cierto("las 64 partidas (" + jugadas + " jugadas, " + cortes + " consultas a mitad de jugada): ninguna jugada a medio hacer queda anotada", !malas.length, malas.slice(0, 5).join(" | "));

  // Un enroque leído en dos consultas: Tf1 parece una jugada, después llega el rey.
  const lec = L.crearPartida(Chess);
  const ch = new Chess();
  lec.tablero(T.volcado(ch.fen()).slice(3));
  for (const s of ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"]) { const mv = ch.move(s); lec.memoria(T.cambiosDeJugada(mv).map((x) => ({ tipo: "pieza", casilla: x[3], pieza: x[4] }))); }
  const a = lec.memoria([{ tipo: "pieza", casilla: T.campo("h1"), pieza: 0 }, { tipo: "pieza", casilla: T.campo("f1"), pieza: 2 }]);
  const b = lec.memoria([{ tipo: "pieza", casilla: T.campo("e1"), pieza: 0 }, { tipo: "pieza", casilla: T.campo("g1"), pieza: 5 }]);
  igual("el enroque que empieza por la torre: primero parece Tf1, y con el rey se corrige a O-O", [a.nuevas, b.nuevas, b.atras, lec.jugadas().slice(-1)], [["Rf1"], ["O-O"], 1, ["O-O"]]);

  // Una jugada que se corrige: Cg5 y vuelve a f3 antes de soltar el reloj.
  const c = lec.memoria([{ tipo: "pieza", casilla: T.campo("f6"), pieza: 9 }, { tipo: "pieza", casilla: T.campo("g8"), pieza: 0 }]);
  const d = lec.memoria([{ tipo: "pieza", casilla: T.campo("g8"), pieza: 9 }, { tipo: "pieza", casilla: T.campo("f6"), pieza: 0 }]);
  igual("una jugada que se devuelve a su casilla se borra (vuelve atrás una)", [c.nuevas, d.atras, lec.jugadas().length], [["Nf6"], 1, 7]);

  // Las blancas del lado del conector: el tablero no da vuelta la numeración.
  const rot = L.crearPartida(Chess);
  const ch2 = new Chess();
  const girado = () => T.volcado(ch2.fen()).slice(3).reverse();
  rot.tablero(girado());
  for (const s of ["d4", "Nf6", "c4", "e6"]) { ch2.move(s); rot.tablero(girado()); }
  igual("con el tablero dado vuelta (blancas del lado del conector) se lee igual", [rot.rotado(), rot.jugadas()], [true, ["d4", "Nf6", "c4", "e6"]]);

  // Una partida corta y las piezas otra vez en la posición inicial: se armó
  // la siguiente, no es «deshacer todo».
  const corta = L.crearPartida(Chess);
  const chc = new Chess();
  corta.tablero(T.volcado(chc.fen()).slice(3));
  for (const s of ["e4", "e5"]) { chc.move(s); corta.tablero(T.volcado(chc.fen()).slice(3)); }
  igual("las piezas otra vez en la posición inicial no borran la partida (se armó la siguiente)", [corta.tablero(T.volcado(T.INICIAL).slice(3)).atras, corta.jugadas()], [0, ["e4", "e5"]]);

  // La jugada probable: qué se jugó según las piezas cuando no es ninguna jugada legal.
  const conPiezas = (sans, cambios) => {
    const ch = new Chess(); sans.forEach((s) => ch.move(s));
    const fen = ch.fen();
    for (const [sq, v] of Object.entries(cambios)) { ch.remove(sq); if (v) ch.put({ type: v.toLowerCase(), color: v === v.toUpperCase() ? "w" : "b" }, sq); }
    return L.jugadaProbable(Chess, fen, ch.fen().split(" ")[0]);
  };
  const AP = ["d4", "Nf6", "Nc3", "e6", "Bf4", "Nc6", "Nf3", "Bb4"];
  const jp = (x) => x && [x.jugada, x.legal, x.motivo, x.antes];
  igual("probable: el caballo clavado que se movió deja al rey en jaque", jp(conPiezas(AP, { c3: null, e4: "N" })), ["Cc3-e4", false, "deja a su propio rey en jaque", null]);
  igual("probable: las negras jugaron fuera de turno", jp(conPiezas(AP, { b4: null, e7: "b" })), ["Ab4-e7", false, "le tocaba a las blancas", null]);
  igual("probable: el rey dos casillas para adelante no se mueve así", jp(conPiezas(["e4", "e5"], { e1: null, e3: "K" })), ["Re1-e3", false, "el rey no se mueve así", null]);
  igual("probable: una jugada buena (Cf3) y después la ilegal", jp(conPiezas(["e4", "e5"], { g1: null, f3: "N", e5: null, e4: "p" })), ["e5xe4", false, "el peón no se mueve así", "Cf3"]);
  igual("probable: el enroque con el rey en jaque",
    jp(conPiezas(["e4", "e5", "Nf3", "Nc6", "Bc4", "Bb4", "c3", "Qe7", "d3", "Qxe4+"], { e1: null, h1: null, g1: "K", f1: "R" })).slice(0, 2), ["O-O", false]);
  igual("probable: la coronación que no es legal la lee como coronación",
    jp(L.jugadaProbable(Chess, "4k3/P7/8/8/8/8/8/4K3 b - - 0 1", "Q3k3/8/8/8/8/8/8/4K3")), ["a7-a8=D", false, "le tocaba a las negras", null]);
  igual("probable: una pieza que falta se dice tal cual", conPiezas(AP, { d4: null }).texto, "Según las piezas, falta un peón blanco en d4: ¿se cayó o la levantaron?");
  cierto("probable: el texto dice la jugada, por qué y el artículo de las Leyes", /^Según las piezas, las blancas jugaron Cc3-e4 \(el caballo de c3 a e4\): es ilegal, porque deja a su propio rey en jaque \(Leyes de la FIDE, art\. 3\.9\.2\)\.$/.test(conPiezas(AP, { c3: null, e4: "N" }).texto), conPiezas(AP, { c3: null, e4: "N" }).texto);
  const art = (x) => x && [x.motivo, x.articulo];
  igual("ilegal: el alfil que salta por encima de un peón (art. 3.5), no «no se mueve así»", art(conPiezas(["e4", "e5"], { c1: null, g5: "B" })),
    ["el alfil no puede saltar por encima de otra pieza", "3.5"]);
  igual("ilegal: la torre que se mueve en diagonal no salta: no se mueve así (art. 3.3)", art(conPiezas(["e4", "e5"], { a1: null, b3: "R" })), ["la torre no se mueve así", "3.3"]);
  igual("ilegal: la pieza que cae sobre una propia (art. 3.1)", art(conPiezas(["e4", "e5"], { b1: null, d2: "N" })), ["cae sobre una pieza de su propio color", "3.1"]);
  igual("ilegal: el caballo, el peón y el rey, cada uno con su artículo", [
    art(conPiezas(["e4", "e5"], { g1: null, g3: "N" }))[1], art(conPiezas(["e4", "e5"], { a2: null, a5: "P" }))[1], art(conPiezas(["e4", "e5"], { e1: null, e3: "K" }))[1]], ["3.6", "3.7", "3.8.1"]);
  igual("ilegal: fuera de turno sola no cita artículo (es de quién juega, no de cómo se mueve)", art(conPiezas(AP, { e6: null, e5: "p" })), ["le tocaba a las blancas", null]);
  const jpIl = conPiezas(AP, { c3: null, e4: "N" });
  cierto("ilegal: con la sanción aparte (art. 7.5: dos minutos, uno en blitz, la segunda pierde), no dentro del texto corto",
    /^Si ya apretó el reloj, es una jugada ilegal completada \(art\. 7\.5\): se vuelve a la posición de antes .*dos minutos más \(uno en blitz\).*pierde la partida .*Lo decide el árbitro\.$/.test(jpIl.sancion) && !jpIl.texto.includes("7.5"), jpIl.sancion);
  igual("legal o una pieza que falta: sin sanción", [conPiezas(AP, { d4: null }).sancion, conPiezas(["e4", "e5"], { g1: null, f3: "N" }).sancion], [null, null]);
  igual("probable: sin diferencias, nada", conPiezas(AP, {}), null);

  const nueva = L.crearPartida(Chess);
  nueva.tablero(T.volcado("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1").slice(3));
  igual("una partida empieza solo desde la posición inicial: con otra, espera", [nueva.rotado(), nueva.jugadas()], [null, []]);

  // El reloj: cuál lado es de las blancas se deduce de la primera jugada.
  const rl = L.crearPartida(Chess);
  const ch3 = new Chess();
  rl.tablero(T.volcado(ch3.fen()).slice(3));
  ch3.move("e4");
  rl.tablero(T.volcado(ch3.fen()).slice(3));
  rl.reloj(L.leerReloj(T.bwtime({ izquierda: 297, derecha: 300, turno: "izquierda", corriendo: true })));
  igual("las blancas jugaron y corre el reloj de la izquierda: las blancas están a la derecha, con 5:00", [rl.blancasA(), rl.tiempos()], ["derecha", [300]]);
  rl.ponerResultado("1-0");
  igual("el resultado que marca el árbitro va al final del PGN", rl.texto(), "1. e4 { [%clk 0:05:00] } 1-0");

  // Antes de la primera jugada: el reloj que ponen a correr es el de las
  // blancas, y se muestra (y se transmite) desde ese momento.
  const antes = L.crearPartida(Chess);
  const ch4 = new Chess();
  antes.tablero(T.volcado(ch4.fen()).slice(3));
  antes.reloj(L.leerReloj(T.bwtime({ izquierda: 300, derecha: 300, corriendo: false })));
  igual("con el reloj parado antes de empezar, todavía no se sabe de qué lado juegan las blancas", antes.blancasA(), null);
  antes.reloj(L.leerReloj(T.bwtime({ izquierda: 298, derecha: 300, turno: "izquierda", corriendo: true })));
  igual("lo ponen a correr antes de la primera jugada: corre el de las blancas (izquierda), y ya se ve", [antes.blancasA(), antes.ultimoReloj().izquierda.segundos], ["izquierda", 298]);
  ch4.move("d4");
  antes.tablero(T.volcado(ch4.fen()).slice(3));
  antes.reloj(L.leerReloj(T.bwtime({ izquierda: 290, derecha: 300, turno: "izquierda", corriendo: true })));
  igual("las blancas jugaron pero no apretaron: sigue corriendo su reloj, y no se toma como el de las negras", [antes.blancasA(), antes.tiempos()], ["izquierda", [null]]);
  antes.reloj(L.leerReloj(T.bwtime({ izquierda: 289, derecha: 299, turno: "derecha", corriendo: true })));
  igual("al apretar, corre el de las negras: las blancas quedan a la izquierda, con su tiempo en la jugada", [antes.blancasA(), antes.tiempos(), antes.guardar().blancasA], ["izquierda", [289], "izquierda"]);

  // El reloj detenido: ¿terminó ahí? Lo que se mueve después (análisis) se puede quitar.
  const fin = L.crearPartida(Chess);
  const ch5 = new Chess();
  const poner5 = (san) => { ch5.move(san); fin.tablero(T.volcado(ch5.fen()).slice(3)); };
  fin.tablero(T.volcado(ch5.fen()).slice(3));
  const corre5 = (corriendo, extra) => fin.reloj(L.leerReloj(T.bwtime(Object.assign({ izquierda: 280, derecha: 270, turno: corriendo ? "derecha" : null, corriendo }, extra || {}))));
  corre5(true); poner5("e4"); poner5("e5");
  corre5(true);
  igual("con el reloj corriendo no hay parada", fin.parado(), null);
  corre5(false);
  const pa = fin.parado();
  igual("al detener el reloj se anota en qué jugada (después de 1… e5), sin jugadas después", [pa && pa.jugadas, pa && pa.despues], [2, 0]);
  poner5("Nf3"); poner5("Nc6");
  igual("lo que se mueve con el reloj detenido se cuenta como «después» (posible análisis)", [fin.jugadas().length, fin.parado().despues], [4, 2]);
  fin.terminarEn(fin.parado().jugadas);
  igual("«Terminó ahí»: la partida queda en 1… e5, cerrada y sin parada pendiente", [fin.jugadas(), fin.cerrada(), fin.parado(), fin.fen().split(" ")[0]], [["e4", "e5"], true, null, "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR"]);
  fin.tablero(T.volcado(ch5.fen()).slice(3));
  igual("cerrada, al volver a leer el tablero con el análisis encima (Cf3 y Cc6) no se vuelve a sumar", fin.jugadas(), ["e4", "e5"]);
  poner5("Bb5");
  igual("cerrada, lo que se mueva después no se anota ni la deja «trabada»", [fin.jugadas().length, fin.trabadaDesde(), fin.jugadaProbable()], [2, null, null]);
  igual("el PGN termina en la jugada donde se detuvo el reloj", fin.texto(), "1. e4 e5 *");
  const g5 = fin.guardar();
  igual("al guardar queda cerrada, y al recargar sigue cerrada (no vuelve a sumar el análisis del tablero)", [g5.cerrada, (() => { const r = L.crearPartida(Chess, { guardada: g5 }); r.tablero(T.volcado(ch5.fen()).slice(3)); return [r.cerrada(), r.jugadas()]; })()], [true, [true, ["e4", "e5"]]]);
  const re5 = L.crearPartida(Chess, { guardada: g5 });
  const ch6 = new Chess(); ["e4", "e5", "Nf3"].forEach((x) => ch6.move(x));
  re5.tablero(T.volcado(ch6.fen()).slice(3));
  re5.reabrir();
  igual("«Volver a abrir»: se vuelve a anotar lo que tiene el tablero", [re5.cerrada(), re5.jugadas()], [false, ["e4", "e5", "Nf3"]]);

  const pausa = L.crearPartida(Chess);
  const ch7 = new Chess();
  pausa.tablero(T.volcado(ch7.fen()).slice(3));
  ch7.move("d4"); pausa.tablero(T.volcado(ch7.fen()).slice(3));
  const r7 = (corriendo, extra) => pausa.reloj(L.leerReloj(T.bwtime(Object.assign({ izquierda: 290, derecha: 300, turno: corriendo ? "derecha" : null, corriendo }, extra || {}))));
  r7(false);
  igual("una pausa (el árbitro detiene el reloj) también se anota…", !!pausa.parado(), true);
  r7(true);
  igual("…y al volver a correr el reloj se olvida: era una pausa", pausa.parado(), null);
  r7(false); pausa.seguir();
  igual("«Siguen jugando» la quita", pausa.parado(), null);
  r7(false);
  igual("y no se vuelve a preguntar mientras el reloj siga detenido", pausa.parado(), null);
  r7(true); r7(false);
  igual("hasta que el reloj corre y se vuelve a detener", !!pausa.parado(), true);
  const band = L.crearPartida(Chess);
  const ch8 = new Chess();
  band.tablero(T.volcado(ch8.fen()).slice(3));
  ch8.move("c4"); band.tablero(T.volcado(ch8.fen()).slice(3));
  band.reloj(L.leerReloj(T.bwtime({ izquierda: 0, derecha: 30, corriendo: false, bandera: "izquierda" })));
  igual("el reloj detenido por la bandera no es una parada (eso es el aviso de la bandera)", [band.parado(), !!band.bandera()], [null, true]);

  // A mano: el tablero no cuenta y las jugadas se anotan en la pantalla (en español o en inglés).
  const mano = L.crearPartida(Chess);
  const ch9 = new Chess();
  mano.tablero(T.volcado(ch9.fen()).slice(3));
  ch9.move("e4"); mano.tablero(T.volcado(ch9.fen()).slice(3));
  igual("sin «a mano» no se puede anotar en la pantalla", mano.jugarAMano("e5"), null);
  mano.ponerAMano(true);
  igual("a mano: «e5», «Cf3» (en español), «Nc6» (en inglés) y una ilegal que no entra", [mano.jugarAMano("e5"), mano.jugarAMano("Cf3"), mano.jugarAMano("Nc6"), mano.jugarAMano("Dh5+"), mano.jugarAMano("Ab5")], ["e5", "Nf3", "Nc6", null, "Bb5"]);
  mano.tablero(T.volcado(ch9.fen()).slice(3));
  igual("el tablero (que se quedó en 1. e4) no cuenta: ni borra lo anotado ni la deja «trabada»", [mano.jugadas(), mano.trabadaDesde(), mano.jugadaProbable()], [["e4", "e5", "Nf3", "Nc6", "Bb5"], null, null]);
  igual("«Quitar la última» quita Ab5", [mano.quitarUltima(), mano.jugadas().length], ["Bb5", 4]);
  igual("la línea de tiempo dice de dónde salió cada jugada", mano.linea().map((x) => x.origen).join(""), "tmmm");
  const gm = mano.guardar();
  const mano2 = L.crearPartida(Chess, { guardada: gm });
  igual("al recargar sigue a mano, con sus jugadas y su origen", [mano2.aMano(), mano2.jugadas(), mano2.linea().map((x) => x.origen).join("")], [true, ["e4", "e5", "Nf3", "Nc6"], "tmmm"]);
  ["e5", "Nf3", "Nc6"].forEach((x) => ch9.move(x));
  mano.tablero(T.volcado(ch9.fen()).slice(3));
  mano.ponerAMano(false);
  ch9.move("Bc4"); mano.tablero(T.volcado(ch9.fen()).slice(3));
  igual("al volver al tablero (ya arreglado, con la misma posición) sigue solo", [mano.aMano(), mano.jugadas()], [false, ["e4", "e5", "Nf3", "Nc6", "Bc4"]]);

  // Jugadas rehechas: el tablero vuelve de un corte con varias jugadas que no vio.
  const corte = L.crearPartida(Chess);
  const chA = new Chess();
  corte.tablero(T.volcado(chA.fen()).slice(3));
  chA.move("d4"); corte.tablero(T.volcado(chA.fen()).slice(3));
  ["d5", "c4", "e6", "Nc3", "Nf6"].forEach((x) => chA.move(x));
  corte.tablero(T.volcado(chA.fen()).slice(3));
  igual("cinco jugadas sin ver: revisar no las encuentra (busca 1 o 2) y queda sin coincidir", corte.jugadas(), ["d4"]);
  const t0 = Date.now();
  const rh = corte.rehacer();
  const ms = Date.now() - t0;
  igual("«rehacer» encuentra las cinco (llega a la misma posición), marcadas como rehechas", [rh && rh.jugadas.slice().sort(), corte.fen().split(" ")[0], corte.linea().map((x) => x.origen).join("")], [["Nc3", "Nf6", "c4", "d5", "e6"], chA.fen().split(" ")[0], "trrrrr"]);
  cierto("y en poco tiempo (menos de 2 s)", ms < 2000, ms + " ms");
  igual("hay otros órdenes posibles (Cf6 antes de e6…): lo dice, para que el árbitro lo revise", rh && rh.dudoso, true);
  const corte2 = L.crearPartida(Chess);
  const chB = new Chess();
  corte2.tablero(T.volcado(chB.fen()).slice(3));
  chB.move("e4"); corte2.tablero(T.volcado(chB.fen()).slice(3));
  ["e5", "Qh5", "Nc6", "Bc4", "Nf6", "Qxf7#"].forEach((x) => chB.move(x));
  corte2.tablero(T.volcado(chB.fen()).slice(3));
  const rh2 = corte2.rehacer();
  igual("seis jugadas que terminan en mate: se rehacen y el resultado sale solo", [rh2 && rh2.jugadas.length, corte2.resultado()], [6, "1-0"]);
  const corte3 = L.crearPartida(Chess);
  const chC = new Chess();
  corte3.tablero(T.volcado(chC.fen()).slice(3));
  chC.move("e4"); corte3.tablero(T.volcado(chC.fen()).slice(3));
  corte3.tablero(T.volcado("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1".replace("4P3/8", "4P3/2N5").replace("RNBQKBNR b", "R1BQKBNR b").replace("PPPP1PPP/R1BQKBNR", "PPPP1PPP/R1BQKBNR")).slice(3));
  igual("si no hay jugadas legales que lleguen (una pieza mal puesta), no inventa nada", [corte3.rehacer(), corte3.jugadas()], [null, ["e4"]]);
  // Con el reloj: le toca a quien tiene el reloj corriendo. Tres jugadas rehechas dejarían el turno a las negras.
  const corte4 = L.crearPartida(Chess);
  const chD = new Chess();
  corte4.tablero(T.volcado(chD.fen()).slice(3));
  chD.move("e4"); corte4.tablero(T.volcado(chD.fen()).slice(3));
  corte4.reloj(L.leerReloj(T.bwtime({ izquierda: 298, derecha: 300, turno: "derecha", corriendo: true })));   // corre el de las negras: las blancas a la izquierda
  ["e5", "Nf3", "Nc6"].forEach((x) => chD.move(x));
  corte4.tablero(T.volcado(chD.fen()).slice(3));
  corte4.reloj(L.leerReloj(T.bwtime({ izquierda: 290, derecha: 295, turno: "derecha", corriendo: true })));   // pero corre el de las negras, y ahí les toca a las blancas
  igual("si el reloj no cuadra con quién juega después, no se rehace (algo está mal puesto)", corte4.rehacer(), null);
  corte4.reloj(L.leerReloj(T.bwtime({ izquierda: 290, derecha: 295, turno: "izquierda", corriendo: true })));
  igual("con el reloj de las blancas corriendo, sí", corte4.rehacer() && corte4.jugadas().length, 4);
}

// ------------------------------------------------------------ la página

function clienteFalso() {
  return `window.SUPABASE_URL="https://falso.supabase.co";window.SUPABASE_ANON_KEY="x";
window.sb={auth:{getSession:()=>Promise.resolve({data:{session:{user:{id:"a"},access_token:"t"}}}),getUser:()=>Promise.resolve({data:{user:{id:"a"}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
from:(t)=>{let fila=null,nueva=null,borrar=false;const q={upsert(x){fila=x;return q},insert(x){nueva=x;return q},delete(){borrar=true;return q},select(){return q},eq(){return q},lte(){return q},gte(){return q},maybeSingle(){return q},single(){return q},then(r){if(t==="pareo_dgt_publico"){if(borrar){localStorage.removeItem("prueba-publico");window.__publicoBorrado=(window.__publicoBorrado||0)+1}else if(fila){localStorage.setItem("prueba-publico",JSON.stringify(Object.assign({},fila,{actualizado:new Date().toISOString()})));(window.__publico=window.__publico||[]).push(fila)}const g=localStorage.getItem("prueba-publico");return Promise.resolve({data:borrar||fila?null:(g?JSON.parse(g):null),error:null}).then(r)}if(t==="centroamericano_asignaciones")return Promise.resolve({data:window.__asignaciones||[],error:null}).then(r);if(t==="centroamericano_avisos"){(window.__avisos=window.__avisos||[]).push(nueva);return Promise.resolve({data:null,error:null}).then(r)}if(t!=="pareo_dgt_respaldo")return Promise.resolve({data:null,error:null}).then(r);if(fila){if(window.__nubeFalla)return Promise.resolve({data:null,error:{message:"sin internet"}}).then(r);const g=Object.assign({},fila,{actualizado:new Date().toISOString()});localStorage.setItem("prueba-nube",JSON.stringify(g));window.__subidasNube=(window.__subidasNube||0)+1;return Promise.resolve({data:g,error:null}).then(r)}const g=localStorage.getItem("prueba-nube");return Promise.resolve({data:g?JSON.parse(g):null,error:null}).then(r)}};return q},
functions:{invoke:(n,o)=>{(window.__invocar=window.__invocar||[]).push({n,body:o&&o.body});const e=window.__invocarError;if(e&&!(o&&o.body&&o.body.accion==="push_llave")){window.__invocarError=null;return Promise.resolve({data:null,error:{message:"409",context:{json:()=>Promise.resolve({ok:false,error:e})}}})}return Promise.resolve({data:o&&o.body&&o.body.accion==="push_llave"?{ok:true,llave:"AQIDBA"}:{ok:true},error:null})}},
rpc:(n)=>({then(r){if(n!=="tengo_herramienta")(window.__rpcs=window.__rpcs||[]).push(n);return Promise.resolve({data:n==="tengo_herramienta"?true:null,error:null}).then(r)}}),
channel:()=>({on(){return this},subscribe(){return this},track(){return Promise.resolve()},presenceState:()=>({})}),removeChannel(){}};`;
}

// Dos categorías (Sub-12 y Abierto), cada una un torneo de chess-results con
// su ronda 1 ya leída y creada en Lichess, y un puerto COM con tres tableros
// virtuales en cadena (los de la página). Con «prueba-fens», los tableros
// arrancan donde quedaron (como uno de verdad después de recargar la página).
function preparar() {
  const j = (no, nombre) => ({ no, nombre, elo: 1800 + no });
  const pareo = (cat, n, mesas) => ({ torneo: cat, fecha: "2026.10.30", ronda: n, mesas: Array.from({ length: mesas }, (_, i) => ({ mesa: i + 1, blancas: j(i * 2 + 1, cat + " R" + n + " blancas " + (i + 1)), negras: j(i * 2 + 2, cat + " R" + n + " negras " + (i + 1)) })) });
  if (!localStorage.getItem("pareo-dgt")) {
    localStorage.setItem("pareo-dgt", JSON.stringify({ torneos: [
      { tnr: "111", nombre: "Sub-12", mesas: "", lichess: { id: "torneoA", url: "x" }, ultima: { ronda: 1 }, rondas: { 1: { firma: "1:1/Sub-12 R1 blancas 1-2/Sub-12 R1 negras 1|2:3/Sub-12 R1 blancas 2-4/Sub-12 R1 negras 2", pareo: pareo("Sub-12", 1, 2), lichess: { id: "rondaA01", url: "x" }, empujada: true } } },
      { tnr: "222", nombre: "Abierto", mesas: "", lichess: { id: "torneoB", url: "x" }, ultima: { ronda: 1 }, rondas: { 1: { firma: "1:1/Abierto R1 blancas 1-2/Abierto R1 negras 1", pareo: pareo("Abierto", 1, 1), lichess: { id: "rondaB01", url: "x" }, empujada: true } } },
    ] }));
  }
  sessionStorage.setItem("pareo-dgt-token", "lip_prueba");
  window.__pareo = pareo;
  // En document y desde antes que la página: así el puerto de mentira ya
  // existe cuando la sección 5 pregunta por los puertos permitidos.
  document.addEventListener("DOMContentLoaded", () => {
    const fens = JSON.parse(localStorage.getItem("prueba-fens") || "[]");
    const tabs = [10001, 10002, 10003].map((n, i) => DgtTablero.crear({ serie: String(n), fen: fens[i], reloj: { izquierda: 300, derecha: 300, turno: null } }));
    window.__tabs = tabs;
    let ctl;
    const puerto = {
      readable: new ReadableStream({ start(c) { ctl = c; } }),
      writable: new WritableStream({ write(chunk) {
        let resp = [];
        // window.__mudos: los tableros que no contestan (un cable cortado).
        for (const t of tabs) if (!(window.__mudos || []).includes(Number(t.serie))) resp.push(...t.recibir(Array.from(chunk)));
        if (chunk[0] === 0x87 && chunk[1] === 0 && chunk[2] === 0 && resp.length > 1) resp = [resp[0]];   // chocan: llega uno
        for (const m of resp) setTimeout(() => ctl.enqueue(Uint8Array.from(m)), 2);
      } }),
      // Con __abrirFalla, lo que dice Windows cuando otro programa lo tiene.
      // Registra cada apertura (con sus opciones). Con __fallaAntesDeLeer = n, las
      // próximas n aperturas dan un `readable` que falla al leer, sin un byte
      // (lo que pasó con el puerto de la página: NetworkError de entrada).
      open: (opc) => {
        (window.__aperturas = window.__aperturas || []).push(opc || null);
        if (window.__abrirFalla) return (window.__abrirFalla = false, Promise.reject(Object.assign(new Error("Failed to execute 'open' on 'SerialPort': Failed to open serial port."), { name: "NetworkError" })));
        if (window.__fallaAntesDeLeer > 0) {
          window.__fallaAntesDeLeer -= 1;
          puerto.readable = new ReadableStream({ start(c) { c.error(new DOMException("Fallo al leer", "NetworkError")); } });
          return Promise.resolve();
        }
        puerto.readable = new ReadableStream({ start(c) { ctl = c; } });
        return Promise.resolve();
      },
      close: () => Promise.resolve(), setSignals: () => Promise.resolve(), getInfo: () => ({ usbProductId: 1 }),
    };
    // Como Chrome cuando se le llena el búfer de lectura: la lectura de ahora
    // falla y el puerto trae otro `readable` (pasó con la primera cadena de verdad).
    window.__romperLectura = () => {
      const viejo = ctl;
      puerto.readable = new ReadableStream({ start(c) { ctl = c; } });
      viejo.error(new DOMException("Buffer overrun", "BufferOverrunError"));
    };
    // Con permiso ya dado (después del primer «Conectar un puerto»), Chrome lo
    // devuelve en getPorts() al recargar. Es USB: trae usbVendorId.
    puerto.getInfo = () => ({ usbVendorId: 0x0403, usbProductId: 0x6001 });
    puerto.forget = () => { localStorage.removeItem("prueba-permiso"); return Promise.resolve(); };
    Object.defineProperty(navigator, "serial", { value: {
      requestPort: () => { localStorage.setItem("prueba-permiso", "1"); return Promise.resolve(puerto); },
      getPorts: () => Promise.resolve(localStorage.getItem("prueba-permiso") ? [puerto] : []),
    }, configurable: true });
    // Jugar en el tablero i (como alguien de verdad: mueve y aprieta el reloj).
    window.__jugar = (i, san, segundos) => {
      const t = tabs[i];
      t.chess = t.chess || new Chess(t.fen());
      const mv = t.chess.move(san);
      const lado = mv.color === "w" ? "izquierda" : "derecha";
      t.reloj[lado] -= segundos;
      t.jugar(mv, t.chess.fen());
      t.apretar(lado);
    };
    // Volver a armar las piezas en la posición inicial y el reloj en 5:00.
    window.__armar = (i) => { tabs[i].chess = new Chess(); tabs[i].ponerFen(DgtTablero.INICIAL); tabs[i].reloj = { izquierda: 300, derecha: 300, turno: null }; };
    window.__guardarFens = () => localStorage.setItem("prueba-fens", JSON.stringify(tabs.map((t) => t.fen())));
  });
}

async function pruebaPagina(browser) {
  console.log("\n=== pareo-dgt.html: Transmitir sin LiveChess, dos categorías ===");
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const p = await ctx.newPage();
  const errores = [];
  const empujados = {};                     // id de la ronda en Lichess → lo último que recibió
  const publicada = { 111: 1, 222: 1 };     // la última ronda de cada categoría en chess-results
  const anotados = {};                      // «tnr|ronda» → { mesa: "1 - 0" }: lo que el árbitro anotó en chess-results
  let sinInternet = false;                  // chess-results y Lichess no contestan
  const sinPartidas = {};                   // tnr → true: chess-results contesta, pero sin ninguna partida en ninguna ronda
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", async (r) => {
    if (sinInternet && /functions\/v1/.test(r.request().url())) return r.abort("internetdisconnected");
    const b = JSON.parse(r.request().postData() || "{}");
    if (/functions\/v1\/pareo-dgt/.test(r.request().url())) {
      if (b.accion === "lichess") {
        const m = b.ruta.match(/^\/broadcast\/(torneo[AB])\/new$/);
        const id = m ? "ronda" + m[1].slice(-1) + "02" : "x";
        return r.fulfill({ contentType: "application/json", body: JSON.stringify({ status: 200, datos: { round: { id, url: "https://lichess.org/broadcast/-/-/" + id } } }) });
      }
      const cat = b.tnr === "111" ? "Sub-12" : "Abierto";
      const n = b.rd || publicada[b.tnr];
      const pareo = await p.evaluate(([c, n, m]) => window.__pareo(c, n, m), [cat, n, b.tnr === "111" ? 2 : 1]);
      for (const m of pareo.mesas) m.resultado = (anotados[b.tnr + "|" + n] || {})[m.mesa] || "";
      if (sinPartidas[b.tnr]) pareo.mesas = [];
      return r.fulfill({ contentType: "application/json", body: JSON.stringify(Object.assign(pareo, { leido_en: new Date().toISOString() })) });
    }
    return r.fulfill({ contentType: "application/json", body: "{}" });
  });
  await p.route("https://lichess.org/**", (r) => {
    if (sinInternet) return r.abort("internetdisconnected");
    const u = r.request().url();
    if (/\/api\/account$/.test(u)) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "oscar", username: "Oscar" }) });
    const m = u.match(/\/api\/broadcast\/round\/(\w+)\/push$/);
    if (m) { empujados[m[1]] = r.request().postData(); return r.fulfill({ contentType: "application/json", body: "{}" }); }
    return r.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  await p.addInitScript(preparar);
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));

  const fila = (i, col) => p.textContent("#directo-tableros tr:nth-child(" + i + ") td:nth-child(" + col + ")");
  const esperarFila = (i, col, re) => p.waitForFunction(([i, col, re]) => new RegExp(re).test(document.querySelector("#directo-tableros tr:nth-child(" + i + ") td:nth-child(" + col + ")").textContent), [i, col, re], { timeout: 15000 });
  const esperarEmpuje = (id, re) => p.waitForFunction(() => true).then(async () => { for (let k = 0; k < 60; k++) { if (new RegExp(re).test(empujados[id] || "")) return true; await p.waitForTimeout(250); } return false; });

  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 15000 });
  igual("encuentra los tres tableros de la cadena", await p.$$eval("#directo-tableros th", (t) => t.map((x) => x.textContent)), ["10001", "10002", "10003"]);
  cierto("y al conectar el puerto empieza a vigilar chess-results, para que las rondas lleguen solas", /Vigilando/.test(await p.textContent("#vigilar-estado")));

  // La configuración inicial: del 10001 al 10002 a Sub-12 desde la mesa 1, y el 10003 al Abierto.
  // El tramo por número va plegado: lo fácil es recorrer la sala (más abajo).
  await p.click("#directo-por-numero summary");
  await p.fill("#directo-desde", "1");
  await p.fill("#directo-hasta", "2");
  await p.click("#btn-directo-asignar");
  igual("un tramo con números de mesa en vez de los del tablero: dice cuáles son los de verdad",
    await p.textContent("#directo-asignar-error"),
    "No hay tableros conectados entre el 1 y el 2. Se usa el número de cada tablero, el de la columna «Tablero»: los tuyos son 10001, 10002, 10003. Si no lo sabes, usa «Empezar a recorrer».");
  await p.fill("#directo-desde", "10001");
  await p.fill("#directo-hasta", "10002");
  await p.selectOption("#directo-categoria", "111");
  await p.fill("#directo-mesa1", "1");
  await p.click("#btn-directo-asignar");
  await p.selectOption("#directo-tableros tr:nth-child(3) select[aria-label^='Categoría']", "222");
  igual("«Asignar»: el 10001 y el 10002 a Sub-12, mesas 1 y 2; el 10003 al Abierto, mesa 1",
    [await p.$$eval("#directo-tableros select[aria-label^='Categoría']", (s) => s.map((x) => x.value)), await p.$$eval("#directo-tableros input[aria-label^='Mesa']", (s) => s.map((x) => x.value))],
    [["111", "111", "222"], ["1", "2", "1"]]);
  cierto("y cada fila dice quién juega en esa mesa y en qué ronda", /Sub-12 R1 blancas 2 – Sub-12 R1 negras 2 \(ronda 1\)/.test(await fila(2, 4)), await fila(2, 4));

  await p.evaluate(() => { window.__jugar(0, "e4", 3); window.__jugar(0, "c5", 4); window.__jugar(2, "d4", 2); });
  await esperarFila(1, 5, "2 · 1… c5");
  cierto("las jugadas de cada categoría van a su ronda en Lichess, con el reloj de cada jugada",
    (await esperarEmpuje("rondaA01", '\\[White "Sub-12 R1 blancas 1"\\][\\s\\S]*1\\. e4 \\{ \\[%clk 0:04:57\\] \\} c5 \\{ \\[%clk 0:04:56\\] \\}')) &&
    (await esperarEmpuje("rondaB01", '\\[White "Abierto R1 blancas 1"\\][\\s\\S]*1\\. d4 \\{ \\[%clk 0:04:58\\] \\}')), (empujados.rondaA01 || "").slice(0, 300));
  igual("cada categoría dice su ronda y cuándo subió", (await p.$$eval("#directo-categorias li > span", (l) => l.map((x) => x.textContent.replace(/: [\d:]+ [ap]\. m/, ": HORA")))), ["Sub-12: 2 tableros, ronda 1. Subido a Lichess: HORA.", "Abierto: 1 tablero, ronda 1. Subido a Lichess: HORA."]);

  // La mesa 1 de Sub-12 termina; la mesa 2 sigue jugando. Sale la ronda 2 de Sub-12.
  // Nadie marca el resultado en esta página: lo anota el árbitro en chess-results.
  await p.evaluate(() => window.__jugar(1, "e4", 2));
  await esperarFila(2, 5, "1 · 1. e4");
  // En chess-results: el árbitro anota el 1-0 de la mesa 1 de Sub-12 y empareja
  // la ronda 2; en el Abierto anota el 0-1 de su mesa 1 (sin ronda nueva).
  anotados["111|1"] = { 1: "1 - 0" };
  anotados["222|1"] = { 1: "0 - 1" };
  publicada[111] = 2;
  await p.click("#btn-revisar");
  await esperarFila(1, 4, "Sub-12 R2 blancas 1 – Sub-12 R2 negras 1 \\(ronda 2\\)");
  cierto("sale la ronda 2: el 1-0 que anotó el árbitro en chess-results termina la partida, y el tablero toma solo a los jugadores nuevos de su mesa", true);
  await esperarFila(2, 4, "\\(ronda 1; termina y pasa a la 2\\)");
  cierto("el que sigue jugando termina primero la partida de la ronda 1", true);
  cierto("el Abierto, sin ronda nueva, sigue en la 1", /Abierto R1 blancas 1 .*\(ronda 1\)$/.test(await fila(3, 4)), await fila(3, 4));
  await p.waitForFunction(() => document.querySelector("#directo-tableros tr:nth-child(3) select[aria-label^='Resultado']").value === "0-1", null, { timeout: 15000 });
  cierto("y el 0-1 que anotó el árbitro en chess-results aparece solo en su fila", true);
  cierto("y llega solo a Lichess", await esperarEmpuje("rondaB01", '\\[Result "0-1"\\][\\s\\S]*1\\. d4 \\{ \\[%clk 0:04:58\\] \\} 0-1'), (empujados.rondaB01 || "").slice(0, 400));

  await p.evaluate(() => { window.__armar(0); window.__jugar(0, "Nf3", 5); window.__jugar(1, "e5", 6); });
  cierto("la partida nueva va a la ronda 2 de Lichess, con los nombres nuevos",
    await esperarEmpuje("rondaA02", '\\[White "Sub-12 R2 blancas 1"\\][\\s\\S]*1\\. Nf3 \\{ \\[%clk 0:04:55\\] \\}'), (empujados.rondaA02 || "").slice(0, 300));
  cierto("y la ronda 1 sigue entera en Lichess: la partida terminada (1-0) y la que se sigue jugando",
    await esperarEmpuje("rondaA01", '\\[Result "1-0"\\][\\s\\S]*c5 \\{ \\[%clk 0:04:56\\] \\} 1-0[\\s\\S]*\\[White "Sub-12 R1 blancas 2"\\][\\s\\S]*1\\. e4 \\{ \\[%clk 0:04:58\\] \\} e5 \\{ \\[%clk 0:04:54\\] \\}'), (empujados.rondaA01 || "").slice(0, 600));
  await p.evaluate(() => window.__armar(1));
  await esperarFila(2, 4, "Sub-12 R2 blancas 2 – Sub-12 R2 negras 2 \\(ronda 2\\)");
  cierto("al volver a armar las piezas, ese tablero también pasa a la ronda 2", true);

  // Recargar la página no pierde nada: la configuración y las partidas quedan en la computadora.
  await p.evaluate(() => window.__guardarFens());
  await p.waitForTimeout(500);
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));
  // Sin tocar «Conectar un puerto»: el puerto USB que ya tenía permiso se abre solo
  // (y vuelve a buscar sus tableros: unos segundos).
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  await esperarFila(1, 5, "1 · 1. Cf3");
  igual("después de recargar, sin tocar nada: el puerto se conecta solo, cada tablero en su categoría y su mesa, y la partida sigue donde iba",
    [await p.$$eval("#directo-tableros select[aria-label^='Categoría']", (s) => s.map((x) => x.value)), (await fila(1, 4)).trim(), (await fila(1, 5)).trim()],
    [["111", "111", "222"], "Sub-12 R2 blancas 1 – Sub-12 R2 negras 1 (ronda 2)", "1 · 1. Cf3"]);
  await p.evaluate(() => window.__jugar(0, "d5", 4));
  cierto("y lo que se juega después llega a Lichess con lo de antes",
    await esperarEmpuje("rondaA02", '1\\. Nf3 \\{ \\[%clk 0:04:55\\] \\} d5 \\{ \\[%clk 0:04:56\\] \\}'), (empujados.rondaA02 || "").slice(0, 300));

  // Se va internet: los tableros se siguen leyendo y nada se pierde. En el
  // Abierto la partida terminó (0-1), se arman las piezas y se empieza la
  // ronda 2, que la página todavía no puede leer de chess-results.
  sinInternet = true;
  publicada[222] = 2;
  await p.evaluate(() => { window.__jugar(0, "c4", 3); window.__armar(2); window.__jugar(2, "e4", 2); window.__jugar(2, "c5", 3); });
  await esperarFila(1, 5, "3 · 2\\. c4");
  await p.click("#btn-revisar");
  await p.waitForTimeout(4000);
  cierto("sin internet: los tableros se siguen leyendo, y el del Abierto espera en la ronda 1 (no sabe que salió la 2)", /\(ronda 1\)$/.test(await fila(3, 4)), await fila(3, 4));
  cierto("y a Lichess no llegó nada nuevo", !/c4/.test(empujados.rondaA02 || "") && !empujados.rondaB02);

  // Vuelve internet: la ronda 2 del Abierto se lee y se crea en Lichess, y la
  // partida que se empezó sin conexión llega entera, desde la primera jugada.
  sinInternet = false;
  await p.click("#btn-revisar");
  await esperarFila(3, 4, "Abierto R2 blancas 1 – Abierto R2 negras 1 \\(ronda 2\\)");
  cierto("vuelve internet: la partida que se empezó sin conexión queda en la ronda 2, desde la primera jugada",
    /2 · 1… c5/.test(await fila(3, 5)), await fila(3, 5));
  cierto("y llega entera a la ronda 2 de Lichess, con el reloj de cada jugada",
    await esperarEmpuje("rondaB02", '\\[White "Abierto R2 blancas 1"\\][\\s\\S]*1\\. e4 \\{ \\[%clk 0:04:58\\] \\} c5 \\{ \\[%clk 0:04:57\\] \\}'), (empujados.rondaB02 || "").slice(0, 400));
  // (Al recargar, el reloj del tablero virtual volvió a 5:00: la c4 queda con 4:57.)
  cierto("y lo que se jugó sin internet en Sub-12 también llega",
    await esperarEmpuje("rondaA02", '1\\. Nf3 \\{ \\[%clk 0:04:55\\] \\} d5 \\{ \\[%clk 0:04:56\\] \\} 2\\. c4 \\{ \\[%clk 0:04:57\\] \\}'), (empujados.rondaA02 || "").slice(0, 400));
  igual("y el Abierto de la ronda 1 sigue con su 0-1 en Lichess", /\[Result "0-1"\]/.test(empujados.rondaB01 || ""), true);

  // Una partida que se juega sin que la página sepa la ronda (chess-results
  // contesta, pero sin ninguna partida): se guarda igual, sigue después de
  // recargar y pasa entera a su ronda cuando llega. El 19/12/2026 se perdió así
  // la ronda 2 de «Jaque en Pijamas II»: solo estaba en la memoria de la pestaña.
  publicada[222] = 3;
  sinPartidas[222] = true;
  await p.click("#btn-revisar");
  await p.waitForTimeout(1500);
  await p.selectOption("#directo-tableros tr:nth-child(3) select[aria-label^='Resultado']", "1-0");
  await esperarFila(3, 4, "^Esperando la ronda$");
  await p.evaluate(() => { window.__armar(2); window.__jugar(2, "e4", 2); window.__jugar(2, "e5", 3); });
  await esperarFila(3, 5, "2 · 1… e5");
  await p.waitForFunction(() => /"e5/.test(JSON.stringify(JSON.parse(localStorage.getItem("pareo-dgt-directo")).sinRonda || {})), null, { timeout: 10000 });
  cierto("sin saber la ronda, la partida se guarda en la computadora igual", true);
  await p.evaluate(() => window.__guardarFens());
  await p.waitForTimeout(500);
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  await esperarFila(3, 5, "2 · 1… e5");
  igual("después de recargar, sigue con sus jugadas, esperando la ronda", (await fila(3, 4)).trim(), "Esperando la ronda");
  sinPartidas[222] = false;
  await p.click("#btn-revisar");
  await esperarFila(3, 4, "Abierto R3 blancas 1 – Abierto R3 negras 1 \\(ronda 3\\)");
  cierto("cuando llega la ronda, la partida pasa a ella con sus jugadas", /2 · 1… e5/.test(await fila(3, 5)), await fila(3, 5));
  cierto("y llega entera a Lichess, con los nombres de esa ronda",
    await esperarEmpuje("rondaB02", '\\[White "Abierto R3 blancas 1"\\][\\s\\S]*1\\. e4 \\{ \\[%clk [\\d:]+\\] \\} e5'), (empujados.rondaB02 || "").slice(0, 400));
  igual("y ya no queda como partida sin ronda", await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("pareo-dgt-directo")).sinRonda || {})), []);

  // El resultado con los reyes en el centro (congresillo del Metropolitano
  // 2026): los dos en casillas blancas (e4 y d5), 1-0; en negras (d4 y e5),
  // 0-1. Quietos unos segundos; y el rey en e4 no abre «¿cuál es este tablero?».
  const resultadoFila3 = () => p.$eval("#directo-tableros tr:nth-child(3) select[aria-label^='Resultado']", (x) => x.value);
  await p.evaluate(() => window.__tabs[2].ponerFen("8/pp6/8/3k4/4K3/8/PP6/8"));
  await p.waitForTimeout(1000);
  igual("con los reyes recién puestos en el centro, todavía nada (tienen que quedarse quietos)", await resultadoFila3(), "*");
  await p.waitForFunction(() => document.querySelector("#directo-tableros tr:nth-child(3) select[aria-label^='Resultado']").value === "1-0", null, { timeout: 15000 });
  cierto("los dos reyes en casillas blancas (e4 y d5), quietos: ganan blancas, anotado en su fila", true);
  cierto("queda en la bitácora", /Tablero 10003 \(Abierto, mesa 1\): reyes en el centro, 1-0\./.test(await p.textContent("#bitacora")));
  igual("el rey en e4 del resultado no abre «¿cuál es este tablero?»", await p.evaluate(() => document.getElementById("directo-rey-panel").checkVisibility()), false);
  cierto("y el 1-0 llega a Lichess, con las jugadas de la partida",
    await esperarEmpuje("rondaB02", '\\[White "Abierto R3 blancas 1"\\][\\s\\S]*\\[Result "1-0"\\][\\s\\S]*1\\. e4 \\{[^}]*\\} e5 \\{[^}]*\\} 1-0'), (empujados.rondaB02 || "").slice(0, 400));
  await p.evaluate(() => window.__tabs[2].ponerFen("8/pp6/8/4k3/3K4/8/PP6/8"));
  await p.waitForFunction(() => document.querySelector("#directo-tableros tr:nth-child(3) select[aria-label^='Resultado']").value === "0-1", null, { timeout: 15000 });
  cierto("los dos en casillas negras (d4 y e5): ganan negras", true);
  await p.evaluate(() => window.__tabs[2].ponerFen("8/pp6/8/3k4/3K4/8/PP6/8"));
  await p.waitForFunction(() => document.querySelector("#directo-tableros tr:nth-child(3) select[aria-label^='Resultado']").value === "1/2-1/2", null, { timeout: 15000 });
  cierto("uno en cada color (d4 y d5): tablas", true);

  // Una mesa de una categoría, un tablero.
  await p.fill("#directo-tableros tr:nth-child(2) input[aria-label^='Mesa']", "1");
  await p.press("#directo-tableros tr:nth-child(2) input[aria-label^='Mesa']", "Enter");
  await p.dispatchEvent("#directo-tableros tr:nth-child(2) input[aria-label^='Mesa']", "change");
  igual("si un tablero toma la mesa de otro de su categoría, el otro la suelta",
    await p.evaluate(() => JSON.parse(localStorage.getItem("pareo-dgt-directo")).asignadas), { 10002: { tnr: "111", mesa: 1 }, 10003: { tnr: "222", mesa: 1 } });
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

// Los avisos de la sala, «¿Cuál es este tablero?», la bandera y el PGN de la
// ronda: un solo tablero con categoría y mesa, y dos sin nada.
async function pruebaSala(browser) {
  console.log("\n=== pareo-dgt.html: los avisos de la sala ===");
  const ctx = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await p.route("https://lichess.org/**", (r) => /\/api\/account$/.test(r.request().url())
    ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "oscar", username: "Oscar" }) })
    : r.fulfill({ contentType: "application/json", body: "{}" }));
  await p.addInitScript(() => { window.PAREO_DGT_TRABADA_MS = 1500; window.PAREO_DGT_REHACER_MS = 1000; });
  await p.addInitScript(preparar);
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));
  await p.evaluate(() => { window.__abrirFalla = true; });
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.getElementById("directo-error").textContent !== "");
  const ocupado = await p.textContent("#directo-error");
  cierto("un puerto que tiene otro programa: dice qué revisar (LiveChess, otra pestaña, el tablero virtual, el cable)",
    /^No se pudo abrir ese puerto: otro programa lo tiene abierto\. Revisa, en este orden: que LiveChess esté cerrado del todo .*otra pestaña.*tablero virtual.*cable USB.*\(Detalle: Failed to execute 'open' on 'SerialPort': Failed to open serial port\.\)$/.test(ocupado), ocupado);
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  igual("al volver a intentar, se conecta y el error se borra", await p.textContent("#directo-error"), "");
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.getElementById("directo-error").textContent !== "");
  igual("y el mismo puerto otra vez: ya está conectado", await p.textContent("#directo-error"), "Ese puerto ya está conectado aquí.");
  // Se rompe la lectura (el búfer de Chrome lleno): todo lo que sigue en esta
  // prueba lee los tableros, así que si no se recupera, falla todo.
  await p.evaluate(() => window.__romperLectura());
  await p.waitForTimeout(1500);
  const [reg] = await Promise.all([p.waitForEvent("download"), p.click("#directo-puertos button:has-text('Bajar el registro')")]);
  const textoReg = fs.readFileSync(await reg.path(), "utf8");
  cierto("«Bajar el registro» baja lo que fue y vino por el cable (el ping general y la respuesta del 10001)",
    reg.suggestedFilename() === "registro-puerto-1-usb.txt" && /→ 87 00 00 07/.test(textoReg) && /← 87 00 06 4e 11/.test(textoReg), reg.suggestedFilename() + " " + textoReg.slice(0, 400));
  const trasError = textoReg.split("\n").slice(textoReg.split("\n").findIndex((l) => /! BufferOverrunError \(se sigue leyendo\)/.test(l)));
  cierto("si la lectura falla (el búfer de Chrome lleno), se anota y se sigue leyendo",
    /! BufferOverrunError/.test(trasError[0] || "") && trasError.slice(1).some((l) => / ← /.test(l)), trasError.slice(0, 4).join(" | "));
  await p.selectOption("#directo-tableros tr:nth-child(1) select[aria-label^='Categoría']", "111");
  const avisos = () => p.$$eval("#directo-alertas li", (l) => l.map((x) => x.textContent));
  const esperarAviso = (re) => p.waitForFunction((re) => [...document.querySelectorAll("#directo-alertas li")].some((x) => new RegExp(re).test(x.textContent)), re, { timeout: 20000 });

  await esperarAviso("la mesa 2 no tiene tablero");
  const a1 = await avisos();
  cierto("las mesas de la ronda sin tablero conectado se avisan (no se transmiten)", a1.some((x) => x === "Sub-12, ronda 1: la mesa 2 no tiene tablero conectado: no se transmite."), a1.join(" | "));
  cierto("y los tableros sin categoría ni mesa", a1.some((x) => x === "Sin categoría ni mesa: los tableros 10002, 10003."), a1.join(" | "));

  await p.check("#directo-sonido");
  igual("«Avisar con un sonido» suena una vez para que se oiga cómo es", await p.evaluate(() => window.__sonidosDirecto), 1);

  // ¿Cuál es este tablero? Se levanta una pieza del 10002 y su fila se marca.
  await p.click("#btn-directo-cual");
  igual("«¿Cuál es este tablero?» queda apretado", await p.getAttribute("#btn-directo-cual", "aria-pressed"), "true");
  await p.evaluate(() => window.__jugar(1, "e4", 2));
  await p.waitForFunction(() => document.querySelector("#directo-tableros tr:nth-child(2)").dataset.marcada === "si", null, { timeout: 15000 });
  igual("se levanta una pieza de un tablero y su fila se marca, con su número",
    [await p.textContent("#directo-cual-texto"), await p.evaluate(() => document.activeElement && document.activeElement.getAttribute("aria-label"))],
    ["Es el tablero 10002, todavía sin categoría ni mesa.", "Categoría del tablero 10002"]);
  await p.click("#btn-directo-cual");

  // Una pieza mal puesta: el caballo de b1 aparece en d4 después de 1. e4.
  await p.evaluate(() => { window.__jugar(0, "e4", 2); });
  await p.waitForFunction(() => /1 · 1\. e4/.test(document.querySelector("#directo-tableros tr:nth-child(1) td:nth-child(5)").textContent), null, { timeout: 15000 });
  await p.evaluate(() => { const t = window.__tabs[0]; t.ponerFen("rnbqkbnr/pppppppp/8/8/3NP3/8/PPPP1PPP/R1BQKBNR b KQkq - 0 1"); });
  await esperarAviso("Tablero 10001 .*no coincide con ninguna jugada");
  const trabada = (await avisos()).find((x) => /10001/.test(x) && /no coincide/.test(x)) || "";
  cierto("una pieza mal puesta: al rato se avisa qué tablero y qué casillas no cuadran",
    /^Atención: Tablero 10001 \(Sub-12, mesa 1\): hace \d+ s que no coincide con ninguna jugada\. Según las piezas, las blancas jugaron Cb1-d4 \(el caballo de b1 a d4\): es ilegal, porque le tocaba a las negras, y además el caballo no se mueve así \(Leyes de la FIDE, art\. 3\.6\)\. d4: en el tablero un caballo blanco, en la partida nada; b1: en el tablero nada, en la partida un caballo blanco\. ¿Una pieza mal puesta o una jugada ilegal\? Si ya apretó el reloj, es una jugada ilegal completada \(art\. 7\.5\).* Lo decide el árbitro\.$/.test(trabada), trabada);
  igual("y suena (una vez por aviso nuevo)", await p.evaluate(() => window.__sonidosDirecto), 2);

  // Lo que tiene encima ahora: el ratón sobre el número muestra las piezas de
  // verdad (el caballo en d4), no la partida anotada (el caballo en b1).
  const vista = () => p.evaluate(() => {
    const v = document.getElementById("directo-vista");
    const hay = (c) => !!(v && v.querySelector(".cine-sq[data-square='" + c + "'] span"));
    return [!!v && v.checkVisibility(), v ? v.querySelector("p").textContent : "", v ? v.querySelectorAll(".cine-sq").length : 0, hay("d4"), hay("b1"), hay("e4"), hay("e2"),
      document.querySelector("#directo-tableros tr:nth-child(1) th button").getAttribute("aria-expanded")];
  });
  await p.hover("#directo-tableros tr:nth-child(1) th button");
  igual("el ratón sobre el número del tablero muestra lo que tiene encima ahora (el caballo en d4, b1 vacía)", await vista(),
    [true, "Tablero 10001, ahora", 64, true, false, true, false, "true"]);
  cierto("y en palabras, para el lector de pantalla", /caballo en d4/.test(await p.textContent("#directo-vista .sr-only")), await p.textContent("#directo-vista .sr-only"));

  await p.evaluate(() => { const t = window.__tabs[0]; t.ponerFen("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"); });
  await p.waitForFunction(() => ![...document.querySelectorAll("#directo-alertas li")].some((x) => /no coincide/.test(x.textContent)), null, { timeout: 15000 });
  cierto("al volver la pieza a su casilla, el aviso se va solo", true);
  await p.waitForFunction(() => !!document.querySelector("#directo-vista .cine-sq[data-square='b1'] span"), null, { timeout: 15000 });
  igual("con la vista abierta, la pieza que vuelve a b1 se ve en el momento", (await vista()).slice(3, 5), [false, true]);
  await p.mouse.move(0, 0);
  igual("al sacar el ratón se cierra", [(await vista())[0], (await vista())[7]], [false, "false"]);
  await p.focus("#directo-tableros tr:nth-child(1) th button");
  igual("con Tab también se abre", (await vista())[0], true);
  await p.keyboard.press("Escape");
  igual("y Escape la cierra", (await vista())[0], false);

  // La mesa del árbitro: el panel con la mesa elegida, el estado de cada
  // tablero (escrito, no solo de color) y los filtros de la lista.
  const detalle = () => p.evaluate(() => {
    const $ = (id) => document.getElementById(id);
    const tab = $("directo-detalle-tablero");
    return { titulo: $("directo-detalle-titulo").textContent, estado: $("directo-detalle-estado").textContent, ronda: $("directo-detalle-ronda").textContent,
      blancas: $("directo-detalle-blancas").textContent, negras: $("directo-detalle-negras").textContent, relojes: [$("directo-detalle-reloj-b").textContent, $("directo-detalle-reloj-n").textContent],
      vista: $("directo-detalle-vista").textContent, casillas: tab.querySelectorAll(".cine-sq").length, ultima: [...tab.querySelectorAll(".cine-sq-ultima")].map((x) => x.dataset.square).sort(),
      d4: !!tab.querySelector(".cine-sq[data-square='d4'] span"), aviso: $("directo-detalle-aviso").checkVisibility() ? $("directo-detalle-aviso").textContent : "",
      jugadas: $("directo-detalle-jugadas").textContent, visible: $("directo-detalle-cuerpo").checkVisibility() };
  });
  const estados = () => p.$$eval("#directo-tableros tr", (l) => l.map((tr) => tr.querySelector("th").textContent + ":" + tr.querySelector("td:nth-child(7)").textContent));
  const visibles = () => p.$$eval("#directo-tableros tr", (l) => l.filter((tr) => tr.checkVisibility()).map((tr) => tr.querySelector("th").textContent));
  const cuentas = () => p.$$eval("[data-filtro]", (l) => l.map((b) => b.dataset.filtro + " " + b.querySelector("[data-cuenta]").textContent + (b.getAttribute("aria-pressed") === "true" ? "*" : "")));
  igual("el tablero que se encontró con «¿Cuál es este tablero?» quedó en el panel", (await detalle()).titulo, "Tablero 10002");
  await p.click("#directo-tableros tr:nth-child(3) td:nth-child(4)");
  igual("tocar la fila (fuera de sus campos) la lleva al panel", [(await detalle()).titulo, (await detalle()).estado], ["Tablero 10003", "Sin mesa"]);
  await p.click("#directo-tableros tr:nth-child(1) th button");
  const d1 = await detalle();
  igual("tocar el número de un tablero muestra su mesa: jugadores, reloj, la partida con la última jugada y las jugadas",
    [d1.visible, d1.titulo, d1.estado, d1.ronda, d1.blancas, d1.negras, d1.vista, d1.casillas, d1.ultima, d1.jugadas, d1.aviso],
    [true, "Mesa 1 · Tablero 10001", "En juego", "Sub-12, ronda 1", "♔ Sub-12 R1 blancas 1", "♔ Sub-12 R1 negras 1".replace("♔", "♚"), "La partida", 64, ["e2", "e4"], "1. e4", ""]);
  cierto("con el reloj de cada uno", d1.relojes.every((x) => /^\d+:\d\d$/.test(x)), d1.relojes.join(" · "));
  cierto("y la mesa elegida se marca en la lista", await p.evaluate(() => document.querySelector("#directo-tableros tr:nth-child(1) th button").getAttribute("aria-current") === "true" && document.querySelector("#directo-tableros tr:nth-child(3) th button").getAttribute("aria-current") === "false"), "");
  igual("cada tablero dice su estado en la lista", await estados(), ["10001:En juego", "10002:Sin mesa", "10003:Sin mesa"]);

  await p.evaluate(() => { const t = window.__tabs[0]; t.ponerFen("rnbqkbnr/pppppppp/8/8/3NP3/8/PPPP1PPP/R1BQKBNR b KQkq - 0 1"); });
  await esperarAviso("Tablero 10001 .*no coincide con ninguna jugada");
  await p.waitForFunction(() => document.getElementById("directo-detalle-estado").textContent === "Revisar", null, { timeout: 15000 });
  const d2 = await detalle();
  igual("algo que no cuadra: el panel dice «Revisar», muestra lo que tiene encima (el caballo en d4) y explica qué casillas no cuadran",
    [d2.estado, d2.vista, d2.d4, /^Atención: hace \d+ s que no coincide con ninguna jugada\. Según las piezas, las blancas jugaron Cb1-d4 \(el caballo de b1 a d4\): es ilegal, porque le tocaba a las negras, y además el caballo no se mueve así \(Leyes de la FIDE, art\. 3\.6\)\. d4: en el tablero un caballo blanco/.test(d2.aviso)], ["Revisar", "Lo que tiene encima ahora", true, true]);
  igual("y en la lista, con las cuentas de cada filtro", [await estados(), await cuentas()],
    [["10001:Revisar", "10002:Sin mesa", "10003:Sin mesa"], ["todos 3*", "revisar 1", "sin-senal 0", "sin-mesa 2", "en-juego 0", "terminada 0"]]);
  await p.click("[data-filtro='revisar']");
  igual("el filtro «Revisar» deja solo lo que hay que ir a mirar", await visibles(), ["10001"]);
  await p.click("[data-filtro='en-juego']");
  igual("un filtro sin tableros lo dice", [await visibles(), await p.textContent("#directo-tableros-vacio")], [[], "Ningún tablero en «En juego»."]);
  await p.click("[data-filtro='todos']");
  igual("y «Todos» los vuelve a mostrar", await visibles(), ["10001", "10002", "10003"]);
  // El contraste se mide (WCAG AA, 4,5:1) contra el fondo de verdad, en claro y en oscuro:
  // los estados de la lista (Revisar, Sin mesa), el del panel, los jugadores, el reloj, el aviso y las jugadas.
  const contrastes = () => p.evaluate(() => {
    const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const fondo = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c.length < 4 || c[3] > 0.5)) return c; } return [255, 255, 255]; };
    const razon = (el) => { const a = lum(rgb(getComputedStyle(el).color)), b = lum(fondo(el)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
    const els = [...document.querySelectorAll("#directo-tableros td:nth-child(7) span, #directo-detalle-estado, #directo-detalle-blancas, #directo-detalle-reloj-b, #directo-detalle-aviso, #directo-detalle-jugadas, #directo-detalle-ronda, [data-filtro]")];
    return els.filter((e) => e.checkVisibility()).map((e) => [e.id || e.dataset.filtro || e.textContent, Math.round(razon(e) * 10) / 10]).filter(([, r]) => r < 4.5);
  });
  igual("todo lo nuevo se lee bien en claro (4,5:1 o más)", await contrastes(), []);
  await p.evaluate(() => document.documentElement.classList.add("dark"));
  igual("y en oscuro", await contrastes(), []);
  await p.evaluate(() => document.documentElement.classList.remove("dark"));
  await p.evaluate(() => { const t = window.__tabs[0]; t.ponerFen("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"); });
  await p.waitForFunction(() => document.getElementById("directo-detalle-estado").textContent === "En juego", null, { timeout: 15000 });
  igual("al volver la pieza, el panel vuelve a la partida", [(await detalle()).vista, (await detalle()).aviso], ["La partida", ""]);

  // El reloj detenido y una jugada de análisis después: ¿terminó ahí?
  const DESPUES_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
  const analizar = (san) => p.evaluate(([san]) => { const t = window.__tabs[0]; const c = new Chess(t.fen()); const mv = c.move(san); t.jugar(mv, c.fen()); }, [san]);
  await p.evaluate(() => { const r = window.__tabs[0].reloj; r.corriendo = false; r.turno = null; });
  await p.waitForTimeout(1500);   // el reloj se lee cada 3 vueltas: que se lea detenido antes de mover (en la sala pasan segundos)
  await analizar("e5");
  await esperarAviso("Tablero 10001 .*el reloj se detuvo después de 1\\. e4 y desde entonces se movió 1 jugada \\(e5\\)");
  const botones = (sel) => p.$$eval(sel + " button", (l) => l.filter((b) => b.checkVisibility()).map((b) => b.textContent));
  igual("el aviso dice dónde se detuvo el reloj y qué se movió después, con sus dos botones, también en el panel de la mesa",
    [(await avisos()).find((x) => /se detuvo/.test(x)).replace(/Terminó en.*$/, ""), await botones("#directo-alertas"), await botones("#directo-detalle-acciones")],
    ["Atención: Tablero 10001 (Sub-12, mesa 1): el reloj se detuvo después de 1. e4 y desde entonces se movió 1 jugada (e5): ¿son de análisis? ¿Terminó la partida ahí? Si terminó, lo que se mueva después no va a la transmisión.",
      ["Terminó en 1. e4", "Siguen jugando"], ["Terminó en 1. e4", "Siguen jugando"]]);
  igual("en la lista dice «Revisar»", (await estados())[0], "10001:Revisar");
  await p.click("#directo-alertas button:has-text('Terminó en 1. e4')");
  await p.waitForFunction(() => document.getElementById("directo-detalle-estado").textContent === "Terminada", null, { timeout: 15000 });
  const d3 = await detalle();
  igual("«Terminó en 1. e4»: se quita la e5, la partida queda «Terminada» y el aviso se va; el foco vuelve al tablero",
    [d3.jugadas, (await avisos()).some((x) => /se detuvo/.test(x)), await p.evaluate(() => document.activeElement === document.querySelector("#directo-tableros tr:nth-child(1) th button")), await botones("#directo-detalle-acciones")],
    ["1. e4 (terminó aquí: lo que se mueva después no cuenta)", false, true, ["Volver a abrir la partida"]]);
  await analizar("Nf3");
  await p.waitForTimeout(2500);
  igual("lo que se mueva después no se anota ni avisa «no coincide» (PAREO_DGT_TRABADA_MS es 1,5 s en la prueba)",
    [(await detalle()).jugadas.startsWith("1. e4 ("), (await avisos()).some((x) => /10001/.test(x))], [true, false]);
  // Se vuelve a abrir (para el resto de la prueba): el tablero otra vez en 1. e4 y el reloj corriendo.
  await p.evaluate((fen) => { const t = window.__tabs[0]; t.ponerFen(fen); t.reloj.corriendo = true; t.reloj.turno = "derecha"; }, DESPUES_E4);
  await p.waitForTimeout(1500);   // que el tablero acomodado se lea antes de volver a abrir (si no, se anotan e5 y Cf3 del análisis)
  await p.click("#directo-detalle-acciones button:has-text('Volver a abrir la partida')");
  await p.waitForFunction(() => document.getElementById("directo-detalle-estado").textContent === "En juego", null, { timeout: 15000 });
  igual("«Volver a abrir la partida» la deja otra vez en juego", (await detalle()).jugadas, "1. e4");

  // La bandera de las negras del 10002 (las blancas jugaron 1. e4 a la izquierda).
  await p.evaluate(() => { window.__tabs[1].reloj.bandera = "derecha"; });
  await esperarAviso("cayó la bandera");
  cierto("la bandera que cae se avisa, con el color, y el resultado queda para el árbitro",
    (await avisos()).includes("Atención: Tablero 10002 (sin mesa): cayó la bandera de las negras. El resultado lo decide el árbitro."), (await avisos()).join(" | "));

  // El PGN de la ronda, para chess-results.
  const [descarga] = await Promise.all([p.waitForEvent("download"), p.click("#directo-categorias button:has-text('PGN de la ronda 1')")]);
  const pgn = fs.readFileSync(await descarga.path(), "utf8");
  cierto("«PGN de la ronda 1» baja las partidas de la ronda, con su pareo, para chess-results",
    descarga.suggestedFilename() === "sub-12-ronda-1-partidas.pgn" && /\[White "Sub-12 R1 blancas 1"\][\s\S]*1\. e4 \{ \[%clk 0:04:58\] \}/.test(pgn), descarga.suggestedFilename() + " " + pgn.slice(0, 300));

  // La sala en el proyector: otra ventana que pinta esta página.
  const [ventana] = await Promise.all([ctx.waitForEvent("page"), p.click("#btn-directo-sala")]);
  ventana.on("pageerror", (e) => errores.push("proyector: " + e));
  await ventana.waitForFunction(() => document.querySelectorAll("#sala-mesas article").length === 1, null, { timeout: 10000 });
  const tarjeta = () => ventana.$$eval("#sala-mesas article", (l) => l.map((a) => [a.querySelector("h2").textContent, ...[...a.querySelectorAll(".jug")].map((j) => j.textContent), a.querySelector(".ult").textContent, a.querySelector(".aviso").textContent, a.querySelectorAll(".cine-sq").length, a.querySelectorAll(".cine-sq-ultima").length].join(" | ")));
  const t1 = (await tarjeta())[0];
  cierto("«Proyectar la sala» abre otra ventana con cada mesa: categoría, mesa, ronda, nombres, reloj, última jugada y su tablero",
    /^Sub-12 · Mesa 1 · Ronda 1 \| ♔ Sub-12 R1 blancas 1\d+:\d\d \| ♚ Sub-12 R1 negras 1\d+:\d\d \| Última: 1\. e4 \|  \| 64 \| 2$/.test(t1), t1);
  igual("la ventana tiene título y la página dice dónde quedó", [await ventana.title(), await p.textContent("#directo-sala-texto")],
    ["La sala · Pareo para DGT", "La sala está abierta en otra ventana: llévala al proyector y pon pantalla completa (F11)."]);
  await ventana.waitForFunction(() => getComputedStyle(document.querySelector(".cine-sq-clara")).backgroundColor !== "rgba(0, 0, 0, 0)", null, { timeout: 10000 }).catch(() => {});
  const casilla = await ventana.$eval(".cine-sq-clara", (c) => getComputedStyle(c).backgroundColor);
  cierto("las casillas se ven con color (la hoja de estilos llegó a la ventana)", casilla && casilla !== "rgba(0, 0, 0, 0)", casilla);
  await p.fill("#directo-tableros tr:nth-child(2) input[aria-label^='Mesa']", "2");
  await p.selectOption("#directo-tableros tr:nth-child(2) select[aria-label^='Categoría']", "111");
  await ventana.waitForFunction(() => document.querySelectorAll("#sala-mesas article").length === 2, null, { timeout: 10000 });
  // La tarjeta aparece antes que su reloj y su aviso: se espera a que esté
  // completa (en una máquina lenta, leerla enseguida la encontraba a medias).
  await ventana.waitForFunction(() => { const a = document.querySelectorAll("#sala-mesas article")[1]; return a && a.querySelector(".aviso").textContent.trim() !== ""; }, null, { timeout: 10000 }).catch(() => {});
  const t2 = (await tarjeta())[1];
  // Su partida de la ronda empieza de cero: espera la posición inicial.
  cierto("al darle mesa a otro tablero aparece solo, en su orden, y dice que cayó la bandera",
    /^Sub-12 · Mesa 2 · Ronda 1 \| ♔ Sub-12 R1 blancas 2.* \| Por empezar \| Cayó la bandera \| 64 \| 0$/.test(t2), t2);
  await p.evaluate(() => window.__jugar(0, "e5", 3));
  await ventana.waitForFunction(() => /1… e5/.test(document.querySelector("#sala-mesas article .ult").textContent), null, { timeout: 15000 });
  cierto("la jugada nueva llega a la ventana sola", true);
  await ventana.close();
  await p.waitForFunction(() => document.getElementById("directo-sala-texto").textContent === "", null, { timeout: 10000 });
  cierto("al cerrar la ventana, la página lo nota", true);

  // El rey en e4: el árbitro lo pone en la mesa, la pantalla dice qué tablero
  // es y ahí mismo se le da la categoría y la mesa.
  // Suena aunque «Avisar con un sonido» esté apagado: es lo que se pidió.
  await p.uncheck("#directo-sonido");
  const panelVisible = () => p.evaluate(() => document.getElementById("directo-rey-panel").checkVisibility());
  const sonidosAntes = await p.evaluate(() => window.__sonidosDirecto);
  await p.evaluate(() => window.__tabs[2].ponerFen("8/8/8/8/4K3/8/8/8 w - - 0 1"));
  await p.waitForFunction(() => document.getElementById("directo-rey-panel").checkVisibility(), null, { timeout: 15000 });
  await p.waitForTimeout(500);
  igual("un rey en e4: en grande, qué tablero es y cómo está, su fila marcada y dos pitidos",
    [await p.textContent("#directo-rey-titulo"), await p.textContent("#directo-rey-ahora"), await p.evaluate(() => document.querySelector("#directo-tableros tr:nth-child(3)").dataset.marcada), (await p.evaluate(() => window.__sonidosDirecto)) - sonidosAntes],
    ["Tablero 10003", "Todavía sin categoría ni mesa.", "si", 2]);
  await p.waitForTimeout(1500);
  igual("mientras el rey sigue ahí, no vuelve a sonar", (await p.evaluate(() => window.__sonidosDirecto)) - sonidosAntes, 2);
  cierto("y no es un aviso de «partida trabada» (PAREO_DGT_TRABADA_MS es 1,5 s en la prueba)", !(await avisos()).some((x) => /10003/.test(x) && /no coincide/.test(x)), (await avisos()).join(" | "));
  igual("el foco va a la categoría, y la sugiere: la última que se usó (Sub-12)", [await p.evaluate(() => document.activeElement.id), await p.inputValue("#directo-rey-cat")], ["directo-rey-cat", "111"]);
  igual("y la mesa, la siguiente libre de esa categoría (la 1 y la 2 ya tienen tablero)", await p.inputValue("#directo-rey-mesa"), "3");
  await p.selectOption("#directo-rey-cat", "222");
  igual("al cambiar de categoría, la mesa libre de esa (el Abierto no tiene ninguna)", await p.inputValue("#directo-rey-mesa"), "1");
  await p.selectOption("#directo-rey-cat", "111");
  await p.click("#directo-rey-form button[type=submit]");
  await p.waitForFunction(() => /Guardado/.test(document.getElementById("directo-rey-listo").textContent));
  igual("«Guardar»: el tablero queda en Sub-12, mesa 3, también en su fila",
    [await p.textContent("#directo-rey-ahora"), await p.inputValue("#directo-tableros tr:nth-child(3) select[aria-label^='Categoría']"), await p.inputValue("#directo-tableros tr:nth-child(3) input[aria-label^='Mesa']")],
    ["Ahora: Sub-12, mesa 3.", "111", "3"]);
  await p.waitForFunction(() => !document.getElementById("directo-rey-panel").checkVisibility(), null, { timeout: 6000 });
  cierto("y el panel se cierra solo, listo para el siguiente tablero", true);
  await p.evaluate(() => window.__tabs[2].ponerFen("8/8/8/8/8/8/8/8 w - - 0 1"));
  await p.evaluate(() => window.__tabs[2].ponerFen("8/8/8/8/4K3/8/8/8 w - - 0 1"));
  await p.waitForFunction(() => document.getElementById("directo-rey-panel").checkVisibility(), null, { timeout: 15000 });
  igual("quitar el rey y volver a ponerlo lo muestra otra vez, con lo que ya tiene", [await p.textContent("#directo-rey-ahora"), await p.inputValue("#directo-rey-mesa")], ["Ahora: Sub-12, mesa 3.", "3"]);
  await p.keyboard.press("Escape");
  cierto("Escape lo cierra", !(await panelVisible()));
  await p.evaluate(() => window.__tabs[2].ponerFen("8/8/8/8/8/8/8/8 w - - 0 1"));
  await p.uncheck("#directo-rey");
  await p.evaluate(() => window.__tabs[2].ponerFen("8/8/8/8/4K3/8/8/8 w - - 0 1"));
  await p.waitForTimeout(2000);
  cierto("con la opción apagada, el rey en e4 no avisa", !(await panelVisible()));
  await p.check("#directo-rey");
  await p.fill("#directo-casilla-rey", "d5");
  await p.press("#directo-casilla-rey", "Tab");
  await p.evaluate(() => window.__tabs[2].ponerFen("8/8/8/3k4/8/8/8/8 w - - 0 1"));
  await p.waitForFunction(() => document.getElementById("directo-rey-panel").checkVisibility(), null, { timeout: 15000 });
  igual("se puede elegir otra casilla (d5), y también vale el rey negro", await p.textContent("#directo-rey-titulo"), "Tablero 10003");
  await p.click("#directo-rey-cerrar");
  await p.fill("#directo-casilla-rey", "e4");
  await p.press("#directo-casilla-rey", "Tab");

  // Recorrer la sala: elegir el torneo y la mesa, y poner un rey en e4 en
  // cada tablero, en orden de mesa, sin volver a la computadora.
  const recPanel = () => p.evaluate(() => document.getElementById("directo-recorrer-panel").checkVisibility());
  const rec = (id) => p.textContent("#directo-recorrer-" + id);
  const fila3 = async () => [await p.inputValue("#directo-tableros tr:nth-child(3) select[aria-label^='Categoría']"), await p.inputValue("#directo-tableros tr:nth-child(3) input[aria-label^='Mesa']")];
  igual("los textos dicen la casilla elegida", await p.$$eval("[data-casilla-rey]", (l) => l.map((x) => x.textContent)), ["e4", "e4"]);
  await p.evaluate(() => window.__tabs[2].ponerFen("8/8/8/8/4K3/8/8/8 w - - 0 1"));
  await p.waitForFunction(() => document.getElementById("directo-rey-panel").checkVisibility(), null, { timeout: 15000 });
  await p.click("#directo-rey-cerrar");
  await p.uncheck("#directo-rey");
  await p.selectOption("#directo-recorrer-cat", "222");
  igual("al elegir el torneo, sugiere su primera mesa libre (el Abierto no tiene ninguna)", await p.inputValue("#directo-recorrer-mesa"), "1");
  await p.click("#btn-directo-recorrer");
  igual("«Empezar a recorrer»: en grande, el torneo y la mesa que sigue; el foco, en «Terminar»",
    [await recPanel(), await rec("titulo"), await rec("siguiente"), await p.evaluate(() => document.activeElement.id)],
    [true, "Recorriendo la sala: Abierto", "Mesa 1", "directo-recorrer-terminar"]);
  await p.waitForTimeout(1500);
  igual("un rey que ya estaba puesto al empezar no asigna nada", await fila3(), ["111", "3"]);
  await p.evaluate(() => window.__tabs[2].ponerFen("8/8/8/8/8/8/8/8 w - - 0 1"));
  await p.evaluate(() => window.__tabs[2].ponerFen("8/8/8/8/4K3/8/8/8 w - - 0 1"));
  await p.waitForFunction(() => /quedó en la mesa 1/.test(document.getElementById("directo-recorrer-ultimo").textContent), null, { timeout: 15000 });
  igual("con la opción del rey apagada igual funciona: el tablero queda en el Abierto, mesa 1, y sigue la 2",
    [await rec("ultimo"), await rec("siguiente"), await fila3()],
    ["✓ Tablero 10003 quedó en la mesa 1. Antes estaba en Sub-12, mesa 3.", "Mesa 2", ["222", "1"]]);
  cierto("y no sale el panel de un solo tablero", !(await panelVisible()));
  await p.evaluate(() => window.__tabs[2].ponerFen("8/8/8/8/8/8/8/8 w - - 0 1"));
  await p.evaluate(() => window.__tabs[2].ponerFen("8/8/8/8/4K3/8/8/8 w - - 0 1"));
  await p.waitForFunction(() => /ya quedó/.test(document.getElementById("directo-recorrer-ultimo").textContent), null, { timeout: 15000 });
  igual("el mismo tablero otra vez no gasta otra mesa: avisa", [await rec("siguiente"), await fila3()], ["Mesa 2", ["222", "1"]]);
  await p.click("#directo-recorrer-deshacer");
  igual("«Deshacer el último»: el tablero vuelve a Sub-12, mesa 3, y se vuelve a la mesa 1",
    [await fila3(), await rec("siguiente"), await p.evaluate(() => document.getElementById("directo-recorrer-deshacer").disabled)],
    [["111", "3"], "Mesa 1", true]);
  await p.click("#directo-recorrer-saltar");
  igual("«Saltar esta mesa» pasa a la siguiente", await rec("siguiente"), "Mesa 2");
  await p.keyboard.press("Escape");
  igual("Escape termina el recorrido y lo dice", [await recPanel(), await rec("texto")], [false, "Recorrido terminado sin cambios."]);
  await p.check("#directo-rey");
  await p.evaluate(() => window.__armar(2));
  await p.waitForFunction(() => /Lista para empezar/.test(document.querySelector("#directo-tableros tr:nth-child(3) td:nth-child(5)").textContent), null, { timeout: 15000 });
  await p.evaluate(() => { for (const [san, s] of [["d3", 2], ["a6", 2], ["Kd2", 2], ["a5", 2], ["Ke3", 2], ["a4", 2], ["Ke4", 2]]) window.__jugar(2, san, s); });
  await p.waitForFunction(() => /Re4/.test(document.querySelector("#directo-tableros tr:nth-child(3) td:nth-child(5)").textContent), null, { timeout: 15000 });
  await p.waitForTimeout(1500);
  cierto("un rey que llega a e4 jugando (un final) no avisa: es una jugada", !(await panelVisible()));

  // La nota de dónde está el tablero, y que vaya en sus avisos.
  await p.click("#directo-tableros tr:nth-child(3) th button");
  await p.fill("#directo-detalle-nota", "Gimnasio");
  await p.press("#directo-detalle-nota", "Tab");
  // Jugadas que el tablero no vio (un corte): tres de golpe, con el reloj de las blancas corriendo.
  await p.evaluate(() => { const t = window.__tabs[2]; for (const x of ["Nc6", "c3", "Nf6"]) t.chess.move(x); t.ponerFen(t.chess.fen()); t.reloj.turno = "izquierda"; t.reloj.corriendo = true; });
  await esperarAviso("Tablero 10003 .*se rehicieron");
  igual("tres jugadas sin ver se rehacen solas y se avisa cuáles, con la nota de dónde está el tablero",
    (await avisos()).find((x) => /rehicieron/.test(x)).replace(/Entendido$/, ""),
    "Tablero 10003 (Sub-12, mesa 3, Gimnasio): se rehicieron 3 jugadas que el tablero no vio, desde la 4… (Cc6, c3, Cf6+).");
  await p.click("#directo-alertas button:has-text('Entendido')");
  await p.waitForFunction(() => ![...document.querySelectorAll("#directo-alertas li")].some((x) => /rehicieron/.test(x.textContent)), null, { timeout: 5000 });
  cierto("«Entendido» quita el aviso", true);
  // La línea de tiempo: cada jugada con su hora, y las rehechas marcadas.
  await p.click("#directo-linea summary");
  await p.waitForFunction(() => document.querySelectorAll("#directo-linea-lista li").length >= 10, null, { timeout: 5000 });
  const linea = await p.$$eval("#directo-linea-lista li", (l) => l.map((x) => x.textContent));
  igual("la línea de tiempo tiene las 10 jugadas con su hora; la primera dice cuánto le quedó y las rehechas se marcan",
    [linea.length, /^\d\d:\d\d:\d\d · 1\. d3 · le quedan 4:58$/.test(linea[0]) || linea[0], /· 5… Cf6\+ · .*rehecha \(el tablero no la vio\)$/.test(linea[9]) || linea[9], /pensó \d+:\d\d/.test(linea[1]) || linea[1]],
    [10, true, true, true]);
  // A mano: el tablero no cuenta; las jugadas se escriben (en español).
  await p.click("#directo-amano summary");
  igual("sin activarlo, no se puede escribir", await p.evaluate(() => document.getElementById("directo-amano-campos").disabled), true);
  await p.check("#directo-amano-si");
  igual("al activarlo, el foco va a la jugada", await p.evaluate(() => document.activeElement.id), "directo-amano-jugada");
  await p.fill("#directo-amano-jugada", "Rf4");
  await p.press("#directo-amano-jugada", "Enter");
  await p.waitForFunction(() => /^Anotada/.test(document.getElementById("directo-amano-msg").textContent), null, { timeout: 5000 });
  igual("«Rf4» (el rey, en español) se anota y queda en la partida", [await p.textContent("#directo-amano-msg"), (await detalle()).jugadas.endsWith("6. Rf4")], ["Anotada: 6. Rf4.", true]);
  // El rey sigue en e4 en el tablero (no cuenta) y la opción del rey está
  // encendida: no es un rey «puesto» para decir qué tablero es. Si sale el
  // panel, se lleva el foco y el Enter de la jugada siguiente va a dar ahí
  // (el «Dh5» que a veces no se anotaba en el CI).
  await p.waitForTimeout(1500);
  igual("anotando a mano, el rey que quedó en e4 no abre el panel del tablero ni se lleva el foco",
    [await panelVisible(), await p.evaluate(() => document.activeElement.id)], [false, "directo-amano-jugada"]);
  await p.fill("#directo-amano-jugada", "Dh5");
  await p.press("#directo-amano-jugada", "Enter");
  await p.waitForFunction(() => /no es una jugada/.test(document.getElementById("directo-amano-msg").textContent), null, { timeout: 5000 }).catch(() => {});
  igual("una que no es legal se dice, y el texto se queda para corregirlo", [await p.textContent("#directo-amano-msg"), await p.inputValue("#directo-amano-jugada")], ["«Dh5» no es una jugada legal en esta posición.", "Dh5"]);
  await esperarAviso("Tablero 10003 .*se anota a mano");
  await p.click("#directo-amano-quitar");
  igual("«Quitar la última» quita Rf4", [await p.textContent("#directo-amano-msg"), (await detalle()).jugadas], ["Se quitó 6. Rf4.", "1. d3 a6 2. Rd2 a5 3. Re3 a4 4. Re4 Cc6 5. c3 Cf6+"]);
  await p.uncheck("#directo-amano-si");
  igual("al volver al tablero (con la misma posición) sigue solo, sin avisos", [await p.textContent("#directo-amano-msg"), (await avisos()).some((x) => /10003/.test(x))], ["El tablero vuelve a contar.", false]);
  // La batería baja del reloj.
  await p.evaluate(() => { window.__tabs[2].reloj.bateriaBaja = true; });
  await esperarAviso("Tablero 10003 .*batería baja");
  cierto("el reloj con batería baja se avisa", (await avisos()).some((x) => x === "Atención: Tablero 10003 (Sub-12, mesa 3, Gimnasio): el reloj avisa batería baja. Cámbiale las pilas entre partidas: si se apaga, no llega el tiempo."), (await avisos()).join(" | "));
  // Las partidas de la memoria del tablero (toda su historia en esta prueba).
  await p.click("#directo-memoria summary");
  await p.click("#directo-memoria-leer");
  await p.waitForFunction(() => /^En la memoria hay/.test(document.getElementById("directo-memoria-msg").textContent), null, { timeout: 15000 });
  const enMemoria = await p.$$eval("#directo-memoria-lista li", (l) => l.map((x) => x.textContent));
  cierto("«Leer la memoria del tablero» las lista; la última es la de ahora, con las tres jugadas que no vio rehechas",
    /^10 jugadas: 1\. d3 a6 2\. Rd2 a5 3\. Re3 a4 … \(3 rehechas: el tablero no las vio\)$/.test(enMemoria[enMemoria.length - 1]), enMemoria.join(" | "));
  const [mem] = await Promise.all([p.waitForEvent("download"), p.click("#directo-memoria-bajar")]);
  const pgnMem = fs.readFileSync(await mem.path(), "utf8");
  cierto("«Bajar el PGN» baja todas, cada una con su encabezado, y con el reloj que quedó al apretar",
    /^memoria-tablero-10003-\d{4}-\d\d-\d\d\.pgn$/.test(mem.suggestedFilename()) && (pgnMem.match(/\[Event "Memoria del tablero 10003"\]/g) || []).length === enMemoria.length &&
      /\n1\. d3 \{ \[%clk 0:04:58\] \} a6 \{ \[%clk 0:04:58\] \} 2\. Kd2 [^\n]* 4\. Ke4 \{ \[%clk 0:04:52\] \} Nc6 5\. c3 Nf6\+ \*$/.test(pgnMem.trim()), mem.suggestedFilename() + " " + JSON.stringify(pgnMem.slice(-200)));
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

// La página abierta otra vez con las partidas andando y las primeras jugadas
// perdidas (26/12/2026): una sale entera de la memoria del tablero; la otra,
// que no la tiene, sigue desde la posición y así llega a Lichess.
async function pruebaRecuperar(browser) {
  console.log("\n=== pareo-dgt.html: las primeras jugadas se perdieron ===");
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const p = await ctx.newPage();
  const errores = [], subidas = [], borradas = [], orden = [];
  let noBorra = true;
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await p.route("https://lichess.org/**", (r) => {
    if (/[/]api[/]account$/.test(r.request().url())) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "oscar", username: "Oscar" }) });
    const u = r.request().url();
    if (/[/]push$/.test(u)) { subidas.push(r.request().postData()); orden.push("sube"); }
    if (r.request().method() === "DELETE") { if (noBorra) return r.fulfill({ status: 500, contentType: "application/json", body: "{}" }); borradas.push(u.split("/api/")[1]); orden.push("borra"); return r.fulfill({ status: 204 }); }
    // La lista de la ronda: el mismo jugador de blancas con otro rival (otra partida) y la buena.
    if (/[/]broadcast[/]-[/]-[/]/.test(u)) {
      const q = [...(subidas[subidas.length - 1] || "").matchAll(/\[White "([^"]*)"\]\n\[Black "([^"]*)"\]/g)].map((x) => [x[1], x[2]]);
      return r.fulfill({ contentType: "application/json", body: JSON.stringify({ games: q.flatMap(([w, b], i) => [{ id: "otra000" + i, players: [{ name: w }, { name: "Otro Rival" }] }, { id: "partida" + (i + 1), players: [{ name: w }, { name: b }] }]) }) });
    }
    return r.fulfill({ contentType: "application/json", body: "{}" });
  });
  await p.addInitScript(() => {
    window.PAREO_DGT_REHACER_MS = 500; window.PAREO_DGT_RECUPERAR_MS = 1500;
    const g = (mesa) => ({ jugadas: [], tiempos: [], horas: [], resultado: "*", rotado: false, blancasA: null, mesa });
    localStorage.setItem("pareo-dgt-directo", JSON.stringify({
      asignadas: { 10001: { tnr: "111", mesa: 1 }, 10002: { tnr: "111", mesa: 2 }, 10003: { tnr: "222", mesa: 1 } },
      juegos: { "111|1": { 10001: g(1), 10002: g(2) }, "222|1": { 10003: g(1) } } }));
    localStorage.setItem("prueba-fens", JSON.stringify(["r1bqk1nr/pppp1ppp/2n5/b7/2BpP3/2P2N2/P4PPP/RNBQK2R w KQkq - 0 7"]));
  });
  await p.addInitScript(preparar);
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));
  await p.evaluate(() => {
    __tabs[0].reloj.turno = "izquierda"; __tabs[0].reloj.corriendo = true;
    // Al conectar, ninguno contesta su posición (0x82) las primeras cuatro veces: pasó con cuatro mesas de verdad.
    for (const t of __tabs) { const recibir = t.recibir.bind(t); let n = 0; t.recibir = (b) => (b[0] === 0x82 && ((b[1] << 7) | b[2]) === Number(t.serie) && n++ < 4 ? [] : recibir(b)); }
    ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "b4", "Bxb4", "c3", "Ba5"].forEach((m) => __jugar(1, m, 2));
  });
  await p.click("#btn-directo-puerto");
  const celda = (n, re) => p.waitForFunction(([n, re]) => { const f = [...document.querySelectorAll("#directo-tableros tr")].find((x) => x.querySelector("th").textContent.includes(n)); return f && new RegExp(re).test(f.textContent); }, [n, re], { timeout: 40000 }).then(() => true, () => false);
  cierto("la que está en la memoria del tablero entra entera", await celda("10002", "10 · 5… Aa5"), await p.textContent("#directo-tableros"));
  cierto("la que no, sigue desde la posición", await celda("10001", "Sigue desde la posición de ahora"), await p.textContent("#directo-tableros"));
  cierto("la que no empezó (sin reloj corriendo) queda como estaba", await celda("10003", "Lista para empezar"), "");
  const conPosicion = () => subidas.some((x) => /\[FEN "[^"]+"\]\n\n[*]/.test(x));
  for (let i = 0; i < 100 && !conPosicion(); i++) await p.waitForTimeout(200);
  cierto("y va a Lichess con su posición antes de la próxima jugada (después ya no la cambia)", conPosicion(), subidas[subidas.length - 1]);
  await p.evaluate(() => { __jugar(0, "O-O", 2); __jugar(1, "d4", 2); });
  cierto("y las dos siguen con la próxima jugada", await celda("10001", "1 · 1[.] O-O") && await celda("10002", "11 · 6[.] d4"), await p.textContent("#directo-tableros"));
  for (let i = 0; i < 100 && !subidas.some((x) => /O-O/.test(x) && /d4/.test(x)); i++) await p.waitForTimeout(200);
  const ult = subidas[subidas.length - 1] || "";
  cierto("a Lichess van las dos: una con su posición y la otra con todas sus jugadas",
    /\[SetUp "1"\]\n\[FEN "r1bqk1nr[/][^"]+ w KQkq - 0 1"\]\n\n1[.] O-O/.test(ult) && /\n\n1[.] e4 .*5[.] c3 .*Ba5 .*6[.] d4/.test(ult), ult);
  // Lo que hay en la memoria se puede elegir aunque la partida ya tenga resultado.
  await p.click("#directo-tableros tr:has(th:has-text('10002')) th button");
  await p.selectOption("#directo-tableros tr:has(th:has-text('10002')) select:last-of-type >> nth=-1", "1-0");
  await p.evaluate(() => { __jugar(1, "exd4", 2); __jugar(1, "O-O", 2); });
  await p.evaluate(() => { document.getElementById("directo-memoria").open = true; });
  await p.click("#directo-memoria-leer");
  await p.click("#directo-memoria-lista li:last-child button", { timeout: 20000 }).catch(() => {});
  await p.click("dialog[open] button:has-text('Usar esta partida')", { timeout: 5000 }).catch(() => {});
  cierto("«Usar en esta mesa» pone la partida entera en una que ya tenía resultado", await celda("10002", "13 · 7[.] O-O"), await p.textContent("#directo-memoria-lista") + await p.textContent("#directo-tableros"));
  await p.selectOption("#directo-tableros tr:has(th:has-text('10002')) select:last-of-type >> nth=-1", "*");
  // Una con jugadas que se traba y no está en la memoria: sigue sola desde lo que hay encima (lo pidió el dueño el 26/12/2026).
  const boton = p.locator("#directo-detalle-acciones button:has-text('Seguir desde la posición de ahora')");
  await p.evaluate(() => { __tabs[1].reloj.turno = "izquierda"; __tabs[1].reloj.corriendo = false; __tabs[1].ponerFen("r3k2r/ppp2ppp/8/3q4/3P4/8/PP3PPP/R2QK2R w KQkq - 0 15"); });
  await p.waitForTimeout(12000);
  cierto("con el reloj parado, las jugadas no se sueltan solas", await celda("10002", "13 · 7[.] O-O"), await p.textContent("#directo-tableros"));
  await p.evaluate(() => { __tabs[1].reloj.corriendo = true; });
  cierto("con el reloj corriendo, sigue sola desde lo que hay en el tablero", await celda("10002", "Sigue desde la posición de ahora"), await p.textContent("#directo-tableros"));
  cierto("las jugadas que tenía quedan en la bitácora", /10002 .*sigue desde la posición que tiene encima[.] Las jugadas que tenía: e4 e5 Cf3/.test(await p.textContent("#bitacora")), "");
  await p.click("#directo-tableros tr:has(th:has-text('10002')) th button");
  cierto("y en el panel", /Antes: 1[.] e4 e5 2[.] Cf3/.test(await p.textContent("#directo-detalle-jugadas")), await p.textContent("#directo-detalle-jugadas"));
  // Lichess no deja borrar: allá sigue lo de antes y las demás mesas no se quedan sin subir.
  await p.evaluate(() => __jugar(0, "Nf6", 2));
  const espera = async (f) => { for (let i = 0; i < 150 && !f(); i++) await p.waitForTimeout(200); return f(); };
  cierto("si Lichess no la borra, las demás mesas se siguen subiendo y esa queda como estaba",
    await espera(() => /1[.] O-O .*Nf6/.test(subidas[subidas.length - 1]) && /6[.] d4/.test(subidas[subidas.length - 1])), subidas[subidas.length - 1]);
  cierto("y se avisa en la bitácora", /no se pudo reemplazar la partida en Lichess/.test(await p.textContent("#bitacora")), "");
  noBorra = false;
  cierto("al borrarse, vuelve a entrar desde su posición", await espera(() => /\[FEN "r3k2r[/]ppp2ppp[/]8[/]3q4/.test(subidas[subidas.length - 1])), subidas[subidas.length - 1]);
  igual("se borró solo esa partida, una vez, y antes de subirla", [borradas.length, /^study[/]\w+[/]partida2$/.test(borradas[0]), orden.slice(orden.indexOf("borra"), orden.indexOf("borra") + 2)], [1, true, ["borra", "sube"]]);
  // Sin reloj corriendo y sin jugadas: no se cambia sola, y el botón también está.
  await p.evaluate(() => { __tabs[2].reloj.corriendo = false; __tabs[2].ponerFen("r3k2r/ppp2ppp/8/3q4/3P4/8/PP3PPP/R2QK2R w KQkq - 0 15"); });
  await p.click("#directo-tableros tr:has(th:has-text('10003')) th button");
  cierto("sin ver correr el reloj, ofrece el botón y no cambia sola", await boton.waitFor({ timeout: 30000 }).then(() => true, () => false) && await celda("10003", "Lista para empezar"), await p.textContent("#directo-tableros"));
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

// «¿Está todo listo?» antes de la ronda, y el corte de una cadena (varios
// tableros que dejan de contestar a la vez).
async function pruebaListoYCorte(browser) {
  console.log("\n=== pareo-dgt.html: ¿está todo listo? y el corte de la cadena ===");
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await p.route("https://lichess.org/**", (r) => /[/]api[/]account$/.test(r.request().url())
    ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "oscar", username: "Oscar" }) })
    : r.fulfill({ contentType: "application/json", body: "{}" }));
  await p.addInitScript(preparar);
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  for (const i of [3, 2, 1]) {   // al elegir la categoría toma la mesa 1 (y se la quita a otro): de atrás para adelante
    const fila = "#directo-tableros tr:has(th:has-text('1000" + i + "')) ";
    await p.selectOption(fila + "select[aria-label^='Categoría']", "111");
    await p.fill(fila + "input[aria-label^='Mesa']", String(i));
    await p.dispatchEvent(fila + "input[aria-label^='Mesa']", "change");
  }
  await p.waitForTimeout(2500);   // que se lean los tres relojes
  const listo = async () => { await p.click("#btn-directo-listo"); return [await p.textContent("#directo-listo-resumen"), await p.$$eval("#directo-listo-lista li", (l) => l.map((x) => x.textContent))]; };
  const [r1, l1] = await listo();
  cierto("con todo en orden: «Todo listo», cuántas y en qué tiempo están los relojes (para ver si es el del torneo); el foco va al resultado",
    /^Todo listo: Sub-12: 3 de 3 listas, relojes en 5:00[.] Revisado a las [0-9]{2}:[0-9]{2}[.]$/.test(r1) && !l1.length && (await p.evaluate(() => document.activeElement.id)) === "t-directo-listo", r1 + " | " + l1.join(" | "));
  // Un reloj con otro tiempo, uno corriendo con la batería baja, y una pieza que falta.
  await p.evaluate(() => {
    const t = window.__tabs;
    t[1].reloj.izquierda = 900; t[1].reloj.derecha = 900;
    t[0].reloj.corriendo = true; t[0].reloj.turno = "izquierda"; t[0].reloj.bateriaBaja = true;
    t[2].ponerFen("rnbqkbnr/pppppppp/8/8/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1");
  });
  await p.waitForTimeout(2500);
  const [r2, l2] = await listo();
  igual("cada mesa con lo que le falta, en orden de mesa",
    [r2.replace(/ Revisado a las .*$/, ""), l2],
    ["Listas 0 de 3. Sub-12: 0 de 3 listas, relojes en 5:00.", [
      "Mesa 1 de Sub-12 (tablero 10001): el reloj ya está corriendo; el reloj avisa batería baja.",
      "Mesa 2 de Sub-12 (tablero 10002): el reloj tiene 15:00 y las demás mesas, 5:00.",
      "Mesa 3 de Sub-12 (tablero 10003): falta un peón blanco en e2.",
    ]]);

  // El corte: los tableros de las mesas 2 y 3 dejan de contestar a la vez.
  const avisos = () => p.$$eval("#directo-alertas li", (l) => l.map((x) => x.textContent));
  const esperarAviso = (re) => p.waitForFunction((re) => [...document.querySelectorAll("#directo-alertas li")].some((x) => new RegExp(re).test(x.textContent)), re, { timeout: 30000 });
  await p.evaluate(() => { window.__mudos = [10002, 10003]; });
  await esperarAviso("se cortó la cadena");
  const a1 = await avisos();
  cierto("dos que dejan de contestar a la vez: un solo aviso, que dice entre qué mesas está el corte",
    a1.includes("Problema: 2 tableros de Puerto 1 (USB) dejaron de contestar a la vez, desde el tablero 10002 (Sub-12, mesa 2) hasta el tablero 10003 (Sub-12, mesa 3): se cortó la cadena. Si la cadena va en orden de mesa, el corte está entre el tablero 10001 (Sub-12, mesa 1), que contesta, y el tablero 10002 (Sub-12, mesa 2): revisa el cable entre esos dos y ese tablero.") &&
      !a1.some((x) => /no contesta[.] ¿Se soltó/.test(x)), a1.join(" | "));
  const [r3, l3] = await listo();
  cierto("y la revisión dice que no contestan", l3.filter((x) => /: no contesta[.]$/.test(x)).length === 2, r3 + " | " + l3.join(" | "));
  await p.evaluate(() => { window.__mudos = [10001, 10002, 10003]; });
  await esperarAviso("Ningún tablero de");
  cierto("si ninguno contesta: el cable USB, la corriente o el primero de la cadena",
    (await avisos()).includes("Problema: Ningún tablero de Puerto 1 (USB) contesta (3). Revisa el cable USB y el adaptador, que la cadena tenga corriente y, si todo está bien, el primer tablero de la cadena."), (await avisos()).join(" | "));
  await p.evaluate(() => { window.__mudos = [10002]; });
  await esperarAviso("Tablero 10002 .*no contesta[.] ¿Se soltó");
  cierto("uno solo que no contesta es ese tablero, no la cadena", !(await avisos()).some((x) => /cadena/.test(x)), (await avisos()).join(" | "));
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

// Pasar una partida a un tablero de repuesto, y la transmisión sin internet.
async function pruebaCambioYRed(browser) {
  console.log("\n=== pareo-dgt.html: pasar la partida a otro tablero, y sin internet ===");
  const ctx = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  const empujados = [];
  let sinRed = false;   // setOffline no corta lo que contesta route(): se corta aquí
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await p.route("https://lichess.org/**", (r) => {
    if (sinRed) return r.abort("internetdisconnected");
    if (/[/]push$/.test(r.request().url())) empujados.push(r.request().postData() || "");
    return /[/]api[/]account$/.test(r.request().url())
      ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "oscar", username: "Oscar" }) })
      : r.fulfill({ contentType: "application/json", body: "{}" });
  });
  await p.addInitScript(preparar);
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  const fila = (d) => "#directo-tableros tr:has(th:has-text('" + d + "')) ";
  for (const [d, m] of [[10002, 2], [10001, 1]]) {
    await p.selectOption(fila(d) + "select[aria-label^='Categoría']", "111");
    await p.fill(fila(d) + "input[aria-label^='Mesa']", String(m));
    await p.dispatchEvent(fila(d) + "input[aria-label^='Mesa']", "change");
  }
  await p.waitForTimeout(1500);
  await p.evaluate(() => { for (const [san, s] of [["e4", 2], ["e5", 3], ["Nf3", 2]]) window.__jugar(0, san, s); });
  await p.waitForFunction(() => /Cf3/.test(document.querySelector("#directo-tableros tr:nth-child(1) td:nth-child(5)").textContent), null, { timeout: 15000 });

  // El 10001 se daña: la misma posición en el 10003 (de repuesto) y se pasa.
  await p.click(fila(10001) + "th button");
  await p.click("#directo-cambiar summary");
  const opciones = await p.$$eval("#directo-cambiar-a option", (l) => l.map((x) => x.textContent));
  igual("se puede pasar a los tableros sin jugadas; el que tiene mesa dice que la deja", opciones,
    ["Tablero 10002 (Sub-12, mesa 2: deja esa mesa)", "Tablero 10003 (sin mesa)"]);
  await p.evaluate(() => { const t = window.__tabs; t[2].chess = new Chess(t[0].chess.fen()); t[2].ponerFen(t[0].chess.fen()); });
  await p.waitForTimeout(1000);
  await p.selectOption("#directo-cambiar-a", "10003");
  await p.click("#directo-cambiar-pasar");
  await p.waitForFunction(() => /^Listo/.test(document.getElementById("directo-cambiar-msg").textContent), null, { timeout: 5000 });
  igual("la partida sigue en el 10003, con la mesa y sus jugadas; el 10001 queda sin mesa; el panel muestra el nuevo",
    [await p.textContent("#directo-cambiar-msg"), await p.inputValue(fila(10003) + "input[aria-label^='Mesa']"), await p.inputValue(fila(10001) + "select[aria-label^='Categoría']"),
      await p.textContent("#directo-detalle-titulo"), await p.textContent("#directo-detalle-jugadas")],
    ["Listo: la partida de la mesa 1 sigue en el tablero 10003.", "1", "", "Mesa 1 · Tablero 10003", "1. e4 e5 2. Cf3"]);
  await p.evaluate(() => window.__jugar(2, "Nc6", 4));
  await p.waitForFunction(() => /Cc6/.test(document.getElementById("directo-detalle-jugadas").textContent), null, { timeout: 15000 });
  cierto("y lo que se juega en el 10003 sigue la partida", true);

  // Sin internet: el aviso, el PGN de respaldo, y al volver se manda todo.
  sinRed = true;
  await ctx.setOffline(true);
  await p.evaluate(() => window.__jugar(2, "Bb5", 5));
  await p.waitForFunction(() => document.getElementById("directo-sin-red").checkVisibility(), null, { timeout: 15000 });
  cierto("sin internet: lo dice, desde qué hora, y que lo jugado queda guardado",
    /^Sin internet desde las [0-9]{2}:[0-9]{2}:[0-9]{2} [(]hace 1 min[)][.]$/.test(await p.textContent("#directo-sin-red-texto")), await p.textContent("#directo-sin-red-texto"));
  await p.waitForFunction(() => /Ab5/.test(document.getElementById("directo-detalle-jugadas").textContent), null, { timeout: 15000 });
  const [resp] = await Promise.all([p.waitForEvent("download"), p.click("#directo-sin-red-bajar")]);
  const pgnResp = fs.readFileSync(await resp.path(), "utf8");
  cierto("«Bajar el PGN de las rondas en juego» baja la ronda con lo jugado sin internet",
    /^respaldo-transmision-[0-9-]+-[0-9]{4}[.]pgn$/.test(resp.suggestedFilename()) && /1[.] e4 .*e5 .*2[.] Nf3 .*Nc6 .*3[.] Bb5/.test(pgnResp.replace(/\s+/g, " ")), resp.suggestedFilename() + " " + pgnResp.slice(-300));
  const antes = empujados.length;
  sinRed = false;
  await ctx.setOffline(false);
  await p.waitForFunction(() => !document.getElementById("directo-sin-red").checkVisibility(), null, { timeout: 20000 });
  cierto("al volver internet, el aviso se va y Lichess recibe lo que faltó", empujados.slice(antes).some((x) => /3[.] Bb5/.test(x)), empujados.slice(antes).join(" | ").slice(0, 300));
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

// El guion del ensayo, la pieza caída, la salud de cada tablero y la sala de
// una categoría con el retraso de Lichess.
async function pruebaEnsayoYSala(browser) {
  console.log("\n=== pareo-dgt.html: el ensayo, la pieza caída, la salud y la sala con retraso ===");
  const ctx = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await p.route("https://lichess.org/**", (r) => /[/]api[/]account$/.test(r.request().url())
    ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "oscar", username: "Oscar" }) })
    : r.fulfill({ contentType: "application/json", body: "{}" }));
  // Lo que el ensayo comprueba solo se prueba en pruebaDoce: aquí, solo lo que marca quien prueba.
  await p.addInitScript(() => { window.PAREO_DGT_REHACER_MS = 1000; window.PAREO_DGT_ENSAYO_MS = 1e9; });
  await p.addInitScript(preparar);
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });

  // El ensayo: quince pasos, cada uno se marca y se anota; queda al recargar.
  await p.click("#ensayo summary");
  const pasos = await p.$$eval("#ensayo-pasos > li", (l) => l.length);
  igual("el ensayo trae los veintidós pasos, sin probar", [pasos, await p.textContent("#ensayo-resumen")], [22, "Ningún paso probado todavía."]);
  await p.click("#ensayo-pasos li[data-paso='cadenas'] button[data-resultado='bien']");
  await p.fill("#ensayo-nota-retraso", "Lichess tardó 3 min, no 2");
  await p.dispatchEvent("#ensayo-nota-retraso", "change");
  await p.click("#ensayo-pasos li[data-paso='retraso'] button[data-resultado='fallo']");
  const resumen = await p.textContent("#ensayo-resumen");
  cierto("cada paso queda marcado, con la hora, y el resumen cuenta",
    /^2 de 22 probados: 1 salió bien y 1 falló; faltan 20[.] Ensayo empezado a las [0-9]{2}:[0-9]{2}[.]$/.test(resumen) &&
      (await p.getAttribute("#ensayo-pasos li[data-paso='cadenas'] button[data-resultado='bien']", "aria-pressed")) === "true" &&
      /^Probado a las [0-9]{2}:[0-9]{2}: falló[.]$/.test(await p.textContent("#ensayo-pasos li[data-paso='retraso'] [data-estado]")), resumen);
  cierto("lo que falla queda en la bitácora", /Ensayo, «El retraso del público»: falló [(]Lichess tardó 3 min, no 2[)]/.test(await p.textContent("#bitacora")), "");
  await p.reload({ waitUntil: "networkidle" });
  await p.click("#ensayo summary");
  igual("al recargar la página, el ensayo sigue ahí", [await p.textContent("#ensayo-resumen").then((x) => x.slice(0, 40)), await p.inputValue("#ensayo-nota-retraso")],
    ["2 de 22 probados: 1 salió bien y 1 falló", "Lichess tardó 3 min, no 2"]);
  const [inf] = await Promise.all([p.waitForEvent("download"), p.click("#ensayo-bajar")]);
  const textoInf = fs.readFileSync(await inf.path(), "utf8");
  cierto("«Bajar el informe del ensayo»: cada paso con su resultado, su hora y su nota",
    /^ensayo-transmision-[0-9-]+[.]txt$/.test(inf.suggestedFilename()) && /^1[.] Cada cadena en su puerto: SALIÓ BIEN a las [0-9:]+[.]$/m.test(textoInf) &&
      /^6[.] El retraso del público: FALLÓ a las [0-9:]+[.] Lichess tardó 3 min, no 2[.]$/m.test(textoInf) && /^21[.] El PGN contra las planillas: sin probar[.]$/m.test(textoInf) && /^22[.] El acta de incidentes: sin probar[.]$/m.test(textoInf), textoInf);
  await p.click("#ensayo-otro");
  await p.click("dialog[open] button:has-text('Borrar y empezar otro')");
  await p.waitForFunction(() => document.getElementById("ensayo-resumen").textContent === "Ningún paso probado todavía.", null, { timeout: 5000 });
  cierto("«Empezar otro ensayo» pregunta y lo borra", (await p.inputValue("#ensayo-nota-retraso")) === "", "");

  // Los tableros: el 10001 en la mesa 1 de Sub-12, el 10003 en el Abierto.
  await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  const fila = (d) => "#directo-tableros tr:has(th:has-text('" + d + "')) ";
  for (const [d, cat, m] of [[10001, "111", 1], [10003, "222", 1]]) {
    await p.selectOption(fila(d) + "select[aria-label^='Categoría']", cat);
    await p.fill(fila(d) + "input[aria-label^='Mesa']", String(m));
    await p.dispatchEvent(fila(d) + "input[aria-label^='Mesa']", "change");
  }
  await p.waitForTimeout(1500);
  await p.evaluate(() => window.__jugar(0, "e4", 2));
  await p.click(fila(10001) + "th button");
  await p.waitForFunction(() => /e4/.test(document.getElementById("directo-detalle-jugadas").textContent), null, { timeout: 15000 });

  // La pieza caída: el peón de h2 se cae del tablero.
  cierto("con todo en su lugar, no hay comparación", !(await p.isVisible("#directo-detalle-comparar")), "");
  await p.evaluate(() => { const t = window.__tabs[0]; t.ponerFen(t.chess.fen().replace("PPPP1PPP", "PPPP1PP1")); });
  await p.waitForFunction(() => document.getElementById("directo-detalle-comparar").checkVisibility(), null, { timeout: 10000 });
  igual("a los pocos segundos: lo que tiene encima y cómo debería estar, con la casilla marcada en los dos y escrita",
    [await p.textContent("#directo-detalle-vista"), await p.$$eval("#directo-detalle-tablero .cine-sq-revisar", (l) => l.map((x) => x.dataset.square)),
      await p.$$eval("#directo-detalle-tablero2 .cine-sq-revisar", (l) => l.map((x) => x.dataset.square)), await p.textContent("#directo-detalle-diferencias")],
    ["Lo que tiene encima ahora", ["h2"], ["h2"], "No cuadra una casilla: h2 (encima: nada; debería: un peón blanco). Según las piezas, falta un peón blanco en h2: ¿se cayó o la levantaron? Acomoda las piezas como en la partida y sigue sola."]);
  const anillo = await p.$eval("#directo-detalle-tablero .cine-sq-revisar", (el) => getComputedStyle(el, "::before").boxShadow);
  cierto("la casilla lleva un anillo blanco y rojo, que se ve sobre cualquier color de casilla", /rgb\(255, 255, 255\).*rgb\(185, 28, 28\)/.test(anillo), anillo);
  await p.evaluate(() => { const t = window.__tabs[0]; t.ponerFen(t.chess.fen()); });
  await p.waitForFunction(() => !document.getElementById("directo-detalle-comparar").checkVisibility(), null, { timeout: 10000 });
  await p.evaluate(() => window.__jugar(0, "e5", 3));
  await p.waitForFunction(() => /e5/.test(document.getElementById("directo-detalle-jugadas").textContent), null, { timeout: 15000 });
  cierto("al acomodarla, la comparación se va y la partida sigue", true);

  // La salud: el 10002 deja de contestar un rato y vuelve.
  await p.click("#directo-salud summary");
  await p.waitForFunction(() => document.querySelectorAll("#directo-salud-filas tr").length === 3, null, { timeout: 10000 });
  await p.waitForFunction(() => [...document.querySelectorAll("#directo-salud-filas tr")].every((tr) => /Bien$/.test(tr.textContent)), null, { timeout: 30000 });
  cierto("cada tablero con sus lecturas y su respuesta; todos bien", /Todos contestan bien[.] Desde las [0-9]{2}:[0-9]{2}[.]/.test(await p.textContent("#directo-salud-resumen")), await p.textContent("#directo-salud-resumen"));
  await p.evaluate(() => { window.__mudos = [10002]; });
  await p.waitForTimeout(6000);
  await p.evaluate(() => { window.__mudos = []; });
  await p.waitForFunction(() => /^10002/.test(document.querySelector("#directo-salud-filas tr").textContent) && /Revisar: se cayó 1 vez/.test(document.querySelector("#directo-salud-filas tr").textContent), null, { timeout: 15000 });
  const primera = await p.$$eval("#directo-salud-filas tr:first-child > *", (l) => l.map((x) => x.textContent));
  cierto("el que falló va arriba, con cuántas no contestó y una caída", primera[0] === "10002" && primera[3] === "1" && /^[0-9]+ [(][0-9]+ %[)]$/.test(primera[2]), primera.join(" | "));
  await p.waitForFunction(() => [...document.querySelectorAll("#directo-alertas li")].some((x) => /Tablero 10002 [(]sin mesa[)]: se cayó 1 vez[.] Revisa su cable/.test(x.textContent)), null, { timeout: 15000 });
  cierto("y un aviso de la sala dice que se revise su cable entre partidas", true);
  await p.click("#directo-salud-reiniciar");
  cierto("«Empezar a contar de nuevo» lo deja en cero", !/Revisar/.test(await p.textContent("#directo-salud-filas")), await p.textContent("#directo-salud-filas"));

  // La sala: una ventana con todo en vivo y otra solo del Sub-12 con 2 min de retraso.
  await p.fill("#retraso", "2");
  await p.dispatchEvent("#retraso", "change");
  await p.waitForFunction(() => /2 min/.test(document.getElementById("directo-sala-retraso-texto").textContent), null, { timeout: 5000 });
  const [vivo] = await Promise.all([ctx.waitForEvent("page"), p.click("#btn-directo-sala")]);
  await p.selectOption("#directo-sala-cat", "111");
  await p.check("#directo-sala-retraso");
  const [demorada] = await Promise.all([ctx.waitForEvent("page"), p.click("#btn-directo-sala")]);
  await demorada.waitForFunction(() => document.querySelectorAll("#sala-mesas article").length === 1, null, { timeout: 10000 });
  await vivo.waitForFunction(() => document.querySelectorAll("#sala-mesas article").length === 2, null, { timeout: 10000 });
  const ver = (w) => w.$$eval("#sala-mesas article", (l) => l.map((a) => a.querySelector("h2").textContent + " | " + a.querySelector(".ult").textContent + " | " + a.querySelector(".aviso").textContent));
  igual("dos ventanas: todas las categorías en vivo, y la del Sub-12 con el retraso (sin las jugadas de los últimos 2 min)",
    [await demorada.title(), await demorada.textContent("#sala-retraso"), await ver(demorada), (await ver(vivo))[0], await p.textContent("#directo-sala-texto")],
    ["Sub-12 · La sala · Pareo para DGT", "Con 2 min de retraso ·", ["Mesa 1 · Ronda 1 | Por empezar | "], "Sub-12 · Mesa 1 · Ronda 1 | Última: 1… e5 | ",
      "Abiertas en otras ventanas: todas las categorías; Sub-12 (con 2 min de retraso). Lleva cada una a su pantalla y pon pantalla completa (F11)."]);
  // Pasan 3 minutos (el reloj de la página se adelanta): ya se ven.
  await p.evaluate(() => { const real = Date.now; Date.now = () => real() + 3 * 60000; });
  await demorada.waitForFunction(() => /1… e5/.test(document.querySelector("#sala-mesas article .ult").textContent), null, { timeout: 10000 });
  cierto("pasado el retraso, la sala demorada muestra las jugadas, con su tablero", (await demorada.$$eval("#sala-mesas article .cine-sq-ultima", (l) => l.length)) === 2, "");
  await demorada.close();
  await p.waitForFunction(() => document.getElementById("directo-sala-texto").textContent === "La sala está abierta en otra ventana: llévala al proyector y pon pantalla completa (F11).", null, { timeout: 10000 }).catch(() => {});
  igual("al cerrar una, la página dice cuál queda", await p.textContent("#directo-sala-texto"), "La sala está abierta en otra ventana: llévala al proyector y pon pantalla completa (F11).");
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}
// Los avisos graves, al reloj del principal (push por la Edge Function pareo-dgt).
async function pruebaReloj(browser) {
  console.log("\n=== pareo-dgt.html: los avisos al reloj del principal ===");
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  const relojes = [];
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => {
    let b = {};
    try { b = JSON.parse(r.request().postData() || "{}"); } catch (_) { /* nada */ }
    if (b.accion === "reloj") { relojes.push(b); return r.fulfill({ contentType: "application/json", body: JSON.stringify({ mandados: 1 }) }); }
    return r.fulfill({ contentType: "application/json", body: "{}" });
  });
  await p.route("https://lichess.org/**", (r) => /[/]api[/]account$/.test(r.request().url())
    ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "oscar", username: "Oscar" }) })
    : r.fulfill({ contentType: "application/json", body: "{}" }));
  await p.addInitScript(() => { window.PAREO_DGT_RELOJ_JUNTAR_MS = 600; window.PAREO_DGT_RELOJ_REPETIR_MS = 1000; });
  await p.addInitScript(preparar);

  // Sin evento (la herramienta suelta) no hay a quién mandarle: lo dice y no muestra los controles.
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  igual("sin la Mesa del árbitro: dice que solo funciona desde ahí, sin casillas ni botón",
    await p.evaluate(() => ["directo-reloj-fuera", "directo-reloj-tipos", "directo-reloj-probar"].map((id) => document.getElementById(id).checkVisibility())), [true, false, false]);

  await p.goto(BASE + "/pareo-dgt.html?evento=Metro%202026", { waitUntil: "networkidle" });
  await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));
  igual("desde la Mesa: las cinco clases de aviso encendidas y el botón de prueba",
    await p.evaluate(() => [document.getElementById("directo-reloj-fuera").checkVisibility(), ...[...document.querySelectorAll("input[data-reloj]")].map((c) => c.dataset.reloj + ":" + c.checked), document.getElementById("directo-reloj-probar").checkVisibility()]),
    [false, "bandera:true", "senal:true", "pieza:true", "resultado:true", "ronda:true", true]);

  const hasta = async (n, ms) => { const t0 = Date.now(); while (relojes.length < n && Date.now() - t0 < (ms || 30000)) await p.waitForTimeout(200); return relojes.length >= n; };

  await p.click("#directo-reloj-probar");
  await hasta(1);
  await p.waitForFunction(() => /Llegó a/.test(document.getElementById("directo-reloj-estado").textContent), null, { timeout: 10000 }).catch(() => null);
  igual("«Probar el reloj» manda una prueba del evento, y dice a cuántos aparatos llegó",
    [relojes[0] && relojes[0].evento, relojes[0] && relojes[0].titulo, relojes[0] && relojes[0].etiqueta, /^Último aviso al reloj, a las [0-9]{2}:[0-9]{2}: «Prueba de los tableros DGT»[.] Llegó a 1 aparato[.]$/.test(await p.textContent("#directo-reloj-estado"))],
    ["Metro 2026", "Prueba de los tableros DGT", "prueba", true]);

  // Dos avisos casi a la vez van juntos en una sola notificación (diez vibraciones seguidas no se leen).
  await p.evaluate(() => document.dispatchEvent(new CustomEvent("pareo-dgt:avisos", { detail: [
    { clave: "bandera-90001-1", tipo: "aviso", texto: "x", donde: "Sub-12, mesa 7" },
    { clave: "trabada-90002-12", tipo: "aviso", texto: "y", donde: "Abierto, mesa 1" },
    { clave: "bateria-90003", tipo: "aviso", texto: "z", donde: "Abierto, mesa 2" },
  ] })));
  await hasta(2);
  await p.waitForTimeout(800);
  igual("varios a la vez: uno solo, con qué pasó y dónde; la batería baja no va al reloj",
    relojes.slice(1).map((r) => [r.titulo, r.cuerpo]),
    [["2 avisos de los tableros", "Cayó una bandera · Sub-12, mesa 7. Una pieza no cuadra · Abierto, mesa 1."]]);

  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  for (const i of [3, 2, 1]) {
    const fila = "#directo-tableros tr:has(th:has-text('1000" + i + "')) ";
    await p.selectOption(fila + "select[aria-label^='Categoría']", "111");
    await p.fill(fila + "input[aria-label^='Mesa']", String(i));
    await p.dispatchEvent(fila + "input[aria-label^='Mesa']", "change");
  }
  await p.waitForTimeout(1500);
  const n0 = relojes.length;
  await p.evaluate(() => { window.__mudos = [10002]; });
  await hasta(n0 + 1);
  const r1 = relojes[n0] || {};
  cierto("un tablero que no contesta: al reloj, con la mesa en el título y el aviso entero abajo",
    r1.titulo === "Tablero sin señal · Sub-12, mesa 2" && /^Tablero 10002 \(Sub-12, mesa 2\): no contesta/.test(r1.cuerpo || "") && r1.etiqueta === "sin-respuesta-10002", JSON.stringify(r1));

  // Vuelve a contestar y se cae otra vez: se avisa de nuevo (pasado REPETIR_MS).
  await p.evaluate(() => { window.__mudos = []; });
  await p.waitForFunction(() => ![...document.querySelectorAll("#directo-alertas li")].some((x) => /10002 .*no contesta/.test(x.textContent)), null, { timeout: 30000 });
  await p.waitForTimeout(1200);
  await p.evaluate(() => { window.__mudos = [10002]; });
  await hasta(n0 + 2);
  igual("volvió y se cayó otra vez: otro aviso al reloj", relojes.slice(n0).map((r) => r.titulo), ["Tablero sin señal · Sub-12, mesa 2", "Tablero sin señal · Sub-12, mesa 2"]);

  // Con la casilla apagada, ese tipo de aviso se queda en la pantalla.
  await p.evaluate(() => { window.__mudos = []; });
  await p.waitForFunction(() => ![...document.querySelectorAll("#directo-alertas li")].some((x) => /no contesta/.test(x.textContent)), null, { timeout: 30000 });
  await p.uncheck("input[data-reloj='senal']");
  const n1 = relojes.length;
  await p.evaluate(() => { window.__mudos = [10003]; });
  await p.waitForFunction(() => [...document.querySelectorAll("#directo-alertas li")].some((x) => /10003 .*no contesta/.test(x.textContent)), null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  igual("con «Un tablero o la cadena no contesta» apagada no va al reloj (y queda apagada al recargar)",
    [relojes.length - n1, await p.evaluate(() => JSON.parse(localStorage.getItem("pareo-dgt-reloj")).senal)], [0, false]);

  // Si nadie encendió «Recibir las llamadas», lo dice.
  await p.unroute("https://falso.supabase.co/**");
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ mandados: 0 }) }));
  await p.click("#directo-reloj-probar");
  await p.waitForFunction(() => /no le llegó a ningún celular/.test(document.getElementById("directo-reloj-estado").textContent), null, { timeout: 10000 }).catch(() => null);
  cierto("sin ningún celular suscrito: dice qué encender y dónde",
    /^«Prueba de los tableros DGT» no le llegó a ningún celular: nadie que organice el evento encendió «Recibir las llamadas en este celular» en la Mesa del árbitro/.test(await p.textContent("#directo-reloj-estado")), await p.textContent("#directo-reloj-estado"));
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}


// La triple repetición y las 50 jugadas, sin navegador.
function pruebaTablas() {
  console.log("\n=== La triple repetición y las 50 jugadas ===");
  const ida = ["Nf3", "Nf6", "Ng1", "Ng8"];
  let r = L.reglasDeTablas(Chess, ida.concat(ida));
  igual("tres veces la misma posición (contando la inicial): se puede reclamar", [r.repeticion && r.repeticion.veces, r.repeticion && r.repeticion.plies, r.automatica], [3, [0, 4, 8], null]);
  igual("dos veces no", L.reglasDeTablas(Chess, ida).repeticion, null);
  // e4 deja la casilla de paso e3 aunque nadie pueda capturar al paso: para la FIDE es la misma posición que después de volver.
  r = L.reglasDeTablas(Chess, ["e4", "Nf6", "Nf3", "Ng8", "Ng1", "Nf6", "Nf3", "Ng8", "Ng1"]);
  igual("la casilla de paso sin captura posible no hace distinta la posición", r.repeticion && r.repeticion.plies, [1, 5, 9]);
  igual("después de otra jugada, el derecho se pierde", L.reglasDeTablas(Chess, ida.concat(ida, ["e4"])).repeticion, null);
  const baile = [];
  for (let i = 0; i < 25; i++) baile.push(...ida);
  r = L.reglasDeTablas(Chess, ["e4", "e5"].concat(baile));
  igual("50 jugadas de cada uno sin captura ni peón: desde la última de peón", [r.cincuenta && r.cincuenta.medias, r.cincuenta && r.cincuenta.desde], [100, 2]);
  igual("y con cinco repeticiones son tablas sin reclamar", r.automatica, "quintuple");
  igual("con 49 todavía no", L.reglasDeTablas(Chess, ["e4", "e5"].concat(baile.slice(0, 98))).cincuenta, null);
}

// La triple repetición en la sala, los resultados que no cuadran, la ronda
// terminada, el PGN de todo el torneo, la sala para video y pasar la
// transmisión a otra computadora.
async function pruebaSeis(browser) {
  console.log("\n=== pareo-dgt.html: repetición, resultados, ronda terminada, PGN del torneo, video y otra computadora ===");
  const rutas = async (pg, funcion) => {
    await pg.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
    await pg.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
    await pg.route("https://falso.supabase.co/**", (r) => {
      let b = {};
      try { b = JSON.parse(r.request().postData() || "{}"); } catch (_) { /* nada */ }
      return r.fulfill({ contentType: "application/json", body: JSON.stringify(funcion ? funcion(b) : {}) });
    });
    await pg.route("https://lichess.org/**", (r) => /[/]api[/]account$/.test(r.request().url())
      ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "oscar", username: "Oscar" }) })
      : r.fulfill({ contentType: "application/json", body: "{}" }));
  };
  const ctx = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  await rutas(p);
  await p.addInitScript(preparar);
  // Una ronda vieja que ya salió de las guardadas (podar la deja en el archivo).
  await p.addInitScript(() => { if (!localStorage.getItem("pareo-dgt-directo-archivo")) localStorage.setItem("pareo-dgt-directo-archivo", JSON.stringify({ 111: { 5: "[Event \"Sub-12\"]\n[Round \"5\"]\n\n1. d4 d5 1/2-1/2" } })); });
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  for (const i of [3, 2, 1]) {
    const fila = "#directo-tableros tr:has(th:has-text('1000" + i + "')) ";
    await p.selectOption(fila + "select[aria-label^='Categoría']", "111");
    await p.fill(fila + "input[aria-label^='Mesa']", String(i));
    await p.dispatchEvent(fila + "input[aria-label^='Mesa']", "change");
  }
  await p.waitForTimeout(1500);
  const avisos = () => p.$$eval("#directo-alertas li", (l) => l.map((x) => x.textContent));
  const esperarAviso = (re, sin) => p.waitForFunction(([re, sin]) => [...document.querySelectorAll("#directo-alertas li")].some((x) => new RegExp(re).test(x.textContent)) !== !!sin, [re, sin], { timeout: 30000 });
  const estadoDe = (n) => p.$eval("#directo-tableros tr:has(th:has-text('" + n + "')) [data-estado]", (e) => e.dataset.estado);
  const jugar = async (i, sans) => { for (const san of sans) { await p.evaluate(([i, s]) => window.__jugar(i, s, 2), [i, san]); await p.waitForTimeout(700); } };

  // La triple repetición en la mesa 1.
  await jugar(0, ["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8"]);
  await esperarAviso("se repitió 3 veces");
  igual("la triple repetición: qué posición, cuándo se repitió y qué pasa si reclaman; el tablero sigue «En juego»",
    [(await avisos()).find((x) => /se repitió/.test(x)), await estadoDe("10001")],
    ["Atención: Tablero 10001 (Sub-12, mesa 1): la posición después de 4… Cg8 se repitió 3 veces (la inicial, después de 2… Cg8 y ahora). Si un jugador reclama, son tablas por triple repetición (9.2).", "en-juego"]);
  await jugar(0, ["e4"]);
  await esperarAviso("se repitió", true);
  cierto("con otra jugada, el derecho a reclamar se pierde y el aviso se va", true, "");

  // Jaque mate en la mesa 2; chess-results anota 1-0 (mal) en la mesa 2 y tablas en la 1.
  await jugar(1, ["f3", "e5", "g4", "Qh4#"]);
  await p.waitForFunction(() => [...document.querySelectorAll("#directo-tableros tr")].some((tr) => /10002/.test(tr.querySelector("th").textContent) && tr.querySelector("[data-estado]").dataset.estado === "terminada"), null, { timeout: 15000 });
  await p.evaluate(() => window.__guardarFens());
  await p.waitForTimeout(800);
  await p.evaluate(() => {
    const e = JSON.parse(localStorage.getItem("pareo-dgt"));
    const r = e.torneos[0].rondas[1].pareo;
    r.mesas[0].resultado = "½ - ½"; r.mesas[1].resultado = "1 - 0";
    localStorage.setItem("pareo-dgt", JSON.stringify(e));
  });
  const bajadaRonda = p.waitForEvent("download", { timeout: 60000 });
  await p.reload({ waitUntil: "networkidle" });
  await esperarAviso("chess-results tiene 1-0, pero el tablero vio jaque mate");
  await esperarAviso("terminaron todas las partidas");
  const ronda = await bajadaRonda;
  const av = await avisos();
  igual("el resultado que no cuadra con el tablero: qué mesa, quiénes, qué dice cada uno",
    av.find((x) => /chess-results tiene/.test(x)),
    "Problema: Sub-12, ronda 1, mesa 2 (Sub-12 R1 blancas 2 – Sub-12 R1 negras 2): chess-results tiene 1-0, pero el tablero vio jaque mate: 0-1. Revísalo antes de emparejar la ronda siguiente.");
  cierto("la ronda terminada: cuántas, a qué hora, que el PGN se bajó solo y que ya están los resultados, con sus botones",
    /^Atención: Sub-12, ronda 1: terminaron todas las partidas \(2\) a las [0-9]{2}:[0-9]{2}\. El PGN se bajó solo\. Todos los resultados están en chess-results\.Ver los resultadosBajar el PGN otra vezEntendido$/.test(av.find((x) => /terminaron/.test(x))) &&
      /-partidas[.]pgn$/.test(ronda.suggestedFilename()), av.join(" | ") + " | " + ronda.suggestedFilename());
  await p.click("#directo-alertas button:has-text('Ver los resultados')");
  igual("«Ver los resultados»: cada mesa con lo que dice cada uno, la que no cuadra marcada; el foco va al título",
    [await p.textContent("#t-directo-resultados"), await p.textContent("#directo-resultados-resumen"), await p.$$eval("#directo-resultados-lista li", (l) => l.map((x) => (x.dataset.noCuadra ? "! " : "") + x.textContent)), await p.evaluate(() => document.activeElement.id)],
    ["Resultados: Sub-12, ronda 1", "2 de 2 con resultado en chess-results; 1 no cuadra con el tablero: revísalo antes de emparejar la ronda siguiente.", [
      "Mesa 1 · Sub-12 R1 blancas 1 – Sub-12 R1 negras 1: ½-½ en chess-results.",
      "! Mesa 2 · Sub-12 R1 blancas 2 – Sub-12 R1 negras 2: 1-0 en chess-results; el tablero vio jaque mate: 0-1. NO CUADRA: el tablero dice 0-1."], "t-directo-resultados"]);
  await p.click("#directo-alertas button:has-text('Entendido')");
  await esperarAviso("terminaron todas", true);
  cierto("«Entendido» quita el aviso de la ronda; el que no cuadra se queda", (await avisos()).some((x) => /chess-results tiene 1-0/.test(x)), (await avisos()).join(" | "));

  const [todo] = await Promise.all([p.waitForEvent("download"), p.click("#directo-categorias button:has-text('PGN de todo el torneo')")]);
  const textoTodo = fs.readFileSync(await todo.path(), "utf8");
  cierto("«PGN de todo el torneo»: la ronda de ahora con sus partidas y la vieja del archivo, en orden",
    todo.suggestedFilename() === "sub-12-todas-las-rondas.pgn" && /Qh4#/.test(textoTodo) && textoTodo.indexOf("Qh4#") < textoTodo.indexOf("1. d4 d5 1/2-1/2") && /\[%clk /.test(textoTodo), todo.suggestedFilename() + " | " + textoTodo.slice(0, 300));

  // La sala para video (OBS): fondo magenta y solo las mesas elegidas.
  await p.fill("#directo-sala-mesas", "2");
  await p.check("#directo-sala-video");
  const [sala] = await Promise.all([p.waitForEvent("popup"), p.click("#btn-directo-sala")]);
  await sala.waitForFunction(() => document.querySelectorAll("#sala-mesas article").length > 0, null, { timeout: 15000 });
  igual("para video: fondo magenta (OBS lo quita con «Clave de croma»), solo la mesa 2, y la mesa con su fondo oscuro",
    await sala.evaluate(() => [getComputedStyle(document.body).backgroundColor, [...document.querySelectorAll("#sala-mesas h2")].map((h) => h.textContent), getComputedStyle(document.querySelector("#sala-mesas article")).backgroundColor]),
    ["rgb(255, 0, 255)", ["Sub-12 · Mesa 2 · Ronda 1"], "rgb(18, 38, 63)"]);
  igual("y la página dice qué ventana es", await p.textContent("#directo-sala-texto"), "Abierta en otra ventana: todas las categorías, mesa 2 (para video: fondo magenta). Lleva cada una a su pantalla y pon pantalla completa (F11).");
  await sala.close();

  // La copia para otra computadora.
  await p.click("#directo-otra summary");
  const [copia] = await Promise.all([p.waitForEvent("download"), p.click("#directo-copia-bajar")]);
  const rutaCopia = await copia.path();
  const textoCopia = fs.readFileSync(rutaCopia, "utf8");
  const c = JSON.parse(textoCopia);
  igual("la copia trae lo de la transmisión y no la clave de Lichess",
    [c.tipo, Object.keys(c.claves).sort(), /lip_/.test(textoCopia), /^transmision-dgt-copia-[0-9-]+[.]json$/.test(copia.suggestedFilename())],
    ["pareo-dgt-copia", ["pareo-dgt", "pareo-dgt-cierre", "pareo-dgt-cortes", "pareo-dgt-directo", "pareo-dgt-directo-archivo"], false, true]);
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  const copiaGuardada = rutaCopia + ".json";
  fs.copyFileSync(rutaCopia, copiaGuardada);
  await ctx.close();

  // La otra computadora: vacía, carga la copia y trae lo último de la Mesa.
  const ctx2 = await browser.newContext({ serviceWorkers: "block" });
  const q = await ctx2.newPage();
  const errores2 = [];
  q.on("pageerror", (e) => errores2.push(String(e)));
  const ahora = new Date().toISOString();
  await rutas(q, (b) => b.accion === "traer" ? { tableros: [
    { tablero: 10003, tnr: "111", categoria: "Sub-12", ronda: 1, mesa: 3, partida: { jugadas: ["e4 290", "e5 288", "Nf3 285", "Zz9"], resultado: null }, actualizado: ahora },
    { tablero: 10002, tnr: "111", categoria: "Sub-12", ronda: 1, mesa: 2, partida: { jugadas: ["f3 299"], resultado: null }, actualizado: ahora },
    { tablero: 20001, tnr: "999", categoria: "Otro torneo", ronda: 1, mesa: 1, partida: { jugadas: [] }, actualizado: ahora },
  ] } : {});
  await q.goto(BASE + "/pareo-dgt.html?evento=Metro", { waitUntil: "networkidle" });
  await q.click("#directo-otra summary");
  await q.setInputFiles("#directo-copia-cargar", copiaGuardada);
  await q.click("dialog[open] button:has-text('Cargar la copia')");
  await q.waitForFunction(() => /^Copia cargada[.]/.test((document.getElementById("directo-otra-estado") || {}).textContent || ""), null, { timeout: 20000 });
  const cargado = await q.evaluate(() => { const d = JSON.parse(localStorage.getItem("pareo-dgt-directo")); return [JSON.parse(localStorage.getItem("pareo-dgt")).torneos.length, d.asignadas[10002] && d.asignadas[10002].mesa, Object.keys(d.juegos["111|1"] || {}).length]; });
  igual("la otra computadora, con la copia: las categorías, los tableros con su mesa y las partidas", cargado, [2, 2, 3]);
  await q.click("#directo-traer");
  await q.waitForFunction(() => /^Traído de la Mesa/.test(document.getElementById("directo-otra-estado").textContent), null, { timeout: 15000 });
  cierto("«Traer las partidas de la Mesa»: lo que trae, hasta qué hora, y la categoría que falta en el paso 1",
    /^Traído de la Mesa: 2 tableros con su mesa y 1 partida más al día que las de aquí, hasta las [0-9]{2}:[0-9]{2}[.] Falta agregar en el paso 1: Otro torneo \(chess-results 999\) \(o cargar primero la copia\)[.]$/.test(await q.textContent("#directo-otra-estado")), await q.textContent("#directo-otra-estado"));
  igual("la partida que traía más jugadas entra (hasta la primera que no es legal), con su reloj; la que traía menos, no",
    await q.evaluate(() => { const j = JSON.parse(localStorage.getItem("pareo-dgt-directo")).juegos["111|1"]; return [j[10003] && j[10003].jugadas, j[10003] && j[10003].tiempos, j[10002] && j[10002].jugadas.length]; }),
    [["e4", "e5", "Nf3"], [290, 288, 285], 4]);
  cierto("sin errores en la otra computadora", errores2.length === 0, errores2.join(" | "));
  await ctx2.close();
}

// El armado antes de la ronda, sin navegador: lo que tiene encima el tablero
// contra la posición inicial, derecho, dado vuelta o de costado.
function pruebaArmado() {
  console.log("\n=== El armado antes de la ronda ===");
  const codigos = (fen) => { const o = []; for (const ch of fen) { if (ch === "/") continue; if (/[1-8]/.test(ch)) for (let i = 0; i < +ch; i++) o.push(0); else o.push(L.LETRA.indexOf(ch)); } return o; };
  const ver = (fen) => { const r = L.armadoInicial(codigos(fen)); return [r.orientacion, L.textoArmado(r)]; };
  const INI = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
  igual("armado bien: nada que decir", ver(INI), [0, []]);
  igual("dado vuelta (las blancas del lado del conector) también está bien: se lee al revés", ver(INI.split("").reverse().join("")), [180, []]);
  igual("el rey y la dama cambiados, con sus casillas", ver("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBKQBNR"), [0, ["la dama y el rey blancos están cambiados (d1 y e1)"]]);
  igual("una pieza en otra casilla: dónde está y dónde va", ver("rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R"), [0, ["un caballo blanco está en f3 y va en g1"]]);
  igual("una que falta y una que sobra", [ver("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1")[1], ver("rnbqkbnr/pppppppp/8/8/4Q3/8/PPPPPPPP/RNBQKBNR")[1]],
    [["falta una torre blanca en h1"], ["sobra la dama blanca en e4"]]);
  igual("una pieza del otro color: qué hay y qué va", ver("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNr")[1], ["en h1 hay una torre negra y va una torre blanca"]);
  // De costado: la posición inicial girada un cuarto de vuelta (las piezas en las columnas a, b, g y h).
  const g = INI.split("/").map((x) => x.replace(/[1-8]/g, (n) => ".".repeat(+n)));
  const costado = [];
  for (let f = 0; f < 8; f++) { let fila = ""; for (let c = 0; c < 8; c++) fila += g[7 - c][f]; costado.push(fila); }
  const fenCostado = costado.join("/").replace(/\.+/g, (m) => String(m.length));
  igual("de costado: no se puede leer, hay que girarlo", ver(fenCostado), [90, ["el tablero está de costado: las piezas quedaron en las columnas y no en las filas; gíralo un cuarto de vuelta o vuelve a armarlas"]]);
}

// El armado en la página, los atajos, la clasificación en vivo, la evaluación
// del motor, los códigos QR y el informe del día.
async function pruebaSiete(browser) {
  console.log("\n=== pareo-dgt.html: armado, atajos, clasificación en vivo, evaluación, códigos QR e informe del día ===");
  const ctx = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  const pedidosLichess = [];
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await ctx.route("https://lichess.org/**", (r) => {
    const ruta = new URL(r.request().url()).pathname;
    pedidosLichess.push(ruta);
    if (ruta === "/api/account") return r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ id: "oscar", username: "Oscar" }) });
    // La ronda de Sub-12 en Lichess: solo tiene la partida de la mesa 1 (la de la mesa 2 todavía no llegó).
    if (ruta === "/api/broadcast/-/-/rondaA01") return r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ round: { id: "rondaA01" }, games: [{ id: "PartA001", name: "Sub-12 R1 blancas 1 - Sub-12 R1 negras 1", players: [{ name: "Sub-12 R1 blancas 1" }, { name: "Sub-12 R1 negras 1" }] }] }) });
    return r.fulfill({ contentType: "application/json", body: "{}" });
  });
  await p.addInitScript(() => { window.PAREO_DGT_EVAL_PROF = 6; });
  await p.addInitScript(preparar);
  // Los puntos de antes de la ronda (los trae chess-results), la ronda con su dirección en Lichess y 15 min de retraso.
  await p.addInitScript(() => {
    const e = JSON.parse(localStorage.getItem("pareo-dgt"));
    if (e.listoSiete) return;
    const r = e.torneos[0].rondas[1];
    const pts = [[2, 1.5], [1, 3]];
    r.pareo.mesas.forEach((m, i) => { m.blancas.puntos = pts[i][0]; m.negras.puntos = pts[i][1]; });
    r.lichess.url = "https://lichess.org/broadcast/sub-12/ronda-1/rondaA01";
    e.retraso = 15;
    e.listoSiete = true;
    localStorage.setItem("pareo-dgt", JSON.stringify(e));
  });
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));
  // El caballo de g1 quedó en f3 al armar la mesa 1.
  await p.evaluate(() => window.__tabs[0].ponerFen("rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 1"));
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  for (const [dir, tnr, mesa] of [[10003, "222", 1], [10002, "111", 2], [10001, "111", 1]]) {
    const fila = "#directo-tableros tr:has(th:has-text('" + dir + "')) ";
    await p.selectOption(fila + "select[aria-label^='Categoría']", tnr);
    await p.fill(fila + "input[aria-label^='Mesa']", String(mesa));
    await p.dispatchEvent(fila + "input[aria-label^='Mesa']", "change");
  }
  const avisos = () => p.$$eval("#directo-alertas li", (l) => l.map((x) => x.textContent));
  const esperarAviso = (re, sin) => p.waitForFunction(([re, sin]) => [...document.querySelectorAll("#directo-alertas li")].some((x) => new RegExp(re).test(x.textContent)) !== !!sin, [re, sin], { timeout: 30000 });

  // 1. El armado, sin tocar nada.
  // Hasta que lee también el reloj (en una máquina lenta, el primer aviso sale antes y dice «no se lee el reloj»).
  await esperarAviso("Armado de la ronda 1 de Sub-12: 1 de 2 mesas por arreglar\\. Mesa 1: un caballo blanco está en f3 y va en g1\\.$");
  igual("el armado de la ronda que va a empezar sale solo: qué mesa y qué arreglar, con la pieza y sus casillas",
    (await avisos()).find((x) => /Armado/.test(x)), "Armado de la ronda 1 de Sub-12: 1 de 2 mesas por arreglar. Mesa 1: un caballo blanco está en f3 y va en g1.");
  await p.click("#btn-directo-listo");
  cierto("«¿Está todo listo?» dice lo mismo, con la pieza", (await p.textContent("#directo-listo-lista")).includes("un caballo blanco está en f3 y va en g1"), await p.textContent("#directo-listo-lista"));
  await p.evaluate(() => window.__armar(0));
  await esperarAviso("Armado de la ronda", true);
  cierto("al arreglarlo, el aviso se va solo", true);

  // 2. Los atajos.
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press("m");
  igual("M lleva al campo «Ir a la mesa»", await p.evaluate(() => document.activeElement.id), "directo-ir-mesa");
  await p.keyboard.type("1");
  await p.keyboard.press("Enter");
  igual("una mesa que está en dos categorías: pide la categoría, con un ejemplo", await p.textContent("#directo-ir-msg"),
    "La mesa 1 está en Sub-12 y Abierto: escribe también la categoría (por ejemplo «Sub-12 1»).");
  await p.fill("#directo-ir-mesa", "sub-12 2");
  await p.keyboard.press("Enter");
  igual("con la categoría (sin importar mayúsculas), abre esa mesa y el foco va a su título",
    [await p.evaluate(() => document.activeElement.id), /10002/.test(await p.textContent("#directo-detalle-titulo"))], ["directo-detalle-titulo", true]);
  await p.keyboard.press("r");
  igual("R lleva al resultado de la mesa elegida", await p.evaluate(() => document.activeElement.getAttribute("aria-label")), "Resultado del tablero 10002");
  await p.focus("#directo-detalle-titulo");
  await p.keyboard.press("Escape");
  igual("Esc suelta la mesa", await p.textContent("#directo-detalle-titulo"), "Ninguna mesa elegida");
  await p.keyboard.press("?");
  igual("? abre la lista de atajos", [await p.evaluate(() => document.getElementById("directo-atajos").open), await p.evaluate(() => document.activeElement.tagName)], [true, "SUMMARY"]);
  await p.focus("#directo-ir-mesa");
  await p.keyboard.press("a");
  igual("escribiendo en un campo, las letras son letras", await p.inputValue("#directo-ir-mesa"), "sub-12 2a");

  // 3. Mate en la mesa 1 (gana negras 1); en la mesa 2 se juega.
  for (const san of ["f3", "e5", "g4", "Qh4#"]) { await p.evaluate((s) => window.__jugar(0, s, 2), san); await p.waitForTimeout(600); }
  await p.evaluate(() => window.__jugar(1, "e4", 2));
  await p.waitForFunction(() => [...document.querySelectorAll("#directo-tableros tr")].some((tr) => /10001/.test(tr.querySelector("th").textContent) && tr.querySelector("[data-estado]").dataset.estado === "terminada"), null, { timeout: 15000 });

  // 4. La clasificación en vivo, sin retraso.
  await p.selectOption("#directo-sala-cat", "111");
  await p.selectOption("#directo-sala-ver", "mesas-clas");
  const [sala] = await Promise.all([p.waitForEvent("popup"), p.click("#btn-directo-sala")]);
  await sala.waitForFunction(() => document.querySelectorAll("#sala-clas tbody tr").length === 4, null, { timeout: 15000 });
  const clas = (w) => w.evaluate(() => [document.querySelector("#sala-clas h2").textContent, document.querySelector("#sala-clas .nota").textContent,
    [...document.querySelectorAll("#sala-clas tbody tr")].map((tr) => [...tr.children].map((c) => c.textContent).join(" | "))]);
  igual("la clasificación en vivo: los puntos de antes más el mate; las que se juegan, marcadas; provisional",
    await clas(sala), ["Clasificación en vivo · Sub-12", "Ronda 1: 1 partida en juego. Provisional, sin desempates.",
      ["1 | Sub-12 R1 negras 2 · en juego | 3", "2 | Sub-12 R1 negras 1 | 2½", "3 | Sub-12 R1 blancas 1 | 2", "4 | Sub-12 R1 blancas 2 · en juego | 1"]]);
  cierto("junto a las mesas", await sala.evaluate(() => document.querySelectorAll("#sala-mesas article").length === 2 && document.getElementById("sala-clas").checkVisibility()));
  await sala.close();

  // 5. La evaluación: sin retraso no; con 15 min, sí, y la clasificación espera a que el público vea el final.
  await p.check("#directo-sala-eval");
  await p.click("#btn-directo-sala");
  cierto("la evaluación sin retraso no abre la sala: dice por qué", /^La evaluación del motor va solo con «Con el retraso de Lichess» y 15 minutos o más/.test(await p.textContent("#directo-sala-texto")), await p.textContent("#directo-sala-texto"));
  await p.check("#directo-sala-retraso");
  const [sala2] = await Promise.all([p.waitForEvent("popup"), p.click("#btn-directo-sala")]);
  await sala2.waitForFunction(() => [...document.querySelectorAll("#sala-mesas .eval-texto")].length === 2 && [...document.querySelectorAll("#sala-mesas .eval-texto")].every((x) => x.textContent && x.textContent !== "…"), null, { timeout: 90000 });
  const ev = await sala2.evaluate(() => [...document.querySelectorAll("#sala-mesas article")].map((a) => [a.querySelector(".eval").checkVisibility(), a.querySelector(".eval-texto").textContent, a.querySelector(".eval").getAttribute("aria-label"), a.querySelector(".eval-blancas").style.width]));
  cierto("con 15 min de retraso: cada mesa con su barra y el número escrito (la posición de hace 15 min: la inicial)",
    ev.every(([vis, t, aria, w]) => vis && /^([+−]\d+,\d|0,0)$/.test(t) && aria === "Evaluación del motor: " + t && /^\d+%$/.test(w)), JSON.stringify(ev));
  igual("y la clasificación con retraso no adelanta el mate que el público todavía no vio",
    (await clas(sala2))[1], "Ronda 1: 2 partidas en juego. Provisional, sin desempates.");
  await sala2.close();

  // 6. Los códigos QR de la ronda.
  const [qr] = await Promise.all([p.waitForEvent("popup"), p.click("#directo-categorias button:has-text('Códigos QR de la ronda 1')")]);
  // «Preparando los códigos…» también dice «código»: se espera el final.
  await qr.waitForFunction(() => /^\d+ código/.test((document.getElementById("estado") || {}).textContent || ""), null, { timeout: 15000 });
  igual("una hoja con un código por mesa: a su partida en Lichess si ya está, si no a la ronda; con el retraso escrito y la marca de agua",
    await qr.evaluate(() => [document.querySelector("h1").textContent, document.querySelector("header p").textContent, document.getElementById("estado").textContent,
      [...document.querySelectorAll("article")].map((a) => [a.querySelector("h2").textContent, a.querySelector("a").getAttribute("href"), !!a.querySelector("svg.qr path"), /marca-agua-ajedrez-integral/.test(a.querySelector("img.marca").src)])]),
    ["Sigue la partida · Sub-12 · Ronda 1", "Escanea el código de tu mesa con la cámara del celular: abre la partida en Lichess. Las jugadas se ven con 15 minutos de retraso.",
      "2 códigos; 1 lleva a la ronda entera (Lichess todavía no tenía esa partida).",
      [["Mesa 1", "https://lichess.org/broadcast/sub-12/ronda-1/rondaA01/PartA001", true, true], ["Mesa 2", "https://lichess.org/broadcast/sub-12/ronda-1/rondaA01", true, true]]]);
  cierto("va a la ronda PÚBLICA (la de la copia privada nunca)", pedidosLichess.includes("/api/broadcast/-/-/rondaA01"), pedidosLichess.join(" "));
  await qr.close();

  // 7. El informe del día, con un tablero que dejó de contestar.
  await p.evaluate(() => { window.__mudos = [10003]; });
  await esperarAviso("Tablero 10003 .*no contesta");
  // «A» con el tablero todavía callado: si vuelve a contestar antes, el
  // «no contesta» se va y queda solo el aviso de su salud («Atención: … se
  // cayó 1 vez»). En la máquina lenta del CI pasaba eso (PR #1810).
  await p.evaluate(() => { document.activeElement.blur(); });
  await p.keyboard.press("a");
  igual("A va al aviso siguiente", await p.evaluate(() => document.activeElement.closest("#directo-alertas") ? document.activeElement.textContent.slice(0, 30) : null), "Problema: Tablero 10003 (Abier");
  await p.evaluate(() => { window.__mudos = []; });
  await p.click("#btn-directo-informe");
  const lineas = await p.$$eval("#directo-informe-lista li", (l) => l.map((x) => x.textContent));
  igual("el informe: partidas de hoy (las que tienen jugadas), completas, por categoría y los avisos que salieron",
    lineas.slice(0, 2).concat([lineas.find((l) => /^Avisos/.test(l))]),
    ["Partidas transmitidas hoy: 2 (5 jugadas). Completas: 1 (con resultado y sin jugadas anotadas a mano ni rehechas); con resultado: 1.",
      "Sub-12: ronda 1; 2 partidas, 1 completa.", "Avisos: 1 tablero sin respuesta."]);
  igual("el foco va al título del informe", await p.evaluate(() => document.activeElement.id), "t-directo-informe");
  const [bajada] = await Promise.all([p.waitForEvent("download"), p.click("#directo-informe-bajar")]);
  const texto = fs.readFileSync(await bajada.path(), "utf8");
  cierto("se baja con la fecha de Costa Rica y lo mismo que se ve", /^informe-transmision-\d{4}-\d{2}-\d{2}[.]txt$/.test(bajada.suggestedFilename()) && texto.includes("Ajedrez Integral") && texto.includes(lineas[0]), bajada.suggestedFilename() + " | " + texto.slice(0, 200));
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

async function pruebaOcho(browser) {
  console.log("\n=== pareo-dgt.html: mesas para mirar, tiempo por jugada, comentarios, imágenes para redes ===");
  const ctx = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  const subidas = [];
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await ctx.route("https://lichess.org/**", (r) => {
    const ruta = new URL(r.request().url()).pathname;
    if (r.request().method() === "POST") subidas.push(ruta + " " + (r.request().postData() || ""));
    if (ruta === "/api/account") return r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ id: "oscar", username: "Oscar" }) });
    return r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" });
  });
  await p.addInitScript(preparar);
  await p.addInitScript(() => {
    const e = JSON.parse(localStorage.getItem("pareo-dgt"));
    if (e.listoOcho) return;
    const r = e.torneos[0].rondas[1];
    const pts = [[2, 1.5], [1, 3]];
    r.pareo.mesas.forEach((m, i) => { m.blancas.puntos = pts[i][0]; m.negras.puntos = pts[i][1]; m.blancas.elo = 1500 + i; m.negras.elo = 1400 + i; });
    e.listoOcho = true;
    localStorage.setItem("pareo-dgt", JSON.stringify(e));
  });
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  for (const [dir, tnr, mesa] of [[10003, "222", 1], [10002, "111", 2], [10001, "111", 1]]) {
    const fila = "#directo-tableros tr:has(th:has-text('" + dir + "')) ";
    await p.selectOption(fila + "select[aria-label^='Categoría']", tnr);
    await p.fill(fila + "input[aria-label^='Mesa']", String(mesa));
    await p.dispatchEvent(fila + "input[aria-label^='Mesa']", "change");
  }
  // Mesa 1: las negras piensan un rato y les quedan 50 s.
  await p.evaluate(() => window.__jugar(0, "e4", 3));
  await p.waitForTimeout(1600);
  await p.evaluate(() => window.__jugar(0, "e5", 250));
  await p.waitForFunction(() => /e5/.test(document.getElementById("directo-tableros").textContent), null, { timeout: 15000 });

  // 1. El comentario, en el panel de la mesa.
  await p.fill("#directo-ir-mesa", "Sub-12 1");
  await p.press("#directo-ir-mesa", "Enter");
  cierto("con la mesa elegida, el campo para comentar se ve", await p.isVisible("#directo-comentario"));
  await p.click("#directo-comentar button[type=submit]");
  igual("sin texto no comenta", await p.textContent("#directo-comentario-msg"), "Escribe el comentario.");
  await p.fill("#directo-comentario", "¡Qué defensa! {sin} [%clk 9:99]");
  await p.click("#directo-comentar button[type=submit]");
  igual("el comentario va a la última jugada, limpio (sin llaves ni «[%»)", [await p.textContent("#directo-comentario-msg"), await p.$$eval("#directo-comentarios li span", (l) => l.map((x) => x.textContent))],
    ["Comentario puesto en 1… e5. Va a Lichess con la próxima subida.", ["1… e5: ¡Qué defensa! sin [ %clk 9:99]"]]);
  igual("en el PGN, en el mismo { } que el reloj de esa jugada", L.textoPgn(["e4", "e5"], [297, 50], "*", { 1: "¡Qué defensa! {sin} [%clk 9:99]" }),
    "1. e4 { [%clk 0:04:57] } e5 { ¡Qué defensa! sin [ %clk 9:99] [%clk 0:00:50] } *");

  // 2. La sala en vivo: el apuro, lo que pensó y el comentario.
  await p.selectOption("#directo-sala-cat", "111");
  const [sala] = await Promise.all([p.waitForEvent("popup"), p.click("#btn-directo-sala")]);
  await sala.waitForFunction(() => document.getElementById("sala-destacadas") && document.getElementById("sala-destacadas").checkVisibility(), null, { timeout: 15000 });
  const mesa1 = () => sala.evaluate(() => { const a = [...document.querySelectorAll("#sala-mesas article")].find((x) => /^Mesa 1/.test(x.querySelector("h2").textContent));
    return { franja: document.getElementById("sala-destacadas").textContent, destacada: a.classList.contains("destacada"), destacar: a.querySelector(".destacar").checkVisibility() ? a.querySelector(".destacar").textContent : null,
      negras: a.querySelectorAll(".jug")[1].children[1].textContent, color: getComputedStyle(a.querySelectorAll(".jug")[1].children[1]).color, pensar: a.querySelector(".pensar").textContent,
      coment: a.querySelector(".coment").checkVisibility() ? a.querySelector(".coment").textContent : null }; });
  const m1 = await mesa1();
  igual("la mesa en apuro, marcada para mirar: arriba y en su tarjeta, con el porqué escrito", [m1.franja, m1.destacada, m1.destacar],
    ["Para mirar ahora: Mesa 1: apuro de tiempo: a las negras les quedan 0:50", true, "★ Para mirar: apuro de tiempo: a las negras les quedan 0:50"]);
  igual("el reloj en apuro dice «apuro» (y cambia de color, pero no solo eso)", [m1.negras, m1.color], ["0:50 · apuro", "rgb(252, 165, 165)"]);
  cierto("cuánto pensó la última jugada y cuánto lleva el que está en turno", /^Última jugada: pensó 0:0[12] · Piensan las blancas: \d+:\d\d$/.test(m1.pensar), m1.pensar);
  igual("el comentario, en su mesa", m1.coment, "Comentario (1… e5): ¡Qué defensa! sin [ %clk 9:99]");
  const otra = await sala.evaluate(() => [...document.querySelectorAll("#sala-mesas article")].filter((x) => !/^Mesa 1/.test(x.querySelector("h2").textContent)).map((a) => a.classList.contains("destacada")));
  igual("la que no tiene nada, sin marcar", otra, [false]);
  await sala.close();

  // 3. Con retraso: lo de hace 15 min (nada todavía): ni apuro ni comentario.
  await p.check("#directo-sala-retraso");
  await p.fill("#retraso", "15");
  await p.dispatchEvent("#retraso", "change");
  await p.waitForFunction(() => window.PareoDGTPagina.retraso() === 15);
  const [sala2] = await Promise.all([p.waitForEvent("popup"), p.click("#btn-directo-sala")]);
  await sala2.waitForFunction(() => document.querySelectorAll("#sala-mesas article").length === 2, null, { timeout: 15000 });
  await sala2.waitForTimeout(600);
  igual("con retraso, la sala no adelanta el apuro ni el comentario de una jugada que todavía no se ve",
    await sala2.evaluate(() => [document.getElementById("sala-destacadas").checkVisibility(), [...document.querySelectorAll(".coment")].some((x) => x.checkVisibility()), [...document.querySelectorAll(".jug span:last-child")].some((x) => /apuro/.test(x.textContent))]),
    [false, false, false]);
  await sala2.close();
  await p.uncheck("#directo-sala-retraso");
  await p.uncheck("#directo-sala-destacar");
  const [sala3] = await Promise.all([p.waitForEvent("popup"), p.click("#btn-directo-sala")]);
  await sala3.waitForFunction(() => document.querySelectorAll("#sala-mesas article").length === 2, null, { timeout: 15000 });
  await sala3.waitForTimeout(600);
  igual("sin «Marcar las mesas para mirar»: ni franja ni marca (el reloj sigue diciendo «apuro»)",
    await sala3.evaluate(() => [document.getElementById("sala-destacadas").checkVisibility(), document.querySelectorAll("article.destacada").length, [...document.querySelectorAll(".jug span:last-child")].some((x) => /apuro/.test(x.textContent))]),
    [false, 0, true]);
  cierto("y la página lo dice", /sin marcar las mesas para mirar/.test(await p.textContent("#directo-sala-texto")), await p.textContent("#directo-sala-texto"));
  await sala3.close();

  // 4. Las imágenes para redes: la mesa 2 termina con mate; la 1 se sigue jugando.
  for (const san of ["f3", "e5", "g4", "Qh4#"]) { await p.evaluate((s) => window.__jugar(1, s, 2), san); await p.waitForTimeout(500); }
  await p.waitForFunction(() => [...document.querySelectorAll("#directo-tableros tr")].some((tr) => /10002/.test(tr.querySelector("th").textContent) && tr.querySelector("[data-estado]").dataset.estado === "terminada"), null, { timeout: 15000 });
  await p.evaluate(() => { window.__marcas = 0; const m = TablaImagen.marcar; TablaImagen.marcar = (c) => { window.__marcas += 1; return m(c); }; });
  const [img] = await Promise.all([p.waitForEvent("popup"), p.click("#directo-categorias button:has-text('Imágenes para redes de la ronda 1')")]);
  await img.waitForFunction(() => /lista/.test((document.getElementById("estado") || {}).textContent || ""), null, { timeout: 20000 });
  const hoja = await img.evaluate(() => [document.querySelector("h1").textContent, document.getElementById("estado").textContent,
    [...document.querySelectorAll("figure")].map((f) => [f.querySelector("figcaption").textContent, f.querySelector("img").alt, f.querySelector("img").naturalWidth + "x" + f.querySelector("img").naturalHeight, f.querySelector("a").getAttribute("download")])]);
  igual("una imagen por partida terminada (la que se juega, no: sería en vivo) y la clasificación provisional",
    [hoja[0], hoja[1], hoja[2].map((x) => x[0]), hoja[2].map((x) => x[3]), hoja[2][0][2]],
    ["Imágenes para redes · Sub-12 · Ronda 1", "2 imágenes listas. Sin imagen todavía (se siguen jugando o no tienen tablero): la mesa 1.",
      ["Mesa 2 · Sub-12 R1 blancas 2 – Sub-12 R1 negras 2 · 0–1: ganan las negras", "Clasificación (provisional)"],
      ["sub-12-ronda-1-mesa-2.png", "sub-12-ronda-1-clasificacion.png"], "1080x1350"]);
  igual("cada una con su texto alternativo, con el resultado escrito", hoja[2][0][1], "Mesa 2: Sub-12 R1 blancas 2 (blancas) contra Sub-12 R1 negras 2 (negras), 0–1: ganan las negras. Posición final.");
  igual("con la marca de agua (la de la mesa la pone TablaImagen.marcar)", await p.evaluate(() => window.__marcas), 1);
  // La posición final está dibujada: la dama negra en h4 (casilla oscura, la pieza oscura en su centro).
  const pix = await p.evaluate(async () => {
    const c = await PareoDGTImagenes.mesa({ mesa: 2, blancas: "A", negras: "B", resultado: "0-1", fen: "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3", ultima: "d8h4", jugadas: 4 }, { categoria: "Sub-12", ronda: 1 });
    const x = c.getContext("2d"), cas = 900 / 8, bx = 90, by = 236;
    const en = (col, fil) => [...x.getImageData(Math.round(bx + col * cas + cas / 2), Math.round(by + fil * cas + cas * 0.55), 1, 1).data].slice(0, 3);
    return { h4: en(7, 4), a5: en(0, 3), banda: [...x.getImageData(10, 10, 1, 1).data].slice(0, 3) };
  });
  cierto("la imagen: la banda azul arriba y la dama negra en h4, encima de la casilla marcada", pix.banda.join() === "28,56,112" && pix.h4.every((v) => v < 90) && pix.a5.some((v) => v > 120), JSON.stringify(pix));
  const [bajada] = await Promise.all([img.waitForEvent("download"), img.click("figure a")]);
  igual("se baja con su nombre", bajada.suggestedFilename(), "sub-12-ronda-1-mesa-2.png");
  await img.close();

  // 5. El informe: la jugada más pensada, las partidas con apuro y los comentarios.
  await p.click("#btn-directo-informe");
  const lineas = await p.$$eval("#directo-informe-lista li", (l) => l.map((x) => x.textContent));
  cierto("el informe dice la jugada más pensada, con su mesa", lineas.some((l) => /^La jugada más pensada: 1… e5, en la mesa 1 de Sub-12 \(0:0[12]\)\.$/.test(l)), lineas.join(" | "));
  cierto("las partidas que llegaron al apuro y los comentarios", lineas.includes("Partidas que llegaron al apuro de tiempo (menos de un minuto en el reloj): 1.") && lineas.includes("Comentarios puestos para Lichess: 1."), lineas.join(" | "));
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

async function pruebaNube(browser) {
  console.log("\n=== pareo-dgt.html: el respaldo automático en la nube ===");
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await ctx.route("https://lichess.org/**", (r) => r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }));
  await p.addInitScript(() => { window.PAREO_DGT_NUBE_MS = 400; });
  // El libro del informe de cierre se prueba en pruebaTrece: aquí, quieto, para que «si nada cambió» no dependa de su vuelta.
  await p.addInitScript(() => { window.PAREO_DGT_CIERRE_MS = 1e9; });
  await p.addInitScript(preparar);
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  await p.waitForTimeout(1500);
  igual("sin puertos conectados no sube nada (una computadora nueva no pisa el respaldo bueno)", await p.evaluate(() => [window.__subidasNube || 0, localStorage.getItem("prueba-nube")]), [0, null]);
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  const fila = "#directo-tableros tr:has(th:has-text('10001')) ";
  await p.selectOption(fila + "select[aria-label^='Categoría']", "111");
  await p.fill(fila + "input[aria-label^='Mesa']", "1");
  await p.dispatchEvent(fila + "input[aria-label^='Mesa']", "change");
  await p.evaluate(() => window.__jugar(0, "e4", 3));
  await p.waitForFunction(() => /e4/.test(localStorage.getItem("prueba-nube") || ""), null, { timeout: 15000 });
  const nube = await p.evaluate(() => JSON.parse(localStorage.getItem("prueba-nube")));
  igual("con los puertos conectados se guarda sola: la misma copia del .json, de su dueño, sin la clave de Lichess",
    [nube.dueno_id, nube.copia.tipo, Object.keys(nube.copia.claves).sort().join(","), JSON.stringify(nube).includes("lip_prueba")],
    ["a", "pareo-dgt-copia", "pareo-dgt,pareo-dgt-cortes,pareo-dgt-directo", false]);
  cierto("y lo dice, con la hora", /^Respaldo en la nube guardado a las .+\. Se guarda solo cada poco si algo cambió\.$/.test(await p.textContent("#directo-nube-estado")), await p.textContent("#directo-nube-estado"));
  // Lo que sigue a la jugada (lo mandado a Lichess, el reloj) se guarda un
  // momento después y es un cambio de verdad: en el CI, más lento, caía tras
  // la subida de «e4» y daba una subida más (esperaba 2, salió 3, dos veces).
  // Se espera a que el estado se asiente: un segundo entero sin subir. Si la
  // página subiera sin parar, nunca se asienta y la comprobación falla igual.
  for (let i = 0, n = -1; i < 10; i++) {
    const ahora = await p.evaluate(() => window.__subidasNube);
    if (ahora === n) break;
    n = ahora;
    await p.waitForTimeout(1000);
  }
  const antes = await p.evaluate(() => window.__subidasNube);
  await p.waitForTimeout(1500);
  igual("si nada cambió, no vuelve a subir", await p.evaluate(() => window.__subidasNube), antes);
  await p.evaluate(() => { window.__nubeFalla = true; window.__jugar(0, "e5", 3); });
  await p.waitForFunction(() => /^No se pudo guardar/.test(document.getElementById("directo-nube-estado").textContent), null, { timeout: 15000 });
  cierto("sin internet, lo dice (en rojo y escrito) y recuerda la copia en archivo", /^No se pudo guardar el respaldo en la nube \(sin internet\): se vuelve a intentar solo\. Mientras, «Bajar la copia» sigue sirviendo\.$/.test(await p.textContent("#directo-nube-estado")) &&
    await p.evaluate(() => document.getElementById("directo-nube-estado").dataset.error === "1"));
  await p.evaluate(() => { window.__nubeFalla = false; });
  await p.waitForFunction(() => /e5/.test(localStorage.getItem("prueba-nube") || ""), null, { timeout: 15000 });
  cierto("al volver internet, sube lo que faltaba", true);

  // Otra computadora: sin nada de la transmisión (solo la nube, que es otra cuenta en la vida real... aquí la misma).
  await p.evaluate(() => { for (const k of ["pareo-dgt", "pareo-dgt-directo", "pareo-dgt-directo-archivo", "pareo-dgt-reloj", "prueba-permiso"]) localStorage.removeItem(k); localStorage.setItem("pareo-dgt", JSON.stringify({ torneos: [] })); });
  await p.reload({ waitUntil: "networkidle" });
  await p.click("#directo-otra summary");
  await p.click("#directo-nube-traer");
  await p.waitForSelector("text=¿Traer el respaldo de la nube?", { timeout: 10000 });
  cierto("antes de reemplazar, pregunta, con la fecha y la hora del respaldo", /^Respaldo encontrado: del .+ a las .+\.$/.test(await p.textContent("#directo-nube-estado")), await p.textContent("#directo-nube-estado"));
  await Promise.all([p.waitForNavigation({ waitUntil: "networkidle" }), p.getByRole("button", { name: "Traer el respaldo", exact: true }).click()]);
  const traido = await p.evaluate(() => [JSON.parse(localStorage.getItem("pareo-dgt")).torneos.length, /e5/.test(localStorage.getItem("pareo-dgt-directo") || ""), document.getElementById("directo-otra-estado").textContent]);
  igual("trae las categorías y las partidas, y dice qué sigue", [traido[0], traido[1], /^Copia cargada\. Conecta Lichess/.test(traido[2])], [2, true, true]);
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

function pruebaEntradaYLlamar() {
  console.log("\n=== La cuenta regresiva, la pantalla de la entrada y a quién se llama (lógica) ===");
  const E = require("../js/pareo-dgt-entrada.js");
  const K = require("../js/pareo-dgt-llamar.js");
  const P = require("../js/pareo/dgt.js");
  const t0 = Date.UTC(2026, 11, 27, 15, 0);
  igual("la cuenta: minutos y segundos, con horas si falta más de una, y nada si falta mucho o ya empezó hace rato",
    [E.cuenta(3, t0 + 272000, t0), E.cuenta(3, t0 + 3700000, t0), E.cuenta(3, t0 + 7 * 3600000, t0), E.cuenta(3, t0 - 30000, t0), E.cuenta(3, t0 - 61000, t0), E.cuenta(3, null, t0)],
    ["La ronda 3 empieza en 4:32", "La ronda 3 empieza en 1:01:40", "", "La ronda 3 está empezando", "", ""]);
  const j = (n) => ({ nombre: "J" + n, elo: 1500 + n });
  const mesas = Array.from({ length: 20 }, (_, i) => ({ mesa: i + 1, blancas: j(i * 2 + 1), negras: j(i * 2 + 2), resultado: "" }));
  mesas.push({ mesa: 21, blancas: j(99), negras: null, sinRival: "bye", resultado: "+" });
  const ant = { mesas: [{ mesa: 1, blancas: j(1), negras: j(2), resultado: "½ - ½" }, { mesa: 2, blancas: j(3), negras: j(4), resultado: "0 - 1" }, { mesa: 3, blancas: j(5), negras: j(6), resultado: "" }] };
  const ps = E.paginas([{ tnr: "1", nombre: "Sub-12", actual: { ronda: 3, pareo: { mesas } }, anterior: { ronda: 2, pareo: ant } }], P.resultadoCR, 16);
  igual("el pareo de la ronda, por partes si no cabe; después los resultados de la anterior (sin las que no tienen)",
    ps.map((x) => [x.titulo, x.tipo, x.parte + "/" + x.partes, x.filas.length]),
    [["Sub-12 · Ronda 3: pareo", "pareo", "1/2", 16], ["Sub-12 · Ronda 3: pareo", "pareo", "2/2", 5], ["Sub-12 · Ronda 2: resultados", "resultados", "1/1", 2]]);
  igual("cada fila con sus nombres y Elo; quien descansa, dicho; los resultados escritos", [ps[1].filas[4], ps[2].filas.map((f) => f.resultado)],
    [{ mesa: 21, blancas: "J99 (1599)", negras: "bye", resultado: "+", reloj: "" }, ["½ – ½", "0 – 1"]]);
  const vence = new Date(t0 + 86400000).toISOString(), vencio = new Date(t0 - 1000).toISOString();
  const as = [{ id: "a", tnr: "1", mesa_desde: 1, mesa_hasta: 10, vence, revocada: false, creada: "2026-12-01" },
    { id: "b", tnr: "1", mesa_desde: 5, mesa_hasta: 8, vence, revocada: false, creada: "2026-12-02" },
    { id: "c", tnr: "1", mesa_desde: 11, mesa_hasta: 20, vence, revocada: true }, { id: "d", tnr: "1", mesa_desde: 11, mesa_hasta: 20, vence: vencio },
    { id: "e", tnr: "2", mesa_desde: 11, mesa_hasta: 20, vence }];
  igual("el árbitro de la mesa: el enlace vigente que la cubre en ese torneo (el más nuevo); apagado, vencido u otro torneo no",
    [K.arbitroDe(as, "1", 3, t0).id, K.arbitroDe(as, "1", 6, t0).id, K.arbitroDe(as, "1", 12, t0)], ["a", "b", null]);
  igual("el aviso dice la mesa, para qué y quiénes juegan", K.texto({ mesa: 4, blancas: "Ana", negras: "Luis" }, "ilegal"),
    "Mesa 4 · Parece que hubo una jugada ilegal (Ana – Luis). Lo vio la transmisión de los tableros.");
}

async function pruebaNueve(browser) {
  console.log("\n=== pareo-dgt.html: cuenta regresiva, pantalla de la entrada, llamar al árbitro y resumen para redes ===");
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  const relojes = [];
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => {
    let b = {};
    try { b = JSON.parse(r.request().postData() || "{}"); } catch (_) { /* nada */ }
    if (b.accion === "reloj") { relojes.push(b); return r.fulfill({ contentType: "application/json", body: JSON.stringify({ mandados: 1 }) }); }
    return r.fulfill({ contentType: "application/json", body: "{}" });
  });
  await ctx.route("https://lichess.org/**", (r) => r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }));
  await p.addInitScript(() => { window.PAREO_DGT_ENTRADA_ROTAR_S = 1; });
  await p.addInitScript(preparar);
  // La ronda de Sub-12 empieza en unos 5 minutos (hora de Costa Rica); Abierto ya tiene su resultado.
  await p.addInitScript(() => {
    const e = JSON.parse(localStorage.getItem("pareo-dgt"));
    if (e.listoNueve) return;
    const d = new Date(Date.now() + 5 * 60000 + 30000 - 6 * 3600000), dos = (x) => String(x).padStart(2, "0");
    const r1 = e.torneos[0].rondas[1].pareo, r2 = e.torneos[1].rondas[1].pareo;
    r1.fecha = d.getUTCFullYear() + "." + dos(d.getUTCMonth() + 1) + "." + dos(d.getUTCDate());
    r1.hora = (d.getUTCHours() % 12 || 12) + ":" + dos(d.getUTCMinutes()) + (d.getUTCHours() >= 12 ? "pm" : "am");
    for (const r of [r1, r2]) for (const m of r.mesas) { m.blancas.puntos = 0; m.negras.puntos = 0; }
    r2.mesas[0].resultado = "1 - 0";
    e.listoNueve = true;
    localStorage.setItem("pareo-dgt", JSON.stringify(e));
  });
  await p.goto(BASE + "/pareo-dgt.html?evento=metro", { waitUntil: "networkidle" });

  // 1. La cuenta regresiva, junto a «¿Está todo listo?» y en la sala.
  await p.waitForFunction(() => /empieza en/.test(document.getElementById("directo-cuenta").textContent), null, { timeout: 5000 });
  const c1 = await p.textContent("#directo-cuenta");
  cierto("junto a «¿Está todo listo?»: la categoría que empieza primero y cuánto falta", /^Sub-12: la ronda 1 empieza en [45]:\d\d$/.test(c1), c1);
  await p.waitForTimeout(1200);
  cierto("y corre sola, segundo a segundo", (await p.textContent("#directo-cuenta")) !== c1);
  await p.selectOption("#directo-sala-cat", "111");
  const [sala] = await Promise.all([p.waitForEvent("popup"), p.click("#btn-directo-sala")]);
  await sala.waitForFunction(() => /empieza en/.test((document.getElementById("sala-cuenta") || {}).textContent || ""), null, { timeout: 5000 });
  cierto("en la sala de la categoría, «La ronda 1 empieza en …»", /^La ronda 1 empieza en [45]:\d\d$/.test(await sala.textContent("#sala-cuenta")), await sala.textContent("#sala-cuenta"));
  await sala.close();

  // 2. La pantalla de la entrada: pasa sola por las categorías.
  const [ent] = await Promise.all([p.waitForEvent("popup"), p.click("#btn-directo-entrada")]);
  const vistas = new Map();
  for (let i = 0; i < 30 && vistas.size < 2; i++) {
    const v = await ent.evaluate(() => [document.getElementById("e-h1").textContent, [...document.querySelectorAll("#e-filas tr")].map((tr) => [...tr.children].map((td) => td.textContent).join(" | ")), document.getElementById("e-cuenta").textContent]);
    if (v[0]) vistas.set(v[0], v);
    await ent.waitForTimeout(300);
  }
  const sub = vistas.get("Sub-12 · Ronda 1: pareo"), abi = vistas.get("Abierto · Ronda 1: resultados");
  igual("el pareo de Sub-12 (mesa, blancas y negras con su Elo) con su cuenta regresiva",
    sub && [sub[1], /^La ronda 1 empieza en/.test(sub[2])], [["1 | Sub-12 R1 blancas 1 (1801) | Sub-12 R1 negras 1 (1802) | ", "2 | Sub-12 R1 blancas 2 (1803) | Sub-12 R1 negras 2 (1804) | "], true]);
  igual("y, sola, la de Abierto: con todo jugado, son sus resultados", abi && abi[1], ["1 | Abierto R1 blancas 1 (1801) | Abierto R1 negras 1 (1802) | 1 – 0"]);
  await ent.close();

  // 3. Llamar al árbitro de la mesa.
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  for (const [dir, tnr, mesa] of [[10002, "111", 2], [10001, "111", 1]]) {
    const fila = "#directo-tableros tr:has(th:has-text('" + dir + "')) ";
    await p.selectOption(fila + "select[aria-label^='Categoría']", tnr);
    await p.fill(fila + "input[aria-label^='Mesa']", String(mesa));
    await p.dispatchEvent(fila + "input[aria-label^='Mesa']", "change");
  }
  await p.fill("#directo-ir-mesa", "Sub-12 1");
  await p.press("#directo-ir-mesa", "Enter");
  await p.evaluate((v) => { window.__asignaciones = [{ id: "as1", tnr: "111", arbitro: "Karla", mesa_desde: 1, mesa_hasta: 10, vence: v, revocada: false }]; }, new Date(Date.now() + 86400000).toISOString());
  await p.selectOption("#directo-llamar-motivo", "ilegal");
  await p.click("#directo-llamar-boton");
  await p.waitForFunction(() => /^Listo/.test(document.getElementById("directo-llamar-msg").textContent), null, { timeout: 5000 });
  igual("con árbitro en esa mesa: el aviso le llega a su tablet, con la mesa, el motivo y quiénes juegan",
    await p.evaluate(() => window.__avisos), [{ de: "organizacion", asignacion_id: "as1", mesa: 1, texto: "Mesa 1 · Parece que hubo una jugada ilegal (Sub-12 R1 blancas 1 – Sub-12 R1 negras 1). Lo vio la transmisión de los tableros." }]);
  cierto("y dice a quién le llegó", /^Listo: le llegó a Karla \(mesas 1 a 10 de Sub-12\)\./.test(await p.textContent("#directo-llamar-msg")), await p.textContent("#directo-llamar-msg"));
  igual("sin llamar al principal", relojes.length, 0);
  await p.evaluate(() => { window.__asignaciones[0].revocada = true; });
  await p.click("#directo-llamar-boton");
  await p.waitForFunction(() => /no tiene un árbitro/.test(document.getElementById("directo-llamar-msg").textContent), null, { timeout: 5000 });
  igual("sin árbitro con enlace vigente: va al reloj del principal, y lo dice",
    [relojes.map((x) => [x.evento, x.titulo]), await p.evaluate(() => window.__avisos.length), await p.textContent("#directo-llamar-msg")],
    [[["metro", "Mesa 1 de Sub-12: sin árbitro"]], 1, "La mesa 1 de Sub-12 no tiene un árbitro con enlace vigente en la Mesa del árbitro: se le avisó al reloj del principal."]);

  // 4. El resumen para redes: la mesa 2 termina con mate; la 1 sigue.
  // La mesa 1 lleva más jugadas pero sigue: no es «la más larga» (sería adelantarle al público una partida en juego).
  for (const san of ["e4", "e5", "Nf3", "Nc6", "Bb5"]) { await p.evaluate((x) => window.__jugar(0, x, 3), san); await p.waitForTimeout(300); }
  for (const san of ["f3", "e5", "g4", "Qh4#"]) { await p.evaluate((s) => window.__jugar(1, s, 2), san); await p.waitForTimeout(500); }
  await p.waitForFunction(() => [...document.querySelectorAll("#directo-tableros tr")].some((tr) => /10002/.test(tr.querySelector("th").textContent) && tr.querySelector("[data-estado]").dataset.estado === "terminada"), null, { timeout: 15000 });
  await p.click("#btn-directo-redes");
  const txt = (await p.inputValue("#directo-redes-texto")).split("\n");
  igual("quién va primero en cada categoría y la partida más larga de las terminadas", txt.slice(1), [
    "Sub-12, en la ronda 1 (1 partida en juego): lidera Sub-12 R1 negras 2 con 1 punto.",
    "Abierto, después de la ronda 1: lidera Abierto R1 blancas 1 con 1 punto.",
    "La partida más larga del día: 2 jugadas, en la mesa 2 de Sub-12, ronda 1: Sub-12 R1 blancas 2 – Sub-12 R1 negras 2 (0–1).",
  ]);
  cierto("empieza con el día, en hora de Costa Rica", /^Así va el torneo hoy, .+:$/.test(txt[0]), txt[0]);
  cierto("con el foco en el título del resumen", await p.evaluate(() => document.activeElement.id === "t-directo-redes"));
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

function pruebaOctavaLogica() {
  console.log("\n=== Cámara automática, estadísticas, lo publicado y «Sigue a tu jugador» (lógica) ===");
  const C = require("../js/pareo/dgt-camara.js");
  const m = (dir, mesa, destacar, terminada) => ({ dir, orden: 0, mesa, destacar: destacar || null, terminada: !!terminada });
  const mesas = [m(1, 1), m(2, 2, { peso: 1, texto: "apuro", q: 20 }), m(3, 3), m(4, 4, null, true)];
  const e = (o) => C.elegir(Object.assign({ mesas, cadaMs: 20000, minimoMs: 6000 }, o));
  igual("la cámara: sin mesa, la más interesante; se queda su tiempo; después la siguiente para mirar o la que sigue en orden (sin las terminadas)",
    [e({ actual: null, ahora: 0 }).dir, e({ actual: 2, desde: 0, ahora: 10000 }).dir, e({ actual: 2, desde: 0, ahora: 20000 }).dir, e({ actual: 3, desde: 0, ahora: 25000 }).dir, e({ actual: 1, desde: 0, ahora: 25000 }).dir],
    [2, 2, 3, 2, 2]);
  const mate = mesas.concat([m(5, 5, { peso: 3, texto: "mate", q: null })]);
  igual("un mate a la vista la saca antes, pero no antes del mínimo", [C.elegir({ mesas: mate, actual: 2, desde: 0, ahora: 3000 }).dir, C.elegir({ mesas: mate, actual: 2, desde: 0, ahora: 7000 }).dir], [2, 5]);
  igual("con todas terminadas, igual muestra alguna", C.elegir({ mesas: [m(4, 4, null, true)], actual: null, ahora: 0 }).dir, 4);

  const K = require("../js/pareo-dgt-paquete.js");
  const L = require("../js/aperturas-lineas.js").LINEAS;
  const ruy = ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4"];
  const nombreRuy = K.apertura(ruy, L);
  cierto("la apertura sale del banco cuando la partida sigue una línea 6 medias jugadas o más", typeof nombreRuy === "string" && /Ruy L[oó]pez|Espa[ñn]ola/i.test(nombreRuy), nombreRuy);
  igual("y no se le inventa nombre a una partida que no sigue ninguna", K.apertura(["a3", "h6", "Na2", "Nh7"], L), null);
  const ps = [
    { jugadas: ruy, res: "1-0", categoria: "Sub-12", n: 1, mesa: 1, blancas: "Ana", negras: "Luis" },
    { jugadas: ["f3", "e5", "g4", "Qh4#"], res: "0-1", categoria: "Sub-12", n: 1, mesa: 2, blancas: "Eva", negras: "Juan" },
    { jugadas: ["d4", "d5", "c4", "e6"].concat(Array(60).fill("x")), res: "1/2-1/2", categoria: "Abierto", n: 2, mesa: 1, blancas: "Rosa", negras: "Pedro" },
    { jugadas: ["e4", "c5", "Nf3", "d6", "d4", "cxd4"], res: "1-0", categoria: "Abierto", n: 2, mesa: 3, blancas: "Sol", negras: "Mar" },
  ];
  const est = K.estadisticas({ oficiales: ["1-0", "1-0", "1/2-1/2", "0-1"], partidas: ps, lineas: L });
  igual("las estadísticas: porcentajes con los resultados oficiales, primeras jugadas, respuestas, victoria más rápida y la más larga", [est[0], est[1], est[2], est[est.length - 2], est[est.length - 1]], [
    "4 partidas jugadas: ganan las blancas 50 % (2), tablas 25 % (1) y ganan las negras 25 % (1).",
    "La primera jugada más jugada: 1. e4 en 2 de 4 partidas (50 %); después 1. f3 (1) y 1. d4 (1).",
    "Contra 1. e4, la respuesta más jugada: 1… e5 (1 de 2).",
    "La victoria más rápida: 2 jugadas, en la mesa 2 de Sub-12, ronda 1: Eva – Juan (0–1).",
    "La partida más larga: 32 jugadas, en la mesa 1 de Abierto, ronda 2: Rosa – Pedro (½–½).",
  ]);
  igual("sin nada terminado, lo dice", K.estadisticas({ oficiales: [], partidas: [] }), ["Todavía no hay partidas terminadas para contar."]);

  const U = require("../js/pareo-dgt-publicar.js");
  const P = require("../js/pareo/dgt.js");
  const pareo = { fecha: "2026.12.27", hora: "9:00am", mesas: [{ mesa: 1, blancas: { no: 1, nombre: "Ana Pérez", elo: 1500, puntos: 1, ficha: "x" }, negras: { no: 2, nombre: "Luis Mora", elo: 1400, puntos: 0.5 }, resultado: "1 - 0" }, { mesa: 2, blancas: { no: 3, nombre: "Eva", elo: 0, puntos: 0 }, negras: null, sinRival: "bye", resultado: "+" }] };
  const rondas = { 1: { ronda: 1, pareo, lichess: { url: "https://lichess.org/broadcast/x/r1/abc" } }, 2: { ronda: 2, pareo: Object.assign({}, pareo, { mesas: [{ mesa: 1, blancas: { nombre: "Luis Mora", elo: 1400, puntos: 0.5 }, negras: { nombre: "Ana Pérez", elo: 1500, puntos: 2 }, resultado: "" }] }), lichess: { url: "javascript:alert(1)" } } };
  const d = U.datosPublicos("  Metro  ", [{ tnr: "9", nombre: "Sub-12" }, { tnr: "8", nombre: "Vacía" }], (tnr, n) => tnr === "9" ? rondas[n || 2] : null, (p) => P.inicioRonda(p.fecha, p.hora));
  igual("lo publicado: las categorías con sus rondas, mesas y el enlace de Lichess (solo de lichess.org), sin nada más del jugador",
    [d.titulo, d.categorias.length, d.categorias[0].rondas.map((r) => r.lichess), d.categorias[0].rondas[0].mesas[0].blancas, d.categorias[0].rondas[0].mesas[1].sinRival, typeof d.categorias[0].rondas[0].inicio],
    ["Metro", 1, ["https://lichess.org/broadcast/x/r1/abc", null], { nombre: "Ana Pérez", elo: 1500, puntos: 1 }, "bye", "number"]);
  cierto("el nombre del enlace: 12 letras y números al azar", /^[a-z0-9]{12}$/.test(U.slugNuevo()) && U.slugNuevo() !== U.slugNuevo());

  const T = require("../js/transmision-dgt.js");
  igual("buscar: sin tildes ni mayúsculas, cada palabra en el nombre, sin repetir", T.buscar(d, "perez ANA").map((j) => j.nombre + " · " + j.categoria), ["Ana Pérez · Sub-12"]);
  igual("y con una letra no busca", T.buscar(d, "a"), []);
  const f = T.ficha(d, "9", "Ana Pérez", P.resultadoCR);
  igual("la ficha: cada ronda con su color, rival y resultado desde su lado; los puntos; y la ronda de ahora",
    [f.partidas.map((p) => [p.ronda, p.color, p.rival, p.resultado]), f.puntos, f.actual.ronda, f.actual.jugada],
    [[[1, "Blancas", "Luis Mora (1400)", "Ganó (1 – 0)"], [2, "Negras", "Luis Mora (1400)", "Por jugar"]], 2, 2, false]);
  igual("quien descansa: «Sin rival», dicho", T.ficha(d, "9", "Eva", P.resultadoCR).partidas.map((p) => p.resultado), ["Sin rival (bye)"]);
}

// La octava tanda en la página: la cámara automática, la partida que no arrancó, las estadísticas, el paquete y publicar.
function pruebaUndecimaLogica() {
  console.log("\n=== La guía de bolsillo, la jugada corregida y el informe de cierre (lógica) ===");
  const path = require("path");
  const G = require("../js/pareo-dgt-guia.js"), Ci = require("../js/pareo-dgt-cierre.js"), Ac = require("../js/pareo-dgt-acta.js");
  // Corregir una jugada mal leída.
  const p = L.crearPartida(Chess, { guardada: { jugadas: ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"], horas: [1, 2, 3, 4, 5, 6], tiempos: [300, 299, 298, 297, 296, 295] } });
  igual("corregir la 2. Cf3 a 2. Cc3: las que seguían siguen, con su hora y su reloj, y la corregida se marca",
    [p.corregir(2, "Cc3"), p.jugadas().join(" "), p.guardar().origenes, p.guardar().horas, p.tiempos()],
    [{ san: "Nc3", anterior: "Nf3", siguen: 3, quitadas: 0 }, "e4 e5 Nc3 Nc6 Bb5 a6", ["t", "t", "c", "t", "t", "t"], [1, 2, 3, 4, 5, 6], [300, 299, 298, 297, 296, 295]]);
  igual("corregir la primera a 1. d4: Ab5 ya no es legal y se quita con lo que sigue",
    [p.corregir(0, "d4"), p.jugadas().join(" ")], [{ san: "d4", anterior: "e4", siguen: 3, quitadas: 2 }, "d4 e5 Nc3 Nc6"]);
  igual("una que no es legal, la misma o fuera de la partida: no cambia nada",
    [p.corregir(0, "Cz9"), p.corregir(1, "e5"), p.corregir(9, "e4"), p.corregir(-1, "e4"), p.jugadas().join(" ")], [null, null, null, null, "d4 e5 Nc3 Nc6"]);
  const q = L.crearPartida(Chess, { guardada: { jugadas: ["f3", "e5", "g4", "Qh4#"], resultado: "0-1" } });
  igual("un mate que deja de serlo vuelve la partida a «sin terminar»", [q.resultado(), q.corregir(3, "Qe7") && q.resultado()], ["0-1", "*"]);
  const q2 = L.crearPartida(Chess, { guardada: { jugadas: ["e4", "e5"], resultado: "1-0" } });
  igual("un resultado puesto (no de la posición) se respeta", [q2.corregir(1, "c5") && q2.resultado()], ["1-0"]);
  igual("se restaura la marca «corregida» al recargar", L.crearPartida(Chess, { guardada: p.guardar() }).guardar().origenes, ["c", "t", "c", "t"]);
  igual("en el acta, aparte", Ac.tipoDe("correccion")[1], "jugada corregida a mano");

  // La guía: lo que dice la pantalla tiene que estar escrito, tal cual, en el código que lo muestra.
  const fuentes = fs.readdirSync(path.join(__dirname, "../js")).filter((f) => /^(pareo-dgt|centroamericano-mesas)/.test(f) && f !== "pareo-dgt-guia.js").map((f) => fs.readFileSync(path.join(__dirname, "../js", f), "utf8")).join("\n") + fs.readFileSync(path.join(__dirname, "../pareo-dgt.html"), "utf8");
  igual("la guía de bolsillo cita la pantalla con sus mismas palabras (si un aviso cambia, esto salta)", G.SITUACIONES.filter((s) => !fuentes.includes(s.pantalla)).map((s) => s.id), []);
  igual("cada rol tiene lo suyo", Object.keys(G.ROLES).map((r) => G.deRol(r).length > 0), [true, true, true, true]);
  const dm = G.documento("mesa", "Metropolitano 2026");
  igual("la hoja de un rol: un título por situación, la pantalla y qué hacer",
    [dm.titulo, dm.subtitulo, dm.bloques.filter((b) => b.tipo === "titulo").map((b) => b.texto).slice(0, 2), dm.bloques.find((b) => b.tipo === "parrafo" && /^La pantalla dice/.test(b.texto)).texto],
    ["Guía de bolsillo: Árbitro de mesa (con la tablet)", "Metropolitano 2026 · Transmisión de los tableros · Ajedrez Integral", ["Una pieza no cuadra", "La pantalla muestra una jugada que no se hizo"],
      "La pantalla dice: «…¿Una pieza mal puesta o una jugada ilegal?…» (en la lista de avisos y el reloj del principal)."]);
  igual("la de todo el equipo, una sección por rol", G.documento("", "").bloques.filter((b) => b.tipo === "titulo").map((b) => b.texto), Object.values(G.ROLES));

  // El informe de cierre.
  const t0 = Date.parse("2026-12-27T15:00:00Z"), dia2 = t0 + 86400000;
  let l = Ci.juntar(null, [{ tnr: "1", ronda: 1, categoria: "Sub-12", conJugadas: 10, terminadas: 4, primera: t0 }, { tnr: "2", ronda: 1, categoria: "Abierto", conJugadas: 5, terminadas: 5, primera: t0 }], t0);
  l = Ci.juntar(l, [{ tnr: "1", ronda: 1, categoria: "Sub-12", conJugadas: 9, terminadas: 10 }, { tnr: "1", ronda: 2, categoria: "Sub-12", conJugadas: 8, terminadas: 8, primera: dia2 }], dia2);
  l.encendida = { "2026-12-27": 7200, "2026-12-28": 3600 };
  igual("el libro guarda lo más alto que vio de cada ronda (las partidas se van de esta computadora; el libro no)",
    Ci.porCategoria(l), [{ categoria: "Abierto", rondas: 1, partidas: 5, terminadas: 5 }, { categoria: "Sub-12", rondas: 2, partidas: 18, terminadas: 18 }]);
  const cortes = [
    { tipo: "internet", desde: t0 + 3600000, hasta: t0 + 3600000 + 360000, mesas: [] },
    { tipo: "cadena", desde: t0 + 7200000, hasta: t0 + 7200000 + 120000, mesas: [{ categoria: "Sub-12", mesa: 2 }, { categoria: "Sub-12", mesa: 3 }] },
    { tipo: "tablero", desde: dia2, hasta: dia2 + 60000, mesas: [{ categoria: "Sub-12", mesa: 2 }] },
    { tipo: "internet", desde: dia2, hasta: null, mesas: [] },
  ];
  igual("el tiempo en vivo de cada día: lo leído menos lo que estuvo sin internet (un corte abierto no cuenta)",
    Ci.tiempos(l, cortes).map((t) => [t.dia, t.encendida, t.sinRed, t.cadena, t.enVivo]), [["2026-12-27", 7200, 360, 120, 95], ["2026-12-28", 3600, 0, 0, 100]]);
  const actas = [{ hora: t0, clave: "trabada-10002-3", donde: "Sub-12, mesa 2" }, { hora: t0, clave: "llamada", donde: "Sub-12, mesa 2" }, { hora: dia2, clave: "correccion", donde: "Abierto, mesa 1" }, { hora: dia2, clave: "sin-red-1", donde: "" }];
  igual("las mesas con más problemas: las del acta y las de los cortes juntas, y en un empate la que estuvo más tiempo cortada",
    Ci.mesasProblema(actas, cortes).map((x) => [x.donde, x.incidentes, x.cortes, x.segundos]), [["Sub-12, mesa 2", 2, 2, 180], ["Sub-12, mesa 3", 0, 1, 120], ["Abierto, mesa 1", 1, 0, 0]]);   // empatadas: primero la que estuvo más tiempo cortada
  const doc = Ci.documento({ torneo: "Metropolitano 2026", libro: l, actas, tipos: Ac.TIPOS, cortes, estadisticas: ["30 partidas jugadas."], principal: "Ana" });
  const textoDoc = JSON.stringify(doc.bloques);
  cierto("el documento: el resumen, las tablas y las estadísticas, de los dos días",
    /23 partidas transmitidas en 2 días \(23 terminadas\); la transmisión estuvo en vivo el 96,7 % del tiempo/.test(doc.bloques[1].texto) &&
      /"Sub-12","2","18","18"/.test(textoDoc) && /"1 h 54 min"|"6 min"/.test(textoDoc) && /1 jugada corregida a mano/.test(textoDoc) && /30 partidas jugadas\./.test(textoDoc) && /Nombre: Ana/.test(textoDoc) &&
      /^Metropolitano 2026 · .*27 de diciembre al .*28 de diciembre · Ajedrez Integral$/.test(doc.subtitulo), doc.bloques[1].texto + " | " + doc.subtitulo);
  igual("sin nada transmitido, lo dice", Ci.documento({ libro: Ci.vacio(), actas: [], cortes: [] }).bloques[1].texto, "Esta computadora no transmitió partidas.");
}

function pruebaDecimaLogica() {
  console.log("\n=== Décima tanda: cambio de ronda, batería y bitácora de cortes (lógica) ===");
  const Ro = require("../js/pareo-dgt-ronda.js"), Ba = require("../js/pareo-dgt-bateria.js"), Co = require("../js/pareo-dgt-cortes.js"), Ac = require("../js/pareo-dgt-acta.js");
  const cat = (ronda, lichess, estados) => ({ tnr: "1", categoria: "Sub-12", ronda, lichess, tableros: estados.map((e, i) => ({ dir: 10001 + i, mesa: i + 1, estado: e })) });
  const r1 = Ro.resumen(cat(3, true, ["lista", "jugando", "terminando", "armando", "sin-senal", "sin-partida"]));
  igual("cambio de ronda: cuántos listos de los que juegan, por qué faltan los demás, y las mesas que no juegan",
    [r1.texto, r1.problemas, r1.completa],
    ["Sub-12, ronda 3 (ya en Lichess): 2 de 5 tableros listos. La mesa 6 no juega esta ronda.",
      ["Mesa 3 (tablero 10003): todavía termina la ronda anterior.", "Mesa 4 (tablero 10004): piezas sin armar.", "Mesa 5 (tablero 10005): sin señal."], false]);
  igual("completa solo con todos listos (o jugando, o ya terminados) y la ronda en Lichess",
    [Ro.resumen(cat(3, true, ["lista", "jugando", "terminada", "sin-partida"])).completa, Ro.resumen(cat(3, false, ["lista"])).completa, Ro.resumen(cat(0, true, ["lista"])).completa, Ro.resumen(cat(3, true, ["sin-partida"])).completa],
    [true, false, false, false]);
  igual("y lo dice", Ro.resumen(cat(2, false, ["lista"])).texto, "Sub-12, ronda 2 (todavía no está en Lichess): 1 de 1 tablero listo.");

  igual("batería: enchufada, nada; sin cargador, un aviso; con 20 % o menos, un problema",
    [Ba.alertas({ nivel: 10, cargando: true }), Ba.alertas({ nivel: 55, cargando: false }).map((a) => [a.clave, a.tipo]), Ba.alertas({ nivel: 20, cargando: false }).map((a) => [a.clave, a.tipo]), Ba.alertas(null)],
    [[], [["bateria-pc-sin-cargador", "aviso"]], [["bateria-pc-baja", "error"]], []]);
  cierto("con el porcentaje escrito", /le queda 20 % de batería/.test(Ba.alertas({ nivel: 20, cargando: false })[0].texto));
  igual("en el acta, aparte de la batería de los relojes", [Ac.tipoDe("bateria-pc-baja")[1], Ac.tipoDe("bateria-10001")[1]], ["vez sin cargador en la computadora de los tableros", "reloj con la batería baja"]);

  igual("cortes: qué aviso es qué corte, con sus tableros",
    [Co.deAviso("corte-Cadena COM3-10002,10003"), Co.deAviso("corte-todo-COM-4-10001,10002"), Co.deAviso("sin-respuesta-10007"), Co.deAviso("bandera-10001-3")],
    [{ tipo: "cadena", dirs: [10002, 10003] }, { tipo: "cadena", dirs: [10001, 10002] }, { tipo: "tablero", dirs: [10007] }, null]);
  igual("la duración, escrita", [Co.duracion(9), Co.duracion(65), Co.duracion(120), Co.duracion(3725)], ["9 s", "1 min 5 s", "2 min", "1 h 2 min"]);
  const t0 = Date.parse("2026-12-27T15:00:00Z"), min = 60000;   // 9:00 en Costa Rica
  const ents = [
    { tipo: "internet", desde: t0, hasta: t0 + 3 * min, que: "sin internet", mesas: [] },
    { tipo: "cadena", desde: t0 + 10 * min, hasta: t0 + 12 * min, que: "cadena", mesas: [{ categoria: "Sub-12", mesa: 2 }, { categoria: "Sub-12", mesa: 3 }] },
    { tipo: "tablero", desde: t0 + 20 * min, hasta: t0 + 20 * min + 4000, que: "un instante", mesas: [{ categoria: "Sub-12", mesa: 2 }] },
    { tipo: "tablero", desde: t0 + 30 * min, hasta: t0 + 31 * min, que: "otra vez", mesas: [{ categoria: "Sub-12", mesa: 2 }] },
    { tipo: "tablero", desde: t0 + 40 * min, hasta: null, que: "sigue", mesas: [{ categoria: "Abierto", mesa: 1 }] },
    { tipo: "internet", desde: t0 + 24 * 60 * min, hasta: t0 + 24 * 60 * min + min, que: "otro día", mesas: [] },
  ];
  const inf = Co.informe(ents, "2026-12-27", t0 + 45 * min);
  igual("el informe del día: lo de menos de 10 s no cuenta, los abiertos sí (hasta ahora), las mesas que más se cortaron",
    [inf.cortes.length, inf.porTipo.map((t) => [t.tipo, t.veces, Math.round(t.segundos)]), inf.mesas.map((m) => [m.donde, m.veces]), inf.abiertos],
    [4, [["internet", 1, 180], ["cadena", 1, 120], ["tablero", 2, 360]], [["Sub-12, mesa 2", 2], ["Abierto, mesa 1", 1], ["Sub-12, mesa 3", 1]], 1]);
  igual("de todo el torneo, también el otro día", Co.informe(ents, "", t0 + 45 * min).cortes.length, 5);
  const txt = Co.texto(inf, "Bitácora", (ms) => new Date(ms).toLocaleTimeString("es-CR", { timeZone: "America/Costa_Rica", hour: "2-digit", minute: "2-digit", hour12: false }));
  cierto("el texto: resumen por tipo con el más largo, las mesas, y corte por corte con su hora en Costa Rica",
    /- Internet: 1 vez, 3 min en total; el más largo, 3 min \(a las 09:00\)\./.test(txt) && /- Sub-12, mesa 2: 2 veces, 3 min\./.test(txt) && /- 09:10–09:12 \(2 min\): Cadena de tableros\. cadena Mesas: Sub-12 2, Sub-12 3\./.test(txt) && /09:40–sigue/.test(txt), txt);
  igual("un día sin cortes", Co.texto(Co.informe([], "2026-12-27", t0), "B", String), "B\n\nNingún corte.\n");
}

function pruebaNovenaLogica() {
  console.log("\n=== Novena tanda: el plano del salón, los avisos por sector, el acta, los relojes de la entrada y las jugadas para las familias ===");
  const M = require("../js/pareo-dgt-mapa.js");
  const cats = [{ tnr: "1", nombre: "Abierto" }, { tnr: "2", nombre: "Sub-12" }, { tnr: "3", nombre: "Sub-14" }, { tnr: "4", nombre: "Femenino Élite" }];
  const p = M.plano("Abierto 1-3\n\nsub-12 2, SUB-14 3-1\nfemenino elite 4 a 5", cats);
  igual("el plano: una fila por línea, sin importar tildes ni mayúsculas, con rangos al derecho, al revés y «a»",
    p.filas.map((f) => f.map((x) => x.tnr + ":" + x.mesa).join(" ")), ["1:1 1:2 1:3", "2:2 3:3 3:2 3:1", "4:4 4:5"]);
  igual("lo que no se entiende, lo dice con su línea", M.plano("Sub 1-2\nJuvenil 4\nAbierto", cats).errores, [
    "Línea 1: «Sub» es el principio de varias categorías: escribe más del nombre.", "Línea 2: «Juvenil» no es ninguna categoría del paso 1.", "Línea 3: «Abierto» no dice categoría y mesas (por ejemplo «Sub-12 1-6»)."]);
  igual("sin plano: una fila por categoría, de a 10", M.planoSolo(cats.slice(0, 2), (tnr) => tnr === "1" ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [2, 1]).map((f) => f.length), [10, 2, 2]);
  const S = require("../js/pareo-dgt-sectores.js");
  igual("cada aviso, a quién y por qué", [
    S.destino({ clave: "trabada-10004-12", texto: "Tablero 10004 (Sub-12, mesa 4): …" }),
    S.destino({ clave: "sin-arrancar-10001-111-1", texto: "Tablero 10001 (Sub-12, mesa 1): la ronda 1 …" }),
    S.destino({ clave: "no-cuadra-111-2-7-1/2-1/2", texto: "Sub-12, ronda 2, mesa 7: …" }),
    S.destino({ clave: "corte-A-10001,10002", texto: "Tablero 10001 …" }), S.destino({ clave: "bateria-10001", texto: "Tablero 10001 …" })],
    [{ motivo: "ilegal", dir: 10004 }, { motivo: "arranque", dir: 10001 }, { motivo: "no-cuadra", tnr: "111", mesa: 7 }, null, null]);
  const A = require("../js/pareo-dgt-acta.js");
  const h = (hh, mm) => Date.parse("2026-12-27T" + hh + ":" + mm + ":00-06:00");
  const ents = [{ hora: h("10", "42"), clave: "trabada-10004-12", texto: "Tablero 10004 (Sub-12, mesa 4): la pieza no cuadra.", donde: "Sub-12, mesa 4" },
    { hora: h("10", "43"), clave: "llamada", texto: "Se llamó a Karla: Parece que hubo una jugada ilegal.", donde: "Sub-12, mesa 4" },
    { hora: h("09", "05"), clave: "sin-arrancar-10001-1-1", texto: "Tablero 10001 (Sub-12, mesa 1): no arrancó.", donde: "Sub-12, mesa 1" },
    { hora: h("23", "59") + 120000, clave: "llamada", texto: "Otro día.", donde: "x" }];
  const doc = A.documento({ torneo: "Metropolitano 2026", dia: "2026-12-27", diaLargo: "domingo, 27 de diciembre", entradas: ents, principal: "Oscar Angulo" });
  const tabla = doc.bloques.find((b) => b.tipo === "tabla");
  igual("el acta: el día en hora de Costa Rica, en orden, sin repetir dónde; el resumen por tipo; la firma del principal",
    [doc.titulo, doc.subtitulo, tabla.filas, doc.bloques.find((b) => b.tipo === "lista").items, doc.bloques.filter((b) => b.tipo === "parrafo").slice(-2).map((b) => b.texto)],
    ["Acta de incidentes de la transmisión", "Metropolitano 2026 · domingo, 27 de diciembre · Ajedrez Integral",
      [["09:05", "Sub-12, mesa 1", "Tablero 10001: no arrancó."], ["10:42", "Sub-12, mesa 4", "Tablero 10004: la pieza no cuadra."], ["10:43", "Sub-12, mesa 4", "Se llamó a Karla: Parece que hubo una jugada ilegal."]],
      ["1 pieza que no cuadraba (¿jugada ilegal?)", "1 partida que no arrancó a tiempo", "1 llamada a un árbitro"], ["Nombre: Oscar Angulo", "Firma: ______________________________________"]]);
  cierto("un día sin nada lo dice", /no anotó ningún incidente/.test(A.documento({ dia: "2026-12-29", entradas: ents }).bloques[1].texto));
  const E = require("../js/pareo-dgt-entrada.js");
  const R = require("../js/pareo/dgt.js").resultadoCR;
  const par = { mesas: [{ mesa: 1, blancas: { nombre: "A" }, negras: { nombre: "B" }, resultado: "" }, { mesa: 2, blancas: { nombre: "C" }, negras: { nombre: "D" }, resultado: "1 - 0" }, { mesa: 3, blancas: { nombre: "E" }, negras: { nombre: "F" }, resultado: "" }] };
  const vivo = new Map([[1, { reloj: { w: 3725, b: 68 }, turno: "b", corre: true, resultado: "*", desde: Date.now() - 10400 }], [2, { reloj: { w: 10, b: 10 }, turno: "w", corre: true, resultado: "*" }], [3, { reloj: { w: 10, b: 10 }, turno: "w", corre: false, resultado: "1-0" }]]);
  igual("el reloj en la entrada: lo de cada uno, con ▸ en el que piensa; nada si ya hay resultado", E.filas(par, R, vivo).map((x) => x.reloj), ["1:02:05 – ▸ 0:58", "", ""]);
  const pgs = E.paginas([{ tnr: "1", nombre: "Sub-12", actual: { ronda: 2, pareo: par, vivo }, anterior: { ronda: 1, pareo: par } }], R);
  igual("la columna «Reloj» solo en la pantalla de la ronda que se juega", pgs.map((x) => !!x.conReloj), [true, false]);
  const U = require("../js/pareo-dgt-publicar.js");
  const rondas = { 1: { ronda: 1, pareo: par } };
  const d = U.datosPublicos("T", [{ tnr: "1", nombre: "Sub-12" }], (tnr, n) => rondas[n || 1], () => null,
    { retrasoMin: 15, mesas: [{ tnr: "1", ronda: 1, mesa: 1, jugadas: ["e4", "e5"], resultado: "*", reloj: { w: 297.4, b: 300 }, turno: "w", corre: true, desde: 1798000000000.4 }, { tnr: "1", ronda: 9, mesa: 3, jugadas: ["d4"] }] });
  const ms = d.categorias[0].rondas[0].mesas;
  igual("se publica lo de cada mesa transmitida (lo que ya trae el retraso), solo en su ronda", [d.retrasoMin, ms[0].jugadas, ms[0].reloj, ms[0].desde, ms[0].final, "jugadas" in ms[2]], [15, ["e4", "e5"], { w: 297, b: 300 }, 1798000000000, "*", false]);
  const T = require("../js/transmision-dgt.js");
  igual("las jugadas en español, con su número", [T.lineaTexto(["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "O-O"]), T.ultimaTexto(["e4", "e5", "Nf3", "Nc6"]), T.espanol("exd8=Q+"), T.espanol("Kxe2")],
    ["1. e4 e5 2. Cf3 Cc6 3. Ab5 a6 4. O-O", "2… Cc6", "exd8=D+", "Rxe2"]);
  const ahora = Date.now();
  igual("el reloj baja solo, desde que empezó a pensar, al que está en turno y si la partida sigue",
    [E.relojesAhora({ reloj: { w: 100, b: 200 }, turno: "b", corre: true, resultado: "*", desde: ahora - 30500 }, ahora), E.relojesAhora({ reloj: { w: 100, b: 200 }, turno: "b", corre: true, resultado: "0-1", desde: ahora - 30500 }, ahora)],
    [{ w: 100, b: 170 }, { w: 100, b: 200 }]);
}

async function pruebaDiez(browser) {
  console.log("\n=== pareo-dgt.html: cámara automática, partida sin arrancar, estadísticas, paquete del día y publicar ===");
  const ctx = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await ctx.route("https://lichess.org/**", (r) => r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }));
  await p.addInitScript(() => { window.PAREO_DGT_CAMARA_MS = 1500; window.PAREO_DGT_SIN_ARRANCAR_MS = 1000; window.PAREO_DGT_PUBLICO_MS = 500; });
  await p.addInitScript(preparar);
  // La ronda de Sub-12 empezó hace 10 minutos; la de Abierto ya tiene su resultado oficial.
  await p.addInitScript(() => {
    const e = JSON.parse(localStorage.getItem("pareo-dgt"));
    if (e.listoDiez) return;
    const d = new Date(Date.now() - 10 * 60000 - 6 * 3600000), dos = (x) => String(x).padStart(2, "0");
    const r1 = e.torneos[0].rondas[1].pareo, r2 = e.torneos[1].rondas[1].pareo;
    r1.fecha = d.getUTCFullYear() + "." + dos(d.getUTCMonth() + 1) + "." + dos(d.getUTCDate());
    r1.hora = (d.getUTCHours() % 12 || 12) + ":" + dos(d.getUTCMinutes()) + (d.getUTCHours() >= 12 ? "pm" : "am");
    r2.mesas[0].resultado = "1 - 0";
    e.listoDiez = true;
    localStorage.setItem("pareo-dgt", JSON.stringify(e));
  });
  await p.goto(BASE + "/pareo-dgt.html?evento=metro", { waitUntil: "networkidle" });
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  for (const [dir, tnr, mesa] of [[10002, "111", 2], [10001, "111", 1]]) {
    const fila = "#directo-tableros tr:has(th:has-text('" + dir + "')) ";
    await p.selectOption(fila + "select[aria-label^='Categoría']", tnr);
    await p.fill(fila + "input[aria-label^='Mesa']", String(mesa));
    await p.dispatchEvent(fila + "input[aria-label^='Mesa']", "change");
  }

  // 1. La partida que no arrancó: pasó la hora, sin jugadas y el reloj parado.
  await p.waitForFunction(() => /10001.*no arrancó/.test(document.getElementById("directo-alertas").textContent), null, { timeout: 10000 });
  const aviso = await p.$$eval("#directo-alertas li", (l) => l.map((x) => x.textContent).filter((t) => /10001/.test(t) && /no arrancó/.test(t))[0]);
  cierto("pasada la hora, el aviso dice el tablero, la mesa, cuándo empezó y qué revisar", /^(Atención: )?Tablero 10001 \(Sub-12, mesa 1\): la ronda 1 empezó a las \d\d:\d\d \(hace 1\d min\) y la partida no arrancó/.test(aviso), aviso);
  await p.evaluate((v) => { window.__asignaciones = [{ id: "as1", tnr: "111", arbitro: "Karla", mesa_desde: 1, mesa_hasta: 10, vence: v, revocada: false }]; }, new Date(Date.now() + 86400000).toISOString());
  await p.click("#directo-alertas li:has-text('10001') button:has-text('Llamar al árbitro de la mesa')");
  await p.waitForFunction(() => /^Listo: le llegó a Karla/.test(document.getElementById("directo-alertas-msg").textContent), null, { timeout: 5000 });
  igual("«Llamar al árbitro de la mesa» le llega a su tablet, con el motivo", await p.evaluate(() => (window.__avisos || []).map((a) => a.texto)),
    ["Mesa 1 · La partida no arrancó: revisa si falta un jugador o si el reloj está andando (Sub-12 R1 blancas 1 – Sub-12 R1 negras 1). Lo vio la transmisión de los tableros."]);
  await p.click("#directo-alertas li:has-text('10001') button:has-text('Entendido')");
  await p.waitForFunction(() => ![...document.querySelectorAll("#directo-alertas li")].some((x) => /10001/.test(x.textContent) && /no arrancó/.test(x.textContent)), null, { timeout: 3000 });
  cierto("«Entendido» lo quita", true);
  await p.evaluate(() => window.__jugar(1, "f3", 2));
  await p.waitForFunction(() => ![...document.querySelectorAll("#directo-alertas li")].some((x) => /10002/.test(x.textContent) && /no arrancó/.test(x.textContent)), null, { timeout: 5000 });
  cierto("con la primera jugada, el aviso se va solo", true);

  // 2. La cámara automática: una mesa grande a la vez, y pasa sola a otra.
  for (const san of ["e4", "e5"]) { await p.evaluate((x) => window.__jugar(0, x, 3), san); await p.waitForTimeout(300); }
  await p.selectOption("#directo-sala-cat", "111");
  await p.check("#directo-sala-camara");
  const [sala] = await Promise.all([p.waitForEvent("popup"), p.click("#btn-directo-sala")]);
  await sala.waitForFunction(() => document.querySelectorAll("article").length === 1, null, { timeout: 10000 });
  const primera = await sala.textContent("article h2");
  cierto("una sola mesa, grande", await sala.evaluate(() => document.body.classList.contains("camara") && document.querySelector("article").getBoundingClientRect().width > 300));
  await sala.waitForFunction((a) => document.querySelectorAll("article").length === 1 && document.querySelector("article h2").textContent !== a, primera, { timeout: 6000 });
  cierto("y pasa sola a la otra", true);
  await sala.close();

  // 3. Las estadísticas: la mesa 2 termina con mate.
  for (const san of ["e5", "g4", "Qh4#"]) { await p.evaluate((s) => window.__jugar(1, s, 2), san); await p.waitForTimeout(500); }
  await p.waitForFunction(() => [...document.querySelectorAll("#directo-tableros tr")].some((tr) => /10002/.test(tr.querySelector("th").textContent) && tr.querySelector("[data-estado]").dataset.estado === "terminada"), null, { timeout: 15000 });
  await p.click("#btn-directo-estadisticas");
  const est = await p.$$eval("#directo-estadisticas-lista li", (l) => l.map((x) => x.textContent));
  igual("los porcentajes con lo oficial; lo demás, solo con las terminadas que ya ve el público", est, [
    "1 partida jugada: ganan las blancas 100 % (1), tablas 0 % (0) y ganan las negras 0 % (0).",
    "La primera jugada más jugada: 1. f3 en 1 de 1 partidas (100 %).",
    "La victoria más rápida: 2 jugadas, en la mesa 2 de Sub-12, ronda 1: Sub-12 R1 blancas 2 – Sub-12 R1 negras 2 (0–1).",
    "La partida más larga: 2 jugadas, en la mesa 2 de Sub-12, ronda 1: Sub-12 R1 blancas 2 – Sub-12 R1 negras 2 (0–1).",
  ]);
  cierto("con el foco en el título", await p.evaluate(() => document.activeElement.id === "t-directo-estadisticas"));
  const [img] = await Promise.all([p.waitForEvent("download"), p.click("#directo-estadisticas-imagen")]);
  cierto("la imagen se baja como PNG", /^estadisticas-\d{4}-\d\d-\d\d\.png$/.test(img.suggestedFilename()), img.suggestedFilename());

  // 4. El paquete del día.
  const [zip] = await Promise.all([p.waitForEvent("download"), p.click("#directo-paquete")]);
  const buf = fs.readFileSync(await zip.path());
  const nombres = [];
  for (let i = 0; i + 46 < buf.length; i++) if (buf.readUInt32LE(i) === 0x02014b50) { const n = buf.readUInt16LE(i + 28); nombres.push(buf.slice(i + 46, i + 46 + n).toString("utf8")); }
  const hoy = /^transmision-(\d{4}-\d\d-\d\d)\.zip$/.exec(zip.suggestedFilename());
  igual("un .zip con el informe, el resumen, las estadísticas, el PGN de cada categoría transmitida y las imágenes de las terminadas de hoy", [!!hoy, nombres.sort()], [true, [
    "estadisticas-" + (hoy && hoy[1]) + ".png", "estadisticas-" + (hoy && hoy[1]) + ".txt", "informe-transmision-" + (hoy && hoy[1]) + ".txt",
    "resumen-para-redes-" + (hoy && hoy[1]) + ".txt", "sub-12/ronda-1/mesa-2.png", "sub-12/sub-12-todas-las-rondas.pgn"]]);
  cierto("el PGN de Sub-12 trae la partida terminada", /Qh4#/.test(buf.toString("utf8")));
  cierto("y lo dice", /^Listo: transmision-.+\.zip, .+ 1 PGN .+ 1 imagen /.test(await p.textContent("#directo-paquete-msg")), await p.textContent("#directo-paquete-msg"));

  // 5. Publicar para las familias.
  await p.click("#directo-publico summary");
  await p.fill("#publico-titulo", "Metropolitano 2026");
  await p.check("#publico-si");
  await p.waitForFunction(() => (window.__publico || []).length > 0, null, { timeout: 5000 });
  const pub = await p.evaluate(() => window.__publico[window.__publico.length - 1]);
  const m2 = pub.datos.categorias[0].rondas[0].mesas.find((m) => m.mesa === 2);
  igual("se sube lo de chess-results (categorías, rondas y mesas) y, sin retraso, las jugadas de las mesas que se transmiten", [/^[a-z0-9]{12}$/.test(pub.slug), pub.datos.titulo, pub.datos.categorias.map((c) => c.nombre), m2.jugadas, m2.final, pub.datos.retrasoMin, "jugadas" in pub.datos.categorias[1].rondas[0].mesas[0]],
    [true, "Metropolitano 2026", ["Sub-12", "Abierto"], ["f3", "e5", "g4", "Qh4#"], "0-1", 0, false]);
  await p.waitForFunction(() => !!document.querySelector("#publico-qr svg"), null, { timeout: 5000 }).catch(() => {});
  igual("con los enlaces para las familias y la entrada, y su QR", [await p.getAttribute("#publico-familias", "href"), await p.getAttribute("#publico-entrada", "href"), await p.evaluate(() => !!document.querySelector("#publico-qr svg"))],
    [BASE + "/transmision-dgt.html?e=" + pub.slug, BASE + "/transmision-dgt.html?e=" + pub.slug + "&pantalla=entrada", true]);
  const n = await p.evaluate(() => window.__publico.length);
  await p.waitForTimeout(1200);
  igual("si nada cambió, no se vuelve a subir", await p.evaluate(() => window.__publico.length), n);
  igual("con una partida terminada, se pide UNA vez que se avise a las familias que la siguen («Avísame cuando termine»)",
    await p.evaluate(() => (window.__invocar || []).filter((x) => x.body && x.body.accion === "dgt_avisar").map((x) => [x.n, x.body.slug])), [["pareo-publicar", pub.slug]]);
  await p.evaluate(() => { localStorage.setItem("prueba-slug", JSON.parse(localStorage.getItem("pareo-dgt-publico")).slug); });
  await p.uncheck("#publico-si");
  await p.getByRole("button", { name: "Dejar de publicar", exact: true }).click();
  await p.waitForFunction(() => window.__publicoBorrado === 1, null, { timeout: 5000 });
  cierto("«Dejar de publicar» lo quita de internet", !(await p.evaluate(() => localStorage.getItem("prueba-publico"))));
  await p.check("#publico-si");
  await p.waitForFunction(() => !!localStorage.getItem("prueba-publico"), null, { timeout: 5000 });
  igual("y al volver a publicar, el mismo enlace (el QR impreso sigue sirviendo)", await p.evaluate(() => JSON.parse(localStorage.getItem("prueba-publico")).slug), pub.slug);
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

// Novena tanda: el mapa, los avisos por sector, el acta, las jugadas con retraso y los relojes de la entrada.
// La guía de bolsillo, la jugada corregida y el informe de cierre.
async function pruebaTrece(browser) {
  console.log("\n=== pareo-dgt.html: corregir una jugada, la guía de bolsillo y el informe de cierre ===");
  const ctx = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await ctx.route("https://lichess.org/**", (r) => r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }));
  await p.addInitScript(() => { window.PAREO_DGT_CIERRE_MS = 500; window.PAREO_DGT_TRABADA_MS = 1e9; window.PAREO_DGT_SIN_ARRANCAR_MS = 1e9; window.PAREO_DGT_ENSAYO_MS = 1e9; });
  await p.addInitScript(preparar);
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  const fila = "#directo-tableros tr:has(th:has-text('10001')) ";
  await p.selectOption(fila + "select[aria-label^='Categoría']", "111");
  await p.fill(fila + "input[aria-label^='Mesa']", "1");
  await p.dispatchEvent(fila + "input[aria-label^='Mesa']", "change");
  await p.evaluate(() => { for (const [san, s] of [["e4", 2], ["e5", 2], ["Nf3", 2], ["Nc6", 2], ["Bb5", 2], ["a6", 2]]) window.__jugar(0, san, s); });
  await p.waitForFunction(() => /a6/.test(document.querySelector("#directo-tableros tr:nth-child(1) td:nth-child(5)").textContent), null, { timeout: 15000 });

  // 1. Corregir una jugada.
  await p.click(fila + "th button");
  await p.click("#directo-corregir summary");
  igual("la lista trae las jugadas, en español, con la última elegida",
    [await p.$$eval("#directo-corregir-n option", (o) => o.map((x) => x.textContent)), await p.inputValue("#directo-corregir-n")], [["1. e4", "1… e5", "2. Cf3", "2… Cc6", "3. Ab5", "3… a6"], "5"]);
  await p.selectOption("#directo-corregir-n", "2");
  await p.fill("#directo-corregir-jugada", "Cc3");
  await p.click("#directo-corregir-form button[type=submit]");
  igual("sin el porqué no se corrige: queda en el acta", [await p.textContent("#directo-corregir-msg"), await p.evaluate(() => document.activeElement.id)], ["Escribe por qué se corrige: queda en el acta.", "directo-corregir-motivo"]);
  await p.fill("#directo-corregir-motivo", "la planilla dice Cc3");
  await p.fill("#directo-corregir-quien", "Ana Árbitra");
  await p.fill("#directo-corregir-jugada", "Cd4");
  await p.click("#directo-corregir-form button[type=submit]");
  igual("una que no es legal en ese momento, no", await p.textContent("#directo-corregir-msg"), "«Cd4» no es una jugada legal en ese momento de la partida (o es la misma que ya estaba). No se cambió nada.");
  await p.fill("#directo-corregir-jugada", "Cc3");
  await p.click("#directo-corregir-form button[type=submit]");
  igual("corregida: lo dice, la partida cambia y las que seguían siguen",
    [await p.textContent("#directo-corregir-msg"), await p.textContent("#directo-detalle-jugadas")],
    ["Listo: la jugada 2. Cf3 se corrigió a 2. Cc3 (la planilla dice Cc3), por Ana Árbitra. Las 3 jugadas que seguían quedaron igual. La ronda se vuelve a mandar a Lichess.", "1. e4 e5 2. Cc3 Cc6 3. Ab5 a6"]);
  cierto("queda en la bitácora y en el acta, con la mesa", /Tablero 10001 \(Sub-12, mesa 1\): la jugada 2\. Cf3 se corrigió a 2\. Cc3/.test(await p.textContent("#bitacora")) &&
    await p.evaluate(() => PareoDGTActa.entradas().some((e) => e.clave === "correccion" && e.donde === "Sub-12, mesa 1" && /por Ana Árbitra/.test(e.texto))), "");
  await p.click("#directo-linea summary");
  await p.waitForFunction(() => document.querySelectorAll("#directo-linea-lista li").length >= 6, null, { timeout: 5000 });
  cierto("en la línea de tiempo, «corregida a mano»", /2\. Cc3 .*corregida a mano$/.test((await p.$$eval("#directo-linea-lista li", (l) => l.map((x) => x.textContent)))[2]), "");
  await p.reload({ waitUntil: "networkidle" });
  cierto("al recargar, sigue corregida", await p.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem("pareo-dgt-directo")).juegos).includes('"Nc3"')), "");
  igual("y quién corrige queda puesto para la próxima", await p.inputValue("#directo-corregir-quien"), "Ana Árbitra");

  // 2. La guía de bolsillo.
  await p.click("#directo-guia summary");
  igual("la guía: para todo el equipo o para cada rol", (await p.$$eval("#guia-rol option", (o) => o.map((x) => x.textContent))).length, 5);
  await p.selectOption("#guia-rol", "mesa");
  const [g] = await Promise.all([p.waitForEvent("download"), p.click("#guia-bajar")]);
  const pdfG = fs.readFileSync(await g.path());
  cierto("baja el PDF del rol", g.suggestedFilename() === "guia-de-bolsillo-mesa.pdf" && pdfG.slice(0, 5).toString() === "%PDF-" && pdfG.length > 2000, g.suggestedFilename() + " " + pdfG.length);
  await p.waitForFunction(() => /^Listo: «guia-de-bolsillo-mesa\.pdf» quedó en Descargas\./.test(document.getElementById("guia-msg").textContent), null, { timeout: 10000 });

  // 3. El informe de cierre: el libro se llena solo y el PDF baja.
  await p.waitForFunction(() => { const l = PareoDGTCierre.libro(); return (l.rondas["111|1"] || {}).conJugadas === 1 && Object.values(l.encendida).some((x) => x > 0); }, null, { timeout: 10000 });
  cierto("el libro del cierre anota la ronda y el tiempo leyendo tableros", true);
  await p.click("#directo-acta summary");
  await p.waitForFunction(() => /^1 partida transmitida en el torneo, en 1 categoría\.$/.test(document.getElementById("cierre-resumen").textContent), null, { timeout: 5000 });
  const [c] = await Promise.all([p.waitForEvent("download"), p.click("#cierre-bajar")]);
  const pdfC = fs.readFileSync(await c.path());
  cierto("«Bajar el informe de cierre en PDF»", /^informe-cierre-transmision-\d{4}-\d\d-\d\d\.pdf$/.test(c.suggestedFilename()) && pdfC.slice(0, 5).toString() === "%PDF-", c.suggestedFilename());
  cierto("el libro viaja en la copia a otra computadora", await p.evaluate(() => PareoDGTOtra.CLAVES.includes("pareo-dgt-cierre")), "");
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

// Décima tanda: el cambio de ronda, la batería de la computadora, la bitácora de cortes y el ensayo que se marca solo.
async function pruebaDoce(browser) {
  console.log("\n=== pareo-dgt.html: cambio de ronda, batería, bitácora de cortes y el ensayo que se comprueba solo ===");
  const ctx = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await ctx.route("https://lichess.org/**", (r) => r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }));
  await p.addInitScript(() => {
    window.PAREO_DGT_RONDA_MS = 400; window.PAREO_DGT_ENSAYO_MS = 400; window.PAREO_DGT_CORTO_S = 1; window.PAREO_DGT_SIN_ARRANCAR_MS = 1e9;
    // La batería de la computadora, que la prueba enchufa y desenchufa.
    const oyentes = [];
    window.__bateria = { level: 0.8, charging: true, addEventListener: (n, f) => oyentes.push(f) };
    window.__cargador = (si, nivel) => { window.__bateria.charging = si; if (nivel != null) window.__bateria.level = nivel; oyentes.forEach((f) => f()); };
    navigator.getBattery = () => Promise.resolve(window.__bateria);
  });
  await p.addInitScript(preparar);
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  const ensayo = (id) => p.evaluate((id) => { const e = (JSON.parse(localStorage.getItem("pareo-dgt-ensayo") || "{}").pasos || {})[id] || {}; return e.resultado ? e.resultado + " · " + e.nota : ""; }, id);

  // 1. Los tableros en su puerto y en su mesa: el ensayo lo marca solo. El 10002 arranca con las piezas sin armar.
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  await p.evaluate(() => window.__tabs[1].ponerFen("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR"));
  await p.waitForFunction(() => /^ok/.test("ok") && (JSON.parse(localStorage.getItem("pareo-dgt-ensayo") || "{}").pasos || {}).cadenas, null, { timeout: 5000 });
  igual("el ensayo marca solo «Cada cadena en su puerto», y dice cómo lo comprobó", await ensayo("cadenas"), "bien · Comprobado solo: se vieron 3 tableros en 1 puerto.");
  for (const [dir, tnr, mesa] of [[10002, "111", 2], [10001, "111", 1], [10003, "222", 1]]) {
    const fila = "#directo-tableros tr:has(th:has-text('" + dir + "')) ";
    await p.selectOption(fila + "select[aria-label^='Categoría']", tnr);
    await p.fill(fila + "input[aria-label^='Mesa']", String(mesa));
    await p.dispatchEvent(fila + "input[aria-label^='Mesa']", "change");
  }
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("pareo-dgt-ensayo") || "{}").pasos || {}).asignar, null, { timeout: 5000 });
  igual("y «Categoría y mesa»", await ensayo("asignar"), "bien · Comprobado solo: los 3 tableros tienen categoría y mesa.");

  // 2. El cambio de ronda: la mesa 2 sin armar; al armarla, «los 2 tableros listos», una vez, y el ensayo lo marca.
  await p.click("#directo-ronda summary");
  await p.waitForFunction(() => /Mesa 2 \(tablero 10002\): piezas sin armar/.test(document.getElementById("ronda-lista").textContent), null, { timeout: 5000 });
  igual("cada categoría con cuántos tableros están listos y por qué faltan los demás",
    await p.$$eval("#ronda-lista > li", (l) => l.map((x) => x.innerText.replace(/\s+/g, " ").trim())),
    ["✓ Abierto, ronda 1 (ya en Lichess): 1 de 1 tablero listo.", "Sub-12, ronda 1 (ya en Lichess): 1 de 2 tableros listos. Mesa 2 (tablero 10002): piezas sin armar."]);
  igual("una categoría que ya estaba lista al abrir la página no se anuncia", await p.textContent("#ronda-estado"), "");
  await p.evaluate(() => window.__armar(1));
  await p.waitForFunction(() => /Sub-12, ronda 1/.test(document.getElementById("ronda-estado").textContent), null, { timeout: 10000 });
  igual("al armarla: lo dice y queda en la bitácora", [await p.textContent("#ronda-estado"), /Sub-12, ronda 1: los 2 tableros listos/.test(await p.textContent("#bitacora"))],
    ["Sub-12, ronda 1: los 2 tableros listos, y la ronda ya está en Lichess. Puede empezar.", true]);
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("pareo-dgt-ensayo") || "{}").pasos || {}).ronda, null, { timeout: 5000 });
  igual("el ensayo marca solo «El cambio de ronda»", await ensayo("ronda"), "bien · Comprobado solo: Sub-12, ronda 1: los 2 tableros listos.");
  await p.waitForTimeout(1200);
  igual("no se repite", await p.evaluate(() => (document.getElementById("bitacora").textContent.match(/los 2 tableros listos, y la ronda ya está en Lichess/g) || []).length), 1);

  // 3. La batería: sin cargador, un aviso; con 15 %, un problema; al enchufarla, nada.
  await p.click("#directo-cortes summary");
  igual("enchufada: lo dice y no hay aviso", [await p.textContent("#bateria-pc"), await p.evaluate(() => /cargador/.test(document.getElementById("directo-alertas").textContent))], ["Batería de esta computadora: 80 %, enchufada.", false]);
  await p.evaluate(() => window.__cargador(false, 0.5));
  await p.waitForFunction(() => /sin cargador \(50 % de batería\)/.test(document.getElementById("directo-alertas").textContent), null, { timeout: 5000 });
  igual("sin cargador: el aviso en la lista, el texto y la bitácora", [await p.textContent("#bateria-pc"), /se quedó sin cargador \(50 %\)/.test(await p.textContent("#bitacora"))], ["Batería de esta computadora: 50 %, SIN CARGADOR.", true]);
  await p.evaluate(() => window.__cargador(false, 0.15));
  await p.waitForFunction(() => [...document.querySelectorAll("#directo-alertas li")].some((li) => li.dataset.tipo === "error" && /le queda 15 % de batería/.test(li.textContent)), null, { timeout: 5000 });
  cierto("con 15 %: un problema (rojo)", true);
  await p.evaluate(() => window.__cargador(true));
  await p.waitForFunction(() => !/batería/.test(document.getElementById("directo-alertas").textContent), null, { timeout: 5000 });
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("pareo-dgt-ensayo") || "{}").pasos || {}).bateria, null, { timeout: 5000 });
  cierto("al enchufarla se va el aviso, y el ensayo marca solo «El cargador»", /^bien · Comprobado solo: sin cargador de \d\d:\d\d a \d\d:\d\d\.$/.test(await ensayo("bateria")), await ensayo("bateria"));

  // 4. Un corte de la cadena: el 10002 y el 10003 dejan de contestar y vuelven.
  await p.evaluate(() => { window.__mudos = [10002, 10003]; });
  await p.waitForFunction(() => (PareoDGTCortes.entradas() || []).some((e) => e.tipo === "cadena" && !e.hasta), null, { timeout: 20000 });
  cierto("el corte queda anotado mientras dura", /Cortado ahora: 1\./.test(await p.textContent("#cortes-resumen")), await p.textContent("#cortes-resumen"));
  await p.waitForTimeout(1500);
  await p.evaluate(() => { window.__mudos = []; });
  await p.waitForFunction(() => (PareoDGTCortes.entradas() || []).some((e) => e.tipo === "cadena" && e.hasta), null, { timeout: 20000 });
  const corte = await p.evaluate(() => PareoDGTCortes.entradas().find((e) => e.tipo === "cadena"));
  igual("al volver, con su duración y las mesas que quedaron sin leer", corte.mesas, [{ categoria: "Sub-12", mesa: 2 }, { categoria: "Abierto", mesa: 1 }]);
  await p.waitForFunction(() => document.querySelectorAll("#cortes-filas tr").length > 0, null, { timeout: 5000 });
  cierto("en la tabla: la hora, lo que duró, qué y las mesas", await p.$$eval("#cortes-filas tr", (l) => l.some((tr) => /^\d\d:\d\d–\d\d:\d\d.*Cadena de tableros.*Sub-12 2, Abierto 1$/.test(tr.innerText.replace(/\s+/g, " ")))),
    await p.$$eval("#cortes-filas tr", (l) => l.map((tr) => tr.innerText).join(" | ")));
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("pareo-dgt-ensayo") || "{}").pasos || {}).corte, null, { timeout: 5000 });
  cierto("el ensayo marca solo «Un cable de la cadena suelto»", /^bien · Comprobado solo: cadena cortada de \d\d:\d\d a \d\d:\d\d, mesas 2, 1\.$/.test(await ensayo("corte")), await ensayo("corte"));
  const [baj] = await Promise.all([p.waitForEvent("download"), p.click("#cortes-bajar")]);
  const txt = fs.readFileSync(await baj.path(), "utf8");
  cierto("«Bajar la bitácora»: el resumen y corte por corte", baj.suggestedFilename() === "bitacora-cortes-torneo.txt" && /^Bitácora de cortes de la transmisión · todo el torneo/.test(txt) && /- Cadena de tableros: 1 vez/.test(txt) && /Corte por corte:/.test(txt), txt.slice(0, 300));
  // Lo que se anotó sigue al recargar la página.
  await p.reload({ waitUntil: "networkidle" });
  igual("la bitácora sigue al recargar", await p.evaluate(() => PareoDGTCortes.entradas().filter((e) => e.tipo === "cadena").length), 1);
  cierto("lo que el ensayo marcó solo, también, y el resumen lo cuenta", /^5 de 22 probados: 5 salieron bien; faltan 17[.]/.test(await p.textContent("#ensayo-resumen")), await p.textContent("#ensayo-resumen"));
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

async function pruebaOnce(browser) {
  console.log("\n=== pareo-dgt.html: mapa del salón, avisos por sector, acta en PDF, jugadas con retraso y relojes en la entrada ===");
  const ctx = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await ctx.route("https://lichess.org/**", (r) => r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }));
  await p.addInitScript(() => { window.PAREO_DGT_SIN_ARRANCAR_MS = 1000; window.PAREO_DGT_ENTRADA_ROTAR_S = 600; window.PAREO_DGT_SECTORES_ESPERA_MS = 3000; window.PAREO_DGT_ACTA_ESPERA_MS = 3000; });
  await p.addInitScript(preparar);
  await p.addInitScript(() => {
    const e = JSON.parse(localStorage.getItem("pareo-dgt"));
    if (e.listoOnce) return;
    const d = new Date(Date.now() - 10 * 60000 - 6 * 3600000), dos = (x) => String(x).padStart(2, "0");
    const r1 = e.torneos[0].rondas[1].pareo;
    r1.fecha = d.getUTCFullYear() + "." + dos(d.getUTCMonth() + 1) + "." + dos(d.getUTCDate());
    r1.hora = (d.getUTCHours() % 12 || 12) + ":" + dos(d.getUTCMinutes()) + (d.getUTCHours() >= 12 ? "pm" : "am");
    e.listoOnce = true;
    localStorage.setItem("pareo-dgt", JSON.stringify(e));
  });
  await p.goto(BASE + "/pareo-dgt.html?evento=metro", { waitUntil: "networkidle" });
  // 1. Los avisos por sector: la casilla, ANTES de que aparezcan.
  await p.evaluate((v) => { window.__asignaciones = [{ id: "as1", tnr: "111", arbitro: "Karla", mesa_desde: 1, mesa_hasta: 1, vence: v, revocada: false }, { id: "as2", tnr: "111", arbitro: "Pedro", mesa_desde: 3, mesa_hasta: 3, vence: v, revocada: false }]; }, new Date(Date.now() + 86400000).toISOString());
  await p.click("#directo-sectores summary");
  await p.check("#sectores-si");
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 30000 });
  for (const [dir, tnr, mesa] of [[10002, "111", 2], [10001, "111", 1]]) {
    const fila = "#directo-tableros tr:has(th:has-text('" + dir + "')) ";
    await p.selectOption(fila + "select[aria-label^='Categoría']", tnr);
    await p.fill(fila + "input[aria-label^='Mesa']", String(mesa));
    await p.dispatchEvent(fila + "input[aria-label^='Mesa']", "change");
  }
  await p.waitForFunction(() => (window.__avisos || []).length >= 1 && document.querySelectorAll("#sectores-lista li").length >= 2, null, { timeout: 15000 });
  await p.waitForTimeout(1500);
  igual("el aviso nuevo de la mesa 1 le llega solo a Karla, una sola vez; la mesa 2 no tiene árbitro: no se molesta al principal",
    [await p.evaluate(() => (window.__avisos || []).map((a) => a.texto)), await p.evaluate(() => (window.__relojes || []).length)],
    [["Mesa 1 · La partida no arrancó: revisa si falta un jugador o si el reloj está andando (Sub-12 R1 blancas 1 – Sub-12 R1 negras 1). Lo vio la transmisión de los tableros."], 0]);
  const lista = await p.$$eval("#sectores-lista li", (l) => l.map((x) => x.textContent));
  cierto("y lo dice, mesa por mesa", lista.some((x) => /Sub-12, mesa 1: Listo: le llegó a Karla/.test(x)) && lista.some((x) => /Sub-12, mesa 2: La mesa 2 de Sub-12 no tiene un árbitro con enlace vigente/.test(x)), lista.join(" | "));
  // Un tablero que pasa un momento por otra mesa (al reasignar) no le manda nada al árbitro de esa mesa.
  const fila2 = "#directo-tableros tr:has(th:has-text('10002')) input[aria-label^='Mesa']";
  await p.fill(fila2, "3"); await p.dispatchEvent(fila2, "change");
  await p.waitForTimeout(1600);
  await p.fill(fila2, "2"); await p.dispatchEvent(fila2, "change");
  await p.waitForTimeout(3500);
  igual("un tablero que pasó 1,5 s por la mesa 3 no le mandó nada a Pedro", await p.evaluate(() => (window.__avisos || []).filter((a) => /^Mesa 3/.test(a.texto)).length), 0);

  // 2. Las jugadas que ve el público: sin retraso, todas; con 15 minutos, ninguna de las de recién.
  for (const san of ["e4", "e5"]) { await p.evaluate((x) => window.__jugar(0, x, 3), san); await p.waitForTimeout(400); }
  await p.waitForFunction(() => { const v = PareoDGTDirecto.publicoEnVivo().mesas.find((m) => m.mesa === 1); return v && v.jugadas.length === 2; }, null, { timeout: 10000 });
  const v0 = await p.evaluate(() => PareoDGTDirecto.publicoEnVivo().mesas.find((m) => m.mesa === 1));
  igual("sin retraso: las jugadas, el reloj de cada uno (5:00 menos lo que pensó) y a quién le toca", [v0.jugadas, v0.reloj.w, v0.turno, v0.corre], [["e4", "e5"], 297, "w", true]);
  await p.evaluate(() => { const r = document.getElementById("retraso"); r.value = "15"; r.dispatchEvent(new Event("change", { bubbles: true })); });
  igual("con 15 minutos de retraso, el público todavía no ve ninguna", await p.evaluate(() => { const x = PareoDGTDirecto.publicoEnVivo(); return [x.retrasoMin, x.mesas.find((m) => m.mesa === 1).jugadas]; }), [15, []]);

  // 3. Los relojes en la pantalla de la entrada: con el retraso, todavía no hay ninguna jugada que mostrar.
  const [ent] = await Promise.all([p.waitForEvent("popup"), p.click("#btn-directo-entrada")]);
  await ent.waitForFunction(() => document.querySelectorAll("#e-filas tr").length > 0, null, { timeout: 5000 });
  await ent.waitForTimeout(1200);
  cierto("con 15 minutos de retraso, sin columna «Reloj» (el público no vio ninguna jugada)", await ent.evaluate(() => !document.getElementById("e-th-reloj").checkVisibility()));
  await p.evaluate(() => { const r = document.getElementById("retraso"); r.value = "0"; r.dispatchEvent(new Event("change", { bubbles: true })); });
  await ent.waitForFunction(() => document.getElementById("e-th-reloj").checkVisibility(), null, { timeout: 5000 });
  igual("sin retraso: lo que le queda a cada uno en la mesa 1, con ▸ en el que piensa; la mesa 2 sin jugadas, nada",
    await ent.$$eval("#e-filas tr", (l) => l.map((tr) => tr.lastElementChild.textContent.replace(/\d/g, "9"))), ["▸ 9:99 – 9:99", ""]);
  const t1 = await ent.$eval("#e-filas tr", (tr) => tr.lastElementChild.textContent);
  await ent.waitForFunction((a) => document.querySelector("#e-filas tr").lastElementChild.textContent !== a, t1, { timeout: 4000 });
  cierto("y el de las blancas va bajando", true);
  await ent.close();

  // 4. El mapa del salón.
  await p.click("#directo-mapa summary");
  await p.waitForFunction(() => document.querySelectorAll("#mapa-salon button").length === 2, null, { timeout: 5000 });
  igual("sin plano: una fila de Sub-12, cada mesa con su estado escrito", await p.$$eval("#mapa-salon button", (l) => l.map((b) => b.innerText.replace(/\n/g, " · "))), ["Mesa 1 · En juego", "Mesa 2 · Revisar ⚠"]);
  await p.fill("#mapa-plano", "Sub-12 3-1\nAbierto 1");
  await p.waitForFunction(() => document.querySelectorAll("#mapa-salon ul").length === 2, null, { timeout: 5000 });
  igual("con plano: las filas del salón, al revés si se pidió, y la mesa sin tablero dicha", await p.$$eval("#mapa-salon ul", (l) => l.map((u) => [...u.querySelectorAll("button")].map((b) => b.innerText.replace(/\n/g, " · ")).join(" | "))),
    ["Sub-12 · Mesa 3 · Sin tablero | Sub-12 · Mesa 2 · Revisar ⚠ | Sub-12 · Mesa 1 · En juego", "Abierto · Mesa 1 · Sin tablero"]);
  const colores = await p.$$eval("#mapa-salon button", (l) => l.map((b) => getComputedStyle(b).backgroundColor));
  cierto("el color cambia con el estado (y el estado va escrito)", new Set(colores).size >= 3, colores.join(" "));
  await p.click("#mapa-salon ul >> nth=0 >> button >> nth=2");
  cierto("tocar una mesa la abre en el panel de la mesa", /10001/.test(await p.textContent("#directo-detalle-titulo")) && await p.evaluate(() => document.activeElement.id === "directo-detalle-titulo"), await p.textContent("#directo-detalle-titulo"));
  await p.fill("#mapa-plano", "Juvenil 1-3");
  await p.waitForFunction(() => /no es ninguna categoría/.test(document.getElementById("mapa-errores").textContent), null, { timeout: 5000 });
  cierto("lo que no se entiende, lo dice", true);

  // 5. El acta: los avisos y la llamada, con su hora; el PDF con la marca de agua.
  const acta = await p.evaluate(() => PareoDGTActa.entradas().map((e) => e.clave.replace(/-.*/, "") + " · " + e.donde));
  cierto("el acta anotó sola los avisos y la llamada al árbitro", acta.includes("sin · Sub-12, mesa 1") && acta.includes("sin · Sub-12, mesa 2") && acta.includes("llamada · Sub-12, mesa 1"), acta.join(" | "));
  await p.click("#directo-acta summary");
  await p.fill("#acta-principal", "Oscar Angulo");
  await p.dispatchEvent("#acta-principal", "change");
  cierto("dice cuántos hay ese día", /^\d+ incidentes ese día; el último, a las \d\d:\d\d\.$/.test(await p.textContent("#acta-resumen")), await p.textContent("#acta-resumen"));
  const [pdf] = await Promise.all([p.waitForEvent("download"), p.click("#acta-bajar")]);
  const bytes = fs.readFileSync(await pdf.path()).toString("latin1");
  cierto("el PDF del acta se baja con su nombre y su título", /^acta-incidentes-\d{4}-\d\d-\d\d\.pdf$/.test(pdf.suggestedFilename()) && bytes.startsWith("%PDF") && /Acta de incidentes de la transmisi/.test(bytes), pdf.suggestedFilename());
  await p.waitForFunction(() => /^Listo: «acta-incidentes-/.test(document.getElementById("acta-msg").textContent), null, { timeout: 5000 });
  cierto("con la marca de agua de Ajedrez Integral", /\/SMask/.test(bytes) && !/sin la marca de agua/.test(await p.textContent("#acta-msg")), await p.textContent("#acta-msg"));
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

// transmision-dgt.html: lo que ven las familias y el televisor de la entrada.
async function pruebaFamilias(browser) {
  console.log("\n=== transmision-dgt.html: «Sigue a tu jugador» y la pantalla de la entrada ===");
  const U = require("../js/pareo-dgt-publicar.js");
  const P = require("../js/pareo/dgt.js");
  const j = (nombre, elo, puntos) => ({ nombre, elo, puntos });
  const r1 = { fecha: "2026.12.27", hora: "9:00am", mesas: [{ mesa: 1, blancas: j("Ana Pérez", 1500, 0), negras: j("Luis Mora", 1400, 0), resultado: "1 - 0" }, { mesa: 2, blancas: j("<img src=x onerror=alert(1)>", 1300, 0), negras: j("Eva Solís", 1200, 0), resultado: "½ - ½" }] };
  const r2 = { fecha: "2026.12.27", hora: "11:00am", mesas: [{ mesa: 1, blancas: j("Eva Solís", 1200, 0.5), negras: j("Ana Pérez", 1500, 1), resultado: "" }, { mesa: 2, blancas: j("Luis Mora", 1400, 0), negras: null, sinRival: "bye", resultado: "+" }] };
  const rondas = { 1: { ronda: 1, pareo: r1, lichess: { url: "https://lichess.org/broadcast/m/r1/a" } }, 2: { ronda: 2, pareo: r2, lichess: { url: "https://lichess.org/broadcast/m/r2/b" } } };
  const datos = U.datosPublicos("Metropolitano 2026", [{ tnr: "9", nombre: "Sub-12" }], (tnr, n) => rondas[n || 2], (p) => P.inicioRonda(p.fecha, p.hora),
    { retrasoMin: 5, mesas: [{ tnr: "9", ronda: 2, mesa: 1, jugadas: ["e4", "e5", "Nf3"], resultado: "*", reloj: { w: 3540, b: 3600 }, turno: "b", corre: true, desde: Date.now() - 2000 }] });
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  p.on("dialog", (d) => { errores.push("diálogo: " + d.message()); d.dismiss(); });
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.addInitScript((d) => { localStorage.setItem("prueba-publico", JSON.stringify({ slug: "abcdefghijkl", datos: d, actualizado: new Date().toISOString() })); }, datos);
  // El celular: da el permiso y su dirección de avisos (con los service workers bloqueados, ready no llegaría nunca).
  await p.addInitScript(() => {
    const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/prueba", toJSON() { return { endpoint: this.endpoint, keys: { p256dh: "p".repeat(40), auth: "a".repeat(16) } }; } };
    let suscrito = null;
    const reg = { pushManager: { getSubscription: () => Promise.resolve(suscrito), subscribe: (o) => { window.__llavePush = Array.from(o.applicationServerKey); suscrito = sub; return Promise.resolve(sub); } } };
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve(reg), register: () => Promise.resolve(reg), addEventListener() {}, controller: null } });
    window.Notification.requestPermission = () => Promise.resolve(window.__sinPermiso ? "denied" : "granted");
  });
  await p.goto(BASE + "/transmision-dgt.html?e=abcdefghijkl", { waitUntil: "networkidle" });
  await p.waitForFunction(() => document.getElementById("td-app").checkVisibility(), null, { timeout: 5000 });
  igual("el título del torneo", await p.textContent("#td-titulo"), "Metropolitano 2026: sigue a tu jugador");
  await p.fill("#td-buscar", "perez");
  igual("buscar sin tildes encuentra a su jugador", await p.$$eval("#td-encontrados button", (l) => l.map((x) => x.textContent)), ["Ana Pérez (1500) · Sub-12"]);
  await p.click("#td-encontrados button");
  igual("su ficha: la ronda de ahora con mesa, color y rival; sus partidas con el resultado desde su lado; sus puntos; Lichess",
    [await p.textContent("#td-ficha-ahora"), await p.$$eval("#td-ficha-partidas tr", (l) => l.map((tr) => [...tr.children].map((td) => td.textContent).join(" | "))), await p.textContent("#td-ficha-puntos"), await p.getAttribute("#td-ficha-lichess a", "href")],
    ["Ronda 2: mesa 1, con negras, contra Eva Solís (1200).", ["1 | Blancas | Luis Mora (1400) | Ganó (1 – 0)", "2 | Negras | Eva Solís (1200) | Por jugar"], "Lleva 1 punto.", "https://lichess.org/broadcast/m/r2/b"]);
  cierto("con el foco en su nombre", await p.evaluate(() => document.activeElement.id === "td-ficha-nombre"));
  // Su partida, con el retraso que eligió la organización.
  await p.waitForFunction(() => document.getElementById("td-vivo").checkVisibility(), null, { timeout: 5000 });
  igual("su partida: el retraso, la última jugada en español, todas, y el reloj de cada uno (bajando al que le toca)",
    [await p.textContent("#td-vivo-retraso"), await p.textContent("#td-vivo-ultima"), await p.textContent("#td-vivo-jugadas"), (await p.textContent("#td-vivo-relojes")).replace(/(1:00:00|59:\d\d) \(le toca\)/, "X (le toca)")],
    ["Con 5 minutos de retraso, como en Lichess.", "Última jugada: 2. Cf3. Juegan las negras.", "1. e4 e5 2. Cf3", "Reloj: ♔ Eva Solís 59:00 · ♚ Ana Pérez X (le toca)"]);
  const tab = await p.evaluate(() => { const c = document.getElementById("td-vivo-tablero"); const ts = [...c.querySelectorAll("text")]; return { piezas: ts.length, abajo: ts.filter((t) => +t.getAttribute("y") > 7).map((t) => t.textContent.charCodeAt(0).toString(16)), label: c.getAttribute("aria-label"), ancho: c.getBoundingClientRect().width }; });
  igual("el tablero desde su lado (juega con negras: sus piezas abajo), con su descripción para el lector de pantalla",
    [tab.piezas, tab.abajo.length, /^Tablero de la mesa 1, visto desde las negras\. 32 piezas/.test(tab.label), tab.ancho > 150],
    [32, 8, true, true]);
  cierto("las piezas de abajo son las negras (el borde claro)", await p.evaluate(() => [...document.querySelectorAll("#td-vivo-tablero text")].filter((t) => +t.getAttribute("y") > 7).every((t) => t.classList.contains("td-negra"))));
  // «Avísame cuando termine».
  const botonAv = async () => p.evaluate(() => { const b = document.getElementById("td-avisame-boton"); return [b.checkVisibility(), b.textContent, b.getAttribute("aria-pressed")]; });
  igual("en su ficha, «Avísame cuando termine», sin encender", await botonAv(), [true, "🔔Avísame cuando termine", "false"]);
  await p.evaluate(() => { window.__sinPermiso = true; });
  await p.click("#td-avisame-boton");
  await p.waitForFunction(() => /Sin el permiso/.test(document.getElementById("td-avisame-estado").textContent), null, { timeout: 5000 });
  igual("sin el permiso del navegador: lo dice y no guarda nada", [await p.evaluate(() => (window.__invocar || []).length), (await botonAv())[2]], [0, "false"]);
  await p.evaluate(() => { window.__sinPermiso = false; });
  await p.click("#td-avisame-boton");
  await p.waitForFunction(() => /^✓ Listo/.test(document.getElementById("td-avisame-estado").textContent), null, { timeout: 5000 });
  const inv = await p.evaluate(() => window.__invocar.map((x) => x.body));
  igual("con el permiso: pide la llave, el celular se suscribe con ella y se guarda el jugador de ESTA transmisión",
    [inv.map((x) => x.accion), await p.evaluate(() => window.__llavePush), inv[1] && [inv[1].slug, inv[1].tnr, inv[1].jugador, inv[1].suscripcion.endpoint]],
    [["push_llave", "dgt_avisame"], [1, 2, 3, 4], ["abcdefghijkl", "9", "Ana Pérez", "https://fcm.googleapis.com/fcm/send/prueba"]]);
  igual("el botón queda encendido y lo dice", [await botonAv(), await p.textContent("#td-avisame-estado")],
    [[true, "🔔Avisos de Ana Pérez: encendidos", "true"], "✓ Listo: te llegó un primer aviso de prueba. Te avisaremos cuando termine cada partida de Ana Pérez."]);
  await p.click("#td-avisame-boton");
  await p.waitForFunction(() => /ya no recibe/.test(document.getElementById("td-avisame-estado").textContent), null, { timeout: 5000 });
  const baja = await p.evaluate(() => window.__invocar[window.__invocar.length - 1].body);
  igual("tocarlo otra vez lo apaga, solo de ese jugador", [baja.accion, baja.slug, baja.tnr, baja.jugador, baja.suscripcion.endpoint, (await botonAv())[2]],
    ["dgt_avisame_baja", "abcdefghijkl", "9", "Ana Pérez", "https://fcm.googleapis.com/fcm/send/prueba", "false"]);
  await p.evaluate(() => { window.__invocarError = "En este celular ya sigues a 10 jugadores de este torneo: deja de seguir a alguno para agregar otro."; });
  await p.click("#td-avisame-boton");
  await p.waitForFunction(() => /10 jugadores/.test(document.getElementById("td-avisame-estado").textContent), null, { timeout: 5000 });
  igual("si la función dice que no, se lee por qué y el botón sigue apagado", (await botonAv())[2], "false");
  await p.fill("#td-buscar", "zzz");
  cierto("si no hay nadie, lo dice", await p.evaluate(() => document.getElementById("td-ninguno").checkVisibility()));
  await p.fill("#td-buscar", "img");
  cierto("un nombre con HTML se muestra como texto", await p.evaluate(() => !document.querySelector("#td-encontrados img") && /<img/.test(document.getElementById("td-encontrados").textContent)));
  igual("todos los pareos de la categoría, con lo de chess-results escrito", await p.$$eval("#td-cat-filas tr", (l) => l.map((tr) => [...tr.children].map((td) => td.textContent).join(" | "))),
    ["1 | Eva Solís (1200) | Ana Pérez (1500) | ", "2 | Luis Mora (1400) | bye | +"]);
  // Sin publicar: lo dice.
  await p.evaluate(() => localStorage.removeItem("prueba-publico"));
  const p2 = await ctx.newPage();
  await p2.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p2.goto(BASE + "/transmision-dgt.html?e=noexisteeste", { waitUntil: "networkidle" });
  await p2.waitForFunction(() => /no está publicado/.test(document.getElementById("td-estado").textContent), null, { timeout: 5000 });
  cierto("un torneo que no está publicado: lo dice, sin buscador", !(await p2.evaluate(() => document.getElementById("td-app").checkVisibility())));
  await p2.close();
  // La pantalla de la entrada.
  await p.evaluate((d) => localStorage.setItem("prueba-publico", JSON.stringify({ slug: "abcdefghijkl", datos: d, actualizado: new Date().toISOString() })), datos);
  await p.goto(BASE + "/transmision-dgt.html?e=abcdefghijkl&pantalla=entrada", { waitUntil: "networkidle" });
  await p.waitForFunction(() => document.getElementById("tdp-h1").textContent.length > 0, null, { timeout: 5000 });
  igual("la pantalla de la entrada: el pareo de la ronda, a pantalla completa, con el QR para las familias",
    [await p.textContent("#tdp-h1"), await p.$$eval("#tdp-filas tr", (l) => l.length), await p.evaluate(() => document.getElementById("td-pantalla").checkVisibility() && !document.getElementById("td-app").checkVisibility() && !!document.querySelector("#tdp-qr svg"))],
    ["Sub-12 · Ronda 2: pareo", 2, true]);
  await p.waitForFunction(() => document.getElementById("tdp-th-reloj").checkVisibility(), null, { timeout: 5000 });
  igual("con la columna «Reloj» de la mesa que se transmite", await p.$$eval("#tdp-filas tr", (l) => l.map((tr) => tr.lastElementChild.textContent.replace(/(1:00:00|59:\d\d)$/, "X"))), ["59:00 – ▸ X", ""]);
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}


// El ensayo de la sala: tableros simulados que juegan solos, sin que salga nada, y al final todo vuelve.
async function pruebaSimulador(browser) {
  console.log("\n=== pareo-dgt.html: ensayar la sala sin tableros ===");
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const p = await ctx.newPage();
  const errores = [], salidas = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  // Leer chess-results (cuerpo { tnr }) no es «salir»: lo demás sí (el reloj del principal, por ejemplo).
  await p.route("https://falso.supabase.co/**", (r) => { if (!/^\{"tnr":"\d+"\}$/.test(r.request().postData() || "")) salidas.push("supabase " + r.request().postData()); return r.fulfill({ contentType: "application/json", body: "{}" }); });
  await ctx.route("https://lichess.org/**", (r) => {
    if (/push/.test(r.request().url())) salidas.push("lichess " + r.request().url());
    return r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: /api[/]account$/.test(r.request().url()) ? JSON.stringify({ id: "oscar", username: "Oscar" }) : "{}" });
  });
  await p.addInitScript(() => { window.PAREO_DGT_NUBE_MS = 400; });
  await p.addInitScript(preparar);
  await p.goto(BASE + "/pareo-dgt.html?evento=metro", { waitUntil: "networkidle" });
  const antes = await p.evaluate(() => ["pareo-dgt", "pareo-dgt-directo", "pareo-dgt-directo-archivo", "pareo-dgt-reloj"].map((k) => localStorage.getItem(k)));
  await p.click("#directo-ensayo-sala summary");
  await p.selectOption("#sim-cat", "111");
  await p.fill("#sim-mesas", "2");
  await p.selectOption("#sim-ritmo", "1500");
  await p.selectOption("#sim-partidas", "maestros");
  await p.click("#sim-empezar");
  await p.getByRole("button", { name: "Empezar el ensayo", exact: true }).last().click();
  // Lo de antes de empezar (la Mesa avisa que está conectada, sin tableros) no cuenta.
  salidas.length = 0;
  await p.evaluate(() => { window.__rpcs = []; });
  await p.waitForFunction(() => /^Ensayo en marcha: 2 tableros en Sub-12, ronda 1, con partidas de maestros/.test(document.getElementById("sim-estado").textContent), null, { timeout: 60000 });
  cierto("los tableros simulados se encuentran y van a sus mesas", await p.evaluate(() => PareoDGTDirecto.filas().map((f) => f.mesa).sort().join(",")) === "1,2");
  await p.waitForFunction(() => PareoDGTDirecto.filas().every((f) => f.partida.jugadas.length >= 4), null, { timeout: 30000 });
  const filas = await p.evaluate(() => PareoDGTDirecto.filas());
  cierto("juegan solos, con su reloj (la mesa 1 con poco tiempo, para ver el apuro)", !!filas.find((f) => f.mesa === 1).partida.reloj && filas.every((f) => f.partida.jugadas.length >= 4), JSON.stringify(filas.map((f) => f.partida.reloj)));
  const [sala] = await Promise.all([p.waitForEvent("popup"), p.click("#btn-directo-sala")]);
  await sala.waitForFunction(() => document.querySelectorAll("article").length >= 2, null, { timeout: 10000 });
  cierto("la sala los muestra como a tableros de verdad", (await sala.$$eval("article h2", (l) => l.map((x) => x.textContent))).length >= 2);
  await sala.close();
  await p.waitForTimeout(1500);   // el respaldo (400 ms), la Mesa y Lichess tuvieron tiempo de salir
  igual("mientras dura, no sale nada: ni a Lichess, ni a la Mesa, ni a la nube", [salidas, await p.evaluate(() => [window.__subidasNube || 0, window.__rpcs])], [[], [0, []]]);
  cierto("el botón para terminar se ve y el de empezar no", await p.evaluate(() => document.getElementById("sim-terminar").checkVisibility() && !document.getElementById("sim-empezar").checkVisibility()));
  // Como la página de verdad, que guarda lo suyo mientras se cierra (en el CI lento pisaba la copia devuelta).
  await p.evaluate(() => window.addEventListener("pagehide", () => localStorage.setItem("pareo-dgt-directo", "{\"de\":\"ensayo, al cerrar\"}")));
  await p.click("#sim-terminar");
  await Promise.all([p.waitForNavigation({ waitUntil: "networkidle" }), p.getByRole("button", { name: "Terminar el ensayo", exact: true }).last().click()]);
  const despues = await p.evaluate(() => ["pareo-dgt", "pareo-dgt-directo", "pareo-dgt-directo-archivo", "pareo-dgt-reloj"].map((k) => localStorage.getItem(k)));
  igual("al terminar, todo vuelve a como estaba antes", despues, antes);
  igual("y lo dice", await p.textContent("#sim-estado"), "Ensayo terminado: todo volvió a como estaba antes.");

  // Un ensayo que quedó a medias (se cerró la página): al abrirla, vuelve solo.
  await p.evaluate(() => { localStorage.setItem("pareo-dgt-ensayo-sala", JSON.stringify({ hecha: Date.now(), claves: { "pareo-dgt": localStorage.getItem("pareo-dgt") }, todas: ["pareo-dgt", "pareo-dgt-directo", "pareo-dgt-directo-archivo", "pareo-dgt-reloj"] })); localStorage.setItem("pareo-dgt-directo", "{\"de\":\"ensayo\"}"); });
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForFunction(() => !localStorage.getItem("pareo-dgt-ensayo-sala") && document.getElementById("sim-estado").textContent.length > 0, null, { timeout: 10000 });
  igual("un ensayo a medias vuelve solo al abrir la página (sin lo del ensayo)", await p.evaluate(() => localStorage.getItem("pareo-dgt-directo")), null);
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

// El control de tiempo de cada categoría («15+5»): antes de la primera jugada,
// un reloj que no marca el control sale en rojo con el tiempo escrito; el que
// sí coincide, no. Y «¿Está todo listo?» cuenta los tableros sin categoría.
async function pruebaControl(browser) {
  console.log("\n=== pareo-dgt.html: el control de tiempo por categoría ===");
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await p.route("https://lichess.org/**", (r) => /\/api\/account$/.test(r.request().url())
    ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "oscar", username: "Oscar" }) })
    : r.fulfill({ contentType: "application/json", body: "{}" }));
  await p.addInitScript(() => { window.PAREO_DGT_TRABADA_MS = 1500; window.PAREO_DGT_REHACER_MS = 1000; });
  await p.addInitScript(preparar);
  // Los tres tableros asignados: 10001 y 10002 a Sub-12 (control 15+5), 10003 a Abierto (control 5+0).
  await p.addInitScript(() => {
    if (!sessionStorage.getItem("prueba-control-hecha")) {
      sessionStorage.setItem("prueba-control-hecha", "1");
      localStorage.setItem("pareo-dgt-directo", JSON.stringify({
        asignadas: { 10001: { tnr: "111", mesa: 1 }, 10002: { tnr: "111", mesa: 2 }, 10003: { tnr: "222", mesa: 1 } },
        controles: { 111: { min: 15, inc: 5 }, 222: { min: 5, inc: 0 } },
      }));
    }
  });
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));
  await p.click("#btn-directo-puerto");
  await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 60000 });
  const celdas = () => p.$$eval("#directo-tableros tr", (l) => l.map((tr) => {
    const c = tr.querySelector("td:nth-child(6)");
    return { tablero: tr.querySelector("th").textContent, reloj: c.textContent, rojo: c.classList.contains("text-red-700") };
  }));
  // La primera lectura del reloj llega poco después de conectar.
  await p.waitForFunction(() => [...document.querySelectorAll("#directo-tableros td:nth-child(6)")].every((c) => /\d+:\d\d/.test(c.textContent)), null, { timeout: 30000 });
  const relojes = await celdas();
  const de = (n) => relojes.find((x) => x.tablero === String(n));
  cierto("el reloj de cada tablero se ve en la tabla", relojes.every((x) => /\d+:\d\d/.test(x.reloj)), JSON.stringify(relojes));
  cierto("un reloj que no marca el control (5:00 contra 15:00) sale en rojo, con el tiempo escrito",
    de(10001).rojo && /debería estar en 15:00/.test(de(10001).reloj) && de(10002).rojo, JSON.stringify([de(10001), de(10002)]));
  cierto("el que sí coincide con su control (5:00, control 5+0) no sale en rojo",
    !de(10003).rojo && de(10003).reloj === "5:00 · 5:00", JSON.stringify(de(10003)));
  // Se cambia el control de Sub-12 a 5+0: ahora sus tableros coinciden y dejan de salir en rojo.
  await p.fill("#directo-controles input[data-foco='control-111']", "5+0");
  await p.dispatchEvent("#directo-controles input[data-foco='control-111']", "change");
  await p.waitForFunction(() => !document.querySelector("#directo-tableros td:nth-child(6)").classList.contains("text-red-700"), null, { timeout: 10000 });
  const cambiado = await celdas();
  cierto("al cambiar el control, la fila se corrige sola", cambiado.every((x) => !x.rojo), JSON.stringify(cambiado));
  // ↑ y ↓: bajar el 10001 lo pone después del 10002; y se guarda.
  const filasOrden = () => p.$$eval("#directo-tableros tr", (l) => l.map((tr) => tr.querySelector("th").textContent));
  igual("al empezar, las filas van por número de tablero", await filasOrden(), ["10001", "10002", "10003"]);
  await p.click("#directo-tableros button[data-foco='bajar-10001']");
  await p.waitForFunction(() => document.querySelector("#directo-tableros tr:nth-child(2) th").textContent === "10001", null, { timeout: 10000 });
  igual("«Bajar» mueve la fila y el orden se guarda", [await filasOrden(), await p.evaluate(() => JSON.parse(localStorage.getItem("pareo-dgt-directo")).ordenMano)], [["10002", "10001", "10003"], [10002, 10001, 10003]]);
  igual("el botón «Subir» de la primera fila queda apagado", await p.isDisabled("#directo-tableros tr:nth-child(1) button[data-foco='subir-10002']"), true);
  await p.click("#directo-tableros button[data-foco='subir-10001']");
  await p.waitForFunction(() => document.querySelector("#directo-tableros tr:nth-child(1) th").textContent === "10001", null, { timeout: 10000 });
  igual("«Subir» la regresa", await filasOrden(), ["10001", "10002", "10003"]);
  // La lista se acomoda sola por categoría y mesa, y los que no tienen mesa van al final.
  const campo = (d, c) => "#directo-tableros tr:has(th:has-text('" + d + "')) " + c;
  const guardadas = () => p.evaluate(() => JSON.parse(localStorage.getItem("pareo-dgt-directo")).asignadas);
  const original = await guardadas();
  for (const d of [10001, 10002, 10003]) await p.selectOption(campo(d, "select[aria-label^='Categoría']"), "");
  const cat = original["10001"].tnr;
  await p.selectOption(campo(10003, "select[aria-label^='Categoría']"), cat);
  igual("el tablero con mesa sube y los que no tienen van al final", await filasOrden(), ["10003", "10001", "10002"]);
  await p.selectOption(campo(10002, "select[aria-label^='Categoría']"), cat);
  igual("al elegir la categoría toma la siguiente mesa libre, sin quitarle la 1 a otro", await guardadas(), { 10002: { tnr: cat, mesa: 2 }, 10003: { tnr: cat, mesa: 1 } });
  igual("y la lista queda en orden de mesa", await filasOrden(), ["10003", "10002", "10001"]);
  await p.click("#directo-tableros button[data-foco='bajar-10003']");
  igual("con ↓ se puede acomodar a mano", await filasOrden(), ["10002", "10003", "10001"]);
  await p.fill(campo(10003, "input[aria-label^='Mesa']"), "9");
  await p.dispatchEvent(campo(10003, "input[aria-label^='Mesa']"), "change");
  await p.fill(campo(10002, "input[aria-label^='Mesa']"), "10");
  await p.dispatchEvent(campo(10002, "input[aria-label^='Mesa']"), "change");
  igual("al cambiar una mesa se vuelve a ordenar, y la 9 va antes que la 10", await filasOrden(), ["10003", "10002", "10001"]);
  // Como estaba, para lo que sigue: primero se sueltan todas.
  for (const d of [10001, 10002, 10003]) await p.selectOption(campo(d, "select[aria-label^='Categoría']"), "");
  for (const d of [10001, 10002, 10003]) if (original[d]) {
    await p.selectOption(campo(d, "select[aria-label^='Categoría']"), original[d].tnr);
    await p.fill(campo(d, "input[aria-label^='Mesa']"), String(original[d].mesa));
    await p.dispatchEvent(campo(d, "input[aria-label^='Mesa']"), "change");
  }
  igual("y todo queda como estaba", [await guardadas(), await filasOrden()], [original, ["10001", "10002", "10003"]]);
  // «¿Está todo listo?» con un tablero sin categoría ni mesa: aparece, no se cuenta como listo.
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("pareo-dgt-directo"));
    delete s.asignadas["10003"];
    localStorage.setItem("pareo-dgt-directo", JSON.stringify(s));
  });
  await p.selectOption("#directo-tableros tr:nth-child(3) select[aria-label^='Categoría']", "");
  await p.click("#btn-directo-listo");
  await p.waitForFunction(() => /sin categoría ni mesa/.test(document.getElementById("directo-listo-resumen").textContent), null, { timeout: 15000 });
  const resumen = await p.textContent("#directo-listo-resumen");
  const filas = await p.$$eval("#directo-listo-lista li", (l) => l.map((x) => x.textContent));
  cierto("«¿Está todo listo?» dice cuántos tableros no tienen categoría ni mesa, y no dice «Todo listo»",
    /1 tablero sin categoría ni mesa/.test(resumen) && !/^Todo listo/.test(resumen), resumen);
  cierto("y nombra el tablero que falta", filas.some((x) => /^Tablero 10003: sin categoría ni mesa/.test(x)), filas.join(" | "));
  cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

// Un puerto que falla al leer antes de recibir nada (NetworkError, sin un byte):
// la página lo vuelve a abrir una vez sin el búfer grande; si vuelve a fallar,
// lo dice en pantalla y no se queda con tableros.
async function pruebaLecturaAlAbrir(browser) {
  console.log("\n=== pareo-dgt.html: un puerto que falla al leer antes de recibir nada ===");
  const abrirPagina = async () => {
    const ctx = await browser.newContext({ serviceWorkers: "block" });
    const p = await ctx.newPage();
    const errores = [];
    p.on("pageerror", (e) => errores.push(String(e)));
    await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
    await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
    await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
    await p.route("https://lichess.org/**", (r) => /\/api\/account$/.test(r.request().url())
      ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "oscar", username: "Oscar" }) })
      : r.fulfill({ contentType: "application/json", body: "{}" }));
    await p.addInitScript(() => { window.PAREO_DGT_TRABADA_MS = 1500; window.PAREO_DGT_REHACER_MS = 1000; });
    await p.addInitScript(preparar);
    await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
    await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));
    return { ctx, p, errores };
  };

  // 1) La primera apertura falla al leer; la segunda, sin búfer grande, conecta los tres.
  {
    const { ctx, p, errores } = await abrirPagina();
    // Un tablero asignado a un torneo que ya no está en la lista: la página no se cae.
    const sinTorneo = await p.evaluate(() => { try { return window.PareoDGTPagina.ronda("999999", 3); } catch (e) { return "se cayó: " + e.message; } });
    igual("preguntar por un torneo que no está en la lista no se cae (devuelve null)", sinTorneo, null);
    await p.evaluate(() => { window.__fallaAntesDeLeer = 1; });
    await p.click("#btn-directo-puerto");
    await p.waitForFunction(() => document.querySelectorAll("#directo-tableros tr").length === 3, null, { timeout: 60000 });
    const aperturas = await p.evaluate(() => window.__aperturas);
    cierto("el primer intento abre con el búfer grande y el segundo sin él",
      aperturas.length === 2 && aperturas[0].bufferSize === 65536 && aperturas[1].bufferSize === undefined, JSON.stringify(aperturas));
    igual("al conectar en el segundo intento, el aviso de lectura no queda", await p.textContent("#directo-error"), "");
    cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
    await ctx.close();
  }

  // 2) Fallan los dos intentos: el aviso dice qué revisar y el puerto no tiene tableros.
  {
    const { ctx, p, errores } = await abrirPagina();
    await p.evaluate(() => { window.__fallaAntesDeLeer = 2; });
    await p.click("#btn-directo-puerto");
    // Espera al final de los DOS intentos (el aviso aparece ya en el primero).
    await p.waitForFunction(() => (window.__aperturas || []).length === 2 && /0 tableros/.test(document.getElementById("directo-puertos").textContent) && !/buscando/.test(document.getElementById("directo-puertos").textContent), null, { timeout: 60000 });
    const aviso = await p.textContent("#directo-error");
    cierto("si vuelve a fallar, dice qué puerto falló, cuántos bytes llegaron y qué revisar",
      /^No se pudo leer el puerto \(NetworkError, ningún byte recibido\)\. Revisa: que el cable sea de datos .*«Conectar un puerto» otra vez\. Si vuelve a pasar, baja el registro/.test(aviso), aviso);
    const aperturas = await p.evaluate(() => window.__aperturas);
    cierto("y lo intentó dos veces: con el búfer grande y sin él", aperturas.length === 2 && aperturas[0].bufferSize === 65536 && aperturas[1].bufferSize === undefined, JSON.stringify(aperturas));
    const puertosTxt = await p.textContent("#directo-puertos");
    cierto("sin tableros conectados", /: 0 tableros/.test(puertosTxt) && !/[1-9]\d* tablero/.test(puertosTxt), puertosTxt);
    cierto("sin errores en la página", errores.length === 0, errores.join(" | "));
    await ctx.close();
  }
}

(async () => {
  pruebaPiezas();
  await pruebaCadena();
  await pruebaPartidas();
  await pruebaMemoria();
  pruebaSeguirDesde();
  pruebaCaminos();
  pruebaTablas();
  pruebaArmado();
  pruebaEntradaYLlamar();
  pruebaOctavaLogica();
  pruebaNovenaLogica();
  pruebaDecimaLogica();
  pruebaUndecimaLogica();
  pruebaDesorden();
  if (process.argv.includes("--sin-navegador")) return terminar();
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
  try {
    // --solo=pruebaSeis corre solo esa (para ir más rápido al arreglar una).
    const solo = (process.argv.find((x) => x.startsWith("--solo=")) || "").slice(7);
    for (const prueba of [pruebaPagina, pruebaLecturaAlAbrir, pruebaControl, pruebaSala, pruebaRecuperar, pruebaListoYCorte, pruebaCambioYRed, pruebaEnsayoYSala, pruebaReloj, pruebaSeis, pruebaSiete, pruebaOcho, pruebaNube, pruebaNueve, pruebaSimulador, pruebaDiez, pruebaFamilias, pruebaOnce, pruebaDoce, pruebaTrece]) {
      if (!solo || prueba.name === solo) await prueba(browser);
    }
  } finally {
    await browser.close();
  }
  terminar();
})().catch((e) => { console.error(e); process.exit(1); });

function terminar() {
  console.log(fallos ? `\n✗ ${fallos} comprobaciones fallaron` : "\n✓ Todo en orden");
  process.exit(fallos ? 1 : 0);
}

/*! rev bfb5bbb0d2d82f9f */
