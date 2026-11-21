/* Comprueba el banco grande de Ejercicios por tema (js/banco-grande.js): los
   ejercicios que la página le pide a la tabla «Ejercicios Lichess» cuando en
   el tema ya no queda ninguno a la altura del alumno.

   Si esto se rompe no da ningún error: al alumno fuerte le vuelven a salir
   los fáciles (que es lo que pasaba), o resuelve diez del banco y su tarea
   sigue en cero.

   - El módulo, en Node: el tramo de cada escalón, y la conversión de una fila
     de Lichess REPRODUCIDA con chess.js (una jugada ilegal o un «mate» que no
     es mate se descartan: ninguna posición se da por buena sin comprobar).
   - La página (entreno/temas.html, con el doble de Supabase):
     · sin ninguno del tema en el tramo, pide al banco ese tema y ese tramo, y
       pone uno del banco; lo dice en la barra; no cuenta en el «N/100»;
     · al resolverlo queda anotado con `banco: true` y su tema (lo que mira
       public.tareas_con_avance para contarlo en la tarea);
     · el siguiente es otro del banco, no el mismo, y nunca la fila corrupta;
     · con el banco vacío (o sin conexión) sigue como antes, con uno del tema;
     · con el tema completo vienen otros 100 en tandas («Tanda 2 · 37/100»):
       la cuenta se guarda por tema, la tarjeta de la lista lo dice, abrir el
       tema va directo al que sigue y al cerrar los 100 se festeja la tanda;
     · mientras al tema le queden ejercicios en el tramo, no se pide nada;
     · uno del banco que quedó en «Repasar fallados» se vuelve a traer;
     · el nivel sale del rating táctico cuando ya se asentó (20 ejercicios).
   - El cableado: el orden de los scripts, la función sin anon y la marca
     `banco` en la cuenta de las tareas.

   Uso:  npm install; node herramientas/verificar-todo.js banco-grande  */
const fs = require("fs");
const path = require("path");
const { Chess } = require("chess.js");
const { chromium } = require("./lib/playwright-con-sesion");
const { abrir } = require("./lib/doble-entreno");
const Banco = require("../js/banco-grande.js");

const RAIZ = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = typeof hallado === "object" ? JSON.stringify(hallado) : String(hallado);
  const b = typeof esperado === "object" ? JSON.stringify(esperado) : String(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre + ": " + a);
}

/* Filas de verdad de la tabla «Ejercicios Lichess» (CC0), tal como las
   devuelve public.ejercicios_a_mi_nivel, de 2200 a 2399. El doble no filtra
   por tema: lo que se comprueba es con qué tema y qué tramo se pidió. */
const FILAS = [
  { id: "03wPS", fen: "5rk1/p4r2/1pB4p/PPp1P1p1/2p3b1/2Q3P1/5q1P/1R1R3K b - - 0 34", moves: "f7f3 c3c4 g8g7 c4g4", rating: 2238, themes: "crushing fork middlegame short", game: "https://lichess.org/iy2RW3cY/black#68" },
  { id: "06Vhm", fen: "6k1/2p1n2p/1bn3p1/3p2Pb/2p1p2q/2Q1P3/1B3PBN/5NK1 b - - 1 25", moves: "e7f5 c3h8 g8f7 h8f6 f7e8 f6c6", rating: 2212, themes: "crushing fork long middlegame", game: "https://lichess.org/2tWVf5xU/black#50" },
  { id: "05EbJ", fen: "3r2k1/3B1pp1/p7/Pp3Q1p/5n2/q6P/8/2KRR3 w - - 4 38", moves: "c1d2 a3b2 d2e3 f4g2 e3f3 g2h4", rating: 2270, themes: "crushing exposedKing fork long middlegame", game: "https://lichess.org/a1uce04P#75" },
];
const MATE = { id: "006pe", fen: "r4r2/2q1NN2/4bQpk/2n4p/pp5P/8/1PP2PP1/2KR3R b - - 0 28", moves: "e6f7 e7f5 h6h7 f6g7", rating: 1600, themes: "master mate mateIn2 middlegame pin short", game: "https://lichess.org/gkSEAS27/black#56" };
// La misma primera fila con una jugada que no existe en esa posición.
const CORRUPTA = { ...FILAS[0], id: "zzzz1", moves: "f7f3 c3c4 g8g7 c4a8" };
const OPCIONES = [0, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600];

