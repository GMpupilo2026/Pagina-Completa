/* La práctica de la Sesión 6 de Formación Ajedrez en Pareo Integral: un
 * evento de los JDE de principio a fin con el torneo de práctica
 * (pareo.html#practica=regional-alajuela-c-abierto).
 *
 * Lo que se prueba, porque se rompe sin dar ningún error:
 *   - el torneo de práctica está al día con su generador
 *     (herramientas/formacion-practica-pareo.js) y trae los 30 inscritos de
 *     la Categoría C Abierto de la Regional, con la marca `practica`;
 *   - lo que el curso dice de la práctica (quién juega la mesa 1, cuántas
 *     mesas, contra quién juega el que llega tarde, quién queda libre) es lo
 *     que sale de emparejar ese torneo con el MISMO motor de la página. Si el
 *     motor o los datos cambian, el curso y las láminas quedarían diciendo
 *     otra cosa con la misma cara de siempre;
 *   - Pareo nunca publica un torneo de práctica: ni solo al emparejar la
 *     ronda 1, ni a mano, ni lo pone al día; Archivos lo dice;
 *   - el enlace abre el torneo con su aviso, y al volver a abrirlo sigue
 *     donde iba; «Empezar la práctica de cero» lo deja sin rondas;
 *   - sin la licencia de Pareo (pero con el curso), la página queda con los
 *     torneos de práctica y nada más: sin crear otro ni abrir un archivo; el
 *     asesor sí sube el Excel de su regional, y cada torneo que sale de ahí
 *     es de práctica y no se publica al emparejar;
 *   - un archivo con la marca `practica` no se abre como archivo suelto.
 *
 * Ver «El modo práctica de Pareo Integral» en docs/decisiones/juegos-y-torneos.md.
 *
 * Uso:  python3 -m http.server 8777      (desde la raíz del sitio)
 *       node herramientas/verificar-formacion-practica-pareo.js
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const P = require("./lib/pareo-pruebas");
const G = require("./formacion-practica-pareo.js");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || process.env.BASE || "http://localhost:8777";
const HASH = "#practica=" + G.ID;

let fallos = 0;
const mal = (m, detalle) => { console.log("  ✗ " + m + (detalle ? "\n      " + String(detalle).slice(0, 400) : "")); fallos += 1; };
const bien = (m) => console.log("  ✓ " + m);
const ok = (c, m, detalle) => (c ? bien(m) : mal(m, detalle));
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8");

async function sinNavegador() {
  console.log("\n=== El torneo de práctica y lo que dice el curso ===");
  const a = await G.armar();
  const guardado = fs.existsSync(G.SALIDA) ? fs.readFileSync(G.SALIDA, "utf8") : "";
  ok(guardado === G.texto(a.entrega), "el torneo de práctica está al día con su generador", "node herramientas/formacion-practica-pareo.js");
  const t = JSON.parse(guardado || "{}");
  ok(t.formato === 1 && (t.jugadores || []).length === 30 && t.practica && t.practica.id === G.ID && !(t.rondas || []).length,
    "trae los 30 inscritos de la C Abierto, sin rondas y con la marca de práctica");
  ok(new Set((t.jugadores || []).map((j) => j.nombre)).size === 30, "sin nombres repetidos");

  const r1 = a.ronda1, r2 = a.ronda2;
  const kevin = r2.find((m) => m.blancas === a.llegaALa2 || m.negras === a.llegaALa2);
  const bye = r2.find((m) => !m.negras);
  const rival = kevin && (kevin.blancas === a.llegaALa2 ? kevin.negras : kevin.blancas);

  const curso = JSON.parse(leer("herramientas/cursos/formacion-ajedrez.json"));
  const s6 = curso.bloques.flatMap((b) => b.lecciones)[5];
  const ej = s6.ejercicios.map((e) => e.respuesta);
  const tiene = (txt, ...partes) => partes.every((p) => txt.includes(p));
  ok(tiene(ej[1], r1.length + " mesas", "Mesa 1: " + r1[0].blancas, "contra " + r1[0].negras),
    "ejercicio 2: " + r1.length + " mesas y la mesa 1 (" + r1[0].blancas + " – " + r1[0].negras + ")", ej[1]);
  ok(tiene(ej[4], "Mesa 1: " + r2[0].blancas, "contra " + r2[0].negras, "mesa " + kevin.mesa, rival, bye.blancas + " queda libre"),
    "ejercicio 5: la mesa 1 de la ronda 2, la mesa y el rival de " + a.llegaALa2 + " y quién queda libre", ej[4]);
  const partidas2 = r2.filter((m) => m.negras).length;
  ok(tiene(ej[5], Math.ceil(partidas2 / 2) + " mesas dobles", partidas2 + " partidas", "mesa " + r2.length + " es el bye"),
    "ejercicio 6: " + partidas2 + " partidas en " + Math.ceil(partidas2 / 2) + " mesas dobles", ej[5]);
  const caso6 = s6.casos[5].decision;
  ok(tiene(caso6, r1.length + " partidas", r1[0].blancas, r1[0].negras), "la decisión 6 nombra la misma mesa 1", caso6);
  ok(a.noLlegan.every((n) => s6.ejercicios[1].enunciado.includes(n)), "el ejercicio 2 nombra a los dos que no llegaron");

  // La hoja de resultados de la lámina: los mismos que se juegan, salvo la
  // mesa corregida, que la hoja trae como la anotó el árbitro de sala (1-0).
  const laminas = require("./datos/formacion-laminas-clase-06.js");
  // Un cuadro de dos mitades: [mesa, resultado, mesa, resultado] por fila.
  const hoja = laminas.find((d) => d.tipo === "cruzado" && /hoja de resultados/i.test(d.k || ""));
  const pares = hoja ? hoja.cuadro.filas.map((f) => [f[0], f[1]]).concat(hoja.cuadro.filas.map((f) => [f[2], f[3]])) : [];
  const filas = pares.map(([m, r]) => "Mesa " + m + ": " + r);
  const deFila = (f) => (/: (1-0|0-1|½-½)/.exec(f) || [])[1];
  const esperado = a.resultados1.map((r, i) => (i + 1 === a.mesaCorregida ? "1-0" : r === "=" ? "½-½" : r));
  ok(filas.length === a.resultados1.length && filas.every((f, i) => f.startsWith("Mesa " + (i + 1) + ":") && deFila(f) === esperado[i]),
    "la hoja de resultados de la lámina trae cada mesa con su resultado (la " + a.mesaCorregida + " como la anotó el árbitro de sala)", filas.join(" | "));
  ok(a.resultados1[a.mesaCorregida - 1] === "=", "y la corrección de la mesa " + a.mesaCorregida + " deja tablas, como dice la decisión 9");
  ok(/ilegal de negras/.test(filas[a.mesaPrimeraIlegal - 1] || "") && a.resultados1[a.mesaPrimeraIlegal - 1] === "1-0",
    "mesa " + a.mesaPrimeraIlegal + ": una ilegal de las negras y gana blancas (la primera no decide)");
  ok(/2 ilegales de blancas/.test(filas[a.mesaSegundaIlegal - 1] || "") && a.resultados1[a.mesaSegundaIlegal - 1] === "0-1",
    "mesa " + a.mesaSegundaIlegal + ": dos ilegales de las blancas y pierden");
  const resp = laminas.filter((d) => /Compara con lo que hiciste en Pareo/.test(d.k || "")).map((d) => JSON.stringify(d)).join(" ");
  const corto = (n) => n.split(" ").slice(0, 2).join(" ");
  ok([r1[0].blancas, r1[0].negras, r2[0].blancas, r2[0].negras, rival, bye.blancas].every((n) => resp.includes(corto(n))) && resp.includes("mesa " + kevin.mesa),
    "las láminas de respuestas nombran a los mismos");

  console.log("\n=== Pareo nunca publica un torneo de práctica ===");
  const pub = leer("js/pareo/pagina-publicar.js");
  const cuerpo = (nombre) => (new RegExp("(?:async )?function " + nombre + "\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}").exec(pub) || [""])[0];
  ok(/esPractica\(tor\)/.test(cuerpo("publicarSolo")), "publicarSolo no publica una práctica");
  ok(/esPractica\(tor\)/.test(cuerpo("actualizarPublicado")), "actualizarPublicado no la pone al día");
  ok(/filter\(\(x\) => !esPractica\(x\)\)/.test(cuerpo("publicarTorneos")), "publicarTorneos la deja fuera");
  ok(/if \(esPractica\(v\)\)/.test(cuerpo("pintarPublicar")), "Archivos no ofrece publicarla");
  const arr = leer("js/pareo/pagina-arranque.js");
  ok(/if \(datos\.practica\) throw new Error\(tx\("practicaArchivo"\)\)/.test(arr), "un archivo con la marca de práctica no se abre suelto");
  ok(/cursos\/recursos\/formacion-ajedrez\/practica-pareo\//.test(arr), "la práctica se pide a cursos/recursos/ (la cuida el worker: solo con el curso)");
  ok(/if \(actual\.practica\) datos\.practica = /.test(leer("js/pareo/pagina-grupos.js")), "los torneos que salen de un Excel subido a una práctica son de práctica");
}

async function conNavegador() {
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    console.log("\n=== Con la licencia: el enlace abre la práctica ===");
    const publicados = [];
    const { ctx, page, errores } = await P.abrirPagina(browser, BASE, HASH, async (p) => {
      await p.route("**/functions/v1/pareo-publicar", (r) => { publicados.push(r.request().postData() || ""); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "x", clave: "y" }) }); });
    });
    await page.waitForFunction(() => window.PareoPagina && PareoPagina.t() && PareoPagina.t().practica);
    const est = await page.evaluate(() => ({
      jugadores: PareoPagina.t().jugadores.length,
      aviso: document.getElementById("pi-practica").checkVisibility(),
      titulo: (document.getElementById("pi-practica-titulo") || {}).textContent || "",
      publico: document.getElementById("pi-publico-aviso").checkVisibility(),
      barra: document.querySelector(".pi-barra-herramientas").checkVisibility(),
    }));
    ok(est.jugadores === 30 && est.aviso && /práctica/i.test(est.titulo), "abre el torneo con sus 30 inscritos y el aviso de práctica", JSON.stringify(est));
    ok(!est.publico, "sin el aviso de que el torneo se publica");
    ok(est.barra, "con la licencia, la barra de los torneos guardados sigue a la vista");

    // Pasar lista (faltan dos) y emparejar la ronda 1, como la práctica.
    const a = await G.armar();
    await page.evaluate((faltan) => {
      const v = PareoPagina.t();
      v.rondasTotales = 7; v.pasarLista = true; v.asistencia = {};
      for (const j of v.jugadores) if (!faltan.includes(j.nombre)) v.asistencia[j.id] = true;
      PareoPagina.guardar(); PareoPagina.irA("rondas");
    }, a.noLlegan);
    await page.click("#pi-emparejar");
    await page.waitForFunction(() => PareoPagina.t().rondas.length === 1);
    const r1 = await page.evaluate(() => PareoPagina.t().rondas[0].mesas.map((m) => [PareoPagina.nombreDe(m.b), m.n ? PareoPagina.nombreDe(m.n) : null]));
    ok(JSON.stringify(r1) === JSON.stringify(a.ronda1.map((m) => [m.blancas, m.negras])), "la ronda 1 de la página es la que dice el curso", JSON.stringify(r1[0]));
    ok(!(await P.vis(page, "#pi-publico-ronda1")), "y la ronda no avisa que se va a publicar");
    await page.waitForTimeout(6500);
    ok(!publicados.length, "emparejar la ronda 1 no publica nada", publicados.length + " pedidos");
    const pub = await page.evaluate(() => { PareoPagina.irA("archivos"); const x = document.getElementById("pi-publicar-practica"); return { t: x && x.textContent, vis: !!x && x.checkVisibility(), boton: !!document.getElementById("pi-publicar-permiso") || !!document.getElementById("pi-publicar-reintentar") }; });
    ok(pub.vis && /no se publica nunca/.test(pub.t) && !pub.boton, "Archivos dice que no se publica y no ofrece publicarla", JSON.stringify(pub));
    const sinMarca = await page.evaluate(() => { const v = PareoPagina.t(); return !v.publicado; });
    ok(sinMarca, "el torneo sigue sin publicar");

    // Al volver a abrir el enlace sigue donde iba.
    await page.goto(BASE + "/pareo.html" + HASH, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.PareoPagina && PareoPagina.t() && PareoPagina.t().practica);
    ok(await page.evaluate(() => PareoPagina.t().rondas.length === 1), "al volver a abrir el enlace sigue donde iba (la ronda 1 emparejada)");
    // Empezar de cero.
    await page.click("#pi-practica-cero");
    await page.click('dialog[data-avisos][open] [data-avisos-aceptar]');
    await page.waitForFunction(() => PareoPagina.t().practica && !PareoPagina.t().rondas.length);
    const lista = await page.evaluate(() => PareoPagina.estado.lista.length);
    ok(lista === 1, "«Empezar la práctica de cero» la deja sin rondas y no deja copias viejas en la lista", lista + " torneos");
    ok(!errores.length, "sin errores en la página", errores.join(" | "));
    await ctx.close();

    console.log("\n=== Sin la licencia (pero con el curso): solo torneos de práctica ===");
    const publicadosSolo = [];
    const s = await P.abrirPagina(browser, BASE, HASH, async (p) => {
      await p.addInitScript(() => {
        window.CandadoHerramienta = { herramienta: "pareo", estado: "cerrada", listo: Promise.resolve(false), liberar() { this.estado = "libre"; window.__liberado = true; } };
      });
      await p.route("**/functions/v1/pareo-publicar", (r) => { publicadosSolo.push(r.request().postData() || ""); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "x", clave: "y" }) }); });
    });
    await s.page.waitForFunction(() => window.PareoPagina && PareoPagina.t() && PareoPagina.t().practica);
    const solo = await s.page.evaluate(() => ({
      liberado: !!window.__liberado,
      clase: document.body.classList.contains("pi-solo-practica"),
      lista: document.getElementById("pi-lista").checkVisibility(),
      nuevo: document.getElementById("pi-nuevo").checkVisibility(),
      texto: document.getElementById("pi-practica").textContent,
      excel: !!document.getElementById("pi-practica-excel"),
    }));
    ok(solo.liberado && solo.clase, "el curso abre la herramienta sin la licencia", JSON.stringify(solo));
    ok(solo.lista && !solo.nuevo, "queda la lista de torneos, pero sin «Nuevo torneo»", JSON.stringify(solo));
    ok(/licencia/.test(solo.texto), "y el aviso dice que para torneos de verdad hace falta la licencia");
    const intento = await s.page.evaluate(() => {
      const antes = PareoPagina.estado.id;
      PareoPagina.crear();
      const viejo = { formato: 1, nombre: "Otro", jugadores: [], rondas: [] };
      localStorage.setItem("pareo_torneo_v1_otro", JSON.stringify(viejo));
      const abrio = PareoPagina.abrir("otro");
      return { mismo: PareoPagina.estado.id === antes, abrio };
    });
    ok(intento.mismo && !intento.abrio, "no se puede crear ni abrir un torneo que no sea de práctica", JSON.stringify(intento));

    // El Excel de la regional de un asesor (nombres inventados, dos categorías y dos ramas).
    ok(solo.excel, "el aviso ofrece subir el Excel de la regional");
    const nombres = ["Ana Mora", "Luis Rojas", "Carla Díaz", "Pedro Solís", "Marta León", "Juan Vargas", "Sofía Castro", "Diego Arias"];
    const csv = "Nombre,Centro educativo,Categoría,Modalidad,Sexo\n" + nombres.map((n, i) => [n, "LICEO " + (i % 3), i < 4 ? "B" : "C", "Individual", i % 2 ? "M" : "F"].join(",")).join("\n") + "\n";
    await s.page.setInputFiles("#pi-practica-excel", { name: "inscripcion.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
    await s.page.waitForSelector("#pi-sugerencia button", { state: "visible" });
    await s.page.locator("#pi-sugerencia button", { hasText: /^Crear/ }).click();
    // La etapa de los JDE: la Regional y su Dirección Regional.
    await s.page.click('dialog[data-avisos][open] [data-avisos-aceptar]');
    await s.page.selectOption('dialog[data-avisos][open] select', "Alajuela");
    await s.page.click('dialog[data-avisos][open] [data-avisos-aceptar]');
    await s.page.waitForFunction(() => PareoPagina.estado.lista.length >= 5);
    const creados = await s.page.evaluate(() => PareoPagina.estado.lista.map((x) => JSON.parse(localStorage.getItem("pareo_torneo_v1_" + x.id))).filter((y) => y.jugadores.length && y.jugadores.length < 30)
      .map((y) => ({ n: y.jugadores.length, practica: y.practica && y.practica.id })));
    ok(creados.length === 4 && creados.every((x) => x.practica === "propia"), "se arma un torneo de práctica por categoría y rama, cada uno con la marca de práctica", JSON.stringify(creados));
    const enLista = await s.page.$$eval("#pi-lista option", (os) => os.length);
    ok(enLista === 5, "la lista muestra los cinco torneos de práctica (para pasar de uno a otro)", enLista + " opciones");
    await s.page.evaluate(() => PareoPagina.irA("rondas"));
    await s.page.click("#pi-emparejar");
    await s.page.waitForFunction(() => PareoPagina.t().rondas.length === 1);
    await s.page.waitForTimeout(6500);
    ok(!publicadosSolo.length && !(await s.page.evaluate(() => !!PareoPagina.t().publicado)), "emparejar uno de esos torneos no publica nada", publicadosSolo.length + " pedidos");
    ok(!s.errores.length, "sin errores en la página", s.errores.join(" | "));
    await s.ctx.close();

    console.log("\n=== Sin el curso: no se abre ===");
    const n = await P.abrirPagina(browser, BASE, HASH, async (p) => {
      await p.addInitScript(() => { window.CandadoHerramienta = { herramienta: "pareo", estado: "cerrada", listo: Promise.resolve(false), liberar() { window.__liberado = true; } }; });
      await p.route("**/practica-pareo/**", (r) => r.fulfill({ status: 403, body: "" }));
    });
    await n.page.waitForTimeout(1500);
    ok(!(await n.page.evaluate(() => !!window.__liberado || !!(PareoPagina.t() && PareoPagina.t().practica))), "si el worker no entrega el archivo, la herramienta sigue tapada");
    await n.ctx.close();
  } finally {
    await browser.close();
  }
}

(async () => {
  await sinNavegador();
  await conNavegador();
  console.log(fallos ? "\n✗ " + fallos + " fallas" : "\n✓ Todo bien");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
