// Lo arma herramientas/metropolitano-horarios-ts.js a partir de js/metropolitano-reglas.js:
// no se edita a mano. La primera ronda de cada torneo (hora de Costa Rica) y su nombre.
export const PRIMERA_RONDA: Record<string, { nombre: string; fecha: string; hora: string }> = {
  "A": {
    "nombre": "Ronda 1",
    "fecha": "2026-12-26",
    "hora": "9:00"
  },
  "B": {
    "nombre": "Ronda 1",
    "fecha": "2026-12-26",
    "hora": "10:00"
  },
  "U14": {
    "nombre": "Ronda 1",
    "fecha": "2026-12-27",
    "hora": "9:00"
  },
  "BLITZ": {
    "nombre": "Blitz",
    "fecha": "2026-12-30",
    "hora": "16:00"
  }
};
export const NOMBRE_TORNEO: Record<string, string> = {
  "A": "Metropolitano A",
  "B": "Metropolitano B",
  "U14": "Metropolitano U14",
  "BLITZ": "Metropolitano Blitz"
};