console.log("\n=== El módulo ===");
{
  igual("el tramo de 1800 llega hasta el escalón siguiente", Banco.ventana(1800, OPCIONES), [1800, 2000]);
  igual("el del último escalón, hasta el techo", Banco.ventana(2600, OPCIONES), [2600, Banco.TECHO]);
  igual("«desde el más fácil», hasta el primer escalón", Banco.ventana(0, OPCIONES), [0, 600]);
  igual("«Mezcla equilibrada» es cualquier tema", [Banco.temaDeLichess("mix"), Banco.temaDeLichess("fork")], [null, "fork"]);

  const e = Banco.convertir(FILAS[0], Chess);
  igual("la posición es la de después de la jugada del rival", e && e.fen, "5rk1/p7/1pB4p/PPp1P1p1/2p3b1/2Q2rP1/5q1P/1R1R3K w - - 1 35");
  igual("la solución va en notación de la página", e && e.solution, ["Qxc4+", "Kg7", "Qxg4"]);
  igual("trae su dificultad, sus temas y la marca del banco", e && [e.rating, e.themes.includes("fork"), e.mate, e.banco], [2238, true, false, true]);
  const m = Banco.convertir(MATE, Chess);
  igual("un mate termina en mate", m && [m.mate, m.solution[m.solution.length - 1]], [true, "Qg7#"]);
  igual("una jugada ilegal descarta el ejercicio", Banco.convertir(CORRUPTA, Chess), "null");
  igual("un «mate» que no termina en mate, también", Banco.convertir({ ...FILAS[0], themes: "fork mate" }, Chess), "null");
  igual("sin solución, también", Banco.convertir({ ...FILAS[0], moves: "f7f3" }, Chess), "null");
  igual("de una tanda quedan solo los que cuadran", Banco.convertirTodas([FILAS[0], CORRUPTA, FILAS[1]], Chess).map((x) => x.id), ["03wPS", "06Vhm"]);
}

console.log("\n=== El cableado ===");
{
  const html = fs.readFileSync(path.join(RAIZ, "entreno", "temas.html"), "utf8");
  igual("la página carga el banco antes que su código",
    html.indexOf('<script src="../js/banco-grande.js">') > 0 && html.indexOf('<script src="../js/banco-grande.js">') < html.indexOf('<script src="../js/entreno-temas.js">'), "true");
  const mig = fs.readFileSync(path.join(RAIZ, "supabase", "migraciones", "20261121133513_ejercicios_a_mi_nivel.sql"), "utf8");
  igual("la función lee con los permisos de quien pregunta", /security invoker/.test(mig), "true");
  igual("y no la puede llamar quien no tiene sesión", /revoke execute on function public\.ejercicios_a_mi_nivel\([^)]*\) from public, anon/.test(mig), "true");
  igual("pide calidad: popularidad y partidas jugadas", (mig.match(/"Popularity" >= 85 and e\."NbPlays" >= 500/g) || []).length, "2");
  const tareas = fs.readFileSync(path.join(RAIZ, "supabase", "migraciones", "20261121134200_tareas_cuentan_el_banco_grande.sql"), "utf8");
  igual("las tareas cuentan los del banco por su tema", /tp\.detail->>'theme' = i\.filtro_clave\s+and tp\.detail \? 'banco'/.test(tareas), "true");
}

const enTema = (page) => page.waitForFunction(() => typeof currentTheme !== "undefined" && currentTheme && game !== null && !locked, null, { timeout: 20000 });
/* Deja resueltos los del tema «Final» del tramo 2200-2399, y sin resolver
   los de más arriba: el que sigue tiene que venir del banco, a su altura, y
   no ser uno de 2400 del tema. (Se usa
   ese tema porque llega a 2800: «Ataque doble» termina en 1978.) */
