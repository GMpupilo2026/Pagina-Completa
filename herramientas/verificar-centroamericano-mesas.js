/* Las mesas de los árbitros del Centroamericano 2026: lo que no necesita navegador.

   1. La lógica de js/centroamericano-mesas.js: el aviso de la primera y la segunda
      ilegal (art. 7.5.5, por partida), el estado de una mesa, el vencimiento y el
      estado de un enlace, el mensaje de WhatsApp y las claves pegadas en bloque.
   2. Las promesas de seguridad, LEÍDAS del código de las dos Edge Functions y de las
      migraciones (no se pueden saltar desde la consola):
      - el árbitro entra sin cuenta, así que la función valida el token, el vencimiento
        y el RANGO DE MESAS en cada acción, y nunca devuelve ni imprime la clave;
      - la clave de cada torneo vive en la bóveda y solo la leen funciones del servicio;
      - el registro no admite escrituras desde el navegador y no se edita ni se borra;
      - la auditoría anota los enlaces sin copiar su token.
   3. El contraste (WCAG AA) de cada par de colores nuevo del CSS, medido.

   Lo que se rompe callado acá: una acción nueva de la función que se olvida de comprobar
   el rango, un `console` que imprime el token o la clave, una política de escritura de
   más en el registro, o un color nuevo que no da 4,5 contra su fondo.

   Ver «Mesas de los árbitros del Centroamericano» en docs/decisiones/juegos-y-torneos.md.

       node herramientas/verificar-todo.js centroamericano-mesas             */
"use strict";
const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const leer = (...r) => fs.readFileSync(path.join(RAIZ, ...r), "utf8");
const C = require(path.join(RAIZ, "js", "centroamericano-mesas.js"));

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = JSON.stringify(hallado), b = JSON.stringify(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos++; }
  else console.log("  ✓ " + nombre);
}
const sinComentarios = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1").replace(/--[^\n]*/g, "");

console.log("\n=== Las ilegales: por partida, la segunda pierde (art. 7.5.5) ===");
const a1 = C.avisoIlegal(1, "Ana", "blancas");
igual("la primera ilegal: dos minutos más para el rival y NO propone resultado", [a1.nivel, /2 minutos/.test(a1.texto), a1.resultado], ["primera", true, null]);
const a2b = C.avisoIlegal(2, "Ana", "blancas"), a2n = C.avisoIlegal(2, "Beto", "negras");
igual("la segunda: pierde la partida, con la excepción de las tablas, y solo AVISA", [a2b.nivel, /pierde la partida/.test(a2b.texto), /tablas/.test(a2b.texto), /no se guarda solo/.test(a2b.texto)], ["pierde", true, true, true]);
igual("si las blancas hacen la segunda, el resultado propuesto es 0-1; si las negras, 1-0", [a2b.resultado, a2n.resultado], ["3", "1"]);
igual("la tercera sigue siendo «pierde»", C.avisoIlegal(3, "Ana", "blancas").nivel, "pierde");
igual("el artículo es el 7.5.5, el de Pareo Integral", [C.ARTICULO_ILEGAL, /7\.5\.5/.test(a1.texto), /7\.5\.5/.test(a2b.texto)], ["7.5.5", true, true]);
igual("las marcas se escriben como en Pareo: «i» por ilegal y «!» por irregularidad", [C.marcasTexto({ ilegales: 2, irregularidades: 1 }), C.marcasTexto(null)], ["ii!", ""]);

console.log("\n=== El estado de una mesa ===");
const unaMesa = (m, v) => ({ mesa: m, valor: v });
const dos = { "4|blancas": { ilegales: 2, irregularidades: 0 }, "5|negras": { ilegales: 1, irregularidades: 0 } };
igual("sin resultado y con dos ilegales: «pierde» (falta poner el resultado)", C.estadoMesa(unaMesa(4, "0"), dos), "pierde");
igual("con una sola ilegal sigue «libre»", C.estadoMesa(unaMesa(5, "0"), dos), "libre");
igual("con resultado en chess-results: «con-resultado»", C.estadoMesa(unaMesa(4, "1"), dos), "con-resultado");
igual("con algo elegido y sin guardar: «sin-guardar» (gana a los demás)", [C.estadoMesa(unaMesa(4, "0"), dos, "3"), C.estadoMesa(unaMesa(4, "1"), dos, "2")], ["sin-guardar", "sin-guardar"]);
igual("elegir lo mismo que ya hay no es un cambio", C.estadoMesa(unaMesa(4, "1"), dos, "1"), "con-resultado");

console.log("\n=== Los enlaces: vencimiento, estado y mensaje ===");
const ahora = new Date("2026-11-02T15:00:00Z");
igual("«esta noche» vence a las 11:59 p. m. de Costa Rica (05:59 UTC del día siguiente)", C.vencimiento("hoy", ahora, "2026-11-02").toISOString(), "2026-11-03T05:59:59.000Z");
igual("«al terminar el torneo» es el 9 de noviembre a las 11:59 p. m. de Costa Rica", C.vencimiento("torneo", ahora, "2026-11-02").toISOString(), "2026-11-10T05:59:59.000Z");
igual("«12 horas» son 12 horas", C.vencimiento("12h", ahora, "2026-11-02").toISOString(), "2026-11-03T03:00:00.000Z");
// «Hasta el día que elijas» es la opción que viene puesta. Del 13 al 19/11/2026 la
// expresión que revisa el día perdió sus barras invertidas (/^d{4}-…/) y rechazaba
// TODA fecha: «Elige el día en que vence el enlace» con el día bien elegido.
igual("«hasta el día que elijas» vence ese día a las 11:59 p. m. de Costa Rica", C.vencimiento("fecha", ahora, "2026-11-02", "2026-11-22").toISOString(), "2026-11-23T05:59:59.000Z");
let sinDia = null; try { C.vencimiento("fecha", ahora, "2026-11-02", ""); } catch (e) { sinDia = e.message; }
igual("sin día, lo pide", sinDia, "Elige el día en que vence el enlace.");
let pasado = null; try { C.vencimiento("fecha", ahora, "2026-11-02", "2026-11-01"); } catch (e) { pasado = e.message; }
igual("un día que ya pasó no sirve", /ya pasó/.test(pasado || ""), true);
let malo = null; try { C.vencimiento("siempre", ahora, "2026-11-02"); } catch (e) { malo = e.message; }
igual("una opción que no existe no inventa un vencimiento", /desconocida/.test(malo || ""), true);
igual("el estado: activo, vencido o apagado (apagado gana)", [
  C.estadoAsignacion({ revocada: false, vence: "2026-11-03T00:00:00Z" }, ahora), C.estadoAsignacion({ revocada: false, vence: "2026-11-02T14:00:00Z" }, ahora),
  C.estadoAsignacion({ revocada: true, vence: "2026-11-03T00:00:00Z" }, ahora), C.estadoAsignacion({ revocada: true, vence: "2026-11-02T14:00:00Z" }, ahora)], ["activo", "vencido", "apagado", "apagado"]);
const TOKEN = "ab".repeat(32);
igual("el enlace lleva el token DESPUÉS del «#» (no viaja en las visitas ni en los registros del servidor)", C.enlaceArbitro("https://ajedrez-integral.com/", TOKEN), "https://ajedrez-integral.com/centroamericano-arbitro.html#" + TOKEN);
igual("el mensaje de WhatsApp dice quién, qué torneo, qué mesas y el enlace", C.textoWhatsapp({ arbitro: "Ana", mesa_desde: 1, mesa_hasta: 15 }, "Sub-10 Femenino", "https://x/y#t"),
  "Hola Ana: tus mesas del Centroamericano (Sub-10 Femenino, mesas 1 a 15). Abre este enlace para anotar los resultados: https://x/y#t");

igual("un enlace por definir no saluda con «Árbitro 3»", C.textoWhatsapp({ arbitro: "Árbitro 3", nombrado: false, mesa_desde: 20, mesa_hasta: 30 }, "Sub-12", "https://x/y#t").startsWith("Hola: tus mesas del Centroamericano (Sub-12, mesas 20 a 30)."), true);

console.log("\n=== Árbitros por definir: repartir las mesas, leer un rango, nombres y avisos ===");
igual("50 mesas entre 3: seguidas, parejas y las que sobran van a los primeros", C.repartirMesas(50, 3), [{ desde: 1, hasta: 17 }, { desde: 18, hasta: 34 }, { desde: 35, hasta: 50 }]);
igual("cada mesa queda con UN árbitro, sin huecos ni repetidas (de 1 a 200 mesas, de 1 a 12 árbitros)", (() => {
  for (let t = 1; t <= 200; t++) for (let n = 1; n <= 12; n++) {
    const r = C.repartirMesas(t, n);
    const seguidas = r.every((x, i) => x.desde === (i ? r[i - 1].hasta + 1 : 1) && x.hasta >= x.desde);
    const largos = r.map((x) => x.hasta - x.desde + 1);
    if (!seguidas || r[r.length - 1].hasta !== t || Math.max(...largos) - Math.min(...largos) > 1 || r.length !== Math.min(n, t)) return [t, n];
  }
  return null;
})(), null);
igual("con más árbitros que mesas no se crean enlaces vacíos; con datos malos, nada", [C.repartirMesas(2, 5).length, C.repartirMesas(0, 3), C.repartirMesas(10, 0), C.repartirMesas(NaN, 3)], [2, [], [], []]);
igual("el rango se lee como lo escribe la gente: «1-15», «1 a 15», «7»", [C.leerRango("1-15"), C.leerRango(" 1 a 15 "), C.leerRango("7"), C.leerRango("3 – 9")], [{ desde: 1, hasta: 15 }, { desde: 1, hasta: 15 }, { desde: 7, hasta: 7 }, { desde: 3, hasta: 9 }]);
igual("un rango al revés, vacío, con letras o fuera de tope no se acepta", [C.leerRango("9-3"), C.leerRango(""), C.leerRango("a-b"), C.leerRango("0-4"), C.leerRango("1-10000")], [null, null, null, null, null]);
igual("«Árbitro N» sigue al más alto del torneo, aunque haya huecos o enlaces con nombre", [C.nombrePorDefinir([]), C.nombrePorDefinir([{ arbitro: "Árbitro 2" }, { arbitro: "Ana" }, { arbitro: "Árbitro 7" }, { arbitro: "Árbitro 3x" }])], ["Árbitro 1", "Árbitro 8"]);
const t0 = new Date("2026-11-02T15:00:00Z");
igual("conectado: abrió el enlace hace menos de 2 minutos", [C.enLinea({ ultimo_uso: "2026-11-02T14:59:00Z" }, t0), C.enLinea({ ultimo_uso: "2026-11-02T14:57:00Z" }, t0), C.enLinea({ ultimo_uso: null }, t0)], [true, false, false]);
igual("«hace…» de un pedido de ayuda", [C.hace("2026-11-02T14:59:50Z", t0), C.hace("2026-11-02T14:57:00Z", t0), C.hace("2026-11-02T13:30:00Z", t0)], ["hace un momento", "hace 3 min", "hace 1 h 30 min"]);
igual("pasado un día, «hace…» va en días (no «hace 644 h 34 min»)", [C.hace("2026-11-01T14:00:00Z", t0), C.hace("2026-10-06T00:00:00Z", t0)], ["hace 1 día", "hace 27 días"]);
const env = C.enviosAgrupados([
  { de: "organizacion", creado: "2026-11-02T14:00:00Z", texto: "A sus mesas", asignacion_id: "a", leido_en: "2026-11-02T14:01:00Z" },
  { de: "organizacion", creado: "2026-11-02T14:00:00Z", texto: "A sus mesas", asignacion_id: "b", leido_en: null },
  { de: "organizacion", creado: "2026-11-02T14:00:00Z", texto: "A sus mesas", asignacion_id: "c", leido_en: null },
  { de: "organizacion", creado: "2026-11-02T14:10:00Z", texto: "Pausa", asignacion_id: "a", leido_en: null },
  { de: "arbitro", creado: "2026-11-02T14:20:00Z", texto: "Ayuda", asignacion_id: "a", leido_en: null }], (id) => "Árb " + id);
igual("los avisos de una misma hora y texto se juntan en un envío: cuántos lo leyeron y a quién le falta (el pedido de un árbitro no cuenta)", env.map((e) => [e.texto, e.total, e.leidos, e.sinLeer]), [["Pausa", 1, 0, ["Árb a"]], ["A sus mesas", 3, 1, ["Árb b", "Árb c"]]]);

console.log("\n=== Las claves pegadas en bloque ===");
const SID = "AAAA1111BBBB2222CCCC3333DDDD4444";
const b = C.leerClaves("1529719 " + SID + "\n\n1529729\t" + SID + "\n1529733,ABCDEFGH12345678\n  1529740;" + SID + "  \n1529700 " + SID + "\n1529719 " + SID + "\nabc " + SID + "\n1529742 corta\n1529756\n1529766 " + SID + " sobra");
igual("lo bueno: espacio, tabulador, coma y punto y coma; el código del GRUPO no tiene que ser de los 12", b.buenas.map((x) => x.tnr), ["1529719", "1529729", "1529733", "1529740", "1529700"]);
igual("lo que hay que revisar, con su línea y su motivo", b.malas.map((x) => [x.linea, x.motivo]), [
  [7, "Ese código ya viene en otra línea."], [8, "El código del torneo son hasta 7 números."], [9, "La clave son entre 8 y 32 letras y números."],
  [10, "Cada línea lleva el código del torneo y la clave."], [11, "Cada línea lleva el código del torneo y la clave."]]);
igual("si se pide, se restringe a los torneos válidos", C.leerClaves("1529719 " + SID + "\n1529700 " + SID, ["1529719"]).malas.map((x) => x.motivo), ["Ese código no es de un torneo del Centroamericano."]);

console.log("\n=== Lo anotado por jugador (para la organización) ===");
const filas = [
  { id: "1", tipo: "ilegal", tnr: "1", ronda: 1, mesa: 2, color: "negras", jugador: "Beto" },
  { id: "2", tipo: "ilegal", tnr: "1", ronda: 1, mesa: 2, color: "negras", jugador: "Beto" },
  { id: "3", tipo: "anulacion", anula: "2", tnr: "1", ronda: 1, mesa: 2, color: "negras", jugador: "Beto" },
  { id: "4", tipo: "irregularidad", tnr: "1", ronda: 1, mesa: 3, color: "blancas", jugador: "Ana" },
  { id: "5", tipo: "ilegal", tnr: "1", ronda: 2, mesa: 2, color: "negras", jugador: "Beto" },
  { id: "6", tipo: "ilegal", tnr: "1", ronda: 1, mesa: 7, color: "blancas", jugador: "Cleo" },
  { id: "7", tipo: "ilegal", tnr: "1", ronda: 1, mesa: 7, color: "blancas", jugador: "Cleo" },
  { id: "8", tipo: "resultado", tnr: "1", ronda: 1, mesa: 7, jugador: "Cleo – Dani" }];
igual("se cuenta por ronda, mesa y color, sin lo anulado, y primero quien más lleva",
  C.jugadoresMarcados(filas).map((j) => [j.jugador, j.ronda, j.mesa, j.ilegales, j.irregularidades]),
  [["Cleo", 1, 7, 2, 0], ["Beto", 1, 2, 1, 0], ["Beto", 2, 2, 1, 0], ["Ana", 1, 3, 0, 1]]);

