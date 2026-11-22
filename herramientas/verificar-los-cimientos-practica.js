/* Verifica la práctica de «Los cimientos del ajedrez» en el curso de la
 * Academia: los ejercicios para resolver, las preguntas de cada tema y el
 * repaso de cada nivel (los pone herramientas/los-cimientos-practica.js).
 *
 * Nada de esto da error si se rompe: un hueco `.cp-ejercicio` cuyo id no está
 * en los datos se pinta como «no se encontró» al fondo de una lección cerrada,
 * una página que no carga js/curso-partidas.js deja el texto «Activa
 * JavaScript…» y nadie lo lee, y un repaso metido en un <details> se cuenta
 * como lección 73 y corre todo el número de las tareas. Así que se mira:
 *
 *   - sin abrir el navegador: cada lección trae 4 ejercicios que son
 *     EXACTAMENTE los 4 del libro (material/…/banco.js), con la misma primera
 *     jugada; cada nivel trae sus 12 de repaso; cada lección tiene al menos 4
 *     preguntas con 4 opciones distintas, la correcta repartida (ninguna letra
 *     con más de la mitad en todo el curso) y sin voseo ni «horquilla»;
 *   - en la página: siguen siendo 72 lecciones, cada una con 4 tableros de
 *     ejercicio y sus preguntas ya armados (no el texto de reserva), los tres
 *     repasos con 12 tableros, ningún «no se encontró»;
 *   - jugar la solución del primer ejercicio lo da por resuelto y jugar otra
 *     cosa no; contestar bien las preguntas da 4 de 4 y queda guardado.
 *
 *   python3 -m http.server 8777    (desde la raíz del sitio)
 *   node herramientas/verificar-los-cimientos-practica.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { Chess } = require("chess.js");
const { chromium } = require("./lib/playwright-con-sesion");
const { banco } = require("./los-cimientos-practica.js");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";
const SLUG = "los-cimientos-del-ajedrez";

let fallos = 0;
const mal = (t) => { console.log("  ✗ " + t); fallos += 1; };
const bien = (t) => console.log("  ✓ " + t);
const revisar = (cond, t) => (cond ? bien(t) : mal(t));

/* ============ 1. Los datos ============ */
function datos() {
  console.log("\n=== Los datos del curso ===");
  const curso = JSON.parse(fs.readFileSync(path.join(__dirname, "cursos", SLUG + ".json"), "utf8"));
  const data = JSON.parse(fs.readFileSync(path.join(RAIZ, "cursos", "protegido", "data", SLUG + ".json"), "utf8"));
  const items = banco();
  const lecciones = curso.bloques.flatMap((b) => b.lecciones);
  revisar(lecciones.length === 72, "72 lecciones (" + lecciones.length + ")");

  let ejMal = [], qMal = [];
  const letras = [0, 0, 0, 0];
  const RARO = /\b(podés|tenés|sabés|querés|hacé|mirá|jugá|vos)\b|horquilla/i;
  lecciones.forEach((l, i) => {
    const n = i + 1;
    const delLibro = items.filter((x) => x.uso === "ejercicio" && x.leccion === n).map((x) => x.id).sort();
    const delCurso = (l.ejercicios || []).map((e) => e.id).sort();
    if (JSON.stringify(delLibro) !== JSON.stringify(delCurso) || delCurso.length !== 4) ejMal.push(n);
    (l.ejercicios || []).forEach((e) => {
      const x = (data.ejercicios || {})[e.id];
      const it = items.find((y) => y.id === e.id);
      if (!x || !it) { ejMal.push(n + ":" + e.id + " sin datos"); return; }
      // Sin número y color, la lista de jugadas del visor dice «undefined...Tf8+».
      if (x.solucion.some((m) => !m.n || !m.color)) ejMal.push(n + ":" + e.id + " jugadas sin número");
      const g = new Chess(x.fen);
      const mv = g.move({ from: x.solucion[0].uci.slice(0, 2), to: x.solucion[0].uci.slice(2, 4), promotion: x.solucion[0].uci[4] });
      if (!mv || x.fen !== it.fen || mv.from !== it.solucion.from || mv.to !== it.solucion.to) ejMal.push(n + ":" + e.id + " no es la del libro");
    });
    const q = l.quiz && (data.quizzes || {})[l.quiz.id];
    if (!q || q.preguntas.length < 4) { qMal.push(n + " sin preguntas"); return; }
    q.preguntas.forEach((p, k) => {
      if (p.opciones.length !== 4 || new Set(p.opciones).size !== 4) qMal.push(n + "#" + (k + 1) + " opciones");
      if (!(p.correcta >= 0 && p.correcta < 4)) qMal.push(n + "#" + (k + 1) + " correcta");
      else letras[p.correcta] += 1;
      if (RARO.test([p.pregunta, p.explicacion].concat(p.opciones).join(" "))) qMal.push(n + "#" + (k + 1) + " voseo u «horquilla»");
    });
  });
  revisar(!ejMal.length, "cada lección trae los 4 ejercicios del libro" + (ejMal.length ? ": " + ejMal.slice(0, 6).join(", ") : ""));
  revisar(!qMal.length, "cada lección trae sus preguntas bien armadas" + (qMal.length ? ": " + qMal.slice(0, 6).join(", ") : ""));
  const total = letras.reduce((a, b) => a + b, 0);
  revisar(Math.max(...letras) <= total / 2, "la correcta repartida entre A, B, C y D (" + letras.join(" / ") + ")");

  curso.bloques.forEach((b, i) => {
    const libro = items.filter((x) => x.uso === "repaso" && x.nivel === i + 1).map((x) => x.id).sort();
    const suyo = ((b.repaso && b.repaso.ejercicios) || []).map((e) => e.id).sort();
    revisar(suyo.length === 12 && JSON.stringify(libro) === JSON.stringify(suyo), "repaso del nivel " + (i + 1) + ": los 12 del libro");
  });
}

