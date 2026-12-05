/* ===== Las sesiones de entrenamiento de los libros de la plataforma =====
 *
 * Pedido del 4/12/2026: «de los libros que tenemos en la plataforma, diseña
 * planes de entrenamiento y asígnalos al profe Oscar, donde vengan ejercicios
 * para practicar, calentamientos, todo lo necesario para sesiones completas
 * por cada tema».
 *
 * Arma, para planes.html (y la clase en vivo, que los abre desde ahí), UNA
 * SESIÓN COMPLETA POR CADA TEMA de cada libro, siempre con el mismo guion:
 *
 *   1. Calentamiento     tres ejercicios fáciles para entrar en calor
 *   2. La idea           la lección del curso (en la pantalla del profesor),
 *                        lo que dice el libro y el ejemplo
 *   3. Práctica guiada   la clase los resuelve en voz alta
 *   4. Práctica sola     cada uno resuelve, con reloj, y después se corrige
 *   5. Juego temático    jugar la posición o con la idea del día
 *   6. Cierre y tarea    preguntas de cierre y qué mandar desde Tareas
 *
 * y, por libro, sesiones de repaso y un plan de entrenamiento por semanas
 * que dice qué sesión toca cada día.
 *
 * Los libros (la Academia ya tenía los de «Los cimientos del ajedrez», en
 * herramientas/los-cimientos-planes.js, y los finales y la táctica de la
 * semilla, en herramientas/planes-semilla.js):
 *
 *   Rompe el estancamiento, Ganar con poco, Ideas que ganan partidas
 *       material/<libro>/banco.js (ejemplos, 8 ejercicios por capítulo y 24 mixtos)
 *   Cambiar o no cambiar     material/cambiar-o-no-cambiar/banco.js
 *   Estrategia en el final   el curso y los finales de entreno/data/temas.json
 *   Partidas modelo, Desequilibrios de material, Una clase al día
 *       cursos/protegido/data/<curso>.json (ejercicios y preguntas del curso)
 *   Mide tu fuerza 1 a 10    material/mide-tu-fuerza(-N)/banco.js (18 temas, 3 niveles)
 *   Ponte a prueba           material/ponte-a-prueba/banco.js (por categoría)
 *   Los tres cuentos de Peonita   herramientas/libro-ninos/(peonita|trucos|rey).js
 *
 * NINGUNA POSICIÓN SE INVENTA ACÁ: todas salen de esos bancos, que ya están
 * comprobados con Stockfish o con chess.js, y cada FEN vuelve a pasar por la
 * misma validación que la clase en vivo (fenUsable de lib/planes-banco.js).
 * Los calentamientos (un mate en una, uno en dos y una táctica fácil) no se
 * repiten entre sesiones.
 *
 * El renglón de la lección del curso se numera como lo cuenta la clase en vivo
 * (`detallesDeLeccion()` de js/sesion.js: los <details> de primer nivel con
 * <summary>), y se busca por el TÍTULO en el HTML del curso, no por la
 * posición en el JSON: en «Partidas modelo» los exámenes son <details> entre
 * las lecciones, y contar a mano abriría la lección de al lado.
 *
 * Sale herramientas/planes/libros.sql y libros.json (no se commitean, como la
 * semilla). Se aplica con el profesor destino (PROFESOR_ID: el Profe Oscar) y
 * se puede correr las veces que haga falta: borra antes los suyos por la marca
 * « · LB», sin tocar los demás planes.
 *
 *   node herramientas/libros-planes.js
 *   node herramientas/verificar-libros-planes.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { RAIZ, Chess, fenUsable, aEspanol, lineaDesdeJugadas, turnoDe, chuletaDeDiagrama,
        recorta, posicion } = require("./lib/planes-banco");

/* Como la nota de lib/planes-banco.js, pero sin juntar los renglones: el guion
   y las preguntas de cierre se leen de a uno. */
function nota(titulo, texto) {
  let t = String(texto || "").split("\n").map((r) => r.replace(/[ \t]+/g, " ").trim()).join("\n")
    .replace(/\n{3,}/g, "\n\n").trim();
  if (t.length > 2000) t = t.slice(0, 1999).trimEnd() + "…";
  return { tipo: "nota", titulo: recorta(titulo, 200), nota: t };
}

// El Profe Oscar (profiles.full_name = «Profe Oscar», rol profesor).
const PROFESOR_ID = process.env.PROFESOR_ID || "30761e7a-cb28-49f2-ba55-4b89de9e41d3";
const MARCA = "· LB";

/* A quiénes se les siembra una copia propia (pedido del 5/12/2026: «también a
   los demás profes»). No se comparte la de Oscar: las academias son privadas,
   y «con todo el equipo docente» solo alcanza a quien comparte academia con
   él. Cada uno recibe las suyas a su nombre, en sus carpetas, y las puede
   editar. Quedan fuera las cuentas que no son de una persona (Campeones y
   Profe Prueba). Un profe nuevo se agrega aquí y se vuelve a correr el flujo
   «Planes de los libros». El SQL se arma con PROFESOR_ID y el cargador lo
   cambia por cada uno de estos. */
const PROFESORES = [
  { id: "30761e7a-cb28-49f2-ba55-4b89de9e41d3", nombre: "Profe Oscar" },
  { id: "286c667c-4f1f-4806-86ce-d3c70135e5f4", nombre: "Sebastián Mora" },
  { id: "b75434d8-aa51-43e7-9c49-4c7c3d632b37", nombre: "Edwin Urbina" },
  { id: "63a4a6fc-326a-4f41-a432-0b5d8720b3a3", nombre: "Felipe Fernández" },
  { id: "3b98d890-7e37-4926-a674-cdb91c8508dc", nombre: "Jean Quesada" },
  { id: "5627607b-3108-4c21-99b8-92d58e88c405", nombre: "Juan José Picado" },
  { id: "324261a2-c194-46f8-a3fc-653cb7a60bbe", nombre: "Karina Rojas" },
  { id: "fe29d06d-1599-42f2-bda5-228660f2fcfb", nombre: "María Herrera" },
  { id: "77f97916-d7b4-488b-81f6-d8fd28348f9a", nombre: "Pamela Salas" },
  { id: "50ffa0f3-6146-4e81-a5c5-7a6bb118add8", nombre: "Profe Keisy" },
  { id: "60068d56-2619-4690-8c7f-f1872cec9b2f", nombre: "Ronaldo Valverde" },
  { id: "f9e571ec-d7d7-4b4f-a048-0504e7a3c9a5", nombre: "Shane Sequeira" },
];
const LETRAS = "ABCD";

// ------------------------------------------------------------------ lectura

const leerJSON = (p) => JSON.parse(fs.readFileSync(path.join(RAIZ, p), "utf8"));
function leerBanco(p) {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(RAIZ, p), "utf8"), { window });
  return window;
}

