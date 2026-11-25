#!/usr/bin/env node
/* Arma supabase/functions/_compartido/defensa-mate.js para la Edge Function
   examen-mate (los finales de los exámenes de rango Caballo y Alfil).

   El rey que se defiende en el examen es el mismo de Entrenamiento: la
   heurística de «Con lo justo» (TiposReglas.defensaRey, js/tipos-reglas.js)
   y, para la dama y la torre, la distancia exacta al mate (FinalesDTM,
   herramientas/lib/finales-dtm.js), que se calcula en 0,3 s. Para rey y peón,
   la tabla entera de herramientas/lib/kpk.js (0,15 s) y la defensa de «Rey y
   peón» (TiposReglasMas.defensaKpk, js/tipos-reglas-mas.js). Las fuentes
   son UNA: este script las pega tal cual en un módulo para Deno y le agrega
   los export. kpk.js va dentro de una función con su propio `module`:
   suelto choca con las constantes de finales-dtm.js (ADY) y su
   module.exports no existe en Deno. No se edita a mano; verificar-rangos-examen.js lo vuelve a
   armar y falla si no coincide.

   Por qué un archivo armado y no leerlos del sitio: el despliegue de las
   funciones solo corre cuando cambia algo en supabase/functions/ (ver
   .github/workflows/funciones.yml). Si la función los tomara del sitio, un
   cambio en js/tipos-reglas.js no la volvería a desplegar y el examen
   seguiría con el rey de antes, sin ningún error.

     node herramientas/defensa-mate-armar.js            # escribe el archivo
     node herramientas/defensa-mate-armar.js --comprobar  # sale con 1 si está viejo */

const fs = require("fs");
const path = require("path");
const RAIZ = path.join(__dirname, "..");
const DESTINO = path.join(RAIZ, "supabase/functions/_compartido/defensa-mate.js");
const FUENTES = ["js/tipos-reglas.js", "js/tipos-reglas-mas.js", "herramientas/lib/finales-dtm.js", "herramientas/lib/kpk.js"];
// Las que van encerradas en una función, con un `module` propio que devuelven.
const ENCERRADAS = { "herramientas/lib/kpk.js": "Kpk" };

// El sello de cada fuente es de esa fuente: no se repite adentro del armado.
const sinSello = (t) => t.replace(/\r\n/g, "\n").replace(/\n?\/\*! rev [0-9a-f]+ \*\/\s*$/, "\n");

function armar() {
    const partes = FUENTES.map((f) => {
        const texto = sinSello(fs.readFileSync(path.join(RAIZ, f), "utf8"));
        const cuerpo = ENCERRADAS[f]
            ? `const ${ENCERRADAS[f]} = (function () {\nconst module = { exports: {} };\n${texto}return module.exports;\n})();\n`
            : texto;
        return `// ===== ${f} =====\n` + cuerpo;
    });
    return "// Generado por herramientas/defensa-mate-armar.js a partir de " + FUENTES.join(" y ") + ".\n" +
        "// No se edita a mano. Ver la cabecera del script.\n" +
        partes.join("\n") +
        "\n// ===== los export para Deno =====\n" +
        "// js/tipos-reglas.js y js/tipos-reglas-mas.js se cuelgan de globalThis cuando no hay `module`.\n" +
        "export const TiposReglas = globalThis.TiposReglas;\n" +
        "export const TiposReglasMas = globalThis.TiposReglasMas;\n" +
        "export { FinalesDTM, Kpk };\n";
}

if (require.main === module) {
    const texto = armar();
    if (process.argv.includes("--comprobar")) {
        const actual = fs.existsSync(DESTINO) ? fs.readFileSync(DESTINO, "utf8").replace(/\r\n/g, "\n") : "";
        if (actual !== texto) { console.error("✗ " + path.relative(RAIZ, DESTINO) + " está viejo: corre node herramientas/defensa-mate-armar.js"); process.exit(1); }
        console.log("✓ defensa-mate.js al día");
    } else {
        fs.writeFileSync(DESTINO, texto);
        console.log("escrito " + path.relative(RAIZ, DESTINO));
    }
} else {
    module.exports = { armar, DESTINO, FUENTES };
}

/*! rev bfb5bbb0d2d82f9f */
