#!/usr/bin/env node
/*
 * La bitácora de auditoría (public.auditoria), mirando el retrato del esquema
 * (supabase/esquema/inventario-academia.txt). No necesita red ni navegador.
 *
 * Todo lo que importa de una bitácora se puede perder sin ningún error: una
 * tabla que reparte permisos sin su trigger simplemente no anota nada, y una
 * bitácora que alguien puede escribir o borrar no prueba nada. Comprueba:
 *   - cada tabla vigilada tiene su trigger `auditar` (profiles, los dos);
 *   - la bitácora no se cambia ni se borra (sus triggers) y nadie la escribe
 *     desde afuera: authenticated solo lee, anon nada;
 *   - solo la lee quien administra (una sola política, de SELECT);
 *   - la purga por antigüedad está programada.
 *
 * Una tabla NUEVA que reparta permisos, accesos o dinero va en VIGILADAS y
 * lleva su trigger. Ver «La bitácora de auditoría» en
 * docs/decisiones/permisos-y-roles.md.
 *
 *   node herramientas/verificar-auditoria.js
 */
"use strict";

const fs = require("fs");
const path = require("path");

const inventario = fs.readFileSync(path.join(__dirname, "..", "supabase", "esquema", "inventario-academia.txt"), "utf8").split("\n");
const hay = (linea) => inventario.includes(linea);

const VIGILADAS = [
  "profile_teachers", "equipos", "equipo_alumnos", "equipo_entrenadores",
  "coordinador_profesores", "coordinador_funciones_quitadas", "supervisor_cuentas",
  "permisos_grabar_voz",
  "academias", "academia_miembros", "academia_ia", "arbitraje_consulta_config", "preparacion_rivales_profesores",
  // A quién se le encendió el entrenador de IA (cada explicación cuesta dinero).
  "entrenador_ia_personas",
  // Quién entra a un seminario de arbitraje y hasta cuándo (seminario.html).
  "seminario_inscritos",
  // Quién es del equipo organizador del Metropolitano y quién coordina
  // (metropolitano-organizacion.html): ve la logística y asigna tareas.
  "metropolitano_equipo",
  // Quién es de tesorería del Metropolitano (metropolitano-tesoreria.html): ve los pagos y
  // los datos de cada persona, y baja los comprobantes.
  "metropolitano_tesoreria",
  // Los celulares de la organización del Metropolitano: qué tarea tiene cada
  // uno, si está encendido o bloqueado y cuándo se vinculó.
  "metropolitano_dispositivos",
  // El enlace secreto de la página de la familia: quien lo tiene ve a un alumno.
  "familia_enlaces",
  // Los enlaces de solo lectura de la organización del Metropolitano (federación).
  "metropolitano_org_enlaces",
  // El enlace sin cuenta de la lista para el pareo del Metropolitano.
  "metropolitano_pareo_enlaces",
  // Los enlaces de solo mirar los materiales (metropolitano-materiales.html).
  "metropolitano_materiales_enlaces",
  // Quién ayuda con los materiales sin ser del equipo (metropolitano-materiales.html).
  "metropolitano_materiales_ayudantes",
  // A qué profesor se le asigna un grupo de un proyecto (y con eso, sus planes).
  "proyecto_grupos",
  "acceso_config", "paquetes_acceso", "paquete_alumnos", "pruebas_gratis", "cuentas_temporales",
  "planes_cobro", "suscripciones", "cobros", "pagos", "recibos",
  // Cobros, versión 2 (mensualidades.html): quién paga en qué cuenta decide
  // si entra, apagarla le corta el acceso, los ajustes encienden el apagado
  // automático y confirmar un pago reportado lo activa.
  "cuentas_cobro", "cuenta_cobro_alumnos", "cobros_ajustes", "pagos_reportados",
  // No reparte permisos: es un dato de salud, y quién lo marcó queda anotado.
  "vision_personas",
  // Un reconocimiento de la academia: quién dio (o anuló) cada certificado.
  "certificados",
  // Con quién se comparte cada material de clase (admin.html#materiales).
  "material_compartido",
  // Puntos Ajedrez: se canjean por acceso (curso_adelanto, material_tienda),
  // así que ganarlos y gastarlos queda anotado igual que un permiso.
  "puntos_ajustes", "premios_canjeados",
  // Los premios de cada academia: canjearlos gasta puntos y cancelarlos los devuelve.
  "premios_academia_canjes",
  // Las licencias de las herramientas de arbitraje: quién recibió cuál, y
  // quién la anuló o le cambió el vencimiento.
  "licencias_herramientas",
  // Las cuentas de árbitro: de qué organizador es cada una (y con eso, qué
  // herramientas le puede dar o quitar).
  "arbitros_cuentas",
  // Quién entra a cada sala de seminario de arbitraje (la sala de espera y
  // los admitidos): admitir a alguien le da permiso de ver la sala.
  "seminario_participantes",
  // De quién es cada evento de la Mesa del árbitro y quién trabaja en él.
  "centroamericano_eventos", "centroamericano_evento_equipo",
  // El sello «Organizador verificado» de Pareo Integral: lo da (o lo quita)
  // solo administración, y ocultar un torneo o una organización también.
  "pareo_organizadores",
  // Pedir el sello: aprobar una solicitud le da el sello a la organización.
  "pareo_solicitudes_sello",
  // La práctica de la sesión presencial del taller: aprobarla le da horas.
  "taller_practicas",
  // Los enlaces de árbitro adjunto de Pareo Integral: quién puede anotar en
  // qué mesas de un torneo (sin el código, que equivale a una contraseña).
  "pareo_adjuntos",
  // Los árbitros del Centroamericano: el enlace (QR) de cada uno da acceso a sus mesas, y
  // cargar o cambiar la clave de un torneo deja anotado quién y cuándo (nunca la clave).
  "centroamericano_asignaciones", "centroamericano_finales", "centroamericano_torneos", "centroamericano_fp_enlaces", "centroamericano_tx_enlaces",
  // Los QR del personal de apoyo (guardas, acreditación, parqueos): con uno se llama al principal.
  "centroamericano_apoyo_enlaces",
  // El QR del encargado de pareo: con uno se ven los descansos y se decide a quién no emparejar.
  "centroamericano_ep_enlaces",
  // La inscripción del Metropolitano 2026: cuánto se cobró y si el pago se dio por bueno.
  "metropolitano_inscripciones",
  "metropolitano_codigos",
  // Los ID FIDE que se inscriben sin el recargo de la tardía (17/12/2026).
  "metropolitano_sin_recargo",
  "metropolitano_parqueo",
  // Los carros sin parqueo que el portón dejó pasar: cuánto deben y quién los marcó cobrados.
  "metropolitano_parqueo_manual",
  // Las placas que entran al parqueo sin pagar (los proveedores).
  "metropolitano_parqueo_libre",
  "metropolitano_hospedaje",
  "metropolitano_menu",
  "metropolitano_menu_cocinas",
  // Los gastos e ingresos del Metropolitano anotados a mano (el balance de metropolitano-inscritos.html).
  "metropolitano_movimientos",
  "metropolitano_proveedores",
  // Lo que se vende suelto (quién compró qué material de pago) y el curso que
  // el profesor le abre a un alumno antes de tiempo: los dos abren contenido.
  "compras_tienda", "course_unlocks",
];