/* Las lecciones como las numera la clase en vivo: los <details> de primer
   nivel que tienen <summary>, fuera de .cp-repaso (solo en Los cimientos). */
const indicesPorCurso = {};
function leccionesDelHTML(slug) {
  if (indicesPorCurso[slug]) return indicesPorCurso[slug];
  const html = fs.readFileSync(path.join(RAIZ, "cursos", "protegido", slug + ".html"), "utf8");
  const re = /<details\b[^>]*>|<\/details>/gi;
  const titulos = [];
  let prof = 0, m;
  while ((m = re.exec(html))) {
    if (m[0][1] === "/") { prof -= 1; continue; }
    if (prof === 0) {
      const resto = html.slice(re.lastIndex, re.lastIndex + 2000);
      const s = /^\s*<summary\b[^>]*>([\s\S]*?)<\/summary>/i.exec(resto);
      // «Partidas modelo» le suma los jugadores en un <span class="cp-sum">: no es parte del título.
      if (s) titulos.push(s[1].replace(/<span class="cp-sum">[\s\S]*?<\/span>/g, "").replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ").trim());
    }
    prof += 1;
  }
  indicesPorCurso[slug] = titulos;
  return titulos;
}
const normal = (t) => String(t).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/^\d+\.\s*/, "").replace(/[^a-z0-9ñ]+/g, " ").trim();
const sinLeccion = [];
function renglonLeccion(slug, titulo, nombreCurso) {
  const lista = leccionesDelHTML(slug);
  const buscado = normal(titulo);
  const i = lista.findIndex((t) => normal(t) === buscado);
  if (i < 0) { sinLeccion.push(slug + ": " + titulo); return null; }
  return { tipo: "leccion", titulo: recorta("Lección " + (i + 1) + " del curso «" + nombreCurso + "»: " + titulo, 200),
           curso: slug, leccion: i };
}

// ------------------------------------------------------------- los planes

const planes = [];
function plan(titulo, notas, items) {
  const buenos = items.filter(Boolean);
  if (!buenos.some((it) => it.tipo === "posicion")) return;   // una sesión sin tablero no se siembra
  planes.push({ titulo: recorta(titulo + " " + MARCA, 200), notas: recorta(notas, 4000),
                items: buenos.map((it, i) => Object.assign({ orden: i }, it)) });
}

const dos = (n) => String(n).padStart(2, "0");
const juegan = (fen) => turnoDe(fen);

/* La chuleta de un ejercicio de los bancos de los libros (Rompe, Ganar,
   Ideas, Mide tu fuerza): la línea ya viene en notación española. */
const chuletaBanco = (x) => recorta([juegan(x.fen), x.ultima ? "el rival acaba de jugar " + x.ultima : "",
  "Solución: " + (x.linea || x.primera), x.explica || ""].filter(Boolean).join(" · "), 500);
const pos = (titulo, x) => posicion(titulo, x.fen, chuletaBanco(x));

/* El guion, igual en todas: así el profesor sabe dónde está en cualquier plan. */
function guion(objetivo, minutos) {
  const m = Object.assign({ cal: 10, idea: 15, guiada: 20, sola: 25, juego: 15, cierre: 5 }, minutos || {});
  const total = Object.values(m).reduce((a, b) => a + b, 0);
  return nota("Guion de la sesión (" + total + " min)",
    "Objetivo: " + objetivo + "\n" +
    "1. Calentamiento · " + m.cal + " min\n2. La idea · " + m.idea + " min\n3. Práctica guiada · " + m.guiada +
    " min\n4. Práctica individual · " + m.sola + " min\n5. Juego temático · " + m.juego + " min\n6. Cierre y tarea · " +
    m.cierre + " min\nLa solución de cada posición va en su renglón: solo la ves tú.");
}
const N_CAL = nota("1. Calentamiento",
  "Tres posiciones rápidas para entrar en calor (un mate en una, un mate en dos y una táctica fácil): un minuto cada una, la primera mano levantada contesta. " +
  "No son del tema de hoy: sirven para que la cabeza arranque calculando.");
const N_GUIADA = nota("3. Práctica guiada",
  "La clase las resuelve en voz alta: primero qué idea del tema ve, después la jugada, y la línea entera en el tablero. " +
  "Si nadie la ve, la pista es preguntar qué cambió con la última jugada del rival.");
const N_SOLA = nota("4. Práctica individual",
  "Cada uno solo y en silencio: anota su jugada (o la contesta en el tablero con «Preguntar»). Unos cuatro minutos por " +
  "posición. Al final se corrigen todas juntas y cada uno se pone su nota.");

/* El calentamiento: un mate en una, un mate en dos (los mates de
   Entrenamiento, entreno/data/mates.json, saltándose los seis primeros de cada
   uno, que ya usa la semilla) y una táctica del nivel 1 de «Mide tu fuerza»
   (los diez tomos, alternando los temas). Ninguno se repite entre sesiones.
   Las sesiones de «Mide tu fuerza» se arman PRIMERO, para que sus tests
   tengan sus posiciones antes de que los calentamientos tomen las suyas. */
let MIDE = null;
function cargarMide() {
  if (MIDE) return MIDE;
  MIDE = [];
  for (let v = 1; v <= 10; v++) {
    const w = leerBanco("material/mide-tu-fuerza" + (v === 1 ? "" : "-" + v) + "/banco.js");
    const meta = w.MIDE_TU_FUERZA;
    const temas = {};
    meta.TEMAS.forEach((t) => { temas[t.id] = t; });
    w.MIDE_TU_FUERZA_ITEMS.forEach((x) => MIDE.push(Object.assign({ volumen: v, temaInfo: temas[x.tema] }, x)));
  }
  return MIDE;
}
const usados = new Set();
let colaCal = null, colaMates = null;
function calentamiento() {
  if (!colaCal) {
    const nivel1 = cargarMide().filter((x) => x.nivel === 1).sort((a, b) => a.rating - b.rating);
    const porTema = {};
    nivel1.forEach((x) => { (porTema[x.tema] = porTema[x.tema] || []).push(x); });
    colaCal = [];
    const listas = Object.values(porTema);
    for (let i = 0; listas.some((l) => i < l.length); i++) listas.forEach((l) => { if (l[i]) colaCal.push(l[i]); });
    const mates = leerJSON("entreno/data/mates.json");
    colaMates = {};
    ["mate1", "mate2"].forEach((k) => { colaMates[k] = mates.filter((p) => p.category === k).slice(6); });
  }
  const out = [];
  [["mate1", "Mate en 1"], ["mate2", "Mate en 2"]].forEach(([k, nombre]) => {
    while (colaMates[k].length) {
      const p = colaMates[k].shift();
      if (!fenUsable(p.fen)) continue;
      out.push(posicion("Calentamiento " + (out.length + 1) + " · " + nombre, p.fen,
        juegan(p.fen) + " · Solución: " + (p.solution || []).map(aEspanol).join(" ")));
      break;
    }
  });
  while (colaCal.length) {
    const x = colaCal.shift();
    if (usados.has(x.id) || !fenUsable(x.fen)) continue;
    usados.add(x.id);
    out.push(posicion("Calentamiento " + (out.length + 1) + " · " + x.temaInfo.nombre, x.fen, chuletaBanco(x)));
    break;
  }
  return out;
}

