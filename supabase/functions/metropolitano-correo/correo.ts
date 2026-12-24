// El correo de confirmación de una inscripción al Metropolitano 2026: qué se
// le manda a quién. Sin red ni base: lo usa index.ts y lo prueba
// herramientas/verificar-metropolitano.js con las mismas filas que guarda la base.
//
// A QUIÉN
// Un envío es una persona sola o una delegación entera (mismo `grupo`).
// - El correo del envío (el del delegado, o el de la persona sola) recibe UN
//   correo con todas las personas, sus códigos y el total.
// - Cada integrante que dejó un correo suyo, distinto, recibe el suyo, solo con
//   lo de esa persona y quién la inscribió.
// - Una misma dirección nunca recibe dos correos del mismo envío.
//
// QUÉ DICE
// El código MET-…, el rol y los torneos, el monto y si el pago está por
// revisar, el hospedaje (con lo esencial de sus condiciones: la puerta a las
// 10:30 p.m. y la ropa de cama), la alimentación (cada plato elegido con quién
// lo prepara, o «aún no lo sabe»), el parqueo con su placa, el enlace a «Mi ronda
// y mi mesa» de cada jugador (el mismo del QR del gafete) y a la página del
// torneo, y el contacto de la organización. Ver «Los correos de confirmación»
// en docs/decisiones/cuentas-y-formularios.md.
//
// LOS OTROS CORREOS (de quien mandó el envío)
// - El del pago: verificado, o rechazado con el motivo y el enlace para subir
//   otro comprobante (correoPago).
// - El enlace para corregir la inscripción, cuando lo pide otra vez con su
//   código (correoEnlace). El mismo enlace va también en la confirmación.
//   Ver «Los correos del pago» y «Corregir la inscripción».

import { cabeceraCorreo } from "./marca-correo.ts";
import { NOMBRE_TORNEO, PRIMERA_RONDA } from "./metropolitano-horarios.ts";

export type Fila = {
  id: string; numero: number; grupo?: string | null; delegacion?: string | null; es_delegado?: boolean;
  rol: string; sexo?: string | null; nombre: string; apellidos: string; correo?: string | null;
  fide_id?: string | null; nombre_fide?: string | null; titulo?: string | null;
  torneos?: string[] | null; monto_usd?: number | string | null; iva_usd?: number | string | null;
  licencia_crc?: number | null; licencia_avisar?: boolean | null;
  pago_estado?: string | null; pago_metodo?: string | null;
  hospedaje?: boolean; hospedaje_desde?: string | null; hospedaje_hasta?: string | null;
  acepta_hospedaje?: boolean; parqueo?: boolean; placa?: string | null; placa2?: string | null; parqueo_dias?: string[] | null;
  comidas?: string[] | null; viaje?: { llegada?: string; salida?: string } | null;
  comidas_desde?: string | null; comidas_hasta?: string | null; alimentacion?: string | null;
  menu?: { comida: string; dia?: string; nombre: string; cocina?: string | null; precio_usd: number | string; dias: number; usd: number | string }[] | null;
  comidas_dias?: { dia: string; comida: string; menu?: string | null }[] | null;
  tal_vez?: { comidas?: string[]; desde?: string; hasta?: string } | null;
  aceptada?: boolean; pendientes?: string[] | null; agregado_a?: string | null; creado?: string | null;
  // La habitación del albergue ya confirmada de quien se inscribió (persona 0) y de cada
  // acompañante (1, 2…). La agrega index.ts (conAlbergue) desde metropolitano_albergue.
  albergue?: Albergue[] | null;
};
export type Albergue = { persona: number; nombre: string; cuarto: string; tipo?: string | null; espacio?: string | null; cama?: string | null };
// «Habitación 12, cama de abajo» o «colchoneta en «Sala de prensa»» (como js/metropolitano-inscritos.js, lugarAlbergue).
export const lugarAlbergue = (a: Albergue) => a.tipo === "colchonetas"
  ? "colchoneta en «" + (a.espacio || a.cuarto) + "»"
  : "habitación " + a.cuarto + (a.cama === "abajo" ? ", cama de abajo" : a.cama === "arriba" ? ", cama de arriba" : "");
// Con otro vehículo (pedido del dueño, 20/12/2026): solo entran las placas inscritas; otra se avisa
// un día antes para actualizarla en el sistema.
const OTRA_PLACA = "Si vienes en otro vehículo, avísanos al menos un día antes, respondiendo este correo, para actualizar la placa en el sistema: en la entrada solo pasan las placas registradas.";
const conPlaca = (filas: Fila[]) => filas.some((x) => x.parqueo && x.placa);
// «Placas registradas: ABC123 y XYZ789.» (pedido del dueño, 20/12/2026), antes del aviso de otra placa.
const placasDe = (filas: Fila[]) => [...new Set(filas.filter((x) => x.parqueo && x.placa).flatMap((x) => [x.placa, x.placa2])
  .filter((p): p is string => !!p && !!String(p).trim()).map((p) => String(p).trim().toUpperCase()))];
const otraPlaca = (filas: Fila[]) => {
  const ps = placasDe(filas);
  const lista = ps.length > 1 ? ps.slice(0, -1).join(", ") + " y " + ps[ps.length - 1] : ps[0];
  return (ps.length ? (ps.length === 1 ? "Placa registrada: " : "Placas registradas: ") + lista + ". " : "") + OTRA_PLACA;
};
// Lo que cada quien trae al albergue (pedido del dueño, 20/12/2026: toda la ropa de cama y los artículos de aseo).
const TRAER_ALBERGUE = "Trae toda tu ropa de cama (sábanas, almohada, cobija o saco de dormir) y tus artículos de aseo (toalla, jabón, champú, cepillo y pasta de dientes): la organización da solo el espacio y la cama.";
// «Hospedaje: habitación 12, cama de abajo» y una línea por acompañante con la suya.
const albergueDe = (x: Fila) => (x.albergue || []).slice().sort((a, b) => a.persona - b.persona)
  .map((a) => a.persona === 0 ? "Hospedaje: " + lugarAlbergue(a) : "Hospedaje de " + a.nombre + " (acompañante): " + lugarAlbergue(a));
export type Correo = { para: string; asunto: string; html: string; texto: string; ids: string[]; adjuntos?: { filename: string; content: string; content_id?: string }[] };

const PAGINA = "https://ajedrez-integral.com/metropolitano-2026";
// El enlace para corregir: el secreto va detrás del #, que no viaja al servidor.
export const enlaceCorregir = (token?: string | null) => (token ? "https://ajedrez-integral.com/metropolitano-mi-inscripcion.html#t=" + token : "");
export const CONTACTO = "metropolitano@fcacostarica.com";
const WHATSAPP = "https://chat.whatsapp.com/HMN8sTyhZ8sAayt39m7XIV";
// La llegada (pedido del dueño, 16/12/2026): el gafete no se imprime ni se lleva en el celular,
// la organización lo entrega en la mesa de acreditación; por eso hay que llegar antes. Y quien
// trae parqueo, todavía antes: la fila para entrar al Estadio puede atrasarse.
const LLEGADA = "Llega al menos 30 minutos antes de tu primera ronda: en la mesa de acreditación te entregamos tu credencial.";
// Quien solo juega el Blitz no recibe gafete impreso (pedido del dueño, 18/12/2026; el digital sí, de
// recuerdo, desde el 23/12/2026), y tampoco le hace
// falta «El torneo es del 26 al 30… Llega al menos 30 minutos antes…»: el día y la hora del
// Blitz ya van en su tarjeta. Si nadie del envío lo recibe impreso, ese párrafo no sale (solo lo
// del parqueo, si trae). La misma regla que R.gafeteImpreso en js/metropolitano-reglas.js (la
// función no carga los archivos del sitio).
const llevaCredencial = (x: Fila) => x.rol !== "parqueo"
  && !((x.rol || "jugador") === "jugador" && (x.torneos || []).length > 0 && (x.torneos || []).every((t) => t === "BLITZ"));
