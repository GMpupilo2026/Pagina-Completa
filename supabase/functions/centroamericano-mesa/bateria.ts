// La batería de la tablet del árbitro (ver «La batería de las tablets de los árbitros» en
// docs/decisiones/juegos-y-torneos.md). La tablet la manda en cada pedido como { nivel, cargando };
// la función la guarda junto con ultimo_uso, para que el principal la vea en la Mesa.
// Funciones puras: las prueba herramientas/verificar-centroamericano-bateria.js.

export type Bateria = { nivel: number; cargando: boolean };
export const BAJA = 20;

// Lo que manda la tablet, solo si tiene la forma justa: un entero de 0 a 100 y un sí o no.
export function leerBateria(x: unknown): Bateria | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const { nivel, cargando } = x as Record<string, unknown>;
  if (typeof nivel !== "number" || !Number.isInteger(nivel) || nivel < 0 || nivel > 100) return null;
  if (typeof cargando !== "boolean") return null;
  return { nivel, cargando };
}

// ¿Se escribe ya, sin esperar la vuelta de 20 s? La primera vez, si se desenchufó o se enchufó, y si
// acaba de bajar a BAJA o menos sin cargador: es justo lo que el principal tiene que ver enseguida.
export function urgente(antes: { bateria?: number | null; cargando?: boolean | null }, b: Bateria): boolean {
  if (antes.bateria == null || antes.cargando == null) return true;
  if (antes.cargando !== b.cargando) return true;
  return !b.cargando && b.nivel <= BAJA && antes.bateria > BAJA;
}
