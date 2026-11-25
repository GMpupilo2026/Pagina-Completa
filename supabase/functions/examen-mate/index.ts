// examen-mate: los finales de los exámenes de rango (Caballo y Alfil), jugados contra el servidor.
//
// Una pregunta de mate («da mate con la dama y el rey en menos de 2 minutos»)
// no se contesta con una jugada: se juega una partida contra el rey solo. Si
// la partida la arbitrara el navegador, bastaría con avisar «di mate» desde la
// consola. Por eso pasa por acá:
//   - recibe cada jugada del alumno y la valida con chess.js (la misma 0.10.3
//     del sitio);
//   - contesta con la defensa del rey: para la dama y la torre sola, la
//     distancia EXACTA al mate (FinalesDTM, se calcula en 0,3 s) y el rey
//     elige la que más tarda; para las dos torres, los dos alfiles y alfil y
//     caballo, la
//     heurística de «Con lo justo» (TiposReglas.defensaRey), porque esas
//     tablas tardan 10-19 s; para rey y peón, la tabla entera de quién gana
//     (Kpk, 0,15 s) y la defensa de «Rey y peón» (TiposReglasMas.defensaKpk).
//     Todo viene de _compartido/defensa-mate.js, que arma
//     herramientas/defensa-mate-armar.js desde las fuentes del sitio (una
//     sola copia);
//   - decide si hubo mate o tablas (ahogado, material insuficiente, triple
//     repetición, 50 jugadas). En rey y peón la meta no es el mate sino
//     coronar: «corona» si la pieza nueva queda viva y sin ahogado, y
//     «tablas» en cuanto la jugada deja escapar la victoria (lo dice la
//     tabla), como en Entrenamiento.
//   - Lucena («krp», examen de Dama o Rey): no hay tabla propia para torres
//     y peones, así que cada jugada se le pregunta a la tabla de finales de
//     Lichess (tablebase.lichess.ovh, exacta hasta 7 piezas; solo viaja la
//     posición). Si la jugada deja de ganar, «tablas»; si corona con el
//     final todavía ganado, «corona»; el rey negro juega la mejor defensa de
//     la tabla. Si la tabla no contesta, «anulada»: no le resta al alumno.
//   - Dragón, con la misma tabla: dama contra peón en séptima («qp», con
//     blancas: «gana» al comerse el peón con el final todavía ganado) y la
//     defensa de Philidor («phil», el alumno juega con NEGRAS: «salva» si
//     aguanta 20 jugadas sin que la tabla diga que las blancas ganan, o si
//     llega antes a unas tablas o se come el peón; «pierde» si la posición se
//     pierde).
// El reloj de cada final (clave.segundos) y el estado viven en la base (examen_mate_partidas):
// mate_estado() y mate_registrar() solo las llama esta función, con la clave
// de servicio, y la base rechaza la jugada que llega tarde o que no sigue a la
// posición anterior. El resultado entra a examen_respuestas como cualquier
// respuesta. Ver «Los mates del examen de Caballo» en
// docs/decisiones/puntos-y-premios.md.
//
// POST { accion: "estado", item }              → la partida (la empieza la primera vez)
// POST { accion: "jugar", item, jugada: {from, to, promotion?} }
// Exige sesión (verify_jwt) y el segundo paso si la cuenta lo tiene.

import { createClient } from "npm:@supabase/supabase-js@2";
import { Chess } from "npm:chess.js@0.10.3";
import { FinalesDTM, Kpk as KpkJs, TiposReglas, TiposReglasMas } from "./defensa-mate.js";
// kpk.js va encerrado en una función dentro del armado: TypeScript no ve sus funciones.
// deno-lint-ignore no-explicit-any
const Kpk = KpkJs as any;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE_URL = "https://ajedrez-integral.com";
const UUID = /^[0-9a-f-]{36}$/i;
const CASILLA = /^[a-h][1-8]$/;