const sinCredencial = (filas: Fila[]) => !filas.some(llevaCredencial);
// «El torneo es del 26 al 30… Llega al menos 30 minutos antes…», o vacío si nadie lo recibe impreso.
const presentacion = (filas: Fila[], inicio: string) => sinCredencial(filas)
  ? (filas.some((x) => x.parqueo) ? "Si vienes con parqueo, llega con tiempo: la entrada de vehículos al Estadio puede atrasarse." : "")
  : inicio + LLEGADA + llegadaDe(filas);
const LLEGADA_PARQUEO = "Si vienes con parqueo, llega todavía más temprano: la entrada de vehículos al Estadio puede atrasarse y así no te afecta.";
// Fair Play (pedido del dueño, 17/12/2026): los controles al azar se anuncian antes (FIDE lo
// pide; ver «El sorteo de Fair Play» en docs/decisiones/juegos-y-torneos.md). Solo si alguien
// del envío juega. Lo de la persona responsable es lo que hace metropolitano-fair-play.html.
const FAIR_PLAY = "Fair Play (juego limpio): este año el Metropolitano aplica las nuevas regulaciones de Fair Play de la FIDE. En cualquier ronda, cualquier jugador puede ser llamado al azar a un control de rutina, por lo general al terminar su partida. Que llamen a alguien no quiere decir que se sospeche de esa persona: los controles protegen a todos los que juegan. El control es en privado y lo hace una persona del mismo sexo; si el jugador es menor de edad, la organización le avisa a su persona responsable. Quien sea llamado no debe salir de la sala sin pasar por el control: negarse se sanciona según las Leyes del Ajedrez de la FIDE.";
const FAIR_PLAY_CORTO = "Fair Play: este año se aplican las nuevas regulaciones de Fair Play de la FIDE. Cualquier jugador puede ser llamado al azar a un control de rutina, por lo general al terminar su partida; no quiere decir que se sospeche de nadie. Quien sea llamado no debe salir de la sala sin pasar por el control.";
// Los días de parqueo: «el día 26 de diciembre» si es uno solo, «los días …» si son varios.
const diasParqueo = (ds: string[]) => (ds.length === 1 ? "el día " : "los días ") + ds.map(dia).join(", ");
// El congresillo técnico (pedido del dueño, 17/12/2026): virtual, por Meet. Va solo en el correo,
// no en el gafete. Solo si alguien del envío juega.
const CONGRESILLO_MEET = "https://meet.google.com/bvg-ztii-hmm";
const CONGRESILLO = "Congresillo técnico: el viernes 25 de diciembre a las 19:00 (hora de Costa Rica), virtual, por Google Meet. Para conectarte: " + CONGRESILLO_MEET;
const juegaAlguien = (filas: Fila[]) => filas.some((x) => (x.torneos || []).length > 0);
const llegadaDe = (filas: Fila[]) => filas.some((x) => x.parqueo) ? " " + LLEGADA_PARQUEO : "";
const TORNEOS: Record<string, string> = { A: "Metropolitano A", B: "Metropolitano B", U14: "Metropolitano U14", BLITZ: "Metropolitano Blitz" };
const ROLES: Record<string, [string, string]> = {
  jugador: ["Jugador", "Jugadora"], entrenador: ["Entrenador", "Entrenadora"],
  acompanante: ["Acompañante", "Acompañante"], delegado: ["Delegado", "Delegada"], arbitro: ["Árbitro", "Árbitra"],
  parqueo: ["Solo parqueo", "Solo parqueo"],
};
const TITULADOS = ["GM", "IM", "WGM"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
export const codigoDe = (x: Fila) => "MET-" + String(x.numero).padStart(4, "0");
const nombreDe = (x: Fila) => (String(x.nombre || "") + " " + String(x.apellidos || "")).trim();
const rolDe = (x: Fila) => (ROLES[x.rol] ? ROLES[x.rol][x.sexo === "f" ? 1 : 0] : x.rol);
const dinero = (n: unknown) => "$" + (Number(n) || 0).toFixed(2);
// «2026-12-25» → «25 de diciembre» (un día de calendario: sin zona horaria).
function dia(d?: string | null) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ""));
  return m ? Number(m[3]) + " de " + MESES[Number(m[2]) - 1] : "";
}
const esTitulado = (x: Fila) => x.rol === "jugador" && TITULADOS.includes(String(x.titulo || "").toUpperCase());
// El mismo enlace del QR del gafete (js/metropolitano-gafete.js, qrDe): el nombre como en FIDE, sin tildes.
export function enlaceRonda(x: Fila) {
  if (x.rol !== "jugador") return "";
  const n = String(x.nombre_fide || [x.apellidos, x.nombre].filter(Boolean).join(", ")).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  if (!n) return "";
  const ts = (x.torneos || []).filter((k) => TORNEOS[k]).sort((a, b) => Number(a === "BLITZ") - Number(b === "BLITZ"));
  return PAGINA + "#mi-ronda=" + encodeURIComponent(n) + (ts.length ? "&t=" + ts.join(",") : "");
}

// Las líneas de una persona: [etiqueta, texto].
function lineas(x: Fila): [string, string][] {
  const l: [string, string][] = [];
  const torneos = (x.torneos || []).map((t) => TORNEOS[t] || t);
  l.push(["Se inscribe como", rolDe(x) + (x.es_delegado && x.rol !== "delegado" ? (x.sexo === "f" ? " (y delegada del grupo)" : " (y delegado del grupo)") : "")]);
  if (x.rol === "jugador" && torneos.length) l.push(["Torneos", torneos.join(" y ")]);
  if (x.fide_id) l.push(["ID FIDE", String(x.fide_id) + (x.titulo ? " · " + x.titulo : "")]);
  const monto = Number(x.monto_usd) || 0;
  l.push(["Monto", monto > 0 ? dinero(monto) + (Number(x.iva_usd) > 0 ? " (con " + dinero(x.iva_usd) + " de IVA)" : "") : "Sin costo"]);
  // La licencia de la FCA de un torneo (desde el 1/12/2026): va dentro del monto.
  if (Number(x.licencia_crc) > 0) l.push(["Licencia FCA", "Incluye la licencia de un torneo (" + colon(Number(x.licencia_crc)) + "): " + (x.fide_id ? "según la lista de la FCA no tiene la licencia activa" : "sin ID FIDE no se puede comprobar la licencia") + ", y el reglamento de la FCA la pide para jugar."]);
  // Al árbitro, el almuerzo se lo da la organización (desde el 28/11/2026).
  if (x.rol === "arbitro") l.push(["Almuerzo", "Lo da la organización todos los días del torneo, sin costo (es el del menú de Angie)"]);
  // El invitado (GM, IM, WGM): el hospedaje, si se queda en el Estadio (el que se queda en otro lado
  // no acepta sus condiciones), y desde el 28/11/2026 marca sus comidas, que no paga.
  const tit = esTitulado(x);
  if (tit) {
    l.push(["Hospedaje", !x.acepta_hospedaje ? "No lo necesita: se queda en otro lado"
      : "Lo da la organización" + (x.viaje && x.viaje.llegada ? ", del " + dia(x.viaje.llegada) + " al " + dia(x.viaje.salida) : "")]);
  } else if (x.hospedaje) {
    l.push(["Hospedaje", "Solicitado del " + dia(x.hospedaje_desde) + " al " + dia(x.hospedaje_hasta) + ", en habitación compartida. La organización confirma la disponibilidad y el costo por correo."]);
  }
  // El invitado de antes no marcaba comidas: se le daban todas.
  if (tit && !(x.comidas || []).length && x.alimentacion !== "tal_vez") l.push(["Alimentación", "Sin costo: la da la organización"]);
  else {
    // La alimentación: los platos elegidos (con quién los prepara), lo pedido
    // sin menú, o «aún no lo sabe». Ver «Los menús de la alimentación».
    const COMIDA: Record<string, string> = { desayuno: "Desayuno", almuerzo: "Almuerzo", cena: "Cena" };
    const precio = (usd: number) => (tit ? "sin costo" : dinero(usd));
    // Día por día (comidas_dias, desde el 27/11/2026): cada plato con su día; lo sin menú, los días de cada comida.
    const porDia = Array.isArray(x.comidas_dias) && x.comidas_dias.length > 0;
    (x.menu || []).forEach((m) => l.push([COMIDA[m.comida] || m.comida,
      m.nombre + (m.cocina ? ", de " + m.cocina : "") + (m.dia ? ", el " + dia(m.dia) + " (" + precio(m.usd) + ")"
        : ", del " + dia(x.comidas_desde) + " al " + dia(x.comidas_hasta) + " (" + (tit ? "sin costo" : dinero(m.precio_usd) + " por día: " + dinero(m.usd)) + ")")]));
    const sinMenu = (x.comidas || []).filter((c) => !(x.menu || []).some((m) => m.comida === c));
    if (sinMenu.length) l.push(["Alimentación", (tit ? "Sin costo, la da la organización: " : "Marcada para planificar: ") + sinMenu.map((c) => (COMIDA[c] || c).toLowerCase()
      + (porDia ? " (" + (x.comidas_dias || []).filter((e) => e.comida === c).map((e) => dia(e.dia)).join(", ") + ")" : "")).join(", ")
      + (porDia ? "" : ", del " + dia(x.comidas_desde) + " al " + dia(x.comidas_hasta)) + (tit ? "." : ". La alimentación la ofrece Angie por aparte: se le pide y se le paga directamente a ella, al 8863-6822.")]);
    if (x.alimentacion === "tal_vez") l.push(["Alimentación", "Aún no lo sabe. La alimentación la ofrece Angie por aparte: si decides comer, pídesela y págasela directamente a ella, al 8863-6822."]);
  }
  // Un espacio por día, los días apartados; con dos placas, entra un vehículo a la vez.
  if (x.parqueo && x.placa) l.push(["Parqueo", "Para el vehículo de placa " + x.placa + (x.placa2 ? " o el de placa " + x.placa2 + " (un solo espacio: entra un vehículo a la vez)" : "")
    + (x.parqueo_dias && x.parqueo_dias.length ? ", " + diasParqueo(x.parqueo_dias) : "") + ". " + OTRA_PLACA]);
  return l;
}

