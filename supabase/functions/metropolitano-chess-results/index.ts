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
// CACHÉ: lo leído se guarda en la memoria de la función FRESCO_MS, para que
// varias personas con la página abierta no le pidan lo mismo a chess-results.
//
// verify_jwt en true: la clave anónima del enlace sin cuenta también es un JWT.

import { createClient } from "npm:@supabase/supabase-js@2";
import { listaInicial, nombreDelTorneo, type Inscrito } from "./lista-inicial.ts";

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
    const r = await fetch(`https://s3.chess-results.com/tnr${tnr}.aspx?lan=2&art=0&turdet=YES`, {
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Solo POST." }, 405);
  const autorizacion = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(autorizacion)) return json({ ok: false, error: "Falta la sesión." }, 401);

  let cuerpo: { tnrs?: unknown; token?: unknown } = {};
  try { cuerpo = await req.json(); } catch { /* abajo */ }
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
