#!/usr/bin/env node
/* Los tableros DGT por USB («Transmitir sin LiveChess») dentro de la Mesa del árbitro: lo que se comprueba sin navegador.
 *   - js/pareo/dgt-mesa.js: las jugadas como las da LiveChess («e4 5398»), el reloj DGT 3000 (izquierda/derecha) pasado a
 *     blancas/negras con quién corre, y la firma que no cambia solo por la hora;
 *   - la pantalla del encargado (js/centroamericano-transmision.js) con un tablero USB armado como lo arma la Edge
 *     Function: una partida normal no avisa nada, la posición trabada y la señal perdida sí;
 *   - la migración: la tabla sin ninguna política ni permiso desde afuera, y la función solo para un evento propio;
 *   - la Edge Function: lee centroamericano_dgt_usb y marca la categoría como «usb»;
 *   - las páginas: pareo-dgt.html publica con ?evento= y la Mesa abre los tableros adentro, con permiso de puerto serie.
 * Ver «Los tableros USB en la Mesa del árbitro» en docs/decisiones/juegos-y-torneos.md.
 *
 *   node herramientas/verificar-mesa-dgt-usb.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const RAIZ = path.join(__dirname, "..");
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), "utf8");
const { Chess } = require("chess.js");
const M = require(path.join(RAIZ, "js/pareo/dgt-mesa.js"));
const TX = require(path.join(RAIZ, "js/centroamericano-transmision.js"));

let fallas = 0, pruebas = 0;
function ok(nombre, cond, detalle) {
  pruebas++;
  if (!cond) { fallas++; console.error("✗ " + nombre + (detalle ? " — " + detalle : "")); }
}

// ---- js/pareo/dgt-mesa.js
ok("jugadas con su reloj, como LiveChess", JSON.stringify(M.jugadasLc(["e4", "e5", "Nf3"], [5398, 5395.4, null])) === JSON.stringify(["e4 5398", "e5 5395", "Nf3"]));
const lado = (s, bandera) => ({ segundos: s, bandera: !!bandera });
const R = { izquierda: lado(5000), derecha: lado(4000), corriendo: true, turno: "derecha" };
ok("blancas a la izquierda: el reloj de la derecha es el de las negras, y corre",
  JSON.stringify(M.relojLc(R, "izquierda", 7)) === JSON.stringify({ blancas: 5000, negras: 4000, corre: "negras", hora: 7, bandera: null }), JSON.stringify(M.relojLc(R, "izquierda", 7)));
ok("blancas a la derecha: al revés", M.relojLc(R, "derecha", 7).blancas === 4000 && M.relojLc(R, "derecha", 7).corre === "blancas");
ok("reloj detenido: no corre nadie", M.relojLc(Object.assign({}, R, { corriendo: false }), "izquierda", 7).corre === null);
ok("sin saber de qué lado juegan las blancas, no hay reloj", M.relojLc(R, null, 7) === null);
ok("la bandera dice de qué color", M.relojLc(Object.assign({}, R, { derecha: lado(0, true) }), "izquierda", 7).bandera === "negras");
const f1 = M.fila({ dir: 8204, tnr: "123", categoria: "Sub-12", ronda: 2, mesa: 4, blancas: "Ana", negras: "Luis", jugadas: ["e4"], tiempos: [5398], resultado: "*", reloj: R, blancasA: "izquierda", hora: 1 });
const f2 = M.fila({ dir: 8204, tnr: "123", categoria: "Sub-12", ronda: 2, mesa: 4, blancas: "Ana", negras: "Luis", jugadas: ["e4"], tiempos: [5398], resultado: "*", reloj: R, blancasA: "izquierda", hora: 999 });
ok("la fila: tablero de bus, mesa, y sin resultado mientras se juega", f1.tablero === 8204 && f1.mesa === 4 && f1.partida.resultado === null && f1.partida.jugadas[0] === "e4 5398");
ok("la firma no cambia solo porque pasó la hora", M.firma([f1]) === M.firma([f2]));
ok("la firma cambia con una jugada", M.firma([f1]) !== M.firma([M.fila(Object.assign({}, { dir: 8204, tnr: "123", categoria: "Sub-12", ronda: 2, mesa: 4, jugadas: ["e4", "e5"], tiempos: [5398, 5390], reloj: R, blancasA: "izquierda" }))]));

// ---- la pantalla del encargado con un tablero USB (armado como en la Edge Function)
const AHORA = Date.UTC(2026, 11, 26, 16, 0, 0);
function partidaUsb(sans) {
  const c = new Chess(), tiempos = [];
  let w = 5400, b = 5400;
  sans.forEach((s, i) => { if (!c.move(s)) throw new Error("ilegal en el ensayo: " + s); if (i % 2 === 0) { w -= 20; tiempos.push(w); } else { b -= 20; tiempos.push(b); } });
  return M.fila({ dir: 7362, tnr: "123", categoria: "Sub-12", ronda: 2, mesa: 3, blancas: "Pérez Mora, Ana", negras: "Solís Vega, Luis",
    jugadas: sans, tiempos, resultado: "*", hora: AHORA - 2000,
    reloj: { izquierda: lado(w), derecha: lado(b), corriendo: true, turno: sans.length % 2 ? "derecha" : "izquierda" }, blancasA: "izquierda" });
}
function comoLaFuncion(u, extra) {   // supabase/functions/centroamericano-transmision/index.ts, bloque de los tableros USB
  const p = Object.assign({}, u.partida, extra || {});
  const vivo = !p.sin_senal;
  return { tablero: u.mesa, cambio: null, coincide: true, al_reves: false, en_otra_mesa: null,
    cr: { mesa: u.mesa, blancas: u.blancas, negras: u.negras, resultado: null },
    lc: { blancas: u.blancas, negras: u.negras, resultado: p.resultado, live: vivo },
    partida: { live: vivo && !p.resultado, serial: String(u.tablero), resultado: p.resultado, primera: null, reloj: p.reloj, jugadas: p.jugadas, trabada: !!p.trabada, sin_senal: !!p.sin_senal,
      trabada_jugada: p.trabada && typeof p.trabada_jugada === "string" ? p.trabada_jugada.slice(0, 400) : null } };
}
const CAT = { tnr: "123", nombre: "Sub-12", ronda: 2, ritmo: null, fuente: "usb" };
const tipos = (t) => TX.avisos(t, Object.assign({}, CAT, { tableros: [t] }), AHORA).map((x) => x.tipo);
const NORMAL = partidaUsb(["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6"]);
ok("un tablero USB con una partida normal no avisa nada", tipos(comoLaFuncion(NORMAL)).length === 0, JSON.stringify(TX.avisos(comoLaFuncion(NORMAL), Object.assign({}, CAT, { tableros: [] }), AHORA)));
ok("las piezas trabadas: aviso urgente", (() => { const a = TX.avisos(comoLaFuncion(NORMAL, { trabada: true }), Object.assign({}, CAT, { tableros: [] }), AHORA); return a.some((x) => x.tipo === "trabada" && x.nivel === "urgente"); })());
const JP = "Según las piezas, las blancas jugaron Cc3-e4 (el caballo de c3 a e4): es ilegal, porque deja a su propio rey en jaque.";
ok("la fila lleva la jugada probable solo con la partida trabada",
  M.fila({ dir: 1, tnr: "1", ronda: 1, mesa: 1, trabada: true, trabadaJugada: JP }).partida.trabada_jugada === JP &&
  M.fila({ dir: 1, tnr: "1", ronda: 1, mesa: 1, trabada: false, trabadaJugada: JP }).partida.trabada_jugada === null);
ok("el aviso de las piezas trabadas dice la posible ilegal", (() => {
  const a = TX.avisos(comoLaFuncion(NORMAL, { trabada: true, trabada_jugada: JP }), Object.assign({}, CAT, { tableros: [] }), AHORA).find((x) => x.tipo === "trabada");
  return !!a && a.texto.includes(" una jugada ilegal. " + JP + " Hay que dejar el tablero");
})());
ok("a la tablet del árbitro le llega la versión corta, que empieza por la posible ilegal y cabe entera en el aviso (480 caracteres)", (() => {
  // El motivo más largo que puede salir: el del enroque, con nombres y categoría largos.
  const largo = "Según las piezas, después de Cxe5, las negras jugaron el enroque O-O-O: es ilegal, porque le tocaba a las blancas, y además no se puede enrocar así (el rey o la torre ya se movieron, o el rey está en jaque o pasa por una casilla atacada).";
  const ok1 = TX.avisos(comoLaFuncion(NORMAL, { trabada: true, trabada_jugada: JP }), Object.assign({}, CAT, { tableros: [] }), AHORA).find((x) => x.tipo === "trabada");
  const ok2 = TX.avisos(comoLaFuncion(NORMAL, { trabada: true, trabada_jugada: largo }), Object.assign({}, CAT, { tableros: [] }), AHORA).find((x) => x.tipo === "trabada");
  const enviado = (x) => "tablero 999 (Sub-18 Absoluto Femenino Categoría Mayor): " + x.titulo + ". " + x.textoMesa;
  return ok1.textoMesa.startsWith(JP + " Revisa la mesa") && ok2.textoMesa.includes(largo) && enviado(ok2).length <= 480 && enviado(ok1).length <= 480;
})());
ok("sin la jugada probable, la versión corta igual dice qué hacer", /^Una pieza mal puesta, que se cayó, o una jugada ilegal\. Revisa la mesa/.test(
  TX.avisos(comoLaFuncion(NORMAL, { trabada: true }), Object.assign({}, CAT, { tableros: [] }), AHORA).find((x) => x.tipo === "trabada").textoMesa));
ok("«Avisar al árbitro» manda la versión corta si el aviso la trae", /x\.titulo \+ "\. " \+ \(x\.textoMesa \|\| x\.texto\)/.test(leer("js/centroamericano-transmision.js")));
ok("la función pasa la jugada probable", /trabada_jugada: p\.trabada && typeof p\.trabada_jugada === "string"/.test(leer("supabase/functions/centroamericano-transmision/index.ts")));
ok("trabada pero ya terminada: no avisa", !tipos(comoLaFuncion(NORMAL, { trabada: true, resultado: "1-0" })).includes("trabada"));
ok("el tablero sin señal deja de transmitir: «desconectado»", tipos(comoLaFuncion(NORMAL, { sin_senal: true })).includes("desconectado"));
ok("la computadora que dejó de publicar es un aviso de la categoría",
  TX.avisosDeCategoria(Object.assign({}, CAT, { error: "La computadora de los tableros USB dejó de publicar", tableros: [] }), AHORA).some((x) => x.tipo === "categoria"));

// ---- la migración
const mig = fs.readdirSync(path.join(RAIZ, "supabase/migraciones")).filter((f) => /_mesa_tableros_dgt_usb\.sql$/.test(f));
ok("la migración está guardada", mig.length === 1);
const sql = mig.length ? leer("supabase/migraciones/" + mig[0]) : "";
const sinPermisos = fs.readdirSync(path.join(RAIZ, "supabase/migraciones")).filter((f) => /_mesa_tableros_dgt_usb_sin_permisos\.sql$/.test(f));
ok("la tabla con RLS y sin ninguna política", /enable row level security/.test(sql) && !/create policy/i.test(sql));
ok("sin permisos directos para anon ni authenticated (ni TRUNCATE)",
  sinPermisos.length === 1 && /revoke all on table public\.centroamericano_dgt_usb from anon, authenticated/.test(leer("supabase/migraciones/" + sinPermisos[0])));
ok("la función pregunta por el evento con coalesce", /coalesce\(p_evento in \(select interno\.ca_mis_eventos\(\)\), false\)/.test(sql));
ok("la función se le quita a public y anon", /revoke execute on function public\.centroamericano_dgt_publicar\(text, jsonb\) from public, anon/.test(sql));
ok("la lista queda exactamente como llega (borra lo que no vino)", /delete from public\.centroamericano_dgt_usb/.test(sql));

// ---- la Edge Function
const fn = leer("supabase/functions/centroamericano-transmision/index.ts");
ok("la función lee los tableros USB", /from\("centroamericano_dgt_usb"\)/.test(fn) && /fuente: "usb"/.test(fn));
ok("solo de eventos que siguen en juego", /eventosVivos\.has\(u\.evento\)/.test(fn));
ok("la computadora callada es un error de la categoría", /USB_VIVO_MS/.test(fn) && /dejó de publicar/.test(fn));

// ---- las páginas
const dgt = leer("pareo-dgt.html");
const iDgtMesa = dgt.indexOf("js/pareo/dgt-mesa.js"), iDirecto = dgt.indexOf("js/pareo-dgt-directo.js"), iPublica = dgt.indexOf("js/pareo-dgt-mesa.js");
ok("pareo-dgt.html carga dgt-mesa antes del directo y el que publica después", iDgtMesa > 0 && iDgtMesa < iDirecto && iDirecto < iPublica);
ok("pareo-dgt.html tiene dónde decir si llega a la Mesa", /id="directo-mesa"/.test(dgt));
ok("el directo presta sus tableros", /window\.PareoDGTDirecto = \{/.test(leer("js/pareo-dgt-directo.js")));
const pub = leer("js/pareo-dgt-mesa.js");
ok("publica solo con ?evento=", /if \(!EVENTO\) return;/.test(pub) && /centroamericano_dgt_publicar/.test(pub));
const mesas = leer("centroamericano-mesas.html"), mdgt = leer("js/centroamericano-mesas-dgt.js");
ok("la Mesa tiene la sección de los tableros USB en Transmisión", /id="tx-usb"/.test(mesas) && mesas.indexOf('id="tx-usb"') > mesas.indexOf('id="panel-transmision"') && /js\/centroamericano-mesas-dgt\.js/.test(mesas));
ok("el marco pide permiso de puerto serie", /setAttribute\("allow", "serial"\)/.test(mdgt));
ok("el marco va con el evento elegido y en modo Mesa", /evento=" \+ encodeURIComponent\(ev\)/.test(mdgt) && /en-mesa=1/.test(mdgt));
ok("la Mesa dice qué evento está elegido", /evento: \(\) => eventoElegido/.test(leer("js/centroamericano-mesas-pagina.js")));

console.log((fallas ? "✗ " : "✓ ") + (pruebas - fallas) + " de " + pruebas + " comprobaciones");
process.exit(fallas ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