const pagoTexto = (filas: Fila[]) => {
  const total = filas.reduce((s, x) => s + (Number(x.monto_usd) || 0), 0);
  if (total <= 0) return "La inscripción no tiene costo.";
  return "Total: " + dinero(total) + ". La organización revisa el comprobante de pago y te avisa cuando quede verificado.";
};

// El marco de todos los correos: la franja de la marca con su título y el contenido.
function marco(titulo: string, contenido: string) {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f0f4f8;font-family:Arial,Helvetica,sans-serif">`
    + `<div style="max-width:600px;margin:0 auto;background:#ffffff">`
    // (la franja es una fila de tabla: suelta, muchos programas de correo la botan)
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">`
    + cabeceraCorreo(null, titulo) + `</table>`
    + `<div style="padding:20px 22px">` + contenido + `</div></div></body></html>`;
}
const botonCorregir = (enlace: string, texto: string) => enlace
  ? `<p style="margin:0 0 14px"><a href="${esc(enlace)}" style="display:inline-block;background:#102a43;color:#ffffff;font-weight:bold;text-decoration:none;padding:10px 16px;border-radius:8px">${esc(texto)}</a></p>`
  : "";

/* Fuera de plazo (la reapertura del 21/12/2026, hasta las 4:00 p. m.): un clásico inscrito
   después del 20 (hora de Costa Rica) que administración todavía no acepta. Se deduce de
   `creado`; la base deja esas filas sin aceptar (interno.metropolitano_fuera_de_plazo). */
export function fueraDePlazo(x: Fila) {
  const t = Date.parse(String(x.creado || ""));
  if (!Number.isFinite(t) || x.aceptada) return false;
  const diaCR = new Date(t).toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
  return diaCR > "2026-12-20" && (x.torneos || []).some((k) => k === "A" || k === "B" || k === "U14");
}
const AVISO_TARDIA = "La inscripción de los torneos clásicos cerró el 20 de diciembre: esta inscripción llegó fuera de plazo y queda pendiente de aprobación de la organización. Te avisaremos cuando la revisemos.";

function cuerpo(filas: Fila[], intro: string, conTotal: boolean, enlace = "") {
  const hosp = filas.filter((x) => x.hospedaje || (esTitulado(x) && x.acepta_hospedaje));
  const bloquesHtml = filas.map((x) => {
    const ronda = enlaceRonda(x);
    return `<div style="border:1px solid #d9e2ec;border-radius:12px;padding:14px 16px;margin:0 0 12px">`
      + `<p style="margin:0 0 6px;font-size:17px;font-weight:bold;color:#102a43">${esc(codigoDe(x))} · ${esc(nombreDe(x))}</p>`
      + `<table role="presentation" style="border-collapse:collapse;font-size:14px;color:#243b53">`
      + lineas(x).map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0;vertical-align:top;color:#486581;white-space:nowrap">${esc(k)}</td><td style="padding:2px 0">${esc(v)}</td></tr>`).join("")
      + `</table>`
      + (ronda ? `<p style="margin:8px 0 0;font-size:14px"><a href="${esc(ronda)}" style="color:#0b5cad;font-weight:bold">Mi ronda y mi mesa →</a> <span style="color:#486581">(el mismo enlace del QR de tu gafete: en cada ronda dice tu mesa, tu color y tu rival)</span></p>` : "")
      + `</div>`;
  }).join("");
  const avisoHosp = hosp.length
    ? `<div style="border-left:4px solid #f0b429;background:#fffbea;padding:12px 14px;margin:0 0 12px;font-size:14px;color:#243b53">`
      + `<p style="margin:0 0 4px;font-weight:bold">El hospedaje en el Estadio Nacional tiene condiciones estrictas</p>`
      + `<p style="margin:0">La puerta se cierra a las 10:30 p.m. y después nadie entra ni sale: quien llegue tarde no entra a dormir esa noche. Silencio, no se camina alrededor del estadio ni se entra a la cancha. `
      + "<strong>Trae toda tu ropa de cama y tus artículos de aseo</strong>: la organización da solo el espacio y la cama, y no da sábanas, almohada, cobija, toalla ni cortinas, tampoco a los GM, IM y WGM. Cada persona trae toda su ropa de cama (sábanas, almohada, cobija o saco de dormir) y sus artículos de aseo (toalla, jabón, champú, cepillo y pasta de dientes)."
      + ` <a href="${PAGINA}#hospedaje" style="color:#0b5cad">Todas las condiciones →</a></p></div>`
    : "";
  // El grupo de WhatsApp del torneo, lo primero del correo (lo pidió el dueño, 27/11/2026): ahí van los avisos.
  const html = marco("Inscripción recibida · XLVII Torneo Internacional Metropolitano 2026",
    `<div style="border:2px solid #1f8f4e;background:#effaf3;border-radius:12px;padding:12px 14px;margin:0 0 14px">`
    + `<p style="margin:0 0 8px;font-size:15px;font-weight:bold;color:#1d4d2f">Entra al grupo de WhatsApp del torneo: ahí van todos los avisos de la organización.</p>`
    + `<p style="margin:0"><a href="${WHATSAPP}" style="display:inline-block;background:#1f6e41;color:#ffffff;font-weight:bold;text-decoration:none;padding:10px 16px;border-radius:8px">Entrar al grupo de WhatsApp</a></p></div>`
    + `<p style="margin:0 0 14px;font-size:15px;color:#243b53">${esc(intro)}</p>`
    + (filas.some(fueraDePlazo) ? `<div style="border-left:4px solid #b42318;background:#fff4f2;padding:12px 14px;margin:0 0 14px;font-size:15px;font-weight:bold;color:#7a1a12">${esc(AVISO_TARDIA)}</div>` : "")
    + bloquesHtml
    + (conTotal ? `<p style="margin:0 0 14px;font-size:15px;font-weight:bold;color:#102a43">${esc(pagoTexto(filas))}</p>` : "")
    + avisoHosp
    // Quien compra solo el parqueo no lleva gafete: entra con la placa.
    + (filas.every((x) => x.rol === "parqueo")
      ? `<p style="margin:0 0 6px;font-size:14px;color:#243b53">El espacio queda apartado esos días cuando la organización verifica el pago. En la entrada del parqueo del Estadio Nacional se busca tu placa. Llega con tiempo: la entrada de vehículos al Estadio puede atrasarse.</p>`
      : presentacion(filas, "") ? `<p style="margin:0 0 6px;font-size:14px;color:#243b53">${esc(presentacion(filas, "El torneo es del 26 al 30 de diciembre en el Estadio Nacional, La Sabana. "))}</p>` : "")
    + `<p style="margin:0 0 6px;font-size:14px"><a href="${PAGINA}" style="color:#0b5cad">Toda la información del torneo</a> · <a href="${WHATSAPP}" style="color:#0b5cad">Grupo de WhatsApp</a></p>`
    + (enlace ? `<p style="margin:14px 0 6px;font-size:14px;color:#243b53">¿Algún dato está mal? Con este enlace corriges el teléfono, el correo, la emergencia, el viaje, las fechas del hospedaje y la alimentación, la foto o la placa, y subes otro comprobante. Guárdalo: es solo tuyo.</p>` + botonCorregir(enlace, "Corregir mi inscripción") : "")
    + `<p style="margin:14px 0 0;font-size:13px;color:#486581">Si algún dato está mal o quieres corregir algo, responde a este correo o escribe a ${CONTACTO}. Organiza la Federación Costarricense de Ajedrez.</p>`);
  const texto = ["Entra al grupo de WhatsApp del torneo (ahí van todos los avisos): " + WHATSAPP, "", intro, "",
    ...(filas.some(fueraDePlazo) ? [AVISO_TARDIA, ""] : []),
    ...filas.flatMap((x) => [codigoDe(x) + " · " + nombreDe(x), ...lineas(x).map(([k, v]) => "  " + k + ": " + v), ...(enlaceRonda(x) ? ["  Mi ronda y mi mesa: " + enlaceRonda(x)] : []), ""]),
    ...(conTotal ? [pagoTexto(filas), ""] : []),
    ...(hosp.length ? ["Hospedaje en el Estadio Nacional: la puerta se cierra a las 10:30 p.m. y después nadie entra ni sale. " + "Trae toda tu ropa de cama y tus artículos de aseo: la organización da solo el espacio y la cama, y no da sábanas, almohada, cobija, toalla ni cortinas, tampoco a los GM, IM y WGM." + " Todas las condiciones: " + PAGINA + "#hospedaje", ""] : []),
    "Toda la información: " + PAGINA, ...(enlace ? ["Corregir mi inscripción (guárdalo, es solo tuyo): " + enlace] : []), "Corregir algo: " + CONTACTO].join("\n");
  return { html, texto };
}

