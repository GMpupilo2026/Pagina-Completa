#!/usr/bin/env node
/* Arma js/seminario-temas.js: los temas del curso Árbitro Nacional que puede
 * usar una clase de un seminario de arbitraje (seminarios-admin.html para
 * elegirlo, seminario.html para abrir su presentación).
 *
 * El curso vive en herramientas/cursos/arbitro-nacional.json, que no se
 * publica (herramientas/ está en .assetsignore); las presentaciones, en
 * cursos/recursos/arbitro-nacional/<NN>-<slug>.pptx, detrás del candado del
 * worker. El id de cada tema es ese nombre de archivo sin «.pptx»: es lo que
 * guarda seminario_clases.leccion. Las lecciones se numeran en orden, de
 * bloque en bloque, como hace curso-generar.py (archivo_base).
 *
 * No se edita a mano: se vuelve a correr cuando cambia el curso.
 *     node herramientas/seminario-temas.js
 * verificar-seminarios.js comprueba que el archivo esté al día.
 */
const fs = require("fs");
const path = require("path");
const { estampar } = require("./lib/sello");

const RAIZ = path.join(__dirname, "..");
const CURSO = "arbitro-nacional";
const DESTINO = path.join(RAIZ, "js", "seminario-temas.js");

function armar() {
  const curso = JSON.parse(fs.readFileSync(path.join(RAIZ, "herramientas", "cursos", CURSO + ".json"), "utf8"));
  const archivos = fs.readdirSync(path.join(RAIZ, "cursos", "recursos", CURSO)).filter((f) => /^\d{2}-.+\.pptx$/.test(f) && !/-ejercicios/.test(f));
  const temas = [];
  let n = 0;
  for (const b of curso.bloques) {
    for (const l of b.lecciones) {
      n++;
      const prefijo = String(n).padStart(2, "0") + "-";
      const archivo = archivos.find((f) => f.startsWith(prefijo));
      if (!archivo) throw new Error("La lección " + n + " («" + l.titulo + "») no tiene su .pptx en cursos/recursos/" + CURSO + "/");
      temas.push({ id: archivo.replace(/\.pptx$/, ""), n, bloque: b.titulo, titulo: l.titulo });
    }
  }
  const texto =
    "/* Los temas del curso Árbitro Nacional para las clases de un seminario.\n" +
    "   LO ARMA herramientas/seminario-temas.js: no se edita a mano.\n" +
    "   El id es el nombre del archivo en cursos/recursos/" + CURSO + "/ sin «.pptx»\n" +
    "   (lo que guarda seminario_clases.leccion). Ver «Los seminarios de arbitraje»\n" +
    "   en docs/decisiones/permisos-y-roles.md. */\n" +
    "window.SeminarioTemas = (function () {\n" +
    "    \"use strict\";\n" +
    "    const CURSO = " + JSON.stringify(CURSO) + ";\n" +
    "    const TEMAS = " + JSON.stringify(temas, null, 4).replace(/\n/g, "\n    ") + ";\n" +
    "    const porId = (id) => TEMAS.find((t) => t.id === id) || null;\n" +
    "    const ruta = (id) => \"cursos/recursos/\" + CURSO + \"/\" + id + \".pptx\";\n" +
    "    return { CURSO, TEMAS, porId, ruta };\n" +
    "})();\n";
  return estampar(texto, "js/seminario-temas.js");
}

module.exports = { armar, DESTINO };

if (require.main === module) {
  const texto = armar();
  const antes = fs.existsSync(DESTINO) ? fs.readFileSync(DESTINO, "utf8") : "";
  if (antes === texto) console.log("js/seminario-temas.js ya estaba al día.");
  else { fs.writeFileSync(DESTINO, texto); console.log("js/seminario-temas.js escrito."); }
}

/*! rev bfb5bbb0d2d82f9f */
