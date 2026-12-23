/* Comprueba, en un navegador de verdad y con un Supabase de mentira, el panel
   de Administración (admin.html) y la lista de inscripciones a torneos
   (inscripciones.html).

   Existe por lo mismo que verificar-panel.js: las dos páginas están DETRÁS DEL
   LOGIN, así que verificar-css.js —que las abre sin cuenta— no ve nada de esto.
   Y lo que se rompe acá no da error en pantalla: un atajo que apunta a una
   dirección que ya no existe, un filtro que no filtra, una lista que se corta
   en mil filas sin avisar.

   Cuatro cosas, por cuatro peligros distintos:

   1. SEIS PESTAÑAS. Que cada sección cuelgue de una pestaña, que cada
      página de quien administra salga una vez en la de su tema, y que la
      ficha de cada persona y Ctrl + K hagan lo suyo.

   2. LAS CUENTAS. Que buscar encuentre sin importar las tildes, que el filtro
      de rol funcione —incluido "sin profesor asignado", que no es un rol pero
      es la pregunta que más se hace acá—, que se muestren de 50 en 50 y, lo
      más importante, que las cuentas se pidan DE MIL EN MIL: PostgREST corta
      a las mil filas sin dar ningún error, así que el día que la plataforma
      pase de mil, un solo pedido escondería cuentas en silencio.

   3. LAS INSCRIPCIONES. Que no se lean nunca directo de la tabla —tienen
      cédulas y fechas de nacimiento de menores— sino por la Edge Function, y
      que quien no coordina vea el aviso y ninguna fila. Que el CSV salga con
      punto y coma y BOM.

   4. QUE LAS PÁGINAS SE VEAN. Sin CSS impreso como texto, sin <style> suelto,
      en oscuro cuando toca, y con el nombre de la cuenta SIN CORTAR, que es
      con lo que empezó todo esto.

   Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
         node herramientas/verificar-admin.js                                 */
const { chromium } = require("./lib/playwright-con-sesion");
const { contestarAvisos } = require("./lib/avisos-prueba.js");
const fs = require("fs");
const path = require("path");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const BASE = process.env.BASE_URL || "http://localhost:8777";
const RAIZ = path.join(__dirname, "..");

/* La cuenta master lleva `role: "admin"`: no es profesora ni alumna. Antes
   estaba guardada como profesora acá y como alumna en la base, y las dos
   cosas la metían donde no pinta nada — en la lista de «para quién» al mandar
   una tarea, en los conteos de alumnos, en el panel de profesores. */
const ADMIN = { id: "u-admin", role: "admin", is_admin: true, es_coordinador: false, full_name: "Oscar Angulo", email: "oscar@x.cr", grupo: null, created_at: "2026-01-10T10:00:00Z", invitaciones_max: 0, invitaciones_usadas: 0, teacher_id: null };
const PROFE = { id: "u-profe", role: "profesor", is_admin: false, es_coordinador: false, full_name: "Karina Rojas", email: "karina@x.cr", grupo: null, created_at: "2026-02-01T10:00:00Z", invitaciones_max: 10, invitaciones_usadas: 3, teacher_id: null };
const ALUMNA = { id: "u-ana", role: "alumno", is_admin: false, es_coordinador: false, full_name: "Ana Rojas", email: "ana@x.cr", grupo: "7B", created_at: "2026-03-01T10:00:00Z", invitaciones_max: 0, invitaciones_usadas: 0, teacher_id: "u-profe" };

/* 1.205 cuentas: MÁS DE MIL a propósito. Es el único número con el que se nota
   si la página se las pide de una sola vez. */
function cuentasDeMentira() {
  const filas = [ADMIN, PROFE];
  for (let i = 0; i < 1203; i += 1) {
    filas.push({
      id: "u-" + i,
      role: "alumno",
      is_admin: false,
      es_coordinador: false,
      // Uno con tilde, para comprobar que "ramirez" también lo encuentra.
      full_name: i === 7 ? "Ana Ramírez" : "Alumno " + i,
      email: "alumno" + i + "@x.cr",
      grupo: i % 3 === 0 ? "7B" : "8A",
      created_at: "2026-03-01T10:00:00Z",
      teacher_id: i < 1200 ? "u-profe" : null,
      invitaciones_max: 0, invitaciones_usadas: 0,
    });
  }
  return filas;
}
// Los tres últimos quedan SIN profesor: son los que el filtro tiene que encontrar.
function parejasDeMentira() {
  const p = [];
  for (let i = 0; i < 1200; i += 1) p.push({ student_id: "u-" + i, teacher_id: "u-profe" });
  return p;
}

const INSCRIPCIONES = [
  { id: "i-1", cedula: "118820456", nombre: "Ana", apellido1: "Ramírez", apellido2: "Mora", fecha_nacimiento: "2012-04-03", edad: 14, contacto: "88887777", correo: "ana@x.cr", tipo_centro: "Colegio", provincia: "San José", canton: "Desamparados", centro: "Liceo de Desamparados", direccion_regional: "Desamparados", grado: "Sétimo", creado_en: "2026-09-10T15:00:00Z", circuito: 3, zona: "Urbana", modalidad: "Académica", acepto_datos: true, genero: "F", usuario: null,
    adjuntos: ["pendientes/aaaaaaaa-1111/cedula.jpg", "pendientes/bbbbbbbb-2222/Comprobante.pdf", "pendientes/cccccccc-3333/vencida.pdf"] },
  { id: "i-2", cedula: "402330111", nombre: "Bruno", apellido1: "Mena", apellido2: "Solís", fecha_nacimiento: "2010-01-20", edad: 16, contacto: "70001111", correo: "bruno@x.cr", tipo_centro: "Escuela", provincia: "Alajuela", canton: "Grecia", centro: "Escuela Central de Grecia", direccion_regional: "Occidente", grado: "Noveno", creado_en: "2026-09-12T15:00:00Z", circuito: 1, zona: "Rural", modalidad: "Técnica", acepto_datos: true, genero: "M", usuario: null },
];

function clienteFalso(usuario, perfiles, parejas) {
  return `
window.__consultas = [];
(function () {
  const TABLAS = {
    /* El diagnóstico del curso (admin.html#asesores): Ana lo hizo dos veces,
       la más nueva primero (como lo pide la página); Beto, nunca. Una fila de
       alguien que no es del taller no se pide. */
    diagnostico_asesores: [
      { persona_id: "u-ase1", aciertos: 22, por_clase: [5, 4, 2, 4, 3, 4], hecho_en: "2026-11-20T15:00:00Z" },
      { persona_id: "u-ase1", aciertos: 15, por_clase: [3, 3, 2, 2, 2, 3], hecho_en: "2026-11-18T15:00:00Z" },
      { persona_id: "u-otro", aciertos: 30, por_clase: [5, 5, 5, 5, 5, 5], hecho_en: "2026-11-19T15:00:00Z" },
    ],
    profiles: ${JSON.stringify(perfiles)},
    profile_teachers: ${JSON.stringify(parejas)},
    /* Un equipo con UN alumno dentro, que es lo que hace falta para que se
       note si volcar un grupo lo borra: la lista que se manda deja el equipo
       exactamente como llega. */
    equipos: [{ id: "eq-1", nombre: "Selección sub-14", created_by: "u-admin" }],
    equipo_alumnos: [{ equipo_id: "eq-1", alumno_id: "u-5" }],
    equipo_entrenadores: [],
    coordinador_profesores: [],
    preparacion_rivales_profesores: [],
    /* Los materiales de clase (admin.html#materiales): «Ponte a prueba» ya
       está compartido con una academia; la otra academia trae HTML en el
       nombre, que tiene que ir literal. Dos versiones cargadas de la prueba 1. */
    material_compartido: [{ id: "mc-1", producto: "ponte-a-prueba", persona_id: null, academia_id: "ac-1", todos_profesores: false, creado_en: "2026-10-06T10:00:00Z" }],
    academias: [{ id: "ac-1", nombre: "Academia Norte" }, { id: "ac-2", nombre: '<img src=x onerror="window.__xss=1">Sur' }],
    cuestionarios: [
      { id: "cq-1A", titulo: "Ponte a prueba · Prueba 1 · versión A", material: "ponte-a-prueba" },
      { id: "cq-1B", titulo: "Ponte a prueba · Prueba 1 · versión B", material: "ponte-a-prueba" },
      // El de la sesión 1 de «Formación Ajedrez» (admin.html#asesores).
      { id: "cq-fa1", titulo: "Formación Ajedrez · Sesión 1: reglas FIDE y Normativa JDE 2026", material: "formacion-ajedrez", listo: true,
        preguntas: Array.from({ length: 22 }, (_, i) => ({ texto: "P" + i })) },
      // Y su tarea de nivel inicial, que no se confunde con el Kahoot.
      { id: "cq-fa1t", titulo: "Formación Ajedrez · Tarea inicial de la Sesión 1: reglas y notación", material: "formacion-ajedrez", listo: true,
        preguntas: Array.from({ length: 14 }, (_, i) => ({ texto: "T" + i })) },
    ],
    /* Cómo va la preparación de cada sesión (admin.html#asesores): la 1 ya
       está lista, con una nota. upsert escribe acá por (curso, sesion). */
    preparacion_sesiones: [{ curso: "formacion-ajedrez", sesion: 1, estado: "lista", nota: "Revisada con la Normativa 2026", actualizado_en: "2026-10-08T08:00:00Z" }],
    /* Los asesores del taller son cuentas temporales: dos abiertas y una que
       ya se cerró (no cuenta: no podría entrar a hacer la tarea). */
    cuentas_temporales: [
      { persona_id: "u-ase1", detalle: "Taller Formación Ajedrez del MEP", vence: new Date(Date.now() + 864e5).toISOString() },
      { persona_id: "u-ase2", detalle: "Taller Formación Ajedrez del MEP", vence: new Date(Date.now() + 864e5).toISOString() },
      { persona_id: "u-ase3", detalle: "Taller Formación Ajedrez del MEP", vence: new Date(Date.now() - 864e5).toISOString() },
    ],
    /* Un proyecto con dos grupos (admin.html#proyectos). «Finales» ya tiene
       profesora; el otro no, y su nombre trae HTML que tiene que ir literal.
       Las fechas: una clase que ya pasó y dos que vienen. */
    proyectos: [{ id: "p-1", slug: "campeones", nombre: "Campeones Colegiales 2026", descripcion: "Formar instructores.", periodo: "Octubre a diciembre de 2026" }],
    proyecto_grupos: [
      { id: "g-1", proyecto_id: "p-1", slug: "finales", nombre: "Finales", nivel: "avanzado", horario: "Martes y viernes", orden: 0, profesor_id: "u-profe" },
      { id: "g-2", proyecto_id: "p-1", slug: "otro", nombre: '<b>Aperturas</b>', nivel: "inicial", horario: "Miércoles", orden: 1, profesor_id: null },
    ],
    proyecto_sesiones: [
      { grupo_id: "g-1", numero: 1, fecha: "2020-01-07", titulo: "Arranque", tipo: "especial" },
      { grupo_id: "g-1", numero: 2, fecha: "2099-01-09", titulo: "Rey y peón", tipo: "clase" },
      { grupo_id: "g-1", numero: 3, fecha: "2099-01-13", titulo: "Evaluación 4", tipo: "evaluacion" },
    ],
    proyecto_tareas: [{ grupo_id: "g-1", semana: 1 }, { grupo_id: "g-1", semana: 2 }],
    /* Dos solicitudes esperando y una ya contestada: «Lo urgente» cuenta
       solo las que esperan, y las cuenta en la base (head), no bajándolas. */
    /* La bitácora (admin.html#auditoria): 62 filas, más de una página de
       50. La primera es un cambio de rol; la segunda la hizo «el sistema»;
       la tercera trae HTML en un dato guardado, que tiene que ir literal. */
    auditoria: [
      { id: 62, cuando: "2026-09-30T15:00:00Z", quien: "u-admin", via: "authenticated", tabla: "profiles", operacion: "cambio", sobre: "u-profe", antes: { role: "alumno" }, despues: { role: "profesor" } },
      { id: 61, cuando: "2026-09-30T14:00:00Z", quien: null, via: "postgres", tabla: "profile_teachers", operacion: "alta", sobre: "u-1", antes: null, despues: { student_id: "u-1", teacher_id: "u-profe" } },
      { id: 60, cuando: "2026-09-30T13:00:00Z", quien: "u-profe", via: "authenticated", tabla: "equipos", operacion: "cambio", sobre: null, antes: { nombre: "Sub-14" }, despues: { nombre: '<img src=x onerror="window.__xss=1">Sub-16' } },
    ].concat(Array.from({ length: 59 }, (_, i) => ({ id: 59 - i, cuando: "2026-09-29T10:00:00Z", quien: "u-admin", via: "authenticated", tabla: "cobros", operacion: "alta", sobre: "u-" + i, antes: null, despues: { monto: 15000 } }))),
    solicitudes_academia: [
      { id: "s-1", estado: "pendiente" }, { id: "s-2", estado: "pendiente" }, { id: "s-3", estado: "aprobada" },
    ],
    /* Las cuentas de cobro (la ficha las apaga y enciende): Ana al día; la
       familia de los alumnos 8 y 9 apagada a mano; el 10 apagado solo, por
       no pagar (apagada false, estado apagado), que no se enciende a mano.
       Solo las trae la prueba que las pide (window.__cuentasCobro): en las
       demás, «Lo urgente» contaría cuentas apagadas que no esperan. */
    cuentas_cobro_vista: window.__cuentasCobro || [],
    // Un recibo por revisar y entregar, uno ya entregado: solo el primero cuenta.
    recibos: [{ id: "r-1", estado: "emitido", entrega: null }, { id: "r-2", estado: "emitido", entrega: "mano" }],
  };
  /* Quién supervisa a cada profesor (supervisores_de) y quién lleva 4 días
     sin entrenar (informes_inactivos). Cada prueba pone los suyos. */
  const SUPERVISA = window.__supervisa || {};
  const INACTIVOS = (window.__inactivos || []).map((id) => ({ id: id }));
  const SUBGRUPOS_VISTA = [
    { id: "sg-1", nombre: "Los del martes", profesor_id: "u-profe", profesor: "Profe Vega",
      alumnos: ["u-1", "u-2"] },
  ];
  const USUARIO = ${JSON.stringify(usuario)};

  function constructor(tabla, filas) {
    const anotado = { tabla: tabla, range: null, eq: {} };
    window.__consultas.push(anotado);
    let filas2 = (filas || []).slice(), unica = false, cabeza = false;
    const b = {
      select(_c, op) { anotado.cols = _c; if (op && op.head) { cabeza = true; anotado.head = true; } return b; },
      conCabeza(op) { if (op && op.head) { cabeza = true; anotado.head = true; } return b; },
      eq(col, val) { anotado.eq[col] = val; filas2 = filas2.filter((r) => String(r[col]) === String(val)); return b; },
      gt(col, val) { anotado.eq[col + ">"] = val; filas2 = filas2.filter((r) => String(r[col]) > String(val)); return b; },
      in(col, vals) { anotado.in = { [col]: vals }; filas2 = filas2.filter((r) => vals.includes(r[col])); return b; },
      // .is(col, null): los recibos por entregar se cuentan así.
      is(col, val) { anotado.is = { [col]: val }; filas2 = filas2.filter((r) => (val === null ? r[col] == null : r[col] === val)); return b; },
      order() { return b; },
      range(a, z) { anotado.range = [a, z]; filas2 = filas2.slice(a, z + 1); return b; },
      // Los avisos vigentes de las salas se piden con limit(50).
      limit(n) { anotado.limit = n; filas2 = filas2.slice(0, n); return b; },
      single() { unica = true; return b; },
      maybeSingle() { unica = true; return b; },
      // Por la clave de preparacion_sesiones (curso, sesion), que es la única
      // tabla que la página escribe así. Se anota lo que se pidió.
      upsert(fila) {
        anotado.upsert = fila;
        (window.__upserts = window.__upserts || []).push({ tabla: tabla, fila: fila });
        const i = filas.findIndex((r) => r.curso === fila.curso && r.sesion === fila.sesion);
        const nueva = Object.assign({}, i >= 0 ? filas[i] : {}, fila, { actualizado_en: "2026-10-08T09:00:00Z" });
        if (i >= 0) filas[i] = nueva; else filas.push(nueva);
        filas2 = [nueva];
        return b;
      },
      then(res, rej) {
        let d = filas2;
        if (unica) d = filas2.length ? filas2[0] : null;
        if (cabeza) return Promise.resolve({ data: null, count: filas2.length, error: null }).then(res, rej);
        return Promise.resolve({ data: d, error: null }).then(res, rej);
      },
    };
    return b;
  }

  window.SUPABASE_URL = "https://ejemplo.supabase.co";
  window.SUPABASE_ANON_KEY = "clave-de-mentira";
  window.sb = {
    auth: {
      getSession: () => Promise.resolve({ data: { session: { user: { id: USUARIO.id }, access_token: "token-de-mentira" } } }),
      signOut: () => Promise.resolve({}),
    },
    from: (t) => constructor(t, TABLAS[t] !== undefined ? TABLAS[t] : []),
    rpc: (n, args, op) => {
      if (n === "justificaciones_pendientes") {
        return Promise.resolve(window.__fallarJustificaciones
          ? { data: null, error: { message: "sin conexión" } } : { data: 3, error: null });
      }
      if (n === "supervisores_de") return constructor(n, (SUPERVISA[args.p_persona] || []).map((x) => ({ supervisores_de: x })));
      if (n === "informes_inactivos") return constructor(n, INACTIVOS).conCabeza(op);
      if (n === "respuestas_satisfaccion") {
        window.__satisfaccion = args;
        return constructor(n, args.p_solo_se_van ? [{ id: "e-1", seguir: "no" }] : []).conCabeza(op);
      }
      if (n === "soy_coordinador") {
        return Promise.resolve({ data: !!(USUARIO.is_admin || USUARIO.es_coordinador), error: null });
      }
      if (n === "subgrupos_a_la_vista") return constructor(n, SUBGRUPOS_VISTA);
      /* Activar la preparación de rivales: la base devuelve cómo QUEDÓ, y la
         página pinta eso. Se anota lo que se pidió. */
      /* Asignar un grupo de un proyecto: la base devuelve a quién QUEDÓ
         asignado (null si se quitó), y la página pinta eso. */
      if (n === "asignar_grupo_proyecto") {
        window.__asignaciones = (window.__asignaciones || []).concat([args]);
        return Promise.resolve({ data: args.p_profesor || null, error: null });
      }
      /* Compartir un material: la base escribe la fila (o la borra) y la
         página vuelve a LEER la lista. Se anota lo que se pidió. */
      if (n === "material_compartir") {
        window.__compartidos = (window.__compartidos || []).concat([args]);
        const lista = TABLAS.material_compartido;
        const igualA = (f) => f.producto === args.p_producto && (f.persona_id || null) === (args.p_persona || null)
          && (f.academia_id || null) === (args.p_academia || null) && !!f.todos_profesores === !!args.p_todos;
        if (args.p_compartir) {
          if (!lista.some(igualA)) lista.push({ id: "mc-" + (lista.length + 2), producto: args.p_producto, persona_id: args.p_persona || null,
            academia_id: args.p_academia || null, todos_profesores: !!args.p_todos, creado_en: "2026-10-06T11:00:00Z" });
        } else {
          for (let i = lista.length - 1; i >= 0; i--) if (igualA(lista[i])) lista.splice(i, 1);
        }
        return Promise.resolve({ data: null, error: null });
      }
      /* El grupo de un taller (admin.html#asesores): lo arma la base por
         taller. Uno ya entró, contestó la sesión 1 tres veces y su tarea
         inicial una; el otro nunca entró, y su nombre trae HTML que tiene que
         ir literal. */
      if (n === "asesores_tablero") {
        window.__tablero = (window.__tablero || []).concat([args]);
        return Promise.resolve({ data: args.p_detalle !== "Taller Formación Ajedrez del MEP" ? [] : [
          { persona_id: "u-ase1", nombre: "Ana Asesora · Heredia", clases: 2, ultima_vez: "2026-10-09T17:24:00Z",
            cuestionarios: { "cq-fa1": { aciertos: 13, total: 22, veces: 3 }, "cq-fa1t": { aciertos: 12, total: 14, veces: 1 } } },
          { persona_id: "u-ase2", nombre: '<img src=x onerror="window.__xss=1">Beto', clases: 0, ultima_vez: null, cuestionarios: {} },
        ], error: null });
      }
      /* Cuánto vio cada uno de cada grabación del taller: una fila por
         persona y video, también los que no vio. La II quedó en dos partes
         (cada una su video). Ana vio la mitad de la I y 45 segundos de la
         parte 1 de la II; Beto, 10 minutos de la parte 2. */
      if (n === "asesores_grabaciones") {
        window.__grabaciones = (window.__grabaciones || []).concat([args]);
        // La parte 2 de la II tiene 600 s sin clase: hay que ver 2400 (util_seg), y el porcentaje sale de ahí.
        const v = (persona_id, horario_id, fecha, titulo, duracion_seg, visto_seg, parte, util_seg) =>
          ({ persona_id, horario_id, fecha, parte: parte || 1, titulo, inicio: fecha + "T14:00:00Z", duracion_seg, util_seg: util_seg || duracion_seg, visto_seg, ultima_vez: visto_seg ? fecha + "T20:00:00Z" : null });
        return Promise.resolve({ data: args.p_detalle !== "Taller Formación Ajedrez del MEP" ? [] : [
          v("u-ase1", "hs2", "2026-10-20", "Sesión II", 3000, 0, 2, 2400), v("u-ase2", "hs2", "2026-10-20", "Sesión II", 3000, 600, 2, 2400),
          v("u-ase1", "hs2", "2026-10-20", "Sesión II", 14518, 45), v("u-ase2", "hs2", "2026-10-20", "Sesión II", 14518, 0),
          v("u-ase1", "hs1", "2026-10-12", "Sesión I", 11520, 5760), v("u-ase2", "hs1", "2026-10-12", "Sesión I", 11520, 0),
        ], error: null });
      }
      /* Las preguntas dentro del video: solo la Sesión I tiene. Ana contestó
         3 de las 10 y acertó 2; Beto, ninguna. */
      if (n === "asesores_preguntas_video") {
        window.__preguntasVideo = (window.__preguntasVideo || []).concat([args]);
        return Promise.resolve({ data: args.p_detalle !== "Taller Formación Ajedrez del MEP" ? [] : [
          { persona_id: "u-ase1", horario_id: "hs1", fecha: "2026-10-12", parte: 1, total: 10, respondidas: 3, aciertos: 2 },
          { persona_id: "u-ase2", horario_id: "hs1", fecha: "2026-10-12", parte: 1, total: 10, respondidas: 0, aciertos: 0 },
        ], error: null });
      }
      /* Apagar o encender una cuenta de cobro: la base la cambia y la
         página vuelve a LEER la lista. Se anota lo que se pidió. */
      if (n === "cuenta_cobro_apagar") {
        window.__apagados = (window.__apagados || []).concat([args]);
        const c = TABLAS.cuentas_cobro_vista.find((x) => x.id === args.p_id);
        if (c) { c.apagada = !!args.p_apagar; c.estado = args.p_apagar ? "apagado" : "al_dia"; }
        return Promise.resolve({ data: null, error: null });
      }
      if (n === "activar_preparacion_rivales") {
        window.__activaciones = (window.__activaciones || []).concat([args]);
        return Promise.resolve({ data: !!(args && args.p_activa), error: null });
      }
      return constructor(n, []);
    },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel: () => {},
  };
})();
`;
}

