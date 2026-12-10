/* Prueba de carga de «Transmitir sin LiveChess» (pareo-dgt.html, sección 5):
 * 60 tableros a la vez, como el Metropolitano (tres torneos de unos 20
 * tableros, cada uno en su cadena y su puerto).
 *
 * Lo que se rompe callado acá: con tres tableros (las otras pruebas) todo
 * llega al instante; con veinte en un mismo cable a 9600 baudios, una vuelta
 * de lectura tarda segundos, y si algo de la página crece con el número de
 * tableros (pintar la tabla entera en cada lectura, un PGN armado por cada
 * jugada, un aviso que recorre todos contra todos) la transmisión se atrasa
 * o la página se traba, sin dar ningún error.
 *
 * Los tableros son los virtuales de js/pareo/dgt-tablero.js y el cable es de
 * mentira pero lento como uno de verdad: cada byte, de ida y de vuelta, tarda
 * lo que tarda a 9600 baudios (10 bits), un mensaje a la vez por cadena, más
 * lo que tarda en contestar el tablero. Cada tablero juega una partida modelo
 * (js/estilo-modelos.js) a una jugada cada pocos segundos, más rápido que un
 * blitz. Se mide:
 *   - cuánto tarda cada jugada en verse en la página (lo que lee la Mesa del
 *     árbitro): la mediana, el 95 % y la peor;
 *   - si la página se traba (lo que se atrasa un reloj de 100 ms);
 *   - que al final Lichess tenga todas las jugadas de las 60 partidas.
 *
 * Ver «La prueba de carga: 60 tableros» en docs/decisiones/juegos-y-torneos.md.
 *
 *   python3 -m http.server 8777     (desde la raíz del sitio)
 *   node herramientas/verificar-pareo-dgt-carga.js
 */
const fs = require("fs");
const { chromium } = require("./lib/playwright-con-sesion");
const MODELOS = require("../js/estilo-modelos.js");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";

// Tres categorías de 20 tableros; cada tablero juega JUGADAS jugadas, una
// cada CADA_MS (con un poco de azar para que no muevan todos juntos).
const CATEGORIAS = [{ tnr: "111", nombre: "Sub-12", serie: 1001 }, { tnr: "222", nombre: "Sub-16", serie: 2001 }, { tnr: "333", nombre: "Abierto", serie: 3001 }];
// (la serie es la dirección en el cable, 14 bits: menos de 16384, y es el número que muestra la tabla)
const POR_CADENA = 20;
const JUGADAS = 12;
const CADA_MS = 4000;
// Lo que se acepta. Una vuelta por 20 tableros a 9600 baudios son ~2-3 s:
// una jugada puede esperar una vuelta entera, y la que llega justo cuando el
// tablero ya se leyó, casi dos.
const TOPE_MEDIANA_MS = 4000;
const TOPE_95_MS = 8000;
const TOPE_TRABA_MS = 1000;

let fallos = 0;
function cierto(nombre, cond, detalle) {
  if (cond) console.log("  ✓ " + nombre);
  else { console.log("  ✗ " + nombre + (detalle ? "\n      " + detalle : "")); fallos += 1; }
}

function clienteFalso() {
  return `window.SUPABASE_URL="https://falso.supabase.co";window.SUPABASE_ANON_KEY="x";
window.sb={auth:{getSession:()=>Promise.resolve({data:{session:{user:{id:"a"},access_token:"t"}}}),getUser:()=>Promise.resolve({data:{user:{id:"a"}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
from:()=>{const q={select(){return q},eq(){return q},maybeSingle(){return q},single(){return q},then(r){return Promise.resolve({data:null,error:null}).then(r)}};return q},
rpc:(n)=>({then(r){return Promise.resolve({data:n==="tengo_herramienta"?true:null,error:null}).then(r)}}),
channel:()=>({on(){return this},subscribe(){return this},track(){return Promise.resolve()},presenceState:()=>({})}),removeChannel(){}};`;
}

