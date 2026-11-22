/* ===== Los planes de clase y de entrenamiento de «Los cimientos del ajedrez» =====
 *
 * Arma, para planes.html (y la clase en vivo, que los abre desde ahí):
 *
 *   - un plan de clase por cada una de las 72 lecciones: la idea de hoy, la
 *     lección del curso (se abre en la pantalla del profesor), los ejemplos y
 *     los cuatro ejercicios del tema con su solución como chuleta, las
 *     preguntas del tema con sus respuestas, y qué dejar de tarea;
 *   - un plan de repaso por nivel, con sus doce posiciones mezcladas;
 *   - un plan de entrenamiento por nivel: doce semanas, dos temas por semana,
 *     con lo que se estudia, lo que se resuelve y lo que se manda de tarea
 *     cada semana, y el repaso al final.
 *
 * NINGUNA POSICIÓN SE INVENTA ACÁ: son las del curso, ya expandidas y
 * comprobadas por herramientas/curso-posiciones.js
 * (cursos/protegido/data/los-cimientos-del-ajedrez.json), que a su vez son las
 * del libro, comprobadas con Stockfish. Cada FEN vuelve a pasar por la misma
 * validación que la clase en vivo (fenUsable de lib/planes-banco.js).
 *
 * Sale herramientas/planes/los-cimientos.sql (no se commitea, como la semilla
 * de planes-semilla.js). Se aplica con el profesor destino (PROFESOR_ID, el
 * mismo de la semilla) y se puede correr las veces que haga falta: borra antes
 * los suyos por la marca « · LC», sin tocar los demás planes ni los « · AI» de
 * la semilla.
 *
 *   node herramientas/los-cimientos-planes.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { RAIZ, fenUsable, aEspanol, lineaDesdeJugadas, turnoDe, chuletaDeDiagrama, recorta, posicion, nota } = require("./lib/planes-banco");

const SLUG = "los-cimientos-del-ajedrez";
const PROFESOR_ID = process.env.PROFESOR_ID || "5fc884eb-5374-4353-9a5d-60454c0be6c9";
const MARCA = "· LC";
const LETRAS = "ABCD";

function leer() {
  const curso = JSON.parse(fs.readFileSync(path.join(__dirname, "cursos", SLUG + ".json"), "utf8"));
  const data = JSON.parse(fs.readFileSync(path.join(RAIZ, "cursos", "protegido", "data", SLUG + ".json"), "utf8"));
  return { curso, data };
}

const dos = (n) => String(n).padStart(2, "0");

function chuletaEjercicio(x) {
  return recorta(x.pregunta + " · Solución: " + lineaDesdeJugadas(x.fen, x.solucion) +
                 (x.pista ? " · " + x.pista : ""), 500);
}

function armar() {
  const { curso, data } = leer();
  const planes = [];
  const descartadas = [];
  const plan = (titulo, notas, items) => {
    const buenos = items.filter(Boolean);
    planes.push({ titulo: recorta(titulo + " " + MARCA, 200), notas: recorta(notas, 4000),
                  items: buenos.map((it, i) => Object.assign({ orden: i }, it)) });
  };
  const pos = (titulo, fen, consigna) => {
    const it = posicion(titulo, fen, consigna);
    if (!it) descartadas.push(titulo + ": " + fen);
    return it;
  };
  const diagramas = {};
  (data.finales || []).forEach((f) => { diagramas[f.leccion] = f.diagramas; });

  let n = 0;
  curso.bloques.forEach((bloque, b) => {
    const nivel = b + 1;
    const temas = [];
    bloque.lecciones.forEach((l) => {
      n += 1;
      temas.push({ n, l });
      const q = data.quizzes[l.quiz.id];
      const items = [
        nota("La idea de hoy", l.resumen),
        { tipo: "leccion", titulo: recorta("Lección " + n + " del curso: " + l.titulo, 200), curso: SLUG, leccion: n - 1 },
      ];
      (diagramas[n] || []).forEach((d, i, todos) =>
        items.push(pos("Ejemplo" + (todos.length > 1 ? " " + (i + 1) : ""), d.fen, chuletaDeDiagrama(d))));
      items.push(nota("Antes de los ejercicios", l.pregunta || "Que la clase diga primero qué idea del tema busca en cada posición."));
      l.ejercicios.forEach((e, i) => {
        const x = data.ejercicios[e.id];
        items.push(pos("Ejercicio " + (i + 1) + (e.titulo.includes(" · ") ? " · " + e.titulo.split(" · ")[1] : ""), x.fen, chuletaEjercicio(x)));
      });
      items.push(nota("Preguntas para la clase (con la respuesta)",
        q.preguntas.map((p, i) => (i + 1) + ". " + p.pregunta + " → " + LETRAS[p.correcta] + ") " + p.opciones[p.correcta]).join("\n")));
      items.push(nota("Tarea",
        "Mandar desde Tareas: «Estudiar la lección " + n + "» del curso Los cimientos del ajedrez (se marca terminada al " +
        "contestar sus preguntas) y el cuestionario «Los cimientos · " + dos(n) + ". " + l.titulo + "». Para jugar: " + l.practica));
      plan("Cimientos N" + nivel + " · " + dos(n) + ". " + l.titulo,
        "Nivel " + nivel + " de «Los cimientos del ajedrez» (" + bloque.titulo + "), área: " + (l.area || "—") +
        ". Las posiciones son las del curso y del libro, comprobadas con Stockfish.", items);
    });

    // El repaso del nivel: las doce posiciones, sin decir de qué tema son.
    const rep = bloque.repaso.ejercicios.map((e, i) => {
      const x = data.ejercicios[e.id];
      return pos("Repaso " + (i + 1), x.fen, chuletaEjercicio(x));
    });
    rep.unshift(nota("Cómo se da", "Doce posiciones de todo el nivel, mezcladas. Sin decir el tema: primero que la clase " +
      "reconozca la idea, después que la calcule. Al final, el cuestionario «Los cimientos · Repaso del nivel " + nivel + "»."));
    plan("Cimientos N" + nivel + " · Repaso del nivel", "Repaso del nivel " + nivel + " (" + bloque.titulo + ").", rep);

    // El plan de entrenamiento del nivel: 12 semanas de dos temas, y el repaso.
    const semanas = [];
    for (let s = 0; s < 12; s++) {
      const [a, c] = [temas[2 * s], temas[2 * s + 1]];
      semanas.push(nota("Semana " + (s + 1) + ": " + a.l.titulo + " · " + c.l.titulo,
        "Estudiar las lecciones " + a.n + " y " + c.n + " (texto, ejemplos y preguntas). Resolver los 8 ejercicios de las dos. " +
        "Tarea: «Estudiar la lección» de cada una y sus dos cuestionarios. En la clase: los planes «Cimientos N" + nivel +
        " · " + dos(a.n) + "» y «· " + dos(c.n) + "». Para jugar en la semana: " + a.l.practica));
    }
    semanas.push(nota("Semana 13: repaso del nivel",
      "Los doce ejercicios del repaso del nivel (al final del bloque en el curso), el plan «Cimientos N" + nivel +
      " · Repaso del nivel» en la clase y, de tarea, el cuestionario «Los cimientos · Repaso del nivel " + nivel + "» (48 preguntas). " +
      "Quien saca menos de 70 % vuelve a los temas que falló antes de pasar al nivel " + (nivel + 1 <= 3 ? nivel + 1 : "siguiente") + "."));
    semanas.unshift(nota("Cómo usar este plan",
      "Dos temas por semana durante doce semanas y una de repaso. Cada tema tiene su plan de clase con los ejemplos, los " +
      "ejercicios y las preguntas; cada lección del curso se marca terminada al contestar sus preguntas, así que Tareas mide " +
      "el avance sola. Para un grupo más lento, un tema por semana: 24 semanas."));
    plan("Cimientos N" + nivel + " · Plan de entrenamiento de 13 semanas",
      "Plan de entrenamiento del nivel " + nivel + " de «Los cimientos del ajedrez»: " + bloque.titulo + ".", semanas);
  });
  return { planes, descartadas };
}

function aSQL(planes) {
  const esc = (v) => (v === null || v === undefined ? "NULL" : "'" + String(v).replace(/'/g, "''") + "'");
  const out = [];
  out.push("-- Planes de «Los cimientos del ajedrez». Generado por herramientas/los-cimientos-planes.js.");
  out.push("-- Se puede correr las veces que haga falta: borra primero los suyos por la marca.");
  out.push("begin;");
  out.push("delete from public.planes_clase where profesor_id = " + esc(PROFESOR_ID) + " and titulo like " + esc("% " + MARCA) + ";");
  planes.forEach((p, i) => {
    const v = "p" + i;
    out.push("with " + v + " as (insert into public.planes_clase (profesor_id, titulo, notas) values (" +
             esc(PROFESOR_ID) + ", " + esc(p.titulo) + ", " + esc(p.notas) + ") returning id)");
    out.push("insert into public.plan_items (plan_id, orden, tipo, titulo, fen, pregunta, curso, leccion, nota) select " + v +
             ".id, x.orden, x.tipo, x.titulo, x.fen, x.pregunta, x.curso, x.leccion, x.nota from " + v + ", (values");
    out.push(p.items.map((it) => "  (" + it.orden + ", " + esc(it.tipo) + ", " + esc(it.titulo) + ", " + esc(it.fen || null) + ", " +
             esc(it.pregunta || null) + ", " + esc(it.curso || null) + ", " +
             (it.leccion === undefined || it.leccion === null ? "NULL::integer" : it.leccion) + ", " + esc(it.nota || null) + ")").join(",\n"));
    out.push(") as x(orden, tipo, titulo, fen, pregunta, curso, leccion, nota);");
  });
  out.push("commit;");
  return out.join("\n") + "\n";
}

module.exports = { armar, MARCA };

if (require.main === module) {
  const { planes, descartadas } = armar();
  if (descartadas.length) { console.error("Posiciones que la clase en vivo no aceptaría:\n- " + descartadas.join("\n- ")); process.exit(1); }
  const destino = path.join(__dirname, "planes", "los-cimientos.sql");
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, aSQL(planes));
  const renglones = planes.reduce((a, p) => a + p.items.length, 0);
  const posiciones = planes.reduce((a, p) => a + p.items.filter((i) => i.tipo === "posicion").length, 0);
  console.log(`${path.relative(RAIZ, destino)}: ${planes.length} planes, ${renglones} renglones, ${posiciones} posiciones.`);
}

/*! rev bfb5bbb0d2d82f9f */
