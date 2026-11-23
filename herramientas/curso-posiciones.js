/* ===== Posiciones interactivas de un curso =====
 *
 * Convierte los diagramas que trae el contenido de un curso
 * (herramientas/cursos/<slug>.json, campo `diagramas` de cada lección) en el
 * archivo de datos que lee el visor: cursos/protegido/data/<slug>.json.
 *
 * De cada diagrama solo hay que escribir la posición (FEN), el resultado y la
 * línea en notación inglesa; acá se expande a lo que el visor necesita: cada
 * jugada con su SAN, su UCI y la FEN que queda, más la línea en español.
 *
 * Verifica de paso lo que no puede salir mal: que la FEN cargue, que la
 * posición sea legal (el bando que no mueve no puede estar en jaque) y que
 * cada jugada de la línea exista de verdad. Si algo falla, no escribe nada.
 *
 * El resultado que promete cada posición ("1-0", "½") se comprueba aparte con
 * el propio Stockfish del sitio: ver herramientas/verificador-motor.html.
 *
 *     npm install chess.js@0.10.3
 *     node herramientas/curso-posiciones.js estrategia-en-el-final
 */
const fs = require("fs");
const path = require("path");
const RAIZ = path.join(__dirname, "..");

let Chess;
try { ({ Chess } = require("chess.js")); }
catch (e) { console.error("Falta chess.js: npm install chess.js@0.10.3"); process.exit(2); }

const ES = { K: "R", Q: "D", R: "T", B: "A", N: "C" };
const esSan = (san) => san.replace(/^([KQRBN])/, (m, p) => ES[p]).replace(/=([QRBN])/, (m, p) => "=" + ES[p]);
// «*»: posición de estrategia que no promete un resultado (el visor muestra
// quién juega y la práctica no espera un final teórico).
const TEXTO = { "1-0": "Ganan blancas", "0-1": "Ganan negras", "½": "Tablas", "*": "Posición para jugar" };

function expandir(diag, fallos) {
  const g = new Chess();
  if (!g.load(diag.fen)) { fallos.push(diag.id + ": la FEN no carga"); return null; }
  const partes = diag.fen.split(" ");
  partes[1] = partes[1] === "w" ? "b" : "w";
  const otro = new Chess();
  if (otro.load(partes.join(" ")) && otro.in_check()) {
    fallos.push(diag.id + ": posición ilegal, el bando que no mueve está en jaque");
    return null;
  }
  const jugadas = [];
  for (const san of diag.linea || []) {
    const mv = g.move(san);
    if (!mv) { fallos.push(diag.id + ": la jugada " + san + " no es legal"); return null; }
    jugadas.push({ san: mv.san, uci: mv.from + mv.to + (mv.promotion || ""), fen: g.fen() });
  }
  const numerada = (fn) => {
    let salida = "", n = parseInt(diag.fen.split(" ")[5] || "1", 10);
    let turno = diag.fen.split(" ")[1];
    jugadas.forEach((j) => {
      if (turno === "w") salida += (salida ? " " : "") + n + "." + fn(j.san);
      else { salida += (salida ? " " : "") + (jugadas[0] === j ? n + "..." : "") + fn(j.san); }
      if (turno === "b") n++;
      turno = turno === "w" ? "b" : "w";
    });
    return salida;
  };
  return {
    id: diag.id,
    idx: 0,
    fen: diag.fen,
    turno: diag.turno || diag.fen.split(" ")[1],
    titulo: diag.pregunta,
    resultado: diag.resultado,
    resultado_texto: TEXTO[diag.resultado] || "",
    linea: numerada((s) => s),
    linea_es: numerada(esSan),
    jugadas,
    comentario: diag.comentario,
    clave: true,
    marcas: [],
  };
}

/* Un ejercicio para resolver (el `.cp-ejercicio` de js/curso-partidas.js): la
   posición, la consigna y la solución en notación inglesa. La primera jugada
   de `linea` es la que hay que encontrar; el resto se recorre al resolverlo. */
