/* Comprueba informes.html en un navegador de verdad, con un cliente de Supabase
   de mentira: las consultas devuelven datos inventados de forma conocida, así
   que se puede comprobar número por número que la página pinta lo que la base le
   manda, sin depender de lo que haya hoy en la base ni de tener sesión.

   Existe porque informes.html dejó de contar en el navegador: ahora la cuenta la
   hacen tres funciones de la base (informes_resumen_alumnos,
   informes_cursos_alumnos, informes_diagnosticos_alumnos) y la página solo pone
   los números en su lugar. Lo que se puede romper al tocarla es justamente eso —
   un campo mal escrito, una columna que cambió de nombre— y no da error: pinta
   un cero o un "—" y nadie se entera.

   También comprueba el pedido por páginas: una tabla con 1005 filas tiene que
   llegar entera, en dos pedidos, y no cortada en mil.

   Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
         node herramientas/verificar-informes.js
   Necesita playwright instalado.  */
const { chromium } = require("./lib/playwright-con-sesion");
const { contestarAvisos } = require("./lib/avisos-prueba.js");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";

// El módulo se carga tal cual, el MISMO archivo que sirve la página: probar una
// copia de la cuenta no probaría nada.
global.window = global.window || {};
new Function(require("fs").readFileSync(require("path").join(__dirname, "..", "js", "evolucion-alumno.js"), "utf8")).call(global);
const EvolucionAlumno = global.window.EvolucionAlumno;
const BASE = process.env.BASE_URL || "http://localhost:8777";

const AREAS = ["reglas", "material", "apertura", "tactica", "mate", "finales", "estrategia", "calculo"];
const DIAGNOSTICO = {
  fecha: "2026-09-10T12:00:00Z",
  areas: Object.fromEntries(AREAS.map((a, i) => [a, { peso: 20, total: 7, nosabe: 0, aciertos: 4 + (i % 3), logrado: 12 + (i % 5) }])),
  dificultad: { 1: { total: 8, aciertos: 7, nosabe: 0 }, 2: { total: 16, aciertos: 12, nosabe: 0 },
                3: { total: 16, aciertos: 9, nosabe: 1 }, 4: { total: 8, aciertos: 3, nosabe: 1 },
                5: { total: 8, aciertos: 1, nosabe: 2 } },
  perfil: { tiempo: "Más de 2 años", torneos: "No", practica: "Una vez por semana" },
  porcentaje: 68, version: 3,
};

const ANA = {
  id: "a-1", full_name: "Ana Rojas", email: "ana@x.cr", grupo: "7A",
  elo: null, elo_tipo: null, elo_actualizado: null,
  respuestas: 10, correctas: 7, calificadas: 9, clases_asistidas: 3,
  minutos_clase: 65, minutos_ejercicios: 30,
  puzzles: 12, lecciones: 4, mejor_coord: 18, practicar_series: 2, practicar_estrellas: 5,
  mate1: 1, mate2: 2, mate3: 3, tactica: 7, concentracion: 4, cursos_temas: 3,
};
const BRUNO = {
  id: "a-2", full_name: "Bruno Mena", email: "bruno@x.cr", grupo: "7B",
  elo: null, elo_tipo: null, elo_actualizado: null,
  respuestas: 4, correctas: 1, calificadas: 4, clases_asistidas: 1,
  minutos_clase: 10, minutos_ejercicios: 0,
  puzzles: 3, lecciones: 0, mejor_coord: 0, practicar_series: 0, practicar_estrellas: 0,
  mate1: 0, mate2: 0, mate3: 0, tactica: 0, concentracion: 0, cursos_temas: 0,
};
const CARLA = {
  id: "a-3", full_name: "Carla Soto", email: "carla@x.cr", grupo: null,
  elo: null, elo_tipo: null, elo_actualizado: null,
  respuestas: 0, correctas: 0, calificadas: 0, clases_asistidas: 0,
  minutos_clase: 0, minutos_ejercicios: 0,
  puzzles: 0, lecciones: 0, mejor_coord: 0, practicar_series: 0, practicar_estrellas: 0,
  mate1: 0, mate2: 0, mate3: 0, tactica: 0, concentracion: 0, cursos_temas: 0,
};
const CURSOS_ANA = [
  { student_id: "a-1", slug: "finales-practicos", titulo: "Finales prácticos", total: 8, hechos: 3, ultimo_titulo: "La oposición", ultima_fecha: "2026-09-09T10:00:00Z" },
  { student_id: "a-1", slug: "tactica-basica", titulo: "Táctica básica", total: 0, hechos: 1, ultimo_titulo: "El tenedor", ultima_fecha: "2026-09-08T10:00:00Z" },
];
const RESPUESTAS = [
  { student_id: "a-1", created_at: "2026-09-12T10:00:00Z", is_correct: true },
  { student_id: "a-1", created_at: "2026-09-11T10:00:00Z", is_correct: false },
  { student_id: "a-1", created_at: "2026-09-10T10:00:00Z", is_correct: null },
  // De otro alumno: con el doble filtrando de verdad, esta NO puede colarse en
  // el historial de Ana. Sin ella, la prueba no comprobaría el filtro.
  { student_id: "a-2", created_at: "2026-09-13T10:00:00Z", is_correct: true },
];

/* El análisis de las partidas en línea de Ana, hecho con el análisis de verdad
   (js/preparacion-analisis.js) sobre partidas armadas con chess.js: abre 1.e4
   y le va bien, contra 1.e4 contesta 1…e5. */
const ANALISIS_ANA = (() => {
  const A = require("../js/preparacion-analisis.js");
  const AA = require("../js/analisis-alumno.js");
  const ChessMod = require("chess.js");
  const Chess = ChessMod.Chess || ChessMod;
  const p = [];
  const partida = (bl, ng, jug, res, d) => {
    const g = new Chess();
    jug.forEach((m) => g.move(m));
    return `[Event "Rated blitz game"]\n[Date "2026.09.${String(d).padStart(2, "0")}"]\n[White "${bl}"]\n[Black "${ng}"]\n[Result "${res}"]\n\n`
      + g.history().map((m, i) => (i % 2 === 0 ? (i / 2 + 1) + ". " : "") + m).join(" ") + " " + res + "\n";
  };
  for (let i = 0; i < 14; i++) p.push(partida("ana_123", "r" + i, ["e4", "e5", "Nf3"], i < 12 ? "1-0" : "0-1", (i % 28) + 1));
  for (let i = 0; i < 8; i++) p.push(partida("x" + i, "ana_123", ["e4", "e5", "Nf3"], i < 2 ? "0-1" : "1-0", (i % 28) + 1));
  return AA.reducir(A.analizar(A.leerPgn(p.join("\n")), "ana_123", { reciente: true }));
})();

/* Las pruebas de estilo de Ana (y una de Bruno, que no se tiene que ver):
   Ana elige siempre atacar, mantener las piezas y dar material por la
   iniciativa, con la recomendación que le habría dado la página
   (js/estilo-aperturas.js de verdad). La de octubre es de la versión 2
   (cuatro ejes); la de julio, de la 1: se tiene que leer con sus tres. */
const ESTILO = (() => {
  const B = require("../js/estilo-items.js");
  const Pf = require("../js/estilo-perfil.js");
  const Ap = require("../js/estilo-aperturas.js");
  // Bruno, al revés que Ana en todo (y cerrado del todo): para el mapa y las
  // parejas de estilo opuesto de la clase.
  const de = (version, alReves) => {
    const respuestas = [];
    for (const eje of B.FORMAS[version].ejes) {
      B.ITEMS.filter((i) => i.eje === eje).slice(0, B.FORMAS[version].porEje).forEach((it, k) => {
        const quiere = alReves
          ? { ataque: "maniobrar", estructura: "cerrar", cambios: "cambiar", material: "material" }[eje]
          : eje === "ataque" ? "atacar" : eje === "cambios" ? "mantener" : eje === "material" ? "iniciativa" : (k % 2 ? "abrir" : "cerrar");
        respuestas.push({ id: it.id, eleccion: it.a.polo === quiere ? "a" : "b", seguridad: 3, ms: 5000 });
      });
    }
    return { respuestas, recomendacion: Ap.recomendar(Pf.medir(respuestas, null, version), { ritmo: "rapidas", estudio: "medio", elo: 1500, actual: {} }) };
  };
  const fila = (id, alumno, fecha, version, alReves) => Object.assign({ id, alumno_id: alumno, version, contexto: {}, partidas: null, created_at: fecha }, de(version, alReves));
  return [fila("e-2", "a-1", "2026-10-02T15:00:00Z", 2), fila("e-1", "a-1", "2026-07-02T15:00:00Z", 1), fila("e-b", "a-2", "2026-08-15T15:00:00Z", 2, true)];
})();

// El cliente de mentira: los mismos métodos encadenados que usa la página
// (select/eq/order/limit/range/maybeSingle) sobre listas fijas, apuntando qué se
// pidió para poder comprobar el pedido por páginas.
function clienteFalso(datos, usuarioId) {
  return `
window.__consultas = [];
window.__escrituras = [];
window.__funcion = [];
(function () {
  const DATOS = ${JSON.stringify(datos)};
  // El logo de una academia se arma con la dirección del proyecto.
  if (DATOS.supabaseUrl) window.SUPABASE_URL = DATOS.supabaseUrl;
  function constructor(filas, etiqueta) {
    let desde = null, hasta = null, limite = null, unica = false;
    let condiciones = [], dentro = [], nulos = [], noNulos = [], desdeValor = [], orden = null, pendiente = null;
    // El doble FILTRA Y ORDENA de verdad. Uno que devolviera siempre la tabla
    // entera daría por buena una página que mezcla las filas de dos alumnos, y
    // uno que ignorara el orden daría por bueno un código que se quedara con la
    // fila que no era, que es justo lo que hay que mirar al elegir "el
    // diagnóstico anterior".
    const b = {
      select() { return b; },
      eq(col, val) { condiciones.push([col, val]); return b; },
      in(col, vals) { dentro.push([col, vals.map(String)]); return b; },
      // .gte(col, val): desde tal fecha (la participación del mes). Filtra de verdad.
      gte(col, val) { desdeValor.push([col, String(val)]); return b; },
      // .is(col, null): las que no tienen nada en col (un certificado vigente
      // es uno sin anulado_at). Filtra de verdad, como los demás.
      is(col, val) { if (val === null) nulos.push(col); return b; },
      // .not(col, "is", null): las que SÍ tienen algo (lo que ya llegó a 5).
      not(col, op, val) { if (op === "is" && val === null) noNulos.push(col); return b; },
      order(col, o) { orden = [col, !o || o.ascending !== false]; return b; },
      limit(n) { limite = n; return b; },
      range(a, z) { desde = a; hasta = z; return b; },
      maybeSingle() { unica = true; return b; },
      single() { unica = true; return b; },
      /* La escritura se anota EN EL RESOLVER, no aquí: .update(x).in("id", y)
         encadena, así que un doble que la apuntara en el update() se quedaría
         sin saber SOBRE QUIÉN se escribió — y daría por bueno un lote que
         comparte el plan del alumno que no era. Es la misma trampa que ya
         documentó verificar-clase-registrada.js. */
      insert(fila) { pendiente = { accion: "insert", fila: fila }; return b; },
      update(fila) { pendiente = { accion: "update", fila: fila }; return b; },
      upsert(filas, opciones) { pendiente = { accion: "upsert", fila: filas, opciones: opciones || null }; return b; },
      delete() { pendiente = { accion: "delete" }; return b; },
      then(res, rej) {
        if (pendiente) {
          window.__escrituras.push(Object.assign({ etiqueta: etiqueta,
            donde: condiciones.slice(), dentro: dentro.slice() }, pendiente));
        }
        window.__consultas.push({ etiqueta: etiqueta, donde: condiciones.slice(), limite: limite });
        let d = filas;
        /* Un insert/upsert con .select() devuelve LO ESCRITO, no la tabla: es
           de donde la página refresca su estado, y un doble que devolviera la
           tabla entera daría por bueno un recuento equivocado. */
        /* Un upsert con onConflict queda escrito, como en la base: la página
           que vuelve a leer después (la opinión del profe sobre el estilo) ve
           lo que escribió, pisando la fila con las mismas claves. */
        if (pendiente && pendiente.accion === "upsert" && pendiente.opciones && pendiente.opciones.onConflict && Array.isArray(filas)) {
          const claves = pendiente.opciones.onConflict.split(",").map((c) => c.trim());
          (Array.isArray(pendiente.fila) ? pendiente.fila : [pendiente.fila]).forEach((f) => {
            const i = filas.findIndex((x) => claves.every((c) => String(x[c]) === String(f[c])));
            if (i >= 0) filas[i] = Object.assign({}, filas[i], f); else filas.push(Object.assign({}, f));
          });
        }
        if (pendiente && (pendiente.accion === "insert" || pendiente.accion === "upsert")) {
          // Como la base: lo que se inserta sin id recibe uno (el plan nuevo
          // tiene que tener con qué colgarle sus renglones).
          d = (Array.isArray(pendiente.fila) ? pendiente.fila : [pendiente.fila])
            .map((f) => (f && f.id === undefined && pendiente.accion === "insert" ? Object.assign({ id: etiqueta.replace("from:", "") + "-" + (window.__escrituras.length) }, f) : f));
          return Promise.resolve({ data: unica ? (d[0] || null) : d, error: null }).then(res, rej);
        }
        if (pendiente && pendiente.accion === "update" && Array.isArray(filas)) {
          let tocadas = filas;
          condiciones.forEach(([c, v]) => { tocadas = tocadas.filter((f) => String(f[c]) === String(v)); });
          dentro.forEach(([c, vs]) => { tocadas = tocadas.filter((f) => vs.indexOf(String(f[c])) !== -1); });
          tocadas = tocadas.map((f) => Object.assign({}, f, pendiente.fila));
          return Promise.resolve({ data: unica ? (tocadas[0] || null) : tocadas, error: null }).then(res, rej);
        }
        if (Array.isArray(d)) {
          condiciones.forEach(([c, v]) => { d = d.filter((f) => String(f[c]) === String(v)); });
          dentro.forEach(([c, vs]) => { d = d.filter((f) => vs.indexOf(String(f[c])) !== -1); });
          nulos.forEach((c) => { d = d.filter((f) => f[c] == null); });
          noNulos.forEach((c) => { d = d.filter((f) => f[c] != null); });
          desdeValor.forEach(([c, v]) => { d = d.filter((f) => f[c] != null && String(f[c]) >= v); });
          if (orden) {
            const [c, asc] = orden;
            d = d.slice().sort((x, y) => (x[c] < y[c] ? -1 : x[c] > y[c] ? 1 : 0) * (asc ? 1 : -1));
          }
          if (desde !== null) d = d.slice(desde, hasta + 1);
          if (limite !== null) d = d.slice(0, limite);
          if (unica) d = d.length ? d[0] : null;
        }
        /* «count» como la base: cuántas filas quedaron tras los filtros (lo que
           pide un select con count exact y head). */
        return Promise.resolve({ data: d, count: Array.isArray(d) ? d.length : null, error: null }).then(res, rej);
      },
    };
    return b;
  }
  // La Edge Function de los informes a la casa se atiende acá.
  const fetchReal = window.fetch;
  window.fetch = function (url, opciones) {
    if (String(url).indexOf("/functions/v1/correos-alumno") !== -1) {
      const cuerpo = JSON.parse((opciones && opciones.body) || "{}");
      window.__funcion.push(Object.assign({ url: String(url) }, cuerpo));
      return Promise.resolve(new Response(JSON.stringify({ ok: true, usuario: "tito.vargas@alumno.ajedrez-integral.com" }),
        { status: 200, headers: { "Content-Type": "application/json" } }));
    }
    if (String(url).indexOf("/functions/v1/informes-encargados") !== -1) {
      const cuerpo = JSON.parse((opciones && opciones.body) || "{}");
      window.__funcion.push(cuerpo);
      // Cómo viene el alumno, para las frases del mensaje a la casa.
      if (cuerpo.action === "situacion") {
        (window.__situaciones = window.__situaciones || []).push(cuerpo);
        return Promise.resolve(new Response(JSON.stringify(DATOS.situacion ? { ok: true, situacion: DATOS.situacion } : { error: "no" }),
          { status: DATOS.situacion ? 200 : 403, headers: { "Content-Type": "application/json" } }));
      }
      return Promise.resolve(new Response(JSON.stringify({ ok: true, html: "<p>informe</p>", alumno: "Ana Rojas" }),
        { status: 200, headers: { "Content-Type": "application/json" } }));
    }
    return fetchReal.apply(this, arguments);
  };
  window.sb = {
    auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: ${JSON.stringify(usuarioId)} }, access_token: "t" } } }) },
    from: (t) => constructor(DATOS.tablas[t] !== undefined ? DATOS.tablas[t] : [], "from:" + t),
    /* Con qué argumentos se llamó cada función: «Ver como» una persona pide
       los alumnos de ESA persona, y un doble que no lo anotara daría por
       buena una página que pide los de otra. */
    rpc: (n, args) => {
      (window.__rpcArgs = window.__rpcArgs || []).push([n, args || null]);
      const porArgs = DATOS.rpcPorArgs && DATOS.rpcPorArgs[n];
      if (porArgs) return constructor(porArgs[JSON.stringify(args || null)] || [], "rpc:" + n);
      return constructor(DATOS.rpc[n] !== undefined ? DATOS.rpc[n] : [], "rpc:" + n);
    },
    /* La lectura del Elo (elo-fide): anota qué se pidió y contesta lo que la
       función devuelve de verdad. */
    functions: { invoke: (nombre, opts) => {
      window.__funcion.push(Object.assign({ funcion: nombre }, (opts && opts.body) || {}));
      return Promise.resolve({ data: { ok: true, periodo: "2026-09-01", fide: 2152, nacional: 2268, nombre: "Rojas, Ana" }, error: null });
    } },
    /* Las fotos de perfil (js/foto-perfil.js): la «dirección firmada» es un
       PNG de 1×1 que el navegador sí abre. Anota cada pedido de firmas. */
    storage: { from: () => ({ createSignedUrls: (rutas) => {
      (window.__firmas = window.__firmas || []).push(rutas);
      return Promise.resolve({ data: rutas.map((r) => ({ path: r, error: null,
        signedUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==#" + r })), error: null });
    } }) },
  };
})();
`;
}

/* En qué se fue el tiempo, tal como lo devuelve public.tiempo_por_seccion():
   una sección con ejercicios, un curso (contenido: solo tiempo), una
   herramienta sin conteo, y una de medio minuto sin nada hecho que NO se pinta
   (alguien que pasó por la página no la usó). */
const SECCIONES_ANA = [
  { seccion: "4x4", minutos: 62.4, ejercicios: 12 },
  { seccion: "curso:el-mapa-de-los-finales", minutos: 25, ejercicios: 0 },
  { seccion: "estudio", minutos: 8, ejercicios: 0 },
  { seccion: "mates", minutos: 0.2, ejercicios: 1 },
  { seccion: "bot", minutos: 0.3, ejercicios: 0 },
];

/* Los premios de la clase, tal como los devuelve public.premios_de_alumno():
   trofeos (respuestas ✅ + ajustes) e insignias que el profe da a mano. */
const PREMIOS_ANA = { premios: { trofeos_periodo: 9, trofeos_total: 9, insignias_periodo: 3, insignias_total: 3,
  insignias: [{ tipo: "buen_comentario", nombre: "Buen comentario", emoji: "💬", periodo: 3, total: 3 }],
  ultimas: [{ id: "i1", tipo: "buen_comentario", nombre: "Buen comentario", emoji: "💬", motivo: "Preguntó por qué no Cxe5", fecha: "2026-09-20T15:00:00Z" }] } };

/* Tareas y exámenes, tal como los devuelve public.resumen_tareas_examenes().
   Lleva una vencida de cada cosa a propósito: es el único renglón de ese bloque
   que pide hacer algo hoy, y el que se pinta en rojo. */
const DEBERES = {
  tareas:   { puestas: 4, completadas: 2, vencidas: 1, sin_hacer_hoy: 1, pendientes: 1,
              proxima_vence: "2026-09-25T18:00:00Z", renglones: 9, cumplidos: 5 },
  examenes: { rendidos: 3, nota_media: 7.5, mejor_nota: 9.25, sin_hacer_hoy: 1,
              pendientes: 1, proximo_vence: "2026-09-27T18:00:00Z" },
};

/* La curva semanal, tal como la devuelve public.evolucion_alumno(): la rejilla
   COMPLETA, con las semanas vacías en cero. Esa rejilla es media función: sin
   ella el gráfico pega dos semanas separadas por un mes en blanco y dibuja una
   línea que sube, cuando lo que pasó fue que el alumno no entró.

   Está armada para que el veredicto sea "va subiendo": 4 ejercicios en las 4
   semanas que se comparan contra 40 en las 4 últimas. */
const CURVA = [
  { semana: "2026-07-06", ejercicios: 0,  dias_activos: 0, dias_tocados: 0, minutos: 0,   respuestas: 0, aciertos: 0 },
  { semana: "2026-07-13", ejercicios: 0,  dias_activos: 0, dias_tocados: 0, minutos: 0,   respuestas: 0, aciertos: 0 },
  { semana: "2026-07-20", ejercicios: 0,  dias_activos: 0, dias_tocados: 0, minutos: 0,   respuestas: 0, aciertos: 0 },
  { semana: "2026-07-27", ejercicios: 0,  dias_activos: 0, dias_tocados: 0, minutos: 0,   respuestas: 0, aciertos: 0 },
  { semana: "2026-08-03", ejercicios: 4,  dias_activos: 0, dias_tocados: 2, minutos: 12,  respuestas: 0, aciertos: 0 },
  { semana: "2026-08-10", ejercicios: 0,  dias_activos: 0, dias_tocados: 0, minutos: 0,   respuestas: 0, aciertos: 0 },
  { semana: "2026-08-17", ejercicios: 0,  dias_activos: 0, dias_tocados: 0, minutos: 0,   respuestas: 0, aciertos: 0 },
  { semana: "2026-08-24", ejercicios: 0,  dias_activos: 0, dias_tocados: 0, minutos: 0,   respuestas: 0, aciertos: 0 },
  { semana: "2026-08-31", ejercicios: 12, dias_activos: 2, dias_tocados: 3, minutos: 40,  respuestas: 0, aciertos: 0 },
  { semana: "2026-09-07", ejercicios: 8,  dias_activos: 1, dias_tocados: 2, minutos: 25,  respuestas: 0, aciertos: 0 },
  { semana: "2026-09-14", ejercicios: 0,  dias_activos: 0, dias_tocados: 0, minutos: 0,   respuestas: 0, aciertos: 0 },
  { semana: "2026-09-21", ejercicios: 20, dias_activos: 4, dias_tocados: 4, minutos: 95,  respuestas: 3, aciertos: 2 },
];

/* Dos diagnósticos del MISMO alumno para poder compararlos, y uno de otro que no
   se puede colar. El de antes tiene los finales flojos y la táctica fuerte; el
   de ahora, al revés: así la comparación tiene una subida y una bajada de verdad
   que mirar, y no solo ceros. */
function diagnosticoCon(finales, tactica) {
  const d = JSON.parse(JSON.stringify(DIAGNOSTICO));
  d.areas.finales = { peso: 20, total: 7, nosabe: 0, aciertos: 3, logrado: Math.round(finales * 0.2) };
  d.areas.tactica = { peso: 20, total: 7, nosabe: 0, aciertos: 3, logrado: Math.round(tactica * 0.2) };
  return d;
}
/* «Tus propios errores» deja sus ejercicios en training_state, como los guarda
   js/progreso-usuario.js ({ raw: "<json>" }). Seis de Ana (para el «Ver
   todos»), uno con una «jugada» que es HTML (lo escribió su navegador: no se
   cree ni se pinta), dos ya resueltos, y la fila de otra alumna, que el doble
   filtra de verdad y no se puede colar. */
function errorDeAna(i, nivel, extra) {
  return Object.assign({ id: "juego-g" + i + "-" + (10 + i), nivel, fen: "8/8/8/8/8/8/8/K6k w - - 0 1", jugada: "Nxf7",
    buenas: ["Bxf7+", "O-O"], mejor: "Bxf7+", antes: 13, despues: -455, fecha: "2026-09-2" + i + "T15:00:00Z", origen: "juego",
    resumen: "Partida del 2" + i + " sept · jugada " + (5 + i) }, extra || {});
}
const ERRORES_ANA = {};
[errorDeAna(1, 1), errorDeAna(2, 2, { tema: "horquilla" }), errorDeAna(3, 1, { tema: "clavada" }), errorDeAna(4, 1, { tema: "clavada" }), errorDeAna(5, 2), errorDeAna(6, 1, { tema: "clavada" }),
 errorDeAna(7, 1, { id: "malo", jugada: "<img src=x onerror=alert(1)>" })].forEach((x) => { ERRORES_ANA[x.id] = x; });
const ESTADO_ERRORES = [
  { student_id: "a-1", key: "errores_propios_v1", value: { raw: JSON.stringify(ERRORES_ANA) } },
  { student_id: "a-1", key: "errores_analizadas_v1", value: { raw: JSON.stringify({ "juego:g1": { r: "x", f: "2026-08-10T15:00:00Z", e1: 2, e2: 1 }, "juego:g2": { r: "x", f: "2026-09-10T15:00:00Z", e1: 1, e2: 0 }, "practica:p1": "x", "juego:g3": { r: "x", f: "2026-09-20T15:00:00Z", e1: 0, e2: 0 } }) } },
  { student_id: "a-1", key: "tipos_estrellas_v1", value: { raw: JSON.stringify({ "errores:juego-g6-16": 3, "errores:juego-g5-15": 2, "detective:x": 3 }) } },
  { student_id: "a-2", key: "errores_propios_v1", value: { raw: JSON.stringify({ z: errorDeAna(9, 1, { id: "de-bea", resumen: "De Bea" }) }) } },
];

const DIAGNOSTICOS = [
  { student_id: "a-1", activity: "diagnostico", created_at: "2026-09-18T12:00:00Z", detail: diagnosticoCon(70, 40) },
  { student_id: "a-1", activity: "diagnostico", created_at: "2026-06-02T12:00:00Z", detail: diagnosticoCon(30, 60) },
  { student_id: "a-2", activity: "diagnostico", created_at: "2026-09-19T12:00:00Z", detail: diagnosticoCon(10, 10) },
];

