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
export type Descanso = { id: string; ronda: number; codigo: string; nombre: string; nombres: string[]; cargado_en: string | null; confirmado_en?: string | null };
export type Fija = { clave: string; jugador: string; mesa: number };
export type Tiempo = { ronda: number; publicada_en: string; publicada_exacta: boolean; completa_en: string | null; completa_exacta: boolean; vista: string };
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

const BLANCAS = /^(white|blancas)$/i, NEGRAS = /^(black|negras)$/i;
const ES_BYE = /^(bye|spielfrei|freilos|exent[oa])$/i;

// La página de emparejamientos de chess-results (art=2). Las columnas se buscan por el encabezado y no por los enlaces de cada
// jugador (`snr=`, como hace pareos-publicos.ts): chess-results los quita cuando el torneo terminó hace unos días.
// Sin tabla, null (esa ronda todavía no tiene emparejamiento). Con una tabla que no se entiende, un error: nunca «no hay».
// `sinRival` es el de inscritos-fed.ts. Donde iría el rival de quien no juega dice «bye» (el descanso que asigna el pareo) o «sin emparejar» (retirado o sacado).
export function leerRonda(html: string, ronda: number, sinRival: (nombre: unknown) => boolean): Ronda | null {
  const i = html.indexOf('class="CRs1"');
  if (i < 0) return null;
  const [encabezado, ...filas] = (html.slice(i, html.indexOf("</table>", i)).match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []).map(celdasDe);
  const col = (r: RegExp) => (encabezado ?? []).findIndex((c) => r.test(c));
  const iB = col(BLANCAS), iN = col(NEGRAS), iR = col(/^(resultado|result)$/i);
  if (iB < 0 || iN < 0 || iR < 0) throw new Error("chess-results cambió la tabla de emparejamientos");
  const out: Ronda = { ronda, partidas: [], libres: [] };
  for (const c of filas) {
    const mesa = Number(c[0]), blancas = c[iB] ?? "", negras = c[iN] ?? "";
    if (!Number.isInteger(mesa) || mesa < 1 || !blancas) continue;
    if (sinRival(negras)) out.libres.push({ nombre: blancas, tipo: ES_BYE.test(negras) ? "bye" : "sin" });
    else out.partidas.push({ mesa, blancas, negras, resultado: /^(1|0|½|1\/2|\+|-)\s*-\s*(1|0|½|1\/2|\+|-)$/.test(c[iR] ?? "") ? c[iR] : "" });
  }
  return out;
}