function expandirEjercicio(ej, n, fallos) {
  const g = new Chess();
  if (!g.load(ej.fen)) { fallos.push(ej.id + ": la FEN no carga"); return null; }
  const partes = ej.fen.split(" ");
  partes[1] = partes[1] === "w" ? "b" : "w";
  const otro = new Chess();
  if (otro.load(partes.join(" ")) && otro.in_check()) {
    fallos.push(ej.id + ": posición ilegal, el bando que no mueve está en jaque");
    return null;
  }
  if (!ej.linea || !ej.linea.length) { fallos.push(ej.id + ": el ejercicio no trae solución"); return null; }
  const solucion = [];
  for (const san of ej.linea) {
    const antes = g.fen();
    const mv = g.move(san);
    if (!mv) { fallos.push(ej.id + ": la jugada " + san + " no es legal"); return null; }
    // `n` y `color`: el visor numera la lista de jugadas con ellos («26.Tf8+»).
    solucion.push({ n: Number(antes.split(" ")[5]), color: mv.color, san: mv.san,
                    uci: mv.from + mv.to + (mv.promotion || ""), fen: g.fen() });
  }
  return { id: ej.id, n, titulo: ej.titulo, fen: ej.fen, pregunta: ej.pregunta,
           pista: ej.pista || "", explicacion: ej.explicacion || "", solucion };
}

/* Las preguntas de opción múltiple de una lección (el `.cp-quiz`). */
function revisarQuiz(q, fallos) {
  if (!q.id || !Array.isArray(q.preguntas) || !q.preguntas.length) { fallos.push((q.id || "?") + ": cuestionario vacío"); return null; }
  q.preguntas.forEach((p, i) => {
    const donde = q.id + " #" + (i + 1);
    if (!p.pregunta || !Array.isArray(p.opciones) || p.opciones.length < 2) fallos.push(donde + ": le faltan la pregunta o las opciones");
    else if (!(Number.isInteger(p.correcta) && p.correcta >= 0 && p.correcta < p.opciones.length)) fallos.push(donde + ": la correcta no es una de las opciones");
    else if (new Set(p.opciones).size !== p.opciones.length) fallos.push(donde + ": tiene opciones repetidas");
  });
  return { id: q.id, preguntas: q.preguntas };
}

function main(slug) {
  const curso = JSON.parse(fs.readFileSync(path.join(RAIZ, "herramientas", "cursos", slug + ".json"), "utf8"));
  const fallos = [];
  const finales = [];
  const ejercicios = {}, quizzes = {};
  let n = 0, total = 0, nEj = 0;
  const sumarEjercicios = (lista) => (lista || []).forEach((ej) => {
    if (ejercicios[ej.id]) { fallos.push(ej.id + ": id de ejercicio repetido"); return; }
    const x = expandirEjercicio(ej, ++nEj, fallos);
    if (x) ejercicios[ej.id] = x;
  });
  curso.bloques.forEach((bloque) => {
    bloque.lecciones.forEach((leccion) => {
      n += 1;
      sumarEjercicios(leccion.ejercicios);
      if (leccion.quiz) {
        if (quizzes[leccion.quiz.id]) fallos.push(leccion.quiz.id + ": id de cuestionario repetido");
        const q = revisarQuiz(leccion.quiz, fallos);
        if (q) quizzes[q.id] = q;
      }
      if (!leccion.diagramas || !leccion.diagramas.length) return;
      const diagramas = leccion.diagramas.map((d) => expandir(d, fallos)).filter(Boolean);
      total += diagramas.length;
      finales.push({ n, cap: bloque.n, capitulo: bloque.titulo, titulo: leccion.titulo, leccion: n, diagramas });
    });
    // El repaso del bloque: ejercicios que mezclan los temas de todo el bloque.
    sumarEjercicios(bloque.repaso && bloque.repaso.ejercicios);
  });
  if (fallos.length) {
    console.error("No se escribió nada:\n- " + fallos.join("\n- "));
    process.exit(1);
  }
  const destino = path.join(RAIZ, "cursos", "protegido", "data", slug + ".json");
  const salida = {
    curso: { slug, titulo: curso.titulo, nivel: curso.nivel, descripcion: curso.resumen, emoji: curso.emoji },
    finales,
    meta: { generado: "herramientas/curso-posiciones.js", posiciones: total },
  };
  // Solo los cursos que los traen: el archivo de los demás queda igual que antes.
  if (nEj) { salida.ejercicios = ejercicios; salida.meta.ejercicios = nEj; }
  if (Object.keys(quizzes).length) { salida.quizzes = quizzes; salida.meta.cuestionarios = Object.keys(quizzes).length; }
  fs.writeFileSync(destino, JSON.stringify(salida, null, 1) + "\n");
  console.log("cursos/protegido/data/" + slug + ".json · " + total + " posiciones en " + finales.length + " lecciones" +
              (nEj ? " · " + nEj + " ejercicios" : "") + (salida.quizzes ? " · " + salida.meta.cuestionarios + " cuestionarios" : ""));
}

main(process.argv[2] || "estrategia-en-el-final");

/*! rev bfb5bbb0d2d82f9f */
