// Leer las tablas de chess-results: la clasificación (art=1) y el pareo de
// las rondas (art=2). UNA sola copia para las Edge Functions que lo leen:
// sala-jugadores (el Centroamericano y las universidades) y
// metropolitano-chess-results (lo que el Metropolitano publica junto con las
// cámaras). herramientas/funciones-armar.js la copia dentro de cada una.
//
// chess-results no tiene API: esto lee su HTML público. Lo comprobado con
// páginas reales está en la cabecera de sala-jugadores/index.ts.

export type MesaCR = { mesa: number; blancas: { no: number; titulo: string; nombre: string }; negras: { no: number; titulo: string; nombre: string } | null; resultado: string };
type Mesa = MesaCR;

export const MAX_JUGADORES = 1500;

export function texto(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&frac12;/g, "½")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

export function celdas(filaHtml: string): string[] {
  const out: string[] = [];
  const re = /<t([dh])\b[^>]*>([\s\S]*?)<\/t\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(filaHtml))) out.push(m[2]);
  return out;
}

// La federación de una celda con bandera: <div class="tn_CRC"> → «CRC».
export function bandera(celda: string): string {
  return (celda.match(/class="tn_([A-Z]{3})"/) || [])[1] || "";
}

// «1,5» → «1½», «0,5» → «½», «3» → «3».
export function puntos(t: string): string {
  const m = t.match(/^(\d+)(?:[.,](\d+))?$/);
  if (!m) return t;
  const entero = Number(m[1]);
  if (!m[2] || Number(m[2]) === 0) return String(entero);
  if (m[2] === "5") return entero ? entero + "½" : "½";
  return t;
}

export function tablaCRs1(html: string) {
  const inicio = html.search(/<table[^>]*class="CRs1"/i);
  if (inicio < 0) return null;
  const fin = html.indexOf("</table>", inicio);
  const tabla = html.slice(inicio, fin < 0 ? undefined : fin);
  const filas = [...tabla.matchAll(/<tr[^>]*class="([^"]*)"[^>]*>([\s\S]*?)(?=<tr\b|$)/gi)];
  const encabezado = filas.find((f) => /\bCRn?g1b\b/i.test(f[1]));
  const datos = filas.filter((f) => /\bCRn?g[12]\b/i.test(f[1]) && !/\bCRn?g1b\b/i.test(f[1]));
  return { antes: html.slice(0, inicio), encabezado: encabezado ? celdas(encabezado[2]).map(texto) : null, datos: datos.map((f) => celdas(f[2])) };
}

// La ronda que dice el último título antes de la tabla: «Clasificación después
// de la ronda 3» (un <h2>) o, en el pareo, «1. Ronda el 2026/11/02 a las
// 9:30am» (un <h3>: el número va ANTES de la palabra; «Ronda 4» también se
// acepta). Los enlaces a las demás rondas van antes y no cuentan.
export function rondaDelTitulo(antes: string, etiqueta: string): number {
  const titulos = [...antes.matchAll(new RegExp("<" + etiqueta + "[^>]*>([\\s\\S]*?)</" + etiqueta + ">", "gi"))];
  const ultimo = titulos.length ? texto(titulos[titulos.length - 1][1]) : "";
  const m = ultimo.match(/(?:ronda|round|rd\.)\s*(\d+)/i) || ultimo.match(/(\d+)\s*\.\s*(?:ronda|round|rd\.?)/i);
  return Number((m || [])[1] || 0);
}

const eloDe = (s: string) => { const n = Number(s) || 0; return n > 0 && n < 4000 ? n : 0; };

export function leerClasificacion(html: string) {
  const t = tablaCRs1(html);
  const ronda = rondaDelTitulo(t ? t.antes : "", "h2");
  const rondas = Number((texto(html).match(/(?:N[uú]mero de rondas|Number of rounds)\s+(\d+)/i) || [])[1] || 0);
  if (!t || !t.encabezado) return { ronda, rondas, jugadores: [] };
  const cab = t.encabezado;
  const col = (...nombres: RegExp[]) => cab.findIndex((c) => nombres.some((n) => n.test(c)));
  const iPuesto = col(/^Rk\.?$/i, /^Pos\.?$/i);
  const iNo = col(/^No\.?\s*Ini\.?$/i, /^SNo\.?$/i, /^No\.?$/i);
  const iNombre = col(/^Nombre$/i, /^Name$/i);
  const iFed = col(/^FED$/i);
  // El Metropolitano 2026 titula «FIDE» la columna del Elo internacional. Va de
  // último, y solo vale un número que pueda ser un Elo (no un ID FIDE).
  let iElo = col(/^Elo[NI]?$/i, /^Rtg$/i);
  if (iElo < 0) iElo = col(/^FIDE$/i);
  const iGrupo = col(/^Gr\.?$/i, /^Grupo$/i, /^Group$/i);
  let iPuntos = col(/^Pts\.?$/i, /^Ptos\.?$/i, /^Puntos$/i);
  if (iPuntos < 0) iPuntos = col(/^(?:Des|TB)\s*1$/i);
  const jugadores = t.datos.slice(0, MAX_JUGADORES).map((c) => {
    const v = c.map(texto);
    return {
      puesto: Number(iPuesto >= 0 ? v[iPuesto] : 0) || 0,
      no: Number(iNo >= 0 ? v[iNo] : 0) || 0,
      titulo: iNombre > 0 && !cab[iNombre - 1] ? v[iNombre - 1] || "" : "",
      nombre: iNombre >= 0 ? v[iNombre] || "" : "",
      fed: iFed >= 0 ? v[iFed] || bandera(c[iFed] || "") : "",
      elo: eloDe(iElo >= 0 ? v[iElo] : ""),
      grupo: iGrupo >= 0 ? v[iGrupo] || "" : "",
      puntos: iPuntos >= 0 ? puntos(v[iPuntos] || "") : "",
    };
  }).filter((j) => j.nombre && j.no);
  return { ronda, rondas, jugadores };
}

