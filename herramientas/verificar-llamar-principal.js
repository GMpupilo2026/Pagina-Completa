#!/usr/bin/env node
/*
 * «Llamar al principal»: los pedidos de ayuda de los árbitros y las llamadas del personal de apoyo llegan como
 * notificación push al celular (y al reloj) de quien organiza el evento. Ver «Llamar al principal: al celular y al
 * reloj» en docs/decisiones/juegos-y-torneos.md.
 *
 * Sin navegador: revisa que cada pieza diga lo que tiene que decir, porque si una falta nada da error —la llamada
 * simplemente no llega, o le llega a quien no es—:
 *   - la migración: quién recibe (solo lo suyo), los QR acotados al evento y con auditoría, una llamada abierta por QR,
 *     y ca_llamadas_destinos solo para la clave de servicio (dice quién organiza qué);
 *   - el envío: urgencia alta (con la normal, Android en reposo guarda el aviso minutos), solo a quien organiza ese
 *     evento, y nunca hace fallar el pedido;
 *   - centroamericano-mesa avisa al celular DESPUÉS de guardar el pedido y no por un torneo de prueba;
 *   - centroamericano-apoyo valida el token (apagado, vencido), una abierta por QR y su freno;
 *   - sw.js vibra y deja la notificación en pantalla, sin aceptar cualquier patrón;
 *   - las páginas: el botón grande y su estado escrito; la organización enciende el aparato y lo anota.
 *
 *   node herramientas/verificar-llamar-principal.js
 */
"use strict";

const fs = require("fs");
const path = require("path");

const raiz = path.join(__dirname, "..");
const leer = (r) => fs.readFileSync(path.join(raiz, r), "utf8");
let fallos = 0;
function ok(cond, texto) {
  console.log((cond ? "  ✓ " : "  ✗ ") + texto);
  if (!cond) fallos += 1;
}

const migracion = fs.readdirSync(path.join(raiz, "supabase", "migraciones")).find((f) => /_centroamericano_llamar_al_principal\.sql$/.test(f));
ok(!!migracion, "la migración está guardada en supabase/migraciones");
const sql = migracion ? leer("supabase/migraciones/" + migracion) : "";
const politica = (nombre) => (sql.match(new RegExp("create policy " + nombre + "[\\s\\S]*?;")) || [""])[0];