// El emparejamiento ANTES de publicarlo, como sale de Swiss-Manager. Dos formas:
//   - el archivo TRF de la FIDE (líneas «001»; las columnas las fija el formato: rival, color y resultado de la ronda r desde la
//     92 + 10·(r−1)). No trae el número de mesa: van con mesa 0;
//   - la tabla copiada y pegada (de Swiss-Manager o de Excel, con tabuladores o «;»), con su fila de títulos.
// Lo que no se entiende es un error con lo que hay que hacer: nunca un borrador vacío «sin problemas».
export function leerBorrador(texto: string, ronda: number, sinRival: (nombre: unknown) => boolean): Ronda {
  const lineas = String(texto ?? "").replace(/^\ufeff/, "").split(/\r\n|\r|\n/);
  const out: Ronda = { ronda, partidas: [], libres: [] };
  const trf = lineas.filter((l) => /^001 /.test(l));
  if (trf.length) {
    const i = 91 + (ronda - 1) * 10;
    const gente = new Map(trf.map((l) => [Number(l.slice(4, 8)), { nombre: l.slice(14, 47).trim(), rival: Number(l.slice(i, i + 4)) || 0, color: l.slice(i + 5, i + 6), res: l.slice(i + 7, i + 8) }]));
    if (![...gente.values()].some((g) => g.rival)) throw new Error("Ese archivo no trae el emparejamiento de la ronda " + ronda + ". Haz el pareo en Swiss-Manager y expórtalo otra vez.");
    for (const [n, g] of gente) {
      const rival = gente.get(g.rival);
      if (!g.rival) out.libres.push({ nombre: g.nombre, tipo: g.res === "U" ? "bye" : "sin" });
      else if (!rival || rival.rival !== n) throw new Error("En ese archivo, " + g.nombre + " no coincide con su rival. Expórtalo otra vez.");
      else if (g.color === "w") out.partidas.push({ mesa: 0, blancas: g.nombre, negras: rival.nombre, resultado: "" });
    }
    return out;
  }
  const filas = lineas.map((l) => l.split(l.includes("\t") ? "\t" : ";").map((c) => c.replace(/^"|"$/g, "").replace(/\s+/g, " ").trim()));
  let iB = -1, iN = -1;
  const e = filas.findIndex((c) => {
    iB = c.findIndex((x) => BLANCAS.test(x)); iN = c.findIndex((x) => NEGRAS.test(x));
    if (iB >= 0 && iN >= 0) return true;
    // Algunas listas ponen «Nombre» dos veces: primero blancas y después negras.
    const dos = c.map((x, k) => (/^(name|nombre|jugador)$/i.test(x) ? k : -1)).filter((k) => k >= 0);
    if (dos.length !== 2) return false;
    [iB, iN] = dos; return true;
  });
  if (e < 0) throw new Error("No encontré las columnas «Blancas» y «Negras». Copia la tabla completa, con su fila de títulos.");
  const iM = filas[e].findIndex((x) => /^(m|bo|br|mesa|tablero|board|table)\.?$/i.test(x));
  for (const c of filas.slice(e + 1)) {
    const blancas = c[iB] ?? "", negras = c[iN] ?? "", mesa = iM < 0 ? 0 : Number(c[iM]);
    if (!blancas || (iM >= 0 && !(Number.isInteger(mesa) && mesa > 0))) continue;
    if (sinRival(negras) || !claveNombre(negras)) out.libres.push({ nombre: blancas, tipo: ES_BYE.test(negras) ? "bye" : "sin" });
    else out.partidas.push({ mesa, blancas, negras, resultado: "" });
  }
  if (!out.partidas.length) throw new Error("La tabla no trae ninguna partida. Copia también las filas de los jugadores.");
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

export function analizar(e: { rondas: Ronda[]; total: number | null; registro: Anotado[]; ausentes: Ausente[]; descansos: Descanso[]; decisiones: Decision[]; fijas?: Fija[] }) {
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

  // ---- quien descansó o quedó fuera SOLO de la última ronda: hay que volver a incluirlo. «sigue» con su hecho = ya está incluido.
  const jugaron = new Set((ultima?.partidas ?? []).flatMap((p) => [claveNombre(p.blancas), claveNombre(p.negras)]));
  const siguenFuera = siguiente ? fuera(siguiente) : new Map();
  const regresos = !siguiente || !ultima ? [] : [...fuera(actual).values()].filter((x) => !siguenFuera.has(x.clave) && !jugaron.has(x.clave))
    .map((x) => { const d = decididos.get(x.clave); return { jugador: x.jugador, clave: x.clave, motivo: x.motivo, hecho: d?.decision === "sigue" && !!d.hecho_en }; }).sort((a, b) => a.jugador.localeCompare(b.jugador, "es"));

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
    for (const f of e.fijas ?? []) {
      const p = ultima.partidas.find((x) => x.mesa > 0 && [claveNombre(x.blancas), claveNombre(x.negras)].includes(f.clave));
      if (p && p.mesa !== f.mesa) revision.push({ nivel: "mal", mesa: p.mesa, texto: f.jugador + " tiene fija la mesa " + f.mesa + " y salió en la " + p.mesa + "." });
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
  const sinCargar = noEmparejar.filter((x) => !x.hecho), sinVolver = regresos.filter((x) => !x.hecho);
  const pasos = siguiente == null ? [] : [
    { ok: !faltan.length, texto: faltan.length ? "Faltan resultados: " + faltan.length : "Todos los resultados están puestos" },
    { ok: !noCoinciden.length, texto: noCoinciden.length ? "Resultados que no coinciden con lo que anotó el árbitro: " + noCoinciden.length : "Ningún resultado contradice lo que anotó el árbitro" },
    { ok: !sinDecidir.length, texto: sinDecidir.length ? "Ausentes por decidir: " + sinDecidir.length : "Los ausentes ya están decididos" },
    { ok: !sinCargar.length, texto: sinCargar.length ? "Jugadores por sacar en Swiss-Manager: " + sinCargar.length : "Nadie pendiente de sacar en Swiss-Manager" },
    ...(regresos.length ? [{ ok: !sinVolver.length, texto: sinVolver.length ? "Jugadores por volver a incluir en Swiss-Manager: " + sinVolver.length : "Quienes vuelven ya están incluidos" }] : []),
  ];
  for (const x of revision) if (!x.mesa) x.mesa = null; // un TRF no trae la mesa
  return { actual, siguiente, resultados, faltan, noCoinciden, descansos, porDecidir, noEmparejar, regresos, revision, pasos, listo: pasos.length > 0 && pasos.every((p) => p.ok), jugadores: lista.sort((a, b) => a.localeCompare(b, "es")) };
}

// El borrador contra lo que ya se sabe: la misma revisión de una ronda publicada, y además quién falta o sobra.
export function revisarBorrador(e: Parameters<typeof analizar>[0], borrador: Ronda) {
  const antes = analizar(e), conocidos = new Set(antes.jugadores.map(claveNombre));
  const nombres = [...borrador.partidas.flatMap((p) => [p.blancas, p.negras]), ...borrador.libres.map((l) => l.nombre)];
  const claves = new Set(nombres.map(claveNombre)), nuevos = nombres.filter((n) => !conocidos.has(claveNombre(n)));
  if (conocidos.size && nuevos.length > nombres.length / 2) throw new Error("Casi ningún jugador de esa lista está en este torneo. ¿Es la de otro?");
  const d = analizar({ ...e, total: null, registro: [], ausentes: [], rondas: [...e.rondas.filter((r) => r.ronda < borrador.ronda), borrador] });
  const revision = [...d.revision], fuera = new Set(antes.noEmparejar.map((x) => x.clave));
  // Quien ya venía sin emparejar en la ronda anterior (un retirado que no se anotó aquí) no se vuelve a nombrar.
  const ultima = e.rondas.find((r) => r.ronda === antes.actual), yaFuera = new Set((ultima?.libres ?? []).filter((l) => l.tipo === "sin").map((l) => claveNombre(l.nombre)));
  const vuelven = new Set(antes.regresos.map((x) => x.clave));
  for (const n of antes.jugadores) {
    const k = claveNombre(n);
    if (claves.has(k) || fuera.has(k) || (yaFuera.has(k) && !vuelven.has(k))) continue;
    revision.push({ nivel: "mal", mesa: null, texto: n + (vuelven.has(k) ? " vuelve en esta ronda y no está en el pareo." : " no está en el pareo, y aquí no hay un descanso ni una decisión que lo explique.") });
  }
  if (conocidos.size) for (const n of nuevos) revision.push({ nivel: "aviso", mesa: null, texto: n + " no había salido en ninguna ronda: ¿entró tarde o cambió su nombre?" });
  return { ronda: borrador.ronda, partidas: borrador.partidas.length, libres: borrador.libres.length, conMesas: borrador.partidas.some((p) => p.mesa > 0), revision };
}

// Cuándo salió la ronda y cuándo quedó completa. La hora es exacta solo si se venía mirando (menos de 5 minutos entre dos vistas).
const SEGUIDO = 5 * 60_000;
export function anotarTiempo(filas: Tiempo[], ronda: number, completa: boolean, ahora: string): Tiempo | null {
  const seguido = (t?: Tiempo) => !!t && Date.parse(ahora) - Date.parse(t.vista) < SEGUIDO;
  const yo = filas.find((t) => t.ronda === ronda);
  if (!yo) return { ronda, publicada_en: ahora, publicada_exacta: seguido(filas.find((t) => t.ronda === ronda - 1)), completa_en: completa ? ahora : null, completa_exacta: false, vista: ahora };
  const cambio = completa !== !!yo.completa_en;
  if (!cambio && Date.parse(ahora) - Date.parse(yo.vista) < 45_000) return null; // nada que guardar
  return { ...yo, vista: ahora, ...(cambio ? { completa_en: completa ? ahora : null, completa_exacta: completa && seguido(yo) } : {}) };
}

// Qué avisarle al celular. La clave dice «este aviso ya se mandó»; lo pendiente se vuelve a avisar cuando queda listo.
export function avisosDe(a: ReturnType<typeof analizar>, torneo: string, completaEn: string | null): { clave: string; titulo: string; cuerpo: string }[] {
  if (!a.actual || a.siguiente == null) return [];
  const out: { clave: string; titulo: string; cuerpo: string }[] = [];
  const mesas = a.resultados[a.resultados.length - 1].mesas.length;
  if (a.faltan.length === 1 && mesas >= 3) {
    const m = a.faltan[0];
    out.push({ clave: "falta|" + a.actual, titulo: "Falta una sola mesa", cuerpo: torneo + ", ronda " + m.ronda + ": falta la mesa " + m.mesa + " (" + m.blancas + " y " + m.negras + ")." });
  } else if (!a.faltan.length) {
    if (a.listo) out.push({ clave: "listo|" + a.siguiente, titulo: "Ya puedes emparejar", cuerpo: torneo + ": la ronda " + a.siguiente + " está lista para el pareo." });
    else out.push({ clave: "pendiente|" + a.siguiente, titulo: "Terminó la ronda " + a.actual, cuerpo: torneo + ". Antes de emparejar: " + a.pasos.filter((p) => !p.ok).map((p) => p.texto).join(". ") + "." });
  }
  for (const d of a.descansos) if (completaEn && d.ronda === a.siguiente && !d.cargado_en && d.confirmado_en && Date.parse(d.confirmado_en) > Date.parse(completaEn)) {
    out.push({ clave: "descanso|" + d.id, titulo: "Descanso de última hora", cuerpo: torneo + ": " + (d.enTorneo ?? d.nombre) + " no juega la ronda " + d.ronda + "." });
  }
  return out;
}
