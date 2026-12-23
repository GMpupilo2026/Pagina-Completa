// centroamericano-encargado-pareo: la herramienta del ENCARGADO DE PAREO de un evento de la Mesa del árbitro.
//
// Entra de dos maneras: SIN CUENTA, con el token de su QR (centroamericano_ep_enlaces, lo crea la organización), o quien
// organiza, con su sesión, desde la pestaña «Pareo» de centroamericano-mesas.html (la base dice sus eventos con
// centroamericano_mis_eventos, pedida con SU sesión: así también se le exige la verificación en dos pasos).
// Ver «El encargado de pareo» en docs/decisiones/juegos-y-torneos.md.
//
// verify_jwt en FALSE: con el QR no viene JWT, así que la función decide sola. El token va en el cuerpo, nunca en la
// dirección, y nunca se imprime. Todo se acota a los torneos del evento del enlace.
//
//   "torneos"   {}                                        → quién es, el evento y sus torneos
//   "leer"      {tnr}                                     → todo lo de un torneo (analisis.ts)
//   "decidir"   {tnr, ronda, jugador, decision, nota?}    → sacar | retirar | sigue | quitar, para la ronda que sigue
//   "hecho"     {tnr, ronda, jugador, hecho}              → «ya está en Swiss-Manager» de una decisión
//   "cargado"   {tnr, descanso, hecho}                    → lo mismo, de un descanso pedido
//   "salio"     {tnr, ronda, salio}                       → «la ronda ya salió»: cierra (o reabre) los descansos de esa ronda
//   "regreso"   {tnr, ronda, jugador, hecho}              → quien descansó vuelve: «ya está incluido»
//   "fija"      {tnr, jugador, mesa}                      → su mesa fija (mesa vacía: quitarla)
//   "revisar"   {tnr, texto}                              → el pareo de la ronda que sigue, antes de publicarlo (no se guarda)
//   "preguntar" {tnr, ronda, mesa}                        → la consulta a la tablet del árbitro de esa mesa
//   "anotar"    {tnr, ronda?, mesas, faltas, nota?, arbitro?, avisar?} → lo que faltó en esas mesas (sin faltas: una nota privada)
//   "entregado" {tnr, id, hecho}                          → el árbitro ya lo entregó
//   "borrar"    {tnr, id}                                 → quitar una línea de la bitácora
//   "avisar"    {tnr, arbitro?, a_mano?}                  → lo que debe un árbitro (o todos), a su tablet; a_mano: ya se le dijo
//   "resumen"   {}                                        → todos los torneos del evento, en una línea cada uno
//   "llave", "aparato" {suscripcion}, "sin-aparato" {endpoint}  → los avisos al celular (solo con el QR)
//   "vigilar"   {}                                        → sin token: la base lo manda cada minuto (ver vigilar())
//
// NO TOCA Swiss-Manager NI chess-results: solo lee sus páginas públicas de emparejamientos (art=2) de los torneos del evento.
// De un descanso no se manda el motivo (puede traer algo de salud) ni el correo.

import { createClient } from "npm:@supabase/supabase-js@2";
import { esTnrPareo, partidasDePareo } from "./fuente-pareo.ts";
import { sinRival } from "./inscritos-fed.ts";
import { mandar } from "./webpush.ts";
import { analizar, anotarTiempo, avisosDe, claveNombre, type Decision, type Descanso, type Fija, leerBorrador, leerRonda, revisarBorrador, type Ronda, type Tiempo } from "./analisis.ts";
import { arbitroDe, type Entrada, esPendiente, FALTAS, mensajes, mismo, porArbitro, type Tablet, tabletDe } from "./bitacora.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const METROPOLITANO = "Metropolitano 2026";
// La categoría de la Mesa → el torneo de los descansos (la misma cuenta de interno.metropolitano_ronda_salio).
const TORNEO_DESCANSO: Record<string, string> = { A: "A", B: "B", "Sub-14": "U14" };
const RONDAS_DESCANSO = 9;
const MAX_RONDAS = 30;
const CONTACTO = "mailto:info@ajedrezintegral.com";
// Con esto empieza la consulta a un árbitro: así se reconocen las que se mandaron desde aquí.
const PREGUNTA = "Pregunta de pareo: ";
const SUSCRIPCION = { endpoint: 1000, p256dh: 200, auth: 100 };

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
class Fallo extends Error { constructor(public estado: number, mensaje: string) { super(mensaje); } }

// La dirección del aparato la manda el navegador, y la función le escribe a esa dirección: solo a los servicios de avisos de
// los navegadores, nunca a cualquier parte.
const servicioDePush = (u: string) => {
  try { const x = new URL(u); return x.protocol === "https:" && !x.port && /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/.test(x.hostname); }
  catch { return false; }
};

// deno-lint-ignore no-explicit-any
type Servicio = any;
type Torneo = { tnr: string; nombre: string; categoria: string; rama: string; fuente: string; pareo_id: string | null; evento: string };

// Una consulta que falla no se toma por «no hay»: con datos a medias la página diría que todo está listo.
// deno-lint-ignore no-explicit-any
const bien = (r: { data: any; error: { code?: string } | null }) => {
  if (r.error) { console.error("encargado-pareo: base", r.error.code); throw new Fallo(502, "No se pudo leer la base. Intenta de nuevo."); }
  return r.data;
};
// PostgREST corta a 1000 filas sin avisar.
// deno-lint-ignore no-explicit-any
async function todas(pedir: (desde: number, hasta: number) => any): Promise<any[]> {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const filas = bien(await pedir(i, i + 999)) ?? [];
    out.push(...filas);
    if (filas.length < 1000) return out;
  }
}

