// Las cuentas del encargado de pareo (centroamericano-encargado-pareo), sin red ni base: con las rondas de un torneo, lo que
// anotaron los árbitros, las llegadas, los descansos pedidos y lo ya decidido, dice
//   - qué resultados faltan o no coinciden con lo que anotó el árbitro,
//   - quién perdió por incomparecencia y hay que decidir si juega la ronda que sigue,
//   - a quién NO emparejar en la ronda que sigue (descansos + decisiones),
//   - qué está mal en el emparejamiento que ya salió.
// Solo avisa: Swiss-Manager lo maneja una persona. Lo prueba herramientas/verificar-encargado-pareo.js con node.
// Ver «El encargado de pareo» en docs/decisiones/juegos-y-torneos.md.

export type Partida = { mesa: number; blancas: string; negras: string; resultado: string };
export type Libre = { nombre: string; tipo: "bye" | "sin" };
export type Ronda = { ronda: number; partidas: Partida[]; libres: Libre[] };
export type Anotado = { ronda: number; mesa: number; resultado: string; arbitro: string; ocurrio: string };
export type Ausente = { ronda: number; jugador: string };
export type Descanso = { id: string; ronda: number; codigo: string; nombre: string; nombres: string[]; cargado_en: string | null };
export type Decision = { ronda: number; clave: string; jugador: string; decision: string; nota: string; por: string; decidido_en: string; hecho_en: string | null; hecho_por: string | null };

export const claveNombre = (s: unknown): string =>
  String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// «+ - -» (chess-results) → «1f-0f» (el registro de los árbitros). «» = sin resultado.
const RESULTADOS: Record<string, string> = { "1-0": "1-0", "0-1": "0-1", "½-½": "1/2", "1/2-1/2": "1/2", "+--": "1f-0f", "--+": "0f-1f", "---": "0f-0f" };
export const resultadoDe = (t: unknown): string => {
  const s = String(t ?? "").replace(/\s+/g, "");
  return RESULTADOS[s] ?? s;
};

const sinEtiquetas = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&frac12;|&#189;|&#xbd;/gi, "½").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const celdasDe = (fila: string) => (fila.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/g) ?? []).map(sinEtiquetas);

// La página de emparejamientos de chess-results (art=2). Las columnas se buscan por el encabezado y no por los enlaces de cada
// jugador (`snr=`, como hace pareos-publicos.ts): chess-results los quita cuando el torneo terminó hace unos días.
// Sin tabla, null (esa ronda todavía no tiene emparejamiento). Con una tabla que no se entiende, un error: nunca «no hay».
// `sinRival` es el de inscritos-fed.ts. Donde iría el rival de quien no juega dice «bye» (el descanso que asigna el pareo) o «sin emparejar» (retirado o sacado).
export function leerRonda(html: string, ronda: number, sinRival: (nombre: unknown) => boolean): Ronda | null {
  const i = html.indexOf('class="CRs1"');
  if (i < 0) return null;
  const [encabezado, ...filas] = (html.slice(i, html.indexOf("</table>", i)).match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []).map(celdasDe);
  const col = (r: RegExp) => (encabezado ?? []).findIndex((c) => r.test(c));
  const iB = col(/^(white|blancas)$/i), iN = col(/^(black|negras)$/i), iR = col(/^(resultado|result)$/i);
  if (iB < 0 || iN < 0 || iR < 0) throw new Error("chess-results cambió la tabla de emparejamientos");
  const out: Ronda = { ronda, partidas: [], libres: [] };
  for (const c of filas) {
    const mesa = Number(c[0]), blancas = c[iB] ?? "", negras = c[iN] ?? "";
    if (!Number.isInteger(mesa) || mesa < 1 || !blancas) continue;
    if (sinRival(negras)) out.libres.push({ nombre: blancas, tipo: /^(bye|spielfrei|freilos|exent[oa])$/i.test(negras) ? "bye" : "sin" });
    else out.partidas.push({ mesa, blancas, negras, resultado: /^(1|0|½|1\/2|\+|-)\s*-\s*(1|0|½|1\/2|\+|-)$/.test(c[iR] ?? "") ? c[iR] : "" });
  }
  return out;
}

