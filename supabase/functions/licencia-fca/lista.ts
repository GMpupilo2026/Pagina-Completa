// Leer, sin red, la lista oficial de la Federación Costarricense de Ajedrez
// (fcacostarica.com/sistema/EloCR_CSV.php): una fila por jugador, separada por
// «;», con su carné, su ID FIDE y si está ACTIVO (SI/NO), que es si tiene la
// licencia (la anualidad) al día. Vive aparte de index.ts para que
// herramientas/verificar-licencia-fca.js lo pruebe con Node, sin Deno.
//
// Las columnas se buscan por el NOMBRE del encabezado, no por la posición: si
// la Federación agrega o mueve una, se sigue leyendo bien; si quita alguna de
// las tres, se dice que la lista cambió (null) en vez de contestar cualquier
// cosa. Un ID FIDE vacío o «0» (hay jugadores solo con carné) no se guarda: sin
// ID FIDE no hay cómo saber quién es en nuestras páginas.

export type Licencia = { activo: boolean; carnet: string };

const norm = (s: string) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z]/g, "");

export function leerLista(csv: string): Map<string, Licencia> | null {
  const lineas = String(csv ?? "").replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lineas.length) return null;
  const enc = lineas[0].split(";").map(norm);
  const iFide = enc.indexOf("FIDEID"), iCarnet = enc.indexOf("CARNET"), iActivo = enc.indexOf("ACTIVO");
  if (iFide < 0 || iCarnet < 0 || iActivo < 0) return null;
  const mapa = new Map<string, Licencia>();
  for (const l of lineas.slice(1)) {
    const c = l.split(";");
    const id = (c[iFide] ?? "").replace(/\D+/g, "").replace(/^0+/, "");
    if (!id) continue;
    mapa.set(id, { activo: norm(c[iActivo] ?? "") === "SI", carnet: (c[iCarnet] ?? "").trim() });
  }
  return mapa.size ? mapa : null;
}

// «attachment; filename="lista-completa-2026_12_01.csv"» → «2026-12-01» (la
// fecha de la lista, que la página muestra); null si no la trae.
export function fechaDe(disposicion: string | null): string | null {
  const m = /(\d{4})_(\d{2})_(\d{2})/.exec(String(disposicion ?? ""));
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}
