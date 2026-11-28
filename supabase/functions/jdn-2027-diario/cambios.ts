// Lo que hay que cambiar en jdn_trayectoria con el informe de inscripciones
// 2027 del ICODER, sin red ni base: solo los datos que llegaron. Vive aparte
// de index.ts para que herramientas/verificar-jdn-2027-diario.js lo pruebe
// con Node, sin Deno. Ver la cabecera de index.ts y «Los confirmados 2027 se
// ponen al día solos» en docs/decisiones/juegos-y-torneos.md.

// El CSV del visor de reportes: comas, comillas y fin de línea \r\n.
export function leerCsv(texto) {
  const filas = [];
  for (const linea of String(texto || "").split(/\r?\n/)) {
    if (!linea.trim()) continue;
    const celdas = [];
    let c = "", dentro = false;
    for (let i = 0; i < linea.length; i++) {
      const ch = linea[i];
      if (ch === '"') { if (dentro && linea[i + 1] === '"') { c += '"'; i++; } else dentro = !dentro; }
      else if (ch === "," && !dentro) { celdas.push(c); c = ""; }
      else c += ch;
    }
    celdas.push(c);
    filas.push(celdas.map((x) => x.trim()));
  }
  return filas;
}

// «24/08/2008» → «2008-08-24» (un día de calendario: nunca pasa por Date).
function fechaIso(dmy) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(dmy || "");
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

/* Las filas del informe (InscriptionIBasic) traen etiqueta y valor en pares:
   1 = la agrupación (el comité), 5 = el tipo de inscripción, 7 = la
   categoría, 15 = la identificación, 16 = el nombre, 17 = el nacimiento,
   18 = el estado. Si cambia el orden, las etiquetas de 0, 4, 6, 10…13 ya no
   dicen lo mismo y no se lee nada (mejor nada que cambiar mal la base). */
export function atletasDelInforme(filas) {
  const cuerpo = filas.filter((f) => f.length >= 19 && /^Agrupaci/.test(f[0]) && /^Tipo Inscrip/.test(f[4]) && /^Categor/.test(f[6]) && f[10] === "Identificación");
  return cuerpo.filter((f) => f[5] === "Atleta").map((f) => ({
    ced: f[15].replace(/\s+/g, ""), comite: f[1], categoria: f[7], nombre: f[16], nacimiento: fechaIso(f[17]), estado: f[18],
  })).filter((a) => a.ced && a.comite && a.categoria);
}

export const normalizar = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// «SAUL ADRIAN BARQUERO VENEGAS» → «Saul Adrian Barquero Venegas».
export const tituloNombre = (s) => String(s || "").toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

/* El plan: a quién cambiarle comité, categoría o estado de 2027, a quién
   agregar y a quién quitarle la inscripción de 2027.
   - Una persona se busca por su cédula; si no está, por el mismo nombre (sin
     tildes ni mayúsculas) y una fecha de nacimiento a lo sumo a 3 días de la
     suya, si hay UNA sola persona así, y se le deja la cédula que ya tenía.
     El ICODER a veces escribe mal la cédula (un cero de más) y a la vez corre
     un día el nacimiento. La primera corrida (26/11) tomó así como nuevo a un
     jugador y le quitó la inscripción al de siempre; por eso la tolerancia.
   - El comité se escribe como ya está en la base («León Cortes» del informe
     es «León Cortés»); si es nuevo, como venga.
   - Quitar: quien tenía comité 2027 y ya no sale en el informe. Pero si el
     informe trae muchos menos atletas de los que había (menos del 80 %), no
     se quita a nadie: más probable es que el informe saliera a medias que
     que se hayan ido tantos. */