// En la página, antes que todo: las categorías con su ronda 1 ya en Lichess,
// tres puertos COM de mentira con su cadena de tableros, el que hace jugar a
// los tableros y el que anota cuándo la página ve cada jugada.
function preparar({ categorias, porCadena, partidas }) {
  const j = (no, nombre) => ({ no, nombre, elo: 1500 + no });
  const pareo = (cat, mesas) => ({ torneo: cat, fecha: "2026.12.26", ronda: 1, mesas: Array.from({ length: mesas }, (_, i) => ({ mesa: i + 1, blancas: j(i * 2 + 1, cat + " blancas " + (i + 1)), negras: j(i * 2 + 2, cat + " negras " + (i + 1)) })) });
  // Al recargar (la computadora que se reinicia) queda lo que la página guardó.
  if (!localStorage.getItem("pareo-dgt")) localStorage.setItem("pareo-dgt", JSON.stringify({ torneos: categorias.map((c) => {
    const p = pareo(c.nombre, porCadena);
    return { tnr: c.tnr, nombre: c.nombre, mesas: "", lichess: { id: "torneo" + c.tnr, url: "x" }, ultima: { ronda: 1 },
      rondas: { 1: { firma: p.mesas.map((m) => m.mesa + ":" + m.blancas.no + "/" + m.blancas.nombre + "-" + m.negras.no + "/" + m.negras.nombre).join("|"), pareo: p, lichess: { id: "ronda" + c.tnr, url: "x" }, empujada: true } } };
  }) }));
  sessionStorage.setItem("pareo-dgt-token", "lip_prueba");

  // Lo que mide: cuándo se hizo cada jugada, cuándo la vio la página, y lo
  // que se atrasa un reloj de 100 ms (si la página se traba, se atrasa).
  window.__hechas = {};    // serie → [ms de la jugada 1, 2, …]
  window.__vistas = {};    // serie → [ms en que la página tuvo 1, 2, … jugadas]
  window.__traba = 0;
  let esperado = performance.now() + 100;
  setInterval(() => { const ahora = performance.now(); window.__traba = Math.max(window.__traba, ahora - esperado); esperado = ahora + 100; }, 100);

  document.addEventListener("DOMContentLoaded", () => {
    // 9600 baudios: 10 bits por byte.
    const MS_POR_BYTE = 10 / 9.6, CONTESTA_MS = 80;   // 80 ms: lo más que tarda en contestar, según DGT
    let azar = 7;
    const r = () => { azar = (azar * 1664525 + 1013904223) >>> 0; return azar / 4294967296; };
    const tabs = [];
    // Los tableros siguen donde estaban aunque la página se recargue.
    const fens = JSON.parse(localStorage.getItem("carga-fens") || "{}");
    const puertos = categorias.map((c) => {
      const propios = Array.from({ length: porCadena }, (_, i) => DgtTablero.crear({ serie: String(c.serie + i), fen: fens[c.serie + i], reloj: { izquierda: 300, derecha: 300, turno: null } }));
      tabs.push(...propios);
      let ctl, libre = 0;
      return {
        readable: new ReadableStream({ start(x) { ctl = x; } }),
        writable: new WritableStream({ write(chunk) {
          // Un mensaje a la vez por el cable: lo que se manda y lo que vuelve.
          const pedido = Array.from(chunk);
          let resp = [];
          for (const t of propios) resp.push(...t.recibir(pedido));
          if (pedido[0] === 0x87 && pedido[1] === 0 && pedido[2] === 0 && resp.length > 1) resp = [resp[Math.floor(r() * resp.length)]];   // chocan: llega uno
          libre = Math.max(libre, performance.now()) + pedido.length * MS_POR_BYTE;
          for (const m of resp) {
            libre += CONTESTA_MS + m.length * MS_POR_BYTE;
            const bytes = Uint8Array.from(m);
            setTimeout(() => ctl.enqueue(bytes), libre - performance.now());
          }
        } }),
        open: () => Promise.resolve(), close: () => Promise.resolve(), setSignals: () => Promise.resolve(),
        getInfo: () => ({ usbVendorId: 0x0403, usbProductId: 0x6001 }), forget: () => Promise.resolve(),
      };
    });
    let dados = 0;
    Object.defineProperty(navigator, "serial", { value: {
      requestPort: () => Promise.resolve(puertos[dados++]),
      getPorts: () => Promise.resolve(puertos.slice(0, dados)),
    }, configurable: true });

    window.__guardarFens = () => localStorage.setItem("carga-fens", JSON.stringify(Object.fromEntries(tabs.map((t) => [Number(t.serie), t.fen()]))));

    // Cada tablero juega su partida modelo, una jugada cada `cada` ms.
    window.__jugarTodos = (cuantas, cada) => {
      tabs.forEach((t, i) => {
        const sanes = partidas[i % partidas.length].slice(0, cuantas);
        const chess = new Chess();
        window.__hechas[Number(t.serie)] = [];
        let k = 0;
        const una = () => {
          if (k >= sanes.length) return;
          const mv = chess.move(sanes[k]);
          const lado = mv.color === "w" ? "izquierda" : "derecha";
          t.reloj[lado] -= 3;
          t.jugar(mv, chess.fen());
          t.apretar(lado);
          window.__hechas[Number(t.serie)].push(Date.now());
          k += 1;
          setTimeout(una, cada * (0.6 + 0.8 * r()));
        };
        setTimeout(una, cada * r());
      });
    };

    // Cuándo la página tiene cada jugada: lo que publica para la Mesa.
    setInterval(() => {
      if (!window.PareoDGTDirecto) return;
      const ahora = Date.now();
      for (const f of window.PareoDGTDirecto.filas()) {
        const v = window.__vistas[f.tablero] = window.__vistas[f.tablero] || [];
        const n = f.partida.jugadas.length;
        while (v.length < n) v.push(ahora);
      }
    }, 100);
  });
}

