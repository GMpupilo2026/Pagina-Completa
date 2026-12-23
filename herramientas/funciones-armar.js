#!/usr/bin/env node
/*
 * Arma los archivos de cada Edge Function tal como hay que subirlos.
 *
 * POR QUÉ HACE FALTA UN PASO DE ARMADO
 * Cada Edge Function se despliega sola, con SUS archivos: no hay forma de que
 * dos funciones importen el mismo archivo de una carpeta hermana. Pero el
 * correo de bienvenida es el mismo para las dos puertas de alta —el formulario
 * de inscripción y la invitación directa del profesor—, y dos copias del mismo
 * texto se van separando a la primera corrección: la mitad de las familias
 * recibiría la versión vieja sin que nada falle.
 *
 * Así que la fuente es UNA (`supabase/functions/_compartido/`) y lo desplegado
 * es derivado: este script copia cada archivo compartido dentro de la carpeta
 * de la función que lo importa, con el nombre con el que lo importa. Misma
 * idea que el resto de `herramientas/`: se escribe en un lugar, se genera en
 * los que hagan falta.
 *
 *   node herramientas/funciones-armar.js            # deja todo en /tmp y lo resume
 *   node herramientas/funciones-armar.js --json     # imprime lo que hay que subir
 *
 * Lo que imprime `--json` es exactamente el arreglo de `files` que espera la
 * API de despliegue de Supabase: [{ name, content }].
 */

const fs = require("fs");
const path = require("path");
const os = require("os");

const RAIZ = path.join(__dirname, "..", "supabase", "functions");
const COMPARTIDO = path.join(RAIZ, "_compartido");

/* Qué archivo compartido necesita cada función. Se declara aquí y no se
 * adivina leyendo los imports: si mañana una función importa algo que no está
 * declarado, es mejor que falle el armado a que se despliegue a medias. */