let fallos = 0;
const ok = (c, m) => { console.log(`  ${c ? "✓" : "✗"} ${m}`); if (!c) fallos++; };

console.log("\nLo que se anota");
const sinTrigger = VIGILADAS.filter((t) => !hay(`trigger  ${t}  auditar`));
ok(!sinTrigger.length, sinTrigger.length ? `sin trigger auditar: ${sinTrigger.join(", ")}` : `las ${VIGILADAS.length} tablas que reparten permisos, accesos y dinero lo llevan`);
ok(hay("trigger  profiles  auditar_alta_baja") && hay("trigger  profiles  auditar_cambio"), "profiles lleva los dos (alta y baja; cambio de permisos)");
const auditar = inventario.find((l) => l.startsWith("funcion  interno.auditar()"));
ok(auditar && /anon=false  auth=false/.test(auditar), "interno.auditar() no la puede llamar nadie de afuera");

console.log("\nQue no se pueda tocar");
ok(hay("tabla  auditoria  rls=true"), "la tabla tiene RLS");
ok(hay("trigger  auditoria  auditoria_intocable") && hay("trigger  auditoria  auditoria_sin_truncate"), "no se cambia, no se borra, no se vacía");
const grants = inventario.filter((l) => /^grant  auditoria  /.test(l));
ok(grants.length === 1 && grants[0] === "grant  auditoria  authenticated  SELECT",
  `authenticated solo lee y anon nada (${grants.map((g) => g.split("  ").slice(2).join(" ")).join(", ") || "ningún permiso"})`);
const politicas = inventario.filter((l) => /^politica  auditoria  /.test(l));
ok(politicas.length === 1 && politicas[0] === "politica  auditoria  auditoria_select_admin  SELECT",
  "una sola política, de lectura, para quien administra");

console.log("\nCuánto se guarda");
ok(inventario.some((l) => /^cron  auditoria-purga  /.test(l)), "la purga de lo que pasa de dos años está programada");

console.log(fallos ? `\n✗ ${fallos} comprobación(es) fallaron.` : "\n✓ Todo bien.");
process.exit(fallos ? 1 : 0);

/*! rev bfb5bbb0d2d82f9f */