const corsHeaders = {
  "Access-Control-Allow-Origin": SITE_URL,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

// Tiene la verificación en dos pasos y el token todavía no la pasó (aal1).
function sesionAMedias(factores: { status: string }[] | undefined, jwt: string): boolean {
  if (!(factores ?? []).some((f) => f.status === "verified")) return false;
  try {
    const b = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(b + "=".repeat((4 - (b.length % 4)) % 4))).aal !== "aal2";
  } catch {
    return true;
  }
}

// La posición sin los contadores, para contar repeticiones.
const clave = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

const tablas: Record<string, { dtm(fen: string): number | null }> = {};
let bitsKpk: Uint8Array | null = null;
function kpk(): Uint8Array {
  if (!bitsKpk) bitsKpk = Kpk.bits(Kpk.resolver());
  return bitsKpk!;
}

// La jugada del rey negro.
// deno-lint-ignore no-explicit-any
function defensa(fen: string, final: string): any {
  if (final === "kp") return TiposReglasMas.defensaKpk(Chess, kpk(), fen);
  if (final === "q" || final === "r") {
    const tabla = tablas[final] = tablas[final] || FinalesDTM.resolver(final);
    const g = new Chess(fen);
    // deno-lint-ignore no-explicit-any
    let mejor: any = null, mejorV = -Infinity;
    for (const m of g.moves({ verbose: true })) {
      g.move(m);
      // Comerse la pieza o ahogarse son tablas: lo mejor para el negro.
      // Si no, la que deja el mate más lejos (dtm 0 = ya no se gana).
      const d = g.insufficient_material() || g.in_stalemate() ? 0 : tabla.dtm(g.fen());
      const v = d === 0 ? 1e6 : (d ?? 0);
      g.undo();
      if (v > mejorV) { mejorV = v; mejor = m; }
    }
    return mejor;
  }
  return TiposReglas.defensaRey(Chess, fen);
}

