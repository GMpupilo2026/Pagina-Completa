/* Cargar un grupo del Metropolitano 2026 desde una hoja de Excel (pedido del
 * dueño, 29/11/2026): el delegado con 10 o 15 personas baja la plantilla, la
 * llena (una persona por fila) y la sube; el formulario arma una tarjeta por
 * fila y busca a cada una en FIDE. La foto de cada una se agrega después en su
 * tarjeta (una hoja no trae fotos), y lo de viaje, hospedaje y alimentación se
 * copia del delegado, como al agregar a mano.
 *
 * La hoja la escribe js/tabla-excel.js y la lee js/reporte-excel.js (.xlsx o
 * .csv), los dos sin librería. Aquí solo va qué columnas tiene y cómo se lee
 * cada celda; no toca la página, así que se prueba en Node.
 *
 *   MetroPlantilla.COLUMNAS               → los encabezados, en orden
 *   MetroPlantilla.hojas(max)             → [{ nombre, filas, listas }] para TablaExcel.bajar
 *   MetroPlantilla.leerFilas(filas, max)  → { delegado, personas: [...], errores: ["Fila 3: …"] }
 *
 * Desde el 5/12/2026 (pedido del dueño) se elige en vez de escribir: Rol,
 * Sexo, Torneo clásico, Blitz y Hospedaje son listas desplegables, y el Blitz
 * ya viene en «No» (se cambia si lo juega). La primera fila es la del
 * DELEGADO, obligatoria: al subir la hoja, la página pregunta si además juega,
 * entrena o arbitra. Una fila sin nombre, apellidos, ID FIDE, fecha ni
 * documento no es nadie (solo trae lo que la plantilla puso de fábrica) y se
 * salta. `delegado` es la fila del delegado (o null) y no va en `personas`.
 * Cada persona: { fila, rol, nombre, apellidos, fide_id, nacimiento (AAAA-MM-DD),
 * sexo ("f"/"m"), clasico ("A"/"B"/"U14"/"" = ninguno, o undefined), blitz,
 * documento, correo, telefono, hospedaje } (lo que la hoja no dice, undefined). */