/* ============ 2. Los cuestionarios y los planes ============ */
function cuestionariosYPlanes() {
  console.log("\n=== Los cuestionarios listos y los planes ===");
  const C = require("./los-cimientos-cuestionarios.js");
  const cs = C.cuestionarios();
  const p = C.problemas(cs);
  revisar(cs.length === 75, "75 cuestionarios: uno por tema y un repaso por nivel (" + cs.length + ")");
  revisar(!p.length, "ninguno pasa los topes del editor ni repite título" + (p.length ? ": " + p.slice(0, 3).join(" | ") : ""));
  // cuestionarios.html y la clase en vivo los agrupan por material: sin esta
  // línea quedan sembrados pero no salen en ningún grupo.
  const editor = fs.readFileSync(path.join(RAIZ, "js", "cuestionario-editor.js"), "utf8");
  revisar(editor.includes('material: "' + C.MATERIAL + '"'), "el grupo del libro está en CQ_MATERIALES");

  const { planes, descartadas } = require("./los-cimientos-planes.js").armar();
  revisar(planes.length === 78, "78 planes: 72 de clase, 3 de repaso y 3 de entrenamiento (" + planes.length + ")");
  revisar(!descartadas.length, "toda posición de los planes la acepta la clase en vivo" + (descartadas.length ? ": " + descartadas[0] : ""));
  const deClase = planes.filter((x) => /^Cimientos N\d · \d\d\. /.test(x.titulo));
  const malos = deClase.filter((x, i) => {
    const lec = x.items.find((it) => it.tipo === "leccion");
    return !lec || lec.curso !== SLUG || lec.leccion !== i || x.items.filter((it) => /^Ejercicio /.test(it.titulo)).length !== 4;
  });
  revisar(deClase.length === 72 && !malos.length, "cada plan de clase abre SU lección (numerada desde 0) y trae sus 4 ejercicios" +
    (malos.length ? ": " + malos[0].titulo : ""));
}

/* ============ 3. La página ============ */
const STUB = `
window.SUPABASE_URL = "https://ejemplo.supabase.co";
window.SUPABASE_ANON_KEY = "clave-de-mentira";
window.sb = {
  auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: "u-1" }, access_token: "t" } } }) },
  from: () => { const b = { select: () => b, eq: () => b, order: () => b, limit: () => b, range: () => b,
    maybeSingle: () => b, insert: () => b, upsert: () => b, in: () => b,
    then: (r) => Promise.resolve({ data: [], error: null }).then(r) }; return b; },
  rpc: () => Promise.resolve({ data: null, error: null }),
  channel: () => ({ on() { return this; }, subscribe() { return this; } }),
};`;