/* Lichess, por tema (entreno/data/temas.json), sin repetir: lo que no trae un
   libro para la práctica individual. */
let TEMAS = null;
function deLichess(key, cuantos) {
  if (!TEMAS) TEMAS = leerJSON("entreno/data/temas.json");
  const ids = (TEMAS.themes && TEMAS.themes[key]) || [];
  const lista = ids.map((id) => Object.assign({ id }, TEMAS.puzzles[id]))
    .filter((p) => p && p.fen && !usados.has("li-" + p.id))
    .sort((a, b) => (a.rating || 9999) - (b.rating || 9999));
  const out = [];
  for (const p of lista) {
    if (out.length >= cuantos) break;
    if (!fenUsable(p.fen)) continue;
    usados.add("li-" + p.id);
    out.push(p);
  }
  return out;
}
const renglonLichess = (p, titulo) => posicion(titulo + " (dificultad " + p.rating + ")", p.fen,
  juegan(p.fen) + " · Solución: " + (p.solution || []).map(aEspanol).join(" "));

/* De «Mide tu fuerza» por tema y nivel, sin repetir. */
function deMide(tema, nivel, cuantos) {
  const out = [];
  for (const x of cargarMide()) {
    if (out.length >= cuantos) break;
    if (x.tema !== tema || x.nivel !== nivel || usados.has(x.id) || !fenUsable(x.fen)) continue;
    usados.add(x.id);
    out.push(x);
  }
  return out;
}

// ============================================ LIBROS CON BANCO POR CAPÍTULO

/* Rompe el estancamiento, Ganar con poco e Ideas que ganan partidas tienen la
   misma forma: un ejemplo por lección (el del curso), ocho ejercicios por
   capítulo y 24 mixtos. */
const IDEA_A_LICHESS = {
  concentracion: "kingsideAttack", h7: "kingsideAttack", demolicion: "sacrifice", mayores: "kingsideAttack",
  octava: "backRankMate", patrones: "mateIn2", reycentro: "exposedKing", f7: "attackingF2F7",
  desarrollo: "opening", extraccion: "attraction", opuestos: "queensideAttack", defensa: "defensiveMove",
  septima: "rookEndgame", caballo: "knightEndgame", alfil: "bishopEndgame", dama: "queenEndgame",
  atrapada: "trappedPiece", calidad: "sacrifice", pasado: "advancedPawn", coronar: "promotion",
  ruptura: "pawnEndgame", peonsac: "sacrifice", peones: "pawnEndgame", detener: "defensiveMove",
  desviacion: "deflection", defensor: "capturingDefender", interferencia: "interference", clavada: "pin",
  despeje: "clearance", rayosx: "xRayAttack", torres: "rookEndgame", alfiles: "bishopEndgame",
  alfilcaballo: "bishopEndgame", damas: "queenEndgame", zugzwang: "zugzwang",
};

function libroConBanco(cfg) {
  const curso = leerJSON("herramientas/cursos/" + cfg.slug + ".json");
  const w = leerBanco("material/" + cfg.slug + "/banco.js");
  const items = w[cfg.items];
  const corto = cfg.corto;
  const temasDelLibro = [];
  let n = 0;

  curso.bloques.forEach((bloque) => {
    const conEjemplo = bloque.lecciones.filter((l) => (l.diagramas || []).length);
    const ejCap = items.filter((x) => x.uso === "ejercicio" && x.capitulo === bloque.n);
    bloque.lecciones.forEach((l) => {
      n += 1;
      if (!(l.diagramas || []).length) return;   // «Tu propio método», «Las partidas del libro»: sin tablero
      const j = conEjemplo.indexOf(l);
      // La práctica guiada: los ejercicios del capítulo con la idea de esta
      // lección primero, y el resto repartido entre las lecciones del capítulo.
      const propios = ejCap.filter((x) => x.tema && x.tema === l.tema && !usados.has(x.id));
      const resto = ejCap.filter((x, i) => i % conEjemplo.length === j % ejCap.length && !usados.has(x.id));
      const guiada = [...propios, ...resto].filter((x, i, a) => a.indexOf(x) === i).slice(0, 3);
      if (guiada.length < 2) {
        ejCap.forEach((x) => { if (guiada.length < 2 && !guiada.includes(x)) guiada.push(x); });
      }
      guiada.forEach((x) => usados.add(x.id));
      // La individual: del mismo tema en Lichess.
      const key = IDEA_A_LICHESS[l.tema] || l.tema;
      const sola = deLichess(key, 4);

      const ejemplo = l.diagramas[0];
      const lec = renglonLeccion(cfg.slug, l.titulo, curso.titulo);
      const sesion = [
        guion(l.resumen),
        N_CAL, ...calentamiento(),
        nota("2. La idea", l.resumen + "\n\n" + recorta((l.parrafos || [])[0] || "", 900)),
        lec,
        ...l.diagramas.slice(0, 2).map((d, i) => {
          const delLibro = items.find((x) => x.uso === "ejemplo" && x.fen === d.fen);
          return posicion("Ejemplo" + (i ? " " + (i + 1) : "") + " (del curso)", d.fen,
            recorta([d.pregunta, delLibro ? "Solución: " + delLibro.linea : chuletaDeDiagrama(d), delLibro && delLibro.explica].filter(Boolean).join(" · "), 500));
        }),
        N_GUIADA, ...guiada.map((x, i) => pos("Guiada " + (i + 1), x)),
        N_SOLA, ...sola.map((p, i) => renglonLichess(p, "Individual " + (i + 1))),
        nota("5. Juego temático",
          "Por parejas, desde el ejemplo de hoy: cada uno la juega una vez con cada color (10 minutos por partida). " +
          "Gana un punto extra quien aplique la idea del día y la explique al terminar."),
        nota("6. Cierre y tarea",
          "Pregunta de cierre: que cada uno explique con sus palabras la idea de hoy (la respuesta: " + l.resumen + ")\n" +
          "Tarea (desde Tareas): «Estudiar la lección» " + (lec ? lec.leccion + 1 : n) + " del curso «" + curso.titulo +
          "» y los ejercicios del capítulo " + bloque.n + " del libro. Para las partidas de la semana: " + (l.practica || "")),
      ];
      temasDelLibro.push({ n, titulo: l.titulo, bloque: bloque.titulo });
      plan(corto + " · " + dos(n) + ". " + l.titulo,
        "Sesión completa del libro «" + curso.titulo + "», capítulo " + bloque.n + " (" + bloque.titulo + "). " +
        "Los ejemplos y la práctica guiada son del libro; la individual, de la base abierta de Lichess; el calentamiento, " +
        "de «Mide tu fuerza». Todo comprobado con Stockfish.", sesion);
    });
  });

  // El repaso: los 24 mixtos, en tres sesiones de ocho.
  const mixtos = items.filter((x) => x.uso === "mixto");
  for (let r = 0; r < 3; r++) {
    const trozo = mixtos.slice(r * 8, r * 8 + 8);
    if (trozo.length < 4) break;
    plan(corto + " · Repaso " + (r + 1), "Repaso del libro «" + curso.titulo + "» con sus ejercicios mixtos.", [
      guion("repasar todo el libro sin saber de qué tema es cada posición", { idea: 5, guiada: 15, sola: 40, juego: 15, cierre: 5 }),
      N_CAL, ...calentamiento(),
      nota("2. Cómo se da", "Ejercicios mixtos: no se dice de qué capítulo es cada uno. Primero que reconozcan la idea, " +
        "después que la calculen."),
      N_GUIADA, ...trozo.slice(0, 2).map((x, i) => pos("Guiada " + (i + 1), x)),
      N_SOLA, ...trozo.slice(2).map((x, i) => pos("Individual " + (i + 1), x)),
      nota("5. Juego temático", "Partidas de 15 minutos con 10 segundos. Al terminar, cada uno busca en su partida un momento " +
        "en el que servía alguna idea del libro."),
      nota("6. Cierre y tarea", "Quien falló más de tres vuelve a los capítulos de esas ideas. Tarea: los mixtos del libro que no se vieron hoy."),
    ]);
  }

  planEntrenamiento(corto, curso.titulo, temasDelLibro.map((t) => corto + " · " + dos(t.n) + ". " + t.titulo),
    [1, 2, 3].map((r) => corto + " · Repaso " + r));
}

