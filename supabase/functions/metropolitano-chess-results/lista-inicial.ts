// La lista inicial de un torneo individual de chess-results (art=0): una fila
// por jugador con su número inicial, nombre, FIDE-ID, federación, Elo y título.
//
// Las columnas se buscan por el ENCABEZADO, no por la posición: cada torneo
// pone las suyas (con o sin «sexo», «Club/Ciudad», Elo nacional…). Comprobado
// con la del Metropolitano A 2026 (tnr1559854, 9/12/2026): «No.», bandera,
// título, «Nombre», «FIDE-ID», «FED», «FIDE», «sexo», «Club/Ciudad».
//
// Sin nada de Deno al cargarse, para que herramientas/verificar-metropolitano-chess-results.js
// lo pruebe con node. Ver «La lista para el pareo, contra chess-results» en
// docs/decisiones/cuentas-y-formularios.md.

export type Inscrito = { no: number; nombre: string; fideId: string; fed: string; elo: number | null; titulo: string };

const TITULOS = /^(GM|IM|FM|CM|WGM|WIM|WFM|WCM|AGM|AIM|AFM|ACM)$/;

const sinEtiquetas = (s: string) => s.replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

export function listaInicial(html: string): Inscrito[] {
  const out: Inscrito[] = [];
  const i = html.indexOf('class="CRs1"');
  if (i < 0) return out;
  const fin = html.indexOf("</table>", i);
  const tabla = html.slice(i, fin < 0 ? undefined : fin);
  const filas = tabla.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? [];
  let col: Record<string, number> | null = null;
  for (const f of filas) {
    const celdas = (f.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/g) ?? []).map(sinEtiquetas);
    if (!col) {
      const busca = (re: RegExp) => celdas.findIndex((c) => re.test(c));
      const no = busca(/^(no\.?|nr\.?|snr)$/i), nombre = busca(/^(nombre|name|nom)$/i);
      if (no < 0 || nombre < 0) continue;
      col = {
        no, nombre,
        fide: busca(/^(fide-?id|id fide|fideid)$/i),
        fed: busca(/^(fed|federación|federacion)$/i),
        elo: busca(/^(fide|elo|rtg|elo fide|rating)$/i),
      };
      continue;
    }
    const no = Number(celdas[col.no]);
    const nombre = celdas[col.nombre] ?? "";
    if (!Number.isInteger(no) || no < 1 || !nombre) continue;
    const elo = col.elo >= 0 ? Number(celdas[col.elo]) : NaN;
    // El título va en una columna sin nombre antes del nombre.
    const titulo = celdas.slice(0, col.nombre).find((c) => TITULOS.test(c)) ?? "";
    out.push({
      no, nombre,
      fideId: col.fide >= 0 ? (celdas[col.fide] ?? "").replace(/\D+/g, "").replace(/^0+/, "") : "",
      fed: col.fed >= 0 ? (celdas[col.fed] ?? "").toUpperCase() : "",
      elo: Number.isFinite(elo) && elo > 0 ? elo : null,
      titulo,
    });
  }
  return out;
}

// El nombre del torneo, del título de la página («Chess-Results Server Chess-results.com - XLVII Metropolitano…»).
export function nombreDelTorneo(html: string): string {
  const h2 = html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
  return h2 ? sinEtiquetas(h2[1]) : "";
}