const FUNCIONES = {
  // Su instrucciones-email.ts es suyo y vive en su carpeta: no lo usa nadie
  // más. Va en esta lista igual, para que se despliegue con el resto y no
  // haya que acordarse de subirla aparte.
  // Su correo de bienvenida es el mismo de las otras dos puertas de alta.
  "admin-manage-users": ["invitacion-email.ts", "usuario-alumno.ts", "marca-correo.ts"],
  "create-student": ["invitacion-email.ts", "usuario-alumno.ts", "profesor-elegido.ts", "marca-correo.ts", "paquete-del-alta.ts"],
  "inscribir-alumno": ["invitacion-email.ts", "usuario-alumno.ts", "profesor-elegido.ts", "marca-correo.ts", "paquete-del-alta.ts"],
  "recuperar-acceso": ["usuario-alumno.ts", "recuperacion-email.ts", "envio-resend.ts"],
  "reenviar-acceso": ["usuario-alumno.ts", "recuperacion-email.ts", "envio-resend.ts", "invitacion-email.ts", "marca-correo.ts"],
  "correos-alumno": ["usuario-alumno.ts"],
  // Su examen-html.ts es suyo y vive en su carpeta; lo único compartido es el
  // número al que la casa escribe, que es el mismo en los tres correos.
  "informe-examen": ["contacto-academia.ts", "remitente-academia.ts", "marca-correo.ts"],
  "informes-encargados": ["contacto-academia.ts", "remitente-academia.ts", "marca-correo.ts"],
  "cobros-recordatorios": ["usuario-alumno.ts", "contacto-academia.ts", "remitente-academia.ts", "marca-correo.ts", "hora-cr.ts"],
  "mejorar-informe": [],
  "entrenador-ia": [],
  // La llamada de voz de la clase en vivo (LiveKit). Ver su cabecera.
  "clase-llamada": [],
  // Borra las grabaciones de más de 90 días (verify_jwt en false: la llama pg_cron con el secreto).
  "clase-grabaciones-limpiar": [],
  // La ficha de los JDN 2027 al Drive (un Apps Script hace de puente). Ver su cabecera.
  "jdn-drive": ["hora-cr.ts"],
  // Pública (verify_jwt en false): ver su cabecera.
  "prueba-gratis": ["usuario-alumno.ts"],
  // Las cuentas de invitado del Centroamericano (verify_jwt en false: la llama
  // quien todavía no tiene cuenta; las fechas y el freno los pone la base).
  // Ver su cabecera.
  "cuenta-invitado": ["usuario-alumno.ts"],
  // La prueba gratis de 5 días que la persona se abre sola (verify_jwt en
  // false: la llama quien todavía no tiene cuenta). Ver su cabecera.
  "prueba-autoservicio": ["usuario-alumno.ts"],
  // Las cuentas de árbitro: usuario y contraseña con el mismo usuario de la
  // Academia (el dominio sin buzón). Ver su cabecera.
  "arbitro-cuentas": ["usuario-alumno.ts"],
  // La pizarra de la sala de cine: lee chess-results. Ver su cabecera.
  "pizarra-torneo": [],
  // «Busca a tu jugador», el medallero y los avisos de ronda del
  // Centroamericano (verify_jwt en false: la revisión la dispara pg_cron con
  // el secreto). Ver su cabecera.
  "sala-jugadores": ["webpush.ts", "chess-results-tablas.ts"],
  // La lista inicial de cada torneo del Metropolitano y, para el público, las
  // rondas y la clasificación que administración publicó junto con las
  // cámaras. Ver su cabecera.
  "metropolitano-chess-results": ["chess-results-tablas.ts"],
  // La calculadora de la selección CODICADER: lee un torneo entero de
  // chess-results, solo con licencia. Ver su cabecera.
  "seleccion-chess-results": [],
  // Pareo para DGT: el pareo de una ronda de chess-results, solo quien
  // administra. Ver su cabecera. Con la llamada al principal: los avisos
  // graves de los tableros van a su reloj.
  "pareo-dgt": ["webpush.ts", "llamar-principal.ts"],
  // Desempates explicados: lee un torneo individual entero de chess-results
  // (clasificación y partidas ronda a ronda), solo con licencia. El cálculo
  // de los desempates lo hace el navegador (js/pareo/desempates.js). Ver su
  // cabecera.
  "desempates-chess-results": [],
  "explorador-maestros": [],
  // Los mates básicos del examen de rango Caballo: arbitra la partida contra
  // el rey solo. Su defensa (defensa-mate.js) la arma herramientas/defensa-mate-armar.js
  // desde js/tipos-reglas.js y herramientas/lib/finales-dtm.js. Ver su cabecera.
  "examen-mate": ["defensa-mate.js"],
  // La quiniela de la sala de cine. Ver su cabecera.
  "quiniela": [],
  // El correo al supervisor por un diagnóstico de su enlace (verify_jwt en
  // false: la llama la base). Ver su cabecera.
  "avisar-diagnostico": ["usuario-alumno.ts", "marca-correo.ts"],
  // El correo a administración cuando la base está al límite (verify_jwt en
  // false: la llama public.vigilar_base()). Ver su cabecera.
  "alerta-base": ["marca-correo.ts"],
  "arbitros-avisos": ["marca-correo.ts"],
  // El Elo FIDE y Nacional de cada mes (verify_jwt en false: la tanda la
  // dispara pg_cron). Su lector de las dos páginas es compartido con
  // pareo-elo-nacional. Ver su cabecera.
  "elo-fide": ["ajedrezcostarica.ts"],
  // Los confirmados 2027 de la proyección JDN, cada día a las 5 p. m.
  // (verify_jwt en false: la dispara pg_cron con el secreto). Su cambios.ts
  // es suyo; el Elo de alguien nuevo lo lee con el lector de
  // ajedrezcostarica.com de elo-fide. Ver su cabecera.
  "jdn-2027-diario": ["ajedrezcostarica.ts", "marca-correo.ts"],
  // El robo de puntos al perder una partida ganada (verify_jwt en false: la
  // dispara el trigger de game_rooms). Su calculo.ts es suyo. Ver su cabecera.
  "partida-fin": [],
  // Juegos Estudiantiles MEP, modo árbitro: publica un evento sin cuenta
  // (verify_jwt en false), con su propio freno (jde_frenar). Ver su cabecera.
  "jde-publicar": [],
  // Pareo Integral: busca el Elo Nacional de una lista de nombres, sin
  // cuenta (verify_jwt en false), con su propio freno (pareo_elo_frenar).
  // Su lector de ajedrezcostarica.com es compartido con elo-fide.
  "pareo-elo-nacional": ["ajedrezcostarica.ts"],
  // «Agregar desde una lista de Elo» de Pareo Integral: su lector
  // (leer-listas.ts) es suyo y vive en su carpeta. Ver su cabecera.
  "pareo-listas-elo": [],
  // «Torneos en Pareo Integral»: publicar, la organización, los reportes y
  // sus correos (verify_jwt en false). Su correos.ts es suyo; la franja de
  // arriba de los correos es la de siempre. Ver su cabecera.
  // Los avisos push de quien sigue a un jugador usan el mismo cifrado que
  // los de la Academia (notificar): una sola copia en _compartido.
  "pareo-publicar": ["marca-correo.ts", "webpush.ts", "pareo-adjuntos.ts", "toque-vivo.ts"],
  "notificar": ["webpush.ts"],
  // Los torneos próximos de ajedrezcostarica.com, una vez al día (pg_cron,
  // con su secreto). Su leer.ts es suyo. Ver su cabecera.
  "torneos-externos": [],
  // Todo lo que habla con la pantalla «Enter Results Online» de chess-results (leer
  // las mesas, entrar, guardar comprobando, torneos ligados en un grupo) es UNA copia
  // compartida. «mesa-arbitro» y «centroamericano-clave» exigen sesión y licencia;
  // «centroamericano-mesa» es pública (verify_jwt en false): ver su cabecera.
  "mesa-arbitro": ["chess-results-ingreso.ts"],
  "centroamericano-clave": ["chess-results-ingreso.ts", "avance-ronda.ts", "drive-puente.ts", "lecturas-cache.ts", "inscritos-fed.ts", "fuente-pareo.ts"],
  "centroamericano-mesas-vivo": ["inscritos-fed.ts"],
  // El Drive de las inscripciones del Metropolitano 2026: el mismo puente.
  "metropolitano-drive": ["drive-puente.ts"],
  // El correo de confirmación de las inscripciones del Metropolitano 2026.
  "metropolitano-correo": ["envio-resend.ts", "marca-correo.ts", "metropolitano-horarios.ts"],
  "metropolitano-tesoreria-invitar": ["usuario-alumno.ts", "envio-resend.ts", "marca-correo.ts"],
  // Los celulares de la organización del Metropolitano: su cuenta va en el
  // dominio sin buzón. Ver su cabecera.
  "metropolitano-dispositivos": ["usuario-alumno.ts"],
  // Los usuarios de quien ayuda con los materiales del Metropolitano: sin
  // correo, en el dominio sin buzón. Ver su cabecera.
  "metropolitano-materiales-usuario": ["usuario-alumno.ts"],
  // Las cámaras del Metropolitano (LiveKit y la grabación a R2): no usa nada
  // compartido. Ver su cabecera.
  "metropolitano-camaras": [],
  // Fair Play lee los torneos de Pareo Integral desde lo publicado (partidasDePareo); fuente-pareo.ts trae
  // con él la lectura compartida y sus dos ayudantes.
  "centroamericano-fair-play": ["fuente-pareo.ts", "lecturas-cache.ts", "chess-results-ingreso.ts", "inscritos-fed.ts", "webpush.ts", "llamar-principal.ts"],
  "centroamericano-mesa": ["chess-results-ingreso.ts", "avance-ronda.ts", "drive-puente.ts", "lecturas-cache.ts", "pareos-publicos.ts", "inscritos-fed.ts", "fuente-pareo.ts", "pareo-adjuntos.ts", "toque-vivo.ts", "webpush.ts", "llamar-principal.ts"],
  // «Llamar al principal» del personal de apoyo del evento (guardas, acreditación, parqueos), sin cuenta: entra
  // con el token de su QR (verify_jwt en false). La llamada sale como push al celular de quien organiza. Ver su cabecera.
  "centroamericano-apoyo": ["webpush.ts", "llamar-principal.ts"],
  // El encargado de pareo (sin cuenta, con su QR, o la pestaña «Pareo» de la organización). fuente-pareo.ts trae con él
  // la lectura compartida y sus dos ayudantes. Ver su cabecera.
  "centroamericano-encargado-pareo": ["fuente-pareo.ts", "webpush.ts", "lecturas-cache.ts", "chess-results-ingreso.ts", "inscritos-fed.ts"],
};