async function pagina() {
  console.log("\n=== La página del curso en la Academia ===");
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 900 } });
  await ctx.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await ctx.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await ctx.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: STUB }));
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.goto(BASE + "/cursos/academia/" + SLUG + ".html", { waitUntil: "networkidle" });
  await page.waitForSelector("#course-content-body details", { timeout: 25000 });
  // Los repasos (fuera de las lecciones) se arman solos; espera a que estén,
  // porque su cuadro de comandos trae un <details> que la Academia no tiene
  // que contar como lección.
  await page.waitForFunction(() => document.querySelectorAll(".cp-repaso .cp-ejercicio.cp-viewer").length >= 36, null, { timeout: 30000 })
    .catch(() => {});
  // Las lecciones cerradas esperan a abrirse para armar sus tableros: se abren
  // todas a la vez y se arman de una (antes de que la Academia cierre las
  // bloqueadas, que es lo que haría con un alumno).
  const ids = await page.evaluate(() => {
    const body = document.getElementById("course-content-body");
    const ids = Array.from(body.querySelectorAll("details[id^='lec-']")).map((d) => d.id);
    body.querySelectorAll("details[id^='lec-']").forEach((d) => { d.open = true; });
    window.__armado = window.CursoPartidas.init(body);
    return ids;
  });
  await page.evaluate(() => window.__armado);
  revisar(ids.length === 72 && ids[71] === "lec-72", "la Academia numera 72 lecciones, de lec-1 a lec-72 (" + ids.length + ", la última " + ids[ids.length - 1] + ")");

  const r = await page.evaluate(() => {
    const body = document.getElementById("course-content-body");
    const lecciones = Array.from(body.querySelectorAll("details[id^='lec-']"));
    return {
      lecciones: lecciones.length,
      conCuatro: lecciones.filter((d) => d.querySelectorAll(".cp-ejercicio.cp-viewer").length === 4).length,
      conPreguntas: lecciones.filter((d) => d.querySelectorAll(".cp-quiz-box fieldset").length >= 4).length,
      repasos: Array.from(body.querySelectorAll(".cp-repaso")).map((s) => s.querySelectorAll(".cp-ejercicio.cp-viewer").length),
      repasoEnLeccion: body.querySelectorAll("details .cp-repaso").length,
      reserva: (body.textContent.match(/Activa JavaScript para (resolver|contestar)/g) || []).length,
      noEncontro: (body.textContent.match(/no se encontr/gi) || []).length,
    };
  });
  revisar(r.conCuatro === 72, "las 72 con sus 4 tableros de ejercicio armados (" + r.conCuatro + ")");
  revisar(r.conPreguntas === 72, "las 72 con sus preguntas armadas (" + r.conPreguntas + ")");
  revisar(JSON.stringify(r.repasos) === "[12,12,12]", "tres repasos de 12 tableros (" + r.repasos.join(", ") + ")");
  revisar(r.repasoEnLeccion === 0, "ningún repaso dentro de una lección");
  revisar(r.reserva === 0 && r.noEncontro === 0, "sin textos de reserva ni «no se encontró» (" + r.reserva + ", " + r.noEncontro + ")");

  // Resolver: la primera lección está abierta. Una jugada equivocada no resuelve; la de la solución sí.
  const data = JSON.parse(fs.readFileSync(path.join(RAIZ, "cursos", "protegido", "data", SLUG + ".json"), "utf8"));
  const primera = await page.evaluate(() => {
    const d = document.querySelector("#course-content-body details");
    d.open = true;
    return d.querySelector(".cp-ejercicio").dataset.id;
  });
  const x = data.ejercicios[primera];
  const g = new Chess(x.fen);
  const otra = g.moves({ verbose: true }).find((m) => m.from + m.to !== x.solucion[0].uci.slice(0, 4));
  // Se escribe como lo escribe el alumno: en notación española.
  const ES = { K: "R", Q: "D", R: "T", B: "A", N: "C" };
  const escribir = async (sanIngles) => {
    const san = sanIngles.replace(/^([KQRBN])/, (m, p) => ES[p]).replace(/=([QRBN])/, (m, p) => "=" + ES[p]);
    const caja = page.locator('#course-content-body details .cp-ejercicio[data-id="' + primera + '"] .cp-cmd input').first();
    await caja.fill(san);
    await caja.press("Enter");
    await page.waitForTimeout(400);
  };
  const resuelto = () => page.evaluate((id) => { const el = document.querySelector('.cp-ejercicio[data-id="' + id + '"]');
    return !el.querySelector(".cp-controls").hidden; }, primera);
  await escribir(otra.san);
  revisar(!(await resuelto()), "una jugada equivocada (" + otra.san + ") no resuelve el ejercicio");
  await escribir(x.solucion[0].san);
  revisar(await resuelto(), "la solución (" + x.solucion[0].san + ") lo resuelve y muestra la línea");

  // Las preguntas: marcar las correctas y comprobar.
  const quizId = await page.evaluate(() => document.querySelector("#course-content-body details .cp-quiz").dataset.id);
  const q = data.quizzes[quizId];
  for (let i = 0; i < q.preguntas.length; i++) {
    await page.locator('input[name="' + quizId + "-" + i + '"][value="' + q.preguntas[i].correcta + '"]').check();
  }
  await page.locator('.cp-quiz[data-id="' + quizId + '"] button[type="submit"]').click();
  const nota = await page.locator('.cp-quiz[data-id="' + quizId + '"] .cp-qscore').textContent();
  revisar(nota.includes(q.preguntas.length + " de " + q.preguntas.length), "contestar bien da " + q.preguntas.length + " de " + q.preguntas.length + " («" + nota.trim() + "»)");
  const guardado = await page.evaluate((id) => { try { return (JSON.parse(localStorage.getItem("cp:los-cimientos-del-ajedrez")) || {})[id]; } catch (e) { return null; } }, quizId);
  revisar(guardado && guardado.tipo === "quiz", "el resultado queda guardado para el avance de la lección");

  if (process.env.CAPTURA) {
    await page.locator('#course-content-body details .cp-ejercicio').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: process.env.CAPTURA, fullPage: false });
  }
  revisar(!errores.length, "sin errores de JavaScript" + (errores.length ? ": " + errores.slice(0, 3).join(" | ") : ""));
  await browser.close();
}

(async () => {
  datos();
  cuestionariosYPlanes();
  await pagina();
  console.log(fallos ? "\n✗ " + fallos + " fallo(s)" : "\n✓ La práctica de «Los cimientos del ajedrez» está completa");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
