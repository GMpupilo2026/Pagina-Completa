/* El código de inscripcion-metropolitano.html: la inscripción pública (sin
 * cuenta) al XLVII Torneo Internacional Metropolitano 2026 de la FCA.
 *
 * Se inscriben jugadores, entrenadores y acompañantes, de a uno o en GRUPO:
 * en la de grupo, un delegado llena primero sus datos y después agrega a
 * cada persona, en el mismo formulario y con un solo pago. Cada persona es
 * una tarjeta (`Persona`, abajo) con lo suyo:
 *   - el ID FIDE (jugadores; el entrenador si tiene): mientras escribe el
 *     nombre o el ID se busca en la lista de FIDE —por la Edge Function
 *     `pareo-listas-elo`, la misma de Pareo Integral, porque ratings.fide.com
 *     no deja leerse desde el navegador— y toca su nombre. Eso llena el ID, la
 *     federación, el título y los tres Elo. Sin ID FIDE, se piden los datos
 *     para tramitarlo;
 *   - en qué torneo juega: se habilitan los que puede según su Elo estándar y
 *     su año de nacimiento (js/metropolitano-reglas.js); si puede varios, elige;
 *   - logística, condición, foto tamaño pasaporte y el permiso (aparte, no
 *     obligatorio) para usar su nombre y su foto en la publicidad.
 * «Revisar la inscripción» enseña el GAFETE de cada persona
 * (js/metropolitano-gafete.js) con su resumen, y quien inscribe confirma.
 * Recién ahí se suben los archivos y se manda todo junto a
 * public.metropolitano_inscribir(), que vuelve a comprobar y calcular todo y
 * guarda a todo el grupo o a nadie.
 *
 * Se llena por pasos (o todo en una página), lo que falta se dice junto y al
 * pie de cada campo, se guarda un borrador en el aparato y se puede leer en
 * inglés y francés: ver «Un formulario más amigable» en las decisiones.
 *
 * Lo que se decide acá es cortesía; quien decide es la base. Ver «La
 * inscripción del Metropolitano 2026» en docs/decisiones/cuentas-y-formularios.md.
 */
