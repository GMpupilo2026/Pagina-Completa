/* Verifica «Mide tu fuerza» como fuente de Exámenes (js/examen-banco.js).
 *
 * Nada de esto da error si se rompe: el examen se arma, se ve bien y se
 * califica mal, o le muestra la respuesta al alumno. Por eso, en los diez
 * volúmenes y en cada una de sus 3600 posiciones:
 *
 *   - cada posición pasa a pregunta de jugada (ninguna se pierde por el
 *     camino), con la jugada del libro en la clave, legal en su posición, y
 *     además cualquier mate (un mate nunca es una respuesta mala);
 *   - lo que ve el alumno (`visible`) no trae la clave ni la jugada: solo el
 *     enunciado, la posición y la explicación, que examen_para_alumno() le
 *     quita (lo comprueba abajo, en la última migración de esa función);
 *   - el área del informe es el tema del test, y el enunciado lo dice;
 *   - elegir un test da sus 8 posiciones en el orden del libro y el tiempo del
 *     libro (30, 40 o 50 minutos según el nivel); elegir un nivel da sus 120;
 *   - un volumen que no se cargó no se ofrece, y dos volúmenes no se pisan
 *     (los diez usan el mismo nombre global);
 *   - la fuerza en Elo (js/mtf-fuerza.js) es la tabla del libro: el
 *     generador del PDF usa ese mismo módulo (no una copia), y en cada tabla
 *     de cada volumen —cada nivel y el libro entero— los puntos de cada
 *     renglón dan la fuerza de ese renglón; la dificultad de cada posición va
 *     en la clave, no a la vista del alumno.
 *
 *   node herramientas/verificar-mide-tu-fuerza-examen.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { Chess } = require("chess.js");

const RAIZ = path.join(__dirname, "..");
const fallos = [];
const ok = (cond, msg) => { if (!cond && fallos.length < 40) fallos.push(msg); };

const ctx = { window: { Chess }, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(RAIZ, "js/examen-banco.js"), "utf8"), ctx);
const EB = ctx.window.ExamenBanco;

/* Cada banco se lee en su propio contexto, como en la página: se cargan de a
   uno y se guardan aparte. */
function leer(v) {
  const c = { window: {} };
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(RAIZ, "material", EB.productoMtf(v), "banco.js"), "utf8"), c);
  return { libro: c.window.MIDE_TU_FUERZA, items: c.window.MIDE_TU_FUERZA_ITEMS };
}
const VOLS = Array.from({ length: EB.MTF_VOLUMENES }, (_, i) => i + 1)
  .filter((v) => fs.existsSync(path.join(RAIZ, "material", EB.productoMtf(v), "banco.js")));
ok(VOLS.length === EB.MTF_VOLUMENES, `MTF_VOLUMENES dice ${EB.MTF_VOLUMENES} y hay ${VOLS.length} bancos en material/`);
const datos = VOLS.map(leer);