/* El plan de entrenamiento: dos sesiones por semana, en orden, con un repaso
   cada tanto. Es un plan de notas (no tiene tablero): dice qué sesión dar. */
function planEntrenamiento(corto, titulo, sesiones, repasos) {
  const semanas = [];
  let s = 0, r = 0, semana = 0;
  const cadaCuantas = Math.max(3, Math.ceil(sesiones.length / 2 / Math.max(1, repasos.length)));
  while (s < sesiones.length) {
    semana += 1;
    const esta = sesiones.slice(s, s + 2);
    s += 2;
    let texto = "Sesión 1: «" + esta[0] + "»" + (esta[1] ? ".\nSesión 2: «" + esta[1] + "»." : ".");
    if (semana % cadaCuantas === 0 && r < repasos.length - 1) {
      texto += "\nAl final de la semana: «" + repasos[r] + "».";
      r += 1;
    }
    semanas.push(nota("Semana " + semana, texto));
  }
  while (r < repasos.length) {
    semana += 1;
    semanas.push(nota("Semana " + semana + ": repaso", "«" + repasos[r] + "». Quien saque menos de la mitad vuelve a los temas que falló."));
    r += 1;
  }
  semanas.unshift(nota("Cómo usar este plan",
    "Dos sesiones por semana de unos 90 minutos. Cada sesión es un plan aparte (búscalo por su título en tus planes) y " +
    "trae calentamiento, la idea, práctica guiada, práctica individual, juego temático y la tarea. Para un grupo más " +
    "lento, una sesión por semana. Son " + semana + " semanas."));
  planes.push({
    titulo: recorta(corto + " · Plan de entrenamiento de " + semana + " semanas " + MARCA, 200),
    notas: recorta("Plan de entrenamiento del libro «" + titulo + "».", 4000),
    items: semanas.map((it, i) => Object.assign({ orden: i }, it)),
  });
}

// ===================================================== CAMBIAR O NO CAMBIAR

function cambiarONoCambiar() {
  const slug = "cambiar-o-no-cambiar";
  const curso = leerJSON("herramientas/cursos/" + slug + ".json");
  const w = leerBanco("material/" + slug + "/banco.js");
  const ejercicios = w.CAMBIAR_O_NO_CAMBIAR_EJERCICIOS;
  const data = leerJSON("cursos/protegido/data/" + slug + ".json");
  const porLeccion = {};
  data.finales.forEach((f) => { porLeccion[f.leccion] = f.diagramas || []; });
  const lecciones = curso.bloques.flatMap((b) => b.lecciones.map((l) => ({ l, b })));
  const nombres = [];
  let e = 0;
  lecciones.forEach(({ l, b }, i) => {
    const n = i + 1;
    const diags = porLeccion[n] || [];
    if (!diags.length) return;
    const lec = renglonLeccion(slug, l.titulo, curso.titulo);
    // Los 22 ejercicios del libro, de a uno por sesión (los que sobran, a los repasos).
    const ej = ejercicios[e % ejercicios.length]; e += 1;
    const sola = deLichess(["sacrifice", "pawnEndgame", "rookEndgame", "bishopEndgame", "knightEndgame", "defensiveMove"][i % 6], 3);
    const sesion = [
      guion(l.resumen),
      N_CAL, ...calentamiento(),
      nota("2. La idea", l.resumen + "\n\n" + recorta((l.parrafos || [])[0] || "", 900)),
      lec,
      ...diags.slice(0, 2).map((d, k) => posicion("Ejemplo " + (k + 1) + " (partida del libro)", d.fen,
        recorta(d.titulo + " · " + chuletaDeDiagrama(d), 500))),
      N_GUIADA,
      ...diags.slice(2, 4).map((d, k) => posicion("Guiada " + (k + 1), d.fen, recorta(d.titulo + " · " + chuletaDeDiagrama(d), 500))),
      posicion("Guiada · ejercicio del libro", ej.fen, recorta(ej.pregunta + " · Solución: " + ej.linea + " · " + (ej.explica || ""), 500)),
      ...deLichess(["pawnEndgame", "rookEndgame", "bishopEndgame", "knightEndgame"][i % 4], Math.max(0, 2 - diags.slice(2, 4).length))
        .map((p, k) => renglonLichess(p, "Guiada " + (diags.slice(2, 4).length + k + 1) + " · final para cambiar")),
      N_SOLA, ...sola.map((p, k) => renglonLichess(p, "Individual " + (k + 1))),
      nota("5. Juego temático",
        "Desde el ejemplo 1, por parejas y con colores cambiados. Regla del día: antes de cada cambio de piezas, " +
        "el que cambia dice en voz alta qué gana con el cambio (una casilla, una estructura, un final mejor)."),
      nota("6. Cierre y tarea", "Pregunta de cierre: ¿cuándo te conviene cambiar y cuándo no, en lo que vimos hoy?\n" +
        "Tarea: «Estudiar la lección» " + (lec ? lec.leccion + 1 : n) + " del curso. Para las partidas de la semana: " + (l.practica || "")),
    ];
    const t = "Cambiar · " + dos(n) + ". " + l.titulo;
    nombres.push(t);
    plan(t, "Sesión completa del libro «Cambiar o no cambiar», capítulo " + b.n + " (" + b.titulo + "). Las partidas y los " +
      "ejercicios son los del libro, comprobados con Stockfish 17.", sesion);
  });
  // Repaso: los ejercicios del libro, de ocho en ocho.
  const repasos = [];
  for (let r = 0; r * 8 < ejercicios.length; r++) {
    const trozo = ejercicios.slice(r * 8, r * 8 + 8);
    const t = "Cambiar · Repaso " + (r + 1);
    repasos.push(t);
    plan(t, "Repaso con los ejercicios de «Cambiar o no cambiar».", [
      guion("decidir cambios en posiciones de partidas reales", { idea: 5, guiada: 15, sola: 40 }),
      N_CAL, ...calentamiento(),
      nota("2. Cómo se da", "Los ejercicios del libro, sin decir de qué capítulo son. En cada uno, antes de la jugada, " +
        "que digan qué cambio se ofrece y qué queda en el tablero después."),
      N_GUIADA, ...trozo.slice(0, 2).map((x, k) => posicion("Guiada " + (k + 1), x.fen,
        recorta(x.pregunta + " · Solución: " + x.linea + " · " + (x.explica || ""), 500))),
      N_SOLA, ...trozo.slice(2).map((x, k) => posicion("Individual " + (k + 1), x.fen,
        recorta(x.pregunta + " · Solución: " + x.linea + " · " + (x.explica || ""), 500))),
      nota("5. Juego temático", "Partidas de 15 minutos. Se anota cada cambio de piezas y al final se discute si convenía."),
      nota("6. Cierre y tarea", "Tarea: repasar en el libro los capítulos de los ejercicios que fallaste."),
    ]);
  }
  planEntrenamiento("Cambiar", "Cambiar o no cambiar", nombres, repasos);
}