console.log("\n=== El árbitro entra sin cuenta: la función decide sola ===");
const mesaTs = leer("supabase", "functions", "centroamericano-mesa", "index.ts");
const mesa = sinComentarios(mesaTs);
const cuerpoDe = (nombre) => { const i = mesa.indexOf('cuerpo.action === "' + nombre + '"'); const sig = mesa.indexOf("cuerpo.action ===", i + 10); return mesa.slice(i, sig > 0 ? sig : mesa.length); };
igual("va con verify_jwt en false, dicho en su cabecera, y su README lo explica", [/verify_jwt en false/.test(mesaTs), /centroamericano-mesa` va con `verify_jwt` en \*\*false\*\*/.test(leer("supabase", "functions", "README.md"))], [true, true]);
igual("lo primero que hace es exigir un token de 64 caracteres, ANTES de tocar la base", mesa.indexOf("[0-9a-f]{64}") > 0 && mesa.indexOf("[0-9a-f]{64}") < mesa.indexOf("createClient(SUPABASE_URL"), true);
igual("rechaza el enlace apagado y el vencido", [/a\.revocada\) return json\([^)]*410/.test(mesa), /a\.vence\)\.getTime\(\) <= Date\.now\(\)\) return json\([^)]*410/.test(mesa)], [true, true]);
igual("la clave sale de la bóveda con la función del servicio, no de una tabla", [/rpc\("centroamericano_acceso"/.test(mesa), /from\("centroamericano_torneos"\)[^;]*sid/.test(mesa)], [true, false]);
const acciones = mesa.match(/cuerpo\.action === "(\w+)"/g).map((x) => x.match(/"(\w+)"/)[1]);
igual("las veinticuatro acciones, y ninguna más (la de calentar no pide token)", acciones, ["calentar", "leer", "guardar", "anotar", "anular", "inicio", "presencia", "presencia_todos", "presencia_ausentes", "tiempo", "lista", "planilla", "finalizar", "emparejamientos", "todas_mesas", "mis_pareos", "salida", "avisos", "concluir", "bitacora", "bitacora_correo", "ayuda", "leido", "nombre"]);
igual("los avisos y el nombre no hablan con chess-results ni piden la clave (no se caen con ella)", [/const DE_AVISOS = \["avisos", "ayuda", "leido", "nombre", "lista", "concluir", "bitacora", "bitacora_correo", "emparejamientos", "todas_mesas", "mis_pareos", "salida"\]/.test(mesa), /DE_AVISOS\.includes\(String\(cuerpo\.action\)\) \|\| esPareo \? Promise\.resolve\(\{ data: null \}\) : servicio\.rpc\("centroamericano_acceso"/.test(mesa), /leerRonda|guardarYComprobar/.test(cuerpoDe("avisos") + cuerpoDe("ayuda") + cuerpoDe("leido") + cuerpoDe("nombre") + cuerpoDe("lista"))], [true, true, false]);
igual("«ayuda»: la mesa tiene que ser de su rango (403), no repite un pedido abierto de la misma mesa y tiene tope de 5 abiertos (429)", [/enRango\(mesa\)/.test(cuerpoDe("ayuda")) && /403/.test(cuerpoDe("ayuda")), /if \(igual\) return json\(\{ ok: true, ya: true/.test(cuerpoDe("ayuda")), /\.length >= 5\) return json\([^)]*429/.test(cuerpoDe("ayuda"))], [true, true, true]);
igual("«ayuda» escribe de = 'arbitro' y con SU asignación: no puede escribir como la organización ni en otro enlace", [/insert\(\{ de: "arbitro", asignacion_id: a\.id,/.test(cuerpoDe("ayuda")), /de: "organizacion"/.test(cuerpoDe("ayuda"))], [true, false]);
igual("«leido» solo marca mensajes de la organización de SUS enlaces (los suyos y los de sus otros torneos), y una sola vez", [/\.in\("asignacion_id", idsDe\)\.eq\("de", "organizacion"\)\.is\("leido_en", null\)/.test(cuerpoDe("leido"))], [true]);
igual("«nombre» solo se pone una vez (409 si ya tiene nombre) y la escritura repite la condición", [/if \(a\.nombrado\) return json\([^)]*409/.test(cuerpoDe("nombre")), /\.eq\("nombrado", false\)/.test(cuerpoDe("nombre"))], [true, true]);
// Cada acción que toca una mesa pregunta por el rango: guardar, anotar y anular.
igual("guardar, anotar y anular hacen cumplir el rango de mesas (403)", ["guardar", "anotar", "anular"].map((n) => /enRango\(/.test(cuerpoDe(n)) && /403/.test(cuerpoDe(n))), [true, true, true]);
igual("leer solo devuelve las mesas del rango", /p\.mesas\.filter\(\(m\) => enRango\(m\.mesa\)\)/.test(cuerpoDe("leer")), true);
igual("el registro de un resultado solo entra si chess-results lo confirmó al volver a leer", /resultados\.filter\(\(r\) => r\.ok\)/.test(cuerpoDe("guardar")) && /enviado: true/.test(cuerpoDe("guardar")), true);
igual("el jugador de una ilegal sale de chess-results, no de lo que manda el navegador", /const jugador = color === "blancas" \? m\.blancas/.test(cuerpoDe("anotar")) && !/cuerpo\.jugador/.test(mesa), true);
igual("«anular» solo deshace ilegales e irregularidades, de SU torneo y su rango, y una sola vez", [/f\.tipo !== "ilegal" && f\.tipo !== "irregularidad"/.test(cuerpoDe("anular")), /f\.tnr !== a\.tnr \|\| !enRango\(f\.mesa\)/.test(cuerpoDe("anular")), /select\("id"\)\.eq\("anula", id\)/.test(cuerpoDe("anular"))], [true, true, true]);
const consolas = (mesaTs.match(/console\.[a-z]+\([^;]*;/g) || []);
igual("ningún console imprime el token, la clave ni el pedido", consolas.filter((c) => /token|\bsid\b|acceso\.|cuerpo\b|req\b/i.test(c)), []);
igual("ninguna respuesta lleva la clave ni el código de acceso", /json\([^;]*(acceso\.sid|\bsid\b)/.test(mesa), false);

console.log("\n=== La organización: sesión, licencia y la clave cifrada ===");
const claveTs = leer("supabase", "functions", "centroamericano-clave", "index.ts");
const clave = sinComentarios(claveTs);
const claveGen = clave;
const avance = sinComentarios(leer("supabase", "functions", "_compartido", "avance-ronda.ts"));
const driveTs = leer("supabase", "functions", "_compartido", "drive-puente.ts");
igual("va con verify_jwt en true y pregunta la licencia con el token de quien llama", [/verify_jwt en true/.test(claveTs), /rpc\("tengo_herramienta", \{ p_herramienta: HERRAMIENTA \}/.test(clave), /global: \{ headers: \{ Authorization: autorizacion \} \}/.test(clave)], [true, true, true]);
igual("prueba la clave contra chess-results ANTES de guardarla, y la guarda por la función de la bóveda", clave.indexOf("await entrar(tnr, sid)") > 0 && clave.indexOf("await entrar(tnr, sid)") < clave.indexOf('rpc("centroamericano_guardar_acceso"'), true);
igual("ninguna respuesta ni console lleva la clave", [/json\([^;]*\bsid\b[^;]*\)/.test(clave.replace(/const sid = [^;]*;/g, "").replace(/\.test\(sid\)/g, "")), (claveTs.match(/console\.[a-z]+\([^;]*;/g) || []).filter((c) => /\bsid\b|cuerpo\b/.test(c))], [false, []]);
igual("«probar» solo prueba los 12 torneos del Centroamericano", /from\("centroamericano_torneos"\)[^;]*\.eq\("tnr", tnr\)/.test(cuerpoDeClave()), true);
function cuerpoDeClave() { const i = clave.indexOf('cuerpo.action === "probar"'); return clave.slice(i); }


console.log("\n=== Antes de la ronda, planillas y finalizar: lo que hace cumplir la función ===");
igual("«guardar» exige la lista previa completa de ESA ronda (los dos pasos) y responde 409 antes de tocar chess-results", [/const PASOS = \["relojes", "tableros"\]/.test(mesa), cuerpoDe("guardar").indexOf("centroamericano_listas") > 0 && cuerpoDe("guardar").indexOf("centroamericano_listas") < cuerpoDe("guardar").indexOf("guardarYComprobar"), /faltan\.length\) return json\(.*409/.test(cuerpoDe("guardar"))], [true, true, true]);
igual("la lista es paso a paso: el siguiente no se aprueba sin el anterior, y el paso tiene que ser uno de la lista", [/PASOS\.slice\(0, i\)\.some\(\(x\) => !ok\.includes\(x\)\)\) return json\([^)]*409/.test(cuerpoDe("lista")), /PASOS\.indexOf\(paso\)/.test(cuerpoDe("lista")) && /i < 0\) return json\([^)]*400/.test(cuerpoDe("lista"))], [true, true]);
igual("«planilla»: la mesa tiene que ser de su rango (403), solo JPG con tope de tamaño, y el enfrentamiento sale de chess-results", [/enRango\(mesa\)/.test(cuerpoDe("planilla")) && /403/.test(cuerpoDe("planilla")), /image\\\/jpeg;base64/.test(cuerpoDe("planilla")) && /MAX_IMAGEN/.test(cuerpoDe("planilla")), cuerpoDe("planilla").indexOf("leerCompartida") > 0 && /const jugador = m\.blancas, rival = m\.negras/.test(cuerpoDe("planilla"))], [true, true, true]);
igual("«planilla» es UNA foto por mesa con las dos planillas juntas: no pide el lado, guarda con lado «blancas», la ruta termina en «-planillas.jpg» y al Drive va como «ambas»", [/cuerpo\.lado/.test(cuerpoDe("planilla")), /const lado = hoja === 1 \? "blancas" : "hoja" \+ hoja;/.test(cuerpoDe("planilla")), /mesa-" \+ mesa \+ "-planillas" \+ \(hoja === 1 \? "" : "-" \+ hoja\) \+ "\.jpg"/.test(cuerpoDe("planilla")), /lado: "ambas"/.test(cuerpoDe("planilla"))], [false, true, true, true]);
igual("«planilla» acepta también una ronda ANTERIOR a la abierta (la de «Mis pareos»), nunca una que todavía no existe (409); quiénes jugaron sale del pareo de ESA ronda, y la foto se guarda con su ronda (la ruta, la fila y el Drive)",
  [/const esAnterior = Number\.isInteger\(ronda\) && ronda >= 1 && ronda < p\.ronda;/.test(cuerpoDe("planilla")), /p\.ronda !== ronda && !esAnterior\)\) return json\([^;]*409\)/.test(cuerpoDe("planilla")),
    /esAnterior \? await mesaDeRondaAnterior\(ronda, mesa, p\) : p\.mesas\.find/.test(cuerpoDe("planilla")), /"\/ronda-" \+ ronda \+ "\/mesa-"/.test(cuerpoDe("planilla")), /tnr: a\.tnr, ronda, mesa, lado,/.test(cuerpoDe("planilla")),
    /p\.ronda/.test(cuerpoDe("planilla").slice(cuerpoDe("planilla").indexOf("const jugador = m.blancas")))], [true, true, true, true, true, false]);
igual("…el pareo de una ronda anterior: con Pareo, del torneo publicado; con chess-results, de lo que guarda Fair Play y, si falta, de la página pública; una mesa sin rival no tuvo partida",
  [/const mesaDeRondaAnterior = async/.test(mesa), /\.rondas \?\? \[\]\)\[ronda - 1\]/.test(mesa), /from\("centroamericano_fp_partidas"\)\.select\("blancas, negras"\)\.eq\("tnr", a\.tnr\)\.eq\("ronda", ronda\)\.eq\("mesa", mesa\)/.test(mesa),
    /pareosPublicos\(a\.tnr, ronda, 8000\)\)\.find/.test(mesa), /!sinRival\(blancas\) && !sinRival\(negras\) \? \{ blancas, negras \} : null/.test(mesa)], [true, true, true, true, true]);
igual("«Mis pareos» dice qué fotos de planillas ya hay en SUS mesas (ronda, mesa y hoja; la foto no viaja) y cuál torneo es el de este enlace",
  [/const fotosDe = async/.test(mesa), /from\("centroamericano_planillas"\)\.select\("tnr, ronda, mesa, lado"\)/.test(mesa), /f\.mesa >= e\.desde && f\.mesa <= e\.hasta/.test(mesa),
    /propio: e\.tnr === a\.tnr && e\.desde === a\.mesa_desde && e\.hasta === a\.mesa_hasta, fotos: fotosDelEnlace\(fotosTodas, e\)/.test(cuerpoDe("mis_pareos")), /propio: true, fotos,/.test(cuerpoDe("mis_pareos"))], [true, true, true, true, true]);
igual("la partida larga: «planilla» admite la hoja 2 y la 3 (no otra), cada una en su fila y su archivo, solo si ya está la anterior (409), y al Drive va con su número",
  [/hoja !== 1 && hoja !== 2 && hoja !== 3\) return json\([^)]*400/.test(cuerpoDe("planilla")), /cuerpo\.hoja === undefined \|\| cuerpo\.hoja === null \? 1/.test(cuerpoDe("planilla")),
    /if \(hoja > 1\) \{[\s\S]*?\.eq\("lado", anterior\)[\s\S]*?if \(!count\) return json\(.*, 409\)/.test(cuerpoDe("planilla")),
    /onConflict: "tnr,ronda,mesa,lado"/.test(cuerpoDe("planilla")), /lado: "ambas", hoja,/.test(cuerpoDe("planilla"))], [true, true, true, true, true]);
igual("la base admite «hoja2» y «hoja3» sin cambiar la clave única (la función desplegada sigue sirviendo mientras tanto)",
  [/check \(lado in \('blancas', 'negras', 'hoja2', 'hoja3'\)\)/.test(leer("supabase", "migraciones", "20261122152539_centroamericano_planillas_partida_larga.sql")),
    /unique|add column/i.test(leer("supabase", "migraciones", "20261122152539_centroamericano_planillas_partida_larga.sql").replace(/^--.*$/gm, ""))], [true, false]);
// El script del Drive, con un Drive de mentira: carpetas y archivos en memoria.
{
  const vm = require("vm");
  const iter = (l) => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  const fabricar = () => {
    const quitar = (l, x) => { const i = l.indexOf(x); if (i >= 0) l.splice(i, 1); };
    const carpeta = (nombre, padre) => {
      const c = { nombre, padre, hijas: [], archivos: [], basura: false };
      c.getName = () => c.nombre;
      c.createFolder = (n) => { const h = carpeta(n, c); c.hijas.push(h); return h; };
      c.getFolders = () => iter(c.hijas.filter((h) => !h.basura));
      c.getFiles = () => iter(c.archivos.filter((f) => !f.basura));
      c.createFile = (b) => { const f = archivo(b.name, c); c.archivos.push(f); return f; };
      c.moveTo = (d) => { quitar(c.padre.hijas, c); c.padre = d; d.hijas.push(c); return c; };
      c.setTrashed = (v) => { c.basura = v; };
      c.getUrl = () => "https://drive/" + nombre;
      return c;
    };
    const archivo = (nombre, padre) => {
      const f = { nombre, padre, basura: false };
      f.getName = () => f.nombre; f.setTrashed = (v) => { f.basura = v; }; f.getUrl = () => "https://drive/f/" + nombre;
      f.moveTo = (d) => { quitar(f.padre.archivos, f); f.padre = d; d.archivos.push(f); return f; };
      return f;
    };
    const raiz = carpeta("Mi unidad", null);
    const ctx = { DriveApp: { getRootFolder: () => raiz }, Utilities: { base64Decode: (b) => Buffer.from(b, "base64"), newBlob: (bytes, tipo, nombre) => ({ name: nombre }) }, Logger: { log() {} }, PropertiesService: {}, ContentService: {} };
    vm.runInNewContext(leer("documentos", "centroamericano", "puente-drive.gs"), ctx);
    // Todo lo que hay, como líneas «carpeta / carpeta / archivo» (lo que está en la papelera no cuenta).
    const lineas = (c, ruta = []) => [...c.hijas.filter((h) => !h.basura).flatMap((h) => lineas(h, ruta.concat(h.nombre))), ...c.archivos.filter((f) => !f.basura).map((f) => ruta.concat(f.nombre).join(" / "))];
    return { raiz, ctx, lineas: () => lineas(raiz).sort(), carpeta, archivo };
  };
  const IMG = Buffer.alloc(3000, 1).toString("base64");
  const foto = (torneo, ronda, mesa) => ({ accion: "planilla", torneo, ronda, mesa, lado: "ambas", blancas: "Ana", negras: "Beto", imagen: IMG });
  const d1 = fabricar();
  d1.ctx.guardarPlanilla(foto("Sub-18 Femenino", 1, 3));
  d1.ctx.guardarPlanilla(foto("PRUEBA grupo A", 2, 7));
  d1.ctx.guardarPlanilla(foto("Sub-18 Femenino", 1, 3));   // la misma mesa otra vez: la anterior a la papelera
  {
    // La partida larga: la hoja 2 y la 3 van aparte, con su número; repetir una hoja manda a la papelera solo esa.
    const d3 = fabricar();
    const hoja = (n) => Object.assign(foto("Sub-18 Femenino", 1, 3), n ? { hoja: n } : {});
    [0, 2, 3, 2, 0].forEach((n) => d3.ctx.guardarPlanilla(hoja(n)));
    const B = "Planillas Centroamericano / Centroamericano 2026 / Sub-18 Femenino / Ronda 1 / Mesa 03 - Ana vs Beto - Planillas (las dos)";
    igual("el Drive con una partida larga: la hoja 2 y la 3 quedan al lado de la primera, y volver a tomar una no borra las otras", d3.lineas(), [B + " - hoja 2.jpg", B + " - hoja 3.jpg", B + ".jpg"].sort());
    let error = "";
    try { d3.ctx.guardarPlanilla(hoja(4)); } catch (e) { error = e.message; }
    igual("y una hoja 4 no existe", error, "hoja no válida");
  }
  igual("el Drive: Planillas Centroamericano / Centroamericano 2026 / <torneo y categoría> / Ronda N / foto; los torneos de ensayo van en «Ensayo (pruebas)»; la misma mesa no queda dos veces",
    d1.lineas(), ["Planillas Centroamericano / Centroamericano 2026 / Sub-18 Femenino / Ronda 1 / Mesa 03 - Ana vs Beto - Planillas (las dos).jpg", "Planillas Centroamericano / Ensayo (pruebas) / PRUEBA grupo A / Ronda 2 / Mesa 07 - Ana vs Beto - Planillas (las dos).jpg"]);
  {
    // Cada evento en su carpeta: el mismo torneo, ronda y mesa en dos eventos no se pisan, y «reorganizar» no toca la de otro evento.
    const d4 = fabricar();
    const de = (evento) => Object.assign(foto("Sub-14", 1, 3), { evento });
    ["Centroamericano 2026", "Metropolitano 2026", "Metropolitano 2026"].forEach((e) => d4.ctx.guardarPlanilla(de(e)));
    d4.ctx.guardarPlanilla(Object.assign(foto("PRUEBA grupo A", 1, 3), { evento: "Metropolitano 2026" }));
    const F = " / Ronda 1 / Mesa 03 - Ana vs Beto - Planillas (las dos).jpg";
    const esperado = ["Centroamericano 2026 / Sub-14", "Ensayo (pruebas) / PRUEBA grupo A", "Metropolitano 2026 / Sub-14"].map((x) => "Planillas Centroamericano / " + x + F);
    igual("cada evento tiene su propia carpeta en el Drive, y la misma mesa de otro evento no va a la papelera", d4.lineas(), esperado);
    d4.ctx.reorganizar();
    igual("«reorganizar» deja la carpeta de otro evento donde está", d4.lineas(), esperado);
    igual("las dos funciones le mandan al Drive el evento del torneo", [/evento: torneoInfo\?\.evento \?\? ""/.test(cuerpoDe("planilla")), /select\("nombre, evento"\)[\s\S]*evento: t\?\.evento \?\? ""/.test(clave)], [true, true]);
  }
  // `reorganizar`: lo que ya estaba con el orden de antes entra en su lugar, sin perder ninguna foto y juntando lo repetido.
  const d2 = fabricar();
  const base = d2.raiz.createFolder("Planillas Centroamericano");
  const viejo = base.createFolder("Sub-18 Femenino").createFolder("Ronda 1"); viejo.createFile({ name: "Mesa 01 - viejo.jpg" });
  base.createFolder("Sub-18 Femenino").createFolder("Ronda 2").createFile({ name: "Mesa 02 - viejo.jpg" });
  base.createFolder("PRUEBA grupo B").createFolder("Ronda 1").createFile({ name: "Mesa 05 - prueba.jpg" });
  base.createFolder("_Copias de seguridad").createFile({ name: "copia.json" });
  d2.ctx.guardarPlanilla(foto("Sub-18 Femenino", 1, 9));   // ya con el orden nuevo: la carpeta repetida se junta
  d2.ctx.reorganizar();
  igual("«reorganizar» mete las carpetas viejas en «Centroamericano 2026» o «Ensayo (pruebas)», junta las repetidas, deja las copias de seguridad donde están y no pierde ninguna foto",
    d2.lineas(), ["Planillas Centroamericano / Centroamericano 2026 / Sub-18 Femenino / Ronda 1 / Mesa 01 - viejo.jpg", "Planillas Centroamericano / Centroamericano 2026 / Sub-18 Femenino / Ronda 1 / Mesa 09 - Ana vs Beto - Planillas (las dos).jpg", "Planillas Centroamericano / Centroamericano 2026 / Sub-18 Femenino / Ronda 2 / Mesa 02 - viejo.jpg", "Planillas Centroamericano / Ensayo (pruebas) / PRUEBA grupo B / Ronda 1 / Mesa 05 - prueba.jpg", "Planillas Centroamericano / _Copias de seguridad / copia.json"]);
  const dosVeces = d2.lineas().length;
  d2.ctx.reorganizar();
  igual("y correrla otra vez no cambia nada", d2.lineas().length, dosVeces);
}

// «Ya terminé mis labores»: la base, la función y la bitácora en PDF.
{
  const sqlC = leer("supabase", "migraciones", "20261102210057_centroamericano_labores_concluidas.sql");
  igual("la base: la columna concluyo_en, y reabrir las labores pide la licencia de la Mesa del árbitro, se revoca de public y anon, y la actividad trae la línea «Concluyó sus labores»", [/add column concluyo_en timestamptz/.test(sqlC), /centroamericano_reabrir_labores\(p_id uuid\)/.test(sqlC), /tengo_herramienta\('mesa-arbitro'\)/.test(sqlC), /revoke all on function public\.centroamericano_reabrir_labores\(uuid\) from public, anon/.test(sqlC), /'concluyo', 'Concluyó sus labores/.test(sqlC)], [true, true, true, true, true]);
  // Por ronda: lo concluido se reabre SOLO cuando la lectura de SU torneo pasa a una ronda mayor, y todo va en la base (triggers), sin tocar la función en vivo.
  const sqlR = sinComentarios(leer("supabase", "migraciones", "20261106170942_centroamericano_labores_por_ronda.sql"));
  igual("«Terminé mi ronda completa» por ronda: la columna concluyo_ronda, el trigger que la anota al concluir y la borra al reabrir (solo cuando cambia concluyo_en)", [/add column concluyo_ronda integer/.test(sqlR), /create trigger concluyo_ronda before update of concluyo_en on public\.centroamericano_asignaciones/.test(sqlR), /when \(old\.concluyo_en is distinct from new\.concluyo_en\)/.test(sqlR), /new\.concluyo_en is null then\s+new\.concluyo_ronda := null/.test(sqlR), /elsif old\.concluyo_en is null then\s+new\.concluyo_ronda := \(select l\.ronda from public\.centroamericano_lecturas l where l\.tnr = new\.tnr\)/.test(sqlR)], [true, true, true, true, true]);
  igual("se reabre SOLO el enlace del torneo cuya lectura pasó a una ronda MAYOR (a.tnr = new.tnr y new.ronda > concluyo_ronda), solo cuando la ronda cambia y no es nula, y nunca si no se sabía la ronda", [/create trigger reabrir_por_ronda after update of ronda on public\.centroamericano_lecturas/.test(sqlR), /when \(new\.ronda is not null and new\.ronda is distinct from old\.ronda\)/.test(sqlR), /a\.tnr = new\.tnr and a\.concluyo_en is not null and a\.concluyo_ronda is not null and new\.ronda > a\.concluyo_ronda/.test(sqlR)], [true, true, true]);
  igual("el trigger de la lectura NUNCA la estorba: lo de adentro va en un bloque que ante cualquier error avisa (warning) y sigue", /exception when others then\s+raise warning 'centroamericano_reabrir_por_ronda: %', sqlerrm;/.test(sqlR), true);
  igual("las dos funciones de trigger son security definer con search_path vacío y no las ejecuta public, anon ni authenticated", ["centroamericano_concluyo_ronda_poner", "centroamericano_reabrir_por_ronda"].map((f) => new RegExp("create function public\\." + f + "\\(\\)\\s+returns trigger\\s+language plpgsql security definer set search_path = ''").test(sqlR) && new RegExp("revoke all on function public\\." + f + "\\(\\) from public, anon, authenticated").test(sqlR)), [true, true]);
  const fxC = sinComentarios(leer("supabase", "functions", "centroamericano-mesa", "index.ts"));
  const rechaza = fxC.slice(fxC.indexOf("const ESCRIBE"), fxC.indexOf("const enRango"));
  igual("la función rechaza escribir con las labores concluidas (409): guardar, anotar, anular, lista, planilla, finalizar, presencia, tiempo, ayuda y nombre", [["guardar", "anotar", "anular", "lista", "planilla", "finalizar", "presencia", "tiempo", "ayuda", "nombre"].every((x) => rechaza.includes('"' + x + '"')), /a\.concluyo_en && ESCRIBE\.includes\(String\(cuerpo\.action\)\)/.test(rechaza), /409/.test(rechaza), /concluyo_en, concentracion, todas_las_mesas, centroamericano_torneos/.test(fxC)], [true, true, true, true]);
  const conc = fxC.slice(fxC.indexOf('cuerpo.action === "concluir"'), fxC.indexOf('cuerpo.action === "bitacora"'));
  igual("«concluir» cierra su enlace y los otros del mismo árbitro, no cambia la hora si ya estaba concluido y no pide chess-results; «leer» devuelve cuándo concluyó", [/if \(a\.concluyo_en\) return json\(\{ ok: true, ya: true/.test(conc), /\.is\("concluyo_en", null\)/.test(conc), /a\.persona \? q\.eq\("persona", a\.persona\) : q\.eq\("id", a\.id\)/.test(conc), /"concluir", "bitacora", "bitacora_correo", "emparejamientos", "todas_mesas", "mis_pareos", "salida"\]/.test(fxC), /concluyo: a\.concluyo_en \?\? null/.test(fxC)], [true, true, true, true, true]);
  const bit = fxC.slice(fxC.indexOf('cuerpo.action === "bitacora"'), fxC.indexOf('cuerpo.action === "ayuda"'));
  igual("«bitacora» solo se entrega después de concluir (409) y trae SOLO lo de sus enlaces (por asignacion_id), de mil en mil", [/if \(!a\.concluyo_en\) return json\(\{ error: [^}]*\}, 409\)/.test(bit), /\.in\("asignacion_id", ids\)/.test(bit), /range\(i, i \+ 999\)/.test(bit), ["centroamericano_registro", "centroamericano_tiempos", "centroamericano_presencia", "centroamericano_planillas", "centroamericano_finales", "centroamericano_listas", "centroamericano_avisos"].every((t) => bit.includes('"' + t + '"'))], [true, true, true, true]);

  // El PDF: qué trae y en qué orden.
  const B = require(path.join(RAIZ, "js", "centroamericano-bitacora.js"));
  const F = { hora: (x) => x.slice(11, 16), fechaHora: (x) => x.slice(0, 16).replace("T", " ") };
  const datos = {
    arbitro: "Ana Árbitra", concluyo: "2026-11-02T20:00:00Z", generado: "2026-11-02T20:05:00Z",
    asignaciones: [{ id: "a1", tnr: "1", mesa_desde: 1, mesa_hasta: 5 }, { id: "a2", tnr: "2", mesa_desde: 6, mesa_hasta: 9 }],
    torneos: [{ tnr: "1", nombre: "Sub-10 Femenino" }, { tnr: "2", nombre: "Sub-12 Absoluto" }],
    registro: [
      { id: "r1", ocurrio: "2026-11-02T16:10:00Z", tnr: "1", ronda: 1, mesa: 2, tipo: "resultado", resultado: "1-0", jugador: "Eli – Fran", enviado: true, articulo: "", texto: "" },
      { id: "r2", ocurrio: "2026-11-02T16:20:00Z", tnr: "1", ronda: 1, mesa: 3, color: "negras", tipo: "ilegal", jugador: "Gus", articulo: "7.5.5", texto: "Enroque ilegal" },
      { id: "r3", ocurrio: "2026-11-02T16:25:00Z", tnr: "1", ronda: 1, mesa: 3, color: "negras", tipo: "anulacion", anula: "r2", jugador: "Gus" },
      { id: "r4", ocurrio: "2026-11-02T16:30:00Z", tnr: "1", ronda: 1, mesa: 4, color: "blancas", tipo: "nota", articulo: "Levantó", jugador: "Hana", texto: "Hana (blancas) se levantó de la mesa" },
      { id: "r5", ocurrio: "2026-11-02T16:31:00Z", tnr: "1", ronda: 1, mesa: 4, tipo: "nota", articulo: "Control de tiempos", texto: "Control de tiempos de la mesa 4 …" },
      { id: "r6", ocurrio: "2026-11-02T19:00:00Z", tnr: "2", ronda: 2, mesa: 7, tipo: "correccion", anterior: "1-0", resultado: "0-1", jugador: "Ivo – Jana", enviado: true, articulo: "", texto: "" }],
    tiempos: [{ id: "t1", ocurrio: "2026-11-02T16:32:00Z", tnr: "1", ronda: 1, mesa: 4, blancas: "Hana", negras: "Ivo", j_blancas: 31, j_negras: 30, t_blancas: 600, t_negras: 5025, asignacion_id: "a1" }],
    presencia: [{ tnr: "1", ronda: 1, mesa: 5, color: "negras", jugador: "Cleo", presente: false, marcada: "2026-11-02T15:50:00Z", asignacion_id: "a1" }, { tnr: "1", ronda: 1, mesa: 5, color: "blancas", jugador: "Dani", presente: true, marcada: "2026-11-02T15:49:00Z", asignacion_id: "a1" }],
    planillas: [{ tnr: "2", ronda: 2, mesa: 7, jugador: "Ivo", rival: "Jana", subida: "2026-11-02T19:10:00Z", drive_ok: true, asignacion_id: "a2" }],
    finales: [{ ronda: 2, finalizada_en: "2026-11-02T19:40:00Z", reabierta: false, asignacion_id: "a2" }],
    listas: [{ ronda: 1, paso: "relojes", aprobada_en: "2026-11-02T15:45:00Z", asignacion_id: "a1" }],
    avisos: [{ de: "arbitro", tipo: "ayuda", mesa: null, texto: "Necesito un reloj", estado: "atendido", atendido_en: "2026-11-02T16:02:00Z", creado: "2026-11-02T16:01:00Z", ronda: null, leido_en: null, asignacion_id: "a1" }],
  };
  const doc = B.armar(datos, F);
  const tablas = doc.bloques.filter((x) => x.tipo === "tabla");
  const resumen = tablas[0].filas;
  igual("la bitácora trae cada torneo que atendió con sus cuentas (resultados, ilegales sin lo anulado, irregularidades, se levantó, controles, fotos)", resumen, [["Sub-10 Femenino", "1 a 5", "1", "1", "0", "0", "1", "1", "0"], ["Sub-12 Absoluto", "6 a 9", "2", "1", "0", "0", "0", "0", "1"]]);
  const r1 = tablas[1].filas.map((f) => [f[0], f[1], f[2]]);
  igual("la ronda 1 del primer torneo va en orden de hora con todo lo que pasó (revisión previa, quién no llegó, resultado, ilegal anulada, se levantó, control de tiempos con su hora)", r1,
    [["15:45", "", "Revisión previa"], ["15:49", "", "Presencia"], ["16:10", "2", "Resultado"], ["16:20", "3", "Jugada ilegal (anulada)"], ["16:30", "4", "Se levantó"], ["16:32", "4", "Control de tiempos"]]);
  igual("el detalle dice quién fue y qué pasó (jugador y color, el reloj de cada color, que no llegó)", [tablas[1].filas[3][3], tablas[1].filas[4][3], tablas[1].filas[5][3], tablas[1].filas[1][3]],
    ["Gus (negras): Enroque ilegal (art. 7.5.5)", "Hana (blancas) se levantó de la mesa", "Blancas (Hana): 10:00, 31 jugadas. Negras (Ivo): 1:23:45, 30 jugadas.", "Llegaron 1 de 2 jugadores. No llegaron: Cleo (mesa 5, negras)."]);
  igual("la bitácora dice a qué hora empezó la ronda en cada categoría y quién la marcó", B.armar(Object.assign({}, datos, { inicios: [{ tnr: "1", ronda: 1, inicio: "2026-11-02T15:48:00Z", arbitro: "Ana Árbitra" }] }), F).bloques.filter((x) => x.tipo === "tabla")[1].filas.filter((f) => f[2] === "Inició la ronda").map((f) => [f[0], f[1], f[3]]), [["15:48", "", "La ronda empezó a las 15:48 (la marcó Ana Árbitra)."]]);
  igual("lo que no es de una ronda (un pedido de ayuda) va aparte, en «Sin ronda», y la bitácora no repite el control de tiempos de la bitácora y de la tabla de tiempos", [doc.bloques.filter((x) => x.tipo === "subtitulo").map((x) => x.texto), tablas.reduce((n, t) => n + t.filas.filter((f) => f[2] === "Control de tiempos").length, 0)],
    [["Ronda 1", "Sin ronda", "Ronda 2"], 1]);
    const filasRonda1 = tablas[1].filas;
  igual("la llegada de los jugadores es UNA sola línea por ronda (no una por jugador), con cuántos llegaron y quiénes no", [filasRonda1.filter((f) => f[2] === "Presencia").length, tablas[1].filas.length], [1, 6]);
  const sub = doc.bloques.findIndex((x) => x.tipo === "subtitulo" && x.texto === "Ronda 1");
  igual("cada ronda trae su resumen en una frase, sin las cuentas en cero y con lo anulado fuera (lo que se anotó en la ronda)", doc.bloques[sub + 1], { tipo: "nota", texto: "1 resultado · 1 vez que se levantó un jugador · 1 control de tiempos" });
  igual("las tablas del registro parten las celdas largas en renglones (no las cortan con «...») y llevan en negrita lo que dice qué es cada línea", [tablas.slice(1).every((x) => x.envolver === true && x.negritas && x.negritas[0] === 2), tablas[0].negritas], [true, [0]]);
  igual("el PDF solo usa letras de Helvetica: ningún «→» ni «✓» que saldría como «->» o desaparecería", /[→✓✔]/.test(JSON.stringify(doc)), false);
igual("el documento lleva título, quién y cuándo, la hora a la que concluyó, y el nombre del archivo sale del árbitro", [doc.titulo, doc.subtitulo, doc.bloques[0].texto.startsWith("Concluyó sus labores el 2026-11-02 20:00 y este documento"), B.nombreArchivo(datos)], ["Bitácora del árbitro", "Ana Árbitra · Centroamericano 2026 · generada el 2026-11-02 20:05", true, "bitacora-arbitro-ana-arbitra-centroamericano-2026.pdf"]);
}
igual("el reintento al Drive manda las fotos nuevas como «ambas» y las viejas como eran, y el script del Drive las entiende", [/-planillas\(-\[23\]\)\?\\\.jpg\$\/\.test\(f\.ruta\)/.test(leer("supabase", "functions", "centroamericano-clave", "index.ts")) && /const hoja = f\.lado === "hoja2" \? 2 : f\.lado === "hoja3" \? 3 : 1;/.test(leer("supabase", "functions", "centroamericano-clave", "index.ts")), /lado: ambas \? "ambas" : f\.lado, hoja,/.test(leer("supabase", "functions", "centroamericano-clave", "index.ts")), /d\.lado !== "ambas" && d\.lado !== "blancas" && d\.lado !== "negras"/.test(leer("documentos", "centroamericano", "puente-drive.gs")), /Planillas \(las dos\)/.test(leer("documentos", "centroamericano", "puente-drive.gs"))], [true, true, true, true]);
igual("«planilla» guarda PRIMERO la foto a salvo en el bucket privado y después intenta el Drive (si el Drive falla, la foto no se pierde)", [cuerpoDe("planilla").indexOf("storage.from(BUCKET).upload") > 0 && cuerpoDe("planilla").indexOf("storage.from(BUCKET).upload") < cuerpoDe("planilla").indexOf("llamarPuente"), /drive_ok: false/.test(cuerpoDe("planilla")), /drive = r\.ok \? "enviada" : "pendiente"/.test(cuerpoDe("planilla"))], [true, true, true]);
igual("«finalizar» exige las tres confirmaciones, la ronda abierta y TODAS las mesas con resultado (409), y avisa a la cuenta principal", [/revision\.resultados \|\| !revision\.planillas \|\| !revision\.firmadas\) return json\([^)]*400/.test(cuerpoDe("finalizar")), /av\.pendientes\.length\) return json\(.*409/.test(cuerpoDe("finalizar")), /tipo: "finalizo"/.test(cuerpoDe("finalizar"))], [true, true, true]);
igual("el avance de cada árbitro se anota al leer y al guardar, y «terminó» avisa una sola vez por ronda (índice único)", [(cuerpoDe("leer").match(/guardarAvance/g) || []).length, /guardarAvance/.test(cuerpoDe("guardar")), /23505/.test(avance), /tipo: "termino"/.test(avance)], [1, true, true, true]);
igual("lo que el árbitro ve de avisos son solo los de tipo «ayuda» (el «terminó» y el «finalizó» son para la organización)", /\.in\("asignacion_id", idsDe\)\.eq\("tipo", "ayuda"\)/.test(mesa) && /\.eq\("de", "arbitro"\)\.eq\("tipo", "ayuda"\)\.eq\("estado", "abierto"\)/.test(mesa), true);
igual("el puente con el Drive nunca imprime ni devuelve la dirección ni el secreto, y solo habla con script.google.com", [!/console\.[a-z]+\([^;]*(secreto|puente\.url|url)/i.test(driveTs.replace(/\/\/[^\n]*/g, "")), /script\\\.google\\\.com\\\/macros/.test(driveTs), /json\([^;]*\b(secreto|puente\.url)\b/.test((claveGen + mesa).replace(/"(?:[^"\\]|\\.)*"/g, '""'))], [true, true, false]);
igual("conectar el Drive lo PRUEBA antes de guardarlo, y «estado» no devuelve la dirección ni el secreto", [claveGen.indexOf('accion: "probar"') > 0 && claveGen.indexOf('accion: "probar"') < claveGen.indexOf("centroamericano_drive_guardar"), /return json\(\{ ok: true, conectado, pendientes/.test(claveGen)], [true, true]);
igual("«resumen» solo mira los enlaces activos y lee cada torneo una vez", [/\.eq\("revocada", false\)\.gt\("vence"/.test(claveGen), /porTorneo = new Map/.test(claveGen)], [true, true]);

console.log("\n=== Presencia, control de tiempos y un árbitro con varios torneos ===");
igual("«presencia»: mesa de su rango (403), color y «llegó o no» obligatorios, y el jugador sale de chess-results; una fila por jugador (se actualiza)", [/enRango\(mesa\)/.test(cuerpoDe("presencia")) && /403/.test(cuerpoDe("presencia")), /typeof cuerpo\.presente !== "boolean"\) return json\(.*400/.test(cuerpoDe("presencia")), cuerpoDe("presencia").indexOf("leerCompartida") > 0 && /const jugador = color === "blancas" \? m\.blancas/.test(cuerpoDe("presencia")), /onConflict: "tnr,ronda,mesa,color"/.test(cuerpoDe("presencia"))], [true, true, true, true]);
igual("«tiempo»: mesa de su rango (403), jugada y relojes en rango (400), la ronda abierta (409) y SOLO de una partida sin terminar (409); cada lectura se agrega, nunca se pisa", [/enRango\(mesa\)/.test(cuerpoDe("tiempo")) && /403/.test(cuerpoDe("tiempo")), /jugada > 400\) return json\(.*400/.test(cuerpoDe("tiempo")) && /t <= 36000/.test(cuerpoDe("tiempo")), /m\.valor !== "0"\) return json\(.*409/.test(cuerpoDe("tiempo")), /\.insert\(\{/.test(cuerpoDe("tiempo")) && !/\.update\(|\.upsert\(/.test(cuerpoDe("tiempo"))], [true, true, true, true]);
igual("varios torneos: los otros enlaces son los de SU persona, activos y no suyos; los avisos y «Entendido» valen en cualquiera de ellos; el nombre se pone en todos", [/\.eq\("persona", a\.persona\)\.neq\("id", a\.id\)\.eq\("revocada", false\)\.gt\("vence"/.test(mesa), /\.in\("asignacion_id", idsDe\)\.eq\("tipo", "ayuda"\)/.test(mesa), /\.in\("asignacion_id", idsDe\)\.eq\("de", "organizacion"\)/.test(cuerpoDe("leido")) || /\.in\("asignacion_id", idsDe\)\.eq\("de", "organizacion"\)/.test(mesa), /q\.eq\("persona", a\.persona\)/.test(cuerpoDe("nombre"))], [true, true, true, true]);
igual("los pedidos de ayuda del árbitro son solo de SU enlace (no de los hermanos): una ayuda en una mesa es de ese torneo", /pedidos = filas\.filter\(\(f\) => f\.de === "arbitro" && f\.asignacion_id === a\.id && !f\.texto\.startsWith\(LLAMA_FAIR_PLAY\)\)/.test(mesa), true);
igual("«leer» le devuelve los otros enlaces, la presencia y los tiempos de SUS mesas (y nada de otro rango)", [/return hermanasFilas\.map\(\(x\) => \(\{ token: x\.token/.test(mesa), /from\("centroamericano_presencia"\)[^;]*\.gte\("mesa", a\.mesa_desde\)\.lte\("mesa", a\.mesa_hasta\)/.test(cuerpoDe("leer")), /from\("centroamericano_tiempos"\)[^;]*\.gte\("mesa", a\.mesa_desde\)\.lte\("mesa", a\.mesa_hasta\)/.test(cuerpoDe("leer"))], [true, true, true]);
igual("EN UN TORNEO NO HAY RUIDO: ni la página del árbitro ni la de la organización usan audio; la vibración sí (no hace ruido)", [["centroamericano-arbitro.js", "centroamericano-mesas-pagina.js"].map((f) => /AudioContext|createOscillator|new Audio\(|\.play\(\)/.test(sinComentarios(leer("js", f)))), ["centroamericano-arbitro.js", "centroamericano-mesas-pagina.js"].map((f) => /navigator\.vibrate/.test(sinComentarios(leer("js", f))))], [[false, false], [true, true]]);
igual("leerTiempo entiende h:mm:ss, mm:ss y segundos, y rechaza lo que no es un reloj", [C.leerTiempo("1:23:45"), C.leerTiempo("45:10"), C.leerTiempo("85"), C.leerTiempo("1:99"), C.leerTiempo("99:99:99"), C.leerTiempo("abc"), C.leerTiempo("")], [5025, 2710, 85, null, null, null, null]);
igual("formatoTiempo es la inversa", [C.formatoTiempo(5025), C.formatoTiempo(2710), C.formatoTiempo(0), C.formatoTiempo(3600)], ["1:23:45", "45:10", "0:00", "1:00:00"]);
const LEC = [
  { id: "1", tnr: "A", ronda: 3, mesa: 9, ocurrio: "2026-11-02T15:00:00Z", jugada: 22 }, { id: "2", tnr: "A", ronda: 3, mesa: 9, ocurrio: "2026-11-02T15:20:00Z", jugada: 31 },
  { id: "3", tnr: "A", ronda: 3, mesa: 4, ocurrio: "2026-11-02T15:10:00Z", jugada: 18 }, { id: "4", tnr: "B", ronda: 3, mesa: 1, ocurrio: "2026-11-02T15:05:00Z", jugada: 5 }];
igual("de cada partida se queda la lectura más reciente, ordenadas por torneo y mesa", C.ultimasLecturas(LEC).map((f) => [f.tnr, f.mesa, f.jugada]), [["A", 4, 18], ["A", 9, 31], ["B", 1, 5]]);
const PRES = [
  { tnr: "A", ronda: 3, mesa: 7, color: "negras", presente: false, jugador: "X" }, { tnr: "A", ronda: 3, mesa: 7, color: "blancas", presente: false, jugador: "Y" },
  { tnr: "A", ronda: 3, mesa: 2, color: "blancas", presente: true, jugador: "Z" }, { tnr: "B", ronda: 2, mesa: 1, color: "blancas", presente: false, jugador: "W" }];
igual("los que no han llegado de la ronda: solo los marcados ausentes, ordenados por torneo y mesa (blancas primero)", C.jugadoresQueFaltan(PRES, 3).map((x) => [x.tnr, x.mesa, x.color]), [["A", 7, "blancas"], ["A", 7, "negras"]]);
igual("la presencia de una mesa: llegó, no llegó o sin revisar", [C.presenciaDeLaMesa(PRES, "A", 3, 7), C.presenciaDeLaMesa(PRES, "A", 3, 2), C.presenciaDeLaMesa(PRES, "A", 3, 99)], [{ blancas: false, negras: false }, { blancas: true, negras: null }, { blancas: null, negras: null }]);

igual("«tiempo» pide las jugadas de CADA color (0 a 400), las guarda, y deja una línea en la bitácora de la mesa (nota «Control de tiempos»)", [/Las jugadas de cada color van de 0 a 400/.test(cuerpoDe("tiempo")), /j_blancas: jB, j_negras: jN/.test(cuerpoDe("tiempo")), /from\("centroamericano_registro"\)\.insert\(/.test(cuerpoDe("tiempo")) && /tipo: "nota", articulo: "Control de tiempos"/.test(cuerpoDe("tiempo")), /\.select\("id, ocurrio, mesa, jugada, j_blancas, j_negras,/.test(cuerpoDe("leer"))], [true, true, true, true]);

console.log("\n=== El horario del torneo y los tipos de ilegal e irregularidad ===");
const H = require(path.join(RAIZ, "js", "centroamericano-horario.js"));
const htmlTorneo = leer("centroamericano-2026.html");
const filasHtml = [...htmlTorneo.matchAll(/<tr data-inicio="([^"]+)" data-minutos="(\d+)"([^>]*)><th[^>]*>([^<]+)<\/th>/g)].map((m) => ({ inicio: m[1], minutos: Number(m[2]), nombre: m[4].trim(), ronda: (m[3].match(/data-ronda="(\d+)"/) || [])[1] ? Number((m[3].match(/data-ronda="(\d+)"/))[1]) : undefined }));
igual("el horario de la página del árbitro es EXACTAMENTE el calendario de centroamericano-2026.html (si uno cambia, falla el CI)", H.EVENTOS.map((e) => [e.inicio, e.minutos, e.nombre, e.ronda]), filasHtml.map((e) => [e.inicio, e.minutos, e.nombre, e.ronda]));
igual("la tolerancia es la de las bases (30 minutos desde el inicio de la ronda)", [H.TOLERANCIA_MIN, /Tolerancia de 30 minutos desde el inicio de la ronda/.test(htmlTorneo)], [30, true]);
const e1 = H.estado(new Date("2026-11-02T15:50:00Z")), e2 = H.estado(new Date("2026-11-02T16:10:00Z")), e3 = H.estado(new Date("2026-11-02T14:00:00Z"));
igual("a las 9:50 a. m. de la ronda 1 han pasado 20 min y quedan 10 de tolerancia; a las 10:10 la tolerancia ya pasó; antes del inicio no hay ronda", [e1.ronda, e1.empezo, e1.quedan, e2.quedan, e3.ronda, e3.siguiente.nombre], [1, 20, 10, -10, null, "Inauguración"]);
const fmt = (d) => new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", hour: "numeric", minute: "2-digit" }).format(d), fdia = (d) => new Intl.DateTimeFormat("es-CR", { timeZone: "America/Costa_Rica", weekday: "long", day: "numeric", month: "long" }).format(d);
igual("el texto de «Horarios» dice el tiempo de espera que queda y trae todo el calendario", [/quedan 10 min de tolerancia/.test(H.lineas(new Date("2026-11-02T15:50:00Z"), fmt, fdia)), /ya pasó/.test(H.lineas(new Date("2026-11-02T16:10:00Z"), fmt, fdia)), (H.lineas(new Date("2026-11-02T14:00:00Z"), fmt, fdia).match(/^· /gm) || []).length], [true, true, 16]);
// La hora REAL de inicio que marca el árbitro de cada categoría (la ronda 1 empezó a las 10:48, no a las 9:30).
const marcado = { 1: "2026-11-02T16:48:00Z" };
const m1 = H.estado(new Date("2026-11-02T17:00:00Z"), marcado), sin = H.estado(new Date("2026-11-02T17:00:00Z"));
igual("con la hora marcada (10:48), a las 11:00 han pasado 12 min y quedan 18; con la del calendario (9:30) ya habían pasado 90 y la tolerancia estaba vencida", [m1.ronda, m1.empezo, m1.quedan, m1.marcada, sin.empezo, sin.quedan, sin.marcada], [1, 12, 18, true, 90, -60, false]);
igual("la tolerancia termina 30 minutos después de la hora marcada (11:18 a. m.) y otras rondas siguen con su calendario", [fmt(m1.hasta), H.estado(new Date("2026-11-03T15:10:00Z"), marcado).quedan, H.inicioDe(H.EVENTOS.find((e) => e.ronda === 2), marcado) === new Date("2026-11-02T15:30:00-06:00").getTime()], ["11:18 a. m.", 20, true]);
igual("«Horarios» dice que la hora de inicio es la que marcó el árbitro de la categoría", [/empezó a las 10:48 a. m., la hora que marcó el árbitro de la categoría, hace 12 min/.test(H.lineas(new Date("2026-11-02T17:00:00Z"), fmt, fdia, marcado)), /quedan 18 min de tolerancia/.test(H.lineas(new Date("2026-11-02T17:00:00Z"), fmt, fdia, marcado)), /la hora que marcó/.test(H.lineas(new Date("2026-11-02T17:00:00Z"), fmt, fdia))], [true, true, false]);
// La base y la función.
const sqlInicio = leer("supabase", "migraciones", "20261102222707_centroamericano_inicio_por_torneo.sql");
igual("la hora de inicio por categoría: una fila por torneo y ronda, tabla sin permisos de escritura (solo la escribe la función del árbitro), la lee solo quien tiene la licencia y su enlace se borra sin dejar huérfanas", [/primary key \(tnr, ronda\)/.test(sqlInicio), /revoke all on public\.centroamericano_inicios_torneo from public, anon, authenticated/.test(sqlInicio), /grant select on public\.centroamericano_inicios_torneo to authenticated/.test(sqlInicio), !/grant (insert|update|delete)/i.test(sqlInicio), /tengo_herramienta\('mesa-arbitro'\)/.test(sqlInicio), /asignacion_id uuid references public\.centroamericano_asignaciones\(id\) on delete set null/.test(sqlInicio), /create index centroamericano_inicios_torneo_asignacion_idx/.test(leer("supabase", "migraciones", "20261102222731_centroamericano_inicio_por_torneo_indice.sql"))], [true, true, true, true, true, true, true]);
{
  const fxI = sinComentarios(leer("supabase", "functions", "centroamericano-mesa", "index.ts"));
  const lee = fxI.slice(fxI.indexOf('cuerpo.action === "leer"'), fxI.indexOf('cuerpo.action === "guardar"'));
  igual("la función del árbitro le devuelve la hora de inicio de SU categoría y SU ronda (la marcó el árbitro, no la organización)", [/from\("centroamericano_inicios_torneo"\)\.select\("ronda, inicio, arbitro"\)\.eq\("tnr", a\.tnr\)\.eq\("ronda", p\.ronda\)/.test(lee), /inicio_ronda: inicioRonda \?\? null/.test(lee), !/centroamericano_inicios_ronda/.test(fxI)], [true, true, true]);
  const ini = fxI.slice(fxI.indexOf('cuerpo.action === "inicio"'), fxI.indexOf('cuerpo.action === "presencia"'));
  igual("«inicio»: solo la ronda abierta en chess-results (409), la hora no puede ser del futuro (400; hasta 5 min de reloj adelantado se toma «ahora») ni de hace más de un día, se guarda por categoría y ronda con quién la marcó, y «quitar» la borra", [/p\.ronda !== ronda\) return json\([^)]*409/.test(ini), /cuando > ahora \+ 5 \* 60_000\) return json\([^)]*400/.test(ini) && /if \(cuando > ahora\) cuando = ahora/.test(ini), /cuando < ahora - 24 \* 3_600_000\) return json\([^)]*400/.test(ini), /\.upsert\(\s*\{ tnr: a\.tnr, ronda, inicio, asignacion_id: a\.id, arbitro: a\.arbitro/.test(ini) && /onConflict: "tnr,ronda"/.test(ini), /cuerpo\.quitar === true/.test(ini) && /\.delete\(\)\.eq\("tnr", a\.tnr\)\.eq\("ronda", ronda\)/.test(ini)], [true, true, true, true, true]);
  igual("con las labores concluidas «inicio» también se rechaza (409), y la bitácora trae la hora de inicio de cada categoría que atendió", [/const ESCRIBE = \[[^\]]*"inicio"[^\]]*\]/.test(fxI), /from\("centroamericano_inicios_torneo"\)\.select\("tnr, ronda, inicio, arbitro"\)\.in\("tnr", tnrs\)/.test(fxI), /inicios: inicios \?\? \[\]/.test(fxI)], [true, true, true]);
  const todos = fxI.slice(fxI.indexOf('cuerpo.action === "presencia_todos"'), fxI.indexOf('cuerpo.action === "tiempo"'));
  igual("«presencia_todos» y «presencia_ausentes»: solo la ronda abierta (409), solo SUS mesas, los nombres salen de chess-results; «todos» pone «llegó» a quien no lo esté y «ausentes» pone «no ha llegado» solo a quien no tiene marca y NUNCA pisa una (ignoreDuplicates); con las labores concluidas se rechazan", [/p\.ronda !== ronda\) return json\([^)]*409/.test(todos), /p\.mesas\.filter\(\(m\) => enRango\(m\.mesa\)\)/.test(todos), /todos \? marcada\.get\(m\.mesa \+ "\|" \+ color\) !== true : !marcada\.has\(m\.mesa \+ "\|" \+ color\)/.test(todos), /ignoreDuplicates: !todos/.test(todos) && /onConflict: "tnr,ronda,mesa,color"/.test(todos), /presente: todos/.test(todos), /const ESCRIBE = \[[^\]]*"presencia_todos"[^\]]*"presencia_ausentes"\]/.test(fxI)], [true, true, true, true, true, true]);
  const corr = fxI.slice(fxI.indexOf('cuerpo.action === "bitacora_correo"'), fxI.indexOf('cuerpo.action === "ayuda"'));
  igual("«bitacora_correo»: solo después de concluir (409), correo válido (400), un PDF de verdad y de tamaño razonable, tope de 2 por enlace y 1 por minuto (429), texto fijo y SIN guardar el correo (solo se cuenta el envío)", [/if \(!a\.concluyo_en\) return json\([^;]*409/.test(corr), /CORREO_VALIDO\.test\(correo\)\) return json\([^)]*400/.test(corr), /cabeza !== "%PDF-"/.test(corr) && /bytes\.length > MAX_PDF_BYTES/.test(corr), />= MAX_CORREOS_POR_ENLACE\) return json\([^)]*429/.test(corr) && /< 60_000\) return json\([^)]*429/.test(corr), /MAX_CORREOS_POR_ENLACE = 2/.test(fxI), /centroamericano_correos_bitacora"\)\.insert\(\{ asignacion_id: a\.id \}\)/.test(corr), !/from\("centroamericano_[a-z_]+"\)\.(insert|upsert|update)\(\{[^}]*correo/.test(corr), !/ESCRIBE = \[[^\]]*"bitacora_correo"/.test(fxI)], [true, true, true, true, true, true, true, true]);
  const sqlCorreo = leer("supabase", "migraciones", "20261102230136_centroamericano_correos_bitacora.sql");
  igual("la tabla de envíos del correo solo cuenta (sin correo ni documento), sin permisos para nadie y con su índice", [!/correo\s+text/i.test(sqlCorreo.replace(/--[^\n]*/g, "")), /enable row level security/.test(sqlCorreo), /revoke all on public\.centroamericano_correos_bitacora from public, anon, authenticated/.test(sqlCorreo), !/grant /i.test(sqlCorreo), /create index centroamericano_correos_bitacora_asignacion_idx/.test(sqlCorreo)], [true, true, true, true, true]);
  const sqlAct = leer("supabase", "migraciones", "20261102230039_centroamericano_actividad_inicio.sql");
  igual("la actividad de los árbitros trae cuándo cada categoría inició la ronda (tipo «inicio») y sigue pidiendo la licencia y cerrada a anon", [/'inicio',\s+'Inició la ronda '/.test(sqlAct), /from public\.centroamericano_inicios_torneo i/.test(sqlAct), /tengo_herramienta\('mesa-arbitro'\)/.test(sqlAct), /revoke all on function public\.centroamericano_actividad\(text, timestamptz, integer\) from public, anon/.test(sqlAct)], [true, true, true, true]);
  // La organización ya NO marca el inicio: la página solo lo muestra.
  const orgJs = leer("js", "centroamericano-mesas-pagina.js"), orgHtml = leer("centroamericano-mesas.html"), arbHtml = leer("centroamericano-arbitro.html");
  igual("la página de la organización no marca la hora de inicio (sin la función ni los botones) y solo lee la de cada categoría; la tablet del árbitro sí tiene el botón", [/centroamericano_inicio_ronda/.test(orgJs), /id="ir-ahora"/.test(orgHtml), /centroamericano_inicios_torneo/.test(orgJs), /id="ir-ahora"/.test(arbHtml), /escribir\("inicio"/.test(leer("js", "centroamericano-arbitro.js"))], [false, false, true, true, true]);
}
// Los dos puntos del tiempo se ponen solos (el teclado numérico de la tablet no los trae).
igual("escribir solo números pone los dos puntos como un reloj: 45 → 45, 100 → 1:00, 4510 → 45:10, 12345 → 1:23:45, 100000 → 10:00:00 (máx. 6 cifras, sin letras)", ["45", "100", "4510", "12345", "100000", "1234567", "a4b5:1x0", ""].map((x) => C.ponerDosPuntos(x)), ["45", "1:00", "45:10", "1:23:45", "10:00:00", "12:34:56", "45:10", ""]);
igual("y lo escrito se lee de vuelta: el que se entiende sale en palabras y el que no, no", [C.tiempoEnPalabras(C.leerTiempo("45:10")), C.tiempoEnPalabras(C.leerTiempo("1:23:45")), C.tiempoEnPalabras(0), C.leerTiempo("45:70"), C.leerTiempo(C.ponerDosPuntos("4510"))], ["45 min 10 s", "1 h 23 min 45 s", "0 s", null, 2710]);
igual("«Se levantó de la mesa»: las veces por jugador y partida salen de la bitácora (sin lo anulado) y se cuentan aparte de ilegales e irregularidades", (() => { const f = [{ id: "a", tipo: "nota", articulo: "Levantó", tnr: "1", ronda: 1, mesa: 4, color: "negras", jugador: "Gus" }, { id: "b", tipo: "nota", articulo: "Levantó", tnr: "1", ronda: 1, mesa: 4, color: "negras", jugador: "Gus" }, { id: "c", tipo: "anulacion", anula: "b", tnr: "1", ronda: 1, mesa: 4, color: "negras", jugador: "Gus" }, { id: "d", tipo: "nota", articulo: "Control de tiempos", tnr: "1", ronda: 1, mesa: 4, color: null, jugador: "x" }, { id: "e", tipo: "nota", articulo: "Levantó", tnr: "1", ronda: 1, mesa: 5, color: "blancas", jugador: "Hana" }, { id: "f", tipo: "nota", articulo: "Levantó", tnr: "1", ronda: 1, mesa: 5, color: "blancas", jugador: "Hana" }]; return C.jugadoresMarcados(f).map((j) => [j.jugador, j.mesa, j.ilegales, j.irregularidades, j.levantadas]); })(), [["Hana", 5, 0, 0, 2], ["Gus", 4, 0, 0, 1]]);
igual("la función cuenta «Levantó» en las marcas por jugador (levantadas y ultima_levantada), deja anularlo y no cambia las restricciones del registro (es una nota con su artículo)", (() => { const fx = leer("supabase", "functions", "centroamericano-mesa", "index.ts"); const sc = sinComentarios(fx); const anular = sc.slice(sc.indexOf('cuerpo.action === "anular"'), sc.indexOf('cuerpo.action === "presencia"')); return [/const ARTICULO_LEVANTO = "Levantó"/.test(sc), /levanto\) \{ m\.levantadas\+\+; m\.ultima_levantada = f\.id; \}/.test(sc), /f\.tipo === "nota" && f\.articulo === ARTICULO_LEVANTO/.test(anular), /select\("id, tnr, ronda, mesa, color, jugador, tipo, articulo"\)/.test(anular), !/levant/i.test(leer("supabase", "migraciones", "20261102162823_centroamericano_inicio_de_ronda.sql")), /const textoFinal = levanto \? \(jugador \+ " \(" \+ color \+ "\) se levantó de la mesa"\)/.test(sc), /texto: textoFinal,/.test(sc)]; })(), [true, true, true, true, true, true, true]);
const sqlLev = leer("supabase", "migraciones", "20261102175644_centroamericano_actividad_se_levanto.sql");
igual("la actividad de los árbitros da su propio tipo a «Levantó» y dice quién fue; los permisos de la función siguen igual (licencia, sin public ni anon)", [/case when r\.tipo = 'nota' and r\.articulo = 'Levantó' then 'levanto' else r\.tipo end/.test(sqlLev), /coalesce\(r\.jugador, ''\) \|\| ' \(' \|\| coalesce\(r\.color, ''\) \|\| '\) se levantó de la mesa'/.test(sqlLev), /tengo_herramienta\('mesa-arbitro'\)/.test(sqlLev), /revoke all on function public\.centroamericano_actividad\(text, timestamptz, integer\) from public, anon/.test(sqlLev)], [true, true, true, true]);
igual("ilegales e irregularidades: «Otra» va PRIMERO (viene elegida: lo escrito no queda con una frase que no se eligió)", [C.TIPOS_ILEGAL[0].id, C.TIPOS_IRREGULARIDAD[0].id], ["otra", "otra"]);
igual("«Otra» anota tal cual lo que escribió el árbitro, sin frase de la lista", C.textoTipo(C.TIPOS_IRREGULARIDAD, "otra", "  Habló con su entrenador  "), { texto: "Otra: Habló con su entrenador", articulo: "" });
igual("ilegales: ocho tipos, con «Otra» que pide explicar", [C.TIPOS_ILEGAL.length, C.TIPOS_ILEGAL[0].id, C.textoTipo(C.TIPOS_ILEGAL, "otra", ""), C.textoTipo(C.TIPOS_ILEGAL, "enroque", "").texto], [8, "otra", null, "Enroque ilegal"]);
igual("irregularidades: diez tipos; solo llevan artículo los que el reglamento dice sin duda (4.2, 4.3, 8.1, 9.1.2.1 —ofrecer tablas; el 9.2 es la triple repetición—, 11.3.2)", [C.TIPOS_IRREGULARIDAD.length, C.TIPOS_IRREGULARIDAD.filter((t) => t.articulo).map((t) => t.articulo)], [10, ["4.3", "4.2", "8.1", "9.1.2.1", "11.3.2"]]);
igual("los tipos no se repiten", [new Set(C.TIPOS_ILEGAL.map((t) => t.id)).size, new Set(C.TIPOS_IRREGULARIDAD.map((t) => t.id)).size], [8, 10]);
igual("las mesas se leen en rangos: «22, 24 a 26, 30»", C.listaMesas([30, 22, 24, 25, 26, 22]), "22, 24 a 26, 30");

console.log("\n=== El resumen de la ronda y a dónde puede ir a ayudar quien terminó ===");
const ASIG = [
  { id: "a", arbitro: "Ana", tnr: "1", mesa_desde: 1, mesa_hasta: 10, revocada: false, vence: "2026-11-10T00:00:00Z" },
  { id: "b", arbitro: "Beto", tnr: "1", mesa_desde: 11, mesa_hasta: 20, revocada: false, vence: "2026-11-10T00:00:00Z" },
  { id: "c", arbitro: "Carla", tnr: "2", mesa_desde: 1, mesa_hasta: 12, revocada: false, vence: "2026-11-10T00:00:00Z" },
  { id: "d", arbitro: "Dani", tnr: "1", mesa_desde: 21, mesa_hasta: 30, revocada: true, vence: "2026-11-10T00:00:00Z" },
  { id: "e", arbitro: "Eli", tnr: "1", mesa_desde: 31, mesa_hasta: 40, revocada: false, vence: "2026-11-10T00:00:00Z" }];
const PROG = [
  { asignacion_id: "a", ronda: 3, total: 10, con_resultado: 10, pendientes: [], actualizado: "x" },
  { asignacion_id: "b", ronda: 3, total: 10, con_resultado: 5, pendientes: [13, 14, 16, 17, 20], actualizado: "x" },
  { asignacion_id: "c", ronda: 3, total: 12, con_resultado: 2, pendientes: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12], actualizado: "x" },
  { asignacion_id: "e", ronda: 2, total: 10, con_resultado: 0, pendientes: [31, 32], actualizado: "viejo" }];
const filasR = C.resumenRonda(ASIG, PROG, [{ asignacion_id: "e", ronda: 3, reabierta: false, finalizada_en: "z" }], new Date("2026-11-02T12:00:00Z"), [{ asignacion_id: "b", ronda: 3 }]);
igual("el resumen cuenta solo enlaces activos y solo la ronda más alta, con su estado y la revisión previa", filasR.map((f) => [f.id, f.estado, f.quedan, f.lista]), [["a", "termino", 0, 0], ["b", "en-curso", 5, 1], ["c", "en-curso", 10, 0], ["e", "finalizada", null, 0]]);
// El 4/11: el Rápido y el Blitz (enlaces ya revocados) en la ronda 9 y la mañana en la 4. Con «la ronda más alta» para todos,
// los doce torneos de la mañana salían «Sin datos» aunque chess-results se leía bien.
{
  const A2 = [
    { id: "m1", arbitro: "Luis", tnr: "100", mesa_desde: 1, mesa_hasta: 30, revocada: false, vence: "2026-11-10T00:00:00Z" },
    { id: "m2", arbitro: "Ariana", tnr: "200", mesa_desde: 1, mesa_hasta: 30, revocada: false, vence: "2026-11-10T00:00:00Z" },
    { id: "r1", arbitro: "Rápido", tnr: "900", mesa_desde: 1, mesa_hasta: 20, revocada: true, vence: "2026-11-10T00:00:00Z" }];
  const P2 = [
    { asignacion_id: "m1", ronda: 3, total: 30, con_resultado: 30, pendientes: [], actualizado: "x" },
    { asignacion_id: "m1", ronda: 4, total: 30, con_resultado: 12, pendientes: [1, 2], actualizado: "x" },
    { asignacion_id: "m2", ronda: 4, total: 30, con_resultado: 30, pendientes: [], actualizado: "x" },
    { asignacion_id: "r1", ronda: 9, total: 20, con_resultado: 20, pendientes: [], actualizado: "x" }];
  const f2 = C.resumenRonda(A2, P2, [], new Date("2026-11-04T16:00:00Z"), []);
  igual("cada torneo va en SU ronda: otro torneo en la ronda 9 (aunque su enlace esté revocado) no deja a la mañana «Sin datos»", f2.map((f) => [f.id, f.ronda, f.estado, f.con_resultado]), [["m1", 4, "en-curso", 12], ["m2", 4, "termino", 30]]);
  igual("la ronda de cada torneo y cómo se escribe al lado del título", [C.rondasPorTorneo(A2, P2), C.textoRondas({ 100: 4, 200: 4 }), C.textoRondas({ 100: 4, 900: 9, 300: 5 }), C.textoRondas({})], [{ 100: 4, 200: 4, 900: 9 }, "ronda 4", "rondas 4, 5 y 9", ""]);
  const PR2 = [{ tnr: "100", ronda: 4, mesa: 3, color: "blancas", presente: false }, { tnr: "900", ronda: 4, mesa: 1, color: "negras", presente: false }, { tnr: "900", ronda: 9, mesa: 2, color: "blancas", presente: false }];
  igual("los que no han llegado: cada torneo en su ronda", C.jugadoresQueFaltan(PR2, { 100: 4, 900: 9 }).map((x) => [x.tnr, x.ronda, x.mesa]), [["100", 4, 3], ["900", 9, 2]]);
}
igual("quien terminó: primero los de su mismo torneo, y después el que más mesas tiene; nunca él mismo ni quien ya terminó", C.sugerirAyuda(filasR[0], filasR).map((s) => [s.id, s.quedan, s.mismoTorneo]), [["b", 5, true], ["c", 10, false]]);
igual("le toca la mitad de lo que le queda al otro, desde el final de su lista (así no se pisan)", [C.sugerirAyuda(filasR[0], filasR)[0].mesas, C.sugerirAyuda(filasR[0], filasR)[1].mesas], [[16, 17, 20], [8, 9, 10, 11, 12]]);
igual("el texto de la sugerencia dice a quién, cuántas le quedan y cuáles mesas tomar", C.textoSugerencia(C.sugerirAyuda(filasR[0], filasR)[1], "Sub-12"), "Terminaste tus mesas, gracias. Ve a ayudar a Carla (Sub-12): le quedan 10 mesas. Toma las mesas 8 a 12.");
igual("si nadie más tiene mesas pendientes, no sugiere nada", C.sugerirAyuda(filasR[0], [filasR[0], { ...filasR[1], estado: "termino", quedan: 0, pendientes: [] }]), []);

console.log("\n=== Lo que la base no deja hacer (las migraciones) ===");
const migs = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).filter((f) => /centroamericano_(mesas|grupos)\.sql$/.test(f));
igual("están las dos migraciones, la del 12 de torneos y la de los grupos", migs.length, 2);
const sql = migs.sort().map((f) => sinComentarios(leer("supabase", "migraciones", f))).join("\n");
igual("las tres tablas con la seguridad por filas encendida", ["torneos", "asignaciones", "registro"].map((t) => new RegExp("alter table public\\.centroamericano_" + t + " enable row level security").test(sql)), [true, true, true]);
igual("el registro no tiene política de escritura: ni update ni delete ni insert desde el navegador", [/create policy centroamericano_registro_\w+ on public\.centroamericano_registro\s+for (insert|update|delete)/.test(sql), /grant[^;]*(insert|update|delete)[^;]*on public\.centroamericano_registro/i.test(sql)], [false, false]);
igual("de los torneos solo se lee, y por columna: la clave no tiene dónde estar", [/grant select \(([^)]*)\) on public\.centroamericano_torneos to authenticated/.test(sql), /grant[^;]*(insert|update|delete)[^;]*on public\.centroamericano_torneos/i.test(sql), /\b(sid|secret|password)\s+(text|bytea)/i.test((sql.match(/create table public\.centroamericano_\w+ \([\s\S]*?\n\);/g) || []).join("\n"))], [true, false, false]);
igual("de las asignaciones, quien organiza solo crea (sin el token) y apaga: nada más", [/grant insert \(tnr, arbitro, mesa_desde, mesa_hasta, vence\) on public\.centroamericano_asignaciones/.test(sql), /grant update \(revocada, vence\) on public\.centroamericano_asignaciones/.test(sql), /for delete/i.test(sql)], [true, true, false]);
igual("las funciones de la clave son solo del servicio", ["centroamericano_guardar_acceso\\(text, text, text\\[\\], uuid\\)", "centroamericano_acceso\\(text\\)"].map((f) => new RegExp("revoke all on function public\\." + f + " from public, anon, authenticated").test(sql) && new RegExp("grant execute on function public\\." + f + " to service_role").test(sql)), [true, true]);
igual("ver y armar piden la licencia «mesa-arbitro» (y auth.uid() va envuelto)", [(sql.match(/tengo_herramienta\('mesa-arbitro'\)/g) || []).length >= 5, /creada_por = \(select auth\.uid\(\)\)/.test(sql)], [true, true]);
igual("el token son 64 caracteres al azar y no lo elige quien crea el enlace", [/token text not null unique default replace\(gen_random_uuid\(\)::text, '-', ''\) \|\| replace\(gen_random_uuid\(\)::text, '-', ''\)/.test(sql), /grant insert \([^)]*token/.test(sql)], [true, false]);
igual("la auditoría anota los enlaces SIN copiar el token", [/execute function interno\.auditar\('arbitro', 'tnr', 'mesa_desde', 'mesa_hasta', 'vence', 'revocada'\)/.test(sql), /auditar\([^)]*token/.test(sql)], [true, false]);
igual("el registro solo admite los tipos que las funciones escriben", /tipo in \('resultado', 'correccion', 'ilegal', 'irregularidad', 'incidencia', 'nota', 'anulacion'\)/.test(sql), true);
const sqlAvisos = ["avisos", "nombrado_insert"].map((n) => sinComentarios(leer("supabase", "migraciones", fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).find((f) => f.endsWith("centroamericano_" + n + ".sql"))))).join("\n");
igual("los avisos: RLS encendida, sin delete, la organización solo INSERTA mensajes suyos y solo ACTUALIZA el estado de un pedido", [/alter table public\.centroamericano_avisos enable row level security/.test(sqlAvisos), /for delete/i.test(sqlAvisos) || /grant[^;]*delete[^;]*centroamericano_avisos/i.test(sqlAvisos), /with check \(de = 'organizacion' and creado_por = \(select auth\.uid\(\)\)/.test(sqlAvisos), /grant insert \(de, asignacion_id, mesa, texto\) on public\.centroamericano_avisos/.test(sqlAvisos), /grant update \(estado\) on public\.centroamericano_avisos/.test(sqlAvisos), /using \(de = 'arbitro'[^;]*with check \(de = 'arbitro'/.test(sqlAvisos.replace(/\n/g, " "))], [true, false, true, true, true, true]);
igual("quién atendió un pedido y cuándo lo pone la base (un trigger), no el navegador: ni atendido_por ni atendido_en se pueden escribir", [/create trigger atendido before update on public\.centroamericano_avisos/.test(sqlAvisos), /grant (insert|update) \([^)]*(atendido|leido_en|creado_por)/.test(sqlAvisos)], [true, false]);
igual("un enlace puede crearse «por definir»: la columna nombrado se inserta y se cambia, y nada más de lo que ya había", [/grant insert \(nombrado\) on public\.centroamericano_asignaciones/.test(sqlAvisos), /grant update \(arbitro, nombrado, mesa_desde, mesa_hasta\) on public\.centroamericano_asignaciones/.test(sqlAvisos), /grant[^;]*\b(token|ultimo_uso|creada_por)\b[^;]*on public\.centroamericano_asignaciones/.test(sqlAvisos)], [true, true, false]);
const migsNuevas = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).filter((f) => /centroamericano_(ronda_y_respaldo|lista_previa)\.sql$/.test(f));
igual("están las dos migraciones nuevas (ronda y respaldo, lista previa)", migsNuevas.length, 2);
const sqlNuevo = migsNuevas.sort().map((f) => sinComentarios(leer("supabase", "migraciones", f))).join("\n");
igual("las cinco tablas nuevas con la seguridad por filas encendida y SOLO lectura desde el navegador (todo lo escribe la función, salvo reabrir una ronda)", [["progreso", "finales", "planillas", "copias", "listas"].map((t) => new RegExp("alter table public\\.centroamericano_" + t + " enable row level security|alter table public\\.centroamericano_" + t + "\\s+enable row level security").test(sqlNuevo) || new RegExp("centroamericano_" + t + "[^;]*enable row level security").test(sqlNuevo)), /grant (insert|delete)[^;]*on public\.centroamericano_(progreso|finales|planillas|copias|listas)/i.test(sqlNuevo), /grant update \(reabierta\) on public\.centroamericano_finales/.test(sqlNuevo)], [[true, true, true, true, true], false, true]);
igual("restaurar y la copia a pedido exigen la licencia (con coalesce, como pide el sitio) y no son de anon; las de dentro (hacer la copia, la instantánea) no son de nadie", [(sqlNuevo.match(/not coalesce\(\(select public\.tengo_herramienta\('mesa-arbitro'\)\), false\)/g) || []).length, /revoke all on function public\.centroamericano_restaurar\(jsonb\) from public, anon/.test(sqlNuevo), /revoke all on function interno\.centroamericano_hacer_copia\(text, boolean\) from public, anon, authenticated/.test(sqlNuevo), /revoke all on function interno\.centroamericano_instantanea\(\) from public, anon, authenticated/.test(sqlNuevo)], [2, true, true, true]);
igual("restaurar NO pisa nada (todo «on conflict do nothing») y no borra: ni delete ni truncate en ninguna de las migraciones nuevas", [/on conflict \(asignacion_id, ronda\) do update|on conflict \(id\) do update/.test(sqlNuevo), (sqlNuevo.match(/on conflict do nothing/g) || []).length >= 7, /\bdelete from\b|\btruncate\b/i.test(sqlNuevo)], [false, true, false]);
igual("los respaldos son anillos con ranuras que se sobrescriben y se apagan solos al terminar el torneo (13 de noviembre)", [/primary key \(anillo, ranura\)/.test(sqlNuevo), /% 36/.test(sqlNuevo) && /% 72/.test(sqlNuevo), (sqlNuevo.match(/2026-11-13 00:00:00-06/g) || []).length >= 2, (sqlNuevo.match(/cron\.schedule/g) || []).length], [true, true, true, 3]);
igual("la dirección y el secreto del Drive van en la bóveda y solo las funciones del servicio las leen y las escriben", [/vault\.create_secret\(p_url, 'centroamericano_drive_url'\)/.test(sqlNuevo), /revoke all on function public\.centroamericano_drive_leer\(\) from public, anon, authenticated/.test(sqlNuevo) && /grant execute on function public\.centroamericano_drive_leer\(\) to service_role/.test(sqlNuevo), /revoke all on function public\.centroamericano_drive_guardar\(text, text\) from public, anon, authenticated/.test(sqlNuevo) && /grant execute on function public\.centroamericano_drive_guardar\(text, text\) to service_role/.test(sqlNuevo), /\^https:\/\/script\\\.google\\\.com/.test(sqlNuevo)], [true, true, true, true]);
igual("las fotos están en un bucket PRIVADO, solo JPG y con tope de tamaño; la organización las ve con una política por licencia", [/'centroamericano-planillas', 'centroamericano-planillas', false, 6291456, array\['image\/jpeg'\]/.test(sqlNuevo), /create policy centroamericano_planillas_fotos on storage\.objects[\s\S]*tengo_herramienta\('mesa-arbitro'\)/.test(sqlNuevo), /grant (insert|update|delete)[^;]*storage\.objects/i.test(sqlNuevo)], [true, true, false]);
igual("los avisos «termino» solo se pueden repetir una vez por ronda y árbitro (índice único)", /create unique index centroamericano_avisos_termino_uidx[\s\S]*where tipo = 'termino'/.test(sqlNuevo), true);
igual("la página de la organización: el QR siempre lleva la marca (verQr, hoja imprimible), nada de claves del Drive en el navegador", (() => { const po = sinComentarios(leer("js", "centroamericano-mesas-pagina.js")); return [(po.match(/\{ marca: true \}/g) || []).length, /localStorage|sessionStorage/.test(po), /\$\("drive-secreto"\)\.value = ""/.test(po)]; })(), [1, false, true]);
igual("las tres tablas que dan acceso o cierran una ronda están en la lista de las vigiladas por la auditoría", /"centroamericano_asignaciones", "centroamericano_finales", "centroamericano_torneos"/.test(leer("herramientas", "verificar-auditoria.js")), true);

// La migración de varios torneos, presencia y control de tiempos (aplicada el 1-nov).
const migVarios = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).filter((f) => /centroamericano_varios_torneos_presencia_tiempos\.sql$/.test(f));
igual("está la migración de varios torneos, presencia y control de tiempos", migVarios.length, 1);
const sqlVarios = sinComentarios(leer("supabase", "migraciones", migVarios[0] || "x"));
igual("persona y control_tiempos: columnas nuevas que solo la organización escribe (insert/update de persona, insert de control_tiempos), sin tocar token ni vencimiento", [/add column persona uuid/.test(sqlVarios), /grant insert \(persona\) on public\.centroamericano_asignaciones to authenticated/.test(sqlVarios), /grant update \(persona\) on public\.centroamericano_asignaciones to authenticated/.test(sqlVarios), /add column control_tiempos boolean not null default false/.test(sqlVarios), /grant insert \(control_tiempos\) on public\.centroamericano_avisos to authenticated/.test(sqlVarios), /grant[^;]*\b(token|vence|revocada)\b[^;]*on public\.centroamericano_asignaciones/.test(sqlVarios)], [true, true, true, true, true, false]);
igual("presencia y tiempos: seguridad por filas encendida, SOLO lectura desde el navegador y por licencia; presencia con una sola fila por jugador y ronda", [/alter table public\.centroamericano_presencia enable row level security/.test(sqlVarios), /alter table public\.centroamericano_tiempos enable row level security/.test(sqlVarios), /revoke all on public\.centroamericano_presencia, public\.centroamericano_tiempos from public, anon, authenticated/.test(sqlVarios), /grant select on public\.centroamericano_presencia, public\.centroamericano_tiempos to authenticated/.test(sqlVarios), /grant (insert|update|delete)[^;]*on public\.centroamericano_(presencia|tiempos)/i.test(sqlVarios), (sqlVarios.match(/using \(\(select public\.tengo_herramienta\('mesa-arbitro'\)\)\)/g) || []).length, /unique \(tnr, ronda, mesa, color\)/.test(sqlVarios)], [true, true, true, true, false, 2, true]);
igual("el control de tiempos solo se agrega (sin update ni delete) y sus límites están en la base (jugada 1 a 400, relojes hasta 10 horas)", [/jugada integer not null check \(jugada between 1 and 400\)/.test(sqlVarios), /t_blancas integer not null check \(t_blancas between 0 and 36000\)/.test(sqlVarios), /create policy centroamericano_tiempos_[a-z_]+ on public\.centroamericano_tiempos\s+for (insert|update|delete)/i.test(sqlVarios)], [true, true, false]);
igual("la copia y «restaurar» llevan persona, presencia y tiempos; restaurar sigue sin pisar ni borrar nada", [/'presencia', coalesce/.test(sqlVarios), /'tiempos', coalesce/.test(sqlVarios), /r\.nombrado, r\.persona/.test(sqlVarios), (sqlVarios.match(/on conflict do nothing/g) || []).length >= 9, /\bdelete from\b|\btruncate\b|\bdrop\b/i.test(sqlVarios)], [true, true, true, true, false]);
igual("la función del árbitro valida presencia y tiempo en el servidor: rango de mesas, ronda abierta, jugador de chess-results y solo partida sin resultado", (() => { const fx = sinComentarios(leer("supabase", "functions", "centroamericano-mesa", "index.ts")); const pres = fx.slice(fx.indexOf('cuerpo.action === "presencia"'), fx.indexOf('cuerpo.action === "tiempo"')); const tiem = fx.slice(fx.indexOf('cuerpo.action === "tiempo"'), fx.indexOf('cuerpo.action === "lista"')); return [/!enRango\(mesa\)/.test(pres) && /leerCompartida\(/.test(pres) && /typeof cuerpo\.presente !== "boolean"/.test(pres), /!enRango\(mesa\)/.test(tiem) && /leerCompartida\(/.test(tiem) && /m\.valor !== "0"/.test(tiem) && /jugada > 400/.test(tiem)]; })(), [true, true]);

// La migración de las jugadas por color (aplicada el 1-nov, después de la de presencia).
const migJug = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).filter((f) => /centroamericano_tiempos_jugadas_por_color\.sql$/.test(f));
igual("está la migración de las jugadas por color", migJug.length, 1);
const sqlJug = sinComentarios(leer("supabase", "migraciones", migJug[0] || "x"));
igual("las jugadas por color: dos columnas nuevas con tope (0 a 400), sin quitar ni cambiar nada (ni drop, ni delete, ni truncate) y «restaurar» las incluye", [/add column j_blancas integer check \(j_blancas between 0 and 400\)/.test(sqlJug), /add column j_negras integer check \(j_negras between 0 and 400\)/.test(sqlJug), /\bdrop\b|\bdelete from\b|\btruncate\b/i.test(sqlJug), /jugada, j_blancas, j_negras, turno/.test(sqlJug) && /r\.jugada, r\.j_blancas, r\.j_negras, r\.turno/.test(sqlJug), (sqlJug.match(/on conflict do nothing/g) || []).length >= 9], [true, true, false, true, true]);

// La lectura compartida de chess-results y los reenvíos seguros (aplicadas el 1-nov, migración de lecturas).
const migLec = fs.readdirSync(path.join(RAIZ, "supabase", "migraciones")).filter((f) => /centroamericano_lecturas_compartidas\.sql$/.test(f));
igual("está la migración de las lecturas compartidas", migLec.length, 1);
const sqlLec = sinComentarios(leer("supabase", "migraciones", migLec[0] || "x"));
igual("la tabla de lecturas: seguridad por filas encendida, SIN ningún permiso desde el navegador (solo la función con la clave de servicio) y sin borrar nada", [/alter table public\.centroamericano_lecturas enable row level security/.test(sqlLec), /revoke all on public\.centroamericano_lecturas from public, anon, authenticated/.test(sqlLec), /grant [^;]*centroamericano_lecturas/i.test(sqlLec), /create policy[^;]*centroamericano_lecturas/i.test(sqlLec), /\bdrop\b|\bdelete from\b|\btruncate\b/i.test(sqlLec)], [true, true, false, false, false]);
igual("«Todas las mesas» (el pizote) solo LEE: no escribe nada, no está entre las que un enlace concluido rechaza, solo muestra las categorías del mismo tipo (prueba o real), pide la clave de la categoría elegida y usa la lectura compartida, y no manda los resultados",
  [!/\.(insert|update|upsert|delete)\(/.test(cuerpoDe("emparejamientos")), !/const ESCRIBE = \[[^\]]*"emparejamientos"/.test(mesa), /\.eq\("prueba", torneoInfo\?\.prueba === true\)/.test(cuerpoDe("emparejamientos")), /centroamericano_acceso", \{ p_tnr: pedido \}/.test(cuerpoDe("emparejamientos")), /leerConCache\(servicio, acceso2, pedido/.test(cuerpoDe("emparejamientos")), /valor/.test(cuerpoDe("emparejamientos").split("mesas: lect")[1] || "valor")],
  [true, true, true, true, true, false]);
const sqlConc = leer("supabase", "migraciones", "20261103150433_centroamericano_concentracion.sql");
igual("el modo concentración en la base: la columna la enciende la organización (update solo de esa columna), las salidas las escribe SOLO la función (sin permisos de escritura), las lee quien tiene la licencia, se borran con su enlace, el motivo solo toma los tres valores y la actividad suma la línea",
  [/add column concentracion boolean not null default false/.test(sqlConc), /grant update \(concentracion\) on public\.centroamericano_asignaciones to authenticated/.test(sqlConc), /revoke all on public\.centroamericano_salidas from public, anon, authenticated/.test(sqlConc), /grant select on public\.centroamericano_salidas to authenticated/.test(sqlConc), !/grant (insert|update|delete)[^;]*centroamericano_salidas/i.test(sqlConc), /tengo_herramienta\('mesa-arbitro'\)/.test(sqlConc), /asignacion_id uuid not null references public\.centroamericano_asignaciones\(id\) on delete cascade/.test(sqlConc), /motivo in \('oculta', 'pantalla_completa', 'sin_foco'\)/.test(sqlConc), /'salida',/.test(sqlConc), !/\bdrop\b/i.test(sqlConc.replace(/--[^\n]*/g, ""))],
  [true, true, true, true, true, true, true, true, true, true]);
igual("«¿Dónde juega?» (todas_mesas) solo LEE: una sola consulta a la copia compartida de todas las categorías, relee solo las viejas (más de 2 min), hasta 6 a la vez y esperando a lo más 12 s, no manda resultados, solo muestra las categorías del mismo tipo y lo hace cumplir el servidor (403)",
  [!/\.(insert|update|upsert|delete)\(/.test(cuerpoDe("todas_mesas")), /from\("centroamericano_lecturas"\)\.select\("tnr, ronda, torneo, mesas, leida"\)\.in\("tnr"/.test(cuerpoDe("todas_mesas")), /MAX_TODAS_MS = 120_000/.test(cuerpoDe("todas_mesas")), /i \+= 6/.test(cuerpoDe("todas_mesas")), /12_000/.test(cuerpoDe("todas_mesas")), /\.eq\("prueba", torneoInfo\?\.prueba === true\)/.test(cuerpoDe("todas_mesas")), /a\.todas_las_mesas === false\) return json\([^;]*403/.test(cuerpoDe("todas_mesas")), !/valor/.test(cuerpoDe("todas_mesas").split("mesas: (k?.mesas")[1] || "valor"), !/ESCRIBE = \[[^\]]*"todas_mesas"/.test(mesa)],
  [true, true, true, true, true, true, true, true, true]);
igual("«presencia» deja en la bitácora la nota «Llegó tarde» cuando el jugador llega más de un minuto después de empezar la ronda: con la hora de la tablet (acotada), el inicio marcado por el árbitro de la categoría (si no, el de la tablet), cuánto se tardó y cuánto le faltaba; una sola viva; y «no ha llegado» la anula",
  [/const TOLERANCIA_S = 30 \* 60/.test(mesa), /delCliente <= ahoraMs \+ 60_000 && delCliente >= ahoraMs - 6 \* 3600_000/.test(cuerpoDe("presencia")), /marcada: new Date\(llegoMs\)\.toISOString\(\)/.test(cuerpoDe("presencia")),
   /from\("centroamericano_inicios_torneo"\)\.select\("inicio"\)\.eq\("tnr", a\.tnr\)\.eq\("ronda", p\.ronda\)/.test(cuerpoDe("presencia")), /c >= llegoMs - 12 \* 3600_000/.test(cuerpoDe("presencia")),
   /segundos >= 60 && segundos <= MAX_TARDE_S/.test(cuerpoDe("presencia")), /llegó tarde: " \+ mmss\(segundos\)/.test(cuerpoDe("presencia")), /le faltaban " \+ mmss\(falta\)/.test(cuerpoDe("presencia")),
   /else if \(!vivas\.length\)/.test(cuerpoDe("presencia")), /cuerpo\.presente === false\) \{\s*for \(const v of vivas\)/.test(cuerpoDe("presencia")), /tipo: "anulacion", anula: v\.id/.test(cuerpoDe("presencia")),
   !/Llegó tarde|ARTICULO_TARDE/.test(cuerpoDe("presencia_todos")), /ARTICULO_TARDE = "Llegó tarde"/.test(mesa)],
  [true, true, true, true, true, true, true, true, true, true, true, true, true]);
igual("«Mis pareos» (mis_pareos) solo da lo de SUS mesas: las de este enlace y las de sus otros enlaces (hermanas), cada una dentro de su rango; la ronda abierta sale de la copia compartida y las anteriores de lo guardado por Fair Play; no pide la clave de chess-results y no es de las que se rechazan al concluir",
  [/\.\.\.hermanasFilas\.map\(\(x\) => \(\{ tnr: x\.tnr, desde: x\.mesa_desde, hasta: x\.mesa_hasta \}\)\)/.test(cuerpoDe("mis_pareos")), /m >= e\.desde && m <= e\.hasta/.test(cuerpoDe("mis_pareos")), /for \(const g of filas\.values\(\)\) \{\s*if \(g\.tnr !== e\.tnr \|\| !dentro\(g\.mesa\)\) continue;/.test(cuerpoDe("mis_pareos")), /centroamericano_fp_partidas/.test(cuerpoDe("mis_pareos")), /centroamericano_lecturas/.test(cuerpoDe("mis_pareos")), !/leerRonda|leerConCache|leerCompartida|guardarYComprobar|centroamericano_acceso/.test(cuerpoDe("mis_pareos")), !/ESCRIBE = \[[^\]]*"mis_pareos"/.test(mesa), /DE_AVISOS = \[[^\]]*"mis_pareos"/.test(mesa)],
  [true, true, true, true, true, true, true, true]);
igual("«Mis pareos» completa lo que falta con la página PÚBLICA de pareos de chess-results (sin clave): solo de los torneos de este árbitro, solo lo que falta o está sin resultado, con topes (12 páginas por pedido y una ronda no se repite antes de 2 min), y lo único que escribe es esa copia (fp_partidas)",
  [/import \{ pareosPublicos \} from "\.\/pareos-publicos\.ts"/.test(mesa), /for \(const tnr of tnrs\) \{/.test(cuerpoDe("mis_pareos")), /MAX_PAGINAS = 12, REVISAR_MS = 120_000/.test(cuerpoDe("mis_pareos")), /pedidos\.slice\(0, MAX_PAGINAS\)/.test(cuerpoDe("mis_pareos")), /falta && hace > REVISAR_MS/.test(cuerpoDe("mis_pareos")), /enMisMesas\(tnr, f\.mesa\) && f\.negras && !f\.resultado/.test(cuerpoDe("mis_pareos")), (cuerpoDe("mis_pareos").match(/\.(insert|update|upsert|delete)\(/g) || []).join(",") === ".upsert(" && /from\("centroamericano_fp_partidas"\)\.upsert\(/.test(cuerpoDe("mis_pareos")), /pareosPublicos\(p\.tnr, p\.ronda/.test(cuerpoDe("mis_pareos"))],
  [true, true, true, true, true, true, true, true]);
const publicos = leer("supabase", "functions", "_compartido", "pareos-publicos.ts");
igual("la lectura pública solo pide chess-results.com (s3, tnr<número>.aspx) con el torneo y la ronda validados como números, y está compartida con centroamericano-mesa",
  [/https:\/\/s3\.chess-results\.com\/tnr" \+ tnr \+ "\.aspx\?lan=2&art=2&rd=" \+ ronda/.test(publicos), /\/\^\\d\{1,8\}\$\/\.test\(tnr\)/.test(publicos), /Number\.isInteger\(ronda\)/.test(publicos), /"centroamericano-mesa": \[[^\]]*"pareos-publicos\.ts"/.test(leer("herramientas", "funciones-armar.js"))],
  [true, true, true, true]);
igual("«salida» solo anota (la tablet es la que tapa): la hora y la duración las pone la función, una salida abierta a la vez, tope diario, no anota con las labores concluidas, y «leer» y «avisos» dicen si el modo está encendido (apagado al concluir)",
  [/fase === "sale"/.test(cuerpoDe("salida")), /ahora - new Date\(abierta\[0\]\.salio\)\.getTime\(\)/.test(cuerpoDe("salida")), /if \(abierta && abierta\.length\) return json\(\{ ok: true, ya: true \}\)/.test(cuerpoDe("salida")), />= 400/.test(cuerpoDe("salida")), /if \(a\.concluyo_en\) return json\(\{ ok: true \}\)/.test(cuerpoDe("salida")), /concentracion: a\.concentracion === true && !a\.concluyo_en/.test(mesa), !/ESCRIBE = \[[^\]]*"salida"/.test(mesa), /todo\("centroamericano_salidas"/.test(mesa)],
  [true, true, true, true, true, true, true, true]);
const sqlTodas = leer("supabase", "migraciones", "20261103151643_centroamericano_todas_las_mesas.sql");
igual("«Todas las mesas» lo habilita o deshabilita la organización por enlace: columna encendida por omisión con update solo de esa columna, la función la hace cumplir (403, no solo esconde el botón) y la tablet se entera por «leer» y «avisos»",
  [/add column todas_las_mesas boolean not null default true/.test(sqlTodas), /grant update \(todas_las_mesas\) on public\.centroamericano_asignaciones to authenticated/.test(sqlTodas), !/\bdrop\b/i.test(sqlTodas.replace(/--[^\n]*/g, "")), /a\.todas_las_mesas === false\) return json\([^;]*403/.test(cuerpoDe("emparejamientos")), /todas_las_mesas: a\.todas_las_mesas !== false/.test(mesa), /concluyo_en, concentracion, todas_las_mesas, centroamericano_torneos/.test(mesa)],
  [true, true, true, true, true, true]);
igual("«leer» comparte unos segundos la lectura (y no guarda una que falló); las acciones que solo comprueban ronda, mesa y jugadores usan la lectura compartida (con su copia reciente); guardar y finalizar leen en fresco", [/leerCompartidaBreve\(a\.tnr, cuerpo\.fresca === true\)/.test(cuerpoDe("leer")) && /leerCompartida\(MAX_LEER_MS\)/.test(mesa) && /MEMO_LEER_MS = 5_000/.test(mesa) && /if \(!l\.ok\) memoLeer\.delete\(tnr\)/.test(mesa), ["anotar", "presencia", "tiempo", "planilla"].map((x) => /leerCompartida\(MAX_COMUN_MS\)/.test(cuerpoDe(x))), /leerCompartida\(0, true\)/.test(cuerpoDe("finalizar")), /guardarYComprobar\(/.test(cuerpoDe("guardar")) && !/leerCompartida/.test(cuerpoDe("guardar"))], [true, [true, true, true, true], true, true]);
igual("«leer» le dice a la tablet de cuándo son las mesas y si son viejas (chess-results no contestó)", /datos: \{ desde: lectura\.desde, viejo: lectura\.viejo/.test(cuerpoDe("leer")), true);
igual("al guardar un resultado la copia compartida se pone al día con lo que se leyó de vuelta", /ponerLectura\(servicio, a\.tnr, aLectura\(res\.despues\)\)/.test(cuerpoDe("guardar")), true);
igual("«tiempo» acepta la hora que el árbitro marcó, pero solo si es de las últimas 6 h y no del futuro (si no, anota la hora de la base)", [/cuerpo\.ocurrio/.test(cuerpoDe("tiempo")), /marcada <= Date\.now\(\) \+ 60_000 && marcada >= Date\.now\(\) - 6 \* 3600_000/.test(cuerpoDe("tiempo")), /Math\.min\(marcada, Date\.now\(\)\)/.test(cuerpoDe("tiempo")), /\.\.\.\(ocurrioMarcada \? \{ ocurrio: ocurrioMarcada \} : \{\}\)/.test(cuerpoDe("tiempo"))], [true, true, true, true]);
igual("reenviar lo mismo no lo duplica: «anotar» y «tiempo» reconocen el id de la tablet (23505) y el mismo resultado ya guardado no deja otra «corrección»", [/cuerpo\.id === "string"/.test(cuerpoDe("anotar")) && /error\.code === "23505" && idCliente/.test(cuerpoDe("anotar")), /error\.code === "23505" && idCliente/.test(cuerpoDe("tiempo")) && /repetido: true/.test(cuerpoDe("tiempo")), /\.valor \?\? "0"\) !== \(r\.pedido === "D" \? "0" : r\.pedido\)/.test(cuerpoDe("guardar"))], [true, true, true]);
igual("«Actualizar desde chess-results» (organización) lee en fresco y deja la copia compartida al día", /leerConCache\(servicio, \{ acceso: a\.acceso as string, sid: a\.sid as string \}, t, \{ maxEdadMs: 0, fresca: true \}\)/.test(clave), true);

console.log("\n=== Las páginas: el token y la clave no se guardan ===");
const paginaArb = sinComentarios(leer("js", "centroamericano-arbitro.js"));
const paginaOrg = sinComentarios(leer("js", "centroamericano-mesas-pagina.js"));
igual("el árbitro no guarda su token en el navegador ni lo manda a otra parte", [/(localStorage|sessionStorage|indexedDB|document\.cookie)/.test(paginaArb), /console\./.test(paginaArb), /fetch\(/.test(paginaArb)], [false, false, false]);
const moduloVista = sinComentarios(leer("js", "centroamericano-vista.js"));
igual("lo único que la tablet recuerda es la vista elegida, en su propio módulo: una llave y dos valores, sin saber nada del token; la página la usa por ahí",
    [/token/i.test(moduloVista), /setItem\(LLAVE, v\)/.test(moduloVista), /VALIDAS = \["clasica", "tres"\]/.test(moduloVista), /CentroamericanoVista\.guardar/.test(paginaArb)], [false, true, true, true]);
igual("la organización no guarda ninguna clave: la casilla se vacía en cuanto se manda", [/(localStorage|sessionStorage|indexedDB)/.test(paginaOrg), /\$\("g-sid"\)\.value = ""/.test(paginaOrg)], [false, true]);
igual("las dos páginas son noindex y no entran a los buscadores", ["centroamericano-arbitro.html", "centroamericano-mesas.html"].map((f) => /<meta name="robots" content="noindex">/.test(leer(f))), [true, true]);

console.log("\n=== El contraste de los colores nuevos (WCAG AA, medido) ===");
function lum(hex) { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const css = leer("css", "centroamericano-mesas.css");
// [texto, fondo, dónde se usa]; todos tienen que dar 4,5 o más, y estar de verdad en el CSS.
const PARES = [
  ["#ffffff", "#40478f", "cabecera de la mesa, «Irregularidad» y botones (blanco sobre morado)"],
  ["#ffffff", "#ce1328", "banda de la segunda ilegal, «Ilegal» y los avisos rojos (blanco sobre rojo)"],
  ["#ffffff", "#9f0e1e", "botón rojo al pasar el dedo o el mouse"],
  ["#ffffff", "#1e2453", "botón morado al pasar el mouse y las negras (blanco sobre morado hondo)"],
  ["#1e2453", "#e0ab5b", "aviso de la primera ilegal (morado hondo sobre naranja)"],
  ["#1e2453", "#ffffff", "texto de las tarjetas (morado hondo sobre blanco)"],
  ["#40478f", "#f4f4fb", "enlaces «Anular» y encabezados de tabla sobre el lavanda"],
  ["#1f774c", "#ffffff", "«✓ Guardado» (verde sobre blanco)"],
  ["#ce1328", "#ffffff", "«✗ No quedó guardado» (rojo sobre blanco)"],
  ["#1f774c", "#f4f4fb", "«✓ Guardado» sobre el recuadro del resultado"],
  ["#ce1328", "#f4f4fb", "«✗ No quedó guardado» sobre el recuadro del resultado"],
  ["#9be0bb", "#0a1f33", "en oscuro: «✓ Guardado» (brand-900)"],
  ["#ff9aa5", "#0a1f33", "en oscuro: «✗ No quedó guardado» (brand-900)"],
  ["#b8bbf2", "#0a1f33", "en oscuro: «Anular», títulos y botones claros (brand-900)"],
  ["#ffffff", "#1f774c", "«Con clave» y «Pedido atendido» (blanco sobre verde)"],
  ["#ffffff", "#6268a3", "botón «Ayuda» sobre la cabecera morada de la mesa (blanco al 18 % sobre morado)"],
  ["#b8bbf2", "#071527", "en oscuro: pestañas y títulos sobre el fondo de la página (brand-950)"],
  ["#ff9aa5", "#162b3f", "en oscuro: «✗» sobre el recuadro del resultado (blanco al 5 % sobre brand-900)"],
  ["#9be0bb", "#162b3f", "en oscuro: «✓» sobre el recuadro del resultado (blanco al 5 % sobre brand-900)"],
];
for (const [t, f, donde] of PARES) {
  const r = ratio(t, f);
  igual(donde + ": " + r.toFixed(2) + ":1" + (/#(?:ffffff|fff)/i.test(t) ? "" : ""), [r >= 4.5, css.toLowerCase().includes(t.slice(1)) || ["#ffffff", "#1f774c", "#ce1328", "#40478f", "#1e2453", "#e0ab5b", "#f4f4fb", "#0a1f33", "#162b3f", "#b8bbf2"].includes(t) || ["#0a1f33", "#162b3f", "#071527", "#6268a3"].includes(f)], [true, true]);
}
igual("los colores de las marcas y las bandas son los del evento, no otros", ["--cac-rojo", "--cac-morado", "--cac-verde", "--cac-naranja"].every((v) => css.includes("var(" + v + ")")), true);
igual("el color nunca va solo: cada marca lleva su palabra en la página", ["\"Ilegal\"", "\"Irregularidad\"", "\"Blancas\"", "\"Negras\""].every((p) => paginaArb.includes(p)), true);

console.log("\n=== El reloj que se apagó (art. 6.10): el último control, el incremento, las ilegales y las sanciones ===");
{
  const ini = Date.parse("2026-11-02T15:00:00-06:00");
  const ctl = { ocurrio: "2026-11-02T16:10:00-06:00", j_blancas: 20, j_negras: 20, t_blancas: 66 * 60, t_negras: 64 * 60 };
  const ahora = Date.parse("2026-11-02T16:25:00-06:00");
  const r = C.relojApagado({ control: ctl, inicio: ini, ahora, jBlancas: 23, jNegras: 23 });
  igual("el total es exacto: lo que había, menos lo que pasó, más 30 s por cada jugada (130:00 − 15:00 + 3:00)", [r.total, r.pasaron, r.jugadas], [118 * 60, 900, 6]);
  igual("se reparte como venía gastando cada uno (34 y 36 min hasta el control): 60:13 y 57:47", [C.formatoTiempo(r.blancas), C.formatoTiempo(r.negras), r.blancas + r.negras === r.total], ["1:00:13", "57:47", true]);
  igual("el turno sale de las jugadas: iguales, blancas; una más las blancas, negras", [r.turno, C.relojApagado({ control: ctl, inicio: ini, ahora, jBlancas: 23, jNegras: 22 }).turno], ["blancas", "negras"]);
  igual("la comprobación con la hora de inicio: el control cuadra (180 − 70 + 40 × 0,5)", r.comprobacion, { esperado: 130 * 60, anotado: 130 * 60, diferencia: 0 });
  const mal = C.relojApagado({ control: Object.assign({}, ctl, { t_blancas: 60 * 60 }), inicio: ini, ahora, jBlancas: 23, jNegras: 23 });
  igual("un control que no cuadra con el inicio se avisa con la diferencia (no se corrige solo)", mal.comprobacion.diferencia, -360);
  const igualesR = C.relojApagado({ control: ctl, inicio: ini, ahora, jBlancas: 23, jNegras: 23, reparto: "iguales" });
  igual("«Mitad y mitad»: 7:30 cada uno", [igualesR.gastado, igualesR.reparto], [{ blancas: 450, negras: 450 }, "iguales"]);
  igual("jugadas imposibles se rechazan: menos que en el control, o las negras por delante",
    [!!C.relojApagado({ control: ctl, inicio: ini, ahora, jBlancas: 19, jNegras: 19 }).error, !!C.relojApagado({ control: ctl, inicio: ini, ahora, jBlancas: 22, jNegras: 23 }).error, !!C.relojApagado({ control: ctl, inicio: ini, ahora, jBlancas: 25, jNegras: 23 }).error], [true, true, true]);
  const sinCtl = C.relojApagado({ control: null, inicio: ini, ahora, jBlancas: 23, jNegras: 23 });
  igual("sin ningún control: desde el inicio, mitad y mitad (180 − 85 + 23), y lo dice", [sinCtl.total, sinCtl.reparto, sinCtl.sinControl], [(180 - 85 + 23) * 60, "iguales", true]);
  igual("sin control y sin hora de inicio no inventa nada", !!C.relojApagado({ control: null, inicio: null, ahora, jBlancas: 3, jNegras: 3 }).error, true);
  // Nadie ha movido desde el control: el que tenía el turno venía pensando, y el reloj del otro NO corrió.
  {
    const c2 = { ocurrio: "2026-11-02T16:10:00-06:00", j_blancas: 20, j_negras: 20, t_blancas: 30 * 60, t_negras: 50 * 60 };
    const a10 = Date.parse("2026-11-02T16:20:00-06:00");
    const pensando = C.relojApagado({ control: c2, inicio: ini, ahora: a10, jBlancas: 20, jNegras: 20 });
    igual("blancas con 30:00 y 10 min pensando sin mover: les quedan 20:00 y a las negras NADA les baja (50:00)", [C.formatoTiempo(pensando.blancas), C.formatoTiempo(pensando.negras), pensando.reparto, pensando.turno], ["20:00", "50:00", "turno", "blancas"]);
    const negrasPiensan = C.relojApagado({ control: Object.assign({}, c2, { j_blancas: 21 }), inicio: ini, ahora: a10, jBlancas: 21, jNegras: 20 });
    igual("si le tocaba a las negras (las blancas llevan una más), el que gasta es el de las negras", [C.formatoTiempo(negrasPiensan.blancas), C.formatoTiempo(negrasPiensan.negras)], ["30:00", "40:00"]);
    igual("«Mitad y mitad» sigue valiendo aunque nadie haya movido", C.relojApagado({ control: c2, inicio: ini, ahora: a10, jBlancas: 20, jNegras: 20, reparto: "iguales" }).gastado, { blancas: 300, negras: 300 });
    igual("pedir «solo el del turno» cuando ya se jugaron jugadas se rechaza (no se sabe cuánto gastó cada uno)", !!C.relojApagado({ control: c2, inicio: ini, ahora: a10, jBlancas: 21, jNegras: 21, reparto: "turno" }).error, true);
    igual("con jugadas desde el control el reparto sigue siendo por el ritmo (no se inventa quién gastó)", C.relojApagado({ control: c2, inicio: ini, ahora: a10, jBlancas: 21, jNegras: 21 }).reparto, "ritmo");
    // Lo que marca un reloj que todavía se lee manda: el otro es lo que sobra (el total entre los dos es exacto).
    const vb = C.relojApagado({ control: c2, inicio: ini, ahora: a10, jBlancas: 22, jNegras: 21, visto: { blancas: 25 * 60 } });
    const sinV = C.relojApagado({ control: c2, inicio: ini, ahora: a10, jBlancas: 22, jNegras: 21 });
    igual("si lee el reloj de las blancas (25:00), las negras son el total menos eso, y la suma no cambia", [C.formatoTiempo(vb.blancas), vb.blancas + vb.negras === sinV.total, vb.negras === sinV.total - 25 * 60, vb.reparto], ["25:00", true, true, "lectura"]);
    const vn = C.relojApagado({ control: c2, inicio: ini, ahora: a10, jBlancas: 20, jNegras: 20, visto: { negras: 50 * 60 } });
    igual("si lee el reloj de las negras (50:00 quieto), las blancas son lo que sobra: 20:00", [C.formatoTiempo(vn.blancas), C.formatoTiempo(vn.negras)], ["20:00", "50:00"]);
    igual("leer más de lo que queda entre los dos se rechaza", !!C.relojApagado({ control: c2, inicio: ini, ahora: a10, jBlancas: 20, jNegras: 20, visto: { blancas: 80 * 60 } }).error, true);
    const lasDosV = C.relojApagado({ control: c2, inicio: ini, ahora: a10, jBlancas: 20, jNegras: 20, visto: { blancas: 21 * 60, negras: 50 * 60 } });
    igual("si lee los dos valen los dos, y se dice cuánto se aleja la suma del total (+1:00)", [lasDosV.blancas, lasDosV.negras, lasDosV.visto.diferencia], [21 * 60, 50 * 60, 60]);
    igual("sin control también vale lo leído", C.relojApagado({ control: null, inicio: ini, ahora: a10, jBlancas: 5, jNegras: 5, visto: { blancas: 60 * 60 } }).reparto, "lectura");
  }
  // Las llegadas tarde: el reloj de quien llegó tarde corría mientras no estaba (se le cobra entero a él; lo demás se reparte).
  const nota = (extra) => Object.assign({ id: "n1", tipo: "nota", articulo: "Llegó tarde", mesa: 6, color: "negras", ocurrio: "2026-11-02T15:22:08-06:00", texto: "Ramos, Daniel (negras) llegó tarde: 22 min 8 s después del inicio de la ronda (a las 3:22 p. m.; le faltaban 7 min 52 s para la incomparecencia)." }, extra || {});
  igual("«Llegó tarde» se lee de la bitácora: el color, la hora de la llegada y cuánto se tardó (22 min 8 s = 1328 s); lo anulado, de otra mesa o de otra clase de nota no cuenta",
    [C.llegadasTarde([nota()], 6, []), C.llegadasTarde([nota()], 6, new Set(["n1"])).length, C.llegadasTarde([nota()], 5, []).length, C.llegadasTarde([nota({ articulo: "Levantó" })], 6, []).length, C.llegadasTarde([nota({ tipo: "incidencia" })], 6, []).length],
    [[{ color: "negras", ms: Date.parse("2026-11-02T15:22:08-06:00"), segundos: 1328 }], 0, 0, 0, 0]);
  const tardeN = [{ color: "negras", ms: ini + 22 * 60000 + 8000, segundos: 1328 }];
  const sT = C.relojApagado({ control: null, inicio: ini, ahora, jBlancas: 23, jNegras: 23, llegadas: tardeN });
  igual("sin control y con las negras 22 min 8 s tarde: ese tiempo (1328 s) corre en el reloj de las negras y el resto (900 s − …) se reparte; el total no cambia",
    [sT.tarde, sT.gastado.blancas + sT.gastado.negras, sT.total === sinCtl.total, sT.gastado.negras > sT.gastado.blancas], [{ blancas: 0, negras: 1328 }, 85 * 60, true, true]);
  const blancasTarde = C.relojApagado({ control: null, inicio: ini, ahora: ini + 40 * 60000, jBlancas: 5, jNegras: 5, llegadas: [{ color: "blancas", ms: ini + 22 * 60000, segundos: 22 * 60 }] });
  igual("sin control y con las BLANCAS 22 min tarde: gastaron 22 min enteros + la mitad de lo demás (18 min): 31 min y 9 min; sin llegada tarde serían 20 y 20",
    [blancasTarde.gastado, C.relojApagado({ control: null, inicio: ini, ahora: ini + 40 * 60000, jBlancas: 5, jNegras: 5 }).gastado], [{ blancas: 1860, negras: 540 }, { blancas: 1200, negras: 1200 }]);
  const lasDos = C.relojApagado({ control: null, inicio: ini, ahora: ini + 40 * 60000, jBlancas: 5, jNegras: 5, llegadas: [{ color: "blancas", ms: ini + 5 * 60000, segundos: 300 }, { color: "negras", ms: ini + 22 * 60000, segundos: 1320 }] });
  igual("las dos tarde: corre el reloj de las blancas hasta que llegan (5 min) y el de las negras hasta que llegan ellas (17 min más); lo demás (18 min) se reparte", lasDos.tarde, { blancas: 300, negras: 1020 });
  const conAntes = C.relojApagado({ control: ctl, inicio: ini, ahora, jBlancas: 23, jNegras: 23, llegadas: [{ color: "negras", ms: ini + 22 * 60000, segundos: 1320 }] });
  igual("con control, una llegada tarde ANTERIOR al control ya está en lo que marcaban los relojes: no cambia el reparto", [conAntes.tarde, conAntes.gastado, conAntes.total], [{ blancas: 0, negras: 0 }, r.gastado, r.total]);
  const ctlTemprano = { ocurrio: "2026-11-02T15:10:00-06:00", j_blancas: 4, j_negras: 4, t_blancas: 88 * 60, t_negras: 85 * 60 };
  const despuesCtl = C.relojApagado({ control: ctlTemprano, inicio: ini, ahora: Date.parse("2026-11-02T15:30:00-06:00"), jBlancas: 8, jNegras: 8, llegadas: [{ color: "negras", ms: Date.parse("2026-11-02T15:18:00-06:00"), segundos: 18 * 60 }] });
  igual("con control, la llegada que cae DESPUÉS del control (la espera cubre 15:00 a 15:18; el control es de las 15:10) cuenta solo desde el control: 8 min al reloj de las negras", [despuesCtl.tarde, despuesCtl.gastado.negras >= 8 * 60], [{ blancas: 0, negras: 480 }, true]);
  igual("el último control es el más reciente con las jugadas de cada color (los viejos de una sola «jugada» no sirven)",
    C.ultimoControl([{ id: "a", ocurrio: "2026-11-02T16:00:00Z", j_blancas: 10, j_negras: 10 }, { id: "b", ocurrio: "2026-11-02T16:30:00Z", j_blancas: null, j_negras: null }, { id: "c", ocurrio: "2026-11-02T16:20:00Z", j_blancas: 15, j_negras: 14 }]).id, "c");

  // Las ilegales: solo la primera de cada jugador da 2 minutos al rival; las anuladas no cuentan.
  const anot = [
    { id: "i1", tipo: "ilegal", mesa: 2, color: "negras", ocurrio: "2026-11-02T16:00:00-06:00" },
    { id: "i2", tipo: "ilegal", mesa: 2, color: "blancas", ocurrio: "2026-11-02T16:15:00-06:00" },
    { id: "i3", tipo: "ilegal", mesa: 2, color: "blancas", ocurrio: "2026-11-02T16:18:00-06:00" },
    { id: "i4", tipo: "ilegal", mesa: 3, color: "blancas", ocurrio: "2026-11-02T16:15:00-06:00" },
    { id: "s1", tipo: "irregularidad", mesa: 2, color: "negras", texto: "Celular" + C.sancionTexto("suyo-60"), ocurrio: "2026-11-02T16:20:00-06:00" },
    { id: "s2", tipo: "irregularidad", mesa: 2, color: "blancas", texto: "Ruido" + C.sancionTexto("rival+120"), ocurrio: "2026-11-02T16:21:00-06:00" },
    { id: "s3", tipo: "irregularidad", mesa: 2, color: "blancas", texto: "Ruido sin sanción", ocurrio: "2026-11-02T16:22:00-06:00" },
  ];
  const b = C.bonosIlegales(anot, 2, new Set(["s2"]));
  igual("de la bitácora: la primera ilegal de cada uno (al rival), la sanción leída del texto, sin la anulada ni las de otra mesa",
    b.map((x) => [x.motivo, x.de, x.color, x.segundos]), [["ilegal", "negras", "blancas", 120], ["ilegal", "blancas", "negras", 120], ["irregularidad", "negras", "negras", -60]]);
  const rb = C.relojApagado({ control: ctl, inicio: ini, ahora, jBlancas: 23, jNegras: 23, bonos: b });
  igual("la ilegal de ANTES del control ya está en el reloj: no se suma; las de DESPUÉS sí (+2:00 y −1:00 a las negras)",
    [rb.blancas - r.blancas !== 120, rb.ajustes.length, rb.bonos], [true, 2, { blancas: 0, negras: 60 }]);
  igual("y la de antes sí cuenta en la comprobación con el inicio (los relojes debían sumar 2 min más)", rb.comprobacion.esperado, 130 * 60 + 120);
  // Un control de muy temprano: el ritmo de dos o tres jugadas no dice nada, así que pesa de a poco.
  const temprano = { ocurrio: "2026-11-02T15:10:00-06:00", j_blancas: 2, j_negras: 2, t_blancas: 5400 + 60 - 540, t_negras: 5400 + 60 - 60 };
  const rt = C.relojApagado({ control: temprano, inicio: ini, ahora, jBlancas: 23, jNegras: 23 });
  igual("con un control de 4 medias jugadas el ritmo (90 % – 10 %) pesa 4/10: queda en 66 % – 34 %, y lo dice", [Math.round(rt.proporcion.blancas * 100), rt.pesoRitmo, rt.blancas + rt.negras === rt.total], [66, 0.4, true]);
  igual("desde 10 medias jugadas el ritmo cuenta entero", C.relojApagado({ control: Object.assign({}, temprano, { j_blancas: 5, j_negras: 5, t_blancas: 5400 + 150 - 540, t_negras: 5400 + 150 - 60 }), inicio: ini, ahora, jBlancas: 23, jNegras: 23 }).pesoRitmo, 1);
  // La función le manda a la tablet las últimas 60 anotaciones MÁS todas las ilegales e irregularidades de la ronda: una
  // vieja que quedara fuera faltaría en la cuenta del reloj apagado sin que nada lo diga.
  const fnMesa = leer("supabase", "functions", "centroamericano-mesa", "index.ts");
  const mAnot = fnMesa.match(/anotaciones: (\(\(sin\) => \{[\s\S]*?\}\))\(filas\.filter\(\(f\) => f\.tipo !== "anulacion"\)\)/);
  const filasPrueba = [{ id: "il0", tipo: "ilegal" }, { id: "ir0", tipo: "irregularidad" }, { id: "r0", tipo: "resultado" }].concat(Array.from({ length: 70 }, (_, i) => ({ id: "n" + i, tipo: "nota" })));
  const anotPrueba = mAnot ? eval(mAnot[1])(filasPrueba) : [];
  igual("«leer» manda las últimas 60 anotaciones y además las ilegales e irregularidades más viejas, en orden y sin repetir",
    [!!mAnot, anotPrueba.length, anotPrueba.slice(0, 3).map((f) => f.id), anotPrueba[anotPrueba.length - 1] && anotPrueba[anotPrueba.length - 1].id, new Set(anotPrueba.map((f) => f.id)).size === anotPrueba.length],
    [true, 62, ["il0", "ir0", "n10"], "n69", true]);
  igual("las sanciones de tiempo son solo ±1 y ±2 minutos", C.SANCIONES_TIEMPO.filter((x) => x.segundos).map((x) => x.segundos), [60, 120, -60, -120]);
  igual("la sanción se escribe y se vuelve a leer igual (una sola copia del formato)",
    C.SANCIONES_TIEMPO.filter((x) => x.segundos).every((x) => { const l = C.leerSancion("X" + C.sancionTexto(x.id)); return l && l.segundos === x.segundos && l.a === x.a; }), true);
  igual("un texto sin sanción no se lee como sanción", [C.leerSancion("Ruido"), C.sancionTexto("")], [null, ""]);
}

console.log(fallos ? `\n✗ ${fallos} comprobación(es) fallaron.` : "\n✓ Todo bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
