/* Comprueba el test «¿Qué campeón mundial juega como tú?»
 * (js/estilo-campeones.js y estilo-campeon.html).
 *
 *   1. EL BANCO: 30 preguntas, 6 por eje; cada una con cuatro respuestas,
 *      dos hacia cada polo de su eje, una fuerte (±2) y una suave (±1); y la
 *      respuesta más fuerte hacia el + no siempre en el mismo lugar (se
 *      elegiría por posición y no por gusto).
 *   2. LA MEDICIÓN: todo hacia un polo deja cada eje claramente de ese lado
 *      (los pesos de otro eje pueden restar algo); la mitad y la mitad, cerca
 *      de 0; nunca se sale de -1..1.
 *   3. LOS CAMPEONES: perfiles de -1 a 1, ninguno repetido, campeonas y
 *      campeones; y CADA UNO SE PUEDE OBTENER contestando: si un campeón no
 *      sale con ninguna combinación de respuestas, el test nunca lo da. Se
 *      busca, para cada uno, las respuestas que más se le acercan.
 *   4. LOS EXTREMOS: lo más atrevido en todo da Atacante y un campeón
 *      atacante (Tal o similar); lo más seguro en todo, Posicional sólido.
 *   5. LA PÁGINA: se contesta con el ratón y escribiendo (A a D en el cuadro
 *      de comandos), «volver» funciona, y el resultado muestra el estilo, el
 *      campeón y los cinco temas con su texto escrito. No manda nada afuera.
 *      La portada enlaza el test.
 *   6. EN LA ACADEMIA (entreno/campeon.html, con un doble de Supabase en
 *      js/supabase-client.js): sin sesión, al login; con sesión, al terminar
 *      guarda UNA fila en estilo_campeon con su id, la versión y las 30
 *      respuestas (no el campeón: se calcula), y lo dice; si la base no la
 *      acepta, dice que quedó solo en pantalla. El panel la ofrece al lado de
 *      «Tu estilo de juego» (lo cuida verificar-panel.js) y el profe la ve en
 *      Informes (verificar-informes.js).
 *
 * Uso:  node herramientas/verificar-todo.js estilo-campeon
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");
const C = require("../js/estilo-campeones.js");

const BASE = process.env.BASE_URL || "http://localhost:8777";
const RAIZ = path.join(__dirname, "..");

let fallos = 0;
function ok(nombre, cond, detalle) {
  if (cond) { console.log("  ✓ " + nombre); return; }
  fallos += 1;
  console.log("  ✗ " + nombre + (detalle ? "\n      " + detalle : ""));
}

console.log("\n=== 1. El banco ===");
ok("30 preguntas", C.PREGUNTAS.length === 30, String(C.PREGUNTAS.length));
const porEje = {};
for (const p of C.PREGUNTAS) porEje[p.eje] = (porEje[p.eje] || 0) + 1;
ok("6 por cada uno de los 5 ejes", C.LISTA.length === 5 && C.LISTA.every((e) => porEje[e] === 6), JSON.stringify(porEje));
const malas = C.PREGUNTAS.filter((p) => {
  if (p.respuestas.length !== 4) return true;
  const pesos = p.respuestas.map((r) => r[1][p.eje]).sort((a, b) => a - b);
  return JSON.stringify(pesos) !== "[-2,-1,1,2]" || p.respuestas.some((r) => Object.keys(r[1])[0] !== p.eje);
});
ok("cada pregunta: cuatro respuestas, -2, -1, +1 y +2 en su eje", malas.length === 0, malas.map((p) => p.texto.slice(0, 50)).join(" | "));
const secundarios = C.PREGUNTAS.flatMap((p) => p.respuestas.flatMap((r) => Object.entries(r[1]).slice(1)));
ok("los pesos de otro eje son ±1 y de ejes que existen", secundarios.every(([e, v]) => C.LISTA.includes(e) && Math.abs(v) === 1), JSON.stringify(secundarios.filter(([e, v]) => !C.LISTA.includes(e) || Math.abs(v) !== 1)));
const lugar = [0, 0, 0, 0];
for (const p of C.PREGUNTAS) lugar[p.respuestas.findIndex((r) => r[1][p.eje] === 2)]++;
ok("la respuesta más fuerte hacia el + cambia de lugar (ninguno con más de 12 de 30)", Math.max(...lugar) <= 12, lugar.join(","));
const textos = C.PREGUNTAS.flatMap((p) => [p.texto, ...p.respuestas.map((r) => r[0])]);
ok("ningún texto repetido", new Set(textos).size === textos.length);
ok("ningún voseo ni «horquilla»", !textos.some((t) => /horquilla|\b(pod[ée]s|ten[ée]s|quer[ée]s|sab[ée]s|eleg[íi]s|jug[áa]s)\b/i.test(t)));

console.log("\n=== 2. La medición ===");
function extremo(signo) { return C.PREGUNTAS.map((p) => p.respuestas.findIndex((r) => r[1][p.eje] === 2 * signo)); }
const todoMas = C.medir(extremo(1)), todoMenos = C.medir(extremo(-1));
// Los pesos de otro eje pueden restar algo (quien juega seguro suele también
// cambiar piezas), pero cada eje queda claramente de su lado.
ok("todo hacia el + deja cada eje claramente en el + (≥ 0,7)", C.LISTA.every((e) => todoMas.ejes[e] >= 0.7), JSON.stringify(todoMas.ejes));
ok("todo hacia el − deja cada eje claramente en el − (≤ −0,7)", C.LISTA.every((e) => todoMenos.ejes[e] <= -0.7), JSON.stringify(todoMenos.ejes));
ok("al menos tres ejes llegan al extremo exacto", C.LISTA.filter((e) => todoMas.ejes[e] === 1).length >= 3 && C.LISTA.filter((e) => todoMenos.ejes[e] === -1).length >= 3);
const suave = C.medir(C.PREGUNTAS.map((p, i) => p.respuestas.findIndex((r) => r[1][p.eje] === (i % 2 ? 1 : -1))));
ok("la mitad suave a cada lado queda cerca de 0", C.LISTA.every((e) => Math.abs(suave.ejes[e]) < 0.35), JSON.stringify(suave.ejes));
let fuera = 0;
for (let t = 0; t < 3000; t++) {
  const m = C.medir(C.PREGUNTAS.map(() => Math.floor(Math.random() * 4)));
  if (C.LISTA.some((e) => !(m.ejes[e] >= -1 && m.ejes[e] <= 1))) fuera++;
}
ok("nunca se sale de -1..1", fuera === 0, String(fuera));

console.log("\n=== 3. Los campeones ===");
ok("perfiles de cinco números entre -1 y 1", C.CAMPEONES.every((c) => c.perfil.length === 5 && c.perfil.every((x) => x >= -1 && x <= 1)));
ok("ids y perfiles sin repetir", new Set(C.CAMPEONES.map((c) => c.id)).size === C.CAMPEONES.length && new Set(C.CAMPEONES.map((c) => c.perfil.join())).size === C.CAMPEONES.length);
ok("hay campeonas y campeones", C.CAMPEONES.filter((c) => c.genero === "f").length >= 5 && C.CAMPEONES.filter((c) => c.genero === "m").length >= 10);
ok("cada uno con años, país, estilo y dato", C.CAMPEONES.every((c) => c.anios && c.pais && c.estilo && c.dato && c.nombre));

/* Las respuestas que más acercan el resultado a un perfil: descenso por
 * coordenadas desde varios arranques fijos (sin azar, para que el
 * verificador dé siempre lo mismo). */