function armar(nombre) {
  const dir = path.join(RAIZ, nombre);
  if (!fs.existsSync(dir)) throw new Error(`No existe la función ${nombre} en ${dir}`);

  const archivos = [];
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".ts")) continue;
    archivos.push({ name: f, content: fs.readFileSync(path.join(dir, f), "utf8") });
  }

  // Una función sin nada compartido no necesita estar en la lista: va con sus archivos.
  const compartidos = FUNCIONES[nombre] || [];
  for (const compartido of compartidos) {
    const origen = path.join(COMPARTIDO, compartido);
    if (!fs.existsSync(origen)) throw new Error(`Falta el compartido ${compartido}`);
    if (archivos.some((a) => a.name === compartido)) {
      throw new Error(
        `${nombre}/${compartido} existe a mano y también es compartido: ` +
        "sobraría una copia, que es justo lo que este script evita.",
      );
    }
    archivos.push({ name: compartido, content: fs.readFileSync(origen, "utf8") });
  }

  // Lo que se copia tiene que importarlo de verdad algún archivo de la
  // función, o el despliegue sube un archivo que nadie usa y el correo sale
  // del código viejo. Puede importarlo el index o otro compartido: la
  // bienvenida (invitacion-email.ts) trae la franja de marca-correo.ts.
  const index = archivos.find((a) => a.name === "index.ts");
  if (!index) throw new Error(`${nombre} no tiene index.ts`);
  for (const compartido of compartidos) {
    const loImporta = archivos.some((a) => a.name !== compartido && a.content.includes(`./${compartido}`));
    if (!loImporta) {
      throw new Error(`Ningún archivo de ${nombre} importa "./${compartido}"`);
    }
  }

  return archivos;
}

// Lo usa también herramientas/funciones-desplegar.js (el despliegue desde GitHub).
module.exports = { FUNCIONES, armar };
if (require.main !== module) return;

const todo = {};
for (const nombre of Object.keys(FUNCIONES)) todo[nombre] = armar(nombre);

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(todo, null, 2));
} else {
  const salida = fs.mkdtempSync(path.join(os.tmpdir(), "funciones-"));
  for (const [nombre, archivos] of Object.entries(todo)) {
    const dir = path.join(salida, nombre);
    fs.mkdirSync(dir, { recursive: true });
    for (const a of archivos) fs.writeFileSync(path.join(dir, a.name), a.content);
    console.log(`${nombre}: ${archivos.map((a) => a.name).join(", ")}`);
  }
  console.log(`\nListo en ${salida}`);
  console.log("Para desplegar: se suben esos archivos a cada función del proyecto AjedrezIntegral.");
}

/*! rev bfb5bbb0d2d82f9f */