const correoOk = (c: unknown) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(String(c || "").trim());

/** Los correos de un envío (las filas de una persona o de una delegación entera). */
/* Un envío agregado a un grupo ya enviado (agregado_a) no trae delegado: sus
   correos van al del grupo de antes, que index.ts le cuelga en `delegado`. */
export type Envio = Fila[] & { delegado?: Fila | null };

export function correosDeEnvio(filas: Fila[], token?: string | null): Correo[] {
  if (!filas.length) return [];
  const orden = [...filas].sort((a, b) => a.numero - b.numero);
  const delegadoDeAntes = (filas as Envio).delegado || null;
  const principal = delegadoDeAntes || orden.find((x) => x.es_delegado) || orden[0];
  const salida: Correo[] = [];
  const ya = new Set<string>();
  const dir = (x: Fila) => String(x.correo || "").trim().toLowerCase();
  const grupo = orden.length > 1 || !!principal.grupo;
  if (correoOk(principal.correo)) {
    const intro = delegadoDeAntes
      ? "Hola, " + principal.nombre + ": recibimos " + (orden.length === 1 ? "a la persona que agregaste" : "a las " + orden.length + " personas que agregaste") + " a la delegación " + (principal.delegacion || "") + ", en una inscripción aparte con su propio pago. Este es el resumen con el código de cada una."
      : grupo
      ? "Recibimos la inscripción de la delegación " + (principal.delegacion || "") + ": " + orden.length + (orden.length === 1 ? " persona" : " personas") + ". Este es el resumen con el código de cada una."
      : "Hola, " + principal.nombre + ": recibimos tu inscripción al XLVII Torneo Internacional Metropolitano 2026. Este es tu resumen.";
    const { html, texto } = cuerpo(orden, intro, true, enlaceCorregir(token));
    salida.push({ para: dir(principal), asunto: grupo ? "Inscripción recibida: delegación " + (principal.delegacion || "") + " · Metropolitano 2026" : "Inscripción recibida: " + codigoDe(principal) + " · Metropolitano 2026", html, texto, ids: orden.map((x) => x.id) });
    ya.add(dir(principal));
  }
  for (const x of orden) {
    if (x === principal || !correoOk(x.correo) || ya.has(dir(x))) continue;
    ya.add(dir(x));
    const intro = "Hola, " + x.nombre + ": " + nombreDe(principal) + (principal.delegacion ? (principal.sexo === "f" ? ", delegada de " : ", delegado de ") + principal.delegacion + "," : "") + " te inscribió en el XLVII Torneo Internacional Metropolitano 2026. Este es tu resumen.";
    const { html, texto } = cuerpo([x], intro, false);
    salida.push({ para: dir(x), asunto: "Inscripción recibida: " + codigoDe(x) + " · Metropolitano 2026", html, texto, ids: [x.id] });
  }
  return salida;
}

/** Las filas pendientes, juntas por envío (la delegación o la persona sola). */
export function porEnvio(filas: Fila[]): Fila[][] {
  const m = new Map<string, Fila[]>();
  for (const x of filas) { const k = x.grupo || x.id; m.set(k, (m.get(k) || []).concat(x)); }
  return [...m.values()];
}

const principalDe = (filas: Fila[]) => { const o = [...filas].sort((a, b) => a.numero - b.numero); return (filas as Envio).delegado || o.find((x) => x.es_delegado) || o[0]; };

