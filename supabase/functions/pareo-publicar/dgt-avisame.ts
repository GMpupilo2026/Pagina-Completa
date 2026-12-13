// «Avísame cuando termine» de la transmisión de los tableros DGT
// (transmision-dgt.html, «Sigue a tu jugador»): qué partidas ya terminaron en
// lo publicado de un torneo (public.pareo_dgt_publico.datos, lo que arma
// js/pareo-dgt-publicar.js) y qué dice el aviso. Lo usa pareo-publicar en las
// acciones dgt_avisame y dgt_avisar; lo prueba
// herramientas/verificar-pareo-dgt-avisame.js con Node, por eso no importa
// nada. Ver «"Avísame cuando termine"» en docs/decisiones/juegos-y-torneos.md.
//
// Una partida terminó si el tablero ya la dio por terminada (final, que ya
// viene con el retraso de la transmisión: nadie se entera antes que en
// Lichess) o si ya está el resultado oficial de chess-results (resultado). Se
// leen igual que js/pareo/dgt.js (resultadoCR): 1-0, 0-1, ½-½, y los +-/-+
// de una partida ganada sin jugar.

type Obj = Record<string, unknown>;
export type Terminada = { tnr: string; categoria: string; ronda: number; mesa: number; blancas: string; negras: string; resultado: "1-0" | "0-1" | "1/2-1/2" };

export function resultadoCR(texto: unknown): Terminada["resultado"] | null {
  const s = String(texto ?? "").replace(/\s+/g, "").replace(/½/g, "1/2").replace(/0\.5|0,5/g, "1/2");
  if (s === "1-0" || s === "+--" || s === "+-") return "1-0";
  if (s === "0-1" || s === "--+" || s === "-+") return "0-1";
  if (s === "1/2-1/2") return "1/2-1/2";
  return null;
}

const obj = (v: unknown): Obj | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? v as Obj : null);
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const nombre = (j: unknown) => String(obj(j)?.nombre ?? "").trim();

export function terminadas(datos: unknown): Terminada[] {
  const out: Terminada[] = [];
  for (const c of lista(obj(datos)?.categorias)) {
    const cat = obj(c);
    if (!cat) continue;
    for (const r of lista(cat.rondas)) {
      const ronda = obj(r);
      if (!ronda) continue;
      for (const m of lista(ronda.mesas)) {
        const mesa = obj(m);
        if (!mesa || !nombre(mesa.blancas) || !nombre(mesa.negras)) continue;
        const res = resultadoCR(mesa.final) || resultadoCR(mesa.resultado);
        if (!res) continue;
        out.push({ tnr: String(cat.tnr ?? ""), categoria: String(cat.nombre ?? ""), ronda: Number(ronda.ronda) || 0, mesa: Number(mesa.mesa) || 0,
          blancas: nombre(mesa.blancas), negras: nombre(mesa.negras), resultado: res });
      }
    }
  }
  return out;
}

// ¿Está ese jugador en esa categoría de lo publicado?
export function juega(datos: unknown, tnr: string, jugador: string): boolean {
  const cat = lista(obj(datos)?.categorias).map(obj).find((c) => c && String(c.tnr) === tnr);
  if (!cat) return false;
  return lista(cat.rondas).some((r) => lista(obj(r)?.mesas).some((m) => nombre(obj(m)?.blancas) === jugador || nombre(obj(m)?.negras) === jugador));
}

// La clave de lo ya avisado: una por partida.
export const claveAviso = (p: Terminada) => p.ronda + "|" + p.mesa;

// Las partidas terminadas de un jugador en su categoría.
export const deJugador = (ts: Terminada[], tnr: string, jugador: string) => ts.filter((p) => p.tnr === tnr && (p.blancas === jugador || p.negras === jugador));

// El aviso, desde el lado del jugador: «Ganó», «Perdió» o «Tablas», contra quién y con qué color.
export function textoAviso(p: Terminada, jugador: string, titulo: string): { titulo: string; cuerpo: string } {
  const blancas = p.blancas === jugador;
  const rival = blancas ? p.negras : p.blancas;
  const gano = p.resultado === "1/2-1/2" ? null : (p.resultado === "1-0") === blancas;
  const que = gano === null ? "Tablas" : gano ? "Ganó" : "Perdió";
  const marcador = p.resultado === "1/2-1/2" ? "½ – ½" : p.resultado.replace("-", " – ");
  return {
    titulo: (que + ": " + jugador).slice(0, 120),
    cuerpo: (que === "Tablas" ? "Hizo tablas" : que) + " con " + (blancas ? "blancas" : "negras") + " contra " + rival + " (" + marcador + "), ronda " + p.ronda +
      ", mesa " + p.mesa + (p.categoria ? ", " + p.categoria : "") + (titulo ? " · " + titulo : "") + ".",
  };
}