(async () => {
  // Sin cargar, la fuente no tiene nada que ofrecer (y no revienta).
  ok(EB.testsDeMideTuFuerza().length === 0, "sin cargar, ya ofrece tests");
  ok(EB.disponibles({ fuente: "mide-tu-fuerza", mtf: "1:1" }) === 0, "sin cargar, dice que hay posiciones");

  // Con solo dos volúmenes cargados (los que «puede bajar»), solo esos dos.
  await EB.cargarMideTuFuerza(null, [datos[0], datos[6]]);
  const grupos = new Set(EB.testsDeMideTuFuerza().map((o) => o.grupo));
  ok(grupos.size === 2 && grupos.has("Volumen 1") && grupos.has("Volumen 7"),
    `con los volúmenes 1 y 7 cargados ofrece ${[...grupos].join(", ")}`);

  // Ahora todos (la carga real se hace una vez; acá se vuelve a preparar).
  await EB.cargarMideTuFuerza(null, datos);
  const opciones = EB.testsDeMideTuFuerza();
  let preguntas = 0, conMateExtra = 0;
  for (const d of datos) {
    const v = d.libro.VOLUMEN, temas = d.libro.TEMAS;
    const tests = Math.max(...d.items.map((it) => it.test));
    ok(opciones.filter((o) => o.grupo === "Volumen " + v).length === 1 + d.libro.NIVELES.length + tests,
      `volumen ${v}: el selector no ofrece el volumen, sus niveles y sus ${tests} tests`);
    for (const nv of d.libro.NIVELES) {
      const hay = EB.disponibles({ fuente: "mide-tu-fuerza", mtf: `${v}:n${nv.n}` });
      ok(hay === d.items.filter((it) => it.nivel === nv.n).length, `volumen ${v}, ${nv.nombre}: dice que hay ${hay}`);
    }
    for (let t = 1; t <= tests; t++) {
      const delTest = d.items.filter((it) => it.test === t).sort((a, b) => a.n - b.n);
      const tema = temas[(t - 1) % temas.length];
      const nivel = d.libro.NIVELES[Math.ceil(t / temas.length) - 1];
      const salen = EB.armar({ fuente: "mide-tu-fuerza", mtf: `${v}:${t}`, cantidad: 10, semilla: 7 });
      const donde = `volumen ${v}, test ${t}`;
      ok(salen.length === delTest.length, `${donde}: salen ${salen.length} de ${delTest.length}`);
      ok(salen.map((q) => q.item_id).join() === delTest.map((it) => it.id).join(),
        `${donde}: no salen las del test en el orden del libro`);
      const min = EB.minutosRecomendados(salen).minutos;
      ok(min === nivel.minutos, `${donde}: recomienda ${min} min y el libro da ${nivel.minutos}`);

      salen.forEach((q, i) => {
        preguntas++;
        const it = delTest[i];
        const p = `${donde}, ${it.id}`;
        ok(q.tipo === "jugada" && q.banco === "mide-tu-fuerza", `${p}: tipo o banco equivocado`);
        ok(q.area === tema.nombre, `${p}: el área es «${q.area}» y el tema del test «${tema.nombre}»`);
        ok(q.peso >= 1 && q.peso <= 5, `${p}: peso ${q.peso}`);
        ok(q.visible.fen === it.fen, `${p}: la posición no es la del libro`);
        ok(q.visible.enunciado.startsWith(tema.nombre + "."), `${p}: el enunciado no dice el tema`);
        ok(q.visible.enunciado.includes(it.juegan === "w" ? "Juegan las blancas" : "Juegan las negras"),
          `${p}: el enunciado no dice quién juega`);
        // Lo visible no lleva la clave ni la jugada (la explicación sí la
        // trae: es para el informe del profesor, y la base se la quita al
        // alumno).
        ok(Object.keys(q.visible).sort().join() === "enunciado,explica,fen", `${p}: visible trae ${Object.keys(q.visible)}`);
        // La última jugada del rival se escribe a veces igual que la
        // respuesta (él juega …Cxd5 y se recaptura Cxd5): esa no cuenta.
        const sinUltima = q.visible.enunciado.replace(`acaban de jugar ${it.juegan === "w" ? "…" : ""}${it.ultima}.`, "");
        ok(sinUltima !== q.visible.enunciado || !it.ultima, `${p}: el enunciado no dice la última jugada del rival`);
        ok(!sinUltima.includes(it.primera), `${p}: el enunciado delata la jugada ${it.primera}`);
        ok(q.visible.explica.includes(it.linea), `${p}: la explicación no trae la línea del libro`);
        // La clave: la jugada del libro, legal, y cualquier mate.
        const j = q.clave.jugadas || [];
        // Y su dificultad, para la fuerza con la tabla del libro (en la
        // clave: el alumno no la lee).
        ok(q.clave.elo === it.elo && Number.isFinite(it.elo), `${p}: la clave no trae el elo ${it.elo} de la posición`);
        ok(!("elo" in q.visible), `${p}: el elo va a la vista del alumno`);
        ok(j.length >= 1 && j[0].from === it.solucion.from && j[0].to === it.solucion.to,
          `${p}: la clave no es la jugada del libro`);
        const g = new Chess(it.fen);
        ok(g.turn() === it.juegan, `${p}: en la posición no juega quien dice`);
        j.forEach((m, k) => {
          const mov = g.move({ from: m.from, to: m.to, promotion: "q" });
          ok(!!mov, `${p}: la jugada ${m.from}-${m.to} de la clave no es legal`);
          if (mov && k > 0) ok(g.in_checkmate(), `${p}: ${m.from}-${m.to} está en la clave y no es mate`);
          if (mov) g.undo();
        });
        const mates = g.moves({ verbose: true }).filter((m) => { g.move(m); const r = g.in_checkmate(); g.undo(); return r; });
        mates.forEach((m) => ok(j.some((x) => x.from === m.from && x.to === m.to), `${p}: el mate ${m.san} no vale`));
        if (j.length > 1) conMateExtra++;
        ok(q.segundos_libro * delTest.length === nivel.minutos * 60, `${p}: segundos_libro no reparte el tiempo del test`);
      });
    }
    ok(preguntas > 0, "no salió ninguna pregunta");
  }

  // Un volumen entero se sortea, sin repetir.
  const sorteo = EB.armar({ fuente: "mide-tu-fuerza", mtf: "3", cantidad: 20, semilla: 11 });
  ok(sorteo.length === 20 && new Set(sorteo.map((q) => q.item_id)).size === 20, "el volumen 3 entero no da 20 sin repetir");
  ok(EB.nombreDeMideTuFuerza("7:33") === "Mide tu fuerza 7, test 33 (mate en dos)",
    `el nombre del test 33 del volumen 7 es «${EB.nombreDeMideTuFuerza("7:33")}»`);

  // examen_para_alumno() no le entrega al alumno la explicación: trae la
  // solución. Se mira la ÚLTIMA migración que la define.
  const dir = path.join(RAIZ, "supabase/migraciones");
  const ultima = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()
    .filter((f) => /function\s+public\.examen_para_alumno\s*\(/i.test(fs.readFileSync(path.join(dir, f), "utf8"))).pop();
  const sql = ultima ? fs.readFileSync(path.join(dir, ultima), "utf8") : "";
  ok(/'visible',\s*i\.visible\s*-\s*'explica'/.test(sql),
    `la última examen_para_alumno() (${ultima}) le manda al alumno la explicación, con la solución`);

  // La fuerza con la tabla del libro: una sola copia de la cuenta.
  const F = require("../js/mtf-fuerza.js");
  const gen = fs.readFileSync(path.join(RAIZ, "herramientas/mide-tu-fuerza-pdf.js"), "utf8");
  ok(/require\("\.\.\/js\/mtf-fuerza\.js"\)/.test(gen) && !/function\s+(acierto|esperado)\s*\(/.test(gen),
    "el generador del libro tiene su propia cuenta de la tabla (tiene que usar js/mtf-fuerza.js)");
  let renglones = 0;
  for (const d of datos) {
    const conjuntos = d.libro.NIVELES.map((nv) => d.items.filter((it) => it.nivel === nv.n)).concat([d.items]);
    for (const conj of conjuntos) {
      const elos = conj.map((it) => it.elo);
      const filas = F.tabla(elos);
      ok(filas.length >= 3, `volumen ${d.libro.VOLUMEN}: una tabla de ${conj.length} posiciones tiene ${filas.length} renglones`);
      filas.forEach((f, i) => {
        renglones++;
        // Con los puntos justos del renglón (desde y hasta), esa fuerza.
        for (const pts of [f.desde, f.hasta]) {
          const buenas = Math.ceil(pts / F.PUNTOS);
          if (buenas * F.PUNTOS > f.hasta) continue;   // ese tramo no cae en un múltiplo de 5
          const r = F.fuerza(elos.map((e, k) => ({ elo: e, buena: k < buenas })));
          ok(r && r.elo === f.r && r.texto === f.fuerza, `volumen ${d.libro.VOLUMEN}: con ${buenas * F.PUNTOS} puntos da ${r && r.texto} y el renglón «${f.rango}» dice ${f.fuerza}`);
        }
        if (i > 0) ok(f.desde === filas[i - 1].hasta + 1, `volumen ${d.libro.VOLUMEN}: hay un hueco o un cruce entre «${filas[i - 1].rango}» y «${f.rango}»`);
      });
    }
  }
  ok(F.fuerza([]) === null && F.fuerza([{ elo: null, buena: true }]) === null, "sin posiciones con dificultad, da una fuerza");

  if (fallos.length) {
    console.error("✗ «Mide tu fuerza» en Exámenes:\n  - " + fallos.join("\n  - "));
    process.exit(1);
  }
  console.log(`✓ «Mide tu fuerza» en Exámenes: ${preguntas} posiciones de ${datos.length} volúmenes pasan a pregunta de jugada con la jugada del libro (y ${conMateExtra} con otro mate que también vale), su tema, su tiempo y nada de la clave a la vista; examen_para_alumno() no manda la explicación; la fuerza en Elo es la tabla del libro (${renglones} renglones de ${datos.length * 4} tablas), con la misma cuenta que el PDF.`);
})().catch((e) => { console.error("✗ " + (e && e.stack || e)); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