const sinNadaArriba = (page) => page.evaluate(() => {
  idsOf("endgame").forEach((id) => { const r = DATA.puzzles[id].rating; if(r >= 2200 && r < 2400) markSolved(id); });
});

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    console.log("\n=== Se acabaron los del tema a su altura: vienen del banco ===");
    {
      const tablas = { "rpc:ejercicios_a_mi_nivel": [FILAS[0], CORRUPTA, FILAS[1], FILAS[2]] };
      const { page, ctx, errores } = await abrir(browser, "/entreno/temas.html?tema=endgame", tablas, { entreno_temas_desde: "2200" });
      await enTema(page);
      igual("mientras el tema tenga en el tramo, no se pide nada",
        await page.evaluate(() => (window.__rpcArgs || []).filter((x) => x[0] === "ejercicios_a_mi_nivel").length), "0");
      igual("y el ejercicio es del tema", await page.evaluate(() => idsOf("endgame").includes(currentId())), "true");

      await sinNadaArriba(page);
      const hechos = await page.evaluate(() => solvedCountFor("endgame"));
      const total = await page.evaluate(() => idsOf("endgame").length);
      await page.evaluate(() => ponerSiguiente(0));
      await enTema(page);
      igual("pide al banco ese tema y ese tramo",
        await page.evaluate(() => ((window.__rpcArgs || []).find((x) => x[0] === "ejercicios_a_mi_nivel") || [])[1] || null),
        { p_tema: "endgame", p_desde: 2200, p_hasta: 2400, p_cuantos: 20 });
      const primero = await page.evaluate(() => currentId());
      igual("el ejercicio en pantalla es del banco (el más fácil de la tanda)", primero, "06Vhm");
      igual("con la posición reproducida", await page.evaluate(() => game.fen()), Banco.convertir(FILAS[1], Chess).fen);
      igual("la barra lo dice", await page.evaluate(() => document.getElementById("progress-label").textContent),
        `${hechos}/${total} resueltos del tema · ejercicio extra a tu nivel, del banco de Lichess`);
      igual("y se ve su dificultad", await page.evaluate(() => document.getElementById("puzzle-meta").textContent), "Dificultad 2212");

      await page.evaluate(() => { missedThisPuzzle = false; usedHintThisPuzzle = false; finishPuzzle(); });
      const detalle = await page.evaluate(() => {
        const f = window.__inserts.filter((i) => i.tabla === "training_progress").pop();
        return f && [f.rows[0].activity, f.rows[0].detail.puzzle_id, f.rows[0].detail.theme, f.rows[0].detail.banco, f.rows[0].detail.rating, f.rows[0].detail.limpio];
      });
      igual("queda anotado con su tema y la marca del banco", detalle, ["temas", "06Vhm", "endgame", true, 2212, true]);
      igual("no cuenta en el avance del tema", await page.evaluate(() => solvedCountFor("endgame")), String(hechos));
      igual("pero no se repite: queda como resuelto", await page.evaluate(() => isSolved("06Vhm")), "true");

      await page.evaluate(() => pasarAlSiguiente());
      await enTema(page);
      igual("el siguiente es otro del banco", await page.evaluate(() => currentId()), "03wPS");
      await page.evaluate(() => document.getElementById("skip-btn").click());
      await enTema(page);
      igual("«Saltar» da el que sigue, no la fila corrupta", await page.evaluate(() => currentId()), "05EbJ");
      igual("la corrupta no entró", await page.evaluate(() => !!DATA.puzzles.zzzz1), "false");
      igual("sin errores en la página", errores.join(" | ") || "ninguno", "ninguno");
      await ctx.close();
    }

    console.log("\n=== Con el banco vacío (o sin conexión) sigue como antes ===");
    {
      const { page, ctx, errores } = await abrir(browser, "/entreno/temas.html?tema=endgame", {}, { entreno_temas_desde: "2200" });
      await enTema(page);
      await sinNadaArriba(page);
      await page.evaluate(() => ponerSiguiente(0));
      await enTema(page);
      igual("preguntó en el tramo y más arriba",
        await page.evaluate(() => (window.__rpcArgs || []).filter((x) => x[0] === "ejercicios_a_mi_nivel").map((x) => [x[1].p_desde, x[1].p_hasta])),
        [[2200, 2400], [2400, Banco.TECHO]]);
      igual("y pone uno del tema, sin resolver", await page.evaluate(() => idsOf("endgame").includes(currentId()) && !isSolved(currentId())), "true");
      igual("la barra es la de siempre", await page.evaluate(() => /ejercicio \d+ de \d+$/.test(document.getElementById("progress-label").textContent)), "true");
      igual("sin errores en la página", errores.join(" | ") || "ninguno", "ninguno");
      await ctx.close();
    }

    console.log("\n=== Con el tema completo: otros 100, y después otros 100 ===");
    {
      const tablas = { "rpc:ejercicios_a_mi_nivel": FILAS };
      // «Desde el más fácil»: el tema se recorre entero, en orden.
      const { page, ctx, errores } = await abrir(browser, "/entreno/temas.html", tablas, { entreno_temas_desde: "0" });
      const enLista = () => page.waitForFunction(() => typeof DATA !== "undefined" && DATA && document.getElementById("themes-view").checkVisibility(), null, { timeout: 20000 });
      await enLista();

      // El último del tema: el festejo dice que hay otros 100 y ofrece seguir.
      await page.evaluate(() => { idsOf("fork").slice(1).forEach((id) => markSolved(id)); openTheme("fork"); });
      await enTema(page);
      await page.evaluate(() => { missedThisPuzzle = false; usedHintThisPuzzle = false; finishPuzzle(); return pasarAlSiguiente(); });
      igual("al completar el tema, festeja", await page.evaluate(() => [document.getElementById("celebration").checkVisibility(), document.getElementById("celebration-title").textContent]), [true, "¡Tema completo!"]);
      igual("y dice que hay otros 100", await page.evaluate(() => document.getElementById("celebration-stats").textContent),
        "Resolviste los 100 ejercicios de Ataque doble. Ahora tienes otros 100, a tu nivel.");
      igual("el botón dice lo que hace", await page.evaluate(() => { const b = document.getElementById("celebration-mas-btn"); return [b.checkVisibility(), b.textContent]; }), [true, "Seguir con otros 100"]);
      await page.click("#celebration-mas-btn");
      await enTema(page);
      igual("el botón trae uno del banco", await page.evaluate(() => [currentId(), document.getElementById("play-area").checkVisibility()]), ["06Vhm", true]);
      igual("la barra es la de la tanda 2", await page.evaluate(() => document.getElementById("progress-label").textContent),
        "Tanda 2 · 0/100 adicionales · a tu nivel, del banco de Lichess");

      await page.evaluate(() => { missedThisPuzzle = false; usedHintThisPuzzle = false; finishPuzzle(); return pasarAlSiguiente(); });
      await enTema(page);
      igual("resolver uno suma a la tanda", await page.evaluate(() => [extrasDe("fork"), document.getElementById("progress-label").textContent]),
        [1, "Tanda 2 · 1/100 adicionales · a tu nivel, del banco de Lichess"]);
      igual("y queda guardado por tema", await page.evaluate(() => localStorage.getItem("entreno_temas_extra_v1")), '{"fork":1}');

      // La lista: el tema completo ofrece los otros 100 y dice por dónde va.
      await page.evaluate(() => showThemes(false));
      igual("la tarjeta del tema ofrece los otros 100", await page.evaluate(() => {
        const b = document.querySelector('.tbtn[data-theme="fork"]'); const c = b.closest("article");
        return [b.firstChild.textContent, c.querySelector(".left").textContent];
      }), ["Otros 100", "completo ✓ · tanda 2: 1/100"]);
      // Abrirlo va directo al ejercicio, sin pasar por el festejo. (El que
      // quedó en pantalla sin resolver ya salió de la tanda traída: sigue el otro.)
      await page.evaluate(() => openTheme("fork"));
      await enTema(page);
      igual("abrir el tema completo va directo al que sigue", await page.evaluate(() => [currentId(), document.getElementById("celebration").checkVisibility()]), ["05EbJ", false]);

      // El ejercicio 100 de la tanda: se festeja y empieza la siguiente.
      await page.evaluate(() => {
        localStorage.setItem("entreno_temas_extra_v1", JSON.stringify({ fork: 99 }));
        missedThisPuzzle = false; usedHintThisPuzzle = false; finishPuzzle(); return pasarAlSiguiente();
      });
      igual("al cerrar los 100, festeja la tanda", await page.evaluate(() => [document.getElementById("celebration").checkVisibility(), document.getElementById("celebration-title").textContent]), [true, "¡Tanda 2 completa!"]);
      igual("dice cuántos lleva y que hay más", await page.evaluate(() => document.getElementById("celebration-stats").textContent),
        "Resolviste otros 100 ejercicios de Ataque doble, a tu nivel: ya llevas 200 en este tema. Tienes otros 100 esperando.");
      igual("ahí no se ofrece «volver a empezar»", await page.evaluate(() => document.getElementById("celebration-replay-btn").checkVisibility()), "false");
      await page.click("#celebration-mas-btn");
      await enTema(page);
      igual("y sigue la tanda 3", await page.evaluate(() => [currentId(), document.getElementById("progress-label").textContent]),
        ["03wPS", "Tanda 3 · 0/100 adicionales · a tu nivel, del banco de Lichess"]);

      igual("un tema de la casa (sin dificultad) no lo ofrece", await page.evaluate(() => {
        idsOf("ultima-linea").forEach((id) => markSolved(id)); openTheme("ultima-linea");
        return [document.getElementById("celebration").checkVisibility(), document.getElementById("celebration-mas-btn").checkVisibility(),
          document.getElementById("celebration-stats").textContent.includes("otros 100")];
      }), [true, false, false]);
      igual("sin errores en la página", errores.join(" | ") || "ninguno", "ninguno");
      await ctx.close();
    }

    console.log("\n=== Tema completo «desde el más fácil» y banco vacío ===");
    {
      // Terminó el tema sin elegir dificultad: los otros 100 no arrancan de cero.
      let r = await abrir(browser, "/entreno/temas.html", { "rpc:ejercicios_a_mi_nivel": FILAS }, {});
      await r.page.waitForFunction(() => typeof DATA !== "undefined" && DATA && document.getElementById("themes-view").checkVisibility(), null, { timeout: 20000 });
      await r.page.evaluate(() => { idsOf("fork").forEach((id) => markSolved(id)); openTheme("fork"); });
      await enTema(r.page);
      igual("sin dificultad elegida, los otros 100 van a la altura del medio del tema",
        await r.page.evaluate(() => { const ids = idsOf("fork"); return nivelDesde === escalonDe(DATA.puzzles[ids[50]].rating) && nivelDesde > 0; }), "true");
      await r.ctx.close();

      // Sin banco (o sin conexión), el tema completo se festeja como siempre.
      r = await abrir(browser, "/entreno/temas.html", {}, { entreno_temas_desde: "1400" });
      await r.page.waitForFunction(() => typeof DATA !== "undefined" && DATA && document.getElementById("themes-view").checkVisibility(), null, { timeout: 20000 });
      await r.page.evaluate(() => { idsOf("fork").forEach((id) => markSolved(id)); openTheme("fork"); });
      await r.page.waitForFunction(() => document.getElementById("celebration").checkVisibility(), null, { timeout: 10000 });
      igual("con el banco vacío, abrir el tema completo lo festeja", await r.page.evaluate(() => document.getElementById("celebration-title").textContent), "¡Tema completo!");
      igual("«Volver a empezar el tema» sigue ahí", await r.page.evaluate(() => document.getElementById("celebration-replay-btn").checkVisibility()), "true");
      await r.page.click("#celebration-mas-btn");
      await r.page.waitForFunction(() => /No se encontraron/.test(document.getElementById("celebration-stats").textContent), null, { timeout: 10000 });
      igual("y si pide más y no hay, lo dice", await r.page.evaluate(() => document.getElementById("celebration-stats").textContent),
        "No se encontraron más ejercicios de este tema a esa dificultad: prueba con otra, o revisa tu conexión.");
      igual("sin errores en la página", r.errores.join(" | ") || "ninguno", "ninguno");
      await r.ctx.close();
    }

    console.log("\n=== Uno del banco que costó vuelve en «Repasar fallados» ===");
    {
      const ayer = new Date(Date.now() - 36e5 * 30).toISOString();
      const repaso = { "06Vhm": { vence: ayer, intervalo: 1, racha: 0, tema: "fork" } };
      const fila = (f) => ({ PuzzleId: f.id, FEN: f.fen, Moves: f.moves, Rating: f.rating, Themes: f.themes, GameUrl: f.game });
      const { page, ctx, errores } = await abrir(browser, "/entreno/temas.html",
        { "Ejercicios Lichess": [fila(FILAS[0]), fila(FILAS[1])] }, { entreno_temas_repaso_v1: JSON.stringify(repaso) });
      await page.waitForFunction(() => typeof DATA !== "undefined" && DATA && document.getElementById("themes-view").checkVisibility(), null, { timeout: 20000 });
      igual("se trajo por su id, y solo ese", await page.evaluate(() => [!!DATA.puzzles["06Vhm"], !!DATA.puzzles["03wPS"]]), [true, false]);
      igual("y está en la cola de hoy", await page.evaluate(() => pendientesDeRepaso()), ["06Vhm"]);
      igual("sin errores en la página", errores.join(" | ") || "ninguno", "ninguno");
      await ctx.close();
    }

    console.log("\n=== El nivel sale del rating táctico ===");
    {
      const PERFIL = { profiles: [{ id: "u-ana", elo: 1300, full_name: "Ana", role: "student" }] };
      let r = await abrir(browser, "/entreno/temas.html?tema=fork",
        { ...PERFIL, "rpc:rating_tactico": [{ rating: 1981, ejercicios: 60, cambio_hoy: 0, mejor: 2001 }] });
      await enTema(r.page);
      igual("con 1981 asentado arranca desde 1600 (no desde el Elo del perfil)", await r.page.evaluate(() => nivelDesde), "1600");
      igual("el primer ejercicio está en ese tramo", await r.page.evaluate(() => currentPuzzle().rating >= 1600 && currentPuzzle().rating < 1800), "true");
      igual("la pista lo nombra", await r.page.evaluate(() => document.getElementById("nivel-desde-pista").textContent),
        "Con tu rating táctico (1981), te conviene empezar desde 1600.");
      igual("el selector llega hasta 2600", await r.page.evaluate(() => [...document.getElementById("nivel-desde").options].pop().value), "2600");
      await r.ctx.close();

      r = await abrir(browser, "/entreno/temas.html?tema=fork",
        { ...PERFIL, "rpc:rating_tactico": [{ rating: 1981, ejercicios: 8, cambio_hoy: 0, mejor: 1981 }] });
      await enTema(r.page);
      igual("con 8 ejercicios todavía no vale: manda el Elo (1300 − 300)", await r.page.evaluate(() => nivelDesde), "1000");
      await r.ctx.close();

      r = await abrir(browser, "/entreno/temas.html?tema=fork",
        { ...PERFIL, "rpc:rating_tactico": [{ rating: 1981, ejercicios: 60, cambio_hoy: 0, mejor: 2001 }] }, { entreno_temas_desde: "800" });
      await enTema(r.page);
      igual("lo que eligió el alumno sigue mandando", await r.page.evaluate(() => nivelDesde), "800");
      await r.ctx.close();
    }
  } finally {
    await browser.close();
  }
  console.log(fallos ? `\n✗ ${fallos} problema(s).` : "\n✓ El banco grande funciona.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