// ---------------------------------------------------------------- las rondas de chess-results
// Una ronda anterior cambia poco: ya completa se guarda 10 minutos en la memoria de la función; la última, 20 segundos.
const memoria = new Map<string, { al: number; r: Ronda | null }>();
async function rondaPublica(tnr: string, ronda: number, fresca: boolean): Promise<Ronda | null> {
  const k = tnr + "|" + ronda, m = memoria.get(k);
  const completa = !!m?.r && m.r.partidas.every((p) => p.resultado);
  if (m && !fresca && Date.now() - m.al < (completa ? 600_000 : 20_000)) return m.r;
  let out: Ronda | null;
  try {
    const r = await fetch("https://s3.chess-results.com/tnr" + tnr + ".aspx?lan=2&art=2&rd=" + ronda + "&SNode=S0&zeilen=99999", {
      headers: { "User-Agent": "AjedrezIntegral-MisPareos/1.0" }, signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const html = await r.text();
    // Una página que no es la de los emparejamientos (un aviso, un corte) no es «no hay ronda».
    if (!/Emparejamientos\/Resultados/.test(html)) throw new Error("otra página");
    out = leerRonda(html, ronda, sinRival);
    if (out && !out.partidas.length) out = null;
  } catch (e) {
    console.error("encargado-pareo: chess-results", tnr, ronda, e instanceof Error ? e.message : String(e));
    throw new Fallo(502, "No se pudo leer la ronda " + ronda + " en chess-results. Intenta de nuevo en un momento. (Los torneos por equipos todavía no se leen aquí.)");
  }
  memoria.set(k, { al: Date.now(), r: out });
  return out;
}
// Cuántas rondas tiene el torneo. Un torneo viejo no lo muestra: null, y entonces no se sabe cuál es la última.
const totales = new Map<string, { al: number; n: number | null }>();
async function totalDe(tnr: string): Promise<number | null> {
  if (!/^\d{1,8}$/.test(tnr)) return null;
  const m = totales.get(tnr);
  if (m && Date.now() - m.al < (m.n ? 3_600_000 : 300_000)) return m.n;
  let n: number | null = null;
  try {
    const r = await fetch("https://s3.chess-results.com/tnr" + tnr + ".aspx?lan=2&turdet=YES", { headers: { "User-Agent": "AjedrezIntegral-MisPareos/1.0" }, signal: AbortSignal.timeout(12_000) });
    const x = r.ok && /de rondas\s*(\d{1,2})\b/.exec((await r.text()).replace(/<[^>]*>/g, " "));
    if (x) n = Number(x[1]) || null;
  } catch { /* sin el total se sigue: solo no se sabe cuál es la última */ }
  totales.set(tnr, { al: Date.now(), n });
  return n;
}
async function rondasDe(servicio: Servicio, t: Torneo, fresca: boolean): Promise<Ronda[]> {
  if (esTnrPareo(t.tnr)) {
    if (!t.pareo_id) throw new Fallo(409, "El torneo de Pareo Integral ya no está publicado.");
    const pub = bien(await servicio.from("pareo_publicados").select("datos").eq("id", t.pareo_id).maybeSingle());
    if (!pub) throw new Fallo(409, "El torneo de Pareo Integral ya no está publicado.");
    const porRonda = new Map<number, Ronda>();
    for (const p of partidasDePareo(pub.datos)) {
      if (!porRonda.has(p.ronda)) porRonda.set(p.ronda, { ronda: p.ronda, partidas: [], libres: [] });
      porRonda.get(p.ronda)!.partidas.push(p);
    }
    return [...porRonda.values()];
  }
  if (!/^\d{1,8}$/.test(t.tnr)) throw new Fallo(409, "Ese torneo no es de chess-results.");
  // De a dos a la vez, hasta la primera que todavía no tiene emparejamiento.
  const out: Ronda[] = [];
  for (let i = 1; i <= MAX_RONDAS; i += 2) {
    const tanda = await Promise.all([0, 1].map((x) => rondaPublica(t.tnr, i + x, fresca)));
    for (const r of tanda) { if (!r) return out; out.push(r); }
  }
  return out;
}

// ---------------------------------------------------------------- los descansos del Metropolitano
async function descansosDe(servicio: Servicio, t: Torneo): Promise<Descanso[]> {
  const torneo = t.evento === METROPOLITANO ? TORNEO_DESCANSO[t.categoria] : undefined;
  if (!torneo) return [];
  const filas = await todas((a, b) => servicio.from("metropolitano_descansos")
    .select("id, ronda, cargado_en, confirmado_en, metropolitano_inscripciones(numero, nombre, apellidos, nombre_fide)")
    .eq("torneo", torneo).not("confirmado_en", "is", null).is("cancelado_en", null).order("id").range(a, b));
  return filas.map((d) => {
    const p = Array.isArray(d.metropolitano_inscripciones) ? d.metropolitano_inscripciones[0] : d.metropolitano_inscripciones;
    const nombre = ((p?.nombre ?? "") + " " + (p?.apellidos ?? "")).trim();
    return { id: d.id, ronda: d.ronda, codigo: "MET-" + String(p?.numero ?? "").padStart(4, "0"), nombre, nombres: [p?.nombre_fide, nombre].filter(Boolean), cargado_en: d.cargado_en, confirmado_en: d.confirmado_en };
  });
}
// «Cambios para el pareo»: las notas que la organización escribe en la lista de inscritos (nunca de pagos ni de salud).
async function notasDe(servicio: Servicio, evento: string) {
  if (evento !== METROPOLITANO) return [];
  const filas = bien(await servicio.from("metropolitano_inscripciones").select("numero, nombre, apellidos, nota_pareo, nota_pareo_en")
    .not("nota_pareo", "is", null).order("nota_pareo_en", { ascending: false }).range(0, 499)) ?? [];
  return filas.map((p: Record<string, unknown>) => ({ codigo: "MET-" + String(p.numero).padStart(4, "0"), nombre: (p.nombre + " " + (p.apellidos ?? "")).trim(), nota: p.nota_pareo, en: p.nota_pareo_en }));
}

// Todo lo que hace falta para las cuentas de un torneo.
async function datosDe(servicio: Servicio, t: Torneo, fresca: boolean) {
  const conDescansos = t.evento === METROPOLITANO && !!TORNEO_DESCANSO[t.categoria];
  const [rondas, total, registro, ausentes, descansos, decisiones, fijas] = await Promise.all([
    rondasDe(servicio, t, fresca),
    conDescansos ? Promise.resolve(RONDAS_DESCANSO) : totalDe(t.tnr),
    todas((a, b) => servicio.from("centroamericano_registro").select("ronda, mesa, resultado, arbitro, ocurrio").eq("tnr", t.tnr).in("tipo", ["resultado", "correccion"]).order("id").range(a, b)),
    todas((a, b) => servicio.from("centroamericano_presencia").select("ronda, jugador").eq("tnr", t.tnr).eq("presente", false).order("id").range(a, b)),
    descansosDe(servicio, t),
    todas((a, b) => servicio.from("centroamericano_ep_decisiones").select("ronda, clave, jugador, decision, nota, por, decidido_en, hecho_en, hecho_por").eq("tnr", t.tnr).order("id").range(a, b)),
    todas((a, b) => servicio.from("centroamericano_ep_mesas_fijas").select("clave, jugador, mesa").eq("tnr", t.tnr).order("mesa").order("clave").range(a, b)),
  ]);
  return { rondas, total, registro, ausentes, descansos, decisiones: decisiones as Decision[], fijas: fijas as Fija[] };
}

// Anota cuándo salió la última ronda y cuándo quedó completa. Devuelve lo que ya hay. Un fallo aquí no tumba la página.
async function tiemposDe(servicio: Servicio, t: Torneo, rondas: Ronda[]): Promise<Tiempo[]> {
  const { data, error } = await servicio.from("centroamericano_ep_rondas").select("ronda, publicada_en, publicada_exacta, completa_en, completa_exacta, vista").eq("tnr", t.tnr).order("ronda").range(0, 99);
  if (error) { console.error("encargado-pareo: tiempos", error.code); return []; }
  const filas = (data ?? []) as Tiempo[], ultima = rondas.reduce((m, r) => (r.ronda > (m?.ronda ?? 0) ? r : m), null as Ronda | null);
  if (!ultima) return filas;
  const nueva = anotarTiempo(filas, ultima.ronda, ultima.partidas.every((p) => p.resultado), new Date().toISOString());
  if (!nueva) return filas;
  const g = await servicio.from("centroamericano_ep_rondas").upsert({ tnr: t.tnr, ...nueva }, { onConflict: "tnr,ronda" });
  if (g.error) console.error("encargado-pareo: tiempos", g.error.code);
  return [...filas.filter((x) => x.ronda !== nueva.ronda), nueva].sort((a, b) => a.ronda - b.ronda);
}

// Las tablets de un torneo y lo que se les preguntó desde aquí.
const tabletsDe = (servicio: Servicio, t: Torneo): Promise<Tablet[]> =>
  todas((a, b) => servicio.from("centroamericano_asignaciones").select("id, arbitro, mesa_desde, mesa_hasta, vence, revocada").eq("tnr", t.tnr).order("creada", { ascending: false }).order("id").range(a, b));
async function consultasDe(servicio: Servicio, tablets: Tablet[]) {
  if (!tablets.length) return [];
  const filas = bien(await servicio.from("centroamericano_avisos").select("ronda, mesa, creado, leido_en, asignacion_id").in("asignacion_id", tablets.slice(0, 300).map((x) => x.id))
    .eq("de", "organizacion").like("texto", PREGUNTA + "%").order("creado", { ascending: false }).range(0, 199)) ?? [];
  return filas.map((f: Record<string, unknown>) => ({ ronda: f.ronda, mesa: f.mesa, creado: f.creado, leido_en: f.leido_en, arbitro: tablets.find((x) => x.id === f.asignacion_id)?.arbitro ?? "" }));
}

// ---------------------------------------------------------------- la bitácora de los árbitros
async function entradasDe(servicio: Servicio, tnr: string): Promise<Entrada[]> {
  const filas = await todas((a, b) => servicio.from("centroamericano_ep_bitacora")
    .select("id, ronda, mesa, arbitro, asignacion_id, faltas, nota, por, creada, avisada_en, aviso_id, resuelta_en, resuelta_por, centroamericano_avisos(leido_en)").eq("tnr", tnr).order("creada").order("id").range(a, b));
  return filas.map(({ centroamericano_avisos: av, ...e }) => ({ ...e, leido_en: (Array.isArray(av) ? av[0] : av)?.leido_en ?? null }));
}
// De qué mesas hay foto de las planillas, para decir cuáles faltan.
const fotosDe = (servicio: Servicio, tnr: string) => todas((a, b) => servicio.from("centroamericano_planillas").select("ronda, mesa").eq("tnr", tnr).order("id").range(a, b));

// Le manda a cada árbitro lo que debe, a su tablet. A quien no tiene tablet no se le puede escribir: se devuelve su nombre.
async function avisarPendientes(servicio: Servicio, tnr: string, tablets: Tablet[], entradas: Entrada[], obligado: boolean) {
  const ahora = Date.now(), porQuien = new Map<string, { arbitro: string; tablet: Tablet | null; suyas: Entrada[] }>();
  for (const e of entradas.filter(esPendiente)) {
    // Un doble toque no le manda dos veces lo mismo.
    if (e.avisada_en && ahora - Date.parse(e.avisada_en) < 2 * 60_000) continue;
    const tablet = tabletDe(tablets, e.arbitro, e.asignacion_id, ahora), k = tablet?.id ?? "sin:" + e.arbitro.toLowerCase();
    if (!porQuien.has(k)) porQuien.set(k, { arbitro: e.arbitro, tablet, suyas: [] });
    porQuien.get(k)!.suyas.push(e);
  }
  const avisados: string[] = [], sinTablet: string[] = [];
  for (const x of porQuien.values()) {
    if (!x.tablet) { sinTablet.push(x.arbitro); continue; }
    for (const m of mensajes(x.suyas)) {
      const aviso = bien(await servicio.from("centroamericano_avisos").insert({ de: "organizacion", asignacion_id: x.tablet.id, texto: m.texto }).select("id").single());
      bien(await servicio.from("centroamericano_ep_bitacora").update({ avisada_en: new Date().toISOString(), aviso_id: aviso.id }).eq("tnr", tnr).in("id", m.ids));
    }
    avisados.push(x.arbitro);
  }
  if (obligado && !avisados.length) {
    throw new Fallo(409, sinTablet.length ? "No tiene una tablet con mesas asignadas (" + sinTablet.join(", ") + "). Copia el mensaje o mándalo por WhatsApp." : entradas.some(esPendiente) ? "Ya se le avisó hace menos de dos minutos." : "No tiene nada pendiente.");
  }
  return { avisados, sinTablet };
}

async function leer(servicio: Servicio, t: Torneo, fresca: boolean) {
  const torneoDescanso = t.evento === METROPOLITANO ? TORNEO_DESCANSO[t.categoria] : undefined;
  const [datos, notas, cierres, [tablets, consultas], entradas, fotos] = await Promise.all([
    datosDe(servicio, t, fresca),
    notasDe(servicio, t.evento),
    torneoDescanso ? servicio.from("metropolitano_descanso_cierres").select("ronda").eq("torneo", torneoDescanso).then(bien) : Promise.resolve([]),
    tabletsDe(servicio, t).then(async (x) => [x, await consultasDe(servicio, x)] as const),
    entradasDe(servicio, t.tnr),
    fotosDe(servicio, t.tnr),
  ]);
  const tiempos = await tiemposDe(servicio, t, datos.rondas);
  return { ...analizar(datos), decisiones: datos.decisiones, fijas: datos.fijas, tiempos, consultas, notas, arbitros: porArbitro(entradas, tablets, datos.registro, Date.now()), fotos: fotos.map((f) => [f.ronda, f.mesa]), conDescansos: !!torneoDescanso,
    cerradas: (cierres as { ronda: number }[]).map((c) => c.ronda), leido: new Date().toISOString() };
}

// Todos los torneos en una línea cada uno. Si uno no se puede leer, lo dice en su línea: no tapa a los demás.
async function resumen(servicio: Servicio, torneos: Torneo[]) {
  const filas = [];
  const deben = torneos.length ? await todas((a, b) => servicio.from("centroamericano_ep_bitacora").select("tnr").in("tnr", torneos.map((t) => t.tnr)).is("resuelta_en", null).neq("faltas", "{}").order("id").range(a, b)) : [];
  for (let i = 0; i < torneos.length; i += 3) {
    filas.push(...await Promise.all(torneos.slice(i, i + 3).map(async (t) => {
      const yo = { tnr: t.tnr, nombre: t.nombre, deArbitros: deben.filter((x) => x.tnr === t.tnr).length };
      try {
        const a = analizar(await datosDe(servicio, t, false));
        return { ...yo, actual: a.actual, siguiente: a.siguiente, listo: a.listo, faltan: a.faltan.length, mesas: a.faltan.slice(0, 5).map((m) => m.mesa), noCoinciden: a.noCoinciden.length,
          porDecidir: a.porDecidir.filter((x) => !x.decision && !x.descansa).length, porSacar: a.noEmparejar.filter((x) => !x.hecho).length, porVolver: a.regresos.filter((x) => !x.hecho).length,
          corregir: a.revision.filter((x) => x.nivel === "mal").length };
      } catch (e) { return { ...yo, error: e instanceof Fallo ? e.message : "No se pudo leer este torneo." }; }
    })));
  }
  return { torneos: filas, leido: new Date().toISOString() };
}

// ---------------------------------------------------------------- los avisos al celular
type Aparato = { id: string; endpoint: string; p256dh: string; auth: string; token: string };
// Los celulares de un evento, solo de los QR que siguen sirviendo.
async function aparatosDe(servicio: Servicio, evento: string): Promise<Aparato[]> {
  const filas = bien(await servicio.from("centroamericano_ep_aparatos").select("id, endpoint, p256dh, auth, centroamericano_ep_enlaces!inner(token, evento, revocada, vence)")
    .eq("centroamericano_ep_enlaces.evento", evento).eq("centroamericano_ep_enlaces.revocada", false).gt("centroamericano_ep_enlaces.vence", new Date().toISOString()).range(0, 49)) ?? [];
  // deno-lint-ignore no-explicit-any
  return filas.map((x: any) => ({ id: x.id, endpoint: x.endpoint, p256dh: x.p256dh, auth: x.auth, token: (Array.isArray(x.centroamericano_ep_enlaces) ? x.centroamericano_ep_enlaces[0] : x.centroamericano_ep_enlaces).token }));
}
async function llaves(servicio: Servicio) {
  const d = bien(await servicio.rpc("push_llaves_leer")), fila = Array.isArray(d) ? d[0] : d;
  return fila?.publica && fila?.privada ? { publica: fila.publica as string, privada: fila.privada as string } : null;
}
async function empujar(servicio: Servicio, aparatos: Aparato[], aviso: { clave: string; titulo: string; cuerpo: string }) {
  const k = await llaves(servicio);
  if (!k) return 0;
  const r = await Promise.all(aparatos.map(async (a) => {
    // La dirección lleva el QR de ESA persona; el mensaje va cifrado para su aparato.
    const x = await mandar(a, { titulo: aviso.titulo, cuerpo: aviso.cuerpo.slice(0, 220), etiqueta: ("ep-" + aviso.clave).slice(0, 60), url: "/centroamericano-encargado-pareo.html#" + a.token, vibrar: [300, 120, 300] }, k, CONTACTO, { urgencia: "high", ttl: 900 });
    if (x.caduca) await servicio.from("centroamericano_ep_aparatos").delete().eq("id", a.id);
    return x.ok;
  }));
  return r.filter(Boolean).length;
}

// La llama la base cada minuto, sin token: no contesta nada de los torneos, y una fila de la base impide que trabaje más de
// una vez por minuto aunque la llame cualquiera. Anota los tiempos y manda lo que haya que avisar.
async function vigilar(servicio: Servicio) {
  const ahora = Date.now();
  const toca = bien(await servicio.from("centroamericano_ep_vigilancia").update({ ultima: new Date(ahora).toISOString() }).eq("unica", true).lt("ultima", new Date(ahora - 50_000).toISOString()).select("unica"));
  if (!toca.length) return;
  const enlaces = bien(await servicio.from("centroamericano_ep_enlaces").select("evento").eq("revocada", false).gt("vence", new Date(ahora).toISOString()).gt("ultimo_uso", new Date(ahora - 24 * 3_600_000).toISOString()).range(0, 199)) ?? [];
  for (const evento of new Set<string>(enlaces.map((x: { evento: string }) => x.evento))) {
    const [torneos, aparatos] = await Promise.all([torneosDe(servicio, evento), aparatosDe(servicio, evento)]);
    for (const t of torneos) {
      try {
        const datos = await datosDe(servicio, t, false);
        const tiempos = await tiemposDe(servicio, t, datos.rondas);
        if (!aparatos.length) continue;
        const a = analizar(datos);
        for (const aviso of avisosDe(a, t.nombre, tiempos.find((x) => x.ronda === a.actual)?.completa_en ?? null)) {
          // La llave primaria es la que impide mandarlo dos veces.
          const nuevo = bien(await servicio.from("centroamericano_ep_avisos").upsert({ tnr: t.tnr, clave: aviso.clave }, { onConflict: "tnr,clave", ignoreDuplicates: true }).select("clave"));
          if (nuevo.length) await empujar(servicio, aparatos, aviso);
        }
      } catch (e) { console.error("encargado-pareo: vigilar", t.tnr, e instanceof Error ? e.message : String(e)); }
    }
  }
}

const torneosDe = async (servicio: Servicio, evento: string) => bien(await servicio.from("centroamericano_torneos").select("tnr, nombre, categoria, rama, fuente, pareo_id, evento")
  .eq("evento", evento).eq("prueba", false).eq("archivado", false).order("orden").range(0, 199)) as Torneo[];

// ---------------------------------------------------------------- quién es
async function quien(servicio: Servicio, req: Request, cuerpo: Record<string, unknown>): Promise<{ nombre: string; evento: string; enlace?: string }> {
  const token = String(cuerpo.token ?? "");
  if (token) {
    if (!/^[0-9a-f]{64}$/.test(token)) throw new Fallo(401, "Este enlace no es válido. Pídele a la organización tu QR.");
    const e = bien(await servicio.from("centroamericano_ep_enlaces").select("id, evento, nombre, vence, revocada, ultimo_uso").eq("token", token).maybeSingle());
    if (!e) throw new Fallo(404, "Este enlace no existe. Pídele a la organización tu QR.");
    if (e.revocada) throw new Fallo(403, "La organización apagó este enlace. Si todavía te toca, pídele uno nuevo.");
    if (new Date(e.vence).getTime() < Date.now()) throw new Fallo(403, "Este enlace ya venció. Pídele uno nuevo a la organización.");
    if (!e.ultimo_uso || Date.now() - new Date(e.ultimo_uso).getTime() > 20_000) {
      await servicio.from("centroamericano_ep_enlaces").update({ ultimo_uso: new Date().toISOString() }).eq("id", e.id);
    }
    return { nombre: e.nombre, evento: e.evento, enlace: e.id };
  }
  const autorizacion = req.headers.get("Authorization") ?? "";
  const persona = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: autorizacion } }, auth: { persistSession: false } });
  const { data, error } = await persona.rpc("centroamericano_mis_eventos");
  const evento = String(cuerpo.evento ?? "");
  if (error || !((data ?? []) as { evento: string }[]).some((x) => x.evento === evento)) throw new Fallo(403, "Esta herramienta es de quien organiza el evento o de quien tiene su QR.");
  return { nombre: "Organización", evento };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  let cuerpo: Record<string, unknown>;
  try { cuerpo = await req.json(); } catch { return json({ error: "Pedido no válido." }, 400); }
  const servicio = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

  try {
    if (cuerpo.action === "vigilar") { await vigilar(servicio); return json({ ok: true }); }
    const yo = await quien(servicio, req, cuerpo);
    const torneos = await torneosDe(servicio, yo.evento);
    if (cuerpo.action === "torneos") {
      return json({ nombre: yo.nombre, evento: yo.evento, torneos: torneos.map(({ tnr, nombre, categoria, rama, fuente }) => ({ tnr, nombre, categoria, rama, fuente })) });
    }

    if (cuerpo.action === "resumen") return json(await resumen(servicio, torneos));

    if (["llave", "aparato", "sin-aparato"].includes(String(cuerpo.action))) {
      if (!yo.enlace) throw new Fallo(400, "Los avisos se encienden entrando con el QR, en el celular que los va a recibir.");
      if (cuerpo.action === "llave") {
        const k = await llaves(servicio);
        if (!k) throw new Fallo(503, "Los avisos todavía no están listos en el sitio.");
        return json({ llave: k.publica });
      }
      if (cuerpo.action === "sin-aparato") {
        bien(await servicio.from("centroamericano_ep_aparatos").delete().eq("enlace_id", yo.enlace).eq("endpoint", String(cuerpo.endpoint ?? "")));
        return json({ ok: true });
      }
      const x = (cuerpo.suscripcion ?? {}) as Record<string, unknown>;
      const dato = (k: keyof typeof SUSCRIPCION) => { const v = String(x[k] ?? ""); if (!v || v.length > SUSCRIPCION[k]) throw new Fallo(400, "El celular no dio sus datos para los avisos."); return v; };
      const fila = { enlace_id: yo.enlace, endpoint: dato("endpoint"), p256dh: dato("p256dh"), auth: dato("auth") };
      if (!servicioDePush(fila.endpoint)) throw new Fallo(400, "Ese navegador no se puede usar para los avisos.");
      const { count } = await servicio.from("centroamericano_ep_aparatos").select("id", { count: "exact", head: true }).eq("enlace_id", yo.enlace).neq("endpoint", fila.endpoint);
      if ((count ?? 0) >= 5) throw new Fallo(409, "Este QR ya tiene cinco aparatos con avisos. Apágalos en alguno.");
      const g = bien(await servicio.from("centroamericano_ep_aparatos").upsert(fila, { onConflict: "endpoint" }).select("id").single());
      // Uno de prueba, para que la persona vea que sí llega.
      const llego = await empujar(servicio, [{ id: g.id, token: String(cuerpo.token), ...fila }], { clave: "prueba", titulo: "Avisos encendidos", cuerpo: "Aquí te avisamos cuando ya puedas emparejar." });
      return json({ ok: true, llego: llego > 0 });
    }

    // De aquí en adelante, siempre sobre un torneo de SU evento.
    const t = torneos.find((x) => x.tnr === String(cuerpo.tnr ?? ""));
    if (!t) throw new Fallo(403, "Ese torneo no es de este evento.");
    const ahora = new Date().toISOString();
    const ronda = Number(cuerpo.ronda);

    if (cuerpo.action === "leer") return json(await leer(servicio, t, cuerpo.fresca === true));

    if (cuerpo.action === "revisar") {
      const texto = String(cuerpo.texto ?? "");
      if (texto.length > 600_000) throw new Fallo(413, "Ese archivo es demasiado grande para ser un emparejamiento.");
      const datos = await datosDe(servicio, t, false), a = analizar(datos);
      if (a.siguiente == null) throw new Fallo(409, "El torneo ya va por su última ronda.");
      try { return json(revisarBorrador(datos, leerBorrador(texto, a.siguiente, sinRival))); }
      catch (e) { throw new Fallo(400, e instanceof Error ? e.message : "No se entendió el emparejamiento."); }
    }

    if (cuerpo.action === "preguntar") {
      const mesa = Number(cuerpo.mesa);
      const a = analizar(await datosDe(servicio, t, false)), m = a.resultados.find((x) => x.ronda === ronda)?.mesas.find((x) => x.mesa === mesa);
      if (!m) throw new Fallo(400, "Esa mesa no está en la ronda.");
      const tablets = await tabletsDe(servicio, t);
      const suya = tablets.find((x) => !x.revocada && Date.parse(x.vence) > Date.now() && x.mesa_desde <= mesa && x.mesa_hasta >= mesa);
      if (!suya) throw new Fallo(409, "Ninguna tablet tiene asignada la mesa " + mesa + ". Pregúntale al árbitro en persona.");
      const ya = (await consultasDe(servicio, tablets)).some((c: { ronda: number; mesa: number; creado: string }) => c.ronda === ronda && c.mesa === mesa && Date.now() - Date.parse(c.creado) < 5 * 60_000);
      if (ya) throw new Fallo(409, "Ya se le preguntó hace menos de cinco minutos.");
      const quienes = "ronda " + ronda + ", mesa " + mesa + " (" + m.blancas + " y " + m.negras + ")";
      const texto = PREGUNTA + (m.estado === "no-coincide" ? quienes + ": anotaste " + m.anotado + " y está publicado " + m.resultado + ". ¿Cuál es el correcto?"
        : quienes + ": ¿cómo terminó? El resultado todavía no está publicado.") + " Corrígelo en tu tablet o dile a quien hace el pareo.";
      bien(await servicio.from("centroamericano_avisos").insert({ de: "organizacion", asignacion_id: suya.id, mesa, ronda, texto: texto.slice(0, 500) }));
      return json({ ok: true, arbitro: suya.arbitro });
    }

    if (cuerpo.action === "anotar") {
      const faltas = [...new Set((Array.isArray(cuerpo.faltas) ? cuerpo.faltas : []).map(String))], nota = String(cuerpo.nota ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
      const mesas = [...new Set((Array.isArray(cuerpo.mesas) ? cuerpo.mesas : []).map(Number))], elegido = String(cuerpo.arbitro ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
      if (faltas.some((f) => !Object.hasOwn(FALTAS, f))) throw new Fallo(400, "Eso no está en la lista de lo que puede faltar.");
      if (!faltas.length && !nota) throw new Fallo(400, "Marca qué faltó o escribe una nota.");
      if (faltas.includes("otro") && !nota) throw new Fallo(400, "Escribe en la nota qué es lo otro que falta.");
      if (mesas.length > 100 || mesas.some((m) => !Number.isInteger(m) || m < 1 || m > 9999)) throw new Fallo(400, "Revisa los números de las mesas.");
      const conRonda = Number.isInteger(ronda) && ronda >= 1 && ronda <= 99;
      if (mesas.length && !conRonda) throw new Fallo(400, "Falta la ronda.");
      if (!mesas.length && !elegido) throw new Fallo(400, "Escribe las mesas o elige al árbitro.");
      const [tablets, registro] = await Promise.all([tabletsDe(servicio, t),
        mesas.length ? todas((a, b) => servicio.from("centroamericano_registro").select("ronda, mesa, arbitro, ocurrio").eq("tnr", t.tnr).eq("ronda", ronda).in("tipo", ["resultado", "correccion"]).order("id").range(a, b)) : Promise.resolve([])]);
      const nuevas = (mesas.length ? mesas : [null]).map((mesa) => ({ mesa, arbitro: elegido || arbitroDe(registro, tablets, ronda, mesa!, Date.now()) }));
      const sin = nuevas.filter((x) => !x.arbitro).map((x) => x.mesa);
      if (sin.length) throw new Fallo(409, "No se sabe de qué árbitro es la mesa " + sin.join(", ") + ". Elige al árbitro en el formulario.");
      const abiertas = (await entradasDe(servicio, t.tnr)).filter(esPendiente), ids: string[] = [];
      for (const x of nuevas) {
        // Si esa mesa ya tenía algo pendiente con ese árbitro, se SUMA; y como cambió, hay que avisarle otra vez.
        const ya = faltas.length && x.mesa ? abiertas.find((e) => e.ronda === ronda && e.mesa === x.mesa && mismo(e.arbitro, x.arbitro!)) : undefined;
        const g = ya
          ? await servicio.from("centroamericano_ep_bitacora").update({ faltas: [...new Set([...ya.faltas, ...faltas])], nota: [ya.nota, nota].filter((n, i, xs) => n && xs.indexOf(n) === i).join(". ").slice(0, 300), avisada_en: null, aviso_id: null }).eq("id", ya.id).is("resuelta_en", null).select("id")
          : await servicio.from("centroamericano_ep_bitacora").insert({ tnr: t.tnr, ronda: conRonda ? ronda : null, mesa: x.mesa, arbitro: x.arbitro, asignacion_id: tabletDe(tablets, x.arbitro!, null, Date.now())?.id ?? null, faltas, nota, por: yo.nombre }).select("id");
        if (g.error?.code === "23505" || (!g.error && !g.data?.length)) throw new Fallo(409, "La mesa " + x.mesa + " acaba de cambiar en otra pantalla. Actualiza y revísala.");
        ids.push(...(bien(g) as { id: string }[]).map((f) => f.id));
      }
      const r = cuerpo.avisar === true && faltas.length ? await avisarPendientes(servicio, t.tnr, tablets, (await entradasDe(servicio, t.tnr)).filter((e) => ids.includes(e.id)), false) : { avisados: [], sinTablet: [] };
      return json({ ok: true, anotadas: ids.length, arbitros: [...new Set(nuevas.map((x) => x.arbitro))], ...r });
    }

    if (cuerpo.action === "entregado" || cuerpo.action === "borrar") {
      const id = String(cuerpo.id ?? "");
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new Fallo(400, "Esa línea no es válida.");
      const tabla = servicio.from("centroamericano_ep_bitacora"), hecho = cuerpo.hecho === true;
      const g = await (cuerpo.action === "borrar" ? tabla.delete() : tabla.update({ resuelta_en: hecho ? ahora : null, resuelta_por: hecho ? yo.nombre : null })).eq("tnr", t.tnr).eq("id", id).select("id");
      if (g.error?.code === "23505") throw new Fallo(409, "Esa mesa ya tiene otra línea pendiente del mismo árbitro.");
      if (!bien(g).length) throw new Fallo(409, "Esa línea ya no está: actualiza la página.");
      return json({ ok: true });
    }

    if (cuerpo.action === "avisar") {
      const quienEs = String(cuerpo.arbitro ?? "").trim();
      const suyas = (await entradasDe(servicio, t.tnr)).filter((e) => esPendiente(e) && (!quienEs || mismo(e.arbitro, quienEs)));
      if (cuerpo.a_mano === true) {
        if (!quienEs || !suyas.length) throw new Fallo(409, "No tiene nada pendiente.");
        bien(await servicio.from("centroamericano_ep_bitacora").update({ avisada_en: ahora, aviso_id: null }).eq("tnr", t.tnr).in("id", suyas.map((e) => e.id)));
        return json({ ok: true });
      }
      return json({ ok: true, ...await avisarPendientes(servicio, t.tnr, await tabletsDe(servicio, t), suyas, true) });
    }

    if (cuerpo.action === "regreso" || cuerpo.action === "fija") {
      const jugador = String(cuerpo.jugador ?? "").replace(/\s+/g, " ").trim().slice(0, 120), clave = claveNombre(jugador);
      if (!clave) throw new Fallo(400, "Falta el jugador.");
      if (cuerpo.action === "fija") {
        const mesa = Number(cuerpo.mesa), tabla = servicio.from("centroamericano_ep_mesas_fijas");
        if (!cuerpo.mesa) { bien(await tabla.delete().eq("tnr", t.tnr).eq("clave", clave)); return json({ ok: true }); }
        if (!Number.isInteger(mesa) || mesa < 1 || mesa > 9999) throw new Fallo(400, "Escribe el número de la mesa.");
        bien(await tabla.upsert({ tnr: t.tnr, clave, jugador, mesa, por: yo.nombre }, { onConflict: "tnr,clave" }));
        return json({ ok: true });
      }
      if (!Number.isInteger(ronda) || ronda < 1 || ronda > 99) throw new Fallo(400, "Falta la ronda.");
      const tabla = servicio.from("centroamericano_ep_decisiones");
      if (cuerpo.hecho === true) bien(await tabla.upsert({ tnr: t.tnr, ronda, clave, jugador, decision: "sigue", nota: "", por: yo.nombre, decidido_en: ahora, hecho_en: ahora, hecho_por: yo.nombre }, { onConflict: "tnr,ronda,clave" }));
      else bien(await tabla.update({ hecho_en: null, hecho_por: null }).eq("tnr", t.tnr).eq("ronda", ronda).eq("clave", clave).eq("decision", "sigue"));
      return json({ ok: true });
    }

    if (cuerpo.action === "decidir" || cuerpo.action === "hecho") {
      const jugador = String(cuerpo.jugador ?? "").replace(/\s+/g, " ").trim().slice(0, 120), clave = claveNombre(jugador);
      if (!clave || !Number.isInteger(ronda) || ronda < 1 || ronda > 99) throw new Fallo(400, "Falta el jugador o la ronda.");
      const suya = (q: Servicio) => q.eq("tnr", t.tnr).eq("ronda", ronda).eq("clave", clave);
      if (cuerpo.action === "hecho") {
        const hecho = cuerpo.hecho === true;
        const filas = bien(await suya(servicio.from("centroamericano_ep_decisiones").update({ hecho_en: hecho ? ahora : null, hecho_por: hecho ? yo.nombre : null })).select("id"));
        if (!filas.length) throw new Fallo(409, "Esa decisión ya no está: actualiza la página.");
        return json({ ok: true });
      }
      const decision = String(cuerpo.decision ?? "");
      if (decision === "quitar") { bien(await suya(servicio.from("centroamericano_ep_decisiones").delete())); return json({ ok: true }); }
      if (!["sacar", "retirar", "sigue"].includes(decision)) throw new Fallo(400, "Decisión no válida.");
      // Una decisión nueva vuelve a quedar por hacer en Swiss-Manager.
      bien(await servicio.from("centroamericano_ep_decisiones").upsert({ tnr: t.tnr, ronda, clave, jugador, decision, nota: String(cuerpo.nota ?? "").trim().slice(0, 300),
        por: yo.nombre, decidido_en: ahora, hecho_en: null, hecho_por: null }, { onConflict: "tnr,ronda,clave" }));
      return json({ ok: true });
    }

    const torneo = t.evento === METROPOLITANO ? TORNEO_DESCANSO[t.categoria] : undefined;
    if (!torneo) throw new Fallo(400, "Este torneo no tiene formulario de descansos.");
    if (cuerpo.action === "cargado") {
      const id = String(cuerpo.descanso ?? ""), hecho = cuerpo.hecho === true;
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new Fallo(400, "Descanso no válido.");
      const filas = bien(await servicio.from("metropolitano_descansos").update({ cargado_en: hecho ? ahora : null, cargado_por: null })
        .eq("id", id).eq("torneo", torneo).not("confirmado_en", "is", null).is("cancelado_en", null).select("id"));
      if (!filas.length) throw new Fallo(409, "Ese descanso ya no está vigente: actualiza la página.");
      return json({ ok: true });
    }
    if (cuerpo.action === "salio") {
      if (!Number.isInteger(ronda) || ronda < 1 || ronda > RONDAS_DESCANSO) throw new Fallo(400, "Ronda no válida.");
      const tabla = servicio.from("metropolitano_descanso_cierres");
      if (cuerpo.salio === true) bien(await tabla.upsert({ torneo, ronda }, { onConflict: "torneo,ronda", ignoreDuplicates: true }));
      else bien(await tabla.delete().eq("torneo", torneo).eq("ronda", ronda));
      return json({ ok: true });
    }
    return json({ error: "Acción desconocida." }, 400);
  } catch (err) {
    if (err instanceof Fallo) return json({ error: err.message }, err.estado);
    console.error("encargado-pareo:", err instanceof Error ? err.message : String(err));
    return json({ error: "No se pudo completar. Intenta de nuevo." }, 500);
  }
});