let fallos = 0;
/* Un objeto se compara por su contenido. Con String() a secas, dos objetos
   cualesquiera dan «[object Object]» y la comparación pasaba siempre: las
   pruebas de lo que se escribe (agregar un encargado, «Deshacer»…) no estaban
   comprobando nada. */
function texto(v) {
  const conObjeto = (x) => x !== null && typeof x === "object" && (!Array.isArray(x) || x.some(conObjeto));
  return conObjeto(v) ? JSON.stringify(v) : String(v);
}
const CampeonesBanco = require("../js/estilo-campeones.js");
const CAMPEON_ATREVIDA = CampeonesBanco.PREGUNTAS.map((p) => p.respuestas.findIndex((r) => r[1][p.eje] === (p.eje === "cambios" ? -2 : 2)));
const CAMPEON_SEGURA = CampeonesBanco.PREGUNTAS.map((p) => p.respuestas.findIndex((r) => r[1][p.eje] === (p.eje === "cambios" ? 2 : -2)));
const CAMPEON = [
  { alumno_id: "a-1", version: CampeonesBanco.VERSION, respuestas: CAMPEON_SEGURA, created_at: "2026-09-01T15:00:00Z" },
  { alumno_id: "a-1", version: CampeonesBanco.VERSION, respuestas: CAMPEON_ATREVIDA, created_at: "2026-10-05T15:00:00Z" },
  { alumno_id: "a-2", version: CampeonesBanco.VERSION + 1, respuestas: CAMPEON_SEGURA, created_at: "2026-09-20T15:00:00Z" },
  { alumno_id: "a-9", version: CampeonesBanco.VERSION, respuestas: CAMPEON_SEGURA, created_at: "2026-10-01T15:00:00Z" },
];

function igual(nombre, hallado, esperado) {
  if (texto(hallado) !== texto(esperado)) {
    console.log("  ✗ " + nombre + "\n      esperaba: " + texto(esperado) + "\n      salió:    " + texto(hallado));
    fallos += 1;
  } else {
    console.log("  ✓ " + nombre + ": " + texto(hallado));
  }
}