/** El correo del pago de un envío: verificado, o rechazado con su motivo y el enlace para subir otro comprobante. */
export function correoPago(filas: Fila[], estado: "verificado" | "rechazado", nota: string | null, token?: string | null): Correo | null {
  const p = principalDe(filas);
  if (!p || !correoOk(p.correo)) return null;
  const total = filas.filter((x) => (x.pago_estado || "") !== "no_aplica").reduce((s, x) => s + (Number(x.monto_usd) || 0), 0);
  const quien = p.delegacion ? "de la delegación " + p.delegacion : codigoDe(p);
  const enlace = enlaceCorregir(token);
  const codigos = filas.map((x) => codigoDe(x) + " · " + nombreDe(x));
  let asunto: string, intro: string, mas: string;
  if (estado === "verificado") {
    asunto = "Pago verificado: " + (p.delegacion ? "delegación " + p.delegacion : codigoDe(p)) + " · Metropolitano 2026";
    intro = "Hola, " + p.nombre + ": la organización verificó el pago " + quien + " (" + dinero(total) + "). La inscripción quedó lista.";
    mas = filas.every((x) => x.rol === "parqueo") ? "Tu espacio de parqueo quedó apartado. En la entrada del parqueo del Estadio Nacional se busca tu placa. Llega con tiempo: la entrada de vehículos al Estadio puede atrasarse."
      : presentacion(filas, "Nos vemos del 26 al 30 de diciembre en el Estadio Nacional, La Sabana. ")
;
    if (conPlaca(filas)) mas = (mas + " " + otraPlaca(filas)).trim();
  } else {
    asunto = "No pudimos verificar el pago: " + (p.delegacion ? "delegación " + p.delegacion : codigoDe(p)) + " · Metropolitano 2026";
    intro = "Hola, " + p.nombre + ": la organización no pudo verificar el comprobante de pago " + quien + " (" + dinero(total) + ").";
    mas = (nota ? "El motivo: " + nota.trim().replace(/[.\s]+$/, "") + ". " : "")
      + (enlace ? "Sube otro comprobante con el botón de abajo: el pago vuelve a quedar por revisar." : "Responde a este correo con otro comprobante.")
      + " Mientras tanto la inscripción se mantiene, pero no queda confirmada hasta que el pago se verifique.";
  }
  const lista = `<ul style="margin:0 0 14px;padding-left:18px;font-size:14px;color:#243b53">` + codigos.map((c) => `<li>${esc(c)}</li>`).join("") + `</ul>`;
  const html = marco(estado === "verificado" ? "Pago verificado · Metropolitano 2026" : "Pago por corregir · Metropolitano 2026",
    `<p style="margin:0 0 12px;font-size:15px;color:#243b53">${esc(intro)}</p>` + lista
    + (mas ? `<p style="margin:0 0 14px;font-size:15px;color:#243b53">${esc(mas)}</p>` : "")
    + (estado === "rechazado" ? botonCorregir(enlace, "Subir otro comprobante") : botonCorregir(enlace, "Ver mi inscripción"))
    + `<p style="margin:14px 0 0;font-size:13px;color:#486581">Cualquier consulta: responde a este correo o escribe a ${CONTACTO}. Organiza la Federación Costarricense de Ajedrez.</p>`);
  const texto = [intro, "", ...codigos, ...(mas ? ["", mas] : []), ...(enlace ? ["", (estado === "rechazado" ? "Subir otro comprobante: " : "Ver mi inscripción: ") + enlace] : []), "", "Consultas: " + CONTACTO].join("\n");
  return { para: String(p.correo).trim().toLowerCase(), asunto, html, texto, ids: [p.id] };
}

/** Lo que le falta a cada persona aceptada (pedido del dueño, 28/11/2026): lo que marcó
 *  administración y, si el pago no está verificado, el pago. El mismo cálculo que
 *  metropolitano_quien_viene() y la lista de inscritos. */
const FALTA: Record<string, string> = { pago: "el pago", foto: "la foto", documento: "el documento", datos: "algunos datos", licencia: "la licencia de la FCA", otro: "otro trámite" };
export function faltaDe(x: Fila): string[] {
  return [...(x.pendientes || []), ...(x.pago_estado === "verificado" || x.pago_estado === "no_aplica" ? [] : ["pago"])]
    .sort((a, b) => Object.keys(FALTA).indexOf(a) - Object.keys(FALTA).indexOf(b));
}

/** El aviso de lo pendiente: la inscripción ya se aceptó (sale en la lista) y se dice qué le falta a cada persona. */
export function correoPendientes(filas: Fila[], token?: string | null, recordatorio = false): Correo | null {
  const p = principalDe(filas);
  if (!p || !correoOk(p.correo)) return null;
  const con = filas.filter((x) => x.aceptada && faltaDe(x).length);
  if (!con.length) return null;
  const enlace = enlaceCorregir(token);
  const quien = p.delegacion ? "de la delegación " + p.delegacion : codigoDe(p);
  const lineas = con.map((x) => codigoDe(x) + " · " + nombreDe(x) + ": falta " + faltaDe(x).map((k) => FALTA[k] || k).join(", "));
  const asunto = (recordatorio ? "Recordatorio: " : "") + "Inscripción aceptada, con algo pendiente: " + (p.delegacion ? "delegación " + p.delegacion : codigoDe(p)) + " · Metropolitano 2026";
  const intro = "Hola, " + p.nombre + ": " + (recordatorio ? "te lo recordamos: " : "") + "la organización aceptó la inscripción " + quien + " y ya sale en la lista de jugadores, pero todavía falta algo:";
  const mas = (enlace ? "Complétalo con el botón de abajo (ahí subes la foto, otro comprobante o corriges los datos)" : "Responde a este correo con lo que falta")
    + ". Si ya lo mandaste, no tienes que hacer nada: la organización lo revisa.";
  const lista = `<ul style="margin:0 0 14px;padding-left:18px;font-size:14px;color:#243b53">` + lineas.map((c) => `<li>${esc(c)}</li>`).join("") + `</ul>`;
  const html = marco("Algo pendiente · Metropolitano 2026",
    `<p style="margin:0 0 12px;font-size:15px;color:#243b53">${esc(intro)}</p>` + lista
    + `<p style="margin:0 0 14px;font-size:15px;color:#243b53">${esc(mas)}</p>` + botonCorregir(enlace, "Completar mi inscripción")
    + `<p style="margin:14px 0 0;font-size:13px;color:#486581">Cualquier consulta: responde a este correo o escribe a ${CONTACTO}. Organiza la Federación Costarricense de Ajedrez.</p>`);
  const texto = [intro, "", ...lineas, "", mas, ...(enlace ? ["", "Completar mi inscripción: " + enlace] : []), "", "Consultas: " + CONTACTO].join("\n");
  return { para: String(p.correo).trim().toLowerCase(), asunto, html, texto, ids: [p.id] };
}

/** El correo del día antes (desde el 24 de diciembre; pedido del dueño, 28/11/2026): a quien mandó
 *  el envío, lo de cada persona —su primera ronda (del horario de las reglas, ver
 *  metropolitano-horarios.ts), su hospedaje y su parqueo— y lo que hay que llevar. */
