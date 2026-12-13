// La copia PRIVADA de Lichess de Pareo para DGT («También una copia privada sin atraso para los árbitros»), leída para
// Fair Play cuando una mesa no tiene LiveChess ni planilla. Ver «La copia privada para Fair Play» en
// docs/decisiones/juegos-y-torneos.md.
//
// La clave de Lichess y el enlace viven en la bóveda (centroamericano_vivo_leer, solo service_role); esta función los
// lee y nunca los devuelve. Las partidas salen del PGN de cada ronda (GET /api/broadcast/round/<id>.pgn), con las
// jugadas en SAN y el resultado de la etiqueta Result. Sin el reloj: como la planilla.
//
// Sin imports de npm: analisis.ts es puro, así que el analizador de PGN se prueba con node
// (herramientas/verificar-centroamericano-fair-play-privada.js).
import { mismoJugador } from "./analisis.ts";

const LICHESS = "https://lichess.org";
const AGENTE = "AjedrezIntegral-FairPlay/1.0";
const TORNEOS_MS = 60_000;   // la lista de torneos y rondas de la copia privada
const RONDA_MS = 60_000;     // el PGN de una ronda

export type Privada = { enlace: string; token: string };
export type PartidaPgn = { blancas: string; negras: string; mesa: number | null; resultado: string; moves: string[] };

const TERMINADAS = new Set(["1-0", "0-1", "1/2-1/2"]);
const RESULTADOS = new Set(["1-0", "0-1", "1/2-1/2", "½-½", "*"]);

// deno-lint-ignore no-explicit-any
export async function lichessPrivada(servicio: any): Promise<Privada | null> {
  const { data } = await servicio.rpc("centroamericano_vivo_leer");
  const f = (Array.isArray(data) ? data[0] : data) as { enlace: string | null; token: string | null } | null;
  return f && f.enlace && f.token ? { enlace: f.enlace, token: f.token } : null;
}

async function pedir(ruta: string, token: string, pgn = false): Promise<any> {
  const r = await fetch(LICHESS + ruta, {
    headers: { Authorization: "Bearer " + token, Accept: pgn ? "application/x-chess-pgn" : "application/json", "User-Agent": AGENTE },
    signal: AbortSignal.timeout(12_000),
  });
  if (r.status === 404) return null;
  if (r.status === 401) throw new Error("Lichess no aceptó la clave de la copia privada (venció o la borraron).");
  if (r.status === 429) throw new Error("Lichess pide esperar un momento.");
  if (!r.ok) throw new Error("Lichess contestó " + r.status + ".");
  return pgn ? r.text() : r.json();
}

const numeroDe = (nombre: unknown, i: number) => Number((String(nombre || "").match(/(\d+)/) || [])[1]) || i + 1;

type Ronda = { id: string; numero: number };
const rondasCache = new Map<string, { leido: number; datos: Promise<Ronda[]> }>();
const juegosCache = new Map<string, { leido: number; datos: Promise<PartidaPgn[] | null> }>();

// Las rondas de todos los torneos del enlace (uno por categoría; un grupo de LiveChess es uno solo).
function rondasDe(p: Privada): Promise<Ronda[]> {
  const clave = p.enlace + "|" + p.token.slice(-6);
  const c = rondasCache.get(clave);
  if (c && Date.now() - c.leido < TORNEOS_MS) return c.datos;
  const datos = (async () => {
    const out: Ronda[] = [];
    const vistos = new Set<string>();
    for (const id of p.enlace.split(",").map((x) => x.trim()).filter(Boolean)) {
      const d = await pedir("/api/broadcast/" + id, p.token);
      if (!d) continue;
      const tours: { id: string; name: string }[] = d.group?.tours?.length ? d.group.tours : [{ id: d.tour.id, name: d.tour.name }];
      for (const t of tours) {
        if (vistos.has(t.id)) continue;
        vistos.add(t.id);
        const det = t.id === d.tour?.id ? d : await pedir("/api/broadcast/" + t.id, p.token);
        for (const [i, r] of ((det?.rounds || []) as { id: string; name?: string }[]).entries()) out.push({ id: r.id, numero: numeroDe(r.name, i) });
      }
    }
    return out;
  })();
  datos.catch(() => rondasCache.delete(clave));
  rondasCache.set(clave, { leido: Date.now(), datos });
  return datos;
}

