// La bitácora de los árbitros del encargado de pareo: qué faltó, de quién es la mesa y el texto del aviso.
// Sin red ni base, para poder probarlo solo (herramientas/lib/prueba-encargado-pareo.mjs).
// Ver «La bitácora de los árbitros» en docs/decisiones/juegos-y-torneos.md.

export const FALTAS: Record<string, string> = {
  planilla: "falta la planilla",
  "firma-blancas": "falta la firma de las blancas",
  "firma-negras": "falta la firma de las negras",
  "firma-arbitro": "falta tu firma",
  resultado: "falta el resultado en la planilla",
  ilegible: "la planilla está incompleta o no se lee",
  foto: "falta la foto de las planillas",
  orden: "la mesa quedó sin ordenar",
  otro: "hay algo por corregir",
};
export type Tablet = { id: string; arbitro: string; mesa_desde: number; mesa_hasta: number; vence: string; revocada: boolean };
export type Entrada = {
  id: string; ronda: number | null; mesa: number | null; arbitro: string; asignacion_id: string | null; faltas: string[]; nota: string; por: string;
  creada: string; avisada_en: string | null; aviso_id: string | null; resuelta_en: string | null; resuelta_por: string | null; leido_en?: string | null;
};
export const AVISO = "De pareo: ";
const MAX = 500;

export const mismo = (a: string, b: string) => norma(a) === norma(b);
const norma = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const viva = (t: Tablet, ahora: number) => !t.revocada && Date.parse(t.vence) > ahora;

// La tablet donde se le escribe a un árbitro: la suya de esa fila si sigue sirviendo, o la más nueva con su nombre.
export const tabletDe = (tablets: Tablet[], arbitro: string, asignacion: string | null, ahora: number): Tablet | null =>
  tablets.find((t) => t.id === asignacion && viva(t, ahora)) ?? tablets.find((t) => mismo(t.arbitro, arbitro) && viva(t, ahora)) ?? null;

// De quién es una mesa en una ronda. Las mesas cambian de una ronda a otra, así que manda quien anotó el resultado ESA ronda;
// si nadie lo anotó, la tablet que hoy la tiene. Si la tienen dos árbitros distintos no se adivina: null.
export function arbitroDe(registro: { ronda: number; mesa: number; arbitro: string; ocurrio: string }[], tablets: Tablet[], ronda: number, mesa: number, ahora: number): string | null {
  const suyos = registro.filter((r) => r.ronda === ronda && r.mesa === mesa && r.arbitro.trim()).sort((a, b) => a.ocurrio.localeCompare(b.ocurrio));
  if (suyos.length) return suyos[suyos.length - 1].arbitro.trim();
  const quienes = tablets.filter((t) => viva(t, ahora) && t.mesa_desde <= mesa && t.mesa_hasta >= mesa).map((t) => t.arbitro.trim());
  return quienes.length && quienes.every((q) => mismo(q, quienes[0])) ? quienes[0] : null;
}

export const esPendiente = (e: Entrada) => !e.resuelta_en && e.faltas.length > 0;
const linea = (e: Entrada) => (e.ronda ? "ronda " + e.ronda + (e.mesa ? ", mesa " + e.mesa : "") + ": " : "")
  + (e.faltas.includes("otro") && e.nota ? e.faltas.filter((f) => f !== "otro") : e.faltas).map((f) => FALTAS[f] ?? f).concat(e.nota ? [e.nota] : []).join(", ");

// Los avisos para UN árbitro: un aviso de la tablet aguanta 500 letras, así que se parten sin cortar ninguna mesa.
// Las notas privadas y lo ya entregado no entran nunca, aunque se los pasen.
export function mensajes(entradas: Entrada[]): { texto: string; ids: string[] }[] {
  const FIN = " Tráelo o corrígelo en la mesa de pareo.";
  const orden = entradas.filter(esPendiente).sort((a, b) => (a.ronda ?? 0) - (b.ronda ?? 0) || (a.mesa ?? 0) - (b.mesa ?? 0));
  const out: { lineas: string[]; ids: string[] }[] = [];
  const largo = (ls: string[]) => (AVISO + ls.join("; ") + "." + FIN).length;
  for (const e of orden) {
    // Una sola mesa con todo marcado y la nota al máximo no cabe: se corta la nota, no el final.
    const l = linea(e).replace(/[.\s]+$/, "").slice(0, MAX - largo([""])), u = out[out.length - 1];
    if (u && largo([...u.lineas, l]) <= MAX) { u.lineas.push(l); u.ids.push(e.id); }
    else out.push({ lineas: [l], ids: [e.id] });
  }
  return out.map((x) => ({ texto: (AVISO + x.lineas.join("; ") + "." + FIN), ids: x.ids }));
}

// Todos los árbitros del torneo (los de las tablets, los que anotaron algo y los de la bitácora), con lo que deben.
export function porArbitro(entradas: Entrada[], tablets: Tablet[], registro: { arbitro: string }[], ahora: number) {
  const nombres: string[] = [];
  for (const n of [...tablets.filter((t) => !t.revocada).map((t) => t.arbitro), ...registro.map((r) => r.arbitro), ...entradas.map((e) => e.arbitro)]) {
    if (n.trim() && !nombres.some((x) => mismo(x, n))) nombres.push(n.trim());
  }
  return nombres.sort((a, b) => a.localeCompare(b, "es")).map((nombre) => {
    const suyas = entradas.filter((e) => mismo(e.arbitro, nombre)), vivas = tablets.filter((t) => mismo(t.arbitro, nombre) && viva(t, ahora));
    return { nombre, mesas: vivas.map((t) => [t.mesa_desde, t.mesa_hasta]).sort((a, b) => a[0] - b[0]), tablet: vivas.length > 0,
      pendientes: suyas.filter(esPendiente).length, texto: mensajes(suyas).map((m) => m.texto).join("\n\n"),
      entradas: suyas.map(({ asignacion_id: _a, aviso_id, ...e }) => ({ ...e, por_tablet: !!aviso_id })) };
  });
}