const DIA_LARGO = (fecha: string) => new Date(fecha + "T12:00:00-06:00").toLocaleDateString("es-CR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Costa_Rica" });
export function correoPrevio(filas: Fila[], token?: string | null): Correo | null {
  const p = principalDe(filas);
  if (!p || !correoOk(p.correo)) return null;
  const act = filas.filter((x) => (x as Fila & { estado?: string }).estado !== "anulada");
  const lineas = act.map((x) => {
    const partes: string[] = [];
    (x.torneos || []).forEach((t) => {
      const r = PRIMERA_RONDA[t];
      if (r) partes.push((NOMBRE_TORNEO[t] || t) + ": " + (r.nombre === "Ronda 1" ? "ronda 1" : r.nombre.toLowerCase()) + " el " + DIA_LARGO(r.fecha) + " a las " + r.hora);
    });
    const suya = (x.albergue || []).find((a) => a.persona === 0);
    if (x.hospedaje) partes.push("hospedaje del " + dia(String(x.hospedaje_desde)) + " al " + dia(String(x.hospedaje_hasta)) + (suya ? ", en la " + lugarAlbergue(suya) : ""));
    else if (esTitulado(x) && x.acepta_hospedaje && x.viaje && x.viaje.llegada) partes.push("hospedaje del " + dia(x.viaje.llegada) + " al " + dia(String(x.viaje.salida)) + (suya ? ", en la " + lugarAlbergue(suya) : ""));
    if (x.parqueo && x.placa) partes.push("parqueo para la placa " + x.placa + (x.placa2 ? " o " + x.placa2 : "") + (x.parqueo_dias && x.parqueo_dias.length ? ", " + diasParqueo(x.parqueo_dias) : ""));
    (x.albergue || []).filter((a) => a.persona > 0).sort((a, b) => a.persona - b.persona)
      .forEach((a) => partes.push(a.nombre + " (acompañante), en la " + lugarAlbergue(a)));
    return codigoDe(x) + " · " + nombreDe(x) + (partes.length ? ": " + partes.join("; ") : "");
  });
  const hosp = act.some((x) => x.hospedaje || (esTitulado(x) && x.acepta_hospedaje));
  const parq = act.some((x) => x.parqueo);
  const enlace = enlaceCorregir(token);
  const quien = p.delegacion ? "de la delegación " + p.delegacion : "";
  const asunto = "Nos vemos en el Metropolitano 2026: lo que necesitas saber" + (p.delegacion ? " (delegación " + p.delegacion + ")" : "");
  const intro = "Hola, " + p.nombre + ": ya casi empieza el XLVII Torneo Internacional Metropolitano 2026, del 26 al 30 de diciembre en el Estadio Nacional (La Sabana, San José). Esto es lo de la inscripción" + (quien ? " " + quien : "") + ":";
  const llevar = [
    ...(sinCredencial(act) ? [] : [LLEGADA]),
    "El tiempo de espera es de 30 minutos en los torneos clásicos y de 3 minutos en el blitz; después se pierde la partida.",
    ...(hosp ? ["Hospedaje: la puerta se cierra a las 10:30 p.m. y después nadie entra ni sale. " + TRAER_ALBERGUE] : []),
    ...(juegaAlguien(act) ? [CONGRESILLO, FAIR_PLAY_CORTO] : []),
    // «Todavía más temprano» es respecto a los 30 minutos antes; a quien no lleva gafete no se le piden.
    ...(parq ? ["Parqueo: llega " + (sinCredencial(act) ? "con tiempo" : "todavía más temprano") + ", porque la entrada de vehículos al Estadio puede atrasarse. En la entrada se busca tu placa. Es un solo espacio por día: entra un vehículo a la vez. " + otraPlaca(act)] : []),
  ];
  const ul = (xs: string[]) => '<ul style="margin:0 0 14px;padding-left:18px;font-size:14px;color:#243b53">' + xs.map((c) => "<li>" + esc(c).replace(CONGRESILLO_MEET, '<a href="' + CONGRESILLO_MEET + '" style="color:#0b5cad;font-weight:bold">' + CONGRESILLO_MEET + "</a>") + "</li>").join("") + "</ul>";
  const html = marco("Nos vemos en el Metropolitano 2026",
    '<p style="margin:0 0 12px;font-size:15px;color:#243b53">' + esc(intro) + "</p>" + ul(lineas)
    + '<p style="margin:0 0 6px;font-size:15px;font-weight:bold;color:#243b53">Antes de salir</p>' + ul(llevar)
    + botonCorregir(enlace, "Ver mi inscripción")
    + '<p style="margin:14px 0 0;font-size:13px;color:#486581">El horario completo está en https://ajedrez-integral.com/metropolitano-2026. Cualquier consulta: responde a este correo o escribe a ' + CONTACTO + ". Organiza la Federación Costarricense de Ajedrez.</p>");
  const texto = [intro, "", ...lineas, "", "Antes de salir:", ...llevar.map((x) => "- " + x), ...(enlace ? ["", "Ver mi inscripción: " + enlace] : []),
    "", "Horario completo: https://ajedrez-integral.com/metropolitano-2026", "Consultas: " + CONTACTO].join("\n");
  return { para: String(p.correo).trim().toLowerCase(), asunto, html, texto, ids: [p.id] };
}

/** La invitación a la encuesta (desde el 30 de diciembre a las 18:00): un minuto para contar cómo le fue,
 *  con el botón a «Mi inscripción», donde también baja el certificado de participación. */
/** El aviso de la licencia de un torneo a quien ya estaba inscrito (pedido del dueño,
 *  1/12/2026): se le sumaron ₡5 000 porque juega por Costa Rica sin la licencia de la
 *  FCA activa (o sin ID FIDE). Lo toma metropolitano_licencia_aviso_tomar(). */
export const colon = (crc: number) => "₡" + crc.toLocaleString("es-CR").replace(/\s/g, " ");
export function correoLicencia(filas: Fila[], token?: string | null): Correo | null {
  const p = principalDe(filas);
  if (!p || !correoOk(p.correo)) return null;
  const con = filas.filter((x) => x.licencia_avisar && Number(x.licencia_crc) > 0);
  if (!con.length) return null;
  const enlace = enlaceCorregir(token);
  const lineas = con.map((x) => codigoDe(x) + " · " + nombreDe(x) + ": licencia de un torneo, " + colon(Number(x.licencia_crc))
    + (x.fide_id ? " (según la lista de la FCA no tiene la licencia activa)" : " (sin ID FIDE no se puede comprobar la licencia)") + "; nuevo monto " + dinero(Number(x.monto_usd) || 0));
  const total = con.reduce((s, x) => s + (Number(x.licencia_crc) || 0), 0);
  const asunto = "Licencia de la FCA: falta pagar " + colon(total) + " · Metropolitano 2026";
  const intro = "Hola, " + p.nombre + ": el reglamento de licencias de la Federación Costarricense de Ajedrez pide la licencia federativa vigente para jugar el Metropolitano (artículos 3 y 4), y quien no la tiene paga la de un solo torneo, " + colon(5000) + " (artículo 8). Por eso se sumó a la inscripción:";
  const mas = "Paga " + colon(total) + " por el mismo medio con que pagaste la inscripción y responde a este correo con el comprobante. Si ya tienes la licencia al día (la lista de la FCA a veces va atrasada), responde con el comprobante de la anualidad y se quita el cobro.";
  const lista = `<ul style="margin:0 0 14px;padding-left:18px;font-size:14px;color:#243b53">` + lineas.map((t) => `<li>${esc(t)}</li>`).join("") + `</ul>`;
  const html = marco("Licencia de la FCA · Metropolitano 2026",
    `<p style="margin:0 0 12px;font-size:15px;color:#243b53">${esc(intro)}</p>` + lista
    + `<p style="margin:0 0 14px;font-size:15px;color:#243b53">${esc(mas)}</p>` + botonCorregir(enlace, "Ver mi inscripción")
    + `<p style="margin:14px 0 0;font-size:13px;color:#486581">Cualquier consulta: responde a este correo o escribe a ${CONTACTO}. Organiza la Federación Costarricense de Ajedrez.</p>`);
  const texto = [intro, "", ...lineas, "", mas, ...(enlace ? ["", "Ver mi inscripción: " + enlace] : []), "", "Consultas: " + CONTACTO].join("\n");
  return { para: String(p.correo).trim().toLowerCase(), asunto, html, texto, ids: [p.id] };
}

export function correoEncuesta(filas: Fila[], token?: string | null): Correo | null {
  const p = principalDe(filas);
  const enlace = enlaceCorregir(token);
  if (!p || !correoOk(p.correo) || !enlace) return null;
  const conEncuesta = enlace + "&encuesta";
  const juegan = filas.some((x) => x.rol === "jugador");
  const intro = "Hola, " + p.nombre + ": gracias por venir al XLVII Torneo Internacional Metropolitano 2026. ¿Cómo te fue? Cuéntanos en un minuto qué estuvo bien y qué podemos mejorar para la edición 2027.";
  const mas = juegan ? "En la misma página puedes bajar el certificado de participación de cada jugador." : "";
  const html = marco("¿Cómo te fue en el Metropolitano 2026?",
    '<p style="margin:0 0 12px;font-size:15px;color:#243b53">' + esc(intro) + "</p>" + botonCorregir(conEncuesta, "Responder la encuesta")
    + (mas ? '<p style="margin:0 0 14px;font-size:14px;color:#243b53">' + esc(mas) + "</p>" : "")
    + '<p style="margin:14px 0 0;font-size:13px;color:#486581">La encuesta se responde hasta el 15 de enero. Organiza la Federación Costarricense de Ajedrez.</p>');
  const texto = [intro, "", "Responder la encuesta: " + conEncuesta, ...(mas ? ["", mas] : []), "", "La encuesta se responde hasta el 15 de enero."].join("\n");
  return { para: String(p.correo).trim().toLowerCase(), asunto: "¿Cómo te fue en el Metropolitano 2026? Cuéntanos en un minuto", html, texto, ids: [p.id] };
}

