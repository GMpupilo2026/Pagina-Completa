#!/usr/bin/env node
/* De herramientas/ solo se publica lo que pide una página. El worker sirve TODO
 * el directorio salvo lo que dice .assetsignore, y lo que se olvida ahí queda
 * abierto sin dar ningún error: hasta el 21/11/2026 se podían bajar las fuentes
 * de los cursos de pago (herramientas/cursos/*.json, saltándose el candado de
 * cursos/protegido/) y el banco del examen de rango con sus soluciones
 * (herramientas/rangos/banco.sql), con solo escribir la dirección.
 *
 * Lee .assetsignore con la parte de la sintaxis de .gitignore que usa (sin
 * negaciones: a propósito no lleva ninguna) y lo aplica a lo que git conoce.
 * Si un archivo nuevo de herramientas/ queda publicado, o es algo que una
 * página pide y va en PERMITIDOS, o va en .assetsignore. */
"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const RAIZ = path.resolve(__dirname, "..");

// Lo único de herramientas/ que pide el navegador.
const PERMITIDOS = [
    /^herramientas\/cursos\/catalogo\.json$/,          // armador de planes, tienda
    /^herramientas\/torneos-universitarios\/[^/]+\.js$/, // cenfotec, utn, tacho, jdn-pz
];

// Lo que nunca puede quedar publicado, aunque alguien reordene .assetsignore.
const SECRETOS = [
    "herramientas/rangos/banco.sql",
    "herramientas/cursos/los-cimientos-del-ajedrez.json",
    "herramientas/cursos/formacion-ajedrez-kahoot.json",
    "herramientas/inventario-esquema.sql",
    "js/diagnostico-items.js",
    "supabase/migraciones",
    "CLAUDE.md",
];

function aRegex(glob) {
    let r = "";
    for (const c of glob) {
        if (c === "*") r += "[^/]*";
        else if (c === "?") r += "[^/]";
        else r += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
    return r;
}

function reglas(texto) {
    return texto.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((l) => {
        if (l.startsWith("!")) throw new Error(".assetsignore no debe llevar negaciones (" + l + ")");
        const limpio = l.replace(/^\//, "").replace(/\/$/, "");
        // Sin «/» en el medio: vale en cualquier nivel. Con «/»: desde la raíz.
        // Una regla que da con una carpeta deja fuera todo lo que tiene adentro.
        const cuerpo = aRegex(limpio);
        const antes = limpio.includes("/") ? "^" : "(^|/)";
        return new RegExp(antes + cuerpo + "(/|$)");
    });
}

function excluido(ruta, rs) { return rs.some((r) => r.test(ruta)); }

let fallos = 0;
function cierto(txt, ok) { console.log((ok ? "  ✓ " : "  ✗ ") + txt); if (!ok) fallos += 1; }

const rs = reglas(fs.readFileSync(path.join(RAIZ, ".assetsignore"), "utf8"));
const archivos = execFileSync("git", ["ls-files", "-z"], { cwd: RAIZ, encoding: "utf8" }).split("\0").filter(Boolean);

const abiertos = archivos.filter((f) => f.startsWith("herramientas/") && !excluido(f, rs) && !PERMITIDOS.some((p) => p.test(f)));
cierto("de herramientas/ solo se publica lo que pide una página", abiertos.length === 0);
for (const f of abiertos.slice(0, 30)) console.log("      publicado sin que nadie lo pida: " + f);
if (abiertos.length > 30) console.log("      … y " + (abiertos.length - 30) + " más");

for (const s of SECRETOS) cierto(s + " no se publica", excluido(s, rs));

const pedidos = archivos.filter((f) => PERMITIDOS.some((p) => p.test(f)));
cierto("lo que piden las páginas sigue publicado (" + pedidos.length + " archivos)", pedidos.length >= 2 && pedidos.every((f) => !excluido(f, rs)));
cierto("las páginas siguen publicadas (index.html, js/supabase-client.js)", !excluido("index.html", rs) && !excluido("js/supabase-client.js", rs));

console.log(fallos ? `\n${fallos} fallo(s)` : "\nTodo bien");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
