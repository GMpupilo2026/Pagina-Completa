/* ===== Los cuestionarios de «Los cimientos del ajedrez», tema por tema =====
 *
 * Las preguntas de cada lección del curso (las escribe
 * herramientas/los-cimientos-practica.js en el `quiz` de cada lección, con la
 * correcta ya repartida) como cuestionarios LISTOS de la Academia, para que el
 * profesor los mande de tarea (cuestionario-tarea.html los califica en el
 * servidor) o los juegue en la clase en vivo:
 *
 *   - uno por lección: «Los cimientos · 01. Los mates de siempre», con las
 *     preguntas de esa lección;
 *   - uno por nivel: «Los cimientos · Repaso del nivel 1», con dos preguntas de
 *     cada una de sus 24 lecciones (48, por debajo del tope de 50).
 *
 * Llevan `material = 'los-cimientos-del-ajedrez'`: la base solo se los deja
 * leer a quien administra y a quien tenga el libro compartido (ver «Los
 * materiales de clase» en docs/decisiones/cursos-y-material.md), y
 * cuestionarios.html los agrupa bajo el libro (CQ_MATERIALES de
 * js/cuestionario-editor.js). Ninguna pregunta trae posición.
 *
 * Sale herramientas/cuestionarios/los-cimientos-del-ajedrez.sql (no se
 * commitea), que se aplica en el editor SQL de Supabase o con execute_sql.
 * Actualiza por título y no borra: una tarea que ya apunte a uno sigue.
 *
 *   node herramientas/los-cimientos-cuestionarios.js
 */
"use strict";
const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const CURSO = path.join(__dirname, "cursos", "los-cimientos-del-ajedrez.json");
const MATERIAL = "los-cimientos-del-ajedrez";
// Los mismos topes que el editor de cuestionarios (js/cuestionario-editor.js):
// lo que los pase se cortaría a la mitad al abrirlo para editar.
const TOPE = { titulo: 80, texto: 160, opcion: 75, preguntas: 50 };
const TIEMPO = 30;

function cuestionarios() {
  const curso = JSON.parse(fs.readFileSync(CURSO, "utf8"));
  const salida = [];
  let n = 0;
  curso.bloques.forEach((bloque, b) => {
    const repaso = [];
    bloque.lecciones.forEach((l) => {
      n += 1;
      const preguntas = l.quiz.preguntas.map((p) => ({ texto: p.pregunta, opciones: p.opciones, correcta: p.correcta, tiempo: TIEMPO, fen: null }));
      salida.push({ titulo: `Los cimientos · ${String(n).padStart(2, "0")}. ${l.titulo}`, preguntas });
      repaso.push(...preguntas.slice(0, 2));
    });
    salida.push({ titulo: `Los cimientos · Repaso del nivel ${b + 1}`, preguntas: repaso });
  });
  return salida;
}

function problemas(cs) {
  const p = [];
  const titulos = new Set();
  cs.forEach((c) => {
    if (c.titulo.length > TOPE.titulo) p.push(`título de ${c.titulo.length} caracteres: ${c.titulo}`);
    if (titulos.has(c.titulo)) p.push("título repetido: " + c.titulo);
    titulos.add(c.titulo);
    if (c.preguntas.length > TOPE.preguntas) p.push(`${c.titulo}: ${c.preguntas.length} preguntas`);
    c.preguntas.forEach((q) => {
      if (q.texto.length > TOPE.texto) p.push(`pregunta de ${q.texto.length}: ${q.texto}`);
      q.opciones.forEach((o) => { if (o.length > TOPE.opcion) p.push(`opción de ${o.length}: ${o}`); });
    });
  });
  return p;
}

function sql(cs) {
  const filas = cs.map((c) => `($q$${c.titulo}$q$, $q$${JSON.stringify(c.preguntas)}$q$::jsonb)`);
  return [
    "-- Generado por herramientas/los-cimientos-cuestionarios.js: no se edita a mano.",
    "-- Los cuestionarios de «Los cimientos del ajedrez», listos del material del libro.",
    "-- Actualiza por título y no borra: las tareas que ya apuntan a uno siguen.",
    "insert into public.cuestionarios (titulo, nivel, listo, profesor_id, material, preguntas)",
    "select d.titulo, null, true, null, '" + MATERIAL + "', d.preguntas from (values",
    filas.join(",\n"),
    ") as d(titulo, preguntas)",
    "on conflict (titulo) where listo do update",
    "  set preguntas = excluded.preguntas, material = excluded.material, updated_at = now();",
    "",
  ].join("\n");
}

module.exports = { cuestionarios, problemas, TOPE, MATERIAL };

if (require.main === module) {
  const cs = cuestionarios();
  const p = problemas(cs);
  if (p.length) { console.error("No se escribió nada:\n- " + p.join("\n- ")); process.exit(1); }
  const dir = path.join(__dirname, "cuestionarios");
  fs.mkdirSync(dir, { recursive: true });
  const destino = path.join(dir, MATERIAL + ".sql");
  fs.writeFileSync(destino, sql(cs));
  console.log(`${path.relative(RAIZ, destino)}: ${cs.length} cuestionarios, ${cs.reduce((a, c) => a + c.preguntas.length, 0)} preguntas.`);
}

/*! rev bfb5bbb0d2d82f9f */