// ==================================================== ESTRATEGIA EN EL FINAL

function estrategiaEnElFinal() {
  const slug = "estrategia-en-el-final";
  const curso = leerJSON("herramientas/cursos/" + slug + ".json");
  const data = leerJSON("cursos/protegido/data/" + slug + ".json");
  const porTitulo = {};
  data.finales.forEach((f) => { porTitulo[normal(f.titulo)] = f.diagramas || []; });
  const TEMA = ["pawnEndgame", "pawnEndgame", "rookEndgame", "zugzwang"];   // por bloque
  const GUIA = ["pawnEndgame", "advancedPawn", "bishopEndgame", "rookEndgame"];
  const nombres = [];
  let n = 0;
  curso.bloques.forEach((b, bi) => b.lecciones.forEach((l) => {
    n += 1;
    const lec = renglonLeccion(slug, l.titulo, curso.titulo);
    const diags = porTitulo[normal(l.titulo)] || [];
    const guiada = deLichess(GUIA[bi], 3);
    const sola = deLichess(TEMA[bi], 4);
    const t = "Estrategia final · " + dos(n) + ". " + l.titulo;
    nombres.push(t);
    plan(t, "Sesión completa del libro «Estrategia en el final», bloque " + b.n + " (" + b.titulo + "). Los ejemplos son " +
      "los del curso; la práctica, finales de la base abierta de Lichess.", [
      guion(l.resumen),
      N_CAL, ...calentamiento(),
      nota("2. La idea", l.resumen + "\n\n" + recorta((l.parrafos || [])[0] || "", 900)),
      lec,
      ...diags.slice(0, 2).map((d, k) => posicion("Ejemplo " + (k + 1) + " (del curso)", d.fen, recorta(d.titulo + " · " + chuletaDeDiagrama(d), 500))),
      N_GUIADA, ...guiada.map((p, k) => renglonLichess(p, "Guiada " + (k + 1))),
      N_SOLA, ...sola.map((p, k) => renglonLichess(p, "Individual " + (k + 1))),
      nota("5. Juego temático", "Final a jugar: desde una de las posiciones de la práctica, por parejas, con colores cambiados " +
        "y 10 minutos por lado. Antes de mover, cada uno dice cuál es el plan del final (el rey, el peón, la casilla)."),
      nota("6. Cierre y tarea", "Pregunta de cierre: ¿cuál es la regla del final de hoy, en una frase?\nTarea: «Estudiar la " +
        "lección» " + (lec ? lec.leccion + 1 : n) + " del curso. Para las partidas de la semana: " + (l.practica || "")),
    ]);
  }));
  planEntrenamiento("Estrategia final", "Estrategia en el final", nombres, []);
}

// =========================== CURSOS CON EJERCICIOS Y PREGUNTAS EN SU JSON

/* La solución entra entera hasta doce jugadas sueltas; las líneas de más
   (hay finales de «Una clase al día» de cuarenta) siguen en el curso. Y la
   pregunta se acorta ANTES de juntar: si el tope de 500 cortara, cortaría la
   explicación, nunca la solución que el profesor lee en voz alta. */
const solucionDe = (x) => {
  const s = x.solucion || [];
  return lineaDesdeJugadas(x.fen, s.slice(0, 12)) + (s.length > 12 ? " · (la línea sigue en el curso)" : "");
};
// Un ejercicio de evaluar (sin jugadas) no tiene «Solución»: su respuesta es la explicación.
const chuletaCurso = (x) => recorta([recorta(x.pregunta || "", 220),
  (x.solucion || []).length ? "Solución: " + solucionDe(x) : "Respuesta:", x.explicacion].filter(Boolean).join(" · "), 500);
const preguntasQuiz = (q) => (q && q.preguntas ? q.preguntas.map((p, i) =>
  (i + 1) + ". " + p.pregunta + " → " + LETRAS[p.correcta] + ") " + p.opciones[p.correcta]).join("\n") : "");

/* Partidas modelo y Desequilibrios de material: cada lección trae sus
   partidas, su cuestionario, y los ejercicios están ligados por partida. */