// El pareo de la ronda en juego. La página trae TODAS las rondas ya armadas,
// de la última a la primera: chess-results publica temprano las siguientes
// con solo los que pidieron no jugar («sin emparejar», sin rival). Se queda
// con la de número más alto que tiene al menos una partida de verdad (o un
// bye), y de ella saca las filas «sin emparejar». Pasó el 2/11/2026: la ronda 3
// ya estaba con un solo «sin emparejar», y el título «1. Ronda el …» (el
// número antes de la palabra) no se leía: la página creyó que no había pareo.
export function leerRonda(html: string) {
  let mejor: { ronda: number; mesas: Mesa[] } | null = null;
  let resto = html, corrido = 0;
  for (let i = 0; i < 40; i++) {
    const r = leerUnaRonda(resto, html.slice(0, corrido));
    if (!r) break;
    if (r.mesas.some((m) => m.negras || m.resultado === "bye") && (!mejor || r.ronda > mejor.ronda)) mejor = { ronda: r.ronda, mesas: r.mesas };
    corrido += r.fin;
    resto = html.slice(corrido);
  }
  return mejor || { ronda: leerUnaRonda(html, "")?.ronda || 0, mesas: [] as Mesa[] };
}

export function leerUnaRonda(html: string, previo: string) {
  const t = tablaCRs1(html);
  if (!t) return null;
  const fin = html.indexOf("</table>", t.antes.length) + 8;
  const ronda = rondaDelTitulo(previo + t.antes, "h3");
  const vacia = { ronda, mesas: [] as Mesa[] };
  if (!t.encabezado) return { ...vacia, fin, vacia };
  const cab = t.encabezado;
  const iB = cab.findIndex((c) => /^(White|Blancas)$/i.test(c));
  const iN = cab.findIndex((c) => /^(Black|Negras)$/i.test(c));
  const iMesa = cab.findIndex((c) => /^(M\.|Mesa|Bo\.)$/i.test(c));
  const iRes = cab.findIndex((c) => /^(Resultado|Result)$/i.test(c));
  if (iB < 0 || iN < 0 || iRes < 0) return { ...vacia, fin, vacia };
  const mesas = t.datos.map((c) => {
    const v = c.map(texto);
    // «sin emparejar» / «not paired»: pidió no jugar esa ronda; no es una mesa.
    if (v.some((x) => /^(sin emparejar|not paired)$/i.test(x || ""))) return null;
    const bye = /^bye$/i.test(v[iN] || "") || /^bye$/i.test(v[iN - 1] || "");
    // Una fila con bye tiene una celda de menos (el resultado ocupa dos): las
    // negras se buscan por el texto «bye», no por la posición.
    return {
      mesa: Number(v[iMesa >= 0 ? iMesa : 0]) || 0,
      blancas: { no: Number(v[1]) || 0, titulo: v[iB - 1] || "", nombre: v[iB] || "" },
      negras: bye ? null : { no: Number(v[v.length - 1]) || 0, titulo: v[iN - 1] || "", nombre: v[iN] || "" },
      resultado: bye ? "bye" : (v[iRes] || "").replace(/\s+/g, " "),
    };
  }).filter((m): m is Mesa => !!m && !!m.blancas.nombre);
  return { ronda, mesas, fin, vacia };
}

// Todas las rondas ya armadas de la página de pareos (art=2 trae todas, de la
// última a la primera), cada una con sus mesas, de la primera a la última. Las
// que solo tienen «sin emparejar» (las siguientes, publicadas temprano) no
// se cuentan.
export function leerRondas(html: string): { ronda: number; mesas: Mesa[] }[] {
  const out: { ronda: number; mesas: Mesa[] }[] = [];
  let resto = html, corrido = 0;
  for (let i = 0; i < 40; i++) {
    const r = leerUnaRonda(resto, html.slice(0, corrido));
    if (!r) break;
    if (r.ronda && r.mesas.some((m) => m.negras || m.resultado === "bye") && !out.some((x) => x.ronda === r.ronda)) out.push({ ronda: r.ronda, mesas: r.mesas });
    corrido += r.fin;
    resto = html.slice(corrido);
  }
  return out.sort((a, b) => a.ronda - b.ronda);
}
