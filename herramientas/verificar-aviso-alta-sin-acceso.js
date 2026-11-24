#!/usr/bin/env node
/* Al crear la cuenta de un alumno, la pantalla avisa si queda SIN acceso.

   Con el acceso exigido, crear la cuenta no la suma a ningún paquete: el
   alumno entra y ve la Academia tapada. El 23/11/2026 seis alumnos llevaban
   días así sin que nadie lo supiera. Ver «Crear la cuenta no da acceso: la
   pantalla lo avisa» en docs/decisiones/cobros-acceso-y-tienda.md.

   Lo que se rompe callado, y esto revisa:
   1. La regla de js/acceso-del-alta.js: avisa con el acceso exigido a un
      alumno sin fecha de cierre; calla sin exigir, con cuenta temporal
      (`vence`), con una cuenta que ya existía, para quien no es alumno, y si
      la pregunta a la base falla. Pregunta UNA vez por página.
   2. Que toda página que carga una pantalla de alta (js/alta-alumno.js o
      js/admin.js) cargue antes js/acceso-del-alta.js. Las dos lo usan con
      `window.AccesoDelAlta ? … : ""`: sin el módulo no avisan y no dan
      ningún error.
   3. Que las dos pantallas de verdad lo llamen.

       node herramientas/verificar-aviso-alta-sin-acceso.js
*/
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const RAIZ = path.join(__dirname, "..");
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8");
const fallas = [];
const falla = (t) => fallas.push(t);

// ---------- 1. La regla ----------
const CODIGO = leer("js/acceso-del-alta.js");

function cargar(respuesta) {
    const llamadas = { n: 0 };
    const window = {
        sb: {
            rpc: async (nombre) => {
                llamadas.n++;
                if (nombre !== "mi_acceso") return { data: null, error: { message: "otra función: " + nombre } };
                if (respuesta instanceof Error) throw respuesta;
                return respuesta;
            },
        },
    };
    vm.runInNewContext(CODIGO, { window });
    return { A: window.AccesoDelAlta, llamadas };
}

async function regla() {
    const exigido = { data: { vigente: true, motivo: "equipo", exigido: true }, error: null };
    const libre = { data: { vigente: true, motivo: "equipo", exigido: false }, error: null };

    const casos = [
        ["exigido, alumno recién creado", exigido, [{ ok: true, email: "a@b.com" }], true],
        ["exigido, alumno sin correo", exigido, [{ ok: true, sin_correo: true, usuario: "x@alumno.ajedrez-integral.com" }, "alumno"], true],
        ["sin exigir", libre, [{ ok: true }], false],
        ["exigido, cuenta temporal (vence)", exigido, [{ ok: true, vence: "2026-12-20" }, "alumno"], false],
        ["exigido, ya tenía cuenta", exigido, [{ ok: true, ya_tenia_cuenta: true }], false],
        ["exigido, cuenta de profesor", exigido, [{ ok: true }, "profesor"], false],
        ["la base contesta error", { data: null, error: { message: "caída" } }, [{ ok: true }], false],
        ["la consulta revienta", new Error("red"), [{ ok: true }], false],
    ];
    for (const [nombre, resp, args, debeAvisar] of casos) {
        const { A } = cargar(resp);
        if (!A || typeof A.aviso !== "function") { falla("js/acceso-del-alta.js no deja window.AccesoDelAlta.aviso"); return; }
        const t = await A.aviso(...args);
        if (debeAvisar && !(typeof t === "string" && /no tiene acceso/i.test(t))) falla(`${nombre}: debía avisar y dio ${JSON.stringify(t)}`);
        if (!debeAvisar && t !== "") falla(`${nombre}: no debía avisar y dio ${JSON.stringify(t)}`);
    }

    // Una pregunta por página, aunque se den de alta varios seguidos.
    const { A, llamadas } = cargar(exigido);
    await A.aviso({ ok: true });
    await A.aviso({ ok: true });
    if (llamadas.n !== 1) falla(`mi_acceso() se preguntó ${llamadas.n} veces en dos altas: debía ser una`);

    if (!/Accesos/.test(A.TEXTO)) falla("el aviso no dice dónde se arregla (Accesos)");
}

// ---------- 2. Las páginas cargan el módulo antes ----------
function paginas() {
    const htmls = [];
    (function recorrer(dir) {
        for (const e of fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true })) {
            const r = dir ? dir + "/" + e.name : e.name;
            if (e.isDirectory()) {
                if (/^(node_modules|\.git|herramientas|supabase|docs|prueba-|\.claude)/.test(e.name)) continue;
                recorrer(r);
            } else if (e.name.endsWith(".html")) htmls.push(r);
        }
    })("");
    let vistas = 0;
    for (const r of htmls) {
        const s = leer(r);
        for (const pantalla of ["js/alta-alumno.js", "js/admin.js"]) {
            const i = s.indexOf(`src="${pantalla}"`);
            if (i === -1) continue;
            vistas++;
            const j = s.indexOf('src="js/acceso-del-alta.js"');
            if (j === -1) falla(`${r} carga ${pantalla} pero no js/acceso-del-alta.js: el alta no avisaría`);
            else if (j > i) falla(`${r} carga js/acceso-del-alta.js DESPUÉS de ${pantalla}`);
        }
    }
    if (vistas < 3) falla(`solo ${vistas} páginas cargan una pantalla de alta: ¿se movió la caja?`);
}

// ---------- 3. Las dos pantallas lo llaman ----------
function llamadas() {
    for (const r of ["js/alta-alumno.js", "js/admin.js"]) {
        if (!/AccesoDelAlta\.aviso\(/.test(leer(r))) falla(`${r} no llama a AccesoDelAlta.aviso(): el alta no avisaría`);
    }
}

(async () => {
    await regla();
    paginas();
    llamadas();
    if (fallas.length) {
        console.error("✗ verificar-aviso-alta-sin-acceso:\n  - " + fallas.join("\n  - "));
        process.exit(1);
    }
    console.log("✓ verificar-aviso-alta-sin-acceso: la regla, las páginas y las dos pantallas");
})();

/*! rev bfb5bbb0d2d82f9f */