function cursoConPartidas(slug, corto, temaSola) {
  const data = leerJSON("cursos/protegido/data/" + slug + ".json");
  const curso = data.curso;
  const ejercicios = Object.values(data.ejercicios);
  const nombres = [];
  const sobrantes = new Set(ejercicios.map((x) => x.id));
  curso.lecciones.forEach((l, i) => {
    const lec = renglonLeccion(slug, l.titulo, curso.titulo);
    const propios = ejercicios.filter((x) => (l.partidas || []).includes(x.partida) ||
      (x.quiz && x.quiz === l.quiz));
    propios.forEach((x) => sobrantes.delete(x.id));
    // Las posiciones de la partida modelo: el momento clave de la primera.
    const partida = data.partidas[(l.partidas || [])[0]];
    const clave = partida && (partida.moves || []).find((m) => m.clave || m.comentario_largo) || null;
    const sola = deLichess(temaSola[i % temaSola.length], 4);
    const t = corto + " · " + dos(l.n || i + 1) + ". " + l.titulo;
    const guiadas = propios.slice(0, 4).map((x, k) => posicion("Guiada " + (k + 1) + " · " + (x.titulo || ""), x.fen, chuletaCurso(x)));
    if (guiadas.length < 3) {
      const n0 = guiadas.length;
      guiadas.push(...deLichess(temaSola[(i + 1) % temaSola.length], 3 - n0).map((p, k) => renglonLichess(p, "Guiada " + (n0 + k + 1))));
    }
    nombres.push(t);
    plan(t, "Sesión completa del curso «" + curso.titulo + "»" + (partida ? ", con la partida " + partida.blancas + " – " +
      partida.negras + " (" + partida.evento + ")" : "") + ". Los ejercicios son los del curso; la práctica individual, de Lichess.", [
      guion(l.objetivo || l.titulo),
      N_CAL, ...calentamiento(),
      nota("2. La idea", recorta((l.idea || "") + "\n\n" + (l.objetivo || ""), 1500)),
      lec,
      clave ? posicion("Ejemplo: momento clave de la partida", clave.fen, recorta("Después de " + aEspanol(clave.san) + " · " +
        (clave.comentario || clave.comentario_largo || ""), 500)) : null,
      N_GUIADA, ...guiadas,
      N_SOLA, ...sola.map((p, k) => renglonLichess(p, "Individual " + (k + 1))),
      nota("5. Juego temático", "Por parejas, desde la posición de la partida modelo que el profesor elija en la lección: se " +
        "juega con colores cambiados y se compara con lo que hizo el maestro." + (l.practica ? " " + l.practica : "")),
      nota("6. Cierre y tarea (preguntas con la respuesta)", (preguntasQuiz(data.quizzes[l.quiz]) ||
        "¿Qué principio de la partida de hoy te llevas?").slice(0, 1700) + "\nTarea: «Estudiar la lección» " +
        (lec ? lec.leccion + 1 : i + 1) + " del curso «" + curso.titulo + "»."),
    ]);
  });
  // Los ejercicios de examen que no quedaron en ninguna lección, al repaso.
  const repasos = [];
  const resto = ejercicios.filter((x) => sobrantes.has(x.id));
  for (let r = 0; r * 8 < resto.length && r < 4; r++) {
    const trozo = resto.slice(r * 8, r * 8 + 8);
    if (trozo.length < 4) break;
    const t = corto + " · Repaso " + (r + 1);
    repasos.push(t);
    plan(t, "Repaso del curso «" + curso.titulo + "» con los ejercicios de sus exámenes.", [
      guion("aplicar los principios del curso en posiciones nuevas", { idea: 5, guiada: 15, sola: 40 }),
      N_CAL, ...calentamiento(),
      nota("2. Cómo se da", "Posiciones de los exámenes del curso, mezcladas: primero que digan qué principio está en juego, " +
        "después la jugada."),
      N_GUIADA, ...trozo.slice(0, 2).map((x, k) => posicion("Guiada " + (k + 1), x.fen, chuletaCurso(x))),
      N_SOLA, ...trozo.slice(2).map((x, k) => posicion("Individual " + (k + 1), x.fen, chuletaCurso(x))),
      nota("5. Juego temático", "Partidas de 15 minutos con 10 segundos; al terminar, cada uno señala qué principio del curso apareció."),
      nota("6. Cierre y tarea", "Tarea: el examen del curso (desde Exámenes, «por curso»)."),
    ]);
  }
  planEntrenamiento(corto, curso.titulo, nombres, repasos);
}

/* Una clase al día: 360 clases en 12 bloques, con 411 ejercicios sueltos. Una
   sesión por bloque (el tema), con los ejercicios de sus clases. */
function unaClaseAlDia() {
  const slug = "una-clase-al-dia";
  const data = leerJSON("cursos/protegido/data/" + slug + ".json");
  const curso = data.curso;
  const nombres = [];
  curso.bloques.forEach((b) => {
    const ejercicios = [];
    let primera = null;
    b.lecciones.forEach((l) => {
      const x = leerJSON("cursos/protegido/data/" + slug + "/" + l.archivo + ".json");
      const lista = Array.isArray(x.ejercicios) ? x.ejercicios : Object.values(x.ejercicios || {});
      if (!primera && !/^test/i.test(l.titulo)) primera = l;
      lista.forEach((e) => ejercicios.push(Object.assign({ clase: l }, e)));
    });
    const buenos = ejercicios.filter((e) => e.fen && fenUsable(e.fen) && (e.solucion || []).length);
    // Por partes de diez: un bloque de 70 ejercicios da varias sesiones.
    const partes = Math.max(1, Math.min(4, Math.floor(buenos.length / 10)));
    for (let p = 0; p < partes; p++) {
      const trozo = buenos.slice(p * 10, p * 10 + 10);
      if (trozo.length < 4) break;
      const lecc = trozo[0].clase;
      const lec = renglonLeccion(slug, lecc.titulo, curso.titulo);
      const t = "Una clase al día · " + dos(b.n) + ". " + b.titulo + (partes > 1 ? " (" + (p + 1) + ")" : "");
      nombres.push(t);
      plan(t, "Sesión del curso «Una clase al día» (MI Ángel Martín), bloque " + b.n + ": " + b.desc, [
        guion(b.desc),
        N_CAL, ...calentamiento(),
        nota("2. La idea", b.desc + " Abre la clase del curso (abajo) y muestra sus partidas en la pantalla."),
        lec,
        N_GUIADA, ...trozo.slice(0, 4).map((x, k) => posicion("Guiada " + (k + 1) + " · clase " + x.clase.clase, x.fen, chuletaCurso(x))),
        N_SOLA, ...trozo.slice(4).map((x, k) => posicion("Individual " + (k + 1) + " · clase " + x.clase.clase, x.fen, chuletaCurso(x))),
        nota("5. Juego temático", "Partidas de 15 minutos con 10 segundos buscando el tema del bloque: «" + b.titulo + "»."),
        nota("6. Cierre y tarea", "Pregunta de cierre: ¿en cuál de tus partidas recientes apareció este tema?\nTarea: leer dos " +
          "clases del bloque " + b.n + " en el curso («Estudiar la lección» desde Tareas)."),
      ]);
    }
  });
  planEntrenamiento("Una clase al día", "Una clase al día", nombres, []);
}

// ============================================================ MIDE TU FUERZA

/* 18 temas en tres niveles, con 3.600 posiciones en diez tomos: una sesión
   por tema y nivel. Los temas de los tomos 7 a 10 (mate en dos, mate en tres,
   el sacrificio) entran también. */