(function arrancar(admin) {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = window.MetropolitanoReglas;
  const BUCKET = "metropolitano-2026";
  const hoy = window.HoraCR.hoy();
  const plazo = R.abierto(hoy, Date.now());
  // Si se recibe ese clásico hoy: el 23/12/2026 se reabrieron solo el A y, hasta las 10:00 p. m., el B; el 24, solo el A, hasta las 11:00 p. m.
  const recibe = (t) => plazo.clasicos && (!plazo.soloClasicos || plazo.soloClasicos.includes(t));
  // Administración inscribe también después del cierre y sin el 30 % (pedido del
  // dueño, 23/12/2026; js/admin-siempre.js). La base decide lo mismo por su cuenta;
  // tampoco paga el recargo de un día de reapertura. Ver «Administración entra siempre».
  // `soloClasicos`: los únicos clásicos que se reciben ese día (la reapertura de uno solo).
  const cerroAlgo = !plazo.clasicos || !plazo.blitz || !!plazo.soloClasicos;
  let esAdmin = false;
  const abrirAdmin = () => { esAdmin = true; plazo.clasicos = plazo.blitz = true; plazo.fueraDePlazo = false; plazo.soloClasicos = null; };
  if (admin === true) abrirAdmin();
  // La fecha del pago arranca en hoy (casi siempre se paga el mismo día que se inscribe); se puede cambiar.
  if ($("pago_fecha") && !$("pago_fecha").value) $("pago_fecha").value = hoy;
  const ROJO = "text-red-700 dark:text-red-400";
  const CLASE_CAMPO = "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2.5 text-sm text-brand-800 dark:text-brand-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
  const estilar = (raiz) => raiz.querySelectorAll("[data-campo]").forEach((el) => { el.className = CLASE_CAMPO; });
  estilar(document);

  /* ===================== El plazo ===================== */
  if (!plazo.blitz) {
    $("formulario").classList.add("hidden");
    $("cerrado").classList.remove("hidden");
    window.AdminSiempre.soy().then((si) => {
      if (!si) return;
      $("cerrado").classList.add("hidden");
      $("formulario").classList.remove("hidden");
      arrancar(true);
    });
    return;
  }
  const AVISO_ADMIN = "Los plazos ya cerraron para el público. Tú puedes inscribir igual porque administras la plataforma, y sin el recargo del 30 %.";
  $("aviso-plazo").textContent = admin === true ? AVISO_ADMIN : plazo.fueraDePlazo
    ? plazo.soloClasicos && plazo.soloClasicos.includes("B")
      ? "Hoy, 23 de diciembre, se recibe de nuevo la inscripción del Metropolitano A, hasta la medianoche, y la del B, hasta las 10:00 p. m. (hora de Costa Rica), con el 30 % de recargo, y cada inscripción queda pendiente de aprobación de la organización. El U14 ya cerró. El blitz se recibe hasta el 26."
      : hoy === R.REAPERTURA_A2
        ? "Hoy, 24 de diciembre, se recibe de nuevo la inscripción del Metropolitano A, hasta las 11:00 p. m. (hora de Costa Rica), con el 30 % de recargo, y cada inscripción queda pendiente de aprobación de la organización. El B y el U14 ya cerraron. El blitz se recibe hasta el 26."
        : "Hoy, 23 de diciembre, se recibe de nuevo la inscripción del Metropolitano A, hasta la medianoche (hora de Costa Rica), con el 30 % de recargo, y cada inscripción queda pendiente de aprobación de la organización. El B y el U14 ya cerraron. El blitz se recibe hasta el 26."
    : !plazo.clasicos
    ? "Los torneos clásicos ya cerraron (el 20 de diciembre). Todavía se reciben jugadores para el blitz, hasta el 26 de diciembre."
    : plazo.recargo
      ? "La inscripción regular cerró el 16 de diciembre: hasta el 20, los clásicos llevan el 30 % de recargo de las bases."
      : "La inscripción regular cierra el 16 de diciembre; del 17 al 20 lleva un 30 % de recargo. El blitz se recibe hasta el 26.";

  /* ===================== Países ===================== */
  try {
    const dn = new Intl.DisplayNames(["es"], { type: "region" });
    const nombres = new Set();
    Object.values(window.GafetesBanderas.FIDE).forEach((iso) => {
      if (iso.length !== 2) return;
      const n = dn.of(iso.toUpperCase());
      if (n && n.toUpperCase() !== iso.toUpperCase()) nombres.add(n);
    });
    [...nombres].sort((a, b) => a.localeCompare(b, "es")).forEach((n) => {
      const o = document.createElement("option"); o.value = n; $("paises").append(o);
    });
  } catch (e) { /* sin la lista, se escribe a mano */ }

  // Las federaciones de FIDE, con el nombre del país que sabe decir el navegador.
  const federaciones = (lang) => {
    let dn = null;
    try { dn = new Intl.DisplayNames([lang || "es"], { type: "region" }); } catch (e) { /* sin nombres */ }
    return Object.entries(window.GafetesBanderas.FIDE).map(([cod, iso]) => {
      let n = cod;
      try { if (dn && iso.length === 2) n = dn.of(iso.toUpperCase()) || cod; } catch (e) { /* el código */ }
      const propios = { es: { ENG: "Inglaterra", SCO: "Escocia", WLS: "Gales" }, en: { ENG: "England", SCO: "Scotland", WLS: "Wales" }, fr: { ENG: "Angleterre", SCO: "Écosse", WLS: "pays de Galles" } };
      return [cod, (propios[lang] || propios.es)[cod] || n];
    }).sort((a, b) => a[1].localeCompare(b[1], lang || "es"));
  };
  const AST = ' <span class="text-red-700 dark:text-red-400" aria-hidden="true">*</span>';
  const NOMBRE_DOC = { cedula: "Cédula", dimex: "DIMEX", pasaporte: "Pasaporte", otro: "Documento" };
  /* El idioma de la página (js/idioma-pagina.js, con los mapas de
     js/inscripcion-metropolitano-en.js y -fr.js). Lo escrito se traduce solo;
     lo que se pinta acá en el idioma de ahora son las fechas y las
     condiciones del hospedaje (de js/metropolitano-hospedaje.js). */
  let idioma = "es";
  const LOCALES = { es: "es-CR", en: "en-US", fr: "fr-FR" };
  const fechaLarga = (d) => (d ? new Date(d + "T12:00:00-06:00").toLocaleDateString(LOCALES[idioma], { day: "numeric", month: "long", year: "numeric", timeZone: "America/Costa_Rica" }) : "");
  const cacheFide = new Map();

  /* ===================== Una persona: su tarjeta ===================== */
  let siguiente = 0;
  const personas = [];
  /* El parqueo: si administración lo ofrece, su precio por día en colones y
     cuántos espacios quedan cada día (metropolitano_parqueo_ver: { disponible,
     precio_crc_dia, dias: [{ dia, quedan }] }). Mientras no conteste, o si no
     se ofrece o todos los días se llenaron, no aparece. Lo cuenta y lo cobra
     la base. */
  let PARQUEO = { disponible: false, precio_crc_dia: null, dias: [] };
  // Cuántos espacios quedan un día (null: no se sabe, decide la base).
  const quedanParqueo = (dia) => { const d = (PARQUEO.dias || []).find((x) => x.dia === dia); return d ? Number(d.quedan) : null; };
  // «sáb 26 dic», en el idioma de la página.
  const diaCorto = (d) => new Date(d + "T12:00:00-06:00").toLocaleDateString(LOCALES[idioma], { weekday: "short", day: "numeric", month: "short", timeZone: "America/Costa_Rica" });
  /* Las camas del hospedaje (metropolitano_hospedaje_ver): si administración
     puso un tope, cuántas quedan cada noche; con todas las noches del torneo
     llenas, deja de ofrecerse. Sin respuesta, se ofrece y decide la base. */
  let HOSPEDAJE = { limite: false };
  async function leerParqueo() {
    try {
      // Y los menús de la alimentación (js/metropolitano-menu.js), que se leen solos.
      const [pq, hs, tc] = await Promise.all([window.sb.rpc("metropolitano_parqueo_ver"), window.sb.rpc("metropolitano_hospedaje_ver"),
        // El tipo de cambio de venta del BCCR de hoy (el mismo que usa la base al inscribir).
        (async () => window.sb.rpc("metropolitano_tipo_cambio"))().catch(() => ({ error: true })), window.MetroMenu.cargar()]);
      if (tc && !tc.error && tc.data && typeof tc.data === "object") R.fijarTipoCambio(tc.data.venta, tc.data.fecha);
      if (!pq.error && pq.data && typeof pq.data === "object") PARQUEO = pq.data;
      if (!hs.error && hs.data && typeof hs.data === "object") HOSPEDAJE = hs.data;
    } catch (e) { /* sin la base, no se ofrece el parqueo y el hospedaje lo decide la base */ }
    // «Solo el parqueo» se ofrece mientras haya algún día con espacio.
    $("opcion-solo-parqueo").classList.toggle("hidden", !PARQUEO.disponible);
    personas.forEach((p) => p.recalcular());
  }
  /* Las camas que quedan para todas las noches del torneo (del 25 al 29, como
     el «lleno» de la base): la noche con menos. null si no hay tope. */
  function camasQuedan() {
    if (!HOSPEDAJE.limite || !HOSPEDAJE.quedan) return null;
    const xs = Object.entries(HOSPEDAJE.quedan).filter(([n]) => n >= "2026-12-25" && n <= "2026-12-29").map(([, q]) => Number(q));
    return xs.length ? Math.min(...xs) : null;
  }
  // Desde cuántos espacios se dice la cifra (camas y parqueo): antes, «hay cupo».
  const CUPO_A_LA_VISTA = 30;
  // La primera noche del rango [desde, hasta) sin camas para `n` personas, o null.
  function nocheSinCamas(desde, hasta, n) {
    if (!HOSPEDAJE.limite || !HOSPEDAJE.quedan || !desde || !hasta) return null;
    for (const [noche, quedan] of Object.entries(HOSPEDAJE.quedan).sort()) {
      if (noche >= desde && noche < hasta && Number(quedan) < n) return { noche, quedan: Number(quedan) };
    }
    return null;
  }
  /* Agregar personas a un grupo ya enviado (pedido del dueño, 29/11/2026): con
     #agregar=<token> (el enlace secreto del grupo, desde «Mi inscripción»), el
     formulario es de grupo, con la delegación fija y sin tarjeta de delegado:
     el delegado es el de antes (su emergencia y su teléfono). La base lo manda
     como un envío aparte, con su propio pago (metropolitano_inscribir, agregar_a).
     { token, delegacion, delegado: { nombre, apellidos, telefono } } o null. */
  let AGREGAR = null;
  const esGrupo = () => document.querySelector('input[name="modo"]:checked').value === "grupo";
  // Solo el parqueo (lo pidió el dueño, 28/11/2026): una persona que solo compra el espacio.
  const soloParqueo = () => document.querySelector('input[name="modo"]:checked').value === "parqueo";
  /* El código del país del teléfono: a quien es de Costa Rica no se le pide
     (es el +506); a quien viene de afuera (y al entrenador, al acompañante y a
     quien compra solo el parqueo, a quienes no se pregunta de dónde vienen) se
     le deja buscarlo por el nombre del país (js/codigos-telefono.js). */
  const CT = window.CodigosTelefono;
  const textoCR = () => (CT.lista(idioma).find((x) => x.iso === "CR") || {}).texto || "Costa Rica (+506)";
  function pintarCodigosTel() {
    const dl = $("codigos-tel"); dl.textContent = "";
    CT.lista(idioma).forEach((x) => { const o = document.createElement("option"); o.value = x.texto; dl.append(o); });
  }

  /* El HTML de la tarjeta es fijo: lo único que cambia es `k`, el prefijo de
     los id que arma esta página («p1», «p2»…). Ningún dato que escribe una
     persona entra por acá; los valores se ponen después, con .value y
     textContent. */
  function plantilla(k) {
    const id = (x) => k + "-" + x;
    return `
      <header class="px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span class="font-semibold grow" data-titulo></span>
        <span class="flex items-center gap-x-3 ml-auto">
          <span data-estado class="metro-estado hidden"></span>
          <button type="button" data-plegar aria-expanded="true" aria-controls="${id("cuerpo")}" class="hidden text-sm underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded">Plegar</button>
          <button type="button" data-quitar class="hidden text-sm underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded">Quitar</button>
        </span>
      </header>
      <div id="${id("cuerpo")}" data-cuerpo class="p-4 sm:p-5 space-y-6">
        <div data-paso="1" data-no-parqueo><label for="${id("rol")}" class="block text-sm font-semibold mb-1">Se inscribe como${AST}</label><select id="${id("rol")}" data-campo data-rol></select></div>
        <!-- En un grupo, lo que casi siempre es igual al delegado (de dónde viene, nacionalidad, documento, club,
             provincia y cantón, y el viaje de quien viene de afuera) no se repite en cada tarjeta: se resume aquí y
             sigue al delegado; «Cambiar para esta persona» lo abre (pedido del dueño, 6/12/2026). -->
        <div data-paso="1 3" data-igual-grupo hidden class="rounded-xl bg-brand-50 dark:bg-brand-950 p-3 text-sm space-y-1">
          <p><strong>Igual que el delegado:</strong> <span data-igual-resumen></span></p>
          <button type="button" data-igual-cambiar class="text-sm underline font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">Cambiar para esta persona</button>
        </div>
        <p data-paso="1" data-igual-volver hidden><button type="button" data-igual-usar class="text-sm underline font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">Usar lo mismo que el delegado</button></p>
        <div data-paso="1" data-no-simple data-igual-oculto class="flex flex-wrap items-center gap-4" role="radiogroup" aria-label="¿De dónde viene?"><span class="text-sm font-semibold">¿De dónde viene?${AST}</span><label class="flex items-center gap-2"><input type="radio" name="${id("origen")}" value="cr" checked> De Costa Rica</label><label class="flex items-center gap-2"><input type="radio" name="${id("origen")}" value="fuera"> De otro país</label></div>
        <!-- Condición y accesibilidad: al principio del paso 1 (lo pidió el dueño, 27/11/2026), para
             que quien la necesita la diga antes de todo lo demás. -->
        <details data-paso="1" data-no-simple data-plegable-condicion class="metro-plegable space-y-2"><summary><span>Condición y accesibilidad</span> <span data-resumen-condicion class="text-sm font-normal text-brand-600 dark:text-brand-300"></span></summary>
          <label class="flex items-start gap-2 text-sm"><input type="checkbox" data-condicion value="sordo" class="mt-1"> <span>Atleta sordo (opta por el premio de mejor atleta sordo del Metropolitano B)</span></label>
          <label class="flex items-start gap-2 text-sm"><input type="checkbox" data-condicion value="ciego" class="mt-1"> <span>Atleta ciego o de baja visión (opta por el premio de mejor atleta ciego o de baja visión)</span></label>
          <label class="flex items-start gap-2 text-sm"><input type="checkbox" data-condicion value="silla" class="mt-1"> <span>Usa silla de ruedas o necesita una mesa accesible</span></label>
          <p data-aviso-condicion class="hidden text-xs text-brand-600 dark:text-brand-300">Para optar por esos premios hay que estar validado antes por la asociación: sordos, adas.costarica@gmail.com (8333-2510, solo texto o video en LESCO); ciegos y baja visión, ADAES, adaescr@gmail.com (6021-0579).</p>
          <div><label for="${id("acc")}" class="block text-sm font-semibold mb-1">¿Algo más que necesite? (tablero para ciegos, intérprete, otra)</label><input id="${id("acc")}" data-campo data-c="accesibilidad" maxlength="300"></div>
        </details>

        <div data-paso="1" data-bloque-fide class="space-y-3">
          <p class="font-semibold" data-fide-pregunta>ID FIDE</p>
          <!-- Al jugador de Costa Rica no se le pregunta «¿Tiene ID FIDE?»: se busca por el nombre, y si no
               aparece toca «No tiene ID FIDE» (data-boton-sin-fide). Los radios siguen siendo el dato (6/12/2026). -->
          <div data-fide-radios class="flex flex-wrap gap-4"><label class="flex items-center gap-2"><input type="radio" name="${id("fide")}" value="si" checked> Tiene ID FIDE</label><label class="flex items-center gap-2"><input type="radio" name="${id("fide")}" value="no"> No tiene ID FIDE</label></div>
          <p data-origen-ayuda class="text-sm rounded-xl bg-brand-50 dark:bg-brand-950 p-3"></p>
          <div data-caja-fide class="space-y-3">
            <div data-caja-buscar><label for="${id("buscar")}" class="block text-sm font-semibold mb-1"><span data-buscar-etiqueta>Escribe el nombre (apellido primero) o el ID FIDE</span><span data-ast-buscar>${AST}</span></label>
              <input id="${id("buscar")}" data-campo data-buscar type="search" autocomplete="off" placeholder="Ejemplo: 6400000  —  o  Mora, Ana" aria-describedby="${id("buscar-ayuda")}">
              <p id="${id("buscar-ayuda")}" class="text-xs text-brand-500 dark:text-brand-300 mt-1" data-buscar-ayuda>Buscamos en la lista oficial de FIDE mientras escribes. Toca el nombre para elegirlo.</p></div>
            <p data-estado-fide class="text-sm" role="status" aria-live="polite"></p>
            <ul data-resultados class="space-y-2" aria-label="Jugadores encontrados en la lista de FIDE"></ul>
            <div data-elegido class="hidden rounded-xl border-2 border-accent-500 bg-accent-50 dark:bg-brand-950 p-4" tabindex="-1" aria-live="polite"></div>
          </div>
          <div data-sin-fide class="hidden rounded-xl bg-brand-50 dark:bg-brand-950 p-4 text-sm text-brand-700 dark:text-brand-200 space-y-3">
            <div><label for="${id("fed")}" class="block text-sm font-semibold mb-1">¿De qué país es su federación?${AST}</label><select id="${id("fed")}" data-campo data-federacion></select></div>
            <p data-caja-boton-con-fide class="hidden"><button type="button" data-boton-con-fide class="text-sm underline font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">Sí tiene ID FIDE: buscarlo</button></p>
            <p data-fed-cr><strong>Es de Costa Rica: la FCA le tramita el ID FIDE</strong> con su nombre completo, cédula, fecha de nacimiento y correo, que se llenan abajo. Sin ID FIDE juega el Metropolitano B, el U14 o el blitz.</p>
            <!-- Sin ID FIDE no se comprueba la licencia de la FCA: paga la de un torneo (pedido del dueño, 1/12/2026). -->
            <p data-licencia-sin-fide class="hidden font-semibold ${ROJO}">Sin ID FIDE no se puede comprobar la licencia de la FCA: se suma la licencia de un torneo (₡5 000), como dice el reglamento de la FCA.</p>
            <p data-fed-fuera class="hidden font-semibold ${ROJO}">Para jugar necesita ID FIDE, y fuera de Costa Rica lo tramita su propia federación, no la FCA. Escríbale cuanto antes a su federación para que se lo pida a FIDE; la inscripción se puede mandar ya, y el ID se agrega cuando lo tenga.</p>
          </div>
        </div>

        <div data-paso="1" class="grid sm:grid-cols-2 gap-4">
          <div><label for="${id("nombre")}" class="block text-sm font-semibold mb-1">Nombre(s)${AST}</label><input id="${id("nombre")}" data-campo data-c="nombre" maxlength="80" autocomplete="off" aria-describedby="${id("nombre-fide")}"></div>
          <div><label for="${id("apellidos")}" class="block text-sm font-semibold mb-1">Apellidos${AST}</label><input id="${id("apellidos")}" data-campo data-c="apellidos" maxlength="80" autocomplete="off" aria-describedby="${id("nombre-fide")}"></div>
          <p id="${id("nombre-fide")}" data-nombre-bloqueado class="hidden sm:col-span-2 text-sm font-semibold">🔒 El nombre y los apellidos son los de FIDE para el ID elegido, y no se pueden cambiar: así salen en el torneo. Si no es esta persona, busque otro ID arriba.</p>
          <div data-caja-nombre-fide class="sm:col-span-2 hidden space-y-2">
            <p data-estado-nombre class="text-sm" role="status" aria-live="polite"></p>
            <ul data-resultados-nombre class="space-y-2" aria-label="Jugadores de FIDE con ese nombre"></ul>
          </div>
          <p data-caja-boton-sin-fide class="hidden sm:col-span-2"><button type="button" data-boton-sin-fide class="text-sm underline font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">No tiene ID FIDE</button></p>
          <div data-no-simple><label for="${id("nacimiento")}" class="block text-sm font-semibold mb-1">Fecha de nacimiento${AST}</label><input id="${id("nacimiento")}" data-campo data-c="nacimiento" type="date" min="1920-01-01" max="2022-12-31"><p data-aviso-nac class="text-xs mt-1 ${ROJO}" aria-live="polite"></p></div>
          <div data-no-simple><label for="${id("sexo")}" class="block text-sm font-semibold mb-1">Sexo${AST}</label><select id="${id("sexo")}" data-campo data-c="sexo"><option value="">Elige…</option><option value="f">Femenino</option><option value="m">Masculino</option></select></div>
          <div data-no-simple data-sin-doc-fide data-igual-oculto><label for="${id("nacionalidad")}" class="block text-sm font-semibold mb-1">Nacionalidad${AST}</label><input id="${id("nacionalidad")}" data-campo data-c="nacionalidad" list="paises" maxlength="60" value="Costa Rica" aria-describedby="${id("nac-fide")}"><p id="${id("nac-fide")}" data-nac-bloqueada class="hidden text-xs font-semibold mt-1">🔒 Es la de su federación en FIDE, como la bandera del gafete: no se puede cambiar.</p></div>
          <div data-caja-pais data-no-simple><label for="${id("pais")}" class="block text-sm font-semibold mb-1">País donde vive${AST}</label><input id="${id("pais")}" data-campo data-c="pais_residencia" list="paises" maxlength="60" value="Costa Rica"></div>
          <div data-no-simple data-contacto-propio data-sin-doc-fide data-doc-fide data-igual-oculto><label for="${id("doctipo")}" class="block text-sm font-semibold mb-1">Documento de identidad${AST}</label><select id="${id("doctipo")}" data-campo data-c="documento_tipo"><option value="cedula">Cédula de Costa Rica</option><option value="dimex">DIMEX (residente en Costa Rica)</option><option value="pasaporte">Pasaporte</option><option value="otro">Documento de identidad de otro país</option></select></div>
          <div data-no-parqueo data-contacto-propio data-sin-doc-fide data-doc-fide><label for="${id("doc")}" class="block text-sm font-semibold mb-1"><span data-lbl-doc>Número de documento</span>${AST}</label><input id="${id("doc")}" data-campo data-c="documento" maxlength="30" placeholder="1-2345-0678"></div>
          <div data-contacto-propio data-contacto-opcional><label for="${id("correo")}" class="block text-sm font-semibold mb-1">Correo electrónico<span data-ast-contacto>${AST}</span></label><input id="${id("correo")}" data-campo data-c="correo" type="email" maxlength="120" autocomplete="email" inputmode="email"></div>
          <div data-contacto-propio data-contacto-opcional><label for="${id("tel")}" class="block text-sm font-semibold mb-1">Teléfono o WhatsApp<span data-ast-contacto>${AST}</span></label>
            <div data-caja-tel-pais class="hidden mb-2"><label for="${id("telpais")}" class="block text-xs font-semibold mb-1">Código del país (escribe el país para buscarlo)</label><input id="${id("telpais")}" data-campo data-c="tel_pais" list="codigos-tel" maxlength="60" autocomplete="off" placeholder="Guatemala (+502)"></div>
            <input id="${id("tel")}" data-campo data-c="telefono" type="tel" maxlength="25" autocomplete="tel-national" placeholder="8888 1234"></div>
          <!-- En un grupo, el correo y el teléfono de cada integrante son opcionales: plegados tras un botón. -->
          <p data-caja-mostrar-contacto hidden class="sm:col-span-2"><button type="button" data-mostrar-contacto class="text-left text-sm underline font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">+ Agregar su correo y teléfono (opcional)</button></p>
          <div data-no-simple data-igual-oculto class="sm:col-span-2"><label for="${id("club")}" class="block text-sm font-semibold mb-1">Club, academia o colegio</label><input id="${id("club")}" data-campo data-c="club" maxlength="100"></div>
        </div>
        <!-- El acompañante: a qué jugador acompaña (opcional); si ese jugador se hospeda en el
             Estadio, puede pedir hospedaje y alimentación (lo decidió el dueño, 27/11/2026). -->
        <div data-paso="1" data-solo-acomp class="hidden space-y-2">
          <div><label for="${id("visita")}" class="block text-sm font-semibold mb-1">¿A qué jugador acompaña? (opcional)</label><input id="${id("visita")}" data-campo data-c="visita" maxlength="120" placeholder="Nombre del jugador"></div>
          <label data-visita-hospeda class="flex items-start gap-2 text-sm"><input type="checkbox" data-c="visita_hospeda" class="mt-1 h-4 w-4 shrink-0"> <span>Ese jugador se hospeda en el Estadio Nacional (así puedo pedir hospedaje y alimentación)</span></label>
        </div>
        <!-- Quien viene de otro país en un grupo no da documento, correo ni teléfono: de todo responde el delegado (pedido del dueño, 29/11/2026). -->
        <p data-paso="1" data-nota-extranjero class="hidden text-sm rounded-xl bg-brand-50 dark:bg-brand-950 p-3">Viene de otro país con el grupo: su documento, su correo y su teléfono no se piden. De todo lo suyo responde el delegado.</p>
        <!-- El jugador de un grupo con ID FIDE no da nacionalidad ni documento: lo identifica FIDE (pedido del dueño, 5/12/2026). -->
        <p data-paso="1" data-nota-fide-grupo class="hidden text-sm rounded-xl bg-brand-50 dark:bg-brand-950 p-3">Con el ID FIDE elegido no se piden su nacionalidad ni su documento: FIDE ya identifica a esta persona, y de lo demás responde el delegado.</p>
        <!-- Con el ID FIDE elegido no se pide el documento, también a quien se inscribe solo (7/12/2026). -->
        <p data-paso="1" data-nota-fide-doc class="hidden text-sm rounded-xl bg-brand-50 dark:bg-brand-950 p-3">Con el ID FIDE elegido no se pide su documento: FIDE ya identifica a esta persona.</p>
        <p data-paso="1" data-nota-contacto class="hidden text-xs text-brand-500 dark:text-brand-300">En un grupo, el correo y el teléfono de cada integrante son opcionales: la organización le escribe al delegado.</p>

        <div data-paso="1" data-caja-responsable class="hidden rounded-xl border border-brand-200 dark:border-brand-700 p-4 space-y-3">
          <p class="font-semibold">Es menor de edad: su madre, padre o la persona responsable en el torneo</p>
          <div class="grid sm:grid-cols-2 gap-4">
            <div><label for="${id("rnom")}" class="block text-sm font-semibold mb-1">Nombre completo<span data-ast-resp>${AST}</span></label><input id="${id("rnom")}" data-campo data-c="resp_nombre" maxlength="100"></div>
            <div><label for="${id("rpar")}" class="block text-sm font-semibold mb-1">Parentesco</label><input id="${id("rpar")}" data-campo data-c="resp_parentesco" maxlength="40" placeholder="Madre, padre, entrenador…"></div>
            <div><label for="${id("rdoc")}" class="block text-sm font-semibold mb-1">Documento</label><input id="${id("rdoc")}" data-campo data-c="resp_documento" maxlength="30"></div>
            <div><label for="${id("rtel")}" class="block text-sm font-semibold mb-1">Teléfono<span data-ast-resp>${AST}</span></label><input id="${id("rtel")}" data-campo data-c="resp_telefono" type="tel" maxlength="25"></div>
          </div>
        </div>

        <!-- En un grupo, la caja de la emergencia no sale: el contacto de todos es el delegado (pedido del dueño, 5/12/2026). -->
        <div data-paso="1" data-no-simple data-caja-emergencia class="rounded-xl border border-brand-200 dark:border-brand-700 p-4 space-y-3">
          <p class="font-semibold">Contacto para una emergencia</p>
          <!-- Para un menor, casi siempre es su responsable: así no se escribe dos veces. -->
          <label data-emer-igual class="hidden flex items-start gap-2 text-sm"><input type="checkbox" data-c="emer_es_resp" class="mt-1 h-4 w-4 shrink-0"> <span>Es la misma persona responsable de arriba</span></label>
          <div data-emer-campos class="grid sm:grid-cols-3 gap-4">
            <div><label for="${id("enom")}" class="block text-sm font-semibold mb-1">Nombre${AST}</label><input id="${id("enom")}" data-campo data-c="emer_nombre" maxlength="100"></div>
            <div><label for="${id("epar")}" class="block text-sm font-semibold mb-1">Parentesco</label><input id="${id("epar")}" data-campo data-c="emer_parentesco" maxlength="40"></div>
            <div><label for="${id("etel")}" class="block text-sm font-semibold mb-1">Teléfono${AST}</label><input id="${id("etel")}" data-campo data-c="emer_telefono" type="tel" maxlength="25"></div>
          </div>
        </div>

        <p data-paso="2" data-no-parqueo data-no-juega class="hidden text-sm rounded-xl bg-brand-50 dark:bg-brand-950 p-3">No juega: no elige torneo. Sigue con el paso siguiente.</p>
        <div data-paso="2" data-no-parqueo data-bloque-torneos class="space-y-3">
          <p class="font-semibold">En qué torneo juega</p>
          <p class="text-sm text-brand-600 dark:text-brand-300">Se habilitan los que puede jugar según su Elo FIDE estándar y su fecha de nacimiento. A, B y U14 se juegan a la vez: se elige uno. El blitz se suma aparte.</p>
          <div data-clasicos class="grid sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Torneo clásico"></div>
          <label class="metro-opcion"><input type="checkbox" data-blitz class="mt-1 h-5 w-5"><span><span class="font-semibold block">Sumar el Metropolitano Blitz</span><span class="text-sm text-brand-600 dark:text-brand-300">3 min + 2 s · 30 de diciembre, 16:00 · abierto a todos</span></span></label>
        </div>

        <div data-paso="3" class="space-y-4">
          <p class="font-semibold" data-titulo-viaje data-no-parqueo>Viaje, hospedaje y alimentación</p>
          <!-- De Costa Rica no se pide el viaje: la provincia y el cantón, para las estadísticas. -->
          <div data-caja-procedencia data-no-simple data-igual-oculto class="grid sm:grid-cols-2 gap-4">
            <div><label for="${id("prov")}" class="block text-sm font-semibold mb-1">Provincia donde vive <span class="font-normal">(opcional)</span></label><select id="${id("prov")}" data-campo data-c="provincia"></select></div>
            <div><label for="${id("cant")}" class="block text-sm font-semibold mb-1">Cantón <span class="font-normal">(opcional)</span></label><select id="${id("cant")}" data-campo data-c="canton"></select></div>
          </div>
          <!-- GM, IM y WGM: la organización les da hospedaje y alimentación; de afuera, se pide solo el viaje;
               de Costa Rica, los días en que llega al Estadio Nacional y en que sale. -->
          <div data-caja-titulado class="hidden rounded-xl border-l-4 border-accent-500 bg-accent-50 dark:bg-brand-950 p-4 text-sm space-y-1"><p class="font-semibold"><span aria-hidden="true">🏆 </span>Invitado titulado</p><p data-titulado-texto></p>
            <!-- Algunos invitados se quedan en otro lado (pedido del dueño, 28/11/2026): se pregunta. Sin hospedaje, no se piden sus días ni las condiciones. -->
            <fieldset data-tit-hosp class="pt-2"><legend class="font-semibold">¿Necesita hospedaje en el Estadio Nacional?${AST}</legend>
              <div class="flex flex-wrap gap-4 mt-1"><label class="flex items-center gap-2"><input type="radio" name="${id("tit-hosp")}" value="si"> Sí, se queda en el Estadio</label><label class="flex items-center gap-2"><input type="radio" name="${id("tit-hosp")}" value="no"> No, se queda en otro lado</label></div></fieldset></div>
          <div data-caja-viaje data-no-simple data-igual-viaje class="space-y-4">
          <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div><label for="${id("lleg")}" class="block text-sm font-semibold mb-1"><span data-lbl-llegada>Día de llegada</span><span data-ast-viaje class="hidden">${AST}</span></label><input id="${id("lleg")}" data-campo data-c="llegada" type="date" min="2026-12-15" max="2027-01-05"></div>
            <div><label for="${id("sal")}" class="block text-sm font-semibold mb-1"><span data-lbl-salida>Día de salida</span><span data-ast-viaje class="hidden">${AST}</span></label><input id="${id("sal")}" data-campo data-c="salida" type="date" min="2026-12-15" max="2027-01-05"></div>
            <div data-viaje-medio><label for="${id("medio")}" class="block text-sm font-semibold mb-1">¿Cómo llega?<span data-ast-viaje class="hidden">${AST}</span></label><select id="${id("medio")}" data-campo data-c="medio" class="w-full"><option value="">Elige…</option><option value="avion">En avión</option><option value="bus">En bus internacional</option><option value="carro">En carro</option><option value="otro">De otra forma</option></select></div>
            <div data-viaje-vuelo><label for="${id("vuelo")}" class="block text-sm font-semibold mb-1"><span data-lbl-vuelo>Vuelo, bus o placa</span><span data-ast-viaje class="hidden">${AST}</span></label><input id="${id("vuelo")}" data-campo data-c="vuelo" maxlength="60" placeholder="AV 123, 14:30"></div>
          </div>
          <div data-caja-docs class="hidden grid sm:grid-cols-2 gap-4">
            <div><p class="text-sm font-semibold mb-1">Foto del tiquete (de avión o de bus)${AST}</p><label for="${id("tiq")}" class="metro-boton inline-block cursor-pointer">🎫 Elegir el tiquete<input id="${id("tiq")}" data-doc="tiquete" type="file" accept="image/*,.pdf" class="sr-only"></label><p data-doc-estado="tiquete" class="text-xs mt-1" aria-live="polite"></p></div>
            <div><p class="text-sm font-semibold mb-1">Foto del pasaporte <span class="font-normal">(opcional)</span></p><label for="${id("pas")}" class="metro-boton inline-block cursor-pointer">🛂 Elegir el pasaporte<input id="${id("pas")}" data-doc="pasaporte" type="file" accept="image/*,.pdf" class="sr-only"></label><p data-doc-estado="pasaporte" class="text-xs mt-1" aria-live="polite"></p></div>
          </div>
          </div>
          <div data-caja-hosp-alim data-no-parqueo class="space-y-4">
          <p data-hosp-lleno class="hidden text-sm font-semibold rounded-xl bg-brand-50 dark:bg-brand-950 p-3">El hospedaje del Estadio Nacional ya está lleno: no quedan camas para las noches del torneo.</p>
          <!-- Cerrado para los jugadores nuevos (pedido del dueño, 19/12/2026): que le escriban, por si puede acomodarlos. -->
          <div data-hosp-cerrado class="hidden text-sm rounded-xl bg-brand-50 dark:bg-brand-950 p-3 space-y-2">
            <p class="font-semibold">El hospedaje del Estadio Nacional ya está lleno para los jugadores nuevos.</p>
            <p>Puedes inscribirte sin hospedaje. Si lo necesitas, escríbele antes a la organización por WhatsApp: se revisa si todavía hay dónde acomodarte, pero no es seguro.</p>
            <p><a data-hosp-whatsapp href="https://wa.me/50683092291?text=${encodeURIComponent("Hola, quiero inscribirme en el Metropolitano 2026 y necesito hospedaje. ¿Hay forma de acomodarme?")}" target="_blank" rel="noopener" class="underline font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">Preguntar por el hospedaje al 8309-2291<span class="sr-only"> (se abre en otra pestaña)</span></a></p>
          </div>
          <!-- Lleno: la lista de espera (pedido del dueño, 29/11/2026). No aparta cama; la organización escribe si se libera una. -->
          <label data-hosp-espera class="hidden flex items-start gap-3 text-sm"><input type="checkbox" data-c="hospedaje_espera" class="mt-1 h-4 w-4 shrink-0"> <span>Anotarme en la lista de espera del hospedaje: si se libera una cama, la organización me escribe.</span></label>
          <!-- Las camas que quedan, solo cuando de verdad son pocas (30 o menos): la cifra es la real. -->
          <p data-hosp-cupo class="hidden text-sm font-semibold text-brand-600 dark:text-brand-300"></p>
          <div data-hosp-pregunta class="flex flex-wrap items-center gap-4"><span class="text-sm font-semibold">¿Necesita hospedaje?</span><label class="flex items-center gap-2"><input type="radio" name="${id("hosp")}" value="no" checked> No</label><label class="flex items-center gap-2"><input type="radio" name="${id("hosp")}" value="si"> Sí</label></div>
          <div data-caja-hosp class="hidden grid sm:grid-cols-2 gap-4">
            <div><label for="${id("hdes")}" class="block text-sm font-semibold mb-1">Desde (noche de llegada)${AST}</label><input id="${id("hdes")}" data-campo data-c="hospedaje_desde" type="date" min="2026-12-25" max="2027-01-02" value="2026-12-25"></div>
            <div><label for="${id("hhas")}" class="block text-sm font-semibold mb-1">Hasta (día de salida)${AST}</label><input id="${id("hhas")}" data-campo data-c="hospedaje_hasta" type="date" min="2026-12-26" max="2027-01-03" value="2026-12-31"></div>
            <div class="sm:col-span-2 rounded-xl border-l-4 border-accent-500 bg-accent-50 dark:bg-brand-950 p-3 text-sm"><p class="font-semibold">Las habitaciones no son individuales: son compartidas.</p><p class="mt-1">La organización asigna con quién se comparte, y procura ubicar juntas a las familias y a las delegaciones.</p></div>
            <div><label for="${id("hab")}" class="block text-sm font-semibold mb-1">¿Con quién prefiere compartir?</label><select id="${id("hab")}" data-campo data-c="habitacion"><option value="organizacion">Con quien asigne la organización</option><option value="compartida">Con su familia, su delegación o sus acompañantes</option></select></div>
            <div><label for="${id("acomp")}" class="block text-sm font-semibold mb-1">Acompañantes que vienen con esta persona y no se inscriben aparte</label><input id="${id("acomp")}" data-campo data-c="acompanantes" type="number" min="0" max="6" value="0"></div>
            <div data-acomp-lista class="sm:col-span-2 space-y-3"></div>
            <label class="sm:col-span-2 flex items-start gap-3 text-sm"><input type="checkbox" data-c="acepta_compartir" class="mt-1 h-4 w-4 shrink-0"> <span>Acepto que la habitación es compartida y que puede tocarme compartirla con otras personas que asigne la organización.${AST}</span></label>
          </div>
          <!-- El menor que se hospeda (pedido del dueño, 20/12/2026): con qué persona adulta se queda. La base también lo exige. -->
          <div data-caja-hosp-con class="hidden rounded-xl border border-brand-200 dark:border-brand-700 p-4"><label for="${id("hcon")}" class="block text-sm font-semibold mb-1">Es menor de edad: ¿con qué persona adulta se va a quedar en el hospedaje?${AST}</label><input id="${id("hcon")}" data-campo data-c="hospedaje_con" maxlength="120" autocomplete="off" aria-describedby="${id("hcon-ayuda")}"><p id="${id("hcon-ayuda")}" class="text-xs mt-1 text-brand-600 dark:text-brand-300">Nombre y apellidos de quien duerme en el Estadio Nacional con esta persona: su madre, su padre, su entrenador o su delegado.</p></div>
          <details data-plegable-comidas class="metro-plegable space-y-3"><summary><span>Alimentación</span> <span data-resumen-comidas class="text-sm font-normal text-brand-600 dark:text-brand-300"></span></summary>
          <!-- «¿Va a necesitar alimentación?»: con «Sí», las comidas, los días y el
               plato de cada una con quién lo prepara (js/metropolitano-menu.js), que
               se cobra con la inscripción; con «Aún no lo sé», lo que podría
               necesitar, sin costo (para la estimación de los platos de más), y si
               quiere, el menú solo para mirar; con «No», nada. -->
          <!-- El contacto de la alimentación (pedido del dueño, 1/12/2026): Angie, la encargada, y para qué
               sirve lo que se marca (planificar: a algunas personas la comida se la da la organización).
               Desde el 2/12/2026 la alimentación es de Angie, por aparte (se le pide y se le paga a ella), y
               aquí va su menú (js/metropolitano-alimentacion.js). Ver «La alimentación es de Angie». -->
          <div data-alim-contacto class="mt-3 rounded-xl border border-brand-200 dark:border-brand-700 p-3 text-sm space-y-1">
            <p><strong>La alimentación la ofrece Angie, por aparte</strong><span>: se le pide y se le paga directamente a ella. La organización no la vende ni la cobra.</span></p>
            <p class="flex flex-wrap gap-x-4 gap-y-1"><a href="tel:+50688636822" class="underline font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">Llamar al 8863-6822</a><a href="https://wa.me/50688636822" target="_blank" rel="noopener" class="underline font-semibold rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">Escribirle por WhatsApp<span class="sr-only"> (se abre en otra pestaña)</span></a></p>
            <details data-menu-angie class="pt-1"><summary class="font-semibold cursor-pointer rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">Ver el menú de Angie (26 al 30 de diciembre)</summary><div data-menu-angie-lista class="mt-1"></div></details>
            <p class="text-xs text-brand-600 dark:text-brand-300">Lo que marques aquí no compra la comida: es para planificar, porque a los GM, IM y WGM invitados y a los árbitros (el almuerzo) se la da la organización.</p>
          </div>
          <div data-caja-alim-pregunta>
          <!-- Al árbitro la organización le da el almuerzo (pedido del dueño, 28/11/2026): se le avisa y se le
               pregunta si quiere apartar desayunos o cenas, y qué días. -->
          <!-- Al invitado (GM, IM o WGM: las bases le dan la alimentación) no se le cobra, pero marca lo que va a
               requerir, para preparárselo (pedido del dueño, 28/11/2026). -->
          <p data-alim-titulado class="hidden mt-3 rounded-xl border-l-4 border-accent-500 bg-accent-50 dark:bg-brand-950 p-3 text-sm"><strong>Como invitado, la alimentación no la paga</strong><span data-alim-titulado-detalle>: se la da la organización (desayuno, almuerzo y cena). Marque igual los tiempos de comida que va a requerir (y el plato, si hay menú), para preparárselos. Lo que va a comer está en el menú de Angie.</span></p>
          <p data-alim-arbitro class="hidden mt-3 rounded-xl border-l-4 border-accent-500 bg-accent-50 dark:bg-brand-950 p-3 text-sm"><strong>Al árbitro, el almuerzo se lo da la organización</strong> todos los días del torneo, sin costo: es el almuerzo del menú de Angie. Los desayunos y las cenas, si los quiere, se los pide y se los paga a ella.</p>
          <fieldset class="mt-3"><legend class="text-sm font-semibold"><span data-alim-pregunta-texto>¿Va a necesitar alimentación durante el torneo?</span><span data-ast-alim>${AST}</span></legend>
            <div class="flex flex-wrap gap-4 mt-1">
              <label class="flex items-center gap-2"><input type="radio" name="${k}-alim" value="si" data-alim> Sí</label>
              <label class="flex items-center gap-2"><input type="radio" name="${k}-alim" value="tal_vez" data-alim> Aún no lo sé</label>
              <label class="flex items-center gap-2"><input type="radio" name="${k}-alim" value="no" data-alim> No</label>
            </div></fieldset>
          </div>
          <div data-caja-alim class="hidden space-y-3 mt-3">
          <!-- Con «Sí»: día por día, los tiempos de comida que va a adquirir y, si esa comida
               tiene menú, el plato de ese día (lo pidió el dueño, 27/11/2026). -->
          <fieldset data-caja-dias-comida class="hidden space-y-2"><legend class="text-sm font-semibold">Marca cada día los tiempos de comida que va a adquirir${AST}</legend>
            <div data-dias-comida class="space-y-2"></div>
          </fieldset>
          <p data-alim-texto-tal-vez class="text-sm font-semibold">¿Qué comidas cree que podría necesitar?${AST}</p>
          <div data-comidas-tal-vez class="flex flex-wrap items-center gap-4">
            <label data-tal-vez-comida="desayuno" class="flex items-center gap-2"><input type="checkbox" data-comida value="desayuno"> Desayuno</label>
            <label data-tal-vez-comida="almuerzo" class="flex items-center gap-2"><input type="checkbox" data-comida value="almuerzo"> Almuerzo</label>
            <label data-tal-vez-comida="cena" class="flex items-center gap-2"><input type="checkbox" data-comida value="cena"> Cena</label></div>
          <div data-caja-comidas class="hidden grid sm:grid-cols-2 gap-4">
            <div><label for="${id("cdes")}" class="block text-sm font-semibold mb-1">Desde${AST}</label><input id="${id("cdes")}" data-campo data-c="comidas_desde" type="date" min="2026-12-26" max="2027-01-03" value="2026-12-26"></div>
            <div><label for="${id("chas")}" class="block text-sm font-semibold mb-1">Hasta${AST}</label><input id="${id("chas")}" data-campo data-c="comidas_hasta" type="date" min="2026-12-26" max="2027-01-03" value="2026-12-30"></div>
          </div>
          <fieldset data-alim-ver class="hidden"><legend class="text-sm font-semibold">¿Quiere ver cuáles serán las opciones y sus precios?</legend>
            <div class="flex flex-wrap gap-4 mt-1">
              <label class="flex items-center gap-2"><input type="radio" name="${k}-alim-ver" value="si" data-alim-ver-op> Sí, quiero verlas</label>
              <label class="flex items-center gap-2"><input type="radio" name="${k}-alim-ver" value="no" data-alim-ver-op> Por ahora no</label>
            </div></fieldset>
          <div data-menus class="space-y-4"></div>
          <p data-alim-nota-menu class="text-xs text-brand-500 dark:text-brand-300">La alimentación con menú se paga con la inscripción: en cada día marcado elige el plato y quién te lo prepara. Se cobra cada plato y se suma al total.</p>
          <p data-alim-nota-solicitud class="text-xs text-brand-500 dark:text-brand-300">Marcar aquí no compra la comida: se le pide y se le paga directamente a Angie (a los GM, IM y WGM invitados se la da la organización, como dicen las bases).</p>
          <p data-alim-nota-tal-vez class="text-xs text-brand-500 dark:text-brand-300">No se cobra ni se reserva nada: nos sirve para preparar platos de más, por si al final decide comer con nosotros.</p>
          </div>
          <!-- Fuera de la caja de las comidas: el árbitro la llena aunque no aparte nada. -->
          <div data-caja-dieta class="mt-3"><label for="${id("dieta")}" class="block text-sm font-semibold mb-1">Dieta especial o alergias</label><input id="${id("dieta")}" data-campo data-c="dieta" maxlength="300" placeholder="Vegetariana, sin gluten, alergia a los mariscos…"></div>
          </details>
          </div>
        </div>

        <!-- Las condiciones del hospedaje (js/metropolitano-hospedaje.js): a quien
             lo pide y a los titulados invitados, que duermen ahí. Se aceptan
             persona por persona y la base lo exige. -->
        <div data-paso="3" data-caja-condiciones class="hidden space-y-2 rounded-xl border-2 border-accent-500 p-4">
          <p class="font-semibold"><span aria-hidden="true">🛏️ </span>Condiciones del hospedaje en el Estadio Nacional</p>
          <div data-condiciones-texto data-no-traducir class="text-sm max-h-72 overflow-y-auto pr-2" tabindex="0" role="region" aria-label="Condiciones del hospedaje en el Estadio Nacional"></div>
          <p class="text-xs text-brand-600 dark:text-brand-300">Desliza dentro del cuadro para leerlas todas: también dicen qué hay que traer.</p>
          <label class="flex items-start gap-3 text-sm font-semibold"><input type="checkbox" data-c="acepta_hospedaje" class="mt-1 h-4 w-4 shrink-0"> <span><span data-acepto-hospedaje data-no-traducir></span>${AST}</span></label>
        </div>

        <!-- El parqueo: solo si administración lo ofrece y queda algún día con
             espacio (metropolitano_parqueo_ver). Se aparta por día: se marcan
             los días que lo usa (un día lleno no se puede marcar) y hasta dos
             placas, que comparten el mismo espacio. -->
        <div data-paso="3" data-caja-parqueo class="hidden space-y-2">
          <p class="font-semibold"><span aria-hidden="true">🚗 </span>Parqueo</p>
          <label data-no-parqueo class="flex items-start gap-2 text-sm"><input type="checkbox" data-c="parqueo" class="mt-1 h-4 w-4 shrink-0"> <span>Necesita parqueo en el Estadio Nacional, para carro o moto <span data-parqueo-precio></span></span></label>
          <div data-caja-placa class="hidden space-y-3">
            <fieldset><legend class="text-sm font-semibold">¿Qué días lo usa?${AST}</legend>
              <p class="text-xs text-brand-600 dark:text-brand-300">El espacio queda apartado solo los días que marques, y se cobra por día.</p>
              <div data-parqueo-dias class="mt-1 flex flex-wrap gap-x-4 gap-y-2"></div>
            </fieldset>
            <div class="grid sm:grid-cols-2 gap-3 max-w-lg">
              <div><label for="${id("placa")}" class="block text-sm font-semibold mb-1">Placa del vehículo${AST}</label><input id="${id("placa")}" data-campo data-c="placa" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="BCD123" aria-describedby="${id("placa-ayuda")}"></div>
              <div><label for="${id("placa2")}" class="block text-sm font-semibold mb-1">Otra placa (si a veces viene en otro vehículo)</label><input id="${id("placa2")}" data-campo data-c="placa2" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="MOT456" aria-describedby="${id("placa-ayuda")}"></div>
            </div>
            <p id="${id("placa-ayuda")}" class="text-xs text-brand-600 dark:text-brand-300">Es un solo espacio por día: entra un vehículo a la vez. Si un día ya entró con una de las placas, ese día el espacio cuenta como usado. Se paga con la inscripción.</p>
          </div>
        </div>

        <!-- El código de descuento que da la organización (rifas, inscripciones donadas): vale una
             vez y sirve para lo que diga (la inscripción, la alimentación o el parqueo), a cualquier rol.
             Casi nadie tiene uno: va plegado, y se abre solo si ya tiene algo (6/12/2026). -->
        <details data-paso="3" data-caja-codigo data-plegable-codigo class="metro-plegable space-y-2">
          <summary><span id="${id("cod-titulo")}">¿Tiene un código de descuento?</span></summary>
          <div class="flex flex-wrap gap-2"><input id="${id("cod")}" aria-labelledby="${id("cod-titulo")}" data-campo data-codigo-entrada maxlength="13" placeholder="MET-XXXX-XXXX" autocomplete="off" autocapitalize="characters" class="max-w-[14rem]"><button type="button" data-codigo-aplicar class="metro-boton">Aplicar el código</button></div>
          <p data-codigo-estado class="text-sm" aria-live="polite"></p>
        </details>

        <!-- Al acompañante no se le pide foto, ni opcional (pedido del dueño, 5/12/2026). -->
        <div data-paso="1" data-no-parqueo data-caja-foto class="space-y-2">
          <p class="font-semibold">Foto tamaño pasaporte<span data-foto-ast>${AST}</span><span data-foto-opcional class="hidden font-normal text-sm"> (opcional)</span></p>
          <p class="text-sm text-brand-600 dark:text-brand-300">De frente, de los hombros hacia arriba, con fondo claro y sin lentes oscuros ni gorra. Va en el gafete.</p>
          <!-- Tomarla con la cámara de este aparato (js/camara-foto.js) o elegir una guardada.
               Si la cámara no se abre en la página, la del aparato (data-foto-camara, con capture). -->
          <div class="flex flex-wrap gap-2">
            <button type="button" data-tomar-foto class="metro-boton">📸 Tomar la foto con la cámara</button>
            <label for="${id("foto")}" class="metro-boton inline-block cursor-pointer">📷 Elegir una foto guardada<input id="${id("foto")}" data-foto type="file" accept="image/*" class="sr-only"></label>
            <input data-foto-camara type="file" accept="image/*" capture="user" class="sr-only" tabindex="-1" aria-hidden="true">
          </div>
          <ul data-foto-lista class="flex flex-wrap gap-3"></ul>
          <p data-foto-estado class="text-xs text-brand-500 dark:text-brand-300" aria-live="polite"></p>
        </div>

        <label data-paso="1" data-no-parqueo class="flex items-start gap-3 rounded-xl bg-brand-50 dark:bg-brand-950 p-4 text-sm"><input type="checkbox" data-c="acepta_publicidad" class="mt-1 h-4 w-4 shrink-0"> <span><strong>Permiso para publicidad (opcional):</strong> <span data-texto-publicidad></span></span></label>
      </div>`;
  }

  function Persona(opciones) {
    const k = "p" + (++siguiente);
    const el = document.createElement("section");
    el.className = "metro-persona";
    el.dataset.paso = "1 2 3";
    el.innerHTML = plantilla(k);
    estilar(el);
    const q = (s) => el.querySelector(s);
    const c = (nombre) => el.querySelector('[data-c="' + nombre + '"]');
    const yo = { el, k, esDelegado: !!opciones.esDelegado, elegido: null, clasico: null, tocado: false, foto: null, fotoImg: null, codigo: null,
      igualGrupo: true, verContacto: false };

    // Los roles que puede tener esta tarjeta.
    const roles = opciones.soloParqueo ? ["parqueo"] : yo.esDelegado ? ["delegado", "jugador", "entrenador", "arbitro"] : ["jugador", "entrenador", "arbitro", "acompanante"];
    const selRol = q("[data-rol]");
    roles.forEach((r) => {
      const o = document.createElement("option"); o.value = r;
      o.textContent = r === "delegado" ? "Delegado o encargado (no juega)" : r === "jugador" && yo.esDelegado ? "Delegado que también juega" : r === "entrenador" && yo.esDelegado ? "Delegado y entrenador" : r === "arbitro" && yo.esDelegado ? "Delegado y árbitro" : R.ROLES[r].nombre;
      selRol.append(o);
    });
    selRol.value = roles.includes(opciones.rol) ? opciones.rol : roles[0];
    yo.rol = () => selRol.value;

    const sinFide = () => el.querySelector('input[name="' + k + '-fide"]:checked').value === "no";
    yo.sinFide = sinFide;
    // GM, IM y WGM que juegan: la organización les da hospedaje y alimentación (las bases).
    function esTitulado() { return yo.rol() === "jugador" && !sinFide() && !!yo.elegido && R.TITULOS_GRATIS.includes(String(yo.elegido.titulo || "").toUpperCase()); }
    yo.titulado = esTitulado;
    // De otro país en un grupo, sin ser el delegado: el delegado responde por todo (sin documento, correo ni teléfono).
    const sinContactoPropio = () => esGrupo() && !yo.esDelegado && !esSimple() && deAfuera();
    /* El jugador de un grupo con su ID FIDE elegido no da nacionalidad ni documento: FIDE trae
       su nombre, su federación (de ahí sale la nacionalidad) y su año de nacimiento, y de lo
       demás responde el delegado (pedido del dueño, 5/12/2026). Sin ID FIDE sí se piden: la FCA
       necesita la cédula para tramitárselo. La base acepta lo mismo (interno.metropolitano_persona). */
    const sinDocPorFide = () => esGrupo() && !yo.esDelegado && !esSimple() && yo.rol() === "jugador" && !!yo.elegido && !sinFide();
    /* Al jugador con su ID FIDE elegido no se le pide el documento, también si se inscribe solo
       (pedido del dueño, 7/12/2026): el ID lo identifica. Al delegado, sí. La base acepta lo mismo
       (interno.metropolitano_persona, 20261207012542). */
    const sinNumeroDoc = () => yo.rol() === "jugador" && !!yo.elegido && !sinFide() && !(esGrupo() && yo.esDelegado);
    // El invitado: ¿se queda en el Estadio Nacional? (null: todavía no responde).
    const titHospRespuesta = () => { const r = el.querySelector('input[name="' + k + '-tit-hosp"]:checked'); return r ? r.value : null; };
    const titHosp = () => esTitulado() && titHospRespuesta() === "si";
    yo.titHosp = titHosp;
    const comidaFuera = (cm) => (yo.rol() === "arbitro" && cm === "almuerzo") || (esTitulado() && titHospRespuesta() === "no" && cm === "desayuno");
    // Lleno, no se ofrece (y lo que estaba marcado se quita).
    const hospedajeLleno = () => !!(HOSPEDAJE.limite && HOSPEDAJE.lleno);
    // Cerrado solo para los jugadores nuevos (no para su acompañante, el delegado ni el árbitro); la base también lo rechaza.
    const hospedajeCerrado = () => !!HOSPEDAJE.jugadores_cerrado && yo.rol() === "jugador" && !esTitulado();
    const sinHospedaje = () => hospedajeLleno() || hospedajeCerrado();
    /* El entrenador y el acompañante: solo nombre, documento, correo, teléfono,
       parqueo y las autorizaciones (la foto, opcional). El hospedaje y la
       alimentación, solo si vienen con una delegación o el acompañante acompaña
       a un atleta que se hospeda (lo decidió el dueño, 27/11/2026; la base lo exige). */
    const esSimple = () => yo.rol() === "entrenador" || yo.rol() === "acompanante" || yo.rol() === "parqueo";
    // El teléfono con su código: de Costa Rica, el +506 sin pedirlo; si no, el que buscó.
    const conCodigoTel = () => deAfuera() || esSimple();
    const telefonoCompleto = () => (v("telefono") ? CT.componer(conCodigoTel() ? CT.codigoDe(v("tel_pais")) || "+506" : "+506", v("telefono")) : "");
    yo.telefonoCompleto = telefonoCompleto;
    yo.esSimple = esSimple;
    const visitaHospeda = () => yo.rol() === "acompanante" && v("visita").length >= 3 && c("visita_hospeda").checked;
    const permiteEstadia = () => !esSimple() || esGrupo() || visitaHospeda();
    const hospeda = () => permiteEstadia() && !esTitulado() && !sinHospedaje() && el.querySelector('input[name="' + k + '-hosp"]:checked').value === "si";
    // La alimentación: «si», «tal_vez», «no» o "" (sin responder). Al titulado
    // se la da la organización: no se le pregunta.
    const alim = () => { if (!permiteEstadia()) return "no"; const r = el.querySelector('input[name="' + k + '-alim"]:checked'); return r ? r.value : ""; };
    /* Con «Sí», la alimentación se marca día por día: cada celda es un día y un
       tiempo de comida, con el plato de ese día si esa comida tiene menú.
       `yo.celdas` guarda lo marcado (dia|comida → id del plato o ""), también
       mientras la cuadrícula se vuelve a pintar. */
    yo.celdas = new Map();
    const celdas = () => [...yo.celdas.entries()].map(([kk, menu]) => { const [dia, comida] = kk.split("|"); return { dia, comida, menu: menu || null }; })
      .sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : window.MetroMenu.COMIDAS.indexOf(a.comida) - window.MetroMenu.COMIDAS.indexOf(b.comida)));
    // Con «Aún no lo sé», las comidas que podría necesitar (casillas de siempre).
    const marcadasTalVez = () => [...el.querySelectorAll("[data-comida]:checked")].map((x) => x.value);
    const marcadas = () => (alim() === "si" ? window.MetroMenu.COMIDAS.filter((cm) => celdas().some((x) => x.comida === cm)) : marcadasTalVez());
    const comidas = () => (alim() === "si" ? marcadas() : []);
    // Del primero al último día marcado (las cuentas de la base y la logística los usan).
    const diasComida = () => { const ds = celdas().map((x) => x.dia).sort(); return ds.length ? [ds[0], ds[ds.length - 1]] : [null, null]; };
    const celdasSi = () => (alim() === "si" ? celdas() : []);
    // Con «Aún no lo sé»: las comidas y los días que podría necesitar.
    const talVez = () => (alim() === "tal_vez" ? { comidas: marcadasTalVez(), desde: v("comidas_desde"), hasta: v("comidas_hasta") } : null);
    const verMenu = () => { const r = el.querySelector('input[name="' + k + '-alim-ver"]:checked'); return r ? r.value === "si" : false; };
    // (Antes se elegía un plato por comida para todos los días; queda para el borrador viejo.)
    const eleccion = () => ({});
    yo.menuElegido = yo.menuElegido || {};
    const costoComidas = () => window.MetroMenu.costoDias(celdasSi(), idioma);
    yo.alim = alim; yo.talVez = talVez; yo.eleccion = eleccion; yo.costoComidas = costoComidas; yo.celdasSi = celdasSi;
    /* La cuadrícula: una fila por día, con sus tres tiempos; al marcar uno con
       menú aparece la lista de platos de ese día. Se vuelve a pintar solo si
       cambia el idioma o el menú, y lo marcado se conserva. */
    let claveDiasComida = "";
    function pintarDiasComida() {
      const M = window.MetroMenu, caja = q("[data-dias-comida]");
      const clave = idioma + "|" + M.COMIDAS.map((cm) => M.de(cm).map((p) => p.id).join(",")).join(";");
      if (clave === claveDiasComida) return;
      claveDiasComida = clave;
      caja.textContent = "";
      const nombres = M.TX[idioma] || M.TX.es;
      M.DIAS.forEach((dia) => {
        const fila = document.createElement("div"); fila.className = "rounded-lg border border-brand-200 dark:border-brand-700 p-2 flex flex-wrap items-start gap-x-5 gap-y-2";
        const d = document.createElement("p"); d.className = "w-full sm:w-28 text-sm font-semibold"; d.textContent = diaCorto(dia); d.dataset.noTraducir = ""; d.lang = idioma;
        fila.append(d);
        M.COMIDAS.forEach((cm) => {
          const kk = dia + "|" + cm, caja2 = document.createElement("div"); caja2.className = "space-y-1"; caja2.dataset.celdaComida = cm; caja2.hidden = comidaFuera(cm);
          const l = document.createElement("label"); l.className = "flex items-center gap-2 text-sm";
          const cb = document.createElement("input"); cb.type = "checkbox"; cb.className = "h-4 w-4"; cb.dataset.celda = kk; cb.checked = yo.celdas.has(kk);
          cb.setAttribute("aria-label", nombres.comida[cm] + ", " + diaCorto(dia));
          const s = document.createElement("span"); s.textContent = nombres.comida[cm]; s.dataset.noTraducir = ""; s.lang = idioma;
          l.append(cb, s); caja2.append(l);
          if (M.hay(cm)) {
            const sel = document.createElement("select"); sel.dataset.platoCelda = kk; sel.className = "text-sm rounded border border-brand-200 dark:border-brand-700 bg-white dark:bg-brand-950 px-1 py-1 max-w-[16rem]";
            sel.setAttribute("aria-label", nombres.elige[cm] + ", " + diaCorto(dia)); sel.dataset.noTraducir = ""; sel.lang = idioma;
            const o0 = document.createElement("option"); o0.value = ""; o0.textContent = nombres.elige[cm] + "…"; sel.append(o0);
            M.de(cm).forEach((p) => { const o = document.createElement("option"); o.value = p.id; o.textContent = p.nombre + " · " + (p.cocina || nombres.organizacion) + " · " + (Number(p.precio_usd) > 0 ? M.dinero(p.precio_usd) : nombres.sinCosto); sel.append(o); });
            sel.value = yo.celdas.get(kk) || ""; sel.hidden = !cb.checked;
            sel.addEventListener("change", () => { if (yo.celdas.has(kk)) yo.celdas.set(kk, sel.value); });
            caja2.append(sel);
          }
          cb.addEventListener("change", () => {
            if (cb.checked) yo.celdas.set(kk, (caja2.querySelector("select") || {}).value || ""); else yo.celdas.delete(kk);
            const sel = caja2.querySelector("select"); if (sel) sel.hidden = !cb.checked;
          });
          fila.append(caja2);
        });
        caja.append(fila);
      });
    }

    /* Lo que se ve de la alimentación según la respuesta. Los menús se vuelven
       a pintar solo cuando cambia lo que muestran (no a cada tecla: se perdería
       el foco del plato que se está eligiendo), y lo elegido se conserva. */
    let claveMenus = "";
    function pintarAlimentacion() {
      const M = window.MetroMenu, a = alim(), tit = esTitulado(), arb = yo.rol() === "arbitro";
      q("[data-caja-alim-pregunta]").classList.remove("hidden");
      q("[data-alim-titulado]").classList.toggle("hidden", !tit);
      // El árbitro: el almuerzo es de la organización, así que no se marca ni se cobra.
      q("[data-alim-arbitro]").classList.toggle("hidden", !arb);
      q("[data-alim-pregunta-texto]").textContent = arb ? "¿Quiere apartar desayunos o cenas?" : "¿Va a necesitar alimentación durante el torneo?";
      if (tit) q("[data-alim-titulado-detalle]").textContent = titHospRespuesta() === "no" ? ": sin hospedaje, la organización le da el almuerzo y la cena (el desayuno no). Marque igual los que va a requerir (y el plato, si hay menú), para preparárselos. Lo que va a comer está en el menú de Angie." : ": se la da la organización (desayuno, almuerzo y cena). Marque igual los tiempos de comida que va a requerir (y el plato, si hay menú), para preparárselos. Lo que va a comer está en el menú de Angie.";
      // El menú de Angie, en el idioma de la página (se vuelve a pintar solo si cambia el idioma).
      const menuAngie = q("[data-menu-angie-lista]");
      if (menuAngie && window.MetropolitanoAlimentacion && menuAngie.dataset.pintado !== idioma) {
        menuAngie.dataset.pintado = idioma;
        window.MetropolitanoAlimentacion.pintar(menuAngie, idioma);
      }
      // Lo que no se ofrece no se marca: se borra de lo marcado y su casilla se esconde.
      window.MetroMenu.COMIDAS.forEach((cm) => {
        const fuera = comidaFuera(cm);
        if (fuera) {
          [...yo.celdas.keys()].filter((kk) => kk.endsWith("|" + cm)).forEach((kk) => yo.celdas.delete(kk));
          el.querySelectorAll('[data-comida][value="' + cm + '"]').forEach((x) => { x.checked = false; });
        }
        el.querySelectorAll('[data-celda-comida="' + cm + '"]').forEach((x) => { x.hidden = fuera; if (fuera) { const cb = x.querySelector("input"); if (cb) cb.checked = false; } });
        const tv = q('[data-tal-vez-comida="' + cm + '"]'); if (tv) tv.classList.toggle("hidden", fuera);
      });
      q("[data-caja-alim]").classList.toggle("hidden", !(a === "si" || a === "tal_vez"));
      q("[data-caja-dias-comida]").classList.toggle("hidden", a !== "si");
      if (a === "si") pintarDiasComida();
      q("[data-comidas-tal-vez]").classList.toggle("hidden", a !== "tal_vez");
      q("[data-alim-texto-tal-vez]").classList.toggle("hidden", a !== "tal_vez");
      q("[data-caja-comidas]").classList.toggle("hidden", a !== "tal_vez" || !marcadas().length);
      const conMenu = marcadas().filter((c) => M.hay(c));
      q("[data-alim-ver]").classList.toggle("hidden", a !== "tal_vez" || !M.hayAlguno());
      q("[data-alim-nota-menu]").classList.toggle("hidden", a !== "si" || !conMenu.length || tit);
      q("[data-alim-nota-solicitud]").classList.toggle("hidden", a !== "si" || !marcadas().some((c) => !M.hay(c)));
      q("[data-alim-nota-tal-vez]").classList.toggle("hidden", a !== "tal_vez");
      // La dieta y las alergias: de quien come con nosotros (el árbitro siempre: almuerza con la organización).
      q("[data-caja-dieta]").classList.toggle("hidden", a !== "si" && !arb);
      // Con «Sí», el menú de cada comida marcada, para elegir; con «Aún no lo
      // sé» y «Sí, quiero verlas», todos los menús, solo para mirar.
      const mostrar = a === "si" ? conMenu : a === "tal_vez" && verMenu() ? M.COMIDAS.filter((c) => M.hay(c)) : [];
      Object.assign(yo.menuElegido, eleccion());
      const clave = [idioma, a, mostrar.join(","), M.hayAlguno()].join("|");
      if (clave !== claveMenus) {
        claveMenus = clave;
        const caja = q("[data-menus]");
        caja.textContent = "";
        mostrar.forEach((c) => {
          const d = document.createElement("div");
          // Solo para mirar: el plato de cada día se elige en la cuadrícula.
          M.pintar(d, c, { idioma, nombre: null });
          caja.append(d);
        });
      }
      // Lo plegado dice en su título qué tiene, y se abre si ya tiene algo.
      // Sin hospedaje la pregunta es opcional (la comida es de Angie, por aparte): sin responder se manda «no».
      q("[data-ast-alim]").classList.toggle("hidden", !hospeda());
      q("[data-resumen-comidas]").textContent = a === "si" ? "(Sí)" : a === "tal_vez" ? "(Aún no lo sé)" : a === "no" ? "(No)" : hospeda() ? "(Falta responder)" : "(opcional)";
      if (a === "si" || a === "tal_vez") q("[data-plegable-comidas]").open = true;
    }
    const condicion = () => [...el.querySelectorAll("[data-condicion]:checked")].map((x) => x.value);
    const parquea = () => PARQUEO.disponible && c("parqueo").checked;
    // La placa como la guarda la base: sin espacios ni guiones, en mayúscula.
    const placa = () => v("placa").toUpperCase().replace(/[^A-Z0-9]/g, "");
    // La otra placa (opcional); igual a la primera, es como si no estuviera.
    const placa2 = () => { const p2 = v("placa2").toUpperCase().replace(/[^A-Z0-9]/g, ""); return p2 && p2 !== placa() ? p2 : ""; };
    // Los días marcados, en orden.
    const parqueoDias = () => (parquea() ? [...el.querySelectorAll("[data-parqueo-dia]:checked")].map((x) => x.value).sort() : []);
    yo.parquea = parquea;
    yo.placa = placa;
    yo.placa2 = placa2;
    yo.parqueoDias = parqueoDias;
    yo.diasMarcados = [];   // del borrador, hasta que se pintan las casillas
    /* Una casilla por día del torneo, con lo que queda ese día; un día lleno
       no se puede marcar. Se vuelven a pintar solo si cambia lo que muestran
       (el idioma o lo que queda), y lo marcado se conserva. */
    let claveDias = "";
    function pintarDiasParqueo() {
      const caja = q("[data-parqueo-dias]");
      const clave = idioma + "|" + JSON.stringify(PARQUEO.dias || []);
      const marcados = caja.childElementCount ? [...caja.querySelectorAll("[data-parqueo-dia]:checked")].map((x) => x.value) : yo.diasMarcados;
      if (clave === claveDias) return;
      claveDias = clave;
      caja.textContent = "";
      R.DIAS_PARQUEO.forEach((dia) => {
        const quedan = quedanParqueo(dia), lleno = quedan === 0;
        const l = document.createElement("label"); l.className = "flex items-center gap-2 text-sm";
        const cb = document.createElement("input"); cb.type = "checkbox"; cb.value = dia; cb.dataset.parqueoDia = ""; cb.className = "h-4 w-4";
        cb.checked = !lleno && marcados.includes(dia); cb.disabled = lleno;
        const t = document.createElement("span"); t.textContent = diaCorto(dia); t.dataset.noTraducir = ""; t.lang = idioma;
        l.append(cb, t);
        if (lleno || (quedan != null && quedan <= CUPO_A_LA_VISTA)) {
          const s = document.createElement("span"); s.className = "text-xs font-semibold " + (lleno ? ROJO : "text-brand-600 dark:text-brand-300");
          s.textContent = lleno ? "(lleno)" : quedan === 1 ? "(queda 1)" : "(quedan " + quedan + ")";
          l.append(s);
        }
        caja.append(l);
      });
    }
    const v = (n) => { const x = c(n); return x ? String(x.value || "").trim() : ""; };
    yo.v = v;
    // Menor de edad y «Es la misma persona responsable» marcado.
    const esGrupoNoDelegado = () => esGrupo() && !yo.esDelegado;
    const emerEsResp = () => { const e = R.edad(v("nacimiento"), R.INICIO); return e !== null && e < 18 && c("emer_es_resp").checked; };
    // En una inscripción de una persona, lo normal es que sí; en un grupo, la emergencia es el delegado.
    c("emer_es_resp").checked = !esGrupo();

    /* ---------- la federación de quien no tiene ID FIDE ---------- */
    const selFed = q("[data-federacion]");
    // Los países, con su nombre en el idioma de la página (el navegador los sabe decir).
    yo.pintarFederaciones = () => {
      const antes = selFed.value;
      selFed.textContent = "";
      const o0 = document.createElement("option"); o0.value = ""; o0.textContent = "Elige el país…"; selFed.append(o0);
      federaciones(idioma).forEach(([cod, nombre]) => { const o = document.createElement("option"); o.value = cod; o.textContent = nombre + " (" + cod + ")"; o.dataset.noTraducir = ""; selFed.append(o); });
      selFed.value = antes;
    };
    yo.pintarFederaciones();
    selFed.value = "CRC";

    /* ---------- de dónde viene: cómo se busca en FIDE ----------
       De Costa Rica: casi nadie sabe su ID FIDE, así que se escribe el nombre
       y el ID se busca y se carga solo (el buscador queda de respaldo si no
       aparece). De otro país: primero el ID FIDE, y el nombre se llena con el
       de FIDE y queda bloqueado, para que salga el nombre real del jugador. */
    const deAfuera = () => el.querySelector('input[name="' + k + '-origen"]:checked').value === "fuera";
    // La provincia y el cantón de quien viene de Costa Rica (TSE, js/division-territorial.js).
    const DIV = window.DivisionTerritorial || [];
    const lista = (sel, xs, primera) => {
      const antes = sel.value; sel.textContent = "";
      const o0 = document.createElement("option"); o0.value = ""; o0.textContent = primera; sel.append(o0);
      xs.forEach((x) => { const o = document.createElement("option"); o.value = x; o.textContent = x; o.dataset.noTraducir = ""; sel.append(o); });
      if (xs.includes(antes)) sel.value = antes;
    };
    const cantones = () => { const pr = DIV.find((x) => x.provincia === c("provincia").value); lista(c("canton"), pr ? pr.cantones.map((x) => x.canton) : [], pr ? "Elige el cantón…" : "Primero la provincia"); };
    lista(c("provincia"), DIV.map((x) => x.provincia), "Elige la provincia…");
    cantones();
    c("provincia").addEventListener("change", cantones);
    c("acompanantes").addEventListener("input", () => pintarAcompanantes());
    /* Los acompañantes que vienen con la persona: los datos de cada uno, para
       el registro completo (y la exoneración los cubre también). */
    const ACOMP = [["nombre", "Nombre completo", "text", 100], ["documento", "Cédula o pasaporte", "text", 30], ["nacimiento", "Fecha de nacimiento", "date", 10], ["parentesco", "Parentesco", "text", 40]];
    function pintarAcompanantes() {
      const caja = q("[data-acomp-lista]");
      const n = hospeda() ? Math.max(0, Math.min(6, Number(v("acompanantes")) || 0)) : 0;
      const ya = [...caja.querySelectorAll("[data-acomp]")];
      ya.slice(n).forEach((x) => x.remove());
      for (let i = ya.length; i < n; i++) {
        const fs = document.createElement("fieldset");
        fs.dataset.acomp = String(i);
        fs.className = "rounded-xl border border-brand-200 dark:border-brand-700 p-3 grid sm:grid-cols-2 gap-3";
        const lg = document.createElement("legend"); lg.className = "px-1 text-sm font-semibold"; lg.textContent = "Acompañante " + (i + 1);
        fs.append(lg);
        ACOMP.forEach(([campo, etiqueta, tipo, max]) => {
          const d = document.createElement("div");
          const l = document.createElement("label"); l.className = "block text-sm font-semibold mb-1"; l.htmlFor = k + "-ac" + i + "-" + campo;
          l.textContent = etiqueta;
          if (campo !== "parentesco") { const ast = document.createElement("span"); ast.className = "text-red-700 dark:text-red-400"; ast.textContent = " *"; l.append(ast); }
          const inp = document.createElement("input"); inp.id = l.htmlFor; inp.type = tipo; inp.maxLength = max; inp.dataset.acompCampo = campo; inp.dataset.campo = "";
          if (tipo === "date") { inp.min = "1920-01-01"; inp.max = "2026-12-31"; }
          if (campo === "parentesco") inp.placeholder = "Madre, padre, hermano…";
          d.append(l, inp); fs.append(d);
        });
        estilar(fs);
        caja.append(fs);
      }
    }
    yo.acompanantes = () => [...q("[data-acomp-lista]").querySelectorAll("[data-acomp]")].map((fs) => {
      const o = {}; fs.querySelectorAll("[data-acomp-campo]").forEach((x) => { o[x.dataset.acompCampo] = x.value.trim(); }); return o;
    });
    yo.ponerProcedencia = (prov, cant) => { c("provincia").value = prov || ""; cantones(); c("canton").value = cant || ""; };
    yo.deAfuera = deAfuera;
    let sinResultadoPorNombre = false;
    function bloquearNombre(si) {
      [c("nombre"), c("apellidos"), c("nacionalidad")].forEach((x) => { x.readOnly = si; x.classList.toggle("metro-bloqueado", si); });
      q("[data-nombre-bloqueado]").classList.toggle("hidden", !si);
      q("[data-nac-bloqueada]").classList.toggle("hidden", !si);
    }
    el.querySelectorAll('input[name="' + k + '-origen"]').forEach((r) => r.addEventListener("change", () => {
      const afuera = deAfuera();
      yo.elegido = null; pintarElegido(); bloquearNombre(false);
      buscarEl.value = ""; q("[data-resultados]").textContent = ""; q("[data-estado-fide]").textContent = "";
      q("[data-caja-nombre-fide]").classList.add("hidden"); sinResultadoPorNombre = false;
      if (afuera) {
        ["nacionalidad", "pais_residencia"].forEach((n) => { if (/^costa rica$/i.test(v(n))) c(n).value = ""; });
        if (c("documento_tipo").value === "cedula") c("documento_tipo").value = "pasaporte";
        if (selFed.value === "CRC") selFed.value = "";
        // El teléfono de afuera: se busca su código (el de Costa Rica no le sirve).
        if (CT.codigoDe(v("tel_pais")) === "+506") c("tel_pais").value = "";
      } else {
        ["nacionalidad", "pais_residencia"].forEach((n) => { if (!v(n)) c(n).value = "Costa Rica"; });
        if (!selFed.value) selFed.value = "CRC";
      }
      recalcular();
    }));

    /* ---------- el ID FIDE ---------- */
    let espera = null, turno = 0;
    const buscarEl = q("[data-buscar]");
    buscarEl.addEventListener("input", () => {
      clearTimeout(espera);
      if (deAfuera()) {
        // De otro país: solo el número del ID FIDE.
        const id = buscarEl.value.replace(/\D+/g, "").slice(0, 12);
        if (buscarEl.value !== id) buscarEl.value = id;
        if (id.length < 4) { q("[data-resultados]").textContent = ""; q("[data-estado-fide]").textContent = id ? "Escribe el número completo del ID FIDE." : ""; return; }
        q("[data-estado-fide]").textContent = "Buscando el ID FIDE " + id + "…";
        espera = setTimeout(() => buscar(id), 650);
        return;
      }
      const t = buscarEl.value.replace(/\s+/g, " ").trim();
      if (t.length < 3) { q("[data-resultados]").textContent = ""; q("[data-estado-fide]").textContent = t ? "Escribe al menos 3 letras." : ""; return; }
      q("[data-estado-fide]").textContent = "Buscando en la lista de FIDE…";
      espera = setTimeout(() => buscar(t), 650);
    });
    buscarEl.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { const b = q("[data-resultados] button"); if (b) { e.preventDefault(); b.focus(); } }
      if (e.key === "Enter") e.preventDefault();
    });
    /* Busca en FIDE. `desdeNombre`: la buscó escribir el nombre y los
       apellidos (no el buscador); si hay UNA sola persona se carga sola, y lo
       encontrado se enseña debajo de los nombres. */
    // Debajo del estado, de dónde salió lo encontrado cuando FIDE no contestó.
    function notaRespaldo(est, si) {
      let n = est.nextElementSibling && est.nextElementSibling.matches("[data-nota-respaldo]") ? est.nextElementSibling : null;
      if (!si) { if (n) n.remove(); return; }
      if (!n) { n = document.createElement("p"); n.setAttribute("data-nota-respaldo", ""); n.className = "text-xs text-brand-600 dark:text-brand-300"; est.after(n); }
      n.textContent = "FIDE no contestó: esto sale de la lista nacional de Costa Rica (ajedrezcostarica.com), con el mismo ID FIDE y su Elo FIDE.";
    }
    async function buscar(t, desdeNombre) {
      const mio = ++turno;
      let r = cacheFide.get(t.toLowerCase());
      // Si FIDE no contesta, la lista nacional de Costa Rica (PareoEloNacional.buscarFide); eso no se guarda, para volver a probar FIDE.
      if (!r) { r = await window.PareoEloNacional.buscarFide(t); if (r && r.ok && !r.respaldo) cacheFide.set(t.toLowerCase(), r); }
      if (mio !== turno) return;
      const lista = q(desdeNombre ? "[data-resultados-nombre]" : "[data-resultados]"), est = q(desdeNombre ? "[data-estado-nombre]" : "[data-estado-fide]");
      lista.textContent = "";
      notaRespaldo(est, r && r.ok && r.respaldo);
      if (desdeNombre) q("[data-caja-nombre-fide]").classList.remove("hidden");
      if (!r || !r.ok) { est.textContent = (r && r.error) || "No se pudo buscar en FIDE. Revisa la conexión e intenta de nuevo."; return; }
      if (desdeNombre && r.filas.length === 1) { elegir(r.filas[0], true); return; }
      // Un número es un ID FIDE, también de Costa Rica (7/12/2026): la persona del número exacto, o nadie.
      if (!desdeNombre && (deAfuera() || /^\d+$/.test(t))) {
        // Un ID es una persona: la del número exacto, o nadie.
        const exacto = r.filas.find((f) => String(f.fideId) === t);
        if (exacto) { elegir(exacto, false); return; }
        est.textContent = deAfuera() ? "No hay ningún jugador con el ID FIDE " + t + ". Revisa el número en ratings.fide.com; si no tiene ID FIDE, marca «No tiene ID FIDE»."
          : "No hay ningún jugador con el ID FIDE " + t + ". Revisa el número en ratings.fide.com, o escribe el nombre y los apellidos abajo.";
        return;
      }
      if (desdeNombre && !r.filas.length) { sinResultadoPorNombre = true; recalcular(); }
      if (!r.filas.length) {
        est.textContent = desdeNombre
          ? "No aparece en FIDE con ese nombre y apellidos. Si tiene ID FIDE, búsquelo en el buscador de arriba por el primer apellido o por el número; si no tiene, toque «No tiene ID FIDE»."
          : "No aparece con ese nombre. Prueba solo con el primer apellido, o con el ID FIDE. Si no tiene, toca «No tiene ID FIDE».";
        return;
      }
      est.textContent = r.filas.length === 1 ? "1 jugador encontrado. Tócalo para elegirlo."
        : (desdeNombre ? "En FIDE hay " + r.filas.length + " personas con ese nombre" : r.filas.length + " jugadores encontrados")
          + (r.hayMas ? " (hay más: escribe más del nombre)" : "") + ". Toca el que es.";
      r.filas.forEach((f) => {
        const li = document.createElement("li");
        const b = document.createElement("button");
        b.type = "button";
        b.className = "w-full text-left rounded-xl border border-brand-200 dark:border-brand-700 hover:border-accent-500 hover:bg-accent-50 dark:hover:bg-brand-800 p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        const n = document.createElement("span"); n.className = "block font-semibold"; n.textContent = (f.titulo ? f.titulo + " " : "") + f.nombre;
        const d = document.createElement("span"); d.className = "block text-xs text-brand-600 dark:text-brand-300";
        d.textContent = [f.fed, "ID " + f.fideId, f.nacimiento ? "nacido en " + f.nacimiento : null,
          "Estándar " + (f.estandar || "sin Elo"), "Rápido " + (f.rapido || "—"), "Blitz " + (f.blitz || "—")].filter(Boolean).join(" · ");
        b.append(n, d);
        b.addEventListener("click", () => elegir(f, desdeNombre));
        b.addEventListener("keydown", (e) => {
          const todos = [...lista.querySelectorAll("button")], i = todos.indexOf(b);
          if (e.key === "ArrowDown" && todos[i + 1]) { e.preventDefault(); todos[i + 1].focus(); }
          if (e.key === "ArrowUp") { e.preventDefault(); (todos[i - 1] || (desdeNombre ? c("apellidos") : buscarEl)).focus(); }
        });
        li.append(b); lista.append(li);
      });
    }
    /* FIDE escribe «Apellidos, Nombre», pero no siempre: hay fichas sin la coma
       («Ibarra Carlos Roberto», ID 6707173), y entonces todo caía en los apellidos,
       el nombre quedaba vacío y bloqueado, y la tarjeta no se podía enviar
       (lo reportó el dueño, 3/12/2026). Sin coma va primero el apellido, como en
       el resto de FIDE: con 2 o 3 palabras, la primera es el apellido; con 4 o
       más, las dos primeras (los dos apellidos de la costumbre hispana). */
    function partirNombreFide(nombre) {
      const s = String(nombre || "").trim();
      if (s.includes(",")) { const i = s.indexOf(","); return [s.slice(0, i).trim(), s.slice(i + 1).trim()]; }
      const p = s.split(/\s+/).filter(Boolean);
      if (p.length < 2) return [s, ""];
      const n = p.length >= 4 ? 2 : 1;
      return [p.slice(0, n).join(" "), p.slice(n).join(" ")];
    }
    /* ¿Lo escrito es el nombre de este jugador de FIDE? Sin tildes ni
       mayúsculas, el primer apellido tiene que ser el mismo, y el primer
       nombre escrito, uno de los de FIDE (o al revés: «Jose» por «Jose
       Pablo»). Basta un apellido en común no: la mamá «Alemán Ramírez» y su
       hijo «Jiménez Alemán» comparten uno y son dos personas. Sin nombre
       escrito, no es el mismo (se llena con el de FIDE). */
    function esElMismoNombre(nombre, apellidos, noFide, apFide) {
      const pal = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-zñ]+/).filter(Boolean);
      const n = pal(nombre), a = pal(apellidos), nf = pal(noFide), af = pal(apFide);
      if (!a.length || !af.length || a[0] !== af[0]) return false;
      if (!nf.length) return true;
      return n.length > 0 && (nf.includes(n[0]) || n.includes(nf[0]));
    }
    function elegir(f, desdeNombre) {
      yo.elegido = f;
      q("[data-resultados]").textContent = ""; q("[data-estado-fide]").textContent = "";
      q("[data-resultados-nombre]").textContent = "";
      buscarEl.value = f.fideId;
      // Si lo escribió la persona y ES el de este jugador, se queda como lo
      // escribió (FIDE no lleva tildes: «Jimenez» por «Jiménez»). Si es de otra
      // persona, se pone el de FIDE: quien inscribe a un hijo escribía su propio
      // nombre, el buscador encontraba al hijo por un apellido en común, y el
      // gafete salía con el nombre del papá o la mamá (lo reportó el dueño,
      // 9/12/2026: «YENY Aleman RAMIREZ» con el ID de Cristian Jiménez Alemán).
      const [ap, no] = partirNombreFide(f.nombre);
      yo.nombreCambiado = null;
      if (deAfuera()) {
        // De otro país: el nombre es el de FIDE, y no se cambia.
        c("nombre").value = no || ""; c("apellidos").value = ap || "";
        // Y el código del teléfono, el de su país (si no eligió otro).
        const isoTel = window.GafetesBanderas.FIDE[f.fed];
        const deSuPais = isoTel && CT.lista(idioma).find((x) => x.iso === String(isoTel).toUpperCase());
        if (deSuPais && !CT.codigoDe(v("tel_pais"))) c("tel_pais").value = deSuPais.texto;
        bloquearNombre(true);
      } else if (!esElMismoNombre(v("nombre"), v("apellidos"), no, ap)) {
        const escrito = [v("nombre"), v("apellidos")].filter(Boolean).join(" ");
        if (no) { c("nombre").value = no; c("apellidos").value = ap; } else c("apellidos").value = ap;
        if (escrito) yo.nombreCambiado = escrito;
      }
      // Lo que ya dice FIDE no se vuelve a pedir: un título femenino (WGM, WIM…)
      // dice el sexo, y la federación de quien viene de afuera, su nacionalidad.
      // Solo si está vacío: lo escrito por la persona manda.
      if (!v("sexo") && /^W/.test(String(f.titulo || "").toUpperCase())) c("sexo").value = "f";
      // De otro país con ID FIDE: la nacionalidad (y la bandera del gafete, que es su
      // federación) son las de FIDE y no se cambian (lo pidió el dueño, 27/11/2026).
      if (deAfuera()) {
        const iso = window.GafetesBanderas.FIDE[f.fed];
        try { if (iso && iso.length === 2) c("nacionalidad").value = new Intl.DisplayNames(["es"], { type: "region" }).of(iso.toUpperCase()) || v("nacionalidad"); } catch (e) { /* queda la escrita */ }
      }
      const est = q("[data-estado-nombre]");
      est.textContent = "✓ ID FIDE " + f.fideId + " cargado: " + (f.titulo ? f.titulo + " " : "") + f.nombre + " · " + f.fed
        + (f.nacimiento ? " · nacido en " + f.nacimiento : "") + " · Elo estándar " + (f.estandar || "sin Elo") + ". Si no es esta persona, búsquela arriba.";
      pintarTitulo();
      q("[data-caja-nombre-fide]").classList.remove("hidden");
      pintarElegido(); recalcular();
      if (!desdeNombre) q("[data-elegido]").focus();
    }

    // Al escribir el nombre y los apellidos se busca solo en FIDE, como
    // «Apellidos, Nombre» (lo que mejor encuentra su buscador) y sin tildes.
    let esperaNombre = null;
    const buscarPorNombre = () => {
      clearTimeout(esperaNombre);
      const rol = yo.rol();
      if (yo.elegido || sinFide() || deAfuera() || (rol !== "jugador" && rol !== "entrenador" && rol !== "arbitro")) return;
      sinResultadoPorNombre = false;
      const limpio = (x) => v(x).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z ,.'-]+/g, " ").replace(/\s+/g, " ").trim();
      const nom = limpio("nombre"), ape = limpio("apellidos");
      if (nom.length < 2 || ape.length < 2) { q("[data-caja-nombre-fide]").classList.add("hidden"); return; }
      q("[data-caja-nombre-fide]").classList.remove("hidden");
      q("[data-estado-nombre]").textContent = "Buscando su ID FIDE…";
      esperaNombre = setTimeout(() => buscar(ape + ", " + nom, true), 800);
    };
    c("nombre").addEventListener("input", buscarPorNombre);
    c("apellidos").addEventListener("input", buscarPorNombre);
    function pintarElegido() {
      const caja = q("[data-elegido]"), f = yo.elegido;
      caja.textContent = ""; caja.classList.toggle("hidden", !f);
      if (!f) return;
      const t = document.createElement("p"); t.className = "font-bold text-brand-800 dark:text-white";
      t.textContent = "✓ Elegido: " + (f.titulo ? f.titulo + " " : "") + f.nombre;
      const d = document.createElement("p"); d.className = "text-sm mt-1";
      d.textContent = "ID FIDE " + f.fideId + " · " + f.fed + (f.nacimiento ? " · nacido en " + f.nacimiento : "")
        + " · Elo estándar " + (f.estandar || "sin Elo") + ", rápido " + (f.rapido || "—") + ", blitz " + (f.blitz || "—");
      // Si lo escrito era de otra persona, se dice: así quien inscribe a su hijo
      // ve que el gafete lleva el nombre del jugador, no el suyo.
      let av = null;
      if (yo.nombreCambiado) {
        av = document.createElement("p"); av.className = "text-sm mt-2 font-semibold"; av.dataset.nombreCambiado = "";
        av.textContent = "El nombre y los apellidos se cambiaron por los del jugador elegido. Lo que estaba escrito (" + yo.nombreCambiado
          + ") es de otra persona, y el gafete lleva el nombre de quien juega.";
      }
      const b = document.createElement("button"); b.type = "button";
      b.className = "mt-2 text-sm underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
      b.textContent = "No es esta persona: buscar otra vez";
      b.addEventListener("click", () => {
        yo.elegido = null; pintarElegido(); q("[data-caja-nombre-fide]").classList.add("hidden");
        if (deAfuera()) { bloquearNombre(false); c("nombre").value = ""; c("apellidos").value = ""; }
        else sinResultadoPorNombre = true;
        recalcular(); buscarEl.value = ""; buscarEl.focus();
      });
      caja.append(...[t, d, av, b].filter(Boolean));
      // La licencia de la FCA (pintarLicencia), debajo del elegido.
      const lic = document.createElement("p"); lic.dataset.licencia = ""; lic.setAttribute("role", "status"); lic.className = "hidden";
      caja.insertBefore(lic, b);
      pedirLicencia(f.fideId);
      pedirSinRecargo(f.fideId);
    }

    /* ¿Va sin el recargo de la tardía? Administración pone en metropolitano_sin_recargo a quien se
       apuntó a tiempo por otro lado (17/12/2026); la base cobra con la misma tabla. Ver «Sin recargo
       para quien se apuntó a tiempo por otro lado» en docs/decisiones/cuentas-y-formularios.md. */
    function pedirSinRecargo(id) {
      if (!id || SIN_RECARGO.has(String(id))) return;
      SIN_RECARGO.set(String(id), false);
      Promise.resolve(window.sb.rpc("metropolitano_sin_recargo_es", { p_fide: String(id) })).then(({ data, error }) => {
        SIN_RECARGO.set(String(id), !error && data === true);
      }, () => SIN_RECARGO.delete(String(id))).then(() => recalcular());
    }
    yo.sinRecargo = () => (esAdmin && cerroAlgo) || !!(yo.elegido && !sinFide() && SIN_RECARGO.get(String(yo.elegido.fideId)));

    /* La licencia de la FCA de quien juega por Costa Rica (pedido del dueño, 1/12/2026):
       sin la licencia activa paga la de un torneo, ₡5 000 (art. 8.b del reglamento de la
       FCA). El estado sale de la base (fca_licencia_estado: la misma lista de la FCA con la
       que cobra metropolitano_inscribir) y el cobro, de R.licenciaCrc (las mismas reglas).
       Ver «La licencia de un torneo» en docs/decisiones/cuentas-y-formularios.md. */
    function pedirLicencia(id) {
      if (!id || LIC_ESTADO.has(String(id))) { pintarLicencia(); return; }
      LIC_ESTADO.set(String(id), "buscando");
      pintarLicencia();
      Promise.resolve(window.sb.rpc("fca_licencia_estado", { p_fide: String(id) })).then(({ data, error }) => {
        LIC_ESTADO.set(String(id), error ? "error" : (data && data.estado) || null);
      }, () => LIC_ESTADO.set(String(id), "error")).then(() => recalcular());
    }
    // Lo que se sabe de la licencia de esta persona: "buscando", "error", "con", "sin", "no_aparece" o null (sin lista).
    yo.licEstado = () => (yo.elegido && !sinFide() ? LIC_ESTADO.get(String(yo.elegido.fideId)) : undefined);
    yo.licencia = () => R.licenciaCrc({ rol: yo.rol(), federacion: yo.elegido && !sinFide() ? yo.elegido.fed : selFed.value, origen: deAfuera() ? "fuera" : "cr",
      fideId: yo.elegido && !sinFide() ? yo.elegido.fideId : null, titulo: yo.elegido && !sinFide() ? yo.elegido.titulo : "", nacimiento: v("nacimiento"), estado: yo.licEstado() });
    function pintarLicencia() {
      const lic = q("[data-elegido] [data-licencia]"), sinId = q("[data-licencia-sin-fide]");
      const porCR = R.juegaPorCR({ rol: yo.rol(), federacion: yo.elegido && !sinFide() ? yo.elegido.fed : selFed.value, origen: deAfuera() ? "fuera" : "cr" });
      const cobra = yo.licencia() > 0, est = yo.licEstado();
      if (sinId) { sinId.classList.toggle("hidden", !(porCR && sinFide() && cobra)); }
      if (!lic) return;
      const t = !porCR ? "" : est === "buscando" ? "Revisando la licencia de la FCA…" : est === "error" ? "No se pudo revisar la licencia de la FCA. Revise la conexión e intente de nuevo." : est === "con" ? "✓ Licencia FCA activa."
        : (est === "sin" || est === "no_aparece") ? (cobra ? (est === "sin" ? "⚠ Según la lista de la FCA, esta persona no tiene la licencia activa: se suma la licencia de un torneo (₡5 000), como dice el reglamento de la FCA. Si ya la pagó, la lista puede ir atrasada: escriba a metropolitano@fcacostarica.com con el comprobante." : "⚠ No aparece en la lista de la FCA con este ID FIDE: se suma la licencia de un torneo (₡5 000), como dice el reglamento de la FCA. Si ya tiene la licencia, escriba a metropolitano@fcacostarica.com con el comprobante.") : "La lista de la FCA no la muestra activa, pero no paga la licencia de un torneo: es invitado titulado o mayor de 65 años.") : "";
      lic.textContent = t;
      lic.dataset.licencia = !porCR ? "" : est === "con" ? "al_dia" : est === "sin" ? "no_activa" : est === "no_aparece" ? "no_aparece" : est || "";
      lic.dataset.cobra = cobra ? "si" : "no";
      lic.className = !t ? "hidden" : "text-sm mt-1" + (est === "con" || !cobra && est !== "error" ? "" : " font-semibold " + ROJO);
    }
    const marcarFide = (val) => { const r = el.querySelector('input[name="' + k + '-fide"][value="' + val + '"]'); r.checked = true; r.dispatchEvent(new Event("change", { bubbles: true })); };
    q("[data-boton-sin-fide]").addEventListener("click", () => { marcarFide("no"); selFed.focus(); });
    q("[data-boton-con-fide]").addEventListener("click", () => { marcarFide("si"); c("apellidos").focus(); buscarPorNombre(); });
    el.querySelectorAll('input[name="' + k + '-fide"]').forEach((r) => r.addEventListener("change", () => {
      if (sinFide()) { yo.elegido = null; pintarElegido(); bloquearNombre(false); }
      recalcular();
    }));

    /* ---------- torneos, edad y lo que se ve según el rol ---------- */
    const eloEstandar = () => (sinFide() || !yo.elegido ? null : yo.elegido.estandar || null);
    yo.titulo = () => (sinFide() || !yo.elegido ? "" : yo.elegido.titulo || "");
    yo.torneos = () => (yo.rol() !== "jugador" ? [] : [yo.clasico, q("[data-blitz]").checked ? "BLITZ" : null].filter(Boolean));

    function pintarClasicos(eleg, sabeNacimiento) {
      const caja = q("[data-clasicos]");
      caja.textContent = "";
      const opciones = ["A", "B", "U14", null];
      // Si lo elegido dejó de poder jugarse, queda sin elegir (no en «Ningún clásico»).
      if (yo.clasico && (!recibe(yo.clasico) || !eleg.si.includes(yo.clasico))) { yo.clasico = null; yo.tocado = false; }
      opciones.forEach((t) => {
        const T = t ? R.TORNEOS[t] : null;
        const puede = !t || (recibe(t) && eleg.si.includes(t));
        const porque = !t ? "" : !recibe(t) ? "La inscripción de los clásicos cerró el 20 de diciembre." : eleg.no[t] || "";
        const l = document.createElement("label"); l.className = "metro-opcion";
        const r = document.createElement("input"); r.type = "radio"; r.name = k + "-clasico"; r.value = t || ""; r.className = "mt-1 h-5 w-5";
        // «Ningún clásico» se marca solo si la persona lo eligió: no arranca marcado (6/12/2026).
        r.disabled = !puede; r.checked = t ? yo.clasico === t : yo.tocado && !yo.clasico;
        r.addEventListener("change", () => { yo.clasico = t; yo.tocado = true; recalcular(); });
        const s = document.createElement("span");
        const n = document.createElement("span"); n.className = "font-semibold block"; n.textContent = T ? T.nombre : "Ningún clásico (solo el blitz)";
        const d = document.createElement("span"); d.className = "block text-sm text-brand-600 dark:text-brand-300";
        d.textContent = T ? T.ritmo + " · " + T.quien : "Si solo viene a jugar el blitz del 30 de diciembre.";
        s.append(n, d);
        if (!puede && porque) { const no = document.createElement("span"); no.className = "block text-sm font-semibold mt-1 " + ROJO; no.textContent = "No disponible: " + porque; s.append(no); }
        l.append(r, s); caja.append(l);
      });
      // Si nadie eligió, el clásico se marca solo cuando hay uno posible Y se
      // sabe cuándo nació: sin la fecha, el U14 está apagado por falta del
      // dato, no porque no le toque, y marcar el B dejaba en el B, sin que
      // nadie lo notara, a niños del U14 (la tarjeta decía «B + Blitz»).
      if (!yo.tocado) {
        // Tampoco si el otro posible ya cerró: a un niño del U14 no se le marca el B solo (23/12/2026).
        const posibles = opciones.filter((t) => t && eleg.si.includes(t));
        yo.clasico = posibles.length === 1 && recibe(posibles[0]) && sabeNacimiento ? posibles[0] : null;
        caja.querySelectorAll("input[type=radio]").forEach((r) => { r.checked = !!yo.clasico && yo.clasico === r.value; });
      }
    }

    /* ---------- en un grupo, lo que es igual al delegado ---------- */
    const IGUALES = ["nacionalidad", "documento_tipo", "club"], VIAJE = ["llegada", "salida", "medio", "vuelo"];
    // El delegado de esta inscripción (no al agregar personas a un grupo ya enviado: ahí no hay su tarjeta).
    const delegadoDe = () => { const d = personas[0]; return esGrupo() && !AGREGAR && !yo.esDelegado && d && d !== yo && d.esDelegado ? d : null; };
    const igualAhora = () => yo.igualGrupo && !!delegadoDe() && !esSimple();
    yo.igualAhora = igualAhora;
    function traerDelDelegado() {
      const d = delegadoDe();
      const r = el.querySelector('input[name="' + k + '-origen"][value="' + (d.deAfuera() ? "fuera" : "cr") + '"]');
      if (!r.checked) r.checked = true;
      const copiar = (n) => { const de = d.el.querySelector('[data-c="' + n + '"]'); if (de && c(n) && c(n).value !== de.value) c(n).value = de.value; };
      IGUALES.forEach(copiar);
      if (v("provincia") !== d.v("provincia") || v("canton") !== d.v("canton")) yo.ponerProcedencia(d.v("provincia"), d.v("canton"));
      if (!esTitulado()) VIAJE.forEach(copiar);
    }
    function pintarIgual() {
      const igual = igualAhora(), d = delegadoDe();
      el.querySelectorAll("[data-igual-oculto]").forEach((x) => { x.hidden = igual; });
      q("[data-igual-viaje]").hidden = igual && !esTitulado();
      q("[data-igual-grupo]").hidden = !igual;
      q("[data-igual-volver]").hidden = !(d && !esSimple() && !yo.igualGrupo);
      if (!igual) return;
      // El resumen: cada pedazo en su propio <span>, para que se traduzca (los datos escritos no se traducen).
      const caja = q("[data-igual-resumen]"); caja.textContent = "";
      const pedazo = (t, dato) => {
        if (!t) return;
        if (caja.childNodes.length) caja.append(" · ");
        const s = document.createElement("span"); s.textContent = t; if (dato) s.setAttribute("data-no-traducir", ""); caja.append(s);
      };
      const afuera = d.deAfuera();
      pedazo(afuera ? "De otro país" : "De Costa Rica");
      if (afuera || !/^costa rica$/i.test(v("nacionalidad"))) pedazo(v("nacionalidad"), true);
      const doc = c("documento_tipo"); if (!q("[data-sin-doc-fide]").classList.contains("hidden") && doc.selectedIndex >= 0) pedazo(doc.options[doc.selectedIndex].textContent);
      pedazo(v("club"), true);
      pedazo([v("provincia"), v("canton")].filter(Boolean).join(", "), true);
      if (afuera && !esTitulado()) pedazo("el mismo viaje");
    }
    q("[data-igual-cambiar]").addEventListener("click", () => { yo.igualGrupo = false; recalcular(); const r = el.querySelector('input[name="' + k + '-origen"]:checked'); if (r) r.focus(); });
    q("[data-igual-usar]").addEventListener("click", () => { yo.igualGrupo = true; recalcular(); q("[data-igual-cambiar]").focus(); });
    q("[data-mostrar-contacto]").addEventListener("click", () => { yo.verContacto = true; recalcular(); c("correo").focus(); });
    // Lo que cambia el delegado lo siguen las tarjetas que son igual a la suya.
    if (yo.esDelegado) {
      const seguir = () => personas.forEach((x) => { if (x !== yo && x.igualAhora && x.igualAhora()) x.recalcular(); });
      el.addEventListener("change", seguir);
      el.addEventListener("input", (ev) => { if (ev.target.matches('[data-c="nacionalidad"], [data-c="club"]')) seguir(); });
    }

    function recalcular() {
      if (igualAhora()) traerDelDelegado();
      pintarLicencia();
      const rol = yo.rol();
      const juega = rol === "jugador";
      // El árbitro pone su ID FIDE si tiene; al entrenador y al acompañante no se les pide.
      const fideSi = juega || rol === "arbitro";
      const simple = esSimple();
      el.dataset.simple = simple ? "si" : "no";
      q("[data-solo-acomp]").classList.toggle("hidden", rol !== "acompanante");
      q("[data-visita-hospeda]").classList.toggle("hidden", esGrupo());
      q("[data-foto-ast]").classList.toggle("hidden", simple);
      q("[data-foto-opcional]").classList.toggle("hidden", !simple);
      q("[data-caja-foto]").classList.toggle("hidden", rol === "acompanante");
      q("[data-lbl-doc]").textContent = simple ? "Número de cédula o pasaporte" : "Número de documento";
      q("[data-bloque-fide]").classList.toggle("hidden", !fideSi);
      q("[data-fide-pregunta]").textContent = juega ? "ID FIDE" : "ID FIDE (si tiene)";
      if (!fideSi && !sinFide()) el.querySelector('input[name="' + k + '-fide"][value="no"]').checked = true;
      q("[data-caja-fide]").classList.toggle("hidden", sinFide());
      const afuera = deAfuera();
      // El jugador de Costa Rica no ve la pregunta: el botón «No tiene ID FIDE» (y «Sí tiene» para volver).
      const fideSinPregunta = juega && !afuera;
      q("[data-fide-radios]").classList.toggle("hidden", fideSinPregunta);
      q("[data-caja-boton-sin-fide]").classList.toggle("hidden", !(fideSinPregunta && !sinFide()));
      q("[data-caja-boton-con-fide]").classList.toggle("hidden", !(fideSinPregunta && sinFide()));
      const tit = esTitulado();
      q("[data-caja-procedencia]").classList.toggle("hidden", afuera);
      q("[data-caja-viaje]").classList.toggle("hidden", !afuera && !titHosp());
      // El titulado de Costa Rica: solo los días en el Estadio Nacional, sin vuelo ni traslado.
      const titCR = tit && !afuera;
      q("[data-viaje-medio]").classList.toggle("hidden", titCR);
      q("[data-viaje-vuelo]").classList.toggle("hidden", titCR);
      pintarMedio();
      q("[data-lbl-llegada]").textContent = titCR ? "Día de llegada al Estadio Nacional" : "Día de llegada";
      q("[data-lbl-salida]").textContent = titCR ? "Día de salida del Estadio Nacional" : "Día de salida";
      q("[data-caja-hosp-alim]").classList.toggle("hidden", !tit && !permiteEstadia());
      q("[data-caja-titulado]").classList.toggle("hidden", !tit);
      q("[data-caja-docs]").classList.toggle("hidden", !(tit && afuera));
      q("[data-caja-docs] > div:first-child").classList.toggle("hidden", !conTiquete());
      el.querySelectorAll("[data-ast-viaje]").forEach((x) => x.classList.toggle("hidden", !tit));
      if (tit) q("[data-titulado-texto]").textContent = "Como " + yo.elegido.titulo + ", no paga la inscripción, el parqueo ni la alimentación, y si se queda en el Estadio Nacional, la organización le da el hospedaje"
        + (afuera ? ". Necesitamos su viaje: los días de llegada y de salida, cómo llega (avión, bus o carro) con su vuelo, su bus o su placa, y la foto del tiquete."
          : titHosp() ? ". Solo necesitamos el día en que llega y el día en que sale." : ".");
      q("[data-titulo-viaje]").textContent = tit ? (afuera ? "Su viaje" : "De dónde viene y sus días en el torneo")
        : afuera ? "Viaje, hospedaje y alimentación" : "De dónde viene, hospedaje y alimentación";
      q("[data-origen-ayuda]").textContent = sinFide() ? "" : afuera
        ? "Escribe primero el ID FIDE (el número): el nombre se llena solo, tal como aparece en FIDE, y no se puede cambiar."
        : "Si sabes el ID FIDE, escríbelo aquí y el nombre se llena solo. Si no, escribe el nombre y los apellidos abajo, como en la cédula: el ID FIDE se busca y se carga solo.";
      q("[data-origen-ayuda]").classList.toggle("hidden", sinFide());
      // De Costa Rica, el buscador también se ve desde el principio (7/12/2026): con el ID FIDE se
      // llenan el nombre y los apellidos; si no lo sabe, se escribe el nombre abajo y no es obligatorio.
      q("[data-caja-buscar]").classList.remove("hidden");
      q("[data-ast-buscar]").classList.toggle("hidden", !afuera);
      q("[data-buscar-etiqueta]").textContent = afuera ? "ID FIDE (el número)" : sinResultadoPorNombre ? "¿No aparece? Búsquelo por el primer apellido o por el ID FIDE" : "ID FIDE, si lo sabe (o el primer apellido)";
      buscarEl.inputMode = afuera ? "numeric" : "text";
      buscarEl.placeholder = afuera ? "Ejemplo: 3500000" : "Ejemplo: 6400000  —  o  Mora, Ana";
      q("[data-buscar-ayuda]").textContent = afuera ? "Está en el perfil del jugador en ratings.fide.com." : "Buscamos en la lista oficial de FIDE mientras escribes. Toca el nombre para elegirlo.";
      q("[data-sin-fide]").classList.toggle("hidden", !(sinFide() && juega));
      q("[data-fed-cr]").classList.toggle("hidden", selFed.value !== "CRC");
      q("[data-fed-fuera]").classList.toggle("hidden", selFed.value === "CRC");
      q("[data-bloque-torneos]").classList.toggle("hidden", !juega);
      q("[data-no-juega]").classList.toggle("hidden", juega);
      // La casilla del código se ve para todos: un código puede ser de la alimentación o del parqueo.
      // Plegada; se abre sola si ya tiene algo escrito o aplicado.
      if (yo.codigo || q("[data-codigo-entrada]").value) q("[data-plegable-codigo]").open = true;
      const contactoOpcional = esGrupo() && !yo.esDelegado;
      el.querySelectorAll("[data-ast-contacto]").forEach((x) => x.classList.toggle("hidden", contactoOpcional));
      q("[data-nota-contacto]").classList.toggle("hidden", !contactoOpcional);
      // Plegados tras «+ Agregar su correo y teléfono» mientras estén vacíos.
      const plegarContacto = contactoOpcional && !yo.verContacto && !v("correo") && !v("telefono");
      el.querySelectorAll("[data-contacto-opcional]").forEach((x) => { x.hidden = plegarContacto; });
      q("[data-caja-mostrar-contacto]").hidden = !plegarContacto || sinContactoPropio();
      if (plegarContacto) q("[data-nota-contacto]").classList.add("hidden");
      pintarIgual();

      const nac = v("nacimiento");
      const anioFide = !sinFide() && yo.elegido ? yo.elegido.nacimiento : null;
      q("[data-aviso-nac]").textContent = anioFide && nac && Number(nac.slice(0, 4)) !== anioFide ? "En FIDE aparece nacido en " + anioFide + ". Revisa la fecha." : "";
      const e = R.edad(nac, R.INICIO);
      // En un grupo, el responsable del menor es el delegado o encargado: la caja ni sale
      // (pedido del dueño, 5/12/2026). Al delegado menor de edad sí se le pide.
      q("[data-caja-responsable]").classList.toggle("hidden", !(e !== null && e < 18) || esGrupoNoDelegado());
      // El menor: su contacto de emergencia puede ser el mismo responsable.
      q("[data-emer-igual]").classList.toggle("hidden", !(e !== null && e < 18));
      // En un grupo, el contacto de quien no es el delegado es el delegado: no se le pide.
      const emerDelegado = esGrupo();   // también al delegado mismo (pedido del dueño, 5/12/2026)
      q("[data-caja-emergencia]").classList.toggle("hidden", emerDelegado);
      if (emerDelegado) q("[data-emer-igual]").classList.add("hidden");
      q("[data-emer-campos]").classList.toggle("hidden", emerDelegado || emerEsResp());
      // De Costa Rica, vive en Costa Rica: no se pregunta.
      // El país donde vive ya no se pregunta (pedido del dueño, 29/11/2026): de Costa Rica, Costa Rica;
      // de otro país, el de su nacionalidad. Quien viene de afuera, por omisión, con pasaporte.
      q("[data-caja-pais]").classList.add("hidden");
      c("pais_residencia").value = afuera ? (v("nacionalidad") || "") : "Costa Rica";
      if (afuera && c("documento_tipo").value === "cedula") c("documento_tipo").value = "pasaporte";
      const sinPropio = sinContactoPropio();
      const porFide = sinDocPorFide();
      const sinDoc = sinNumeroDoc();
      el.querySelectorAll("[data-contacto-propio], [data-sin-doc-fide]").forEach((x) => x.classList.toggle("hidden",
        (sinPropio && x.hasAttribute("data-contacto-propio")) || (porFide && x.hasAttribute("data-sin-doc-fide")) || (sinDoc && x.hasAttribute("data-doc-fide"))));
      q("[data-nota-fide-doc]").classList.toggle("hidden", !sinDoc || porFide || sinPropio);
      q("[data-nota-extranjero]").classList.toggle("hidden", !sinPropio);
      q("[data-nota-fide-grupo]").classList.toggle("hidden", !porFide || sinPropio);
      if (sinPropio) q("[data-nota-contacto]").classList.add("hidden");
      if (juega) {
        pintarClasicos(R.elegibles(eloEstandar(), nac || anioFide || null), !!(nac || anioFide));
        // Con los clásicos cerrados queda marcado el blitz; si lo marcó esto y no la
        // persona, se suelta al abrirle los clásicos a administración (no se le cobra).
        const bl = q("[data-blitz]");
        if (!plazo.clasicos) { if (!bl.checked) { bl.checked = true; yo.blitzSolo = true; } }
        else if (yo.blitzSolo) { yo.blitzSolo = false; bl.checked = false; }
      }
      q("[data-hosp-lleno]").classList.toggle("hidden", !hospedajeLleno() || hospedajeCerrado() || esTitulado());
      q("[data-hosp-cerrado]").classList.toggle("hidden", !hospedajeCerrado());
      q("[data-hosp-pregunta]").classList.toggle("hidden", sinHospedaje() || esTitulado());
      if (sinHospedaje()) el.querySelector('input[name="' + k + '-hosp"][value="no"]').checked = true;
      // Lleno: la lista de espera. Con pocas camas, cuántas quedan (la cifra real, nunca otra).
      const espera = hospedajeLleno() && !hospedajeCerrado() && !esTitulado() && permiteEstadia();
      q("[data-hosp-espera]").classList.toggle("hidden", !espera);
      if (!espera) c("hospedaje_espera").checked = false;
      const camas = camasQuedan();
      const hay = !sinHospedaje() && !esTitulado() && permiteEstadia() && camas != null && camas > 0;
      q("[data-hosp-cupo]").classList.toggle("hidden", !hay);
      q("[data-hosp-cupo]").textContent = !hay ? "" : camas > CUPO_A_LA_VISTA ? "Hay camas en el hospedaje del Estadio Nacional."
        : camas === 1 ? "Queda 1 cama en el hospedaje del Estadio Nacional." : "Quedan " + camas + " camas en el hospedaje del Estadio Nacional.";
      q("[data-caja-hosp]").classList.toggle("hidden", !hospeda());
      q("[data-caja-hosp-con]").classList.toggle("hidden", !menorHospeda());
      pintarAcompanantes();
      pintarAlimentacion();
      q("[data-aviso-condicion]").classList.toggle("hidden", !condicion().some((x) => x === "sordo" || x === "ciego"));
      const conCondicion = condicion().length > 0 || !!v("accesibilidad");
      q("[data-resumen-condicion]").textContent = conCondicion ? "(con lo marcado)" : "(opcional)";
      if (conCondicion) q("[data-plegable-condicion]").open = true;
      // El parqueo se ofrece mientras queden espacios; si se acabó, se quita.
      q("[data-caja-parqueo]").classList.toggle("hidden", !PARQUEO.disponible);
      if (!PARQUEO.disponible) c("parqueo").checked = false;
      // Quien compra solo el parqueo, lo pide: la casilla va marcada (y no se ve).
      if (rol === "parqueo" && PARQUEO.disponible) c("parqueo").checked = true;
      q("[data-caja-tel-pais]").classList.toggle("hidden", !conCodigoTel());
      if (conCodigoTel() && !v("tel_pais") && !deAfuera()) c("tel_pais").value = textoCR();
      q("[data-parqueo-precio]").textContent = PARQUEO.disponible
        ? (rol === "arbitro" ? "(sin costo para árbitros)" // el árbitro no lo paga (16/12/2026), como en R.precio()
          : "(" + (Number(PARQUEO.precio_crc_dia) > 0 ? R.colones(Number(PARQUEO.precio_crc_dia)) + " por día" : "sin costo") + ")") : "";
      q("[data-caja-placa]").classList.toggle("hidden", !parquea());
      pintarDiasParqueo();
      // Las condiciones del hospedaje: a quien lo pide y al titulado invitado
      // (la ropa de cama la trae él también: la organización no la da).
      const conCondiciones = hospeda() || titHosp();
      q("[data-caja-condiciones]").classList.toggle("hidden", !conCondiciones);
      if (conCondiciones && q("[data-caja-condiciones]").dataset.pintadas !== tit + idioma) {
        q("[data-caja-condiciones]").dataset.pintadas = tit + idioma;
        const H = window.MetropolitanoHospedaje, T = H.TX[idioma] || H.TX.es;
        H.pintar(q("[data-condiciones-texto]"), idioma, { titulado: tit, soloUno: true });
        q("[data-acepto-hospedaje]").textContent = tit ? T.aceptoTitulado : T.acepto;
        q("[data-condiciones-texto]").lang = idioma; q("[data-acepto-hospedaje]").lang = idioma;
      }
      q("[data-texto-publicidad]").textContent = esGrupo() && !yo.esDelegado
        ? "esta persona (o su madre o padre, si es menor) autoriza que la FCA use su nombre y la foto que se adjunta en este formulario en la publicidad del torneo: redes sociales, afiches, la página y la prensa."
        : "autorizo que la FCA use el nombre de esta persona y la foto que se adjunta en este formulario en la publicidad del torneo: redes sociales, afiches, la página y la prensa.";
      pintarTitulo();
      totales();
    }
    yo.recalcular = recalcular;
    /* Quien vuelve a llenar el formulario ya inscrito: con su ID FIDE (o su documento) y su
       fecha de nacimiento se lo reconoce y se le ofrece sumar solo el Blitz, antes de pagar
       (js/metropolitano-sumar-blitz.js; pedido del dueño, 22/12/2026). */
    yo.reconocer = () => {
      if (esGrupo() || soloParqueo() || yo.rol() !== "jugador") return;
      window.MetropolitanoSumarBlitz.reconocer(!sinFide() && yo.elegido ? String(yo.elegido.fideId) : v("documento").trim(), v("nacimiento"));
    };

    function pintarTitulo() {
      const n = [v("nombre"), v("apellidos")].filter(Boolean).join(" ");
      const i = personas.indexOf(yo) + 1;
      const rol = yo.rol();
      const queEs = yo.esDelegado ? (rol === "delegado" ? "Delegado" : rol === "jugador" ? "Delegado y jugador" : rol === "arbitro" ? "Delegado y árbitro" : "Delegado y entrenador")
        : R.rolDe(rol, v("sexo"));
      const torneo = rol === "jugador" && yo.torneos().length ? " · " + yo.torneos().map((t) => R.TORNEOS[t].corto).join(" + ") : "";
      q("[data-titulo]").textContent = (esGrupo() ? i + ". " : "") + (n || "Persona sin nombre todavía") + " — " + queEs + torneo;
      q("[data-quitar]").classList.toggle("hidden", !esGrupo() || yo.esDelegado);
      q("[data-plegar]").classList.toggle("hidden", !esGrupo());
      q("[data-quitar]").setAttribute("aria-label", "Quitar a " + (n || "esta persona") + " de la inscripción");
    }

    el.addEventListener("input", (ev) => { if (ev.target.matches('[data-c="nombre"], [data-c="apellidos"]')) pintarTitulo(); });
    el.addEventListener("change", (ev) => { if (!ev.target.matches("[data-foto], [data-foto-camara]")) recalcular(); });
    c("pais_residencia").addEventListener("change", () => {
      if (!/^costa rica$/i.test(v("pais_residencia")) && c("documento_tipo").value === "cedula") c("documento_tipo").value = "pasaporte";
    });
    q("[data-quitar]").addEventListener("click", async () => {
      const n = [v("nombre"), v("apellidos")].filter(Boolean).join(" ") || "esta persona";
      if (!(await window.Avisos.confirmar("Se quita a " + n + " de la inscripción, con todo lo que llenaste de ella.", { titulo: "¿Quitar a " + n + "?", aceptar: "Quitar de la inscripción", peligro: true }))) return;
      personas.splice(personas.indexOf(yo), 1);
      el.remove();
      guardarLuego();
      personas.forEach((p) => p.recalcular());
      $("agregar").querySelector("button").focus();
    });

    /* ---------- la foto ---------- */
    const inFoto = q("[data-foto]"), inCamara = q("[data-foto-camara]");
    // Una foto guardada, la de la cámara del aparato o la de la cámara en la página: todas pasan por acá.
    [inFoto, inCamara].forEach((inp) => inp.addEventListener("change", () => {
      const a = inp.files[0];
      inp.value = "";
      if (a) ponerFoto(a, inp === inCamara);
    }));
    q("[data-tomar-foto]").addEventListener("click", async () => {
      const estado = q("[data-foto-estado]");
      const C = window.CamaraFoto;
      const r = C && C.disponible() ? await C.abrir({ titulo: "Foto tamaño pasaporte" }) : { sin_camara: true, motivo: "" };
      if (r.archivo) { ponerFoto(r.archivo, true); return; }
      if (r.sin_camara) {
        // La cámara del aparato (en el celular abre la cámara; en una computadora, elegir el archivo).
        estado.textContent = (r.motivo ? r.motivo + " " : "") + "Se abre la cámara del aparato.";
        inCamara.click();
      }
    });
    async function ponerFoto(a, deCamara) {
      const estado = q("[data-foto-estado]");
      if (!/^image\//.test(a.type)) { estado.textContent = "«" + a.name + "» no sirve: sube una foto (JPG o PNG)."; return; }
      if (yo.foto && yo.foto.url) URL.revokeObjectURL(yo.foto.url);
      yo.foto = { archivo: a, url: URL.createObjectURL(a), ruta: null };
      yo.fotoImg = null;
      try { const img = new Image(); img.src = yo.foto.url; await img.decode(); yo.fotoImg = img; }
      catch (e) { estado.textContent = "No se pudo leer esa foto. Prueba con otra (JPG o PNG)."; yo.foto = null; return; }
      const lista = q("[data-foto-lista]"); lista.textContent = "";
      const li = document.createElement("li");
      const img = document.createElement("img"); img.src = yo.foto.url; img.alt = "Vista previa de la foto"; img.className = "w-24 h-32 object-cover rounded-lg border border-brand-200 dark:border-brand-700";
      li.append(img); lista.append(li);
      estado.textContent = deCamara ? "Foto tomada con la cámara. Si no quedó bien, tómala otra vez." : "Elegida: " + a.name;
    }

    /* ---------- el código de descuento ---------- */
    yo.codigo = null;   // { codigo, porcentaje, aplica, porcentajes, torneos } ya comprobado con la base
    const entradaCodigo = q("[data-codigo-entrada]"), estadoCodigo = q("[data-codigo-estado]");
    function pintarCodigo() {
      estadoCodigo.textContent = "";
      if (!yo.codigo) return;
      const t = document.createElement("span"); t.className = "font-semibold";
      const pct = yo.codigo.porcentaje, aplica = yo.codigo.aplica, torneos = yo.codigo.torneos, porc = yo.codigo.porcentajes;
      // Un porcentaje distinto en cada cosa (desde el 17/12/2026): «sin costo en el parqueo y 30 % de descuento en la inscripción».
      const pcts = R.porcentajesCodigo(pct, aplica, porc);
      if (new Set(Object.values(pcts).filter(Boolean)).size > 1) t.textContent = "✓ Código " + yo.codigo.codigo + ": " + R.textoCodigo(pct, aplica, torneos, porc) + ".";
      // Atado a los torneos ya pagados: lo que se agregue aparte se paga.
      else if (R.soloInscripcion(aplica) && torneos && torneos.length) t.textContent = "✓ Código " + yo.codigo.codigo + ": " + R.textoCodigo(pct, aplica, torneos) + ". Otro torneo que se agregue se paga.";
      else t.textContent = "✓ Código " + yo.codigo.codigo + ": " + (R.soloInscripcion(aplica) ? (pct === 100 ? "la inscripción no tiene costo." : pct + " % de descuento.")
        : (pct === 100 ? "sin costo en " : pct + " % de descuento en ") + R.alcanceCodigo(aplica) + ".");
      const b = document.createElement("button"); b.type = "button"; b.className = "ml-2 underline text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded"; b.textContent = "Quitar el código";
      b.addEventListener("click", () => { yo.codigo = null; entradaCodigo.value = ""; entradaCodigo.disabled = false; pintarCodigo(); recalcular(); entradaCodigo.focus(); });
      estadoCodigo.append(t, b);
    }
    q("[data-codigo-aplicar]").addEventListener("click", async () => {
      const cod = entradaCodigo.value.trim().toUpperCase();
      if (!/^MET-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(cod)) { estadoCodigo.textContent = "El código tiene la forma MET-XXXX-XXXX."; return; }
      if (personas.some((p) => p !== yo && p.codigo && p.codigo.codigo === cod)) { estadoCodigo.textContent = "Ese código ya está en otra persona de esta inscripción: vale una sola vez."; return; }
      estadoCodigo.textContent = "Revisando el código…";
      const { data, error } = await window.sb.rpc("metropolitano_codigo_ver", { p_codigo: cod });
      if (error || !data || !data.ok) { estadoCodigo.textContent = (data && data.error) || "No se pudo revisar el código. Intenta de nuevo."; return; }
      yo.codigo = { codigo: data.codigo, porcentaje: data.porcentaje, aplica: Array.isArray(data.aplica) && data.aplica.length ? data.aplica : ["inscripcion"],
        porcentajes: data.porcentajes && typeof data.porcentajes === "object" ? data.porcentajes : null,
        torneos: Array.isArray(data.torneos) && data.torneos.length ? data.torneos : null };
      entradaCodigo.value = data.codigo; entradaCodigo.disabled = true;
      pintarCodigo(); recalcular();
    });

    /* ---------- cómo llega (de otro país): avión, bus, carro u otro ----------
       Lo que se pide al lado cambia con el medio, y el tiquete (de los
       titulados de afuera) se pide si llega en avión o en bus. La organización
       no da transporte: no se ofrece (27/11/2026). */
    function conTiquete() { return v("medio") === "avion" || v("medio") === "bus" || v("medio") === ""; }
    // (una función y no una constante: se llama antes de llegar a esta línea)
    function pintarMedio() {
      const MEDIO = {
        "": ["Vuelo, bus o placa", "AV 123, 14:30"],
        avion: ["Aerolínea, vuelo y hora", "AV 123, 14:30"],
        bus: ["Empresa de bus y hora de llegada", "Tica Bus, 14:00"],
        carro: ["Placa del carro", "ABC123"],
        otro: ["¿Cómo llega?", "Cuéntanos cómo llega"],
      };
      const m = MEDIO[v("medio")] || MEDIO[""];
      q("[data-lbl-vuelo]").textContent = m[0];
      c("vuelo").placeholder = m[1];
    }
    c("medio").addEventListener("change", () => {
      pintarMedio();
      q("[data-caja-docs] > div:first-child").classList.toggle("hidden", !conTiquete());
    });

    /* ---------- el tiquete y el pasaporte (titulados de afuera) ---------- */
    yo.docs = { tiquete: null, pasaporte: null };
    el.querySelectorAll("[data-doc]").forEach((inp) => inp.addEventListener("change", () => {
      const a = inp.files[0], cual = inp.dataset.doc;
      inp.value = "";
      if (!a) return;
      const est = q('[data-doc-estado="' + cual + '"]');
      if (!/^image\//.test(a.type) && !/\.pdf$/i.test(a.name)) { est.textContent = "«" + a.name + "» no sirve: sube una foto o un PDF."; return; }
      yo.docs[cual] = { archivo: a, ruta: null };
      est.textContent = "Elegido: " + a.name;
    }));

    /* ---------- copiar lo del delegado a una persona nueva ---------- */
    yo.copiarDe = (otra) => {
      ["nacionalidad", "pais_residencia", "club", "llegada", "salida", "medio", "vuelo", "hospedaje_desde", "hospedaje_hasta", "habitacion", "comidas_desde", "comidas_hasta", "documento_tipo"]
        .forEach((n) => { if (c(n) && otra.el.querySelector('[data-c="' + n + '"]')) c(n).value = otra.el.querySelector('[data-c="' + n + '"]').value; });
      el.querySelector('input[name="' + k + '-origen"][value="' + (otra.deAfuera() ? "fuera" : "cr") + '"]').checked = true;
      yo.ponerProcedencia(otra.v("provincia"), otra.v("canton"));
      el.querySelector('input[name="' + k + '-hosp"][value="' + (otra.hospeda() ? "si" : "no") + '"]').checked = true;
      // La alimentación: la misma respuesta, las mismas comidas y los mismos platos.
      const suAlim = otra.alim();
      if (suAlim) { const r = el.querySelector('input[name="' + k + '-alim"][value="' + suAlim + '"]'); if (r) r.checked = true; }
      const suyas = [...otra.el.querySelectorAll("[data-comida]:checked")].map((x) => x.value);
      el.querySelectorAll("[data-comida]").forEach((x) => { x.checked = suyas.includes(x.value); });
      // Los mismos días, tiempos y platos del delegado (cada quien los cambia en su tarjeta).
      yo.celdas = new Map(otra.celdas); claveDiasComida = "";
      // Para una emergencia, si no se dice otra cosa, se llama al delegado.
      c("emer_nombre").value = [otra.v("nombre"), otra.v("apellidos")].filter(Boolean).join(" ");
      c("emer_parentesco").value = "Delegado";
      c("emer_es_resp").checked = false;
      c("emer_telefono").value = otra.v("telefono");
      if (c("habitacion").value === "organizacion") c("habitacion").value = "compartida";
    };
    yo.hospeda = hospeda; yo.comidas = comidas;
    // El menor de edad que pide hospedaje (o el invitado que se queda) dice con qué persona adulta.
    const menorHospeda = () => {
      if (esSimple() || !(hospeda() || titHosp())) return false;
      const e = R.edad(v("nacimiento"), R.INICIO);
      return e !== null && e < 18;
    };

    /* ---------- plegar la tarjeta (en un grupo) y lo que le falta ---------- */
    yo.plegar = (si) => {
      q("[data-cuerpo]").hidden = si;
      const b = q("[data-plegar]");
      b.setAttribute("aria-expanded", si ? "false" : "true");
      b.textContent = si ? "Abrir" : "Plegar";
    };
    yo.plegada = () => q("[data-cuerpo]").hidden;
    q("[data-plegar]").addEventListener("click", () => yo.plegar(!yo.plegada()));
    yo.pintarEstado = (faltan) => {
      const e = q("[data-estado]");
      e.classList.toggle("hidden", !esGrupo());
      e.textContent = faltan ? (faltan === 1 ? "Falta 1 dato" : "Faltan " + faltan + " datos") : "✓ Completa";
      if (faltan) e.dataset.falta = ""; else delete e.dataset.falta;
    };

    /* ---------- el borrador: lo que se guarda en el aparato ----------
       Todo lo escrito, sin las fotos ni los documentos (no caben y no deben
       quedar en el aparato) ni las casillas de aceptar, que se vuelven a marcar. */
    yo.estado = () => {
      const campos = {};
      el.querySelectorAll("[data-c]").forEach((x) => { if (!/^acepta_/.test(x.dataset.c)) campos[x.dataset.c] = x.type === "checkbox" ? x.checked : x.value; });
      return {
        rol: yo.rol(), origen: deAfuera() ? "fuera" : "cr", fide: sinFide() ? "no" : "si", fed: selFed.value,
        elegido: yo.elegido, clasico: yo.clasico, blitz: q("[data-blitz]").checked, tocado: yo.tocado,
        hosp: el.querySelector('input[name="' + k + '-hosp"]:checked').value, titHosp: titHospRespuesta(),
        comidas: [...el.querySelectorAll("[data-comida]:checked")].map((x) => x.value), condicion: condicion(),
        alim: (el.querySelector('input[name="' + k + '-alim"]:checked') || {}).value || "", verMenu: verMenu(),
        menu: Object.assign({}, yo.menuElegido, eleccion()),
        campos, acomp: yo.acompanantes(), codigo: yo.codigo, buscar: buscarEl.value, sinNombre: sinResultadoPorNombre,
        parqueoDias: [...el.querySelectorAll("[data-parqueo-dia]:checked")].map((x) => x.value),
        celdas: [...yo.celdas.entries()], igual: yo.igualGrupo, verContacto: yo.verContacto,
      };
    };
    yo.restaurar = (e) => {
      const marcar = (nombre, valor) => { const r = el.querySelector('input[name="' + k + "-" + nombre + '"][value="' + valor + '"]'); if (r) r.checked = true; };
      // Los días del parqueo: si las casillas ya están, se marcan; si no, al pintarlas.
      yo.diasMarcados = Array.isArray(e.parqueoDias) ? e.parqueoDias.filter((d) => R.DIAS_PARQUEO.includes(d)) : [];
      el.querySelectorAll("[data-parqueo-dia]").forEach((x) => { x.checked = !x.disabled && yo.diasMarcados.includes(x.value); });
      if (roles.includes(e.rol)) selRol.value = e.rol;
      marcar("origen", e.origen === "fuera" ? "fuera" : "cr");
      marcar("fide", e.fide === "no" ? "no" : "si");
      marcar("hosp", e.hosp === "si" ? "si" : "no");
      if (e.titHosp === "si" || e.titHosp === "no") marcar("tit-hosp", e.titHosp);
      selFed.value = e.fed || "";
      Object.entries(e.campos || {}).forEach(([n, x]) => {
        const f = c(n);
        if (!f || n === "canton") return;
        if (f.type === "checkbox") f.checked = !!x; else f.value = x == null ? "" : String(x);
      });
      cantones(); c("canton").value = (e.campos && e.campos.canton) || "";
      el.querySelectorAll("[data-comida]").forEach((x) => { x.checked = (e.comidas || []).includes(x.value); });
      // Un borrador de antes de la pregunta: con comidas marcadas, era un «sí».
      const suAlim = e.alim || ((e.comidas || []).length ? "si" : "");
      if (suAlim) marcar("alim", suAlim);
      if (e.verMenu) marcar("alim-ver", "si");
      yo.menuElegido = Object.assign({}, e.menu || {});
      // Los días y tiempos de comida marcados (con su plato), y la cuadrícula se vuelve a pintar.
      yo.celdas = new Map(Array.isArray(e.celdas) ? e.celdas.filter((x) => Array.isArray(x) && /^\d{4}-\d{2}-\d{2}\|(desayuno|almuerzo|cena)$/.test(x[0])) : []);
      claveDiasComida = "";
      el.querySelectorAll("[data-condicion]").forEach((x) => { x.checked = (e.condicion || []).includes(x.value); });
      q("[data-blitz]").checked = !!e.blitz;
      yo.elegido = e.elegido && e.elegido.fideId ? e.elegido : null;
      yo.clasico = e.clasico || null; yo.tocado = !!e.tocado;
      sinResultadoPorNombre = !!e.sinNombre; buscarEl.value = e.buscar || "";
      bloquearNombre(!!yo.elegido && deAfuera());
      pintarElegido();
      pintarAcompanantes();
      (e.acomp || []).forEach((a, i) => {
        const fs = q('[data-acomp="' + i + '"]');
        if (fs) fs.querySelectorAll("[data-acomp-campo]").forEach((x) => { x.value = a[x.dataset.acompCampo] || ""; });
      });
      // Un borrador de antes del resumen «Igual que el delegado» trae cada tarjeta llena aparte: se respeta.
      yo.igualGrupo = e.igual === true; yo.verContacto = !!e.verContacto;
      if (e.codigo && e.codigo.codigo) { yo.codigo = e.codigo; entradaCodigo.value = e.codigo.codigo; entradaCodigo.disabled = true; pintarCodigo(); }
      recalcular();
    };

    /* ---------- lo que se manda, y lo que falta ---------- */
    yo.armar = (metodo) => {
      // El entrenador y el acompañante: solo nombre, documento, correo y teléfono (y lo de abajo que pidan).
      const simple = esSimple();
      const rol = yo.rol(), nac = simple ? "" : v("nacimiento"), e = simple ? null : R.edad(nac, R.INICIO);
      const f = sinFide() ? null : yo.elegido;
      const errores = [];
      const contactoObligatorio = !esGrupo() || yo.esDelegado;
      // Lo escondido por ser igual al delegado no se reclama aquí: lo reclama la tarjeta del delegado.
      const falta = (campo, texto) => { if (campo && campo.closest && campo.closest("[data-igual-oculto][hidden], [data-igual-viaje][hidden]")) return; errores.push([campo, texto]); };
      if ((rol === "jugador" || rol === "arbitro") && !sinFide() && !f) falta(deAfuera() ? buscarEl : c("apellidos"), deAfuera()
        ? "Escribe el ID FIDE para cargar el nombre, o marca «No tiene ID FIDE»."
        : "Escribe el nombre y los apellidos para cargar el ID FIDE y elige a la persona, o toca «No tiene ID FIDE».");
      if (rol === "jugador" && sinFide() && !selFed.value) falta(selFed, "Elige el país de su federación.");
      if (!v("nombre") || !v("apellidos")) falta(c(!v("nombre") ? "nombre" : "apellidos"), "Falta el nombre completo.");
      if (!simple && !nac) falta(c("nacimiento"), "Falta la fecha de nacimiento.");
      if (!simple && !v("sexo")) falta(c("sexo"), "Falta el sexo.");
      const porFide = sinDocPorFide();
      if (!simple && !porFide && v("nacionalidad").length < 2) falta(c("nacionalidad"), "Falta la nacionalidad.");
      const sinPropio = sinContactoPropio();
      /* Sin documento propio (parqueo, sin contacto propio o con el ID FIDE en un
         grupo) tampoco se revisa su formato: el campo no se ve y el error no se
         podría arreglar. */
      const pideDoc = rol !== "parqueo" && !sinPropio && !porFide && !sinNumeroDoc();
      if (pideDoc && v("documento").length < 4) falta(c("documento"), "Falta el número de documento.");
      // La cédula de Costa Rica tiene 9 números (1-2345-6789) y el DIMEX, 11 o 12 (pedido del dueño, 28/11/2026).
      else if (pideDoc && !simple && v("documento_tipo") === "cedula" && v("documento").replace(/\D/g, "").length !== 9) falta(c("documento"), "La cédula de Costa Rica tiene 9 números (1-2345-6789).");
      else if (pideDoc && !simple && v("documento_tipo") === "dimex" && ![11, 12].includes(v("documento").replace(/\D/g, "").length)) falta(c("documento"), "El DIMEX tiene 11 o 12 números.");
      if (rol === "parqueo" && !parquea()) falta(c("nombre"), "El parqueo ya no está disponible.");
      if (v("telefono") && !v("telefono").startsWith("+") && conCodigoTel() && !CT.codigoDe(v("tel_pais"))) falta(c("tel_pais"), "Busca y elige el código del país del teléfono.");
      // La provincia y el cantón son para las estadísticas: opcionales (pedido del dueño, 6/12/2026). Con la provincia, el cantón.
      if (!simple && !deAfuera() && v("provincia") && !v("canton")) falta(c("canton"), "Falta el cantón donde vive.");
      if ((contactoObligatorio || v("correo")) && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v("correo"))) falta(c("correo"), "Revisa el correo electrónico.");
      if ((contactoObligatorio || v("telefono")) && v("telefono").replace(/\D/g, "").length < 7) falta(c("telefono"), "Revisa el teléfono.");
      // Un teléfono de Costa Rica tiene 8 números (pedido del dueño, 28/11/2026): el de la persona
      // cuando su código es +506, y el del responsable y el de emergencia de quien es de Costa Rica.
      // Con «+» delante, manda el código que trae: +506 y 8 números.
      const telCRMal = (tel, nacional) => {
        const t = String(tel || "").trim(), d = t.replace(/\D/g, "");
        if (!d) return false;
        return t.startsWith("+") ? d.startsWith("506") && d.length !== 11 : nacional && d.length !== 8;
      };
      const codTel = conCodigoTel() ? CT.codigoDe(v("tel_pais")) || "+506" : "+506";
      if (telCRMal(v("telefono"), codTel === "+506")) falta(c("telefono"), "Un teléfono de Costa Rica tiene 8 números: revisa el teléfono.");
      if (e !== null && e < 18 && !esGrupoNoDelegado() && telCRMal(v("resp_telefono"), !deAfuera())) falta(c("resp_telefono"), "Un teléfono de Costa Rica tiene 8 números: revisa el de la persona responsable.");
      if (!simple && !esGrupo() && !emerEsResp() && telCRMal(v("emer_telefono"), !deAfuera())) falta(c("emer_telefono"), "Un teléfono de Costa Rica tiene 8 números: revisa el de emergencia.");
      // En un grupo, el responsable de cada menor es el delegado: no se pide (la caja no sale).
      if (e !== null && e < 18 && !esGrupoNoDelegado() && (!v("resp_nombre") || !v("resp_telefono"))) falta(c("resp_nombre"), "Es menor de edad: faltan el nombre y el teléfono de la persona responsable.");
      // En un grupo, el contacto para una emergencia de cada persona es el delegado o encargado.
      // También la del delegado mismo: en un grupo no se pide ningún otro contacto (pedido del dueño, 5/12/2026).
      const delegado = !esGrupo() ? null : yo.esDelegado ? yo : personas.find((x) => x.esDelegado) || (AGREGAR ? { v: (n) => AGREGAR.delegado[n] || "" } : null);
      if (!simple && !delegado && !emerEsResp() && (!v("emer_nombre") || !v("emer_telefono"))) falta(c("emer_nombre"), "Falta el contacto para una emergencia.");
      if (rol === "jugador" && !yo.torneos().length) falta(q("[data-blitz]"), "Elige al menos un torneo.");
      if (hospeda() && (!v("hospedaje_desde") || !v("hospedaje_hasta") || v("hospedaje_desde") >= v("hospedaje_hasta"))) falta(c("hospedaje_desde"), "Revisa las fechas del hospedaje.");
      if (hospeda() && !c("acepta_compartir").checked) falta(c("acepta_compartir"), "Falta aceptar que la habitación es compartida.");
      if (menorHospeda() && !/\S{2,}\s+\S{2,}/.test(v("hospedaje_con"))) falta(c("hospedaje_con"), "Es menor de edad y pide hospedaje: falta el nombre y los apellidos de la persona adulta con quien se va a quedar.");
      const sinCama = hospeda() && nocheSinCamas(v("hospedaje_desde"), v("hospedaje_hasta"), 1 + (Number(v("acompanantes")) || 0));
      if (sinCama) falta(c("hospedaje_desde"), "El hospedaje ya no tiene camas para la noche del " + fechaLarga(sinCama.noche) + (sinCama.quedan ? " (quedan " + sinCama.quedan + ")" : "") + ": elige otras fechas.");
      if ((hospeda() || titHosp()) && !c("acepta_hospedaje").checked) falta(c("acepta_hospedaje"), "Falta aceptar las condiciones del hospedaje en el Estadio Nacional (la puerta se cierra a las 10:30 p.m.).");
      if (hospeda()) yo.acompanantes().forEach((a, i) => {
        if (a.nombre.length < 5 || a.documento.length < 4 || !/^\d{4}-\d{2}-\d{2}$/.test(a.nacimiento || "")) {
          falta(q('[data-acomp="' + i + '"] input'), "Faltan los datos del acompañante " + (i + 1) + ": nombre completo, documento y fecha de nacimiento.");
        }
      });
      if (!alim() && hospeda()) falta(el.querySelector('input[name="' + k + '-alim"]'), "Responde si va a necesitar alimentación durante el torneo.");
      if (alim() === "si" && !celdas().length) falta(q("[data-celda]") || q("[data-caja-dias-comida]"), "Marca cada día los tiempos de comida que va a adquirir.");
      if (alim() === "tal_vez" && !marcadas().length) falta(q("[data-comida]"), "Marca qué comidas cree que podría necesitar.");
      if (marcadas().length && alim() === "tal_vez" && (!v("comidas_desde") || !v("comidas_hasta") || v("comidas_desde") > v("comidas_hasta"))) falta(c("comidas_desde"), "Revisa los días de la alimentación.");
      // Cada día marcado de una comida con menú lleva su plato.
      if (alim() === "si") costoComidas().faltan.forEach((x) => falta(q('[data-plato-celda="' + x.dia + "|" + x.comida + '"]') || q("[data-caja-dias-comida]"),
        { desayuno: "Elige el plato del desayuno del ", almuerzo: "Elige el plato del almuerzo del ", cena: "Elige el plato de la cena del " }[x.comida] + diaCorto(x.dia) + "."));
      if (!simple && !yo.foto) falta(inFoto, "Falta la foto tamaño pasaporte.");
      if (parquea() && !parqueoDias().length) falta(q("[data-parqueo-dia]:not(:disabled)") || c("parqueo"), "Marca qué días usa el parqueo.");
      if (parquea() && !/^[A-Z0-9]{2,10}$/.test(placa())) falta(c("placa"), "Falta la placa del vehículo para el parqueo (de 2 a 10 letras y números).");
      if (parquea() && v("placa2") && !/^[A-Z0-9]{2,10}$/.test(v("placa2").toUpperCase().replace(/[^A-Z0-9]/g, ""))) falta(c("placa2"), "Revisa la otra placa (de 2 a 10 letras y números).");
      if (esTitulado() && !titHospRespuesta()) falta(q("[data-tit-hosp] input"), "Responde si necesita hospedaje en el Estadio Nacional.");
      if (titHosp() && !deAfuera() && (!v("llegada") || !v("salida") || v("salida") <= v("llegada"))) {
        falta(c("llegada"), "Faltan el día en que llega al Estadio Nacional y el día en que sale (después del de llegada).");
      }
      if (esTitulado() && deAfuera()) {
        if (!v("llegada") || !v("salida") || v("salida") <= v("llegada") || !v("medio") || v("vuelo").length < 3) falta(c("llegada"), "Faltan los datos del viaje: el día de llegada, el de salida, cómo llega y el vuelo, el bus o la placa.");
        if (conTiquete() && !yo.docs.tiquete) falta(q('[data-doc="tiquete"]'), "Falta la foto del tiquete (de avión o de bus).");
        // La foto del pasaporte es opcional (pedido del dueño, 30/11/2026): a algunos invitados se los inscribe a mano.
        if (!sinPropio && (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v("correo")) || v("telefono").replace(/\D/g, "").length < 7)) falta(c("correo"), "Faltan su correo y su teléfono, para coordinar el viaje.");
      }
      const datos = {
        rol, es_delegado: yo.esDelegado,
        sin_fide: !f, fide_id: f ? f.fideId : null, nombre_fide: f ? f.nombre : null, federacion: f ? f.fed : (rol === "jugador" ? selFed.value : null), titulo: f ? f.titulo : "",
        elo_estandar: f ? f.estandar : null, elo_rapido: f ? f.rapido : null, elo_blitz: f ? f.blitz : null,
        nombre: v("nombre"), apellidos: v("apellidos"), sexo: simple ? null : v("sexo"), nacimiento: nac,
        nacionalidad: simple ? "" : v("nacionalidad"), pais_residencia: simple ? "" : deAfuera() ? v("nacionalidad") : "Costa Rica",
        // Al entrenador y al acompañante solo se les pide el número: cédula de Costa Rica si lo parece, si no pasaporte.
        documento_tipo: rol === "parqueo" || sinPropio || porFide || sinNumeroDoc() ? "" : simple ? (/^\d[\d-]{8,11}$/.test(v("documento")) ? "cedula" : "pasaporte") : v("documento_tipo"),
        documento: rol === "parqueo" || sinPropio || porFide || sinNumeroDoc() ? "" : v("documento"), correo: sinPropio ? "" : v("correo"), telefono: sinPropio ? "" : telefonoCompleto(), club: simple ? "" : v("club"),
        torneos: yo.torneos(),
        responsable: !(e !== null && e < 18) ? null
          : delegado && esGrupoNoDelegado() ? { nombre: [delegado.v("nombre"), delegado.v("apellidos")].filter(Boolean).join(" "), parentesco: "Delegado o encargado del grupo", documento: "", telefono: delegado.v("telefono") }
          : { nombre: v("resp_nombre"), parentesco: v("resp_parentesco"), documento: v("resp_documento"), telefono: v("resp_telefono") },
        emergencia: simple ? null
          : delegado ? { nombre: [delegado.v("nombre"), delegado.v("apellidos")].filter(Boolean).join(" "), parentesco: "Delegado o encargado del grupo", telefono: delegado.v("telefono") }
          : emerEsResp() ? { nombre: v("resp_nombre"), parentesco: v("resp_parentesco") || "Responsable", telefono: v("resp_telefono") }
          : { nombre: v("emer_nombre"), parentesco: v("emer_parentesco"), telefono: v("emer_telefono") },
        visita: rol === "acompanante" ? v("visita") : "", visita_hospeda: visitaHospeda(),
        // El viaje, solo de quien viene de otro país; de Costa Rica, la provincia y el cantón
        // (y el titulado de Costa Rica, sus días en el Estadio Nacional).
        viaje: simple ? null : titHosp() && !deAfuera() ? { llegada: v("llegada"), salida: v("salida"), medio: "", vuelo: "", traslado: false }
          : deAfuera() && (v("llegada") || v("salida") || v("medio") || v("vuelo")) ? { llegada: v("llegada"), salida: v("salida"), medio: v("medio"), vuelo: v("vuelo"), traslado: false } : null,
        provincia: simple || deAfuera() ? null : v("provincia"), canton: simple || deAfuera() ? null : v("canton"),
        hospedaje: hospeda(), hospedaje_desde: hospeda() ? v("hospedaje_desde") : null, hospedaje_hasta: hospeda() ? v("hospedaje_hasta") : null,
        habitacion: hospeda() ? v("habitacion") : null, acompanantes: hospeda() ? Number(v("acompanantes")) || 0 : 0,
        hospedaje_con: menorHospeda() ? v("hospedaje_con") : null,
        acepta_compartir: hospeda() && c("acepta_compartir").checked,
        hospedaje_espera: !hospeda() && c("hospedaje_espera").checked,
        acepta_hospedaje: (hospeda() || titHosp()) && c("acepta_hospedaje").checked,
        // El invitado dice si se queda en el Estadio Nacional (para los demás no va).
        tit_hospedaje: esTitulado() ? titHosp() : null, acompanantes_detalle: hospeda() ? yo.acompanantes() : [],
        origen: simple ? null : deAfuera() ? "fuera" : "cr",
        // Día por día (comidas_dias); las comidas y del primero al último día salen de ahí.
        alimentacion: alim() || "no", comidas: comidas(), comidas_desde: comidas().length ? diasComida()[0] : null, comidas_hasta: comidas().length ? diasComida()[1] : null,
        comidas_dias: celdasSi(), menu: null, tal_vez: talVez(),
        dieta: alim() === "si" || rol === "arbitro" ? v("dieta") : "", condicion: simple ? [] : condicion(), accesibilidad: simple ? "" : v("accesibilidad"),
        parqueo: parquea(), placa: parquea() ? placa() : null, placa2: parquea() ? placa2() || null : null, parqueo_dias: parqueoDias(),
        acepta_publicidad: c("acepta_publicidad").checked,
      };
      const precio = R.precio({ rol, torneos: datos.torneos, metodo: metodo || "dolares", hoy, nacimiento: nac, sinRecargo: yo.sinRecargo(), titulo: datos.titulo, factura: quiereFactura(), exoneracion: pctExoneracion(),
        descuento: yo.codigo ? yo.codigo.porcentaje : 0, descuentoAplica: yo.codigo ? yo.codigo.aplica : null, descuentoPorcentajes: yo.codigo ? yo.codigo.porcentajes : null, descuentoTorneos: yo.codigo ? yo.codigo.torneos : null,
        parqueo: parquea() ? R.parqueoUsd(parqueoDias().length, PARQUEO.precio_crc_dia) : 0, parqueoDias: parqueoDias().length,
        parqueoCrc: parquea() ? parqueoDias().length * (Number(PARQUEO.precio_crc_dia) || 0) : 0, placa: parquea() ? placa() : "",
        comidas: esTitulado() ? [] : costoComidas().lineas, licenciaCrc: yo.licencia() });
      // La licencia de la FCA: no se manda sin saber si la tiene (la base cobra con la misma lista).
      if (R.juegaPorCR({ rol, federacion: datos.federacion, origen: datos.origen }) && f && (yo.licEstado() === "buscando" || yo.licEstado() === "error"))
        errores.push([buscarEl, yo.licEstado() === "error" ? "No se pudo revisar la licencia de la FCA. Revise la conexión e intente de nuevo." : "Todavía se está revisando la licencia de la FCA: espere un momento."]);
      // El código cuenta si le baja algo a lo que pide (la inscripción, la alimentación o el parqueo).
      const conCodigo = !!yo.codigo && precio.descuentoUsd > 0;
      if (yo.codigo && !conCodigo) errores.push([entradaCodigo, "El código no le descuenta nada a lo que pide esta persona: es para " + (R.soloInscripcion(yo.codigo.aplica) && yo.codigo.torneos ? R.nombresTorneos(yo.codigo.torneos) : R.alcanceCodigo(yo.codigo.aplica)) + ". Quítalo o revisa lo que pide."]);
      datos.codigo = conCodigo ? yo.codigo.codigo : null;
      datos.codigo_pct = conCodigo ? yo.codigo.porcentaje : null;
      datos.codigo_aplica = conCodigo ? yo.codigo.aplica : null;
      datos.codigo_porcentajes = conCodigo ? yo.codigo.porcentajes : null;
      datos.codigo_torneos = conCodigo ? yo.codigo.torneos : null;
      return { errores, datos, precio };
    };

    recalcular();
    return yo;
  }

  /* ===================== Las personas de la inscripción ===================== */
  function agregar(rol) {
    const delegado = personas[0];
    const p = Persona({ rol, esDelegado: esGrupo() && personas.length === 0 && !AGREGAR, soloParqueo: soloParqueo() });
    personas.push(p);
    $("personas").append(p.el);
    if (esGrupo() && delegado && p !== delegado) p.copiarDe(delegado);
    personas.forEach((x) => x.recalcular());
    return p;
  }

  function cambiarModo() {
    const grupo = esGrupo();
    // Solo el parqueo: en una sola página, sin los pasos (lo que no le toca lo esconde el CSS).
    if (soloParqueo()) form.dataset.modo = "parqueo"; else delete form.dataset.modo;
    if (typeof pintarPasos === "function") pintarPasos();
    $("caja-grupo").classList.toggle("hidden", !grupo);
    $("agregar").classList.toggle("hidden", !grupo);
    // Se empieza de nuevo: la primera tarjeta cambia de papel (delegado o no).
    personas.splice(0).forEach((p) => p.el.remove());
    agregar(soloParqueo() ? "parqueo" : grupo && !AGREGAR ? "delegado" : "jugador");
  }
  document.querySelectorAll('input[name="modo"]').forEach((r) => r.addEventListener("change", async (ev) => {
    const lleno = personas.some((p) => p.v("nombre") || p.v("apellidos") || p.foto);
    if (lleno && !(await window.Avisos.confirmar("Al cambiar la forma de inscribirse se empieza de nuevo y se borra lo que llenaste de cada persona.", { titulo: "¿Empezar de nuevo?", aceptar: "Cambiar y empezar de nuevo" }))) {
      // Vuelve a la que estaba (la tarjeta de ahora dice cuál era).
      const antes = personas[0] && personas[0].rol() === "parqueo" ? "parqueo" : personas[0] && personas[0].esDelegado ? "grupo" : "individual";
      document.querySelector('input[name="modo"][value="' + antes + '"]').checked = true;
      return;
    }
    cambiarModo();
  }));
  $("agregar").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-agregar]");
    if (!b) return;
    if (personas.length >= R.MAX_GRUPO) { window.Avisos.avisar("Un grupo lleva hasta " + R.MAX_GRUPO + " personas. Para más, haz otra inscripción de grupo.", { tipo: "error" }); return; }
    const p = agregar(b.dataset.agregar);
    // Las demás se pliegan: se ve la nueva, y cada una dice en su título si le falta algo.
    personas.forEach((x) => { if (x !== p) x.plegar(true); });
    p.el.scrollIntoView({ block: "start", behavior: "smooth" });
    p.el.querySelector("select").focus({ preventScroll: true });
  });

  /* ===================== El total y el pago ===================== */
  let metodo = null;
  /* SICOP: solo en un grupo cuyo delegado es de Costa Rica (al agregar personas a un
     grupo ya enviado, el delegado de ese grupo). La base lo exige igual. */
  const sicopPosible = () => esGrupo() && !soloParqueo()
    && (AGREGAR ? !!(AGREGAR.delegado && AGREGAR.delegado.origen === "cr") : !!(personas[0] && personas[0].esDelegado && !personas[0].deAfuera()));
  const porSicop = () => metodo === "sicop";
  /* ¿Se muestra en colones? Con el método elegido, su moneda; sin elegir, en colones
     si la primera persona es de Costa Rica y en dólares si viene de afuera (28/11/2026). */
  const sinDolares = (t) => String(t).replace(/, \$[\d.,]+ × /, ", ");
  const enColonesAhora = () => metodo ? R.METODOS[metodo].moneda === "CRC" : !!(personas[0] && !personas[0].deAfuera());
  // Sin nada que cobrar (un código del 100 %, o nadie paga): no se pregunta nada del pago.
  let sinCobro = false;
  /* «Seguro y responsabilidad»: la póliza de gastos médicos y de accidentes
     se RECOMIENDA, no se exige (decisión del 17/12); el seguro de viaje sí se
     exige, solo si en la inscripción viene alguien de otro país. La base
     guarda cuál de los dos textos se aceptó
     (exoneracion_version). */
  function pintarSeguro() {
    const caja = $("acepta-seguro-texto");
    if (!caja) return;
    const afuera = personas.some((p) => p.deAfuera());
    const fuerte = document.createElement("strong"); fuerte.textContent = "Seguro y responsabilidad.";
    caja.textContent = "";
    caja.append(fuerte, " La organización recomienda que cada persona de esta inscripción, y cada acompañante que se anota con ella, cuente con una póliza de seguro vigente de gastos médicos y de accidentes que la cubra durante todo el evento. No es obligatoria y su costo no corre por cuenta de la organización."
      + (afuera ? " Quien viene de otro país sí debe traer un seguro de viaje que lo cubra durante toda su estadía en Costa Rica, y declaro que lo tiene." : "")
      + " Cada persona participa por su propia voluntad y asume los riesgos propios de la competencia, "
      + (afuera ? "del viaje, del hospedaje y de la estadía" : "de los traslados y del hospedaje")
      + ". Por eso eximo a la Federación Costarricense de Ajedrez, a la organización del torneo, a su cuerpo arbitral y a Ajedrez Integral de toda responsabilidad por accidentes, lesiones, enfermedades, pérdidas, robos o daños a las personas o a sus pertenencias, antes, durante o después de las rondas, también en el hospedaje, y renuncio a cobrarles gastos médicos, de traslado, indemnizaciones o cualquier otro costo, y a demandarlos por esos hechos, salvo en lo que la ley no permita renunciar. Si inscribo a un menor de edad, acepto esto como su madre, padre o persona encargada, o con su autorización.");
  }

  function totales() {
    pintarSeguro();
    // SICOP elegido y ya no se puede (cambió el modo o el delegado viene de otro país): se quita.
    if (porSicop() && !sicopPosible()) {
      metodo = null;
      const r = document.querySelector('input[name="metodo"][value="sicop"]'); if (r) r.checked = false;
    }
    if (!personas.length) return null;
    const lineas = [], avisos = new Set();
    let usd = 0, iva = 0, crc = 0, ivaCrc = 0, gratisTodo = true;
    /* Los nacionales (y quien paga en colones) ven todo en colones, línea por línea:
       el parqueo y la licencia exactos, sin pasar por dólares (pedido del dueño, 5/12/2026). */
    const vistaCrc = enColonesAhora();
    const monto = (l) => vistaCrc ? R.colones(l.crc) : R.dinero(l.usd);
    // En colones, el plato sin su precio en dólares: «Almuerzo: Casado (Doña Rosa), 2 días: ₡8 280».
    const texto = (l) => vistaCrc ? sinDolares(l.texto) : l.texto;
    personas.forEach((p, i) => {
      const { datos, precio, errores } = p.armar(metodo);
      p.pintarEstado(errores.length);
      const quien = [datos.nombre, datos.apellidos].filter(Boolean).join(" ") || "Persona " + (i + 1);
      if (datos.rol === "jugador" && datos.torneos.length) {
        precio.lineas.forEach((l) => lineas.push(quien + " — " + texto(l) + ": " + monto(l)));
        precio.avisos.forEach((a) => avisos.add(a));
      } else if (datos.rol !== "jugador") lineas.push(quien + " — " + (p.esDelegado ? "delegado" : R.rolDe(datos.rol, datos.sexo).toLowerCase()) + ": sin costo de inscripción");
      if (!(datos.rol === "jugador" && datos.torneos.length)) precio.lineas.filter((l) => l.torneo === "PARQUEO" || l.torneo === "COMIDA" || l.torneo === "CODIGO").forEach((l) => lineas.push(quien + " — " + texto(l) + ": " + monto(l)));
      usd += precio.usd;
      iva += precio.iva;
      ivaCrc += precio.ivaCrc || 0;
      crc += precio.crc;
      if (datos.rol === "jugador" && !precio.gratis) gratisTodo = false;
    });
    usd = Math.round(usd * 100) / 100;
    iva = Math.round(iva * 100) / 100;
    if (pctExoneracion() === 100 && usd > 0) lineas.push("IVA: exonerado (100 %), con el documento adjunto");
    else if (iva > 0) lineas.push("IVA del 13 % (factura electrónica)" + (pctExoneracion() ? ", con el " + pctExoneracion() + " % exonerado" : "") + ": " + (vistaCrc ? R.colones(ivaCrc) : R.dinero(iva)));
    const caja = $("total"); caja.textContent = "";
    const ul = document.createElement("ul"); ul.className = "text-sm space-y-1";
    lineas.forEach((l) => { const li = document.createElement("li"); li.textContent = l; ul.append(li); });
    const tot = document.createElement("p"); tot.className = "font-bold text-lg mt-2";
    tot.textContent = usd === 0 ? "Total: sin costo" : vistaCrc ? "Total: " + R.colones(crc) : "Total: " + R.dinero(usd);
    caja.append(ul, tot);
    // Los torneos están en dólares en las bases: se dice a qué tipo de cambio se pasaron.
    if (usd > 0 && vistaCrc) {
      const tc = document.createElement("p"); tc.className = "text-xs text-brand-500 dark:text-brand-300 mt-1";
      tc.textContent = "Lo que está en dólares en las bases va al tipo de cambio de venta del Banco Central de hoy: " + R.colones(R.TIPO_CAMBIO) + " por dólar. La licencia y el parqueo van exactos en colones.";
      caja.append(tc);
    }
    if (usd > 0) {
      // Cada aviso en su propio pedazo, para que se traduzca solo.
      const av = document.createElement("p"); av.className = "text-xs text-brand-500 dark:text-brand-300 mt-1";
      [...avisos].forEach((a, i) => { const sp = document.createElement("span"); sp.textContent = a; if (i) av.append(" "); av.append(sp); });
      caja.append(av);
    }
    $("con-pago").classList.toggle("hidden", usd === 0);
    // Sin nada que cobrar, el paso no es «el pago»: solo se confirma (lo pidió el dueño, 28/11/2026).
    sinCobro = usd === 0;
    $("caja-pago").querySelector("legend").textContent = sinCobro ? "Confirmar: no hay nada que pagar" : "El pago";
    const boton4 = $("pasos-lista").querySelector('[data-ir="4"] span:last-child');
    if (boton4) boton4.textContent = sinCobro ? "Confirmar" : "Pago y confirmar";
    pintarMetodos(usd, crc);
    $("cuenta-personas").textContent = "(" + (personas.length === 1 ? "1 persona" : personas.length + " personas") + " hasta ahora)";
    // Sin nada que cobrar no hay factura que pedir.
    $("caja-factura-todo").classList.toggle("hidden", (usd === 0 && iva === 0) || porSicop());
    // Por SICOP no se pide comprobante ni fecha del pago: solo la institución.
    $("caja-comprobante").classList.toggle("hidden", porSicop());
    $("caja-sicop").classList.toggle("hidden", !porSicop());
    // La barra de abajo: el total, siempre a la vista.
    $("barra-total").textContent = (esGrupo() ? (personas.length === 1 ? "1 persona" : personas.length + " personas") + " · " : "")
      + (usd === 0 ? "Total: sin costo" : vistaCrc ? "Total: " + R.colones(crc) : "Total: " + R.dinero(usd));
    guardarLuego();
    return { usd, crc, iva, lineas, gratisTodo };
  }

  function pintarMetodos(usd, crc) {
    const caja = $("metodos");
    if (!caja.childElementCount) {
      Object.entries(R.METODOS).forEach(([k, M]) => {
        const l = document.createElement("label"); l.className = "metro-opcion items-center";
        const r = document.createElement("input"); r.type = "radio"; r.name = "metodo"; r.value = k; r.className = "h-5 w-5";
        r.addEventListener("change", () => { metodo = k; totales(); });
        const s = document.createElement("span"); s.className = "font-semibold"; s.textContent = M.nombre;
        if (M.soloGrupoNacional) l.dataset.soloGrupoNacional = "";
        l.append(r, s); caja.append(l);
      });
    }
    // (con style: .metro-opcion trae display: flex, que le gana a .hidden)
    caja.querySelectorAll("[data-solo-grupo-nacional]").forEach((l) => { l.style.display = sicopPosible() ? "" : "none"; });
    const d = $("datos-metodo"); d.textContent = ""; d.classList.toggle("hidden", !metodo);
    if (!metodo) return;
    const M = R.METODOS[metodo];
    const t = document.createElement("p"); t.className = "font-semibold mb-1";
    t.textContent = metodo === "sicop" ? "Monto a tramitar por SICOP: " + R.colones(crc)
      : "Paga " + (M.moneda === "CRC" ? R.colones(crc) : R.dinero(usd)) + " por " + M.nombre + ":";
    const ul = document.createElement("ul"); ul.className = "space-y-0.5";
    M.datos.forEach((x) => { const li = document.createElement("li"); li.textContent = x; ul.append(li); });
    d.append(t, ul);
  }

  /* ---------- la factura electrónica (Hacienda) ---------- */
  // Por SICOP la factura la tramita el tesorero de la institución: no se pide.
  const quiereFactura = () => $("quiere-factura").checked && !porSicop();
  Object.entries(R.FACTURA_TIPOS).forEach(([k, T]) => { const o = document.createElement("option"); o.value = k; o.textContent = T.nombre; $("fac_tipo").append(o); });
  const opciones = (sel, lista, primera) => {
    sel.textContent = "";
    const o0 = document.createElement("option"); o0.value = ""; o0.textContent = primera; sel.append(o0);
    lista.forEach((x) => { const o = document.createElement("option"); o.value = x; o.textContent = x; o.dataset.noTraducir = ""; sel.append(o); });
  };
  const DT = window.DivisionTerritorial || [];
  opciones($("fac_provincia"), DT.map((x) => x.provincia), "Elige la provincia…");
  opciones($("fac_canton"), [], "Primero la provincia");
  opciones($("fac_distrito"), [], "Primero el cantón");
  const provinciaDe = () => DT.find((x) => x.provincia === $("fac_provincia").value);
  $("fac_provincia").addEventListener("change", () => {
    const pr = provinciaDe();
    opciones($("fac_canton"), pr ? pr.cantones.map((c) => c.canton) : [], pr ? "Elige el cantón…" : "Primero la provincia");
    opciones($("fac_distrito"), [], "Primero el cantón");
  });
  $("fac_canton").addEventListener("change", () => {
    const pr = provinciaDe(), ca = pr && pr.cantones.find((c) => c.canton === $("fac_canton").value);
    opciones($("fac_distrito"), ca ? ca.distritos : [], ca ? "Elige el distrito…" : "Primero el cantón");
  });
  function tipoFactura() {
    const T = R.FACTURA_TIPOS[$("fac_tipo").value];
    $("fac_id_ayuda").textContent = T ? T.ayuda : "";
    $("fac_direccion").classList.toggle("hidden", $("fac_tipo").value === "extranjero");
  }
  $("fac_tipo").addEventListener("change", tipoFactura);
  tipoFactura();
  $("quiere-factura").addEventListener("change", () => { $("caja-factura").classList.toggle("hidden", !quiereFactura()); totales(); });
  /* La exoneración del IVA: sus datos y el documento (se sube al mandar, a
     documento/…, y la base comprueba que exista). Con ella el IVA baja en su
     porcentaje: con el 100 %, no se cobra. */
  let docExoneracion = null;   // { archivo, ruta }
  const exonerado = () => quiereFactura() && $("fac_exonerado").checked;
  const pctExoneracion = () => { const n = Number($("fac_exo_pct").value); return exonerado() && Number.isInteger(n) && n >= 1 && n <= 100 ? n : 0; };
  $("fac_exonerado").addEventListener("change", () => { $("caja-exoneracion").classList.toggle("hidden", !$("fac_exonerado").checked); totales(); });
  $("fac_exo_pct").addEventListener("input", () => totales());
  $("fac_exo_fecha").max = hoy;
  $("fac_exo_doc").addEventListener("change", () => {
    const a = $("fac_exo_doc").files[0];
    $("fac_exo_doc").value = "";
    if (!a) return;
    if (!/^image\//.test(a.type) && !/\.pdf$/i.test(a.name)) { $("fac_exo_estado").textContent = "«" + a.name + "» no sirve: adjunta un PDF o una foto."; return; }
    docExoneracion = { archivo: a, ruta: null };
    $("fac_exo_estado").textContent = "Adjunta: " + a.name;
  });
  const datosFactura = () => Object.assign({
    tipo: $("fac_tipo").value, identificacion: $("fac_id").value.replace(/[\s-]/g, ""), nombre: $("fac_nombre").value.trim(),
    comercial: $("fac_comercial").value.trim(), correo: $("fac_correo").value.trim(), correo_copia: $("fac_copia").value.trim(),
    telefono: $("fac_tel").value.trim(), actividad: $("fac_actividad").value.trim(),
    provincia: $("fac_tipo").value === "extranjero" ? "" : $("fac_provincia").value, canton: $("fac_tipo").value === "extranjero" ? "" : $("fac_canton").value,
    distrito: $("fac_tipo").value === "extranjero" ? "" : $("fac_distrito").value, senas: $("fac_tipo").value === "extranjero" ? "" : $("fac_senas").value.trim(),
    exonerado: exonerado(),
  }, exonerado() ? { exoneracion: {
    numero: $("fac_exo_numero").value.trim(), institucion: $("fac_exo_institucion").value.trim(), ley: $("fac_exo_ley").value.trim(),
    fecha: $("fac_exo_fecha").value, porcentaje: String(pctExoneracion() || $("fac_exo_pct").value), documento: docExoneracion && docExoneracion.ruta,
  } } : {});
  // Lo mismo que revisa interno.metropolitano_factura(), dicho antes de mandar.
  function erroresFactura() {
    const f = datosFactura(), T = R.FACTURA_TIPOS[f.tipo], e = [];
    const correoBueno = (x) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(x);
    if (!T) e.push([$("fac_tipo"), "Factura: elige el tipo de identificación."]);
    else if (!T.patron.test(f.identificacion)) e.push([$("fac_id"), "Factura: revisa el número de identificación (" + T.ayuda + ")."]);
    if (f.nombre.length < 2) e.push([$("fac_nombre"), "Factura: falta el nombre o la razón social."]);
    if (!correoBueno(f.correo)) e.push([$("fac_correo"), "Factura: revisa el correo para recibirla."]);
    if (f.correo_copia && !correoBueno(f.correo_copia)) e.push([$("fac_copia"), "Factura: revisa el correo de copia."]);
    if (f.telefono && !/^\d{8,15}$/.test(f.telefono.replace(/\D/g, ""))) e.push([$("fac_tel"), "Factura: revisa el teléfono."]);
    if (f.actividad && !/^[0-9.]{4,10}$/.test(f.actividad)) e.push([$("fac_actividad"), "Factura: revisa el código de actividad económica."]);
    if (f.tipo !== "extranjero" && (!f.provincia || !f.canton || !f.distrito || !f.senas)) e.push([$("fac_provincia"), "Factura: falta la dirección (provincia, cantón, distrito y otras señas)."]);
    if (f.exonerado) {
      const x = f.exoneracion;
      if (x.numero.length < 3) e.push([$("fac_exo_numero"), "Exoneración: falta el número del documento."]);
      if (x.institucion.length < 3) e.push([$("fac_exo_institucion"), "Exoneración: falta la institución que la emitió."]);
      if (x.ley.length < 3) e.push([$("fac_exo_ley"), "Exoneración: falta la ley o norma que la autoriza."]);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(x.fecha) || x.fecha > hoy) e.push([$("fac_exo_fecha"), "Exoneración: revisa la fecha de emisión."]);
      if (!pctExoneracion()) e.push([$("fac_exo_pct"), "Exoneración: el porcentaje exonerado va de 1 a 100."]);
      if (!docExoneracion) e.push([$("fac_exo_doc"), "Exoneración: falta adjuntar el documento, como lo pide la ley."]);
    }
    return e;
  }

  /* Los comprobantes del pago: si pagó en varias partes, todos (hasta 10;
     pedido del dueño, 2/12/2026). El primero va en `comprobante` y los demás
     en `comprobantes_extra` (metropolitano_inscribir los valida). */
  const MAX_COMPROBANTES = 10;
  let comprobantes = [];
  function pintarComprobantes() {
    const lista = $("comprobante-lista");
    lista.textContent = "";
    comprobantes.forEach((c, i) => {
      const li = document.createElement("li");
      li.className = "flex flex-col items-start gap-1";
      li.dataset.comprobante = "";
      if (c.url) { const img = document.createElement("img"); img.src = c.url; img.alt = "Vista previa de " + c.archivo.name; img.className = "w-24 h-24 object-cover rounded-lg border border-brand-200 dark:border-brand-700"; li.append(img); }
      else { const s = document.createElement("span"); s.className = "inline-block px-3 py-2 rounded-lg border border-brand-200 dark:border-brand-700 text-xs"; s.textContent = "📄 " + c.archivo.name; li.append(s); }
      const q = document.createElement("button");
      q.type = "button"; q.className = "text-xs underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
      q.textContent = "Quitar"; q.dataset.quitarComprobante = "";
      q.setAttribute("aria-label", "Quitar el comprobante " + (i + 1) + ": " + c.archivo.name);
      q.addEventListener("click", () => {
        if (c.url) URL.revokeObjectURL(c.url);
        comprobantes.splice(comprobantes.indexOf(c), 1);
        pintarComprobantes();
        $("comprobante-estado").textContent = comprobantes.length ? comprobantes.length + " de " + MAX_COMPROBANTES + " comprobantes elegidos." : "";
        $("comprobante").focus();
      });
      li.append(q);
      lista.append(li);
    });
    $("comprobante-boton").textContent = comprobantes.length ? "📎 Agregar otro comprobante" : "📎 Elegir el comprobante";
    $("comprobante").disabled = comprobantes.length >= MAX_COMPROBANTES;
  }
  $("comprobante").addEventListener("change", () => {
    const elegidos = [...$("comprobante").files];
    $("comprobante").value = "";
    if (!elegidos.length) return;
    const est = $("comprobante-estado"), malos = [];
    for (const a of elegidos) {
      if (!/^image\//.test(a.type) && !/\.pdf$/i.test(a.name)) { malos.push("«" + a.name + "» no sirve: sube una foto o un PDF."); continue; }
      if (a.size > 10 * 1024 * 1024 && !/^image\//.test(a.type)) { malos.push("«" + a.name + "» pesa más de 10 MB."); continue; }
      if (comprobantes.length >= MAX_COMPROBANTES) { malos.push("Se pueden subir hasta " + MAX_COMPROBANTES + " comprobantes."); break; }
      comprobantes.push({ archivo: a, url: /^image\//.test(a.type) ? URL.createObjectURL(a) : null, ruta: null });
    }
    pintarComprobantes();
    est.textContent = malos.length ? malos.join(" ") : comprobantes.length + " de " + MAX_COMPROBANTES + " comprobantes elegidos.";
  });

  /* Todo lo que falta, de todas las personas y del pago: [campo, texto, texto
     sin el nombre de la persona] (el segundo, para la lista de arriba en un
     grupo; el tercero, para la frase al pie del campo). */
  function recogerErrores() {
    const errores = [];
    if (esGrupo() && !$("delegacion").value.trim()) errores.push([$("delegacion"), "Falta el nombre de la delegación."]);
    // Al agregar a un grupo ya enviado basta una persona (el delegado ya está).
    if (esGrupo() && personas.length < (AGREGAR ? 1 : 2)) errores.push([$("agregar").querySelector("button"), "Agrega al menos a una persona a la delegación."]);
    const lista = personas.map((p, i) => {
      const r = p.armar(metodo);
      const quien = esGrupo() ? (i + 1) + ". " + ([r.datos.nombre, r.datos.apellidos].filter(Boolean).join(" ") || "persona sin nombre") + ": " : "";
      r.errores.forEach(([campo, t]) => errores.push([campo, quien + t, t]));
      return Object.assign({ p }, r);
    });
    // El parqueo del envío: ninguna placa en dos personas (las dos de cada una
    // cuentan), y cada día no más espacios de los que quedan ese día.
    const conParqueo = lista.filter((x) => x.datos.parqueo);
    const placas = [];
    conParqueo.forEach((x) => [["placa", x.datos.placa], ["placa2", x.datos.placa2]].forEach(([campo, pl]) => { if (pl) placas.push({ pl, campo, p: x.p }); }));
    const repetida = placas.find((a, i) => placas.findIndex((b) => b.pl === a.pl) !== i);
    if (repetida) errores.push([repetida.p.el.querySelector('[data-c="' + repetida.campo + '"]'), "La placa " + repetida.pl + " está dos veces: es un espacio por vehículo, que lo pida una sola persona."]);
    R.DIAS_PARQUEO.forEach((dia) => {
      const piden = conParqueo.filter((x) => x.datos.parqueo_dias.includes(dia));
      const quedan = quedanParqueo(dia);
      if (quedan != null && piden.length > quedan) errores.push([piden[0].p.el.querySelector('[data-parqueo-dia][value="' + dia + '"]'),
        "Solo quedan " + quedan + " espacios de parqueo el " + fechaLarga(dia) + " y esta inscripción pide " + piden.length + "."]);
    });
    const t = totales();
    if (t.usd > 0 && !metodo) errores.push([$("metodos"), "Elige cómo pagaste."]);
    if (t.usd > 0 && porSicop() && $("sicop_institucion").value.trim().length < 3) errores.push([$("sicop_institucion"), "Falta el nombre de la institución que paga por SICOP."]);
    if (t.usd > 0 && !porSicop() && !comprobantes.length) errores.push([$("comprobante"), "Falta el comprobante de pago."]);
    // La hora es opcional (el comprobante ya la trae): solo se exige la fecha (pedido del dueño, 6/12/2026).
    if (t.usd > 0 && !porSicop() && !$("pago_fecha").value) errores.push([$("pago_fecha"), "Falta la fecha del depósito o la transferencia."]);
    if (t.usd > 0 && quiereFactura()) errores.push(...erroresFactura());
    if (soloParqueo()) {
      if (!$("acepta-parqueo").checked) errores.push([$("acepta-parqueo"), "Falta aceptar las condiciones del parqueo."]);
      if (!$("acepta-datos").checked) errores.push([$("acepta-datos"), "Falta aceptar el uso de los datos."]);
    }
    else if (!$("acepta-reglamento").checked || !$("acepta-seguro").checked || !$("acepta-datos").checked) errores.push([$("acepta-reglamento"), "Falta marcar las tres casillas del final."]);
    return { errores, lista, t };
  }

  /* ===================== Lo que falta: al pie de cada campo y todo junto ===================== */
  const form = $("formulario");
  let numError = 0;
  // El paso de un campo: el del bloque donde está (una tarjeta es de los pasos 1 a 3).
  function pasoDe(campo) {
    const b = campo && campo.closest && campo.closest("[data-paso]");
    return b ? Math.min(...b.dataset.paso.split(" ").map(Number)) : 1;
  }
  function quitarMarca(campo) {
    const id = campo.dataset.errorId;
    if (!id) return;
    const p = document.getElementById(id);
    if (p) p.remove();
    campo.removeAttribute("aria-invalid");
    const resto = (campo.getAttribute("aria-describedby") || "").split(" ").filter((x) => x && x !== id).join(" ");
    if (resto) campo.setAttribute("aria-describedby", resto); else campo.removeAttribute("aria-describedby");
    delete campo.dataset.errorId;
    // Y sale de la lista de arriba.
    $("errores-lista").querySelectorAll('[data-para="' + id + '"]').forEach((li) => li.remove());
    tituloErrores();
  }
  function marcar(errores) {
    form.querySelectorAll("[data-error-id]").forEach(quitarMarca);
    errores.forEach(([campo, texto, solo]) => {
      if (!campo) return;
      const frase = solo || texto;
      const ya = campo.dataset.errorId && document.getElementById(campo.dataset.errorId);
      // Cada frase en su pedazo, para que se traduzca sola.
      const pedazo = () => { const sp = document.createElement("span"); sp.textContent = frase; return sp; };
      if (ya) { if (ya.textContent.indexOf(frase) === -1) ya.append(" ", pedazo()); return; }
      const p = document.createElement("p");
      p.className = "metro-error"; p.id = "error-" + (++numError); p.append(pedazo());
      (campo.closest("label") || campo).after(p);
      campo.dataset.errorId = p.id;
      if (campo.matches("input, select, textarea, [role=radiogroup]")) campo.setAttribute("aria-invalid", "true");
      campo.setAttribute("aria-describedby", ((campo.getAttribute("aria-describedby") || "") + " " + p.id).trim());
      // Si está en algo plegado, se abre para que se vea.
      const det = campo.closest("details");
      if (det) det.open = true;
    });
  }
  function tituloErrores() {
    const n = $("errores-lista").childElementCount;
    $("errores-titulo").textContent = n === 1 ? "Falta 1 cosa para seguir:" : "Faltan " + n + " cosas para seguir:";
    if (!n) $("errores").hidden = true;
  }
  function mostrarErrores(errores) {
    const ul = $("errores-lista");
    ul.textContent = "";
    errores.forEach(([campo, texto]) => {
      const li = document.createElement("li");
      if (campo && campo.dataset.errorId) li.dataset.para = campo.dataset.errorId;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "text-left underline text-red-800 dark:text-red-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
      b.textContent = texto;
      b.addEventListener("click", () => irAlCampo(campo));
      li.append(b); ul.append(li);
    });
    $("errores").hidden = !errores.length;
    tituloErrores();
  }
  // Lleva al campo: a su paso, abre su tarjeta y lo que esté plegado, y le pone el foco.
  function irAlCampo(campo) {
    if (!campo) return;
    if (porPasos && pasoDe(campo) !== paso) irA(pasoDe(campo), false);
    const p = personas.find((x) => x.el.contains(campo));
    if (p && p.plegada()) p.plegar(false);
    const det = campo.closest("details");
    if (det) det.open = true;
    campo.scrollIntoView({ block: "center", behavior: "smooth" });
    (campo.matches("input, select, textarea, button") ? campo : campo.querySelector("input, button") || campo).focus({ preventScroll: true });
  }
  // Al corregir un campo, su frase se va.
  ["input", "change"].forEach((tipo) => form.addEventListener(tipo, (ev) => {
    const campo = ev.target.closest && ev.target.closest("[data-error-id]");
    if (campo) quitarMarca(campo);
  }));

  /* ===================== Dónde se queda la gente =====================
     Pedido del dueño (29/11/2026): contar en qué paso se abandona el formulario,
     sin datos personales. Cada visita lleva un número al azar en sessionStorage
     (se borra al cerrar la pestaña; sin cookies) y anota en la base a qué paso
     llegó (1 a 4; 5 = enviada) con la forma y el idioma: nada más. Un navegador
     manejado por un programa (las pruebas) no anota. Ver «Dónde se queda la
     gente» en docs/decisiones/cuentas-y-formularios.md. */
  const EMBUDO_SESION = (() => {
    const nuevo = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : null);
    try { let s = sessionStorage.getItem("metro_embudo_v1"); if (!s) { s = nuevo(); if (s) sessionStorage.setItem("metro_embudo_v1", s); } return s; }
    catch (e) { return nuevo(); }
  })();
  const pasosAnotados = new Set();
  function anotarPaso(n) {
    if (!EMBUDO_SESION || navigator.webdriver || pasosAnotados.has(n)) return;
    pasosAnotados.add(n);
    try {
      window.sb.rpc("metropolitano_embudo_anotar", { p_sesion: EMBUDO_SESION, p_paso: n, p_modo: soloParqueo() ? "parqueo" : esGrupo() ? "grupo" : "individual", p_idioma: idioma || "es" })
        .then(() => {}, () => {});
    } catch (e) { /* contar no puede romper la inscripción */ }
  }

  const LIC_ESTADO = new Map(); // ID FIDE → estado de su licencia de la FCA (pedirLicencia)
  const SIN_RECARGO = new Map(); // ID FIDE → si va sin el recargo de la tardía (pedirSinRecargo)

  /* ===================== Los pasos ===================== */
  const PASOS = ["Quién se inscribe", "Torneos", "Viaje y estadía", "Pago y confirmar"];
  let paso = 1;
  // «Ver todo en una página» se recuerda en el aparato; ?todo=1 lo abre así sin recordarlo.
  let porPasos = true;
  try { porPasos = localStorage.getItem("metro_todo_v1") !== "1"; } catch (e) { /* sin localStorage: por pasos */ }
  if (new URLSearchParams(location.search).get("todo") === "1") porPasos = false;
  PASOS.forEach((nombre, i) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button"; b.className = "metro-paso"; b.dataset.ir = String(i + 1);
    const n = document.createElement("span"); n.className = "metro-paso-num"; n.textContent = String(i + 1);
    const t = document.createElement("span"); t.textContent = nombre;
    b.append(n, t); li.append(b); $("pasos-lista").append(li);
  });
  function pintarPasos() {
    if (porPasos && !soloParqueo()) form.dataset.pasoActual = String(paso); else delete form.dataset.pasoActual;
    $("pasos-lista").querySelectorAll("[data-ir]").forEach((b) => {
      const n = Number(b.dataset.ir);
      if (n === paso) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
      if (n < paso) b.dataset.hecho = ""; else delete b.dataset.hecho;
    });
    $("pasos-avance").style.width = ((paso - 1) / (PASOS.length - 1)) * 100 + "%";
    $("paso-titulo").textContent = "Paso " + paso + " de " + PASOS.length + ": " + (paso === 4 && sinCobro ? "Confirmar" : PASOS[paso - 1]);
    $("ver-todo").textContent = porPasos ? "Ver todo en una página" : "Ver por pasos";
    $("atras").hidden = paso === 1;
    $("siguiente").hidden = paso === PASOS.length;
  }
  function irA(n, foco) {
    paso = Math.max(1, Math.min(PASOS.length, n));
    pintarPasos();
    anotarPaso(paso);
    if (foco !== false) {
      $("pasos").scrollIntoView({ block: "start", behavior: "smooth" });
      $("paso-titulo").focus({ preventScroll: true });
    }
  }
  // Avanzar: solo si lo de los pasos que quedan atrás está completo.
  function avanzarA(n) {
    const errores = recogerErrores().errores.filter(([campo]) => pasoDe(campo) < n);
    marcar(errores);
    mostrarErrores(errores);
    if (errores.length) {
      const primero = Math.min(...errores.map(([campo]) => pasoDe(campo)));
      if (primero !== paso) irA(primero, false);
      $("errores").scrollIntoView({ block: "start", behavior: "smooth" });
      $("errores").focus({ preventScroll: true });
      return;
    }
    irA(n);
  }
  $("siguiente").addEventListener("click", () => avanzarA(paso + 1));
  $("atras").addEventListener("click", () => { mostrarErrores([]); irA(paso - 1); });
  $("pasos-lista").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-ir]");
    if (!b) return;
    const n = Number(b.dataset.ir);
    if (n <= paso) { mostrarErrores([]); irA(n); } else avanzarA(n);
  });
  $("ver-todo").addEventListener("click", () => {
    porPasos = !porPasos;
    try { localStorage.setItem("metro_todo_v1", porPasos ? "0" : "1"); } catch (e) { /* solo esta visita */ }
    pintarPasos();
    $("ver-todo").focus();
  });

  /* ===================== Revisar ===================== */
  let envio = null;   // { personas: [{ p, datos, precio }], total }

  $("formulario").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    $("msg").textContent = "";
    const { errores, lista, t } = recogerErrores();
    marcar(errores);
    mostrarErrores(errores);
    if (errores.length) {
      $("msg").textContent = errores[0][1] + (errores.length > 1 ? " (y " + (errores.length - 1) + " cosa" + (errores.length > 2 ? "s" : "") + " más)" : "");
      irAlCampo(errores[0][0]);
      return;
    }
    envio = { personas: lista, total: t };
    await mostrarResumen();
  });

  /* ===================== El borrador, guardado en este aparato =====================
     Lo escrito se guarda en localStorage mientras se llena (sin fotos ni
     comprobante), por si se cierra la página o se acaba la batería. Al volver,
     se ofrece seguir donde quedó. Se borra al mandar la inscripción. */
  const CLAVE_BORRADOR = "metro_borrador_v1";
  // (los datos de la exoneración se guardan; el documento no, como las fotos)
  const FACTURA_CAMPOS = ["fac_tipo", "fac_id", "fac_nombre", "fac_comercial", "fac_correo", "fac_copia", "fac_tel", "fac_actividad", "fac_provincia", "fac_canton", "fac_distrito", "fac_senas",
    "fac_exo_numero", "fac_exo_institucion", "fac_exo_ley", "fac_exo_fecha", "fac_exo_pct"];
  let borradorEnEspera = false, enviada = false, esperaGuardar = null;
  function guardarBorrador() {
    if (AGREGAR || borradorEnEspera || enviada || !personas.length) return;
    const ps = personas.map((p) => p.estado());
    const algo = $("delegacion").value.trim() || ps.some((x) => x.campos.nombre || x.campos.apellidos || x.elegido);
    if (!algo) return;
    const fac = {};
    FACTURA_CAMPOS.forEach((id) => { fac[id] = $(id).value; });
    fac.exonerado = $("fac_exonerado").checked;
    try {
      localStorage.setItem(CLAVE_BORRADOR, JSON.stringify({
        v: 1, guardado: new Date().toISOString(), modo: soloParqueo() ? "parqueo" : esGrupo() ? "grupo" : "individual", delegacion: $("delegacion").value,
        metodo, referencia: $("referencia").value, sicop_institucion: $("sicop_institucion").value, pago_fecha: $("pago_fecha").value, pago_hora: $("pago_hora").value, factura: quiereFactura(), fac, personas: ps,
      }));
    } catch (e) { /* sin lugar o sin localStorage: no se guarda */ }
  }
  function guardarLuego() { clearTimeout(esperaGuardar); esperaGuardar = setTimeout(guardarBorrador, 400); }
  function borrarBorrador() { try { localStorage.removeItem(CLAVE_BORRADOR); } catch (e) { /* nada que borrar */ } }
  form.addEventListener("input", guardarLuego);
  form.addEventListener("change", guardarLuego);
  if (window.MetropolitanoSumarBlitz) {
    window.MetropolitanoSumarBlitz.cuandoListo(borrarBorrador);
    // El clic también: el jugador de FIDE se elige con un botón.
    ["change", "click"].forEach((tipo) => form.addEventListener(tipo, () => setTimeout(() => { if (personas[0]) personas[0].reconocer(); }, 0)));
  }
  window.addEventListener("pagehide", guardarBorrador);
  function leerBorrador() {
    try {
      const b = JSON.parse(localStorage.getItem(CLAVE_BORRADOR) || "null");
      // Uno de hace más de 60 días ya no sirve.
      if (b && b.v === 1 && Array.isArray(b.personas) && b.personas.length && Date.now() - new Date(b.guardado).getTime() < 60 * 864e5) return b;
    } catch (e) { /* roto: como si no hubiera */ }
    return null;
  }
  function restaurarBorrador(b) {
    const r = document.querySelector('input[name="modo"][value="' + (b.modo === "grupo" || b.modo === "parqueo" ? b.modo : "individual") + '"]');
    r.checked = true;
    cambiarModo();
    $("delegacion").value = b.delegacion || "";
    b.personas.slice(0, R.MAX_GRUPO).forEach((e, i) => {
      const p = i === 0 ? personas[0] : agregar(e.rol);
      p.restaurar(e);
    });
    personas.forEach((p, i) => p.plegar(esGrupo() && i < personas.length - 1));
    $("referencia").value = b.referencia || ""; $("sicop_institucion").value = b.sicop_institucion || ""; $("pago_fecha").value = b.pago_fecha || $("pago_fecha").value; $("pago_hora").value = b.pago_hora || "";
    $("quiere-factura").checked = !!b.factura;
    $("caja-factura").classList.toggle("hidden", !b.factura);
    const fac = b.fac || {};
    FACTURA_CAMPOS.forEach((id) => {
      if (fac[id] == null) return;
      $(id).value = fac[id];
      if (["fac_tipo", "fac_provincia", "fac_canton"].includes(id)) $(id).dispatchEvent(new Event("change"));
    });
    // Lo opcional de la factura viene plegado: se abre si ya tenía algo.
    if (["fac_comercial", "fac_copia", "fac_tel", "fac_actividad"].some((id) => fac[id])) $("fac_mas").open = true;
    $("fac_exonerado").checked = !!fac.exonerado;
    $("caja-exoneracion").classList.toggle("hidden", !fac.exonerado);
    if (b.metodo && R.METODOS[b.metodo]) { metodo = b.metodo; totales(); const m = document.querySelector('input[name="metodo"][value="' + b.metodo + '"]'); if (m) m.checked = true; }
    personas.forEach((p) => p.recalcular());
  }
  const pendiente = leerBorrador();
  if (pendiente) {
    borradorEnEspera = true;
    $("borrador").hidden = false;
  }
  // Su texto, con la fecha en el idioma de ahora.
  function pintarBorrador() {
    if (!pendiente) return;
    const nombres = pendiente.personas.map((e) => [e.campos.nombre, e.campos.apellidos].filter(Boolean).join(" ")).filter(Boolean);
    const n = pendiente.personas.length;
    const cuando = new Date(pendiente.guardado).toLocaleString(LOCALES[idioma], { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "America/Costa_Rica" });
    $("borrador-texto").textContent = "Guardada el " + cuando + ": "
      + (pendiente.modo === "grupo" ? "la delegación " + (pendiente.delegacion || "sin nombre") + ", con " + (n === 1 ? "1 persona" : n + " personas") : nombres[0] || "una persona sin nombre todavía")
      + ". Las fotos, los documentos y el comprobante no se guardan: hay que volver a elegirlos.";
  }
  $("borrador-seguir").addEventListener("click", () => {
    $("borrador").hidden = true;
    restaurarBorrador(pendiente);
    borradorEnEspera = false;
    guardarBorrador();
    irA(1);
  });
  $("borrador-nuevo").addEventListener("click", () => {
    $("borrador").hidden = true;
    borradorEnEspera = false;
    borrarBorrador();
    $("paso-titulo").focus();
  });

  // Las comidas marcadas día por día, juntas por día.
  function porDiaTexto(celdas) {
    const dias = [];
    (celdas || []).forEach((x) => { let g = dias.find((y) => y.dia === x.dia); if (!g) { g = { dia: x.dia, cs: [] }; dias.push(g); } g.cs.push(x.comida); });
    const nombres = (window.MetroMenu.TX[idioma] || window.MetroMenu.TX.es).comida;
    return dias.map((g) => diaCorto(g.dia) + ": " + g.cs.map((c) => nombres[c].toLowerCase()).join(", ")).join(" · ");
  }
  function resumenDe(d, p) {
    const filas = [
      ["Se inscribe como", p.esDelegado ? (d.rol === "delegado" ? "Delegado" : d.rol === "jugador" ? "Delegado y jugador" : d.rol === "arbitro" ? "Delegado y árbitro" : "Delegado y entrenador") : R.rolDe(d.rol, d.sexo)],
      ["ID FIDE", d.sin_fide ? (d.rol !== "jugador" ? "No tiene" : d.federacion === "CRC" ? "No tiene: la FCA lo tramita" : "No tiene: lo tramita su federación (" + d.federacion + ")") : d.fide_id + (d.titulo ? " (" + d.titulo + ")" : "") + " · " + d.federacion],
    ];
    if (d.rol === "jugador") {
      if (!d.sin_fide) filas.push(["Elo FIDE", "Estándar " + (d.elo_estandar || "sin Elo") + " · Rápido " + (d.elo_rapido || "—") + " · Blitz " + (d.elo_blitz || "—")]);
      filas.push(["Torneos", d.torneos.map((t) => R.TORNEOS[t].nombre + " (" + R.TORNEOS[t].ritmo + ")").join(" y ")]);
    }
    if (d.codigo) filas.push(["Código de descuento", d.codigo + ": " + R.textoCodigo(d.codigo_pct, d.codigo_aplica, d.codigo_torneos, d.codigo_porcentajes)]);
    // Del entrenador y el acompañante no se piden nacimiento, nacionalidad ni emergencia.
    if (d.nacimiento) filas.push(["Nacimiento", fechaLarga(d.nacimiento) + " (" + R.edad(d.nacimiento, R.INICIO) + " años al 26 de diciembre)"]);
    if (d.nacionalidad) filas.push(["Nacionalidad", d.nacionalidad]);
    filas.push(
      [NOMBRE_DOC[d.documento_tipo], d.documento],
      ["Contacto", [d.correo, d.telefono].filter(Boolean).join(" · ") || "Por medio del delegado"],
    );
    if (d.visita) filas.push(["Acompaña a", d.visita + (d.visita_hospeda ? " (se hospeda en el Estadio)" : "")]);
    if (d.responsable) filas.push(["Responsable", d.responsable.nombre + " · " + d.responsable.telefono]);
    if (d.emergencia) filas.push(["Emergencias", d.emergencia.nombre + (d.emergencia.parentesco ? " (" + d.emergencia.parentesco + ")" : "") + " · " + d.emergencia.telefono]);
    if (p.titulado()) filas.push(
      ["Hospedaje", !p.titHosp() ? "No lo necesita: se queda en otro lado"
        : "Lo da la organización" + (d.viaje && d.viaje.llegada ? ", del " + fechaLarga(d.viaje.llegada) + " al " + fechaLarga(d.viaje.salida) + (p.deAfuera() ? ", según su viaje" : "") : "")],
      ["Alimentación", "Sin costo, la da la organización · " + (d.comidas.length ? porDiaTexto(d.comidas_dias) + (d.dieta ? " · " + d.dieta : "") : d.tal_vez ? "aún no lo sabe" : "no requiere")]);
    else filas.push(
      ["Hospedaje", d.hospedaje ? "Del " + fechaLarga(d.hospedaje_desde) + " al " + fechaLarga(d.hospedaje_hasta) + ", en habitación compartida "
        + (d.habitacion === "compartida" ? "con su familia, su delegación o sus acompañantes" : "con quien asigne la organización")
        + (d.acompanantes_detalle.length ? ". Acompañantes: " + d.acompanantes_detalle.map((a) => a.nombre + (a.parentesco ? " (" + a.parentesco + ")" : "")).join(", ") : "")
        : d.hospedaje_espera ? "En la lista de espera (el hospedaje está lleno)" : "No requiere"],
      // Día por día: «sáb 26 dic: almuerzo, cena · dom 27 dic: desayuno».
      ["Alimentación", d.comidas.length ? porDiaTexto(d.comidas_dias) + (d.dieta ? " · " + d.dieta : "")
        : d.tal_vez ? "Aún no lo sé" : "No requiere"],
    );
    if (d.hospedaje_con) filas.push(["Se queda con", d.hospedaje_con]);
    // Al árbitro, el almuerzo de la organización (y su dieta, si la dijo).
    if (d.rol === "arbitro") filas.push(["Almuerzo", "Lo da la organización, sin costo" + (d.dieta && !d.comidas.length ? " · " + d.dieta : "")]);
    // Los platos elegidos (en el idioma de la página: los arma js/metropolitano-menu.js).
    if (!p.titulado() && d.comidas.length) p.costoComidas().lineas.forEach((l) => filas.push(["Plato", enColonesAhora() ? sinDolares(l.texto) + " = " + R.colones(Math.round(l.usd * R.TIPO_CAMBIO)) : l.texto + " = " + R.dinero(l.usd)]));
    if (!p.titulado() && d.tal_vez) filas.push(["Podría necesitar", d.tal_vez.comidas.join(", ") + " del " + fechaLarga(d.tal_vez.desde) + " al " + fechaLarga(d.tal_vez.hasta)]);
    if (d.provincia) filas.push(["Viene de", d.canton + ", " + d.provincia]);
    if (d.viaje && p.deAfuera()) filas.push(["Viaje", [d.viaje.llegada && "llega el " + fechaLarga(d.viaje.llegada), d.viaje.salida && "sale el " + fechaLarga(d.viaje.salida), R.MEDIOS[d.viaje.medio], d.viaje.vuelo].filter(Boolean).join(" · ")]);
    if (d.parqueo) filas.push(["Parqueo", "Para el vehículo de placa " + d.placa + (d.placa2 ? " o el de placa " + d.placa2 : "") + ", los días " + d.parqueo_dias.map(diaCorto).join(", ")]);
    if (d.acepta_hospedaje) filas.push(["Condiciones del hospedaje", "Aceptadas: la puerta se cierra a las 10:30 p.m. y después no se entra ni se sale; trae su propia ropa de cama (la organización da solo la cama: no da sábanas, almohada, cobija ni toalla)"]);
    if (d.condicion.length || d.accesibilidad) filas.push(["Condición", [...d.condicion.map((c) => ({ sordo: "atleta sordo", ciego: "atleta ciego o de baja visión", silla: "silla de ruedas" })[c]), d.accesibilidad].filter(Boolean).join(", ")]);
    filas.push(["Publicidad", d.acepta_publicidad ? "Autoriza el uso de su nombre y su foto" : "No autoriza el uso de su nombre ni de su foto"]);
    const dl = document.createElement("dl"); dl.className = "grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm";
    filas.forEach(([k, x]) => {
      const dv = document.createElement("div");
      const dt = document.createElement("dt"); dt.className = "text-xs font-semibold uppercase tracking-wide text-brand-500 dark:text-brand-300"; dt.textContent = k;
      const dd = document.createElement("dd"); dd.className = "text-brand-800 dark:text-brand-100"; dd.textContent = x;
      dv.append(dt, dd); dl.append(dv);
    });
    return dl;
  }

  async function mostrarResumen() {
    $("formulario").classList.add("hidden");
    $("resumen").classList.remove("hidden");
    $("validar").classList.remove("hidden");
    $("listo").classList.add("hidden");
    $("confirmo").checked = false;
    $("msg-enviar").textContent = "";
    const primero = envio.personas[0].datos;
    const varios = envio.personas.length > 1;
    const algunGafete = envio.personas.some(conGafete);
    $("resumen-titulo").textContent = varios ? "Bienvenidos al Torneo Metropolitano 2026"
      : (primero.sexo === "f" ? "Bienvenida" : "Bienvenido") + " al Torneo Metropolitano 2026";
    $("resumen-sub").textContent = varios
      ? "Esta es la información resumida de la delegación " + $("delegacion").value.trim() + ": " + envio.personas.length + " personas. Revisa a cada una: así queda su inscripción" + (algunGafete ? " y así sale su gafete." : ".")
      : "Esta es tu información resumida. Revísala bien: así queda la inscripción" + (algunGafete ? " y así sale el gafete." : ".");
    $("confirmo-texto").textContent = varios ? "Revisé la información de cada persona y está correcta." : "Revisé la información y está correcta.";
    const caja = $("resumen-personas"); caja.textContent = "";
    envio.personas.forEach((x, i) => {
      const art = document.createElement("article"); art.className = "metro-persona";
      const h = document.createElement("header"); h.className = "px-4 py-3 font-semibold";
      h.textContent = (varios ? (i + 1) + ". " : "") + x.datos.nombre + " " + x.datos.apellidos;
      const cuerpo = document.createElement("div"); cuerpo.className = "p-4 space-y-4";
      const g = document.createElement("div"); g.className = "grid grid-cols-2 gap-3 max-w-md mx-auto";
      x.lienzos = ["Frente", "Dorso"].map((lado) => {
        const fig = document.createElement("figure");
        const cv = document.createElement("canvas"); cv.setAttribute("role", "img"); cv.className = "w-full h-auto rounded-lg shadow border border-brand-200 dark:border-brand-700 bg-white";
        const cap = document.createElement("figcaption"); cap.className = "text-xs text-center text-brand-500 dark:text-brand-300 mt-1"; cap.textContent = lado;
        fig.append(cv, cap); g.append(fig);
        return cv;
      });
      x.error = document.createElement("p"); x.error.className = "hidden text-sm " + ROJO; x.error.setAttribute("role", "alert");
      // Sin gafete: quien compra solo el parqueo (R.llevaGafete). El de quien solo juega el Blitz
      // es solo digital, de recuerdo (R.gafeteImpreso).
      if (!conGafete(x)) cuerpo.append(x.error, resumenDe(x.datos, x.p));
      else if (R.gafeteImpreso(x.datos)) cuerpo.append(g, x.error, resumenDe(x.datos, x.p));
      else {
        const dig = document.createElement("p"); dig.className = "text-sm text-center"; dig.dataset.gafeteDigital = "";
        dig.textContent = "Gafete digital, de recuerdo: quien solo juega el Blitz no lo recibe impreso.";
        cuerpo.append(g, dig, x.error, resumenDe(x.datos, x.p));
      }
      art.append(h, cuerpo); caja.append(art);
    });
    const tot = $("resumen-total"); tot.textContent = "";
    envio.total.lineas.forEach((l) => { const p = document.createElement("p"); p.textContent = l; tot.append(p); });
    const t = document.createElement("p"); t.className = "font-bold mt-2";
    t.textContent = envio.total.usd === 0 ? "Total: sin costo" : "Total: " + (R.METODOS[metodo].moneda === "CRC" ? R.colones(envio.total.crc) : R.dinero(envio.total.usd)) + " por " + R.METODOS[metodo].nombre;
    tot.append(t);
    if (porSicop() && envio.total.usd > 0) {
      const sp = document.createElement("p"); sp.className = "mt-2";
      sp.textContent = "El pago y la factura los tramita por SICOP el tesorero de " + $("sicop_institucion").value.trim() + ".";
      tot.append(sp);
    }
    if (quiereFactura() && envio.total.usd > 0) {
      const f = datosFactura(), T = R.FACTURA_TIPOS[f.tipo];
      const fp = document.createElement("p"); fp.className = "mt-2";
      fp.textContent = "Factura electrónica a nombre de " + f.nombre + " (" + T.nombre + " " + f.identificacion + "), a " + f.correo
        + (f.tipo !== "extranjero" ? ". Dirección: " + [f.distrito, f.canton, f.provincia].join(", ") + ", " + f.senas : "") + ".";
      tot.append(fp);
      if (f.exonerado) {
        const fe = document.createElement("p");
        fe.textContent = "Exoneración del IVA del " + f.exoneracion.porcentaje + " %: documento " + f.exoneracion.numero + " de " + f.exoneracion.institucion + " (" + f.exoneracion.ley + "), del " + fechaLarga(f.exoneracion.fecha) + ".";
        tot.append(fe);
      }
    }
    $("resumen").focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
    await pintarGafetes();
  }

  // Quién lleva gafete: todos menos quien compra solo el parqueo.
  function conGafete(x) { return R.llevaGafete(x.datos); }

  async function pintarGafetes() {
    for (const x of envio.personas.filter(conGafete)) {
      x.error.classList.add("hidden");
      try {
        await window.MetropolitanoGafete.dibujar(Object.assign({}, x.datos, { codigo: x.p.codigo, delegacion: esGrupo() ? $("delegacion").value.trim() : null }), (x.datos.rol === "acompanante" ? null : x.p.fotoImg), x.lienzos[0], x.lienzos[1]);
      } catch (e) {
        x.error.textContent = "No se pudo dibujar el gafete (" + (e.message || e) + "). La inscripción se puede mandar igual.";
        x.error.classList.remove("hidden");
      }
    }
  }

  $("corregir").addEventListener("click", () => {
    $("resumen").classList.add("hidden");
    $("formulario").classList.remove("hidden");
    $("revisar").focus();
  });

  /* ===================== Enviar ===================== */
  async function subir(x, carpeta) {
    if (x.ruta) return x.ruta;
    const listo = await window.Adjuntos.preparar(x.archivo, carpeta === "foto");
    const ext = (/\.([a-z0-9]+)$/.exec(listo.nombre) || [])[1];
    if (!["jpg", "png", "webp", "pdf"].includes(ext)) throw new Error("«" + x.archivo.name + "» no es una foto ni un PDF.");
    const id = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12));
    const ruta = carpeta + "/" + id + "/" + listo.nombre;
    const { error } = await window.sb.storage.from(BUCKET).upload(ruta, listo.blob, { contentType: listo.tipo, upsert: false });
    if (error) throw new Error("No se pudo subir «" + x.archivo.name + "». Revisa la conexión e intenta de nuevo.");
    x.ruta = ruta;
    return ruta;
  }

  let enviando = false;
  $("enviar").addEventListener("click", async () => {
    if (enviando) return;
    const msg = $("msg-enviar");
    msg.className = "text-sm";
    if (!$("confirmo").checked) { msg.className = "text-sm " + ROJO; msg.textContent = "Marca que revisaste la información y está correcta."; $("confirmo").focus(); return; }
    enviando = true; $("enviar").disabled = true;
    try {
      const lista = [];
      for (const [i, x] of envio.personas.entries()) {
        msg.textContent = "Subiendo la foto" + (envio.personas.length > 1 ? " " + (i + 1) + " de " + envio.personas.length : "") + "…";
        // La foto: al entrenador y al acompañante, opcional.
        // Al acompañante no se le pide foto: si eligió una antes de cambiar el rol, no se sube.
        const extra = { foto: x.p.foto && x.datos.rol !== "acompanante" ? await subir(x.p.foto, "foto") : null };
        if (x.p.titulado() && x.p.deAfuera()) {
          msg.textContent = x.p.docs.pasaporte ? "Subiendo el tiquete y el pasaporte…" : "Subiendo el tiquete…";
          extra.tiquete = x.p.docs.tiquete ? await subir(x.p.docs.tiquete, "documento") : null;
          extra.pasaporte = x.p.docs.pasaporte ? await subir(x.p.docs.pasaporte, "documento") : null;
        }
        lista.push(Object.assign({}, x.datos, extra));
      }
      const rutasComp = [];
      if (envio.total.usd > 0 && !porSicop()) {
        for (const [i, c] of comprobantes.entries()) {
          msg.textContent = comprobantes.length > 1 ? "Subiendo el comprobante " + (i + 1) + " de " + comprobantes.length + "…" : "Subiendo el comprobante…";
          rutasComp.push(await subir(c, "comprobante"));
        }
      }
      // El documento de la exoneración del IVA (la ruta va en factura.exoneracion.documento).
      if (envio.total.usd > 0 && exonerado() && docExoneracion) { msg.textContent = "Subiendo la exoneración…"; await subir(docExoneracion, "documento"); }
      msg.textContent = "Enviando la inscripción…";
      const p = {
        modo: soloParqueo() ? "parqueo" : esGrupo() ? "grupo" : "individual", delegacion: esGrupo() ? $("delegacion").value.trim() : null,
        agregar_a: AGREGAR ? AGREGAR.token : null,
        personas: lista, pago_metodo: envio.total.usd > 0 ? metodo : null, comprobante: rutasComp[0] || null, comprobantes_extra: rutasComp.slice(1),
        // Por SICOP, la referencia es la institución que paga, y no hay fecha ni hora del pago.
        pago_referencia: porSicop() ? $("sicop_institucion").value.trim() : $("referencia").value.trim(),
        pago_fecha: porSicop() ? null : $("pago_fecha").value || null,
        // Sin hora no se manda el campo: la base exige fecha y hora juntas solo si el envío trae pago_hora.
        ...(porSicop() || !$("pago_hora").value ? {} : { pago_hora: $("pago_hora").value }),
        factura: quiereFactura() && envio.total.usd > 0 ? datosFactura() : null,
        // Solo el parqueo: solo la casilla de los datos (las otras no se le piden).
        acepta_reglamento: !soloParqueo() && $("acepta-reglamento").checked, acepta_imagen: !soloParqueo() && $("acepta-reglamento").checked,
        // Quien compra solo el parqueo acepta las condiciones del parqueo en lugar del seguro del torneo.
        acepta_seguro: soloParqueo() ? $("acepta-parqueo").checked : $("acepta-seguro").checked, acepta_datos: $("acepta-datos").checked,
        validado: true,
      };
      const { data, error } = await window.sb.rpc("metropolitano_inscribir", { p });
      if (error || !data || !data.ok) throw new Error((data && data.error) || "No se pudo enviar. Revisa la conexión e intenta de nuevo.");
      (data.personas || [{ codigo: data.codigo }]).forEach((r, i) => { if (envio.personas[i]) envio.personas[i].p.codigo = r.codigo; });
      enviada = true;
      anotarPaso(5);
      borrarBorrador();
      $("validar").classList.add("hidden");
      $("listo").classList.remove("hidden");
      const algunGafete = envio.personas.some(conGafete);
      $("bajar-gafete").hidden = !algunGafete;
      envio.fecha = window.HoraCR.fechaHora(new Date().toISOString());
      envio.monto = Number(data.monto_usd) || 0;
      const varios = envio.personas.length > 1;
      $("listo-texto").textContent = AGREGAR ? (varios ? "¡Quedaron agregadas " + envio.personas.length + " personas a la delegación " + AGREGAR.delegacion + "!" : "¡Quedó agregada a la delegación " + AGREGAR.delegacion + "! El código es " + data.codigo + ".")
        : varios ? "¡Quedó inscrita la delegación! " + envio.personas.length + " personas." : "¡Quedó la inscripción! El código es " + data.codigo + ".";
      const ul = $("listo-codigos"); ul.textContent = "";
      if (varios) envio.personas.forEach((x) => { const li = document.createElement("li"); li.textContent = x.p.codigo + " — " + x.datos.nombre + " " + x.datos.apellidos; ul.append(li); });
      const correo = envio.personas[0].datos.correo;
      // El correo de confirmación sale solo al inscribirse (desde el 12/12/2026; si no salió, lo manda
      // la organización con «✉️ Enviar correo» de la lista de inscritos).
      // Quien compra solo el parqueo no lleva gafete: el espacio queda apartado cuando se verifica el pago.
      if (soloParqueo()) $("listo-pago").textContent = "La organización revisa el comprobante y te avisa cuando quede verificado: entonces tu espacio queda apartado esos días. La organización te manda a "
        + correo + " el correo de confirmación con tu código. En la entrada del parqueo se busca tu placa.";
      else $("listo-pago").textContent = (Number(data.monto_usd) > 0
        ? (porSicop() ? "La organización coordina el pago por SICOP con el tesorero de la institución. "
          : "La organización revisa el comprobante de " + (enColonesAhora() && data.monto_crc != null ? R.colones(Number(data.monto_crc)) : R.dinero(Number(data.monto_usd))) + " y te avisa cuando quede verificado. ")
        : "La inscripción no tiene costo. ")
        + "La organización te manda a " + correo + " el correo de confirmación con " + (varios ? "el código de cada persona" : "tu código") + " (si no lo ves, revisa el correo no deseado)."
        + " El gafete ya está listo: revísalo aquí en digital y no tienes que imprimirlo."
        + (envio.personas.some((x) => R.soloBlitz(x.datos)) ? " El de quien solo juega el Blitz es solo digital, de recuerdo: no se entrega impreso." : "");
      // Fuera de plazo (las reaperturas del 21 y del 23/12/2026): la base la deja sin aceptar, y aquí se avisa.
      $("listo-tardia").hidden = !(plazo.fueraDePlazo && envio.personas.some((x) => (x.datos.torneos || []).some((t) => R.TORNEOS[t] && R.TORNEOS[t].clasico)));
      // Quien quedó por aceptar todavía no anuncia que juega.
      $("imagen-redes-boton").hidden = !$("listo-tardia").hidden;
      // El enlace para corregir: el secreto va detrás del #, que no viaja al servidor.
      if (data.enlace) {
        const url = new URL("metropolitano-mi-inscripcion.html", location.href);
        url.hash = "t=" + data.enlace;
        $("listo-enlace").href = url.href;
        $("listo-enlace-caja").classList.remove("hidden");
      }
      msg.textContent = "";
      await pintarGafetes();
      if (algunGafete) $("bajar-gafete").focus();
    } catch (e) {
      msg.className = "text-sm " + ROJO;
      msg.textContent = e.message || String(e);
      if (/ya hay una inscripción/i.test(msg.textContent)) msg.textContent += " Si quiere jugar también el Blitz, agrégalo arriba de esta página, en «¿Ya estás inscrito? Agrega el Blitz aquí».";
    } finally {
      enviando = false; $("enviar").disabled = false;
    }
  });

  $("bajar-gafete").addEventListener("click", async () => {
    const b = $("bajar-gafete"); b.disabled = true;
    try {
      const del = esGrupo() ? $("delegacion").value.trim() : null;
      const lista = envio.personas.filter(conGafete).map((x) => ({ x: Object.assign({}, x.datos, { codigo: x.p.codigo, delegacion: del }), foto: (x.datos.rol === "acompanante" ? null : x.p.fotoImg) }));
      const bytes = await window.MetropolitanoGafete.pdfDe(lista, "Gafetes Metropolitano 2026");
      const primero = envio.personas[0].datos;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      a.download = "Gafete" + (lista.length > 1 ? "s" : "") + " Metropolitano 2026 - " + window.Adjuntos.nombreSeguro(del || primero.nombre + " " + primero.apellidos) + ".pdf";
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    } catch (e) {
      window.Avisos.avisar("No se pudo armar el PDF de los gafetes: " + (e.message || e), { tipo: "error" });
    } finally { b.disabled = false; }
  });
  $("imagen-redes-boton").addEventListener("click", () => {
    window.MetroImagenRedes.abrir(envio.personas.map((x) => ({ x: x.datos, foto: x.datos.rol === "acompanante" ? null : x.p.fotoImg })), idioma);
  });
  // La inscripción en PDF (para la federación o el club del delegado): sin el enlace secreto.
  $("bajar-inscripcion").addEventListener("click", async () => {
    const b = $("bajar-inscripcion"); b.disabled = true;
    try {
      await window.MetroInscripcionPDF.descargar({ delegacion: esGrupo() ? $("delegacion").value.trim() : "", metodo, fecha: envio.fecha, total: envio.monto,
        personas: envio.personas.map((x) => ({ codigo: x.p.codigo, datos: Object.assign({}, x.datos, { es_delegado: !!x.p.esDelegado }), precio: x.precio })) });
    } catch (e) {
      window.Avisos.avisar("No se pudo armar el PDF de la inscripción: " + (e.message || e), { tipo: "error" });
    } finally { b.disabled = false; }
  });
  $("otra").addEventListener("click", () => { location.href = location.pathname; });
  $("copiar-enlace").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("listo-enlace").href); $("copiar-enlace").textContent = "Copiado"; }
    catch (e) { $("copiar-enlace").textContent = "No se pudo copiar: mantén presionado el enlace"; }
  });

  /* ===================== El idioma ===================== */
  const EN = window.InscripcionMetroEN || {}, FR = window.InscripcionMetroFR || {};
  const idiomas = window.IdiomaPagina.iniciar({
    // Lo del encabezado y el pie ya está traducido para la página del torneo.
    mapas: { en: Object.assign({}, (window.MetropolitanoEN || {}).textos, EN.textos), fr: Object.assign({}, (window.MetropolitanoFR || {}).textos, FR.textos) },
    patrones: { en: EN.patrones || [], fr: FR.patrones || [] },
    titulos: { en: EN.titulo, fr: FR.titulo },
    clave: "metro_idioma_v1", boton: "metro-idioma", menu: "metro-idiomas",
    alCambiar: (nuevo) => {
      idioma = nuevo;
      pintarCodigosTel();
      personas.forEach((p) => { p.pintarFederaciones(); p.recalcular(); });
      pintarBorrador();
      if (envio && !enviada && !$("resumen").classList.contains("hidden")) mostrarResumen();
    },
  });
  idioma = idiomas.idioma();
  pintarCodigosTel();
  pintarBorrador();

  cambiarModo();
  pintarPasos();
  leerParqueo();
  iniciarAgregar();
  anotarPaso(1);
  // Con el blitz abierto el formulario ya se ve: a administración se le abren además los clásicos.
  if (admin !== true && cerroAlgo) window.AdminSiempre.soy().then((si) => {
    if (!si) return;
    abrirAdmin();
    $("aviso-plazo").textContent = AVISO_ADMIN;
    personas.forEach((p) => p.recalcular());
  });

  // El modo «agregar»: lee el grupo con el enlace y deja el formulario listo para sumarle personas.
  async function iniciarAgregar() {
    const token = (/[#&]agregar=([0-9a-f]{64})/.exec(location.hash) || [])[1];
    if (!token) return;
    const aviso = $("aviso-agregar");
    aviso.classList.remove("hidden");
    aviso.textContent = "Leyendo la delegación…";
    let d = null;
    try { const r = await window.sb.rpc("metropolitano_mi_inscripcion", { p_token: token }); d = r.error ? null : r.data; } catch (e) { d = null; }
    if (!d || !d.ok) { aviso.textContent = (d && d.error) || "No se pudo leer la delegación. Revisa el enlace, o pide uno nuevo con tu código y tu correo en «Mi inscripción»."; return; }
    if (!d.grupo) { aviso.textContent = "Ese enlace es de la inscripción de una persona: solo a un grupo se le agregan personas. Para inscribir a alguien más, usa el formulario de siempre."; return; }
    if (!d.puede_corregir) { aviso.textContent = "La inscripción del Metropolitano 2026 ya cerró: ya no se agregan personas."; return; }
    const del = d.delegado || {};
    AGREGAR = { token, delegacion: d.delegacion || "", delegado: { nombre: del.nombre || "", apellidos: del.apellidos || "", telefono: del.telefono || "" } };
    $("borrador").classList.add("hidden");
    document.querySelector('input[name="modo"][value="grupo"]').checked = true;
    $("modo-opciones").classList.add("hidden");
    $("caja-grupo-texto").classList.add("hidden");
    $("delegacion").value = AGREGAR.delegacion;
    $("delegacion").readOnly = true;
    aviso.textContent = "Agregas personas a la delegación " + AGREGAR.delegacion + " (" + (del.sexo === "f" ? "delegada" : "delegado") + ": "
      + [del.nombre, del.apellidos].filter(Boolean).join(" ") + "). Va en una inscripción aparte, con su propio pago: las personas de antes no cambian. En una emergencia se llama al delegado.";
    cambiarModo();
  }
})();

/*! rev bfb5bbb0d2d82f9f */