function masCercanas(objetivo) {
  const dist = (r) => { const v = C.medir(r).ejes; return C.LISTA.reduce((s, e, i) => s + (v[e] - objetivo[i]) ** 2, 0); };
  let mejor = null, mejorD = Infinity;
  for (let arranque = 0; arranque < 8; arranque++) {
    const r = C.PREGUNTAS.map((_, i) => (i * 7 + arranque * 3) % 4);
    for (let vuelta = 0; vuelta < 30; vuelta++) {
      let cambio = false;
      for (let i = 0; i < r.length; i++) {
        let b = r[i], bd = dist(r);
        for (let k = 0; k < 4; k++) { r[i] = k; const d = dist(r); if (d < bd - 1e-12) { bd = d; b = k; cambio = true; } }
        r[i] = b;
      }
      if (!cambio) break;
    }
    const d = dist(r);
    if (d < mejorD) { mejorD = d; mejor = r.slice(); }
  }
  return mejor;
}
const inalcanzables = [];
for (const c of C.CAMPEONES) {
  const r = C.resultado(masCercanas(c.perfil));
  if (r.campeon.id !== c.id) inalcanzables.push(c.id + " → sale " + r.campeon.id);
}
ok("cada campeona y cada campeón sale con alguna forma de contestar", inalcanzables.length === 0, inalcanzables.join(", "));