function mideTuFuerza() {
  const todos = cargarMide();
  const temas = new Map();
  todos.forEach((x) => { if (!temas.has(x.tema)) temas.set(x.tema, x.temaInfo); });
  const meta = leerBanco("material/mide-tu-fuerza/banco.js").MIDE_TU_FUERZA;
  const porNivel = { 1: [], 2: [], 3: [] };
  for (const nivel of [1, 2, 3]) {
    const N = meta.NIVELES[nivel - 1];
    for (const [id, t] of temas) {
      const ejemplos = deMide(id, nivel, 2);
      const guiada = deMide(id, nivel, 4);
      const test = deMide(id, nivel, 8);
      if (test.length < 8) continue;
      const tt = "Mide tu fuerza N" + nivel + " · " + t.nombre;
      porNivel[nivel].push(tt);
      plan(tt, "Sesión de táctica del libro «Mide tu fuerza» (" + N.nombre.toLowerCase() + ", Elo " + N.rating + "). " +
        "Todas las posiciones son del libro (base abierta de Lichess, comprobadas con Stockfish).", [
        guion(t.nombre + ": " + t.idea, { idea: 10, guiada: 20, sola: 30, juego: 15 }),
        N_CAL, ...calentamiento(),
        nota("2. La idea", t.idea + "\nCómo buscarlo: " + t.pista),
        ...ejemplos.map((x, i) => pos("Ejemplo " + (i + 1), x)),
        N_GUIADA, ...guiada.map((x, i) => pos("Guiada " + (i + 1), x)),
        nota("4. Práctica individual: un test del libro",
          "Ocho posiciones, como un test de «Mide tu fuerza»: cada buena vale 5 puntos (40 en total). Tiempo: unos " +
          Math.round(N.minutos * 0.8) + " minutos. Que anoten la jugada y la línea; al corregir, se cuentan los puntos."),
        ...test.map((x, i) => pos("Test " + (i + 1), x)),
        nota("5. Juego temático", "Partidas rápidas (10 minutos) a la caza del tema: un punto extra para quien gane con " +
          t.nombre.toLowerCase() + " y lo enseñe al final."),
        nota("6. Cierre y tarea", "Quien sacó 30 o más de 40 pasa al nivel siguiente de este tema; quien no, repite con otro tomo.\n" +
          "Tarea: un test de «Mide tu fuerza» desde Exámenes (fuente «Mide tu fuerza», tema " + t.nombre + ", " +
          N.nombre.toLowerCase() + ")."),
      ]);
    }
    planEntrenamiento("Mide tu fuerza N" + nivel, "Mide tu fuerza, " + N.nombre.toLowerCase(), porNivel[nivel], []);
  }
}

// ============================================================ PONTE A PRUEBA

function ponteAPrueba() {
  const w = leerBanco("material/ponte-a-prueba/banco.js");
  const meta = w.LIBRO_EXAMEN;
  const items = w.LIBRO_EXAMEN_ITEMS;
  const nombres = [];
  const ya = new Set();
  const chuleta = (x) => recorta(juegan(x.fen) + (x.ultima ? " · el rival acaba de jugar " + x.ultima : "") +
    " · ¿Cómo queda? " + meta.EVALUACION_CORTA[x.evaluacion.correcta] + " · Opciones: " + x.jugada.opciones.join(", ") +
    " · Buena: " + x.jugada.opciones[x.jugada.correcta] + " · " + (x.linea || ""), 500);
  meta.CATEGORIAS.forEach((c) => {
    const lista = items.filter((x) => (x.categorias || []).includes(c.id) && !ya.has(x.id) && fenUsable(x.fen))
      .sort((a, b) => a.rating - b.rating).slice(0, 12);
    if (lista.length < 6) return;
    lista.forEach((x) => ya.add(x.id));
    const t = "Ponte a prueba · " + c.nombre;
    nombres.push(t);
    plan(t, "Sesión del libro «Ponte a prueba» sobre " + c.nombre.toLowerCase() + ". Cada posición se contesta dos veces: " +
      "cómo queda (mate, más de 4 peones, de 2 a 4, menos de 2) y cuál es la mejor jugada entre cuatro.", [
      guion("evaluar y decidir en posiciones de " + c.nombre.toLowerCase(), { idea: 10, guiada: 20, sola: 35, juego: 10 }),
      N_CAL, ...calentamiento(),
      nota("2. La idea", "Antes de buscar la jugada, evaluar: ¿cuánto se gana? Las cuatro respuestas: " +
        meta.EVALUACION_CORTA.join(" · ") + ". Una jugada que gana un peón no es lo mismo que una que da mate: " +
        "evaluar bien es elegir cuánto arriesgar."),
      N_GUIADA, ...lista.slice(0, 4).map((x, i) => posicion("Guiada " + (i + 1), x.fen, chuleta(x))),
      nota("4. Práctica individual", "Cada uno anota, en cada posición, su evaluación y su jugada (las cuatro opciones están en " +
        "el renglón: díctalas). La buena vale 5 puntos; las otras restan o suman poco, como en el libro."),
      ...lista.slice(4).map((x, i) => posicion("Individual " + (i + 1), x.fen, chuleta(x))),
      nota("5. Juego temático", "Partidas de 10 minutos: en cada jugada importante, quien mueve dice en voz alta cómo evalúa la posición."),
      nota("6. Cierre y tarea", "Tarea: una prueba de «Ponte a prueba» desde Exámenes (fuente «libro»)."),
    ]);
  });
  planEntrenamiento("Ponte a prueba", "Ponte a prueba", nombres, []);
}

// =========================================================== LOS CUENTOS

/* Para los más pequeños: una sesión corta (45 minutos) por capítulo. La
   posición solo entra si la clase en vivo la acepta (con los dos reyes y con
   jugadas); las otras actividades van como nota, con la respuesta. */
