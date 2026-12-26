/* La inscripción del Metropolitano 2026 (inscripcion-metropolitano.html,
 * metropolitano-inscritos.html, js/metropolitano-reglas.js,
 * js/metropolitano-gafete.js y public.metropolitano_inscribir()).
 *
 *   1. Las reglas, sin navegador: en qué torneo puede jugar cada quien y
 *      cuánto paga (recargo, senior, titulados, PayPal, colones).
 *   2. Las DOS copias de las reglas dicen lo mismo: las cifras de la página y
 *      las de la última migración que define metropolitano_inscribir()
 *      (precios, fechas de cierre, 1900, 2012, 65 años, 30 %, 10 %, ₡460).
 *      Si alguien cambia una sola, la página promete un monto y la base cobra
 *      otro, sin ningún error.
 *   3. En un navegador, con un doble de Supabase: la búsqueda en FIDE llena
 *      el ID y el Elo, los torneos se habilitan solos, el resumen enseña el
 *      gafete pintado de verdad (se mide el píxel de la franja), no se manda
 *      sin confirmar, y lo que se manda es lo que se llenó. Y la página de
 *      administración: lee, guarda el pago y arma el gafete.
 *
 * Ver «La inscripción del Metropolitano 2026» en
 * docs/decisiones/cuentas-y-formularios.md.
 *
 *   node herramientas/verificar-metropolitano.js   (con el sitio en localhost:8777)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");

globalThis.window = globalThis;
const R = require("../js/metropolitano-reglas.js");

const RAIZ = path.join(__dirname, "..");
const BASE = process.env.BASE_URL || "http://localhost:8777";
// Hoy en Costa Rica, como lo cuenta la página (js/hora-cr.js): el parqueo de la acreditación se aparta para hoy.
const HOY_CR = new Date().toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
let fallos = 0;
function cierto(nombre, v, detalle) {
  if (v) console.log("  ✓ " + nombre);
  else { console.log("  ✗ " + nombre + (detalle !== undefined ? "\n      " + String(typeof detalle === "object" ? JSON.stringify(detalle) : detalle).slice(0, 500) : "")); fallos += 1; }
}
const igual = (n, a, b) => cierto(n, JSON.stringify(a) === JSON.stringify(b), "esperaba " + JSON.stringify(b) + ", salió " + JSON.stringify(a));

/* ============================ 1. Las reglas ============================ */
console.log("1. Las reglas");
// Gafete: digital para todos menos quien compra solo el parqueo; impreso, tampoco quien solo juega el Blitz (23/12/2026).
{
  const gente = [{ rol: "jugador", torneos: ["BLITZ"] }, { rol: "jugador", torneos: ["B", "BLITZ"] }, { rol: "parqueo", torneos: [] }, { rol: "entrenador", torneos: [] }, { rol: "acompanante" }, { rol: "jugador", torneos: ["U14"] }];
  igual("gafete digital: solo Blitz sí, parqueo no, el resto sí", gente.map(R.llevaGafete), [true, true, false, true, true, true]);
  igual("gafete impreso: solo Blitz no, Blitz con un clásico sí, parqueo no, el resto sí", gente.map(R.gafeteImpreso), [false, true, false, true, true, true]);
  cierto("«Gafetes para imprimir» usa la regla del impreso", /x\.aceptada && R\.gafeteImpreso\(x\)/.test(fs.readFileSync(path.join(RAIZ, "js", "metropolitano-inscritos.js"), "utf8")));
}
igual("1950 nacido en 2013: A, U14 y blitz (no B)", R.elegibles(1950, "2013-05-02").si, ["A", "U14", "BLITZ"]);
igual("1700 adulto: B y blitz", R.elegibles(1700, "1990-01-01").si, ["B", "BLITZ"]);
igual("sin Elo, nacido el 1/1/2012: B, U14 y blitz", R.elegibles(null, "2012-01-01").si, ["B", "U14", "BLITZ"]);
igual("nacido el 31/12/2011 no es U14", R.elegibles(null, "2011-12-31").si, ["B", "BLITZ"]);
igual("1900 justo es A, no B", R.elegibles(1900, 1985).si, ["A", "BLITZ"]);
igual("edad al 26/12: cumple el 26", R.edad("1961-12-26", R.INICIO), 65);
igual("edad al 26/12: cumple el 27", R.edad("1961-12-27", R.INICIO), 64);
const pr = (o) => R.precio(Object.assign({ hoy: "2026-11-04", nacimiento: "1990-01-01", titulo: "" }, o));
igual("A + blitz por transferencia", pr({ torneos: ["A", "BLITZ"], metodo: "dolares" }).usd, 87);
igual("A + blitz en colones", pr({ torneos: ["A", "BLITZ"], metodo: "sinpe" }).crc, 40020);
igual("B por PayPal", pr({ torneos: ["B"], metodo: "paypal" }).usd, 47.93);
igual("recargo del 30 % el 17/12 solo en el clásico", pr({ torneos: ["B", "BLITZ"], metodo: "dolares", hoy: "2026-12-17" }).usd, 70.5);
igual("sin recargo el 16/12", pr({ torneos: ["B"], metodo: "dolares", hoy: "2026-12-16" }).usd, 45);
igual("sin recargo el 17/12 si su ID FIDE está en la lista (se apuntó a tiempo por otro lado)", pr({ torneos: ["A", "BLITZ"], metodo: "dolares", hoy: "2026-12-17", sinRecargo: true }).usd, 87);
igual("sin la lista sí lleva el recargo el 17/12", pr({ torneos: ["A", "BLITZ"], metodo: "dolares", hoy: "2026-12-17", sinRecargo: false }).usd, 109.5);
igual("senior: 10 % en el clásico, no en el blitz (PayPal)", pr({ torneos: ["B", "BLITZ"], metodo: "paypal", nacimiento: "1958-01-01" }).usd, 55.92);
igual("senior por año: nacido el 31/12/1961 ya cuenta", pr({ torneos: ["B"], metodo: "dolares", nacimiento: "1961-12-31" }).usd, 40.5);
igual("nacido el 1/1/1962 no", pr({ torneos: ["B"], metodo: "dolares", nacimiento: "1962-01-01" }).usd, 45);
// El correo de confirmación: el mismo código de la Edge Function metropolitano-correo
// (correo.ts, con su marca-correo.ts de _compartido, como lo arma funciones-armar.js).
{
  const leer = (...p) => fs.readFileSync(path.join(RAIZ, "supabase", "functions", ...p), "utf8");
  const fuente = leer("_compartido", "marca-correo.ts") + "\n" + leer("_compartido", "metropolitano-horarios.ts") + "\n" + leer("metropolitano-correo", "correo.ts").replace(/^import .*$/mg, "");
  const m = { exports: {} };
  new Function("module", "exports", require("esbuild").transformSync(fuente, { loader: "ts", format: "cjs" }).code)(m, m.exports);
  const C = m.exports;
  const base = { grupo: "g1", delegacion: "Club Ajedrez Heredia", pago_estado: "por_revisar", torneos: [], monto_usd: 0, iva_usd: 0 };
  const del = Object.assign({}, base, { id: "a", numero: 13, es_delegado: true, rol: "delegado", sexo: "m", nombre: "Carlos", apellidos: "Rojas Vega", correo: "Carlos@Ejemplo.com" });
  const ana = Object.assign({}, base, { id: "b", numero: 14, rol: "jugador", sexo: "f", nombre: "Ana", apellidos: "Mora Solís", nombre_fide: "Mora Solis, Ana", fide_id: "6400000", titulo: "WCM", correo: "ana@ejemplo.com",
    torneos: ["A", "BLITZ"], monto_usd: 87, hospedaje: true, hospedaje_desde: "2026-12-25", hospedaje_hasta: "2026-12-31", acepta_hospedaje: true, parqueo: true, placa: "BCD123", placa2: "MOT456", parqueo_dias: ["2026-12-26", "2026-12-28"] });
  const pedro = Object.assign({}, base, { id: "c", numero: 15, rol: "entrenador", sexo: "m", nombre: "Pedro", apellidos: "Solano", correo: "carlos@ejemplo.com" });
  const cs = C.correosDeEnvio([ana, pedro, del]);
  // Un envío agregado a un grupo ya enviado (sin delegado propio): va al delegado de antes (pedido del dueño, 29/11/2026).
  const agregado = [Object.assign({}, base, { id: "n", numero: 31, grupo: "g2", agregado_a: "g1", rol: "jugador", sexo: "f", nombre: "Nora", apellidos: "Tarde", correo: "", torneos: ["B"], monto_usd: 45 })];
  agregado.delegado = del;
  const ca = C.correosDeEnvio(agregado);
  cierto("correo: un envío agregado a un grupo va al delegado de antes, dice que es aparte y marca solo a los agregados",
    ca.length === 1 && ca[0].para === "carlos@ejemplo.com" && /las personas que agregaste|la persona que agregaste/.test(ca[0].texto) && /MET-0031 · Nora Tarde/.test(ca[0].texto) && ca[0].ids.join() === "n", ca.map((c) => [c.para, c.ids]));
  cierto("correo: lo primero es el grupo de WhatsApp del torneo, en el texto y en el HTML", cs[0].texto.startsWith("Entra al grupo de WhatsApp del torneo")
    && cs[0].html.indexOf("chat.whatsapp.com/HMN8sTyhZ8sAayt39m7XIV") < cs[0].html.indexOf("MET-0013"));
  igual("correo: la delegación va al delegado (con todos) y a la integrante con su correo; una dirección repetida no recibe dos",
    cs.map((c) => [c.para, c.ids.join(",")]), [["carlos@ejemplo.com", "a,b,c"], ["ana@ejemplo.com", "b"]]);
  cierto("correo: el del delegado trae cada código, los torneos, el total y lo del pago por revisar", /MET-0013 · Carlos Rojas Vega/.test(cs[0].texto) && /MET-0014 · Ana Mora Solís/.test(cs[0].texto)
    && /Metropolitano A y Metropolitano Blitz/.test(cs[0].texto) && /Total: \$87\.00\. La organización revisa el comprobante/.test(cs[0].texto) && /delegación Club Ajedrez Heredia/.test(cs[0].asunto), cs[0].texto);
  cierto("correo: el hospedaje recuerda la puerta a las 10:30 p.m. y la ropa de cama, y el parqueo sus dos placas (un espacio) y sus días", /10:30 p\.m\./.test(cs[0].texto) && /Trae toda tu ropa de cama y tus artículos de aseo/.test(cs[0].texto)
    && /placa BCD123 o el de placa MOT456 \(un solo espacio: entra un vehículo a la vez\), los días 26 de diciembre, 28 de diciembre\./.test(cs[0].texto), cs[0].texto);
  cierto("correo: la jugadora trae su enlace a «Mi ronda y mi mesa», el mismo del QR del gafete", cs[1].texto.includes("https://ajedrez-integral.com/metropolitano-2026#mi-ronda=Mora%20Solis%2C%20Ana")
    && /Carlos Rojas Vega, delegado de Club Ajedrez Heredia, te inscribió/.test(cs[1].texto) && !/Total:/.test(cs[1].texto));
  const sola = C.correosDeEnvio([{ id: "d", numero: 16, rol: "jugador", nombre: "Luis", apellidos: "Brenes <b>Arias</b>", titulo: "IM", correo: "luis@ejemplo.com", torneos: ["A"], monto_usd: 0, acepta_hospedaje: true, viaje: { llegada: "2026-12-25", salida: "2026-12-30" } }]);
  cierto("correo: una persona sola recibe el suyo; el IM, sin costo y con su hospedaje de la organización", sola.length === 1 && /Hola, Luis/.test(sola[0].texto) && /Sin costo/.test(sola[0].texto)
    && /Hospedaje: Lo da la organización, del 25 de diciembre al 30 de diciembre/.test(sola[0].texto) && /Alimentación: Sin costo: la da la organización/.test(sola[0].texto) && /Trae toda tu ropa de cama y tus artículos de aseo/.test(sola[0].texto) && !/ropa de cama la da la organización/.test(sola[0].texto) && /MET-0016/.test(sola[0].asunto));
  // Fuera de plazo (la reapertura del 21/12/2026): el clásico que llegó después del 20 y no está aceptado.
  {
    const tarde = (extra) => C.correosDeEnvio([Object.assign({ id: "t1", numero: 40, rol: "jugador", nombre: "Tomás", apellidos: "Tarde", correo: "t@ejemplo.com", torneos: ["B"], monto_usd: 58.5, creado: "2026-12-21T15:30:00+00:00" }, extra)])[0];
    const aviso = /llegó fuera de plazo y queda pendiente de aprobación/;
    cierto("correo: el clásico inscrito el 21 dice que llegó fuera de plazo y está pendiente de aprobación, en el texto y en el HTML", aviso.test(tarde().texto) && aviso.test(tarde().html), tarde().texto);
    cierto("correo: no lo dice si ya se aceptó, si se inscribió el 20 (hora de Costa Rica) o si es solo blitz",
      !aviso.test(tarde({ aceptada: true }).texto) && !aviso.test(tarde({ creado: "2026-12-21T05:59:00+00:00" }).texto) && !aviso.test(tarde({ torneos: ["BLITZ"] }).texto));
  }
  const fuera = C.correosDeEnvio([{ id: "d2", numero: 18, rol: "jugador", nombre: "Luis", apellidos: "Brenes Arias", titulo: "IM", correo: "luis@ejemplo.com", torneos: ["A"], monto_usd: 0, acepta_hospedaje: false, viaje: null }]);
  cierto("correo: el invitado que se queda en otro lado: sin hospedaje, y la alimentación sin costo", /No lo necesita: se queda en otro lado/.test(fuera[0].texto)
    && /Sin costo: la da la organización/.test(fuera[0].texto) && !/ropa de cama/.test(fuera[0].texto), fuera[0].texto);
  const conComidas = C.correosDeEnvio([{ id: "d3", numero: 19, rol: "jugador", nombre: "Luis", apellidos: "Brenes Arias", titulo: "IM", correo: "luis@ejemplo.com", torneos: ["A"], monto_usd: 0,
    acepta_hospedaje: false, alimentacion: "si", comidas: ["almuerzo"], comidas_dias: [{ dia: "2026-12-26", comida: "almuerzo", menu: null }], menu: [] }]);
  cierto("correo: el invitado que marcó sus comidas las ve, sin costo y sin «confirma el costo»", /Alimentación: Sin costo, la da la organización: almuerzo \(26 de diciembre\)\./.test(conComidas[0].texto)
    && !/confirma la disponibilidad y el costo/.test(conComidas[0].texto), conComidas[0].texto);
  const pend = C.correoPendientes([{ id: "p1", numero: 30, rol: "jugador", nombre: "Ana", apellidos: "Mora", correo: "ana@ejemplo.com", aceptada: true, pendientes: ["foto"], pago_estado: "por_revisar" }], "cd".repeat(32));
  cierto("correo: lo pendiente dice qué le falta a cada persona aceptada, con el botón para completarlo", !!pend && /Inscripción aceptada, con algo pendiente/.test(pend.asunto)
    && /MET-0030 · Ana Mora: falta el pago, la foto/.test(pend.texto) && /Completar mi inscripción: https:\/\/ajedrez-integral\.com\/metropolitano-mi-inscripcion\.html#t=/.test(pend.texto), pend && pend.texto);
  const rec = C.correoPendientes([{ id: "p1", numero: 30, rol: "jugador", nombre: "Ana", apellidos: "Mora", correo: "ana@ejemplo.com", aceptada: true, pendientes: ["foto"], pago_estado: "verificado" }], null, true);
  cierto("correo: el recordatorio de lo pendiente lo dice en el asunto y al saludar", /^Recordatorio: Inscripción aceptada, con algo pendiente/.test(rec.asunto) && /Hola, Ana: te lo recordamos:/.test(rec.texto)
    && /falta la foto$/m.test(rec.texto), rec.texto);
  // El horario del correo es el de las reglas (lo genera herramientas/metropolitano-horarios-ts.js).
  igual("el horario de la Edge Function es el de las reglas (vuelve a armarse igual)",
    require("./lib/sello").quitar(leer("_compartido", "metropolitano-horarios.ts")), require("./metropolitano-horarios-ts.js").armar());
  const prev = C.correoPrevio([{ id: "v1", numero: 40, rol: "jugador", nombre: "Ana", apellidos: "Mora", correo: "ana@ejemplo.com", torneos: ["A", "BLITZ"], hospedaje: true,
    hospedaje_desde: "2026-12-25", hospedaje_hasta: "2026-12-31", parqueo: true, placa: "BCD123", parqueo_dias: ["2026-12-26"] }], "cd".repeat(32));
  cierto("correo del día antes: la primera ronda de cada torneo con su día y su hora, el hospedaje, el parqueo y lo que hay que llevar",
    /Nos vemos en el Metropolitano 2026/.test(prev.asunto) && /Metropolitano A: ronda 1 el sábado,? 26 de diciembre a las 9:00/.test(prev.texto) && /Metropolitano Blitz: blitz el miércoles,? 30 de diciembre a las 16:00/.test(prev.texto)
    && /hospedaje del 25 de diciembre al 31 de diciembre/.test(prev.texto) && /parqueo para la placa BCD123, el día 26 de diciembre;?/.test(prev.texto) && !/los días 26 de diciembre/.test(prev.texto) && /Llega al menos 30 minutos antes de tu primera ronda: en la mesa de acreditación te entregamos tu credencial/.test(prev.texto) && /Parqueo: llega todavía más temprano/.test(prev.texto) && /Trae toda tu ropa de cama .* y tus artículos de aseo/.test(prev.texto), prev.texto);
  const enc = C.correoEncuesta([{ id: "e1", numero: 41, rol: "jugador", nombre: "Ana", apellidos: "Mora", correo: "ana@ejemplo.com", torneos: ["A"] }], "cd".repeat(32));
  cierto("correo de la encuesta: el botón lleva a «Mi inscripción» en la encuesta, y dice que ahí está el certificado", /#t=(cd){32}&encuesta/.test(enc.texto) && /certificado de participación/.test(enc.texto), enc.texto);
  // «Todo listo» (desde el 12/12/2026): solo si toda la inscripción está aceptada y sin pendientes.
  const listoOk = [Object.assign({}, del, { aceptada: true, pendientes: [], pago_estado: "verificado" }), Object.assign({}, ana, { aceptada: true, pendientes: [], pago_estado: "verificado" }), Object.assign({}, pedro, { aceptada: true, pendientes: [], pago_estado: "verificado" })];
  const listo = C.correoListo(listoOk, "cd".repeat(32));
  cierto("correo «todo listo»: a quien mandó el envío, con cada código, su ronda y el enlace para ver la inscripción",
    !!listo && listo.para === "carlos@ejemplo.com" && /No falta nada: todo está listo/.test(listo.texto) && /MET-0014 · Ana Mora Solís/.test(listo.texto)
    && /Mi ronda y mi mesa: https:\/\/ajedrez-integral\.com\/metropolitano-2026#mi-ronda=Mora%20Solis%2C%20Ana(&t=[A-Z]+)?/.test(listo.texto) && listo.texto.includes("#t=" + "cd".repeat(32)), listo && listo.texto);
  // La primera ronda es la que empieza antes, venga como venga la lista de torneos (22/12/2026: a los U14 con blitz les decía el blitz del 30).
  const primeraDe = (torneos) => (C.correoListo([Object.assign({}, ana, { grupo: null, torneos, aceptada: true, pendientes: [], pago_estado: "verificado", correo: "ana@ejemplo.com" })], "cd".repeat(32)) || { texto: "" }).texto.match(/primera ronda: .*/);
  cierto("correo «todo listo»: con U14 y blitz, la primera ronda es la del U14, no la del blitz",
    [["BLITZ", "U14"], ["U14", "BLITZ"]].every((t) => /ronda 1, el domingo,? 27 de diciembre a las 9:00/.test((primeraDe(t) || [""])[0])) && /blitz, el miércoles,? 30 de diciembre a las 16:00/.test((primeraDe(["BLITZ"]) || [""])[0]),
    [primeraDe(["BLITZ", "U14"]), primeraDe(["BLITZ"])]);
  // El gafete no se imprime ni se lleva en el celular: se entrega en la mesa de acreditación (pedido del dueño, 16/12/2026).
  const correosLlegada = [listo, ...cs, C.correoPago([Object.assign({}, del, { pago_estado: "verificado" }), ana], "verificado", null, "cd".repeat(32)), prev].filter(Boolean);
  cierto("correos: ninguno pide imprimir el gafete o llevarlo en el celular, y todos dicen llegar 30 minutos antes a la mesa de acreditación",
    correosLlegada.every((c) => !/impreso o en el celular|Lleva tu gafete/.test(c.texto + c.html) && /al menos 30 minutos antes de tu primera ronda: en la mesa de acreditación te entregamos tu credencial/.test(c.texto + c.html)),
    correosLlegada.map((c) => c.asunto));
  cierto("correo «todo listo»: con gafetes adjuntos lo dice, y sin ellos no", /Van adjuntos los 3 gafetes digitales/.test(C.correoListo(listoOk, "cd".repeat(32), 3).html)
    && /Va adjunto tu gafete digital/.test(C.correoListo(listoOk, null, 1).texto) && !/adjunto/i.test(listo.texto), listo.texto);
  // Fair Play (17/12/2026): los controles al azar se anuncian antes, solo si alguien del envío juega.
  const soloParqueoListo = C.correoListo([{ id: "q", numero: 30, rol: "parqueo", nombre: "Marta", apellidos: "Quesada", correo: "marta@ejemplo.com", torneos: [], aceptada: true, pendientes: [], pago_estado: "verificado", parqueo: true, placa: "XYZ111", parqueo_dias: ["2026-12-29"] }], null);
  cierto("correos «todo listo» y del día antes: avisan de los controles al azar de Fair Play, y sin jugadores no",
    /llamado al azar a un control de rutina/.test(listo.texto) && /llamado al azar a un control de rutina/.test(listo.html) && /llamado al azar a un control de rutina/.test(prev.texto)
    && !!soloParqueoListo && !/Fair Play/.test(soloParqueoListo.texto + soloParqueoListo.html), [listo.texto, prev.texto]);
  // El congresillo técnico (17/12/2026): día, hora y el enlace de Meet, en «todo listo» y en el del día antes; sin jugadores, no.
  cierto("correos «todo listo» y del día antes: el congresillo técnico con su día y el enlace de Meet (que se puede tocar), y sin jugadores no",
    [listo.texto, prev.texto].every((t) => /Congresillo técnico: el viernes 25 de diciembre a las 19:00/.test(t) && t.includes("https://meet.google.com/bvg-ztii-hmm"))
    && [listo.html, prev.html].every((h) => h.includes('href="https://meet.google.com/bvg-ztii-hmm"')) && !/Congresillo/.test(soloParqueoListo.texto + soloParqueoListo.html), [listo.texto, prev.texto]);
  cierto("correo «todo listo»: con parqueo, pide llegar todavía más temprano por la entrada de vehículos", /Si vienes con parqueo, llega todavía más temprano/.test(listo.texto), listo.texto);
  // Quien solo juega el Blitz no lleva gafete (18/12/2026), y tampoco le hace falta «Guarda este
  // correo. El torneo es del 26 al 30… Llega al menos 30 minutos antes…»: su día y su hora van en la tarjeta.
  const soloBlitz = Object.assign({}, listoOk[0], { rol: "jugador", torneos: ["BLITZ"], parqueo: false });
  const soloBlitzListo = C.correoListo([soloBlitz], null);
  const soloBlitzPrev = C.correoPrevio([soloBlitz], null);
  const sobra = /credencial|Llega al menos 30 minutos|del 26 al 30 de diciembre|Guarda este correo/;
  cierto("correos de quien solo juega el Blitz: sin «Guarda este correo», ni el 26 al 30, ni llegar 30 minutos antes; con su ronda y Fair Play",
    !!soloBlitzListo && !sobra.test(soloBlitzListo.texto + soloBlitzListo.html) && /30 de diciembre a las 16:00/.test(soloBlitzListo.texto) && /Fair Play/.test(soloBlitzListo.texto) && !/\n\n\n/.test(soloBlitzListo.texto)
    && !!soloBlitzPrev && !/credencial|Llega al menos 30 minutos/.test(soloBlitzPrev.texto),
    [soloBlitzListo && soloBlitzListo.texto, soloBlitzPrev && soloBlitzPrev.texto]);
  // El gafete del Blitz, solo digital y de recuerdo (23/12/2026): lo dice, para que nadie lo pida impreso.
  {
    const uno = C.correoListo([soloBlitz], null, 1), conClasico = C.correoListo([soloBlitz, Object.assign({}, listoOk[0], { id: "otro", rol: "jugador", torneos: ["B"] })], null, 2);
    cierto("correo «todo listo» de solo Blitz: lleva el gafete digital y dice que no se entrega impreso; a quien juega un clásico no se lo dice",
      /Va adjunto tu gafete digital/.test(uno.texto) && /Es solo digital, de recuerdo del torneo: no se entrega impreso\./.test(uno.texto) && !sobra.test(uno.texto)
      && /El de quien solo juega el Blitz es solo digital, de recuerdo: no se entrega impreso\./.test(conClasico.texto)
      && !/de recuerdo/.test(C.correoListo([Object.assign({}, soloBlitz, { torneos: ["B"] })], null, 1).texto + soloBlitzListo.texto), [uno.texto, conClasico.texto]);
  }
  // Con parqueo (18/12/2026): «Todo listo» dice con qué placa entra, y al de solo Blitz no se le pide «todavía más temprano».
  const blitzParqueo = Object.assign({}, soloBlitz, { parqueo: true, placa: "ABC123", parqueo_dias: ["2026-12-30"] });
  const bpListo = C.correoListo([blitzParqueo], null), bpPrev = C.correoPrevio([blitzParqueo], null);
  cierto("correos de solo Blitz con parqueo: la placa con la que entra y «llega con tiempo», no «todavía más temprano»",
    /Parqueo: entras con la placa ABC123, el día 30 de diciembre/.test(bpListo.texto + bpListo.html) && /llega con tiempo/.test(bpListo.texto)
    && /Parqueo: llega con tiempo/.test(bpPrev.texto) && !/todavía más temprano/.test(bpListo.texto + bpPrev.texto), [bpListo.texto, bpPrev.texto]);
  cierto("correo «todo listo» con parqueo, de quien lleva gafete: también dice la placa", /Parqueo: entras con la placa/.test(listo.texto) || !listoOk.some((x) => x.parqueo && x.placa), listo.texto);
  // El albergue (20/12/2026): la habitación ya confirmada de cada quien, y que traiga la ropa de cama y los artículos de aseo.
  const conCuarto = Object.assign({}, listoOk[0], { hospedaje: true, hospedaje_desde: "2026-12-25", hospedaje_hasta: "2026-12-31",
    albergue: [{ persona: 0, nombre: "x", cuarto: "12", tipo: "habitacion", cama: "abajo" }, { persona: 1, nombre: "Ana Pérez", cuarto: "COL1", tipo: "colchonetas", espacio: "Sala de prensa" }] });
  const cuListo = C.correoListo([conCuarto], null), cuPrev = C.correoPrevio([conCuarto], null);
  const sinCuarto = C.correoListo([Object.assign({}, conCuarto, { albergue: null })], null);
  cierto("correos con albergue: la habitación de cada quien (y la del acompañante), y traer la ropa de cama y los artículos de aseo",
    /Hospedaje: habitación 12, cama de abajo/.test(cuListo.texto) && /Hospedaje de Ana Pérez \(acompañante\): colchoneta en «Sala de prensa»/.test(cuListo.texto)
    && /artículos de aseo/.test(cuListo.texto) && /ropa de cama/.test(cuListo.texto) && cuListo.html.includes("Hospedaje: habitación 12, cama de abajo")
    && /hospedaje del 25 de diciembre al 31 de diciembre, en la habitación 12, cama de abajo/.test(cuPrev.texto) && /Ana Pérez \(acompañante\), en la colchoneta en «Sala de prensa»/.test(cuPrev.texto) && /artículos de aseo/.test(cuPrev.texto)
    && !/habitación 12/.test(sinCuarto.texto) && /artículos de aseo/.test(sinCuarto.texto) && !/artículos de aseo/.test(bpListo.texto),
    [cuListo.texto, cuPrev.texto]);
  // Otra placa (20/12/2026): solo entran las registradas; otro vehículo se avisa un día antes.
  const otra = /Si vienes en otro vehículo, avísanos al menos un día antes, respondiendo este correo, para actualizar la placa en el sistema/;
  const soloParqueoPago = C.correoPago([{ id: "q", numero: 30, rol: "parqueo", nombre: "Marta", apellidos: "Quesada", correo: "marta@ejemplo.com", torneos: [], monto_usd: 10, pago_estado: "verificado", parqueo: true, placa: "XYZ111", parqueo_dias: ["2026-12-29"] }], "verificado", null, null);
  cierto("correos con parqueo: si viene en otro vehículo, avisar un día antes para actualizar la placa (y sin parqueo, nada)",
    otra.test(bpListo.texto) && otra.test(bpListo.html) && otra.test(C.correoPrevio([blitzParqueo], null).texto) && otra.test(soloParqueoPago.texto)
    && otra.test(C.correosDeEnvio([blitzParqueo], null)[0].texto) && !otra.test(soloBlitzListo.texto + cuListo.texto), [bpListo.texto, soloParqueoPago.texto]);
  const dosPlacas = C.correoListo([Object.assign({}, blitzParqueo, { placa: "abc123", placa2: "XYZ789" })], null);
  cierto("el aviso de otra placa dice las placas registradas (una o dos)",
    /Placa registrada: ABC123\. Si vienes en otro vehículo/.test(bpListo.texto) && /Placas registradas: ABC123 y XYZ789\. Si vienes en otro vehículo/.test(dosPlacas.texto)
    && /Placa registrada: ABC123\. Si vienes/.test(C.correoPrevio([blitzParqueo], null).texto) && /Placa registrada: XYZ111\. Si vienes/.test(soloParqueoPago.texto), [bpListo.texto, dosPlacas.texto]);
  // La imagen del gafete en línea (20/12/2026): dentro de la tarjeta, con su texto alternativo, y el PDF como extra.
  const conImg = C.correoListo(listoOk, null, 1, { [listoOk[1].id]: "gafete-met-0001" });
  cierto("correo «todo listo» con la imagen del gafete: se ve en la tarjeta (cid) y dice que no hace falta descargarlo",
    conImg.html.includes('src="cid:gafete-met-0001"') && /alt="Gafete digital de [^"]+: frente y dorso"/.test(conImg.html) && (conImg.html.match(/src="cid:gafete/g) || []).length === 1
    && /Tu gafete digital está en tu tarjeta, aquí arriba: lo ves en el celular sin descargar nada/.test(conImg.texto) && /También va adjunto en PDF/.test(conImg.texto)
    && !/cid:gafete/.test(listo.html), conImg.texto);
  igual("correo «todo listo»: no sale si alguien no está aceptado o le falta algo", C.correoListo([Object.assign({}, ana, { aceptada: true, pendientes: ["foto"] }), Object.assign({}, pedro, { aceptada: true })], "cd".repeat(32)), null);
  igual("correo «todo listo»: no sale si una persona del envío no está aceptada", C.correoListo([Object.assign({}, ana, { aceptada: true }), Object.assign({}, pedro, { aceptada: false })], "cd".repeat(32)), null);
  cierto("correo «todo listo»: el asunto lleva el nombre del envío y marca a todas las personas como enviadas", listo.asunto === "Todo listo para el Metropolitano 2026 · delegación Club Ajedrez Heredia" && listo.ids.length === 3, listo && listo.asunto);
  igual("correo: sin nada pendiente no se manda", C.correoPendientes([{ id: "p2", numero: 31, rol: "jugador", nombre: "Ana", apellidos: "Mora", correo: "ana@ejemplo.com", aceptada: true, pendientes: [], pago_estado: "verificado" }], null), null);
  cierto("correo: lo que escribe la persona va escapado en el HTML", sola[0].html.includes("Brenes &lt;b&gt;Arias&lt;/b&gt;") && !sola[0].html.includes("<b>Arias</b>"));
  cierto("correo: lleva la franja de Ajedrez Integral (dentro de su tabla) y a quién escribir para corregir", /logo-marca\.png/.test(sola[0].html) && /metropolitano@fcacostarica\.com/.test(sola[0].html)
    && /<table[^>]*>\s*<tr><td style="background:#102a43/.test(sola[0].html));
  igual("correo: sin un correo válido no se manda nada", C.correosDeEnvio([{ id: "e", numero: 17, rol: "jugador", nombre: "X", apellidos: "Y", correo: "no-es-correo" }]).length, 0);
  igual("correo: lo pendiente se junta por envío", C.porEnvio([del, { id: "z", numero: 30 }, ana]).map((g) => g.map((x) => x.id).join(",")), ["a,b", "z"]);
  // El enlace para corregir: solo en el correo de quien mandó el envío.
  const TOK = "ab".repeat(32);
  const conEnlace = C.correosDeEnvio([ana, pedro, del], TOK);
  cierto("correo: la confirmación del delegado trae el enlace para corregir; la de la integrante, no", conEnlace[0].texto.includes("https://ajedrez-integral.com/metropolitano-mi-inscripcion.html#t=" + TOK)
    && conEnlace[0].html.includes("Corregir mi inscripción") && !conEnlace[1].texto.includes("#t="));
  const ver = C.correoPago([del, Object.assign({}, ana, { pago_estado: "verificado" }), pedro], "verificado", null, TOK);
  cierto("correo del pago verificado: a quien mandó el envío, con el total y los códigos", ver.para === "carlos@ejemplo.com" && /verificó el pago de la delegación Club Ajedrez Heredia \(\$87\.00\)/.test(ver.texto)
    && /MET-0014 · Ana Mora Solís/.test(ver.texto) && /^Pago verificado: delegación/.test(ver.asunto), ver.texto);
  const rech = C.correoPago([Object.assign({}, ana, { grupo: null, delegacion: null, pago_estado: "rechazado" })], "rechazado", "El comprobante <b>no</b> se lee", TOK);
  cierto("correo del pago rechazado: el motivo de la nota y el enlace para subir otro comprobante", /no pudo verificar el comprobante de pago MET-0014/.test(rech.texto) && /El motivo: El comprobante <b>no<\/b> se lee/.test(rech.texto)
    && rech.html.includes("El comprobante &lt;b&gt;no&lt;/b&gt; se lee") && rech.html.includes("Subir otro comprobante") && rech.texto.includes("#t=" + TOK) && rech.para === "ana@ejemplo.com", rech.texto);
  const enl = C.correoEnlace([del, ana], TOK);
  cierto("correo del enlace pedido: a quien mandó el envío, con el enlace y el aviso de guardarlo", enl.para === "carlos@ejemplo.com" && enl.texto.includes("#t=" + TOK) && /Guárdalo: es solo tuyo/.test(enl.texto));
  igual("correo: sin enlace no hay correo del enlace, y sin correo válido tampoco del pago", [C.correoEnlace([del], ""), C.correoPago([Object.assign({}, del, { correo: "x" })], "verificado", null, TOK)], [null, null]);
  const conMenu = C.correosDeEnvio([{ id: "g", numero: 19, rol: "acompanante", nombre: "Rosa", apellidos: "Vega", correo: "rosa@ejemplo.com", torneos: [], monto_usd: 30,
    alimentacion: "si", comidas: ["desayuno", "cena"], comidas_desde: "2026-12-26", comidas_hasta: "2026-12-30",
    menu: [{ comida: "desayuno", nombre: "Gallo <b>pinto</b>", cocina: "Soda Tala", precio_usd: 6, dias: 5, usd: 30 }] }])[0];
  cierto("correo: cada plato elegido, con quién lo prepara, los días y lo que cuesta; lo pedido sin menú, para planificar y con el contacto de Angie",
    /Desayuno: Gallo <b>pinto<\/b>, de Soda Tala, del 26 de diciembre al 30 de diciembre \(\$6\.00 por día: \$30\.00\)/.test(conMenu.texto)
    && /Alimentación: Marcada para planificar: cena, del 26 de diciembre al 30 de diciembre\. La alimentación la ofrece Angie por aparte: se le pide y se le paga directamente a ella, al 8863-6822\./.test(conMenu.texto) && conMenu.html.includes("Gallo &lt;b&gt;pinto&lt;/b&gt;"), conMenu.texto);
  // Día por día (comidas_dias): el plato de cada día y, lo sin menú, los días de esa comida.
  const porDia = C.correosDeEnvio([{ id: "h", numero: 20, rol: "acompanante", nombre: "Rosa", apellidos: "Vega", correo: "rosa@ejemplo.com", torneos: [], monto_usd: 6,
    alimentacion: "si", comidas: ["desayuno", "cena"], comidas_desde: "2026-12-26", comidas_hasta: "2026-12-28",
    comidas_dias: [{ dia: "2026-12-26", comida: "desayuno", menu: "x" }, { dia: "2026-12-26", comida: "cena", menu: null }, { dia: "2026-12-28", comida: "cena", menu: null }],
    menu: [{ comida: "desayuno", dia: "2026-12-26", nombre: "Gallo pinto", cocina: "Soda Tala", precio_usd: 6, dias: 1, usd: 6 }] }])[0];
  cierto("correo día por día: el plato con su día, y lo sin menú con sus días", /Desayuno: Gallo pinto, de Soda Tala, el 26 de diciembre \(\$6\.00\)/.test(porDia.texto)
    && /Alimentación: Marcada para planificar: cena \(26 de diciembre, 28 de diciembre\)\. La alimentación la ofrece Angie/.test(porDia.texto) && !/confirma la disponibilidad/.test(porDia.texto), porDia.texto);
  const soloPq = C.correosDeEnvio([{ id: "k", numero: 21, rol: "parqueo", nombre: "Marta", apellidos: "Quesada", correo: "marta@ejemplo.com", torneos: [], monto_usd: 6.52,
    parqueo: true, placa: "XYZ111", parqueo_dias: ["2026-12-29", "2026-12-30"] }])[0];
  cierto("correo de quien compra solo el parqueo: «Solo parqueo», sus días y su placa, y sin gafete", /Se inscribe como: Solo parqueo/.test(soloPq.texto)
    && /placa XYZ111, los días 29 de diciembre, 30 de diciembre/.test(soloPq.texto) && !/gafete/.test(soloPq.html) && /se busca tu placa/.test(soloPq.html), soloPq.texto);
  cierto("correo: «aún no lo sé» lo dice, y que la comida se le pide y se le paga a Angie",
    /Alimentación: Aún no lo sabe\. La alimentación la ofrece Angie por aparte: si decides comer, pídesela y págasela directamente a ella, al 8863-6822\./.test(C.correosDeEnvio([{ id: "h", numero: 20, rol: "acompanante", nombre: "Rosa", apellidos: "Vega", correo: "rosa@ejemplo.com", torneos: [], monto_usd: 0, alimentacion: "tal_vez", comidas: [] }])[0].texto));
  cierto("correo: al árbitro le recuerda que el almuerzo lo da la organización", /Almuerzo: Lo da la organización todos los días del torneo, sin costo \(es el del menú de Angie\)/.test(C.correosDeEnvio([{ id: "f2", numero: 19, rol: "arbitro", sexo: "f", nombre: "Rosa", apellidos: "Vega", correo: "rosa@ejemplo.com", monto_usd: 0 }])[0].texto));
  cierto("correo: el árbitro se llama árbitro", /Se inscribe como: Árbitra/.test(C.correosDeEnvio([{ id: "f", numero: 18, rol: "arbitro", sexo: "f", nombre: "Rosa", apellidos: "Vega", correo: "rosa@ejemplo.com", torneos: [], monto_usd: 0 }])[0].texto));
}
// Las carpetas del Drive: el mismo código de la Edge Function metropolitano-drive.
{
  let fuente = fs.readFileSync(path.join(RAIZ, "supabase", "functions", "metropolitano-drive", "index.ts"), "utf8")
    .replace(/^import .*$/mg, "").replace(/Deno\.serve\([\s\S]*$/, "").replace(/Deno\.env\.get\([^)]*\)!/g, '""');
  const js = require("esbuild").transformSync(fuente, { loader: "ts", format: "cjs" }).code;
  const m = { exports: {} };
  new Function("module", "exports", js)(m, m.exports);
  const D = m.exports;
  igual("al Drive: un jugador suelto va en su torneo", D.carpetasDe({ numero: 12, apellidos: "Mora Solís", nombre: "Ana", rol: "jugador", clasico: "A" }), ["Torneo A", "MET-0012 - Mora Solís, Ana"]);
  igual("solo el blitz, a Torneo Blitz", D.carpetasDe({ numero: 7, apellidos: "Pérez", nombre: "Luis", rol: "jugador", clasico: null }), ["Torneo Blitz", "MET-0007 - Pérez, Luis"]);
  igual("una delegación, junta en su carpeta, cada uno con lo que es",
    [D.carpetasDe({ numero: 13, apellidos: "Rojas Vega", nombre: "Carlos", rol: "delegado", es_delegado: true, grupo: "g1", delegacion: "Club Ajedrez Heredia" }),
      D.carpetasDe({ numero: 14, apellidos: "Mora", nombre: "Andrea", rol: "jugador", clasico: "B", grupo: "g1", delegacion: "Club Ajedrez Heredia" })],
    [["Delegación - Club Ajedrez Heredia", "MET-0013 - Rojas Vega, Carlos (Delegado)"], ["Delegación - Club Ajedrez Heredia", "MET-0014 - Mora, Andrea (Torneo B)"]]);
  igual("un entrenador suelto, aparte", D.carpetasDe({ numero: 20, apellidos: "Solano", nombre: "Pedro", rol: "entrenador" }), ["Entrenadores, acompañantes y delegados", "MET-0020 - Solano, Pedro (Entrenador)"]);
  igual("un árbitro suelto, en la carpeta de los árbitros", D.carpetasDe({ numero: 21, apellidos: "Vega", nombre: "Rosa", rol: "arbitro" }), ["Árbitros", "MET-0021 - Vega, Rosa"]);
  igual("y en una delegación, dentro de ella", D.carpetasDe({ numero: 22, apellidos: "Vega", nombre: "Rosa", rol: "arbitro", grupo: "g", delegacion: "Club X" }), ["Delegación - Club X", "MET-0022 - Vega, Rosa (Árbitro)"]);
  cierto("la ficha del Drive trae lo esencial", /inscripción MET-0012[\s\S]*Torneos: Torneo A \+ Torneo Blitz[\s\S]*Código de descuento: MET-ABCD-EFGH \(100 %\)/.test(
    D.fichaDe({ numero: 12, nombre: "Ana", apellidos: "Mora", rol: "jugador", clasico: "A", torneos: ["A", "BLITZ"], codigo_descuento: "MET-ABCD-EFGH", descuento_pct: 100, monto_usd: 0, nacionalidad: "Costa Rica", pais_residencia: "Costa Rica", documento_tipo: "cedula", documento: "1" })));
  cierto("la ficha del Drive dice el porcentaje de cada cosa", /Código de descuento: MET-MIXX-AAAA \(inscripción 30 % · parqueo 100 %\)/.test(
    D.fichaDe({ numero: 13, nombre: "Luis", apellidos: "Mora", rol: "jugador", clasico: "B", torneos: ["B"], codigo_descuento: "MET-MIXX-AAAA", descuento_pct: 100, descuento_porcentajes: { inscripcion: 30, parqueo: 100 }, monto_usd: 31.5, nacionalidad: "Costa Rica", pais_residencia: "Costa Rica", documento_tipo: "cedula", documento: "1" })));
}
igual("GM: gratis", pr({ torneos: ["A", "BLITZ"], metodo: "dolares", titulo: "GM" }).usd, 0);
igual("código del 100 %: sin costo", pr({ torneos: ["A", "BLITZ"], metodo: "dolares", descuento: 100 }).usd, 0);
igual("código del 20 % sobre A + blitz: 87 − 17,40", pr({ torneos: ["A", "BLITZ"], metodo: "dolares", descuento: 20 }).usd, 69.6);
// El código atado a los torneos ya pagados: lo que se agrega aparte se paga (29/11/2026).
igual("código del 100 % del B, con B + blitz: paga el blitz", pr({ torneos: ["B", "BLITZ"], metodo: "dolares", descuento: 100, descuentoTorneos: ["B"] }).usd, 12);
igual("código del 100 % del B + blitz, con B + blitz: sin costo", pr({ torneos: ["B", "BLITZ"], metodo: "dolares", descuento: 100, descuentoTorneos: ["B", "BLITZ"] }).usd, 0);
igual("código del 100 % del B, con B y parqueo: paga el parqueo", pr({ torneos: ["B"], metodo: "dolares", descuento: 100, descuentoTorneos: ["B"], parqueo: 6.52, placa: "ABC123" }).usd, 6.52);
igual("código del 100 % del B, solo con el blitz: no descuenta nada", pr({ torneos: ["BLITZ"], metodo: "dolares", descuento: 100, descuentoTorneos: ["B"] }).descuentoUsd, 0);
igual("y el código dice qué cubre", R.textoCodigo(100, ["inscripcion"], ["B", "BLITZ"]), "inscripción sin costo solo en Metropolitano B + Metropolitano Blitz");
// Un porcentaje distinto en cada cosa del mismo código (17/12/2026).
const MIX = { inscripcion: 30, parqueo: 100 };
igual("código con 30 % en la inscripción y 100 % en el parqueo: B (45 − 13,50) y el parqueo gratis", pr({ torneos: ["B"], metodo: "dolares", descuentoPorcentajes: MIX, parqueo: 6.52, placa: "ABC123" }).usd, 31.5);
igual("y en colones el parqueo queda en ₡0 exacto", pr({ torneos: ["B"], metodo: "dolares", descuentoPorcentajes: MIX, parqueo: 6.52, parqueoCrc: 3000, parqueoDias: 2, placa: "ABC123" }).crc, 14490);
igual("el código mezclado no toca la alimentación que no cubre", pr({ torneos: ["B"], metodo: "dolares", descuentoPorcentajes: MIX, comidas: [{ texto: "Almuerzo", usd: 10 }] }).usd, 41.5);
igual("y dice cuánto en cada cosa", R.textoCodigo(100, ["inscripcion", "parqueo"], null, MIX), "sin costo en el parqueo y 30 % de descuento en la inscripción");
igual("con el mismo porcentaje en todo, como antes", R.textoCodigo(50, ["alimentacion", "parqueo"], null, { alimentacion: 50, parqueo: 50 }), "50 % de descuento en la alimentación y el parqueo");
igual("un código viejo (sin porcentajes) vale lo mismo en cada cosa", R.porcentajesCodigo(20, ["inscripcion", "parqueo"]), { inscripcion: 20, alimentacion: 0, parqueo: 20 });
// Y en inglés y en francés: el texto mezclado se traduce entero.
{
  const traducir = (archivo, nombre, x) => {
    const ctx = { window: {} }; new Function("window", fs.readFileSync(path.join(RAIZ, "js", archivo), "utf8"))(ctx.window);
    for (const [re, rep] of ctx.window[nombre].patrones) { const m = re.exec(x); if (m && m.index === 0 && m[0].length === x.length) return typeof rep === "function" ? rep(m, (y) => y) : x.replace(re, rep); }
    return null;
  };
  const mezclado = "✓ Código MET-AAAA-BBBB: " + R.textoCodigo(100, ["inscripcion", "parqueo"], null, MIX) + ".";
  igual("en inglés, el código mezclado", traducir("inscripcion-metropolitano-en.js", "InscripcionMetroEN", mezclado), "✓ Code MET-AAAA-BBBB: free for the parking and 30 % discount on the entry.");
  igual("y en francés", traducir("inscripcion-metropolitano-fr.js", "InscripcionMetroFR", mezclado), "✓ Code MET-AAAA-BBBB : gratuit pour le parking et 30 % de réduction sur l’inscription.");
}
igual("el parqueo se suma después del código y antes del IVA: (87 − 100 %) + 10, con IVA", pr({ torneos: ["A", "BLITZ"], metodo: "dolares", descuento: 100, parqueo: 10, placa: "BCD123", factura: true }).usd, 11.3);
cierto("y sale en su línea con los días y la placa", pr({ rol: "acompanante", metodo: "dolares", parqueo: 10, parqueoDias: 3, placa: "BCD123" }).lineas.some((l) => l.torneo === "PARQUEO" && l.usd === 10 && /^Parqueo, 3 días \(placa BCD123\)$/.test(l.texto)));
igual("exonerado del IVA: al 100 % no se cobra, y a medias baja en su porcentaje (en céntimos, como la base: 75 × 0,13 × 50 % = 4,875 → 4,88)",
  [pr({ torneos: ["A"], metodo: "dolares", factura: true }).iva, pr({ torneos: ["A"], metodo: "dolares", factura: true, exoneracion: 100 }).iva, pr({ torneos: ["A"], metodo: "dolares", factura: true, exoneracion: 50 }).iva],
  [9.75, 0, 4.88]);
igual("código del 10 % y factura: el IVA va sobre lo que queda", pr({ torneos: ["B"], metodo: "dolares", descuento: 10, factura: true }).usd, 45.77);
igual("con factura, el 13 % de IVA lo paga quien se inscribe", [pr({ torneos: ["A", "BLITZ"], metodo: "dolares", factura: true }).iva, pr({ torneos: ["A", "BLITZ"], metodo: "dolares", factura: true }).usd], [11.31, 98.31]);
igual("sin costo, la factura no suma IVA", pr({ torneos: ["A"], metodo: "dolares", titulo: "GM", factura: true }).usd, 0);
cierto("la cédula física son 9 dígitos y la jurídica 10", R.FACTURA_TIPOS.fisica.patron.test("105430678") && !R.FACTURA_TIPOS.fisica.patron.test("1-0543-0678") && R.FACTURA_TIPOS.juridica.patron.test("3002291916"));
igual("FM paga", pr({ torneos: ["A"], metodo: "dolares", titulo: "FM" }).usd, 75);
igual("plazos el 21/12 sin la hora: clásicos cerrados, blitz abierto", R.abierto("2026-12-21"), { clasicos: false, blitz: true, recargo: true, fueraDePlazo: false, soloClasicos: null });
// La reapertura (pedido del dueño, 21/12/2026): el 21 hasta las 4:00 p. m., con recargo y fuera de plazo.
igual("el 21 a las 3:59 p. m.: los clásicos se reciben, con recargo y fuera de plazo", R.abierto("2026-12-21", Date.parse("2026-12-21T15:59:00-06:00")), { clasicos: true, blitz: true, recargo: true, fueraDePlazo: true, soloClasicos: null });
igual("el 21 a las 4:00 p. m.: cerrados", R.abierto("2026-12-21", Date.parse("2026-12-21T16:00:00-06:00")).clasicos, false);
igual("el 20 no es fuera de plazo", R.abierto("2026-12-20", Date.parse("2026-12-20T12:00:00-06:00")).fueraDePlazo, false);
igual("el 22: cerrados y sin recargo", [R.abierto("2026-12-22", Date.parse("2026-12-22T09:00:00-06:00")).clasicos, R.abierto("2026-12-22").recargo], [false, false]);
igual("el 21, el A lleva el 30 %", pr({ torneos: ["A"], metodo: "dolares", hoy: "2026-12-21" }).usd, 97.5);
// La segunda reapertura (pedido del dueño, 23/12/2026): el 23 completo, el A, y hasta las 10:00 p. m. también el B.
igual("el 23 a las 9:59 p. m.: el A y el B, con recargo y fuera de plazo", R.abierto("2026-12-23", Date.parse("2026-12-23T21:59:00-06:00")), { clasicos: true, blitz: true, recargo: true, fueraDePlazo: true, soloClasicos: ["A", "B"] });
igual("el 23 a las 10:00 p. m.: el B ya cerró", R.abierto("2026-12-23", Date.parse("2026-12-23T22:00:00-06:00")).soloClasicos, ["A"]);
igual("el 23, el B lleva el 30 %", pr({ torneos: ["B"], metodo: "dolares", hoy: "2026-12-23" }).usd, 58.5);
igual("el 23 a las 11:59 p. m.: se recibe solo el A, con recargo y fuera de plazo", R.abierto("2026-12-23", Date.parse("2026-12-23T23:59:00-06:00")), { clasicos: true, blitz: true, recargo: true, fueraDePlazo: true, soloClasicos: ["A"] });
igual("el 23 sin la hora (las demás páginas): los clásicos cerrados", R.abierto("2026-12-23").clasicos, false);
// La tercera (pedido del dueño, 24/12/2026): el 24, solo el A, hasta las 11:00 p. m.
igual("el 24 a las 10:59 p. m.: solo el A, con recargo y fuera de plazo", R.abierto("2026-12-24", Date.parse("2026-12-24T22:59:00-06:00")), { clasicos: true, blitz: true, recargo: true, fueraDePlazo: true, soloClasicos: ["A"] });
igual("el 24 a las 11:00 p. m.: cerrados", R.abierto("2026-12-24", Date.parse("2026-12-24T23:00:00-06:00")).clasicos, false);
igual("el 24 sin la hora (las demás páginas): los clásicos cerrados", R.abierto("2026-12-24").clasicos, false);
igual("el 24, el A lleva el 30 %", pr({ torneos: ["A"], metodo: "dolares", hoy: "2026-12-24" }).usd, 97.5);
igual("el 25: cerrados y sin recargo", [R.abierto("2026-12-25", Date.parse("2026-12-25T00:00:00-06:00")).clasicos, R.abierto("2026-12-25").recargo], [false, false]);
igual("el 23, el A lleva el 30 %", pr({ torneos: ["A"], metodo: "dolares", hoy: "2026-12-23" }).usd, 97.5);
igual("plazos el 27/12: todo cerrado", R.abierto("2026-12-27").blitz, false);
// El recargo que pagó una inscripción hecha (pedido del dueño, 19/12/2026): lo que pagó de más por el 30 % de los clásicos.
{
  const torneosDe = (o) => pr(Object.assign({ hoy: "2026-12-18" }, o)).lineas.filter((l) => R.TORNEOS[l.torneo]).reduce((s, l) => s + l.usd, 0);
  const rec = (o, extra) => R.recargoTardia(Object.assign({ rol: "jugador", dia: "2026-12-18", torneos: o.torneos, nacimiento: o.nacimiento, titulo: o.titulo, metodo: o.metodo, torneosUsd: torneosDe(o) }, extra));
  igual("recargo: el 30 % del A (el blitz no lleva)", rec({ torneos: ["A", "BLITZ"], metodo: "dolares" }), 22.5);
  igual("recargo: quien se inscribió el 16 no pagó recargo", rec({ torneos: ["A"], metodo: "dolares" }, { dia: "2026-12-16" }), 0);
  igual("recargo: el del ID FIDE sin recargo pagó el precio normal y da 0", rec({ torneos: ["A"], metodo: "dolares", sinRecargo: true }), 0);
  igual("recargo: el senior, con su −10 %", rec({ torneos: ["B"], metodo: "dolares", nacimiento: "1950-03-01" }), 12.15);
  igual("recargo: con un código del 50 % en la inscripción, la mitad", rec({ torneos: ["A", "BLITZ"], metodo: "dolares" }, { pctInscripcion: 50, torneosUsd: torneosDe({ torneos: ["A", "BLITZ"], metodo: "dolares" }) / 2 }), 11.25);
  igual("recargo: con factura lleva su IVA", rec({ torneos: ["A"], metodo: "dolares" }, { ivaTasa: 0.13 }), 25.42);
  igual("recargo: por PayPal, sobre el precio de PayPal", rec({ torneos: ["A"], metodo: "paypal" }), 23.96);
  igual("recargo: el GM no paga nada, tampoco recargo", rec({ torneos: ["A"], metodo: "dolares", titulo: "GM" }), 0);
  igual("recargo: un árbitro no paga recargo", R.recargoTardia({ rol: "arbitro", dia: "2026-12-18", torneos: [], torneosUsd: 0 }), 0);
}

/* ===================== 2. La página y la base, iguales ===================== */
console.log("2. Las cifras de la página y las de la base");
const MIG = path.join(RAIZ, "supabase", "migraciones");
const definida = (re) => fs.readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort().reverse()
  .find((f) => re.test(fs.readFileSync(path.join(MIG, f), "utf8")));
const ultimaPersona = definida(/create or replace function interno\.metropolitano_persona/);
const ultimaInscribir = definida(/create or replace function public\.metropolitano_inscribir/);
cierto("hay una migración que define interno.metropolitano_persona() y otra (o la misma) metropolitano_inscribir()", !!ultimaPersona && !!ultimaInscribir);
// Los ID FIDE sin recargo (17/12/2026): la base cobra con la tabla que edita administración,
// en la inscripción y al agregar un clásico (las dos fechas del cambio de torneos).
{
  const ultimaSin = definida(/create table public\.metropolitano_sin_recargo/);
  cierto("hay una migración con la tabla de los ID FIDE sin recargo", !!ultimaSin);
  if (ultimaSin) {
    const sql = fs.readFileSync(path.join(MIG, ultimaSin), "utf8");
    cierto("la inscripción no cobra el recargo a quien está en la tabla",
      /v_recargo := hoy > date [^;]*and not exists \(select 1 from public\.metropolitano_sin_recargo s where s\.fide_id = v_fide\);/.test(sql), ultimaSin);
    cierto("el cambio de torneos tampoco (lo que se agrega y lo que se quita)",
      (sql.match(/and not exists \(select 1 from public\.metropolitano_sin_recargo s where s\.fide_id = v\.fide_id\)/g) || []).length === 2, ultimaSin);
    cierto("la tabla solo la escriben las funciones (sin permisos de escritura) y la anota la bitácora",
      /revoke insert, update, delete, truncate[^;]*on table public\.metropolitano_sin_recargo from authenticated/.test(sql)
      && /revoke all on table public\.metropolitano_sin_recargo from anon/.test(sql) && /on public\.metropolitano_sin_recargo\s+for each row execute function interno\.auditar/.test(sql), ultimaSin);
    cierto("poner y quitar: solo administración, sin execute para anon",
      /revoke execute on function public\.metropolitano_sin_recargo_poner\(text, text, text\) from public, anon/.test(sql)
      && /revoke execute on function public\.metropolitano_sin_recargo_quitar\(text\) from public, anon/.test(sql)
      && (sql.match(/if not coalesce\(\(select public\.soy_admin\(\)\), false\) then/g) || []).length === 2, ultimaSin);
  }
}
if (ultimaPersona && ultimaInscribir) {
  const sqlP = fs.readFileSync(path.join(MIG, ultimaPersona), "utf8");
  const cuerpo = sqlP.slice(sqlP.indexOf("create or replace function interno.metropolitano_persona"), sqlP.indexOf("create or replace function public.metropolitano_inscribir") > 0 ? sqlP.indexOf("create or replace function public.metropolitano_inscribir") : undefined);
  const sqlI = fs.readFileSync(path.join(MIG, ultimaInscribir), "utf8");
  const inscribir = sqlI.slice(sqlI.indexOf("create or replace function public.metropolitano_inscribir"));
  const tiene = (n, re, texto) => cierto(n, re.test(texto || cuerpo), ultimaPersona);
  for (const [k, T] of Object.entries(R.TORNEOS)) {
    tiene(`${T.nombre}: ${T.paypal} por PayPal y ${T.usd} por lo demás`,
      new RegExp(`when '${k}' then case when v_metodo = 'paypal' then ${T.paypal.toFixed(2).replace(/\.?0+$/, "")} else ${T.usd} end`));
  }
  tiene("el recargo va del día después del cierre regular al cierre de los clásicos",
    new RegExp(`hoy > date '${R.CIERRE_REGULAR}' and hoy <= date '${R.CIERRE_CLASICOS}'`));
  tiene(`el recargo es del ${R.RECARGO * 100} %`, new RegExp(`v_monto \\* ${(1 + R.RECARGO).toFixed(2)}`));
  tiene(`el descuento senior es del ${R.DESCUENTO_SENIOR * 100} %`, new RegExp(`v_monto \\* ${(1 - R.DESCUENTO_SENIOR).toFixed(2)}`));
  tiene(`senior desde los ${R.EDAD_SENIOR}, contados por año (${R.ANIO_TORNEO})`, new RegExp(`v_senior := (coalesce\\()?${R.ANIO_TORNEO} - extract\\(year from v_nac\\) >= ${R.EDAD_SENIOR}`));
  tiene(`el A pide ${R.ELO_A}`, new RegExp(`v_clasico = 'A' and \\(v_elo is null or v_elo < ${R.ELO_A}\\)`));
  tiene(`el U14 es desde ${R.NACIDOS_U14_DESDE}`, new RegExp(`v_clasico = 'U14' and extract\\(year from v_nac\\) < ${R.NACIDOS_U14_DESDE}`));
  tiene("los clásicos cierran el mismo día", new RegExp(`v_clasico is not null and hoy > date '${R.CIERRE_CLASICOS}'`));
  tiene("y se reabren hasta la misma hora", new RegExp(`now\\(\\) >= timestamptz '${R.REAPERTURA} ${R.REAPERTURA_HASTA.slice(11, 19)}${R.REAPERTURA_HASTA.slice(19, 22)}'`));
  tiene("el día de la reapertura lleva recargo", new RegExp(`or hoy = date '${R.REAPERTURA}'`));
  tiene("el A se reabre el 23 y el 24, hasta la misma hora", new RegExp(`not \\(v_clasico = 'A' and now\\(\\) < timestamptz '${R.REAPERTURA_A2_HASTA.slice(0, 10)} ${R.REAPERTURA_A2_HASTA.slice(11, 19)}${R.REAPERTURA_A2_HASTA.slice(19, 22)}'\\)`));
  tiene("y el B, hasta la misma hora", new RegExp(`not \\(v_clasico = 'B' and now\\(\\) < timestamptz '${R.REAPERTURA_B_HASTA.slice(0, 10)} ${R.REAPERTURA_B_HASTA.slice(11, 19)}${R.REAPERTURA_B_HASTA.slice(19, 22)}'\\)`));
  tiene("el 23 y el 24 llevan recargo, menos lo que inscribe administración", new RegExp(`or \\(hoy in \\(date '${R.REAPERTURA_A}', date '${R.REAPERTURA_A2}'\\) and not coalesce\\(\\(select public\\.soy_admin\\(\\)\\), false\\)\\)`));
  tiene("administración inscribe clásicos con el plazo cerrado", /and not coalesce\(\(select public\.soy_admin\(\)\), false\) then/);
  tiene("el blitz cierra el mismo día", new RegExp(`hoy > date '${R.CIERRE_BLITZ}'`), inscribir);
  tiene("gratis los mismos títulos", new RegExp(`v_titulo in \\(${R.TITULOS_GRATIS.map((t) => `'${t}'`).join(", ")}\\)`));
  // Cambiar los torneos de un inscrito (desde el 6/12/2026) cobra con las mismas líneas: una tercera copia, también comparada.
  {
    const ultimaCambio = definida(/create or replace function interno\.metropolitano_torneos_cambio/);
    cierto("hay una migración que define interno.metropolitano_torneos_cambio()", !!ultimaCambio);
    if (ultimaCambio) {
      const sqlC = fs.readFileSync(path.join(MIG, ultimaCambio), "utf8");
      const cambio = sqlC.slice(sqlC.indexOf("create or replace function interno.metropolitano_torneos_cambio"), sqlC.indexOf("create or replace function public.metropolitano_cambiar_torneos("));
      const igualQue = (n, re) => cierto("cambiar los torneos: " + n, re.test(cambio), ultimaCambio);
      for (const [k, T] of Object.entries(R.TORNEOS)) {
        igualQue(`${T.nombre}: ${T.paypal} por PayPal y ${T.usd} por lo demás`,
          new RegExp(`when '${k}' then case when v_metodo = 'paypal' then ${T.paypal.toFixed(2).replace(/\.?0+$/, "")} else ${T.usd} end`));
      }
      igualQue("el mismo recargo, en las mismas fechas", new RegExp(`v_recargo := hoy > date '${R.CIERRE_REGULAR}' and hoy <= date '${R.CIERRE_CLASICOS}'`));
      igualQue(`el recargo es del ${R.RECARGO * 100} %`, new RegExp(`v_monto \\* ${(1 + R.RECARGO).toFixed(2)}`));
      igualQue(`el descuento senior es del ${R.DESCUENTO_SENIOR * 100} %`, new RegExp(`v_monto \\* ${(1 - R.DESCUENTO_SENIOR).toFixed(2)}`));
      igualQue("senior contado por año", new RegExp(`v_senior := (coalesce\\()?${R.ANIO_TORNEO} - extract\\(year from v_nac\\) >= ${R.EDAD_SENIOR}`));
      igualQue(`el A pide ${R.ELO_A}`, new RegExp(`v_clasico = 'A' and \\(v_elo is null or v_elo < ${R.ELO_A}\\)`));
      igualQue(`el U14 es desde ${R.NACIDOS_U14_DESDE}`, new RegExp(`v_clasico = 'U14' and extract\\(year from v_nac\\) < ${R.NACIDOS_U14_DESDE}`));
      igualQue("con el enlace, los clásicos cierran el mismo día", new RegExp(`v_clasico = any \\(v_mas\\) and hoy > date '${R.CIERRE_CLASICOS}'`));
      igualQue("con el enlace, el blitz cierra el mismo día", new RegExp(`'BLITZ' = any \\(v_mas\\) and hoy > date '${R.CIERRE_BLITZ}'`));
      igualQue("gratis los mismos títulos", new RegExp(`v_titulo in \\(${R.TITULOS_GRATIS.map((t) => `'${t}'`).join(", ")}\\)`));
      igualQue("con el enlace solo se agrega", /if p_enlace then\s+if cardinality\(v_menos\) > 0 then\s+raise exception/);
    }
  }
  tiene(`el tipo de cambio es ₡${R.TIPO_CAMBIO}`, new RegExp(`round\\(v_total \\* ${R.TIPO_CAMBIO}\\)`), inscribir);
  // Los roles: los de la migración más nueva que los cambia (desde «Solo el parqueo», con un reemplazo de texto).
  {
    const conRoles = definida(/v_rol not in \(/);
    const lista = [...fs.readFileSync(path.join(MIG, conRoles), "utf8").matchAll(/v_rol not in \(([^)]*)\)/g)].pop()[1];
    igual("los mismos roles", lista, Object.keys(R.ROLES).map((t) => `'${t}'`).join(", "));
  }
  tiene("solo el jugador juega (y paga)", /if v_rol = 'jugador' then[\s\S]*?else\s+v_torneos := '\{\}';/);
  tiene(`un grupo lleva hasta ${R.MAX_GRUPO}`, new RegExp(`n > ${R.MAX_GRUPO}`), inscribir);
  tiene(`el IVA de la factura es del ${R.IVA * 100} %, persona por persona`, new RegExp(`round\\(v_base \\* ${R.IVA}, 2\\)`), inscribir);
  const ultimaFactura = definida(/create or replace function interno\.metropolitano_factura/);
  const sqlF = ultimaFactura ? fs.readFileSync(path.join(MIG, ultimaFactura), "utf8") : "";
  cierto("la base conoce los mismos tipos de identificación de la factura", Object.keys(R.FACTURA_TIPOS).every((t) => sqlF.includes(`v_tipo = '${t}'`)), ultimaFactura);
  cierto("llama al freno antes del insert",
    /frenar_envio_publico\('formulario', 'metropolitano-2026'/.test(inscribir) && inscribir.indexOf("frenar_envio_publico") < inscribir.indexOf("insert into public.metropolitano_inscripciones"));
}

/* ============================ 3. En el navegador ============================ */
// Un PNG de un solo color, armado a mano (sin librerías).
function pngLiso(w, h, [r, g, b]) {
  const zlib = require("zlib");
  const crc = (buf) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const v of buf) x = t[(x ^ v) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const trozo = (tipo, datos) => { const l = Buffer.alloc(4); l.writeUInt32BE(datos.length); const td = Buffer.concat([Buffer.from(tipo), datos]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const fila = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), trozo("IHDR", ihdr), trozo("IDAT", zlib.deflateSync(Buffer.concat(Array(h).fill(fila)))), trozo("IEND", Buffer.alloc(0))]);
}

const FILAS_FIDE = [
  { fideId: "6400000", nombre: "Mora Solis, Ana", titulo: "WCM", fed: "CRC", sexo: "w", nacimiento: 2013, estandar: 1950, rapido: 1900, blitz: 1880 },
  { fideId: "6400099", nombre: "Mora Solis, Andrea", titulo: "", fed: "CRC", sexo: "w", nacimiento: 1990, estandar: null, rapido: null, blitz: null },
  { fideId: "6400555", nombre: "Brenes Arias, Luis", titulo: "IM", fed: "CRC", sexo: "m", nacimiento: 1985, estandar: 2400, rapido: 2390, blitz: 2380 },
  { fideId: "6400777", nombre: "Vargas Mena, Sofia", titulo: "", fed: "CRC", sexo: "w", nacimiento: 1995, estandar: null, rapido: null, blitz: null },
  // Sin coma: así viene de FIDE algún jugador (la ficha real de 6707173).
  { fideId: "6707173", nombre: "Ibarra Carlos Roberto", titulo: "FM", fed: "ESA", sexo: "m", nacimiento: 2009, estandar: 2255, rapido: 2066, blitz: 2109 },
  { fideId: "3500123", nombre: "Gonzalez Perez, Mario", titulo: "GM", fed: "GUA", sexo: "m", nacimiento: 1990, estandar: 2510, rapido: 2480, blitz: 2470 },
];

(async () => {
  console.log("3. En el navegador");
  const nav = await chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: "block" });
    // Una «foto» de prueba: un PNG liso de un color que no está en el gafete.
    const FOTO = path.join(require("os").tmpdir(), "metropolitano-foto-prueba.png");
    fs.writeFileSync(FOTO, pngLiso(60, 80, [200, 120, 40]));
    let fideMudo = false;   // FIDE no contesta (la prueba de la lista nacional)
    let listaLocal = false; // la base tiene la lista de FIDE del mes (public.fide_buscar)
    // El tipo de cambio de venta del BCCR que contesta metropolitano_tipo_cambio: ₡460 (el de las
    // bases, así las cuentas de siempre siguen iguales), salvo la prueba del tipo de cambio.
    let tipoCambio = { venta: 460, fecha: "2026-12-05" };
    // Una página con el doble de Supabase: lo que busca, sube y manda queda anotado.
    // El parqueo, como lo contesta metropolitano_parqueo_ver (fijo: nunca la base real).
    async function abrir(parqueo, consulta, contexto, hospedaje, menu, mia) {
      const p = await (contexto || ctx).newPage();
      // El formulario se prueba el 10/12/2026, con la inscripción regular abierta: desde el
      // 17/12 sumaba el recargo de la tardía y las cuentas de siempre fallaban solas (el CI del
      // 17/12/2026). El recargo y los cierres los prueban las reglas, con su `hoy`. Solo en esta
      // página (no en todo el contexto: otras pruebas usan el día real, HOY_CR).
      await p.addInitScript(() => {
        const Real = Date, corrimiento = new Real("2026-12-10T10:00:00-06:00").getTime() - Real.now();
        class Fija extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + corrimiento); } }
        Fija.now = () => Real.now() + corrimiento;
        window.Date = Fija;
      });
      // El grupo que lee el modo «agregar» (metropolitano_mi_inscripcion con el #agregar=).
      if (mia) await p.route("**/rest/v1/rpc/metropolitano_mi_inscripcion", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(mia) }));
      // Los menús de la alimentación (metropolitano_menu_ver): sin platos, salvo que la prueba diga otra cosa.
      await p.route("**/rest/v1/rpc/metropolitano_menu_ver", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(menu || []) }));
      await p.route("**/rest/v1/rpc/metropolitano_parqueo_ver", (r) => r.fulfill({ contentType: "application/json",
        body: JSON.stringify(parqueo || { disponible: false, precio_usd: null, quedan: 0 }) }));
      // Las camas del hospedaje (metropolitano_hospedaje_ver): sin tope, salvo que la prueba diga otra cosa.
      await p.route("**/rest/v1/rpc/metropolitano_hospedaje_ver", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(hospedaje || { limite: false }) }));
      const tcAhora = tipoCambio;
      await p.route("**/rest/v1/rpc/metropolitano_tipo_cambio", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(tcAhora) }));
      const anotado = { errores: [], buscado: [], subidos: [], enviado: null };
      p.on("pageerror", (e) => anotado.errores.push(e.message));
      // La lista de FIDE de la base: sin cargar (periodo null, se busca en FIDE), salvo con `listaLocal`.
      // Como public.fide_buscar: cada palabra de 3 letras o más tiene que estar en el nombre («Ana» no es «Andrea»).
      await p.route("**/rest/v1/rpc/fide_buscar", (r) => { const q = JSON.parse(r.request().postData()).p_q; (anotado.local = anotado.local || []).push(q);
        const filas = !listaLocal ? [] : /^\d+$/.test(q) ? FILAS_FIDE.filter((f) => f.fideId === q) : FILAS_FIDE.filter((f) => q.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3).every((w) => f.nombre.toLowerCase().includes(w)));
        r.fulfill({ contentType: "application/json", body: JSON.stringify({ periodo: listaLocal ? "2026-12" : null, filas, hayMas: false }) }); });
      await p.route("**/functions/v1/pareo-listas-elo**", (r) => { anotado.buscado.push(JSON.parse(r.request().postData())); anotado.urls = (anotado.urls || []).concat(r.request().url());
        // Con `fideMudo`, FIDE no contesta (502) y la lista nacional sí.
        if (fideMudo && JSON.parse(r.request().postData()).lista === "fide") return r.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ ok: false, error: "FIDE no contestó. Intenta de nuevo en un rato." }) });
        const q = JSON.parse(r.request().postData()).q, filas = /,/.test(q) ? FILAS_FIDE.filter((f) => f.nombre.startsWith(q.split(",")[0].trim() + ", " + q.split(",")[1].trim())) : FILAS_FIDE;
        r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, filas, total: filas.length, hayMas: false }) }); });
      // La licencia de la FCA (fca_licencia_estado, la lista que guarda la base): Sofía y Luis (IM) sin la licencia activa; los demás, con ella.
      anotado.licencias = [];
      await p.route("**/rest/v1/rpc/fca_licencia_estado", (r) => { const b = JSON.parse(r.request().postData()); anotado.licencias.push(b);
        r.fulfill({ contentType: "application/json", body: JSON.stringify({ fecha: "2026-12-01", estado: { "6400555": "sin", "6400777": "sin" }[b.p_fide] || "con" }) }); });
      // ¿Va sin recargo? (metropolitano_sin_recargo_es): nadie de las pruebas, pero se anota a quién se preguntó.
      anotado.sinRecargo = [];
      await p.route("**/rest/v1/rpc/metropolitano_sin_recargo_es", (r) => { anotado.sinRecargo.push(JSON.parse(r.request().postData())); r.fulfill({ contentType: "application/json", body: "false" }); });
      await p.route("**/storage/v1/object/**", (r) => { anotado.subidos.push(decodeURIComponent(new URL(r.request().url()).pathname)); r.fulfill({ contentType: "application/json", body: '{"Key":"x"}' }); });
      // Dónde se queda la gente (metropolitano_embudo_anotar): se anota aquí, nunca en la base real.
      // ¿Ya está inscrito? (metropolitano_blitz_ver): aquí nadie; lo prueba verificar-metropolitano-blitz.js.
      await p.route("**/rest/v1/rpc/metropolitano_blitz_ver", (r) => r.fulfill({ contentType: "application/json", body: '{"ok":true,"encontrado":false}' }));
      anotado.embudo = [];
      await p.route("**/rest/v1/rpc/metropolitano_embudo_anotar", (r) => { anotado.embudo.push(JSON.parse(r.request().postData())); r.fulfill({ status: 204, body: "" }); });
      await p.route("**/rest/v1/rpc/metropolitano_inscribir", (r) => {
        anotado.enviado = JSON.parse(r.request().postData()).p;
        const personas = anotado.enviado.personas.map((x, i) => ({ codigo: "MET-00" + (12 + i), numero: 12 + i, nombre: x.nombre }));
        r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, personas, codigo: personas[0].codigo, numero: 12, monto_usd: 87, monto_crc: 40020, enlace: "cd".repeat(32) }) });
      });
      await p.goto(BASE + "/inscripcion-metropolitano.html" + (consulta || "?todo=1"));
      return { p, anotado };
    }
    const tarjeta = (p, n) => p.locator("#personas > section").nth(n);
    async function llenar(t, d) {
      for (const [k, x] of Object.entries(d)) {
        const el = t.locator(`[data-c="${k}"]`);
        if (k === "sexo" || k === "documento_tipo") await el.selectOption(x); else await el.fill(x);
        await el.dispatchEvent("change");
      }
      // «¿Va a necesitar alimentación?» se responde siempre: si nadie la
      // respondió todavía, «No» (como quien no la necesita).
      await t.evaluate((sec) => {
        if (sec.querySelector("[data-alim]:checked")) return;
        const r = sec.querySelector('[data-alim][value="no"]');
        if (r) { r.checked = true; r.dispatchEvent(new Event("change", { bubbles: true })); }
      });
    }

    /* ----- Un nombre de FIDE sin coma no deja el nombre vacío ----- */
    {
      const { p: pS } = await abrir();
      const tS = tarjeta(pS, 0);
      await tS.locator('input[name="p1-origen"][value="fuera"]').check();
      await tS.locator("[data-buscar]").fill("6707173");
      await tS.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 });
      igual("si FIDE trae el nombre sin coma («Ibarra Carlos Roberto»), se parte: el apellido primero y el nombre después",
        [await tS.locator('[data-c="nombre"]').inputValue(), await tS.locator('[data-c="apellidos"]').inputValue()], ["Carlos Roberto", "Ibarra"]);
      cierto("y no queda el aviso de que falta el nombre", !/Falta el nombre/.test(await tS.textContent()));
      await pS.close();
    }

    /* ----- Una persona: una jugadora con ID FIDE ----- */
    const { p, anotado } = await abrir();
    const t1 = tarjeta(p, 0);
    igual("arranca con una tarjeta de jugador", [await p.locator("#personas > section").count(), await t1.locator("[data-rol]").inputValue()], [1, "jugador"]);
    // De otro país: primero el ID FIDE, y el nombre sale de FIDE y no se cambia.
    // De Costa Rica, el buscador también se ve: quien sabe el ID FIDE lo escribe primero y el nombre se llena solo (7/12/2026).
    cierto("de Costa Rica, el buscador de FIDE se ve y pide el ID FIDE si lo sabe", await t1.locator("[data-caja-buscar]").isVisible()
      && /ID FIDE, si lo sabe/.test(await t1.locator("[data-buscar-etiqueta]").textContent()) && !(await t1.locator("[data-ast-buscar]").isVisible()));
    await t1.locator('input[name="p1-origen"][value="fuera"]').check();
    cierto("de otro país se pide primero el ID FIDE", await t1.locator("[data-caja-buscar]").isVisible() && /ID FIDE \(el número\)/.test(await t1.locator("[data-buscar-etiqueta]").textContent()));
    cierto("y ve el viaje (llegada, salida y vuelo), no la provincia", await t1.locator('[data-c="llegada"]').isVisible() && await t1.locator('[data-c="vuelo"]').isVisible() && !(await t1.locator('[data-c="provincia"]').isVisible()));
    await t1.locator("[data-buscar]").fill("64ab00000");
    igual("y solo acepta el número", await t1.locator("[data-buscar]").inputValue(), "6400000");
    await t1.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 });
    igual("se busca en la lista de FIDE con el número", anotado.buscado[0], { lista: "fide", q: "6400000" });
    cierto("y primero en la región donde FIDE contestó la última medición (ap-southeast-1)", /[?&]forceFunctionRegion=ap-southeast-1(&|$)/.test(anotado.urls[0] || ""), anotado.urls);
    igual("el nombre y los apellidos se llenan con los de FIDE", [await t1.locator('[data-c="nombre"]').inputValue(), await t1.locator('[data-c="apellidos"]').inputValue()], ["Ana", "Mora Solis"]);
    await t1.locator('[data-c="nombre"]').pressSequentially("X");
    cierto("y no se pueden cambiar", (await t1.locator('[data-c="nombre"]').inputValue()) === "Ana" && await t1.locator('[data-c="apellidos"]').evaluate((x) => x.readOnly)
      && await t1.locator("[data-nombre-bloqueado]").isVisible());
    cierto("la tarjeta dice a quién eligió", /Elegido: WCM Mora Solis, Ana/.test(await t1.locator("[data-elegido]").textContent()));
    // La licencia de la FCA: a quien juega por Costa Rica se le revisa por su ID FIDE, y se dice.
    await t1.locator('[data-licencia="al_dia"]').waitFor({ timeout: 8000 });
    cierto("a la jugadora de CRC se le pregunta a la base la licencia de la FCA por su ID FIDE (solo el número), dice que está activa y no se le cobra",
      JSON.stringify(anotado.licencias[0]) === JSON.stringify({ p_fide: "6400000" }) && /Licencia FCA activa/.test(await t1.locator("[data-licencia]").textContent())
      && await t1.locator("[data-licencia]").isVisible() && (await t1.locator("[data-licencia]").getAttribute("data-cobra")) === "no", JSON.stringify(anotado.licencias));
    cierto("y se le pregunta a la base si va sin el recargo de la tardía, por su ID FIDE",
      anotado.sinRecargo.some((b) => JSON.stringify(b) === JSON.stringify({ p_fide: "6400000" })), JSON.stringify(anotado.sinRecargo));
    await llenar(t1, { nacimiento: "2010-05-02" });
    cierto("avisa si la fecha no cuadra con el año de FIDE", /2013/.test(await t1.locator("[data-aviso-nac]").textContent()));
    await llenar(t1, { nacimiento: "2013-05-02" });
    const habilitados = await t1.locator('input[name="p1-clasico"]').evaluateAll((xs) => xs.filter((x) => !x.disabled).map((x) => x.value));
    igual("con 1950 y nacida en 2013: A, U14 o ninguno", habilitados, ["A", "U14", ""]);
    cierto("el B dice por qué no", /menos de 1900.*1950/.test(await t1.locator("[data-clasicos]").textContent()));
    cierto("el responsable aparece por ser menor", await t1.locator("[data-caja-responsable]").isVisible());
    cierto("y la emergencia es el mismo responsable, sin escribirlo dos veces", await t1.locator('[data-c="emer_es_resp"]').isChecked()
      && await t1.locator('[data-c="emer_es_resp"]').isVisible() && !(await t1.locator('[data-c="emer_nombre"]').isVisible()));
    cierto("con la WCM de FIDE el sexo ya viene llenado", (await t1.locator('[data-c="sexo"]').inputValue()) === "f");
    cierto("ni de otro país se pregunta dónde vive (se toma de la nacionalidad)", !(await t1.locator('[data-c="pais_residencia"]').isVisible()));
    await t1.locator('input[name="p1-clasico"][value="A"]').check();
    await t1.locator("[data-blitz]").check();
    cierto("de otro país con ID FIDE, la nacionalidad es la de su federación y no se puede cambiar", (await t1.locator('[data-c="nacionalidad"]').inputValue()) === "Costa Rica"
      && await t1.locator('[data-c="nacionalidad"]').evaluate((x) => x.readOnly) && await t1.locator("[data-nac-bloqueada]").isVisible());
    // Con el ID FIDE elegido no se pide el documento, y se dice por qué (pedido del dueño, 7/12/2026).
    cierto("con el ID FIDE elegido no se pide el documento, y se dice por qué", !(await t1.locator('[data-c="documento"]').isVisible())
      && !(await t1.locator('[data-c="documento_tipo"]').isVisible()) && await t1.locator("[data-nota-fide-doc]").isVisible());
    await llenar(t1, { sexo: "f", correo: "ana@ejemplo.com", telefono: "+506 8888 1234", resp_nombre: "Luis Mora", resp_telefono: "88880000" });
    await t1.locator('input[name="p1-hosp"][value="si"]').check();
    igual("con hospedaje no hay habitación individual: se comparte", await t1.locator('[data-c="habitacion"] option').evaluateAll((os) => os.map((o) => o.value)), ["organizacion", "compartida"]);
    cierto("y lo dice", /no son individuales/.test(await t1.locator("[data-caja-hosp]").textContent()));
    // El menor que se hospeda dice con quién se queda (pedido del dueño, 20/12/2026).
    cierto("al menor con hospedaje se le pregunta con qué persona adulta se queda", await t1.locator("[data-caja-hosp-con]").isVisible());
    await llenar(t1, { nacimiento: "1990-05-02" });
    cierto("a un mayor de edad con hospedaje, no", !(await t1.locator("[data-caja-hosp-con]").isVisible()) && await t1.locator("[data-caja-hosp]").isVisible());
    await llenar(t1, { nacimiento: "2013-05-02" });
    await t1.locator('input[name="p1-hosp"][value="no"]').check();
    cierto("ni al menor sin hospedaje", !(await t1.locator("[data-caja-hosp-con]").isVisible()));
    await t1.locator('input[name="p1-hosp"][value="si"]').check();
    await t1.locator('input[name="p1-clasico"][value="A"]').check();
    await t1.locator('[data-c="acompanantes"]').fill("1");
    await t1.locator('[data-c="acompanantes"]').dispatchEvent("change");
    igual("un acompañante pide sus datos", await t1.locator("[data-acomp] [data-acomp-campo]").evaluateAll((xs) => xs.map((x) => x.dataset.acompCampo)), ["nombre", "documento", "nacimiento", "parentesco"]);
    await t1.locator('[data-acomp-campo="nombre"]').fill("Luis Mora Rojas");
    await t1.locator('[data-acomp-campo="documento"]').fill("PA123456");
    await t1.locator('[data-acomp-campo="nacimiento"]').fill("1975-02-02");
    await t1.locator('[data-acomp-campo="parentesco"]').fill("Padre");
    cierto("la alimentación viene plegada y su título dice la respuesta", !(await t1.locator("[data-caja-dias-comida]").isVisible()) && (await t1.locator("[data-resumen-comidas]").textContent()) === "(No)");
    await t1.locator("[data-plegable-comidas] > summary").click();
    cierto("con «No», no se despliega nada", !(await t1.locator("[data-caja-dias-comida]").isVisible()));
    await t1.locator('[data-alim][value="si"]').check();
    cierto("con «Sí», se marcan día por día los tiempos de comida: del 26 de diciembre al 3 de enero, tres por día",
      await t1.locator("[data-caja-dias-comida]").isVisible() && (await t1.locator("[data-celda]").count()) === 27 && !(await t1.locator('[data-comida][value="desayuno"]').isVisible()));
    await t1.locator('[data-celda="2026-12-26|desayuno"]').check(); await t1.locator('[data-celda="2026-12-26|cena"]').check(); await t1.locator('[data-celda="2026-12-28|cena"]').check();
    igual("y su título dice que sí", await t1.locator("[data-resumen-comidas]").textContent(), "(Sí)");
    cierto("sin menús, la alimentación es una solicitud sin costo (y lo dice)", await t1.locator("[data-alim-nota-solicitud]").isVisible() && !(await t1.locator("[data-alim-nota-menu]").isVisible())
      && (await t1.locator("[data-menus] *").count()) === 0);
    await t1.locator('[data-c="acepta_publicidad"]').check();
    cierto("el permiso de publicidad es solo para la FCA (no nombra a Ajedrez Integral) y habla de la foto que se adjunta en el formulario",
      /autorizo que la FCA use el nombre de esta persona y la foto que se adjunta en este formulario/.test(await t1.locator("[data-texto-publicidad]").textContent())
      && !/Ajedrez Integral/.test(await t1.locator("[data-texto-publicidad]").textContent()), await t1.locator("[data-texto-publicidad]").textContent());
    cierto("a quien viene de afuera, mientras llena, el total en dólares", /Total: \$87\.00/.test(await p.textContent("#barra-total")) && !/₡/.test(await p.textContent("#barra-total")), await p.textContent("#barra-total"));
    cierto("de afuera, el teléfono lleva el código de su país (el de su federación en FIDE, que se puede buscar)", await t1.locator('[data-c="tel_pais"]').isVisible()
      && /\(\+506\)$/.test(await t1.locator('[data-c="tel_pais"]').inputValue()) && (await p.locator("#codigos-tel option").count()) > 200);
    cierto("a una persona sola no se le ofrece SICOP (es de un grupo con delegado de Costa Rica)", !(await p.locator('input[name="metodo"][value="sicop"]').isVisible()));
    await p.check('input[name="metodo"][value="sinpe"]');
    cierto("por SINPE, todo en colones: el total y cada línea, sin dólares", /Total: ₡40\s?020/.test(await p.textContent("#total")) && !/\$\d/.test(await p.textContent("#total")), await p.textContent("#total"));
    await p.click("#revisar");
    cierto("sin aceptar que la habitación es compartida no avanza", /habitación es compartida/.test(await p.textContent("#msg")), await p.textContent("#msg"));
    await t1.locator('[data-c="acepta_compartir"]').check();
    for (const mal of ["", "Luis"]) {
      await llenar(t1, { hospedaje_con: mal });
      await p.click("#revisar");
      cierto("el menor con hospedaje no avanza " + (mal ? "con solo un nombre" : "sin decir con quién se queda"), /persona adulta con quien se va a quedar/.test(await p.textContent("#msg")), await p.textContent("#msg"));
    }
    await llenar(t1, { hospedaje_con: "Luis Mora Rojas" });
    cierto("con hospedaje se ven sus condiciones: la puerta a las 10:30 p.m., la cancha y la ropa de cama", await t1.locator("[data-caja-condiciones]").isVisible()
      && /10:30 p\. ?m\./.test(await t1.locator("[data-condiciones-texto]").textContent()) && /cancha/.test(await t1.locator("[data-condiciones-texto]").textContent())
      && /Debes traer tu propia ropa de cama/.test(await t1.locator("[data-condiciones-texto]").textContent()));
    await p.click("#revisar");
    cierto("sin aceptar las condiciones del hospedaje no avanza", /condiciones del hospedaje/.test(await p.textContent("#msg")), await p.textContent("#msg"));
    await t1.locator('[data-c="acepta_hospedaje"]').check();
    await p.click("#revisar");
    cierto("sin foto no avanza, y lo dice", /foto/.test(await p.textContent("#msg")));
    await t1.locator("[data-foto]").setInputFiles(FOTO);
    // Pagó en dos partes: dos comprobantes; se elige uno de más y se quita.
    await p.setInputFiles("#comprobante", [path.join(RAIZ, "img", "fca-logo.png"), path.join(RAIZ, "img", "logo-marca.png")]);
    await p.setInputFiles("#comprobante", path.join(RAIZ, "img", "og-ajedrez-integral.jpg"));
    cierto("se eligen varios comprobantes (de una vez o de a uno), se ven en la lista y el botón dice «Agregar otro comprobante»",
      (await p.locator("#comprobante-lista [data-comprobante]").count()) === 3 && /Agregar otro comprobante/.test(await p.textContent("#comprobante-boton"))
      && /3 de 10 comprobantes elegidos/.test(await p.textContent("#comprobante-estado")), await p.textContent("#comprobante-estado"));
    await p.locator("#comprobante-lista [data-quitar-comprobante]").nth(2).click();
    cierto("y uno se quita con su botón", (await p.locator("#comprobante-lista [data-comprobante]").count()) === 2);
    await p.fill("#pago_fecha", "2026-11-27"); await p.fill("#pago_hora", "14:30");
    await p.check("#acepta-reglamento"); await p.check("#acepta-datos");
    await p.waitForFunction(() => document.querySelector("[data-foto-lista] img"));
    await p.click("#revisar");
    cierto("sin aceptar el seguro y la exoneración no avanza", /tres casillas/.test(await p.textContent("#msg")), await p.textContent("#msg"));
    cierto("quien viene de otro país declara también su seguro de viaje", /sí debe traer un seguro de viaje/.test(await p.textContent("#acepta-seguro-texto")) && /acompañante/.test(await p.textContent("#acepta-seguro-texto")) && /No es obligatoria/.test(await p.textContent("#acepta-seguro-texto")));
    await p.check("#acepta-seguro");
    await p.click("#revisar");
    const pintado = () => p.waitForFunction(() => { const c = document.querySelector("#resumen-personas canvas"); return c && c.width > 100 && c.getContext("2d").getImageData(Math.round(c.width * 0.03), Math.round(c.height * 0.87), 1, 1).data[3] > 0; }, null, { timeout: 15000 });
    await pintado();
    igual("el resumen da la bienvenida", await p.textContent("#resumen-titulo"), "Bienvenida al Torneo Metropolitano 2026");
    cierto("el formulario se esconde", !(await p.isVisible("#formulario")));
    // La franja del gafete, del color del Metropolitano A (se mide el píxel, no la clase).
    const pixel = (sel, fx, fy) => p.evaluate(([s, x, y]) => { const c = document.querySelectorAll("#resumen-personas canvas")[s]; const d = c.getContext("2d").getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data; return [d[0], d[1], d[2]]; }, [sel, fx, fy]);
    igual("la franja del gafete es del color del A", await pixel(0, 0.03, 0.87), [0x04, 0x35, 0x76]);
    // Arriba, tres logos en el frente (Ajedrez Integral, Metropolitano al centro, FCA); el dorso no lleva el del centro.
    // Se buscan las columnas con tinta: los huecos anchos (más del 5 %) separan un logo de otro.
    const logos = (n) => p.evaluate((k) => { const c = document.querySelectorAll("#resumen-personas canvas")[k];
      const y = Math.round(c.height * 0.025), h = Math.round(c.height * 0.085), d = c.getContext("2d").getImageData(0, y, c.width, h).data;
      const t = []; let ini = -1, fin = -1;
      for (let x = 0; x < c.width; x++) {
        let hay = false; for (let f = 0; f < h && !hay; f++) { const i = (f * c.width + x) * 4; hay = d[i] + d[i + 1] + d[i + 2] < 600; }
        if (!hay) continue;
        if (ini < 0) ini = x; else if (x - fin > c.width * 0.05) { t.push([ini / c.width, fin / c.width]); ini = x; }
        fin = x;
      }
      if (ini >= 0) t.push([ini / c.width, fin / c.width]); return t; }, n);
    const lf = await logos(0);
    cierto("el frente lleva tres logos (Ajedrez Integral, el Metropolitano y la FCA) con el mismo blanco entre uno y otro",
      lf.length === 3 && Math.abs((lf[1][0] - lf[0][1]) - (lf[2][0] - lf[1][1])) < 0.015, lf);
    igual("el dorso sigue con dos logos", (await logos(1)).length, 2);
    // La foto va en su marco: el píxel del centro del marco no es blanco.
    const centro = await pixel(0, 0.775, 0.62);
    cierto("la foto va en el gafete, en su marco", Math.abs(centro[0] - 200) < 12 && Math.abs(centro[1] - 120) < 12 && Math.abs(centro[2] - 40) < 12, centro);
    cierto("el resumen dice los torneos y la publicidad", /Metropolitano A .* y Metropolitano Blitz/.test(await p.textContent("#resumen-personas")) && /Autoriza el uso de su nombre y su foto/.test(await p.textContent("#resumen-personas")));

    await p.click("#enviar");
    cierto("sin confirmar no se manda", anotado.enviado === null && /Marca que revisaste/.test(await p.textContent("#msg-enviar")));
    await p.check("#confirmo");
    await p.click("#enviar");
    await p.waitForSelector("#listo:not(.hidden)", { timeout: 10000 });
    cierto("y lleva a la página del torneo", await p.isVisible("#listo-pagina") && (await p.getAttribute("#listo-pagina", "href")) === "metropolitano-2026.html");
    cierto("al mandar, invita al grupo de WhatsApp del torneo y avisa que el correo puede llegar al spam", await p.isVisible("#listo-whatsapp")
      && (await p.getAttribute("#listo-whatsapp", "href")) === "https://chat.whatsapp.com/HMN8sTyhZ8sAayt39m7XIV" && await p.isVisible("#listo-spam") && /spam/.test(await p.textContent("#listo-spam")));
    igual("se subieron la foto y los dos comprobantes, cada uno a su carpeta", anotado.subidos.map((x) => x.split("/").slice(-3, -2)[0]), ["foto", "comprobante", "comprobante"]);
    const e1 = anotado.enviado, x1 = e1 && e1.personas[0];
    cierto("el primero va en «comprobante» y el otro en «comprobantes_extra», ya subidos", e1 && /^comprobante\/.+\.jpg$/.test(e1.comprobante)
      && Array.isArray(e1.comprobantes_extra) && e1.comprobantes_extra.length === 1 && /^comprobante\//.test(e1.comprobantes_extra[0]) && e1.comprobantes_extra[0] !== e1.comprobante,
      e1 && JSON.stringify([e1.comprobante, e1.comprobantes_extra]));
    cierto("al menor, la emergencia se manda con los datos de su responsable", x1 && x1.emergencia.nombre === "Luis Mora" && x1.emergencia.telefono === "88880000", x1 && x1.emergencia);
    cierto("la casilla de las bases manda también la de las fotos, como pide la base", e1 && e1.acepta_reglamento === true && e1.acepta_imagen === true);
    cierto("lo que se manda es lo que se llenó", e1 && e1.modo === "individual" && e1.personas.length === 1 && x1.rol === "jugador" && x1.fide_id === "6400000" && x1.elo_estandar === 1950 && x1.titulo === "WCM"
      && JSON.stringify(x1.torneos) === '["A","BLITZ"]' && JSON.stringify(x1.comidas) === '["desayuno","cena"]' && x1.comidas_desde === "2026-12-26" && x1.comidas_hasta === "2026-12-28"
      && JSON.stringify(x1.comidas_dias.map((e) => e.dia + " " + e.comida)) === '["2026-12-26 desayuno","2026-12-26 cena","2026-12-28 cena"]' &&x1.hospedaje === true && x1.acepta_publicidad === true
      && e1.pago_metodo === "sinpe" && e1.validado === true && /^foto\/[a-z0-9-]+\/.+\.jpg$/.test(x1.foto)
      && x1.responsable && x1.responsable.nombre === "Luis Mora" && x1.nombre_fide === "Mora Solis, Ana" && e1.acepta_seguro === true
      && x1.origen === "fuera" && x1.documento === "" && x1.documento_tipo === "" && x1.acepta_compartir === true && x1.hospedaje_con === "Luis Mora Rojas" && x1.habitacion === "organizacion" && x1.acepta_hospedaje === true
      && JSON.stringify(x1.acompanantes_detalle) === JSON.stringify([{ nombre: "Luis Mora Rojas", documento: "PA123456", nacimiento: "1975-02-02", parentesco: "Padre" }]), e1);
    cierto("dice el código", /MET-0012/.test(await p.textContent("#listo-texto")));
    cierto("y que la organización le manda el correo de confirmación a su correo", /te manda a ana@ejemplo\.com el correo de confirmación con tu código/.test(await p.textContent("#listo-pago")), await p.textContent("#listo-pago"));
    // El gafete lo prepara la organización: el aviso dice que no hace falta imprimirlo, y que descargarlo es opcional.
    cierto("el gafete avisa que está listo, que no hay que imprimirlo y que la copia es opcional", /Tu gafete ya está listo: nosotros lo preparamos para ti\. No tienes que imprimirlo\./.test(await p.textContent("#listo"))
      && /Descargar una copia de los gafetes/.test(await p.textContent("#bajar-gafete")) && !/Lleven el gafete|impreso o en el celular/.test(await p.textContent("#listo")), await p.textContent("#listo"));
    // La imagen para redes, con la foto del formulario ya puesta (lo demás, en verificar-metropolitano-imagen-redes.js).
    await p.click("#imagen-redes-boton");
    await p.waitForFunction(() => { const b = document.getElementById("redes-bajar"); return b && !b.disabled; }, null, { timeout: 15000 });
    cierto("al terminar ofrece la imagen para redes, con la foto que ya se eligió", await p.isVisible("#redes-quitar") && /Voy a jugar/.test(await p.getAttribute("#redes-lienzo", "aria-label")));
    await p.keyboard.press("Escape");
    await p.waitForSelector("#imagen-redes", { state: "detached", timeout: 5000 });
    const [descarga] = await Promise.all([p.waitForEvent("download"), p.click("#bajar-gafete")]);
    const pdf = fs.readFileSync(await descarga.path());
    cierto("el gafete se descarga en PDF de 5,5 × 9 cm vertical, con dos páginas y sin fuentes",
      pdf.slice(0, 5).toString() === "%PDF-" && /\/MediaBox \[0 0 155\.91 255\.12\]/.test(pdf.toString("latin1"))
      && (pdf.toString("latin1").match(/\/Type \/Page\b/g) || []).length === 2 && !/\/Font/.test(pdf.toString("latin1")));
    igual("sin errores en la página", anotado.errores, []);
    const enviado = x1;

    /* ----- De Costa Rica, el ID FIDE primero: el nombre se llena solo (7/12/2026) ----- */
    {
      const sF = await abrir();
      const tF = tarjeta(sF.p, 0);
      await tF.locator("[data-buscar]").fill("6400000");
      await tF.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 });
      igual("de Costa Rica, con el ID FIDE escrito primero se busca ese número", sF.anotado.buscado.slice(-1)[0], { lista: "fide", q: "6400000" });
      igual("y el nombre y los apellidos se llenan solos", [await tF.locator('[data-c="nombre"]').inputValue(), await tF.locator('[data-c="apellidos"]').inputValue()], ["Ana", "Mora Solis"]);
      cierto("y no se le pide el documento", !(await tF.locator('[data-c="documento"]').isVisible()) && await tF.locator("[data-nota-fide-doc]").isVisible());
      await sF.p.close();
    }

    /* ----- Solo el Blitz: pide la foto, y el gafete es solo digital, de recuerdo (23/12/2026) ----- */
    {
      const sB = await abrir(), pB = sB.p, tB = tarjeta(pB, 0);
      await tB.locator("[data-buscar]").fill("6400000");
      await tB.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 });
      await llenar(tB, { nacimiento: "1990-05-02", sexo: "f", correo: "ana@ejemplo.com", telefono: "88881234", emer_nombre: "Luis Mora", emer_telefono: "88880000" });
      await tB.locator('input[name="p1-clasico"][value=""]').check(); await tB.locator("[data-blitz]").check();
      await pB.check('input[name="metodo"][value="sinpe"]');
      await pB.setInputFiles("#comprobante", path.join(RAIZ, "img", "fca-logo.png"));
      await pB.fill("#pago_fecha", "2026-11-27"); await pB.fill("#pago_hora", "14:30");
      for (const id of ["#acepta-reglamento", "#acepta-datos", "#acepta-seguro"]) await pB.check(id);
      await pB.click("#revisar");
      cierto("solo Blitz: sin la foto no avanza, y lo dice", /foto/.test(await pB.textContent("#msg")) && await pB.isVisible("#formulario"), await pB.textContent("#msg"));
      await tB.locator("[data-foto]").setInputFiles(FOTO);
      await pB.waitForFunction(() => document.querySelector("[data-foto-lista] img"));
      await pB.click("#revisar");
      const pintadoB = await pB.waitForFunction(() => { const c = document.querySelector("#resumen-personas canvas"); return c && c.width > 100 && c.getContext("2d").getImageData(Math.round(c.width * 0.03), Math.round(c.height * 0.87), 1, 1).data[3] > 0; }, null, { timeout: 15000 }).then(() => true, () => false);
      cierto("solo Blitz: el resumen muestra su gafete y dice que es digital, de recuerdo", pintadoB && await pB.isVisible("[data-gafete-digital]")
        && /quien solo juega el Blitz no lo recibe impreso/.test(await pB.textContent("[data-gafete-digital]")), await pB.textContent("#msg"));
      await pB.check("#confirmo"); await pB.click("#enviar");
      await pB.waitForSelector("#listo:not(.hidden)", { timeout: 10000 });
      cierto("solo Blitz: al terminar puede descargar el gafete, y dice que no se entrega impreso", await pB.isVisible("#bajar-gafete")
        && /es solo digital, de recuerdo: no se entrega impreso\./.test(await pB.textContent("#listo-pago")), await pB.textContent("#listo-pago"));
      const pago = await pB.textContent("#listo-pago");
      const traducido = [["inscripcion-metropolitano-en.js", "InscripcionMetroEN"], ["inscripcion-metropolitano-fr.js", "InscripcionMetroFR"]].map(([f, v]) => {
        const w = {}; new Function("window", fs.readFileSync(path.join(RAIZ, "js", f), "utf8"))(w);
        const par = w[v].patrones.find(([re]) => re.test(pago)); return par ? pago.replace(par[0], par[1].length ? (...a) => par[1](a) : par[1]) : "";
      });
      cierto("solo Blitz: y ese aviso sale también en inglés y en francés", /digital only, as a keepsake/.test(traducido[0]) && /uniquement numérique, en souvenir/.test(traducido[1]), traducido);
      igual("solo Blitz: sin errores en la página", sB.anotado.errores, []);
      await pB.close();
    }

    /* ----- De Costa Rica, la mamá escribe SU nombre y elige el ID de su hija (9/12/2026) -----
       El gafete salía con el nombre de la mamá: lo escrito se quedaba aunque fuera de
       otra persona. Comparten un apellido («Solís»), y aun así son dos personas. */
    {
      const sM = await abrir();
      const tM = tarjeta(sM.p, 0);
      await tM.locator('[data-c="nombre"]').fill("Yeny");
      await tM.locator('[data-c="apellidos"]').fill("Solís Rojas");
      await tM.locator("[data-buscar-etiqueta]").filter({ hasText: "No aparece" }).waitFor({ timeout: 8000 }).catch(() => {});
      await tM.locator("[data-buscar]").fill("6400000");
      await tM.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 });
      igual("si lo escrito es de otra persona, el nombre y los apellidos pasan a ser los del jugador elegido",
        [await tM.locator('[data-c="nombre"]').inputValue(), await tM.locator('[data-c="apellidos"]').inputValue()], ["Ana", "Mora Solis"]);
      const aviso = tM.locator("[data-nombre-cambiado]");
      cierto("y se le avisa, diciendo lo que estaba escrito", await aviso.isVisible() && /Lo que estaba escrito \(Yeny Solís Rojas\) es de otra persona/.test(await aviso.textContent()), await aviso.textContent().catch(() => ""));
      await tM.locator("[data-elegido] button").filter({ hasText: "No es esta persona" }).click();
      cierto("al buscar otra vez, el aviso se va", (await tM.locator("[data-nombre-cambiado]").count()) === 0);
      await sM.p.close();
    }

    /* ----- Sin ID FIDE: el A no se puede elegir ----- */
    const s2 = await abrir();
    const u = tarjeta(s2.p, 0);
    await u.locator('[data-c="nombre"]').fill("Zeta");
    await u.locator('[data-c="apellidos"]').fill("Nadie");
    await u.locator("[data-buscar-etiqueta]").filter({ hasText: "No aparece" }).waitFor({ timeout: 8000 }).catch(() => {});
    cierto("de Costa Rica, si por el nombre no aparece, el buscador lo dice y ofrece buscar por apellido o ID FIDE", /No aparece/.test(await u.locator("[data-buscar-etiqueta]").textContent()));
    await u.locator('[data-c="nombre"]').fill("Ana");
    await u.locator('[data-c="apellidos"]').fill("Mora Solís");
    await u.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 });
    igual("al escribir nombre y apellidos se busca en FIDE como «Apellidos, Nombre», sin tildes", s2.anotado.buscado.slice(-1)[0], { lista: "fide", q: "Mora Solis, Ana" });
    cierto("y con una sola persona se carga sola su ID FIDE", /ID FIDE 6400000 cargado/.test(await u.locator("[data-estado-nombre]").textContent()) && /Elegido: WCM Mora Solis, Ana/.test(await u.locator("[data-elegido]").textContent()));
    igual("su nombre se queda como lo escribió (con tilde)", await u.locator('[data-c="apellidos"]').inputValue(), "Mora Solís");
    // Al jugador de Costa Rica no se le pregunta «¿Tiene ID FIDE?»: hay un botón (6/12/2026).
    cierto("al jugador de Costa Rica no se le pregunta si tiene ID FIDE", !(await u.locator("[data-fide-radios]").isVisible()) && await u.locator("[data-boton-sin-fide]").isVisible());
    await u.locator("[data-boton-sin-fide]").click();
    cierto("«No tiene ID FIDE» lo deja sin ID y ofrece volver", await u.locator('input[name="p1-fide"][value="no"]').isChecked() && await u.locator("[data-boton-con-fide]").isVisible()
      && !(await u.locator("[data-boton-sin-fide]").isVisible()));
    await llenar(u, { nacimiento: "1990-01-01" });
    igual("sin ID FIDE, adulto: B o ninguno", await u.locator('input[name="p1-clasico"]').evaluateAll((xs) => xs.filter((x) => !x.disabled).map((x) => x.value)), ["B", ""]);
    cierto("y le explica que la FCA tramita el ID", await u.locator("[data-sin-fide]").isVisible() && await u.locator("[data-fed-cr]").isVisible());
    cierto("y que, sin ID FIDE, la licencia de la FCA no se comprueba: se suma la de un torneo (₡5 000)",
      await u.locator("[data-licencia-sin-fide]").isVisible() && /se suma la licencia de un torneo \(₡5 000\)/.test(await u.locator("[data-licencia-sin-fide]").textContent()));
    await u.locator("[data-federacion]").selectOption("PAN");
    await u.locator("[data-federacion]").dispatchEvent("change");
    cierto("si es de otro país, le dice que lo tramita su federación", await u.locator("[data-fed-fuera]").isVisible() && !(await u.locator("[data-fed-cr]").isVisible()));
    cierto("y ya no se le cobra la licencia de la FCA", !(await u.locator("[data-licencia-sin-fide]").isVisible()));
    // El código de descuento: la base dice si sirve y de cuánto es; el total baja.
    let codigoVisto = null;
    await s2.p.route("**/rest/v1/rpc/metropolitano_codigo_ver", (r) => { codigoVisto = JSON.parse(r.request().postData()).p_codigo;
      r.fulfill({ contentType: "application/json", body: JSON.stringify(codigoVisto === "MET-ABCD-EFGH" ? { ok: true, codigo: "MET-ABCD-EFGH", porcentaje: 100 }
        : codigoVisto === "MET-SOLO-BBBB" ? { ok: true, codigo: "MET-SOLO-BBBB", porcentaje: 100, aplica: ["inscripcion"], torneos: ["B"] } : { ok: false, error: "Ese código no existe, ya se usó o fue anulado." }) }); });
    await u.locator('input[name="p1-clasico"][value="B"]').check();
    cierto("el B sin código cuesta $45: a quien es de Costa Rica, ₡20 700", /₡20\s?700/.test(await s2.p.textContent("#total")), await s2.p.textContent("#total"));
    cierto("el código de descuento va plegado", !(await u.locator("[data-codigo-entrada]").evaluate((x) => x.checkVisibility())));
    await u.locator("[data-plegable-codigo] > summary").click();
    await u.locator("[data-codigo-entrada]").fill("met-zzzz-zzzz");
    await u.locator("[data-codigo-aplicar]").click();
    await u.locator("[data-codigo-estado]").filter({ hasText: "no existe" }).waitFor({ timeout: 5000 });
    cierto("un código que no sirve se dice", true);
    await u.locator("[data-codigo-entrada]").fill("met-abcd-efgh");
    await u.locator("[data-codigo-aplicar]").click();
    await u.locator("[data-codigo-estado]").filter({ hasText: "no tiene costo" }).waitFor({ timeout: 5000 });
    cierto("con un código del 100 % la inscripción queda sin costo y no pide pago", codigoVisto === "MET-ABCD-EFGH" && /sin costo/.test(await s2.p.textContent("#total"))
      && !(await s2.p.locator("#con-pago").isVisible()) && /Código de descuento \(−100 %\)/.test(await s2.p.textContent("#total")), await s2.p.textContent("#total"));
    // Un código atado a lo ya pagado (el B): si suma el blitz, el blitz se paga.
    await u.locator("[data-codigo-estado] button").click();
    await u.locator("[data-codigo-entrada]").fill("met-solo-bbbb");
    await u.locator("[data-codigo-aplicar]").click();
    await u.locator("[data-codigo-estado]").filter({ hasText: "solo en Metropolitano B" }).waitFor({ timeout: 5000 });
    cierto("un código de lo ya pagado (el B) lo dice, y con solo el B no hay nada que pagar",
      /inscripción sin costo solo en Metropolitano B\. Otro torneo que se agregue se paga\./.test(await u.locator("[data-codigo-estado]").textContent()) && /sin costo/.test(await s2.p.textContent("#total")),
      await u.locator("[data-codigo-estado]").textContent());
    await u.locator("[data-blitz]").check();
    cierto("y si suma el blitz, le sale la diferencia: $12 (₡5 520) y pide el pago", /₡5\s?520/.test(await s2.p.textContent("#total")) && await s2.p.locator("#con-pago").isVisible(), await s2.p.textContent("#total"));
    await u.locator("[data-blitz]").uncheck();
    await u.locator("[data-rol]").selectOption("acompanante");
    await u.locator("[data-rol]").dispatchEvent("change");
    cierto("un acompañante no ve ID FIDE ni torneos", !(await u.locator("[data-bloque-fide]").isVisible()) && !(await u.locator("[data-bloque-torneos]").isVisible()));
    cierto("y no paga", /sin costo/.test(await s2.p.textContent("#total")));

    /* ----- La licencia de la FCA que no está activa ----- */
    const sLic = await abrir();
    const tLic = tarjeta(sLic.p, 0);
    await tLic.locator('input[name="p1-origen"][value="fuera"]').check();
    await tLic.locator("[data-buscar]").fill("6400777");
    await tLic.locator('[data-licencia="no_activa"]').waitFor({ timeout: 8000 });
    await llenar(tLic, { nacimiento: "1995-05-02" });
    await tLic.locator('input[name="p1-clasico"][value="B"]').check({ timeout: 3000 }).catch(() => {});
    cierto("si la lista de la FCA dice que no está activa, se avisa que se suma la licencia de un torneo (₡5 000), como dice el reglamento",
      /no tiene la licencia activa: se suma la licencia de un torneo \(₡5 000\), como dice el reglamento de la FCA/.test(await tLic.locator("[data-licencia]").textContent())
      && await tLic.locator("[data-licencia]").isVisible() && (await tLic.locator("[data-licencia]").getAttribute("data-cobra")) === "si", await tLic.locator("[data-licencia]").textContent());
    await sLic.p.waitForFunction(() => /Licencia FCA de un torneo \(₡5\s000\): \$10\.87/.test(document.getElementById("total").textContent), null, { timeout: 8000 }).catch(() => {});
    cierto("y el total lo trae en su propia línea: ₡5 000 = $10,87, sin IVA",
      /Licencia FCA de un torneo \(₡5\s000\): \$10\.87/.test(await sLic.p.textContent("#total")), await sLic.p.textContent("#total"));
    // El IM de esa misma lista es invitado: aunque no tenga la licencia activa, no la paga.
    const sIm = await abrir();
    const tIm = tarjeta(sIm.p, 0);
    await tIm.locator('input[name="p1-origen"][value="fuera"]').check();
    await tIm.locator("[data-buscar]").fill("6400555");
    await tIm.locator('[data-licencia="no_activa"]').waitFor({ timeout: 8000 });
    cierto("el IM sin la licencia activa no la paga: es invitado (y lo dice)",
      (await tIm.locator("[data-licencia]").getAttribute("data-cobra")) === "no" && /no paga la licencia de un torneo: es invitado titulado o mayor de 65/.test(await tIm.locator("[data-licencia]").textContent()));
    await sIm.p.close();
    await sLic.p.close();
    /* ----- Un GM de afuera: sin hospedaje ni alimentación, con su vuelo, tiquete y pasaporte ----- */
    const s3 = await abrir();
    const gm = tarjeta(s3.p, 0);
    await gm.locator('input[name="p1-origen"][value="fuera"]').check();
    await gm.locator("[data-buscar]").fill("3500123");
    await gm.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 });
    cierto("al de otra federación (GUA) no se le cobra ni se le dice nada de la licencia de la FCA",
      !(await gm.locator("[data-licencia]").isVisible()) && !/Licencia FCA/.test(await s3.p.textContent("#total")));
    if (!(await gm.locator('[data-alim][value="si"]').isVisible())) await gm.locator("[data-plegable-comidas] > summary").click();
    // El contacto de la alimentación: Angie, con su teléfono y su WhatsApp, y para qué sirve lo que se marca.
    const contacto = gm.locator("[data-alim-contacto]");
    cierto("la alimentación dice que la ofrece Angie por aparte (se le pide y se le paga a ella), con su teléfono y su WhatsApp (que avisa que abre otra pestaña), y que lo marcado es para planificar",
      await contacto.isVisible() && /La alimentación la ofrece Angie, por aparte: se le pide y se le paga directamente a ella\. La organización no la vende ni la cobra\./.test(await contacto.textContent())
      && (await contacto.locator('a[href="tel:+50688636822"]').textContent()) === "Llamar al 8863-6822"
      && await contacto.locator('a[href="https://wa.me/50688636822"][target="_blank"][rel="noopener"]').isVisible()
      && /se abre en otra pestaña/.test(await contacto.locator('a[href^="https://wa.me/"]').textContent())
      && /no compra la comida: es para planificar/.test(await contacto.textContent()), await contacto.textContent());
    // El menú de Angie: plegado, y al abrirlo, los dos desayunos y el almuerzo y la cena de cada día, con su precio escrito.
    const menuA = contacto.locator("[data-menu-angie]");
    cierto("el menú de Angie viene plegado", !(await menuA.locator("[data-menu-angie-lista]").isVisible()));
    await menuA.locator("summary").click();
    const platosA = menuA.locator("[data-plato-angie]");
    cierto("al abrirlo, el menú del 26 al 30: 2 desayunos, 5 almuerzos y 4 cenas (el 30 no hay cena), con su precio en colones",
      (await platosA.count()) === 11 && (await menuA.locator("[data-dia-angie]").count()) === 5
      && /Gallo pinto, huevo revuelto/.test(await menuA.textContent()) && /₡2 500/.test(await menuA.textContent()) && /₡3 000/.test(await menuA.textContent())
      && /Espagueti en salsa boloñesa/.test(await menuA.locator('[data-dia-angie="2026-12-26"]').textContent())
      && /no hay cena/.test(await menuA.locator('[data-dia-angie="2026-12-30"]').textContent()), await menuA.textContent());
    cierto("al titulado le dice que lo que va a comer está en el menú de Angie", /Lo que va a comer está en el menú de Angie/.test(await gm.locator("[data-alim-titulado]").textContent()));
    cierto("al GM no se le pregunta el hospedaje de los demás; la alimentación sí, con el aviso de que no la paga pero marca lo que va a requerir",
      !(await gm.locator('input[name="p1-hosp"][value="si"]').isVisible()) && await gm.locator("[data-alim-titulado]").isVisible()
      && /Como invitado, la alimentación no la paga.*Marque igual los tiempos de comida que va a requerir/.test(await gm.locator("[data-alim-titulado]").textContent()) && await gm.locator('[data-alim][value="si"]').isVisible());
    cierto("y su caja dice que no paga la inscripción, el parqueo ni la alimentación",
      await gm.locator("[data-caja-titulado]").isVisible() && /el parqueo ni la alimentación/.test(await gm.locator("[data-caja-titulado]").textContent())
      && await gm.locator("[data-tit-hosp]").isVisible()
      && !(await gm.locator('input[name="p1-hosp"][value="si"]').isVisible()) && !(await gm.locator('[data-comida][value="cena"]').isVisible()));
    cierto("y se le piden cómo llega, el vuelo, el tiquete y el pasaporte, sin ofrecer transporte",
      await gm.locator('[data-c="medio"]').isVisible() && await gm.locator('[data-c="vuelo"]').isVisible() && await gm.locator("[data-caja-docs]").isVisible()
      && !/transporte|traslado/i.test(await gm.locator("[data-caja-viaje]").textContent()) && !(await gm.locator('[data-c="traslado"]').count()));
    // Cómo llega: lo que se pide al lado y el tiquete cambian con el medio.
    await gm.locator('[data-c="medio"]').selectOption("carro");
    cierto("en carro se pide la placa y no el tiquete", /Placa del carro/.test(await gm.locator("[data-lbl-vuelo]").textContent())
      && await gm.locator("[data-caja-docs] > div").first().evaluate((x) => !x.checkVisibility()));
    await gm.locator('[data-c="medio"]').selectOption("bus");
    cierto("en bus se pide la empresa y la hora, y el tiquete (de avión o de bus)", /Empresa de bus/.test(await gm.locator("[data-lbl-vuelo]").textContent())
      && await gm.locator("[data-caja-docs] > div").first().evaluate((x) => x.checkVisibility()) && /de avión o de bus/.test(await gm.locator("[data-caja-docs]").textContent()));
    await gm.locator('[data-c="medio"]').selectOption("");
    igual("la nacionalidad del GM de Guatemala sale de su federación en FIDE", await gm.locator('[data-c="nacionalidad"]').inputValue(), "Guatemala");
    await llenar(gm, { nacimiento: "1990-04-04", sexo: "m",
      correo: "gm@ejemplo.com", telefono: "+502 5555 1234", emer_nombre: "Ana Pérez", emer_telefono: "+502 5555 0000" });
    await gm.locator('input[name="p1-clasico"][value="A"]').check();
    await gm.locator('input[name="p1-tit-hosp"][value="si"]').check();
    await gm.locator('[data-c="acepta_hospedaje"]').check();
    await gm.locator('[data-alim][value="si"]').check();
    await gm.locator('[data-celda="2026-12-26|cena"]').check();
    await gm.locator('[data-celda="2026-12-27|cena"]').check();
    await gm.locator("[data-foto]").setInputFiles(FOTO);
    await s3.p.check("#acepta-reglamento"); await s3.p.check("#acepta-seguro"); await s3.p.check("#acepta-datos");
    await s3.p.waitForFunction(() => document.querySelector("[data-foto-lista] img"));
    await s3.p.click("#revisar");
    cierto("sin el viaje no avanza", /datos del viaje/.test(await s3.p.textContent("#msg")), await s3.p.textContent("#msg"));
    await llenar(gm, { llegada: "2026-12-24", salida: "2026-12-31", vuelo: "TA 391" });
    await gm.locator('[data-c="medio"]').selectOption("avion");
    await s3.p.click("#revisar");
    cierto("sin el tiquete no avanza", /tiquete/.test(await s3.p.textContent("#msg")), await s3.p.textContent("#msg"));
    await gm.locator('[data-doc="tiquete"]').setInputFiles(path.join(RAIZ, "img", "fca-logo.png"));
    // La foto del pasaporte es opcional (pedido del dueño, 30/11/2026): se ofrece, pero no se exige.
    cierto("la foto del pasaporte dice que es opcional y no lleva asterisco",
      /Foto del pasaporte\s*\(opcional\)/.test(await gm.locator("[data-caja-docs] > div").nth(1).textContent())
      && !(await gm.locator("[data-caja-docs] > div").nth(1).locator('[aria-hidden="true"]').count()));
    cierto("y la página no la exige al revisar", !/Falta la foto del pasaporte/.test(fs.readFileSync(path.join(RAIZ, "js", "inscripcion-metropolitano.js"), "utf8")));
    await gm.locator('[data-doc="pasaporte"]').setInputFiles(path.join(RAIZ, "img", "fca-logo.png"));
    cierto("y no paga", /sin costo|\$0\.00/.test(await s3.p.textContent("#total")), await s3.p.textContent("#total"));
    await s3.p.click("#revisar");
    await s3.p.waitForSelector("#resumen:not(.hidden)", { timeout: 15000 });
    cierto("el resumen dice que la organización le da el hospedaje según su viaje, y sus cenas sin costo", /Lo da la organización, del .*24 de diciembre.* según su viaje/.test(await s3.p.textContent("#resumen-personas"))
      && /Sin costo, la da la organización · .*cena/.test(await s3.p.textContent("#resumen-personas")), await s3.p.textContent("#resumen-personas"));
    await s3.p.check("#confirmo");
    await s3.p.click("#enviar");
    await s3.p.waitForSelector("#listo:not(.hidden)", { timeout: 10000 });
    const xg = s3.anotado.enviado.personas[0];
    cierto("se manda sin el hospedaje de los demás, con sus cenas día por día, su vuelo, el tiquete y el pasaporte",
      xg.hospedaje === false && JSON.stringify(xg.comidas) === '["cena"]' && xg.comidas_dias.length === 2 && xg.viaje && xg.viaje.vuelo === "TA 391" && xg.viaje.medio === "avion" && xg.viaje.traslado === false
      && /^documento\//.test(xg.tiquete) && /^documento\//.test(xg.pasaporte) && xg.titulo === "GM", xg);
    igual("se subieron la foto, el tiquete y el pasaporte", s3.anotado.subidos.map((x) => x.split("/").slice(-3, -2)[0]), ["foto", "documento", "documento"]);

    /* ----- Un IM de Costa Rica: sin vuelo, pero con sus días en el Estadio Nacional ----- */
    const s4 = await abrir();
    const im = tarjeta(s4.p, 0);
    await llenar(im, { nombre: "Luis", apellidos: "Brenes Arias" });
    await im.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 });
    cierto("al invitado se le pregunta si necesita hospedaje, y hasta que responda no se le piden días ni condiciones", await im.locator("[data-tit-hosp]").isVisible()
      && !(await im.locator('[data-c="llegada"]').isVisible()) && !(await im.locator("[data-caja-condiciones]").isVisible()));
    await im.locator('input[name="p1-tit-hosp"][value="no"]').check();
    cierto("si se queda en otro lado, no ve los días ni las condiciones del hospedaje, y se le dice que el parqueo y la alimentación no los paga",
      !(await im.locator('[data-c="llegada"]').isVisible()) && !(await im.locator("[data-caja-condiciones]").isVisible())
      && /no paga la inscripción, el parqueo ni la alimentación/.test(await im.locator("[data-caja-titulado]").textContent()));
    await im.locator('input[name="p1-tit-hosp"][value="si"]').check();
    cierto("un IM de Costa Rica ve los días de llegada y de salida del Estadio Nacional, sin cómo llega, vuelo ni documentos",
      await im.locator("[data-caja-titulado]").isVisible() && await im.locator('[data-c="llegada"]').isVisible() && await im.locator('[data-c="salida"]').isVisible()
      && /llegada al Estadio Nacional/.test(await im.locator("[data-caja-viaje]").textContent())
      && !(await im.locator('[data-c="vuelo"]').isVisible()) && !(await im.locator('[data-c="medio"]').isVisible()) && !(await im.locator("[data-caja-docs]").isVisible())
      && !(await im.locator('input[name="p1-hosp"][value="si"]').isVisible()) && await im.locator('[data-c="provincia"]').isVisible());
    cierto("el titulado también ve y acepta las condiciones del hospedaje, y trae su ropa de cama como todos", await im.locator("[data-caja-condiciones]").isVisible()
      && /pero no la ropa de cama/.test(await im.locator("[data-condiciones-texto]").textContent()) && /Debes traer tu propia ropa de cama/.test(await im.locator("[data-condiciones-texto]").textContent()));
    await im.locator('[data-c="acepta_hospedaje"]').check();
    await im.locator('[data-c="provincia"]').selectOption("Cartago");
    await im.locator('[data-c="canton"]').selectOption("Cartago");
    await llenar(im, { nacimiento: "1985-05-05", sexo: "m", correo: "im@ejemplo.com", telefono: "+506 7111 1111", emer_nombre: "Rosa Arias", emer_telefono: "88880000" });
    await im.locator('input[name="p1-clasico"][value="A"]').check();
    await im.locator("[data-foto]").setInputFiles(FOTO);
    await s4.p.check("#acepta-reglamento"); await s4.p.check("#acepta-seguro"); await s4.p.check("#acepta-datos");
    await s4.p.waitForFunction(() => document.querySelector("[data-foto-lista] img"));
    await s4.p.click("#revisar");
    cierto("sin los días en el Estadio Nacional no avanza", /llega al Estadio Nacional/.test(await s4.p.textContent("#msg")), await s4.p.textContent("#msg"));
    await llenar(im, { llegada: "2026-12-25", salida: "2026-12-30" });
    await s4.p.click("#revisar");
    await s4.p.waitForSelector("#resumen:not(.hidden)", { timeout: 15000 });
    cierto("el resumen dice del 25 al 30 de diciembre, sin «según su vuelo»", /Lo da la organización, del .*25 de diciembre.* al .*30 de diciembre/.test(await s4.p.textContent("#resumen-personas"))
      && !/según su vuelo/.test(await s4.p.textContent("#resumen-personas")));
    await s4.p.check("#confirmo");
    await s4.p.click("#enviar");
    await s4.p.waitForSelector("#listo:not(.hidden)", { timeout: 10000 });
    const xi = s4.anotado.enviado.personas[0];
    cierto("se manda con sus días, sin vuelo, y con su foto para el gafete", xi.origen === "cr" && xi.viaje && xi.viaje.llegada === "2026-12-25" && xi.viaje.salida === "2026-12-30"
      && xi.viaje.vuelo === "" && xi.viaje.traslado === false && xi.hospedaje === false && !!xi.foto && xi.acepta_hospedaje === true, xi);

    /* ----- Un IM de Costa Rica que se queda en otro lado ----- */
    const s4b = await abrir();
    const im2 = tarjeta(s4b.p, 0);
    await llenar(im2, { nombre: "Luis", apellidos: "Brenes Arias" });
    await im2.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 });
    await im2.locator('input[name="p1-tit-hosp"][value="no"]').check();
    if (!(await im2.locator('[data-alim][value="si"]').isVisible())) await im2.locator("[data-plegable-comidas] > summary").click();
    await im2.locator('[data-alim][value="si"]').check();
    cierto("sin hospedaje, al invitado se le ofrecen el almuerzo y la cena, no el desayuno, y el aviso lo dice", !(await im2.locator('[data-celda="2026-12-26|desayuno"]').isVisible())
      && await im2.locator('[data-celda="2026-12-26|almuerzo"]').isVisible() && await im2.locator('[data-celda="2026-12-26|cena"]').isVisible()
      && /sin hospedaje, la organización le da el almuerzo y la cena \(el desayuno no\)/.test(await im2.locator("[data-alim-titulado]").textContent()));
    await im2.locator('[data-celda="2026-12-26|almuerzo"]').check();
    await im2.locator('[data-c="provincia"]').selectOption("Cartago");
    await im2.locator('[data-c="canton"]').selectOption("Cartago");
    await llenar(im2, { nacimiento: "1985-05-05", sexo: "m", correo: "im@ejemplo.com", telefono: "+506 7111 1111", emer_nombre: "Rosa Arias", emer_telefono: "88880000" });
    await im2.locator('input[name="p1-clasico"][value="A"]').check();
    await im2.locator("[data-foto]").setInputFiles(FOTO);
    await s4b.p.check("#acepta-reglamento"); await s4b.p.check("#acepta-seguro"); await s4b.p.check("#acepta-datos");
    await s4b.p.waitForFunction(() => document.querySelector("[data-foto-lista] img"));
    await s4b.p.click("#revisar");
    await s4b.p.waitForSelector("#resumen:not(.hidden)", { timeout: 15000 });
    cierto("el invitado que se queda en otro lado pasa sin días ni condiciones, y el resumen lo dice", /No lo necesita: se queda en otro lado/.test(await s4b.p.textContent("#resumen-personas"))
      && /Sin costo, la da la organización · .*almuerzo/.test(await s4b.p.textContent("#resumen-personas")), await s4b.p.textContent("#resumen-personas"));
    await s4b.p.check("#confirmo");
    await s4b.p.click("#enviar");
    await s4b.p.waitForSelector("#listo:not(.hidden)", { timeout: 10000 });
    const xi2 = s4b.anotado.enviado.personas[0];
    cierto("y se manda diciendo que no se hospeda, sin días y sin aceptar las condiciones", xi2.tit_hospedaje === false && JSON.stringify(xi2.comidas) === '["almuerzo"]' && xi2.viaje === null && xi2.acepta_hospedaje === false && xi2.hospedaje === false, xi2);
    igual("sin errores con el invitado que no se hospeda", s4b.anotado.errores, []);
    await s4b.p.close();

    /* ----- El parqueo: se pide con la placa y se paga con la inscripción ----- */
    // (en una página recién abierta, cuando ya contestó la base: lleno, no se ofrece)
    const s0p = await ctx.newPage();
    await s0p.route("**/rest/v1/rpc/metropolitano_menu_ver", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await s0p.route("**/rest/v1/rpc/metropolitano_parqueo_ver", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ disponible: false, precio_crc_dia: null, precio_usd_dia: null, dias: [] }) }));
    const [s0r] = await Promise.all([s0p.waitForResponse("**/rest/v1/rpc/metropolitano_parqueo_ver"), s0p.goto(BASE + "/inscripcion-metropolitano.html?todo=1")]);
    await s0r.finished(); await s0p.waitForTimeout(300);
    cierto("sin espacios de parqueo, la inscripción no lo ofrece", await s0p.locator("#personas > section [data-c='nombre']").first().isVisible()
      && !(await s0p.locator("#personas > section [data-caja-parqueo]").first().evaluate((x) => x.checkVisibility())));
    await s0p.close();
    // Los espacios son POR DÍA: el 27 está lleno, el 26 casi; los demás, holgados.
    const PARQ = { disponible: true, precio_crc_dia: 1500, precio_usd_dia: 3.26,
      dias: [{ dia: "2026-12-26", quedan: 3 }, { dia: "2026-12-27", quedan: 0 }, { dia: "2026-12-28", quedan: 12 }, { dia: "2026-12-29", quedan: 30 }, { dia: "2026-12-30", quedan: 31 }] };
    const s5 = await abrir(PARQ);
    const pq = tarjeta(s5.p, 0);
    await pq.locator("[data-caja-parqueo]").waitFor({ state: "visible", timeout: 8000 });
    cierto("con espacios, ofrece el parqueo a ₡1 500 por día, para carro o moto, y los días y las placas aparecen al marcarlo",
      /carro o moto \(₡1\s?500 por día\)/.test(await pq.locator("[data-caja-parqueo]").textContent()) && !(await pq.locator('[data-c="placa"]').isVisible()),
      await pq.locator("[data-caja-parqueo]").textContent());
    igual("cuánto cuesta en dólares: días × ₡1 500 / 460, como en la base", [R.parqueoUsd(1, 1500), R.parqueoUsd(2, 1500), R.parqueoUsd(5, 1500)], [3.26, 6.52, 16.3]);
    igual("los días del parqueo son los del torneo", R.DIAS_PARQUEO, ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30"]);
    const pInv = R.precio({ rol: "jugador", titulo: "GM", torneos: ["A"], hoy: "2026-11-28", parqueo: 6.52, parqueoDias: 2, parqueoCrc: 3000, placa: "ABC123" });
    cierto("al invitado (GM, IM o WGM) el parqueo no se le cobra, tampoco en colones, y la línea lo dice", pInv.usd === 0 && pInv.crc === 0
      && pInv.lineas.some((l) => /^Parqueo, 2 días \(placa ABC123\) \(sin costo por título GM\)$/.test(l.texto) && l.usd === 0), pInv);
    // Al árbitro tampoco (pedido del dueño, 16/12/2026), tenga o no título: la línea dice por qué.
    const pArb = R.precio({ rol: "arbitro", titulo: "IM", torneos: [], hoy: "2026-11-28", parqueo: 6.52, parqueoDias: 2, parqueoCrc: 3000, placa: "ARB111" });
    cierto("al árbitro (aunque sea IM) el parqueo no se le cobra, y la línea dice «sin costo para árbitros»", pArb.usd === 0 && pArb.crc === 0
      && pArb.lineas.some((l) => l.texto === "Parqueo, 2 días (placa ARB111) (sin costo para árbitros)" && l.usd === 0 && l.crc === 0), pArb);
    const pArb2 = R.precio({ rol: "arbitro", torneos: [], hoy: "2026-12-05", metodo: "sinpe", parqueo: 16.3, parqueoDias: 5, parqueoCrc: 7500, descuento: 50, descuentoAplica: ["parqueo"] });
    cierto("ni al árbitro sin título, tampoco con un código del parqueo de por medio", pArb2.usd === 0 && pArb2.crc === 0, pArb2);
    const pEnt = R.precio({ rol: "entrenador", torneos: [], hoy: "2026-11-28", parqueo: 6.52, parqueoDias: 2, parqueoCrc: 3000 });
    cierto("pero al entrenador sí: la exención es del árbitro", pEnt.usd === 6.52 && pEnt.crc === 3000, pEnt);
    // El tipo de cambio de venta del BCCR (5/12/2026): los torneos pasan a colones a ese tipo, y la
    // licencia (₡5 000) y el parqueo (₡1 500 por día) van exactos; las líneas suman justo el total.
    R.fijarTipoCambio(445.26, "2026-12-05");
    const pTc = R.precio({ rol: "jugador", torneos: ["U14", "BLITZ"], metodo: "sinpe", hoy: "2026-12-05", nacimiento: "2014-01-01",
      parqueo: R.parqueoUsd(2, 1500), parqueoCrc: 3000, parqueoDias: 2, placa: "BKY923", licenciaCrc: 5000 });
    igual("al tipo del BCCR (₡445,26): U14 ₡15 584, blitz ₡5 343, parqueo ₡3 000 y licencia ₡5 000, exactos, y suman el total",
      [pTc.lineas.map((l) => l.crc), pTc.crc, pTc.lineas.reduce((x, l) => x + l.crc, 0) + pTc.ivaCrc], [[15584, 5343, 3000, 5000], 28927, 28927]);
    const pTc2 = R.precio({ rol: "jugador", torneos: ["A"], metodo: "colones", hoy: "2026-12-18", nacimiento: "1950-01-01", factura: true,
      descuento: 50, descuentoAplica: ["inscripcion", "parqueo"], parqueo: R.parqueoUsd(3, 1500), parqueoCrc: 4500, parqueoDias: 3 });
    cierto("con recargo, senior, código e IVA, las líneas en colones también suman justo el total (el parqueo, exacto)",
      pTc2.lineas.reduce((x, l) => x + l.crc, 0) + pTc2.ivaCrc === pTc2.crc && pTc2.lineas.find((l) => l.torneo === "PARQUEO").crc === 4500, pTc2);
    R.fijarTipoCambio(460, null);
    // Un entrenador: no paga inscripción y el parqueo sí se le cobra (al invitado titulado, no).
    await pq.locator("[data-rol]").selectOption("entrenador");
    await pq.locator("[data-rol]").dispatchEvent("change");
    await llenar(pq, { nombre: "Luis", apellidos: "Brenes Arias", documento: "3-0333-0333", correo: "im@ejemplo.com", telefono: "+506 7111 1111" });
    await pq.locator('[data-c="parqueo"]').check();
    const diasParq = await pq.locator("[data-parqueo-dia]").evaluateAll((xs) => xs.map((x) => [x.value, x.disabled]));
    igual("al marcarlo pide los días del torneo, y el día lleno no se puede marcar", diasParq,
      [["2026-12-26", false], ["2026-12-27", true], ["2026-12-28", false], ["2026-12-29", false], ["2026-12-30", false]]);
    const textoDias = await pq.locator("[data-parqueo-dias]").textContent();
    cierto("y dice cuál está lleno y cuántos quedan cuando son pocos", /\(lleno\)/.test(textoDias) && /\(quedan 3\)/.test(textoDias) && /\(quedan 12\)/.test(textoDias) && /\(quedan 30\)/.test(textoDias) && !/quedan 31/.test(textoDias), textoDias);
    cierto("pide la placa y deja una segunda placa, opcional", await pq.locator('[data-c="placa"]').isVisible() && await pq.locator('[data-c="placa2"]').isVisible()
      && /un solo espacio por día: entra un vehículo a la vez/i.test(await pq.locator("[data-caja-placa]").textContent()));
    await s5.p.check("#acepta-reglamento"); await s5.p.check("#acepta-seguro"); await s5.p.check("#acepta-datos");
    await s5.p.click("#revisar");
    cierto("sin días ni placa no avanza, y dice las dos cosas", /días usa el parqueo/.test(await s5.p.textContent("#errores-lista")) && /placa del vehículo/.test(await s5.p.textContent("#errores-lista")), await s5.p.textContent("#errores-lista"));
    await pq.locator('[data-parqueo-dia][value="2026-12-26"]').check();
    await pq.locator('[data-parqueo-dia][value="2026-12-28"]').check();
    await llenar(pq, { placa: "bcd-123", placa2: "mot 456" });
    cierto("el total cobra los días marcados: 2 × ₡1 500 = $6.52 (el entrenador no paga inscripción), y a quien es de Costa Rica se lo dice en colones, exacto: ₡3 000",
      /Parqueo, 2 días \(placa BCD123\): ₡3\s?000/.test(await s5.p.textContent("#total"))
      && /Total: ₡3\s?000(?!\d)/.test(await s5.p.textContent("#total")) && /Total: ₡3\s?000$/.test(await s5.p.textContent("#barra-total")), await s5.p.textContent("#total"));
    // Con algo que cobrar, ya se paga.
    await s5.p.check('input[name="metodo"][value="dolares"]');
    await s5.p.setInputFiles("#comprobante", path.join(RAIZ, "img", "fca-logo.png")); await s5.p.fill("#pago_fecha", "2026-11-27"); await s5.p.fill("#pago_hora", "14:30");
    // Con factura electrónica y exonerado del IVA: los datos y el documento, como lo pide la ley; sin IVA.
    await s5.p.check("#quiere-factura");
    cierto("con factura, el IVA del 13 % se suma", /IVA del 13 % \(factura electrónica\): \$0\.85/.test(await s5.p.textContent("#total")) && /Total: \$7\.37/.test(await s5.p.textContent("#total")), await s5.p.textContent("#total"));
    await s5.p.selectOption("#fac_tipo", "fisica"); await s5.p.fill("#fac_id", "105430678"); await s5.p.fill("#fac_nombre", "Luis Brenes Arias"); await s5.p.fill("#fac_correo", "im@ejemplo.com");
    await s5.p.selectOption("#fac_provincia", "Cartago"); await s5.p.selectOption("#fac_canton", "Cartago"); await s5.p.selectOption("#fac_distrito", { index: 1 }); await s5.p.fill("#fac_senas", "Frente al parque");
    cierto("los datos de la exoneración no se ven hasta marcar que está exonerado", !(await s5.p.isVisible("#fac_exo_numero")));
    await s5.p.check("#fac_exonerado");
    cierto("exonerado al 100 %: no se cobra el IVA, y lo dice", !/IVA del 13 %/.test(await s5.p.textContent("#total")) && /IVA: exonerado \(100 %\), con el documento adjunto/.test(await s5.p.textContent("#total"))
      && /Total: \$6\.52/.test(await s5.p.textContent("#total")), await s5.p.textContent("#total"));
    await s5.p.click("#revisar");
    const faltaExo = await s5.p.textContent("#errores-lista");
    cierto("sin los datos ni el documento de la exoneración no avanza, y dice cada cosa", /falta el número del documento/.test(faltaExo) && /falta la institución/.test(faltaExo)
      && /falta la ley o norma/.test(faltaExo) && /revisa la fecha de emisión/.test(faltaExo) && /falta adjuntar el documento, como lo pide la ley/.test(faltaExo), faltaExo);
    await s5.p.fill("#fac_exo_numero", "AL-00123-2026"); await s5.p.fill("#fac_exo_institucion", "Ministerio de Hacienda"); await s5.p.fill("#fac_exo_ley", "Ley 7800, artículo 87");
    await s5.p.fill("#fac_exo_fecha", "2026-01-15");
    await s5.p.setInputFiles("#fac_exo_doc", path.join(RAIZ, "img", "fca-logo.png"));
    await s5.p.click("#revisar");
    await s5.p.waitForSelector("#resumen:not(.hidden)", { timeout: 15000 });
    cierto("el resumen dice la exoneración", /Exoneración del IVA del 100 %: documento AL-00123-2026 de Ministerio de Hacienda \(Ley 7800, artículo 87\)/.test(await s5.p.textContent("#resumen-total")), await s5.p.textContent("#resumen-total"));
    cierto("el resumen dice las dos placas y los días", /Para el vehículo de placa BCD123 o el de placa MOT456, los días /.test(await s5.p.textContent("#resumen-personas")), await s5.p.textContent("#resumen-personas"));
    await s5.p.check("#confirmo");
    await s5.p.click("#enviar");
    await s5.p.waitForSelector("#listo:not(.hidden)", { timeout: 10000 });
    const xp = s5.anotado.enviado.personas[0];
    cierto("se manda con las dos placas como las guarda la base y los días marcados", xp.parqueo === true && xp.placa === "BCD123" && xp.placa2 === "MOT456"
      && JSON.stringify(xp.parqueo_dias) === '["2026-12-26","2026-12-28"]' && s5.anotado.enviado.pago_metodo === "dolares", xp);
    const fx = s5.anotado.enviado.factura;
    cierto("la factura va exonerada, con los datos de la exoneración y el documento ya subido", fx && fx.exonerado === true && fx.exoneracion.numero === "AL-00123-2026"
      && fx.exoneracion.porcentaje === "100" && fx.exoneracion.fecha === "2026-01-15" && /^documento\/[a-z0-9-]+\/.+\.(png|jpg|webp|pdf)$/.test(fx.exoneracion.documento)
      && s5.anotado.subidos.some((x) => x.includes(fx.exoneracion.documento)), fx);
    igual("sin errores en la inscripción con parqueo", s5.anotado.errores, []);
    await s5.p.close();

    /* ----- El acompañante: solo nombre, documento, correo, teléfono y las autorizaciones ----- */
    const sa = await abrir();
    const ta = tarjeta(sa.p, 0);
    await ta.locator("[data-rol]").selectOption("acompanante");
    await ta.locator("[data-rol]").dispatchEvent("change");
    const verAc = async (sel) => ta.locator(sel).first().evaluate((x) => x.checkVisibility());
    cierto("al acompañante no se le piden ni de dónde viene, ni FIDE, ni nacimiento, sexo, nacionalidad, emergencia o accesibilidad",
      !(await verAc('input[name="p1-origen"]')) && !(await verAc("[data-bloque-fide]")) && !(await verAc('[data-c="nacimiento"]')) && !(await verAc('[data-c="sexo"]'))
      && !(await verAc('[data-c="nacionalidad"]')) && !(await verAc('[data-c="emer_nombre"]')) && !(await verAc("[data-plegable-condicion]")));
    cierto("sí el nombre, el documento, el correo, el teléfono y a quién acompaña (opcional)", await verAc('[data-c="documento"]') && await verAc('[data-c="correo"]')
      && await verAc('[data-c="telefono"]') && await verAc('[data-c="visita"]'));
    // Al acompañante no se le pide foto, ni opcional (pedido del dueño, 5/12/2026).
    cierto("al acompañante no se le pide foto, ni opcional", !(await verAc("[data-caja-foto]")) && !(await verAc("[data-tomar-foto]")));
    cierto("sin acompañar a un atleta que se hospede, no se le ofrecen hospedaje ni alimentación", !(await verAc("[data-caja-hosp-alim]")));
    await llenar(ta, { nombre: "Rosa", apellidos: "Vega Mora", documento: "1-3333-4444", correo: "rosa@ejemplo.com", telefono: "+506 8888 1111", visita: "Ana Mora Solís" });
    await ta.locator('[data-c="visita_hospeda"]').check();
    cierto("si acompaña a un atleta que se hospeda en el Estadio, sí puede pedir hospedaje y alimentación", await verAc("[data-caja-hosp-alim]"));
    await ta.locator('[data-c="visita_hospeda"]').uncheck();
    await sa.p.check("#acepta-reglamento"); await sa.p.check("#acepta-seguro"); await sa.p.check("#acepta-datos");
    await sa.p.click("#revisar");
    await sa.p.waitForSelector("#resumen:not(.hidden)", { timeout: 15000 });
    cierto("pasa a la revisión sin foto, y el resumen dice a quién acompaña", /Acompaña a.*Ana Mora Solís/.test(await sa.p.textContent("#resumen-personas")), await sa.p.textContent("#msg"));
    await sa.p.check("#confirmo");
    await sa.p.click("#enviar");
    await sa.p.waitForSelector("#listo:not(.hidden)", { timeout: 10000 });
    const xa = sa.anotado.enviado.personas[0];
    cierto("se manda solo lo necesario: sin foto, sin nacimiento ni emergencia, con a quién acompaña", xa.rol === "acompanante" && xa.foto === null && !xa.nacimiento && xa.emergencia === null
      && xa.visita === "Ana Mora Solís" && xa.visita_hospeda === false && xa.hospedaje === false && xa.documento === "1-3333-4444" && xa.documento_tipo === "cedula"
      && !sa.anotado.subidos.some((x) => /\/foto\//.test(x)), xa);
    igual("sin errores en la inscripción del acompañante", sa.anotado.errores, []);
    await sa.p.close();

    /* ----- Solo el parqueo: nombre, teléfono, correo, días y placas; paga y listo ----- */
    const sp = await abrir(PARQ);
    await sp.p.locator("#opcion-solo-parqueo").waitFor({ state: "visible", timeout: 8000 });
    await sp.p.check('input[name="modo"][value="parqueo"]');
    const tp = tarjeta(sp.p, 0);
    const verSp = async (sel) => sp.p.locator(sel).first().evaluate((x) => x.checkVisibility());
    cierto("«Solo el parqueo» va en una sola página, sin los pasos", !(await verSp("#pasos")) && await verSp("#caja-pago") && await verSp('[data-c="nombre"]'));
    cierto("pide solo nombre, teléfono y correo: ni documento, ni foto, ni FIDE, ni de dónde viene, ni hospedaje ni alimentación",
      await verSp('[data-c="telefono"]') && await verSp('[data-c="correo"]') && !(await verSp('[data-c="documento"]')) && !(await verSp("[data-foto]"))
      && !(await verSp("[data-bloque-fide]")) && !(await tp.locator('[aria-label="¿De dónde viene?"]').evaluate((x) => x.checkVisibility())) && !(await verSp("[data-caja-hosp-alim]")) && !(await verSp("[data-bloque-torneos]")));
    cierto("y el parqueo ya pedido: los días y las placas a la vista", await verSp("[data-parqueo-dia]") && await verSp('[data-c="placa"]') && await verSp('[data-c="placa2"]') && !(await verSp('[data-c="parqueo"]')));
    cierto("la casilla de los datos le dice para qué son los suyos (el parqueo), no lo del ID FIDE", /apartar mi espacio en el parqueo/.test(await sp.p.locator("#acepta-datos-texto [data-solo-parqueo]").innerText())
      && !(await sp.p.locator("#acepta-datos-texto [data-no-parqueo]").evaluate((x) => x.checkVisibility())));
    cierto("de las casillas del final, la de las condiciones del parqueo y la de los datos", await verSp("#acepta-parqueo") && await verSp("#acepta-datos")
      && !(await verSp("#acepta-reglamento")) && !(await verSp("#acepta-seguro")));
    cierto("las condiciones dicen que cuide sus pertenencias y que la organización no responde por robos, pérdidas ni daños",
      /Cuido mis pertenencias/.test(await sp.p.textContent("[data-solo-parqueo] label")) && /no lo custodia ni lo vigila/.test(await sp.p.textContent("#acepta-parqueo-texto"))
      && /robos, pérdidas o daños al vehículo/.test(await sp.p.textContent("#acepta-parqueo-texto")));
    cierto("el teléfono de quien no dice de dónde viene trae el código de Costa Rica, y se puede buscar otro", /Costa Rica \(\+506\)/.test(await tp.locator('[data-c="tel_pais"]').inputValue()));
    await llenar(tp, { nombre: "Marta", apellidos: "Quesada Solís", correo: "marta@ejemplo.com", telefono: "8888 2222", placa: "xyz-111" });
    await tp.locator('[data-parqueo-dia][value="2026-12-29"]').check();
    await tp.locator('[data-parqueo-dia][value="2026-12-30"]').check();
    cierto("el total, en colones y exacto: 2 días a ₡1 500 = ₡3 000", /Total: ₡3\s?000(?!\d)/.test(await sp.p.textContent("#total")) && !/\$\d/.test(await sp.p.textContent("#total")), await sp.p.textContent("#total"));
    await sp.p.check('input[name="metodo"][value="sinpe"]');
    cierto("y por SINPE se paga exacto: ₡3 000", /₡3\s?000/.test(await sp.p.textContent("#datos-metodo")) && !/₡2\s?999/.test(await sp.p.textContent("#total")), await sp.p.textContent("#datos-metodo"));
    await sp.p.setInputFiles("#comprobante", path.join(RAIZ, "img", "fca-logo.png")); await sp.p.fill("#pago_fecha", "2026-11-27"); await sp.p.fill("#pago_hora", "14:30");
    await sp.p.click("#revisar");
    // Un teléfono de Costa Rica tiene 8 números.
    await tp.locator('[data-c="telefono"]').fill("8888 222");
    await sp.p.click("#revisar");
    cierto("un teléfono de Costa Rica con 7 números no pasa: tiene que tener 8", /Un teléfono de Costa Rica tiene 8 números/.test(await sp.p.textContent("#errores-lista")), await sp.p.textContent("#errores-lista"));
    await tp.locator('[data-c="telefono"]').fill("8888 2222");
    // La hora es opcional y la fecha arranca en hoy (6/12/2026); sin fecha no avanza.
    await sp.p.fill("#pago_hora", "");
    await sp.p.fill("#pago_fecha", "");
    await sp.p.click("#revisar");
    const errSinFecha = await sp.p.textContent("#errores-lista");
    cierto("sin la fecha del depósito no avanza, y sin la hora sí (es opcional)", /Falta la fecha del depósito/.test(errSinFecha) && !/hora del depósito/.test(errSinFecha), errSinFecha);
    await sp.p.fill("#pago_fecha", "2026-11-27");
    await sp.p.click("#revisar");
    cierto("sin aceptar las condiciones del parqueo ni los datos no avanza, y dice las dos", /aceptar el uso de los datos/.test(await sp.p.textContent("#errores-lista"))
      && /aceptar las condiciones del parqueo/.test(await sp.p.textContent("#errores-lista")), await sp.p.textContent("#errores-lista"));
    await sp.p.check("#acepta-datos");
    await sp.p.click("#revisar");
    cierto("con los datos pero sin las condiciones del parqueo, tampoco", /aceptar las condiciones del parqueo/.test(await sp.p.textContent("#errores-lista")), await sp.p.textContent("#errores-lista"));
    await sp.p.check("#acepta-parqueo");
    await sp.p.click("#revisar");
    await sp.p.waitForSelector("#resumen:not(.hidden)", { timeout: 15000 });
    cierto("pasa a la revisión, sin gafete", (await sp.p.locator("#resumen-personas canvas").count()) === 0 || !(await sp.p.locator("#resumen-personas canvas").first().evaluate((c) => c.width > 100)), await sp.p.textContent("#msg"));
    await sp.p.check("#confirmo");
    await sp.p.click("#enviar");
    await sp.p.waitForSelector("#listo:not(.hidden)", { timeout: 10000 });
    const ep = sp.anotado.enviado, xpq = ep.personas[0];
    cierto("se manda en el modo «parqueo»: el teléfono con su código, sin documento, sin la hora del pago (no se llenó), con días y placa, los datos y las condiciones del parqueo (como acepta_seguro)",
      ep.modo === "parqueo" && xpq.rol === "parqueo" && xpq.telefono === "+506 8888 2222" && xpq.documento === "" && xpq.foto === null && xpq.parqueo === true
      && xpq.placa === "XYZ111" && JSON.stringify(xpq.parqueo_dias) === '["2026-12-29","2026-12-30"]' && ep.acepta_datos === true && ep.acepta_reglamento === false
      && ep.acepta_seguro === true && ep.pago_metodo === "sinpe" && ep.pago_fecha === "2026-11-27" && !("pago_hora" in ep) && !sp.anotado.subidos.some((x) => /\/foto\//.test(x)), ep);
    cierto("y al terminar, no ofrece gafetes: dice que el espacio queda apartado al verificarse el pago", !(await verSp("#bajar-gafete")) && /tu espacio queda apartado esos días/.test(await sp.p.textContent("#listo-pago")));
    igual("sin errores al comprar solo el parqueo", sp.anotado.errores, []);
    await sp.p.close();

    /* ----- Los códigos de descuento sirven para lo que digan: el parqueo, la alimentación, la inscripción ----- */
    console.log("   Los códigos para el parqueo y la alimentación");
    const cp = await abrir(PARQ);
    const CODIGOS = { "MET-PRQ1-AAAA": [100, ["parqueo"]], "MET-PRQ5-AAAA": [50, ["alimentacion", "parqueo"]], "MET-INS1-AAAA": [100, ["inscripcion"]],
      "MET-MIX3-AAAA": [100, ["inscripcion", "parqueo"], { inscripcion: 30, parqueo: 40 }] };
    await cp.p.route("**/rest/v1/rpc/metropolitano_codigo_ver", (r) => { const k = JSON.parse(r.request().postData()).p_codigo, c = CODIGOS[k];
      r.fulfill({ contentType: "application/json", body: JSON.stringify(c ? { ok: true, codigo: k, porcentaje: c[0], aplica: c[1], porcentajes: c[2] } : { ok: false, error: "Ese código no existe, ya se usó o fue anulado." }) }); });
    await cp.p.locator("#opcion-solo-parqueo").waitFor({ state: "visible", timeout: 8000 });
    await cp.p.check('input[name="modo"][value="parqueo"]');
    const tc = tarjeta(cp.p, 0);
    await llenar(tc, { nombre: "Rocío", apellidos: "Vargas Mora", correo: "rocio@ejemplo.com", telefono: "8888 3333", placa: "abc-222" });
    await tc.locator('[data-parqueo-dia][value="2026-12-29"]').check();
    await tc.locator('[data-parqueo-dia][value="2026-12-30"]').check();
    const aplicar = async (cod, texto) => {
      if (await tc.locator("[data-codigo-estado] button").count()) await tc.locator("[data-codigo-estado] button").click();
      await tc.locator("[data-codigo-entrada]").fill(cod);
      await tc.locator("[data-codigo-aplicar]").click();
      await tc.locator("[data-codigo-estado]").filter({ hasText: texto }).waitFor({ timeout: 5000 });
    };
    await tc.locator("[data-plegable-codigo] > summary").click();
    cierto("quien compra solo el parqueo también ve la casilla del código", await tc.locator("[data-codigo-entrada]").evaluate((x) => x.checkVisibility()));
    await aplicar("met-ins1-aaaa", "la inscripción no tiene costo");
    await cp.p.check("#acepta-datos"); await cp.p.check("#acepta-parqueo");
    await cp.p.click("#revisar");
    cierto("un código solo de la inscripción no le sirve a quien no se inscribe: lo dice y no avanza",
      /no le descuenta nada a lo que pide esta persona: es para la inscripción/.test(await cp.p.textContent("#errores-lista")) && /Total: ₡3\s?000/.test(await cp.p.textContent("#total")), await cp.p.textContent("#errores-lista"));
    await aplicar("met-prq5-aaaa", "50 % de descuento en la alimentación y el parqueo");
    cierto("un código del 50 % del parqueo deja el total en la mitad, exacto en colones: ₡1 500", /Total: ₡1\s?500(?!\d)/.test(await cp.p.textContent("#total"))
      && /Código de descuento \(−50 %\)/.test(await cp.p.textContent("#total")) && await cp.p.locator("#con-pago").isVisible(), await cp.p.textContent("#total"));
    await aplicar("met-mix3-aaaa", "40 % de descuento en el parqueo y 30 % de descuento en la inscripción");
    cierto("un código con un porcentaje en cada cosa baja en el parqueo SU porcentaje (40 %): ₡1 800", /Total: ₡1\s?800(?!\d)/.test(await cp.p.textContent("#total"))
      && /Código de descuento \(40 % de descuento en el parqueo y 30 % de descuento en la inscripción\)/.test(await cp.p.textContent("#total")), await cp.p.textContent("#total"));
    await aplicar("met-prq1-aaaa", "sin costo en el parqueo");
    cierto("con un código del 100 % del parqueo no hay nada que pagar y no se pregunta nada del pago",
      /Total: sin costo/.test(await cp.p.textContent("#total")) && !(await cp.p.locator("#con-pago").isVisible()) && !(await cp.p.locator("#metodos").isVisible())
      && /Confirmar: no hay nada que pagar/.test(await cp.p.textContent("#caja-pago legend")), await cp.p.textContent("#caja-pago legend"));
    await cp.p.click("#revisar");
    await cp.p.waitForSelector("#resumen:not(.hidden)", { timeout: 15000 });
    cierto("el resumen dice para qué fue el código", /MET-PRQ1-AAAA: sin costo en el parqueo/.test(await cp.p.textContent("#resumen")), await cp.p.textContent("#resumen"));
    await cp.p.check("#confirmo");
    await cp.p.click("#enviar");
    await cp.p.waitForSelector("#listo:not(.hidden)", { timeout: 10000 });
    const ec = cp.anotado.enviado;
    cierto("y se manda sin método ni comprobante, con el código en la persona", ec.pago_metodo === null && !ec.comprobante && ec.personas[0].codigo === "MET-PRQ1-AAAA"
      && !cp.anotado.subidos.some((x) => /comprobante\//.test(x)), ec);
    igual("sin errores con los códigos del parqueo", cp.anotado.errores, []);
    await cp.p.close();

    /* ----- Un grupo: el delegado, una jugadora y un entrenador ----- */
    console.log("   La inscripción de grupo");
    const g = await abrir();
    await g.p.check('input[name="modo"][value="grupo"]');
    await g.p.waitForFunction(() => document.querySelector("#personas > section [data-rol]") && document.querySelector("#personas > section [data-rol]").value === "delegado");
    cierto("en grupo, la primera tarjeta es la del delegado y aparece «Agregar»", await g.p.isVisible("#caja-grupo") && await g.p.isVisible("#agregar"));
    await g.p.fill("#delegacion", "Club Ajedrez Heredia");
    const d = tarjeta(g.p, 0);
    cierto("de Costa Rica no se pide el viaje, sino la provincia y el cantón", !(await d.locator('[data-c="llegada"]').isVisible()) && !(await d.locator('[data-c="vuelo"]').isVisible())
      && await d.locator('[data-c="provincia"]').isVisible() && await d.locator('[data-c="canton"]').isVisible());
    await d.locator('[data-c="provincia"]').selectOption("Heredia");
    igual("el cantón se elige de los de su provincia", (await d.locator('[data-c="canton"] option').allTextContents()).slice(0, 3), ["Elige el cantón…", "Heredia", "Barva"]);
    await d.locator('[data-c="canton"]').selectOption("Barva");
    await llenar(d, { nombre: "Carlos", apellidos: "Rojas Vega", nacimiento: "1980-03-03", sexo: "m", documento: "4-0123-0456", correo: "carlos@ejemplo.com", telefono: "+506 7000 0000" });
    // En un grupo no se pide ningún contacto de emergencia, tampoco al delegado: es él (pedido del dueño, 5/12/2026).
    cierto("al delegado tampoco se le pide contacto de emergencia: en un grupo la caja ni sale", !(await d.locator("[data-caja-emergencia]").isVisible())
      && !(await d.locator('[data-c="emer_nombre"]').isVisible()));
    await d.locator('input[name="p2-hosp"][value="si"]').check();
    await d.locator("[data-plegable-comidas] > summary").click();
    await d.locator('[data-alim][value="si"]').check();
    await d.locator('[data-celda="2026-12-27|almuerzo"]').check();
    await d.locator("[data-foto]").setInputFiles(FOTO);
    await g.p.click('[data-agregar="jugador"]');
    await g.p.click('[data-agregar="entrenador"]');
    igual("se agregaron dos personas", await g.p.locator("#personas > section").count(), 3);
    const j = tarjeta(g.p, 1), en = tarjeta(g.p, 2);
    // Al agregar, las demás se pliegan, y cada una dice en su título si le falta algo.
    cierto("al agregar a alguien, las tarjetas de antes se pliegan y se ve la nueva", !(await d.locator('[data-c="nombre"]').isVisible()) && !(await j.locator('[data-c="nombre"]').isVisible())
      && await en.locator('[data-c="nombre"]').isVisible() && (await d.locator("[data-plegar]").getAttribute("aria-expanded")) === "false");
    cierto("cada tarjeta dice en su título cuánto le falta", /^Falta/.test(await j.locator("[data-estado]").textContent()) && /^Falta/.test(await d.locator("[data-estado]").textContent()), [await d.locator("[data-estado]").textContent()]);
    await j.locator("[data-plegar]").click();
    await d.locator("[data-plegar]").click();
    cierto("a cada persona nueva se le copia de dónde viene, el hospedaje y las comidas del delegado",
      (await j.locator('[data-c="provincia"]').inputValue()) === "Heredia" && (await j.locator('[data-c="canton"]').inputValue()) === "Barva" && await j.locator('input[name="p3-hosp"][value="si"]').isChecked()
      && await j.locator('[data-celda="2026-12-27|almuerzo"]').isChecked() && await j.locator('[data-alim][value="si"]').isChecked());
    cierto("y la emergencia la atiende el delegado: a la persona del grupo no le sale la caja de la emergencia", !(await j.locator("[data-caja-emergencia]").isVisible())
      && !(await j.locator('[data-c="emer_nombre"]').isVisible()));
    // El correo y el teléfono del integrante, plegados tras un botón (6/12/2026).
    cierto("el correo de un integrante es opcional: plegado tras «+ Agregar su correo y teléfono»", await j.locator("[data-mostrar-contacto]").isVisible() && !(await j.locator('[data-c="correo"]').isVisible()));
    await j.locator("[data-mostrar-contacto]").click();
    cierto("y al tocarlo salen, con la nota de que son opcionales", await j.locator('[data-c="correo"]').isVisible() && await j.locator("[data-nota-contacto]").isVisible() && !(await j.locator("[data-mostrar-contacto]").isVisible()));
    // Lo que es igual al delegado no se repite: un resumen que lo sigue (6/12/2026).
    cierto("al integrante no se le vuelve a preguntar de dónde viene, la nacionalidad, el documento ni la provincia: lo dice el resumen",
      await j.locator("[data-igual-grupo]").isVisible() && !(await j.locator('input[name="p3-origen"][value="cr"]').isVisible()) && !(await j.locator('[data-c="nacionalidad"]').isVisible())
      && !(await j.locator('[data-c="documento_tipo"]').isVisible()) && !(await j.locator('[data-c="provincia"]').isVisible()) && /De Costa Rica.*Heredia, Barva/.test(await j.locator("[data-igual-resumen]").textContent()),
      await j.locator("[data-igual-resumen]").textContent());
    await d.locator('[data-c="club"]').fill("Club Barva");
    cierto("y sigue al delegado: lo que él cambia, cambia en el integrante", (await j.locator('[data-c="club"]').inputValue()) === "Club Barva" && /Club Barva/.test(await j.locator("[data-igual-resumen]").textContent()));
    await j.locator("[data-igual-cambiar]").click();
    cierto("«Cambiar para esta persona» abre sus campos, con lo del delegado", await j.locator('[data-c="club"]').isVisible() && (await j.locator('[data-c="club"]').inputValue()) === "Club Barva"
      && !(await j.locator("[data-igual-grupo]").isVisible()) && await j.locator("[data-igual-usar]").isVisible());
    await j.locator('[data-c="club"]').fill("Colegio de Barva");
    await d.locator('[data-c="club"]').fill("Club Heredia");
    cierto("y entonces ya no sigue al delegado", (await j.locator('[data-c="club"]').inputValue()) === "Colegio de Barva");
    await j.locator("[data-igual-usar]").click();
    cierto("«Usar lo mismo que el delegado» lo vuelve a resumir y a seguir", (await j.locator('[data-c="club"]').inputValue()) === "Club Heredia" && await j.locator("[data-igual-grupo]").isVisible());
    await j.locator('[data-c="nombre"]').fill("Andrea");
    await j.locator('[data-c="apellidos"]').fill("Mora Solis");
    await j.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 });   // Andrea, sin Elo: B
    // Con su ID FIDE, a la jugadora del grupo no se le pide documento (5/12/2026): no se escribe.
    await llenar(j, { nacimiento: "1990-07-07", sexo: "f" });
    // Menor en un grupo: el responsable es el delegado o encargado; la caja ni sale (5/12/2026).
    await llenar(j, { nacimiento: "2010-07-07" });
    cierto("al menor de un grupo no se le pide responsable: es el delegado (la caja no sale)", !(await j.locator("[data-caja-responsable]").isVisible())
      && !(await j.locator('[data-c="resp_nombre"]').isVisible()));
    await llenar(j, { nacimiento: "1990-07-07" });
    await j.locator('input[name="p3-clasico"][value="B"]').check();
    await j.locator("[data-foto]").setInputFiles(FOTO);
    cierto("al entrenador solo se le pide lo necesario: ni ID FIDE, ni nacimiento, ni sexo, ni emergencia; la foto es opcional", !(await en.locator("[data-bloque-fide]").isVisible())
      && !(await en.locator('[data-c="nacimiento"]').isVisible()) && !(await en.locator('[data-c="sexo"]').isVisible()) && !(await en.locator('[data-c="emer_nombre"]').isVisible())
      && await en.locator('[data-c="documento"]').isVisible() && await en.locator("[data-foto-opcional]").isVisible());
    await llenar(en, { nombre: "Pedro", apellidos: "Solano", documento: "2-3333-4444" });
    await en.locator("[data-foto]").setInputFiles(FOTO);
    cierto("el total del grupo suma solo a la jugadora", /₡20\s?700/.test(await g.p.textContent("#total")) && /entrenador: sin costo/.test(await g.p.textContent("#total")));
    // SICOP, solo en un grupo con delegado de Costa Rica: sin comprobante ni factura, solo la institución (5/12/2026).
    const radioSicop = g.p.locator('input[name="metodo"][value="sicop"]');
    cierto("en un grupo con delegado de Costa Rica se ofrece pagar por SICOP", await radioSicop.isVisible());
    await radioSicop.check();
    cierto("por SICOP se pide solo la institución: ni comprobante, ni fecha del pago, ni factura", await g.p.isVisible("#sicop_institucion")
      && !(await g.p.isVisible("#comprobante-boton")) && !(await g.p.isVisible("#pago_fecha")) && !(await g.p.isVisible("#quiere-factura"))
      && /Monto a tramitar por SICOP: ₡/.test(await g.p.textContent("#datos-metodo")), await g.p.textContent("#datos-metodo"));
    await g.p.check('input[name="metodo"][value="dolares"]');
    cierto("con otro método vuelven el comprobante y la factura", !(await g.p.isVisible("#sicop_institucion")) && await g.p.isVisible("#pago_fecha") && await g.p.isVisible("#quiere-factura"));
    await g.p.check("#quiere-factura");
    cierto("con factura se suma el IVA del 13 %", /IVA del 13 %.*\$5\.85/.test(await g.p.textContent("#total")) && /Total: \$50\.85/.test(await g.p.textContent("#total")), await g.p.textContent("#total"));
    await g.p.selectOption("#fac_tipo", "juridica");
    await g.p.fill("#fac_id", "3-002-291916"); await g.p.fill("#fac_nombre", "Club Ajedrez Heredia"); await g.p.fill("#fac_correo", "facturas@club.cr");
    await g.p.selectOption("#fac_provincia", "Heredia"); await g.p.selectOption("#fac_canton", "Heredia"); await g.p.selectOption("#fac_distrito", "Heredia");
    await g.p.setInputFiles("#comprobante", path.join(RAIZ, "img", "fca-logo.png")); await g.p.fill("#pago_fecha", "2026-11-27"); await g.p.fill("#pago_hora", "14:30");
    for (const t of [d, j, en]) if (await t.locator('[data-c="acepta_compartir"]').isVisible()) await t.locator('[data-c="acepta_compartir"]').check();
    for (const t of [d, j, en]) if (await t.locator('[data-c="acepta_hospedaje"]').isVisible()) await t.locator('[data-c="acepta_hospedaje"]').check();
    cierto("si todos son de Costa Rica, no se les pide seguro de viaje: la póliza del evento", !/seguro de viaje/.test(await g.p.textContent("#acepta-seguro-texto")) && /recomienda .*póliza de seguro.*No es obligatoria/.test(await g.p.textContent("#acepta-seguro-texto")) && !/Declaro que cada persona/.test(await g.p.textContent("#acepta-seguro-texto")));
    await g.p.check("#acepta-reglamento"); await g.p.check("#acepta-seguro"); await g.p.check("#acepta-datos");
    await g.p.waitForFunction(() => document.querySelectorAll("[data-foto-lista] img").length === 3);
    await g.p.click("#revisar");
    cierto("sin las otras señas, la factura no deja seguir y lo dice", /Factura: falta la dirección/.test(await g.p.textContent("#msg")), await g.p.textContent("#msg"));
    await g.p.fill("#fac_senas", "100 m norte del parque");
    await llenar(d, { documento: "4-0123-045" });
    await g.p.click("#revisar");
    cierto("la cédula de Costa Rica con 8 números no pasa: tiene que tener 9", /La cédula de Costa Rica tiene 9 números/.test(await g.p.textContent("#errores-lista")), await g.p.textContent("#errores-lista"));
    await llenar(d, { documento: "4-0123-0456" });
    await g.p.click("#revisar");
    await g.p.waitForSelector("#resumen:not(.hidden)", { timeout: 8000 }).catch(() => {});
    if (!(await g.p.isVisible("#resumen"))) cierto("el grupo pasa a la revisión", false, await g.p.textContent("#msg"));
    igual("el resumen del grupo da la bienvenida a todos", await g.p.textContent("#resumen-titulo"), "Bienvenidos al Torneo Metropolitano 2026");
    igual("hay un gafete por persona", await g.p.locator("#resumen-personas article").count(), 3);
    await g.p.check("#confirmo");
    await g.p.click("#enviar");
    await g.p.waitForSelector("#listo:not(.hidden)", { timeout: 15000 });
    const ge = g.anotado.enviado;
    cierto("se manda el grupo entero en un envío, con su delegado primero", ge && ge.modo === "grupo" && ge.delegacion === "Club Ajedrez Heredia" && ge.personas.length === 3
      && ge.personas[0].es_delegado === true && ge.personas[0].rol === "delegado" && ge.personas[0].provincia === "Heredia" && ge.personas[0].canton === "Barva" && ge.personas[0].viaje === null && ge.personas[1].rol === "jugador" && ge.personas[1].fide_id === "6400099" && ge.personas[1].documento === "" && ge.personas[1].documento_tipo === ""
      && JSON.stringify(ge.personas[1].torneos) === '["B"]' && ge.personas[2].rol === "entrenador" && ge.personas[2].sin_fide === true && ge.personas[2].federacion === null
      && ge.personas.every((x) => /^foto\//.test(x.foto)) && ge.pago_metodo === "dolares", ge);
    cierto("la emergencia del delegado es él mismo", ge && ge.personas[0].emergencia && ge.personas[0].emergencia.nombre === "Carlos Rojas Vega"
      && ge.personas[0].emergencia.telefono === "+506 7000 0000", ge && ge.personas[0].emergencia);
    cierto("y la emergencia de la jugadora va con el nombre y el teléfono del delegado", ge && ge.personas[1].emergencia && ge.personas[1].emergencia.nombre === "Carlos Rojas Vega"
      && ge.personas[1].emergencia.telefono === "+506 7000 0000" && ge.personas[1].emergencia.parentesco === "Delegado o encargado del grupo", ge && ge.personas[1].emergencia);
    cierto("y la factura va con los datos de Hacienda, la cédula sin guiones", ge && ge.factura && ge.factura.tipo === "juridica" && ge.factura.identificacion === "3002291916"
      && ge.factura.provincia === "Heredia" && ge.factura.distrito === "Heredia" && ge.factura.senas === "100 m norte del parque", ge && ge.factura);
    igual("se subieron tres fotos y un comprobante", g.anotado.subidos.map((x) => x.split("/").slice(-3, -2)[0]), ["foto", "foto", "foto", "comprobante"]);
    cierto("dice el código de cada uno", /MET-0012 — Carlos Rojas Vega/.test(await g.p.textContent("#listo-codigos")) && /MET-0014 — Pedro Solano/.test(await g.p.textContent("#listo-codigos")));
    // La inscripción en PDF (pedido del dueño, 29/11/2026): con la delegación, los códigos y la marca de agua; sin el enlace secreto.
    const [bajada] = await Promise.all([g.p.waitForEvent("download", { timeout: 15000 }), g.p.click("#bajar-inscripcion")]);
    const pdfIns = fs.readFileSync(await bajada.path()).toString("latin1");
    cierto("«Descargar la inscripción» baja un PDF con la delegación, cada código y el total, con la marca de agua y sin el enlace para corregir",
      pdfIns.startsWith("%PDF") && /Club Ajedrez Heredia/.test(pdfIns) && /MET-0012/.test(pdfIns) && /MET-0014/.test(pdfIns) && /50\.85/.test(pdfIns) && /\/SMask/.test(pdfIns) && !/#t=/.test(pdfIns)
      && /^Inscripcion Metropolitano 2026 - Club Ajedrez Heredia\.pdf$/.test(bajada.suggestedFilename()), bajada.suggestedFilename());
    const [dg] = await Promise.all([g.p.waitForEvent("download"), g.p.click("#bajar-gafete")]);
    const pdfg = fs.readFileSync(await dg.path()).toString("latin1");
    igual("los gafetes del grupo salen en un solo PDF (frente y dorso de cada uno)", (pdfg.match(/\/Type \/Page\b/g) || []).length, 6);
    igual("sin errores en la página del grupo", g.anotado.errores, []);


    /* ----- Por pasos y en inglés: los errores en su campo, el borrador y el idioma ----- */
    console.log("   Por pasos, en inglés y en francés");
    // Lo que quedó en español con otro idioma puesto: un texto que el idioma no
    // tocó y no está en su mapa (los datos de prueba, que son nombres, no cuentan).
    const enEspanol = (pg) => pg.evaluate(() => {
      const api = window.IdiomaPagina.actual, hechos = api.traducidos();
      const en = document.documentElement.lang === "en";
      const mapa = Object.assign({}, (en ? window.MetropolitanoEN : window.MetropolitanoFR).textos, (en ? window.InscripcionMetroEN : window.InscripcionMetroFR).textos);
      const datos = /Andrea|Mora|Solis|Pedro|Carlos|Rojas|Vega|Solano|San José|Escazú|Costa Rica|Heredia|Barva|MET-|fca-logo|@ejemplo/;
      const L = (t) => String(t || "").replace(/\s+/g, " ").trim();
      const sin = [];
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
      while ((n = w.nextNode())) {
        if (!n.parentElement || n.parentElement.closest("script, style, [data-no-traducir]")) continue;
        const t = L(n.nodeValue);
        if (t && /[a-záéíóúñ]/.test(t) && !hechos.has(n) && !Object.prototype.hasOwnProperty.call(mapa, t) && !datos.test(t)) sin.push(t);
      }
      document.querySelectorAll("[aria-label], [placeholder], [title], [alt]").forEach((el) => {
        if (el.closest("[data-no-traducir]")) return;
        ["aria-label", "placeholder", "title", "alt"].forEach((a) => { const v = L(el.getAttribute(a)); if (v && api.traducir(v) !== v) sin.push("@" + a + ": " + v); });
      });
      return [...new Set(sin)];
    });
    const ingles = await abrir(null, "?lang=en");
    const ip = ingles.p, it = tarjeta(ip, 0);
    igual("con ?lang=en la página sale en inglés", await ip.evaluate(() => document.documentElement.lang), "en");
    igual("por pasos: arranca en el primero", await ip.textContent("#paso-titulo"), "Step 1 of 4: Who registers");
    cierto("en el paso 1 se ve quién es, y no los torneos, la estadía ni el pago", await it.locator('[data-c="nombre"]').isVisible() && !(await it.locator("[data-bloque-torneos]").isVisible())
      && !(await it.locator('[data-c="provincia"]').isVisible()) && !(await ip.isVisible("#caja-pago")) && !(await ip.isVisible("#atras")));
    cierto("«Condición y accesibilidad» está al principio del paso 1, antes del nombre", await it.locator("[data-plegable-condicion] > summary").isVisible()
      && await it.evaluate((sec) => !!(sec.querySelector("[data-plegable-condicion]").compareDocumentPosition(sec.querySelector('[data-c="nombre"]')) & Node.DOCUMENT_POSITION_FOLLOWING)));
    cierto("de Costa Rica no se pregunta el país donde vive", !(await it.locator('[data-c="pais_residencia"]').isVisible()) && await it.locator('[data-c="nacionalidad"]').isVisible());
    cierto("y abajo, siempre a la vista, el total y «Siguiente»", await ip.isVisible("#barra") && /Total/.test(await ip.textContent("#barra-total")) && await ip.isVisible("#siguiente"));
    await ip.click("#ver-todo");
    cierto("«Ver todo en una página» junta los pasos", await ip.isVisible("#caja-pago") && await it.locator("[data-bloque-torneos]").isVisible() && !(await ip.isVisible("#siguiente")));
    await ip.click("#ver-todo");
    cierto("y «Ver por pasos» los vuelve a separar", !(await ip.isVisible("#caja-pago")) && await ip.isVisible("#siguiente"));
    await ip.click("#siguiente");
    cierto("«Siguiente» con lo del paso a medias no avanza: dice todo lo que falta, junto", (await ip.textContent("#paso-titulo")).startsWith("Step 1") && await ip.isVisible("#errores")
      && (await ip.locator("#errores-lista li").count()) >= 5 && /The full name is missing\./.test(await ip.textContent("#errores-lista")));
    cierto("y cada campo dice lo suyo debajo, marcado para el lector de pantalla", await it.locator('[data-c="sexo"]').getAttribute("aria-invalid") === "true"
      && /The sex is missing\./.test(await ip.textContent("#" + await it.locator('[data-c="sexo"]').getAttribute("aria-describedby").then((x) => x.split(" ").pop()))));
    const cuantosAntes = await ip.locator("#errores-lista li").count();
    await it.locator('[data-c="sexo"]').selectOption("f");
    cierto("al corregirlo, su frase se va, y también de la lista de arriba", (await ip.locator("#errores-lista li").count()) === cuantosAntes - 1 && (await it.locator('[data-c="sexo"]').getAttribute("aria-invalid")) === null);
    await ip.locator("#errores-lista button").first().click();
    cierto("cada cosa de la lista lleva a su campo", await ip.evaluate(() => document.activeElement && document.activeElement.matches("#personas input, #personas select")));
    await it.locator('[data-c="nombre"]').fill("Andrea"); await it.locator('[data-c="apellidos"]').fill("Mora Solis");
    await it.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 }).catch(() => {});
    await ip.waitForFunction(() => /6400099/.test(document.querySelector("[data-estado-nombre]").textContent), null, { timeout: 8000 });
    await llenar(it, { nacimiento: "1990-07-07", correo: "andrea@ejemplo.com", telefono: "+506 8888 0000", emer_nombre: "Carlos Rojas", emer_telefono: "88887777" });
    await it.locator("[data-foto]").setInputFiles(FOTO);
    await ip.waitForFunction(() => document.querySelectorAll("[data-foto-lista] img").length === 1);
    igual("en inglés, nada del paso 1 queda en español", await enEspanol(ip), []);
    await ip.click("#siguiente");
    igual("con el paso completo, «Siguiente» lleva al de los torneos", await ip.textContent("#paso-titulo"), "Step 2 of 4: Tournaments");
    cierto("donde ya no se ve lo del paso 1, y sí «Atrás»", !(await it.locator('[data-c="nombre"]').isVisible()) && await it.locator("[data-bloque-torneos]").isVisible() && await ip.isVisible("#atras"));
    cierto("sin Elo y nacida en 1990: el B, elegido solo", await it.locator('input[name="p1-clasico"][value="B"]').isChecked());
    igual("en inglés, nada de los torneos queda en español", await enEspanol(ip), []);
    await ip.click("#siguiente");
    // Sin responder la alimentación (llenar() la deja en «No»): sin hospedaje es opcional.
    await it.evaluate((sec) => sec.querySelectorAll("[data-alim]").forEach((r) => { r.checked = false; r.dispatchEvent(new Event("change", { bubbles: true })); }));
    await ip.click("#siguiente");
    // La provincia, el cantón y la alimentación (sin hospedaje) son opcionales (6/12/2026).
    cierto("en la estadía, sin la provincia ni la alimentación igual avanza (son opcionales)", (await ip.textContent("#paso-titulo")).startsWith("Step 4"), await ip.textContent("#paso-titulo"));
    await ip.click("#atras");
    cierto("la alimentación sin hospedaje dice que es opcional", /\(optional\)/.test(await it.locator("[data-resumen-comidas]").textContent()) && !(await it.locator("[data-ast-alim]").isVisible()),
      [await it.locator("[data-resumen-comidas]").textContent(), await it.locator("[data-ast-alim]").isVisible()]);
    await it.locator('[data-c="provincia"]').selectOption("San José");
    await ip.click("#siguiente");
    cierto("con la provincia y sin el cantón, no avanza", (await ip.textContent("#paso-titulo")).startsWith("Step 3") && /canton of residence/.test(await ip.textContent("#errores-lista")), await ip.textContent("#errores-lista"));
    await it.locator('[data-c="provincia"]').selectOption("San José"); await it.locator('[data-c="canton"]').selectOption("Escazú");
    await it.locator('input[name="p1-hosp"][value="si"]').check();
    cierto("las condiciones del hospedaje, en inglés", /The door closes at 10:30 p\.m\./.test(await it.locator("[data-condiciones-texto]").textContent())
      && /I have read and accept the conditions of the lodging/.test(await it.locator("[data-acepto-hospedaje]").textContent()));
    await it.locator('[data-c="acepta_compartir"]').check(); await it.locator('[data-c="acepta_hospedaje"]').check();
    igual("en inglés, nada de la estadía queda en español", await enEspanol(ip), []);
    await ip.click("#siguiente");
    cierto("con hospedaje, la alimentación sí se responde", (await ip.textContent("#paso-titulo")).startsWith("Step 3") && /\(Answer needed\)/.test(await it.locator("[data-resumen-comidas]").textContent()),
      await it.locator("[data-resumen-comidas]").textContent());
    await it.evaluate((sec) => { const r = sec.querySelector('[data-alim][value="no"]'); r.checked = true; r.dispatchEvent(new Event("change", { bubbles: true })); });
    await ip.click("#siguiente");
    igual("después, el pago y confirmar, en el mismo paso", await ip.textContent("#paso-titulo"), "Step 4 of 4: Payment and confirmation");
    await ip.check('input[name="metodo"][value="sinpe"]');
    await ip.setInputFiles("#comprobante", path.join(RAIZ, "img", "fca-logo.png")); await ip.fill("#pago_fecha", "2026-11-27"); await ip.fill("#pago_hora", "14:30");
    await ip.check("#quiere-factura");
    igual("en inglés, nada del pago queda en español", await enEspanol(ip), []);
    cierto("los datos opcionales de la factura vienen plegados", !(await ip.isVisible("#fac_comercial")) && await ip.isVisible("#fac_correo"));
    await ip.uncheck("#quiere-factura");
    cierto("y en el mismo paso, confirmar: el seguro corto en la casilla, con su texto entero plegado", (await ip.textContent("#paso-titulo")).startsWith("Step 4")
      && await ip.isVisible("#acepta-seguro") && !(await ip.isVisible("#acepta-seguro-texto")) && /recommend .*not mandatory/.test(await ip.textContent("#acepta-seguro-texto")));
    await ip.check("#acepta-reglamento"); await ip.check("#acepta-seguro"); await ip.check("#acepta-datos");
    await ip.waitForTimeout(600);
    cierto("lo llenado se guarda en el aparato, sin las fotos", await ip.evaluate(() => { const b = JSON.parse(localStorage.getItem("metro_borrador_v1") || "null");
      return !!b && b.personas[0].campos.nombre === "Andrea" && !/blob:|data:image/.test(JSON.stringify(b)) && !("acepta_hospedaje" in b.personas[0].campos); }));
    await ip.click("#revisar");
    await ip.waitForSelector("#resumen:not(.hidden)", { timeout: 8000 }).catch(() => {});
    igual("el resumen, en inglés", await ip.textContent("#resumen-titulo"), "Welcome to the Metropolitano Tournament 2026");
    igual("en inglés, nada del resumen queda en español", await enEspanol(ip), []);
    await ip.check("#confirmo");
    await ip.click("#enviar");
    await ip.waitForSelector("#listo:not(.hidden)", { timeout: 15000 });
    igual("lo que se manda va en español, como lo guarda la base", ingles.anotado.enviado.personas[0].torneos, ["B"]);
    igual("en inglés, nada de la confirmación queda en español", await enEspanol(ip), []);
    cierto("y al mandarla, el borrador se borra", await ip.evaluate(() => localStorage.getItem("metro_borrador_v1") === null));
    igual("sin errores en la página en inglés", ingles.anotado.errores, []);

    // El borrador: al volver, se ofrece seguir donde quedó (en un aparato aparte).
    const ctxB = await nav.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: "block" });
    const b1 = await abrir(null, "?todo=1", ctxB);
    await b1.p.check('input[name="modo"][value="grupo"]');
    await b1.p.fill("#delegacion", "Club Ajedrez Heredia");
    await b1.p.click('[data-agregar="acompanante"]');
    await tarjeta(b1.p, 1).locator('[data-c="nombre"]').fill("Pedro");
    await tarjeta(b1.p, 1).locator('[data-c="apellidos"]').fill("Solano");
    await b1.p.waitForTimeout(700);
    await b1.p.close();
    const b2 = await abrir(null, "?todo=1", ctxB);
    cierto("al volver, ofrece seguir donde quedó", await b2.p.isVisible("#borrador") && /Club Ajedrez Heredia.*2 personas/.test(await b2.p.textContent("#borrador-texto"))
      && /fotos/.test(await b2.p.textContent("#borrador-texto")));
    await b2.p.click("#borrador-seguir");
    cierto("y «Seguir donde quedé» vuelve a poner todo", (await b2.p.inputValue("#delegacion")) === "Club Ajedrez Heredia" && (await b2.p.locator("#personas > section").count()) === 2
      && (await tarjeta(b2.p, 1).locator("[data-rol]").inputValue()) === "acompanante" && (await tarjeta(b2.p, 1).locator('[data-c="apellidos"]').inputValue()) === "Solano"
      && !(await b2.p.isVisible("#borrador")));
    await b2.p.close();
    const b3 = await abrir(null, "?todo=1", ctxB);
    await b3.p.click("#borrador-nuevo");
    cierto("«Empezar de nuevo» lo borra", !(await b3.p.isVisible("#borrador")) && await b3.p.evaluate(() => localStorage.getItem("metro_borrador_v1") === null)
      && (await b3.p.locator("#personas > section").count()) === 1);
    await ctxB.close();

    // Agregar personas a un grupo ya enviado (pedido del dueño, 29/11/2026): con #agregar=, sin tarjeta de delegado.
    console.log("   Agregar personas a un grupo ya enviado");
    const TOKA = "ab".repeat(32);
    const miaG = { ok: true, grupo: true, puede_corregir: true, delegacion: "Club Ajedrez Heredia", delegado: { nombre: "Carlos", apellidos: "Rojas Vega", telefono: "+506 7000 0000", sexo: "m" }, personas: [], pago: {} };
    const ag = await abrir(null, "?todo=1#agregar=" + TOKA, null, null, null, miaG);
    await ag.p.waitForFunction(() => !document.getElementById("modo-opciones").checkVisibility(), null, { timeout: 8000 });
    const a0 = tarjeta(ag.p, 0);
    cierto("con el enlace del grupo, el formulario agrega a esa delegación: sin elegir el modo, la delegación fija y sin tarjeta de delegado",
      /Agregas personas a la delegación Club Ajedrez Heredia \(delegado: Carlos Rojas Vega\)/.test(await ag.p.textContent("#aviso-agregar"))
      && (await ag.p.inputValue("#delegacion")) === "Club Ajedrez Heredia" && await ag.p.locator("#delegacion").evaluate((x) => x.readOnly)
      && (await a0.locator("[data-rol]").inputValue()) === "jugador" && await ag.p.isVisible("#agregar") && !(await ag.p.isVisible("#caja-grupo-texto")), await ag.p.textContent("#aviso-agregar"));
    cierto("y la emergencia es la del delegado de antes (la caja no sale)", !(await a0.locator("[data-caja-emergencia]").isVisible()) && !(await a0.locator('[data-c="emer_nombre"]').isVisible()));
    await a0.locator('[data-c="nombre"]').fill("Andrea");
    await a0.locator('[data-c="apellidos"]').fill("Mora Solis");
    await a0.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 });
    await llenar(a0, { nacimiento: "1990-07-07", sexo: "f" });   // con ID FIDE en un grupo: sin documento
    await a0.locator('[data-c="provincia"]').selectOption("Heredia"); await a0.locator('[data-c="canton"]').selectOption("Barva");
    await a0.locator('input[name$="-clasico"][value="B"]').check();
    await a0.locator("[data-foto]").setInputFiles(FOTO);
    cierto("al agregar a un grupo cuyo delegado no se sabe de Costa Rica, no se ofrece SICOP", !(await ag.p.locator('input[name="metodo"][value="sicop"]').isVisible()));
    await ag.p.check('input[name="metodo"][value="dolares"]');
    await ag.p.setInputFiles("#comprobante", path.join(RAIZ, "img", "fca-logo.png")); await ag.p.fill("#pago_fecha", "2026-11-28"); await ag.p.fill("#pago_hora", "09:15");
    await ag.p.check("#acepta-reglamento"); await ag.p.check("#acepta-seguro"); await ag.p.check("#acepta-datos");
    await ag.p.waitForFunction(() => document.querySelectorAll("[data-foto-lista] img").length === 1);
    await ag.p.click("#revisar");
    await ag.p.waitForSelector("#resumen:not(.hidden)", { timeout: 8000 }).catch(() => {});
    if (!(await ag.p.isVisible("#resumen"))) cierto("lo agregado pasa a la revisión", false, await ag.p.textContent("#msg"));
    await ag.p.check("#confirmo");
    await ag.p.click("#enviar");
    await ag.p.waitForSelector("#listo:not(.hidden)", { timeout: 15000 });
    const ae = ag.anotado.enviado;
    cierto("se manda con el enlace del grupo (agregar_a), sin delegado, y la emergencia es la del delegado de antes",
      ae && ae.agregar_a === TOKA && ae.modo === "grupo" && ae.delegacion === "Club Ajedrez Heredia" && ae.personas.length === 1 && ae.personas[0].es_delegado === false
      && ae.personas[0].emergencia && ae.personas[0].emergencia.nombre === "Carlos Rojas Vega" && ae.personas[0].emergencia.telefono === "+506 7000 0000", ae && { a: ae.agregar_a, p: ae.personas[0] });
    igual("y al terminar lo dice", await ag.p.textContent("#listo-texto"), "¡Quedó agregada a la delegación Club Ajedrez Heredia! El código es MET-0012.");
    cierto("no se guarda como borrador", await ag.p.evaluate(() => localStorage.getItem("metro_borrador_v1") === null));
    igual("sin errores al agregar", ag.anotado.errores, []);
    await ag.p.close();
    const agMal = await abrir(null, "?todo=1#agregar=" + TOKA, null, null, null, { ok: true, grupo: false, puede_corregir: true, personas: [] });
    await agMal.p.waitForFunction(() => /una persona/.test(document.getElementById("aviso-agregar").textContent), null, { timeout: 8000 });
    cierto("con el enlace de una inscripción de una persona, no agrega y lo dice; el formulario queda como siempre", await agMal.p.isVisible("#modo-opciones")
      && (await tarjeta(agMal.p, 0).locator("[data-rol]").inputValue()) === "jugador");
    await agMal.p.close();

    // Dónde se queda la gente (pedido del dueño, 29/11/2026): las pruebas (navigator.webdriver) no anotan;
    // una persona sí: el paso 1 al abrir, con un número al azar que dura lo que la pestaña.
    igual("un navegador manejado por un programa no anota nada en el embudo", g.anotado.embudo, []);
    const ctxE = await nav.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: "block" });
    await ctxE.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false }));
    const emb = await abrir(null, "?lang=fr", ctxE);
    await emb.p.waitForFunction(() => true);
    await emb.p.waitForTimeout(400);
    const emb0 = emb.anotado.embudo.slice();
    await emb.p.reload();
    await emb.p.waitForTimeout(400);
    cierto("al abrir, anota el paso 1 con la forma y el idioma, sin nada de la persona; y la misma pestaña es la misma visita",
      emb0.length === 1 && emb0[0].p_paso === 1 && emb0[0].p_modo === "individual" && emb0[0].p_idioma === "fr" && /^[0-9a-f-]{36}$/.test(emb0[0].p_sesion)
      && Object.keys(emb0[0]).sort().join() === "p_idioma,p_modo,p_paso,p_sesion" && emb.anotado.embudo.length === 2 && emb.anotado.embudo[1].p_sesion === emb0[0].p_sesion, emb.anotado.embudo);
    await ctxE.close();

    // De otro país en un grupo: el delegado responde por todo, así que al jugador no se le
    // pide documento, correo ni teléfono (pedido del dueño, 29/11/2026). Al delegado, sí.
    const ex = await abrir(null, "?todo=1");
    await ex.p.check('input[name="modo"][value="grupo"]');
    await ex.p.click('[data-agregar="jugador"]');
    const exD = tarjeta(ex.p, 0), exJ = tarjeta(ex.p, 1);
    await exD.locator("[data-plegar]").click();   // al agregar, la del delegado se plegó
    await exD.locator('input[name$="-origen"][value="fuera"]').check();
    cierto("el integrante sigue al delegado que viene de afuera", await exJ.locator('input[name$="-origen"][value="fuera"]').isChecked() && /the same trip|el mismo viaje/.test(await exJ.locator("[data-igual-resumen]").textContent()),
      await exJ.locator("[data-igual-resumen]").textContent());
    const seVe = (t, sel) => t.locator(sel).evaluate((x) => x.checkVisibility());
    cierto("al jugador de otro país en un grupo no se le piden documento, correo ni teléfono, y se le dice por qué",
      !(await seVe(exJ, '[data-c="documento"]')) && !(await seVe(exJ, '[data-c="documento_tipo"]')) && !(await seVe(exJ, '[data-c="correo"]')) && !(await seVe(exJ, '[data-c="telefono"]'))
      && await exJ.locator("[data-nota-extranjero]").isVisible() && !(await exJ.locator("[data-nota-contacto]").isVisible()));
    cierto("al delegado de otro país, sí", await seVe(exD, '[data-c="documento"]') && await seVe(exD, '[data-c="correo"]') && await seVe(exD, '[data-c="telefono"]')
      && !(await exD.locator("[data-nota-extranjero]").isVisible()));
    await ex.p.click("#revisar");
    const faltasEx = await ex.p.locator("#errores-lista li").allTextContents();
    cierto("y al revisar no se le reclama el documento", faltasEx.some((x) => /^2./.test(x)) && !faltasEx.some((x) => /^2..*documento/.test(x))
      && faltasEx.some((x) => /^1..*documento/.test(x)), faltasEx);
    await exJ.locator("[data-igual-cambiar]").click();
    await exJ.locator('input[name$="-origen"][value="cr"]').check();
    cierto("si resulta que es de Costa Rica, vuelven a pedirse (el correo, tras su botón, como a todo integrante)", await seVe(exJ, '[data-c="documento"]') && await seVe(exJ, "[data-mostrar-contacto]") && !(await exJ.locator("[data-nota-extranjero]").isVisible()));
    // Con su ID FIDE, el jugador del grupo no da nacionalidad ni documento: lo identifica FIDE (pedido del dueño, 5/12/2026).
    await exJ.locator('[data-c="nombre"]').fill("Ana");
    await exJ.locator('[data-c="apellidos"]').fill("Mora Solis");
    await exJ.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 });
    cierto("con el ID FIDE elegido, al jugador del grupo no se le piden nacionalidad ni documento, y se le dice por qué",
      !(await seVe(exJ, '[data-c="nacionalidad"]')) && !(await seVe(exJ, '[data-c="documento"]')) && !(await seVe(exJ, '[data-c="documento_tipo"]'))
      && await exJ.locator("[data-nota-fide-grupo]").isVisible());
    cierto("al delegado, sí", await seVe(exD, '[data-c="documento"]') && !(await exD.locator("[data-nota-fide-grupo]").isVisible()));
    await ex.p.click("#revisar");
    const faltasFide = await ex.p.locator("#errores-lista li").allTextContents();
    cierto("y al revisar no se le reclaman", !faltasFide.some((x) => /^2..*(documento|nacionalidad)/.test(x)), faltasFide);
    await exJ.locator("[data-boton-sin-fide]").click();
    cierto("si no tiene ID FIDE, vuelven a pedirse (la FCA necesita su cédula para tramitarlo)", await seVe(exJ, '[data-c="documento"]') && await seVe(exJ, '[data-c="nacionalidad"]')
      && !(await exJ.locator("[data-nota-fide-grupo]").isVisible()));
    await ex.p.close();

    // Si FIDE no contesta, se busca en la lista nacional de Costa Rica y se dice (pedido del dueño, 5/12/2026).
    fideMudo = true;
    const mu = await abrir(null, "?todo=1");
    const muT = tarjeta(mu.p, 0);
    await muT.locator('[data-c="nombre"]').fill("Ana");
    await muT.locator('[data-c="apellidos"]').fill("Mora Solis");
    await muT.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 15000 });
    cierto("con FIDE callado, el ID FIDE sale de la lista nacional y la tarjeta dice de dónde",
      mu.anotado.buscado.map((b) => b.lista).join() === "fide,fide,nacional" && /Elegido: WCM Mora Solis, Ana/.test(await muT.locator("[data-elegido]").textContent())
      && /lista nacional de Costa Rica/.test(await muT.locator("[data-nota-respaldo]").textContent()), mu.anotado.buscado);
    igual("sin errores con FIDE callado", mu.anotado.errores, []);
    fideMudo = false;
    await mu.p.close();

    // Con la lista de FIDE del mes en la base, se busca ahí y no se espera a FIDE (pedido del dueño, 5/12/2026).
    listaLocal = true; fideMudo = true;
    const lo = await abrir(null, "?todo=1");
    const loT = tarjeta(lo.p, 0);
    await loT.locator('[data-c="nombre"]').fill("Ana");
    await loT.locator('[data-c="apellidos"]').fill("Mora Solis");
    await loT.locator("[data-elegido]:not(.hidden)").waitFor({ timeout: 8000 });
    cierto("con la lista de FIDE en la base, el ID sale de ahí sin preguntarle a FIDE, y sin la nota de la lista nacional",
      lo.anotado.buscado.length === 0 && (lo.anotado.local || []).length > 0 && /Elegido: WCM Mora Solis, Ana/.test(await loT.locator("[data-elegido]").textContent())
      && (await loT.locator("[data-nota-respaldo]").count()) === 0, [lo.anotado.buscado, lo.anotado.local]);
    listaLocal = false; fideMudo = false;
    await lo.p.close();

    // En francés, un grupo a medias: la lista de lo que falta y el aviso de quitar a alguien.
    const fr = await abrir(null, "?lang=fr&todo=1");
    await fr.p.check('input[name="modo"][value="grupo"]');
    await fr.p.click('[data-agregar="jugador"]');
    await fr.p.click("#revisar");
    cierto("en francés, lo que falta del grupo, con el número y el nombre de cada uno", /Il manque/.test(await fr.p.textContent("#errores-titulo")) && (await fr.p.locator("#errores-lista li").allTextContents()).some((x) => /^2\. personne sans nom : Il manque/.test(x)), [await fr.p.textContent("#errores-titulo"), await fr.p.locator("#errores-lista li").allTextContents()]);
    igual("en francés, nada del grupo queda en español", await enEspanol(fr.p), []);
    await tarjeta(fr.p, 1).locator("[data-quitar]").click();
    await fr.p.waitForSelector("dialog[open]");
    cierto("el aviso de quitar a alguien, en francés", /Retirer de l’inscription/.test(await fr.p.textContent("dialog[open]")));
    igual("en francés, nada del aviso queda en español", await enEspanol(fr.p), []);
    await fr.p.keyboard.press("Escape");
    await fr.p.click("#metro-idioma");
    await fr.p.click("#metro-idiomas [data-idioma='es']");
    cierto("y de vuelta al español, todo como estaba", /^Faltan \d+ cosas para seguir:$/.test(await fr.p.textContent("#errores-titulo")) && /^Persona sin nombre todavía/.test(await tarjeta(fr.p, 1).locator("[data-titulo]").textContent()) === false
      && /— Jugador/.test(await tarjeta(fr.p, 1).locator("[data-titulo]").textContent()));
    igual("sin errores en la página en francés", fr.anotado.errores, []);


    /* ----- El árbitro, el cupo de camas y el enlace para corregir ----- */
    console.log("   El árbitro y el cupo del hospedaje");
    const ar = await abrir(null, "?todo=1", null, { limite: true, lleno: false, quedan: { "2026-12-25": 0, "2026-12-26": 3, "2026-12-27": 3 } });
    const at = tarjeta(ar.p, 0);
    cierto("se puede inscribir un árbitro", (await at.locator("[data-rol] option").evaluateAll((os) => os.map((o) => o.value))).includes("arbitro"));
    await at.locator("[data-rol]").selectOption("arbitro");
    cierto("el árbitro pone su ID FIDE si tiene, no elige torneo y pide hospedaje como cualquiera", /si tiene/.test(await at.locator("[data-fide-pregunta]").textContent())
      && !(await at.locator("[data-bloque-torneos]").isVisible()) && await at.locator('input[name="p1-hosp"][value="si"]').isVisible());
    await at.locator('input[name="p1-fide"][value="no"]').check();
    await llenar(at, { nombre: "Rosa", apellidos: "Vega Mora", nacimiento: "1980-04-04", sexo: "f", documento: "1-3333-4444", correo: "rosa@ejemplo.com", telefono: "+506 8888 1111", emer_nombre: "Luis Vega", emer_telefono: "88880000" });
    await at.locator('[data-c="provincia"]').selectOption("San José"); await at.locator('[data-c="canton"]').selectOption("Escazú");
    await at.locator('input[name="p1-hosp"][value="si"]').check();
    await at.locator('[data-c="acepta_compartir"]').check(); await at.locator('[data-c="acepta_hospedaje"]').check();
    if (!(await at.locator('[data-alim][value="no"]').isVisible())) await at.locator("[data-plegable-comidas] > summary").click();
    await at.locator('[data-alim][value="no"]').check();
    cierto("aunque no aparte comidas, el árbitro dice su dieta o alergias (almuerza con la organización)", await at.locator('[data-c="dieta"]').isVisible());
    await llenar(at, { dieta: "Vegetariana, alergia al maní" });
    await at.locator("[data-foto]").setInputFiles(FOTO);
    await ar.p.waitForFunction(() => document.querySelectorAll("[data-foto-lista] img").length === 1);
    await ar.p.check("#acepta-reglamento"); await ar.p.check("#acepta-seguro"); await ar.p.check("#acepta-datos");
    await ar.p.click("#revisar");
    cierto("una noche sin camas no deja seguir, y lo dice", /ya no tiene camas para la noche del 25 de diciembre/.test(await ar.p.textContent("#msg")), await ar.p.textContent("#msg"));
    await llenar(at, { hospedaje_desde: "2026-12-26", hospedaje_hasta: "2026-12-28" });
    await ar.p.click("#revisar");
    await ar.p.waitForSelector("#resumen:not(.hidden)", { timeout: 8000 }).catch(() => {});
    cierto("con otras noches sí pasa a la revisión", await ar.p.isVisible("#resumen"), await ar.p.textContent("#msg"));
    cierto("el resumen del árbitro dice que el almuerzo lo da la organización, con su dieta", /Lo da la organización, sin costo · Vegetariana, alergia al maní/.test(await ar.p.textContent("#resumen-personas")),
      await ar.p.textContent("#resumen-personas"));
    await ar.p.check("#confirmo"); await ar.p.click("#enviar");
    await ar.p.waitForSelector("#listo:not(.hidden)", { timeout: 15000 });
    igual("y su dieta se manda aunque no aparte comidas", ar.anotado.enviado.personas[0].dieta, "Vegetariana, alergia al maní");
    igual("se manda como árbitro, sin torneos y con su hospedaje", [ar.anotado.enviado.personas[0].rol, ar.anotado.enviado.personas[0].torneos, ar.anotado.enviado.personas[0].hospedaje], ["arbitro", [], true]);
    cierto("al terminar, el enlace para corregir la inscripción (con el secreto detrás del #)", await ar.p.isVisible("#listo-enlace-caja")
      && /\/metropolitano-mi-inscripcion\.html#t=(cd){32}$/.test(await ar.p.getAttribute("#listo-enlace", "href")));
    igual("sin errores en la inscripción del árbitro", ar.anotado.errores, []);
    // Los cupos a la vista (pedido del dueño, 29/11/2026): la cifra real, solo cuando son 30 o menos.
    const muchas = await abrir(null, "?todo=1", null, { limite: true, lleno: false, quedan: { "2026-12-25": 120, "2026-12-26": 31, "2026-12-30": 2 } });
    igual("con más de 30 camas en las noches del torneo, solo «hay camas», sin cifra", await tarjeta(muchas.p, 0).locator("[data-hosp-cupo]").textContent(), "Hay camas en el hospedaje del Estadio Nacional.");
    await muchas.p.close();
    const pocas = await abrir(null, "?todo=1", null, { limite: true, lleno: false, quedan: { "2026-12-25": 40, "2026-12-26": 27, "2026-12-27": 50 } });
    cierto("con 30 o menos, la cifra real de la noche con menos", await tarjeta(pocas.p, 0).locator("[data-hosp-cupo]").isVisible()
      && (await tarjeta(pocas.p, 0).locator("[data-hosp-cupo]").textContent()) === "Quedan 27 camas en el hospedaje del Estadio Nacional.");
    await pocas.p.close();
    const lleno = await abrir(null, "?todo=1", null, { limite: true, lleno: true, quedan: {} });
    cierto("con el hospedaje lleno no se ofrece, y lo dice", !(await tarjeta(lleno.p, 0).locator("[data-hosp-pregunta]").isVisible()) && await tarjeta(lleno.p, 0).locator("[data-hosp-lleno]").isVisible());
    cierto("y ofrece la lista de espera, sin cifra de camas", await tarjeta(lleno.p, 0).locator("[data-hosp-espera]").isVisible() && !(await tarjeta(lleno.p, 0).locator("[data-hosp-cupo]").isVisible()));
    await lleno.p.check('input[name="modo"][value="grupo"]');
    cierto("en un grupo se agrega un árbitro", await lleno.p.isVisible('[data-agregar="arbitro"]'));
    await lleno.p.close();
    // Cerrado para los jugadores nuevos (pedido del dueño, 19/12/2026), con camas para los demás.
    const cerr = await abrir(null, "?todo=1", null, { limite: true, lleno: false, jugadores_cerrado: true, quedan: { "2026-12-25": 40, "2026-12-26": 27 } });
    const tCerr = tarjeta(cerr.p, 0), veCerr = (s) => tCerr.locator(s).isVisible();
    cierto("con el hospedaje cerrado, al jugador no se le pregunta, ni lista de espera, ni cifra de camas", !(await veCerr("[data-hosp-pregunta]")) && !(await veCerr("[data-hosp-espera]"))
      && !(await veCerr("[data-hosp-cupo]")) && !(await veCerr("[data-hosp-lleno]")) && !(await veCerr("[data-caja-hosp]")));
    cierto("y se le manda a escribir por WhatsApp al 8309-2291", await veCerr("[data-hosp-cerrado]") && /^https:\/\/wa\.me\/50683092291\?text=/.test(await tCerr.locator("[data-hosp-whatsapp]").getAttribute("href")));
    await tCerr.locator("[data-rol]").selectOption("acompanante");
    await llenar(tCerr, { visita: "Ana Mora Solís" }); await tCerr.locator('[data-c="visita_hospeda"]').check();
    cierto("el acompañante de quien ya se hospeda sí lo puede pedir", await veCerr("[data-hosp-pregunta]") && !(await veCerr("[data-hosp-cerrado]")));
    await tCerr.locator('input[name="p1-hosp"][value="si"]').check();
    cierto("y se le abren las fechas", await veCerr("[data-caja-hosp]"));
    await tCerr.locator("[data-rol]").selectOption("jugador");
    cierto("si vuelve a jugador, el «Sí» se quita", !(await veCerr("[data-caja-hosp]")) && await tCerr.locator('input[name="p1-hosp"][value="no"]').isChecked());
    igual("sin errores con el hospedaje cerrado", cerr.anotado.errores, []);
    await cerr.p.close();

    /* ----- La alimentación: sí, aún no lo sé o no; los menús y quién los prepara ----- */
    console.log("   Los menús de la alimentación");
    const MENU = [
      { id: "a1111111-1111-4111-8111-111111111111", comida: "desayuno", nombre: "Gallo pinto", descripcion: "Con huevo y plátano", cocina: "Soda Tala", cocina_detalle: "Frente al estadio", precio_usd: 6.5, imagen: "menu/gallo.jpg" },
      { id: "a2222222-2222-4222-8222-222222222222", comida: "desayuno", nombre: "Gallo pinto", descripcion: null, cocina: "Doña Rosa", cocina_detalle: null, precio_usd: 6, imagen: null },
      { id: "a3333333-3333-4333-8333-333333333333", comida: "cena", nombre: "Casado", descripcion: "Arroz, frijoles, ensalada y carne", cocina: null, cocina_detalle: null, precio_usd: 9, imagen: null },
    ];
    const mn = await abrir(null, "?todo=1", null, null, MENU);
    await mn.p.route("**/storage/v1/object/public/metropolitano-menu/**", (r) => r.fulfill({ contentType: "image/png", body: fs.readFileSync(FOTO) }));
    const tm = tarjeta(mn.p, 0);
    await tm.locator("[data-rol]").selectOption("arbitro");
    await tm.locator('input[name="p1-fide"][value="no"]').check();
    await tm.locator("[data-plegable-comidas] > summary").click();
    cierto("al árbitro se le avisa que el almuerzo se lo da la organización y se le pregunta si quiere apartar desayunos o cenas, con su dieta o alergias a la vista",
      await tm.locator("[data-alim-arbitro]").isVisible() && /el almuerzo se lo da la organización/.test(await tm.locator("[data-alim-arbitro]").textContent())
      && /¿Quiere apartar desayunos o cenas\?/.test(await tm.locator("[data-caja-alim-pregunta] legend").textContent()) && await tm.locator('[data-c="dieta"]').isVisible());
    igual("la pregunta tiene tres respuestas: sí, aún no lo sé y no", await tm.locator("[data-alim]").evaluateAll((xs) => xs.map((x) => x.value)), ["si", "tal_vez", "no"]);
    await tm.locator('[data-alim][value="tal_vez"]').check();
    cierto("con «Aún no lo sé» se pregunta si quiere ver las opciones y sus precios, y todavía no se muestran",
      await tm.locator("[data-alim-ver]").isVisible() && /opciones y sus precios/.test(await tm.locator("[data-alim-ver]").textContent()) && (await tm.locator("[data-menus] .metro-plato").count()) === 0);
    await tm.locator('[data-alim-ver-op][value="si"]').check();
    const vistos = await tm.locator("[data-menus]").textContent();
    cierto("con «Sí, quiero verlas» se ven todos los menús, solo para mirar (sin elegir), con quién prepara y el precio por día",
      (await tm.locator("[data-menus] .metro-plato").count()) === 2 && (await tm.locator("[data-menus] input").count()) === 0
      && /Lo prepara: Soda Tala/.test(vistos) && /Lo prepara: Doña Rosa/.test(vistos) && /\$6\.50 por día/.test(vistos) && /Lo prepara: La organización/.test(vistos), vistos);
    // La foto tarda en llegar (la sirve la ruta de arriba): se espera a que
    // cargue antes de medirla; en el runner del CI la comprobación llegaba antes.
    await mn.p.waitForFunction(() => { const i = document.querySelector("[data-menus] .metro-plato-foto"); return i && i.complete; });
    cierto("el mismo plato de dos cocinas va en una sola tarjeta, con su foto", (await tm.locator("[data-menus] .metro-plato").first().locator(".metro-plato-nombre").textContent()) === "Gallo pinto"
      // La foto se espera (hasta 5 s): recién pintada puede no haber cargado todavía, y en el CI tardaba más.
      && await tm.locator("[data-menus] .metro-plato-foto").first().evaluate((i) => (i.complete && i.naturalWidth > 0) || new Promise((ok) => {
        i.addEventListener("load", () => ok(i.naturalWidth > 0), { once: true });
        i.addEventListener("error", () => ok(false), { once: true });
        setTimeout(() => ok(i.complete && i.naturalWidth > 0), 5000);
      })));
    cierto("y no se cobra nada: el total sigue sin costo, y lo dice", /sin costo/.test(await mn.p.textContent("#total")) && await tm.locator("[data-alim-nota-tal-vez]").isVisible());
    await tm.locator('[data-alim-ver-op][value="no"]').check();
    cierto("con «Por ahora no» se esconden y se sigue", (await tm.locator("[data-menus] .metro-plato").count()) === 0);
    await tm.locator('[data-alim][value="si"]').check();
    cierto("y en la cuadrícula del árbitro no está el almuerzo: solo desayunos y cenas", (await tm.locator('[data-celda="2026-12-26|almuerzo"]').count()) === 1
      && !(await tm.locator('[data-celda="2026-12-26|almuerzo"]').isVisible()) && await tm.locator('[data-celda="2026-12-26|cena"]').isVisible());
    await tm.locator('[data-celda="2026-12-26|desayuno"]').check(); await tm.locator('[data-celda="2026-12-27|desayuno"]').check(); await tm.locator('[data-celda="2026-12-26|cena"]').check();
    igual("con «Sí», cada día y tiempo marcado con menú trae su lista para elegir el plato de ese día",
      await tm.locator("[data-plato-celda]:not([hidden])").evaluateAll((xs) => xs.map((x) => x.dataset.platoCelda + ":" + [...x.options].map((o) => o.value.slice(0, 2)).filter(Boolean).join(","))),
      ["2026-12-26|desayuno:a1,a2", "2026-12-26|cena:a3", "2026-12-27|desayuno:a1,a2"]);
    cierto("y los menús se ven para mirar (con foto, quién prepara y precio), sin elegir ahí", (await tm.locator("[data-menus] .metro-plato").count()) === 2 && (await tm.locator("[data-menus] input").count()) === 0);
    await llenar(tm, { nombre: "Rosa", apellidos: "Vega Mora", nacimiento: "1980-04-04", sexo: "f", documento: "1-3333-4444", correo: "rosa@ejemplo.com", telefono: "+506 8888 1111", emer_nombre: "Luis Vega", emer_telefono: "88880000" });
    await tm.locator('[data-c="provincia"]').selectOption("San José"); await tm.locator('[data-c="canton"]').selectOption("Escazú");
    await tm.locator("[data-foto]").setInputFiles(FOTO);
    await mn.p.waitForFunction(() => document.querySelectorAll("[data-foto-lista] img").length === 1);
    await mn.p.check("#acepta-reglamento"); await mn.p.check("#acepta-seguro"); await mn.p.check("#acepta-datos");
    await mn.p.click("#revisar");
    const faltaPlato = (await mn.p.textContent("#msg")) + " " + (await mn.p.textContent("#errores"));
    cierto("sin elegir el plato de cada día no avanza, y dice cuál falta", /Elige el plato del desayuno del /.test(faltaPlato) && /Elige el plato de la cena del /.test(faltaPlato)
      && (faltaPlato.match(/Elige el plato del desayuno del /g) || []).length >= 2, faltaPlato);
    const elegir = async (celda, id) => { const s = tm.locator('[data-plato-celda="' + celda + '"]'); await s.selectOption(id); await s.dispatchEvent("change"); };
    await elegir("2026-12-26|desayuno", MENU[1].id); await elegir("2026-12-27|desayuno", MENU[0].id); await elegir("2026-12-26|cena", MENU[2].id);
    const totMenu = await mn.p.textContent("#total");
    cierto("el total cobra el plato de cada día, en colones: $6 + $6,50 + $9 = $21,50 = ₡9 890", /Gallo pinto \(Doña Rosa\), 1 día: ₡2\s?760/.test(totMenu)
      && /Gallo pinto \(Soda Tala\), 1 día: ₡2\s?990/.test(totMenu) && /Casado \(La organización\), 1 día: ₡4\s?140/.test(totMenu) && /Total: ₡9\s?890(?!\d)/.test(totMenu), totMenu);
    await tm.locator('[data-celda="2026-12-27|desayuno"]').uncheck();
    cierto("y al quitar un día, se deja de cobrar ($15)", /Total: ₡6\s?900(?!\d)/.test(await mn.p.textContent("#total")), await mn.p.textContent("#total"));
    await mn.p.check('input[name="metodo"][value="sinpe"]');
    await mn.p.setInputFiles("#comprobante", path.join(RAIZ, "img", "fca-logo.png")); await mn.p.fill("#pago_fecha", "2026-11-27"); await mn.p.fill("#pago_hora", "14:30");
    await mn.p.click("#revisar");
    await mn.p.waitForSelector("#resumen:not(.hidden)", { timeout: 8000 }).catch(() => {});
    const resMenu = await mn.p.textContent("#resumen");
    cierto("el resumen dice cada plato, quién lo prepara y cuánto, y los días de cada comida", /Gallo pinto \(Doña Rosa\), 1 día = ₡2\s?760/.test(resMenu) && /Casado/.test(resMenu)
      && /26 dic.*: desayuno, cena/.test(resMenu), await mn.p.textContent("#msg"));
    await mn.p.check("#confirmo"); await mn.p.click("#enviar");
    await mn.p.waitForSelector("#listo:not(.hidden)", { timeout: 15000 });
    const em = mn.anotado.enviado.personas[0];
    igual("se manda la respuesta y, día por día, cada tiempo con su plato (la base recalcula el monto)",
      [em.alimentacion, em.comidas, em.comidas_desde, em.comidas_hasta, em.comidas_dias, em.menu, em.tal_vez],
      ["si", ["desayuno", "cena"], "2026-12-26", "2026-12-26", [{ dia: "2026-12-26", comida: "desayuno", menu: MENU[1].id }, { dia: "2026-12-26", comida: "cena", menu: MENU[2].id }], null, null]);
    igual("sin errores en la inscripción con menú", mn.anotado.errores, []);
    await mn.p.close();
    // «Aún no lo sé» se manda sin costo, con lo que podría necesitar.
    const tv1 = await abrir(null, "?todo=1", null, null, MENU);
    const tvt = tarjeta(tv1.p, 0);
    await tvt.locator("[data-rol]").selectOption("arbitro");
    await tvt.locator('input[name="p1-fide"][value="no"]').check();
    await tvt.locator("[data-plegable-comidas] > summary").click();
    await tvt.locator('[data-alim][value="tal_vez"]').check();
    await llenar(tvt, { nombre: "Rosa", apellidos: "Vega Mora", nacimiento: "1980-04-04", sexo: "f", documento: "1-3333-4444", correo: "rosa@ejemplo.com", telefono: "+506 8888 1111", emer_nombre: "Luis Vega", emer_telefono: "88880000" });
    await tvt.locator('[data-c="provincia"]').selectOption("San José"); await tvt.locator('[data-c="canton"]').selectOption("Escazú");
    await tvt.locator("[data-foto]").setInputFiles(FOTO);
    await tv1.p.waitForFunction(() => document.querySelectorAll("[data-foto-lista] img").length === 1);
    await tv1.p.check("#acepta-reglamento"); await tv1.p.check("#acepta-seguro"); await tv1.p.check("#acepta-datos");
    await tv1.p.click("#revisar");
    cierto("con «Aún no lo sé» se pide qué comidas podría necesitar", /Marca qué comidas cree que podría necesitar/.test(await tv1.p.textContent("#msg")), await tv1.p.textContent("#msg"));
    await tvt.locator('[data-comida][value="cena"]').check();
    await tv1.p.click("#revisar");
    await tv1.p.waitForSelector("#resumen:not(.hidden)", { timeout: 8000 }).catch(() => {});
    cierto("y pasa sin pagar, con su respuesta en el resumen", /Aún no lo sé/.test(await tv1.p.textContent("#resumen")) && /cena del/.test(await tv1.p.textContent("#resumen")), await tv1.p.textContent("#msg"));
    await tv1.p.check("#confirmo"); await tv1.p.click("#enviar");
    await tv1.p.waitForSelector("#listo:not(.hidden)", { timeout: 15000 });
    const et = tv1.anotado.enviado.personas[0];
    igual("se manda «tal_vez» con las comidas y los días, sin comidas pedidas ni plato",
      [et.alimentacion, et.comidas, et.menu, et.tal_vez], ["tal_vez", [], null, { comidas: ["cena"], desde: "2026-12-26", hasta: "2026-12-30" }]);
    await tv1.p.close();
    // En inglés, el menú sale en inglés (los nombres de los platos, como los escribió administración).
    const mnEn = await abrir(null, "?todo=1", null, null, MENU);
    const te = tarjeta(mnEn.p, 0);
    await te.locator("[data-plegable-comidas] > summary").click();
    await te.locator('[data-alim][value="si"]').check();
    await te.locator('[data-celda="2026-12-26|desayuno"]').check();
    await mnEn.p.click("#metro-idioma"); await mnEn.p.click("#metro-idiomas [data-idioma='en']");
    await mnEn.p.waitForFunction(() => /Prepared by/.test(document.querySelector("#personas [data-menus]").textContent));
    const enMenu = await te.locator("[data-menus]").textContent();
    cierto("English: el menú dice quién prepara y el precio por día en inglés, y la lista del día también", /Breakfast options/.test(enMenu) && /Prepared by: Soda Tala/.test(enMenu) && /\$6\.50 per day/.test(enMenu)
      && /Choose the breakfast/.test(await te.locator('[data-plato-celda="2026-12-26|desayuno"]').textContent()) && /Breakfast/.test(await te.locator("[data-dias-comida]").textContent()), enMenu);
    cierto("English: la pregunta y sus respuestas, en inglés", /Will they need meals during the tournament\?/.test(await te.locator("[data-caja-alim-pregunta]").textContent())
      && /I don’t know yet/.test(await te.locator("[data-caja-alim-pregunta]").textContent()));
    await mnEn.p.click("#metro-idioma"); await mnEn.p.click("#metro-idiomas [data-idioma='es']");
    await mnEn.p.close();

    /* ----- La foto con la cámara (js/camara-foto.js) ----- */
    console.log("   La foto con la cámara");
    // Un Chromium con una cámara de mentira (el patrón de prueba que trae) y el permiso ya dado.
    const navCam = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
    try {
      const ctxCam = await navCam.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: "block", permissions: ["camera"] });
      const { p: pc, anotado: ac } = await abrir(null, "?todo=1", ctxCam);
      const tc = tarjeta(pc, 0);
      cierto("la foto se puede tomar con la cámara o elegir una guardada", await tc.locator("[data-tomar-foto]").isVisible() && /Elegir una foto guardada/.test(await tc.locator('label:has([data-foto])').textContent()));
      await tc.locator("[data-tomar-foto]").click();
      await pc.waitForSelector('.cam-foto[data-listo="si"]', { timeout: 10000 });
      cierto("se abre la cámara dentro de la página, como ventanita con nombre, y el foco va adentro", await pc.locator('.cam-foto[role="dialog"][aria-modal="true"]').isVisible()
        && await pc.evaluate(() => document.querySelector(".cam-foto").contains(document.activeElement)));
      cierto("con el marco de la foto y el óvalo de la cara, y lo dice escrito", await pc.locator(".cam-foto-marco").isVisible() && await pc.locator(".cam-foto-cara").isVisible()
        && /óvalo/.test(await pc.textContent(".cam-foto-estado")));
      const mm = await pc.locator(".cam-foto-marco").boundingBox();
      cierto("el marco es vertical, 3 de ancho por 4 de alto", mm && Math.abs(mm.width / mm.height - 0.75) < 0.03, mm);
      await pc.click(".cam-foto-disparador");
      await pc.waitForSelector(".cam-foto-revision:not([hidden]) img[src]", { timeout: 8000 });
      cierto("al tomarla, se revisa antes de usarla", await pc.locator('[data-accion="usar"]').isVisible() && await pc.locator('[data-accion="repetir"]').isVisible() && !(await pc.locator(".cam-foto-disparador").isVisible()));
      await pc.click('[data-accion="repetir"]');
      cierto("«Repetir la foto» vuelve a la cámara", await pc.locator(".cam-foto-disparador").isVisible() && !(await pc.locator(".cam-foto-revision").isVisible()));
      await pc.click(".cam-foto-disparador");
      await pc.waitForSelector(".cam-foto-revision:not([hidden]) img[src]", { timeout: 8000 });
      await pc.click('[data-accion="usar"]');
      await tc.locator("[data-foto-lista] img").waitFor({ timeout: 8000 });
      const lado = await tc.locator("[data-foto-lista] img").evaluate(async (i) => { await i.decode(); return [i.naturalWidth, i.naturalHeight]; });
      cierto("la foto de la cámara queda como la de la persona, recortada 3:4", Math.abs(lado[0] / lado[1] - 0.75) < 0.02 && /tomada con la cámara/.test(await tc.locator("[data-foto-estado]").textContent()), lado);
      cierto("y la cámara se cierra (la ventanita se va y el foco vuelve al botón)", (await pc.locator(".cam-foto").count()) === 0
        && await pc.evaluate(() => document.activeElement && document.activeElement.matches("[data-tomar-foto]")));
      await tc.locator("[data-tomar-foto]").click();
      await pc.waitForSelector('.cam-foto[data-listo="si"]', { timeout: 10000 });
      await pc.keyboard.press("Escape");
      cierto("Escape la cierra sin tocar la foto que ya había", (await pc.locator(".cam-foto").count()) === 0 && (await tc.locator("[data-foto-lista] img").count()) === 1);
      igual("sin errores con la cámara", ac.errores, []);
      await pc.close(); await ctxCam.close();
    } finally { await navCam.close(); }
    // Sin cámara en la página (sin permiso): se abre la cámara del aparato, que en el celular es la cámara.
    {
      const { p: ps, anotado: as } = await abrir();
      const ts = tarjeta(ps, 0);
      const [selector] = await Promise.all([ps.waitForEvent("filechooser", { timeout: 10000 }), ts.locator("[data-tomar-foto]").click()]);
      cierto("sin la cámara en la página, se abre la del aparato (con capture) y dice por qué", await selector.element().evaluate((x) => x.hasAttribute("capture") && x.accept === "image/*")
        && /Se abre la cámara del aparato\./.test(await ts.locator("[data-foto-estado]").textContent()), await ts.locator("[data-foto-estado]").textContent());
      await selector.setFiles(FOTO);
      await ts.locator("[data-foto-lista] img").waitFor({ timeout: 8000 });
      cierto("y la foto que toma ahí también queda", /tomada con la cámara/.test(await ts.locator("[data-foto-estado]").textContent()));
      igual("sin errores sin la cámara", as.errores, []);
      await ps.close();
    }

    /* ----- Corregir la inscripción con el enlace ----- */
    console.log("   Corregir la inscripción");
    const TOK = "ef".repeat(32);
    const mia = { ok: true, grupo: false, delegacion: null, puede_corregir: true, comprobantes: 1,
      pago: { estado: "rechazado", metodo: "sinpe", total: 45, nota: "El comprobante no se lee" },
      personas: [{ id: "22222222-2222-2222-2222-222222222222", codigo: "MET-0030", nombre: "Ana", apellidos: "Mora Solis", rol: "jugador", es_delegado: false, sexo: "f", torneos: ["B"], estado: "activa",
        correo: "ana@ejemplo.com", telefono: "+506 8888 1234", emergencia: { nombre: "Luis Mora", telefono: "88880000" }, origen: "fuera", titulado: false, viaje: { llegada: "2026-12-24", salida: "2026-12-31", vuelo: "AV 123", traslado: true },
        hospedaje: true, hospedaje_desde: "2026-12-25", hospedaje_hasta: "2026-12-31", acompanantes: 0, comidas: ["cena"], comidas_desde: "2026-12-26", comidas_hasta: "2026-12-30", dieta: null,
        parqueo: true, placa: "BCD123", placa2: null, parqueo_dias: ["2026-12-26", "2026-12-28"], monto_usd: 45, pago_estado: "rechazado" }] };
    const mi = await ctx.newPage();
    const miErr = []; mi.on("pageerror", (e) => miErr.push(e.message));
    let leidoMi = null, corregido = null, pedido = null, subidosMi = [];
    await mi.route("**/rest/v1/rpc/metropolitano_mi_inscripcion", (r) => { leidoMi = JSON.parse(r.request().postData()); r.fulfill({ contentType: "application/json", body: JSON.stringify(leidoMi.p_token === TOK ? mia : { ok: false, error: "Este enlace no es válido. Pide uno nuevo con tu código y tu correo." }) }); });
    await mi.route("**/rest/v1/rpc/metropolitano_corregir", (r) => { corregido = JSON.parse(r.request().postData());
      r.fulfill({ contentType: "application/json", body: JSON.stringify(Object.assign({}, mia, { pago: Object.assign({}, mia.pago, { estado: "por_revisar", nota: null }) })) }); });
    await mi.route("**/rest/v1/rpc/metropolitano_pedir_enlace", (r) => { pedido = JSON.parse(r.request().postData()); r.fulfill({ contentType: "application/json", body: '{"ok":true}' }); });
    await mi.route("**/storage/v1/object/**", (r) => { subidosMi.push(decodeURIComponent(new URL(r.request().url()).pathname)); r.fulfill({ contentType: "application/json", body: '{"Key":"x"}' }); });
    await mi.goto(BASE + "/metropolitano-mi-inscripcion.html#t=" + TOK);
    await mi.waitForSelector("#ficha:not(.hidden)", { timeout: 8000 });
    igual("el enlace se lee del # (no viaja en la dirección)", leidoMi, { p_token: TOK });
    cierto("a la inscripción de una persona no se le ofrece agregar a nadie", !(await mi.locator("#agregar-caja").evaluate((x) => x.checkVisibility())));
    // La habitación del albergue: solo la confirmada llega (metropolitano_mi_inscripcion la filtra).
    cierto("sin habitación confirmada, «Mi inscripción» no dice ninguna", (await mi.locator("[data-albergue]").count()) === 0);
    {
      const ma = await ctx.newPage();
      const conCuarto = JSON.parse(JSON.stringify(mia));
      conCuarto.personas[0].acompanantes = 1;
      conCuarto.personas[0].albergue = [{ persona: 0, cuarto: "315", piso: 3, tipo: "habitacion", nombre: null }, { persona: 1, cuarto: "C1", piso: null, tipo: "colchonetas", nombre: "Salón de prensa" }];
      await ma.route("**/rest/v1/rpc/metropolitano_mi_inscripcion", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(conCuarto) }));
      await ma.goto(BASE + "/metropolitano-mi-inscripcion.html#t=" + TOK);
      await ma.waitForSelector("#ficha:not(.hidden)", { timeout: 8000 });
      const txt = (await ma.locator("[data-albergue]").textContent()) || "";
      cierto("con su lugar confirmado, lo dice (la habitación de ella y la colchoneta del acompañante)", await ma.locator("[data-albergue]").isVisible()
        && /Ana Mora Solis: habitación 315 \(3\.er piso/.test(txt) && /Acompañante 1: colchoneta en «Salón de prensa»/.test(txt), txt);
      await ma.close();
    }
    {
      const mg = await ctx.newPage();
      await mg.route("**/rest/v1/rpc/metropolitano_mi_inscripcion", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(Object.assign({}, mia, { grupo: true, delegacion: "Club Ajedrez Heredia",
        agregados: [{ codigo: "MET-0040", nombre: "Nora", apellidos: "Tarde", rol: "jugador", sexo: "f", estado: "activa", pago_estado: "por_revisar" }] })) }));
      await mg.goto(BASE + "/metropolitano-mi-inscripcion.html#t=" + TOK);
      await mg.waitForSelector("#ficha:not(.hidden)", { timeout: 8000 });
      cierto("a un grupo, «Agregar personas a la delegación» abre el formulario con su enlace, y dice quiénes ya se agregaron con su pago",
        await mg.isVisible("#agregar-enlace") && /inscripcion-metropolitano\.html#agregar=(ef){32}$/.test(await mg.getAttribute("#agregar-enlace", "href"))
        && (await mg.textContent("#agregados-lista")) === "MET-0040 — Nora Tarde (Jugadora, pago por revisar)", await mg.textContent("#agregados-lista"));
      await mg.close();
    }
    // Agregar un torneo con el enlace (pedido del dueño, 6/12/2026): el jugador del grupo
    // inscrito solo en el blitz (nacido en 2014, sin Elo) que también quiere el clásico.
    {
      // Su propio contexto: el reloj fijo de Playwright vale para TODO el contexto, y en
      // `ctx` dejaba la acreditación de abajo en otro día (sin «(hoy)» ni botón de entrada).
      const ctxT = await nav.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: "block" });
      const mt = await ctxT.newPage();
      const mtErr = []; mt.on("pageerror", (e) => mtErr.push(e.message));
      await mt.clock.setFixedTime(new Date("2026-12-07T10:00:00-06:00"));
      const SAM = { id: "33333333-3333-3333-3333-333333333333", codigo: "MET-0098", nombre: "Samuel", apellidos: "Martinez Arce", rol: "jugador", es_delegado: false, sexo: "m",
        torneos: ["BLITZ"], elo_estandar: null, nacimiento: "2014-05-25", estado: "activa", correo: null, telefono: null, emergencia: { nombre: "Delegada", telefono: "88887777" },
        origen: "cr", titulado: false, viaje: null, hospedaje: false, acompanantes: 0, comidas: [], dieta: null, parqueo: false, monto_usd: 23.23, pago_estado: "verificado" };
      const grupo = { ok: true, grupo: true, delegacion: "ADAPZ", puede_corregir: true, comprobantes: 0, pago: { estado: "verificado", metodo: "sicop", total: 23.23 }, personas: [SAM] };
      let agregado = null;
      await mt.route("**/rest/v1/rpc/metropolitano_mi_inscripcion", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(grupo) }));
      await mt.route("**/rest/v1/rpc/metropolitano_cambiar_torneos_enlace", (r) => { agregado = JSON.parse(r.request().postData());
        const nuevo = JSON.parse(JSON.stringify(grupo)); nuevo.personas[0].torneos = ["BLITZ", "U14"]; nuevo.personas[0].pago_estado = "por_revisar"; nuevo.pago = { estado: "por_revisar", metodo: "sicop", total: 58.23 };
        r.fulfill({ contentType: "application/json", body: JSON.stringify(Object.assign(nuevo, { cambio: { ok: true, torneos: ["BLITZ", "U14"], delta_usd: 35, delta_crc: 15584 } })) }); });
      await mt.goto(BASE + "/metropolitano-mi-inscripcion.html#t=" + TOK);
      await mt.waitForSelector("#ficha:not(.hidden)", { timeout: 8000 });
      const ag = mt.locator("[data-torneos-cambio]");
      cierto("el jugador trae «➕ Agregar un torneo»", (await ag.count()) === 1 && /Agregar un torneo/.test(await ag.locator("summary").textContent()));
      await ag.locator("summary").click();
      const ver = async () => ag.locator("[data-torneo]").evaluateAll((cs) => cs.map((c) => c.value + (c.checked ? "✓" : "") + (c.disabled ? "×" : "")));
      igual("puede el B y el U14; el A no (sin Elo) y el blitz ya lo tiene", await ver(), ["A×", "B", "U14", "BLITZ✓×"]);
      cierto("y dice por qué", /no tienes Elo FIDE/.test(await ag.textContent()) && /Ya está inscrito/.test(await ag.textContent()));
      await ag.locator('[data-torneo="U14"]').check();
      await ag.locator("[data-guardar-torneos]").click();
      await mt.waitForFunction(() => /ahora juega/.test(document.getElementById("msg").textContent), null, { timeout: 8000 });
      cierto("manda el enlace, la persona y los torneos a metropolitano_cambiar_torneos_enlace", agregado && agregado.p_token === TOK && agregado.p_id === SAM.id
        && JSON.stringify(agregado.p_torneos.slice().sort()) === '["BLITZ","U14"]', JSON.stringify(agregado));
      cierto("dice cuánto se suma y que el pago se revisa otra vez (por SICOP, sin pedir comprobante)",
        /Samuel Martinez Arce ahora juega Metropolitano Blitz \+ Metropolitano U14\. Se suman \$35\.00 \(₡15\s584\) a lo que hay que pagar: la organización revisa el pago otra vez\.$/.test(await mt.textContent("#msg")), await mt.textContent("#msg"));
      cierto("la tarjeta queda con los dos torneos", /Metropolitano Blitz \+ Metropolitano U14/.test(await mt.locator("#personas header").first().textContent()));
      // Ya cerrados los clásicos (el 21), solo queda el blitz: el U14 se apaga con el porqué.
      const mc2 = await ctxT.newPage();
      await mc2.clock.setFixedTime(new Date("2026-12-21T10:00:00-06:00"));
      await mc2.route("**/rest/v1/rpc/metropolitano_mi_inscripcion", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(grupo) }));
      await mc2.goto(BASE + "/metropolitano-mi-inscripcion.html#t=" + TOK);
      await mc2.waitForSelector("#ficha:not(.hidden)", { timeout: 8000 });
      igual("después del 20, los clásicos no se pueden agregar", await mc2.locator("[data-torneo]").evaluateAll((cs) => cs.map((c) => c.value + (c.disabled ? "×" : ""))), ["A×", "B×", "U14×", "BLITZ×"]);
      cierto("y lo dice", /cerró el 20 de diciembre/.test(await mc2.textContent("[data-torneos-cambio]")));
      await mc2.close();
      igual("sin errores al agregar un torneo", mtErr, []);
      await mt.close(); await ctxT.close();
    }
    cierto("dice que el pago se rechazó, con el motivo, y deja subir otro comprobante", /No se pudo verificar el pago\./.test(await mi.textContent("#pago-estado")) && /El comprobante no se lee/.test(await mi.textContent("#pago-estado")) && await mi.isVisible("#pago-nuevo"), await mi.textContent("#pago-estado"));
    cierto("de quien viene de afuera se corrigen el viaje, el hospedaje, la comida y la placa", await mi.isVisible('[id$="-vuelo"]') && await mi.isVisible('[id$="-hdes"]') && await mi.isVisible('[id$="-placa"]') && await mi.isVisible("[data-comida]"));
    cierto("al corregir, la foto también se puede tomar con la cámara", await mi.isVisible("[data-tomar-foto]") && await mi.evaluate(() => !!window.CamaraFoto));
    await mi.fill('[id$="-tel"]', "+506 7000 0000");
    await mi.fill('[id$="-vuelo"]', "CM 456");
    await mi.selectOption('[id$="-medio"]', "avion");
    cierto("al corregir no se ofrece transporte del aeropuerto", !(await mi.locator('[id$="-tras"]').count()) && !/transporte del aeropuerto/.test(await mi.textContent("#personas")));
    await mi.locator('[data-comida="desayuno"]').check();
    cierto("del parqueo se corrigen las dos placas, y los días se ven pero no se cambian", await mi.isVisible('[id$="-placa2"]')
      && /Días con el espacio apartado: .*26.*28.*escribe a metropolitano@fcacostarica\.com/.test(await mi.textContent("#personas")) && !(await mi.locator("[data-parqueo-dia]").count()));
    await mi.fill('[id$="-placa2"]', "mot-456");
    cierto("dice cuántos comprobantes ya tiene la organización y que los nuevos se suman", /La organización tiene 1 comprobante de este pago/.test(await mi.textContent("#pago-comprobantes"))
      && await mi.isVisible("#pago-comprobantes") && /los que ya mandaste se quedan/.test(await mi.textContent("#pago-nuevo")));
    await mi.setInputFiles("#comprobante", [path.join(RAIZ, "img", "fca-logo.png"), path.join(RAIZ, "img", "logo-marca.png")]);
    cierto("se eligen dos comprobantes y se ven en la lista", (await mi.locator("#comprobante-lista [data-comprobante]").count()) === 2 && /2 comprobantes elegidos/.test(await mi.textContent("#comprobante-estado")));
    await mi.click("#guardar");
    await mi.waitForFunction(() => /Listo: se guardaron los cambios/.test(document.getElementById("msg").textContent), null, { timeout: 10000 });
    const pc = corregido && corregido.p.personas[0];
    cierto("guardar manda lo corregido y el comprobante nuevo, ya subido", corregido && corregido.p_token === TOK && pc.telefono === "+506 7000 0000" && pc.viaje.vuelo === "CM 456" && pc.viaje.medio === "avion" && pc.viaje.traslado === false
      && pc.placa === "BCD123" && pc.placa2 === "mot-456"
      && JSON.stringify(pc.comidas) === '["desayuno","cena"]' && Array.isArray(corregido.p.comprobantes) && corregido.p.comprobantes.length === 2 && corregido.p.comprobantes.every((r) => /^comprobante\//.test(r))
      && !("comprobante" in corregido.p) && subidosMi.filter((x) => /\/comprobante\//.test(x)).length === 2, JSON.stringify(corregido));
    cierto("y dice que el pago volvió a quedar por revisar", /volvió a quedar por revisar/.test(await mi.textContent("#msg")) && /por revisar/.test(await mi.textContent("#pago-estado")));
    igual("sin errores al corregir", miErr, []);
    const sinEnlace = await ctx.newPage();
    await sinEnlace.route("**/rest/v1/rpc/metropolitano_pedir_enlace", (r) => { pedido = JSON.parse(r.request().postData()); r.fulfill({ contentType: "application/json", body: '{"ok":true}' }); });
    await sinEnlace.goto(BASE + "/metropolitano-mi-inscripcion.html");
    cierto("sin el enlace, se pide con el código y el correo", await sinEnlace.isVisible("#pedir") && !(await sinEnlace.isVisible("#ficha")));
    await sinEnlace.fill("#pedir-codigo", "MET-0030"); await sinEnlace.fill("#pedir-correo", "ana@ejemplo.com");
    await sinEnlace.click("#pedir-boton");
    await sinEnlace.waitForFunction(() => /te manda el enlace/.test(document.getElementById("pedir-msg").textContent));
    igual("y la base recibe el código y el correo", pedido, { p_codigo: "MET-0030", p_correo: "ana@ejemplo.com" });
    await sinEnlace.close(); await mi.close();
    // El 30 de diciembre: el certificado de cada jugador y la encuesta.
    // (con su propio contexto: el reloj de Playwright es del contexto entero, no de la página)
    const ctxReloj = await nav.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: "block", acceptDownloads: true });
    const mc = await ctxReloj.newPage();
    const mcErr = []; mc.on("pageerror", (e) => mcErr.push(e.message));
    await mc.clock.setFixedTime(new Date("2026-12-30T18:30:00-06:00"));
    let respondida = null;
    const miaV = Object.assign({}, mia, { puede_corregir: false, pago: Object.assign({}, mia.pago, { estado: "verificado", nota: null }),
      personas: mia.personas.map((x) => Object.assign({}, x, { pago_estado: "verificado" })) });
    await mc.route("**/rest/v1/rpc/metropolitano_mi_inscripcion", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(miaV) }));
    await mc.route("**/rest/v1/rpc/metropolitano_encuesta_mia", (r) => r.fulfill({ contentType: "application/json", body: "null" }));
    await mc.route("**/rest/v1/rpc/metropolitano_encuesta_responder", (r) => { respondida = JSON.parse(r.request().postData()); r.fulfill({ contentType: "application/json", body: '{"ok":true}' }); });
    await mc.goto(BASE + "/metropolitano-mi-inscripcion.html#t=" + TOK + "&encuesta");
    await mc.waitForSelector("#ficha:not(.hidden)", { timeout: 8000 });
    cierto("el 30 de diciembre, cada jugador con su pago al día tiene su certificado de participación", await mc.locator("[data-certificado]").isVisible());
    const [cert] = await Promise.all([mc.waitForEvent("download", { timeout: 20000 }), mc.click("[data-certificado]")]);
    const pdfCert = fs.readFileSync(await cert.path());
    cierto("y baja un PDF con su nombre", pdfCert.slice(0, 5).toString() === "%PDF-" && /certificado - Ana-Mora-Solis\.pdf$/.test(cert.suggestedFilename()), cert.suggestedFilename());
    const lienzo = await mc.evaluate(async () => { const c = await window.MetroCertificado.dibujar({ nombre: "Ana", apellidos: "Mora Solis", torneos: ["B"], codigo: "MET-0030" }); return [c.width, c.height]; });
    igual("el certificado es una hoja horizontal", lienzo, [2339, 1654]);
    cierto("y la encuesta se ve (el enlace del correo lleva a ella)", await mc.locator("#encuesta").isVisible());
    await mc.click("#enc-enviar");
    cierto("sin calificar la organización no se manda, y lo dice", /Falta calificar la organización/.test(await mc.textContent("#enc-msg")) && respondida === null);
    await mc.check('input[name="enc-organizacion"][value="5"]'); await mc.check('input[name="enc-arbitraje"][value="4"]'); await mc.check('input[name="enc-volveria"][value="si"]');
    await mc.fill("#enc-comentario", "Todo muy bien");
    await mc.click("#enc-enviar");
    await mc.waitForFunction(() => /Gracias/.test(document.getElementById("enc-msg").textContent));
    igual("se manda con el enlace, lo calificado y el comentario", respondida, { p_token: TOK, p_respuestas: { organizacion: "5", arbitraje: "4", volveria: "si" }, p_comentario: "Todo muy bien" });
    igual("sin errores en el certificado y la encuesta", mcErr, []);
    await mc.close();
    // Antes del 30, no hay certificado ni encuesta.
    const ctxAntes = await nav.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: "block" });
    const ma = await ctxAntes.newPage();
    await ma.clock.setFixedTime(new Date("2026-12-20T10:00:00-06:00"));
    await ma.route("**/rest/v1/rpc/metropolitano_mi_inscripcion", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(miaV) }));
    await ma.goto(BASE + "/metropolitano-mi-inscripcion.html#t=" + TOK);
    await ma.waitForSelector("#ficha:not(.hidden)", { timeout: 8000 });
    cierto("antes del 30 de diciembre no hay certificado ni encuesta", !(await ma.locator("[data-certificado]").count()) && !(await ma.locator("#encuesta").isVisible()));
    await ma.close(); await ctxReloj.close(); await ctxAntes.close();

    /* ----- La acreditación en la entrada ----- */
    console.log("   La acreditación");
    const filaAcr = (o) => Object.assign({ estado: "activa", torneos: [], condicion: [], comidas: [], acompanantes: 0, foto: "foto/x/f.png", pago_estado: "verificado", nacimiento: "1990-01-01", sexo: "f", hospedaje: false, parqueo: false }, o);
    const filasAcr = [filaAcr({ id: "a1", numero: 40, rol: "jugador", nombre: "Ana", apellidos: "Mora Solís", nombre_fide: "Mora Solis, Ana", torneos: ["A"], titulo: "WCM", pago_estado: "por_revisar" }),
      // El parqueo, con dos placas y apartado hoy (sea cual sea el día en que corre la prueba) y otro día.
      filaAcr({ id: "a2", numero: 41, rol: "arbitro", nombre: "Rosa", apellidos: "Vega", parqueo: true, placa: "BCD123", placa2: "MOT456", parqueo_dias: [HOY_CR, "2030-01-01"].sort() }),
      filaAcr({ id: "a3", numero: 42, rol: "entrenador", nombre: "Juan", apellidos: "Solís", parqueo: true, placa: "JKL789", placa2: "XYZ321", parqueo_dias: [HOY_CR] }),
      filaAcr({ id: "a4", numero: 43, rol: "acompanante", nombre: "Eva", apellidos: "Ríos", parqueo: true, placa: "QRS555", parqueo_dias: ["2030-01-01"] })];
    let entradaPedida = [];
    const ac = await ctx.newPage();
    const acErr = []; ac.on("pageerror", (e) => acErr.push(e.message));
    let acreditado = null;
    await ac.addInitScript(() => {
      // Un lector de QR de prueba: «lee» el gafete de la jugadora apenas se abre la cámara.
      window.BarcodeDetector = class { async detect() { return [{ rawValue: window.__qrPrueba || "https://ajedrez-integral.com/metropolitano-2026#mi-ronda=" + encodeURIComponent("Mora Solis, Ana") }]; } };
      navigator.mediaDevices.getUserMedia = async () => { const c = document.createElement("canvas"); c.width = 64; c.height = 64; c.getContext("2d").fillRect(0, 0, 64, 64); return c.captureStream(5); };
    });
    await ac.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await ac.route("**/rest/v1/profiles**", (r) => r.fulfill({ contentType: "application/json", body: '{"is_admin":true}' }));
    await ac.route("**/rest/v1/metropolitano_inscripciones**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(filasAcr) }));
    await ac.route("**/storage/v1/object/**", (r) => r.fulfill({ contentType: "image/png", body: fs.readFileSync(path.join(RAIZ, "img", "fca-logo.png")) }));
    // La base devuelve solo la llegada (metropolitano_acreditar_llegada), no la fila entera.
    await ac.route("**/rest/v1/rpc/metropolitano_acreditar_llegada", (r) => { acreditado = JSON.parse(r.request().postData());
      const x = filasAcr.find((f) => f.id === acreditado.p_id); x.acreditado_en = acreditado.p_llego ? "2026-12-26T13:30:00Z" : null;
      r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: x.id, acreditado_en: x.acreditado_en }) }); });
    // La entrada al parqueo, como la contesta metropolitano_parqueo_entrada: la primera placa entra;
    // a Juan (otro celular de la entrada ya lo dejó pasar) la base le dice que ese cupo ya ingresó.
    await ac.route("**/rest/v1/rpc/metropolitano_parqueo_entrada", (r) => {
      const q = JSON.parse(r.request().postData()); entradaPedida.push(q.p_placa);
      const base = { dia: HOY_CR, entro: HOY_CR + "T14:05:00Z" };
      r.fulfill({ contentType: "application/json", body: JSON.stringify(q.p_placa === "BCD123" ? Object.assign(base, { ok: true, estado: "entra", entro_placa: "BCD123" })
        : Object.assign(base, { ok: false, estado: "ya_ingreso", entro_placa: "JKL789", error: "Ya ingresó ese cupo hoy, con la placa JKL789." })) }); });
    await ac.goto(BASE + "/metropolitano-acreditacion.html");
    await ac.waitForFunction(() => /0 de 4/.test(document.getElementById("cifras").textContent), null, { timeout: 15000 });
    await ac.fill("#buscar", "bcd 123");
    await ac.waitForSelector("#resultados li");
    const tarjetaRosa = await ac.textContent("#resultados");
    cierto("se busca por la placa, y la tarjeta dice las dos placas (un solo espacio) y los días, con hoy marcado", /MET-0041 · Rosa Vega/.test(tarjetaRosa)
      && /SÍ TIENE PARQUEO/.test(tarjetaRosa) && /Placas BCD123 o MOT456/.test(tarjetaRosa) && /Un solo espacio: entra un vehículo a la vez/.test(tarjetaRosa) && /\(hoy\)/.test(tarjetaRosa), tarjetaRosa);
    cierto("y el «sí tiene parqueo» se ve en grande, en su recuadro verde", await ac.locator("#resultados .metro-parqueo .metro-parqueo-si").first().evaluate((e) => e.checkVisibility() && parseFloat(getComputedStyle(e).fontSize) >= 24));
    cierto("hoy tiene el espacio: un botón por placa para anotar la entrada", (await ac.locator("[data-entra-placa]").evaluateAll((xs) => xs.map((x) => x.dataset.entraPlaca))).join() === "BCD123,MOT456");
    await ac.click('[data-entra-placa="BCD123"]');
    await ac.waitForFunction(() => /Entra al parqueo: placa BCD123/.test(document.getElementById("estado").textContent));
    cierto("al entrar, la base lo anota y la tarjeta dice con qué placa entró hoy (sin más botones)", entradaPedida.join() === "BCD123"
      && /Hoy ya entró con la placa BCD123/.test(await ac.textContent("#resultados")) && (await ac.locator("[data-entra-placa]").count()) === 0);
    await ac.fill("#buscar", "MOT456");
    await ac.waitForFunction(() => /Ya ingresó ese cupo hoy, con la placa BCD123/.test(document.getElementById("resultados").textContent));
    cierto("si llega la otra placa, la tarjeta dice en grande que ese cupo ya ingresó hoy", /La placa MOT456 no tiene espacio hoy/.test(await ac.textContent("#resultados")));
    await ac.fill("#buscar", "XYZ321");
    await ac.waitForSelector('[data-entra-placa="XYZ321"]');
    await ac.click('[data-entra-placa="XYZ321"]');
    await ac.waitForSelector("dialog[open]", { timeout: 5000 });
    cierto("si otro celular ya lo dejó pasar, la base contesta que ese cupo ya ingresó y sale el aviso que hay que cerrar", /Ese cupo ya ingresó hoy/.test(await ac.textContent("body"))
      && /con la placa JKL789/.test(await ac.textContent("body")));
    await ac.keyboard.press("Escape");
    await ac.fill("#buscar", "QRS555");
    await ac.waitForSelector("#resultados li");
    cierto("quien no apartó hoy: lo dice y no hay botón", /Hoy no tiene el espacio apartado/.test(await ac.textContent("#resultados")) && (await ac.locator("[data-entra-placa]").count()) === 0);
    await ac.fill("#buscar", "");
    await ac.click("#escanear");
    await ac.waitForFunction(() => /Encontrado con el QR/.test(document.getElementById("estado").textContent), null, { timeout: 8000 });
    cierto("el QR del gafete encuentra a la jugadora, y avisa que su pago está por revisar", /MET-0040 · WCM Ana Mora Solís/.test(await ac.textContent("#resultados")) && /El pago está por revisar/.test(await ac.textContent("#resultados")));
    await ac.click("#resultados button:has-text('Llegó')");
    await ac.waitForFunction(() => /✓ Llegó:/.test(document.getElementById("resultados").textContent));
    igual("«Llegó» lo anota la base", acreditado, { p_id: "a1", p_llego: true });
    cierto("y cuenta quién llegó y quién falta", /1 de 4/.test(await ac.textContent("#cifras")) && /Árbitros: falta 1 de 1/.test(await ac.textContent("#faltan")));
    // El QR de quien no juega y tiene parqueo (#parqueo=…): la encuentra por su nombre, y lo que
    // vale es la inscripción, no las placas que diga el QR.
    await ac.evaluate(() => { window.__qrPrueba = "https://ajedrez-integral.com/metropolitano-2026#parqueo=" + encodeURIComponent("Rios, Eva") + "&p=ZZZ999&d=26"; });
    await ac.click("#escanear");
    await ac.waitForFunction(() => /MET-0043/.test(document.getElementById("resultados").textContent), null, { timeout: 8000 });
    const tarjetaEva = await ac.textContent("#resultados");
    cierto("el QR del parqueo de una acompañante la encuentra, con la placa de la inscripción (no la del QR)", /MET-0043 · Eva Ríos/.test(tarjetaEva) && /SÍ TIENE PARQUEO/.test(tarjetaEva) && /Placa QRS555/.test(tarjetaEva) && !/ZZZ999/.test(tarjetaEva), tarjetaEva);
    igual("sin errores en la acreditación", acErr, []);
    await ac.close();

    /* ----- ¿Quién viene? ----- */
    console.log("   ¿Quién viene?");
    const qv = await ctx.newPage();
    const qvErr = []; qv.on("pageerror", (e) => qvErr.push(e.message));
    await qv.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await qv.route("**/rest/v1/rpc/metropolitano_quien_viene", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({
      A: { total: 3, lista: [{ nombre: "Luis Brenes", titulo: "IM", fed: "CRC", elo: 2400, delegacion: "Club Heredia" }, { nombre: "Ana <b>Mora</b>", titulo: "WCM", fed: "PAN", elo: 1950, delegacion: null, pendientes: ["foto", "pago"] }] },
      BLITZ: { total: 1, lista: [] } }) }));
    await qv.goto(BASE + "/metropolitano-2026.html");
    await qv.click("#ficha-quien-viene a");
    await qv.waitForFunction(() => { const d = document.getElementById("quien-viene"); return d && d.open && /Luis Brenes/.test(d.textContent); });
    const tq = await qv.textContent("#quien-viene");
    cierto("«¿Quién viene?» lista a los del A por Elo y cuenta a los que no autorizaron su nombre", /1\. IM Luis Brenes/.test(tq) && /2\. WCM Ana <b>Mora<\/b>/.test(tq) && /y 1 más que no autorizó publicar su nombre/.test(tq) && /Metropolitano B \(0\)/.test(tq), tq);
    cierto("quien fue aceptada con algo pendiente sale en la lista, con lo que le falta escrito", /2\. WCM Ana <b>Mora<\/b>Pendiente: foto, pago/.test(tq) && !/Luis BrenesPendiente/.test(tq), tq);
    await qv.click("#quien-viene button:has-text('Metropolitano Blitz')");
    cierto("y en otro torneo dice cuántos van", /1 jugador inscrito/.test(await qv.textContent("#quien-viene")));
    await qv.keyboard.press("Escape");
    await qv.click("#metro-idioma"); await qv.click("#metro-idiomas [data-idioma='en']");
    cierto("en inglés, la ficha y su ventana", /Who is coming\?/.test(await qv.textContent("#ficha-quien-viene")) && /players registered|player registered/.test(await qv.textContent("#quien-viene")));
    // (de vuelta al español: el idioma se recuerda, y las pruebas que siguen son en español)
    await qv.click("#metro-idioma"); await qv.click("#metro-idiomas [data-idioma='es']");
    igual("sin errores en «¿Quién viene?»", qvErr, []);
    await qv.close();

    // La página de información del torneo (metropolitano-2026.html).
    console.log("   La página de información");
    async function info(sala, cuando) {
      // El reloj de Playwright es de todo el contexto: con una hora puesta, uno aparte.
      const pg = await (cuando ? await nav.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: "block" }) : ctx).newPage();
      if (cuando) await pg.clock.setFixedTime(new Date(cuando));
      const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
      await pg.route("**/rest/v1/salas_torneo**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify([].concat(sala || [])) }));
      // Sin ejercicios todavía: los publicados durante el torneo no cambian esta prueba (los mira verificar-metropolitano-ejercicios.js).
      await pg.route("**/data/metropolitano-ejercicios.json", (r) => r.fulfill({ contentType: "application/json", body: '{"rondas":{}}' }));
      await pg.goto(BASE + "/metropolitano-2026.html#premios");
      await pg.waitForFunction(() => document.querySelector("#ficha-resultados .metro-ficha"));
      return { pg, errs };
    }
    const i1 = await info(null);
    cierto("sin la tarjeta de «Torneos», resultados dice «Pronto»",
      (await i1.pg.getAttribute("#ficha-resultados .metro-ficha", "aria-disabled")) === "true" && /Pronto/.test(await i1.pg.textContent("#ficha-resultados")));
    // Lo más esperado: debajo de la cuenta regresiva y antes de las demás fichas, con su candado.
    const pendientes = await i1.pg.evaluate(() => {
      const fichas = [...document.querySelectorAll("main .metro-ficha")];
      const ultimas = fichas.slice(0, 2);
      return { titulos: ultimas.map((f) => f.querySelector(".metro-ficha-titulo").textContent),
        bloqueadas: ultimas.every((f) => f.getAttribute("aria-disabled") === "true" && !f.hasAttribute("href") && f.tabIndex === 0 && /Muy pronto/.test(f.textContent) && !!f.closest("#estelares")) };
    });
    igual("partidas en vivo y ejercicios de la ronda son las primeras fichas de la página, bloqueadas como «Muy pronto»", pendientes, { titulos: ["Partidas en vivo", "Ejercicios de la ronda"], bloqueadas: true });
    cierto("la dirección #premios abre su ventana", await i1.pg.evaluate(() => document.getElementById("premios").open));
    igual("los premios, de las bases: 4 tablas y el 1.er lugar del A en $700", [await i1.pg.locator("#premios-tablas table").count(), (await i1.pg.locator("#premios-tablas tr").first().textContent()).replace(/\s+/g, " ").trim()], [4, "1.er lugar$700.00"]);
    igual("el calendario: 9 rondas de A, B y U14 y el blitz", await i1.pg.locator("#calendario-tablas tbody tr").count(), 28);
    cierto("el calendario abre con el congresillo técnico del viernes 25 a las 7 p. m., con su enlace a Meet",
      /Congresillo técnico.*[Vv]iernes,? 25 de diciembre, 7:00/.test((await i1.pg.textContent("#calendario-tablas .metro-caja")).replace(/\s+/g, " "))
      && (await i1.pg.getAttribute("#calendario-tablas .metro-caja a", "href")) === "https://meet.google.com/bvg-ztii-hmm");
    cierto("los costos con los cuatro torneos y los métodos de pago", (await i1.pg.locator("#costos-tabla tbody tr").count()) === 4 && (await i1.pg.locator("#costos-metodos .metro-caja").count()) === 4);
    cierto("la cuenta regresiva dice qué sigue", /Lo próximo|terminó/.test(await i1.pg.textContent("#hoy-principal")));
    if (Date.now() < new Date("2026-12-25T19:00:00-06:00").getTime())
      cierto("antes del 25, lo próximo es el congresillo, con el enlace a Meet a la vista",
        /Lo próximo: El congresillo técnico.*viernes,? 25 de diciembre, 7:00/.test(await i1.pg.textContent("#hoy-principal"))
        && await i1.pg.isVisible("#hoy-meet") && (await i1.pg.getAttribute("#hoy-meet", "href")) === "https://meet.google.com/bvg-ztii-hmm");
    await i1.pg.keyboard.press("Escape");
    const [ics] = await Promise.all([i1.pg.waitForEvent("download"), i1.pg.click("#hoy-ics")]);
    const textoIcs = fs.readFileSync(await ics.path(), "utf8");
    igual("«Agregar a mi calendario» baja el congresillo y las 28 rondas, en hora de Costa Rica", [(textoIcs.match(/BEGIN:VEVENT/g) || []).length, /DTSTART;TZID=America\/Costa_Rica:20261226T090000/.test(textoIcs), /DTSTART;TZID=America\/Costa_Rica:20261225T190000/.test(textoIcs)], [29, true, true]);
    // La portada es blanca también en modo oscuro: «Bases (PDF)» se tiene que
    // leer (4,5:1 contra el fondo real) en claro y en oscuro. En oscuro quedaba
    // blanco sobre blanco.
    const medirPortada = () => i1.pg.evaluate(() => {
      const rgb = (t) => (t.match(/[\d.]+/g) || []).slice(0, 4).map(Number);
      const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
      const razon = (x, y) => { const [l1, l2] = [lum(x), lum(y)].sort((m, n) => n - m); return Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100; };
      const fondo = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] > 0) return c.slice(0, 3); } return [255, 255, 255]; };
      return [...document.querySelectorAll(".metro-portada a, .metro-portada p")].filter((e) => e.checkVisibility() && e.textContent.trim())
        .map((e) => ({ texto: e.textContent.trim().slice(0, 30), razon: razon(rgb(getComputedStyle(e).color), fondo(e)) }));
    });
    const portadaClara = await medirPortada();
    await i1.pg.evaluate(() => document.documentElement.classList.add("dark"));
    const portadaOscura = await medirPortada();
    await i1.pg.evaluate(() => document.documentElement.classList.remove("dark"));
    cierto("en la portada, «Bases (PDF)» y los demás textos se leen (4,5:1) en claro y en oscuro",
      portadaClara.some((x) => /Bases/.test(x.texto)) && [...portadaClara, ...portadaOscura].every((x) => x.razon >= 4.5), JSON.stringify({ portadaClara, portadaOscura }));
    // Las bases se abren en la ventanita de encima (js/visor-documento.js), no
    // en otra pestaña: nadie se va de la página. Y «Atrás» la cierra.
    const pestanas = [];
    ctx.on("page", (p) => pestanas.push(p));
    const antes = i1.pg.url();
    await i1.pg.click("a.metro-ficha[data-visor]");
    await i1.pg.waitForFunction(() => document.querySelector("dialog.visor-doc[open] .visor-doc-pagina[data-pagina='2'] canvas"), null, { timeout: 30000 });
    const visto = await i1.pg.evaluate(() => {
      const d = document.querySelector("dialog.visor-doc");
      const c = d.querySelector("canvas");
      return { titulo: d.querySelector("h2").textContent, paginas: d.querySelectorAll(".visor-doc-pagina").length,
        ancho: c.getBoundingClientRect().width > 200, bajar: d.querySelector("a.visor-doc-boton").getAttribute("href").replace(location.origin + "/", ""),
        visible: d.checkVisibility(), texto: /Invitación/.test((d.querySelector(".visor-doc-pagina[data-pagina='2'] .sr-only") || {}).textContent || "") };
    });
    igual("las bases se abren encima de la página, con sus 14 páginas pintadas y escritas", visto,
      { titulo: "Bases del Metropolitano 2026", paginas: 14, ancho: true, bajar: "documentos/metropolitano-2026/bases-metropolitano-2026.pdf", visible: true, texto: true });
    igual("y no se abre ninguna otra pestaña", pestanas.length, 0);
    await i1.pg.click("dialog.visor-doc [aria-label='Más grande']");
    await i1.pg.waitForFunction(() => { const c = document.querySelector(".visor-doc-pagina canvas"), f = document.querySelector(".visor-doc-cuerpo"); return c && c.getBoundingClientRect().width > f.clientWidth * 1.3; });
    cierto("«Más grande» agranda la página", true);
    await i1.pg.goBack();
    await i1.pg.waitForFunction(() => !document.querySelector("dialog.visor-doc").open);
    igual("«Atrás» cierra la ventanita y deja a la persona en la página", i1.pg.url(), antes);
    // Una ventana del torneo, también: «Atrás» la cierra sin salir.
    await i1.pg.click("a[href='#costos']");
    await i1.pg.goBack();
    await i1.pg.waitForFunction(() => !document.getElementById("costos").open);
    cierto("«Atrás» con la ventana de costos abierta la cierra, sin salir", /metropolitano-2026\.html/.test(i1.pg.url()));
    // Qué hacer en el tiempo libre y Mientras esperas, los del Centroamericano.
    await i1.pg.click("a[href='#paseos']");
    igual("«Qué hacer en el tiempo libre» trae los 14 paseos", await i1.pg.locator("#paseos-lista li.paseo").count(), 14);
    // La agenda de estos días (pedido del dueño, 23/12/2026): lo que ya pasó no sale.
    const agenda = await i1.pg.evaluate(() => {
      const caja = document.createElement("div"), real = window.HoraCR.hoy, r = {};
      for (const dia of ["2026-12-23", "2026-12-27", "2026-12-28", "2027-01-04"]) {
        window.HoraCR.hoy = () => dia;
        window.PaseosSabana.pintarAgenda(caja, "es");
        r[dia] = { n: caja.querySelectorAll("li.paseo").length, cierre: !!caja.querySelector(".paseo-cierre"), oculta: caja.hidden };
      }
      window.HoraCR.hoy = () => "2026-12-23";
      window.PaseosSabana.pintarAgenda(caja, "es");
      r.texto = caja.textContent;
      r.fuentes = window.PaseosSabana.AGENDA.every((a) => /^https:/.test(a.fuente) && ["es", "en", "fr"].every((l) => a.nombre[l] && a.lugar[l] && a.texto[l]));
      window.HoraCR.hoy = real;
      return r;
    });
    igual("la agenda quita sola lo que ya pasó, y el aviso de calles cerradas después del 26",
      [agenda["2026-12-23"], agenda["2026-12-27"], agenda["2026-12-28"], agenda["2027-01-04"]],
      [{ n: 7, cierre: true, oculta: false }, { n: 4, cierre: false, oculta: false }, { n: 2, cierre: false, oculta: false }, { n: 0, cierre: false, oculta: true }]);
    cierto("trae la Villa Navideña (y que está agotada), el tope, los conciertos y Zapote, con su fuente y en los tres idiomas",
      agenda.fuentes && /Villa Navideña/.test(agenda.texto) && /agotadas/.test(agenda.texto) && /Tope Nacional/.test(agenda.texto) && /Concierto después del tope/.test(agenda.texto) && /Zapote/.test(agenda.texto));
    await i1.pg.click("#paseos-lista button[data-filtro='ninos']");
    const ninos = await i1.pg.evaluate(() => [...document.querySelectorAll("#paseos-lista li.paseo")].filter((l) => l.checkVisibility()).length);
    cierto("y el filtro «Para niños» deja solo los suyos", ninos > 0 && ninos < 14, ninos);
    await i1.pg.keyboard.press("Escape");
    const juegos = await i1.pg.evaluate(() => [...document.querySelectorAll("#esperas a.espera")].map((a) => a.getAttribute("href")));
    igual("«Mientras esperas» trae los juegos, los de la Academia como invitado del Metropolitano", juegos,
      ["entreno/aprende-a-jugar.html?invitado=metropolitano", "confites.html", "batalla-naval.html?invitado=metropolitano", "buscaminas.html", "estilo-muestra.html"]);
    cierto("y cada juego se abre encima, sin otra pestaña", await i1.pg.evaluate(() => [...document.querySelectorAll("#esperas a.espera")].every((a) => a.dataset.visor && !a.target)));
    // «Si vienes de otro país»: recomendaciones, con su aviso y solo enlaces oficiales.
    await i1.pg.click("a[href='#ingreso']");
    const ingreso = await i1.pg.evaluate(() => {
      const d = document.getElementById("ingreso");
      return { abierta: d.open, aviso: /solo recomendaciones, no información oficial/.test(d.textContent) && /responsable/.test(d.textContent),
        enlaces: [...d.querySelectorAll("a[href^='http']")].every((a) => /\.go\.cr\/|visitcostarica\.com\//.test(a.href) && a.target === "_blank"),
        correos: [...d.querySelectorAll("a[href^='mailto:']")].map((a) => a.getAttribute("href")) };
    });
    igual("«Si vienes de otro país» dice que son recomendaciones y enlaza solo a fuentes oficiales", ingreso,
      { abierta: true, aviso: true, enlaces: true, correos: ["mailto:metropolitano@fcacostarica.com", "mailto:visascr@migracion.go.cr"] });
    await i1.pg.keyboard.press("Escape");
    await i1.pg.click("#ficha-hospedaje a");
    await i1.pg.waitForFunction(() => { const d = document.getElementById("hospedaje"); return d && d.open; });
    cierto("la ficha «Hospedaje en el Estadio Nacional» abre sus condiciones: la puerta a las 10:30 p.m., la cancha y la ropa de cama",
      /La puerta se cerrará a las 10:30 p\. m\./.test(await i1.pg.textContent("#hospedaje")) && /ingresar a la cancha/.test(await i1.pg.textContent("#hospedaje"))
      && /Debes traer tu propia ropa de cama/.test(await i1.pg.textContent("#hospedaje")) && /GM, IM y WGM/.test(await i1.pg.textContent("#hospedaje")));
    await i1.pg.keyboard.press("Escape");
    await i1.pg.click("#ficha-alimentacion a");
    await i1.pg.waitForFunction(() => { const d = document.getElementById("alimentacion"); return d && d.open; });
    const alimTx = await i1.pg.textContent("#alimentacion");
    cierto("la ficha «Alimentación» abre el menú de Angie: que se le pide y se le paga a ella, el contacto, quién recibe qué de la organización y los platos",
      /se le pide y se le paga directamente a ella/.test(alimTx) && /no la vende ni la cobra/.test(alimTx)
      && (await i1.pg.locator('#alimentacion a[href="tel:+50688636822"]').count()) === 1 && (await i1.pg.locator('#alimentacion a[href="https://wa.me/50688636822"][target="_blank"]').count()) === 1
      && /GM, IM y WGM invitados:/.test(alimTx) && /Árbitros: el almuerzo de este menú/.test(alimTx) && /Todas las demás personas: contacten a Angie/.test(alimTx)
      && (await i1.pg.locator("#alimentacion [data-plato-angie]").count()) === 11, alimTx);
    cierto("y la nota de costos ya no dice que la organización cobra la alimentación", /La alimentación la ofrece Angie por aparte/.test(await i1.pg.textContent("#costos-notas"))
      && !/el hospedaje y la alimentación se piden/.test(await i1.pg.textContent("#costos-notas")));
    await i1.pg.keyboard.press("Escape");
    // El orden: primero la ronda de quien juega; el aviso de «Mi ronda» también en la portada.
    igual("los grupos de fichas, por importancia, y ninguna ficha vacía ni repetida", await i1.pg.evaluate(() => {
      const t = [...document.querySelectorAll("#fichas .metro-ficha-titulo")].map((e) => e.textContent);
      return [[...document.querySelectorAll("#fichas .metro-grupo")].map((e) => e.textContent), t[0], t.length, new Set(t).size];
    }), [["Para jugar tu ronda", "Inscripción, reglas y premios", "Comida, hospedaje y viaje", "Actividades y más"], "Mi ronda y mi mesa", 22, 22]);
    const conMiRonda = async (abrir) => {
      await abrir();
      const abierta = await i1.pg.evaluate(() => { const d = document.getElementById("mi-ronda"); return !!d && d.open; });
      await i1.pg.keyboard.press("Escape");
      await i1.pg.waitForFunction(() => { const d = document.getElementById("mi-ronda"); return !d || !d.open; });
      return abierta;
    };
    igual("el botón de la portada y el profe abren «Mi ronda y mi mesa»", [
      await conMiRonda(() => i1.pg.click("#boton-mi-ronda")),
      await conMiRonda(async () => { await i1.pg.click("#profe-ayuda-boton"); await i1.pg.click("[data-pregunta='mesa']"); await i1.pg.click("#profe-ayuda-panel [data-accion]"); }),
    ], [true, true]);
    // El profe Oscar: el botón, la lista, una respuesta con lo que dice la página y su ventana.
    await i1.pg.click("#profe-ayuda-boton");
    cierto("el profe Oscar se presenta y ofrece sus preguntas", /Soy el profe Oscar/.test(await i1.pg.textContent("#profe-ayuda-panel")) && (await i1.pg.locator("#profe-ayuda-panel [data-pregunta]").count()) >= 9);
    await i1.pg.click("#profe-ayuda-panel [data-pregunta='sigue']");
    cierto("«¿Qué sigue?» contesta lo mismo que la cuenta regresiva", (await i1.pg.textContent("#profe-ayuda-panel .profe-ayuda-texto")).startsWith((await i1.pg.textContent("#hoy-principal")).trim()));
    await i1.pg.click("#profe-ayuda-panel [data-accion]");
    cierto("y su botón abre el calendario, con el profe apartado", await i1.pg.evaluate(() => document.getElementById("calendario").open && !document.getElementById("profe-ayuda-boton").checkVisibility()));
    await i1.pg.keyboard.press("Escape");
    await i1.pg.waitForFunction(() => !document.getElementById("calendario").open);
    igual("al cerrar, el foco vuelve al botón del profe", await i1.pg.evaluate(() => document.activeElement.id), "profe-ayuda-boton");
    igual("cada respuesta del profe lleva a algo que existe, con un dibujo que existe", await i1.pg.evaluate(() => window.MetroProfe.ORDEN
      .filter(([k, , href]) => (href[0] === "#" && !document.getElementById(href.slice(1))) || ["es", "en", "fr"].some((l) => (window.MetroProfe.T[l][k] || []).length !== 3)).map(([k]) => k)), []);
    igual("los dibujos y las páginas del profe", await i1.pg.evaluate(async () => {
      const u = window.MetroProfe.ORDEN.flatMap(([, , href, pose]) => ["img/avatar-profe-oscar/" + pose + ".webp"].concat(/^[a-z-]+\.html/.test(href) ? [href] : []));
      const r = await Promise.all(u.map((x) => fetch(x))); return u.filter((x, i) => !r[i].ok);
    }), []);
    // Los idiomas: cada texto de la página tiene su inglés y su francés, y lo
    // que se arma con datos se vuelve a pintar en el idioma.
    for (const [lang, boton, ronda, mes] of [["en", "English", "Round 1", /December/], ["fr", "Français", "Ronde 1", /décembre/]]) {
      await i1.pg.click("#metro-idioma");
      await i1.pg.click("#metro-idiomas [data-idioma='" + lang + "']");
      const r = await i1.pg.evaluate(() => {
        const limpio = (t) => String(t || "").replace(/\s+/g, " ").trim();
        const fuera = (el) => !el || !!el.closest("script, style, [data-no-traducir]");
        const mapa = (document.documentElement.lang === "en" ? window.MetropolitanoEN : window.MetropolitanoFR).textos;
        const espanol = new Set(Object.keys(mapa));
        const sin = [];
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
        while ((n = w.nextNode())) {
          if (fuera(n.parentElement)) continue;
          const t = limpio(n.nodeValue);
          // Un texto que quedó en español: es una clave del mapa (o no está en él) y no es su traducción.
          if (t && /[A-Za-zÁÉÍÓÚáéíóúñ]/.test(t) && !Object.values(mapa).includes(t) && (espanol.has(t) || !(t in mapa))) sin.push(t);
        }
        return { lang: document.documentElement.lang, sin: [...new Set(sin)], calendario: document.querySelector("#calendario-tablas tbody th").textContent,
          fecha: document.querySelector("#calendario-tablas tbody td").textContent, titulo: document.title };
      });
      igual(boton + ": ningún texto de la página queda en español", r.sin, []);
      await i1.pg.click("#profe-ayuda-boton");
      cierto(boton + ": el profe Oscar, en " + boton, (lang === "en" ? /I’m Coach Oscar/ : /Je suis le prof Oscar/).test(await i1.pg.textContent("#profe-ayuda-panel")));
      await i1.pg.keyboard.press("Escape");
      cierto(boton + ": las condiciones del hospedaje, en " + boton, (lang === "en" ? /The door closes at 10:30 p\.m\./ : /La porte ferme à 22 h 30/).test(await i1.pg.textContent("#hospedaje"))
        && (lang === "en" ? /Lodging at the Estadio Nacional/ : /Hébergement au Stade national/).test(await i1.pg.textContent("#ficha-hospedaje")));
      cierto(boton + ": el menú de Angie, en " + boton, (lang === "en" ? /Meals are offered separately by Angie/ : /Les repas sont proposés à part par Angie/).test(await i1.pg.textContent("#alimentacion"))
        && (lang === "en" ? /Spaghetti bolognese/ : /Spaghetti bolognaise/).test(await i1.pg.textContent("#alimentacion"))
        && (lang === "en" ? /Meals/ : /Repas/).test(await i1.pg.textContent("#ficha-alimentacion")));
      cierto(boton + ": el calendario y sus fechas, en " + boton, r.lang === lang && r.calendario === ronda && mes.test(r.fecha), r);
    }
    await i1.pg.click("#metro-idioma");
    await i1.pg.click("#metro-idiomas [data-idioma='es']");
    cierto("y de vuelta al español, todo como estaba", await i1.pg.evaluate(() => document.documentElement.lang === "es" && /Ronda 1/.test(document.querySelector("#calendario-tablas tbody th").textContent) && document.querySelector("#fichas-titulo").textContent === "Todo el torneo"));
    igual("sin errores en la página de información", i1.errs, []);
    const i2 = await info({ clave: "metropolitano-2026", enlaces: [
      { url: "https://ajedrez-integral.com/metropolitano-2026.html", texto: "Toda la información" },
      { url: "https://s1.chess-results.com/tnr1.aspx", texto: "Metropolitano A" }, { url: "https://s1.chess-results.com/tnr2.aspx", texto: "Metropolitano B" },
      { url: "https://lichess.org/broadcast/metropolitano-2026/AbCdEf12", texto: "En vivo" }] });
    await i2.pg.waitForFunction(() => document.querySelector("#ficha-partidas a"));
    igual("con los enlaces en «Torneos», las partidas llevan a Lichess", await i2.pg.getAttribute("#ficha-partidas a", "href"), "https://lichess.org/broadcast/metropolitano-2026/AbCdEf12");
    await i2.pg.keyboard.press("Escape");
    await i2.pg.click("#ficha-resultados a");
    cierto("y con dos torneos en chess-results, se elige la categoría", await i2.pg.evaluate(() => document.getElementById("resultados").open) && (await i2.pg.locator("#resultados-lista a").count()) === 2);
    await i2.pg.route("https://s1.chess-results.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<p>Clasificación</p>" }));
    await i2.pg.click("#resultados-lista a >> nth=1");
    await i2.pg.waitForFunction(() => { const f = document.querySelector("dialog.visor-doc[open] iframe"); return f && /tnr2/.test(f.src); });
    cierto("una categoría de chess-results se abre encima, en un marco", true);
    igual("con «Abrir aparte» para quien la quiera en otra pestaña", await i2.pg.getAttribute("dialog.visor-doc a.visor-doc-boton", "target"), "_blank");
    await i2.pg.click("dialog.visor-doc .visor-doc-cerrar");
    await i2.pg.waitForFunction(() => !document.querySelector("dialog.visor-doc").open && document.getElementById("resultados").open);
    cierto("«Cerrar» vuelve a la lista de categorías", true);
    cierto("las partidas de Lichess también se abren encima", await i2.pg.getAttribute("#ficha-partidas a", "data-visor") === "Partidas en vivo");
    // Las salas que crea «Pareo para DGT» (una por categoría): encienden la
    // ficha solas, desde la ronda 1 de cada una y no antes (se crean para ensayar).
    const deDgt = (cat, id, tnr) => ({ clave: "international-tournament-" + cat, nombre: "XLVII Metropolitano International Tournament " + cat, tipo: "lichess", lichess_id: id, visible: true,
      enlaces: [{ url: "https://lichess.org/broadcast/metropolitano-" + cat + "/" + id, texto: "Verlo directo en Lichess" }],
      pizarras: [{ url: "https://chess-results.com/tnr" + tnr + ".aspx?lan=2", titulo: "Clasificación" }] });
    const salasDgt = [{ clave: "metropolitano-2026", tipo: "enlaces", enlaces: [], pizarras: [] }, deDgt("a", "AAAAaaaa", 1559854), deDgt("b", "BBBBbbbb", 1559860), deDgt("u14", "CCCCcccc", 1559863), deDgt("otro", "DDDDdddd", 1503400)];
    const fichaPartidas = (pg) => pg.evaluate(() => { const f = document.querySelector("#ficha-partidas .metro-ficha"); return [f.getAttribute("href"), f.getAttribute("aria-disabled")]; });
    const i3 = await info(salasDgt, "2026-12-26T08:59:00-06:00");
    await i3.pg.waitForTimeout(400);
    igual("antes de la ronda 1, las salas de Pareo para DGT no encienden «Partidas en vivo»", await fichaPartidas(i3.pg), [null, "true"]);
    await i3.pg.clock.setFixedTime(new Date("2026-12-26T09:00:00-06:00"));
    await i3.pg.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await i3.pg.waitForFunction(() => document.querySelector("#ficha-partidas a"), null, { timeout: 5000 }).catch(() => {});
    igual("al empezar la del A se enciende sin recargar, y lleva a su transmisión", await fichaPartidas(i3.pg), ["https://lichess.org/broadcast/metropolitano-a/AAAAaaaa", null]);
    await i3.pg.context().close();
    const i4 = await info(salasDgt, "2026-12-27T10:30:00-06:00");
    await i4.pg.waitForFunction(() => document.querySelector("#ficha-partidas a"), null, { timeout: 5000 }).catch(() => {});
    await i4.pg.keyboard.press("Escape");
    await i4.pg.click("#ficha-partidas a");
    igual("con las tres categorías se elige en una ventana, sin el torneo ajeno", await i4.pg.evaluate(() => [document.getElementById("partidas").open, [...document.querySelectorAll("#partidas-lista a")].map((a) => a.textContent)]),
      [true, ["Metropolitano A", "Metropolitano B", "Metropolitano U14"]]);
    await i4.pg.screenshot({ path: (process.env.CAPTURAS || require("os").tmpdir()) + "/metro-partidas.png" });
    await i4.pg.route("https://lichess.org/**", (r) => r.fulfill({ contentType: "text/html", body: "<p>Lichess</p>" }));
    await i4.pg.click("#partidas-lista a >> nth=1");
    await i4.pg.waitForFunction(() => { const f = document.querySelector("dialog.visor-doc[open] iframe"); return f && /embed\/broadcast\/metropolitano-b\/BBBBbbbb/.test(f.src); });
    igual("y la elegida se abre encima, sin errores", i4.errs, []);
    await i4.pg.context().close();
    // La tarjeta de «Torneos», con el diseño de las bases, y lo que abre.
    const tv = await ctx.newPage();
    const salaMetro = { clave: "metropolitano-2026", nombre: "XLVII Torneo Internacional Metropolitano 2026", tipo: "enlaces", visible: true, orden: 1, descripcion: "Del 26 al 30 de diciembre.",
      enlaces: [{ url: "https://ajedrez-integral.com/metropolitano-2026.html", texto: "Toda la información" }, { url: "https://ajedrez-integral.com/inscripcion-metropolitano.html", texto: "Inscripción" },
        { url: "https://fcacostarica.com/wp-content/uploads/2026/08/Bases-Metropolitano-2026-2.pdf", texto: "Bases del torneo" }] };
    await tv.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify([salaMetro]) }));
    await tv.goto(BASE + "/torneos-en-vivo.html");
    await tv.waitForSelector('li[data-sala="metropolitano-2026"]');
    const fichaSala = await tv.evaluate(() => {
      const li = document.querySelector('li[data-sala="metropolitano-2026"]');
      const img = li.querySelector(".metro-sala-imagen");
      return { tema: li.classList.contains("metro-sala"), hojas: getComputedStyle(li, "::before").backgroundImage.includes("hojas-arriba"),
        logo: !!img && img.complete && img.naturalWidth > 0 && img.checkVisibility(), enlaces: [...li.querySelectorAll("a")].map((a) => a.getAttribute("href")),
        afuera: li.querySelectorAll("a[target]").length,
        // Abierta (sin `proximamente` en js/salas-torneo.js): ni candado ni botones sin destino.
        aviso: (li.querySelector(".sala-proximamente") || {}).textContent || "", botones: li.querySelectorAll("button[aria-disabled='true']").length };
    });
    igual("la tarjeta de «Torneos» lleva el diseño del Metropolitano, abierta, y no saca a nadie del sitio", fichaSala,
      { tema: true, hojas: true, logo: true, enlaces: ["/metropolitano-2026.html", "/inscripcion-metropolitano.html", "/metropolitano-2026.html#bases"], afuera: 0, aviso: "", botones: 0 });
    await tv.close();
    const pb = await ctx.newPage();
    await pb.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "null" }));
    await pb.goto(BASE + "/metropolitano-2026.html#bases");
    await pb.waitForFunction(() => { const d = document.querySelector("dialog.visor-doc"); return d && d.open && /Bases/.test(d.querySelector("h2").textContent); }, null, { timeout: 15000 });
    cierto("y su «Bases del torneo» abre las bases encima de la página del torneo", true);
    await pb.close();

    /* ----- El QR del gafete: «Mi ronda y mi mesa», al día con chess-results ----- */
    const pr = await ctx.newPage();
    const errsR = []; pr.on("pageerror", (e) => errsR.push(e.message));
    await pr.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "null" }));
    const torneoA = { tnr: "1559854", texto: "Torneo A", modalidad: "clasico", url: "https://s1.chess-results.com/tnr1.aspx?lan=2&art=1", jugadores: [
      { puesto: 4, no: 7, titulo: "WCM", nombre: "Mora Solis, Ana", fed: "CRC", elo: 1950, grupo: "", puntos: "2", r: ["15w1", "-1", "1b"] },
      { puesto: 1, no: 1, titulo: "GM", nombre: "Gonzalez Perez, Mario", fed: "GUA", elo: 2510, grupo: "", puntos: "2" },
      { puesto: 9, no: 15, titulo: "", nombre: "Mora Solis, Andrea", fed: "CRC", elo: 0, grupo: "", puntos: "1" },
      { puesto: 12, no: 20, titulo: "", nombre: "Rojas Vega, Luz", fed: "CRC", elo: 0, grupo: "", puntos: "1" }],
      pareo: { ronda: 3, mesas: [{ mesa: 1, blancas: { no: 1, titulo: "GM", nombre: "Gonzalez Perez, Mario" }, negras: { no: 7, titulo: "WCM", nombre: "Mora Solis, Ana" }, resultado: "" },
        { mesa: 9, blancas: { no: 15, titulo: "", nombre: "Mora Solis, Andrea" }, negras: null, resultado: "bye" },
        { mesa: 2, blancas: { no: 20, titulo: "", nombre: "Rojas Vega, Luz" }, negras: { no: 21, titulo: "", nombre: "Nadie, Eva" }, resultado: "1 - 0" }] } };
    const blitz = { tnr: "2", texto: "Blitz", modalidad: "blitz", url: "https://s1.chess-results.com/tnr2.aspx?lan=2&art=1", jugadores: [torneoA.jugadores[0]], pareo: null };
    const pedidosSala = [];
    await pr.route("**/functions/v1/sala-jugadores", (r) => { const b = JSON.parse(r.request().postData()); pedidosSala.push(b);
      r.fulfill({ contentType: "application/json", body: JSON.stringify(b.modalidad === "blitz" ? { torneos: [blitz], modalidad: "blitz", modalidades: ["clasico", "blitz"] }
        : { torneos: [torneoA], modalidad: "clasico", modalidades: ["clasico", "blitz"] }) }); });
    // La sala de «Pareo para DGT» del A y su ronda 3 en Lichess, con las dos mesas: solo la 1 trae jugadas, la otra no tiene tablero electrónico.
    await pr.route("**/rest/v1/salas_torneo**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify([deDgt("a", "AAAAaaaa", 1559854)]) }));
    await pr.route("https://lichess.org/**", (r) => { const u = new URL(r.request().url()).pathname;
      r.fulfill(u === "/api/broadcast/AAAAaaaa" ? { json: { tour: { id: "AAAAaaaa" }, rounds: [2, 3].map((n) => ({ id: "RRRRrrr" + n, name: "Round " + n, url: "https://lichess.org/broadcast/metro-a/round-" + n + "/RRRRrrr" + n })) } }
        : u === "/api/broadcast/-/-/RRRRrrr3" ? { json: { games: [{ id: "HHHHhhhh", status: "1-0", players: [{ name: "Rojas Vega, Luz" }, { name: "Nadie, Eva" }] }, { id: "GGGGgggg", lastMove: "e2e4", players: [{ name: "González Pérez, Mario" }, { name: "Mora Solís, Ana" }] }] } } : { contentType: "text/html", body: "<p>Lichess</p>" }); });
    await pr.goto(BASE + "/metropolitano-2026.html#mi-ronda=" + encodeURIComponent("Mora Solis, Ana"));
    await pr.waitForFunction(() => { const d = document.getElementById("mi-ronda"); return d && d.open && /Mesa 1/.test(d.textContent); }, null, { timeout: 15000 });
    const vista = await pr.textContent("#mi-ronda-resultado");
    cierto("el QR del gafete abre su ronda y su mesa: mesa, color, rival con su Elo y la hora de la ronda",
      /Ronda 3 · Mesa 1/.test(vista) && /Juegas con negras/.test(vista) && /Rival: GM Gonzalez Perez, Mario \(2510\)/.test(vista) && /27 de diciembre a las 9:00/.test(vista)
      && /puesto 4 con 2 puntos/.test(vista), vista);
    cierto("y en el blitz, que todavía no está emparejado, lo dice", /Blitz[\s\S]*Todavía no sale el pareo/.test(vista), vista);
    cierto("dice cómo le fue en las rondas anteriores (la de ahora no), con el color y el rival",
      /Rondas anterioresRonda 1: ganó \(1\) con blancas contra Mora Solis, AndreaRonda 2: bye \(1 punto\)/.test(vista) && !/Ronda 3: /.test(vista), vista);
    await pr.waitForSelector("#mi-ronda-resultado [data-tablero-electronico] a", { timeout: 8000 }).catch(() => {});
    igual("si su mesa está en la transmisión, dice que tiene tablero electrónico y lleva a SU partida",
      await pr.$$eval("#mi-ronda-resultado [data-tablero-electronico]", (l) => l.map((x) => [/tablero electrónico/.test(x.textContent), (x.querySelector("a") || {}).href])),
      [[true, "https://lichess.org/broadcast/metro-a/round-3/RRRRrrr3/GGGGgggg"]]);
    await pr.screenshot({ path: (process.env.CAPTURAS || require("os").tmpdir()) + "/metro-mi-ronda.png" });
    cierto("la función solo recibe la sala del Metropolitano", pedidosSala.length >= 2 && pedidosSala.every((b) => b.clave === "metropolitano-2026" && Object.keys(b).sort().join() === "clave,modalidad"), pedidosSala);
    cierto("y el nombre sale de la dirección", /#mi-ronda$/.test(pr.url()), pr.url());
    await pr.click("#mi-ronda-cerrar");
    cierto("cerrarla no saca a nadie de la página", /metropolitano-2026\.html/.test(pr.url()) && !(await pr.evaluate(() => document.getElementById("mi-ronda").open)), pr.url());
    await pr.click("#ficha-mi-ronda a");
    await pr.waitForFunction(() => document.getElementById("mi-ronda").open);
    await pr.fill("#mi-ronda-nombre", "mora solís");
    await pr.click("#mi-ronda-buscar");
    await pr.waitForFunction(() => /más de un nombre/.test(document.getElementById("mi-ronda-resultado").textContent));
    await pr.locator("#mi-ronda-resultado button", { hasText: "Andrea" }).first().click();
    await pr.waitForFunction(() => /bye/.test(document.getElementById("mi-ronda-resultado").textContent));
    cierto("con dos nombres parecidos se elige y sale el suyo (aquí, con bye)", /Mora Solis, Andrea/.test(await pr.inputValue("#mi-ronda-nombre")));
    await pr.fill("#mi-ronda-nombre", "Rojas Vega, Luz");
    await pr.click("#mi-ronda-buscar");
    await pr.waitForFunction(() => /Mesa 2/.test(document.getElementById("mi-ronda-resultado").textContent));
    igual("y a quien está en la transmisión sin jugadas (su mesa no tiene tablero) no se le dice que lo tiene", await pr.locator("#mi-ronda-resultado a[data-visor='Partida en vivo']").count(), 0);
    await pr.fill("#mi-ronda-nombre", "Pérez Nadie, Juan");
    await pr.click("#mi-ronda-buscar");
    await pr.waitForFunction(() => /No encontramos/.test(document.getElementById("mi-ronda-resultado").textContent));
    cierto("un nombre que no está se dice", true);
    igual("sin errores en «Mi ronda y mi mesa»", errsR, []);
    await pr.close();
    const sinRes = await ctx.newPage();
    await sinRes.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "null" }));
    await sinRes.route("**/functions/v1/sala-jugadores", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ torneos: [], modalidad: "clasico", modalidades: [] }) }));
    await sinRes.goto(BASE + "/metropolitano-2026.html#mi-ronda=" + encodeURIComponent("Mora Solis, Ana"));
    await sinRes.waitForFunction(() => /en cuanto el árbitro publique la ronda 1/.test((document.getElementById("mi-ronda-resultado") || {}).textContent || ""), null, { timeout: 15000 });
    cierto("antes de que haya torneos en chess-results, dice cuándo salen", true);
    // Con sus torneos en el QR (&t=…), la fecha de SU ronda 1, no la del A.
    await sinRes.evaluate(() => localStorage.clear());
    await sinRes.goto(BASE + "/metropolitano-2026.html#mi-ronda=" + encodeURIComponent("Morales Zumbado, Raul") + "&t=BLITZ");
    await sinRes.reload();
    await sinRes.waitForFunction(() => /Blitz empieza/.test((document.getElementById("mi-ronda-resultado") || {}).textContent || ""), null, { timeout: 15000 });
    const soloBlitz = await sinRes.textContent("#mi-ronda-resultado");
    cierto("el QR de quien solo juega el blitz dice la fecha del blitz", /Tus emparejamientos/.test(soloBlitz) && /miércoles, 30 de diciembre a las 4:00/.test(soloBlitz) && !/26 de diciembre/.test(soloBlitz), soloBlitz);
    igual("y el nombre del QR, sin los torneos", await sinRes.inputValue("#mi-ronda-nombre"), "Morales Zumbado, Raul");
    await sinRes.close();
    // Ya hay torneos clásicos en chess-results pero el blitz todavía no: no es que el nombre esté mal.
    const conA = await ctx.newPage();
    await conA.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "null" }));
    await conA.route("**/functions/v1/sala-jugadores", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ torneos: [torneoA], modalidad: "clasico", modalidades: ["clasico"] }) }));
    await conA.goto(BASE + "/metropolitano-2026.html#mi-ronda=" + encodeURIComponent("Morales Zumbado, Raul") + "&t=BLITZ");
    await conA.waitForFunction(() => /Blitz empieza|No encontramos/.test((document.getElementById("mi-ronda-resultado") || {}).textContent || ""), null, { timeout: 15000 });
    const sinBlitz = await conA.textContent("#mi-ronda-resultado");
    cierto("con el A ya en chess-results y el blitz no, a quien juega el blitz le dice su fecha y no «No encontramos»", /Blitz empieza/.test(sinBlitz) && !/No encontramos/.test(sinBlitz), sinBlitz);
    // Juega el A y el blitz: su mesa del A y, aparte, la fecha del blitz.
    await conA.goto(BASE + "/metropolitano-2026.html#mi-ronda=" + encodeURIComponent("Mora Solis, Ana") + "&t=A,BLITZ");
    await conA.reload();
    await conA.waitForFunction(() => /Mesa 1/.test((document.getElementById("mi-ronda-resultado") || {}).textContent || ""), null, { timeout: 15000 });
    const dos = await conA.textContent("#mi-ronda-resultado");
    cierto("con dos torneos y uno sin cargar, su mesa del A y la fecha del blitz", /Ronda 3 · Mesa 1/.test(dos) && /Metropolitano Blitz[\s\S]*30 de diciembre/.test(dos), dos);
    igual("sin parqueo en el QR, no sale ningún recuadro de parqueo", await conA.locator("#mi-ronda-parqueo .metro-parqueo").count(), 0);
    // Con parqueo (&p=…&d=…): el recuadro verde arriba, grande, con las placas y los días.
    await conA.goto(BASE + "/metropolitano-2026.html#mi-ronda=" + encodeURIComponent("Mora Solis, Ana") + "&t=A&p=BCD123,MOT456&d=26,27");
    await conA.reload();
    await conA.waitForFunction(() => { const e = document.querySelector("#mi-ronda-parqueo .metro-parqueo-si"); return e && e.checkVisibility(); }, null, { timeout: 15000 });
    const vRondaPq = await conA.textContent("#mi-ronda-parqueo");
    cierto("el QR con parqueo lo dice en grande arriba de su ronda: sí, sus placas y sus días", /SÍ TIENE PARQUEO/.test(vRondaPq) && /Placas BCD123 o MOT456/.test(vRondaPq) && /Un solo espacio/.test(vRondaPq) && /26/.test(vRondaPq) && /27/.test(vRondaPq)
      && await conA.locator("#mi-ronda-parqueo .metro-parqueo-si").evaluate((e) => parseFloat(getComputedStyle(e).fontSize) >= 28), vRondaPq);
    cierto("y su ronda sigue saliendo debajo", await conA.waitForFunction(() => /Mesa 1/.test(document.getElementById("mi-ronda-resultado").textContent), null, { timeout: 15000 }).then(() => true));
    // Quien no juega y tiene parqueo: su ventanita, solo con el parqueo.
    const pqSolo = await ctx.newPage();
    const errsPq = []; pqSolo.on("pageerror", (e) => errsPq.push(e.message));
    await pqSolo.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "null" }));
    await pqSolo.goto(BASE + "/metropolitano-2026.html#parqueo=" + encodeURIComponent("Rios, Eva") + "&p=QRS555&d=30");
    await pqSolo.waitForFunction(() => { const d = document.getElementById("mi-parqueo"); return d && d.open; }, null, { timeout: 15000 });
    const vPq = await pqSolo.textContent("#mi-parqueo");
    cierto("el QR del parqueo de quien no juega abre su ventanita: nombre, «sí tiene parqueo», placa y día", /Rios, Eva/.test(vPq) && /SÍ TIENE PARQUEO/.test(vPq) && /Placa QRS555/.test(vPq) && /30/.test(vPq) && !(await pqSolo.evaluate(() => (document.getElementById("mi-ronda") || {}).open)), vPq);
    await pqSolo.goto(BASE + "/metropolitano-2026.html#parqueo=" + encodeURIComponent("Rios, Eva"));
    await pqSolo.reload();
    await pqSolo.waitForTimeout(1500);
    cierto("un #parqueo= sin placas no abre nada", !(await pqSolo.evaluate(() => (document.getElementById("mi-parqueo") || {}).open)));
    // La habitación del albergue en el QR (&h=, solo si está confirmada): arriba de su ronda,
    // en la ventanita del parqueo y, para quien no juega ni tiene parqueo (#gafete=), en la suya.
    await pqSolo.goto(BASE + "/metropolitano-2026.html#gafete=" + encodeURIComponent("Ruiz, Ana") + "&h=310&c=8");
    await pqSolo.reload();
    await pqSolo.waitForFunction(() => { const d = document.getElementById("mi-habitacion"); return d && d.open; }, null, { timeout: 15000 });
    const vHab = await pqSolo.textContent("#mi-habitacion");
    cierto("el QR con habitación de quien no juega abre su ventanita: nombre, la habitación en grande y el piso", /Ruiz, Ana/.test(vHab) && /Habitación 310/.test(vHab) && /3\.er piso de la gradería este/.test(vHab) && /Mi inscripción/.test(vHab)
      && await pqSolo.locator("#mi-habitacion [data-habitacion] .text-3xl").evaluate((e) => e.checkVisibility() && parseFloat(getComputedStyle(e).fontSize) >= 28), vHab);
    await pqSolo.goto(BASE + "/metropolitano-2026.html#parqueo=" + encodeURIComponent("Rios, Eva") + "&p=QRS555&d=30&h=C2&c=9");
    await pqSolo.reload();
    await pqSolo.waitForFunction(() => { const d = document.getElementById("mi-parqueo"); return d && d.open; }, null, { timeout: 15000 });
    cierto("con parqueo y colchoneta, la ventanita del parqueo dice los dos", /Placa QRS555/.test(await pqSolo.textContent("#mi-parqueo")) && /Colchoneta en el espacio C2/.test(await pqSolo.textContent("#mi-parqueo")));
    await pqSolo.goto(BASE + "/metropolitano-2026.html#gafete=" + encodeURIComponent("Ruiz, Ana") + "&h=31%3Cb%3E&c=8");
    await pqSolo.reload();
    await pqSolo.waitForTimeout(1500);
    cierto("un #gafete= sin habitación válida no abre nada", !(await pqSolo.evaluate(() => (document.getElementById("mi-habitacion") || {}).open)));
    igual("sin errores en el parqueo del QR", errsPq, []);
    await pqSolo.close();
    await conA.goto(BASE + "/metropolitano-2026.html#mi-ronda=" + encodeURIComponent("Mora Solis, Ana") + "&t=A&h=405&c=12");
    await conA.reload();
    await conA.waitForFunction(() => { const e = document.querySelector("#mi-ronda-habitacion [data-habitacion]"); return e && e.checkVisibility(); }, null, { timeout: 15000 });
    cierto("el QR de un jugador con habitación la dice arriba de su ronda", /Habitación 405/.test(await conA.textContent("#mi-ronda-habitacion")) && /4\.º piso/.test(await conA.textContent("#mi-ronda-habitacion")));
    await conA.close();
    // La inscripción: la privacidad y las bases encima, sin perder lo escrito.
    const ins = await ctx.newPage();
    // El 25/12, con el blitz abierto: desde el 27 el formulario está cerrado y no se vería.
    await ins.addInitScript(() => {
      const Real = Date, corrimiento = new Real("2026-12-25T10:00:00-06:00").getTime() - Real.now();
      class Fija extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + corrimiento); } }
      Fija.now = () => Real.now() + corrimiento;
      window.Date = Fija;
    });
    await ins.goto(BASE + "/inscripcion-metropolitano.html?todo=1");
    await ins.click("#acepta-datos-texto a[data-visor]");
    await ins.waitForFunction(() => { const f = document.querySelector("dialog.visor-doc[open] iframe"); return f && /privacidad\.html$/.test(f.src); });
    cierto("en la inscripción, la política de privacidad se abre encima del formulario", /inscripcion-metropolitano\.html/.test(ins.url()));
    igual("y las bases, desde el formulario, sin enlace a otra pestaña", await ins.locator('a[href*="bases-metropolitano-2026.pdf"][target]').count(), 0);
    igual("el QR del gafete de un jugador lleva a su ronda y su mesa, con su nombre de FIDE; el de los demás, a la página del torneo con su nombre (#gafete=, para la guarda de dispositivos)",
      await ins.evaluate(() => [window.MetropolitanoGafete.qrDe({ rol: "jugador", nombre_fide: "Mora Solis, Ana", nombre: "Ana", apellidos: "Mora Solís" }),
        window.MetropolitanoGafete.qrDe({ rol: "jugador", nombre: "Ana", apellidos: "Mora Solís" }), window.MetropolitanoGafete.qrDe({ rol: "entrenador", nombre: "Luis", apellidos: "Mora" }),
        window.MetropolitanoGafete.qrDe({ rol: "jugador", nombre_fide: "Mora Solis, Ana", torneos: ["BLITZ", "A"] })]),
      ["https://ajedrez-integral.com/metropolitano-2026#mi-ronda=Mora%20Solis%2C%20Ana", "https://ajedrez-integral.com/metropolitano-2026#mi-ronda=Mora%20Solis%2C%20Ana", "https://ajedrez-integral.com/metropolitano-2026#gafete=Mora%2C%20Luis",
        "https://ajedrez-integral.com/metropolitano-2026#mi-ronda=Mora%20Solis%2C%20Ana&t=A,BLITZ"]);
    igual("con parqueo, el QR lleva sus placas y sus días; quien no juega y tiene parqueo lleva uno propio; sin parqueo, nada de eso",
      await ins.evaluate(() => [window.MetropolitanoGafete.qrDe({ rol: "jugador", nombre_fide: "Mora Solis, Ana", torneos: ["A"], parqueo: true, placa: "abc-123", placa2: "MOT456", parqueo_dias: ["2026-12-27", "2026-12-26"] }),
        window.MetropolitanoGafete.qrDe({ rol: "acompanante", nombre: "Eva", apellidos: "Ríos", parqueo: true, placa: "QRS555", parqueo_dias: ["2026-12-30"] }),
        window.MetropolitanoGafete.qrDe({ rol: "jugador", nombre_fide: "Mora Solis, Ana", torneos: ["A"], parqueo: false, placa: "QRS555", parqueo_dias: ["2026-12-30"] })]),
      ["https://ajedrez-integral.com/metropolitano-2026#mi-ronda=Mora%20Solis%2C%20Ana&t=A&p=ABC123,MOT456&d=26,27",
        "https://ajedrez-integral.com/metropolitano-2026#parqueo=Rios%2C%20Eva&p=QRS555&d=30",
        "https://ajedrez-integral.com/metropolitano-2026#mi-ronda=Mora%20Solis%2C%20Ana&t=A"]);
    // Todos llevan el número de la inscripción (&c=), y el acompañante que
    // sigue a un jugador, la ronda de ese jugador (&s=1). El lector lo
    // encuentra a ÉL por el número, nunca al jugador por el nombre.
    await ins.addScriptTag({ path: path.join(RAIZ, "js", "metropolitano-lector-qr.js") });
    igual("el QR lleva el número de la inscripción; el del acompañante, la ronda del jugador que sigue, y el lector lo encuentra por el número",
      await ins.evaluate(() => {
        const G = window.MetropolitanoGafete;
        const filas = [
          { id: "j1", numero: 5, rol: "jugador", nombre: "Santiago", apellidos: "Segura Mora", nombre_fide: "Segura Mora, Santiago", torneos: ["B"], grupo: "g1" },
          { id: "j2", numero: 6, rol: "jugador", nombre: "Santiago", apellidos: "Segura Brenes", torneos: ["A"], grupo: "g2" },
          { id: "a1", numero: 7, rol: "acompanante", nombre: "José", apellidos: "Mora", visita: "santiago segura", grupo: "g1" },
          { id: "a2", numero: 8, rol: "acompanante", nombre: "Ana", apellidos: "Ruiz", visita: "Santiago Segura" },
        ];
        const qa1 = G.qrDe(Object.assign({}, filas[2], { seguido: G.seguidoDe(filas[2], filas) }));
        const qa2 = G.qrDe(Object.assign({}, filas[3], { seguido: G.seguidoDe(filas[3], filas) }));
        return [G.qrDe({ rol: "jugador", nombre_fide: "Mora Solis, Ana", numero: 12, habitacion: "310" }), qa1, qa2, G.qrDe(Object.assign({}, filas[3], { habitacion: "c1" })),
          [window.MetroLectorQr.buscar(qa1, filas), window.MetroLectorQr.buscar(qa1, [{ id: "g", codigo: "MET-0007", rol: "acompanante" }]), window.MetroLectorQr.buscar(qa1, filas.filter((x) => x.id !== "a1"))]];
      }),
      ["https://ajedrez-integral.com/metropolitano-2026#mi-ronda=Mora%20Solis%2C%20Ana&h=310&c=12",
        "https://ajedrez-integral.com/metropolitano-2026#mi-ronda=Segura%20Mora%2C%20Santiago&t=B&s=1&c=7",
        "https://ajedrez-integral.com/metropolitano-2026#gafete=Ruiz%2C%20Ana&c=8",
        "https://ajedrez-integral.com/metropolitano-2026#gafete=Ruiz%2C%20Ana&h=C1&c=8",
        [["a1"], ["g"], []]]);
    // Y se lee de verdad: el dorso dibujado, leído con un lector de QR (jsQR).
    await ins.addScriptTag({ path: path.join(RAIZ, "node_modules", "jsqr", "dist", "jsQR.js") });
    const leido = await ins.evaluate(async () => {
      const f = document.createElement("canvas"), d = document.createElement("canvas");
      const w = document.createElement("div"); w.style.width = "600px"; w.append(f, d); document.body.prepend(w);
      const x = { rol: "jugador", nombre: "José María", apellidos: "Fernández Solís", torneos: ["B"], sin_fide: true, codigo: "MET-0123" };
      await window.MetropolitanoGafete.dibujar(x, null, f, d);
      const c = d.getContext("2d").getImageData(0, 0, d.width, d.height);
      const q = window.jsQR(c.data, c.width, c.height);
      w.remove();
      return [q && q.data, window.MetropolitanoGafete.qrDe(x)];
    });
    cierto("el QR del dorso se lee con un lector y lleva a su ronda", !!leido[0] && leido[0] === leido[1] && /#mi-ronda=Fernandez%20Solis%2C%20Jose%20Maria&t=B&c=123$/.test(leido[0]), leido);
    // Con parqueo el QR es más largo: que se siga leyendo, en el gafete de 5,5 × 9.
    const leidoPq = await ins.evaluate(async () => {
      const f = document.createElement("canvas"), d = document.createElement("canvas");
      const w = document.createElement("div"); w.style.width = "600px"; w.append(f, d); document.body.prepend(w);
      const x = { rol: "jugador", nombre: "José María", apellidos: "Fernández Solís", torneos: ["B", "BLITZ"], sin_fide: true, codigo: "MET-0123",
        parqueo: true, placa: "BCD123", placa2: "MOT456", parqueo_dias: ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30"] };
      await window.MetropolitanoGafete.dibujar(x, null, f, d);
      const c = d.getContext("2d").getImageData(0, 0, d.width, d.height);
      const q = window.jsQR(c.data, c.width, c.height);
      w.remove();
      return [q && q.data, window.MetropolitanoGafete.qrDe(x), d.getAttribute("aria-label")];
    });
    cierto("el QR con parqueo también se lee con un lector, y la etiqueta del dorso lo dice", !!leidoPq[0] && leidoPq[0] === leidoPq[1] && /&p=BCD123,MOT456&d=26,27,28,29,30&c=123$/.test(leidoPq[0]) && /tiene parqueo/.test(leidoPq[2]), leidoPq);
    // El QR limpio (25/12/2026, «no se leía bien al imprimir»): va en los TRAZOS,
    // en vectores como las letras, y no dentro de la imagen del fondo; cuadritos
    // de 0,4 mm o más, y sin el logo encima. Ver «El QR del gafete, limpio y en vectores».
    const limpio = await ins.evaluate(async () => {
      const D = window.GafetesDibujo, pintarOrig = D.pintar, caras = [];
      D.pintar = function (lienzo, d, cara, px) { caras.push({ d, cara }); return pintarOrig.apply(this, arguments); };
      const f = document.createElement("canvas"), dc = document.createElement("canvas");
      const w = document.createElement("div"); w.style.width = "600px"; w.append(f, dc); document.body.prepend(w);
      const x = { rol: "jugador", nombre: "José María", apellidos: "Fernández Solís", torneos: ["B", "BLITZ"], sin_fide: true, codigo: "MET-0123" };
      await window.MetropolitanoGafete.dibujar(x, null, f, dc);
      D.pintar = pintarOrig; w.remove();
      const { d, cara } = caras[1];
      const M = D.medidas(d);
      // Solo el fondo, a 300 dpi como en el PDF: ahí no tiene que haber ningún QR.
      const px = 300 / 25.4, c = document.createElement("canvas");
      c.width = Math.round(M.W * px); c.height = Math.round(M.H * px);
      const ctx = c.getContext("2d"); ctx.setTransform(px, 0, 0, px, 0, 0); cara.fondo(ctx);
      const enFondo = window.jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
      const negros = cara.textos.filter((t) => t.color === "#000000");
      const q = window.qrcode(0, d.dorso.qrNivel); q.addData(window.MetropolitanoGafete.qrDe(x), "Byte"); q.make();
      return { limpio: !!d.dorso.qrLimpio, nivel: d.dorso.qrNivel, enFondo: enFondo && enFondo.data, trazos: negros.length ? negros[negros.length - 1].comandos.length : 0,
        cuadrito: Math.round(M.qr.w / (q.getModuleCount() + 8) * 1000) / 1000 };
    });
    cierto("el QR del gafete es limpio: en los trazos (vectores), no en el fondo, con cuadritos de 0,4 mm o más", limpio.limpio && limpio.nivel === "M" && !limpio.enFondo && limpio.trazos > 200 && limpio.cuadrito >= 0.4, limpio);
    await ins.close();

    // «Todo listo» a todos los completos, con tope de 80 por día (pedido del dueño, 20/12/2026).
    {
      console.log("   «Todo listo» a los completos (80 por día)");
      const lt = await ctx.newPage();
      const base = Object.assign({}, enviado, { estado: "activa", aceptada: true, pendientes: [], pago_estado: "verificado", listo_en: null, grupo: null, foto: null });
      const id = (n) => "a0000000-0000-4000-8000-" + String(n).padStart(12, "0");
      // Una delegación de 2 jugadores completa (lleva gafetes), 81 de solo parqueo completas,
      // una incompleta (le falta la foto) y una que ya recibió «Todo listo» hoy.
      const filasLt = [
        Object.assign({}, base, { id: id(1), numero: 1, grupo: "g1", delegacion: "Club Uno", es_delegado: true, rol: "jugador", torneos: ["A"] }),
        Object.assign({}, base, { id: id(2), numero: 2, grupo: "g1", delegacion: "Club Uno", rol: "jugador", torneos: ["A"], correo: "otra@ejemplo.com" }),
        Object.assign({}, base, { id: id(3), numero: 3, pendientes: ["foto"] }),
        Object.assign({}, base, { id: id(4), numero: 4, listo_en: new Date().toISOString() }),
        ...Array.from({ length: 81 }, (_, i) => Object.assign({}, base, { id: id(10 + i), numero: 10 + i, rol: "parqueo", torneos: [] })),
      ];
      const pedidos = [];
      await lt.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
      await lt.route("**/rest/v1/profiles**", (r) => r.fulfill({ contentType: "application/json", body: '{"is_admin":true}' }));
      await lt.route("**/rest/v1/metropolitano_inscripciones**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(filasLt) }));
      await lt.route("**/functions/v1/metropolitano-correo", (rt) => {
        const b = JSON.parse(rt.request().postData()); pedidos.push(b);
        const ahora = new Date().toISOString();
        const una = filasLt.find((y) => y.id === b.id);
        filasLt.filter((y) => y === una || (una.grupo && y.grupo === una.grupo)).forEach((y) => { y.listo_en = ahora; });
        rt.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, para: ["x@ejemplo.com"] }) });
      });
      await lt.goto(BASE + "/metropolitano-inscritos.html");
      await lt.waitForSelector("#filas tr", { timeout: 15000 });
      // Con el filtro «Torneo» (21/12/2026: «empecemos con los del B»): solo los envíos con alguien a la vista.
      const filtrar = (v) => lt.evaluate((v) => { const f = document.getElementById("f-torneo"); f.value = v; f.dispatchEvent(new Event("change", { bubbles: true })); }, v);
      await filtrar("A");
      await lt.click("#listo-lote");
      await lt.locator("dialog[open]").waitFor();
      const conFiltro = await lt.locator("dialog[open]").textContent();
      cierto("«Todo listo» a los completos respeta el filtro «Torneo»: con el A, solo la delegación que tiene jugadores del A, y dice que va completa",
        /1 envío completo con los filtros de la lista/.test(conFiltro) && /salen 1 envío/.test(conFiltro) && /una delegación va completa/.test(conFiltro), conFiltro);
      await lt.getByRole("button", { name: "Cancelar", exact: true }).click();
      await lt.locator("dialog[open]").waitFor({ state: "detached" }).catch(() => {});
      igual("y al cancelar no manda nada", pedidos.length, 0);
      await filtrar("");
      await lt.click("#listo-lote");
      const dialogo = lt.locator("dialog[open]");
      await dialogo.waitFor();
      const pregunta = await dialogo.textContent();
      cierto("«Todo listo» a los completos: cuenta los envíos completos sin mandar y dice cuántos salen hoy, contando el que ya salió",
        /82 envíos completos/.test(pregunta) && /ya salieron 1 y salen 79 envíos/.test(pregunta) && /los otros 3, mañana/.test(pregunta), pregunta);
      await lt.getByRole("button", { name: "Mandar 79 envíos", exact: true }).click();
      await lt.waitForFunction(() => /Salieron \d+ correos «Todo listo»/.test(document.body.textContent), null, { timeout: 120000 });
      const ids = pedidos.map((b) => b.id);
      cierto("manda 79 (el tope de 80 menos el de hoy), uno por envío, la delegación primero y con un gafete por jugador",
        pedidos.length === 79 && new Set(ids).size === 79 && ids[0] === id(1) && !ids.includes(id(2)) && pedidos[0].gafetes.length === 2
        && pedidos.every((b) => b.accion === "mandar" && b.tipo === "listo" && b.a === "envio") && pedidos.slice(1).every((b) => b.gafetes.length === 0), ids.slice(0, 5));
      cierto("y no manda el incompleto ni el que ya lo recibió", !ids.includes(id(3)) && !ids.includes(id(4)), ids);
      cierto("al terminar dice cuántos salieron y cuántos quedan", /Salieron 79 correos «Todo listo»\. Quedan 3 envíos completos por mandar/.test(await lt.textContent("body")));
      await lt.waitForFunction(() => /«Todo listo» a los completos/.test(document.getElementById("listo-lote").textContent));
      await lt.click("#listo-lote");
      await lt.waitForFunction(() => /el tope de 80 por día/.test(document.body.textContent));
      cierto("con el tope del día lleno, no manda nada más y dice que sigue mañana", pedidos.length === 79 && /Hoy ya salieron 80 correos «Todo listo», el tope de 80 por día\. Quedan 3/.test(await lt.textContent("body")));

      // A una lista de códigos pegada (22/12/2026): solo esos, sin mirar los filtros.
      console.log("   «Todo listo» a una lista de códigos");
      pedidos.length = 0;
      filasLt.forEach((y) => { y.listo_en = y.numero === 4 ? new Date().toISOString() : null; });
      filasLt.push(Object.assign({}, base, { id: id(200), numero: 200, estado: "anulada" }));
      await lt.reload();
      await lt.waitForSelector("#filas tr", { timeout: 15000 });
      const abierto = lt.locator("dialog[open]");
      const pegar = async (t) => {
        await lt.click("#listo-codigos");
        await abierto.locator("textarea").fill(t);
        await lt.getByRole("button", { name: "Revisar la lista", exact: true }).click();
      };
      await pegar("MET-0010, 0011. No envíes 0012");
      await lt.waitForFunction(() => /hay algo que no es un código: No, envíes/.test(document.body.textContent));
      cierto("una frase entre los códigos detiene todo: no pregunta ni manda nada", pedidos.length === 0 && await abierto.count() === 0);
      await filtrar("A"); // el filtro no deja afuera a los de la lista
      // MET-0011 «salió desde otra pestaña» después de abrir la página.
      filasLt.find((y) => y.numero === 11).listo_en = new Date().toISOString();
      await pegar("MET-0002, met 1; MET–0010\n0011 y 12, 12, 3, 4, 200, 9999.");
      await abierto.getByRole("button", { name: /^Mandar/ }).waitFor();
      const lista = await abierto.textContent();
      cierto("la lista dice a quiénes les llega (la delegación, una sola vez y completa) y a cuáles no, con el porqué",
        /a 3 envíos\?/.test(lista) && /MET-0001 \(delegación Club Uno, 2 personas\); MET-0010 \(/.test(lista) && /MET-0012 \(/.test(lista)
        && /MET-0011: ya lo recibió; MET-0003: le falta algo; MET-0004: ya lo recibió; MET-0200: está anulado; MET-9999: no existe\./.test(lista), lista);
      await abierto.getByRole("button", { name: "Cancelar", exact: true }).click();
      await lt.waitForFunction(() => !document.querySelector("dialog[open]"));
      igual("al cancelar la lista no manda nada", pedidos.length, 0);
      await pegar("2, 10, 12");
      await lt.getByRole("button", { name: "Mandar 3 envíos", exact: true }).click();
      await lt.waitForFunction(() => /Salieron 3 correos «Todo listo» de 3\./.test(document.body.textContent), null, { timeout: 60000 });
      cierto("manda solo los de la lista, en su orden, a quien inscribió y con los gafetes",
        JSON.stringify(pedidos.map((b) => b.id)) === JSON.stringify([id(1), id(10), id(12)]) && pedidos[0].gafetes.length === 2
        && pedidos.every((b) => b.accion === "mandar" && b.tipo === "listo" && b.a === "envio"), pedidos.map((b) => b.id));
      await lt.waitForFunction(() => !document.getElementById("listo-codigos").disabled && !document.getElementById("listo-lote").disabled && /a una lista de códigos/.test(document.getElementById("listo-codigos").textContent));
      // El tope del día también vale acá: 78 ya salieron, caben 2 de 3.
      filasLt.filter((y) => y.numero >= 20 && y.numero < 93 && y.id !== id(1)).slice(0, 73).forEach((y) => { y.listo_en = new Date().toISOString(); });
      const hoyYa = new Set(filasLt.filter((y) => y.listo_en).map((y) => y.grupo || y.id)).size;
      pedidos.length = 0;
      const libres = filasLt.filter((y) => y.rol === "parqueo" && y.estado === "activa" && !y.listo_en).map((y) => y.numero);
      if (80 - hoyYa < libres.length) {
        await pegar(libres.join(" "));
        await abierto.getByRole("button", { name: /^Mandar/ }).waitFor();
        const conTope = await abierto.textContent();
        cierto("con la lista también vale el tope de 80 por día, y dice cuáles quedan para mañana",
          new RegExp("Mandar " + (80 - hoyYa) + " envío").test(conTope) && /quedan para mañana: MET-/.test(conTope), [hoyYa, libres, conTope]);
        await abierto.getByRole("button", { name: "Cancelar", exact: true }).click();
      } else cierto("la prueba del tope con la lista tiene con qué probarse", false, [hoyYa, libres]);
      await lt.close();
    }

    // La página de administración.
    console.log("   La lista de inscritos");
    const a = await ctx.newPage();
    void s2;
    const fila = Object.assign({}, enviado, { id: "11111111-1111-1111-1111-111111111111", numero: 12, creado: "2026-11-04T15:00:00Z", clasico: "A", monto_usd: 87, monto_crc: 40020,
      comprobante: "comprobante/abcdef12/sinpe.png", foto: "foto/abcdef12/foto.png", pago_estado: "por_revisar", estado: "activa", club: "<b>Club</b>",
      parqueo: true, placa: "BCD123", placa2: "MOT456", parqueo_dias: ["2026-12-26", "2026-12-28"], parqueo_usd: 6.52,
      tesoreria_revisado_en: "2026-11-28T15:00:00Z", tesoreria_nota: "BCR 27/11", licencia_fca: "sin", licencia_crc: 5000 });
    let revisado = null;
    await a.route("**/rest/v1/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
    await a.route("**/rest/v1/profiles**", (r) => r.fulfill({ contentType: "application/json", body: '{"is_admin":true}' }));
    await a.route("**/rest/v1/metropolitano_inscripciones**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify([fila]) }));
    // El albergue (metropolitano_albergue_ver): quien se inscribió en la 315 confirmada y su acompañante sin habitación.
    let albergueVer = { cuartos: [{ numero: "315", tipo: "habitacion", nombre: null }], personas: [], sueltas: [] };
    await a.route("**/rest/v1/rpc/metropolitano_albergue_ver", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(albergueVer) }));
    await a.route("**/rest/v1/rpc/metropolitano_revisar", (r) => { revisado = JSON.parse(r.request().postData()); r.fulfill({ contentType: "application/json", body: JSON.stringify(Object.assign({}, fila, { pago_estado: revisado.p_pago_estado })) }); });
    await a.route("**/storage/v1/object/**", (r) => r.fulfill({ contentType: "image/png", body: fs.readFileSync(path.join(RAIZ, "img", "fca-logo.png")) }));
    // (después de la ruta general de rest/v1: en Playwright manda la última que se registró)
    let reenvio = null;
    await a.route("**/functions/v1/metropolitano-correo", (rt) => { reenvio = JSON.parse(rt.request().postData());
      rt.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, para: ["ana@ejemplo.com"] }) }); });
    let parqueoGuardado = null;
    // Los espacios apartados de cada día: con 1 por día, el 26 y el 28 se llenaron.
    const porDia = [["2026-12-26", 1], ["2026-12-27", 0], ["2026-12-28", 1], ["2026-12-29", 0], ["2026-12-30", 0]].map(([dia, usados]) => ({ dia, usados }));
    await a.route("**/rest/v1/rpc/metropolitano_parqueo_estado", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ precio_crc_dia: 1500, cupos: 1, activo: true, usados: 1, por_dia: porDia }) }));
    await a.route("**/rest/v1/rpc/metropolitano_parqueo_configurar", (r) => { parqueoGuardado = JSON.parse(r.request().postData());
      r.fulfill({ contentType: "application/json", body: JSON.stringify({ precio_crc_dia: parqueoGuardado.p_precio_crc, cupos: parqueoGuardado.p_cupos, activo: parqueoGuardado.p_activo, usados: 1, por_dia: porDia }) }); });
    let codigosLista = [{ codigo: "MET-AAAA-BBBB", porcentaje: 100, nota: "Rifa de diciembre", creado: "2026-11-04T15:00:00Z", anulado: false, usado_por: fila.id, usado_en: "2026-11-04T16:00:00Z" }];
    let creados = null;
    await a.route("**/rest/v1/metropolitano_codigos**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(codigosLista) }));
    await a.route("**/rest/v1/rpc/metropolitano_codigos_crear", (r) => { creados = JSON.parse(r.request().postData());
      const pcs = creados.p_porcentajes || {};
      const nuevos = [{ codigo: "MET-CCCC-DDDD", porcentaje: Math.max(...Object.values(pcs)), porcentajes: pcs, nota: creados.p_nota,
        aplica: ["inscripcion", "alimentacion", "parqueo"].filter((k) => k in pcs), creado: "2026-11-04T17:00:00Z", anulado: false, usado_por: null, usado_en: null }];
      codigosLista = nuevos.concat(codigosLista);
      r.fulfill({ contentType: "application/json", body: JSON.stringify(nuevos) }); });
    let sinRecLista = [{ fide_id: fila.fide_id, nombre: "Ana Mora", nota: "Se inscribió con su <b>club</b>", creado: "2026-12-17T20:00:00Z" }];
    let sinRecPuesto = null, sinRecQuitado = null;
    await a.route("**/rest/v1/metropolitano_sin_recargo**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(sinRecLista) }));
    await a.route("**/rest/v1/rpc/metropolitano_sin_recargo_poner", (r) => { sinRecPuesto = JSON.parse(r.request().postData());
      const n = { fide_id: sinRecPuesto.p_fide, nombre: sinRecPuesto.p_nombre, nota: sinRecPuesto.p_nota, creado: "2026-12-17T21:00:00Z" };
      sinRecLista = [n].concat(sinRecLista); r.fulfill({ contentType: "application/json", body: JSON.stringify(n) }); });
    await a.route("**/rest/v1/rpc/metropolitano_sin_recargo_quitar", (r) => { sinRecQuitado = JSON.parse(r.request().postData());
      sinRecLista = sinRecLista.filter((x) => x.fide_id !== sinRecQuitado.p_fide); r.fulfill({ status: 204, body: "" }); });
    let driveEnviado = false;
    await a.route("**/functions/v1/metropolitano-drive", (r) => { const b = JSON.parse(r.request().postData());
      if (b.accion === "enviar") driveEnviado = true;
      r.fulfill({ contentType: "application/json", body: JSON.stringify(b.accion === "enviar" ? { ok: true, enviados: 2, errores: 0, quedan: 0 }
        : { conectado: true, carpeta: "Inscripciones Metropolitano 2026", pendientes: driveEnviado ? 0 : 2, con_error: 0 }) }); });
    let camasGuardadas = null;
    await a.route("**/rest/v1/rpc/metropolitano_hospedaje_estado", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ camas: 40, noches: [{ noche: "2026-12-25", ocupadas: 12 }, { noche: "2026-12-26", ocupadas: 40 }] }) }));
    await a.route("**/rest/v1/rpc/metropolitano_hospedaje_configurar", (r) => { camasGuardadas = JSON.parse(r.request().postData());
      r.fulfill({ contentType: "application/json", body: JSON.stringify({ camas: camasGuardadas.p_camas, noches: [{ noche: "2026-12-26", ocupadas: 40 }] }) }); });
    await a.route("**/rest/v1/rpc/metropolitano_embudo_ver", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ desde: "2026-11-29T19:00:00Z", ultimos7: 50,
      modos: [{ modo: "individual", visitas: 40, p2: 30, p3: 20, p4: 15, enviadas: 10, por_pasos: 35 }, { modo: "grupo", visitas: 10, p2: 8, p3: 6, p4: 5, enviadas: 4, por_pasos: 9 }] }) }));
    await a.route("**/rest/v1/rpc/metropolitano_logistica", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({
      noches: [{ noche: "2026-12-26", inscritos: 30, acompanantes: 8, titulados: 2 }], comidas: [{ dia: "2026-12-27", desayuno: 25, almuerzo: 31, cena: 28 }],
      dietas: [{ codigo: "MET-0012", quien: "Ana Mora", delegacion: null, dieta: "Sin <b>gluten</b>", comidas: ["cena"], desde: "2026-12-26", hasta: "2026-12-30" }],
      accesibilidad: [], traslados: [{ codigo: "MET-0012", quien: "Ana Mora", llegada: "2026-12-24", salida: "2026-12-31", vuelo: "AV 123", telefono: "+506 8888" }], llegadas: [{ dia: "2026-12-24", personas: 3 }] }) }));
    // Los menús (metropolitano_menu_admin): una cocina, dos platos, lo pagado y lo «tal vez».
    const COC = "c1111111-1111-4111-8111-111111111111", P1 = "b1111111-1111-4111-8111-111111111111";
    let menuAdmin = {
      cocinas: [{ id: COC, nombre: "Soda <i>Tala</i>", detalle: "Frente al estadio", orden: 0, activo: true, platos: 1 }],
      platos: [{ id: P1, comida: "desayuno", nombre: "Gallo pinto", descripcion: "Con huevo", cocina: COC, precio_usd: 6.5, imagen: null, orden: 0, activo: true, personas: 4 },
        { id: "b2222222-2222-4222-8222-222222222222", comida: "cena", nombre: "Sopa negra", descripcion: null, cocina: null, precio_usd: 7, imagen: null, orden: 0, activo: false, personas: 0 }],
      por_dia: [{ dia: "2026-12-27", id: P1, platos: 4 }],
      tal_vez: [{ dia: "2026-12-27", comida: "desayuno", personas: 3 }, { dia: "2026-12-28", comida: "almuerzo", personas: 2 }] };
    const menuGuardado = [];
    await a.route("**/rest/v1/rpc/metropolitano_menu_admin", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(menuAdmin) }));
    await a.route("**/rest/v1/rpc/metropolitano_menu_guardar", (r) => { menuGuardado.push(JSON.parse(r.request().postData()).p); r.fulfill({ contentType: "application/json", body: JSON.stringify(menuAdmin) }); });
    await a.route("**/rest/v1/rpc/metropolitano_cocina_guardar", (r) => { menuGuardado.push(JSON.parse(r.request().postData()).p); r.fulfill({ contentType: "application/json", body: JSON.stringify(menuAdmin) }); });
    await a.goto(BASE + "/metropolitano-inscritos.html");
    await a.waitForSelector("#filas tr", { timeout: 15000 });
    const abrirGrupos = async () => { for (let i = 0; i < 20; i++) { const b = a.locator('#filas button[aria-expanded="false"]').first(); if (!(await b.count())) return; await b.click(); } };
    await abrirGrupos();
    await a.waitForSelector('#filas [data-licencia="no_activa"]', { timeout: 8000 });
    const filaLic = await a.$eval('#filas tr[data-licencia="no_activa"]', (tr) => ({ borde: getComputedStyle(tr.firstElementChild).borderLeftColor, ancho: getComputedStyle(tr.firstElementChild).borderLeftWidth,
      etiqueta: tr.querySelector('span[data-licencia="no_activa"]').textContent, ve: tr.querySelector('span[data-licencia="no_activa"]').checkVisibility(), fondo: getComputedStyle(tr.querySelector('span[data-licencia="no_activa"]')).backgroundColor }));
    cierto("la fila del jugador de CRC sin licencia (licencia_fca de la base) lleva el borde rojo, el aviso escrito y lo que paga de licencia",
      /incluye la licencia FCA de un torneo \(₡5\s000\)/.test(await a.textContent("#filas")) && filaLic.borde === "rgb(220, 38, 38)" && filaLic.ancho === "4px"
      && filaLic.etiqueta === "⚠ Sin licencia FCA activa" && filaLic.ve && filaLic.fondo === "rgb(254, 242, 242)", JSON.stringify(filaLic));
    // Titulados y normas (pedido del dueño, 9/12/2026): las reglas las prueba verificar-normas-torneo.js;
    // aquí, que se pinte una tarjeta por clásico y la del festival, y que el estado vaya escrito.
    {
      // Va en su ventana, que abre la ficha «Títulos y normas» de las cifras (pedido del dueño, 19/12/2026).
      igual("antes de tocar la ficha, las normas no ocupan la página", await a.$eval("#normas", (s) => s.checkVisibility()), false);
      await a.click('#cifras [data-abre-ventana="normas"]');
      await a.waitForFunction(() => { const d = document.getElementById("normas-ventana"); return d.open && d.matches(":modal") && d.checkVisibility(); });
      igual("la ficha dice «Títulos y normas» y la ventana también", [await a.textContent('#cifras [data-abre-ventana="normas"] p'), await a.textContent("#normas-titulo")], ["Títulos y normas", "Títulos y normas"]);
      const nt = await a.$$eval("#normas [data-normas-torneo]", (ss) => ss.map((s) => ({ t: s.dataset.normasTorneo, ve: s.checkVisibility(),
        normas: [...s.querySelectorAll("[data-norma]")].map((li) => li.dataset.norma + ":" + li.dataset.estado),
        catC: (s.querySelector('[data-norma="catC"]') || {}).textContent || "", tit: (s.querySelector("[data-titulados]") || {}).textContent })));
      igual("una tarjeta de normas por clásico y la del festival, que es A + B (el U14 va aparte)", nt.map((x) => x.t + (x.ve ? "" : " (oculta)")), ["A", "B", "U14", "festival"]);
      igual("el festival es A + B, se nombra así y dice que el U14 va aparte",
        await a.$eval('#normas [data-normas-torneo="festival"]', (s) => [s.querySelector("h3").textContent, /U14 aparte/.test(s.textContent), !!s.querySelector('[data-norma="catC"]')]),
        ["Festival (A + B)", true, true]);
      // Cuántas normas de árbitro da cada torneo va escrito en la línea (pedido del dueño, 16/12/2026).
      const arb = await a.$$eval('#normas [data-normas-torneo] [data-norma="af"], #normas [data-normas-torneo] [data-norma="ai"]', (ls) => ls.map((l) => ({
        estado: l.dataset.estado, cert: l.dataset.certificados, linea: l.querySelector("p").textContent, todo: l.textContent })));
      cierto("cada línea de AF o AI que da norma dice cuántas, y la que no, no inventa cifra",
        arb.length === 6 && arb.every((x) => x.estado === "no" ? !x.cert && !/hasta/.test(x.linea) : new RegExp("hasta " + x.cert + " normas?").test(x.linea)), JSON.stringify(arb));
      // Y cómo se reparten, una sola vez por torneo: AF y AI salen del mismo tope (2.7).
      const rep = await a.$$eval("#normas [data-normas-torneo]", (ss) => ss.map((s) => ({ t: s.dataset.normasTorneo,
        da: [...s.querySelectorAll('[data-norma="af"], [data-norma="ai"]')].some((l) => l.dataset.estado !== "no"),
        rep: [...s.querySelectorAll("[data-reparto]")].map((r) => r.textContent) })));
      cierto("el torneo que da normas de árbitro dice una vez cómo se reparten entre AF y AI, y el que no da, no",
        rep.every((x) => x.da ? x.rep.length === 1 && /entre AF y AI juntas/.test(x.rep[0]) && /Cada árbitro recibe una sola/.test(x.rep[0]) : x.rep.length === 0), JSON.stringify(rep));
      igual("el festival dice que no suma normas de árbitro", await a.$$eval("#normas [data-festival-normas]", (ps) => ps.map((p) => p.closest("[data-normas-torneo]").dataset.normasTorneo)), ["festival"]);
      igual("el A, sin titulados, junta las normas de jugador en una línea y dice las de árbitro y la categoría C", nt[0] && nt[0].normas.map((x) => x.split(":")[0]), ["jugador", "af", "ai", "catC"]);
      cierto("con un solo inscrito, la categoría C dice que no y qué falta, escrito", nt[3] && /✗ Categoría C: no/.test(nt[3].catC) && /hay 1 participante; pide más de 150 \(faltan 150\)/.test(nt[3].catC), JSON.stringify(nt[3]));
      // El 60 + 30 da normas desde la resolución de FIDE del 13/11/2026: el ritmo ya no es lo que falta en el B.
      const qfB = await a.textContent('#normas [data-normas-torneo="B"] [data-norma="jugador"] details');
      cierto("el B (60 min + 30 s) no da normas de jugador por el campo, no por el ritmo",
        /Normas de jugador \(GM, IM, WGM, WIM\): ninguna/.test(await a.textContent('#normas [data-normas-torneo="B"] [data-norma="jugador"]'))
        && /titulados/.test(qfB) && !/minutos por jugador/.test(qfB), qfB);
      cierto("las notas explican el ritmo corto y que el festival no da más normas de árbitro",
        /60 \+ 30 cuenta como ritmo estándar/.test(await a.textContent("#normas")) && /Unir los torneos en festival no da más normas/.test(await a.textContent("#normas")));
      cierto("la casilla «Titulados» está entre las cifras", (await a.locator('#cifras [data-ficha="Titulados"]').count()) === 1);
      cierto("la casilla del recargo por inscripción tardía está entre las cifras, con su monto en dólares y en colones",
        /^Recargo por inscripción tardía\$\d+\.\d\d₡[\d\s]*\d inscripci/.test(await a.textContent('#cifras [data-ficha="Recargo por inscripción tardía"]')), await a.textContent('#cifras [data-ficha="Recargo por inscripción tardía"]'));
      await a.click("#normas-cerrar");
      await a.waitForFunction(() => !document.getElementById("normas-ventana").open);
    }
    igual("el pago sale también en colones, debajo de los dólares", await a.$eval("#filas [data-colones]", (s) => [s.textContent.replace(/\s/g, " "), s.previousElementSibling.textContent, s.checkVisibility()]), ["₡40 020", "$87.00", true]);
    // El desglose de lo que paga (pedido del dueño, 16/12/2026): plegado, y al abrirlo cada
    // cosa con su monto en dólares y en colones (la licencia exacta), sumando justo el total.
    {
      const dg = a.locator("#filas [data-desglose]").first();
      cierto("el pago trae «Desglose», cerrado", (await a.locator("#filas [data-desglose]").count()) === 1 && !(await dg.evaluate((d) => d.open)));
      await dg.locator("summary").click();
      const lineas = await dg.locator("li").evaluateAll((ls) => ls.map((l) => [l.children[0].textContent, l.children[1].textContent.replace(/\s/g, " "), l.checkVisibility()]));
      igual("al abrirlo: torneos, parqueo y licencia, en dólares y colones, y el total", lineas, [
        ["Torneos A + Blitz", "$69.61 · ₡32 021", true], ["Parqueo, 2 días", "$6.52 · ₡2 999", true],
        ["Licencia FCA de un torneo", "$10.87 · ₡5 000", true], ["Total", "$87.00 · ₡40 020", true]]);
      await dg.locator("summary").click();
    }
    // Cambiar los torneos (pedido del dueño, 6/12/2026): Ana (1950, nacida en 2013) juega A + Blitz y pasa al U14.
    {
      let cambio = null;
      await a.route("**/rest/v1/rpc/metropolitano_cambiar_torneos", (r) => { cambio = JSON.parse(r.request().postData());
        r.fulfill({ contentType: "application/json", body: JSON.stringify(Object.assign({}, fila, { torneos: ["BLITZ", "U14"], clasico: "U14", monto_usd: 47, monto_crc: 21620 })) }); });
      const ct = a.locator("#filas [data-torneos-cambio]").first();
      cierto("el jugador activo trae «Cambiar los torneos», cerrado", (await a.locator("#filas [data-torneos-cambio]").count()) === 1 && !(await ct.evaluate((d) => d.open)));
      await ct.locator("summary").click();
      const ver = async () => ct.locator("[data-torneo]").evaluateAll((cs) => cs.map((c) => c.value + (c.checked ? "✓" : "") + (c.disabled ? "×" : "")));
      igual("marca lo que juega y apaga lo que no puede (el B, con 1950)", await ver(), ["A✓", "B×", "U14", "BLITZ✓"]);
      cierto("y dice por qué no puede", /Es para menos de 1900 de Elo FIDE estándar; tienes 1950/.test(await ct.textContent()));
      await ct.locator('[data-torneo="U14"]').check();
      igual("un solo clásico: marcar el U14 desmarca el A", await ver(), ["A", "B×", "U14✓", "BLITZ✓"]);
      await ct.locator("[data-guardar-torneos]").click();
      cierto("sin motivo no se guarda", /Escribe por qué/.test(await ct.locator("[data-torneos-msg]").textContent()) && cambio === null);
      await ct.locator('input[id$="-motivo"]').fill("Lo pidió el delegado por WhatsApp");
      await ct.locator("[data-guardar-torneos]").click();
      await a.waitForFunction(() => /ahora juega/.test(document.body.textContent), null, { timeout: 8000 });
      cierto("guardar manda los torneos nuevos y el motivo a metropolitano_cambiar_torneos", cambio && cambio.p_id === fila.id
        && JSON.stringify(cambio.p_torneos.slice().sort()) === '["BLITZ","U14"]' && cambio.p_motivo === "Lo pidió el delegado por WhatsApp", JSON.stringify(cambio));
      cierto("y avisa cuánto cambió el monto, con la fila al día", /MET-0012: ahora juega Metropolitano Blitz \+ Metropolitano U14\. El monto baja \$40\.00 \(₡18\s400\)/.test(await a.textContent("body"))
        && /Blitz \+ U14/.test(await a.textContent("#filas")), (await a.textContent("body")).match(/MET-0012: ahora juega[^.]*\.[^.]*\./));
      await a.unroute("**/rest/v1/rpc/metropolitano_cambiar_torneos");
      // La fila quedó cambiada: se vuelve a leer la de siempre para lo que sigue.
      await a.reload();
      await a.waitForSelector("#filas tr", { timeout: 15000 });
      await abrirGrupos();
      await a.waitForSelector('#filas [data-licencia="no_activa"]', { timeout: 8000 });
    }
    // El contraste, medido contra el fondo real (WCAG AA): la etiqueta 4,5:1 con su fondo y el borde 3:1
    // con el de la celda, en modo claro y en oscuro; la verde también (se pinta una fila al día para medirla).
    const medirLicencia = () => a.evaluate(() => {
      const rgb = (t) => (t.match(/[\d.]+/g) || []).slice(0, 4).map(Number);
      const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
      const razon = (x, y) => { const [l1, l2] = [lum(x), lum(y)].sort((m, n) => n - m); return Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100; };
      const fondo = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] > 0) return c.slice(0, 3); } return [255, 255, 255]; };
      const td = document.querySelector('#filas tr[data-licencia="no_activa"] td');
      const tr = td.parentElement, et = tr.querySelector('span[data-licencia="no_activa"]');
      const rojo = { etiqueta: razon(rgb(getComputedStyle(et).color), fondo(et)), borde: razon(rgb(getComputedStyle(td).borderLeftColor), fondo(td.parentElement)) };
      // La verde: la misma fila, pintada como al día.
      const v = document.createElement("span"); v.className = "inline-block px-2 text-xs font-semibold bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-200"; v.textContent = "x"; td.append(v);
      td.classList.add("dark:border-l-green-400", "border-l-green-600"); td.classList.remove("border-l-red-600", "dark:border-l-red-400");
      const verde = { etiqueta: razon(rgb(getComputedStyle(v).color), fondo(v)), borde: razon(rgb(getComputedStyle(td).borderLeftColor), fondo(td.parentElement)) };
      td.classList.remove("dark:border-l-green-400", "border-l-green-600"); td.classList.add("border-l-red-600", "dark:border-l-red-400"); v.remove();
      return { rojo, verde };
    });
    const claro = await medirLicencia();
    await a.evaluate(() => document.documentElement.classList.add("dark"));
    const oscuro = await medirLicencia();
    await a.evaluate(() => document.documentElement.classList.remove("dark"));
    cierto("la etiqueta de la licencia se lee (4,5:1) y el borde se distingue (3:1), rojo y verde, en claro y en oscuro",
      [claro, oscuro].every((m) => [m.rojo, m.verde].every((x) => x.etiqueta >= 4.5 && x.borde >= 3)), JSON.stringify({ claro, oscuro }));
    igual("los filtros vienen cerrados: el botón lo dice y el panel no se ve", await a.evaluate(() => [document.getElementById("filtros-boton").getAttribute("aria-expanded"), document.getElementById("filtros-caja").checkVisibility()]), ["false", false]);
    if (await a.isHidden("#filtros-caja")) await a.click("#filtros-boton");
    await a.selectOption("#f-seguimiento", "sin_licencia");
    igual("el filtro «sin licencia FCA al día» la deja ver", await a.locator("#filas tr:has(td)").count(), 1);
    igual("con un filtro puesto, el botón dice cuántos hay activos", await a.textContent("#filtros-cuenta"), "(1 activo)");
    await a.click("#filtros-boton");
    igual("al cerrarlo, el panel no se ve y el filtro sigue puesto", await a.evaluate(() => [document.getElementById("filtros-boton").getAttribute("aria-expanded"), document.getElementById("filtros-caja").checkVisibility(), document.getElementById("f-seguimiento").value]), ["false", false, "sin_licencia"]);
    await a.click("#filtros-boton");
    await a.selectOption("#f-seguimiento", "");
    await a.waitForFunction(() => /se ofrece/.test(document.getElementById("menu-estado").textContent));
    // Las casillas de cada torneo: rojo hasta los jugadores que pagan sus
    // premios, verde desde ahí, con la barra y el estado escrito.
    const casillas = await a.$$eval("#cifras [data-torneo]", (ds) => ds.map((d) => ({ t: d.dataset.torneo, p: d.dataset.premios, txt: d.textContent, barra: !!d.querySelector('[role="progressbar"]'), fondo: getComputedStyle(d).backgroundColor })));
    igual("cada torneo tiene su casilla con el mínimo para los premios (A 30, B 30, U14 18, Blitz 75)",
      casillas.map((c) => c.t + ":" + (/mínimo (\d+) para los premios/.exec(c.txt) || [])[1]), ["A:30", "B:30", "U14:18", "BLITZ:75"]);
    cierto("con su barra y el estado escrito («Faltan…» en rojo o «Premios cubiertos» en verde)",
      casillas.every((c) => c.barra && (c.p === "faltan" ? /Faltan \d+ jugador/.test(c.txt) && /^rgb\(254, 226, 226\)$/.test(c.fondo) : /Premios cubiertos/.test(c.txt))), JSON.stringify(casillas));
    // Cada ficha es un botón que abre una ventana con las personas que cuenta.
    const abrirFicha = async (k) => {
      await a.click('#cifras [data-ficha="' + k + '"]');
      await a.waitForFunction(() => { const d = document.getElementById("ventana-ficha"); return d && d.open && d.checkVisibility(); });
      return a.evaluate(() => { const d = document.getElementById("ventana-ficha");
        return { titulo: d.querySelector("h2").textContent, filas: [...d.querySelectorAll("tbody tr")].map((tr) => tr.textContent), html: d.innerHTML, texto: d.textContent }; });
    };
    cierto("las cifras dicen que se ponen al día solas", /se ponen al día solas cada minuto\. Última vez: \d/.test(await a.textContent("#cifras-al-dia")), await a.textContent("#cifras-al-dia"));
    cierto("las fichas son botones que dicen que abren una ventana",
      await a.$$eval("#cifras [data-ficha]", (ds) => ds.length >= 26 && ds.every((d) => (d.tagName === "BUTTON" || d.getAttribute("role") === "button") && d.getAttribute("aria-haspopup") === "dialog" && d.tabIndex >= 0)));
    let vf = await abrirFicha("Pagos por revisar");
    cierto("«Pagos por revisar» abre la ventana con esa inscripción, su monto y el club escrito como texto",
      /Pagos por revisar · 1 persona/.test(vf.titulo) && vf.filas.length === 1 && /MET-0012/.test(vf.filas[0]) && /\$87\.00/.test(vf.filas[0]) && vf.html.includes("&lt;b&gt;Club&lt;/b&gt;"), JSON.stringify(vf).slice(0, 400));
    await a.keyboard.press("Escape");
    await a.waitForFunction(() => !document.getElementById("ventana-ficha"));
    cierto("Esc la cierra y el foco vuelve a la ficha", await a.evaluate(() => document.activeElement && document.activeElement.dataset.ficha === "Pagos por revisar"));
    vf = await abrirFicha("Pagos rechazados");
    cierto("una ficha en cero dice que no hay nadie", /Nadie por ahora/.test(vf.texto) && vf.filas.length === 0);
    await a.click("#ventana-ficha button");
    await a.waitForFunction(() => !document.getElementById("ventana-ficha"));
    // «Piden hospedaje» dice la habitación que ya tiene en el albergue (pedido del dueño, 17/12/2026),
    // leída al abrir la lista.
    if (fila.hospedaje) {
      albergueVer = Object.assign({}, albergueVer, { personas: [
        { inscripcion: fila.id, persona: 0, nombre: "Ana", cuarto: "315", confirmada_en: "2026-12-17T10:00:00Z" },
        { inscripcion: fila.id, persona: 1, nombre: "Luis <b>Mora</b>", cuarto: null, confirmada_en: null }] });
      // Las personas, no solo las inscripciones, y quién trae acompañantes (pedido del dueño, 17/12/2026).
      const sub = await a.locator('#cifras [data-sub="Piden hospedaje"]');
      cierto("la ficha dice cuántas personas duermen contando a los acompañantes",
        /^2 personas en total: 1 inscrito y 1 acompañante \(de 1 inscripción\)$/.test(await sub.textContent()) && await sub.evaluate((e) => e.checkVisibility()), await sub.textContent());
      vf = await abrirFicha("Piden hospedaje");
      cierto("y en la lista, quién trae acompañantes y quiénes son", /👥 Trae 1 acompañante: Luis Mora Rojas \(Padre\)/.test(vf.filas[0] || ""), JSON.stringify(vf.filas));
      cierto("«Piden hospedaje» dice la habitación de cada persona y quién no tiene todavía",
        /Quien se inscribió: Habitación 315 · ✓ confirmada/.test(vf.filas[0] || "") && /Luis <b>Mora<\/b>: sin habitación todavía/.test(vf.filas[0] || "") && vf.html.includes("Luis &lt;b&gt;Mora"), JSON.stringify(vf.filas));
      await a.keyboard.press("Escape");
      await a.waitForFunction(() => !document.getElementById("ventana-ficha"));
      albergueVer = Object.assign({}, albergueVer, { personas: albergueVer.personas.map((p) => Object.assign({}, p, { cuarto: "315", confirmada_en: null })) });
      vf = await abrirFicha("Piden hospedaje");
      cierto("si todos están en la misma, una sola línea (y se vuelve a leer al abrir)", /🛏️ Habitación 315 \(los 2\) · sin confirmar/.test(vf.filas[0] || ""), JSON.stringify(vf.filas));
      await a.keyboard.press("Escape");
      await a.waitForFunction(() => !document.getElementById("ventana-ficha"));
    } else cierto("la inscripción de prueba pide hospedaje", false);
    vf = await abrirFicha("Con parqueo");
    cierto("y cada ficha trae su dato (las placas del parqueo y qué días pagó)", /Placa BCD123 o MOT456 · pagó 2 días: .*26.* y .*28/.test(vf.filas[0] || ""), JSON.stringify(vf.filas));
    await a.keyboard.press("Escape");
    await a.waitForFunction(() => !document.getElementById("ventana-ficha"));
    const pl = await a.textContent("#platos");
    cierto("los platos salen por comida, con quién los prepara, el precio por día y cuántos lo eligieron (y el quitado lo dice)",
      /Gallo pinto/.test(pl) && /Lo prepara: Soda <i>Tala<\/i>/.test(pl) && /\$6\.50 por día/.test(pl) && /Lo eligieron 4 personas/.test(pl) && /Sopa negra \(ya no se ofrece\)/.test(pl) && /Lo prepara: La organización/.test(pl), pl);
    cierto("el nombre de la cocina se escribe como texto, no como HTML", (await a.locator("#cocinas").innerHTML()).includes("Soda &lt;i&gt;Tala&lt;/i&gt;"));
    igual("se elige quién prepara cada plato (o la organización)", await a.locator("#plato-cocina option").evaluateAll((os) => os.map((o) => o.textContent)), ["La organización", "Soda <i>Tala</i>"]);
    const est = async () => a.locator("#estimacion tbody tr").evaluateAll((trs) => trs.map((tr) => [...tr.children].map((td) => td.textContent).slice(1)));
    igual("la estimación: por día y comida, lo pagado de cada cocina, los que «aún no saben» y los platos de más (50 %: 3 → 2)", await est(),
      [["Desayuno", "4", "4 × Soda <i>Tala</i>: Gallo pinto", "3", "2", "6"], ["Almuerzo", "0", "—", "2", "1", "1"]]);
    await a.fill("#estimacion-pct", "100");
    igual("y con otro porcentaje, otros platos de más", (await est()).map((f) => f.slice(4)), [["3", "7"], ["2", "2"]]);
    await a.fill("#plato-nombre", "Casado"); await a.selectOption("#plato-comida", "almuerzo"); await a.selectOption("#plato-cocina", COC);
    await a.fill("#plato-precio", "9"); await a.fill("#plato-desc", "Arroz y frijoles");
    await a.click("#plato-guardar");
    await a.waitForFunction(() => /Listo/.test(document.getElementById("plato-msg").textContent));
    igual("agregar un plato manda la comida, el nombre, quién lo prepara y el precio", menuGuardado.pop(),
      { id: null, comida: "almuerzo", nombre: "Casado", descripcion: "Arroz y frijoles", cocina: COC, precio_usd: 9, orden: 0, activo: true, imagen: null });
    await a.fill("#cocina-nombre", "Doña Rosa"); await a.click("#cocina-guardar");
    await a.waitForFunction(() => /Listo/.test(document.getElementById("cocina-msg").textContent));
    igual("y agregar quién prepara, su nombre", menuGuardado.pop(), { id: null, nombre: "Doña Rosa", detalle: "", orden: 0 });
    await a.waitForFunction(() => /40 camas por noche/.test(document.getElementById("hosp-estado").textContent));
    cierto("el hospedaje dice las camas por noche y que hay noches llenas", /Hay noches llenas/.test(await a.textContent("#hosp-estado")));
    await a.fill("#hosp-camas", ""); await a.click("#hosp-guardar");
    await a.waitForFunction(() => /Sin tope/.test(document.getElementById("hosp-estado").textContent));
    igual("vacío es sin tope de camas", camasGuardadas, { p_camas: null });
    await a.waitForFunction(() => /Quién duerme cada noche/.test(document.getElementById("logistica").textContent));
    const lg = await a.textContent("#logistica");
    await a.waitForFunction(() => document.querySelectorAll("#embudo tbody tr").length === 2, null, { timeout: 8000 });
    igual("«Dónde se queda la gente»: cada forma con las visitas de cada paso y el % sobre las que abrieron",
      await a.locator("#embudo tbody tr").evaluateAll((trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent))),
      [["Una persona", "40", "30 (75 %)", "20 (50 %)", "15 (38 %)", "10 (25 %)"], ["Grupo o familia", "10", "8 (80 %)", "6 (60 %)", "5 (50 %)", "4 (40 %)"]]);
    cierto("la logística cuenta las noches, las comidas, las dietas y los traslados", /30.*8.*2.*40/.test(lg) && /25.*31.*28/.test(lg) && /Sin <b>gluten<\/b>/.test(lg) && /AV 123/.test(lg), lg.slice(0, 400));
    cierto("y la dieta se escribe como texto, no como HTML", (await a.locator("#logistica").innerHTML()).includes("Sin &lt;b&gt;gluten&lt;/b&gt;"));
    cierto("y se filtra por rol árbitro", (await a.locator("#f-rol option").evaluateAll((os) => os.map((o) => o.value))).includes("arbitro"));
    cierto("el club se escribe como texto, no como HTML", (await a.locator("#filas").innerHTML()).includes("&lt;b&gt;Club&lt;/b&gt;"));
    await a.waitForFunction(() => /Faltan 2 inscripciones/.test(document.getElementById("drive-estado").textContent));
    cierto("el Drive dice si está conectado y cuántas faltan", /Conectado a «Inscripciones Metropolitano 2026»/.test(await a.textContent("#drive-estado")));
    await a.click("#drive-enviar");
    await a.waitForFunction(() => /2 inscripciones mandadas/.test(document.getElementById("drive-msg").textContent));
    // El estado se vuelve a leer después del mensaje: esperarlo, no mirarlo de una.
    await a.waitForFunction(() => /No falta ninguna/.test(document.getElementById("drive-estado").textContent), null, { timeout: 5000 }).catch(() => {});
    cierto("«Mandar al Drive las que faltan» las manda y lo dice", driveEnviado && /No falta ninguna/.test(await a.textContent("#drive-estado")));
    await a.waitForSelector("#codigos-filas tr", { state: "attached" });
    await a.locator("#filas details summary").first().click();
    cierto("cada inscripción dice cómo va su correo de confirmación", /Correo de confirmación: Sin mandar/.test(await a.locator("#filas details").first().textContent()));
    // Desde el 10/12/2026 no sale ningún correo solo: «✉️ Enviar correo» pregunta cuál y a quién.
    await a.locator("#filas details button", { hasText: "✉️ Enviar correo" }).first().click();
    await a.getByRole("button", { name: "Enviar el correo", exact: true }).click();
    await a.waitForFunction(() => /le llegó a ana@ejemplo\.com/.test(document.body.textContent));
    igual("«✉️ Enviar correo» le pide a la función la confirmación de esa inscripción, solo a quien la mandó", reenvio, { accion: "mandar", id: "11111111-1111-1111-1111-111111111111", tipo: "confirmacion", a: "envio", otro: "", gafetes: [] });
    // «Todo listo» lleva el gafete digital de cada persona, armado acá en PDF (pedido del dueño, 16/12/2026).
    reenvio = null;
    // La lista se vuelve a pintar después de mandar (cargar() llega cuando llega) y la ficha
    // se cierra: se abre y se toca el botón hasta que se deje, sin adivinar cuándo terminó.
    for (let i = 0; i < 10; i++) {
      if (!(await a.locator("#filas details").first().evaluate((d) => d.open))) await a.locator("#filas details summary").first().click();
      try { await a.locator("#filas details button", { hasText: "✉️ Enviar correo" }).first().click({ timeout: 2000 }); break; } catch (e) { if (i === 9) throw e; }
    }
    await a.locator("select").filter({ has: a.locator('option[value="listo"]') }).selectOption("listo");
    await a.getByRole("button", { name: "Enviar el correo", exact: true }).click();
    for (let i = 0; i < 100 && !reenvio; i++) await a.waitForTimeout(100);
    cierto("«Todo listo» manda el gafete digital de la persona, en PDF, para adjuntarlo",
      !!reenvio && reenvio.tipo === "listo" && reenvio.gafetes.length === 1 && reenvio.gafetes[0].id === "11111111-1111-1111-1111-111111111111"
      && Buffer.from(reenvio.gafetes[0].pdf, "base64").subarray(0, 5).toString() === "%PDF-", reenvio && Object.assign({}, reenvio, { gafetes: (reenvio.gafetes || []).map((g) => ({ id: g.id, largo: g.pdf.length })) }));
    // Y la imagen (frente y dorso, JPEG) para verlo dentro del correo sin descargar nada (20/12/2026).
    const jpg = reenvio && reenvio.gafetes[0] && reenvio.gafetes[0].img ? Buffer.from(reenvio.gafetes[0].img, "base64") : Buffer.alloc(0);
    cierto("«Todo listo» manda también la imagen del gafete (JPEG, las dos caras lado a lado) para verla en el correo",
      jpg.length > 5000 && jpg[0] === 0xff && jpg[1] === 0xd8 && jpg.readUInt16BE(jpg.indexOf(Buffer.from([0xff, 0xc0])) + 7) > jpg.readUInt16BE(jpg.indexOf(Buffer.from([0xff, 0xc0])) + 5), jpg.length);
    await a.waitForFunction(() => document.querySelectorAll("#parq-dias li").length === 5);
    cierto("el parqueo dice su precio por día en colones y cuántos espacios hay apartados cada día", /₡1\s?500 por día \(\$3\.26\), carro o moto; 1 espacios por día/.test(await a.textContent("#parq-estado"))
      && (await a.locator("#parq-dias li").allTextContents()).map((t) => /1 de 1 · lleno/.test(t) ? "lleno" : /0 de 1 · quedan 1/.test(t) ? "libre" : t).join() === "lleno,libre,lleno,libre,libre",
      [await a.textContent("#parq-estado"), await a.locator("#parq-dias li").allTextContents()]);
    cierto("la ficha dice las dos placas, los días y el monto", /Placas BCD123 o MOT456 \(un espacio\) · .*26.*28.* · \$6\.52 \(₡3\s000\)/.test(await a.textContent("#filas")));
    await a.fill("#parq-precio", "2000"); await a.fill("#parq-cupos", "40");
    await a.click("#parq-guardar");
    await a.waitForFunction(() => /40 espacios por día/.test(document.getElementById("parq-estado").textContent));
    igual("guardar el parqueo manda el precio por día en colones, los espacios por día y si se ofrece", parqueoGuardado, { p_precio_crc: 2000, p_cupos: 40, p_activo: true });
    const [dpl] = await Promise.all([a.waitForEvent("download"), a.click("#parq-placas")]);
    const placasCsv = fs.readFileSync(await dpl.path(), "utf8");
    cierto("la lista de placas para la entrada trae cada placa, con cuál comparte el espacio, sus días y su inscripción", /^\uFEFF?Placa;Comparte el espacio con la placa;Días;Código;Apellidos/.test(placasCsv)
      && /BCD123;MOT456;[^;]*26[^;]*28[^;]*;MET-0012;/.test(placasCsv) && /MOT456;BCD123;[^;]*;MET-0012;/.test(placasCsv), placasCsv.slice(0, 300));
    cierto("los códigos dicen quién usó cada uno", /Usado por MET-0012 — Ana Mora Solis/.test(await a.textContent("#codigos-filas")), await a.textContent("#codigos-filas"));
    // Los códigos van en su ventana, que abre la ficha «Códigos de descuento» (pedido del dueño, 19/12/2026).
    igual("cerrada, la ventana de los códigos no ocupa la página", await a.$eval("#codigos-form", (f) => f.checkVisibility()), false);
    await a.click('#cifras [data-abre-ventana="codigos"]');
    await a.waitForFunction(() => { const d = document.getElementById("codigos-ventana"); return d.open && d.matches(":modal") && document.getElementById("codigos-form").checkVisibility(); });
    cierto("la ficha «Códigos de descuento» abre su ventana", /Códigos de descuento/.test(await a.textContent("#codigos-titulo")));
    cierto("el porcentaje de una cosa sin marcar está apagado", await a.locator("#cod-pct-parqueo").isDisabled() && !(await a.locator("#cod-pct-inscripcion").isDisabled()));
    await a.fill("#cod-pct-inscripcion", "30");
    await a.fill("#cod-cantidad", "3");
    await a.fill("#cod-nota", "Torneo de navidad");
    await a.check('input[name="cod-aplica"][value="parqueo"]');
    await a.fill("#cod-pct-parqueo", "100");
    await a.click("#cod-generar");
    await a.waitForFunction(() => /MET-CCCC-DDDD/.test(document.getElementById("codigos-filas").textContent));
    igual("generar códigos llama a la base con el porcentaje de cada cosa, cuántos y la nota", creados, { p_porcentajes: { inscripcion: 30, parqueo: 100 }, p_cantidad: 3, p_nota: "Torneo de navidad" });
    cierto("y la lista dice cuánto descuenta cada código en cada cosa", /Inscripción 30 % · Parqueo 100 % \(gratis\)/.test(await a.textContent("#codigos-filas")) && /Inscripción 100 % \(gratis\)/.test(await a.textContent("#codigos-filas")), await a.textContent("#codigos-filas"));
    cierto("y el nuevo sale libre, con su botón de anular", /Libre: sin usar/.test(await a.textContent("#codigos-filas")) && (await a.locator("#codigos-filas button:has-text('Anular')").count()) === 1);
    await a.click("#codigos-cerrar");
    await a.waitForFunction(() => !document.getElementById("codigos-ventana").open);
    // Sin recargo por inscripción tardía (17/12/2026): la lista dice si ya se inscribió, y se agrega y se quita.
    await a.waitForFunction(() => /Ana Mora/.test(document.getElementById("sinrec-filas").textContent));
    cierto("la lista sin recargo dice quién ya se inscribió, con su código y su monto, y la nota va como texto",
      /MET-0012 · \$87\.00/.test(await a.textContent("#sinrec-filas")) && /<b>club<\/b>/.test(await a.textContent("#sinrec-filas")), await a.textContent("#sinrec-filas"));
    await a.fill("#sinrec-fide", "12a");
    await a.click("#sinrec-agregar");
    cierto("un ID FIDE que no son números no se manda", sinRecPuesto === null && /de 4 a 10 números/.test(await a.textContent("#sinrec-msg")));
    await a.fill("#sinrec-fide", "6503365");
    await a.fill("#sinrec-nombre", "Jesús Moreno");
    await a.fill("#sinrec-nota", "Se inscribió con su club el 15/12");
    await a.click("#sinrec-agregar");
    await a.waitForFunction(() => /6503365/.test(document.getElementById("sinrec-filas").textContent));
    igual("agregar llama a la base con el ID FIDE, el nombre y la nota", sinRecPuesto, { p_fide: "6503365", p_nombre: "Jesús Moreno", p_nota: "Se inscribió con su club el 15/12" });
    cierto("y quien no se ha inscrito sale así", /Todavía no se inscribe/.test(await a.textContent("#sinrec-filas")));
    await a.click("#sinrec-filas button[aria-label='Quitar de la lista sin recargo el ID FIDE 6503365']");
    await a.click("dialog.avisos-dialogo button:has-text('Quitar de la lista')");
    await a.waitForFunction(() => !/6503365/.test(document.getElementById("sinrec-filas").textContent));
    igual("quitar pide confirmación y llama a la base con el ID FIDE", sinRecQuitado, { p_fide: "6503365" });
    await a.selectOption("#filas select", "verificado");
    await a.click("#filas button:has-text('Guardar')");
    await a.waitForFunction(() => /Verificado/.test(document.querySelector("#filas td:last-child span").textContent));
    igual("guardar el pago llama a metropolitano_revisar", revisado, { p_id: fila.id, p_pago_estado: "verificado", p_estado: "activa", p_nota: "" });
    // La nota para el pareo: ponerla, que quede puesta y quitarla.
    let notaPuesta = null;
    await a.route("**/rest/v1/rpc/metropolitano_pareo_nota_poner", (r) => { notaPuesta = JSON.parse(r.request().postData());
      r.fulfill({ contentType: "application/json", body: JSON.stringify(Object.assign({}, fila, { pago_estado: "verificado", nota_pareo: notaPuesta.p_nota || null })) }); });
    const notaP = a.locator("#filas [data-nota-pareo]").first();
    cierto("sin nota, el campo para el pareo sale cerrado y sin «Quitar»", !(await notaP.evaluate((d) => d.open)) && (await notaP.locator("button").count()) === 1);
    await notaP.locator("summary").click();
    await notaP.locator("button").click();
    igual("vacía no se manda nada", notaPuesta, null);
    await notaP.locator("textarea").fill("Sacar del <b>B</b>");
    await notaP.locator("button:has-text('Poner la nota')").click();
    await a.waitForFunction(() => /\(puesta\)/.test((document.querySelector("#filas [data-nota-pareo] summary") || {}).textContent || ""));
    igual("poner la nota la manda a metropolitano_pareo_nota_poner", notaPuesta, { p_id: fila.id, p_nota: "Sacar del <b>B</b>" });
    cierto("puesta, sale abierta, como texto", await notaP.evaluate((d) => d.open) && (await notaP.locator("textarea").inputValue()) === "Sacar del <b>B</b>" && (await notaP.locator("b").count()) === 0);
    await notaP.locator("button:has-text('Quitar la nota')").click();
    await a.waitForFunction(() => !/\(puesta\)/.test((document.querySelector("#filas [data-nota-pareo] summary") || {}).textContent || ""));
    igual("quitarla manda la nota vacía", notaPuesta, { p_id: fila.id, p_nota: "" });
    // Aceptar con algo pendiente: sale en la lista y se dice qué falta.
    let aceptado = null;
    await a.route("**/rest/v1/rpc/metropolitano_aceptar", (r) => { aceptado = JSON.parse(r.request().postData());
      r.fulfill({ contentType: "application/json", body: JSON.stringify(Object.assign({}, fila, { pago_estado: "por_revisar", aceptada: aceptado.p_aceptada, pendientes: aceptado.p_pendientes })) }); });
    cierto("la fila dice el visto bueno de tesorería con su nota", /✓ Tesorería: visto bueno · BCR 27\/11/.test(await a.textContent("#filas")));
    let avisoPend = null;
    await a.route("**/functions/v1/metropolitano-correo", (r) => {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, body: "ok" });
      avisoPend = JSON.parse(r.request().postData());
      r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ ok: true, para: "carlos@ejemplo.com" }) }); });
    await a.selectOption("#filas select", "por_revisar");
    await a.check("#filas [data-aceptada]");
    await a.check('#filas [data-pendiente="foto"]');
    await a.click("#filas button:has-text('Guardar')");
    await a.waitForFunction(() => /Pendiente: pago, foto/.test(document.querySelector("#filas").textContent));
    igual("aceptar con un pendiente llama a metropolitano_aceptar con las casillas tal cual", aceptado, { p_id: fila.id, p_aceptada: true, p_pendientes: ["foto"] });
    await a.waitForFunction(() => /No se mandó ningún correo/.test(document.body.textContent));
    igual("y no le manda ningún correo solo (desde el 10/12/2026: se manda con «✉️ Enviar correo»)", avisoPend, null);
    cierto("y la fila dice «Aceptada» y lo pendiente, con el pago (que no está verificado) incluido", /Aceptada/.test(await a.textContent("#filas")) && /Pendiente: pago, foto/.test(await a.textContent("#filas")));
    // El seguimiento: tres filtros nuevos.
    const filasCon = async (v) => { await a.selectOption("#f-seguimiento", v); return a.locator("#filas tr:has(td)").count(); };
    igual("«Aceptadas con algo pendiente» la deja ver", await filasCon("pendientes"), 1);
    igual("«Con pago y sin visto bueno de tesorería» no, porque tesorería ya le dio el visto bueno", await filasCon("sin_tesoreria"), 0);
    igual("«Pago por revisar hace más de 3 días» sí: se inscribió el 4 de noviembre", await filasCon("viejos"), 1);
    await a.selectOption("#f-seguimiento", "");
    const wa = a.locator('#filas details a[href^="https://wa.me/"]').first();
    cierto("la ficha trae el WhatsApp de la persona con un toque, con el código del país y avisando que abre otra pestaña",
      /^https:\/\/wa\.me\/506\d{8}$/.test(await wa.getAttribute("href")) && /se abre en otra pestaña/.test(await wa.getAttribute("aria-label")), await wa.getAttribute("href"));
    // Swiss-Manager: un Excel con una hoja por torneo (un .xlsx sin comprimir: sus XML se leen tal cual).
    const [xl] = await Promise.all([a.waitForEvent("download"), a.click("#bajar-chess-results")]);
    const xlsx = fs.readFileSync(await xl.path()).toString("latin1");
    cierto("el Excel para Swiss-Manager trae una hoja por torneo y a la jugadora en el A con su ID FIDE y su Elo", /sheet name="Metropolitano A"/.test(xlsx) && /sheet name="Metropolitano Blitz"/.test(xlsx)
      && /Mora Solis, Ana/.test(xlsx) && /<v>6400000<\/v>/.test(xlsx) && /<v>1950<\/v>/.test(xlsx));
    const [csv] = await Promise.all([a.waitForEvent("download"), a.click("#bajar-gafetes")]);
    const texto = fs.readFileSync(await csv.path(), "utf8");
    cierto("la lista para gafetes trae las columnas de gafetes.html", texto.startsWith("﻿Código;Apellidos;Nombre;FIDE ID;Federación;Elo") && /MET-0012;Mora Solis;Ana;6400000;CRC;1950/.test(texto), texto.slice(0, 200));
    // La lista en grupos (5/12/2026): listos, con algo pendiente, los que no juegan y las anuladas.
    const deSeccion = (extra) => Object.assign({}, fila, { pago_estado: "verificado", aceptada: true, pendientes: [] }, extra);
    await a.route("**/rest/v1/metropolitano_inscripciones**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify([
      deSeccion({ id: "s1", numero: 51, rol: "acompanante" }), deSeccion({ id: "s2", numero: 52, pendientes: ["licencia"] }),
      deSeccion({ id: "s3", numero: 53 }), deSeccion({ id: "s4", numero: 54, aceptada: false }),
      deSeccion({ id: "s5", numero: 55, rol: "delegado", es_delegado: true }), deSeccion({ id: "s6", numero: 56, estado: "anulada" })]) }));
    await a.reload();
    await a.waitForSelector("#filas tr[data-seccion]", { timeout: 15000 });
    igual("por defecto, verificados, delegados y acompañantes vienen escondidos (y sus botones lo dicen)", await a.locator('#filas button[aria-expanded="false"]').count(), 3);
    await abrirGrupos();
    if (await a.isHidden("#filtros-caja")) await a.click("#filtros-boton");
    await a.check("#f-anuladas");
    const grupos = () => a.$$eval("#filas tr", (trs) => trs.map((tr) => tr.dataset.seccion ? "# " + tr.querySelector("th").firstChild.textContent : tr.querySelector("td").textContent.slice(0, 8)));
    igual("la lista va en grupos con su título y cuántos trae: listos, con algo pendiente (también el verificado sin aceptar y el de la licencia FCA), los que no juegan y las anuladas", await grupos(),
      ["# Jugadores verificados y aceptados (1)", "MET-0053", "# Jugadores con algo pendiente (2)", "MET-0052", "MET-0054",
        "# Delegados (1)", "MET-0055", "# Acompañantes (1)", "MET-0051", "# Anuladas (1)", "MET-0056"]);
    cierto("y la de la licencia FCA dice lo que le falta", /Pendiente: licencia FCA/.test(await a.textContent("#filas")));
    igual("el título del grupo es un encabezado de la tabla que abarca las seis columnas", await a.$eval("#filas tr[data-seccion] th", (th) => [th.colSpan, th.scope, th.checkVisibility()]), [6, "colgroup", true]);
    await a.uncheck("#f-anuladas");
    igual("sin «Ver anuladas», su grupo no sale", (await grupos()).filter((g) => g.startsWith("#")).length, 4);

    // A quién se le da cada norma de árbitro y su FA1 lleno (pedido del dueño, 16/12/2026).
    // 26 jugadores con Elo en el A y 26 en el B: cada uno da norma de AF (3.8) y hasta 2 (2.7.1).
    {
      const jug = (i, t) => deSeccion({ id: "j" + t + i, numero: 100 + i + (t === "B" ? 50 : 0), rol: "jugador", torneos: [t], clasico: t, titulo: null,
        federacion: "CRC", elo_estandar: t === "A" ? 2000 + i : 1500 + i, sexo: "m", nombre: "Jugador" + i, apellidos: t });
      const arb = (i, nombre, apellidos, fide) => deSeccion({ id: "arb" + i, numero: 300 + i, rol: "arbitro", torneos: [], clasico: null, titulo: null,
        federacion: "CRC", fide_id: fide, nombre, apellidos });
      const filasNormas = [...Array(26)].map((_, i) => jug(i, "A")).concat([...Array(26)].map((_, i) => jug(i, "B")),
        [arb(1, "Ana", "Árbitra Uno", 6400001), arb(2, "Beto", "Árbitro Dos", 6400002), arb(3, "Caro", "Árbitra Tres", null),
          arb(4, "Dani", "Árbitro Cuatro", 6400004), arb(5, "Eva", "Árbitra Cinco", 6400005), arb(6, "Fede", "Árbitro Seis", 6400006)]);
      await a.route("**/rest/v1/metropolitano_inscripciones**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(filasNormas) }));
      // El título de cada uno, de la lista de FIDE que guarda Árbitros de Costa Rica: Dani es AF y Eva AI.
      await a.route("**/rest/v1/arbitros_cr_fide**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify([{ fide_id: 6400004, titulo: "FA" }, { fide_id: 6400005, titulo: "IA" }]) }));
      await a.evaluate(() => localStorage.removeItem("metropolitano-normas-arbitro-v1"));
      await a.reload();
      await a.waitForSelector('#cifras [data-abre-ventana="normas"]', { timeout: 15000 });
      await a.click('#cifras [data-abre-ventana="normas"]');
      await a.waitForSelector('#normas [data-dar-normas="A"]', { timeout: 15000 });
      const selEn = (t, i) => a.locator('#normas [data-dar-normas="' + t + '"] [data-arbitro="arb' + i + '"] select[id^="norma-"]');
      const selA = (i) => selEn("A", i);
      await a.waitForSelector('#normas [data-dar-normas="A"] [data-arbitro="arb5"] [data-sin-norma="IA"]');
      igual("con su título de FIDE: a un AF no se le ofrece la de AF (y el A no da AI), y un AI no necesita ninguna",
        [await selA(4).evaluate((s) => [...s.options].map((o) => o.value)), await a.inputValue('#normas [data-dar-normas="A"] [data-titulo-arbitro="arb4"]'),
          await a.locator('#normas [data-dar-normas="A"] [data-arbitro="arb5"] select[id^="norma-"]').count()], [[""], "FA", 0]);
      await a.selectOption('#normas [data-dar-normas="A"] [data-titulo-arbitro="arb4"]', "");
      await a.waitForFunction(() => document.querySelectorAll('#normas [data-dar-normas="A"] [data-arbitro="arb4"] select[id^="norma-"] option').length === 2);
      igual("si se corrige a mano que no tiene título, vuelve a tener la de AF, y queda guardado", await a.evaluate(() => JSON.parse(localStorage.getItem("metropolitano-normas-arbitro-v1")).datos.tituloArb.arb4), "NA");
      await a.selectOption('#normas [data-dar-normas="A"] [data-titulo-arbitro="arb4"]', "FA");
      igual("en el A, cada árbitro tiene su lista: sin norma o la de AF (el A no da AI con este campo)",
        await selA(1).evaluate((s) => [...s.options].map((o) => o.value)), ["", "af"]);
      cierto("los datos de los certificados están una vez arriba, con el código FRS de cada clásico",
        (await a.locator("#normas [data-datos-certificados]").count()) === 1 && (await a.locator("#cert-frs-a, #cert-frs-b, #cert-frs-u14").count()) === 3);
      await a.locator("[data-datos-certificados] summary").click();
      igual("los códigos FRS vienen puestos con el FIDE-Event-ID de chess-results de cada torneo",
        [await a.inputValue("#cert-frs-a"), await a.inputValue("#cert-frs-b"), await a.inputValue("#cert-frs-u14")], ["505560", "505561", "505562"]);
      await a.fill("#cert-frs-a", "999111");
      await a.fill("#cert-principal", "Principal De Prueba");
      await selA(1).selectOption("af");
      await a.waitForSelector('#normas [data-dar-normas="A"] [data-normas-dadas="1"]');
      await selA(2).selectOption("af");
      await a.waitForSelector('#normas [data-dar-normas="A"] [data-normas-dadas="2"]');
      await selA(3).selectOption("af");
      igual("el tope del torneo (2 con 26 jugadores) no deja dar una tercera, y lo dice",
        [await selA(3).inputValue(), await a.getAttribute('#normas [data-dar-normas="A"] [data-normas-dadas]', "data-normas-dadas"), /hasta 2 normas de árbitro, entre AF y AI/.test(await a.textContent("body"))], ["", "2", true]);
      const enB = a.locator('#normas [data-dar-normas="B"] [data-arbitro="arb1"]');
      igual("quien ya recibe la del A no puede recibir otra en el B (mismas fechas, 2.10), y lo dice",
        [await selEn("B", 1).isDisabled(), /Ya recibe la del Metropolitano A/.test(await enB.textContent())], [true, true]);
      const [baja] = await Promise.all([a.waitForEvent("download"), a.click('#normas [data-dar-normas="A"] [data-arbitro="arb1"] [data-descargar-norma="af"]')]);
      const pdfNorma = fs.readFileSync(await baja.path());
      cierto("«Descargar el FA1 lleno» baja un PDF con el nombre del árbitro y del torneo",
        pdfNorma.slice(0, 5).toString() === "%PDF-" && /^FA1 - Ana-Árbitra-Uno - Metropolitano A\.pdf$/.test(baja.suggestedFilename()), baja.suggestedFilename());
      // El A es parte del festival A + B: su FA1 lleva los dos códigos y las cifras sumadas.
      await a.evaluate(() => { const N = window.NormaArbitroFIDE; window.__datosNorma = []; const pdf = N.pdf, it3 = N.pdfIT3, ia3 = N.pdfIA3;
        N.pdf = (t, d) => { window.__datosNorma.push(["norma", t, d]); return pdf(t, d); }; N.pdfIT3 = (d) => { window.__datosNorma.push(["it3", d]); return it3(d); };
        N.pdfIA3 = (d) => { window.__datosNorma.push(["ia3", d]); return ia3(d); }; });
      await a.fill("#cert-frs-b", "999222").catch(async () => { await a.locator("[data-datos-certificados] summary").click(); await a.fill("#cert-frs-b", "999222"); });
      await Promise.all([a.waitForEvent("download"), a.click('#normas [data-dar-normas="A"] [data-arbitro="arb1"] [data-descargar-norma="af"]')]);
      const [, , dFa1] = (await a.evaluate(() => window.__datosNorma)).find((x) => x[0] === "norma");
      igual("el FA1 de un árbitro del A sale como del festival: el nombre del evento solo, los dos códigos FRS y las cifras de A + B",
        [dFa1.evento === "XLVII Torneo Internacional Metropolitano 2026", dFa1.frs, dFa1.jugadores, dFa1.conElo, /A: 90 min \+ 30 s; B: 60 min \+ 30 s/.test(dFa1.ritmo)],
        [true, "A: 999111; B: 999222", "52", "52", true]);
      const [bajaIt3] = await Promise.all([a.waitForEvent("download"), a.click('#normas [data-dar-normas="A"] [data-descargar-it3="A"]')]);
      const [, dIt3] = (await a.evaluate(() => window.__datosNorma)).find((x) => x[0] === "it3");
      igual("el IT3 es del torneo: sus 26 jugadores, todos con Elo y de la anfitriona, 9 rondas, y de árbitros los que tienen norma ahí",
        [bajaIt3.suggestedFilename(), fs.readFileSync(await bajaIt3.path()).slice(0, 5).toString(), dIt3.tabla.Rated, dIt3.tabla.Unrated, dIt3.rondas, dIt3.arbitros.length, /Metropolitano A \(FRS 999111\)/.test(dIt3.torneo), dIt3.programa],
        ["IT3 - Metropolitano A.pdf", "%PDF-", ["26", "1", "26", "0"], ["0", "0", "0", "0"], "9", 2, true, "Swiss-Manager"]);
      igual("lo elegido y los datos quedan guardados en esta computadora", await a.evaluate(() => { const e = JSON.parse(localStorage.getItem("metropolitano-normas-arbitro-v1"));
        return [e.datos.frs.A, e.datos.principal, Object.keys(e.dadas).sort().join(","), e.dadas.arb1.tipo]; }), ["999111", "Principal De Prueba", "arb1,arb2", "af"]);
      await selA(1).selectOption("");
      await a.waitForSelector('#normas [data-dar-normas="A"] [data-normas-dadas="1"]');
      cierto("al quitársela, el árbitro vuelve a poder recibirla en el B", !(await selEn("B", 1).isDisabled()));
      // El tope del festival: 52 jugadores dan 3 entre A y B, aunque por separado sumen 4 (2 + 2).
      cierto("la tarjeta del festival dice su tope y que por separado suman más",
        /hasta 3 en total entre A y B .*aunque por separado sumen 4/.test(await a.textContent('#normas [data-normas-torneo="festival"] [data-festival-normas]')));
      await selEn("B", 3).selectOption("af");
      await a.waitForSelector('#normas [data-dar-normas="B"] [data-normas-dadas="1"]');
      await selEn("B", 6).selectOption("af");
      await a.waitForSelector('#normas [data-festival-normas][data-festival-dadas="3"]');
      await selA(1).selectOption("af");
      igual("con 3 dadas entre A y B, el A no deja dar otra aunque a él le quede una, y lo dice",
        [await selA(1).inputValue(), await a.getAttribute('#normas [data-dar-normas="A"] [data-normas-dadas]', "data-normas-dadas"),
          /El festival \(A \+ B\) da hasta 3 normas de árbitro en total/.test(await a.textContent("body"))], ["", "1", true]);
      // Desde la tarjeta del festival también se dan (pedido del dueño, 17/12/2026), con el mismo tope.
      const selF = (i) => selEn("festival", i);
      igual("la tarjeta del festival tiene su «A quién se las das», con los IT3 de los dos torneos y el aviso de que es contarlo como un evento",
        [await a.locator('#normas [data-normas-torneo="festival"] [data-dar-normas="festival"]').count(),
          await a.$$eval('#normas [data-dar-normas="festival"] [data-descargar-it3]', (bs) => bs.map((x) => x.dataset.descargarIt3)),
          await a.locator('#normas [data-dar-normas="festival"] [data-festival-lectura]').count()], [1, ["A", "B"], 1]);
      await selF(1).selectOption("af");
      cierto("con el tope lleno, el festival tampoco deja dar otra", (await selF(1).inputValue()) === "");
      await selEn("B", 6).selectOption("");
      await a.waitForSelector('#normas [data-festival-normas][data-festival-dadas="2"]');
      await selF(1).selectOption("af");
      await a.waitForSelector('#normas [data-festival-normas][data-festival-dadas="3"]');
      igual("dada desde el festival, cuenta para el tope y el árbitro ya no puede recibir otra en el A (2.10)",
        [await selEn("A", 1).isDisabled(), /Ya recibe la del Festival \(A \+ B\)/.test(await a.textContent('#normas [data-dar-normas="A"] [data-arbitro="arb1"]'))], [true, true]);
      await a.evaluate(() => { window.__datosNorma = []; });
      const [bajaF] = await Promise.all([a.waitForEvent("download"), a.click('#normas [data-dar-normas="festival"] [data-arbitro="arb1"] [data-descargar-norma="af"]')]);
      const [, , dF] = (await a.evaluate(() => window.__datosNorma)).find((x) => x[0] === "norma");
      igual("su FA1 sale como del festival (el nombre del evento solo y los dos códigos FRS), con el principal y quien autentica ya puestos",
        [bajaF.suggestedFilename(), dF.evento === "XLVII Torneo Internacional Metropolitano 2026" && dF.frs === "A: 999111; B: 999222", dF.jugadores, dF.autentica],
        ["FA1 - Ana-Árbitra-Uno - Festival (A + B).pdf", true, "52", "Luis Eduardo Quirós Rojas, Presidente, Federación Costarricense de Ajedrez (FIDE ID 6500293)"]);
      // El IA3 del principal para subir de D a C, con el festival como torneo C (pedido del dueño, 17/12/2026).
      const ia3 = '#normas [data-normas-torneo="festival"] [data-subir-categoria]';
      igual("la tarjeta del festival trae el IA3 y dice que con 52 jugadores todavía no es categoría C",
        [await a.locator(ia3).count(), await a.getAttribute(ia3 + " [data-ia3-cat-c]", "data-ia3-cat-c"),
          /más de 150/.test(await a.textContent(ia3 + " [data-ia3-cat-c]"))], [1, "no", true]);
      await a.fill("#ia3-fecha", "01/07/2024");
      await a.fill("#ia3-evento-1", "Torneo D de prueba");
      await a.fill("#ia3-frs-1", "123456");
      await a.selectOption("#ia3-rol-1", "Deputy");
      await a.evaluate(() => { window.__datosNorma = []; });
      const [bajaIa3] = await Promise.all([a.waitForEvent("download"), a.click(ia3 + " [data-descargar-ia3]")]);
      const [, dIa3] = (await a.evaluate(() => window.__datosNorma)).find((x) => x[0] === "ia3");
      igual("el IA3 sale lleno: Oscar, de D a C, el festival como C de principal con los códigos FRS, el D escrito como adjunto y Luis Quirós sin el FIDE ID",
        [bajaIa3.suggestedFilename(), dIa3.apellidos, dIa3.fideId, dIa3.subida, dIa3.opcion, dIa3.fechaCategoria,
          dIa3.objetivo[0].categoria, dIa3.objetivo[0].rol, /A: 999111; B: 999222/.test(dIa3.objetivo[0].frs), dIa3.objetivo[0].evento === "XLVII Torneo Internacional Metropolitano 2026",
          [dIa3.actual[0].evento, dIa3.actual[0].frs, dIa3.actual[0].categoria, dIa3.actual[0].rol], dIa3.actual[1].categoria,
          dIa3.oficial],
        ["IA3 - Oscar-Angulo-Cubero - D a C.pdf", "Angulo Cubero", "6501435", "DC", "1+3", "01/07/2024", "C", "Chief", true, true,
          ["Torneo D de prueba", "123456", "D", "Deputy"], "", "Luis Eduardo Quirós Rojas, Presidente, Federación Costarricense de Ajedrez"]);
    }
  } finally {
    await nav.close();
  }
  console.log(fallos ? `\n${fallos} comprobación(es) fallaron.` : "\nTodo bien.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