console.log("\n=== 4. Los extremos ===");
// Lo más atrevido: el + en todos los ejes salvo en cambios (mantener las piezas).
const rA = C.resultado(C.PREGUNTAS.map((p) => p.respuestas.findIndex((r) => r[1][p.eje] === (p.eje === "cambios" ? -2 : 2))));
ok("lo más atrevido en todo da «Atacante»", rA.estilo.nombre === "Atacante", rA.estilo.nombre + " " + JSON.stringify(rA.perfil.ejes));
ok("…y un campeón atacante (Tal, Kasparov, Alekhine o Gaprindashvili)", ["tal", "kasparov", "alekhine", "gaprindashvili"].includes(rA.campeon.id), rA.campeon.id);
const rS = C.resultado(C.PREGUNTAS.map((p) => p.respuestas.findIndex((r) => r[1][p.eje] === (p.eje === "cambios" ? 2 : -2))));
ok("lo más seguro en todo da «Posicional sólido»", rS.estilo.nombre === "Posicional sólido", rS.estilo.nombre);
ok("…y un campeón posicional (Petrosian, Karpov, Capablanca, Kramnik o Menchik)", ["petrosian", "karpov", "capablanca", "kramnik", "menchik"].includes(rS.campeon.id), rS.campeon.id);
ok("el resultado trae la campeona y el campeón más cercanos", rA.campeona.genero === "f" && rA.campeonHombre.genero === "m");
ok("afinidad entre 0 y 100, de mayor a menor", rA.orden.every((c, i, a) => c.afinidad >= 0 && c.afinidad <= 100 && (i === 0 || a[i - 1].distancia <= c.distancia)));