/** El enlace para corregir la inscripción, cuando se pide otra vez con el código y el correo. */
export function correoEnlace(filas: Fila[], token: string): Correo | null {
  const p = principalDe(filas);
  const enlace = enlaceCorregir(token);
  if (!p || !correoOk(p.correo) || !enlace) return null;
  const intro = "Hola, " + p.nombre + ": este es el enlace para ver y corregir la inscripción " + (p.delegacion ? "de la delegación " + p.delegacion : codigoDe(p)) + " al Metropolitano 2026.";
  const mas = "Guárdalo: es solo tuyo, y con él cualquiera puede cambiar los datos de esta inscripción. Si no lo pediste tú, no tienes que hacer nada.";
  const html = marco("Corregir la inscripción · Metropolitano 2026",
    `<p style="margin:0 0 12px;font-size:15px;color:#243b53">${esc(intro)}</p>` + botonCorregir(enlace, "Corregir mi inscripción")
    + `<p style="margin:0 0 14px;font-size:14px;color:#486581">${esc(mas)}</p>`
    + `<p style="margin:14px 0 0;font-size:13px;color:#486581">Consultas: ${CONTACTO}. Organiza la Federación Costarricense de Ajedrez.</p>`);
  return { para: String(p.correo).trim().toLowerCase(), asunto: "Tu enlace para corregir la inscripción · Metropolitano 2026", html,
    texto: [intro, "", enlace, "", mas, "", "Consultas: " + CONTACTO].join("\n"), ids: [p.id] };
}

/** El correo «todo listo» (desde el 12/12/2026; pedido del dueño): la organización revisó la
 *  inscripción y ya no falta nada. Solo se arma si TODAS las personas del envío están aceptadas y
 *  sin pendientes (faltaDe vacío, con el pago verificado o sin costo). Lo manda quien administra
 *  con «✉️ Enviar correo», cuando decide. A quien mandó el envío, con el código y la primera
 *  ronda de cada persona, y el enlace para ver la inscripción. */
// `gafetes`: cuántos gafetes digitales van adjuntos (pedido del dueño, 16/12/2026). Los arma la
// lista de inscritos en el navegador (js/metropolitano-gafete.js) y index.ts los adjunta.
// `imagenes`: id de la persona → content_id de la imagen de su gafete (frente y dorso), que
// index.ts adjunta en línea: se ve dentro del correo sin descargar nada (pedido del dueño, 20/12/2026).
export function correoListo(filas: Fila[], token?: string | null, gafetes = 0, imagenes: Record<string, string> = {}): Correo | null {
  const p = principalDe(filas);
  if (!p || !correoOk(p.correo) || !filas.length) return null;
  if (filas.some((x) => !x.aceptada || faltaDe(x).length)) return null;
  const quien = p.delegacion ? "de la delegación " + p.delegacion : codigoDe(p);
  const bloques = filas.map((x) => {
    const torneos = (x.torneos || []).filter((t) => TORNEOS[t]).map((t) => TORNEOS[t]);
    // La que empieza antes, no la primera de la lista: los torneos vienen en orden alfabético y
    // con {BLITZ,U14} decía el blitz del 30 a quien juega el U14 desde el 27 (22/12/2026).
    const r = (x.torneos || []).map((t) => PRIMERA_RONDA[t]).filter((v) => !!v)
      .sort((p, q) => (p.fecha + p.hora.padStart(5, "0")).localeCompare(q.fecha + q.hora.padStart(5, "0")))[0];
    const ronda = enlaceRonda(x);
    // La placa con la que entra al parqueo (pedido del dueño, 18/12/2026), con sus días.
    const parqueo = x.parqueo && x.placa ? "Parqueo: entras con la placa " + x.placa + (x.placa2 ? " o la " + x.placa2 + " (un solo espacio: entra un vehículo a la vez)" : "")
      + (x.parqueo_dias && x.parqueo_dias.length ? ", " + diasParqueo(x.parqueo_dias) : "") : "";
    return { x, torneos, primera: r ? "primera ronda: " + (r.nombre === "Ronda 1" ? "ronda 1" : r.nombre.toLowerCase()) + ", el " + DIA_LARGO(r.fecha) + " a las " + r.hora : "", ronda, parqueo, albergue: albergueDe(x) };
  });
  const enlace = enlaceCorregir(token);
  const intro = "Hola, " + p.nombre + ": la organización revisó la inscripción " + quien + " y ya está completa. No falta nada: todo está listo para el torneo.";
  // Quien compra solo el parqueo no lleva gafete: entra con la placa (igual que en la confirmación).
  const mas = filas.every((x) => x.rol === "parqueo")
    ? "Guarda este correo. El espacio queda apartado esos días. En la entrada del parqueo del Estadio Nacional se busca tu placa. Llega con tiempo: la entrada de vehículos al Estadio puede atrasarse."
    : sinCredencial(filas) ? presentacion(filas, "")
    : "Guarda este correo. " + presentacion(filas, "El torneo es del 26 al 30 de diciembre en el Estadio Nacional, La Sabana. ");
  // Quien duerme en el albergue: lo que tiene que traer (pedido del dueño, 20/12/2026).
  const albergueAviso = filas.some((x) => x.hospedaje || (esTitulado(x) && x.acepta_hospedaje))
    ? "Hospedaje en el Estadio Nacional: la puerta se cierra a las 10:30 p.m. y después nadie entra ni sale. " + TRAER_ALBERGUE : "";
  const placaAviso = conPlaca(filas) ? otraPlaca(filas) : "";
  const conImagen = filas.some((x) => imagenes[x.id]);
  // El de quien solo juega el Blitz es solo digital (23/12/2026): que nadie lo pida en la acreditación.
  const conDigital = filas.filter((x) => x.rol !== "parqueo"), soloDigital = conDigital.filter((x) => !llevaCredencial(x));
  const recuerdo = !soloDigital.length || (!conImagen && gafetes <= 0) ? ""
    : soloDigital.length < conDigital.length ? " El de quien solo juega el Blitz es solo digital, de recuerdo: no se entrega impreso."
    : " Es solo digital, de recuerdo del torneo: no se entrega impreso.";
  const adjunto = (conImagen
    ? (filas.filter((x) => imagenes[x.id]).length === 1
      ? "Tu gafete digital está en tu tarjeta, aquí arriba: lo ves en el celular sin descargar nada y no hace falta imprimirlo."
      : "El gafete digital de cada persona está en su tarjeta, aquí arriba: se ve en el celular sin descargar nada y no hace falta imprimirlo.")
      + (gafetes > 0 ? " También va adjunto en PDF, por si lo quieres guardar." : "")
    : gafetes <= 0 ? ""
    : gafetes === 1 ? "Va adjunto tu gafete digital, en PDF, para que lo tengas en el celular. No hace falta imprimirlo."
    : "Van adjuntos los " + gafetes + " gafetes digitales de la inscripción, en PDF (uno por persona), para tenerlos en el celular. No hace falta imprimirlos.") + recuerdo;
  const html = marco("Todo listo · Metropolitano 2026",
    `<p style="margin:0 0 12px;font-size:15px;color:#243b53">${esc(intro)}</p>`
    + bloques.map((b) => `<div style="border:1px solid #d9e2ec;border-radius:12px;padding:12px 14px;margin:0 0 10px">`
      + `<p style="margin:0 0 4px;font-size:16px;font-weight:bold;color:#102a43">${esc(codigoDe(b.x))} · ${esc(nombreDe(b.x))}</p>`
      + (b.torneos.length ? `<p style="margin:0 0 4px;font-size:14px;color:#243b53">${esc(b.torneos.join(" · "))}</p>` : "")
      + (b.primera ? `<p style="margin:0 0 4px;font-size:14px;color:#243b53">${esc(b.primera)}</p>` : "")
      + (b.parqueo ? `<p style="margin:0 0 4px;font-size:14px;color:#243b53">${esc(b.parqueo)}</p>` : "")
      + b.albergue.map((l) => `<p style="margin:0 0 4px;font-size:14px;color:#243b53;font-weight:bold">${esc(l)}</p>`).join("")
      + (b.ronda ? `<p style="margin:6px 0 0;font-size:14px"><a href="${esc(b.ronda)}" style="color:#0b5cad;font-weight:bold">Mi ronda y mi mesa →</a></p>` : "")
      + (imagenes[b.x.id] ? `<img src="cid:${esc(imagenes[b.x.id])}" alt="${esc("Gafete digital de " + nombreDe(b.x) + ": frente y dorso")}" width="520" style="display:block;width:100%;max-width:520px;height:auto;margin:10px 0 0;border:0;border-radius:8px">` : "")
      + `</div>`).join("")
    + (mas ? `<p style="margin:12px 0 14px;font-size:15px;color:#243b53">${esc(mas)}</p>` : "")
    + (adjunto ? `<p style="margin:0 0 14px;font-size:15px;color:#243b53">${esc(adjunto)}</p>` : "")
    + (placaAviso ? `<p style="margin:0 0 14px;font-size:14px;color:#243b53">${esc(placaAviso)}</p>` : "")
    + (albergueAviso ? `<p style="margin:0 0 14px;font-size:14px;color:#243b53;border-left:4px solid #f0b429;background:#fffbea;padding:10px 12px">${esc(albergueAviso)}</p>` : "")
    + (juegaAlguien(filas) ? `<p style="margin:0 0 14px;font-size:15px;color:#243b53"><strong>Congresillo técnico:</strong> el viernes 25 de diciembre a las 19:00 (hora de Costa Rica), virtual, por Google Meet. <a href="${CONGRESILLO_MEET}" style="color:#0b5cad;font-weight:bold">Conectarme al congresillo</a> (${CONGRESILLO_MEET})</p>` : "")
    + (juegaAlguien(filas) ? `<p style="margin:0 0 14px;font-size:14px;color:#243b53;border-left:4px solid #0b5cad;padding:2px 0 2px 10px">${esc(FAIR_PLAY)}</p>` : "")
    + `<p style="margin:0 0 6px;font-size:14px"><a href="${PAGINA}" style="color:#0b5cad">Toda la información del torneo</a> · <a href="${WHATSAPP}" style="color:#0b5cad">Grupo de WhatsApp</a></p>`
    + (enlace ? botonCorregir(enlace, "Ver mi inscripción") : "")
    + `<p style="margin:14px 0 0;font-size:13px;color:#486581">Consultas: responde a este correo o escribe a ${CONTACTO}. Organiza la Federación Costarricense de Ajedrez.</p>`);
  const texto = [intro, "", ...bloques.flatMap((b) => [codigoDe(b.x) + " · " + nombreDe(b.x), ...(b.torneos.length ? ["  " + b.torneos.join(" · ")] : []), ...(b.primera ? ["  " + b.primera] : []), ...(b.parqueo ? ["  " + b.parqueo] : []), ...b.albergue.map((l) => "  " + l), ...(b.ronda ? ["  Mi ronda y mi mesa: " + b.ronda] : []), ""]),
    ...(mas ? [mas] : []), ...(adjunto ? ["", adjunto] : []), ...(placaAviso ? ["", placaAviso] : []), ...(albergueAviso ? ["", albergueAviso] : []), ...(juegaAlguien(filas) ? ["", CONGRESILLO, "", FAIR_PLAY] : []), "", "Toda la información: " + PAGINA, "Grupo de WhatsApp: " + WHATSAPP, ...(enlace ? ["Ver mi inscripción: " + enlace] : []), "", "Consultas: " + CONTACTO].join("\n").replace(/\n{3,}/g, "\n\n");
  return { para: String(p.correo).trim().toLowerCase(), asunto: "Todo listo para el Metropolitano 2026 · " + (p.delegacion ? "delegación " + p.delegacion : codigoDe(p)), html, texto, ids: filas.map((x) => x.id) };
}

