// Edge Function: metropolitano-chess-results
//
// Le trae a «Inscritos para el pareo» (metropolitano-pareo.html) la lista
// inicial de cada torneo del Metropolitano 2026 en chess-results (art=0), para
// comparar quién ya está cargado en Swiss-Manager y quién falta (pedido del
// dueño, 9/12/2026). La comparación la hace el navegador: esta función solo
// entrega los jugadores de cada lista. Ver «La lista para el pareo, contra
// chess-results» en docs/decisiones/cuentas-y-formularios.md.
//
// POR QUÉ UNA FUNCIÓN: chess-results no tiene API ni manda CORS, así que el
// navegador no le puede pedir nada.
//
// QUIÉN PUEDE LO DICE LA BASE, con el token de quien llama (clave anónima +
// su Authorization), nunca con la clave de servicio, así que pasa por
// antes_de_cada_pedido() (dos pasos):
//   - con cuenta: metropolitano_pareo_enlace_estado(), que contesta 42501 a
//     quien no es de administración ni del equipo organizador;
//   - con el enlace sin cuenta (body.token): metropolitano_pareo_lista_enlace(),
//     que dice ok:false si el enlace no sirve.
//
// NO ES UN PROXY ABIERTO: solo pide la página art=0 de chess-results.com, de
// hasta MAX_TORNEOS números de torneo. Los números los pone la página
// (MetropolitanoReglas.TORNEOS[t].chessResults, su única copia).
//
// TODAS LAS FILAS: chess-results corta la lista inicial y la clasificación en
// 150 filas y pide tocar «Mostrar todo» para ver el resto. Cada pedido lleva
// zeilen=99999 (todas las filas), como pareo-dgt, sala-jugadores y
// pizarra-torneo: sin él, del jugador 151 en adelante salían como «Falta»
// aunque ya estuvieran cargados. turdet=YES es por lo mismo: un torneo de más
// de dos semanas pide tocar «Mostrar detalles».
//
// CACHÉ: lo leído se guarda en la memoria de la función FRESCO_MS, para que
// varias personas con la página abierta no le pidan lo mismo a chess-results.
//
// LO QUE VE EL PÚBLICO JUNTO CON LAS CÁMARAS (body.accion = "publico"): la
// página pública de la transmisión (metropolitano-en-vivo.html) pide las
// rondas y la clasificación que administración publicó en la sala de control.
// chess-results no deja incrustar sus páginas (X-Frame-Options: DENY, visto el
// 10/12/2026), así que se leen acá y la página las pinta. Qué se lee lo dice
// SOLO la base (metropolitano_transmision_publico(), que puede llamar
// cualquiera): el número de cada torneo (chess) y qué rondas y si la
// clasificación. La página no elige nada: no hay forma de pedir otra cosa. De
// cada torneo, a lo más dos páginas: la de pareos (art=2, que trae todas las
// rondas armadas) y la clasificación (art=1). Los lectores son los de
// sala-jugadores (_compartido/chess-results-tablas.ts). Ver «Partidas, rondas
// y clasificación junto con las cámaras» en docs/decisiones/cuentas-y-formularios.md.
//
// LO QUE DIBUJAN LAS ESCENAS DE LA SALA DE CONTROL (body.accion = "escenas"):
// las escenas pueden llevar la clasificación o el pareo de una ronda dentro
// del video, aunque no estén publicados debajo de la transmisión. Lo pide la
// sala de control (administración o el equipo organizador: lo dice
// metropolitano_pareo_enlace_estado() con el token de quien llama), con el
// número de chess-results de cada torneo que necesita (de
// MetropolitanoReglas.TORNEOS, como la lista inicial). Devuelve, por torneo,
// la clasificación (art=1) y todas las rondas armadas (art=2): las mismas dos
// páginas y la misma caché que lo público. Ver «La sala de control como un
// OBS: escenas» en docs/decisiones/cuentas-y-formularios.md.
//
// LA PÁGINA «PAREOS Y PARTIDAS» (body.accion = "pareos"): metropolitano-pareos.html
// pide los pareos, los resultados y la clasificación que administración eligió
// en metropolitano-publicar.html. Como lo público de las cámaras, qué se lee lo
// dice SOLO la base (metropolitano_pareos_publico()), y lo que está apagado
// —una ronda, los resultados, el Elo, la federación— no sale de acá. El Elo y la
// federación de cada mesa salen de la lista inicial (art=0), por número inicial.
// Ver «Pareos y partidas del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.
//
// verify_jwt en true: la clave anónima del enlace sin cuenta también es un JWT.