async function abrir(browser, datos, usuarioId, ruta, almacen) {
  const page = await browser.newPage();
  // Lo que la prueba quiere que ya esté guardado en el aparato (localStorage).
  if (almacen) await page.addInitScript((a) => { Object.entries(a).forEach(([k, v]) => localStorage.setItem(k, v)); }, almacen);
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errores.push("console: " + m.text()); });
  // Lo que el navegador no puede alcanzar acá se sirve vacío; el cliente de
  // Supabase se cambia por el de mentira.
  await page.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await page.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await page.route("**/js/supabase-client.js", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: clienteFalso(datos, usuarioId) }));
  // Las confirmaciones son de js/avisos.js: se aprietan como una persona, en
  // TODAS las páginas que abre este verificador.
  await page.addInitScript(contestarAvisos);
  await page.goto(BASE + (ruta || "/informes.html"), { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  return { page, errores };
}

const tarjeta = (page, etiqueta) => page.evaluate((e) => {
  // La etiqueta es el tercer hijo: debajo puede venir un enlace (el del tipo más flojo).
  const t = [...document.querySelectorAll("#stat-cards > div")].find((d) => d.children[2] && d.children[2].textContent.trim() === e);
  return t ? t.children[1].textContent.trim() : null;
}, etiqueta);

const fila = (page, tbody, n) => page.evaluate(([t, i]) => {
  const tr = document.querySelectorAll("#" + t + " tr")[i];
  return tr ? [...tr.children].map((c) => c.textContent.trim()).join(" | ") : null;
}, [tbody, n]);

// Igual, pero juntando los espacios: en el índice de la clase el grupo va en su
// propio renglón dentro de la celda del nombre.
const filaLimpia = (page, tbody, n) => page.evaluate(([t, i]) => {
  const tr = document.querySelectorAll("#" + t + " tr")[i];
  return tr ? [...tr.children].map((c) => c.textContent.replace(/\s+/g, " ").trim()).join(" | ") : null;
}, [tbody, n]);

/* El veredicto es la línea que de verdad se lee, y es lógica pura: se prueba sin
   navegador, con las cuatro situaciones que tiene que distinguir. Lo que se
   rompe acá no da ningún error — el gráfico se dibuja igual de bien y la frase
   de arriba dice lo contrario de lo que pasó. */
function pruebaVeredicto() {
  console.log("\n=== El veredicto ===");
  const sem = (n) => ({ semana: "2026-01-01", ejercicios: n, dias_activos: n ? 2 : 0, dias_tocados: n ? 2 : 0, minutos: n * 2, respuestas: 0, aciertos: 0 });
  const curva = (antes, ahora) => antes.concat(ahora).map(sem);
  const t = (antes, ahora) => EvolucionAlumno.resumir(curva(antes, ahora), 4).titulo;

  igual("sube de verdad", t([1, 1, 1, 1], [5, 5, 5, 5]), "Va subiendo");
  igual("baja de verdad", t([5, 5, 5, 5], [1, 1, 1, 1]), "Va bajando");
  // El vaivén normal de cualquiera no puede leerse como una alarma: con un ±15%
  // el profesor recibiría "va bajando" cada mes sin ningún motivo.
  igual("un vaivén del 10% no es «bajando»", t([10, 10, 10, 10], [9, 9, 9, 9]), "Se mantiene");
  // Los dos casos que más importan, y que un porcentaje a secas no sabe decir:
  // de 0 a 40 no es "+∞%", y caer a cero es lo único que pide hacer algo hoy.
  igual("de cero a algo es «empezó», no +∞%", t([0, 0, 0, 0], [5, 5, 5, 5]), "Empezó a entrenar");
  igual("caer a cero se dice con todas las letras", t([5, 5, 5, 5], [0, 0, 0, 0]), "Dejó de entrenar");
  igual("sin nada en ningún lado no se inventa nada", t([0, 0, 0, 0], [0, 0, 0, 0]), "Todavía no hay con qué comparar");
  igual("y el detalle da los DOS números, no solo el de ahora",
    EvolucionAlumno.resumir(curva([5, 5, 5, 5], [0, 0, 0, 0]), 4).detalle,
    "Nada en las últimas 4 semanas; antes llevaba 20 ejercicios.");
}

// Lo que cuenta informes_entreno_modulos() (Temas, Visualización, Tipos,
// Aperturas y Precisión posicional), que antes no se mostraba en ningún lado.
const MODULOS_ANA = { student_id: "a-1", visualizacion: 4, temas: 30, con_como_salio: 10, limpios: 7,
  tipos_ejercicios: 5, tipos_estrellas: 12, aperturas_empezadas: 3, aperturas_firmes: 1,
  precision_rondas: 2, precision_ultima: 75, precision_fecha: "2026-09-20T12:00:00Z", finales: 3,
  coord_casillas: { "b6:a": 1, "b6:f": 9, "g3:a": 3, "g3:f": 4 } };

async function pruebaProfesor(browser) {
  console.log("\n=== Vista del profesor ===");
  // 1005 exámenes obligan a pedir dos páginas de mil. Si se quedara con la
  // primera, la página diría 1000 sin que nada falle: ese es el fallo callado
  // que este cambio viene a quitar.
  const arbitrajes = Array.from({ length: 1005 }, (_, i) => ({
    id: "e" + i, created_at: "2026-09-01T00:00:00Z", nombre: "Persona " + i, email: "p" + i + "@x.cr",
    porcentaje: 50, nivel: "Árbitro de club", revisado: i % 2 === 0, revisado_at: null, detalle: { areas: {} },
  }));
  const { page, errores } = await abrir(browser, {
    rpc: {
      // La salud de la prueba de estilo, como la devuelve estilo_salud(): las
      // posiciones del banco con 30 respuestas o más, una repetición con 20 de 25 iguales y
      // ocho pruebas con partidas en «ataque» que van juntas.
      estilo_salud: {
        pruebas: 40, alumnos: 31, por_version: { 2: 40 },
        por_posicion: Object.fromEntries(Array.from({ length: require("../js/estilo-items.js").ITEMS.length }, (_, i) => ["es" + String(i + 1).padStart(2, "0"), 30 + i])),
        repeticion: { pares: 3, comparadas: 25, iguales: 20 },
        partidas: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((x) => ({ eje: "ataque", prueba: x, n_prueba: 8, partidas: x + 0.05, n_partidas: 6 })),
      },
      guardar_fide_id: "6530133",
      informes_resumen_alumnos: [ANA, BRUNO, CARLA],
      informes_cursos_alumnos: CURSOS_ANA,
      informes_entreno_modulos: [MODULOS_ANA, { student_id: "a-2", temas: 8, con_como_salio: 0, limpios: 0 }],
      informes_tipo_mas_flojo: [{ student_id: "a-1", tipo: "balanza", intentos: 8, limpios: 3, porcentaje: 38 }],
      // Bruno faltó a dos clases con una justificación aceptada.
      faltas_justificadas: [{ student_id: "a-2", clases_justificadas: 2 }],
      // Lo hecho desde el diagnóstico en cada lugar al que manda el plan: el
      // plan siempre termina mandando a repetir el diagnóstico.
      avance_del_plan: [{ clave: "actividad:diagnostico", hechos: 1 }],
      informes_diagnosticos_alumnos: [
        { student_id: "a-1", detalle: DIAGNOSTICO, fecha: "2026-09-10T12:00:00Z", a_medias_pregunta: null, a_medias_fecha: null },
        { student_id: "a-2", detalle: null, fecha: null, a_medias_pregunta: 13, a_medias_fecha: "2026-09-11T12:00:00Z" },
      ],
      informes_totales: { clases_cerradas: 4, preguntas: 10, partidas: 2 },
      resumen_tareas_examenes: DEBERES,
      evolucion_alumno: CURVA,
      tiempo_por_seccion: SECCIONES_ANA,
      premios_de_alumno: PREMIOS_ANA,
      trofeos_de: [{ por_clase: 9, ajustes: 0, total: 9 }],
    },
    /* Los temas de los errores del grupo (errores_temas_del_grupo): la base
       contesta distinto según los alumnos que se le pasen, así que si la página
       no mandara los del grupo elegido, la lista no cambiaría al filtrar. Un
       tema que la página no conoce (lo escribió el navegador de un alumno) y
       «otra» no se pintan. */
    rpcPorArgs: {
      errores_temas_del_grupo: {
        '{"p_alumnos":["a-1","a-2","a-3"]}': [
          { tema: "clavada", errores: 5, alumnos: 2 },
          { tema: "<img src=x>", errores: 4, alumnos: 1 },
          { tema: "horquilla", errores: 1, alumnos: 1 },
          { tema: "otra", errores: 1, alumnos: 1 },
        ],
        '{"p_alumnos":["a-2"]}': [{ tema: "colgada", errores: 2, alumnos: 1 }],
      },
      /* Las celadas del grupo: solo las del banco de Aperturas (una que no está
         y una con id de HTML no se pintan); en 7B, ninguna. */
      errores_celadas_del_grupo: {
        '{"p_alumnos":["a-1","a-2","a-3"]}': [
          { linea: "blackburne", errores: 3, alumnos: 2, fen: "r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4" },
          { linea: "no-esta-en-el-banco", errores: 2, alumnos: 1, fen: "r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4" },
          { linea: "<img src=x>", errores: 1, alumnos: 1, fen: "x" },
        ],
      },
    },
    tablas: {
      profiles: [{ id: "prof-1", role: "profesor", is_admin: true, full_name: "Oscar", email: "o@x.cr" },
                 { id: "a-1", role: "alumno", is_admin: false, full_name: "Ana Rojas", fide_id: "6501435" }],
      elo_historial: [{ student_id: "a-1", periodo: "2026-08-01", fide_estandar: 2140, nacional: 2275 },
                      { student_id: "a-1", periodo: "2026-07-01", fide_estandar: 2100, nacional: 2250 }],
      training_plans: [], diagnosticos_publicos: [], arbitrajes_publicos: arbitrajes,
      question_answers: RESPUESTAS,
      training_progress: DIAGNOSTICOS,
      training_state: ESTADO_ERRORES,
      // Sus partidas de torneo anotadas (y una de otra alumna, que no debe
      // colarse). Una trae una «jugada» que es HTML: no se pinta.
      partidas_torneo: [
        { id: "pt-1", student_id: "a-1", fecha: "2026-09-27", created_at: "2026-09-27T20:00:00Z", color: "b", resultado: "0-1", rival_elo: 1620, evento: "Abierto de Heredia, ronda 2",
          jugadas: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6", "<img src=x onerror=window.__xss=1>"] },
        { id: "pt-2", student_id: "a-1", fecha: "2026-09-13", created_at: "2026-09-13T20:00:00Z", color: "w", resultado: "1/2-1/2", rival_elo: null, evento: null,
          jugadas: ["d4", "d5", "c4", "e6", "Nc3", "Nf6", "Bg5", "Be7", "e3", "O-O", "Nf3", "h6"] },
        { id: "pt-3", student_id: "a-2", fecha: "2026-09-28", created_at: "2026-09-28T20:00:00Z", color: "w", resultado: "1-0", rival_elo: 1500, evento: "De Bea",
          jugadas: ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4", "Nf6", "O-O", "Be7"] },
      ],
      encargados: [{ id: "enc-1", student_id: "a-1", nombre: "Mamá de Ana", email: "mama@x.cr",
                     frecuencia: "semanal", activo: true, ultimo_envio_at: "2026-09-08T12:00:00Z", creado_por: "otra" },
                   { id: "enc-2", student_id: "a-1", nombre: "Tía de Ana", email: "tia@x.cr", frecuencia: "mensual",
                     activo: true, hora_envio: 18, dia_semana: null, ultimo_envio_at: "2026-09-01T12:00:00Z",
                     creado_por: "prof-1", created_at: "2026-09-02T10:00:00Z" }],
      /* Unas palabras para la casa: uno suyo y uno de otra profe de Ana (ese
         no se puede quitar desde acá), y uno de Bruno que no tiene que colarse.
         Sus plantillas: una para «practicó poco» y una para «va bien», que con
         Ana practicando poco no se ofrece. */
      mensajes_casa: [
        { id: "m-1", alumno_id: "a-1", autor_id: "prof-1", texto: "Ana <b>trabajó</b> bien en clase.", created_at: "2026-09-20T15:00:00Z" },
        { id: "m-2", alumno_id: "a-1", autor_id: "otra", texto: "Recuerden el torneo del sábado.", created_at: "2026-09-19T15:00:00Z" },
        { id: "m-3", alumno_id: "a-2", autor_id: "prof-1", texto: "Mensaje de Bruno", created_at: "2026-09-21T15:00:00Z" },
      ],
      /* Sus aperturas: lo que armó en «Mi repertorio» y el análisis de sus
         partidas en línea (armado con partidas de mentira, con el análisis de
         verdad, en ANALISIS_ANA). */
      repertorio: [
        { id: "r-1", alumno_id: "a-1", color: "w", nombre: "Londres", jugadas: ["d4", "d5", "Bf4"], created_at: "2026-09-01T00:00:00Z" },
        { id: "r-2", alumno_id: "a-1", color: "b", nombre: "Siciliana", jugadas: ["e4", "c5"], created_at: "2026-09-02T00:00:00Z" },
        { id: "r-3", alumno_id: "a-2", color: "w", nombre: "De Bruno", jugadas: ["c4", "e5"], created_at: "2026-09-02T00:00:00Z" },
      ],
      analisis_partidas_alumno: [{ alumno_id: "a-1", lichess: "ana_123", chesscom: null, partidas: 22,
        analizado_at: "2026-10-01T15:00:00Z", analisis: ANALISIS_ANA }],
      estilo_pruebas: ESTILO,
      /* «¿Qué campeón mundial juega como tú?»: Ana lo hizo dos veces (vale la
         última, la atrevida), Bruno con una versión vieja del banco, Carla
         nunca, y alguien que no es de la lista no se tiene que colar. */
      estilo_campeon: CAMPEON,
      /* Ana ya jugó 5 partidas con su apertura y nadie lo miró; Bruno
         también, pero su profe ya lo vio; Carla no tiene prueba. */
      estilo_seguimiento: [
        { alumno_id: "a-1", prueba_id: "e-2", partidas: { blancas: 6, e4: 2 }, listo_at: "2026-10-10T15:00:00Z", revisado_at: null },
        { alumno_id: "a-2", prueba_id: "e-b", partidas: { blancas: 5 }, listo_at: "2026-09-10T15:00:00Z", revisado_at: "2026-09-12T15:00:00Z" },
      ],
      // Una opinión de su profe sobre OTRO alumno: no tiene que contar.
      estilo_opiniones: [{ alumno_id: "a-2", profesor_id: "prof-1", eje: "material", opinion: 1 }],
      plantillas_casa: [
        { id: "p-1", situacion: "poco", texto: "{nombre} puede más: lo vemos el jueves.", created_at: "2026-09-01T00:00:00Z" },
        { id: "p-2", situacion: "bien", texto: "Sigan así.", created_at: "2026-09-02T00:00:00Z" },
      ],
    },
    situacion: { clave: "poco", titulo: "Practicó poco", nombre: "Ana", dias: 2, dias_periodo: 7,
                 ejercicios: null, ejercicios_antes: null, area: "Finales" },
  }, "prof-1");

  console.log("-- Resumen general");
  igual("Clases cerradas", await tarjeta(page, "Clases cerradas"), "4");
  igual("Preguntas planteadas", await tarjeta(page, "Preguntas planteadas"), "10");
  igual("Partidas guardadas", await tarjeta(page, "Partidas guardadas"), "2");
  igual("Alumnos", await tarjeta(page, "Alumnos"), "3");
  igual("asistencia · Ana", await fila(page, "attendance-table-body", 0), "Ana Rojas | 7A | 3/4 | 1 h 5 min | 30 min | 1 h 35 min");
  igual("asistencia · Bruno, con sus faltas justificadas escritas", await fila(page, "attendance-table-body", 1), "Bruno Mena | 7B | 1/4 · 2 faltas justificadas | 10 min | 0 min | 10 min");
  igual("asistencia · Carla", await fila(page, "attendance-table-body", 2), "Carla Soto | — | 0/4 | 0 min | 0 min | 0 min");
  igual("entreno · Ana", await fila(page, "entreno-table-body", 0), "Ana Rojas | 12 | 4 | 18 | 2 (5⭐) | 6 (1·2·3) | 7 | 4");
  igual("entreno · Bruno", await fila(page, "entreno-table-body", 1), "Bruno Mena | 3 | 0 | — | — | — | — | —");
  igual("ranking · primera fila", await page.textContent("#leaderboard > div:first-child"), "Ana Rojas7/10 · 70%");

  console.log("-- Los errores de las partidas del grupo");
  await page.waitForFunction(() => document.querySelectorAll("#errores-grupo-body li").length > 0);
  const temasGrupo = () => page.evaluate(() => [...document.querySelectorAll("#errores-grupo-body > ol:not([data-celadas]) > li")].map((li) => {
    const a = li.querySelector("a");
    return li.querySelector("span").textContent + (a ? " → " + a.getAttribute("href") : "");
  }).join(" // "));
  igual("los temas de todo el grupo, con su nombre y a dónde practicarlos; lo desconocido y «otra» no salen", await temasGrupo(),
    "Clavada · 5 errores en 2 alumnos → entreno/temas.html?tema=pin // Tenedor (ataque doble) · 1 error en 1 alumno → entreno/temas.html?tema=fork");
  igual("y se ve de verdad", await page.evaluate(() => document.getElementById("errores-grupo-body").checkVisibility()), true);
  igual("las celadas en que más cae el grupo: solo las del banco, con el enlace a la línea", await page.evaluate(() =>
    [...document.querySelectorAll("#errores-grupo-body [data-celadas] > li")].map((li) => li.querySelector("span").textContent + " → " + li.querySelector("a").getAttribute("href")).join(" // ")),
    "«Celada Blackburne» · 3 veces en 2 alumnos → entreno/aperturas.html?linea=blackburne");
  const antesCelada = await page.evaluate(() => window.__escrituras.length);
  await page.getByRole("button", { name: "Armar un plan de clase con esta celada" }).click();
  await page.waitForFunction(() => /Listo|No se pudo/.test((document.querySelector('#errores-grupo-body [role="status"]') || {}).textContent || ""), null, { timeout: 8000 }).catch(() => {});
  const planC = await page.evaluate((desde) => window.__escrituras.slice(desde).map((e) => ({ t: e.etiqueta, f: e.fila })), antesCelada);
  const cabC = planC.filter((e) => e.t === "from:planes_clase"), itemsC = planC.filter((e) => e.t === "from:plan_items").map((e) => e.f);
  igual("el plan de la celada: uno, a nombre de quien da clase, con la línea en las notas", cabC.length === 1 && cabC[0].f.profesor_id === "prof-1" && cabC[0].f.titulo === "Celada: «Celada Blackburne»" && /La línea: 1\.e4 e5 2\.Cf3 Cc6 3\.Ac4 Cd4 4\.Cxe5 Dg5 5\.Cxf7/.test(cabC[0].f.notas || ""), true);
  // La posición final, reproducida desde el banco con chess.js (no escrita a mano).
  const finalBlackburne = (() => { const { Chess } = require("chess.js"); const g = new Chess(); require("../js/aperturas-lineas.js").LINEAS.find((l) => l.id === "blackburne").jugadas.forEach((m) => g.move(m)); return g.fen(); })();
  igual("dos posiciones: donde cayó el grupo y cómo termina la línea (reproducida con chess.js)", itemsC.map((x) => x.tipo + ":" + x.titulo + ":" + x.fen).join(" | "),
    "posicion:Aquí se cae en la «Celada Blackburne»:r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4 | posicion:Así termina la «Celada Blackburne»:" + finalBlackburne);

  /* EL ÍNDICE DE LA CLASE. Antes acá salían tres listas de los mismos alumnos
     —precisión, asistencia y entrenamiento— una detrás de otra y sin corte: con
     cien alumnos son trescientas filas y no se encuentra a nadie. Lo que se
     comprueba es que el índice diga lo de cada quien y que se pueda entrar
     tocándolo, que es lo que reemplaza al <select> de cien nombres. */
  console.log("-- El índice de la clase");
  igual("una fila por alumno, con su nivel y si está entrenando",
    await filaLimpia(page, "alumnos-tbody", 0), "Ana Rojas 7A | 3/4 | 1 h 35 min | 7/10 · 70% | Intermedio | ✅ Esta semana");
  igual("y a quien no hizo el diagnóstico se le dice, no se le pinta un hueco",
    await filaLimpia(page, "alumnos-tbody", 1), "Bruno Mena 7B | 1/4 · 2 faltas justificadas | 10 min | 1/4 · 25% | Sin diagnóstico | ✅ Esta semana");
  igual("con todos a la vista, el conteo no habla de corte",
    await page.textContent("#alumnos-cuenta"), "3 alumnos");

  /* Los dos paneles del público van plegados —no son sus alumnos y ocupaban el
     primer lugar de la página—, así que su conteo TIENE que leerse sin abrirlos:
     si no, hay que abrir los dos en cada visita solo para saber si llegó algo. */
  console.log("-- Lo que no es de sus alumnos, plegado");
  igual("el panel de arbitraje arranca cerrado",
    await page.evaluate(() => document.getElementById("arbitrajes-publicos").closest("details").open), false);
  igual("pero dice cuántos hay y cuántos faltan por responder sin abrirlo",
    await page.textContent("#arbitrajes-resumen"), "1005 exámenes recibidos · 502 sin responder");
  igual("y el de visitantes también arranca cerrado",
    await page.evaluate(() => document.getElementById("diagnosticos-visitantes").closest("details").open), false);

  /* Lo que pide atención va escrito dentro de la pregunta que lo contesta,
     no en una franja aparte que llevaba al mismo tema. Se mide lo que se VE
     (checkVisibility), no la clase. */
  console.log("-- Lo que pide atención, dentro de su pregunta");
  const pendientes = () => page.evaluate(() => [...document.querySelectorAll("#preguntas-rapidas button")]
    .filter((b) => b.checkVisibility()).map((b) => b.textContent));
  igual("ya no hay una franja aparte", await page.evaluate(() => !!document.getElementById("atencion")), false);
  igual("cada pregunta dice lo que falta, con su número", await pendientes(),
    ["¿Quién no está entrenando?", "¿Quién viene a clase?", "¿Cómo contestan en clase?",
     "¿Qué nivel tiene cada uno? · ⚠️ 2 sin diagnóstico · 1 plan sin compartir"]);
  igual("y el rótulo avisa qué quiere decir la marca", await page.textContent("#preguntas-rapidas-titulo"),
    "Preguntas de siempre · lo marcado con ⚠️ pide atención");
  await page.click('#preguntas-rapidas button[data-tema="diagnostico"]');
  await page.waitForFunction(() => !document.getElementById("topic-report").classList.contains("hidden"));
  igual("y tocarla deja el filtro puesto, no solo avisa",
    await page.inputValue("#topic-filter"), "diagnostico");
  await page.selectOption("#topic-filter", "");
  await page.waitForFunction(() => !document.getElementById("teacher-report").classList.contains("hidden"));

  // Tocar a un alumno es lo que reemplaza a buscarlo dentro del <select>.
  console.log("-- Entrar a un alumno desde el índice");
  await page.click("#alumnos-tbody button[data-abrir]");
  await page.waitForFunction(() => !document.getElementById("student-report").classList.contains("hidden"));
  igual("abre SU informe y deja el filtro donde corresponde",
    [await page.inputValue("#student-filter"), await page.textContent("#student-report-title")].join(" | "),
    "a-1 | 🚩 Últimas asignaciones de Ana Rojas");

  /* Veinticinco números de golpe no los lee nadie: los diecisiete de segunda
     fila nacen escondidos (las ocho de siempre más las nueve de los módulos que
     se sumaron: Temas, Visualización, Tipos, el tipo más flojo, Aperturas,
     Precisión, el tema más flojo, los Finales contra la máquina y las casillas
     de Coordenadas). Se mide el display que
     calcula el navegador, no la clase. */
  const escondidas = () => page.evaluate(() =>
    [...document.querySelectorAll("#stat-cards [data-extra]")]
      .filter((d) => getComputedStyle(d).display === "none").length);
  igual("las diecisiete secundarias nacen escondidas", await escondidas(), 17);
  igual("y las que se miran siguen a la vista", await page.evaluate(() =>
    [...document.querySelectorAll("#stat-cards > div")].filter((d) => getComputedStyle(d).display !== "none").length), 8);
  await page.click("#stat-cards-ver");
  igual("el botón las destapa todas", await escondidas(), 0);
  await page.click("#stat-cards-ver");
  igual("y las vuelve a guardar", await escondidas(), 17);
  await page.selectOption("#student-filter", "");
  await page.waitForFunction(() => !document.getElementById("teacher-report").classList.contains("hidden"));

  console.log("-- Pedido por páginas");
  igual("exámenes recibidos (1005, no 1000)", await page.evaluate(() => {
    const c = [...document.querySelectorAll("#arbitrajes-publicos p")].find((p) => p.textContent.trim() === "exámenes recibidos");
    return c ? c.previousElementSibling.textContent.trim() : null;
  }), "1005");
  igual("páginas pedidas", await page.evaluate(() =>
    window.__consultas.filter((c) => c.etiqueta === "from:arbitrajes_publicos").length), 2);

  console.log("-- Un alumno puntual");
  /* Se vuelve a cero antes de entrar: más arriba ya se entró a este mismo
     alumno desde el índice, y lo que se mira abajo es cuántas consultas cuesta
     UNA visita — no cuántas van en toda la corrida. */
  await page.evaluate(() => { window.__consultas.length = 0; });
  await page.selectOption("#student-filter", "a-1");
  await page.waitForFunction(() => !document.getElementById("student-report").classList.contains("hidden"));
  igual("Asignaciones respondidas", await tarjeta(page, "Asignaciones respondidas"), "10");
  igual("Correctas", await tarjeta(page, "Correctas"), "7");
  igual("Precisión", await tarjeta(page, "Precisión"), "78%");
  /* El emoji de cada tarjeta es adorno: el lector lo leía delante de la cifra
     («dardo 78% Precisión»). Va con aria-hidden. */
  igual("el emoji de las tarjetas no lo lee el lector", await page.evaluate(() =>
    [...document.querySelectorAll("#stat-cards > div")].filter((d) => d.children[0].getAttribute("aria-hidden") !== "true").length), 0);
  /* Las cifras se leían en un texto corrido («78% Precisión 3/4 Asistencia…»)
     sin saber qué número iba con qué: cada tarjeta es un elemento de la lista
     y se lee con el nombre delante («Precisión: 78 %»). Se mide lo que llega
     al lector: el texto sin lo que va con aria-hidden. */
  igual("las cifras son una lista, una tarjeta por elemento", await page.evaluate(() => {
    const c = document.getElementById("stat-cards");
    return [c.getAttribute("role"), [...c.children].every((d) => d.getAttribute("role") === "listitem")];
  }), ["list", true]);
  igual("y cada una se lee «nombre: cifra»", await page.evaluate(() => {
    const leido = (el) => { const k = el.cloneNode(true); k.querySelectorAll('[aria-hidden="true"]').forEach((x) => x.remove()); return k.textContent.replace(/\s+/g, " ").trim(); };
    const cards = [...document.querySelectorAll("#stat-cards > div")];
    const de = (nombre) => { const d = cards.find((x) => x.children[2] && x.children[2].textContent.trim() === nombre); return d ? leido(d) : null; };
    return [de("Precisión"), de("Asistencia (75%)")];
  }), ["Precisión: 78 %", "Asistencia (75 %): 3/4"]);
  /* El resumen desplegable del diagnóstico («🧭 … +»): ni la brújula ni el
     «+» llegan al lector. */
  await page.waitForFunction(() => /Diagnóstico y plan/.test(document.getElementById("diagnostico-title").textContent), null, { timeout: 5000 }).catch(() => {});
  igual("el título del diagnóstico no lee la brújula ni el «+»", await page.evaluate(() => {
    const s = document.querySelector("#diagnostico-report > summary").cloneNode(true);
    s.querySelectorAll('[aria-hidden="true"]').forEach((x) => x.remove());
    return /🧭|\+/.test(s.textContent) ? s.textContent.trim() : /^Diagnóstico y plan de entrenamiento — /.test(s.textContent.trim());
  }), true);
  igual("Pendientes de revisar", await tarjeta(page, "Pendientes de revisar"), "1");
  igual("Asistencia", await tarjeta(page, "Asistencia (75%)"), "3/4");
  igual("Tiempo total en la plataforma", await tarjeta(page, "Tiempo total en la plataforma"), "1 h 35 min");
  igual("Temas de cursos estudiados", await tarjeta(page, "Temas de cursos estudiados"), "3");
  /* Del tipo más flojo, derecho a Tareas con el renglón armado
     (verificar-tareas.js prueba que llegue armado). */
  igual("el tipo más flojo trae «Mandarle 10 de La balanza», con el alumno, el tipo y la cantidad",
    await page.evaluate(() => {
      const a = document.querySelector("#stat-cards a[data-tipo-flojo]");
      return a ? [a.textContent, a.getAttribute("href")].join(" | ") : null;
    }), "Mandarle 10 de La balanza → | tareas.html?alumno=a-1&material=tipos&recorte=balanza&cantidad=10");
  // El plan dice, al lado de cada enlace, cuánto se hizo ahí desde el
  // diagnóstico; los recursos que no dejan rastro (una ficha, una página de
  // juego) no llevan número, y lo que no se tocó dice «todavía nada».
  await page.waitForFunction(() => document.querySelector("#plan-cuerpo .plan-avance"), { timeout: 5000 });
  igual("el plan marca lo hecho desde el diagnóstico", await page.evaluate(() => {
    const a = document.querySelector('#plan-cuerpo a[data-clave="actividad:diagnostico"]');
    return a && a.nextElementSibling ? a.nextElementSibling.textContent : null;
  }), " (✓ 1 hecho)");
  igual("y lo que no se tocó dice «todavía nada»", await page.evaluate(() =>
    [...document.querySelectorAll("#plan-cuerpo a[data-clave]")].filter((a) => a.dataset.clave !== "actividad:diagnostico")
      .every((a) => a.nextElementSibling && a.nextElementSibling.textContent === " (todavía nada)")), "true");
  igual("los recursos sin rastro no llevan número", await page.evaluate(() =>
    [...document.querySelectorAll("#plan-cuerpo a:not([data-clave])")].every((a) => !(a.nextElementSibling && a.nextElementSibling.classList.contains("plan-avance")))), "true");
  igual("historial (quince como mucho)", await page.evaluate(() => document.querySelectorAll("#student-history li").length), 3);
  // Se comprueban los hechos, no el texto entero de la tarjeta: ahí conviven
  // otros controles (desbloquear temas) que van creciendo y no son de esta
  // prueba. Una comprobación que se rompe cuando alguien agrega un botón al
  // lado deja de decir nada.
  igual("cursos del alumno", await page.evaluate(() => {
    const t = [...document.querySelectorAll("#cursos-report-body > div")]
      .map((d) => d.textContent.replace(/\s+/g, " "));
    return [
      t.length,
      t[0].includes("Finales prácticos3/8 · 38%"),
      t[0].includes("Último tema estudiado: La oposición (09 sept 2026)"),
      t[1].includes("Táctica básica1/1 · 100%"),
      t[1].includes("Último tema estudiado: El tenedor (08 sept 2026)"),
    ].join(",");
  }), "2,true,true,true,true");
  igual("ficha de diagnóstico visible", await page.evaluate(() => !document.getElementById("diagnostico-report").classList.contains("hidden")), "true");

  /* El código FIDE también lo pone el profesor, junto al Elo del alumno: se
     lee el guardado y el último Elo oficial (el mes más reciente, no el
     primero), y guardar va por guardar_fide_id() y después pide la lectura a
     elo-fide para ESE alumno. Ver «El Elo oficial, mes a mes». */
  console.log("-- El código FIDE desde Informes");
  await page.waitForFunction(() => /Elo oficial/.test((document.getElementById("fide-alumno-msg") || {}).textContent || ""), null, { timeout: 5000 });
  igual("se ve el código guardado del alumno", await page.inputValue("#fide-alumno"), "6501435");
  igual("y su último Elo oficial", await page.textContent("#fide-alumno-msg"), "Elo oficial (agosto): FIDE Estándar 2140 · Nacional 2275.");
  // Vive dentro de la ficha plegada del diagnóstico: se abre como lo haría el profe.
  await page.click("#diagnostico-report > summary");
  igual("al abrir la ficha, el campo se ve", await page.evaluate(() => document.getElementById("fide-alumno").checkVisibility()), true);
  await page.fill("#fide-alumno", "65a");
  await page.click("#fide-alumno-guardar");
  igual("un código con letras no llega a la base", [await page.textContent("#fide-alumno-msg"),
    await page.evaluate(() => (window.__rpcArgs || []).filter(([n]) => n === "guardar_fide_id").length)],
    ["El código FIDE son solo números (entre 4 y 10 cifras).", 0]);
  await page.fill("#fide-alumno", " 6530133 ");
  await page.click("#fide-alumno-guardar");
  await page.waitForFunction(() => /septiembre/.test(document.getElementById("fide-alumno-msg").textContent), null, { timeout: 5000 });
  igual("se guarda para ese alumno, sin espacios", await page.evaluate(() =>
    JSON.stringify((window.__rpcArgs || []).filter(([n]) => n === "guardar_fide_id").map(([, a]) => a))), JSON.stringify([{ p_persona: "a-1", p_fide_id: "6530133" }]));
  igual("y se pide la lectura a elo-fide para ese alumno", await page.evaluate(() =>
    JSON.stringify(window.__funcion.filter((f) => f.funcion === "elo-fide"))), JSON.stringify([{ funcion: "elo-fide", action: "actualizar", student_id: "a-1" }]));
  igual("lo leído se ve", await page.textContent("#fide-alumno-msg"), "Elo oficial (septiembre): FIDE Estándar 2152 · Nacional 2268.");
  igual("y pasa al Elo del alumno", [await page.inputValue("#elo-alumno"), await page.inputValue("#elo-alumno-tipo")], ["2152", "fide"]);

  /* En qué usó su tiempo. Lo que se rompe callado acá: un curso que no sale
     porque no tiene ejercicios (que es justo lo que el pedido vino a sumar), un
     conteo inventado sobre una sección de contenido, o el nombre del curso
     escrito como su dirección. */
  console.log("-- En qué usó su tiempo");
  await page.waitForFunction(() => document.querySelectorAll("#tiempo-body table.tiempo-tabla tbody tr").length > 0);
  igual("se ve de verdad", await page.evaluate(() =>
    getComputedStyle(document.getElementById("tiempo-report")).display === "none" ? "no" : "sí"), "sí");
  igual("una fila por sección usada, y la de paso no", await page.evaluate(() =>
    [...document.querySelectorAll("#tiempo-body table.tiempo-tabla tbody tr")].map((tr) =>
      [...tr.children].map((c) => c.textContent.replace(/\s+/g, " ").trim()).join(" | "))),
    ["🧩 Ejercicios 4×4 | 1 h 2 min | 12 ejercicios",
     "🏛️ Curso: El mapa de los finales | 25 min | Estudió el contenido",
     "📚 Estudio (fichas) | 8 min | —",
     "♚ Mates | menos de 1 min | 1 mate"]);
  /* El mismo tiempo, por dirección del entrenamiento (js/direcciones-entrenamiento.js).
     Lo que se rompe callado: el curso y el tiempo de Estudio, que mezclan
     direcciones, metidos en el porcentaje (inflan lo que no saben), o
     desaparecidos sin decirlo (el alumno parecería entrenar menos). */
  igual("el reparto por dirección se ve", await page.evaluate(() => {
    const b = document.querySelector("#tiempo-body .direcciones-reparto");
    return b && b.checkVisibility() ? "sí" : "no";
  }), "sí");
  igual("los ejercicios van a «Solución de ejercicios», con el porcentaje escrito", await page.evaluate(() =>
    [...document.querySelectorAll("#tiempo-body .direcciones-reparto tbody tr")].map((tr) =>
      [...tr.children].map((c) => c.textContent.replace(/\s+/g, " ").trim()).join(" | "))),
    ["Solución de ejercicios | 100 % | 1 h 3 min"]);
  igual("el curso y Estudio quedan aparte, con su nombre", await page.textContent("#tiempo-body .direcciones-aparte"),
    "Mezclan varias direcciones y no entran en el reparto: Curso: El mapa de los finales (25 min), Estudio (fichas) (8 min).");
  igual("pide el periodo de siempre al abrir y lo marca", await page.evaluate(() =>
    document.querySelector('#tiempo-body button[aria-pressed="true"]').textContent), "Desde siempre");
  // Se cuenta antes y después, sin vaciar la lista: lo que viene más abajo
  // mira las consultas de esta misma visita.
  const pedidasTiempo = () => page.evaluate(() =>
    window.__consultas.filter((c) => c.etiqueta === "rpc:tiempo_por_seccion").length);
  const antesTiempo = await pedidasTiempo();
  await page.click('#tiempo-body button[data-periodo="7"]');
  await page.waitForFunction(() => document.querySelector('#tiempo-body button[data-periodo="7"]').getAttribute("aria-pressed") === "true");
  igual("cambiar de periodo vuelve a preguntarle a la base", (await pedidasTiempo()) - antesTiempo, 1);
  await page.click('#tiempo-body button[data-periodo="siempre"]');

  /* "Cómo viene" es lo único del informe que contesta si MEJORA, y todo lo que
     se rompe acá se rompe callado: una semana vacía que desaparece hace subir
     una curva que en realidad se cayó, y un veredicto calculado sobre el
     periodo que no era se lee perfecto y dice lo contrario. */
  console.log("-- Cómo viene (la curva semanal)");
  await page.waitForFunction(() => !document.getElementById("evolucion-report").classList.contains("hidden")
    && document.querySelectorAll("#evolucion-body table tbody tr").length > 0);

  igual("se ve de verdad, no solo sin la clase", await page.evaluate(() =>
    getComputedStyle(document.getElementById("evolucion-report")).display === "none" ? "no" : "sí"), "sí");
  igual("el veredicto va escrito, no solo en color", await page.evaluate(() =>
    document.querySelector("#evolucion-body p").textContent.replace(/\s+/g, " ").trim()), "📈 Va subiendo");
  igual("y dice contra qué mes se compara", await page.evaluate(() =>
    document.querySelectorAll("#evolucion-body p")[1].textContent.replace(/\s+/g, " ").trim()),
    "40 ejercicios este último mes contra 4 el anterior (+900%).");

  // Las 12 semanas tienen que estar TODAS, vacías incluidas.
  igual("pinta las 12 semanas, vacías incluidas", await page.evaluate(() =>
    document.querySelectorAll("#evolucion-body table tbody tr").length), 12);
  igual("y el gráfico tiene una columna por semana", await page.evaluate(() =>
    document.querySelectorAll("#evolucion-body [data-semana]").length), 12);

  /* Una semana en cero se queda en CERO: se mide el alto que calcula el
     navegador, no la clase. Darle un mínimo visible la haría parecer una semana
     con algo, que es exactamente lo contrario de lo que pasó. */
  igual("una semana sin nada no dibuja barra", await page.evaluate(() => {
    const barra = (sem) => document.querySelector('[data-semana="' + sem + '"] [data-barra]')
      .getBoundingClientRect().height;
    return [Math.round(barra("2026-07-13")),          // vacía
            Math.round(barra("2026-09-21")) > 0,      // la mayor
            Math.round(barra("2026-09-07")) < Math.round(barra("2026-09-21"))].join(",");
  }), "0,true,true");

  // La tabla es la versión accesible, así que tiene que decir los MISMOS
  // números que la barra — y el gráfico va aria-hidden para no dejar doce
  // paradas de tabulador que leen peor que la tabla.
  igual("la tabla dice lo que devolvió la base", await page.evaluate(() => {
    const tr = document.querySelectorAll("#evolucion-body table tbody tr")[11];
    return [...tr.children].map((c) => c.textContent.trim()).join(" | ");
  }), "Semana del 21 sep | 20 | 4 | 1 h 35 min");

  console.log("-- Comparación de los dos diagnósticos");
  igual("compara con el anterior y dice las dos fechas", await page.evaluate(() => {
    const p = [...document.querySelectorAll("#evolucion-body p")].find((x) => x.textContent.includes("Del "));
    return p ? p.textContent.replace(/\s+/g, " ").trim().slice(0, 40) : null;
  }), "Del 2 de junio de 2026 al 18 de septiemb");
  igual("y en qué área subió, con los puntos escritos", await page.evaluate(() => {
    const f = [...document.querySelectorAll("#evolucion-body .grid")]
      .find((d) => d.firstElementChild.textContent.trim() === "Finales");
    return f ? f.textContent.replace(/\s+/g, " ").trim() : null;
  }), "Finales ▲ +40 puntos (30% → 70%)");
  igual("y en cuál bajó", await page.evaluate(() => {
    const f = [...document.querySelectorAll("#evolucion-body .grid")]
      .find((d) => d.firstElementChild.textContent.trim() === "Táctica");
    return f ? f.textContent.replace(/\s+/g, " ").trim() : null;
  }), "Táctica ▼ -20 puntos (60% → 40%)");
  // El diagnóstico del OTRO alumno no puede entrar en esta comparación.
  igual("no se cuela el diagnóstico de otro alumno", await page.evaluate(() =>
    window.__consultas.filter((c) => c.etiqueta === "from:training_progress")
      .every((c) => c.donde.some((d) => d[0] === "student_id" && d[1] === "a-1"))), "true");
  igual("y no se baja la tabla entera: va con límite", await page.evaluate(() =>
    window.__consultas.filter((c) => c.etiqueta === "from:training_progress")
      .every((c) => c.limite !== null)), "true");

  console.log("-- Tareas y exámenes");
  await page.waitForFunction(() => !document.getElementById("deberes-report").classList.contains("hidden"));
  igual("tareas del alumno", await page.evaluate(() => {
    const c = [...document.querySelectorAll("#deberes-body > div > div")].find((d) => d.querySelector("h3").textContent === "Tareas");
    return [...c.querySelectorAll("li")].map((li) => li.textContent.replace(/\s+/g, " ").trim()).join(" // ");
  }), "Le pusieron4 tareas // Terminadas2 de 4 // Renglones cumplidos5 de 9 // Se le pasó la fecha de1 tarea // Por hacer1 tarea · la próxima vence el 25 de septiembre");
  igual("exámenes del alumno", await page.evaluate(() => {
    const c = [...document.querySelectorAll("#deberes-body > div > div")].find((d) => d.querySelector("h3").textContent === "Exámenes");
    return [...c.querySelectorAll("li")].map((li) => li.textContent.replace(/\s+/g, " ").trim()).join(" // ");
  }), "Rendidos3 exámenes // Nota promedio7,50 de 10 // Mejor nota9,25 de 10 // Se le pasó la fecha de1 examen // Por rendir1 examen · hasta el 27 de septiembre");
  // Lo vencido se dice arriba y con todas las letras: si solo fuera un color,
  // quien no distingue el rojo no se entera de lo único urgente del bloque.
  igual("el aviso de lo vencido va primero", await page.evaluate(() => {
    const p = document.querySelector("#deberes-body > p");
    return p ? p.textContent.trim() : null;
  }), "Tiene 2 entregas vencidas sin hacer.");
  // LO QUE DE VERDAD IMPORTA: los números salen del RPC, no se cuentan acá.
  // Contándolos en la página, un profesor que comparte alumno con un colega
  // vería "0 tareas" sobre un alumno que tiene cuatro, y la página se vería
  // igual de bien.
  igual("los pide al RPC y no a las tablas", await page.evaluate(() =>
    [window.__consultas.filter((c) => c.etiqueta === "rpc:resumen_tareas_examenes").length,
     window.__consultas.filter((c) => c === "from:tareas" || c === "from:examenes" || c === "from:tarea_items").length].join(",")),
    "1,0");

  console.log("-- Errores de sus partidas");
  await page.waitForFunction(() => document.querySelector("#errores-body ul"), null, { timeout: 8000 }).catch(() => {});
  igual("el bloque se ve", await page.evaluate(() => document.getElementById("errores-report").checkVisibility()), "true");
  igual("el resumen cuenta lo suyo y nada más", await page.evaluate(() =>
    document.querySelector("#errores-body > p").textContent.trim()),
    "4 partidas revisadas · 6 errores (4 en que regaló, 2 en que se le escapó la ventaja) · 2 ya resueltos.");
  igual("y lo que más se repite, por tema", await page.evaluate(() =>
    document.querySelectorAll("#errores-body > p")[1].textContent.trim()), "Lo que más se repite: clavadas (3), tenedores (1).");
  igual("la curva de errores por partida, mes a mes, hablando de él (las viejas sin cuenta no entran)", await page.evaluate(() => {
    const c = document.querySelector("#errores-body [data-curva]");
    return c && c.checkVisibility() ? [c.firstElementChild.textContent].concat([...c.querySelectorAll("li")].map((li) => li.textContent)).join(" // ") : null;
  }), "¿Comete menos errores? Errores por partida revisada, mes a mes: // agosto de 20263 por partida · 1 partida // septiembre de 20260,5 por partida · 2 partidas");
  igual("se ven los 5 más recientes", await page.evaluate(() =>
    [...document.querySelectorAll("#errores-body > ul > li")].filter((li) => li.checkVisibility()).length), 5);
  igual("el primero, con la jugada en castellano y las buenas", await page.evaluate(() =>
    document.querySelector("#errores-body li").innerText.replace(/\s+/g, " ").trim()),
    "Partida del 26 sept · jugada 11 — regaló · clavada Jugó Cxf7 (+0,1 → −4,5). Lo bueno: Axf7+ o 0-0. ✓ Ya lo resolvió ★★★");
  igual("lo sin resolver lo dice escrito, no solo en color", await page.evaluate(() =>
    document.querySelectorAll("#errores-body li")[2].innerText.includes("✗ Todavía no lo resolvió")), "true");
  await page.click("#errores-body button");
  igual("«Ver todos» abre el resto y dice que está abierto", await page.evaluate(() =>
    [[...document.querySelectorAll("#errores-body > ul > li")].filter((li) => li.checkVisibility()).length,
     document.querySelector("#errores-body button").getAttribute("aria-expanded")].join()), "6,true");
  igual("lo que no tiene forma de ejercicio no se pinta (ni se ejecuta)", await page.evaluate(() =>
    [document.getElementById("errores-body").innerHTML.includes("onerror"), !!document.querySelector("#errores-body img")].join()), "false,false");
  igual("lo de otra alumna no se cuela", await page.evaluate(() => document.getElementById("errores-body").textContent.includes("De Bea")), "false");
  await page.waitForFunction(() => document.getElementById("partidas-torneo"), null, { timeout: 8000 }).catch(() => {});
  igual("al pie, sus partidas de torneo: cuántas y cómo le fue", await page.evaluate(() =>
    document.querySelector("#partidas-torneo p").textContent.trim()),
    "2 partidas: 1 ganada, 1 tablas, 0 perdidas. Al anotarlas se revisan con el motor: sus errores salen arriba como «Partida de torneo».");
  igual("cada una con el día, el color, el resultado, el Elo del rival y el torneo", await page.evaluate(() =>
    [...document.querySelectorAll("#partidas-torneo li > p")].map((p) => p.textContent).join(" // ")),
    "27 sept 2026 · con negras · ganó · rival de 1620 Elo · 5 jugadas · Abierto de Heredia, ronda 2 // 13 sept 2026 · con blancas · tablas · 6 jugadas");
  igual("las jugadas, plegadas y en castellano; la que es HTML no se pinta ni se ejecuta", await page.evaluate(() => {
    const d = document.querySelector("#partidas-torneo details");
    const antes = d.querySelector("p").checkVisibility();
    d.open = true;
    return [antes, d.querySelector("p").textContent, !!document.querySelector("#partidas-torneo img"), window.__xss || 0].join(" | ");
  }), "false | 1. e4 c5 2. Cf3 d6 3. d4 cxd4 4. Cxd4 Cf6 5. Cc3 a6 | false | 0");
  igual("la partida de otra alumna no se cuela, y se pide la de ESE alumno con tope", await page.evaluate(() => {
    const c = window.__consultas.find((x) => x.etiqueta === "from:partidas_torneo");
    return [document.getElementById("partidas-torneo").textContent.includes("De Bea"), c ? JSON.stringify(c.donde) : null].join(" | ");
  }), 'false | [["student_id","a-1"]]');
  await (await page.$("#errores-report")).screenshot({ path: "/tmp/informes-errores.png" }).catch(() => {});

  // Llevar sus errores a un plan de clase (quien da clase: prof-1 es profesor).
  const antesPlan = await page.evaluate(() => window.__escrituras.length);
  await page.getByRole("button", { name: /errores a un plan de clase/ }).click();
  await page.waitForFunction(() => /Listo|No se pudo/.test((document.querySelector('#errores-body [role="status"]') || {}).textContent || ""), null, { timeout: 8000 }).catch(() => {});
  const plan = await page.evaluate((desde) => window.__escrituras.slice(desde).map((e) => ({ t: e.etiqueta, f: e.fila })), antesPlan);
  const cab = plan.filter((e) => e.t === "from:planes_clase");
  const renglones = plan.filter((e) => e.t === "from:plan_items").map((e) => e.f);
  igual("crea UN plan, a nombre de quien da clase y con el nombre del alumno", cab.length === 1 && cab[0].f.profesor_id === "prof-1" && /Errores de las partidas de Ana Rojas/.test(cab[0].f.titulo), "true");
  igual("una posición por error (los 6 que tienen forma; el de HTML no entra)", renglones.length, 6);
  igual("todas de tipo posición, colgadas del plan nuevo y con su FEN", renglones.every((x) => x.tipo === "posicion" && x.fen && x.plan_id && x.plan_id.indexOf("planes_clase-") === 0), "true");
  igual("primero las que no resolvió", renglones.slice(0, 4).map((x) => x.titulo.split(" · ").slice(0, 2).join(" · ")).join(" | "),
    "Partida del 24 sept · jugada 9 | Partida del 23 sept · jugada 8 | Partida del 22 sept · jugada 7 | Partida del 21 sept · jugada 6");
  igual("la pregunta del profe dice qué se jugó y qué era lo bueno", renglones[0].pregunta, "¿Qué jugarías? En la partida se jugó Cxf7; lo bueno: Axf7+ o 0-0.");
  igual("y ofrece abrir ESE plan", /^planes\.html\?plan=planes_clase-\d+$/.test(await page.evaluate(() => { const a = document.querySelector('#errores-body [role="status"] a'); return a ? a.getAttribute("href") : ""; })), "true");
  igual("lo pide acotado a ESE alumno y a sus tres claves", await page.evaluate(() => {
    const c = window.__consultas.find((x) => x.etiqueta === "from:training_state");
    return c ? JSON.stringify(c.donde) : null;
  }), JSON.stringify([["student_id", "a-1"]]));

  console.log("-- Trofeos e insignias");
  await page.waitForFunction(() => document.querySelector("#premios-body [data-insignias]"), null, { timeout: 8000 });
  igual("el bloque de premios se ve", await page.evaluate(() => document.getElementById("premios-report").checkVisibility()), "true");
  igual("con los trofeos y las insignias del alumno, en la voz de quien mira", await page.evaluate(() =>
    document.getElementById("premios-body").innerText.replace(/\s+/g, " ").trim()),
    "🏆 9 trofeos 9 trofeos por respuestas correctas en clase. 🏅 3 insignias 💬 Buen comentario × 3 Las últimas 💬 Buen comentario — Preguntó por qué no Cxe5 20 sept");
  igual("los pide para ESE alumno", await page.evaluate(() =>
    window.__consultas.filter((c) => c.etiqueta === "rpc:premios_de_alumno").length > 0), "true");

  console.log("-- Informes a la casa");
  /* Este panel y el de «Acceso a la cuenta» van PLEGADOS: son de administración
     y se usan una vez cada tanto, así que abiertos en cada informe de alumno son
     media pantalla de formulario que no se venía a ver. Se abren como los abre
     una persona —tocando el encabezado—, y eso comprueba de paso que se pueda
     llegar a ellos: un panel plegado que no abre se ve igual que uno que no
     está. */
  await page.click("#encargados-report > summary");
  await page.waitForSelector("#enc-nombre", { state: "visible" });
  igual("y el de acceso a la cuenta también abre", await (async () => {
    await page.click("#acceso-report > summary");
    return page.isVisible("#acceso-reenviar");
  })(), true);
  igual("el encargado aparece con su frecuencia y su último envío", await page.evaluate(() => {
    const f = document.querySelector("#encargados-lista > div");
    return [f.children[0].textContent.replace(/\s+/g, " ").trim(), f.querySelector("select").value].join(" | ");
  }), "Mamá de Anamama@x.cr · último envío el 08 sept 2026 | semanal");

  await page.evaluate(() => { window.__escrituras.length = 0; });
  await page.fill("#enc-nombre", "Papá de Ana");
  await page.fill("#enc-email", "papa@x.cr");
  await page.selectOption("#enc-frecuencia", "mensual");
  await page.click("#enc-agregar");
  await page.waitForFunction(() => window.__escrituras.length > 0);
  igual("agregar un encargado manda lo correcto", await page.evaluate(() => window.__escrituras[0]),
    { etiqueta: "from:encargados", donde: [], dentro: [], accion: "insert",
      fila: { student_id: "a-1", nombre: "Papá de Ana", email: "papa@x.cr", frecuencia: "mensual",
              hora_envio: 7, dia_semana: null, creado_por: "prof-1" } });

  await page.evaluate(() => {
    window.__funcion.length = 0;
    [...document.querySelectorAll("#encargados-lista button")].find((b) => b.textContent === "Enviar ahora").click();
  });
  await page.waitForFunction(() => window.__funcion.length > 0);
  igual("«enviar ahora» le pide a la función ese encargado", await page.evaluate(() => window.__funcion[0]),
    { action: "enviar_ahora", encargado_id: "enc-1" });

  /* Quitar el que uno apuntó no pregunta: se quita, y «Deshacer» lo devuelve
     TAL CUAL (mismo id, hora y último envío). El que apuntó otra persona sí se
     pregunta, porque la política de insert no dejaría devolverlo. */
  const quitarA = (correo) => page.evaluate((c) => {
    window.__escrituras.length = 0; window.__avisos.length = 0;
    [...document.querySelectorAll("#encargados-lista button")].find((b) => b.getAttribute("aria-label") === "Quitar a " + c).click();
  }, correo);
  await quitarA("Tía de Ana");
  await page.waitForFunction(() => window.__escrituras.some((e) => e.accion === "delete"));
  igual("quitar el propio: sin preguntar, borra ESE", await page.evaluate(() =>
    [window.__avisos.filter((a) => /¿Quitar/.test(a)).length, JSON.stringify(window.__escrituras[0].donde)]), [0, '[["id","enc-2"]]']);
  await page.waitForSelector("[data-avisos-deshacer]", { state: "visible" });
  await page.click("[data-avisos-deshacer]");
  await page.waitForFunction(() => window.__escrituras.some((e) => e.accion === "insert"));
  igual("«Deshacer» lo vuelve a insertar tal cual", await page.evaluate(() =>
    window.__escrituras.find((e) => e.accion === "insert").fila),
    { id: "enc-2", student_id: "a-1", nombre: "Tía de Ana", email: "tia@x.cr", frecuencia: "mensual",
      activo: true, hora_envio: 18, dia_semana: null, ultimo_envio_at: "2026-09-01T12:00:00Z",
      creado_por: "prof-1", created_at: "2026-09-02T10:00:00Z" });
  await page.waitForFunction(() => window.__avisos.some((a) => /vuelve a recibir/.test(a)));
  await page.evaluate(() => { window.__cancelarAvisos = true; });
  await quitarA("Mamá de Ana");
  await page.waitForFunction(() => window.__avisos.some((a) => /¿Quitar a mama@x\.cr\?/.test(a)));
  await page.waitForTimeout(200);
  igual("el que apuntó otra persona se pregunta, y cancelar no borra nada",
    await page.evaluate(() => window.__escrituras.length), 0);
  await page.evaluate(() => { window.__cancelarAvisos = false; });

  await page.evaluate(() => { window.__funcion.length = 0; });
  await page.selectOption("#enc-ver-frecuencia", "mensual");
  await page.click("#enc-descargar");
  await page.waitForFunction(() => window.__funcion.length > 0);
  igual("descargar pide el MISMO informe que sale por correo, del periodo elegido",
    await page.evaluate(() => window.__funcion[0]),
    { action: "vista_previa", student_id: "a-1", frecuencia: "mensual" });

  /* «El mismo día y hora para todos»: dos escrituras sobre los alumnos del
     informe, la hora a todos y el día solo a los semanales. */
  igual("el mismo día y hora para todos: se ve y dice a cuántos alumnos", await page.evaluate(() =>
    [document.getElementById("enc-todos").checkVisibility(), document.getElementById("enc-todos-ayuda").textContent.match(/tus \d+ alumnos/)[0]]),
    [true, "tus 3 alumnos"]);
  await page.evaluate(() => { window.__escrituras.length = 0; });
  await page.selectOption("#enc-todos-dia", "2");
  await page.selectOption("#enc-todos-hora", "15");
  await page.click("#enc-todos-aplicar");
  await page.waitForFunction(() => window.__escrituras.length >= 2);
  igual("la hora a todos los encargados de esos alumnos, el día solo a los semanales", await page.evaluate(() =>
    window.__escrituras.map((e) => ({ accion: e.accion, fila: e.fila, donde: e.donde, dentro: e.dentro }))),
    [{ accion: "update", fila: { hora_envio: 15 }, donde: [], dentro: [["student_id", ["a-1", "a-2", "a-3"]]] },
     { accion: "update", fila: { dia_semana: 2 }, donde: [["frecuencia", "semanal"]], dentro: [["student_id", ["a-1", "a-2", "a-3"]]] }]);
  await page.waitForFunction(() => /Listo/.test(document.getElementById("enc-todos-msg").textContent));
  igual("y dice cuántos cambió", await page.evaluate(() => document.getElementById("enc-todos-msg").textContent),
    "Listo: 2 encargados ahora lo reciben los martes a las 3:00 p. m.");

  console.log("-- Sus aperturas");
  await page.click("#aperturas-alumno-report > summary");
  await page.waitForFunction(() => document.querySelector("#aperturas-alumno-cuerpo [data-analisis-resultado]"), null, { timeout: 15000 });
  const ap = await page.evaluate(() => {
    const c = document.getElementById("aperturas-alumno-cuerpo");
    const t = c.textContent.replace(/\s+/g, " ");
    return {
      lineas: [...c.querySelectorAll("ul")][0] ? [...c.querySelectorAll("ul")].slice(0, 2).map((u) => [...u.querySelectorAll("li")].map((li) => li.textContent).join(" | ")) : [],
      cruce: [...c.querySelectorAll("[data-analisis-cruce] li")].map((li) => li.textContent),
      fuerte: /Puntos fuertes/.test(t) && /Rinde más con blancas/.test(t),
      debil: /Puntos débiles/.test(t) && /Con negras saca menos/.test(t),
      bruno: /De Bruno/.test(t),
      boton: !!c.querySelector("[data-analisis-analizar]"),
      cuentas: /Lichess: ana_123/.test(t),
    };
  });
  igual("lo que armó en «Mi repertorio», en la notación de acá", ap.lineas, ["Londres: 1.d4 d5 2.Af4", "Siciliana: 1.e4 c5"]);
  igual("comparado con lo que juega", ap.cruce, [
    "Con blancas preparó 1.d4, pero en sus partidas abre sobre todo 1.e4 (100 % de 14); 1.d4 no aparece en sus partidas.",
    "Contra 1.e4 preparó 1…c5, pero contesta sobre todo 1…e5 (100 % de 8).",
  ]);
  igual("con sus puntos fuertes y débiles, sus cuentas y nada de otro alumno", [ap.fuerte, ap.debil, ap.cuentas, ap.bruno], [true, true, true, false]);
  igual("quien le da clase puede volver a analizar", ap.boton, true);

  console.log("-- Su estilo de juego (la prueba de estilo)");
  await page.waitForFunction(() => document.querySelector("#estilo-alumno-cuerpo [data-estilo-recomendacion]"), null, { timeout: 15000 });
  const es = await page.evaluate(() => {
    const c = document.getElementById("estilo-alumno-cuerpo");
    const t = c.textContent.replace(/\s+/g, " ");
    return {
      ejes: [...c.querySelectorAll("[data-eje]")].map((x) => x.dataset.eje + ":" + x.dataset.etiqueta),
      grupos: [...c.querySelectorAll("[data-grupo]")].map((x) => x.dataset.grupo),
      fecha: /Prueba del 2 de octubre de 2026/.test(t),
      anteriores: /Pruebas anteriores/.test(t) && /2 de julio de 2026/.test(t),
      // La de julio es de la versión 1: sus tres ejes, separados por « · ».
      ejesDeJulio: ((/2 de julio de 2026: ([^.]*)\./.exec(t) || [])[1] || "").split(" · ").length,
      bruno: /15 de agosto/.test(t),
      seguir: !!c.querySelector("[data-estilo-seguir]"),
      tercera: /Eligió/.test(t),
    };
  });
  igual("los cuatro ejes, con atacar, mantener y la iniciativa claros", es.ejes.filter((x) => /^(ataque|cambios|material):/.test(x)), ["ataque:claro", "cambios:claro", "material:claro"]);
  igual("la prueba vieja (versión 1), con sus tres ejes y no con un cuarto", es.ejesDeJulio, 3);

  console.log("-- «¿Coincide con lo que ves?»: la opinión de su profe");
  const opinion = () => page.evaluate(() => {
    const c = document.getElementById("estilo-alumno-cuerpo");
    const mat = c.querySelector('[data-eje="material"]');
    return {
      grupos: [...c.querySelectorAll("[data-opinion-eje]")].map((x) => x.dataset.opinionEje),
      apretados: [...c.querySelectorAll('[data-opinion][aria-pressed="true"]')].map((b) => b.closest("[data-opinion-eje]").dataset.opinionEje + ":" + b.dataset.opinion + ":" + b.textContent),
      frase: mat ? mat.textContent : "",
      p: mat ? mat.querySelector(".absolute.-top-1").style.left : "",
      foco: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.opinion : null,
      estado: (c.querySelector('[data-opinion-eje="material"] [role="status"]') || {}).textContent || "",
      conOpinion: !!c.querySelector("[data-estilo-con-opinion]"),
    };
  });
  const op0 = await opinion();
  igual("tres botones en cada uno de sus cuatro ejes, ninguno marcado (la de otro alumno no cuenta)",
    [op0.grupos, op0.apretados, /lo que ve su profe/.test(op0.frase), op0.conOpinion], [["ataque", "estructura", "cambios", "material"], [], false, false]);
  await page.click('[data-opinion-eje="material"] [data-opinion="1"]');
  await page.waitForFunction(() => /Guardado/.test((document.querySelector('[data-opinion-eje="material"] [role="status"]') || {}).textContent || ""), null, { timeout: 8000 });
  const escOp = await page.evaluate(() => window.__escrituras.filter((e) => /estilo_opiniones/.test(e.etiqueta)));
  igual("guarda su opinión a su nombre, sobre este alumno, como upsert por alumno, profe y eje",
    escOp.map((e) => [e.accion, JSON.stringify(e.fila), e.opciones && e.opciones.onConflict]),
    [["upsert", JSON.stringify({ alumno_id: "a-1", profesor_id: "prof-1", eje: "material", opinion: 1 }), "alumno_id,profesor_id,eje"]]);
  const op1 = await opinion();
  igual("queda marcada («✓», no solo el color), cuenta en su perfil y lo dice, y el foco vuelve al botón",
    [op1.apretados, /lo que ve su profe/.test(op1.frase), op1.foco, op1.conOpinion], [["material:1:✓ Quedarse con el material"], true, "1", true]);
  igual("y mueve su perfil hacia lo que ve", parseFloat(op1.p) > parseFloat(op0.p), true);

  console.log("-- Un plan de 4 semanas con lo que se le recomendó");
  await page.click("[data-estilo-plan] button[aria-expanded]");
  const plan0 = await page.evaluate(() => {
    const c = document.querySelector("[data-estilo-plan]");
    return { abierto: c.querySelector("button[aria-expanded]").getAttribute("aria-expanded"), semanas: c.querySelectorAll("[data-plan-semana]").length,
      boton: c.querySelector("[data-plan-mandar]").textContent, visible: c.querySelector("[data-plan-mandar]").checkVisibility() };
  });
  igual("se abre (y lo dice), con sus cuatro semanas", [plan0.abierto, plan0.semanas, plan0.boton, plan0.visible], ["true", 4, "Mandar el plan (4 tareas)", true]);
  await page.uncheck('[data-plan-semana="4"] input[type=checkbox]');
  await page.fill("[data-estilo-plan] input[type=number]", "30");
  await page.dispatchEvent("[data-estilo-plan] input[type=number]", "change");
  igual("el profe saca la de repaso", await page.textContent("[data-plan-mandar]"), "Mandar el plan (3 tareas)");
  await page.evaluate(() => { window.__rpcArgs = []; });
  await page.click("[data-plan-mandar]");
  await page.waitForFunction(() => /Plan mandado/.test(document.querySelector("[data-estilo-plan] [role=status]:last-child").textContent), null, { timeout: 5000 });
  const tareasPlan = await page.evaluate(() => window.__rpcArgs.filter(([n]) => n === "crear_tarea").map(([, a]) => a));
  igual("manda tres tareas, solo a este alumno, una por semana y con los minutos que eligió",
    tareasPlan.map((a) => [JSON.stringify(a.p_alumnos), a.p_disponible_desde === null, a.p_items.length, a.p_items[1].meta_cantidad]),
    [['["a-1"]', true, 2, 30], ['["a-1"]', false, 2, 30], ['["a-1"]', false, 2, 30]]);
  igual("cada semana pide su línea recomendada", tareasPlan.map((a) => a.p_items[0].filtro_clave),
    ["blancas", "e4", "d4"].map((g) => ESTILO[0].recomendacion[g].principal.id));
  igual("lo que se le recomendó, en los tres grupos", es.grupos, ["blancas", "e4", "d4"]);
  igual("la fecha de su prueba, las anteriores, en tercera persona, nada de otro alumno, y el seguimiento",
    [es.fecha, es.anteriores, es.tercera, es.bruno, es.seguir], [true, true, true, false, true]);

  console.log("-- Unas palabras para la casa");
  await page.waitForFunction(() => /Practicó poco/.test((document.querySelector("[data-casa-situacion]") || {}).textContent || ""));
  const casa = () => page.evaluate(() => ({
    situacion: document.querySelector("[data-casa-situacion]").textContent,
    frases: [...document.querySelectorAll("[data-casa-frase]")].map((b) => b.getAttribute("data-casa-frase") + ": " + b.textContent.replace(/^\+/, "").trim()),
    recientes: [...document.querySelectorAll("[data-casa-recientes] li")].map((li) =>
      [li.querySelector("p").textContent, !!li.querySelector("button")].join(" | ")),
    nadieSeVe: document.querySelector("[data-casa-nadie]").checkVisibility(),
    seVe: document.getElementById("mensaje-casa-texto").checkVisibility(),
  }));
  let mc = await casa();
  igual("dice cómo viene, con la misma regla del correo", mc.situacion, "Esta semana: Practicó poco (2 días de 7).");
  igual("lo pide a la función, de ESE alumno y de la semana", await page.evaluate(() =>
    JSON.stringify((window.__situaciones || [])[0])), '{"action":"situacion","student_id":"a-1","frecuencia":"semanal"}');
  igual("la plantilla propia va primero, con el nombre puesto, y la de «va bien» no se ofrece",
    [mc.frases[0], mc.frases.some((f) => /Sigan así/.test(f))], ["propia: Ana puede más: lo vemos el jueves.(tuya)", false]);
  igual("las frases del sitio de «practicó poco», con los datos puestos",
    mc.frases.filter((f) => f.startsWith("sitio")).map((f) => f.slice(7)), [
      "Esta semana Ana practicó 2 días de 7. Con diez minutos casi todos los días se nota mucho la diferencia.",
      "Les propongo buscar un momento fijo para practicar en la casa, aunque sea corto: ayuda a crear el hábito.",
      "Lo que más le conviene practicar ahora es finales: lo tiene en su plan, dentro de la plataforma.",
      "Cualquier consulta, me pueden escribir.",
    ]);
  igual("ninguna frase deja una llave sin llenar", mc.frases.some((f) => /[{}]/.test(f)), false);
  igual("los mensajes de Ana, el más nuevo arriba; solo el propio se puede quitar, y el texto va como texto",
    mc.recientes, ["Ana <b>trabajó</b> bien en clase. | true", "Recuerden el torneo del sábado. | false"]);
  igual("con encargados apuntados no avisa que no le llega a nadie", mc.nadieSeVe, false);
  igual("el campo del mensaje se ve", mc.seVe, true);

  await page.evaluate(() => { window.__escrituras.length = 0; });
  await page.click("[data-casa-frase='sitio']");
  await page.click("[data-casa-frase='propia']");
  igual("tocar frases las suma al mensaje", await page.inputValue("#mensaje-casa-texto"),
    "Esta semana Ana practicó 2 días de 7. Con diez minutos casi todos los días se nota mucho la diferencia. Ana puede más: lo vemos el jueves.");
  await page.click("[data-casa-mandar]");
  await page.waitForFunction(() => window.__escrituras.some((e) => e.etiqueta === "from:mensajes_casa"));
  igual("«Mandar con el próximo informe» guarda el mensaje de ESE alumno", await page.evaluate(() =>
    window.__escrituras.find((e) => e.etiqueta === "from:mensajes_casa")),
    { etiqueta: "from:mensajes_casa", donde: [], dentro: [], accion: "insert",
      fila: { alumno_id: "a-1", texto: "Esta semana Ana practicó 2 días de 7. Con diez minutos casi todos los días se nota mucho la diferencia. Ana puede más: lo vemos el jueves." } });
  igual("y el campo queda vacío", await page.inputValue("#mensaje-casa-texto"), "");

  await page.fill("#mensaje-casa-texto", "Ana y Anabel trabajaron muy bien.");
  await page.click("[data-casa-guardar]");
  await page.waitForFunction(() => window.__escrituras.some((e) => e.etiqueta === "from:plantillas_casa"));
  igual("guardar como plantilla cambia el nombre por {nombre} (solo la palabra entera) y la guarda para «practicó poco»",
    await page.evaluate(() => window.__escrituras.find((e) => e.etiqueta === "from:plantillas_casa").fila),
    { situacion: "poco", texto: "{nombre} y Anabel trabajaron muy bien." });
  await page.waitForFunction(() => document.querySelectorAll("[data-casa-frase='propia']").length === 2);
  igual("la plantilla nueva aparece entre las suyas", await page.evaluate(() =>
    document.querySelector("[data-casa-frase='propia']").textContent.replace(/^\+/, "").trim()), "Ana y Anabel trabajaron muy bien.(tuya)");

  await page.evaluate(() => { window.__escrituras.length = 0; });
  await page.click("[data-casa-recientes] li button");
  await page.waitForFunction(() => window.__escrituras.some((e) => e.accion === "delete"));
  igual("«Quitar» pregunta y borra ESE mensaje", await page.evaluate(() =>
    [window.__avisos.some((a) => /¿Quitar este mensaje\?/.test(a)), JSON.stringify(window.__escrituras.find((e) => e.accion === "delete").donde)]),
    [true, '[["id","m-1"]]']);

  console.log("-- Filtros de grupo y de tema");
  await page.selectOption("#student-filter", "");
  await page.selectOption("#group-filter", "7B");
  await page.waitForFunction(() => document.querySelectorAll("#attendance-table-body tr").length === 1);
  igual("solo 7B", await fila(page, "attendance-table-body", 0), "Bruno Mena | 7B | 1/4 · 2 faltas justificadas | 10 min | 0 min | 10 min");
  await page.waitForFunction(() => document.getElementById("errores-grupo-body").textContent.includes("Pieza sin defender"));
  igual("en 7B no hay celadas: el bloque no aparece", await page.evaluate(() => !!document.querySelector("#errores-grupo-body [data-celadas]")), false);
  igual("los errores del grupo siguen al filtro: a la base se le mandan solo los de 7B", await temasGrupo(),
    "Pieza sin defender · 2 errores en 1 alumno → entreno/temas.html?tema=hangingPiece");
  await page.selectOption("#group-filter", "");
  await page.selectOption("#topic-filter", "4x4");
  await page.waitForFunction(() => !document.getElementById("topic-report").classList.contains("hidden"));
  igual("tema 4×4, de mayor a menor", await page.evaluate(() =>
    [...document.querySelectorAll("#topic-report-body > div")].map((d) => d.textContent.replace(/\s+/g, " ").trim()).join(" // ")),
    "Ana Rojas12 ejercicios // Bruno Mena3 ejercicios // Carla Soto—");
  // Los módulos que el profesor no veía: de mayor a menor, y con cuántos salieron
  // limpios cuando el ejercicio ya lo guarda (Bruno todavía no tiene ninguno así).
  await page.selectOption("#topic-filter", "temas");
  igual("tema Ejercicios por tema", await page.evaluate(() =>
    [...document.querySelectorAll("#topic-report-body > div")].map((d) => d.textContent.replace(/\s+/g, " ").trim()).join(" // ")),
    "Ana Rojas30 ejercicios · 70 % sin error ni pista // Bruno Mena8 ejercicios // Carla Soto—");
  await page.selectOption("#topic-filter", "aperturas");
  igual("tema Aperturas", await page.evaluate(() =>
    document.querySelector("#topic-report-body > div").textContent.replace(/\s+/g, " ").trim()),
    "Ana Rojas3 líneas · 1 firmes");
  await page.selectOption("#topic-filter", "precision");
  igual("tema Precisión posicional", await page.evaluate(() =>
    document.querySelector("#topic-report-body > div").textContent.replace(/\s+/g, " ").trim()),
    "Ana Rojas75 % en la última · 2 rondas");
  await page.selectOption("#topic-filter", "estilo");
  await page.waitForFunction(() => document.querySelector("#topic-report-body [data-estilo-salud]"), null, { timeout: 10000 });
  const clase = await page.evaluate(() => ({
    filas: [...document.querySelectorAll("#topic-report-body [data-estilo-clase] tbody tr")].map((tr) => tr.dataset.alumno + ": " + [...tr.children].map((c) => c.textContent).slice(1, 5).join(" | ")),
    sin: (document.querySelector("#topic-report-body").textContent.match(/Sin la prueba: [^.]*\./) || [""])[0],
    salud: Object.fromEntries([...document.querySelectorAll("#topic-report-body [data-salud]")].map((li) => [li.dataset.salud, li.textContent])),
  }));
  // Los que ya jugaron 5 partidas con su apertura y nadie miró cómo les fue.
  const porRevisar = await page.evaluate(() => [...document.querySelectorAll("#topic-report-body [data-estilo-por-revisar] li")].map((li) => [li.dataset.alumno, li.textContent]));
  igual("arriba, quién ya jugó 5 partidas con su apertura y nadie lo miró (Ana; Bruno ya está visto)",
    porRevisar.map((x) => x[0] + ": " + /Ana Rojas/.test(x[1]) + " " + /6 partidas/.test(x[1])), ["a-1: true true"]);
  await page.click('#topic-report-body [data-estilo-por-revisar] li[data-alumno="a-1"] button');
  await page.waitForFunction(() => /ya no sale en la campana/.test(document.querySelector('#topic-report-body [data-estilo-por-revisar] li[data-alumno="a-1"] [role=status]').textContent), null, { timeout: 5000 });
  igual("«Ya lo vi» lo marca como revisado, sobre ESA alumna (la hora y quién, los pone la base)",
    await page.evaluate(() => window.__escrituras.filter((e) => /estilo_seguimiento/.test(e.etiqueta)).map((e) => [e.accion, JSON.stringify(e.donde), typeof e.fila.revisado_at])),
    [["update", JSON.stringify([["alumno_id", "a-1"]]), "string"]]);
  igual("el estilo de cada uno, de su última prueba (Ana, con sus cuatro ejes)", clase.filas[0],
    "a-1: atacar al rey | sin definir | mantener las piezas | dar material por la iniciativa");
  igual("y quién no la hizo, con cómo pedírsela", clase.sin, "Sin la prueba: Carla Soto.");
  igual("¿funciona?: la calibración, la repetición y las partidas, con sus números",
    [/ya se puede calibrar/.test(clase.salud.calibracion), /80 %/.test(clase.salud.repeticion), /van juntos \(r = 1,00, en 8/.test(clase.salud["partidas-ataque"]), /pocas pruebas con partidas/.test(clase.salud["partidas-cambios"])],
    [true, true, true, true]);
  const pedidoSalud = await page.evaluate(() => (window.__rpcArgs.find(([n]) => n === "estilo_salud") || [])[1]);
  igual("a la base le manda el primer polo de cada posición del banco", [Object.keys(pedidoSalud.p_primero).length, pedidoSalud.p_primero.es01.eje],
    [require("../js/estilo-items.js").ITEMS.length, "ataque"]);

  // El mapa de la clase: un punto por alumno, con su nombre escrito, del lado
  // de su polo; los grupos, escritos debajo; y las parejas de estilo opuesto.
  const mapa = () => page.evaluate(() => {
    const svg = document.querySelector("#topic-report-body svg[data-estilo-mapa]");
    const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
    const puntos = Object.fromEntries([...svg.querySelectorAll("g[data-alumno]")].map((g) => {
      const c = g.querySelector("circle");
      return [g.dataset.alumno, { x: +c.getAttribute("cx") > vb.width / 2 ? "derecha" : "izquierda", y: +c.getAttribute("cy") < vb.height / 2 ? "arriba" : "abajo", nombre: g.querySelector("text").textContent }];
    }));
    return {
      visible: svg.checkVisibility() && r.width > 200,
      etiqueta: svg.getAttribute("aria-label"),
      puntos,
      grupos: [...document.querySelectorAll("#topic-report-body [data-estilo-grupos] li")].map((li) => li.textContent),
      parejas: [...document.querySelectorAll("#topic-report-body [data-estilo-parejas] li")].map((li) => li.textContent),
    };
  });
  let m = await mapa();
  igual("el mapa se ve y dice qué ejes muestra", [m.visible, /atacar o maniobrar de izquierda a derecha y abrir o cerrar de abajo hacia arriba/.test(m.etiqueta)], [true, true]);
  igual("Ana, a la derecha (atacar); Bruno, a la izquierda y abajo (maniobrar, cerrado); cada punto con su nombre",
    [m.puntos["a-1"].x, m.puntos["a-2"].x, m.puntos["a-2"].y, m.puntos["a-1"].nombre, m.puntos["a-2"].nombre], ["derecha", "izquierda", "abajo", "Ana", "Bruno"]);
  igual("los grupos, escritos: Bruno con los que maniobran y cierran, Ana al medio (abrir o cerrar, sin definir)", m.grupos, [
    "Atacar al rey y abrir el juego: nadie", "Maniobrar y abrir el juego: nadie",
    "Atacar al rey y mantenerlo cerrado: nadie", "Maniobrar y mantenerlo cerrado: Bruno Mena",
    "Al medio o sin definir en alguno de los dos: Ana Rojas"]);
  igual("la pareja de estilo opuesto, con los ejes en que lo son", m.parejas,
    ["Ana Rojas y Bruno Mena: opuestos en atacar o maniobrar, cambiar o mantener piezas, material o iniciativa."]);
  await page.selectOption("#topic-report-body [data-mapa-eje=y]", "material");
  m = await mapa();
  igual("otro eje vertical: material o iniciativa (arriba, quedarse con el material: Bruno; abajo, Ana) y los grupos al día",
    [m.puntos["a-1"].y, m.puntos["a-2"].y, m.grupos[1], m.grupos[2]],
    ["abajo", "arriba", "Maniobrar y quedarse con el material: Bruno Mena", "Atacar al rey y dar material por la iniciativa: Ana Rojas"]);
  await page.selectOption("#topic-report-body [data-mapa-eje=x]", "material");
  igual("el mismo eje en los dos no se puede: se intercambian", await page.evaluate(() =>
    [...document.querySelectorAll("#topic-report-body [data-mapa-eje]")].map((s) => s.value)), ["material", "ataque"]);
  // Las cuentas con más alumnos: un trío cuando sobra uno, y una prueba de la
  // versión 1 (sin el cuarto eje) no se pone en un mapa de ese eje.
  const cuentas = await page.evaluate(() => {
    const T = window.EstiloTarjeta;
    const x = (p, ancho) => ({ p, lo: p - (ancho || 0.1), hi: p + (ancho || 0.1) });
    const pf = (a, e, c, mt) => Object.assign({ ataque: x(a), estructura: x(e), cambios: x(c), lista: ["ataque", "estructura", "cambios"] }, mt == null ? {} : { material: x(mt), lista: ["ataque", "estructura", "cambios", "material"] });
    const gente = [
      { id: "1", nombre: "Uno", perfil: pf(0.9, 0.9, 0.9, 0.9) },
      { id: "2", nombre: "Dos", perfil: pf(0.1, 0.1, 0.1, 0.1) },
      { id: "3", nombre: "Tres", perfil: pf(0.85, 0.8, 0.85, 0.8) },
      { id: "4", nombre: "Cuatro", perfil: pf(0.2, 0.15, 0.2, 0.2) },
      { id: "5", nombre: "Cinco", perfil: pf(0.5, 0.5, 0.5) },
    ];
    const par = T.parejas(gente);
    const c = T.cuadrantes(gente, "ataque", "material");
    return { grupos: par.grupos.map((g) => g.alumnos.join("+")), opuestos: par.grupos[1].opuestos, sinEje: c.sinEje, lado: [T.lado(x(0.55, 0.1)), T.lado(x(0.7)), T.lado(x(0.3))] };
  });
  igual("parejas: primero los más lejanos, y el que sobra se suma donde más se diferencia (un trío)",
    cuentas.grupos, ["Uno+Dos+Cinco", "Tres+Cuatro"]);
  igual("opuestos solo donde los dos lo son con todo su margen", cuentas.opuestos, ["ataque", "estructura", "cambios", "material"]);
  igual("una prueba sin el cuarto eje queda fuera del mapa de ese eje, dicho", cuentas.sinEje, ["Cinco"]);
  igual("de un lado solo si todo el margen lo está (un 55 % con margen no cuenta)", cuentas.lado, [null, 0, 1]);
  console.log("-- El campeón mundial de cada uno (el test de 30 preguntas)");
  await page.selectOption("#topic-filter", "campeon");
  await page.waitForFunction(() => document.querySelector("#topic-report-body [data-campeon-tabla], #topic-report-body [data-campeon-sin]"), null, { timeout: 10000 });
  const campeonEsperado = CampeonesBanco.resultado(CAMPEON_ATREVIDA);
  const camp = await page.evaluate(() => ({
    titulo: document.getElementById("topic-report-title").textContent,
    filas: [...document.querySelectorAll("#topic-report-body [data-campeon-tabla] tbody tr")].map((tr) => ({ id: tr.dataset.alumno, celdas: [...tr.children].map((c) => c.textContent) })),
    resumen: (document.querySelector("#topic-report-body [data-campeon-resumen]") || {}).textContent || "",
    sin: (document.querySelector("#topic-report-body [data-campeon-sin]") || {}).textContent || "",
  }));
  igual("el título del tema", camp.titulo, "🏆 Campeón mundial de cada uno — el test de 30 preguntas");
  igual("Ana y Bruno, en orden; nadie de fuera de la lista", camp.filas.map((f) => f.id), ["a-1", "a-2"]);
  igual("Ana: su ÚLTIMO test (el atrevido), con su estilo, su campeón, la afinidad y la fecha en hora de Costa Rica",
    camp.filas[0] && [camp.filas[0].celdas[0], camp.filas[0].celdas[1], camp.filas[0].celdas[2].startsWith(campeonEsperado.campeon.nombre), camp.filas[0].celdas[3], camp.filas[0].celdas[4]],
    ["Ana Rojas", "Atacante", true, campeonEsperado.campeon.afinidad + " %", "5 oct 2026"]);
  igual("Bruno: una versión vieja no se vuelve a etiquetar, se pide repetirlo",
    camp.filas[1] && /versión anterior/.test(camp.filas[1].celdas[1]), true);
  igual("arriba, cuántos salieron con cada campeón", camp.resumen, "En la clase" + campeonEsperado.campeon.nombre + ": 1 alumno");
  igual("y quién no lo hizo", camp.sin, "Sin el test: Carla Soto.");
  await page.selectOption("#topic-filter", "diagnostico");
  await page.waitForFunction(() => document.getElementById("topic-report-body").textContent.includes("Ana Rojas"));
  igual("diagnósticos: hecho, a medias y sin empezar", await page.evaluate(() => {
    const t = document.getElementById("topic-report-body").textContent.replace(/\s+/g, " ");
    return [t.includes("Ana Rojas"), t.includes("va en la pregunta 13"), t.includes("Carla Soto")].join(",");
  }), "true,true,true");

  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();
}

async function pruebaAlumno(browser) {
  console.log("\n=== Vista del propio alumno ===");
  const { page, errores } = await abrir(browser, {
    rpc: {
      informes_resumen_alumnos: [ANA],
      // Una falta justificada no cuenta en contra: 3 de las 3 que no justificó.
      faltas_justificadas: [{ student_id: "a-1", clases_justificadas: 1 }],
      informes_cursos_alumnos: [CURSOS_ANA[0]],
      informes_entreno_modulos: [MODULOS_ANA],
      // El tema más flojo (js/tema-flojo.js): la clave la pone la base, el nombre
      // sale de entreno/data/temas-motivos.json.
      informes_tema_mas_flojo: [{ student_id: "a-1", tema: "pin", intentos: 11, limpios: 4, porcentaje: 36 }],
      // El tipo más flojo (js/tipo-flojo.js): el nombre sale de js/tipos-catalogo.js.
      informes_tipo_mas_flojo: [{ student_id: "a-1", tipo: "balanza", intentos: 8, limpios: 3, porcentaje: 38 }],
      informes_diagnosticos_alumnos: [{ student_id: "a-1", detalle: DIAGNOSTICO, fecha: "2026-09-10T12:00:00Z", a_medias_pregunta: null, a_medias_fecha: null }],
      informes_totales: { clases_cerradas: 4, preguntas: 10, partidas: 2 },
      resumen_tareas_examenes: DEBERES,
      // A propósito: la rejilla llega COMPLETA pero sin un solo ejercicio. Es
      // el alumno recién inscrito, y en su página el bloque no se puede
      // destapar — "todavía no hay datos" es ruido en todas las visitas menos
      // una, la misma decisión que la bitácora.
      evolucion_alumno: CURVA.map((x) => Object.assign({}, x, { ejercicios: 0, dias_activos: 0, minutos: 0 })),
    },
    tablas: {
      profiles: [{ id: "a-1", role: "alumno", is_admin: false, full_name: "Ana Rojas", email: "ana@x.cr" }],
      training_plans: [], question_answers: RESPUESTAS.slice(0, 2),
      // Un solo diagnóstico: no hay con qué comparar y no se pinta nada de eso.
      training_progress: [DIAGNOSTICOS[0]],
    },
  }, "a-1");

  igual("Asignaciones respondidas", await tarjeta(page, "Asignaciones respondidas"), "10");
  igual("Correctas", await tarjeta(page, "Correctas"), "7");
  igual("Precisión", await tarjeta(page, "Precisión"), "78%");
  igual("Pendientes de revisar", await tarjeta(page, "Pendientes de revisar"), "1");
  igual("Asistencia: la falta justificada no cuenta en contra y va escrita", await tarjeta(page, "Asistencia (100%) · 1 falta justificada"), "3/4");
  igual("Tiempo en clase", await tarjeta(page, "Tiempo en clase"), "1 h 5 min");
  igual("Tiempo en ejercicios", await tarjeta(page, "Tiempo en ejercicios"), "30 min");
  igual("Tiempo total en la plataforma", await tarjeta(page, "Tiempo total en la plataforma"), "1 h 35 min");
  igual("Ejercicios 4×4 resueltos", await tarjeta(page, "Ejercicios 4×4 resueltos"), "12");
  igual("Mates resueltos", await tarjeta(page, "Mates resueltos (1·2·3 en 1/2/3)"), "6");
  igual("Temas de cursos estudiados", await tarjeta(page, "Temas de cursos estudiados"), "3");
  igual("Ejercicios por tema, con cuántos limpios", await tarjeta(page, "Ejercicios por tema resueltos (70 % sin error ni pista)"), "30");
  igual("Visualización", await tarjeta(page, "Ejercicios de Visualización resueltos"), "4");
  igual("Habilidades (los Tipos de entrenamiento)", await tarjeta(page, "Habilidades: ejercicios con estrellas"), "5 (12⭐ estrellas)");
  igual("Aperturas", await tarjeta(page, "Líneas de Aperturas estudiadas"), "3 (1 firmes)");
  igual("Precisión posicional", await tarjeta(page, "Precisión posicional"), "75 % en la última · 2 rondas");
  igual("Finales contra la máquina", await tarjeta(page, "Finales contra la máquina logrados"), "3");
  igual("las casillas que más le cuestan en Coordenadas, ordenadas por el módulo de la página",
    await tarjeta(page, "Coordenadas, las que más le cuestan: b6 (falló 9 de 10), g3 (falló 4 de 7)"), "b6 · g3");
  igual("el tema más flojo, con su nombre y cuántos limpios", await tarjeta(page, "Tema más flojo: limpio en 4 de 11"), "Clavada · 36 %");
  igual("el tipo de entrenamiento más flojo, con el nombre del catálogo y cuántos con tres estrellas",
    await tarjeta(page, "Habilidad más floja: tres estrellas en 3 de 8"), "La balanza · 38 %");
  igual("el alumno no se manda tareas: su tarjeta no trae el enlace",
    await page.evaluate(() => document.querySelectorAll("#stat-cards a[data-tipo-flojo]").length), 0);
  const pedido = await page.evaluate(() => ((window.__rpcArgs || []).find((a) => a[0] === "informes_tema_mas_flojo") || [])[1]);
  igual("a la base se le mandan los motivos, no «Mezcla» ni las fases",
    pedido && [pedido.p_temas.includes("pin"), pedido.p_temas.includes("backRankMate"), pedido.p_temas.includes("mix"), pedido.p_temas.includes("middlegame")],
    [true, true, false, false]);
  igual("historial", await page.evaluate(() => document.querySelectorAll("#student-history li").length), 2);
  igual("filtros de profesor escondidos",
    await page.evaluate(() => document.getElementById("teacher-filters").classList.contains("hidden")), "true");

  /* Sin ninguna semana con algo y con un solo diagnóstico no hay nada que
     mirar, así que el bloque no se destapa. Se mide el `display` que calcula el
     navegador y no la clase: la lección que dejó el cartel de instalar la app,
     que llevaba `hidden` puesto y salía igual. */
  await page.waitForFunction(() => !document.getElementById("deberes-report").classList.contains("hidden"));
  igual("sin nada que mostrar, «Cómo vienes» no se destapa", await page.evaluate(() =>
    getComputedStyle(document.getElementById("evolucion-report")).display === "none" ? "no se ve" : "se ve"),
    "no se ve");
  igual("y no se inventa una comparación con un solo diagnóstico", await page.evaluate(() =>
    document.getElementById("evolucion-body").textContent.includes("diagnóstico anterior") ? "sí" : "no"), "no");
  // El alumno ve sus tareas y sus exámenes con los MISMOS números que su
  // profesor —es el mismo RPC y la misma función que los pinta—, y el texto le
  // habla a él: "Tienes", no "Tiene".
  await page.waitForFunction(() => !document.getElementById("deberes-report").classList.contains("hidden"));
  igual("el alumno ve sus tareas", await page.evaluate(() => {
    const c = [...document.querySelectorAll("#deberes-body > div > div")].find((d) => d.querySelector("h3").textContent === "Tareas");
    return [...c.querySelectorAll("li")].map((li) => li.textContent.replace(/\s+/g, " ").trim()).join(" // ");
  }), "Le pusieron4 tareas // Terminadas2 de 4 // Renglones cumplidos5 de 9 // Se le pasó la fecha de1 tarea // Por hacer1 tarea · la próxima vence el 25 de septiembre");
  igual("al alumno se le habla de tú", await page.evaluate(() => {
    const p = document.querySelector("#deberes-body > p");
    return p ? p.textContent.trim() : null;
  }), "Tienes 2 entregas vencidas sin hacer.");
  // Lo que este cambio vino a quitar: ninguna de las tablas de actividad se baja
  // entera desde la página. Pedir lo de UN alumno sí se puede (la comparación de
  // diagnósticos, los errores de sus partidas): va acotado por student_id.
  // (Antes esta regla se probaba contra el objeto de la consulta y no contra su
  // etiqueta: "[object Object]" no calzaba nunca y daba 0 pasara lo que pasara.)
  igual("no pide ninguna tabla de actividad sin acotarla a un alumno", await page.evaluate(() =>
    window.__consultas.filter((c) => /class_presence_log|platform_activity_log|training_progress|training_state|class_attendance|class_sessions|saved_games/.test(c.etiqueta)
      && !c.donde.some(([col]) => col === "student_id")).length), 0);

  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();
}

/* El nombre de un alumno lo escribe él: `profiles_update_own` le deja editar su
   propia fila y el trigger de identidad solo revierte role, email, is_admin y
   compañía — `full_name` no. Así que es texto ajeno, y esta página lo pinta con
   innerHTML en una docena de sitios, incluidos dos atributos (el `title=` de una
   barra y el `aria-label=` del perfil por área).

   Lo que se rompe acá NO da ningún error: la página se ve perfecta y el código
   del alumno corre en la pantalla de SU PROFESOR, con la sesión del profesor
   puesta — o la de quien administra, que lo ve todo. Por eso se prueba con un
   nombre que ataca las dos formas a la vez (una etiqueta para el cuerpo, una
   comilla para el atributo) y se mira lo que pasó DE VERDAD en el navegador:
   si algo se ejecutó, si nació algún elemento que no estaba en la página.

   Y se comprueba además que el nombre SE SIGA VIENDO, literal. Borrarlo también
   quitaría el ataque, y dejaría al profesor sin saber de quién es esa fila. */
/* ---------------- Compartir los planes de una vez ----------------
   `training_plans` estuvo en CERO desde que la tabla existe, y no porque
   faltara el botón: el de compartir vivía dentro del informe de CADA alumno,
   o sea veintitantas visitas. Este lo hace de una.

   Lo que se rompe acá se rompe callado y le cuesta al profesor su trabajo: un
   lote que REGENERE el plan de quien ya lo tenía ajustado a mano le borra la
   nota, y la pantalla se ve perfecta. Por eso lo que se mira es QUÉ se manda,
   no que el botón cambie de texto. */
async function pruebaCompartirPlanes(browser) {
  console.log("\n=== Compartir los planes de una vez ===");

  // Tres alumnos con diagnóstico. El de a-3 sirve para el caso del borrador.
  const diagnosticos = ["a-1", "a-2", "a-3"].map((id) => ({
    student_id: id, detalle: DIAGNOSTICO, fecha: "2026-09-10T12:00:00Z",
    a_medias_pregunta: null, a_medias_fecha: null,
  }));
  const base = (planes) => ({
    rpc: {
      informes_resumen_alumnos: [ANA, BRUNO, CARLA],
      informes_cursos_alumnos: [], informes_diagnosticos_alumnos: diagnosticos,
      informes_totales: { clases_cerradas: 0, preguntas: 0, partidas: 0 },
      resumen_tareas_examenes: DEBERES, evolucion_alumno: CURVA,
    },
    tablas: {
      profiles: [{ id: "prof-1", role: "profesor", is_admin: true, full_name: "Oscar", email: "o@x.cr" }],
      training_plans: planes, diagnosticos_publicos: [], arbitrajes_publicos: [],
      question_answers: [], training_progress: [], encargados: [],
    },
  });
  const escrituras = (page) => page.evaluate(() =>
    window.__escrituras.filter((e) => e.etiqueta === "from:training_plans"));

  // ---- Ninguno compartido: el bloque se ve y dice los dos números ----
  let { page, errores } = await abrir(browser, base([]), "prof-1");
  igual("el bloque se ve cuando falta alguno",
    await page.evaluate(() => {
      const b = document.getElementById("compartir-planes");
      return !!b && getComputedStyle(b).display !== "none";
    }), "true");
  igual("dice cuántos tienen plan de cuántos",
    (await page.textContent("#diagnosticos-clase")).includes("0 de 3 tienen su plan compartido"), "true");

  /* Un primer toque NO escribe nada: confirma. Se confirma en el propio botón
     y no con un diálogo del navegador —la misma decisión que borrar una nota—
     y acá pesa más, porque esto publica material de varios alumnos de una vez. */
  await page.click("#compartir-planes");
  igual("el primer toque no manda nada a la base", (await escrituras(page)).length, 0);
  igual("y el botón dice con cuántos va", await page.textContent("#compartir-planes"), "Sí, compartir con los 3");
  igual("y avisa de que lo verán sus casas",
    (await page.textContent("#compartir-planes-estado")).includes("informes que llegan a sus casas"), "true");

  // ---- El segundo toque sí ----
  await page.click("#compartir-planes");
  await page.waitForFunction(() => {
    // Que el renglón DESAPAREZCA es la señal de éxito: al terminar se repinta el
    // panel y el bloque pasa a la línea de "todos al día", botón incluido.
    const el = document.getElementById("compartir-planes-estado");
    return !el || /Listo|No se pudo/.test(el.textContent);
  }, null, { timeout: 10000 });
  let esc = await escrituras(page);
  igual("se manda UNA sola escritura para los tres", esc.length, 1);
  igual("y es un upsert, no tres inserts sueltos", esc[0].accion, "upsert");
  igual("con los tres alumnos", esc[0].fila.map((f) => f.student_id).sort(), ["a-1", "a-2", "a-3"]);
  igual("todos compartidos", esc[0].fila.every((f) => f.shared === true), "true");
  igual("y a nombre de quien aprieta el botón", esc[0].fila.every((f) => f.teacher_id === "prof-1"), "true");
  /* Cada plan es EL SUYO, armado de su propio diagnóstico: un lote que mandara
     el mismo plan a los tres se vería igual de bien en pantalla. */
  igual("cada uno lleva su plan armado, con sus semanas",
    esc[0].fila.every((f) => f.plan && f.plan.generado && Array.isArray(f.plan.generado.semanas)
                             && f.plan.generado.semanas.length > 0), "true");
  igual("y la fecha del diagnóstico del que sale",
    esc[0].fila.every((f) => f.plan.diagnostico_fecha === "2026-09-10T12:00:00Z"), "true");
  /* `ignoreDuplicates`: si entre que se pintó la pantalla y se apretó el botón
     alguien le guardó un plan a alguno, se salta en vez de pisárselo. */
  igual("y no pisa a quien ya tuviera uno", esc[0].opciones && esc[0].opciones.ignoreDuplicates, "true");
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await page.close();

  /* ---- Con un borrador guardado: se COMPARTE, no se regenera ----
     Es lo que de verdad importa. A quien ya tiene un plan guardado con su nota
     solo se le cambia la marca; regenerarlo le borraría al profesor lo que
     ajustó a mano, y nadie se enteraría. */
  ({ page, errores } = await abrir(browser, base([
    { id: "pl-3", student_id: "a-3", teacher_id: "prof-1", shared: false,
      nota: "Empieza por los finales.", plan: { generado: { semanas: [{ numero: 1, titulo: "A mano" }] } } },
  ]), "prof-1"));
  igual("cuenta el borrador como NO compartido",
    (await page.textContent("#diagnosticos-clase")).includes("0 de 3 tienen su plan compartido"), "true");
  await page.click("#compartir-planes");
  await page.click("#compartir-planes");
  /* Se espera a que el botón TERMINE, no a que aparezcan N escrituras: si
     faltara una, esperarla por número deja la prueba treinta segundos colgada y
     acaba en un timeout que no dice cuál falta. Así falla en seco y se lee. */
  await page.waitForFunction(() => {
    // Que el renglón DESAPAREZCA es la señal de éxito: al terminar se repinta el
    // panel y el bloque pasa a la línea de "todos al día", botón incluido.
    const el = document.getElementById("compartir-planes-estado");
    return !el || /Listo|No se pudo/.test(el.textContent);
  }, null, { timeout: 10000 });
  esc = await escrituras(page);
  const upd = esc.find((e) => e.accion === "update");
  const ups = esc.find((e) => e.accion === "upsert");
  igual("al del borrador se le hace update, no upsert", !!upd, "true");
  igual("y el update filtra por ÉL, no por todos", upd && upd.dentro[0] ? upd.dentro[0][1] : "(no hubo update)", ["a-3"]);
  igual("lo único que se le cambia es la marca de compartido",
    upd ? Object.keys(upd.fila).sort() : "(no hubo update)", ["shared", "updated_at"]);
  igual("no se le toca el plan ni la nota que el profesor ajustó",
    upd ? ("plan" in upd.fila || "nota" in upd.fila) : "(no hubo update)", "false");
  igual("y a los otros dos se les arma el suyo",
    ups ? ups.fila.map((f) => f.student_id).sort() : "(no hubo upsert)", ["a-1", "a-2"]);
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await page.close();

  /* ---- Con todos compartidos: no hay botón ----
     Un control que no cambia nada es peor que no tenerlo. */
  ({ page } = await abrir(browser, base(["a-1", "a-2", "a-3"].map((id, i) => ({
    id: "pl-" + i, student_id: id, teacher_id: "prof-1", shared: true, nota: null,
    plan: { generado: { semanas: [] } },
  }))), "prof-1"));
  igual("con todos al día no se ofrece el botón",
    await page.evaluate(() => !!document.getElementById("compartir-planes")), "false");
  igual("y se dice en una línea, sin números que pidan nada",
    (await page.textContent("#diagnosticos-clase")).includes("tienen su plan compartido"), "true");
  await page.close();

  /* ---- Profesora que además supervisa: solo van SUS alumnos ----
     Pasó en producción: el informe le muestra también a los que solo
     supervisa, la política de training_plans pide soy_profesor_de(), y como
     el lote es UN insert, uno solo de ellos tumbó los 28 («Se compartieron 0
     de 28 … violates row-level security policy»). El doble no tiene RLS, así
     que lo que se mira es que ese alumno NI SE MANDE. */
  const mixta = base([]);
  mixta.tablas.profiles = [{ id: "u-sup", role: "profesor", is_admin: false, es_supervisor: true, full_name: "Marta", email: "m@x.cr" }];
  mixta.rpc.mis_supervisados = ["a-1", "a-2", "a-3"];
  mixta.rpcPorArgs = { alumnos_del_profesor_con_nombre: { [JSON.stringify({ p_profesor: "u-sup" })]: [{ id: "a-1" }, { id: "a-2" }] } };
  ({ page, errores } = await abrir(browser, mixta, "u-sup"));
  const textoMixta = await page.textContent("#diagnosticos-clase");
  igual("pregunta cuáles son SUS alumnos, con su id",
    await page.evaluate(() => (window.__rpcArgs || []).filter(([n]) => n === "alumnos_del_profesor_con_nombre").map(([, a]) => JSON.stringify(a)).join(" ")),
    JSON.stringify({ p_profesor: "u-sup" }));
  igual("el botón cuenta solo los suyos", (await page.textContent("#compartir-planes")).trim(), "Compartir los 2 planes que faltan");
  igual("y dice que el otro lo comparte su profesor", textoMixta.includes("1 alumno sin plan compartido no es alumno tuyo"), "true");
  await page.click("#compartir-planes");
  await page.click("#compartir-planes");
  await page.waitForFunction(() => {
    const el = document.getElementById("compartir-planes-estado");
    return !el || /Listo|No se pudo/.test(el.textContent);
  }, null, { timeout: 10000 });
  esc = await escrituras(page);
  igual("el lote lleva solo a los suyos, no al que supervisa",
    esc.flatMap((e) => (Array.isArray(e.fila) ? e.fila : []).map((f) => f.student_id)).sort(), ["a-1", "a-2"]);
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await page.close();
}

async function pruebaNombreAjeno(browser) {
  console.log("\n=== Un nombre con una etiqueta adentro ===");
  const NOMBRE = 'Eva" onmouseover="window.__xss=1" z="<img src=x onerror="window.__xss=1">';
  const conNombre = (a) => ({ ...a, full_name: NOMBRE });
  const { page, errores } = await abrir(browser, {
    rpc: {
      /* A las DOS: una con diagnóstico y otra sin él. Carla cae en la lista de
         «Sin diagnóstico todavía», que es el único sitio de esa función que se
         había quedado sin escapar — y no saltaba porque el nombre atacante se le
         ponía solo a una alumna que SÍ lo tenía. */
      informes_resumen_alumnos: [conNombre(ANA), BRUNO, conNombre(CARLA)],
      informes_cursos_alumnos: CURSOS_ANA,
      informes_diagnosticos_alumnos: [
        { student_id: "a-1", detalle: DIAGNOSTICO, fecha: "2026-09-10T12:00:00Z", a_medias_pregunta: null, a_medias_fecha: null },
      ],
      informes_totales: { clases_cerradas: 4, preguntas: 10, partidas: 2 },
      resumen_tareas_examenes: DEBERES,
      evolucion_alumno: CURVA,
    },
    tablas: {
      profiles: [{ id: "prof-1", role: "profesor", is_admin: true, full_name: "Oscar", email: "o@x.cr" }],
      training_plans: [], diagnosticos_publicos: [], arbitrajes_publicos: [],
      question_answers: RESPUESTAS, training_progress: DIAGNOSTICOS, encargados: [],
    },
  }, "prof-1");

  // Lo que el nombre trae adentro no puede haber corrido ni haber nacido como
  // elemento. Se mira en las dos vistas: la del grupo y la de ese alumno, que
  // es donde se pintan los cursos, el diagnóstico y el perfil por área.
  const sucio = () => page.evaluate(() => ({
    ejecutado: window.__xss === undefined ? "no" : "SÍ",
    inyectados: document.querySelectorAll('img[src="x"], [onmouseover], [z]').length,
  }));

  const general = await sucio();
  igual("en la vista del grupo no se ejecutó nada", general.ejecutado, "no");
  igual("ni nació ningún elemento del nombre", general.inyectados, 0);
  igual("y el nombre se sigue leyendo entero", await page.evaluate(() =>
    document.querySelector("#attendance-table-body tr").children[0].textContent), NOMBRE);
  igual("y en «Sin diagnóstico todavía» también se lee entero", await page.evaluate(() =>
    document.querySelector("#diagnosticos-clase [data-pend-todos], #diagnosticos-clase [data-pend-corto]")
      .textContent.includes('onmouseover="window.__xss=1"')), true);

  await page.selectOption("#student-filter", "a-1");
  await page.waitForTimeout(400);
  const alumno = await sucio();
  igual("en el informe de ese alumno tampoco se ejecutó nada", alumno.ejecutado, "no");
  igual("ni nació ningún elemento del nombre", alumno.inyectados, 0);

  errores.forEach((e) => { console.log("  ✗ error de la página: " + e); fallos += 1; });
  await page.close();
}

/* UNA CLASE DE VERDAD, que es donde esta página se rompía callada: con tres
   alumnos todo se ve bien, y el problema empieza a los cincuenta. Lo que se
   comprueba es lo que no se nota mirando una clase chica — que el índice corte,
   que el buscador filtre de verdad (uno que no filtra enseña la clase entera y
   se ve igual de bien) y que las tildes no lo dejen sin encontrar a nadie. */
async function pruebaClaseGrande(browser) {
  console.log("\n=== Una clase de cincuenta ===");
  const alumno = (i, nombre) => ({
    id: "g" + i, full_name: nombre, email: "g" + i + "@x.cr", grupo: i % 2 ? "7A" : "7B",
    elo: null, elo_tipo: null, elo_actualizado: null,
    respuestas: i, correctas: Math.floor(i / 2), calificadas: i, clases_asistidas: i % 5,
    minutos_clase: i, minutos_ejercicios: i,
    puzzles: i, lecciones: 0, mejor_coord: 0, practicar_series: 0, practicar_estrellas: 0,
    mate1: 0, mate2: 0, mate3: 0, tactica: 0, concentracion: 0, cursos_temas: 0,
  });
  // Se mandan desordenados a propósito: el orden por nombre lo tiene que poner
  // la página, no venir regalado por la base.
  const nombres = Array.from({ length: 44 }, (_, i) => "Alumna " + String(i + 1).padStart(2, "0"));
  const alumnos = nombres.map((n, i) => alumno(i + 1, n)).reverse();
  alumnos.push(alumno(45, "Sofía Núñez"));

  const { page, errores } = await abrir(browser, {
    rpc: {
      informes_resumen_alumnos: alumnos,
      informes_cursos_alumnos: [],
      // Cinco con diagnóstico: los suficientes para que «Nivel por alumno» tenga
      // que cortar en tres y ofrecer el resto.
      informes_diagnosticos_alumnos: ["g1", "g2", "g3", "g4", "g5"].map((id) => (
        { student_id: id, detalle: DIAGNOSTICO, fecha: "2026-09-10T12:00:00Z", a_medias_pregunta: null, a_medias_fecha: null })),
      informes_totales: { clases_cerradas: 4, preguntas: 10, partidas: 2 },
      // Los 45 son alumnos suyos: el plan de todos lo puede compartir él.
      alumnos_del_profesor_con_nombre: alumnos.map((a) => ({ id: a.id })),
      // Tres que llevan tiempo sin entrenar, el de en medio hace más que el resto.
      informes_inactivos: [
        { id: "g45", full_name: "Sofía Núñez", email: "g45@x.cr", grupo: "7A", ultima_actividad: null },
        { id: "g2", full_name: "Alumna 02", email: "g2@x.cr", grupo: "7B", ultima_actividad: "2026-08-01T10:00:00Z" },
        { id: "g3", full_name: "Alumna 03", email: "g3@x.cr", grupo: "7A", ultima_actividad: "2026-09-10T10:00:00Z" },
      ],
    },
    tablas: {
      profiles: [{ id: "prof-1", role: "profesor", is_admin: false, full_name: "Oscar", email: "o@x.cr" }],
      training_plans: [], diagnosticos_publicos: [], arbitrajes_publicos: [],
      question_answers: [], training_progress: [], encargados: [],
    },
  }, "prof-1");

  const filas = (t) => page.evaluate((x) => document.querySelectorAll("#" + x + " tr").length, t);
  const primera = () => page.evaluate(() =>
    document.querySelector("#alumnos-tbody tr button[data-abrir]").textContent);

  igual("el índice corta en tres, que es lo que se ve sin bajar", await filas("alumnos-tbody"), 3);
  igual("y lo dice, con el total de verdad", await page.textContent("#alumnos-cuenta"), "Mostrando 3 de 45");
  igual("por nombre, y el orden lo pone la página", await primera(), "Alumna 01");
  /* Las tablas completas viven dentro de un <details> cerrado: no cuestan
     pantalla, así que se pintan enteras. Son las que sirven para comparar
     columna a columna, que es lo único que un índice de una fila no da. */
  igual("las tablas completas siguen trayendo a todos", await filas("attendance-table-body"), 45);

  await page.click("#alumnos-mas");
  igual("«ver más» trae los siguientes tres", await filas("alumnos-tbody"), 6);
  igual("y dice cuántos faltan", await page.textContent("#alumnos-mas"), "Ver más alumnos (faltan 39)");

  /* Buscar "nunez" tiene que encontrar a "Núñez": nadie escribe las tildes en un
     buscador, y quedarse sin resultados se lee como "esa alumna no está". */
  await page.fill("#alumnos-buscar", "nunez");
  await page.waitForFunction(() => document.querySelectorAll("#alumnos-tbody tr").length === 1);
  igual("el buscador no se pierde con las tildes", await primera(), "Sofía Núñez");
  igual("y filtra TAMBIÉN las tablas de abajo", await filas("attendance-table-body"), 1);
  igual("y el corte vuelve a empezar, no se queda en los seis de antes",
    await page.textContent("#alumnos-cuenta"), "1 alumno");

  await page.fill("#alumnos-buscar", "no existe nadie así");
  await page.waitForFunction(() => document.getElementById("alumnos-tbody").textContent.includes("Ningún"));
  igual("y sin resultados lo dice en vez de quedarse en blanco",
    (await page.textContent("#alumnos-tbody")).trim(), "Ningún alumno con ese nombre.");

  await page.fill("#alumnos-buscar", "");
  await page.waitForFunction(() => document.querySelectorAll("#alumnos-tbody tr").length === 3);
  await page.selectOption("#alumnos-orden", "inactivos");
  igual("ordenando por quien lleva más sin entrenar, «nunca» va antes que «hace mes y medio»",
    await page.evaluate(() => [...document.querySelectorAll("#alumnos-tbody tr")].slice(0, 3)
      .map((tr) => tr.querySelector("button[data-abrir]").textContent)),
    ["Sofía Núñez", "Alumna 02", "Alumna 03"]);
  igual("y se dice desde cuándo, en rojo", await page.evaluate(() => {
    const td = document.querySelector("#alumnos-tbody tr:nth-child(2) td:last-child");
    return [td.textContent.trim().startsWith("⚠️ Hace"), /rgb\(220|rgb\(248|rgb\(185/.test(getComputedStyle(td).color)].join(",");
  }), "true,true");

  /* Los cuarenta que no lo hicieron eran media pantalla de nombres de corrido
     —lo más largo del panel, justo después de acortar todo lo demás—. Lo que
     hace falta saber es CUÁNTOS son; los nombres se destapan a pedido. */
  console.log("-- Los que todavía no lo hicieron");
  const lineaPend = () => page.evaluate(() =>
    [...document.querySelectorAll("#diagnosticos-clase p")]
      .find((x) => x.textContent.includes("Sin diagnóstico todavía"))
      .innerText.replace(/\s+/g, " ").trim());
  igual("se dice cuántos son y se nombran tres", await lineaPend(),
    "Sin diagnóstico todavía (40): Alumna 44, Alumna 43, Alumna 42 y 37 más. Ver los 40");
  await page.click("#pendientes-mas");
  igual("tocarlo los destapa todos", await page.evaluate(() =>
    document.querySelector("#diagnosticos-clase [data-pend-todos]").textContent.split(",").length), 40);
  igual("y el botón vuelve a guardarlos, no desaparece dejando el foco en el aire",
    await page.evaluate(() => {
      const b = document.getElementById("pendientes-mas");
      if (!b || b.textContent !== "Ver solo los primeros") return "no";
      b.click();
      return document.querySelector("#diagnosticos-clase [data-pend-corto]").classList.contains("hidden") ? "no" : "sí";
    }), "sí");

  const conPendiente = () => page.evaluate(() => [...document.querySelectorAll("#preguntas-rapidas button")]
    .filter((b) => b.querySelector("[data-pendiente]").textContent).map((b) => b.textContent));
  igual("las preguntas dicen los tres que no entrenan y lo que falta del diagnóstico", await conPendiente(),
    ["¿Quién no está entrenando? · ⚠️ 3 sin entrenar", "¿Qué nivel tiene cada uno? · ⚠️ 40 sin diagnóstico · 5 planes sin compartir"]);

  /* La lista de «sin entrenar» y su botón de invitar a la casa: no es el
     informe programado, es el empujón puntual que agrega este cambio. Lo que
     se comprueba es que el botón le pida a la función el ALUMNO CORRECTO —
     el primero de la lista, que es quien nunca entrenó, no cualquiera. */
  console.log("-- La lista de «sin entrenar» y el botón de invitar");
  await page.click('#preguntas-rapidas button[data-tema="inactivos"]');
  await page.waitForFunction(() => !document.getElementById("topic-report").classList.contains("hidden"));
  igual("el clic deja el filtro en «inactivos»", await page.inputValue("#topic-filter"), "inactivos");
  igual("lista a los tres, el que nunca entrenó primero", await page.evaluate(() =>
    [...document.querySelectorAll("#topic-report-body > div")].map((d) => d.querySelector("span").textContent.trim())),
    ["Sofía Núñez · 7A", "Alumna 02 · 7B", "Alumna 03 · 7A"]);
  await page.evaluate(() => { window.__funcion.length = 0; });
  await page.click("#topic-report-body > div:first-child button");
  await page.waitForFunction(() => window.__funcion.length > 0);
  igual("«invitar a practicar» le pide a la función ese alumno", await page.evaluate(() => window.__funcion[0]),
    { action: "invitar_practicar", student_id: "g45" });

  /* El número de la pregunta y la lista que abre son del MISMO grupo: antes
     la cuenta respetaba el grupo y la lista traía a todos. */
  console.log("-- «Sin entrenar» respeta el grupo elegido");
  await page.selectOption("#group-filter", "7A");
  igual("con 7A, la pregunta cuenta solo a los de 7A", (await conPendiente())[0],
    "¿Quién no está entrenando? · ⚠️ 2 sin entrenar");
  igual("y la lista trae a esos mismos dos", await page.evaluate(() =>
    [...document.querySelectorAll("#topic-report-body > div")].map((d) => d.querySelector("span").textContent.trim())),
    ["Sofía Núñez · 7A", "Alumna 03 · 7A"]);
  await page.selectOption("#group-filter", "");
  await page.selectOption("#topic-filter", "");
  await page.waitForFunction(() => !document.getElementById("teacher-report").classList.contains("hidden"));

  /* El selector de temas, ordenado en bloques, y las preguntas de siempre
     encima: cada pregunta deja puesto el tema que la contesta. */
  console.log("-- El selector en bloques y las preguntas de siempre");
  igual("el selector va en bloques, y a un profesor no le queda el del público",
    await page.evaluate(() => [...document.querySelectorAll("#topic-filter optgroup")].map((g) => g.label)),
    ["Cómo van tus alumnos", "Lo que entrenaron, tema por tema"]);
  igual("ningún tema se perdió al agruparlos", await page.evaluate(() =>
    [...document.querySelectorAll("#topic-filter option")].map((o) => o.value).sort().join(",")),
    ["", "4x4", "aprender", "aperturas", "asignaciones", "asistencia", "campeon", "concentracion", "coordenadas", "cursos", "diagnostico", "estilo", "inactivos", "mates", "practicar", "precision", "tactica", "temas", "tipos", "visualizacion"].sort().join(","));
  const preguntas = () => page.evaluate(() => [...document.querySelectorAll("#preguntas-rapidas button")]
    .filter((b) => b.checkVisibility()).map((b) => b.firstChild.textContent + (b.getAttribute("aria-pressed") === "true" ? " [marcada]" : "")));
  igual("se ven las cuatro preguntas, ninguna marcada", await preguntas(),
    ["¿Quién no está entrenando?", "¿Quién viene a clase?", "¿Cómo contestan en clase?", "¿Qué nivel tiene cada uno?"]);
  await page.click('#preguntas-rapidas button[data-tema="inactivos"]');
  await page.waitForFunction(() => !document.getElementById("topic-report").classList.contains("hidden"));
  igual("«¿Quién no está entrenando?» deja puesto su tema", await page.inputValue("#topic-filter"), "inactivos");
  igual("y queda marcada, dicho con aria-pressed", await preguntas(),
    ["¿Quién no está entrenando? [marcada]", "¿Quién viene a clase?", "¿Cómo contestan en clase?", "¿Qué nivel tiene cada uno?"]);
  await page.selectOption("#topic-filter", "asistencia");
  igual("cambiar el tema en el selector mueve la marca", (await preguntas())[1], "¿Quién viene a clase? [marcada]");
  await page.selectOption("#topic-filter", "");
  await page.waitForFunction(() => !document.getElementById("teacher-report").classList.contains("hidden"));
  igual("con el resumen general, ninguna marcada", (await preguntas()).filter((t) => t.includes("[marcada]")), []);

  /* «Nivel por alumno» corta igual que el índice: con cuarenta diagnósticos era
     una pared de barras antes de llegar a lo que de verdad se mira, que es el
     promedio del grupo. Se mide el display que CALCULA el navegador. */
  console.log("-- Nivel por alumno: los tres primeros");
  const nivelesALaVista = () => page.evaluate(() =>
    [...document.querySelectorAll("#diagnosticos-clase [data-nivel-fila]")]
      .filter((d) => getComputedStyle(d).display !== "none").length);
  igual("se ven tres de los cinco", await nivelesALaVista(), 3);
  igual("y el botón dice cuántos faltan", await page.textContent("#niveles-mas"), "Ver más alumnos (faltan 2)");
  await page.click("#niveles-mas");
  igual("tocarlo los destapa", await nivelesALaVista(), 5);
  igual("y con todos a la vista el botón se va, no se queda sin hacer nada",
    await page.evaluate(() => !!document.getElementById("niveles-mas")), false);

  /* Las nueve áreas NO se cortan ni se pliegan: son nueve renglones fijos y es
     lo que contesta "¿qué doy la clase que viene?". */
  igual("el promedio del grupo va completo y con su nombre nuevo", await page.evaluate(() => {
    const h = [...document.querySelectorAll("#diagnosticos-clase h3")]
      .find((x) => x.textContent.trim() === "Dónde se debe mejorar");
    if (!h) return "no está";
    let n = 0;
    for (let e = h.nextElementSibling; e; e = e.nextElementSibling) {
      if (e.tagName === "DIV") { n = e.children.length; break; }
    }
    return n;
  }), 9);
  igual("y ya no se llama «Dónde está floja la clase»",
    (await page.textContent("#diagnosticos-clase")).includes("floja la clase"), false);

  /* Lo que se hace FUERA de la plataforma es de administración: son visitantes
     del sitio, no alumnos de nadie, y lo que dejan son contactos. A un profesor
     no se le pinta —y se QUITA, no se esconde: un <details> escondido sigue
     recibiendo el foco— ni se le baja. */
  console.log("-- Lo de fuera de la plataforma es de administración");
  igual("a un profesor no se le pintan los dos paneles del público", await page.evaluate(() =>
    [!!document.getElementById("arbitrajes-publicos"), !!document.getElementById("diagnosticos-visitantes")]), [false, false]);
  igual("ni le quedan sus dos temas en el filtro", await page.evaluate(() =>
    [...document.querySelectorAll("#topic-filter option")].map((o) => o.value)
      .filter((v) => v === "arbitraje" || v === "diagnostico-publico")), []);
  igual("y tampoco se le bajan: son dos páginas de mil filas que no va a mirar",
    await page.evaluate(() => window.__consultas
      .filter((c) => c.etiqueta === "from:arbitrajes_publicos" || c.etiqueta === "from:diagnosticos_publicos").length), 0);
  igual("dentro del tema «Diagnóstico» tampoco salen los visitantes", await (async () => {
    await page.selectOption("#topic-filter", "diagnostico");
    await page.waitForFunction(() => !document.getElementById("topic-report").classList.contains("hidden"));
    return (await page.textContent("#topic-report-body")).includes("Visitantes");
  })(), false);

  if (errores.length) { console.log("  ✗ errores en la página: " + errores.join(" | ")); fallos += 1; }
  await page.close();
}

/* EL PDF DEL DIAGNÓSTICO DE UN VISITANTE. Se descarga de verdad, apretando el
   botón, y se mira el archivo que salió — no la función que lo arma. Lo que se
   rompe acá no da ningún error: un PDF sin la marca de agua se ve perfecto y
   circula igual, y uno con el nombre de otro visitante también.

   Los flujos de contenido de js/reporte-pdf.js van sin comprimir, así que se
   pueden leer sin ninguna librería: cada página dice «/Marca Do» si lleva la
   marca, y el texto va entre paréntesis en WinAnsi (o sea, en latin1). */
/* «Ver como» una persona (js/modo-vista.js): la supervisora mirando a Karina
   ve en Informes los alumnos de KARINA que ella supervisa —los que devuelve
   alumnos_de_para_ver_como() con el id de Karina—, no todos los suyos. */
async function pruebaVerComoPersona(browser) {
  console.log("\n=== Informes mirando como una persona ===");
  const datos = {
    rpc: { informes_resumen_alumnos: [ANA, BRUNO, CARLA], informes_totales: { clases_cerradas: 0, preguntas: 0, partidas: 0 },
           mis_supervisados: ["a-1", "a-2", "a-3"] },
    rpcPorArgs: { alumnos_de_para_ver_como: { [JSON.stringify({ p_profesor: "u-karina" })]: ["a-1", "a-3"] } },
    tablas: { profiles: [{ id: "u-sup", role: "profesor", is_admin: false, es_supervisor: true, full_name: "Marta", email: "m@x.cr" }],
              training_plans: [], diagnosticos_publicos: [], arbitrajes_publicos: [] },
  };
  const almacen = { ver_como_persona_v1: JSON.stringify({ id: "u-karina", nombre: "Karina Rojas", es_coordinador: false, de: "u-sup" }) };
  const r = await abrir(browser, datos, "u-sup", "/informes.html", almacen);
  const v = await r.page.evaluate(() => ({
    args: (window.__rpcArgs || []).filter(([n]) => n === "alumnos_de_para_ver_como").map(([, a]) => JSON.stringify(a)),
    alumnos: [...document.querySelectorAll("#student-filter option")].map((o) => o.value).filter(Boolean),
    subtitulo: document.getElementById("subtitle").textContent,
  }));
  igual("pide los alumnos de Karina, con su id", v.args.join(" "), JSON.stringify({ p_profesor: "u-karina" }));
  igual("en la lista quedan solo los suyos (no Bruno)", v.alumnos.join(","), "a-1,a-3");
  igual("el subtítulo dice de quién son", /Karina Rojas/.test(v.subtitulo), true);
  igual("sin errores", r.errores.join(" | "), "");
  await r.page.close();
  // La misma persona guardada por OTRA cuenta no le cambia nada a esta.
  const otra = { ver_como_persona_v1: JSON.stringify({ id: "u-karina", nombre: "Karina Rojas", es_coordinador: false, de: "u-otra" }) };
  const r2 = await abrir(browser, datos, "u-sup", "/informes.html", otra);
  const v2 = await r2.page.evaluate(() => ({
    args: (window.__rpcArgs || []).filter(([n]) => n === "alumnos_de_para_ver_como").length,
    alumnos: [...document.querySelectorAll("#student-filter option")].map((o) => o.value).filter(Boolean),
  }));
  igual("guardada por otra cuenta: no pide los de Karina", v2.args, 0);
  igual("guardada por otra cuenta: sus supervisados de siempre", v2.alumnos.join(","), "a-1,a-2,a-3");
  await r2.page.close();
}

/* informes.html?alumno=<id>: así llega el buscador del panel. Abre el informe
   de ese alumno si está en la lista de quien mira; si no, el resumen. */
async function pruebaAlumnoPorEnlace(browser) {
  console.log("\n=== Llegar al informe de un alumno por su enlace ===");
  const datos = () => ({
    rpc: { informes_resumen_alumnos: [ANA, BRUNO, CARLA], informes_totales: { clases_cerradas: 0, preguntas: 0, partidas: 0 } },
    tablas: { profiles: [{ id: "prof-1", role: "profesor", is_admin: false, full_name: "Karina", email: "k@x.cr" }],
              training_plans: [], diagnosticos_publicos: [], arbitrajes_publicos: [] },
  });
  let r = await abrir(browser, datos(), "prof-1", "/informes.html?alumno=a-1");
  await r.page.waitForFunction(() => !document.getElementById("student-report").classList.contains("hidden"), null, { timeout: 10000 });
  igual("?alumno= deja elegido a ese alumno y abre su informe", await r.page.inputValue("#student-filter"), "a-1");
  await r.page.close();
  r = await abrir(browser, datos(), "prof-1", "/informes.html?alumno=alguien-ajeno");
  await r.page.waitForTimeout(500);
  igual("con un alumno que no es suyo, se queda el resumen de siempre", await r.page.inputValue("#student-filter"), "");
  await r.page.close();
}

/* «Con este alumno»: lo que se hace con él, a un clic, arriba de su
   informe. Ponerle una tarea o un examen es dar clase (no a quien solo
   administra); los enlaces llevan su id. Ver «La ficha del alumno: lo que se
   hace con él, a un clic» en docs/decisiones/informes.md. */
async function pruebaConEsteAlumno(browser) {
  console.log("\n=== «Con este alumno» ===");
  const datos = (perfil) => ({
    rpc: { informes_resumen_alumnos: [ANA, BRUNO, CARLA], informes_totales: { clases_cerradas: 0, preguntas: 0, partidas: 0 } },
    tablas: { profiles: [perfil], training_plans: [], diagnosticos_publicos: [], arbitrajes_publicos: [],
              estudios: [{ id: "e-1", alumno_id: "a-1", compartido: true }, { id: "e-2", alumno_id: "a-2", compartido: false }] },
  });
  const leer = (page) => page.evaluate(() => {
    const nav = document.getElementById("informe-acciones");
    return {
      seVe: nav.checkVisibility(),
      enlaces: [...nav.querySelectorAll("a")].map((a) => a.textContent + " → " + a.getAttribute("href")),
    };
  });
  let r = await abrir(browser, datos({ id: "prof-1", role: "profesor", is_admin: false, full_name: "Karina", email: "k@x.cr" }), "prof-1", "/informes.html");
  igual("en el resumen del grupo no aparece", (await leer(r.page)).seVe, false);
  await r.page.selectOption("#student-filter", "a-1");
  await r.page.waitForFunction(() => !document.getElementById("student-report").classList.contains("hidden"), null, { timeout: 10000 });
  let v = await leer(r.page);
  igual("al elegir un alumno, se ve", v.seVe, true);
  igual("con sus atajos, cada uno con el alumno ya elegido", v.enlaces.filter((e) => !e.includes("Sus estudios")), [
    "👁Ver su panel → clases.html?ver_como=a-1",
    "📋Ponerle una tarea → tareas.html?alumno=a-1",
    "📝Ponerle un examen → examenes.html?alumno=a-1",
    "✍️Su bitácora → #notas-report",
    "📧Informes a la casa → #encargados-report",
    "📓Su cuaderno → cuaderno.html?alumno=a-1",
    "🏆Su libreta de torneos → libreta-torneos.html?alumno=a-1",
    "♟️Sus partidas → mis-partidas.html?alumno=a-1",
  ]);
  igual("el emoji no se lee", await r.page.evaluate(() =>
    [...document.querySelectorAll("#informe-acciones a > span")].every((s) => s.getAttribute("aria-hidden") === "true")), true);
  await r.page.click("#informe-acciones a[href='#encargados-report']");
  igual("«Informes a la casa» abre su caja plegada y deja el foco ahí", await r.page.evaluate(() =>
    [document.getElementById("encargados-report").open, !!document.activeElement.closest("#encargados-report")]), [true, true]);
  igual("y no cambia de página", await r.page.evaluate(() => location.pathname + location.hash), "/informes.html");
  await r.page.selectOption("#student-filter", "");
  await r.page.selectOption("#student-filter", "a-2");
  await r.page.waitForFunction(() => document.getElementById("informe-acciones-lista").dataset.alumno === "a-2");
  await r.page.waitForTimeout(500);
  igual("sin estudios compartidos, no sale «Sus estudios»", (await leer(r.page)).enlaces.some((e) => e.includes("Sus estudios")), false);
  await r.page.selectOption("#student-filter", "a-1");
  await r.page.waitForFunction(() => document.querySelector("#informe-acciones a[href^='entreno/mis-estudios.html']"), null, { timeout: 10000 });
  igual("con un estudio compartido, sale «Sus estudios» con su alumno", (await leer(r.page)).enlaces.filter((e) => e.includes("Sus estudios")),
    ["🔬Sus estudios → entreno/mis-estudios.html?alumno=a-1"]);
  await r.page.selectOption("#student-filter", "");
  igual("al volver al grupo, se va", (await leer(r.page)).seVe, false);
  igual("sin errores", r.errores.join(" | "), "");
  await r.page.close();

  r = await abrir(browser, datos({ id: "adm-1", role: "admin", is_admin: true, full_name: "Oscar", email: "o@x.cr" }), "adm-1", "/informes.html?alumno=a-1");
  await r.page.waitForFunction(() => !document.getElementById("student-report").classList.contains("hidden"), null, { timeout: 10000 });
  v = await leer(r.page);
  igual("a quien administra (no da clase) no le ofrece poner tareas ni exámenes; su panel sí", v.enlaces.filter((e) => !e.includes("Sus estudios")).map((e) => e.split(" → ")[1].split("?")[0]),
    ["clases.html", "#notas-report", "#encargados-report", "cuaderno.html", "libreta-torneos.html", "mis-partidas.html"]);
  await r.page.close();
}

/* «Practicar en clase»: sus partidas contra el motor en la clase en vivo, con
   cada intento y sus jugadas numeradas desde la posición de salida de la ronda.
   Los intentos terminados vienen de practice_intentos y el último de
   practice_games; solo los de ESTE alumno, de la ronda más nueva a la más vieja. */
async function pruebaPracticaClase(browser) {
  console.log("\n=== Practicar en clase ===");
  const FEN_B = "6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 12";
  const FEN_W = "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1";
  const tablas = (perfil) => ({
    profiles: [perfil], training_plans: [], diagnosticos_publicos: [], arbitrajes_publicos: [],
    practice_sessions: [{ id: "r1", fen: FEN_W }, { id: "r2", fen: FEN_B }],
    practice_games: [
      { id: "g1", session_id: "r1", student_id: "a-1", attempts: 2, status: "checkmate_win", moves: ["Ra8#"], student_color: "w", created_at: "2026-10-10T20:00:00Z" },
      { id: "g2", session_id: "r2", student_id: "a-1", attempts: 1, status: "playing", moves: ["h6", "Kh1"], student_color: "b", created_at: "2026-10-15T20:00:00Z" },
      // De otro alumno, en la misma ronda: no se cuela.
      { id: "g3", session_id: "r1", student_id: "a-2", attempts: 2, status: "draw", moves: ["Kf1"], student_color: "w", created_at: "2026-10-10T20:00:00Z" },
    ],
    practice_intentos: [
      { game_id: "g1", intento: 1, status: "resigned", moves: ["Kf1", "Kf8", "Ke2"] },
      { game_id: "g3", intento: 1, status: "draw", moves: ["Kh1"] },
    ],
  });
  const leer = (page) => page.evaluate(() => ({
    seVe: document.getElementById("practica-report").checkVisibility(),
    sub: document.getElementById("practica-sub").textContent,
    rondas: [...document.querySelectorAll("#practica-body > li")].map((li) => ({
      cab: li.querySelector("p").textContent,
      intentos: [...li.querySelectorAll("ul > li")].map((x) => [x.querySelector("p").textContent,
        x.querySelector("details p") ? x.querySelector("details p").textContent : null]),
    })),
  }));
  let r = await abrir(browser, {
    rpc: { informes_resumen_alumnos: [ANA, BRUNO], informes_totales: { clases_cerradas: 0, preguntas: 0, partidas: 0 } },
    tablas: tablas({ id: "prof-1", role: "profesor", is_admin: false, full_name: "Karina", email: "k@x.cr" }),
  }, "prof-1", "/informes.html?alumno=a-1");
  await r.page.waitForFunction(() => !document.getElementById("practica-report").classList.contains("hidden"), null, { timeout: 10000 });
  let v = await leer(r.page);
  igual("en el informe del alumno se ve", v.seVe, true);
  igual("dice qué es", v.sub, "Sus partidas contra el motor en la clase en vivo, intento por intento, con todas sus jugadas.");
  igual("sus rondas, de la más nueva a la más vieja, con cada intento y todas sus jugadas", v.rondas, [
    { cab: "15 oct 2026 · con negras · 1 intento", intentos: [
      ["Intento 1 · Jugando… · 2 jugadas (sin terminar)", "12… h6 13. Rh1"]] },
    { cab: "10 oct 2026 · con blancas · 2 intentos", intentos: [
      ["Intento 1 · 🏳️ Se rindió · 3 jugadas", "1. Rf1 Rf8 2. Re2"],
      ["Intento 2 · 🏆 Ganó por jaque mate · 1 jugada", "1. Ta8#"]] },
  ]);
  igual("las jugadas van plegadas", await r.page.evaluate(() =>
    [...document.querySelectorAll("#practica-body details")].every((d) => !d.open && !d.querySelector("p").checkVisibility())), true);
  await r.page.locator("#practica-body summary").first().click();
  igual("y se abren con un clic", await r.page.evaluate(() => document.querySelector("#practica-body details p").checkVisibility()), true);
  igual("pide las partidas de UN alumno", await r.page.evaluate(() => window.__consultas.filter((c) => c.etiqueta === "from:practice_games")
    .every((c) => c.donde.some(([col, val]) => col === "student_id" && val === "a-1"))), true);
  // Otro alumno sin práctica: el bloque se esconde, no se queda el de antes.
  await r.page.selectOption("#student-filter", "a-2");
  await r.page.waitForFunction(() => /Bruno/.test(document.getElementById("student-report-title").textContent), null, { timeout: 10000 });
  await r.page.waitForTimeout(400);
  v = await leer(r.page);
  igual("con otro alumno, solo lo suyo", v.rondas.map((x) => x.cab), ["10 oct 2026 · con blancas · 2 intentos"]);
  igual("sin errores", r.errores.join(" | "), "");
  await r.page.close();

  // El alumno, en su propio informe, de tú.
  r = await abrir(browser, {
    rpc: { informes_resumen_alumnos: [ANA], informes_totales: { clases_cerradas: 4, preguntas: 10, partidas: 2 } },
    tablas: tablas({ id: "a-1", role: "alumno", is_admin: false, full_name: "Ana Rojas", email: "ana@x.cr" }),
  }, "a-1");
  await r.page.waitForFunction(() => !document.getElementById("practica-report").classList.contains("hidden"), null, { timeout: 10000 });
  v = await leer(r.page);
  igual("el alumno ve las suyas, de tú", [v.sub, v.rondas[1].intentos[0][0]],
    ["Tus partidas contra el motor en la clase en vivo, intento por intento, con todas tus jugadas.", "Intento 1 · 🏳️ Te rendiste · 3 jugadas"]);
  igual("sin errores", r.errores.join(" | "), "");
  await r.page.close();

  // Sin práctica, no se destapa.
  r = await abrir(browser, {
    rpc: { informes_resumen_alumnos: [ANA], informes_totales: { clases_cerradas: 4, preguntas: 10, partidas: 2 } },
    tablas: Object.assign(tablas({ id: "a-1", role: "alumno", is_admin: false, full_name: "Ana Rojas", email: "ana@x.cr" }), { practice_games: [] }),
  }, "a-1");
  await r.page.waitForTimeout(800);
  igual("sin práctica, no se ve", await r.page.evaluate(() => document.getElementById("practica-report").checkVisibility()), false);
  await r.page.close();
}

async function pruebaPdfVisitante(browser) {
  console.log("\n=== El diagnóstico de un visitante, en PDF ===");
  const VISITANTES = [
    { id: "v-1", created_at: "2026-09-20T15:00:00Z", nombre: "Lucía Fernández (visitante)", email: "lucia@x.cr",
      telefono: "8888-1111", nivel: "Intermedio", porcentaje: 68, elo: null, atendido: false, detalle: DIAGNOSTICO },
    { id: "v-2", created_at: "2026-09-12T15:00:00Z", nombre: "Otro Visitante", email: "otro@x.cr",
      telefono: null, nivel: "Básico", porcentaje: 40, elo: null, atendido: true, detalle: DIAGNOSTICO },
  ];
  const { page, errores } = await abrir(browser, {
    rpc: {
      informes_resumen_alumnos: [ANA], informes_cursos_alumnos: [], informes_diagnosticos_alumnos: [],
      informes_totales: { clases_cerradas: 0, preguntas: 0, partidas: 0 },
    },
    tablas: {
      profiles: [{ id: "prof-1", role: "profesor", is_admin: true, full_name: "Oscar", email: "o@x.cr" }],
      training_plans: [], diagnosticos_publicos: VISITANTES, arbitrajes_publicos: [],
      ajustes_academia: [{ clave: "whatsapp_consultas", valor: "8309 2291" }],
    },
  }, "prof-1");

  igual("a administración sí le queda el bloque del público en el selector",
    await page.evaluate(() => [...document.querySelectorAll("#topic-filter optgroup")].map((g) => g.label)),
    ["Cómo van tus alumnos", "Lo que entrenaron, tema por tema", "Visitantes del sitio (sin cuenta)"]);
  igual("al abrir Informes no se baja el generador de PDF", await page.evaluate(() =>
    typeof window.ReportePDF + " " + typeof window.DiagnosticoVisitantePDF), "undefined undefined");
  await page.evaluate(() => document.getElementById("diagnosticos-visitantes").closest("details").querySelector("summary").click());
  const botones = page.locator("#diagnosticos-visitantes [data-pdf]");
  igual("cada visitante tiene su botón de PDF", await botones.count(), 2);
  igual("y el botón dice de quién es", await botones.first().getAttribute("aria-label"),
    "Descargar en PDF el diagnóstico de Lucía Fernández (visitante)");

  const [descarga] = await Promise.all([page.waitForEvent("download"), botones.first().click()]);
  igual("el archivo se llama como el visitante y el día", descarga.suggestedFilename(), "diagnostico-lucia-fernandez-visitante-2026-09-20.pdf");
  const ruta = await descarga.path();
  if (process.env.GUARDAR_PDF) require("fs").copyFileSync(ruta, process.env.GUARDAR_PDF);
  const bytes = require("fs").readFileSync(ruta);
  const pdf = bytes.toString("latin1");
  const paginas = (pdf.match(/\/Type \/Page\b(?!s)/g) || []).length;
  igual("es un PDF", pdf.slice(0, 5), "%PDF-");
  igual("tiene más de una página (el plan no entra en una)", paginas > 1, true);
  igual("y la marca de agua está en TODAS", (pdf.match(/\/Marca Do/g) || []).length, paginas);
  igual("la marca lleva su canal alfa, o taparía el texto", /\/SMask \d+ 0 R/.test(pdf), true);
  const tiene = (t) => pdf.includes(Buffer.from(t, "latin1").toString("latin1"));
  igual("firma de Oscar en los datos del archivo", /\/Author \(Oscar Angulo Cubero\)/.test(pdf), true);
  igual("y en el pie", tiene("Oscar Angulo Cubero · Ajedrez Integral · ajedrez-integral.com"), true);
  igual("con su cargo", tiene("Entrenador FIDE y Árbitro Internacional"), true);
  igual("el WhatsApp sale de los ajustes, no escrito en la página", tiene("WhatsApp: 8309 2291"), true);
  igual("el nombre del visitante está, con su paréntesis escapado", tiene("Lucía Fernández \\(visitante\\)"), true);
  igual("y NO se cuela el del otro visitante", tiene("Otro Visitante"), false);
  igual("dice el nivel que cuenta la pantalla", tiene("Resultado") && tiene("Área por área"), true);
  igual("el estado de cada área va escrito, no solo en color", tiene("A trabajar") || tiene("En camino") || tiene("Firme"), true);
  igual("y avisa que no es un rating oficial", tiene("no son un rating oficial"), true);
  igual("la pantalla dice que se descargó", await page.textContent("#diagnosticos-visitantes [data-pdf-estado]"),
    "Listo, se descargó diagnostico-lucia-fernandez-visitante-2026-09-20.pdf.");

  if (errores.length) { console.log("  ✗ errores en la página: " + errores.join(" | ")); fallos += 1; }
  await page.close();
}

/* El enlace propio del diagnóstico de quien supervisa (ver «El enlace del
   diagnóstico de cada supervisor» en docs/decisiones/informes.md): ve los
   diagnósticos que llegaron por SU enlace, lo copia desde ahí, y el arbitraje
   sigue siendo de administración. Quien administra ve de quién era el enlace. */
async function pruebaEnlaceSupervisor(browser) {
  console.log("\n=== El enlace del diagnóstico de cada supervisor ===");
  const VIS = [
    { id: "v-1", created_at: "2026-09-20T15:00:00Z", nombre: "Llegó por Karina", email: "k@x.cr", telefono: null,
      nivel: "Intermedio", porcentaje: 68, elo: null, atendido: false, detalle: DIAGNOSTICO, supervisor_id: "sup-1" },
    { id: "v-2", created_at: "2026-09-12T15:00:00Z", nombre: "Llegó por la portada", email: "p@x.cr", telefono: null,
      nivel: "Básico", porcentaje: 40, elo: null, atendido: false, detalle: DIAGNOSTICO, supervisor_id: null },
  ];
  const datos = (perfil) => ({
    rpc: {
      informes_resumen_alumnos: [ANA], informes_cursos_alumnos: [], informes_diagnosticos_alumnos: [],
      informes_totales: { clases_cerradas: 0, preguntas: 0, partidas: 0 },
      mis_supervisados: ["a-1"], mi_enlace_diagnostico: "a1b2c3d4e5",
    },
    tablas: {
      profiles: [perfil, { id: "sup-1", role: "profesor", es_supervisor: true, full_name: "Karina Rojas" }],
      training_plans: [], diagnosticos_publicos: VIS, arbitrajes_publicos: [],
    },
  });
  const SUP = { id: "sup-1", role: "profesor", es_supervisor: true, is_admin: false, full_name: "Karina Rojas", email: "k@x.cr" };
  let { page, errores } = await abrir(browser, datos(SUP), "sup-1", "/informes.html?tema=diagnostico-publico");

  igual("pide solo los diagnósticos de SU enlace",
    await page.evaluate(() => window.__consultas.filter((c) => c.etiqueta === "from:diagnosticos_publicos").map((c) => c.donde)),
    [[["supervisor_id", "sup-1"]]]);
  igual("y no baja los exámenes de arbitraje",
    await page.evaluate(() => window.__consultas.some((c) => c.etiqueta === "from:arbitrajes_publicos")), false);
  igual("en el selector le queda el diagnóstico del público, sin el arbitraje",
    await page.evaluate(() => [...document.querySelectorAll("#temas-publico option")].map((o) => o.value)), ["diagnostico-publico"]);
  igual("?tema=diagnostico-publico abre ese tema", await page.inputValue("#topic-filter"), "diagnostico-publico");
  igual("el panel del arbitraje no está", await page.evaluate(() => !!document.getElementById("arbitrajes-publicos")), false);
  igual("arriba, su enlace, armado desde la carpeta de la página",
    await page.evaluate(() => { const e = document.querySelector("#topic-report-body #enlace-diagnostico"); return e && e.checkVisibility() ? e.value : null; }),
    BASE + "/entreno/diagnostico.html?s=a1b2c3d4e5");
  igual("y la lista trae solo el que llegó por su enlace",
    await page.evaluate(() => [...document.querySelectorAll("#topic-report-body [data-ver]")].map((b) => b.closest("div.border").querySelector("p").textContent.replace("nuevo", "").trim())),
    ["Llegó por Karina"]);
  await page.evaluate(() => { window.__copiado = null; navigator.clipboard.writeText = (t) => { window.__copiado = t; return Promise.resolve(); }; });
  await page.click("#topic-report-body [data-copiar]");
  igual("«Copiar enlace» copia ese enlace", await page.evaluate(() => window.__copiado), BASE + "/entreno/diagnostico.html?s=a1b2c3d4e5");
  if (errores.length) { console.log("  ✗ errores en la página: " + errores.join(" | ")); fallos += 1; }
  await page.close();

  const ADM = { id: "adm-1", role: "admin", is_admin: true, full_name: "Oscar", email: "o@x.cr" };
  ({ page, errores } = await abrir(browser, datos(ADM), "adm-1", "/informes.html?tema=diagnostico-publico"));
  igual("administración baja la bandeja entera",
    await page.evaluate(() => window.__consultas.filter((c) => c.etiqueta === "from:diagnosticos_publicos").map((c) => c.donde)), [[]]);
  igual("y en cada uno dice por el enlace de quién llegó",
    await page.evaluate(() => [...document.querySelectorAll("#topic-report-body [data-ver]")].map((b) => {
      const p = [...b.closest("div.border").querySelectorAll("p")].find((x) => x.textContent.startsWith("Llegó por el enlace"));
      return p ? p.textContent : "(sin enlace)";
    })),
    ["Llegó por el enlace de Karina Rojas", "(sin enlace)"]);
  igual("sin un enlace propio que copiar", await page.evaluate(() => !!document.getElementById("enlace-diagnostico")), false);
  if (errores.length) { console.log("  ✗ errores en la página: " + errores.join(" | ")); fallos += 1; }
  await page.close();
}

/* Un PNG de verdad, de un color, armado a mano (sin librerías): el logo de
   prueba de la academia. */
function pngDeUnColor(lado, [r, g, b]) {
  const zlib = require("zlib");
  const crcTabla = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTabla[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const trozo = (tipo, datos) => {
    const t = Buffer.from(tipo, "ascii");
    const largo = Buffer.alloc(4); largo.writeUInt32BE(datos.length);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, datos])));
    return Buffer.concat([largo, t, datos, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(lado, 0); ihdr.writeUInt32BE(lado, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  const filas = [];
  for (let y = 0; y < lado; y++) {
    filas.push(Buffer.from([0]));
    for (let x = 0; x < lado; x++) filas.push(Buffer.from([r, g, b, 255]));
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    trozo("IHDR", ihdr), trozo("IDAT", zlib.deflateSync(Buffer.concat(filas))), trozo("IEND", Buffer.alloc(0)),
  ]);
}

/* El PDF de un diagnóstico que llegó por el enlace de una academia: lleva SU
   marca (franja con logo y nombre, su color en los títulos, su logo de marca
   de agua, su firma y su WhatsApp) y no la de Oscar. Ver «El PDF del
   diagnóstico con la marca de la academia» en docs/decisiones/informes.md. */
async function pruebaPdfAcademia(browser) {
  console.log("\n=== El PDF de un diagnóstico con la marca de su academia ===");
  const VIS = [{ id: "v-9", created_at: "2026-09-20T15:00:00Z", nombre: "Lucía Fernández", email: "lucia@x.cr",
    telefono: null, nivel: "Intermedio", porcentaje: 68, elo: null, atendido: false, detalle: DIAGNOSTICO, supervisor_id: "sup-1" }];
  const { page, errores } = await abrir(browser, {
    supabaseUrl: "https://ejemplo.supabase.co",
    rpc: {
      informes_resumen_alumnos: [ANA], informes_cursos_alumnos: [], informes_diagnosticos_alumnos: [],
      informes_totales: { clases_cerradas: 0, preguntas: 0, partidas: 0 },
      mis_supervisados: ["a-1"], mi_enlace_diagnostico: "a1b2c3d4e5",
      marca_de_diagnostico: [{ nombre: "ADAPZ", color: "#1c3870", logo_path: "ac1/logo-x.png", whatsapp: "50684554870" }],
    },
    tablas: {
      profiles: [{ id: "sup-1", role: "profesor", es_supervisor: true, is_admin: false, full_name: "Karina Rojas", email: "k@x.cr" }],
      training_plans: [], diagnosticos_publicos: VIS, arbitrajes_publicos: [],
      ajustes_academia: [{ clave: "whatsapp_consultas", valor: "8309 2291" }],
    },
  }, "sup-1", "/informes.html?tema=diagnostico-publico");
  await page.route("**/storage/v1/object/public/academia-marca/**", (r) =>
    r.fulfill({ status: 200, contentType: "image/png", body: pngDeUnColor(40, [220, 40, 40]) }));

  const [descarga] = await Promise.all([page.waitForEvent("download"), page.locator("#topic-report-body [data-pdf]").first().click()]);
  igual("pide la marca de ESE diagnóstico",
    await page.evaluate(() => (window.__rpcArgs || []).filter(([n]) => n === "marca_de_diagnostico").map(([, a]) => a)), [{ p_id: "v-9" }]);
  const pdf = require("fs").readFileSync(await descarga.path()).toString("latin1");
  if (process.env.GUARDAR_PDF_ACADEMIA) require("fs").copyFileSync(await descarga.path(), process.env.GUARDAR_PDF_ACADEMIA);
  const paginas = (pdf.match(/\/Type \/Page\b(?!s)/g) || []).length;
  const AZUL = "0.110 0.220 0.439";
  igual("arriba, la franja en su color", pdf.includes(AZUL + " rg 56 "), true);
  igual("con su logo sobre blanco, una sola vez (en la primera página)", (pdf.match(/\/Logo Do/g) || []).length, 1);
  igual("y su nombre en blanco", /\/FB 18 Tf 1 1 1 rg [^\n]*\(ADAPZ\) Tj/.test(pdf), true);
  igual("los títulos van en su color", pdf.includes("/FB 14 Tf " + AZUL + " rg"), true);
  igual("la marca de agua es su logo, en TODAS las páginas", (pdf.match(/\/Marca Do/g) || []).length, paginas);
  igual("la firma es de la academia", pdf.includes("(Preparado por ADAPZ) Tj"), true);
  igual("con su WhatsApp, no el de los ajustes", [pdf.includes("WhatsApp: +506 8455 4870"), pdf.includes("8309 2291")], [true, false]);
  igual("y en ningún lado la firma de Oscar", /Oscar Angulo Cubero/.test(pdf), false);
  igual("el autor del archivo es la academia", /\/Author \(ADAPZ\)/.test(pdf), true);
  igual("el pie de cada página dice de quién es", (pdf.match(/\(ADAPZ · diagn/g) || pdf.match(/\(ADAPZ \xb7 diagn/g) || []).length, paginas);
  if (errores.length) { console.log("  ✗ errores en la página: " + errores.join(" | ")); fallos += 1; }
  await page.close();
}

/* A un alumno que entra con usuario de la Academia también su profesor le pone
   la contraseña: es quien lo tiene en la clase. Un profesor que NO coordina ve
   solo eso de la tarjeta «Acceso a la cuenta» —reenviar el enlace sigue siendo
   de coordinación— y a un alumno con correo propio no se le ofrece nada. */
async function pruebaContrasenaProfesor(browser) {
  console.log("\n=== La contraseña que pone el profesor ===");
  const TITO = Object.assign({}, BRUNO, { id: "a-9", full_name: "Tito Vargas", email: "tito.vargas@alumno.ajedrez-integral.com" });
  const { page, errores } = await abrir(browser, {
    rpc: {
      informes_resumen_alumnos: [ANA, TITO],
      informes_totales: { clases_cerradas: 4, preguntas: 10, partidas: 2 },
    },
    tablas: {
      profiles: [{ id: "prof-2", role: "profesor", is_admin: false, es_coordinador: false, full_name: "Luis", email: "luis@x.cr" }],
    },
  }, "prof-2");
  const visible = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.checkVisibility(); }, sel);

  await page.selectOption("#student-filter", "a-1");
  await page.waitForFunction(() => !document.getElementById("student-report").classList.contains("hidden"));
  igual("con correo propio, el profesor no ve «Acceso a la cuenta»", await visible("#acceso-report"), false);

  await page.selectOption("#student-filter", "a-9");
  await page.waitForFunction(() => !document.getElementById("acceso-report").classList.contains("hidden"));
  await page.evaluate(() => { document.getElementById("acceso-report").open = true; });
  igual("con usuario de la Academia, sí: con «Su contraseña»",
    await page.evaluate(() => [...document.querySelectorAll("#acceso-clave h3")].some((h) => h.textContent === "Su contraseña" && h.checkVisibility())), true);
  igual("pero sin «Reenviar enlace», que es de coordinación", await visible("#acceso-reenviar"), false);

  await page.evaluate(() => { window.__funcion.length = 0; });
  await page.fill("#acceso-clave input", "caballo482");
  await page.click("#acceso-clave button:text-is('Poner esta contraseña')");
  await page.waitForFunction(() => window.__funcion.some((f) => f.action === "contrasena"));
  const envio = await page.evaluate(() => window.__funcion.find((f) => f.action === "contrasena"));
  igual("la pone correos-alumno, con ESE alumno y lo escrito",
    [envio.url.indexOf("correos-alumno") !== -1, envio.alumno_id, envio.contrasena], [true, "a-9", "caballo482"]);
  await page.waitForFunction(() => [...document.querySelectorAll(".avisos-mensaje")].some((m) => m.checkVisibility() && m.textContent.indexOf("«tito.vargas»") !== -1), { timeout: 10000 });
  igual("y el aviso dice el usuario sin dominio y la contraseña",
    await page.evaluate(() => [...document.querySelectorAll(".avisos-mensaje")].some((m) => m.textContent.indexOf("«caballo482»") !== -1 && m.textContent.indexOf("@") === -1)), true);

  if (errores.length) { console.log("  ✗ errores en la página: " + errores.join(" | ")); fallos += 1; }
  await page.close();
}

/* La foto de perfil en Informes: al lado de cada nombre del índice, y arriba
   del informe de UN alumno (y del propio). Ver «La foto de perfil» en
   docs/decisiones/permisos-y-roles.md. */
async function pruebaFotos(browser) {
  console.log("\n=== La foto de perfil en Informes ===");
  const fotoSeVe = (page, sel) => page.evaluate((s) => {
    const i = document.querySelector(s + " img");
    return !!(i && i.checkVisibility() && i.complete && i.naturalWidth > 0);
  }, sel);
  let { page, errores } = await abrir(browser, {
    rpc: { informes_resumen_alumnos: [ANA, BRUNO], informes_totales: { clases_cerradas: 4, preguntas: 10, partidas: 2 } },
    tablas: {
      profiles: [
        { id: "prof-1", role: "profesor", is_admin: false, full_name: "Oscar", email: "o@x.cr" },
        { id: "a-1", role: "alumno", full_name: "Ana Rojas", email: "ana@x.cr", foto_path: "a-1/foto-aaaaaaaaaaaaaaaa.jpg" },
        { id: "a-2", role: "alumno", full_name: "Bruno Mena", email: "bruno@x.cr", foto_path: null },
      ],
    },
  }, "prof-1");
  await page.waitForFunction(() => document.querySelector("#alumnos-tbody img"), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(150);
  igual("en el índice, Ana lleva su foto al lado del nombre", await fotoSeVe(page, "#alumnos-tbody tr:nth-child(1)"), true);
  igual("…y Bruno, sin foto, su inicial (la dibuja el CSS)", await page.evaluate(() => {
    const c = document.querySelector('#alumnos-tbody [data-foto-de="a-2"]');
    return c ? getComputedStyle(c, "::before").content : null;
  }), '"B"');
  igual("…sin colarse en el texto de la fila", await filaLimpia(page, "alumnos-tbody", 1).then((t) => t.indexOf("Bruno Mena") === 0), true);
  igual("todas las fotos del índice en UN pedido de firmas", await page.evaluate(() => (window.__firmas || []).length), 1);
  igual("sin mirar a nadie no hay cabecera de persona",
    await page.evaluate(() => document.getElementById("informe-persona").checkVisibility()), false);
  await page.click('#alumnos-tbody button[data-abrir="a-1"]');
  await page.waitForFunction(() => document.querySelector("#informe-persona img"), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(150);
  igual("al abrir el informe de Ana, arriba su foto y su nombre",
    [await fotoSeVe(page, "#informe-persona"), await page.textContent("#informe-persona-nombre")], [true, "Ana Rojas"]);
  await page.selectOption("#student-filter", "a-2");
  await page.waitForTimeout(200);
  igual("al pasar a Bruno, su nombre y su inicial (no la foto de Ana)", [
    await page.textContent("#informe-persona-nombre"),
    await page.evaluate(() => !document.querySelector("#informe-persona img")),
    await page.evaluate(() => getComputedStyle(document.getElementById("informe-persona-foto"), "::before").content),
  ], ["Bruno Mena", true, '"B"']);
  await page.selectOption("#student-filter", "");
  await page.waitForTimeout(150);
  igual("al volver a «Todos los alumnos», la cabecera se va",
    await page.evaluate(() => document.getElementById("informe-persona").checkVisibility()), false);
  if (errores.length) { console.log("  ✗ errores en la página: " + errores.join(" | ")); fallos += 1; }
  await page.close();

  // El propio alumno ve su foto arriba de su informe.
  ({ page, errores } = await abrir(browser, {
    rpc: { informes_resumen_alumnos: [ANA], informes_totales: { clases_cerradas: 4, preguntas: 10, partidas: 2 } },
    tablas: { profiles: [{ id: "a-1", role: "alumno", is_admin: false, full_name: "Ana Rojas", email: "ana@x.cr", foto_path: "a-1/foto-aaaaaaaaaaaaaaaa.jpg" }] },
  }, "a-1"));
  await page.waitForFunction(() => document.querySelector("#informe-persona img"), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(150);
  igual("la alumna ve su foto y su nombre arriba de su informe",
    [await fotoSeVe(page, "#informe-persona"), await page.textContent("#informe-persona-nombre")], [true, "Ana Rojas"]);
  if (errores.length) { console.log("  ✗ errores en la página: " + errores.join(" | ")); fallos += 1; }
  await page.close();
}

/* Los certificados de curso en la ficha del alumno (ver «Los certificados de
   curso» en docs/decisiones/cursos-y-material.md). Con el curso completo el
   profesor ve «Dar certificado», que pide emitir_certificado para ESE alumno
   y ESE curso; con uno vigente, «Ver certificado» (el anulado y el de otra
   alumna no cuentan). Con el curso a medias, nada. El alumno ve el suyo, o
   que falta que su profe lo confirme. */
async function pruebaCertificados(browser) {
  console.log("\n=== Certificados de curso ===");
  const completo = { student_id: "a-1", slug: "finales-practicos", titulo: "Finales prácticos", total: 14, hechos: 14, ultimo_titulo: "Repaso", ultima_fecha: "2026-09-20T10:00:00Z" };
  const aMedias = { student_id: "a-1", slug: "estrategia-y-tactica", titulo: "Estrategia y Táctica", total: 20, hechos: 7, ultimo_titulo: "Peones", ultima_fecha: "2026-09-19T10:00:00Z" };
  const datos = (certificados, propio) => ({
    rpc: {
      informes_resumen_alumnos: [ANA], informes_cursos_alumnos: [completo, aMedias], informes_entreno_modulos: [MODULOS_ANA],
      informes_diagnosticos_alumnos: [], informes_totales: { clases_cerradas: 4, preguntas: 10, partidas: 2 },
      resumen_tareas_examenes: DEBERES, evolucion_alumno: CURVA, emitir_certificado: "abcdef1234",
    },
    tablas: {
      profiles: propio ? [{ id: "a-1", role: "alumno", is_admin: false, full_name: "Ana Rojas", email: "ana@x.cr" }]
        : [{ id: "prof-1", role: "profesor", is_admin: false, full_name: "Oscar", email: "o@x.cr" },
           { id: "a-1", role: "alumno", is_admin: false, full_name: "Ana Rojas" }],
      training_plans: [], question_answers: [], training_progress: [], certificados,
    },
  });
  const fila = (page, i) => page.evaluate((n) => {
    const d = document.querySelectorAll("#cursos-report-body > div")[n];
    const a = d && [...d.querySelectorAll("a")].find((x) => /certificado\.html/.test(x.getAttribute("href") || ""));
    const b = d && [...d.querySelectorAll("button")].find((x) => /Dar certificado/.test(x.textContent));
    return { enlace: a ? a.getAttribute("href") : null, dar: !!(b && b.checkVisibility()), texto: d ? d.textContent.replace(/\s+/g, " ") : "" };
  }, i);
  const abrirAna = async (certificados) => {
    const r = await abrir(browser, datos(certificados), "prof-1");
    await r.page.selectOption("#student-filter", "a-1");
    await r.page.waitForFunction(() => !document.getElementById("student-report").classList.contains("hidden"));
    await r.page.waitForFunction(() => /certificado/i.test(document.querySelector("#cursos-report-body > div").textContent));
    return r;
  };

  let { page, errores } = await abrirAna([]);
  let f = await fila(page, 0);
  igual("curso completo sin certificado: el profe ve «Dar certificado»", [f.dar, f.enlace].join(","), "true,");
  igual("con el curso a medias no se ofrece", JSON.stringify(await fila(page, 1)).includes("certificado"), "false");
  await page.evaluate(() => [...document.querySelectorAll("#cursos-report-body button")].find((x) => /Dar certificado/.test(x.textContent)).click());
  await page.waitForFunction(() => document.querySelector('#cursos-report-body a[href^="certificado.html"]'));
  igual("pide el certificado de ESTE alumno y ESTE curso", JSON.stringify(await page.evaluate(() => window.__rpcArgs.filter((a) => a[0] === "emitir_certificado").map((a) => a[1]))),
    JSON.stringify([{ p_alumno: "a-1", p_curso: "finales-practicos" }]));
  igual("después de confirmar", await page.evaluate(() => window.__avisos.some((t) => /¿Darle el certificado de «Finales prácticos»\?/.test(t))), "true");
  f = await fila(page, 0);
  igual("y queda «Ver certificado» con su código", [f.enlace, f.dar, /Certificado dado/.test(f.texto)].join(","), "certificado.html?c=abcdef1234,false,true");
  igual("sin errores (dar certificado)", errores.join(" | "), "");
  await page.close();

  ({ page, errores } = await abrirAna([
    { student_id: "a-1", curso: "finales-practicos", codigo: "1111111111", anulado_at: "2026-09-01T00:00:00Z" },
    { student_id: "a-2", curso: "finales-practicos", codigo: "2222222222", anulado_at: null },
    { student_id: "a-1", curso: "finales-practicos", codigo: "0123456789", anulado_at: null },
  ]));
  f = await fila(page, 0);
  igual("con uno vigente: «Ver certificado» (ni el anulado ni el de otra alumna)", [f.enlace, f.dar].join(","), "certificado.html?c=0123456789,false");
  igual("y se puede anular", await page.evaluate(() => [...document.querySelectorAll("#cursos-report-body > div:first-child button")].some((b) => b.textContent === "Anular")), "true");
  await page.close();

  // El propio alumno: sin certificado, que falta su profe; con uno, el enlace. Nunca «Dar».
  ({ page, errores } = await abrir(browser, datos([]), "a-1"));
  await page.waitForFunction(() => /profe lo confirme/.test(document.getElementById("cursos-report-body").textContent));
  f = await fila(page, 0);
  igual("el alumno sin certificado: falta que su profe lo confirme", [f.dar, f.enlace, /Cuando tu profe lo confirme/.test(f.texto)].join(","), "false,,true");
  await page.close();
  ({ page, errores } = await abrir(browser, datos([{ student_id: "a-1", curso: "finales-practicos", codigo: "0123456789", anulado_at: null }], true), "a-1"));
  await page.waitForFunction(() => document.querySelector('#cursos-report-body a[href^="certificado.html"]'));
  f = await fila(page, 0);
  igual("el alumno con certificado: lo ve, y no puede anularlo", [f.enlace, /Anular/.test(f.texto)].join(","), "certificado.html?c=0123456789,false");
  igual("sin errores (alumno)", errores.join(" | "), "");
  await page.close();
}

/* «Antes y ahora» (js/antes-y-ahora.js). Lo que se rompe acá no da ningún
   error: un «subiste» que no pasa el margen de la prueba, o un diagnóstico de
   otra versión comparado con el de ahora, se leen perfecto y dicen algo falso.
   Primero la lógica sin navegador; después, la página del alumno. */
async function pruebaAntesYAhora(browser) {
  console.log("\n=== Antes y ahora ===");
  const AyA = require("../js/antes-y-ahora.js");
  const diag = (fecha, version, elo, error, nivel) => ({ created_at: fecha, detail: { version, nivel_etiqueta: nivel, areas: {}, medicion: { elo, error, modelo: "elo-400" } } });
  const viejo = { created_at: "2026-03-01T12:00:00Z", detail: { version: "3", areas: {}, porcentaje: 40 } };
  const lista = AyA.fuerzas([diag("2026-09-26T12:00:00Z", "6", 1611, 67, "Intermedio"), viejo,
    diag("2026-06-01T12:00:00Z", "5", 1200, 90, "Principiante"), diag("2026-08-01T12:00:00Z", "6", 1329, 84, "Principiante")]);
  igual("sin medición (versiones viejas) no entra; del más viejo al más nuevo", lista.map((x) => x.elo).join(","), "1200,1329,1611");
  const v = AyA.veredicto(lista, true);
  igual("compara solo los de la misma versión, y dice que pasa el margen", [v.tipo, v.dif, v.margen].join(","), "sube,282,107");
  igual("…y le habla de tú", /^Subiste 282 puntos: de 1329 a 1611/.test(v.texto), true);
  igual("dentro del margen dice que todavía no se puede decir",
    AyA.veredicto(AyA.fuerzas([diag("2026-08-01T12:00:00Z", "6", 1329, 84), diag("2026-09-01T12:00:00Z", "6", 1400, 67)]), false).tipo, "parejo");
  igual("con el anterior de otra versión, no se comparan los números",
    AyA.veredicto(AyA.fuerzas([diag("2026-06-01T12:00:00Z", "5", 1200, 90), diag("2026-09-01T12:00:00Z", "6", 1700, 67)]), false).tipo, "otra-version");
  igual("con uno solo, no hay veredicto", AyA.veredicto(lista.slice(0, 1)), null);
  const ficha = (ultimo, fuera, extra) => Object.assign({ facilidad: 2.5, intervalo: 7, repasos: 3, fallos: 2, vence: "2026-10-10", ultimo, limpiosSeguidos: fuera ? 3 : 1, fuera }, extra || {});
  const COLAS = {
    entreno_temas_repaso_v1: JSON.stringify({ "pin-001": ficha("2026-09-30T10:00:00Z", true, { tema: "pin" }), "pin-002": ficha("2026-10-01T10:00:00Z", false, { tema: "pin" }) }),
    entreno_mates_repaso_v1: JSON.stringify({ "mate2-0330": ficha("2026-10-02T10:00:00Z", true, { category: "mate2" }) }),
    entreno_finales_repaso_v1: "{roto",
  };
  const sup = AyA.superados(COLAS);
  igual("solo lo que salió con tres limpios, lo más reciente primero (una cola rota no rompe nada)",
    sup.map((x) => x.seccion + ":" + x.id).join(","), "Mates:mate2-0330,Ejercicios por tema:pin-001");
  igual("cada uno con su nombre", sup.map((x) => AyA.nombreDe(x, { temas: { pin: "Clavada" } })).join(","), "Mate en 2,Clavada");

  const ESTADO = Object.entries(COLAS).map(([key, raw]) => ({ student_id: "a-1", key, value: { raw } }))
    .concat([{ student_id: "a-2", key: "entreno_tipos_repaso_v1", value: { raw: JSON.stringify({ "balanza:x": ficha("2026-10-03T10:00:00Z", true, { tipo: "balanza" }) }) } }]);
  const DIAG_ANA = [diag("2026-08-01T12:00:00Z", "6", 1329, 84, "Principiante"), diag("2026-09-26T12:00:00Z", "6", 1611, 67, "Intermedio")]
    .map((d) => Object.assign({ student_id: "a-1", activity: "diagnostico" }, d))
    .concat([Object.assign({ student_id: "a-2", activity: "diagnostico" }, diag("2026-09-27T12:00:00Z", "6", 2100, 60, "Avanzado"))]);
  let { page, errores } = await abrir(browser, {
    rpc: { informes_resumen_alumnos: [ANA], informes_totales: { clases_cerradas: 4, preguntas: 10, partidas: 2 } },
    tablas: { profiles: [{ id: "a-1", role: "alumno", is_admin: false, full_name: "Ana Rojas", email: "ana@x.cr" }],
      training_progress: DIAG_ANA, training_state: ESTADO },
  }, "a-1");
  await page.waitForFunction(() => !document.getElementById("antes-report").classList.contains("hidden"), null, { timeout: 8000 }).catch(() => {});
  const visto = await page.evaluate(() => ({
    seVe: document.getElementById("antes-report").checkVisibility(),
    texto: document.getElementById("antes-body").innerText.replace(/\s+/g, " "),
    items: [...document.querySelectorAll("#antes-body ul:last-of-type li")].map((li) => li.textContent.replace(/\s+/g, " ").trim()),
  }));
  igual("el bloque se ve en la página del alumno", visto.seVe, true);
  igual("con su fuerza y el veredicto de tú", /Tu fuerza, diagnóstico a diagnóstico.*1329 ± 84.*1611 ± 67.*Subiste 282 puntos/.test(visto.texto), true);
  igual("solo lo suyo: ni el diagnóstico ni la habilidad de otro alumno", /2100|balanza|Balanza/.test(visto.texto), false);
  igual("lo que antes fallaba, con el nombre de cada uno", visto.items.map((t) => t.replace(/ \(.*$/, "")).join(" | "), "✅ Mates · Mate en 2 | ✅ Ejercicios por tema · Clavada");
  igual("y desde cuándo le sale, en hora de Costa Rica", /te sale desde el 2 oct 2026/.test(visto.items[0]), true);
  igual("pide lo de UN alumno", await page.evaluate(() => window.__consultas.filter((c) => /training_state|training_progress/.test(c.etiqueta))
    .every((c) => c.donde.some(([col, val]) => col === "student_id" && val === "a-1"))), true);
  if (errores.length) { console.log("  ✗ errores en la página: " + errores.join(" | ")); fallos += 1; }
  await page.close();

  // Sin nada medido ni superado, el bloque no se destapa.
  ({ page, errores } = await abrir(browser, {
    rpc: { informes_resumen_alumnos: [ANA], informes_totales: { clases_cerradas: 4, preguntas: 10, partidas: 2 } },
    tablas: { profiles: [{ id: "a-1", role: "alumno", is_admin: false, full_name: "Ana Rojas", email: "ana@x.cr" }], training_progress: [], training_state: [] },
  }, "a-1"));
  await page.waitForTimeout(600);
  igual("sin nada, no se ve", await page.evaluate(() => document.getElementById("antes-report").checkVisibility()), false);
  await page.close();
}

/* «Comparar alumnos» (js/comparar-alumnos.js): dos de entrada, hasta tres,
   cada barra con su número escrito y la leyenda con el nombre (el color nunca
   va solo), y la frase de dónde más se separan. */
async function pruebaComparar(browser) {
  console.log("\n=== Comparar alumnos ===");
  const { page, errores } = await abrir(browser, {
    rpc: {
      informes_resumen_alumnos: [ANA, BRUNO, CARLA],
      informes_diagnosticos_alumnos: [
        { student_id: "a-1", detalle: diagnosticoCon(90, 20), fecha: "2026-09-10T12:00:00Z", a_medias_pregunta: null, a_medias_fecha: null },
        { student_id: "a-2", detalle: diagnosticoCon(20, 90), fecha: "2026-09-11T12:00:00Z", a_medias_pregunta: null, a_medias_fecha: null },
        { student_id: "a-3", detalle: diagnosticoCon(50, 50), fecha: "2026-09-12T12:00:00Z", a_medias_pregunta: null, a_medias_fecha: null },
      ],
      informes_totales: { clases_cerradas: 0, preguntas: 0, partidas: 0 },
    },
    tablas: { profiles: [{ id: "prof-1", role: "profesor", is_admin: false, full_name: "Karina", email: "k@x.cr" }], training_plans: [] },
  }, "prof-1");
  await page.waitForSelector("#comparar-alumnos", { state: "attached", timeout: 15000 }).catch(() => {});
  await page.evaluate(() => { const d = document.getElementById("comparar-alumnos"); if (d) { d.open = true; d.scrollIntoView(); } });
  const leer = () => page.evaluate(() => {
    const c = document.getElementById("comparar-alumnos-cuerpo");
    return {
      marcadas: [...c.querySelectorAll("[data-comparar-casillas] input")].map((i) => [i.parentElement.textContent.trim(), i.checked, i.disabled]),
      leyenda: [...c.querySelectorAll("ul li")].map((li) => li.textContent.replace(/\s+/g, " ").trim()),
      areas: c.querySelectorAll("[data-comparar-area]").length,
      barrasPorArea: [...c.querySelectorAll("[data-comparar-area]")].map((a) => a.querySelectorAll(".rounded-r.h-full").length),
      numeros: [...c.querySelectorAll("[data-comparar-area='finales'] .tabular-nums")].map((x) => x.textContent.replace(/\s+/g, " ").trim()),
      resumen: (c.querySelector("[data-comparar-resumen]") || {}).textContent,
      seVe: c.checkVisibility(),
    };
  });
  let v = await leer();
  const nombres = v.marcadas.map((m) => m[0]);
  igual("de entrada, los dos primeros marcados", v.marcadas.map((m) => m[1]), [true, true, false]);
  igual("la leyenda dice quién es cada color, con su fuerza y su nivel", v.leyenda.length === 2 && v.leyenda.every((t) => /^.+ · ≈\d+ · .+$/.test(t)), true);
  igual("todas las áreas, con una barra por alumno", [v.areas > 0, v.barrasPorArea.every((n) => n === 2)], [true, true]);
  igual("cada barra con su número escrito (la nota y el porcentaje)", v.numeros.length === 2 && v.numeros.every((t) => /: \d+ \(\d+ %\)$/.test(t)), true);
  igual("dice dónde más se separan, con los dos números", /^Donde más se separan: .+ \(.+ \d+, .+ \d+\)\.$/.test(v.resumen || ""), true);
  await page.check("#comparar-alumnos-cuerpo [data-comparar-casillas] label:nth-child(3) input");
  v = await leer();
  igual("con tres, una barra más por área", v.barrasPorArea.every((n) => n === 3), true);
  await page.uncheck("#comparar-alumnos-cuerpo [data-comparar-casillas] label:nth-child(1) input");
  await page.uncheck("#comparar-alumnos-cuerpo [data-comparar-casillas] label:nth-child(2) input");
  igual("con uno solo, pide otro", await page.evaluate(() => document.querySelector("#comparar-alumnos-cuerpo [data-comparar-cuerpo]").textContent.trim()), "Elige al menos dos para compararlos.");
  igual("los nombres son los de los alumnos con diagnóstico", nombres.slice().sort(), ["Ana Rojas", "Bruno Mena", "Carla Soto"]);
  if (errores.length) { console.log("  ✗ errores en la página: " + errores.join(" | ")); fallos += 1; }
  await page.close();
}

/* El informe del grupo en PDF (js/informe-grupo-pdf.js): del grupo elegido
   arriba, con los números de la página. Se baja de verdad y se lee el texto
   del PDF con pypdf: un PDF roto se descarga igual y no da ningún error. */
async function pruebaInformeGrupo(browser) {
  console.log("\n=== El informe del grupo en PDF ===");
  const ctx = await browser.newContext({ acceptDownloads: true, serviceWorkers: "block" });
  const nuevaPagina = browser.newPage;
  browser.newPage = () => ctx.newPage();
  const ANA2 = Object.assign({}, ANA, { grupo: "7A" }), BRUNO2 = Object.assign({}, BRUNO, { grupo: "7A" });
  const { page, errores } = await abrir(browser, {
    rpc: {
      informes_resumen_alumnos: [ANA2, BRUNO2, CARLA],
      informes_diagnosticos_alumnos: [{ student_id: "a-1", detalle: diagnosticoCon(90, 20), fecha: "2026-09-10T12:00:00Z", a_medias_pregunta: null, a_medias_fecha: null }],
      informes_totales: { clases_cerradas: 4, preguntas: 10, partidas: 2 },
    },
    tablas: { profiles: [{ id: "prof-1", role: "profesor", is_admin: false, full_name: "Karina Rojas", email: "k@x.cr" }], training_plans: [] },
  }, "prof-1");
  browser.newPage = nuevaPagina;
  await page.waitForSelector("#informe-grupo-pdf", { timeout: 15000 });
  await page.selectOption("#group-filter", "7A");
  await page.waitForTimeout(300);
  const [bajada] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }).catch(() => null), page.click("#informe-grupo-pdf")]);
  igual("baja «informe-7a.pdf»", bajada && bajada.suggestedFilename(), "informe-7a.pdf");
  if (bajada) {
    const ruta = await bajada.path();
    const fs = require("fs");
    igual("es un PDF", fs.readFileSync(ruta).slice(0, 5).toString(), "%PDF-");
    let texto = "";
    try {
      texto = require("child_process").execFileSync("python3", ["-c", "import sys,pypdf; print('\\n'.join(p.extract_text() for p in pypdf.PdfReader(sys.argv[1]).pages))", ruta]).toString().replace(/\s+/g, " ");
    } catch (e) { texto = "pypdf: " + e.message; }
    igual("con el título del grupo y quien lo prepara", /Informe del grupo 7A/.test(texto) && /Karina Rojas/.test(texto), true);
    igual("solo los del grupo: Ana y Bruno, no Carla", [/Ana Rojas/.test(texto), /Bruno Mena/.test(texto), /Carla Soto/.test(texto)], [true, true, false]);
    igual("dice el resumen, las áreas y cada alumno", ["Resumen", "Por áreas", "Cada alumno", "2 alumnos.", "Sin diagnóstico"].every((t) => texto.includes(t)), true);
  }
  igual("y lo dice en la página", /^Listo: se bajó «informe-7a\.pdf» con 2 alumnos\.$/.test(await page.textContent("#informe-grupo-estado")), true);
  if (errores.length) { console.log("  ✗ errores en la página: " + errores.join(" | ")); fallos += 1; }
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    pruebaVeredicto();
    await pruebaFotos(browser);
    await pruebaVerComoPersona(browser);
    await pruebaProfesor(browser);
    await pruebaClaseGrande(browser);
    await pruebaAlumno(browser);
    await pruebaCertificados(browser);
    await pruebaAntesYAhora(browser);
    await pruebaComparar(browser);
    await pruebaInformeGrupo(browser);
    await pruebaCompartirPlanes(browser);
    await pruebaNombreAjeno(browser);
    await pruebaPdfVisitante(browser);
    await pruebaEnlaceSupervisor(browser);
    await pruebaPdfAcademia(browser);
    await pruebaAlumnoPorEnlace(browser);
    await pruebaConEsteAlumno(browser);
    await pruebaPracticaClase(browser);
    await pruebaContrasenaProfesor(browser);
  } finally {
    await browser.close();
  }
  console.log(fallos ? "\n" + fallos + " comprobación(es) fallaron" : "\nTodo bien: informes.html pinta lo que la base le manda.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