const PREGUNTA_NINOS = {
  contar: (e) => "¿A cuántas casillas puede ir la pieza de " + e.casilla + "?",
  comer: () => "¿Qué pieza puede comer?",
  destinos: (e) => "¿A qué casillas puede ir la pieza de " + e.casilla + "?",
  saltos: () => "¿Cuántos saltos necesita el caballo para llegar a la estrella?",
  jaque: () => "¿Está en jaque el rey del que mueve?",
  salida: () => "¿Cómo se salva del jaque: huir, tapar o comer?",
  mate: () => "Busca el mate en una jugada.",
  mate2: () => "Busca el mate en dos jugadas.",
  final: () => "¿Es mate, ahogado o ninguno de los dos?",
  enroque: () => "¿Puede enrocar corto el rey blanco ahora?",
  casilla: () => "¿Cómo se llama la casilla de la estrella?",
  gana: () => "Busca el truco que gana.",
};
function cuentos() {
  ["peonita", "trucos", "rey"].forEach((f) => {
    const L = require("./libro-ninos/" + f + ".js");
    const corto = f === "peonita" ? "Peonita" : f === "trucos" ? "Peonita y los trucos" : "Peonita y el rey";
    const nombres = [];
    L.CAPITULOS.forEach((c) => {
      const conTablero = [], sinTablero = [];
      (c.ejercicios || []).forEach((e, i) => {
        const q = e.pregunta || (PREGUNTA_NINOS[e.tipo] ? PREGUNTA_NINOS[e.tipo](e) : null);
        if (!q) return;   // colorear, unir, promesas: se hacen en el libro
        const r = e.respuesta === undefined ? "" : " · Respuesta: " +
          (Array.isArray(e.respuesta) ? e.respuesta.join(", ") : e.respuesta === true ? "sí" : e.respuesta === false ? "no" : e.respuesta);
        const it = e.fen ? posicion("¡A jugar! " + (conTablero.length + 1), e.fen, recorta(q + r + (e.explica ? " ·" + e.explica : ""), 500)) : null;
        if (it) conTablero.push(it);
        else sinTablero.push((sinTablero.length + 1) + ". " + q + r);
      });
      const muestras = (c.muestras || []).map((m, i) => m.fen && posicion("Lo que enseña el cuento " + (i + 1), m.fen, recorta(m.pie || "", 500)))
        .filter(Boolean);
      const t = corto + " · " + dos(c.n) + ". " + c.titulo;
      if (!conTablero.length && !muestras.length) return;
      nombres.push(t);
      plan(t, "Sesión para los más pequeños con el cuento «" + L.TITULO + "», capítulo " + c.n + ". Las posiciones y las " +
        "respuestas son las del libro, comprobadas con chess.js.", [
        nota("Guion de la sesión (45 min)", "1. Calentamiento · 5 min\n2. El cuento · 10 min\n3. Lo que aprendemos · 10 min\n" +
          "4. ¡A jugar! · 15 min\n5. Cierre · 5 min\nLas respuestas van en cada renglón: solo las ves tú."),
        nota("1. Calentamiento", "Juego de las casillas: el profe dice una casilla y el primero que la señala en el tablero gana " +
          "un punto. Después, repasar en voz alta lo que aprendimos en el capítulo anterior."),
        nota("2. El cuento", "Leer en voz alta el capítulo " + c.n + ", «" + c.titulo + "» (o poner el audiolibro). Preguntar " +
          "al final: ¿qué le pasó a Peonita? ¿qué aprendió?"),
        nota("3. Lo que aprendemos", (c.aprendi || []).map((a) => "• " + a).join("\n") || c.titulo),
        ...muestras,
        nota("4. ¡A jugar!", "Uno por uno: la clase contesta levantando la mano, y quien acierta lo enseña en el tablero."),
        ...conTablero,
        sinTablero.length ? nota("Más preguntas (sin tablero)", sinTablero.join("\n").slice(0, 1900)) : null,
        nota("5. Cierre", "Cada niño dice una cosa que aprendió hoy. Tarea: hacer las actividades del capítulo " + c.n +
          " en el libro (colorear y unir) y jugar una partida en casa."),
      ]);
    });
    planEntrenamiento(corto, L.TITULO, nombres, []);
  });
}

// ======================================================================= SQL

function aSQL(planes) {
  const esc = (v) => (v === null || v === undefined ? "NULL" : "'" + String(v).replace(/'/g, "''") + "'");
  const out = [];
  out.push("-- Sesiones de entrenamiento de los libros. Generado por herramientas/libros-planes.js.");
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

function armar() {
  if (planes.length) return { planes, sinLeccion };
  mideTuFuerza();
  libroConBanco({ slug: "rompe-el-estancamiento", items: "ROMPE_EL_ESTANCAMIENTO_ITEMS", corto: "Rompe" });
  libroConBanco({ slug: "ganar-con-poco", items: "GANAR_CON_POCO_ITEMS", corto: "Ganar con poco" });
  libroConBanco({ slug: "ideas-que-ganan-partidas", items: "IDEAS_QUE_GANAN_ITEMS", corto: "Ideas" });
  cambiarONoCambiar();
  estrategiaEnElFinal();
  cursoConPartidas("partidas-modelo", "Partidas modelo", ["opening", "kingsideAttack", "defensiveMove", "middlegame", "endgame"]);
  cursoConPartidas("desequilibrios-de-material", "Desequilibrios", ["middlegame", "endgame", "sacrifice", "bishopEndgame"]);
  unaClaseAlDia();
  ponteAPrueba();
  cuentos();
  return { planes, sinLeccion };
}

module.exports = { armar, MARCA, PROFESOR_ID, PROFESORES };

if (require.main === module) {
  armar();
  if (sinLeccion.length) {
    console.error("Lecciones que no se encontraron en el HTML del curso:\n- " + sinLeccion.join("\n- "));
    process.exit(1);
  }
  const dir = path.join(__dirname, "planes");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "libros.sql"), aSQL(planes));
  /* El SQL entero pesa unos 2 MB: más de lo que acepta de una vez el
     execute_sql del conector de Supabase. Va también en pedazos de unos
     450 KB, cada uno con planes enteros y su propio begin/commit; el primero
     lleva el delete de la marca. Se aplican en orden. */
  fs.readdirSync(dir).filter((f) => /^libros-\d+\.sql$/.test(f)).forEach((f) => fs.unlinkSync(path.join(dir, f)));
  const trozos = [[]];
  let tam = 0;
  planes.forEach((p) => {
    const t = JSON.stringify(p).length;
    if (tam + t > 400000 && trozos[trozos.length - 1].length) { trozos.push([]); tam = 0; }
    trozos[trozos.length - 1].push(p);
    tam += t;
  });
  trozos.forEach((t, i) => {
    let sql = aSQL(t);
    if (i > 0) sql = sql.replace(/^delete from public\.planes_clase .*\n/m, "");
    fs.writeFileSync(path.join(dir, "libros-" + (i + 1) + ".sql"), sql);
  });
  console.log("En " + trozos.length + " pedazos: herramientas/planes/libros-1.sql … libros-" + trozos.length + ".sql");
  fs.writeFileSync(path.join(dir, "libros.json"), JSON.stringify({ profesor_id: PROFESOR_ID, profesores: PROFESORES, marca: MARCA, planes }, null, 2));
  const renglones = planes.reduce((a, p) => a + p.items.length, 0);
  const posiciones = planes.reduce((a, p) => a + p.items.filter((i) => i.tipo === "posicion").length, 0);
  console.log(planes.length + " planes, " + renglones + " renglones, " + posiciones + " posiciones.");
  const porLibro = {};
  planes.forEach((p) => { const b = p.titulo.split(" · ")[0]; porLibro[b] = (porLibro[b] || 0) + 1; });
  Object.entries(porLibro).forEach(([b, k]) => console.log("  " + k + "\t" + b));
}

/*! rev bfb5bbb0d2d82f9f */