export function planear({ informe, base, comitesConocidos }) {
  const porCed = new Map(base.map((b) => [String(b.identificacion), b]));
  const porNombre = new Map();
  for (const b of base) {
    if (!b.nacimiento) continue;
    const k = normalizar(b.nombre);
    if (!porNombre.has(k)) porNombre.set(k, []);
    porNombre.get(k).push(b);
  }
  // Días entre dos fechas AAAA-MM-DD (días de calendario: en UTC, sin horas).
  const dias = (x, y) => Math.abs(Date.UTC(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8, 10)) - Date.UTC(+y.slice(0, 4), +y.slice(5, 7) - 1, +y.slice(8, 10))) / 864e5;
  const mismaPersona = (a) => {
    const cands = (porNombre.get(normalizar(a.nombre)) || []).filter((b) => dias(b.nacimiento, a.nacimiento) <= 3);
    return cands.length === 1 ? cands[0] : null;
  };
  const comites = new Map((comitesConocidos || []).filter(Boolean).map((c) => [normalizar(c), c]));
  const actualizar = [], nuevos = [], vistos = new Set(), unidos = [];
  for (const a of informe) {
    const comite = comites.get(normalizar(a.comite)) || a.comite;
    let b = porCed.get(a.ced);
    if (!b && a.nacimiento) {
      b = mismaPersona(a);
      if (b) unidos.push({ informe: a.ced, base: String(b.identificacion) });
    }
    if (b) {
      vistos.add(String(b.identificacion));
      if (b.comite_2027 !== comite || b.categoria_2027 !== a.categoria || b.estado_2027 !== a.estado) {
        actualizar.push({ identificacion: String(b.identificacion), nombre: b.nombre, antes: { comite: b.comite_2027, categoria: b.categoria_2027, estado: b.estado_2027 }, comite_2027: comite, categoria_2027: a.categoria, estado_2027: a.estado });
      }
    } else if (!nuevos.some((n) => n.identificacion === a.ced)) {
      nuevos.push({ identificacion: a.ced, nombre: tituloNombre(a.nombre), nacimiento: a.nacimiento, comite_2027: comite, categoria_2027: a.categoria, estado_2027: a.estado });
    }
  }
  const oficiales = base.filter((b) => b.comite_2027);
  const sobra = oficiales.filter((b) => !vistos.has(String(b.identificacion)));
  const aMedias = informe.length < 0.8 * oficiales.length;
  return {
    actualizar, nuevos, unidos,
    quitar: aMedias ? [] : sobra.map((b) => ({ identificacion: String(b.identificacion), nombre: b.nombre, comite: b.comite_2027 })),
    sinQuitar: aMedias ? sobra.length : 0,
  };
}

/* El aviso por correo a quien administra cuando algo cambió (o falló): el
   asunto y los renglones, en texto. index.ts lo escapa y lo arma en HTML.
   Si no cambió nada, null: no se escribe. */
export function aviso(r) {
  if (r.error) {
    return { asunto: "⚠️ No se pudieron poner al día los confirmados JDN 2027", secciones: [{ titulo: "Qué pasó", lineas: [r.error, "Se vuelve a intentar mañana a las 5 p. m."] }] };
  }
  const inscritos = (r.cambios || []).filter((c) => !c.antes || !c.antes.comite);
  const cambiados = (r.cambios || []).filter((c) => c.antes && c.antes.comite);
  const nuevos = r.nuevos || [], quitados = r.quitados || [];
  if (!nuevos.length && !inscritos.length && !cambiados.length && !quitados.length && !r.sin_quitar) return null;
  const n = (k, uno, varios) => `${k} ${k === 1 ? uno : varios}`;
  const partes = [];
  if (nuevos.length + inscritos.length) partes.push(n(nuevos.length + inscritos.length, "inscrito nuevo", "inscritos nuevos"));
  if (cambiados.length) partes.push(n(cambiados.length, "cambio", "cambios"));
  if (quitados.length) partes.push(n(quitados.length, "ya no sale", "ya no salen"));
  if (r.sin_quitar) partes.push("revisar: el informe vino corto");
  const ahora = (x) => [x.comite, x.categoria, x.estado].filter(Boolean).join(" · ");
  const secciones = [];
  if (inscritos.length || nuevos.length) {
    secciones.push({ titulo: "Se inscribieron", lineas: [
      ...inscritos.map((c) => `${c.nombre}: ${ahora(c.ahora)}`),
      ...nuevos.map((x) => `${x.nombre}: ${[x.comite, x.categoria].filter(Boolean).join(" · ")} (nuevo en la herramienta${x.elo ? ", Elo nacional " + x.elo : ", sin Elo encontrado"})`),
    ] });
  }
  if (cambiados.length) secciones.push({ titulo: "Cambiaron", lineas: cambiados.map((c) => `${c.nombre}: antes ${ahora(c.antes)}; ahora ${ahora(c.ahora)}`) });
  if (quitados.length) secciones.push({ titulo: "Ya no salen en el informe", lineas: quitados.map((q) => `${q.nombre} (${q.comite})`) });
  if (r.sin_quitar) secciones.push({ titulo: "Para revisar", lineas: [`${r.sin_quitar} ya no salían, pero el informe trajo muchos menos atletas de los que había y no se le quitó la inscripción a nadie.`] });
  return { asunto: `Confirmados JDN 2027: ${partes.join(", ")} (${r.atletas} atletas)`, secciones };
}
