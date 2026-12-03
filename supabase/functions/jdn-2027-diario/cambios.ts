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

/* El aviso por correo a quien administra: la lista de los inscritos nuevos
   (pedido del dueño: «si hay inscritos nuevos enviarme un correo con la lista
   de nuevos»). Inscrito nuevo es quien no tenía inscripción de 2027 y ahora
   sí: ya estaba en la herramienta por haber jugado antes, o es nuevo en ella.
   Los cambios de estado y quienes ya no salen no escriben: se ven en la
   página. Como se revisa cada hora, un error o un informe corto escriben solo
   en la última revisión del día (`ultima`, la de las 5 p. m.), no diez veces.
   Devuelve el asunto y los renglones en texto (index.ts los escapa y los arma
   en HTML), o null si no hay a quién avisar de nada. */
export function aviso(r, ultima) {
  if (r.error) {
    return ultima ? { asunto: "⚠️ No se pudieron poner al día los confirmados JDN 2027", secciones: [{ titulo: "Qué pasó", lineas: [r.error, "Se vuelve a intentar mañana desde las 8 a. m."] }] } : null;
  }
  const inscritos = (r.cambios || []).filter((c) => !c.antes || !c.antes.comite);
  const nuevos = r.nuevos || [];
  const ahora = (x) => [x.comite, x.categoria, x.estado].filter(Boolean).join(" · ");
  const lista = [
    ...inscritos.map((c) => `${c.nombre}: ${ahora(c.ahora)}`),
    ...nuevos.map((x) => `${x.nombre}: ${[x.comite, x.categoria].filter(Boolean).join(" · ")} (nuevo en la herramienta${x.elo ? ", Elo nacional " + x.elo : ", sin Elo encontrado"})`),
  ];
  const secciones = [];
  if (lista.length) secciones.push({ titulo: lista.length === 1 ? "El inscrito nuevo" : "Los inscritos nuevos", lineas: lista });
  if (r.sin_quitar && ultima) secciones.push({ titulo: "Para revisar", lineas: [`${r.sin_quitar} ya no salían, pero el informe trajo muchos menos atletas de los que había y no se le quitó la inscripción a nadie.`] });
  if (!secciones.length) return null;
  const asunto = lista.length
    ? `Confirmados JDN 2027: ${lista.length} inscrito${lista.length === 1 ? "" : "s"} nuevo${lista.length === 1 ? "" : "s"} (${r.atletas} atletas)`
    : `Confirmados JDN 2027: revisar, el informe vino corto (${r.atletas} atletas)`;
  return { asunto, secciones };
}

/* ¿Es esta fila de la lista nacional («Apellidos, Nombres») la persona del
   ICODER («Nombres Apellidos»)? Más flexible que exigir las mismas palabras,
   porque la lista escribe distinto muchos nombres: «Alvarado Machado,
   E. Daniela» para «Elizabeth Daniela Alvarado Machado», o «Vargas Bustos,
   Axel Jose» para «Axel Vargas Bustos». Vale si:
   - los apellidos de la lista son las últimas palabras del nombre del ICODER
     (todos: con uno solo, el ICODER suele poner «No» de segundo apellido), y
   - el primer nombre coincide, o uno de los dos es la inicial del otro y
     además otro nombre coincide entero.
   Se usa solo si una sola fila de la búsqueda cumple: nunca se adivina. */
export function esElMismo(nombreIcoder, nombreLista) {
  const partes = String(nombreLista || "").split(",");
  if (partes.length < 2) return false;
  const A = normalizar(partes[0]).split(" ").filter(Boolean);
  const N = normalizar(partes.slice(1).join(" ")).split(" ").filter(Boolean);
  let W = normalizar(nombreIcoder).split(" ").filter(Boolean);
  if (A.length === 1 && W[W.length - 1] === "no") W = W.slice(0, -1);
  if (!A.length || !N.length || W.length <= A.length) return false;
  if (A.some((x, i) => W[W.length - A.length + i] !== x)) return false;
  const G = W.slice(0, W.length - A.length);
  if (G[0] === N[0]) return true;
  const inicial = (x, y) => x.length === 1 && y.startsWith(x);
  return (inicial(N[0], G[0]) || inicial(G[0], N[0])) && N.slice(1).some((x) => x.length > 1 && G.includes(x));
}

// La fila de la lista nacional de esa persona, si UNA sola cumple.
export function elegirFila(nombreIcoder, filas) {
  const buenas = [];
  for (const f of filas || []) if (esElMismo(nombreIcoder, f.nombre) && !buenas.some((b) => b.fideId === f.fideId)) buenas.push(f);
  return buenas.length === 1 ? buenas[0] : null;
}

// La lista nacional usa a veces la cédula como código de quien no tiene FIDE:
// un código FIDE tiene a lo sumo 8 cifras.
export const esCodigoFide = (id) => /^\d{1,8}$/.test(String(id || ""));