import { createClient } from "npm:@supabase/supabase-js@2";
import { listaInicial, nombreDelTorneo, type Inscrito } from "./lista-inicial.ts";
import { leerClasificacion, leerRondas, type MesaCR } from "./chess-results-tablas.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const AGENTE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const MAX_TORNEOS = 8;
const FRESCO_MS = 60_000;
const TOKEN = /^[0-9a-f]{64}$/;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Lectura = { ok: true; nombre: string; jugadores: Inscrito[]; leido: string } | { ok: false; error: string };
const memoria = new Map<number, { al: number; lectura: Lectura }>();

async function leer(tnr: number): Promise<Lectura> {
  const guardada = memoria.get(tnr);
  if (guardada && Date.now() - guardada.al < FRESCO_MS) return guardada.lectura;
  let lectura: Lectura;
  try {
    const r = await fetch(`https://s3.chess-results.com/tnr${tnr}.aspx?lan=2&art=0&turdet=YES&zeilen=99999`, {
      headers: { "User-Agent": AGENTE, "Accept-Language": "es" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) throw new Error("chess-results respondió " + r.status);
    const html = await r.text();
    const jugadores = listaInicial(html);
    // Una página sin la tabla es un torneo que no existe o que chess-results escondió: no es «nadie cargado».
    if (!jugadores.length && html.indexOf('class="CRs1"') < 0) throw new Error("chess-results no mostró la lista inicial");
    lectura = { ok: true, nombre: nombreDelTorneo(html), jugadores, leido: new Date().toISOString() };
  } catch (e) {
    lectura = { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  memoria.set(tnr, { al: Date.now(), lectura });
  return lectura;
}

// ------------------------------------------------------------- lo público

const TORNEOS_PUBLICOS = ["A", "B", "U14", "BLITZ"];
const paginas = new Map<string, { al: number; html: string | null; error?: string }>();

// Una página de chess-results (art=1 o art=2) de un torneo, con su caché.
async function pagina(tnr: number, art: 1 | 2): Promise<{ html: string | null; error?: string }> {
  const llave = tnr + ":" + art;
  const g = paginas.get(llave);
  if (g && Date.now() - g.al < FRESCO_MS) return g;
  let r: { al: number; html: string | null; error?: string };
  try {
    const res = await fetch(`https://s3.chess-results.com/tnr${tnr}.aspx?lan=2&art=${art}&turdet=YES&zeilen=99999`, {
      headers: { "User-Agent": AGENTE, "Accept-Language": "es" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) throw new Error("chess-results respondió " + res.status);
    r = { al: Date.now(), html: await res.text() };
  } catch (e) {
    // Si falla, lo último que se leyó sirve más que nada.
    if (g && g.html) return g;
    r = { al: Date.now(), html: null, error: e instanceof Error ? e.message : String(e) };
  }
  paginas.set(llave, r);
  return r;
}

type Publicado = { chess?: number; rondas?: number[]; clasificacion?: boolean };

function clasificacionDe(html: string) {
  const c = leerClasificacion(html);
  return { ronda: c.ronda, jugadores: c.jugadores.map(({ puesto, no, titulo, nombre, fed, elo, puntos }) => ({ puesto, no, titulo, nombre, fed, elo, puntos })) };
}

async function paraEscenas(tnrs: Record<string, number>) {
  const torneos: Record<string, unknown> = {};
  await Promise.all(Object.entries(tnrs).map(async ([t, tnr]) => {
    const [c, r] = await Promise.all([pagina(tnr, 1), pagina(tnr, 2)]);
    torneos[t] = {
      clasificacion: c.html ? clasificacionDe(c.html) : null,
      rondas: r.html ? leerRondas(r.html) : [],
      error: c.error || r.error || undefined,
    };
  }));
  return json({ ok: true, torneos, leido: new Date().toISOString() });
}

async function lopublico(comoQuienLlama: ReturnType<typeof createClient>) {
  const { data, error } = await comoQuienLlama.rpc("metropolitano_transmision_publico");
  if (error) return json({ ok: false, error: "No se pudo leer qué está publicado." }, 503);
  const elegido = (data && typeof data === "object" ? data : {}) as Record<string, Publicado>;
  const torneos: Record<string, unknown> = {};
  await Promise.all(TORNEOS_PUBLICOS.map(async (t) => {
    const o = elegido[t];
    const tnr = Number(o && o.chess);
    if (!o || !Number.isInteger(tnr) || tnr <= 0 || tnr >= 1e9) return;
    const rondas = Array.isArray(o.rondas) ? o.rondas.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 11) : [];
    const salida: { clasificacion?: unknown; rondas?: { ronda: number; mesas: MesaCR[] }[]; error?: string } = {};
    if (o.clasificacion === true) {
      const p = await pagina(tnr, 1);
      if (p.html) {
        salida.clasificacion = clasificacionDe(p.html);
      } else salida.error = p.error;
    }
    if (rondas.length) {
      const p = await pagina(tnr, 2);
      if (p.html) salida.rondas = leerRondas(p.html).filter((r) => rondas.includes(r.ronda));
      else salida.error = p.error;
    }
    torneos[t] = salida;
  }));
  return json({ ok: true, torneos, leido: new Date().toISOString() });
}

type Elegido = { chess?: number; rondas?: "todas" | number[]; resultados?: boolean; elo?: boolean; federacion?: boolean; clasificacion?: boolean };

async function losPareos(comoQuienLlama: ReturnType<typeof createClient>) {
  const { data, error } = await comoQuienLlama.rpc("metropolitano_pareos_publico");
  if (error) return json({ ok: false, error: "No se pudo leer qué está publicado." }, 503);
  const elegido = ((data as { pareos?: unknown } | null)?.pareos ?? {}) as Record<string, Elegido>;
  const torneos: Record<string, unknown> = {};
  await Promise.all(TORNEOS_PUBLICOS.map(async (t) => {
    const o = elegido[t];
    const tnr = Number(o && o.chess);
    if (!o || !Number.isInteger(tnr) || tnr <= 0 || tnr >= 1e9) return;
    const seVe = (n: number) => o.rondas === "todas" || (Array.isArray(o.rondas) && o.rondas.includes(n));
    const hayRondas = o.rondas === "todas" || (Array.isArray(o.rondas) && o.rondas.length > 0);
    if (!hayRondas && o.clasificacion !== true) return;
    const [r, c, inicial] = await Promise.all([
      hayRondas ? pagina(tnr, 2) : null,
      o.clasificacion === true ? pagina(tnr, 1) : null,
      hayRondas && (o.elo === true || o.federacion === true) ? leer(tnr) : null,
    ]);
    const datos = new Map((inicial && inicial.ok ? inicial.jugadores : []).map((j) => [j.no, j]));
    const lado = (j: MesaCR["blancas"] | null) => {
      if (!j) return null;
      const d = datos.get(j.no);
      return { ...j, elo: o.elo === true && d?.elo ? d.elo : undefined, fed: o.federacion === true && d?.fed ? d.fed : undefined };
    };
    const salida: { rondas?: unknown[]; clasificacion?: unknown; error?: string } = {};
    if (r?.html) {
      salida.rondas = leerRondas(r.html).filter((x) => seVe(x.ronda)).map((x) => ({
        ronda: x.ronda,
        mesas: x.mesas.map((m) => ({
          mesa: m.mesa, blancas: lado(m.blancas), negras: lado(m.negras),
          resultado: o.resultados === true || m.resultado === "bye" ? m.resultado : "",
        })),
      }));
    }
    if (c?.html) {
      const cl = clasificacionDe(c.html);
      salida.clasificacion = { ronda: cl.ronda, jugadores: cl.jugadores.map((j) => ({
        ...j, elo: o.elo === true ? j.elo : undefined, fed: o.federacion === true ? j.fed : undefined })) };
    }
    if ((r && !r.html) || (c && !c.html)) salida.error = (r && r.error) || (c && c.error) || "sin respuesta";
    torneos[t] = salida;
  }));
  return json({ ok: true, torneos, leido: new Date().toISOString() });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Solo POST." }, 405);
  const autorizacion = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(autorizacion)) return json({ ok: false, error: "Falta la sesión." }, 401);

  let cuerpo: { tnrs?: unknown; token?: unknown; accion?: unknown; torneos?: unknown } = {};
  try { cuerpo = await req.json(); } catch { /* abajo */ }
  if (cuerpo.accion === "publico" || cuerpo.accion === "pareos") {
    const cliente = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false },
      global: { headers: { Authorization: autorizacion } },
    });
    return cuerpo.accion === "pareos" ? losPareos(cliente) : lopublico(cliente);
  }
  if (cuerpo.accion === "escenas") {
    const pedidos = cuerpo.torneos && typeof cuerpo.torneos === "object" ? cuerpo.torneos as Record<string, unknown> : {};
    const tnrs: Record<string, number> = {};
    for (const [t, n] of Object.entries(pedidos)) {
      const tnr = Number(n);
      if (!TORNEOS_PUBLICOS.includes(t) || !Number.isInteger(tnr) || tnr <= 0 || tnr >= 1e9) {
        return json({ ok: false, error: "Torneos no válidos." }, 400);
      }
      tnrs[t] = tnr;
    }
    if (!Object.keys(tnrs).length) return json({ ok: false, error: "Torneos no válidos." }, 400);
    const comoQuien = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false },
      global: { headers: { Authorization: autorizacion } },
    });
    const { error } = await comoQuien.rpc("metropolitano_pareo_enlace_estado");
    if (error) return json({ ok: false, error: "Solo administración y el equipo organizador del Metropolitano." }, 403);
    return paraEscenas(tnrs);
  }
  const tnrs = Array.isArray(cuerpo.tnrs) ? [...new Set(cuerpo.tnrs.map(Number))] : [];
  if (!tnrs.length || tnrs.length > MAX_TORNEOS || !tnrs.every((t) => Number.isInteger(t) && t > 0 && t < 1e9)) {
    return json({ ok: false, error: "Números de torneo no válidos." }, 400);
  }

  const comoQuienLlama = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false },
    global: { headers: { Authorization: autorizacion } },
  });
  if (cuerpo.token !== undefined && cuerpo.token !== null) {
    const token = String(cuerpo.token);
    if (!TOKEN.test(token)) return json({ ok: false, error: "El enlace no sirve." }, 403);
    const { data, error } = await comoQuienLlama.rpc("metropolitano_pareo_lista_enlace", { p_token: token });
    if (error || !data || (data as { ok?: boolean }).ok !== true) return json({ ok: false, error: "El enlace no sirve." }, 403);
  } else {
    const { error } = await comoQuienLlama.rpc("metropolitano_pareo_enlace_estado");
    if (error) return json({ ok: false, error: "Solo administración y el equipo organizador del Metropolitano." }, 403);
  }

  const lecturas = await Promise.all(tnrs.map(leer));
  const torneos: Record<string, Lectura> = {};
  tnrs.forEach((t, i) => { torneos[String(t)] = lecturas[i]; });
  return json({ ok: true, torneos });
});