/** El correo para confirmar un descanso pedido (desde el 21/12/2026; pedido del dueño). Lo pide
 *  el formulario metropolitano-descanso.html y lo arma la base (metropolitano_descansos_tomar):
 *  va al correo registrado del jugador (el suyo si es mayor de edad; si no, el de quien lo
 *  inscribió). El descanso cuenta solo si alguien lo confirma con el botón de la página: así,
 *  nadie se lo pide a otro. Ver «El descanso pedido» en docs/decisiones/cuentas-y-formularios.md. */
export type Descanso = { id: string; token: string; para: string; torneo: string; motivo?: string | null; codigo: string;
  nombre: string; apellidos: string; menor: boolean; rondas: { ronda: number; corte: string }[] };
export const enlaceDescanso = (token: string) => "https://ajedrez-integral.com/metropolitano-descanso.html#c=" + token;
const corteTexto = (iso: string) => new Date(iso).toLocaleString("es-CR", { timeZone: "America/Costa_Rica", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true });
export function correoDescanso(d: Descanso): Correo | null {
  if (!correoOk(d.para) || !/^[0-9a-f]{64}$/.test(d.token) || !d.rondas || !d.rondas.length) return null;
  const nombre = (String(d.nombre || "") + " " + String(d.apellidos || "")).trim();
  const torneo = TORNEOS[d.torneo] || d.torneo;
  const rondas = d.rondas.map((r) => r.ronda);
  const cuales = rondas.length === 1 ? "la ronda " + rondas[0] : "las rondas " + rondas.slice(0, -1).join(", ") + " y " + rondas[rondas.length - 1];
  const enlace = enlaceDescanso(d.token);
  const intro = "Alguien pidió un descanso para " + nombre + " (" + d.codigo + "): que no se le empareje en " + cuales + " del " + torneo + ". "
    + (d.menor ? "Te escribimos a ti porque eres quien hizo su inscripción." : "Te escribimos al correo que diste al inscribirte.");
  const pasos = "Si lo pediste tú" + (d.menor ? " (o quien juega, con tu permiso)" : "") + ", abre el enlace y aprieta «Confirmar el descanso». Sin esa confirmación, el descanso no cuenta y se le empareja como siempre.";
  const reglas = "El descanso suma 0 puntos: solo evita el emparejamiento. Se confirma (y con el mismo enlace se cancela) hasta 1 hora antes de la ronda. Si el emparejamiento de la ronda sale antes, ya no se puede:";
  const cortes = d.rondas.map((r) => "Ronda " + r.ronda + ": hasta el " + corteTexto(r.corte));
  const vence = "Si no lo confirmas en 24 horas, la solicitud vence.";
  const noFui = "Si no lo pediste tú, no hagas nada: sin tu confirmación no pasa nada. Si te preocupa, responde este correo.";
  const html = marco("Confirmar un descanso · Metropolitano 2026",
    `<p style="margin:0 0 12px;font-size:15px;color:#243b53">${esc(intro)}</p>`
    + (d.motivo ? `<p style="margin:0 0 12px;font-size:14px;color:#486581">Motivo que se escribió: ${esc(d.motivo)}</p>` : "")
    + `<p style="margin:0 0 12px;font-size:15px;color:#243b53">${esc(pasos)}</p>`
    + botonCorregir(enlace, "Revisar y confirmar el descanso")
    + `<p style="margin:0 0 6px;font-size:14px;color:#486581">${esc(reglas)}</p>`
    + `<ul style="margin:0 0 12px;padding-left:20px;font-size:14px;color:#486581">${cortes.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`
    + `<p style="margin:0 0 12px;font-size:14px;color:#486581">${esc(vence)}</p>`
    + `<p style="margin:0 0 14px;font-size:14px;font-weight:bold;color:#243b53">${esc(noFui)}</p>`
    + `<p style="margin:14px 0 0;font-size:13px;color:#486581">Consultas: ${CONTACTO}. Organiza la Federación Costarricense de Ajedrez.</p>`);
  const texto = [intro, ...(d.motivo ? ["", "Motivo que se escribió: " + d.motivo] : []), "", pasos, "", enlace, "", reglas, ...cortes.map((c) => "- " + c), "", vence, "", noFui, "", "Consultas: " + CONTACTO].join("\n");
  return { para: d.para.trim().toLowerCase(), asunto: "Confirma el descanso de " + nombre + " · Metropolitano 2026", html, texto, ids: [d.id] };
}