// Las jugadas de cada mesa en un PGN de varias partidas (sin comentarios ni números).
function jugadasPorMesa(pgn) {
  const out = {};
  for (const g of pgn.split(/(?=\[Event )/)) {
    const m = /\[Board "(\d+)"\]/.exec(g);
    if (!m) continue;
    const cuerpo = g.replace(/^\[.*\]\s*$/gm, "").replace(/\{[^}]*\}/g, " ").replace(/\d+\.(\.\.)?/g, " ").replace(/(1-0|0-1|1\/2-1\/2|\*)\s*$/, "");
    out[m[1]] = cuerpo.split(/\s+/).filter(Boolean).length;
  }
  return out;
}

const percentil = (xs, p) => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };

async function pruebaCarga(browser) {
  const total = CATEGORIAS.length * POR_CADENA;
  console.log("=== pareo-dgt.html con " + total + " tableros en " + CATEGORIAS.length + " cadenas a 9600 baudios ===");
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e)));
  const empujes = {};   // id de la ronda en Lichess → { veces, ultimo }
  await p.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await p.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: clienteFalso() }));
  await p.route("https://falso.supabase.co/**", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await p.route("https://lichess.org/**", (r) => {
    const url = r.request().url();
    const m = /round\/([^/]+)\/push$/.exec(url);
    if (m) { const e = empujes[m[1]] = empujes[m[1]] || { veces: 0 }; e.veces += 1; e.ultimo = r.request().postData() || ""; }
    return /\/api\/account$/.test(url)
      ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "oscar", username: "Oscar" }) })
      : r.fulfill({ contentType: "application/json", body: "{}" });
  });
  const partidas = Object.values(MODELOS).map((m) => m.jugadas).filter((js) => js.length >= JUGADAS);
  await p.addInitScript(preparar, { categorias: CATEGORIAS, porCadena: POR_CADENA, partidas });
  await p.goto(BASE + "/pareo-dgt.html", { waitUntil: "networkidle" });
  await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));

  // Conectar los tres puertos y esperar los 60.
  const t0 = Date.now();
  for (let i = 0; i < CATEGORIAS.length; i++) await p.click("#btn-directo-puerto");
  await p.waitForFunction((n) => document.querySelectorAll("#directo-tableros tr").length === n, total, { timeout: 180000 }).catch(() => {});
  const primera = (Date.now() - t0) / 1000;
  const hallados = await p.$$eval("#directo-tableros tr", (l) => l.length);
  cierto("se encuentran los " + total + " tableros de las tres cadenas (en " + Math.round((Date.now() - t0) / 1000) + " s)", hallados === total, "encontrados: " + hallados);

  // Cada cadena a su categoría, mesas 1 a 20 («Otra forma: por el número de cada tablero»).
  await p.click("#directo-por-numero summary");
  for (const c of CATEGORIAS) {
    await p.fill("#directo-desde", String(c.serie));
    await p.fill("#directo-hasta", String(c.serie + POR_CADENA - 1));
    await p.selectOption("#directo-categoria", c.tnr);
    await p.fill("#directo-mesa1", "1");
    await p.click("#btn-directo-asignar");
  }
  const asignados = await p.evaluate(() => window.PareoDGTDirecto.filas().length);
  cierto("los " + total + " tableros quedan con categoría y mesa", asignados === total, "con mesa: " + asignados);

  // A jugar.
  const inicio = Date.now();
  await p.evaluate(([n, ms]) => window.__jugarTodos(n, ms), [JUGADAS, CADA_MS]);
  await p.waitForFunction((n) => {
    const h = Object.values(window.__hechas);
    return h.length && h.every((x) => x.length >= n);
  }, JUGADAS, { timeout: JUGADAS * CADA_MS * 2 + 30000, polling: 500 });
  // Hasta que la página tenga todas (o un tope).
  await p.waitForFunction((n) => Object.keys(window.__hechas).every((s) => (window.__vistas[s] || []).length >= n), JUGADAS, { timeout: 60000, polling: 500 }).catch(() => {});
  const { hechas, vistas, traba } = await p.evaluate(() => ({ hechas: window.__hechas, vistas: window.__vistas, traba: window.__traba }));
  const demoras = [];
  let faltan = 0;
  for (const [serie, hs] of Object.entries(hechas)) {
    const vs = vistas[serie] || [];
    hs.forEach((h, k) => { if (vs[k] !== undefined) demoras.push(Math.max(0, vs[k] - h)); else faltan += 1; });
  }
  const med = percentil(demoras, 0.5), p95 = percentil(demoras, 0.95), peor = Math.max(...demoras);
  const s = (ms) => (ms / 1000).toFixed(1).replace(".", ",") + " s";
  console.log("      " + demoras.length + " jugadas en " + s(Date.now() - inicio) + ". Hasta verse en la página: mediana " + s(med) + ", 95 % " + s(p95) + ", la peor " + s(peor) + ". La página se trabó como mucho " + Math.round(traba) + " ms.");
  cierto("todas las jugadas de los " + total + " tableros llegan a la página", faltan === 0, "faltan " + faltan + " de " + total * JUGADAS);
  cierto("la mitad de las jugadas se ve en menos de " + s(TOPE_MEDIANA_MS), med < TOPE_MEDIANA_MS, "mediana " + s(med));
  cierto("el 95 % se ve en menos de " + s(TOPE_95_MS), p95 < TOPE_95_MS, "95 %: " + s(p95));
  cierto("la página no se traba (un reloj de 100 ms se atrasa menos de " + TOPE_TRABA_MS + " ms)", traba < TOPE_TRABA_MS, Math.round(traba) + " ms");

  // Lichess: al final, cada ronda tiene las 20 partidas enteras.
  await p.waitForFunction(() => true);
  const hasta = Date.now() + 20000;
  let malas = [];
  do {
    await p.waitForTimeout(1000);
    malas = [];
    for (const c of CATEGORIAS) {
      const e = empujes["ronda" + c.tnr];
      const js = e ? jugadasPorMesa(e.ultimo) : {};
      for (let m = 1; m <= POR_CADENA; m++) if (js[m] !== JUGADAS) malas.push(c.nombre + " mesa " + m + ": " + (js[m] || 0));
    }
  } while (malas.length && Date.now() < hasta);
  const veces = CATEGORIAS.map((c) => (empujes["ronda" + c.tnr] || { veces: 0 }).veces);
  console.log("      Subidas a Lichess por ronda: " + veces.join(", ") + " (como mucho una cada 3 s).");
  cierto("Lichess tiene las " + JUGADAS + " jugadas de las " + total + " partidas", !malas.length, malas.slice(0, 5).join(" | "));
  const duracion = (Date.now() - inicio) / 1000;
  cierto("las subidas a Lichess no crecen con los tableros (como mucho una cada 3 s por ronda)", veces.every((v) => v <= duracion / 3 + 2), veces.join(", "));
  // La computadora se reinicia a media ronda: la página recuerda las
  // direcciones de los tableros y les pregunta directo, sin el ping general.
  await p.evaluate(() => window.__guardarFens());
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForFunction(() => /Conectado a Lichess/.test(document.getElementById("lichess-estado").textContent));
  const t1 = Date.now();
  for (let i = 0; i < CATEGORIAS.length; i++) await p.click("#btn-directo-puerto");
  await p.waitForFunction((n) => document.querySelectorAll("#directo-tableros tr").length === n, total, { timeout: 120000 }).catch(() => {});
  const vuelta = (Date.now() - t1) / 1000;
  const devuelta = await p.$$eval("#directo-tableros tr", (l) => l.length);
  console.log("      Al reiniciar la página, los " + total + " tableros vuelven en " + vuelta.toFixed(0) + " s (la primera vez, " + primera.toFixed(0) + " s).");
  // Con los grupos de la vez pasada y las cadenas buscadas a la vez: 13 s el 10/12 (antes, 30).
  cierto("al reiniciar, los " + total + " vuelven en menos de 25 s, con su mesa", devuelta === total && vuelta < 25, devuelta + " en " + vuelta.toFixed(0) + " s");
  await p.waitForFunction((n) => window.PareoDGTDirecto.filas().filter((f) => f.partida.jugadas.length).length === n, total, { timeout: 30000 }).catch(() => {});
  const conJugadas = await p.evaluate((n) => window.PareoDGTDirecto.filas().filter((f) => f.partida.jugadas.length === n).length, JUGADAS);
  cierto("y siguen con sus partidas", conJugadas === total, conJugadas + " de " + total);
  cierto("sin errores en la página", errores.length === 0, errores.slice(0, 3).join(" | "));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
  try { await pruebaCarga(browser); }
  catch (e) { console.log(e); fallos += 1; }
  finally { await browser.close(); }
  console.log(fallos ? "\n✗ " + fallos + " comprobaciones fallaron" : "\n✓ Todo en orden");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