console.log("\n=== 5. La página ===");
const portada = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");
ok("la portada enlaza el test", portada.includes('href="estilo-campeon.html"'));
const html = fs.readFileSync(path.join(RAIZ, "estilo-campeon.html"), "utf8");
ok("la página no carga el cliente de la base", !/supabase/i.test(html));

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  const afuera = [];
  page.on("request", (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith("data:")) afuera.push(r.url()); });
  await page.goto(BASE + "/estilo-campeon.html");
  await page.click("#start-btn");

  // Las preguntas 1 a 15 con el ratón, eligiendo siempre lo más atrevido.
  const atrevida = (p) => p.respuestas.findIndex((r) => r[1][p.eje] === (p.eje === "cambios" ? -2 : 2));
  for (let i = 0; i < 15; i++) {
    await page.waitForFunction((n) => document.getElementById("q-counter").textContent === "Pregunta " + n + " de 30", i + 1);
    await page.click('#q-options [data-respuesta="' + atrevida(C.PREGUNTAS[i]) + '"]');
  }
  // Volver a la anterior: marca la que había elegido.
  await page.click("#back-btn");
  const marcada = await page.evaluate(() => {
    const b = document.querySelector('#q-options [aria-pressed="true"]');
    return { n: document.getElementById("q-counter").textContent, i: b ? b.dataset.respuesta : null };
  });
  ok("«volver» va a la anterior y marca lo que había elegido", marcada.n === "Pregunta 15 de 30" && marcada.i === String(atrevida(C.PREGUNTAS[14])), JSON.stringify(marcada));
  await page.click('#q-options [data-respuesta="' + atrevida(C.PREGUNTAS[14]) + '"]');

  // Las 16 a 30 escribiendo la letra en el cuadro de comandos (Modo Adaptado).
  await page.evaluate(() => document.documentElement.classList.add("adaptive-mode"));
  for (let i = 15; i < 30; i++) {
    await page.waitForFunction((n) => document.getElementById("q-counter").textContent === "Pregunta " + n + " de 30", i + 1);
    await page.fill("#q-comandos input", "ABCD"[atrevida(C.PREGUNTAS[i])]);
    await page.press("#q-comandos input", "Enter");
  }
  await page.waitForFunction(() => !document.getElementById("resultado-view").classList.contains("hidden"));
  const r = await page.evaluate(() => ({
    titulo: document.getElementById("r-titulo").textContent,
    campeon: document.querySelector("#r-campeon [data-campeon]").dataset.campeon,
    nombre: document.querySelector("#r-campeon").textContent,
    ejes: [...document.querySelectorAll("#r-ejes li")].map((li) => ({ eje: li.dataset.eje, texto: li.textContent, ve: li.checkVisibility() })),
    otros: document.querySelectorAll("#r-otros [data-campeon]").length,
    pregunta: document.getElementById("pregunta-view").checkVisibility(),
  }));
  ok("el resultado: «Tu estilo: Atacante»", r.titulo === "Tu estilo: Atacante", r.titulo);
  ok("el mismo campeón que la medición", r.campeon === rA.campeon.id && r.nombre.includes(rA.campeon.nombre), r.campeon);
  ok("los cinco temas, visibles y con el dato escrito", r.ejes.length === 5 && r.ejes.every((x) => x.ve && /Claramente|Tiendes|Equilibrado/.test(x.texto)), JSON.stringify(r.ejes.map((x) => x.texto.slice(0, 60))));
  ok("«También te pareces a» con al menos dos más", r.otros >= 2, String(r.otros));
  ok("la vista de las preguntas ya no se ve", !r.pregunta);
  ok("ningún error de la página", errores.length === 0, errores.join(" | "));
  ok("no manda nada a otro servidor", afuera.length === 0, afuera.join(" | "));

  console.log("\n=== 6. En la Academia ===");
  async function academia(o) {
    const c = await browser.newContext({ serviceWorkers: "block" });
    const doble = `(function () {
      var O = ${JSON.stringify(o)};
      window.__escrituras = [];
      function tabla(nombre) {
        var api = {
          select: function () { return api; }, eq: function () { return api; }, order: function () { return api; },
          range: function () { return api; }, in: function () { return api; }, update: function () { return api; },
          maybeSingle: function () { return Promise.resolve({ data: null, error: null }); },
          insert: function (fila) {
            window.__escrituras.push({ tabla: nombre, fila: fila });
            return Promise.resolve({ data: null, error: O.falla && nombre === "estilo_campeon" ? { message: "no" } : null });
          },
          then: function (ok, mal) { return Promise.resolve({ data: [], error: null }).then(ok, mal); },
        };
        return api;
      }
      window.sb = {
        auth: {
          getSession: function () { return Promise.resolve({ data: { session: O.yo ? { user: { id: O.yo }, access_token: "x" } : null } }); },
          getUser: function () { return Promise.resolve({ data: { user: O.yo ? { id: O.yo } : null } }); },
          onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
        },
        from: tabla,
        rpc: function () { return Promise.resolve({ data: null, error: null }); },
        channel: function () { var ch = { on: function () { return ch; }, subscribe: function () { return ch; } }; return ch; },
        removeChannel: function () {},
      };
    })();`;
    await c.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: doble }));
    const pg = await c.newPage();
    const errs = [];
    pg.on("pageerror", (e) => errs.push(String(e)));
    await pg.goto(BASE + "/entreno/campeon.html");
    return { c, pg, errs };
  }
  {
    const { c, pg } = await academia({ yo: null });
    await pg.waitForURL(/login\.html/, { timeout: 10000 }).catch(() => {});
    ok("sin sesión, al login (y vuelve al test)", /login\.html\?next=entreno%2Fcampeon\.html/.test(pg.url()), pg.url());
    await c.close();
  }
  for (const falla of [false, true]) {
    const { c, pg, errs } = await academia({ yo: "alumna-1", falla });
    await pg.waitForFunction(() => !document.getElementById("app").classList.contains("hidden"), null, { timeout: 10000 });
    await pg.click("#start-btn");
    for (let i = 0; i < 30; i++) {
      await pg.waitForFunction((n) => document.getElementById("q-counter").textContent === "Pregunta " + n + " de 30", i + 1);
      await pg.click('#q-options [data-respuesta="' + atrevida(C.PREGUNTAS[i]) + '"]');
    }
    await pg.waitForFunction(() => /guardado|No se pudo/.test(document.getElementById("r-guardado").textContent), null, { timeout: 10000 });
    const r = await pg.evaluate(() => ({ esc: window.__escrituras.filter((e) => e.tabla === "estilo_campeon"), aviso: document.getElementById("r-guardado").textContent,
      titulo: document.getElementById("r-titulo").textContent }));
    if (!falla) {
      ok("guarda UNA fila: su id, la versión y las 30 respuestas (no el campeón)",
        r.esc.length === 1 && JSON.stringify(Object.keys(r.esc[0].fila).sort()) === JSON.stringify(["alumno_id", "respuestas", "version"])
        && r.esc[0].fila.alumno_id === "alumna-1" && r.esc[0].fila.version === C.VERSION
        && JSON.stringify(r.esc[0].fila.respuestas) === JSON.stringify(C.PREGUNTAS.map(atrevida)), JSON.stringify(r.esc));
      ok("y lo dice: «tu profe también lo ve»", /tu profe también lo ve/.test(r.aviso), r.aviso);
      ok("el resultado es el mismo que en la página pública", r.titulo === "Tu estilo: Atacante", r.titulo);
      ok("ningún error en la página de la Academia", errs.length === 0, errs.join(" | "));
    } else {
      ok("si la base no la acepta, dice que quedó solo en pantalla", /quedó solo en esta pantalla/.test(r.aviso), r.aviso);
    }
    await c.close();
  }

  await browser.close();
  console.log(fallos ? `\n✗ ${fallos} fallo(s)` : "\n✓ Todo bien");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