// La tabla de finales de Lichess (exacta hasta 7 piezas), para los finales
// con torres y peones que no tienen tabla propia (Lucena, en Dama o Rey).
// Solo viaja la posición. Devuelve null si no contesta: la pregunta queda
// anulada, nunca perdida por culpa del servicio.
// deno-lint-ignore no-explicit-any
async function tablaLichess(fen: string): Promise<any> {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch("https://tablebase.lichess.ovh/standard?fen=" + encodeURIComponent(fen),
        { signal: AbortSignal.timeout(4000) });
      if (r.ok) return await r.json();
    } catch { /* se reintenta una vez */ }
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  // deno-lint-ignore no-explicit-any
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Cuerpo JSON inválido" }, 400); }
  const item = String(body?.item ?? "");
  if (!UUID.test(item)) return json({ error: "Falta la pregunta." }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "Falta la sesión." }, 401);
  const { data: usuario, error: quienError } = await admin.auth.getUser(jwt);
  if (quienError || !usuario?.user) return json({ error: "La sesión no es válida." }, 401);
  if (sesionAMedias(usuario.user.factors, jwt)) {
    return json({ error: "Falta el segundo paso de la verificación: vuelve a entrar y escribe el código de tu app." }, 401);
  }
  const alumno = usuario.user.id;

  const { data: estado, error: e1 } = await admin.rpc("mate_estado", { p_item: item, p_alumno: alumno });
  if (e1) return json({ error: "No se pudo leer la partida." }, 500);
  if (estado?.error) return json(estado, 400);
  if (body.accion === "estado" || estado.terminado) return json(estado);
  if (body.accion !== "jugar") return json({ error: "Acción desconocida." }, 400);

  const from = String(body?.jugada?.from ?? ""), to = String(body?.jugada?.to ?? "");
  const promotion = /^[qrbn]$/.test(String(body?.jugada?.promotion ?? "")) ? body.jugada.promotion : "q";
  if (!CASILLA.test(from) || !CASILLA.test(to)) return json({ ...estado, error: "Esa jugada no se entiende." }, 400);

  // En la defensa de Philidor el alumno juega con negras; en los demás, con blancas.
  const defiende = estado.final === "phil";
  const conTabla = estado.final === "krp" || estado.final === "qp" || defiende;
  const g = new Chess(estado.fen);
  if (g.turn() !== (defiende ? "b" : "w")) return json({ ...estado, error: "No es tu turno." }, 400);
  const mia = g.move({ from, to, promotion });
  if (!mia) return json({ ...estado, error: "Esa jugada no es legal." }, 400);

  const posiciones: string[] = Array.isArray(estado.posiciones) ? estado.posiciones.slice() : [];
  let resultado: string | null = null;
  // deno-lint-ignore no-explicit-any
  let rival: any = null;
  if (g.in_checkmate()) resultado = "mate";
  else if (g.in_draw()) resultado = defiende ? "salva" : "tablas";   // ahogado, material insuficiente o 50 jugadas
  else if (estado.final === "kp" && mia.promotion) {
    // Coronó: vale si el rey negro no se come la pieza nueva (el ahogado ya cayó arriba).
    resultado = g.moves({ verbose: true }).some((m: { to: string }) => m.to === mia.to) ? "tablas" : "corona";
  } else if (estado.final === "kp" && !TiposReglasMas.kpkGana(kpk(), g.fen())) {
    resultado = "tablas";                       // dejó escapar la victoria: así son tablas
  } else if (conTabla) {
    // Lucena, dama contra peón y Philidor: la tabla de Lichess juzga cada jugada y elige la
    // respuesta (la primera de su lista es la mejor). Su categoría es la del bando que mueve
    // ahora, el rival del alumno.
    const t = await tablaLichess(g.fen());
    const tablero = g.fen().split(" ")[0];
    if (!t) resultado = "anulada";
    else if (defiende) {
      if (!["draw", "loss", "blessed-loss", "cursed-win"].includes(t.category)) resultado = "pierde";   // la posición se perdió
      else if (!tablero.includes("P")) resultado = "salva";                   // se comió el peón
      else if ((Array.isArray(estado.jugadas) ? estado.jugadas.length : 0) + 1 >= 20) resultado = "salva";   // aguantó 20 jugadas
    } else if (t.category !== "loss") resultado = "tablas";                  // la jugada dejó escapar la victoria
    else if (estado.final === "krp" && mia.promotion) resultado = "corona";  // coronó con el final todavía ganado
    else if (estado.final === "qp" && !tablero.includes("p")) resultado = "gana";   // se comió el peón ganando
    if (t && !resultado) {
      const u = String(t.moves?.[0]?.uci ?? "");
      rival = u.length >= 4 ? g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" }) : null;
      if (!rival) resultado = "anulada";
      else if (g.in_checkmate()) resultado = defiende ? "pierde" : "tablas";
      else if (g.in_draw()) resultado = defiende ? "salva" : "tablas";
    }
  } else {
    rival = defensa(g.fen(), estado.final);
    if (rival) g.move(rival);
    if (g.in_draw()) resultado = "tablas";      // se comió una pieza, o 50 jugadas
  }
  const fen = g.fen();
  const k = clave(fen);
  if (!resultado && posiciones.filter((p) => p === k).length >= 2) resultado = defiende ? "salva" : "tablas";   // triple repetición

  const { data: nuevo, error: e2 } = await admin.rpc("mate_registrar", {
    p_item: item, p_alumno: alumno, p_fen_antes: estado.fen, p_fen_despues: fen,
    p_jugada: defiende ? { negras: mia.san, blancas: rival ? rival.san : null } : { blancas: mia.san, negras: rival ? rival.san : null },
    p_posicion: k, p_resultado: resultado,
  });
  if (e2) return json({ error: "No se pudo guardar la jugada." }, 500);
  if (nuevo?.error) return json(nuevo, 409);
  return json({ ...nuevo, mia: { from: mia.from, to: mia.to, san: mia.san },
    rival: rival ? { from: rival.from, to: rival.to, san: rival.san } : null });
});