(function (G) {
  "use strict";
  const COLUMNAS = ["Rol", "Nombre", "Apellidos", "ID FIDE", "Fecha de nacimiento", "Sexo", "Torneo clásico", "Blitz", "Número de documento", "Correo", "Teléfono", "Hospedaje"];
  const CLAVE = { rol: "rol", nombre: "nombre", nombres: "nombre", apellidos: "apellidos", apellido: "apellidos", "id fide": "fide_id", fide: "fide_id",
    "fecha de nacimiento": "nacimiento", nacimiento: "nacimiento", sexo: "sexo", "torneo clasico": "clasico", clasico: "clasico", blitz: "blitz",
    "numero de documento": "documento", documento: "documento", cedula: "documento", pasaporte: "documento", correo: "correo", "correo electronico": "correo",
    telefono: "telefono", celular: "telefono", hospedaje: "hospedaje" };
  const norm = (s) => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const ROLES = { jugador: "jugador", jugadora: "jugador", entrenador: "entrenador", entrenadora: "entrenador", arbitro: "arbitro", arbitra: "arbitro",
    acompanante: "acompanante", acompanantes: "acompanante", delegado: "delegado", delegada: "delegado", encargado: "delegado", encargada: "delegado" };
  // Lo que se elige en cada lista (las columnas cuentan desde 0, como COLUMNAS).
  const LISTAS = [
    { columna: 0, valores: ["Delegado", "Jugador", "Entrenador", "Árbitro", "Acompañante"] },
    { columna: 5, valores: ["Mujer", "Hombre"] },
    { columna: 6, valores: ["A", "B", "U14", "Ninguno"] },
    { columna: 7, valores: ["Sí", "No"] },
    { columna: 11, valores: ["Sí", "No"] },
  ];
  const FILAS_PLANTILLA = 80;   // R.MAX_GRUPO: el delegado y 79 personas más
  const SI = new Set(["si", "s", "x", "1", "true", "verdadero", "yes"]), NO = new Set(["no", "n", "0", "false", "falso"]);

  function hojas(max) {
    const n = Math.max(2, Number(max) || FILAS_PLANTILLA);
    const vacia = (rol, blitz) => COLUMNAS.map((_, i) => (i === 0 ? rol : i === 7 ? blitz : ""));
    // La fila 2 es la del delegado; las demás ya traen «Jugador» y el Blitz en «No».
    const filas = [COLUMNAS, vacia("Delegado", "No")];
    for (let i = 2; i < n; i++) filas.push(vacia("Jugador", "No"));
    return [
      { nombre: "Personas", filas, listas: LISTAS.map((l) => Object.assign({ desde: 2, hasta: n }, l)) },
      { nombre: "Cómo llenarla", filas: [["Columna", "Qué va"],
        ["La primera fila", "Es la del DELEGADO o encargado del grupo, y es obligatoria: su nombre, apellidos, teléfono y correo (es el contacto del grupo y, en una emergencia, a quien se llama). Al subir la hoja se pregunta si además juega, entrena o arbitra."],
        ["Rol", "Se elige de la lista: Jugador, Entrenador, Árbitro o Acompañante. Ya viene en Jugador."],
        ["Nombre y Apellidos", "Como en el documento de identidad. Obligatorios."],
        ["ID FIDE", "El número, si tiene (con él se cargan el nombre y el Elo, y al subir la hoja se revisa que sea de esa persona). Si no, se busca por el nombre."],
        ["Fecha de nacimiento", "DD/MM/AAAA, por ejemplo 07/03/2012."],
        ["Sexo", "Se elige de la lista: Mujer u Hombre."],
        ["Torneo clásico", "Se elige de la lista: A, B, U14 o Ninguno (solo jugadores). Al subir la hoja se revisa que le corresponda por su Elo y su edad."],
        ["Blitz", "Viene en No: cámbialo a Sí si lo juega (solo jugadores)."],
        ["Número de documento", "Cédula, DIMEX o pasaporte. A quien viene de otro país en el grupo no se le pide."],
        ["Correo y Teléfono", "Obligatorios para el delegado; opcionales para los demás: el delegado es el contacto del grupo."],
        ["Hospedaje", "Se elige de la lista: Sí o No (vacío: lo mismo que el delegado)."],
        ["Al subirla", "Se revisa a cada persona: que el ID FIDE sea suyo, que el torneo le corresponda y, si juega por Costa Rica, si tiene la licencia de la FCA (sin ella se suma la licencia de un torneo, ₡5 000)."],
        ["La foto", "No va en la hoja: se agrega en la tarjeta de cada persona después de subirla."]] },
    ];
  }

  // «07/03/2012», «7-3-2012» o «2012-03-07» → «2012-03-07»; null si no es una fecha.
  // También el número con que Excel guarda una fecha (41135 = 14/08/2012), por
  // si la celda llega sin su formato de fecha: cinco cifras en la columna de
  // la fecha de nacimiento no pueden ser otra cosa (de 1927 a 2064).
  function fecha(t) {
    const s = String(t || "").trim();
    if (/^\d{5}$/.test(s)) {
      const x = new Date((Number(s) - 25569) * 86400000); // un día de calendario contado en UTC, sin hora
      return x.getUTCFullYear() + "-" + String(x.getUTCMonth() + 1).padStart(2, "0") + "-" + String(x.getUTCDate()).padStart(2, "0");
    }
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    let a, me, d;
    if (m) [a, me, d] = [m[1], m[2], m[3]];
    else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s))) [d, me, a] = [m[1], m[2], m[3]];
    else return null;
    const iso = a + "-" + String(me).padStart(2, "0") + "-" + String(d).padStart(2, "0");
    const x = new Date(iso + "T12:00:00Z");
    return isNaN(x) || x.getUTCMonth() + 1 !== Number(me) || x.getUTCDate() !== Number(d) ? null : iso;
  }

  function leerFilas(filas, max) {
    const errores = [], personas = [];
    let delegado = null;
    if (!Array.isArray(filas) || !filas.length) return { delegado, personas, errores: ["La hoja está vacía: baja la plantilla y llénala."] };
    const enc = filas[0].map((x) => CLAVE[norm(x)] || null);
    if (!enc.includes("nombre") || !enc.includes("apellidos")) return { delegado, personas, errores: ["La hoja no tiene las columnas «Nombre» y «Apellidos»: usa la plantilla."] };
    for (let i = 1; i < filas.length; i++) {
      const fila = filas[i] || [];
      if (fila.every((x) => !String(x == null ? "" : x).trim())) continue;
      const n = i + 1, malo = [];
      const val = (clave) => { const j = enc.indexOf(clave); return j < 0 ? "" : String(fila[j] == null ? "" : fila[j]).trim(); };
      // Solo lo que la plantilla trae de fábrica (el rol, el Blitz en «No»): no es nadie.
      if (!["nombre", "apellidos", "fide_id", "nacimiento", "documento"].some((x) => val(x))) continue;
      const p = { fila: n };
      const rol = norm(val("rol"));
      p.rol = rol ? ROLES[rol.replace(/[^a-z]/g, "")] : "jugador";
      if (!p.rol) { malo.push("el rol «" + val("rol") + "» no se reconoce (Jugador, Entrenador, Árbitro o Acompañante)"); p.rol = "jugador"; }
      p.nombre = val("nombre"); p.apellidos = val("apellidos");
      if (!p.nombre || !p.apellidos) malo.push("faltan el nombre o los apellidos");
      const fide = val("fide_id").replace(/\D+/g, "");
      if (fide) p.fide_id = fide;
      const nac = val("nacimiento");
      if (nac) { p.nacimiento = fecha(nac) || undefined; if (!p.nacimiento) malo.push("la fecha de nacimiento «" + nac + "» no se entiende (DD/MM/AAAA)"); }
      const sexo = norm(val("sexo"));
      if (sexo) { p.sexo = /^(f|femenino|mujer)$/.test(sexo) ? "f" : /^(m|masculino|hombre)$/.test(sexo) ? "m" : undefined; if (!p.sexo) malo.push("el sexo «" + val("sexo") + "» no se entiende (F o M)"); }
      const cl = norm(val("clasico")).replace(/^metropolitano /, "");
      if (cl) { p.clasico = cl === "a" ? "A" : cl === "b" ? "B" : cl === "u14" ? "U14" : /^(ninguno|no|-)$/.test(cl) ? "" : undefined; if (p.clasico === undefined) malo.push("el torneo clásico «" + val("clasico") + "» no se entiende (A, B, U14 o Ninguno)"); }
      const bl = norm(val("blitz"));
      if (bl) { p.blitz = SI.has(bl) ? true : NO.has(bl) ? false : undefined; if (p.blitz === undefined) malo.push("el blitz «" + val("blitz") + "» no se entiende (Sí o No)"); }
      const ho = norm(val("hospedaje"));
      if (ho) { p.hospedaje = SI.has(ho) ? true : NO.has(ho) ? false : undefined; if (p.hospedaje === undefined) malo.push("el hospedaje «" + val("hospedaje") + "» no se entiende (Sí o No)"); }
      ["documento", "correo", "telefono"].forEach((k) => { const x = val(k); if (x) p[k] = x; });
      // El delegado es el contacto del grupo: su teléfono y su correo no son opcionales.
      if (p.rol === "delegado" && (!p.telefono || !p.correo)) malo.push("al delegado le " + (!p.telefono && !p.correo ? "faltan el teléfono y el correo" : !p.telefono ? "falta el teléfono" : "falta el correo"));
      if (malo.length) errores.push("Fila " + n + (p.nombre || p.apellidos ? " (" + [p.nombre, p.apellidos].filter(Boolean).join(" ") + ")" : "") + ": " + malo.join("; ") + ".");
      if (!(p.nombre || p.apellidos)) continue;
      if (p.rol !== "delegado") personas.push(p);
      else if (!delegado) delegado = p;
      else errores.push("La fila " + n + " también dice «Delegado»: el grupo lleva uno solo (el de la fila " + delegado.fila + "). Esa fila no se carga.");
    }
    if (max && personas.length > max) { errores.push("La hoja trae " + personas.length + " personas y un grupo lleva hasta " + max + ": se cargan las primeras " + max + "."); personas.length = max; }
    if (!personas.length && !delegado && !errores.length) errores.push("La hoja no trae ninguna persona: llena una fila por persona debajo de los encabezados.");
    return { delegado, personas, errores };
  }

  const api = { COLUMNAS, LISTAS, hojas, leerFilas, fecha };
  if (typeof window !== "undefined") window.MetroPlantilla = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