// Lo que la página le mandó a la Edge Function, en orden.
let llamadasDeAdmin = [];

let fallos = 0;
function igual(nombre, hallado, esperado) {
  const a = typeof hallado === "object" ? JSON.stringify(hallado) : String(hallado);
  const b = typeof esperado === "object" ? JSON.stringify(esperado) : String(esperado);
  if (a !== b) { console.log("  ✗ " + nombre + "\n      esperaba: " + b + "\n      salió:    " + a); fallos += 1; }
  else console.log("  ✓ " + nombre + ": " + a);
}
function mal(t) { console.log("  ✗ " + t); fallos += 1; }
function bien(t) { console.log("  ✓ " + t); }

async function abrir(browser, ruta, usuario, extra, datos) {
  const ctx = await browser.newContext(extra || {});
  /* admin-manage-users es la Edge Function que de verdad escribe. Acá se dobla y
     se ANOTA lo que la página le manda: es lo único que se puede comprobar desde
     un navegador, y es justo donde está el riesgo (mandar medio grupo, o mandar
     "reemplazar" donde debía decir "agregar"). */
  await ctx.route("**/functions/v1/admin-manage-users", async (ruta2) => {
    const cuerpo = JSON.parse(ruta2.request().postData() || "{}");
    /* «Crear» con usuario y contraseña contesta lo que contesta el servidor:
       el usuario ya desempatado (con un 2, para ver que se enseña ESE y no el
       propuesto). */
    const respuesta = cuerpo.action === "create" && cuerpo.contrasena
      ? { ok: true, con_contrasena: true, correo_enviado: null, usuario: (cuerpo.usuario || "x") + "2@alumno.ajedrez-integral.com", email: (cuerpo.usuario || "x") + "2@alumno.ajedrez-integral.com", vence: cuerpo.valida_hasta ? "2099-01-01T06:00:00Z" : null }
      : { ok: true, asignados: (cuerpo.target_ids || []).length };
    await ruta2.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(respuesta) });
    llamadasDeAdmin.push(cuerpo);
  });
  await ctx.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await ctx.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await ctx.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await ctx.route("**/js/supabase-client.js", (r) =>
    r.fulfill({ status: 200, contentType: "application/javascript",
      body: (datos && datos.antes || "") + clienteFalso(usuario, datos ? datos.perfiles : cuentasDeMentira(), datos ? datos.parejas : parejasDeMentira()) }));
  llamadasDeAdmin = [];
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errores.push("console: " + m.text()); });
  return { page, ctx, errores };
}

// Espera a que la página le haya mandado tal acción a la Edge Function.
async function esperarLlamada(accion, ms = 10000) {
  const hasta = Date.now() + ms;
  for (;;) {
    const hallada = llamadasDeAdmin.filter((l) => l.action === accion).pop();
    if (hallada) return hallada;
    if (Date.now() > hasta) throw new Error("no llegó ninguna llamada de " + accion);
    await new Promise((r) => setTimeout(r, 100));
  }
}

/* ====================== admin.html · el registro de cambios ======================
   La bitácora de auditoría la escribe la base; acá se comprueba que se pinte
   bien: de 50 en 50 (range, nunca la tabla entera), con los nombres de las
   personas, el cambio legible, «el sistema» cuando no hubo nadie, el filtro
   que filtra en la base (in) y el texto guardado sin ejecutarse. */