// Las partidas de UNA ronda (de todos los torneos del enlace que la tengan), o null si ninguno la tiene.
export function juegosDeRonda(p: Privada, ronda: number): Promise<PartidaPgn[] | null> {
  const clave = p.enlace + "|" + p.token.slice(-6) + "|" + ronda;
  const c = juegosCache.get(clave);
  if (c && Date.now() - c.leido < RONDA_MS) return c.datos;
  const datos = (async () => {
    const ids = (await rondasDe(p)).filter((r) => r.numero === ronda);
    if (!ids.length) return null;
    const out: PartidaPgn[] = [];
    for (const r of ids) {
      const texto = await pedir("/api/broadcast/round/" + r.id + ".pgn", p.token, true);
      if (texto) out.push(...partidasDePgn(String(texto)));
    }
    return out;
  })();
  datos.catch(() => juegosCache.delete(clave));
  juegosCache.set(clave, { leido: Date.now(), datos });
  return datos;
}

// El PGN de una ronda: cada partida con sus etiquetas (White, Black, Result, Board) y las jugadas en SAN, sin
// comentarios, variantes, números ni anotaciones (!? al final).
export function partidasDePgn(texto: string): PartidaPgn[] {
  const out: PartidaPgn[] = [];
  for (const bloque of texto.split(/(?=^\[Event\s)/m)) {
    if (!/^\[Event\s/.test(bloque)) continue;
    const lineas = bloque.split(/\r?\n/);
    const tags: Record<string, string> = {};
    let i = 0;
    for (; i < lineas.length; i++) {
      const m = lineas[i].match(/^\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/);
      if (m) { tags[m[1]] = m[2].replace(/\\(["\\])/g, "$1"); continue; }
      if (lineas[i].trim() === "") continue;
      break;
    }
    let mov = lineas.slice(i).join("\n").replace(/\{[^}]*\}/g, " ").replace(/;[^\n]*/g, " ");
    let previo: string;
    do { previo = mov; mov = mov.replace(/\([^()]*\)/g, " "); } while (mov !== previo);
    const tokens = mov.replace(/\$\d+/g, " ").replace(/\d+\.(\.\.)?/g, " ").split(/\s+/).filter(Boolean);
    let resultado = (tags.Result || "").replace("½-½", "1/2-1/2");
    const ultimo = tokens[tokens.length - 1];
    if (ultimo && RESULTADOS.has(ultimo)) { if (!resultado) resultado = ultimo.replace("½-½", "1/2-1/2"); tokens.pop(); }
    const moves = tokens.filter((t) => !RESULTADOS.has(t)).map((t) => t.replace(/[!?]+$/, ""));
    out.push({
      blancas: tags.White || "", negras: tags.Black || "",
      mesa: /^\d+$/.test(tags.Board || "") ? Number(tags.Board) : null,
      resultado, moves,
    });
  }
  return out;
}

// La partida TERMINADA de esos dos jugadores entre las de una ronda (sin importar el orden de sus nombres), o null.
export function buscarTerminada(juegos: PartidaPgn[] | null, blancas: string, negras: string): PartidaPgn | null {
  const g = (juegos || []).find((x) => mismoJugador(blancas, x.blancas) && mismoJugador(negras, x.negras));
  return g && TERMINADAS.has(g.resultado) && g.moves.length ? g : null;
}

export async function partidaPrivada(p: Privada, ronda: number, blancas: string, negras: string): Promise<PartidaPgn | null> {
  return buscarTerminada(await juegosDeRonda(p, ronda), blancas, negras);
}

// La jugada de esa mesa en la ronda anterior (para no medir la partida de antes con los nombres nuevos), si el PGN
// trae la etiqueta Board; si no la trae, no se sabe y se devuelve null.
export async function tableroPrivada(p: Privada, ronda: number, mesa: number): Promise<PartidaPgn | null> {
  const juegos = await juegosDeRonda(p, ronda);
  return (juegos || []).find((x) => x.mesa === mesa) || null;
}