// Un inscrito y su nombre en el torneo: el mismo nombre en cualquier orden o, si no, uno que contenga al otro (dos palabras
// o más) y sea el único. Sin certeza, null: se dice que no se encontró, no se adivina.
export function buscarNombre(nombres: string[], enTorneo: string[]): string | null {
  const palabras = (s: string) => claveNombre(s).split(" ").filter(Boolean);
  const orden = (s: string) => palabras(s).sort().join(" ");
  for (const n of nombres) {
    const hay = enTorneo.filter((x) => orden(x) === orden(n) && orden(n));
    if (hay.length === 1) return hay[0];
  }
  for (const n of nombres) {
    const a = palabras(n);
    const hay = enTorneo.filter((x) => {
      const b = palabras(x);
      const [corto, largo] = a.length <= b.length ? [a, b] : [b, a];
      return corto.length >= 2 && corto.every((p) => largo.includes(p));
    });
    if (hay.length === 1) return hay[0];
  }
  return null;
}

type Historia = { rivales: Map<string, number>; colores: ("b" | "n")[]; ausencias: number[]; ganoSinJugar: number[]; byes: number[] };

// Lo que le pasó a cada jugador en las rondas anteriores a `hasta` (sin incluirla). Una incomparecencia no es una partida
// jugada: no cuenta como rival repetido ni como color.
function historias(rondas: Ronda[], hasta: number): Map<string, Historia> {
  const out = new Map<string, Historia>();
  const de = (n: string) => {
    const k = claveNombre(n);
    if (!out.has(k)) out.set(k, { rivales: new Map(), colores: [], ausencias: [], ganoSinJugar: [], byes: [] });
    return out.get(k)!;
  };
  for (const r of rondas) {
    if (r.ronda >= hasta) continue;
    for (const p of r.partidas) {
      const b = de(p.blancas), n = de(p.negras), res = resultadoDe(p.resultado);
      if (/f/.test(res)) {
        if (res.startsWith("0f")) b.ausencias.push(r.ronda); else b.ganoSinJugar.push(r.ronda);
        if (res.endsWith("0f")) n.ausencias.push(r.ronda); else n.ganoSinJugar.push(r.ronda);
        continue;
      }
      b.rivales.set(claveNombre(p.negras), r.ronda); n.rivales.set(claveNombre(p.blancas), r.ronda);
      b.colores.push("b"); n.colores.push("n");
    }
    for (const l of r.libres) if (l.tipo === "bye") de(l.nombre).byes.push(r.ronda);
  }
  return out;
}