async function pruebaAuditoria(browser) {
  console.log("\n=== El registro de cambios ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN);
  await page.goto(BASE + "/admin.html#auditoria", { waitUntil: "networkidle" });
  await page.waitForSelector("#aud-lista li", { timeout: 20000 });
  igual("la primera página trae 50", await page.locator("#aud-lista > li").count(), 50);
  igual("se pidió con range, de 0 a 49",
    await page.evaluate(() => window.__consultas.filter((c) => c.tabla === "auditoria").map((c) => c.range)), [[0, 49]]);
  const primera = await page.locator("#aud-lista > li").first().innerText();
  igual("el cambio de rol se lee: qué, quién, sobre quién y el cambio",
    /Cambio en los permisos de una cuenta/.test(primera) && /Lo hizo: Oscar Angulo/.test(primera)
      && /Sobre: Karina Rojas/.test(primera) && /role: alumno → profesor/.test(primera), true);
  igual("sin nadie detrás, dice «el sistema»", /Lo hizo: El sistema/.test(await page.locator("#aud-lista > li").nth(1).innerText()), true);
  igual("el HTML guardado va literal y no se ejecuta",
    await page.evaluate(() => !window.__xss && /<img src=x/.test(document.querySelectorAll("#aud-lista > li")[2].textContent)), true);
  await page.click("#aud-mas");
  await page.waitForFunction(() => document.querySelectorAll("#aud-lista > li").length === 62);
  igual("«Ver 50 más» trae el resto y se esconde",
    [await page.locator("#aud-lista > li").count(), await page.locator("#aud-mas").isVisible()], [62, false]);
  await page.selectOption("#aud-filtro", "cobros");
  await page.waitForFunction(() => document.querySelectorAll("#aud-lista > li").length === 50);
  igual("el filtro filtra en la base",
    await page.evaluate(() => window.__consultas.filter((c) => c.tabla === "auditoria").pop().in),
    { tabla: ["planes_cobro", "suscripciones", "cobros", "pagos"] });
  igual("y solo quedan cobros",
    await page.evaluate(() => Array.from(document.querySelectorAll("#aud-lista > li")).every((li) => /Cobro emitido/.test(li.textContent))), true);
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* ====================== admin.html · seis pestañas ======================
   El dueño pidió un panel «más eficiente y fácil de usar», con orden lógico:
   había trece secciones en un menú y unas veinte páginas que solo estaban en
   el panel de la Academia. Ahora son seis pestañas por tema, cada sección
   cuelga de una, y cada página de quien administra sale en la pestaña de su
   tema, UNA vez. Lo que se rompe callado: una sección que no se alcanza desde
   ningún lado, una página que sale dos veces o en ninguna, un enlace a un
   archivo que no existe, y que vuelvan los atajos o «Ver como» repetidos. */
async function pruebaUnaSolaPuerta(browser) {
  console.log("\n=== Seis pestañas, y cada cosa en una ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN);
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  igual("arriba van seis pestañas, en este orden",
    await page.evaluate(() => Array.from(document.querySelectorAll(".admin-grupo")).map((a) => a.dataset.grupo + ":" + a.firstChild.textContent.trim())),
    ["inicio:Inicio", "personas:Personas", "organizacion:Organización", "contenido:Contenido", "cobros:Cobros y accesos", "informes:Informes"]);
  igual("las secciones de cada pestaña",
    await page.evaluate(() => Array.from(document.querySelectorAll("[data-subnav]")).map((ul) =>
      ul.dataset.subnav + ": " + Array.from(ul.querySelectorAll("a")).map((a) => a.dataset.ir).join(", "))),
    ["organizacion: profesores, supervisores, equipos, preparacion", "contenido: materiales, asesores, archivos, proyectos, torneos, novedades", "informes: informes, auditoria"]);
  igual("cada sección se alcanza con un enlace del menú, y ninguna sobra ni falta",
    await page.evaluate(() => {
      const menu = new Set(Array.from(document.querySelectorAll(".admin-nav[data-ir], .admin-grupo[data-ir]")).map((a) => a.dataset.ir));
      const secciones = Array.from(document.querySelectorAll("[data-seccion]")).map((s) => s.dataset.seccion).sort();
      const subtabs = Array.from(document.querySelectorAll(".admin-nav")).map((a) => a.dataset.ir);
      return JSON.stringify([...menu].sort()) === JSON.stringify(secciones) && new Set(subtabs).size === subtabs.length;
    }), true);
  igual("«Crear cuenta» tiene una sola puerta: el botón de arriba",
    await page.evaluate(() => Array.from(document.querySelectorAll('[data-ir="crear"]')).map((a) => a.closest("nav") ? "en un menú" : "arriba")), ["arriba"]);
  igual("sin atajos sueltos, sin «Ver como», sin números repetidos en Inicio",
    await page.evaluate(() => ["atajos", "inicio-numeros", "inicio-rapidos", "inicio-mando", "nav-sin-profesor", "profesores-badge"]
      .filter((id) => document.getElementById(id)).concat(document.querySelector("[data-modo-vista]") ? ["data-modo-vista"] : [])), []);

  /* Las páginas: se recorren las pestañas como una persona y se juntan las
     tarjetas que salen. Tienen que ser exactamente las de js/paginas-admin.js
     con `zona`, cada una una vez, y cada una a un archivo que existe. */
  const vistas = [];
  for (const g of ["inicio", "personas", "organizacion", "contenido", "cobros", "informes"]) {
    await page.click('.admin-grupo[data-grupo="' + g + '"]');
    vistas.push(...await page.evaluate((grupo) => Array.from(document.querySelectorAll("a[data-pagina]"))
      .filter((a) => a.checkVisibility()).map((a) => grupo + " " + a.getAttribute("href")), g));
  }
  const esperadas = await page.evaluate(() => {
    const fuera = [];
    PaginasAdmin.GRUPOS.forEach((g) => g.tiles.forEach((t) => { if (t.zona) fuera.push(t.zona + " " + t.href); }));
    return fuera;
  });
  igual("cada página de quien administra sale en la pestaña de su tema",
    vistas.slice().sort(), esperadas.slice().sort());
  const hrefs = vistas.map((v) => v.split(" ")[1]);
  igual("y ninguna sale dos veces", new Set(hrefs).size === hrefs.length, true);
  igual("las páginas de siempre siguen ahí",
    ["mensualidades.html", "accesos.html", "informes.html", "solicitudes.html", "academias.html", "supervision.html", "novedades.html"].every((h) => hrefs.includes(h)), true);
  igual("todas llevan a un archivo que existe",
    hrefs.filter((h) => !fs.existsSync(path.join(RAIZ, h.split("?")[0]))), []);
  igual("el panel de la Academia arma su lista con la MISMA (una sola copia)",
    /const ADMIN_GROUPS = window\.PaginasAdmin\.GRUPOS;/.test(fs.readFileSync(path.join(RAIZ, "js", "clases.js"), "utf8"))
      && /<script src="js\/paginas-admin\.js"><\/script>(\s*<script src="js\/[a-z-]+\.js"><\/script>)*\s*<script src="js\/clases\.js"><\/script>/.test(fs.readFileSync(path.join(RAIZ, "clases.html"), "utf8")), true);

  /* Fuera de las tarjetas de páginas, de «Lo urgente» (lleva a donde se
     resuelve cada cosa) y de lo que es contenido de una sección (las salas,
     los proyectos, los materiales), la página no enlaza a otras. */
  igual("ningún otro enlace suelto a otras páginas",
    await page.evaluate(() => Array.from(document.querySelectorAll("#app a[href]"))
      .filter((a) => !a.dataset.pagina && !a.closest("#urgentes") && !a.closest("[data-seccion='torneos']") && !a.closest("[data-seccion='preparacion']")
        && !a.closest("[data-seccion='proyectos']") && !a.closest("[data-seccion='materiales']")
        && !/ver_como=/.test(a.getAttribute("href")) && /\.html/.test(a.getAttribute("href")))
      .map((a) => a.getAttribute("href"))), []);
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* Ir a una sección del panel como una persona: la pestaña de arriba y, si
   tiene varias secciones, la de abajo. «Crear cuenta» es el botón de arriba. */
async function irA(page, seccion) {
  if (seccion === "crear") {
    await page.click('.admin-nav[data-ir="crear"]');
  } else {
    const grupo = await page.evaluate((s) => window.AdminPanel.grupos.find((g) => g.secciones.includes(s)).id, seccion);
    await page.click('.admin-grupo[data-grupo="' + grupo + '"]');
    if (await page.$('.subnav-pestana[data-ir="' + seccion + '"]')) await page.click('.subnav-pestana[data-ir="' + seccion + '"]');
  }
  await page.waitForFunction((s) => {
    const sec = document.querySelector('[data-seccion="' + s + '"]');
    return sec && sec.checkVisibility();
  }, seccion, { timeout: 5000 });
}

/* ====================== admin.html · las secciones ======================
   El panel muestra UNA sección a la vez. Lo que se rompe callado: que dos se
   vean juntas (vuelve la página larguísima), que un número de «Inicio» diga
   una cosa y lleve a otra, o que la dirección con #sección no abra esa. Lo
   que se ve se MIDE con checkVisibility(), no con el atributo. */
async function pruebaSecciones(browser) {
  console.log("\n=== Las secciones del panel ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN);
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  const visibles = () => page.evaluate(() =>
    Array.from(document.querySelectorAll("[data-seccion]")).filter((s) => s.checkVisibility()).map((s) => s.dataset.seccion));

  igual("al entrar se ve SOLO «Inicio»", await visibles(), ["inicio"]);
  igual("y la pestaña de arriba lo marca",
    await page.getAttribute('.admin-grupo[aria-current="true"]', "data-grupo"), "inicio");
  igual("el saludo lleva el nombre de quien entra",
    /^(Buenos días|Buenas tardes|Buenas noches), Oscar$/.test(await page.textContent("#admin-saludo")), true);

  /* «Sin profesor» sale de la lista entera (1205, pedida de mil en mil), no
     del primer pedazo, y lleva a ESAS cuentas. */
  igual("lo urgente cuenta los sin profesor con la lista entera",
    await page.evaluate(() => document.querySelector('#urgentes li[data-pendiente="sin-profesor"] p:nth-of-type(2)').textContent),
    "3 alumnos sin profesor asignado");
  await page.click('#urgentes li[data-pendiente="sin-profesor"] a');
  await page.waitForFunction(() => /3 cuentas/.test(document.getElementById("users-summary").textContent), { timeout: 10000 });
  igual("«sin profesor» lleva a Cuentas con ese filtro",
    [await visibles(), await page.evaluate(() => document.getElementById("role-filter").value)],
    [["cuentas"], "sin-profesor"]);
  igual("y la dirección dice dónde se está", await page.evaluate(() => location.hash), "#cuentas");

  await page.goBack();
  await page.waitForFunction(() => document.querySelector('[data-seccion="inicio"]').checkVisibility(), { timeout: 5000 });
  bien("«Atrás» del navegador vuelve a Inicio");

  // El buscador está arriba en todas: escribir lleva a Cuentas.
  // Y el filtro «sin profesor» de recién quedó puesto, escondido: si siguiera
  // mandando, Ana (que tiene profesora) no saldría y no se sabría por qué.
  await irA(page, "equipos");
  igual("el menú cambia de sección", await visibles(), ["equipos"]);
  igual("la pestaña es Organización y debajo se ven SUS secciones",
    [await page.getAttribute('.admin-grupo[aria-current="true"]', "data-grupo"),
     await page.evaluate(() => Array.from(document.querySelectorAll("[data-subnav]")).filter((u) => u.checkVisibility()).map((u) => u.dataset.subnav))],
    ["organizacion", ["organizacion"]]);
  igual("y la de Equipos queda marcada",
    await page.getAttribute('.subnav-pestana[aria-current="page"]', "data-ir"), "equipos");
  igual("debajo, las otras páginas de Organización",
    await page.evaluate(() => document.getElementById("paginas-zona").checkVisibility()
      && document.getElementById("paginas-zona-titulo").textContent), "Otras páginas de Organización");
  // Volver a una pestaña lleva a la última sección abierta en ella.
  await page.click('.admin-grupo[data-grupo="inicio"]');
  await page.click('.admin-grupo[data-grupo="organizacion"]');
  igual("volver a Organización vuelve a Equipos, donde se estaba", await visibles(), ["equipos"]);
  await page.fill("#user-search", "ramirez");
  await page.waitForFunction(() => /1 cuenta/.test(document.getElementById("users-summary").textContent), { timeout: 10000 });
  igual("buscar desde otra sección lleva a Cuentas con lo encontrado", await visibles(), ["cuentas"]);

  // Una dirección con #sección abre esa.
  await page.goto(BASE + "/admin.html#supervisores", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  igual("admin.html#supervisores abre Supervisores", await visibles(), ["supervisores"]);

  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* ====================== admin.html · lo urgente ======================
   Lo primero que se ve al entrar es lo que alguien está esperando, no cuántas
   cuentas hay. Lo que se rompe callado: un conteo que falla y se pinta como
   «al día», un número que se cuenta bajándose la lista (y se corta a las mil),
   un pendiente que lleva a otro lado, o un profesor que nadie supervisa y no
   sale. Quién supervisa a quién lo contesta la base (supervisores_de): si la
   página lo armara con supervisor_cuentas, Karina saldría sin supervisora. */
function genteDeMando() {
  const base = { is_admin: false, es_coordinador: false, es_supervisor: false, email: "x@x.cr", grupo: null, created_at: "2026-02-01T10:00:00Z", invitaciones_max: 5, invitaciones_usadas: 0, teacher_id: null };
  const perfiles = [
    ADMIN,
    Object.assign({}, base, { id: "u-profe", role: "profesor", full_name: "Karina Rojas" }),
    Object.assign({}, base, { id: "u-sup", role: "profesor", full_name: "Marta Solano", es_supervisor: true }),
    Object.assign({}, base, { id: "u-coord", role: "profesor", full_name: "Luis Coto", es_coordinador: true }),
    Object.assign({}, base, { id: "u-pedro", role: "profesor", full_name: "Pedro Vega" }),
    Object.assign({}, base, { id: "u-a1", role: "alumno", full_name: "Alumna Uno", grupo: "7B" }),
    Object.assign({}, base, { id: "u-a2", role: "alumno", full_name: "Alumno Dos", grupo: "7B" }),
    Object.assign({}, base, { id: "u-a3", role: "alumno", full_name: "Alumno Tres", grupo: "8A" }),
    Object.assign({}, base, { id: "u-a4", role: "alumno", full_name: "Alumna Suelta", grupo: "8A" }),
  ];
  const parejas = [
    { student_id: "u-a1", teacher_id: "u-profe" }, { student_id: "u-a2", teacher_id: "u-profe" },
    { student_id: "u-a3", teacher_id: "u-pedro" },
  ];
  /* Marta supervisa a Karina POR LA ACADEMIA: no hay ninguna fila en
     supervisor_cuentas. Solo supervisores_de() lo sabe. */
  const antes = 'window.__supervisa = { "u-profe": ["u-sup"] }; window.__inactivos = ["u-a1", "u-a3"];';
  return { perfiles, parejas, antes };
}

async function pruebaUrgente(browser) {
  console.log("\n=== Lo urgente, lo primero que se ve ===");
  const datos = genteDeMando();
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN, null, datos);
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await page.waitForFunction(() => /Revisado a las/.test(document.getElementById("urgentes-resumen").textContent), null, { timeout: 10000 });

  const pendientes = await page.evaluate(() => Array.from(document.querySelectorAll("#urgentes li")).filter((li) => li.checkVisibility())
    .map((li) => li.dataset.pendiente + " · " + li.querySelector("p").textContent + " · " + li.querySelector("p:nth-of-type(2)").textContent));
  igual("los pendientes, lo urgente primero", pendientes, [
    "solicitudes · Urgente · 2 solicitudes de ingreso sin responder",
    "justificaciones · Urgente · 3 justificaciones de ausencia por revisar",
    "sin-profesor · Urgente · 1 alumno sin profesor asignado",
    "profes-sin-nadie · Urgente · 2 profesores que nadie supervisa ni coordina","recibosSinEntregar · Urgente · 1 recibo de pago por revisar y entregar",
    "coord-vacios · A vigilar · 1 coordinador sin profesores asignados",
    "seVan · A vigilar · 1 alumno dijo este mes que no sigue",
    "inactivos · A vigilar · 2 alumnos llevan 4 días o más sin entrenar",
  ]);
  igual("lo que está en cero se dice «al día», no desaparece",
    await page.evaluate(() => Array.from(document.querySelectorAll("#urgentes-al-dia li")).filter((li) => li.checkVisibility()).map((li) => li.textContent)),
    ["✓ Ningún pago por confirmar", "✓ Cada supervisor tiene gente a cargo", "✓ Pagos al día"]);
  igual("el resumen lo cuenta", (await page.textContent("#urgentes-resumen")).replace(/ Revisado.*/, ""), "5 cosas urgentes y 3 para vigilar.");
  igual("y el menú lleva el número de lo urgente",
    await page.evaluate(() => { const b = document.getElementById("nav-urgentes"); return b.checkVisibility() ? b.textContent : "no se ve"; }), "5");

  // Se cuenta en la base, no bajándose la lista.
  // Los cobros (cuentas vencidas o apagadas y comprobantes por confirmar) son los de mensualidades.html.
  const consultas = await page.evaluate(() => window.__consultas.filter((c) => ["solicitudes_academia", "cuentas_cobro_vista", "pagos_reportados", "respuestas_satisfaccion"].includes(c.tabla)
    // La ficha de cada persona lee la cuenta de cobro de cada alumno (para
    // «Desactivar la cuenta»): esa lista no es un conteo de «Lo urgente».
    && !(c.tabla === "cuentas_cobro_vista" && /alumnos/.test(c.cols || ""))).map((c) => c.tabla + (c.head ? ":head" : ":LISTA")));
  igual("solicitudes, cobros y satisfacción se cuentan con head", consultas.sort(), ["cuentas_cobro_vista:head", "pagos_reportados:head", "respuestas_satisfaccion:head", "solicitudes_academia:head"]);
  igual("«este mes» arranca el primero del mes", /-01$/.test((await page.evaluate(() => window.__satisfaccion)).p_desde), true);

  // Cada pendiente lleva a donde se resuelve.
  igual("las solicitudes llevan a solicitudes.html",
    await page.getAttribute('#urgentes li[data-pendiente="solicitudes"] a', "href"), "solicitudes.html");
  await page.click('#urgentes li[data-pendiente="sin-profesor"] a');
  await page.waitForFunction(() => /1 cuenta/.test(document.getElementById("users-summary").textContent), null, { timeout: 10000 });
  igual("«sin profesor» lleva a Cuentas con ese filtro",
    await page.evaluate(() => [document.getElementById("role-filter").value, Array.from(document.querySelectorAll("[data-seccion]")).filter((s) => s.checkVisibility()).map((s) => s.dataset.seccion)]),
    ["sin-profesor", ["cuentas"]]);
  await page.goBack();
  await page.waitForFunction(() => document.querySelector('[data-seccion="inicio"]').checkVisibility(), null, { timeout: 5000 });
  await page.click('#urgentes li[data-pendiente="profes-sin-nadie"] a');
  await page.waitForFunction(() => document.querySelector('[data-seccion="profesores"]').checkVisibility(), null, { timeout: 5000 });
  bien("«profesores sin nadie» lleva a Profesores y coordinadores");

  /* Quién tiene a cargo a cada profesor, en su fila: una sola vez, donde se
     arregla. Karina está a cargo de Marta SOLO por la academia. */
  const cargo = (id) => page.evaluate((i) => document.querySelector('[data-cargo="' + i + '"]').textContent, id);
  igual("Karina: la supervisa Marta (por la academia)", await cargo("u-profe"), "Supervisa: Marta Solano");
  igual("Pedro: nadie, y se dice", await cargo("u-pedro"), "⚠️ Nadie lo supervisa ni coordina");
  igual("Luis coordina pero no tiene a nadie, y se le avisa en su fila",
    await page.evaluate(() => document.querySelector('[data-abarca="u-coord"]').textContent),
    "⚠️ No coordina a ningún profesor: solo ve a sus propios alumnos.");
  igual("los profesores que nadie ve, con cuántos alumnos (la supervisora no cuenta)",
    await page.evaluate(() => Array.from(document.querySelectorAll("#mando-sin-nadie li")).filter((li) => li.checkVisibility()).map((li) => li.querySelector("span").textContent)),
    ["Luis Coto · 0 alumnos", "Pedro Vega · 1 alumno"]);
  igual("y se les puede mirar el panel",
    await page.getAttribute("#mando-sin-nadie li:last-child a", "href"), "clases.html?ver_como=u-pedro");
  // Y en la ficha de cada supervisor, lo que cubre y a quién llamar.
  await irA(page, "supervisores");
  igual("Marta cubre a Karina y sus 2 alumnos, 1 sin entrenar",
    await page.evaluate(() => document.querySelector('[data-cubre="u-sup"]').textContent),
    "Cubre 1 profesor y 2 alumnos; 1 lleva 4 días o más sin entrenar.");
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();

  /* Un conteo que falla NO es un cero. */
  console.log("\n=== Un conteo que falla no dice «al día» ===");
  const d2 = genteDeMando();
  d2.antes += " window.__fallarJustificaciones = true;";
  const r2 = await abrir(browser, "/admin.html", ADMIN, null, d2);
  await r2.page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await r2.page.waitForFunction(() => /Revisado a las/.test(document.getElementById("urgentes-resumen").textContent), null, { timeout: 10000 });
  igual("las justificaciones dicen que no se pudieron revisar",
    await r2.page.evaluate(() => { const li = document.querySelector('#urgentes li[data-pendiente="justificaciones"]'); return li && li.checkVisibility() ? li.querySelector("p").textContent : "no está"; }),
    "No se pudo revisar");
  igual("y no salen entre lo que está al día",
    await r2.page.evaluate(() => Array.from(document.querySelectorAll("#urgentes-al-dia li")).some((li) => /Justificaciones/.test(li.textContent))), false);
  await r2.ctx.close();
}

/* ============ admin.html · a quién se le activa la preparación de rivales ============ */

async function pruebaPreparacionRivales(browser) {
  console.log("\n=== Preparación de rivales: a qué profesores se les activa ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN);
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await irA(page, "preparacion");
  await page.waitForSelector("#prep-lista li", { timeout: 10000 });
  const filas = () => page.evaluate(() => Array.from(document.querySelectorAll("#prep-lista li")).filter((li) => li.checkVisibility())
    .map((li) => [li.querySelector("p").textContent, (li.querySelector("[role=switch]") || {}).textContent || "", li.querySelector("[role=switch]") ? li.querySelector("[role=switch]").getAttribute("aria-checked") : "sin interruptor"]));
  igual("salen los profesores, y solo ellos, con su interruptor apagado", await filas(), [["Karina Rojas", "○Apagada", "false"]]);
  igual("el resumen lo dice con palabras", await page.textContent("#prep-resumen"), "0 de 1 profesores la tienen activa");
  await page.click("#prep-lista [role=switch]");
  await page.waitForFunction(() => document.querySelector("#prep-lista [role=switch]").getAttribute("aria-checked") === "true", null, { timeout: 5000 });
  igual("activarla le pide a la base ESE profesor, encendido",
    await page.evaluate(() => window.__activaciones), [{ p_profesor: "u-profe", p_activa: true }]);
  igual("y el interruptor pinta lo que devolvió la base, también en texto", await filas(), [["Karina Rojas", "●Activa", "true"]]);
  igual("el resumen se actualiza", await page.textContent("#prep-resumen"), "1 de 1 profesores la tiene activa");
  await page.fill("#prep-buscar", "zzz");
  igual("buscar a alguien que no está dice que no hay", await page.evaluate(() => document.getElementById("prep-vacio").checkVisibility()), true);
  await page.fill("#prep-buscar", "karina");
  igual("y buscando por nombre se encuentra", (await filas()).length, 1);
  igual("el botón abre la herramienta", await page.getAttribute('[data-seccion="preparacion"] a[href="preparacion-rivales.html"]', "href"), "preparacion-rivales.html");
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* ============ admin.html · los materiales de clase y con quién se comparten ============ */

async function pruebaMateriales(browser) {
  console.log("\n=== Materiales de clases: con quién se comparte cada uno ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN);
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  // Las confirmaciones son de js/avisos.js: se aprietan como una persona.
  await page.evaluate(contestarAvisos);
  await irA(page, "materiales");
  await page.waitForSelector("#mat-lista article", { timeout: 10000 });
  const resumen = () => page.textContent("#mat-lista [role=status]");
  const lista = () => page.evaluate(() => Array.from(document.querySelectorAll("#mat-lista article > section:first-of-type ul:first-of-type > li"))
    .filter((li) => li.checkVisibility()).map((li) => li.querySelector("p").textContent));
  igual("los libros, con sus archivos", await page.evaluate(() => Array.from(document.querySelectorAll("#mat-lista article > div:first-child a[href^='material/']")).map((a) => a.getAttribute("href"))),
    ["material/ponte-a-prueba/ponte-a-prueba.pdf", "material/ponte-a-prueba/ponte-a-prueba-accesible.html",
     "material/ponte-a-prueba/versiones/claves-de-correccion.pdf", "material/ponte-a-prueba/ponte-a-prueba-versiones-accesible.html",
     "material/mide-tu-fuerza/mide-tu-fuerza.pdf", "material/mide-tu-fuerza/mide-tu-fuerza-accesible.html",
     "material/mide-tu-fuerza-2/mide-tu-fuerza-2.pdf", "material/mide-tu-fuerza-2/mide-tu-fuerza-2-accesible.html",
     "material/mide-tu-fuerza-3/mide-tu-fuerza-3.pdf", "material/mide-tu-fuerza-3/mide-tu-fuerza-3-accesible.html",
     "material/mide-tu-fuerza-4/mide-tu-fuerza-4.pdf", "material/mide-tu-fuerza-4/mide-tu-fuerza-4-accesible.html",
     "material/mide-tu-fuerza-5/mide-tu-fuerza-5.pdf", "material/mide-tu-fuerza-5/mide-tu-fuerza-5-accesible.html",
     "material/mide-tu-fuerza-6/mide-tu-fuerza-6.pdf", "material/mide-tu-fuerza-6/mide-tu-fuerza-6-accesible.html",
     "material/mide-tu-fuerza-7/mide-tu-fuerza-7.pdf", "material/mide-tu-fuerza-7/mide-tu-fuerza-7-accesible.html",
     "material/mide-tu-fuerza-8/mide-tu-fuerza-8.pdf", "material/mide-tu-fuerza-8/mide-tu-fuerza-8-accesible.html",
     "material/mide-tu-fuerza-9/mide-tu-fuerza-9.pdf", "material/mide-tu-fuerza-9/mide-tu-fuerza-9-accesible.html",
     "material/mide-tu-fuerza-10/mide-tu-fuerza-10.pdf", "material/mide-tu-fuerza-10/mide-tu-fuerza-10-accesible.html",
     "material/rompe-el-estancamiento/rompe-el-estancamiento.pdf", "material/rompe-el-estancamiento/rompe-el-estancamiento-accesible.html",
     "material/ganar-con-poco/ganar-con-poco.pdf", "material/ganar-con-poco/ganar-con-poco-accesible.html",
     "material/cambiar-o-no-cambiar/cambiar-o-no-cambiar.pdf", "material/cambiar-o-no-cambiar/cambiar-o-no-cambiar-accesible.html",
     "material/ideas-que-ganan-partidas/ideas-que-ganan-partidas.pdf", "material/ideas-que-ganan-partidas/ideas-que-ganan-partidas-accesible.html",
     "material/los-cimientos-del-ajedrez/los-cimientos-del-ajedrez.pdf", "material/los-cimientos-del-ajedrez/los-cimientos-del-ajedrez-accesible.html",
     "material/peonita/peonita.pdf", "material/peonita/peonita-accesible.html", "material/peonita/peonita-adaptado.pdf", "material/peonita/peonita-adaptado.docx", "material/peonita/peonita-adaptado.epub",
     "material/peonita-trucos/peonita-trucos.pdf", "material/peonita-trucos/peonita-trucos-accesible.html", "material/peonita-trucos/peonita-trucos-adaptado.pdf", "material/peonita-trucos/peonita-trucos-adaptado.docx", "material/peonita-trucos/peonita-trucos-adaptado.epub",
     "material/peonita-rey/peonita-rey.pdf", "material/peonita-rey/peonita-rey-accesible.html", "material/peonita-rey/peonita-rey-adaptado.pdf", "material/peonita-rey/peonita-rey-adaptado.docx", "material/peonita-rey/peonita-rey-adaptado.epub",
     "material/coachess-resumen/coachess-resumen.pdf", "material/coachess-resumen/coachess-resumen-accesible.html",
     "material/programas-de-estudio/Programas%20de%20Estudio%20de%20Ajedrez%20(todos).zip",
     "material/programas-de-estudio/00%20Alcance%20y%20secuencia%20-%20Programas%20de%20Estudio%20de%20Ajedrez.docx"]);
  // Los programas de estudio: un desplegable por año con sus ocho Word, todos
  // bajo material/programas-de-estudio/ (el candado del worker: solo quien
  // administra o a quien se le compartió). La lista es la que se generó.
  igual("los programas de estudio, por año, con sus ocho documentos", await page.evaluate(() => {
    const art = document.querySelector("#mat-lista article[aria-labelledby='mat-titulo-programas-de-estudio']");
    const años = Array.from(art.querySelectorAll("details"));
    const enlaces = años.flatMap((d) => Array.from(d.querySelectorAll("a")));
    return [años.length, años[0].querySelector("summary").textContent, enlaces.length,
      enlaces.every((a) => a.getAttribute("href").startsWith("material/programas-de-estudio/") && /\.docx$/.test(a.getAttribute("href"))),
      decodeURIComponent(años[10].querySelector("a").getAttribute("href"))];
  }), [11, "Primer año · I Ciclo de la Educación General Básica · 6 a 7 años", 88, true,
       "material/programas-de-estudio/11 Undécimo año - Programa de Estudio de Ajedrez, parte 1 (fundamentos).docx"]);
  // El banco de ejercicios no tiene pruebas como cuestionario: solo se
  // comparte. Antes de separarlo, cualquier material sin pruebas pintaba
  // igual el título y «todavía no están en la base».
  igual("cada volumen del banco de ejercicios se comparte aparte y no tiene sección de pruebas", await page.evaluate(() =>
    ["mide-tu-fuerza", "mide-tu-fuerza-2", "mide-tu-fuerza-3", "mide-tu-fuerza-4", "mide-tu-fuerza-5", "mide-tu-fuerza-6", "mide-tu-fuerza-7", "mide-tu-fuerza-8", "mide-tu-fuerza-9", "mide-tu-fuerza-10"].map((p) => {
      const art = document.querySelector("#mat-lista article[aria-labelledby='mat-titulo-" + p + "']");
      return [art.querySelectorAll(":scope > section").length, /como cuestionario/.test(art.textContent), !!art.querySelector("#mat-" + p + "-buscar")];
    })), Array(10).fill([1, false, true]));
  // Pero cada volumen dice cómo lo contestan los alumnos en la plataforma:
  // por Exámenes. Compartírselo les da el libro con las soluciones.
  igual("cada volumen lleva a Exámenes para que lo contesten los alumnos", await page.evaluate(() =>
    ["mide-tu-fuerza", "mide-tu-fuerza-4", "mide-tu-fuerza-10", "ponte-a-prueba", "peonita"].map((p) => {
      const art = document.querySelector("#mat-lista article[aria-labelledby='mat-titulo-" + p + "']");
      const a = art.querySelector("a[href='examenes.html']");
      return !!a && a.checkVisibility() && /lo contesten en la plataforma/.test(art.textContent);
    })), [true, true, true, false, false]);
  igual("el cuento de Peonita tampoco", await page.evaluate(() => {
    const art = document.querySelector("#mat-lista article[aria-labelledby='mat-titulo-peonita']");
    return [art.querySelectorAll(":scope > section").length, /como cuestionario/.test(art.textContent), !!art.querySelector("#mat-peonita-buscar")];
  }), [1, false, true]);
  igual("dice con quién está compartido, también con palabras", [await resumen(), await lista()],
    ["Lo tienen: 1 academia, y tú.", ["🏫 Academia Norte"]]);

  // Compartir con una persona: se busca sin tildes, y no salen las cuentas de administración.
  await page.fill("#mat-ponte-a-prueba-buscar", "karína");
  await page.waitForSelector("#mat-ponte-a-prueba-resultados button", { timeout: 5000 });
  igual("buscar encuentra sin importar las tildes", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#mat-ponte-a-prueba-resultados li p:first-child")).map((p) => p.textContent)), ["Karina Rojas"]);
  await page.fill("#mat-ponte-a-prueba-buscar", "oscar");
  igual("quien administra no sale: ya lo tiene siempre", await page.textContent("#mat-ponte-a-prueba-resultados"), "No hay nadie más con ese nombre o correo.");
  await page.fill("#mat-ponte-a-prueba-buscar", "karina");
  await page.click("#mat-ponte-a-prueba-resultados button");
  await page.waitForFunction(() => /1 persona/.test(document.querySelector("#mat-lista [role=status]").textContent), null, { timeout: 5000 });
  igual("compartir le pide a la base ESA persona y ESE material",
    await page.evaluate(() => window.__compartidos[0]), { p_producto: "ponte-a-prueba", p_persona: "u-profe", p_academia: null, p_todos: false, p_compartir: true });
  igual("y la lista pinta lo que quedó en la base", [await resumen(), await lista()],
    ["Lo tienen: 1 academia, 1 persona, y tú.", ["🏫 Academia Norte", "Karina Rojas"]]);

  // Una academia: la que ya está no se ofrece de nuevo, y el nombre va literal.
  await page.selectOption("#mat-ponte-a-prueba-tipo", "academia");
  igual("solo se ofrecen las academias que no lo tienen, con el nombre tal cual", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#mat-ponte-a-prueba-academia option")).map((o) => o.textContent)), ['<img src=x onerror="window.__xss=1">Sur']);
  igual("y el nombre no se ejecuta", await page.evaluate(() => window.__xss || 0), 0);

  // Todos los profesores.
  await page.selectOption("#mat-ponte-a-prueba-tipo", "todos");
  await page.click("#mat-lista button:has-text('Compartir con todos los profesores')");
  await page.waitForFunction(() => /todos los profesores/.test(document.querySelector("#mat-lista [role=status]").textContent), null, { timeout: 5000 });
  igual("con todos los profesores", await resumen(), "Lo tienen: todos los profesores, 1 academia, 1 persona, y tú.");

  // Dejar de compartir pregunta antes, y quita esa fila y nada más.
  await page.click("#mat-lista button[aria-label='Dejar de compartir con Karina Rojas']");
  await page.waitForFunction(() => !/1 persona/.test(document.querySelector("#mat-lista [role=status]").textContent), null, { timeout: 5000 });
  igual("dejar de compartir quita a esa persona y nada más", [await resumen(), await page.evaluate(() => window.__compartidos.slice(-1)[0])],
    ["Lo tienen: todos los profesores, 1 academia, y tú.", { p_producto: "ponte-a-prueba", p_persona: "u-profe", p_academia: null, p_todos: false, p_compartir: false }]);

  // Las sub-fichas: seis pruebas, y las versiones que hay llevan a su cuestionario.
  igual("seis pruebas, cada una con sus tres versiones", await page.evaluate(() => {
    const fichas = Array.from(document.querySelectorAll("#mat-lista article:first-of-type > section:last-of-type > ul > li"));
    return [fichas.length, fichas[0].querySelectorAll("ul > li").length];
  }), [6, 3]);
  igual("las versiones cargadas llevan a su cuestionario; la que falta lo dice", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#mat-lista article:first-of-type > section:last-of-type > ul > li"))[0].querySelector("ul").textContent.replace(/\s+/g, " ").trim()),
    "Versión A🖨️ PDFVersión B🖨️ PDFVersión C: sin cargar🖨️ PDF");
  // Cada versión también en papel: su cuadernillo, aunque no esté cargada como cuestionario.
  igual("cada versión lleva a su PDF para imprimir", await page.evaluate(() =>
    ["A", "C"].map((l) => document.querySelector("#mat-lista a[aria-label='Imprimir la versión " + l + " de la prueba 6']").getAttribute("href"))),
    ["material/ponte-a-prueba/versiones/prueba-6-version-a.pdf", "material/ponte-a-prueba/versiones/prueba-6-version-c.pdf"]);
  igual("el enlace de la versión A", await page.getAttribute("#mat-lista a[aria-label='Ver la versión A de la prueba 1']", "href"), "cuestionarios.html?id=cq-1A");
  // CAPTURAS=<carpeta> guarda cómo se ve, para mirarla y no solo medir el DOM.
  if (process.env.CAPTURAS) await page.screenshot({ path: path.join(process.env.CAPTURAS, "admin-materiales.png"), fullPage: true });
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* ============ admin.html · Archivos: PDF, Word, Excel, presentaciones y versiones accesibles ============
   La lista es data/archivos.json (herramientas/archivos-catalogo.js, leído del
   disco): acá se mira que la pantalla muestre TODOS, cada tipo en su ficha y
   cada uno en su carpeta; que buscar busque en toda la ficha; que «Bajar los
   N» baje N; y que la vista previa muestre el archivo sin bajarlo (el PDF en
   su marco, la presentación diapositiva por diapositiva, el Word con su
   texto). Lo que se ve se mide con checkVisibility(). Que el JSON esté al día
   con el disco lo cuida verificar-archivos-catalogo.js. */
/* Un clic como el de una persona, con el botón en el medio de la pantalla:
   en el borde lo pueden tapar el encabezado fijo o la burbuja de conectados, y
   Playwright reintenta hasta que se le acaba el tiempo. */
async function clic(page, selector) {
  await page.locator(selector).first().evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.click(selector);
}

/* ============ admin.html · Asesores: «Formación Ajedrez» sesión por sesión ============
   Las sesiones salen de cursos/recursos/formacion-ajedrez/sesiones.json (el de
   verdad, que arma el generador); el estado de cada una, de
   preparacion_sesiones. Se mira que estén las 7 en orden, que el estado y la
   nota se guarden en la base (y se pinte lo que quedó), que el Kahoot cargado
   lleve a su cuestionario y el que falta lo diga, que la presentación se vea
   acá mismo y que «Con quién lo compartes» sea el de Materiales, con este curso. */
async function pruebaAsesores(browser) {
  console.log("\n=== Asesores: Formación Ajedrez, sesión por sesión ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN);
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await page.evaluate(contestarAvisos);
  await irA(page, "asesores");
  await page.waitForSelector("#ase-lista article", { timeout: 10000 });
  igual("las 7 sesiones, en orden", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#ase-lista article h3")).length), 7);
  igual("la primera y la última", await page.evaluate(() => {
    const h = Array.from(document.querySelectorAll("#ase-lista article h3")).map((x) => x.textContent);
    return [h[0], h[6]];
  }), ["Encuadre del curso y reglas básicas del ajedrez", "Torneo real, evaluación final y certificación"]);
  igual("cuántas van listas y cuál sigue", await page.textContent("#ase-resumen"), "1 de 7 sesiones listas. La que sigue: Sesión 2.");
  igual("la sesión 1 trae su estado y su nota de la base", [await page.inputValue("#ase-1-estado"), await page.inputValue("#ase-1-nota")],
    ["lista", "Revisada con la Normativa 2026"]);
  igual("el Kahoot de la sesión 1 lleva a su cuestionario, con cuántas preguntas", await page.evaluate(() => {
    const a = document.querySelector("#ase-lista article:nth-child(1) a[href^='cuestionarios.html']");
    return a && [a.getAttribute("href"), a.textContent];
  }), ["cuestionarios.html?id=cq-fa1", "🎯 Cuestionario Kahoot (22 preguntas)"]);
  igual("la sesión 1 se manda como tarea a las cuentas abiertas del taller", await page.evaluate(() => {
    const a = document.querySelector("#ase-lista article:nth-child(1) a[href^='tareas.html']");
    return a && [a.getAttribute("href"), a.textContent];
  }), ["tareas.html?material=cuestionario&recorte=cq-fa1&temporales=" + encodeURIComponent("Taller Formación Ajedrez del MEP"),
       "📨 Mandarlo como tarea a las 2 personas del taller"]);
  igual("la tarea de nivel inicial de la sesión 1, aparte del Kahoot, también se manda", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#ase-lista article:nth-child(1) a")).filter((a) => /cq-fa1t/.test(a.getAttribute("href")))
      .map((a) => [a.getAttribute("href"), a.textContent])),
    [["cuestionarios.html?id=cq-fa1t", "📝 Tarea de nivel inicial (14 preguntas)"],
     ["tareas.html?material=cuestionario&recorte=cq-fa1t&temporales=" + encodeURIComponent("Taller Formación Ajedrez del MEP"),
      "📨 Mandarlo como tarea a las 2 personas del taller"]]);
  // El grupo: lo arma la base (asesores_tablero) para el taller abierto.
  igual("el grupo se pide a la base, para el taller abierto", await page.evaluate(() => window.__tablero),
    [{ p_detalle: "Taller Formación Ajedrez del MEP" }]);
  igual("el resumen del grupo dice cuántos entraron y cuántos nunca", await page.textContent("#ase-grupo p"),
    "1 de 2 personas ya entraron a la plataforma; 1 nunca ha entrado. La nota es la de la primera vez que contestó el cuestionario de cada sesión (S) y su tarea inicial (T).");
  igual("una fila por asesor, con su nombre literal, su última vez, sus clases y su nota", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#ase-grupo tbody tr")).map((tr) => Array.from(tr.children).slice(0, 5).map((c) => c.textContent.replace(/\s+/g, " ").trim()))),
    [["Ana Asesora · Heredia", "9 oct, 11:24 a. m.", "2", "13/223 veces", "—No lo contestó"],
     ['<img src=x onerror="window.__xss=1">Beto', "Nunca entró", "0", "—No lo contestó", "—No lo contestó"]]);
  igual("una columna por sesión, una por tarea inicial y una por grabación (cada parte, la suya)", await page.evaluate(() => document.querySelectorAll("#ase-grupo thead th").length), 3 + 7 + 1 + 3 + 1);
  igual("la tarea inicial va después de las sesiones, con su nombre para el lector de pantalla", await page.evaluate(() => {
    const th = document.querySelectorAll("#ase-grupo thead th")[10];
    return [th.textContent, th.getAttribute("aria-label")];
  }), ["T1", "Tarea inicial de la sesión 1"]);
  igual("con la nota de la primera vez, o escrito que no la contestó", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#ase-grupo tbody tr")).map((tr) => tr.children[10].textContent.replace(/\s+/g, " ").trim())),
    ["12/14", "—No lo contestó"]);
  igual("y arriba, cuántos la contestaron", await page.evaluate(() => document.querySelectorAll("#ase-grupo > p")[1].textContent),
    "Tareas iniciales: T1, 1 de 2 la contestó.");
  igual("cuánto vio de cada grabación se pide a la base, por taller", await page.evaluate(() => window.__grabaciones),
    [{ p_detalle: "Taller Formación Ajedrez del MEP" }]);
  igual("las grabaciones, en orden de la sesión y con su nombre para el lector de pantalla", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#ase-grupo thead th")).slice(11, 14).map((th) => [th.textContent, th.getAttribute("aria-label")])),
    [["▶ I", "Grabación de la Sesión I: cuánto la vio y cuántas preguntas acertó"],
     ["▶ II·1", "Grabación de la Sesión II, parte 1: cuánto la vio"], ["▶ II·2", "Grabación de la Sesión II, parte 2: cuánto la vio"]]);
  igual("las preguntas dentro del video se piden a la base, por taller", await page.evaluate(() => window.__preguntasVideo),
    [{ p_detalle: "Taller Formación Ajedrez del MEP" }]);
  igual("cuánto vio cada uno (el porcentaje de lo que hay que ver —sin los tramos sin clase— y el tiempo, y lo que no vio lo dice escrito) y, debajo, cuántas preguntas acertó", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#ase-grupo tbody tr")).map((tr) => Array.from(tr.children).slice(11, 14).map((c) => c.textContent.replace(/\s+/g, " ").trim()))),
    [["50 %1 h 36 min✓ 2/10, acertó 2 de 10 preguntas (contestó 3)", "<1 %45 s", "—No la vio"],
     ["—No la vio❓ 0/10, no contestó ninguna de sus 10 preguntas", "—No la vio", "25 %10 min"]]);
  igual("y arriba, cuántos empezaron a ver cada una y qué quiere decir lo de las preguntas", await page.evaluate(() => document.querySelectorAll("#ase-grupo > p")[2].textContent),
    "En las grabaciones (▶), cuánto vio cada uno aquí en la plataforma, sin contar lo que repitió, lo que adelantó ni los recesos y silencios (no se le exigen a nadie), y debajo cuántas de las preguntas del video acertó la primera vez (✓ 8/10). Sesión I: 1 de 2 empezó a verla; Sesión II, parte 1: 1 de 2; Sesión II, parte 2: 1 de 2.");
  igual("el diagnóstico del curso va al final, con su nombre para el lector de pantalla", await page.evaluate(() => {
    const th = [...document.querySelectorAll("#ase-grupo thead th")].pop();
    return [th.textContent, th.getAttribute("aria-label")];
  }), ["Diag.", "Diagnóstico del curso: aciertos de la última vez, de 30, y las clases que le conviene repasar"]);
  igual("la última vez de cada uno, cuántas veces y qué clases repasar; quien no lo hizo, escrito", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#ase-grupo tbody tr")).map((tr) => [...tr.children].pop().textContent.replace(/\s+/g, " ").trim())),
    ["22/3020 nov · 2 vecesRepasar C3, C5", "—No lo ha hecho"]);
  igual("y arriba, cuántos lo hicieron y dónde falla más el grupo", await page.evaluate(() =>
    [...document.querySelectorAll("#ase-grupo > p")].map((p) => p.textContent).find((t) => t.startsWith("Diagnóstico del curso"))),
    "Diagnóstico del curso (Diag.): 1 de 2 lo hizo. Se muestra la última vez de cada uno, de 30, y las clases donde acertó 3 o menos de 5 (C1 a C6). Promedio del grupo: 22,0 de 30. Donde más falla: clase 3 (2,0 de 5) y clase 5 (3,0 de 5).");
  igual("el nombre ajeno no se ejecuta", await page.evaluate(() => !window.__xss), true);
  igual("sin cuestionario no hay nada que mandar", await page.evaluate(() =>
    !document.querySelector("#ase-lista article:nth-child(2) a[href^='tareas.html']")), true);
  igual("el de la sesión 2 dice que falta", await page.evaluate(() =>
    /Kahoot: por preparar/.test(document.querySelector("#ase-lista article:nth-child(2)").textContent)), true);
  igual("los archivos de la sesión 2, del curso", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#ase-lista article:nth-child(2) a[href^='cursos/']")).map((a) => a.getAttribute("href"))),
    ["cursos/recursos/formacion-ajedrez/02-reglas-de-competicion-material.pdf", "cursos/recursos/formacion-ajedrez/02-reglas-de-competicion.pptx",
     "cursos/recursos/formacion-ajedrez/02-reglas-de-competicion-ejercicios.pdf"]);
  igual("la sesión 7 (presencial) no tiene presentación", await page.evaluate(() =>
    !document.querySelector("#ase-lista article:nth-child(7) button[aria-label^='Ver la presentación']")), true);

  // El estado se guarda en la base y se pinta lo que quedó.
  await page.selectOption("#ase-2-estado", "lista");
  await page.waitForFunction(() => /2 de 7/.test(document.getElementById("ase-resumen").textContent), null, { timeout: 5000 });
  igual("marcar lista la sesión 2 la guarda con su curso y su número", await page.evaluate(() => window.__upserts.slice(-1)[0]),
    { tabla: "preparacion_sesiones", fila: { curso: "formacion-ajedrez", sesion: 2, estado: "lista", nota: "" } });
  igual("y el resumen pasa a la siguiente", await page.textContent("#ase-resumen"), "2 de 7 sesiones listas. La que sigue: Sesión 3.");
  await page.fill("#ase-3-nota", "  Falta el Kahoot  ");
  await page.click("button[aria-label='Guardar la nota de la sesión 3']");
  await page.waitForFunction(() => (window.__upserts || []).length === 2, null, { timeout: 5000 });
  igual("la nota se guarda sin espacios de más, con el estado que tenía", await page.evaluate(() => window.__upserts[1].fila),
    { curso: "formacion-ajedrez", sesion: 3, estado: "preparacion", nota: "Falta el Kahoot" });

  // La presentación, acá mismo: la vista previa con la primera diapositiva.
  await page.click("#ase-lista button[aria-label='Ver la presentación de la sesión 3']");
  await page.waitForFunction(() => Array.from(document.querySelectorAll("img")).some((i) => i.checkVisibility() && /^blob:|01\.webp$/.test(i.getAttribute("src") || "") && i.naturalWidth > 0), null, { timeout: 8000 });
  igual("la presentación se abre en la vista previa, desde la primera", true, true);
  await page.keyboard.press("Escape");

  // Los ejercicios de una sesión (sesiones.json → ejercicios): solo en la suya.
  igual("la sesión 1 ofrece el ejercicio del tablero mal colocado, y la 2 ninguno", await page.evaluate(() =>
    [1, 2].map((k) => Array.from(document.querySelectorAll("#ase-lista article:nth-child(" + k + ") button")).filter((b) => /^🧩/.test(b.textContent)).map((b) => b.textContent))),
    [["🧩 Ejercicio del tablero mal colocado"], []]);
  await page.click("#ase-lista article:nth-child(1) button[aria-label^='Ver la presentación del ejercicio']");
  await page.waitForFunction(() => Array.from(document.querySelectorAll("img")).some((i) => i.checkVisibility() && /ejercicio-tablero\/01\.webp$/.test(i.getAttribute("src") || "") && i.naturalWidth > 0), null, { timeout: 8000 });
  igual("y se abre en la vista previa, con sus láminas", true, true);
  await page.keyboard.press("Escape");

  // Con quién lo compartes: el bloque de Materiales, con este curso.
  await page.waitForSelector("#mat-formacion-ajedrez-buscar", { timeout: 5000 });
  igual("dice que por ahora solo lo tienes tú", await page.textContent("#ase-compartir [role=status]"), "Por ahora solo lo tienes tú.");
  await page.fill("#mat-formacion-ajedrez-buscar", "karina");
  await page.click("#mat-formacion-ajedrez-resultados button");
  await page.waitForFunction(() => /1 persona/.test(document.querySelector("#ase-compartir [role=status]").textContent), null, { timeout: 5000 });
  igual("compartir pide a la base ESTE curso", await page.evaluate(() => window.__compartidos.slice(-1)[0]),
    { p_producto: "formacion-ajedrez", p_persona: "u-profe", p_academia: null, p_todos: false, p_compartir: true });
  if (process.env.CAPTURAS) await page.screenshot({ path: path.join(process.env.CAPTURAS, "admin-asesores.png"), fullPage: true });
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

async function pruebaPdfs(browser) {
  console.log("\n=== Archivos: explorador por carpetas y vista previa ===");
  const todo = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "archivos.json"), "utf8"));
  const catalogo = todo.pdf;
  const rutasDe = (f) => f.cursos
    ? f.material.concat(f.sueltos, ...f.cursos.map((c) => c.lecciones.flatMap((l) => l.archivos).concat(c.otros))).map((a) => a.ruta)
    : f.grupos.flatMap((g) => g.archivos).map((a) => a.ruta);
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN, { acceptDownloads: true });
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await irA(page, "archivos");
  await page.waitForSelector("#arch-contenido-pdf .arch-fila", { timeout: 10000 });

  igual("seis fichas, cada una con cuántos tiene, y se abre en PDF", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#arch-fichas [role=tab]")).map((b) => b.textContent.trim() + (b.getAttribute("aria-selected") === "true" ? " *" : ""))),
    ["📕 PDF (" + catalogo.total + ") *", "📝 Word (" + todo.word.total + ")", "📊 Excel (" + todo.excel.total + ")", "📽️ Presentaciones (" + todo.presentaciones.total + ")", "♿ Versiones accesibles (" + todo.accesibles.total + ")", "🖼️ Imágenes (" + todo.imagenes.total + ")"]);
  igual("solo se ve la ficha de PDF", await page.evaluate(() =>
    ["pdf", "word", "excel", "presentaciones", "accesibles", "imagenes"].filter((t) => document.getElementById("arch-panel-" + t).checkVisibility())), ["pdf"]);

  // Las carpetas: los libros, los cursos por nivel en el orden del catálogo, lo suelto.
  const lado = await page.evaluate(() => Array.from(document.querySelectorAll("#arch-carpetas-pdf > p")).map((p) => [p.textContent,
    Array.from(p.nextElementSibling.querySelectorAll(".arch-carpeta")).map((b) => b.firstElementChild.textContent)]));
  igual("primero los libros, uno por carpeta", lado[0], ["Libros y material", [...new Set(catalogo.material.map((a) => a.libro))]]);
  igual("después los cursos, por nivel y en el orden del catálogo",
    lado.filter(([g]) => /^Cursos · /.test(g)).flatMap(([, cs]) => cs), catalogo.cursos.map((c) => c.titulo));
  igual("y al final lo suelto", lado[lado.length - 1][0], "Otros");
  igual("cada carpeta dice cuántos trae, y entre todas suman todos los PDF", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#arch-carpetas-pdf .arch-carpeta")).reduce((s, b) => s + Number(b.lastElementChild.textContent), 0)), catalogo.total);
  igual("la primera carpeta viene elegida, marcada y dicha", await page.evaluate(() => {
    const b = document.querySelector("#arch-carpetas-pdf [aria-current='true']");
    return [b && b.firstElementChild.textContent, document.querySelector("#arch-contenido-pdf h3").textContent];
  }), [catalogo.material[0].libro, catalogo.material[0].libro]);

  // Un curso: sus lecciones, cada una con su material y sus ejercicios.
  const curso0 = catalogo.cursos[0];
  await clic(page, "#arch-carpetas-pdf .arch-carpeta[data-carpeta='curso-" + curso0.slug + "']");
  const vistoCurso = await page.evaluate(() => {
    const c = document.getElementById("arch-contenido-pdf");
    const b = c.querySelector(".arch-bloque");
    return [c.querySelector("h3").textContent, document.activeElement === c.querySelector("h3"),
      b.querySelector("h4").textContent, Array.from(b.querySelectorAll(".arch-fila p:first-child")).map((p) => p.textContent),
      c.querySelectorAll(".arch-fila").length];
  });
  igual("elegir un curso lo muestra lección por lección, con el foco en su título", vistoCurso,
    [curso0.titulo, true, "1. " + curso0.lecciones[0].titulo, ["Material de estudio", "Ejercicios"],
      curso0.lecciones.reduce((s, l) => s + l.archivos.length, 0) + curso0.otros.length]);
  igual("en el celular, el mismo explorador es un selector de carpeta", await page.evaluate(() =>
    [document.getElementById("arch-carpeta-pdf").checkVisibility(), document.getElementById("arch-carpetas-pdf").checkVisibility()]), [false, true]);

  // Buscar busca en TODA la ficha, sin tildes ni mayúsculas.
  await page.fill("#arch-buscar-pdf", "LUCENA");
  const conLucena = await page.evaluate(() => Array.from(document.querySelectorAll("#arch-contenido-pdf .arch-fila")).filter((f) => f.checkVisibility()).map((f) => f.dataset.ruta));
  igual("buscar encuentra en todas las carpetas, no solo en la elegida",
    conLucena.length > 0 && conLucena.every((r) => /lucena/.test(r)) && conLucena.some((r) => !r.includes(curso0.slug)), true);
  await page.fill("#arch-buscar-pdf", "zzzz no existe");
  igual("si nada coincide, se dice", await page.locator("#arch-contenido-pdf .arch-vacio").isVisible(), true);
  await page.fill("#arch-buscar-pdf", "");
  await page.selectOption("#arch-filtro-pdf", "ejercicios");
  igual("«Solo ejercicios» deja solo ejercicios en la carpeta", await page.evaluate(() => {
    const v = Array.from(document.querySelectorAll("#arch-contenido-pdf .arch-fila")).filter((f) => f.checkVisibility());
    return v.length > 0 && v.every((f) => f.dataset.tipo === "ejercicios");
  }), true);
  await page.selectOption("#arch-filtro-pdf", "todos");

  // Todos los PDF se alcanzan recorriendo las carpetas.
  const vistos = new Set();
  for (const id of await page.evaluate(() => Array.from(document.querySelectorAll("#arch-carpetas-pdf .arch-carpeta")).map((b) => b.dataset.carpeta))) {
    await clic(page, "#arch-carpetas-pdf .arch-carpeta[data-carpeta='" + id + "']");
    (await page.evaluate(() => Array.from(document.querySelectorAll("#arch-contenido-pdf .arch-fila")).map((f) => f.dataset.ruta))).forEach((r) => vistos.add(r));
  }
  igual("recorriendo las carpetas están todos los PDF, cada uno una vez", [vistos.size, rutasDe(catalogo).every((r) => vistos.has(r))], [catalogo.total, true]);
  igual("el enlace de cada PDF existe en el sitio", await page.evaluate(async (rutas) => {
    const malos = [];
    for (const r of rutas) { const x = await fetch(r, { method: "HEAD" }); if (!x.ok) malos.push(r + " " + x.status); }
    return malos;
  }, [...vistos].filter((_, i) => i % 37 === 0)), []);

  // «Bajar los N» de una carpeta baja esos N.
  await clic(page, "#arch-carpetas-pdf .arch-carpeta[data-carpeta='curso-" + curso0.slug + "']");
  const bajados = [];
  page.on("download", (d) => bajados.push(d.suggestedFilename()));
  await clic(page, "#arch-contenido-pdf [data-bajar-grupo]");
  await page.waitForFunction(() => /^Listo/.test(document.querySelector("#arch-contenido-pdf [role=status]").textContent), null, { timeout: 40000 });
  igual("«Bajar los N» de un curso baja esos N", bajados.slice().sort(),
    curso0.lecciones.flatMap((l) => l.archivos).concat(curso0.otros).map((a) => a.ruta.split("/").pop()).sort());
  if (process.env.CAPTURAS) await page.screenshot({ path: path.join(process.env.CAPTURAS, "admin-pdf.png"), fullPage: true });

  // La vista previa de un PDF: en su marco, sin salir de la página.
  await clic(page, "#arch-contenido-pdf .arch-fila [data-vista]");
  await page.waitForSelector("#vista-previa[open] iframe", { timeout: 5000 });
  const vp = await page.evaluate(() => {
    const d = document.getElementById("vista-previa");
    return [d.matches(":modal"), document.getElementById("vista-previa-titulo").textContent,
      d.querySelector("iframe").getAttribute("src"), document.getElementById("vista-previa-abrir").checkVisibility(),
      document.getElementById("vista-previa-anterior").disabled, document.activeElement.id];
  });
  const primero = curso0.lecciones[0].archivos[0];
  igual("👁 abre la vista previa encima de la página, con el PDF en su marco", vp,
    [true, "Material de estudio — " + curso0.titulo + " › 1. " + curso0.lecciones[0].titulo, primero.ruta + "#view=FitH", true, true, "vista-previa-cerrar"]);
  await page.click("#vista-previa-siguiente");
  igual("«Siguiente» pasa al siguiente archivo de la lista", await page.evaluate(() => document.querySelector("#vista-previa iframe").getAttribute("src")),
    curso0.lecciones[0].archivos[1].ruta + "#view=FitH");
  await page.keyboard.press("Escape");
  // Con Esc el navegador cierra solo y el «close» llega un momento después:
  // ahí se limpia el visor y el foco vuelve al botón. Se espera a que pase,
  // si no ese foco tardío le quita el foco a la ficha de abajo (pasó en el CI).
  await page.waitForFunction(() => !document.querySelector("#vista-previa iframe"), null, { timeout: 5000 }).catch(() => {});
  igual("Esc la cierra y el foco vuelve al botón que la abrió", await page.evaluate(() =>
    [document.getElementById("vista-previa").open, document.activeElement.hasAttribute("data-vista")]), [false, true]);

  // Word: con la flecha del teclado, como cualquier grupo de pestañas.
  await page.focus("#arch-ficha-pdf");
  await page.keyboard.press("ArrowRight");
  igual("la flecha pasa a Word, con el foco y solo esa ficha a la vista", await page.evaluate(() => [
    document.activeElement.id, document.getElementById("arch-ficha-word").getAttribute("aria-selected"),
    ["pdf", "word", "excel", "presentaciones", "accesibles", "imagenes"].filter((t) => document.getElementById("arch-panel-" + t).checkVisibility())]),
    ["arch-ficha-word", "true", ["word"]]);
  /* Una carpeta a la vista por vez (los formularios de los JDN, los
     programas de estudio…): se recorren todas con su botón, como una persona. */
  const wordVistos = [];
  let wordBien = true;
  for (const id of await page.evaluate(() => Array.from(document.querySelectorAll("#arch-carpetas-word .arch-carpeta")).map((b) => b.dataset.carpeta))) {
    await page.click('#arch-carpetas-word .arch-carpeta[data-carpeta="' + id + '"]');
    const [rutas, bien] = await page.evaluate(() => {
      const filas = Array.from(document.querySelectorAll("#arch-contenido-word .arch-fila")).filter((f) => f.checkVisibility());
      return [filas.map((f) => f.dataset.ruta), filas.every((f) => f.querySelectorAll("a").length === 1 && f.querySelector("[data-vista]"))];
    });
    wordVistos.push(...rutas);
    wordBien = wordBien && bien;
  }
  igual("están todos los Word, por carpeta, con vista previa y para bajar (no «Abrir»)",
    [wordVistos.sort(), wordBien], [rutasDe(todo.word).sort(), true]);
  await page.click("#arch-carpetas-word .arch-carpeta");
  await clic(page, "#arch-contenido-word .arch-fila [data-vista]");
  await page.waitForSelector("#vista-previa[open] .vista-contenido p", { timeout: 10000 });
  igual("la vista previa del Word trae su texto (y nada del archivo se ejecuta)", await page.evaluate(() => {
    const c = document.querySelector("#vista-previa .vista-contenido");
    return [/CONSENTIMIENTO INFORMADO/.test(c.textContent), c.querySelectorAll("script, iframe").length, document.getElementById("vista-previa-abrir").checkVisibility()];
  }), [true, 0, false]);
  if (process.env.CAPTURAS) await page.screenshot({ path: path.join(process.env.CAPTURAS, "admin-word.png") });
  await clic(page, "#vista-previa-cerrar");

  await page.focus("#arch-ficha-word");
  await page.keyboard.press("ArrowRight");
  const excelTexto = await page.evaluate(() => document.getElementById("arch-panel-excel").checkVisibility() && document.getElementById("arch-lista-excel").textContent);
  igual("Excel: lo que hay, o se dice que todavía no hay ninguno",
    todo.excel.total ? (excelTexto.match(/\.xls/g) || []).length >= todo.excel.total : /Todavía no hay ningún Excel/.test(excelTexto), true);

  // Presentaciones: por curso y lección, y la vista previa diapositiva por diapositiva.
  await page.keyboard.press("ArrowRight");
  const pres = todo.presentaciones;
  const vistasPres = new Set();
  for (const id of await page.evaluate(() => Array.from(document.querySelectorAll("#arch-carpetas-presentaciones .arch-carpeta")).map((b) => b.dataset.carpeta))) {
    await clic(page, "#arch-carpetas-presentaciones .arch-carpeta[data-carpeta='" + id + "']");
    (await page.evaluate(() => Array.from(document.querySelectorAll("#arch-contenido-presentaciones .arch-fila")).map((f) => f.dataset.ruta))).forEach((r) => vistasPres.add(r));
  }
  igual("Presentaciones: recorriendo las carpetas están todas, una vez", [vistasPres.size, rutasDe(pres).every((r) => vistasPres.has(r))], [pres.total, true]);
  igual("por curso, en el orden del catálogo", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#arch-carpetas-presentaciones .arch-carpeta")).map((b) => b.firstElementChild.textContent)),
    pres.cursos.map((c) => c.titulo));
  // La presentación de una lección con imágenes (los diagramas del curso).
  const mapa = pres.cursos.find((c) => c.slug === "el-mapa-de-los-finales");
  await clic(page, "#arch-carpetas-presentaciones .arch-carpeta[data-carpeta='curso-el-mapa-de-los-finales']");
  await clic(page, "#arch-contenido-presentaciones .arch-fila [data-vista]");
  await page.waitForSelector("#vista-previa[open] .vista-diapositiva", { timeout: 15000 });
  const rutaPres = mapa.lecciones[0].archivos[0].ruta;
  const zip = fs.readFileSync(path.join(__dirname, "..", rutaPres)).toString("latin1");
  const enArchivo = new Set(zip.match(/ppt\/slides\/slide\d+\.xml/g)).size;
  const diap = await page.evaluate(() => {
    const d = Array.from(document.querySelectorAll("#vista-previa .vista-diapositiva"));
    return [d.length, d[0].getAttribute("aria-label"), document.querySelector("#vista-previa .vista-contenido").textContent.includes("Contenido"),
      document.querySelectorAll("#vista-previa .vista-diapositiva img[src^='blob:']").length > 0,
      Array.from(document.querySelectorAll("#vista-previa .vista-diapositiva img")).every((i) => i.complete && i.naturalWidth > 0)];
  });
  igual("la presentación se ve diapositiva por diapositiva, con su texto y sus imágenes", diap,
    [enArchivo, "Diapositiva 1 de " + enArchivo, true, true, true]);
  if (process.env.CAPTURAS) await page.screenshot({ path: path.join(process.env.CAPTURAS, "admin-presentaciones.png") });
  if (process.env.CAPTURAS) await page.locator("#vista-previa .vista-diapositiva:has(img)").first().screenshot({ path: path.join(process.env.CAPTURAS, "admin-diapositiva.png") });
  await clic(page, "#vista-previa-cerrar");
  // El evento «close» llega un momento después de cerrar.
  await page.waitForFunction(() => !document.querySelector("#vista-previa img"), null, { timeout: 3000 }).catch(() => {});
  igual("al cerrar, las imágenes se sueltan (no quedan en memoria)", await page.evaluate(() =>
    document.querySelectorAll("#vista-previa img").length), 0);

  // Las versiones accesibles: por curso y lección, y se ven en un marco sin sus programas.
  await page.focus("#arch-ficha-presentaciones");
  await page.keyboard.press("ArrowRight");
  const acc = todo.accesibles;
  const vistasAcc = new Set();
  for (const id of await page.evaluate(() => Array.from(document.querySelectorAll("#arch-carpetas-accesibles .arch-carpeta")).map((b) => b.dataset.carpeta))) {
    await clic(page, "#arch-carpetas-accesibles .arch-carpeta[data-carpeta='" + id + "']");
    (await page.evaluate(() => Array.from(document.querySelectorAll("#arch-contenido-accesibles .arch-fila")).map((f) => f.dataset.ruta))).forEach((r) => vistasAcc.add(r));
  }
  igual("Versiones accesibles: recorriendo las carpetas están todas, una vez", [vistasAcc.size, rutasDe(acc).every((r) => vistasAcc.has(r))], [acc.total, true]);
  igual("con su nombre del <title>, sin repetir «versión accesible»", await page.evaluate(() => {
    document.querySelector("#arch-carpetas-accesibles .arch-carpeta").click();
    return document.querySelector("#arch-contenido-accesibles .arch-fila p").textContent;
  }), acc.material[0].titulo);
  await clic(page, "#arch-contenido-accesibles .arch-fila [data-vista]");
  await page.waitForSelector("#vista-previa[open] iframe", { timeout: 5000 });
  igual("la vista previa la muestra en un marco sin programas, y se puede abrir aparte", await page.evaluate(() => {
    const f = document.querySelector("#vista-previa iframe");
    return [f.getAttribute("src"), f.getAttribute("sandbox"), document.getElementById("vista-previa-abrir").checkVisibility(),
      document.querySelector("#arch-contenido-accesibles .arch-fila a[target='_blank']") !== null];
  }), [acc.material[0].ruta, "allow-same-origin allow-popups", true, true]);
  await clic(page, "#vista-previa-cerrar");

  // Las imágenes: por carpeta, cada una con su miniatura, y se ven enteras.
  await page.focus("#arch-ficha-accesibles");
  await page.keyboard.press("ArrowRight");
  const imgs = todo.imagenes;
  igual("Imágenes: las carpetas en su orden y agrupadas", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#arch-carpetas-imagenes > p")).map((p) => [p.textContent,
      Array.from(p.nextElementSibling.querySelectorAll(".arch-carpeta")).map((b) => b.firstElementChild.textContent)])),
    [...new Set(imgs.grupos.map((g) => g.grupo))].map((gr) => [gr, imgs.grupos.filter((g) => g.grupo === gr).map((g) => g.titulo)]));
  const vistasImg = new Set();
  for (const id of await page.evaluate(() => Array.from(document.querySelectorAll("#arch-carpetas-imagenes .arch-carpeta")).map((b) => b.dataset.carpeta))) {
    await clic(page, "#arch-carpetas-imagenes .arch-carpeta[data-carpeta='" + id + "']");
    (await page.evaluate(() => Array.from(document.querySelectorAll("#arch-contenido-imagenes .arch-fila")).map((f) => f.dataset.ruta))).forEach((r) => vistasImg.add(r));
  }
  igual("recorriendo las carpetas están todas, una vez", [vistasImg.size, rutasDe(imgs).every((r) => vistasImg.has(r))], [imgs.total, true]);
  igual("nada de lo que no se publica (img/redes)", [...vistasImg].some((r) => r.startsWith("img/redes/")), false);
  await clic(page, "#arch-carpetas-imagenes .arch-carpeta[data-carpeta='carpeta-" + imgs.grupos.findIndex((g) => g.carpeta === "img/cursos") + "']");
  await page.waitForFunction(() => {
    const m = document.querySelector("#arch-contenido-imagenes .arch-mini");
    return m && m.complete && m.naturalWidth > 0;
  }, null, { timeout: 5000 });
  igual("cada fila con su miniatura (sin repetir el nombre al lector) y se puede abrir aparte", await page.evaluate(() => {
    const f = document.querySelector("#arch-contenido-imagenes .arch-fila");
    const m = f.querySelector(".arch-mini");
    return [m.getAttribute("src") === f.dataset.ruta, m.getAttribute("alt"), m.loading, f.querySelector("a[target='_blank']") !== null];
  }), [true, "", "lazy", true]);
  if (process.env.CAPTURAS) await page.screenshot({ path: path.join(process.env.CAPTURAS, "admin-imagenes.png") });
  await clic(page, "#arch-contenido-imagenes .arch-fila [data-vista]");
  await page.waitForSelector("#vista-previa[open] img", { timeout: 5000 });
  await page.waitForFunction(() => { const i = document.querySelector("#vista-previa img"); return i.complete && i.naturalWidth > 0; }, null, { timeout: 5000 });
  const cursoImg = imgs.grupos.find((g) => g.carpeta === "img/cursos").archivos[0];
  igual("la vista previa la muestra entera, con su nombre como texto alternativo", await page.evaluate(() => {
    const i = document.querySelector("#vista-previa img");
    return [i.getAttribute("src"), i.getAttribute("alt").startsWith("Portada: "), document.getElementById("vista-previa-abrir").checkVisibility()];
  }), [cursoImg.ruta, true, true]);
  await clic(page, "#vista-previa-cerrar");

  await page.focus("#arch-ficha-imagenes");
  await page.keyboard.press("ArrowRight");
  igual("y desde la última, la flecha vuelve a PDF", await page.evaluate(() => document.activeElement.id), "arch-ficha-pdf");

  // El Excel (hoy no hay ninguno en el sitio): uno de prueba, con su hoja.
  await page.evaluate(async () => {
    // Un .xlsx mínimo armado con la compresión «stored» (método 0).
    const archivos = {
      "xl/workbook.xml": '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Notas" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      "xl/sharedStrings.xml": '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Alumno</t></si><si><t>&lt;b&gt;Ana&lt;/b&gt;</t></si></sst>',
      "xl/worksheets/sheet1.xml": '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Puntos</t></is></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>42</v></c></row></sheetData></worksheet>',
    };
    const enc = new TextEncoder();
    const partes = [], central = [];
    let off = 0;
    const u16 = (n) => [n & 255, (n >> 8) & 255], u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
    for (const [nombre, texto] of Object.entries(archivos)) {
      const n = enc.encode(nombre), d = enc.encode(texto);
      const loc = [...u32(0x04034b50), ...u16(20), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(d.length), ...u32(d.length), ...u16(n.length), 0, 0];
      partes.push(new Uint8Array(loc), n, d);
      central.push(new Uint8Array([...u32(0x02014b50), 20, 0, ...u16(20), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(d.length), ...u32(d.length), ...u16(n.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off)]), n);
      off += loc.length + n.length + d.length;
    }
    const tamCentral = central.reduce((s, x) => s + x.length, 0);
    const fin = new Uint8Array([...u32(0x06054b50), 0, 0, 0, 0, ...u16(4), ...u16(4), ...u32(tamCentral), ...u32(off), 0, 0]);
    const url = URL.createObjectURL(new Blob([...partes, ...central, fin]));
    window.VistaPrevia.abrir([{ ruta: url, ext: "xlsx", titulo: "Notas de prueba" }], 0);
  });
  // 15 s y no 5: en el CI, con cuatro tandas a la vez, armar la vista del Excel
  // a veces pasó de 5 s sin que nada estuviera roto (PR #765).
  await page.waitForFunction(() => document.querySelector("#vista-previa .vista-contenido table, #vista-previa-cuerpo a[download]"), null, { timeout: 15000 });
  igual("un Excel se ve con sus hojas y celdas, y el texto va como texto", await page.evaluate(() => {
    const t = document.querySelector("#vista-previa .vista-contenido table");
    return t ? [document.querySelector("#vista-previa .vista-contenido h3").textContent,
      Array.from(t.querySelectorAll("tr")).map((tr) => Array.from(tr.children).map((td) => td.textContent)), t.querySelectorAll("b").length] : "sin tabla";
  }), ["Hoja: Notas", [["Alumno", "Puntos"], ["<b>Ana</b>", "42"]], 0]);
  await clic(page, "#vista-previa-cerrar");
  // Cerrar y abrir otro archivo en el mismo instante: el «close» del cierre
  // llega después y no puede vaciar la vista nueva (dejaba «Abriendo el
  // archivo…» para siempre; así falló el CI del PR #765).
  igual("cerrar y abrir otro enseguida no deja la vista vacía", await page.evaluate(async () => {
    const svg = URL.createObjectURL(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'], { type: "image/svg+xml" }));
    window.VistaPrevia.abrir([{ ruta: svg, ext: "svg", titulo: "uno" }], 0);
    document.getElementById("vista-previa-cerrar").click();
    window.VistaPrevia.abrir([{ ruta: svg, ext: "svg", titulo: "dos" }], 0);
    await new Promise((r) => setTimeout(r, 300));
    return [document.getElementById("vista-previa").open, !!document.querySelector("#vista-previa img")];
  }), [true, true]);
  await clic(page, "#vista-previa-cerrar");
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* ============ admin.html · los proyectos: una ficha por grupo y su profesor ============ */

async function pruebaProyectos(browser) {
  console.log("\n=== Proyectos: una ficha por grupo y a quién se le asigna ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN);
  await page.goto(BASE + "/admin.html#proyectos", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await page.waitForSelector("#proy-lista article", { timeout: 10000 });
  const fichas = () => page.evaluate(() => Array.from(document.querySelectorAll("#proy-lista article")).filter((a) => a.checkVisibility()).map((a) => ({
    nombre: a.querySelector("h4").textContent,
    lineas: Array.from(a.querySelectorAll("li")).map((li) => li.textContent.trim()),
    proxima: Array.from(a.querySelectorAll("p")).map((p) => p.textContent).find((t) => /Próxima clase|Ya se dieron/.test(t)) || "",
    elegido: a.querySelector("select").selectedOptions[0].textContent,
    estado: a.querySelector("[role=status]").textContent,
    enlace: a.querySelector("a[href^='proyecto.html']").getAttribute("href"),
  })));
  const f = await fichas();
  igual("el proyecto con su nombre", await page.evaluate(() => document.querySelector("#proy-lista h3").textContent), "Campeones Colegiales 2026");
  igual("una ficha por grupo, en su orden, y el nombre con HTML va como texto", f.map((x) => x.nombre), ["Finales", "<b>Aperturas</b>"]);
  igual("el HTML de un nombre no crea nodos", await page.evaluate(() => document.querySelectorAll("#proy-lista b").length), 0);
  igual("cada ficha dice lo que trae (y el emoji no se lee)", f[0].lineas, [
    "📚 3 clases de 2 horas, con su paso a paso y los ejercicios en orden", "🎉 Un momento divertido en cada clase",
    "📨 2 tareas semanales listas para mandar", "📝 1 clase de evaluación"]);
  igual("los emojis van escondidos del lector de pantalla", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#proy-lista li > span:first-child")).every((s) => s.getAttribute("aria-hidden") === "true")), true);
  igual("la próxima clase es la primera que no ha pasado (en hora de Costa Rica)", /^Próxima clase: .* · Rey y peón$/.test(f[0].proxima), true);
  igual("quién lo tiene asignado, en el selector y escrito", [f[0].elegido, f[0].estado, f[1].elegido, f[1].estado],
    ["Karina Rojas", "Asignado a Karina Rojas", "Sin asignar", "Sin profesor asignado"]);
  igual("el selector ofrece solo profesores (no alumnos ni administración)", await page.evaluate(() =>
    Array.from(document.querySelectorAll("#proy-lista article")[1].querySelectorAll("option")).map((o) => o.textContent)), ["Sin asignar", "Karina Rojas"]);
  igual("y cada ficha abre su grupo", f.map((x) => x.enlace), ["proyecto.html?grupo=g-1", "proyecto.html?grupo=g-2"]);

  const segunda = page.locator("#proy-lista article").nth(1);
  await segunda.locator("select").selectOption("u-profe");
  await segunda.getByRole("button", { name: "Asignar" }).click();
  await page.waitForFunction(() => /Asignado a Karina Rojas/.test(document.querySelectorAll("#proy-lista [role=status]")[1].textContent), null, { timeout: 5000 });
  igual("asignar le pide a la base ESE grupo y ESE profesor", await page.evaluate(() => window.__asignaciones), [{ p_grupo: "g-2", p_profesor: "u-profe" }]);
  await segunda.locator("select").selectOption("");
  await segunda.getByRole("button", { name: "Asignar" }).click();
  await page.waitForFunction(() => /Sin profesor/.test(document.querySelectorAll("#proy-lista [role=status]")[1].textContent), null, { timeout: 5000 });
  igual("y quitarlo manda null", await page.evaluate(() => window.__asignaciones.pop()), { p_grupo: "g-2", p_profesor: null });
  igual("las tablas se piden con su tope (PostgREST corta a ~1000 sin avisar)", await page.evaluate(() =>
    window.__consultas.filter((c) => /^proyecto/.test(c.tabla)).every((c) => c.range)), true);
  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* ====================== admin.html · las cuentas ====================== */

async function pruebaFichasDeGrupo(browser) {
  console.log("\n=== Las fichas de grupo (lo primero que se ve) ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN);
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });

  // LO QUE MÁS IMPORTA: las cuentas se piden de mil en mil. PostgREST corta a
  // las mil filas sin dar ningún error.
  const rangos = await page.evaluate(() =>
    window.__consultas.filter((c) => c.tabla === "profiles" && c.range).map((c) => c.range));
  igual("las 1205 cuentas se piden de mil en mil, no de un solo pedido",
    rangos, [[0, 999], [1000, 1999]]);
  const rangosPT = await page.evaluate(() =>
    window.__consultas.filter((c) => c.tabla === "profile_teachers" && c.range).map((c) => c.range));
  igual("y los profesores de cada alumno, igual", rangosPT, [[0, 999], [1000, 1999]]);

  /* Y lo que se pidió: que la pantalla NO se sature. Con 1205 cuentas, lo
     primero que se ve son tres fichas, no mil doscientas filas. */
  igual("al entrar no se pinta ni una fila de cuenta",
    await page.evaluate(() => document.querySelectorAll("#users-body tr").length), "0");
  igual("el panel de cuentas arranca escondido",
    await page.evaluate(() => document.getElementById("users-panel").hidden), "true");

  const fichas = await page.evaluate(() =>
    Array.from(document.querySelectorAll("#grupos-fichas article")).map((f) => ({
      nombre: f.querySelector("h3").textContent,
      cuenta: f.querySelector("p").textContent,
      profesores: Array.from(f.querySelectorAll("span.rounded-full")).map((n) => n.textContent),
      tieneSelector: !!f.querySelector("select"),
      aviso: (f.textContent.match(/⚠️[^＋]*/) || [""])[0].trim(),
    })));
  igual("una ficha por grupo, y el equipo docente al final",
    fichas.map((f) => f.nombre), ["7B", "8A", "Profesores y administración"]);
  igual("cada una dice cuánta gente tiene",
    fichas.map((f) => f.cuenta), ["401 alumnos", "802 alumnos", "2 cuentas"]);
  igual("y qué profesores la llevan", fichas[1].profesores, ["Karina Rojas · 800"]);
  // Los tres sin profesor caen 1 en 7B y 2 en 8A: cada ficha avisa de LOS SUYOS,
  // que es lo que sirve para ir a arreglarlo.
  igual("los alumnos sin profesor se ven en la ficha de su propio grupo",
    [fichas[0].aviso, fichas[1].aviso],
    ["⚠️ 1 sin profesor asignado", "⚠️ 2 sin profesor asignado"]);
  igual("el equipo docente no lleva selector de profesor (a un profesor no se le asigna profesor)",
    fichas[2].tieneSelector, "false");

  /* Agregarle un profesor a TODO el grupo desde su ficha, que es la operación
     de todos los años ("todo 7° B también al profesor nuevo"). Va en modo
     "agregar": suma, no reemplaza — quitarle un profesor a alguien sin querer
     es el error caro acá. */
  // Las confirmaciones son de js/avisos.js: se aprietan como una persona.
  await page.evaluate(contestarAvisos);
  await irA(page, "cuentas");
  await page.selectOption("#grupos-fichas article:first-of-type select", PROFE.id);
  const lote = await esperarLlamada("assign_bulk");
  igual("la ficha manda a todo el grupo, no a una página de él", lote.target_ids.length, "401");
  igual("en modo «agregar», que suma y no reemplaza", lote.modo, "agregar");
  igual("y con el profesor elegido", lote.teacher_id, PROFE.id);
  igual("solo alumnos: a un profesor no se le asigna profesor",
    lote.target_ids.every((id) => id.startsWith("u-") && id !== "u-profe" && id !== "u-admin"), "true");

  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* ====================== admin.html · crear con usuario y contraseña ======================
   Quien administra crea la cuenta y se la da a la persona: sin correo. Lo que
   se rompe callado: que se mande el correo vacío (el servidor invitaría), que
   la fecha de cierre salga corrida un día, o que el aviso enseñe el usuario
   propuesto y no el que devolvió el servidor. */
async function pruebaCrearConUsuario(browser) {
  console.log("\n=== Crear cuenta con usuario y contraseña ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN);
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await irA(page, "crear");
  const ve = (id) => page.evaluate((i) => document.getElementById(i).checkVisibility(), id);

  igual("de entrada se invita por correo: el correo se ve y el usuario no",
    [await ve("create-email"), await ve("create-usuario"), await ve("create-clave")], [true, false, false]);
  await page.selectOption("#create-role", "profesor");
  igual("a un profesor no se le ofrece usuario ni fecha de cierre",
    [await ve("create-modo"), await ve("create-validez")], [false, false]);
  await page.selectOption("#create-role", "alumno");

  await page.selectOption("#create-modo", "usuario");
  igual("con «Usuario y contraseña» el correo se va y salen usuario y contraseña",
    [await ve("create-email"), await ve("create-usuario"), await ve("create-clave")], [false, true, true]);
  await page.fill("#create-name", "Sofía Muñoz Pérez");
  igual("propone el usuario con la regla del servidor",
    await page.getAttribute("#create-usuario", "placeholder"), "sofia.munoz");
  igual("el botón dice lo que hace", (await page.textContent("#create-btn")).trim(), "Crear la cuenta");
  await page.click("#create-clave-proponer");
  const clave = await page.inputValue("#create-clave");
  igual("«Proponer una fácil» deja una de 8 o más", clave.length >= 8, true);
  await page.fill("#create-usuario", "sofi.m");

  await page.selectOption("#create-validez", "fecha");
  igual("«Hasta una fecha» pide el día y para qué es",
    [await ve("create-hasta"), await ve("create-detalle")], [true, true]);
  await page.fill("#create-hasta", "2099-12-20");
  await page.dispatchEvent("#create-hasta", "change");
  igual("el resumen dice hasta qué día entra y desde cuándo no",
    /20 de diciembre de 2099 inclusive\. Desde el 21 de diciembre/.test(await page.textContent("#create-validez-resumen")), true);
  await page.fill("#create-detalle", "Taller de verano");

  llamadasDeAdmin.length = 0;
  await page.click("#create-btn");
  const llamada = await esperarLlamada("create");
  igual("manda usuario, contraseña, último día y para qué es, sin correo",
    [llamada.usuario, llamada.contrasena === clave, llamada.valida_hasta, llamada.detalle, "email" in llamada],
    ["sofi.m", true, "2099-12-20", "Taller de verano", false]);
  await page.waitForFunction(() => /Usuario:/.test(document.getElementById("create-msg").textContent), { timeout: 5000 });
  const aviso = await page.textContent("#create-msg");
  igual("el aviso enseña el usuario que devolvió el servidor, sin dominio, y la contraseña",
    [/Usuario: sofi\.m2(?!@)/.test(aviso), aviso.includes("Contraseña: " + clave), /No salió ningún correo/.test(aviso)], [true, true, true]);
  igual("y dice hasta cuándo entra", /último día que entra es el 20 de diciembre de 2099/.test(aviso), true);
  igual("el formulario queda limpio para la siguiente",
    [await page.inputValue("#create-clave"), await page.inputValue("#create-name"), await ve("create-detalle")], ["", "", false]);

  // Con 1 mes, el último día es el mismo día del mes que viene (o el último de ese mes).
  await page.selectOption("#create-validez", "m1");
  const esperado = await page.evaluate(() => {
    const [y, m, d] = HoraCR.hoy().split("-").map(Number);
    const fin = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(d, fin))).toISOString().slice(0, 10);
  });
  await page.selectOption("#create-modo", "correo");
  await page.fill("#create-email", "nueva@x.cr");
  await page.fill("#create-detalle", "Curso de un mes");
  llamadasDeAdmin.length = 0;
  await page.click("#create-btn");
  const conCorreo = await esperarLlamada("create");
  igual("por correo también lleva la fecha, y no lleva contraseña",
    [conCorreo.email, conCorreo.valida_hasta, "contrasena" in conCorreo], ["nueva@x.cr", esperado, false]);

  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

async function pruebaCuentasDeUnGrupo(browser) {
  console.log("\n=== Las cuentas de un grupo ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN);
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });

  const resumen = () => page.textContent("#users-summary");
  igual("de entrada, el resumen cuenta GRUPOS y no cuentas sueltas",
    (await resumen()).trim(), "1205 cuentas en 2 grupos. Abre uno para ver las suyas.");

  // Abrir 7B: 401 alumnos, de 50 en 50.
  await irA(page, "cuentas");
  await page.click("#grupos-fichas article:first-of-type button");
  await page.waitForFunction(() => !document.getElementById("users-panel").hidden, { timeout: 10000 });
  igual("se abre con su nombre a la vista", await page.textContent("#users-panel-title"), "7B");
  igual("y solo trae las suyas, de 50 en 50", (await resumen()).trim(), "Mostrando 50 de 401 cuentas.");
  igual("50 filas pintadas, no 401",
    await page.evaluate(() => document.querySelectorAll("#users-body .persona-abrir").length), "50");
  igual("las fichas se esconden mientras tanto",
    await page.evaluate(() => document.getElementById("grupos-fichas").hidden), "true");

  await page.click("#users-more");
  igual("«Ver más» trae otras 50", (await resumen()).trim(), "Mostrando 100 de 401 cuentas.");

  // Y se vuelve.
  await page.click("#volver-grupos");
  await page.waitForFunction(() => document.getElementById("users-panel").hidden, { timeout: 10000 });
  igual("«Volver a los grupos» devuelve a las fichas",
    await page.evaluate(() => document.getElementById("grupos-fichas").hidden), "false");

  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

async function pruebaBuscarEntreGrupos(browser) {
  console.log("\n=== Buscar, que manda sobre los grupos ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN);
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  const resumen = () => page.textContent("#users-summary");

  /* Buscar sin saber en qué grupo está alguien es justamente para lo que se
     busca: la búsqueda mira TODOS los grupos, aunque haya uno abierto. */
  await page.fill("#user-search", "ramirez");
  await page.waitForFunction(() => /1 cuenta/.test(document.getElementById("users-summary").textContent), { timeout: 10000 });
  igual("buscar «ramirez» encuentra a «Ana Ramírez» aunque no se sepa su grupo",
    await page.evaluate(() => document.querySelector("#users-body .persona-abrir").textContent), "Ana Ramírez");
  igual("y el panel se llama por lo que es",
    await page.textContent("#users-panel-title"), "Resultado de la búsqueda");

  await page.fill("#user-search", "");
  await page.waitForFunction(() => !document.getElementById("grupos-fichas").hidden, { timeout: 10000 });
  igual("al borrar la búsqueda se vuelve solo a las fichas",
    await page.evaluate(() => document.getElementById("users-panel").hidden), "true");

  /* El filtro de rol, y la opción que no es un rol.

     Es UNA sola profesora, no dos: desde que la cuenta master dejó de estar
     guardada como alumna y pasó a `role = 'admin'`, ya no cuenta ni como
     profesora ni como alumna en ninguna lista. Que acá se esperaran dos era
     justo el resto de antes. */
  await page.selectOption("#role-filter", "profesor");
  await page.waitForFunction(() => /1 cuenta/.test(document.getElementById("users-summary").textContent), { timeout: 10000 });
  bien("filtrar por «Profesores» deja 1: la cuenta master ya no cuenta como profesora");

  await page.selectOption("#role-filter", "sin-profesor");
  await page.waitForFunction(() => /3 cuentas/.test(document.getElementById("users-summary").textContent), { timeout: 10000 });
  bien("filtrar por «Sin profesor asignado» deja los 3 que no tienen — esos no salen en los informes de nadie");

  // El aviso de arriba los deja a la vista de un clic. Vive en la sección
  // «Profesores»: hay que ir a ella, y el botón tiene que traer de vuelta.
  await page.selectOption("#role-filter", "");
  await irA(page, "profesores");
  await page.click("#sin-profesor-aviso button");
  await page.waitForFunction(() => /3 cuentas/.test(document.getElementById("users-summary").textContent), { timeout: 10000 });
  igual("y el aviso de «alumnos sin profesor» los deja a la vista de un clic",
    await page.evaluate(() => document.getElementById("role-filter").value), "sin-profesor");

  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* El nombre cortado es con lo que empezó todo esto: se MIDE. Y la fila ya no
   es una pared de campos: dice quién es, y lo demás se cambia en su ficha. */
async function pruebaElNombreNoSeCorta(browser) {
  console.log("\n=== Que el nombre de la cuenta no se corte, y la fila sea liviana ===");
  const { page, ctx } = await abrir(browser, "/admin.html", ADMIN, { viewport: { width: 1280, height: 900 } });
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  // Hay que abrir un grupo: al entrar se ven las fichas, no las cuentas.
  await irA(page, "cuentas");
  await page.click("#grupos-fichas article:first-of-type button");
  await page.waitForFunction(() => document.querySelectorAll("#users-body .persona-abrir").length > 0, { timeout: 10000 });

  const medidas = await page.evaluate(() => {
    const nombre = document.querySelector("#users-body .persona-abrir");
    nombre.textContent = "María Fernanda Ramírez Quesada";
    return { ancho: nombre.getBoundingClientRect().width, cabe: nombre.scrollWidth <= nombre.clientWidth + 1 };
  });
  igual("un nombre largo se lee entero en la fila", medidas.cabe, "true");
  if (medidas.ancho < 180) mal("el nombre quedó en " + Math.round(medidas.ancho) + " px: muy angosto");
  else bien("el nombre mide " + Math.round(medidas.ancho) + " px");

  igual("el correo va en la MISMA celda que el nombre, debajo",
    await page.evaluate(() => !!document.querySelector("#users-body .persona-abrir").closest("td").querySelector(".persona-correo")), "true");
  igual("la fila tiene 7 columnas y ningún campo para editar: eso es de la ficha",
    await page.evaluate(() => {
      const fila = document.querySelector("#users-body .persona-abrir").closest("tr");
      return [fila.querySelectorAll("td").length, fila.querySelectorAll("input:not([type=checkbox]), select").length];
    }), [7, 0]);

  // En la ficha, el campo del nombre también cabe entero.
  await page.click("#users-body .persona-abrir");
  await page.waitForFunction(() => document.getElementById("ficha-persona").checkVisibility(), { timeout: 5000 });
  igual("y en la ficha, el campo del nombre lo muestra entero",
    await page.evaluate(() => {
      const campo = document.querySelector("#ficha-cuerpo input[aria-label^='Nombre de']");
      campo.value = "María Fernanda Ramírez Quesada";
      return campo.scrollWidth <= campo.clientWidth + 1;
    }), "true");

  await ctx.close();
}

/* ====================== admin.html · la ficha de cada persona ======================
   Todo lo de una persona se cambia en su ficha, al costado. Lo que se rompe
   callado: que la ficha mande a la Edge Function otra persona (la de la fila
   de al lado), que no se vea o no se pueda cerrar con el teclado, que el foco
   se escape detrás de ella, o que tras un cambio la lista siga diciendo lo
   viejo. */
async function pruebaFichaDePersona(browser) {
  console.log("\n=== La ficha de cada persona ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN, { viewport: { width: 1280, height: 900 } });
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await page.evaluate(contestarAvisos);
  await page.fill("#user-search", "ramirez");
  const nombre = page.locator('#users-body .persona-abrir[aria-label="Abrir la ficha de Ana Ramírez"]');
  await nombre.waitFor({ timeout: 10000 });
  igual("la ficha arranca cerrada", await page.evaluate(() => document.getElementById("ficha-persona").checkVisibility()), false);
  await nombre.click();
  await page.waitForFunction(() => document.getElementById("ficha-persona").checkVisibility(), { timeout: 5000 });
  igual("al hacer clic en el nombre se abre SU ficha, y el foco va a su título",
    await page.evaluate(() => [document.getElementById("ficha-titulo").textContent, document.activeElement.id]), ["Ana Ramírez", "ficha-titulo"]);
  igual("es un diálogo con nombre",
    await page.evaluate(() => { const f = document.getElementById("ficha-persona"); return [f.getAttribute("role"), f.getAttribute("aria-modal"), document.getElementById(f.getAttribute("aria-labelledby")).textContent]; }),
    ["dialog", "true", "Ana Ramírez"]);
  igual("trae todo lo suyo en bloques",
    await page.evaluate(() => Array.from(document.querySelectorAll("#ficha-cuerpo h3")).map((h) => h.textContent)),
    ["Sus datos", "Rol y a cargo", "Cómo entra", "De vez en cuando"]);
  igual("con nombre, correo, grupo, visión, rol y sus profesores",
    await page.evaluate(() => ["input[aria-label^='Nombre de']", "a[href^='mailto:']", "input[aria-label^='Grupo de']", "select[aria-label^='Visión de']",
      "select[aria-label^='Rol de']", "button[aria-label='Quitar a Karina Rojas']"].map((s) => !!document.querySelector("#ficha-cuerpo " + s))), [true, true, true, true, true, true]);
  igual("y el atajo a su informe",
    await page.getAttribute("#ficha-cuerpo a[href^='informes.html']", "href"), "informes.html?alumno=u-7");

  // Cambiar el nombre: va a la Edge Function con ESTA persona, y la lista se entera.
  llamadasDeAdmin.length = 0;
  await page.fill("#ficha-cuerpo input[aria-label^='Nombre de']", "Ana Ramírez Mora");
  await page.press("#ficha-cuerpo input[aria-label^='Nombre de']", "Tab");
  const cambio = await esperarLlamada("update");
  igual("el nombre se guarda para esta persona", [cambio.target_id, cambio.full_name], ["u-7", "Ana Ramírez Mora"]);
  await page.waitForFunction(() => /Ana Ramírez Mora/.test(document.getElementById("users-body").textContent), { timeout: 5000 });
  bien("la fila de la lista dice el nombre nuevo");

  // Quitarle su profesora y volver a ponérsela: la lista completa
  // (set_teachers) para ESTA persona, y la fila de atrás lo dice.
  llamadasDeAdmin.length = 0;
  await page.click("#ficha-cuerpo button[aria-label='Quitar a Karina Rojas']");
  const sinProfe = await esperarLlamada("set_teachers");
  igual("quitar un profesor manda la lista sin él", [sinProfe.target_id, sinProfe.teacher_ids], ["u-7", []]);
  await page.waitForFunction(() => /Sin profesor/.test(document.querySelector('#users-body tr[data-persona="u-7"]').textContent), { timeout: 5000 });
  bien("la fila dice «Sin profesor»");
  llamadasDeAdmin.length = 0;
  await page.selectOption("#ficha-cuerpo select[aria-label^='Agregar un profesor a']", PROFE.id);
  const profes = await esperarLlamada("set_teachers");
  igual("sumar un profesor manda la lista con el nuevo", [profes.target_id, profes.teacher_ids], ["u-7", ["u-profe"]]);
  await page.waitForFunction(() => /Karina Rojas/.test(document.querySelector('#users-body tr[data-persona="u-7"]').textContent), { timeout: 5000 });
  igual("la ficha sigue abierta y ya tiene a Karina con su ✕",
    await page.evaluate(() => document.getElementById("ficha-persona").checkVisibility() && !!document.querySelector("#ficha-cuerpo button[aria-label='Quitar a Karina Rojas']")), true);

  // El foco no se escapa con Tab: da la vuelta dentro de la ficha.
  await page.focus("#ficha-cerrar");
  await page.keyboard.press("Shift+Tab");
  igual("Shift + Tab desde el primero da la vuelta al último, dentro de la ficha",
    await page.evaluate(() => document.getElementById("ficha-persona").contains(document.activeElement)), true);

  // Escape la cierra y el foco vuelve a la fila.
  await page.keyboard.press("Escape");
  igual("Escape la cierra",
    await page.evaluate(() => document.getElementById("ficha-persona").checkVisibility()), false);
  igual("y el foco vuelve al nombre de la fila",
    await page.evaluate(() => document.activeElement.classList.contains("persona-abrir")), true);

  // Un profesor: sin selector de profesores, con «Ver su panel».
  await page.fill("#user-search", "karina");
  await page.locator('#users-body .persona-abrir[aria-label="Abrir la ficha de Karina Rojas"]').click();
  await page.waitForFunction(() => document.getElementById("ficha-titulo").textContent === "Karina Rojas", { timeout: 5000 });
  igual("la ficha de un profesor no ofrece asignarle profesores, y lleva a su panel",
    await page.evaluate(() => [!!document.querySelector("#ficha-cuerpo select[aria-label^='Agregar un profesor a']"),
      document.querySelector("#ficha-cuerpo a[href*='ver_como=']")?.getAttribute("href")]),
    [false, "clases.html?ver_como=u-profe"]);
  await page.click("#ficha-velo", { position: { x: 20, y: 20 } });
  igual("un clic afuera también la cierra",
    await page.evaluate(() => document.getElementById("ficha-persona").checkVisibility()), false);

  // La cuenta propia no se puede borrar ni «hacer administrador» desde su ficha.
  await page.fill("#user-search", "oscar");
  await page.locator('#users-body .persona-abrir[aria-label="Abrir la ficha de Oscar Angulo"]').click();
  await page.waitForFunction(() => document.getElementById("ficha-titulo").textContent === "Oscar Angulo", { timeout: 5000 });
  igual("en la ficha propia no está «Eliminar la cuenta»",
    await page.evaluate(() => Array.from(document.querySelectorAll("#ficha-cuerpo button")).some((b) => /Eliminar/.test(b.textContent))), false);

  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* ====================== admin.html · desactivar y activar por falta de pago ======================
   El botón de la ficha apaga y enciende la cuenta de COBRO del alumno
   (cuenta_cobro_apagar, lo mismo que mensualidades.html): no hay un segundo
   candado. Lo que se rompe callado: apagar sin preguntar, mandar la cuenta
   equivocada o el valor al revés, que la lista no diga quién está
   desactivado, o que «Activar» aparezca en una cuenta que se apagó sola (no
   se arregla encendiéndola: se arregla registrando el pago). */
async function pruebaDesactivarPorPago(browser) {
  console.log("\n=== Desactivar y activar por falta de pago ===");
  const cuentas = [
    { id: "cc-7", nombre: "Ana Ramírez", apagada: false, estado: "al_dia", alumnos: ["u-7"] },
    { id: "cc-89", nombre: "Familia Ocho", apagada: true, estado: "apagado", alumnos: ["u-8", "u-9"] },
    { id: "cc-10", nombre: "Alumno 10", apagada: false, estado: "apagado", alumnos: ["u-10"] },
  ];
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN, { viewport: { width: 1280, height: 900 } },
    { antes: "window.__cuentasCobro = " + JSON.stringify(cuentas) + "; ", perfiles: cuentasDeMentira(), parejas: parejasDeMentira() });
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await page.evaluate(contestarAvisos);
  const textoFicha = () => page.locator("#ficha-cuerpo").innerText();
  const botones = () => page.evaluate(() => Array.from(document.querySelectorAll("#ficha-cuerpo button")).map((b) => b.textContent).filter((t) => /ctivar la cuenta/.test(t)));
  const abrirDe = async (buscar, nombre) => {
    if (await page.evaluate(() => document.getElementById("ficha-persona").checkVisibility())) {
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.getElementById("ficha-persona").checkVisibility(), { timeout: 5000 });
    }
    await page.fill("#user-search", buscar);
    await page.locator('#users-body .persona-abrir[aria-label="Abrir la ficha de ' + nombre + '"]').click();
    await page.waitForFunction((n) => document.getElementById("ficha-titulo").textContent === n, nombre, { timeout: 5000 });
  };

  await page.fill("#user-search", "Alumno 8");
  igual("la lista de cuentas de cobro se pide de mil en mil (range)",
    await page.evaluate(() => window.__consultas.filter((c) => c.tabla === "cuentas_cobro_vista" && /alumnos/.test(c.cols || "")).every((c) => !!c.range)), true);
  const fila8 = page.locator('#users-body tr[data-persona="u-8"]');
  await fila8.waitFor({ timeout: 10000 });
  igual("en la lista, la cuenta apagada dice «Desactivada»", /Desactivada/.test(await fila8.innerText()), true);

  await abrirDe("ramirez", "Ana Ramírez");
  igual("al día: ofrece «Desactivar la cuenta» y lleva a su cuenta de cobro",
    [await botones(), await page.getAttribute("#ficha-cuerpo a[href^='mensualidades.html#cuenta=']", "href")],
    [["Desactivar la cuenta"], "mensualidades.html#cuenta=cc-7"]);
  await page.evaluate(() => { window.__avisos = []; });
  await page.locator("#ficha-cuerpo button", { hasText: "Desactivar la cuenta" }).click();
  await page.waitForFunction(() => (window.__apagados || []).length === 1, { timeout: 5000 });
  igual("pregunta antes de apagar", await page.evaluate(() => window.__avisos.some((a) => /Desactivar la cuenta de Ana Ramírez/.test(a))), true);
  igual("apaga SU cuenta de cobro", await page.evaluate(() => window.__apagados[0]), { p_id: "cc-7", p_apagar: true });
  await page.waitForFunction(() => /desactivada/.test(document.getElementById("ficha-sub").textContent), { timeout: 5000 });
  igual("la ficha lo dice y ofrece activarla", [await botones(), /Cuenta desactivada/.test(await textoFicha())], [["Activar la cuenta"], true]);
  await page.locator("#ficha-cuerpo button", { hasText: "Activar la cuenta" }).click();
  await page.waitForFunction(() => (window.__apagados || []).length === 2, { timeout: 5000 });
  igual("activarla la enciende", await page.evaluate(() => window.__apagados[1]), { p_id: "cc-7", p_apagar: false });
  await page.waitForFunction(() => !/desactivada/.test(document.getElementById("ficha-sub").textContent), { timeout: 5000 });

  await abrirDe("Alumno 9", "Alumno 9");
  await page.evaluate(() => { window.__avisos = []; });
  await page.locator("#ficha-cuerpo button", { hasText: "Activar la cuenta" }).click();
  await page.waitForFunction(() => (window.__apagados || []).length === 3, { timeout: 5000 });
  igual("en una cuenta de familia avisa que son varios alumnos",
    await page.evaluate(() => window.__avisos.some((a) => /Familia Ocho.*2 alumnos/.test(a))), true);

  await abrirDe("Alumno 10", "Alumno 10");
  igual("apagada sola: no ofrece activarla a mano, dice que se activa al pagar",
    [await botones(), /se activa al registrar el pago/.test(await textoFicha())], [[], true]);

  await abrirDe("Alumno 11", "Alumno 11");
  igual("sin cuenta de cobro: no hay botón, lleva a crearla",
    [await botones(), await page.getAttribute("#ficha-cuerpo a[href='mensualidades.html#nueva']", "href")], [[], "mensualidades.html#nueva"]);

  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* ====================== admin.html · Ctrl + K ======================
   El buscador de todo el panel: personas, secciones y páginas, sin salir.
   Lo que se rompe callado: que Ctrl + K se vaya a clases.html (el atajo del
   resto de la Academia), que Enter abra otra cosa que la elegida, o que un
   nombre escrito por alguien se pinte como HTML. */
async function pruebaBuscador(browser) {
  console.log("\n=== Ctrl + K: buscar en todo el panel ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN, { viewport: { width: 1280, height: 900 } });
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  igual("admin.html no carga el atajo que lleva a clases.html",
    await page.evaluate(() => !!document.querySelector('script[src$="atajo-buscar.js"]')), false);
  await page.keyboard.press("Control+k");
  igual("Ctrl + K lo abre acá mismo, con el foco en el campo",
    await page.evaluate(() => [document.getElementById("buscador").checkVisibility(), document.activeElement.id, /admin\.html/.test(location.href)]),
    [true, "buscador-campo", true]);
  igual("sin nada escrito, el mapa del panel: secciones y páginas",
    await page.evaluate(() => {
      const tipos = Array.from(document.querySelectorAll("#buscador-lista [role=option]")).map((li) => li.dataset.tipo);
      return [tipos.includes("seccion"), tipos.includes("pagina"), tipos.includes("persona")];
    }), [true, true, false]);

  await page.fill("#buscador-campo", "ramirez");
  igual("una persona sale primero, sin importar las tildes",
    await page.evaluate(() => { const li = document.querySelector("#buscador-lista [role=option]"); return [li.dataset.tipo, li.querySelector("span span").textContent]; }),
    ["persona", "Ana Ramírez"]);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.getElementById("ficha-persona").checkVisibility(), { timeout: 5000 });
  igual("Enter abre su ficha y cierra el buscador",
    await page.evaluate(() => [document.getElementById("ficha-titulo").textContent, document.getElementById("buscador").checkVisibility()]),
    ["Ana Ramírez", false]);
  await page.keyboard.press("Escape");

  await page.keyboard.press("Control+k");
  await page.fill("#buscador-campo", "equipos");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector('[data-seccion="equipos"]').checkVisibility(), { timeout: 5000 });
  bien("«equipos» + Enter lleva a la sección Equipos");

  await page.keyboard.press("Control+k");
  await page.fill("#buscador-campo", "mensualidades");
  igual("busca también en lo que hace cada página",
    await page.evaluate(() => { const li = document.querySelector("#buscador-lista [role=option]"); return [li.dataset.tipo, li.querySelector("span span").textContent]; }),
    ["pagina", "Cobros"]);
  await page.keyboard.press("ArrowDown");
  igual("las flechas mueven la elección y el campo lo anuncia",
    await page.evaluate(() => document.getElementById("buscador-campo").getAttribute("aria-activedescendant")), "buscador-op-0");
  await page.keyboard.press("Escape");
  igual("Escape lo cierra",
    await page.evaluate(() => document.getElementById("buscador").checkVisibility()), false);

  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* ============ admin.html · darle usuario y ponerle la contraseña ============
   Desde Cuentas, quien administra le da a un alumno un usuario de la Academia
   (si entraba con correo) y le pone la contraseña, para que entre sin abrir
   ningún correo. Las dos cosas van a `correos-alumno` —la misma puerta que la
   ficha de coordinación—: acá se dobla y se anota lo que la página le manda.
   Lo que se comprueba es lo que se rompería callado: que el panel diga si está
   abierto, que la contraseña NO se ofrezca a quien entra con su correo (el
   servidor la rechazaría), que aparezca en cuanto tiene usuario, que se enseñe
   el usuario que devolvió el SERVIDOR y no el escrito, y que el panel siga
   abierto después de que la tabla se repinta. */
async function pruebaUsuarioYContrasena(browser) {
  console.log("\n=== Usuario y contraseña de un alumno, desde Cuentas ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN, { viewport: { width: 1280, height: 900 } });
  const aCorreos = [];
  await ctx.route("**/functions/v1/correos-alumno", async (r) => {
    const cuerpo = JSON.parse(r.request().postData() || "{}");
    aCorreos.push(cuerpo);
    // El servidor desempata numerando: devuelve un usuario distinto del escrito.
    const respuesta = cuerpo.action === "cuenta"
      ? { ok: true, cambiado: "ana.ramirez2@alumno.ajedrez-integral.com" }
      : { ok: true, usuario: "ana.ramirez2@alumno.ajedrez-integral.com" };
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(respuesta) });
  });
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await page.evaluate(contestarAvisos);
  await irA(page, "cuentas");
  await page.fill("#user-search", "ramirez");
  // Está en su ficha, en «Cómo entra».
  await page.locator('#users-body .persona-abrir[aria-label="Abrir la ficha de Ana Ramírez"]').click();
  const boton = page.locator('#ficha-cuerpo button[aria-controls="acceso-u-7"]');
  await boton.waitFor({ timeout: 10000 });
    igual("cerrado, dice que está cerrado", await boton.getAttribute("aria-expanded"), "false");

  await boton.click();
  igual("abierto, dice que está abierto", await boton.getAttribute("aria-expanded"), "true");
  const panel = page.locator("#acceso-u-7");
  igual("el panel se ve", await panel.evaluate((e) => e.checkVisibility()), "true");
  const claveVisible = () => page.evaluate(() => {
    const t = [...document.querySelectorAll("#acceso-u-7 h3")].find((h) => h.textContent === "Su contraseña");
    return !!t && t.parentElement.checkVisibility();
  });
  igual("con correo propio NO se ofrece la contraseña (el servidor la rechaza)", await claveVisible(), "false");

  await panel.locator("input").first().fill("ana.ramirez");
  await panel.getByRole("button", { name: "Darle este usuario" }).click();
  await page.waitForFunction(() => /ana\.ramirez2/.test(document.getElementById("acceso-u-7").textContent), { timeout: 10000 });
  const cuenta = aCorreos.find((c) => c.action === "cuenta");
  igual("le pide a correos-alumno un usuario de la Academia",
    cuenta && [cuenta.alumno_id, cuenta.sin_correo, cuenta.usuario], ["u-7", true, "ana.ramirez"]);
  igual("enseña el usuario que devolvió el servidor, no el escrito",
    await panel.locator("input").first().inputValue(), "ana.ramirez2");
  igual("en cuanto tiene usuario aparece la contraseña", await claveVisible(), "true");

  await panel.getByRole("button", { name: "Poner esta contraseña" }).waitFor();
  await panel.locator('input[type="text"]').nth(1).fill("caballo482");
  await panel.getByRole("button", { name: "Poner esta contraseña" }).click();
  await page.waitForFunction(() => (window.__avisos || []).some((a) => /caballo482/.test(a)), { timeout: 10000 });
  const clave = aCorreos.find((c) => c.action === "contrasena");
  igual("la contraseña va a correos-alumno con ese alumno",
    clave && [clave.alumno_id, clave.contrasena], ["u-7", "caballo482"]);
  igual("el aviso dice el usuario sin el dominio y la contraseña",
    await page.evaluate(() => (window.__avisos || []).some((a) => /«ana\.ramirez2» y la contraseña «caballo482»/.test(a))), "true");

  igual("la lista de atrás ya dice el usuario nuevo",
    await page.evaluate(() => document.querySelector('#users-body tr[data-persona="u-7"] .persona-correo').textContent),
    "ana.ramirez2@alumno.ajedrez-integral.com");
  // Cerrar la ficha y volver a abrirla (la lista se repintó) no cierra el panel.
  await page.keyboard.press("Escape");
  await page.locator('#users-body .persona-abrir[aria-label="Abrir la ficha de Ana Ramírez"]').click();
  await page.waitForFunction(() => !!document.getElementById("acceso-u-7"), { timeout: 10000 });
  igual("al volver a abrir su ficha, el panel sigue abierto y lo dice",
    await page.locator('#ficha-cuerpo button[aria-controls="acceso-u-7"]').getAttribute("aria-expanded"), "true");

  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

/* ====================== inscripciones.html ====================== */

/* Las URL firmadas que da la función. La tercera ruta NO trae firma, como
   pasaría si Storage no la encontrara: la página tiene que decirlo. */
const FIRMA = "https://prcfbzvshnusisczlpxl.supabase.co/storage/v1/object/sign/inscripcion-adjuntos/";
const FIRMAS = {
  "pendientes/aaaaaaaa-1111/cedula.jpg": FIRMA + "pendientes/aaaaaaaa-1111/cedula.jpg?token=t1",
  "pendientes/bbbbbbbb-2222/Comprobante.pdf": FIRMA + "pendientes/bbbbbbbb-2222/Comprobante.pdf?token=t2",
};
const PNG_1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

/* El doble de la Edge Function va en la RED y en el CONTEXTO, no dentro de la
   página: así se prueba TAMBIÉN el fetch —que mande la sesión en la cabecera y
   que lea bien la respuesta—, y no solo lo que la página hace después. En el
   contexto y no en la página porque esta registra el service worker, y lo que
   él pide no pasa por una ruta puesta en la página. */
function pagInscripciones(browser, usuario, respuesta, extra) {
  return (async () => {
    const { page, ctx, errores } = await abrir(browser, "/inscripciones.html", usuario, extra);
    const pedidos = [];
    await ctx.route("**/functions/v1/inscripciones-torneo", (ruta) => {
      pedidos.push(ruta.request().headers().authorization || "");
      if (respuesta === null) {
        return ruta.fulfill({ status: 403, contentType: "application/json",
          body: JSON.stringify({ error: "Esta lista es solo para quien administra o coordina." }) });
      }
      ruta.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ inscripciones: respuesta, firmas: FIRMAS }) });
    });
    const firmadas = [];
    await ctx.route("**/storage/v1/object/sign/**", (ruta) => {
      firmadas.push(ruta.request().url());
      const pdf = /\.pdf/.test(ruta.request().url());
      ruta.fulfill({ status: 200, contentType: pdf ? "application/pdf" : "image/png",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: pdf ? Buffer.from("%PDF-1.4 prueba") : PNG_1x1 });
    });
    pedidos.firmadas = firmadas;
    await page.goto(BASE + "/inscripciones.html", { waitUntil: "networkidle" });
    return { page, ctx, errores, pedidos };
  })();
}

async function pruebaInscripciones(browser) {
  console.log("\n=== Las inscripciones a torneos ===");
  const { page, ctx, errores, pedidos } = await pagInscripciones(browser, ADMIN, INSCRIPCIONES);
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll("#cuerpo tr").length === 2, { timeout: 15000 });

  /* LO QUE MÁS IMPORTA: la tabla no se toca. Son cédulas y fechas de
     nacimiento de menores, y esa tabla no tiene ninguna política de lectura. */
  // Se miran solo las líneas de CÓDIGO: los comentarios de la página nombran
  // `sb.from("inscripciones")` justamente para decir que no está, y buscarlo a
  // secas daba por rota una página correcta.
  const html = require("./lib/codigo-de-pagina").leer("inscripciones.html")
    .replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
  if (/sb\s*\.\s*from\s*\(\s*["']inscripciones["']/.test(html)) {
    mal("la página lee la tabla directo: eso son datos de menores y esa tabla no se abre");
  } else bien("la página no lee la tabla directo: pasa por la Edge Function");
  igual("y le manda la sesión de quien mira, que es lo que la función le reenvía a la Academia",
    pedidos, ["Bearer token-de-mentira"]);

  igual("se ven las dos inscripciones",
    await page.evaluate(() => document.querySelectorAll("#cuerpo tr").length), "2");
  igual("dice cuántas hay", (await page.textContent("#resumen")).trim(), "2 inscripciones en total.");
  igual("las tarjetas cuentan centros y provincias",
    await page.evaluate(() => Array.from(document.querySelectorAll("#totales p:nth-child(2)")).map((n) => n.textContent)),
    ["2", "2", "2", "15"]);

  // El detalle: lo que no cabe en la fila se despliega.
  await page.click("#cuerpo button");
  igual("«Ver detalle» muestra la cédula y lo demás",
    await page.evaluate(() => /118820456/.test(document.querySelector("tr[data-detalle]").textContent)), "true");

  // Los archivos adjuntos: se bajan por su URL firmada y se ofrecen para ver y descargar.
  igual("la fila avisa que trae archivos",
    await page.evaluate(() => /📎 3 archivos adjuntos/.test(document.getElementById("cuerpo").textContent)), "true");
  await page.waitForFunction(() => {
    const d = document.querySelector("tr[data-detalle]");
    return d && d.querySelector("img[src^='blob:']") && /No se pudo abrir «vencida\.pdf»/.test(d.textContent);
  }, { timeout: 10000 });
  igual("se piden por la URL firmada, no por una pública",
    pedidos.firmadas.map((u) => u.split("?")[1]).sort(), ["token=t1", "token=t2"]);
  igual("la foto se ve de verdad",
    await page.evaluate(() => { const i = document.querySelector("tr[data-detalle] img"); return i.complete && i.naturalWidth > 0; }), "true");
  igual("cada archivo se descarga con el nombre de quién es",
    await page.evaluate(() => [...document.querySelectorAll("tr[data-detalle] a[download]")].map((a) => a.download)),
    ["Ana-Ramirez-Mora-cedula.jpg", "Ana-Ramirez-Mora-Comprobante.pdf"]);
  igual("el PDF se ofrece por su nombre",
    await page.evaluate(() => /📄 Comprobante\.pdf/.test(document.querySelector("tr[data-detalle]").textContent)), "true");

  // Los filtros se arman con lo que de verdad hay.
  igual("el selector de provincia sale de los datos, no de una lista escrita a mano",
    await page.evaluate(() => Array.from(document.getElementById("f-provincia").options).map((o) => o.value)),
    ["", "Alajuela", "San José"]);
  await page.selectOption("#f-provincia", "Alajuela");
  await page.waitForFunction(() => document.querySelectorAll("#cuerpo tr").length === 1, { timeout: 10000 });
  igual("y filtra", await page.textContent("#cuerpo tr td:nth-child(2) p"), "Bruno Mena Solís");

  await page.selectOption("#f-provincia", "");
  await page.fill("#buscar", "ramirez");
  await page.waitForFunction(() => /1 inscripción/.test(document.getElementById("resumen").textContent), { timeout: 10000 });
  bien("buscar «ramirez» encuentra a «Ana Ramírez» (sin tildes también)");

  // El CSV: punto y coma y BOM, o Excel en español mete la fila en la columna A.
  await page.fill("#buscar", "");
  const csv = await page.evaluate(async () => {
    let capturado = null;
    const original = URL.createObjectURL;
    const clickOriginal = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = (b) => { capturado = b; return "blob:x"; };
    HTMLAnchorElement.prototype.click = function () {};   // que no intente navegar a la URL de mentira
    document.getElementById("csv-btn").click();
    URL.createObjectURL = original;
    HTMLAnchorElement.prototype.click = clickOriginal;
    // Se leen los BYTES: Blob.text() decodifica como UTF-8 y se COME el BOM,
    // así que preguntándole al texto, un archivo sin BOM se vería igual de bien
    // — y Excel en español es justo lo que no lo abriría.
    const bytes = new Uint8Array(await capturado.arrayBuffer());
    return { bom: [bytes[0], bytes[1], bytes[2]].join(","), texto: new TextDecoder().decode(bytes) };
  });
  igual("el CSV arranca con BOM (mirando los bytes, no el texto)", csv.bom, "239,187,191");
  igual("y separa con punto y coma", csv.texto.split("\r\n")[0].split(";").length > 5, "true");
  igual("con las dos inscripciones", csv.texto.trim().split("\r\n").length, "3");
  igual("y los adjuntos contados, sin rutas internas",
    /3 archivos adjuntos/.test(csv.texto) && !/pendientes\//.test(csv.texto), true);

  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

async function pruebaInscripcionesDenegado(browser) {
  console.log("\n=== Las inscripciones, para quien no coordina ===");
  const { page, ctx, pedidos } = await pagInscripciones(browser, PROFE, null);
  await page.waitForSelector("#denegado:not(.hidden)", { timeout: 20000 });
  igual("a un profesor que no coordina se le muestra el aviso",
    await page.evaluate(() => !document.getElementById("denegado").classList.contains("hidden")), "true");
  igual("y no se le pinta la lista",
    await page.evaluate(() => document.getElementById("app").classList.contains("hidden")), "true");
  igual("ni se le piden las inscripciones", pedidos.length, "0");
  await ctx.close();
}

/* ============ Los PDF con las respuestas: SOLO administración ============
 *
 * El cuadernillo del diagnóstico, el libro del banco y el cuadernillo de
 * arbitraje traen las respuestas y la hoja de corrección. Cuanta más gente los
 * tenga bajados, más fácil es que circulen y que las dos pruebas dejen de medir
 * nada. Antes se le ofrecían a todo el equipo docente; ahora solo a quien
 * administra.
 *
 * Esto es exactamente lo que no da ningún error al romperse: el enlace vuelve a
 * aparecer y la página se ve igual de bien. Por eso se abre cada página con las
 * tres caras y se MIRA si el enlace está a la vista. */
async function pruebaPdfSoloAdmin(browser) {
  console.log("\n=== Los PDF con las respuestas ===");

  const casos = [
    { ruta: "/entreno/diagnostico.html", espera: "#pdf-docente", nombre: "el cuadernillo del diagnóstico" },
    { ruta: "/entreno/diagnostico.html", espera: "#libro-docente", nombre: "el libro del banco" },
    { ruta: "/arbitraje.html", espera: "#banco-pdf", nombre: "el cuadernillo de arbitraje" },
  ];
  const quienes = [
    { quien: ALUMNA, etiqueta: "una alumna", debeVer: false },
    { quien: PROFE, etiqueta: "una profesora", debeVer: false },
    { quien: ADMIN, etiqueta: "administración", debeVer: true },
  ];

  for (const caso of casos) {
    for (const q of quienes) {
      // arbitraje.html no deja entrar al alumnado: ahí el PDF ni se plantea.
      if (caso.ruta === "/arbitraje.html" && q.quien === ALUMNA) continue;
      const { page, ctx } = await abrir(browser, caso.ruta, q.quien);
      await page.goto(BASE + caso.ruta, { waitUntil: "networkidle" });
      await page.waitForTimeout(1200);   // las páginas destapan el enlace después de leer el perfil
      const seVe = await page.evaluate((sel) => {
        const n = document.querySelector(sel);
        if (!n) return "no está en la página";
        return getComputedStyle(n).display !== "none";
      }, caso.espera);
      igual(caso.nombre + " · " + q.etiqueta, seVe, String(q.debeVer));
      await ctx.close();
    }
  }

  /* Y que el enlace siga saliendo de un solo lugar: si alguien lo vuelve a
     escribir suelto en otra página, este barrido lo encuentra. */
  const pdfs = ["diagnostico-de-nivel.pdf", "libro-de-diagnostico.pdf", "examen-de-arbitraje.pdf"];
  const paginas = [];
  (function recorrer(dir) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
      if (e.name === "node_modules" || e.name === ".git") return;
      const completo = path.join(dir, e.name);
      if (e.isDirectory()) recorrer(completo);
      else if (e.name.endsWith(".html")) paginas.push(completo);
    });
  })(RAIZ);
  const sueltos = [];
  paginas.forEach((f) => {
    // Con su código mudado a js/: un enlace armado ahí también cuenta.
    const txt = require("./lib/codigo-de-pagina").leer(path.relative(RAIZ, f));
    pdfs.forEach((pdf) => {
      if (!new RegExp('href="[^"]*' + pdf.replace(/\./g, "\\.") + '"').test(txt)) return;
      const rel = path.relative(RAIZ, f);
      // informes.html también los enlaza, pero DENTRO de un `profile.is_admin ?`:
      // ahí no es un enlace suelto y la prueba de más abajo lo comprueba.
      if (!["entreno/diagnostico.html", "arbitraje.html", "informes.html"].includes(rel)) sueltos.push(rel + " → " + pdf);
    });
  });
  igual("nadie más enlaza esos PDF", sueltos.join(" | ") || "ninguno", "ninguno");

  /* informes.html los nombra en el texto de "todavía nadie ha hecho el
     diagnóstico". Ahí también tienen que salir solo para administración, y es
     el caso que se escapa: no es un enlace en el HTML, se arma con JavaScript
     dentro de un template. Se lee con su código mudado a js/: leyendo solo el
     .html, desde que el código salió de la página, esto no encontraba nada. */
  const informes = require("./lib/codigo-de-pagina").leer("informes.html");
  const trozo = informes.slice(Math.max(0, informes.indexOf("diagnostico-de-nivel.pdf") - 600), informes.indexOf("libro-de-diagnostico.pdf"));
  igual("en informes.html los dos PDF van detrás de un is_admin",
    /is_admin\s*\?/.test(trozo), "true");
}

/* ====================== que se vean ====================== */

async function pruebaPantalla(browser) {
  console.log("\n=== Que las páginas se vean ===");
  for (const ruta of ["/admin.html", "/inscripciones.html"]) {
    const ctx = await browser.newContext({ colorScheme: "dark" });
    await ctx.route("**/cdn.jsdelivr.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
    await ctx.route("**/fonts.googleapis.com/**", (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
    await ctx.route("**/fonts.gstatic.com/**", (r) => r.abort());
    await ctx.route("**/js/supabase-client.js", (r) =>
      r.fulfill({ status: 200, contentType: "application/javascript", body: clienteFalso(ADMIN, cuentasDeMentira(), parejasDeMentira()) }));
    await ctx.route("**/functions/v1/inscripciones-torneo", (r) => r.fulfill({
      status: 200, contentType: "application/json", body: JSON.stringify({ inscripciones: INSCRIPCIONES }) }));
    const page = await ctx.newPage();
    await page.goto(BASE + ruta, { waitUntil: "networkidle" });
    await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
    const v = await page.evaluate(() => ({
      css: /\{[^}]*(color|display|margin)\s*:/.test(document.body.innerText),
      estilos: document.querySelectorAll("style").length,
      fondo: getComputedStyle(document.body).backgroundColor,
    }));
    igual(ruta + " · sin CSS impreso como texto", v.css, "false");
    igual(ruta + " · ningún <style> suelto", v.estilos, "0");
    const rgb = (v.fondo.match(/\d+/g) || []).map(Number);
    igual(ruta + " · con el tema oscuro, el fondo sale oscuro", rgb[0] + rgb[1] + rgb[2] < 200, "true");
    await ctx.close();
  }
}

/* ======================================================================
   Llenar un equipo de una vez.

   Un equipo es la única forma de agrupar que DA PERMISOS, y llenarlo era
   elegir de a uno entre mil doscientos nombres — que es la razón por la que
   los permisos se terminaban repartiendo alumno por alumno.

   Lo que se rompe callado: `equipo_set_alumnos` deja la lista EXACTAMENTE
   como llega, así que mandar solo los del grupo vacía el equipo de todo lo
   anterior. Se vería perfecto con sus nombres nuevos, y los de antes habrían
   perdido a sus entrenadores sin que nadie lo pidiera.
   ====================================================================== */
async function pruebaVolcarEnUnEquipo(browser) {
  console.log("\n=== Llenar un equipo de una vez ===");
  const { page, ctx, errores } = await abrir(browser, "/admin.html", ADMIN);
  await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await page.waitForSelector("#app:not(.hidden)", { timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll("#equipos-lista > div").length === 1, { timeout: 15000 });

  const opciones = await page.evaluate(() => {
    const sel = Array.from(document.querySelectorAll("#equipos-lista select"))
      .find((s) => (s.getAttribute("aria-label") || "").indexOf("grupo o un subgrupo") !== -1);
    if (!sel) return null;
    return Array.from(sel.querySelectorAll("optgroup")).map((g) => g.label);
  });
  igual("el equipo ofrece volcar un grupo o un subgrupo entero", opciones, ["Grupos", "Subgrupos"]);

  /* De quién es cada subgrupo va escrito: dos profesores pueden tener cada uno
     su «Los del martes», y son listas distintas. */
  igual("y el subgrupo dice de quién es y cuántos son",
    await page.evaluate(() => {
      const sel = Array.from(document.querySelectorAll("#equipos-lista select"))
        .find((s) => (s.getAttribute("aria-label") || "").indexOf("grupo o un subgrupo") !== -1);
      // Un <optgroup> no tiene .options; las opciones se piden por selector.
      const g = Array.from(sel.querySelectorAll("optgroup")).find((x) => x.label === "Subgrupos");
      return g.querySelector("option").textContent;
    }), "Los del martes — Profe Vega (2)");

  const volcar = (texto) => page.evaluate((t) => {
    const sel = Array.from(document.querySelectorAll("#equipos-lista select"))
      .find((s) => (s.getAttribute("aria-label") || "").indexOf("grupo o un subgrupo") !== -1);
    const op = Array.from(sel.options).find((o) => o.textContent.indexOf(t) === 0);
    if (!op) return "no está la opción " + t;
    sel.value = op.value;
    sel.dispatchEvent(new Event("change"));
    return "ok";
  }, texto);

  /* EL TOPE SE MIRA ANTES DE MANDAR. «7B» son 401 alumnos de los datos de
     prueba y un equipo aguanta 300: si esto viajara, volvería con el error del
     servidor y quien lo apretó se quedaría sin saber qué arreglar. */
  llamadasDeAdmin.length = 0;
  igual("el grupo grande está en la lista", await volcar("7B"), "ok");
  await page.waitForTimeout(400);
  igual("un grupo que no cabe no se manda, y se dice con el número",
    [llamadasDeAdmin.filter((l) => l.action === "equipo_set_alumnos").length,
     /Quedarían 40\d alumnos y el tope de un equipo es 300/.test(
       await page.evaluate(() => document.getElementById("equipos-lista").textContent))],
    [0, true]);

  // ------------------------------------------------- y el que sí cabe, entra
  llamadasDeAdmin.length = 0;
  igual("el subgrupo está en la lista", await volcar("Los del martes"), "ok");
  const mandado = await esperarLlamada("equipo_set_alumnos");
  igual("volcar SUMA al que ya estaba, no lo reemplaza",
    [mandado.equipo_id, mandado.alumno_ids.join(",")],
    ["eq-1", "u-5,u-1,u-2"]);
  igual("y ninguno se manda dos veces",
    new Set(mandado.alumno_ids).size === mandado.alumno_ids.length, "true");

  await page.waitForFunction(() => /Entraron 2 alumnos/.test(document.getElementById("equipos-lista").textContent), { timeout: 10000 });
  igual("se dice cuántos entraron, y se sigue viendo después de repintar la tarjeta",
    await page.evaluate(() => /Entraron 2 alumnos/.test(document.getElementById("equipos-lista").textContent)), "true");

  igual("sin errores en consola", errores.join(" | ") || "ninguno", "ninguno");
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    await pruebaUnaSolaPuerta(browser);
    await pruebaSecciones(browser);
    await pruebaUrgente(browser);
    await pruebaPreparacionRivales(browser);
    await pruebaProyectos(browser);
    await pruebaMateriales(browser);
    await pruebaAsesores(browser);
    await pruebaPdfs(browser);
    await pruebaAuditoria(browser);
    await pruebaFichasDeGrupo(browser);
    await pruebaVolcarEnUnEquipo(browser);
    await pruebaCuentasDeUnGrupo(browser);
    await pruebaBuscarEntreGrupos(browser);
    await pruebaElNombreNoSeCorta(browser);
    await pruebaFichaDePersona(browser);
    await pruebaDesactivarPorPago(browser);
    await pruebaBuscador(browser);
    await pruebaUsuarioYContrasena(browser);
    await pruebaCrearConUsuario(browser);
    await pruebaInscripciones(browser);
    await pruebaInscripcionesDenegado(browser);
    await pruebaPdfSoloAdmin(browser);
    await pruebaPantalla(browser);
  } finally {
    await browser.close();
  }
  console.log(fallos ? `\n${fallos} fallo(s)` : "\nAdministración e inscripciones están como se pidió.");
  process.exit(fallos ? 1 : 0);
})();

/*! rev bfb5bbb0d2d82f9f */