console.log("La base");
ok(/user_id = \(select auth\.uid\(\)\)/.test(politica("centroamericano_llamadas_destino_ver")), "cada uno ve solo su fila de «recibir las llamadas»");
ok(/user_id = \(select auth\.uid\(\)\) and \(select public\.tengo_herramienta\('mesa-arbitro'\)\)/.test(politica("centroamericano_llamadas_destino_poner")), "anotarse pide la licencia de la mesa del árbitro y solo para uno mismo");
for (const p of ["centroamericano_apoyo_enlaces_ver", "centroamericano_apoyo_enlaces_crear", "centroamericano_apoyo_enlaces_cambiar", "centroamericano_apoyo_llamadas_ver", "centroamericano_apoyo_llamadas_atender"]) {
  ok(/interno\.ca_mis_eventos\(\)/.test(politica(p)), p + " se acota a los eventos que organiza (las academias son privadas)");
}
ok(/create trigger auditar after insert or update or delete on public\.centroamericano_apoyo_enlaces/.test(sql), "los QR del personal llevan su trigger de auditoría (reparten acceso)");
ok(leer("herramientas/verificar-auditoria.js").includes('"centroamericano_apoyo_enlaces"'), "y van en VIGILADAS de verificar-auditoria.js");
ok(/create unique index \w+ on public\.centroamericano_apoyo_llamadas \(enlace_id\) where estado = 'abierto'/.test(sql), "un índice único: una sola llamada abierta por QR");
ok(!/grant insert[^;]*centroamericano_apoyo_llamadas/.test(sql), "las llamadas no se escriben desde afuera (solo la función, con la clave de servicio)");
ok(/before update on public\.centroamericano_apoyo_llamadas\s+for each row execute function public\.centroamericano_avisos_atendido\(\)/.test(sql), "quién atendió y cuándo lo pone el trigger, no el navegador");
ok(/revoke execute on function public\.ca_llamadas_destinos\(text\) from public, anon, authenticated/.test(sql), "ca_llamadas_destinos no es una API: revocada de public, anon y authenticated");
ok(/d\.user_id = e\.dueno_id\s+or exists \(select 1 from public\.centroamericano_evento_equipo/.test(sql), "la llamada va solo a quien organiza ESE evento (dueño o equipo)");

console.log("El envío");
const envio = leer("supabase/functions/_compartido/llamar-principal.ts");
ok(/urgencia: "high"/.test(envio), "va con urgencia alta (Android en reposo no lo guarda)");
ok(/rpc\("ca_llamadas_destinos"/.test(envio), "pregunta a la base a quién mandarlo");
ok(/\.eq\("activa", true\)/.test(envio) && /caduca/.test(envio), "solo a aparatos activos, y apaga los que ya no existen");
ok(/catch \(e\)[\s\S]*return \{ mandados: 0 \}/.test(envio), "nunca hace fallar el pedido");
ok(/vibrar: \[/.test(envio) && /insistir: true/.test(envio), "pide vibrar fuerte y quedarse en pantalla");
// La prueba de la Mesa sale IGUAL que una llamada: con un aviso común (prioridad normal) Android lo
// retrasa con el celular bloqueado y el reloj no lo repite, y el 8/12 la prueba «no llegó al reloj».
ok(leer("js/centroamericano-apoyo-org.js").includes("Notificaciones.probar(session, { llamada: true })"), "«Mandarme una de prueba» pide una prueba de llamada");
ok(leer("js/notificaciones.js").includes("llamada: opciones.llamada === true"), "Notificaciones.probar la pasa a la función");
const notificar = leer("supabase/functions/notificar/index.ts");
const desde = notificar.indexOf("body.llamada === true");
const pruebaLlamada = desde < 0 ? "" : notificar.slice(desde, notificar.indexOf('{ urgencia: "high", ttl: 600 })', desde) + 40);
ok(pruebaLlamada.includes("vibrar: [") && pruebaLlamada.includes("insistir: true") && pruebaLlamada.includes('urgencia: "high"'), "y notificar la manda urgente, vibrando fuerte y fija en pantalla");
ok(notificar.includes("mandar(a as Suscripcion, aviso, k, CONTACTO, opciones)"), "notificar le pasa la urgencia a webpush.ts");
// Si el navegador no logra suscribirse, su error llegaba en inglés a la pantalla («Registration failed - push service error», 8/12).
const notis = leer("js/notificaciones.js");
ok(notis.includes("catch (e) { throw new Error(motivoAlSuscribir(e)); }") &&notis.includes("no logró conectarse con su servicio de avisos"), "si el navegador no logra suscribirse, el error sale en español y dice qué hacer");
const webpush = leer("supabase/functions/_compartido/webpush.ts");
ok(/"Urgency": opciones\.urgencia \?\? "normal"/.test(webpush) && /String\(opciones\.ttl \?\? 86400\)/.test(webpush), "webpush.ts sigue igual para los demás avisos (normal y un día)");

console.log("Los pedidos de los árbitros");
const mesa = leer("supabase/functions/centroamericano-mesa/index.ts");
const ayuda = (mesa.match(/if \(cuerpo\.action === "ayuda"\) \{[\s\S]*?\n    \}\n/) || [""])[0];
ok(ayuda.indexOf('from("centroamericano_avisos").insert') > 0 && ayuda.indexOf("llamarAlPrincipal(") > ayuda.indexOf('from("centroamericano_avisos").insert'), "avisa al celular DESPUÉS de guardar el pedido");
ok(/if \(igual\) return json\(\{ ok: true, ya: true/.test(ayuda) && ayuda.indexOf("if (igual)") < ayuda.indexOf("llamarAlPrincipal("), "un pedido repetido no vuelve a sonar");
ok(/if \(!torneoInfo\?\.prueba\)/.test(ayuda), "un torneo de prueba no despierta a nadie");
ok(/Te necesitan en la mesa/.test(ayuda), "dice en qué mesa lo necesitan");

console.log("La función del personal de apoyo");
const apoyo = leer("supabase/functions/centroamericano-apoyo/index.ts");
ok(/\^\[0-9a-f\]\{64\}\$/.test(apoyo), "el token tiene que tener la forma de los QR");
ok(/if \(e\.revocada\)/.test(apoyo) && /new Date\(e\.vence\)\.getTime\(\) < Date\.now\(\)/.test(apoyo), "un QR apagado o vencido no llama");
ok(/\.eq\("estado", "abierto"\)\.maybeSingle\(\)/.test(apoyo) && /"23505"/.test(apoyo), "con una llamada abierta no se abre otra (tampoco con dos toques a la vez)");
ok(/POR_HORA = \d+/.test(apoyo) && /status|429/.test(apoyo), "tiene su freno por hora");
ok(!/console\.(log|error)\([^)]*token/.test(apoyo), "nunca imprime el token");
const armar = leer("herramientas/funciones-armar.js");
ok(/"centroamericano-apoyo": \["webpush\.ts", "llamar-principal\.ts"\]/.test(armar) && /"centroamericano-mesa": \[[^\]]*"llamar-principal\.ts"\]/.test(armar), "funciones-armar.js copia llamar-principal.ts a las dos funciones");
ok(/^centroamericano-apoyo\s+false\s/m.test(leer("supabase/esquema/funciones-desplegadas.txt")), "centroamericano-apoyo está en funciones-desplegadas.txt con verify_jwt en false");

console.log("Los avisos de los tableros DGT (pareo-dgt)");
const dgt = leer("supabase/functions/pareo-dgt/index.ts");
ok(/"pareo-dgt": \["webpush\.ts", "llamar-principal\.ts"\]/.test(armar), "funciones-armar.js copia llamar-principal.ts a pareo-dgt");
ok(/comoQuienLlama\.from\("centroamericano_eventos"\)\.select\("evento"\)\.eq\("evento", evento\)/.test(dgt) && /if \(!ev\) return json\([^)]*403\)/.test(dgt),
  "pareo-dgt comprueba el evento CON EL TOKEN de quien llama (la RLS solo deja ver los suyos) antes de mandar nada");
ok(dgt.indexOf("tengo_herramienta") < dgt.indexOf("body.accion === \"reloj\""), "y solo con la licencia de Pareo para DGT (se pregunta antes de mirar la acción)");
ok(/async function traerDeLaMesa[\s\S]*?await eventoMio\(comoQuienLlama, body\)[\s\S]*?from\("centroamericano_dgt_usb"\)[\s\S]*?\.eq\("evento", mio\.evento\)/.test(dgt), "«traer» (otra computadora) lee la Mesa solo del evento comprobado con el token de quien llama");
const reloj = leer("js/pareo-dgt-reloj.js");
ok(/return "bandera"/.test(reloj) && /return "senal"/.test(reloj) && /return "pieza"/.test(reloj) && /return "resultado"/.test(reloj) && /return "ronda"/.test(reloj) && !/bateria|salud/.test(reloj.replace(/\/\*[\s\S]*?\*\//g, "").replace(/"bateria-pc-baja"/g, "").replace(/\/\/.*$/gm, "")),
  "al reloj van la bandera, la señal, la pieza, el resultado que no cuadra y la ronda terminada; la batería de los relojes y la salud, no (sí la computadora por apagarse, bateria-pc-baja)");
ok(/REPETIR_MS/.test(reloj) && /JUNTAR_MS/.test(reloj), "lo que llega junto va en una sola, y un cable flojo no lo hace vibrar a cada rato");

console.log("Llamar a Fair Play desde la mesa");
const fpf = leer("supabase/functions/centroamericano-fair-play/index.ts");
const llamarFp = (fpf.match(/async function llamarFairPlay[\s\S]*?\n\}\n/) || [""])[0];
const marca = (s) => (s.match(/LLAMA_FAIR_PLAY = "([^"]+)"/) || [])[1];
ok(!!marca(envio) && marca(envio) === marca(leer("js/centroamericano-mesas.js")), "la marca de una llamada a Fair Play es la misma en la función y en las páginas");
const CM = require(path.join(raiz, "js", "centroamericano-mesas.js"));
const pedido = (texto) => ({ de: "arbitro", tipo: "ayuda", mesa: 3, texto });
ok(CM.llamaFairPlay(pedido(marca(envio) + ": algo")) && !CM.llamaFairPlay(pedido("Ven, por favor")) && !CM.llamaFairPlay(null), "la organización distingue una llamada a Fair Play de un pedido al principal");
ok(/C\.llamaFairPlay\(f\)\) titulo = .*llama a Fair Play EN LA MESA/.test(leer("js/centroamericano-mesas-pagina.js")), "y al principal le dice que llaman a Fair Play, no a él");
ok(/mesa < a\.mesa_desde \|\| mesa > a\.mesa_hasta/.test(llamarFp), "un árbitro solo llama a una mesa de su rango");
ok(llamarFp.indexOf("if (ya)") > 0 && llamarFp.indexOf("if (ya)") < llamarFp.indexOf(".insert("), "una llamada repetida no se guarda dos veces");
ok(/if \(!encargado && !prueba\)/.test(llamarFp) && llamarFp.indexOf("llamarAlPrincipal(") > llamarFp.indexOf(".insert("), "sin un encargado con la pantalla abierta va al celular del principal, después de guardarla, y no por un torneo de prueba");
ok(!/nota|texto/.test((llamarFp.match(/llamarAlPrincipal\([\s\S]*?\}\);/) || ["nota"])[0]), "la notificación no lleva lo que vio el árbitro (confidencial)");
ok(/"llamada_atendida"\]/.test(fpf) && /if \(accion === "llamada_atendida"\) \{\s+const \{ data: l \}/.test(fpf), "un QR de práctica solo atiende las de los torneos de prueba");
ok(/f\.asignacion_id === a\.id && !f\.texto\.startsWith\(LLAMA_FAIR_PLAY\)/.test(mesa) && ayuda.includes('.not("texto", "like", LLAMA_FAIR_PLAY + "%")'), "llamar a Fair Play no apaga el salvavidas de esa mesa");
ok(/avisos\.filter\(\(x\) => !String\(x\.texto \?\? ""\)\.startsWith\(LLAMA_FAIR_PLAY\)\)/.test(mesa), "las llamadas a Fair Play no salen en la bitácora del árbitro");

console.log("El service worker");
const sw = leer("sw.js");
ok(/vibrate: Array\.isArray\(aviso\.vibrar\)/.test(sw) && /x <= 2000/.test(sw) && /\.slice\(0, 9\)/.test(sw), "vibra con el patrón del aviso, sin aceptar uno enorme");
ok(/requireInteraction: aviso\.insistir === true/.test(sw), "la llamada se queda en pantalla hasta que la toquen");

console.log("Las páginas");
const html = leer("centroamericano-apoyo.html");
ok(/<script src="js\/centroamericano-apoyo\.js"><\/script>/.test(html) && /id="ap-llamar"/.test(html), "centroamericano-apoyo.html trae su botón y su código");
ok(/id="ap-estado"[^>]*role="status"/.test(html), "el estado de la llamada se anuncia (role=status) y va escrito");
const pag = leer("js/centroamericano-apoyo.js");
ok(/location\.hash/.test(pag) && !/localStorage|sessionStorage/.test(pag), "el token sale del «#» y no se guarda en el navegador");
ok(/boton\.disabled = enviando \|\| abierta/.test(pag), "con una llamada abierta el botón no deja llamar otra vez");
const org = leer("js/centroamericano-apoyo-org.js");
ok(/Notificaciones\.encender\(session\)/.test(org) && /from\("centroamericano_llamadas_destino"\)\.upsert/.test(org), "«Recibir las llamadas» enciende el aparato y anota a la persona");
ok(/"aria-pressed"/.test(org), "el botón dice si está encendido (aria-pressed)");
ok(!/innerHTML/.test(org) && !/innerHTML/.test(pag), "nada de innerHTML: los nombres y los textos van por textContent");
const mesas = leer("centroamericano-mesas.html");
const pos = (src) => mesas.indexOf('<script src="' + src + '"');
ok(pos("js/notificaciones.js") > 0 && pos("js/notificaciones.js") < pos("js/centroamericano-apoyo-org.js") && pos("js/centroamericano-apoyo-org.js") < pos("js/centroamericano-mesas-pagina.js"), "la organización carga notificaciones.js y la sección antes de su página");
ok(/id="llamadas-principal"/.test(mesas), "la sección está en «Ayuda y avisos»");

console.log(fallos ? `\n${fallos} fallo(s).` : "\nTodo bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