export function analizar(e: { rondas: Ronda[]; total: number | null; registro: Anotado[]; ausentes: Ausente[]; descansos: Descanso[]; decisiones: Decision[] }) {
  const rondas = [...e.rondas].sort((a, b) => a.ronda - b.ronda);
  const ultima = rondas[rondas.length - 1] ?? null;
  const actual = ultima ? ultima.ronda : 0;
  const siguiente = e.total && actual >= e.total ? null : actual + 1;

  // ---- los resultados de todas las rondas, contra lo último que anotó el árbitro en cada mesa
  const anotado = new Map<string, Anotado>();
  for (const a of [...e.registro].sort((x, y) => x.ocurrio.localeCompare(y.ocurrio))) anotado.set(a.ronda + "|" + a.mesa, a);
  const resultados = rondas.map((r) => ({
    ronda: r.ronda,
    mesas: r.partidas.map((p) => {
      const res = resultadoDe(p.resultado), a = anotado.get(r.ronda + "|" + p.mesa);
      const dicho = a && a.resultado !== "borrado" && a.resultado !== "sin resultado" ? a.resultado : "";
      const estado = dicho && res && dicho !== res ? "no-coincide" : !res ? (dicho ? "sin-publicar" : "falta") : /f/.test(res) ? "incomparecencia" : "bien";
      return { mesa: p.mesa, blancas: p.blancas, negras: p.negras, resultado: res, anotado: dicho, arbitro: a ? a.arbitro : "", estado };
    }),
    libres: r.libres,
  }));
  const todas = resultados.flatMap((r) => r.mesas.map((m) => ({ ronda: r.ronda, ...m })));
  const faltan = todas.filter((m) => m.estado === "falta" || m.estado === "sin-publicar");
  const noCoinciden = todas.filter((m) => m.estado === "no-coincide");

  // ---- los nombres del torneo y los descansos pedidos
  const enTorneo = new Map<string, string>();
  for (const r of rondas) {
    for (const p of r.partidas) { enTorneo.set(claveNombre(p.blancas), p.blancas); enTorneo.set(claveNombre(p.negras), p.negras); }
    for (const l of r.libres) enTorneo.set(claveNombre(l.nombre), l.nombre);
  }
  const lista = [...enTorneo.values()];
  const descansos = e.descansos.map((d) => ({ ...d, enTorneo: lista.length ? buscarNombre(d.nombres, lista) : null }))
    .sort((a, b) => a.ronda - b.ronda || a.nombre.localeCompare(b.nombre, "es"));

  // ---- quién no se empareja en una ronda: los descansos, los sacados de esa ronda y los retirados desde antes
  const fuera = (ronda: number) => {
    const out = new Map<string, { jugador: string; motivo: string; tipo: "descanso" | "sacar" | "retirar"; hecho: boolean; descanso?: string; ronda: number; clave: string }>();
    // Lo más reciente manda: «sigue» en una ronda deshace el retiro de una anterior.
    const porJugador = new Map<string, Decision>();
    for (const d of [...e.decisiones].sort((a, b) => a.ronda - b.ronda)) {
      if (d.ronda > ronda || (d.decision === "sacar" && d.ronda !== ronda)) continue;
      porJugador.set(d.clave, d);
    }
    for (const [clave, d] of porJugador) {
      if (d.decision === "sigue") continue;
      out.set(clave, { jugador: d.jugador, tipo: d.decision === "retirar" ? "retirar" : "sacar", hecho: !!d.hecho_en, ronda: d.ronda, clave,
        motivo: (d.decision === "retirar" ? "Retirado del torneo desde la ronda " + d.ronda : "Sacado de la ronda " + d.ronda) + (d.nota ? ": " + d.nota : "") });
    }
    for (const d of descansos) {
      const clave = claveNombre(d.enTorneo ?? d.nombre);
      if (d.ronda !== ronda || out.has(clave)) continue;
      out.set(clave, { jugador: d.enTorneo ?? d.nombre, tipo: "descanso", hecho: !!d.cargado_en, descanso: d.id, ronda, clave, motivo: "Pidió descanso (" + d.codigo + ")" });
    }
    return out;
  };

  // ---- por decidir: quien perdió por incomparecencia en la última ronda, y quien todavía no ha llegado
  const antes = historias(rondas, actual);
  const decididos = new Map(e.decisiones.filter((d) => d.ronda === siguiente).map((d) => [d.clave, d]));
  const retirados = siguiente ? new Set([...fuera(siguiente)].filter(([, x]) => x.tipo === "retirar" && x.ronda < siguiente).map(([k]) => k)) : new Set<string>();
  const porDecidir: { jugador: string; clave: string; mesa: number; seguro: boolean; ausencias: number[]; descansa: boolean; decision: Decision | null }[] = [];
  if (ultima && siguiente) {
    const noLlego = new Set(e.ausentes.filter((a) => a.ronda === actual).map((a) => claveNombre(a.jugador)));
    for (const p of ultima.partidas) {
      const res = resultadoDe(p.resultado);
      for (const [nombre, perdio] of [[p.blancas, res.startsWith("0f")], [p.negras, res.endsWith("0f")]] as [string, boolean][]) {
        const clave = claveNombre(nombre);
        if (retirados.has(clave) || !(perdio || (!res && noLlego.has(clave)))) continue;
        porDecidir.push({ jugador: nombre, clave, mesa: p.mesa, seguro: perdio, ausencias: antes.get(clave)?.ausencias ?? [],
          descansa: descansos.some((d) => d.ronda === siguiente && claveNombre(d.enTorneo ?? d.nombre) === clave), decision: decididos.get(clave) ?? null });
      }
    }
  }
  const noEmparejar = siguiente ? [...fuera(siguiente).values()].sort((a, b) => a.jugador.localeCompare(b.jugador, "es")) : [];

  // ---- el emparejamiento que ya salió
  const revision: { nivel: "mal" | "aviso"; mesa: number | null; texto: string }[] = [];
  if (ultima) {
    const no = fuera(actual), h = historias(rondas, actual), vistos = new Map<string, number>();
    for (const p of ultima.partidas) {
      for (const n of [p.blancas, p.negras]) {
        const k = claveNombre(n), x = no.get(k);
        if (x) revision.push({ nivel: "mal", mesa: p.mesa, texto: n + " salió emparejado, y no debía jugar esta ronda. " + x.motivo + "." });
        if (vistos.has(k)) revision.push({ nivel: "mal", mesa: p.mesa, texto: n + " sale en dos mesas: la " + vistos.get(k) + " y la " + p.mesa + "." });
        vistos.set(k, p.mesa);
      }
      const ya = h.get(claveNombre(p.blancas))?.rivales.get(claveNombre(p.negras));
      if (ya) revision.push({ nivel: "mal", mesa: p.mesa, texto: p.blancas + " y " + p.negras + " ya jugaron entre sí en la ronda " + ya + "." });
      if (!/f/.test(resultadoDe(p.resultado))) {
        for (const [n, c] of [[p.blancas, "b"], [p.negras, "n"]] as [string, "b" | "n"][]) {
          const col = [...(h.get(claveNombre(n))?.colores ?? []), c];
          if (col.length >= 3 && col.slice(-3).every((x) => x === c)) {
            revision.push({ nivel: "aviso", mesa: p.mesa, texto: n + " lleva tres partidas seguidas con " + (c === "b" ? "blancas" : "negras") + "." });
          }
        }
      }
    }
    for (const l of ultima.libres) {
      const k = claveNombre(l.nombre), x = h.get(k);
      if (l.tipo === "bye" && x && (x.byes.length || x.ganoSinJugar.length)) {
        revision.push({ nivel: "mal", mesa: null, texto: l.nombre + " recibió el bye, y ya había " + (x.byes.length ? "tenido uno en la ronda " + x.byes.join(", ") : "ganado sin jugar en la ronda " + x.ganoSinJugar.join(", ")) + "." });
      }
      if (l.tipo === "sin" && !no.has(k)) revision.push({ nivel: "aviso", mesa: null, texto: l.nombre + " quedó sin emparejar, y aquí no hay un descanso ni una decisión que lo explique." });
    }
  }

  // ---- ¿se puede hacer el pareo de la que sigue?
  const sinDecidir = porDecidir.filter((x) => !x.decision && !x.descansa);
  const sinCargar = noEmparejar.filter((x) => !x.hecho);
  const pasos = siguiente == null ? [] : [
    { ok: !faltan.length, texto: faltan.length ? "Faltan resultados: " + faltan.length : "Todos los resultados están puestos" },
    { ok: !noCoinciden.length, texto: noCoinciden.length ? "Resultados que no coinciden con lo que anotó el árbitro: " + noCoinciden.length : "Ningún resultado contradice lo que anotó el árbitro" },
    { ok: !sinDecidir.length, texto: sinDecidir.length ? "Ausentes por decidir: " + sinDecidir.length : "Los ausentes ya están decididos" },
    { ok: !sinCargar.length, texto: sinCargar.length ? "Jugadores por sacar en Swiss-Manager: " + sinCargar.length : "Nadie pendiente de sacar en Swiss-Manager" },
  ];
  return { actual, siguiente, resultados, faltan, noCoinciden, descansos, porDecidir, noEmparejar, revision, pasos, listo: pasos.length > 0 && pasos.every((p) => p.ok), jugadores: lista.sort((a, b) => a.localeCompare(b, "es")) };
}
