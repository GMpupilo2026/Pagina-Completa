/* El código de metropolitano-mi-inscripcion.html: ver y corregir una
 * inscripción al Metropolitano 2026 con el enlace secreto de su envío.
 *
 * El enlace llega en la confirmación de la página y en los correos
 * (…/metropolitano-mi-inscripcion.html#t=<64 hex>): el secreto va detrás del
 * #, que no viaja al servidor ni queda en sus registros. Con él,
 * public.metropolitano_mi_inscripcion() da el envío entero (sin documentos ni
 * fotos) y public.metropolitano_corregir() cambia lo que no toca el precio ni
 * el torneo: contactos, emergencia, viaje, fechas del hospedaje y de las
 * comidas, dieta, foto, placa y otro comprobante (el pago vuelve a «por
 * revisar»). Quien decide es la base: comprueba todo otra vez, también las
 * camas del hospedaje. Aparte, «➕ Agregar un torneo» a un jugador
 * (metropolitano_cambiar_torneos_enlace, js/metropolitano-torneos-cambio.js):
 * se suma su precio y el pago vuelve a «por revisar».
 *
 * Sin enlace, se pide con el código y el correo (metropolitano_pedir_enlace),
 * que responde lo mismo coincida o no.
 *
 * Ver «Corregir la inscripción» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = window.MetropolitanoReglas;
  const BUCKET = "metropolitano-2026";
  const CAMPO = "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2.5 text-sm text-brand-800 dark:text-brand-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
  document.querySelectorAll("[data-campo]").forEach((x) => { x.className = CAMPO; });
  const token = (/[#&]t=([0-9a-f]{64})/.exec(location.hash) || [])[1] || "";
  let datos = null, comprobantes = [];
  const fotos = new Map();   // id de la persona → { archivo, ruta }

  /* ---------- pedir el enlace ---------- */
  function mostrarPedir(motivo) {
    $("estado").textContent = motivo || "";
    $("pedir").classList.remove("hidden");
    $("ficha").classList.add("hidden");
  }
  $("pedir").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    $("pedir-boton").disabled = true; $("pedir-msg").textContent = "Revisando…";
    const { data, error } = await window.sb.rpc("metropolitano_pedir_enlace", { p_codigo: $("pedir-codigo").value.trim(), p_correo: $("pedir-correo").value.trim() });
    $("pedir-boton").disabled = false;
    if (error || !data) { $("pedir-msg").textContent = "No se pudo pedir el enlace. Revisa la conexión e intenta de nuevo."; return; }
    $("pedir-msg").textContent = data.ok
      ? "Listo. Si el código y el correo coinciden con una inscripción, la organización te manda el enlace a ese correo (revisa también el correo no deseado)."
      : data.error;
  });

  /* ---------- la ficha ---------- */
  function campo(etiqueta, el) {
    const d = document.createElement("div");
    const l = document.createElement("label"); l.className = "block text-sm font-semibold mb-1"; l.htmlFor = el.id; l.textContent = etiqueta;
    d.append(l, el); return d;
  }
  function entrada(id, valor, tipo, max) {
    const i = document.createElement("input"); i.id = id; i.className = CAMPO; i.type = tipo || "text"; if (max) i.maxLength = max;
    i.value = valor == null ? "" : String(valor); return i;
  }

  function tarjeta(x, k) {
    const sec = document.createElement("section"); sec.className = "metro-persona"; sec.dataset.id = x.id;
    const id = (s) => "p" + k + "-" + s;
    const h = document.createElement("header"); h.className = "px-4 py-3 font-semibold";
    h.textContent = x.codigo + " · " + x.nombre + " " + x.apellidos + " — " + (x.es_delegado && x.rol !== "delegado" ? "Delegado y " + R.rolDe(x.rol, x.sexo).toLowerCase() : R.rolDe(x.rol, x.sexo))
      + (x.torneos && x.torneos.length ? " · " + x.torneos.map((t) => R.TORNEOS[t].nombre).join(" + ") : "");
    const c = document.createElement("div"); c.className = "p-4 space-y-4";
    // Agregar un torneo (pedido del dueño, 6/12/2026: el jugador del grupo inscrito solo en
    // el blitz que también quiere el clásico). Solo agrega; quitar o cambiar de clásico, con
    // la organización. La base valida y suma el precio (metropolitano_cambiar_torneos_enlace).
    if (x.rol === "jugador" && datos.puede_corregir) c.append(agregarTorneo(x));
    // La imagen «¡Voy a jugar!» para sus redes: sin código ni hospedaje, y la foto que elija no se sube.
    if (window.MetroImagenRedes.puede(x)) {
      const b = document.createElement("button"); b.type = "button"; b.className = "metro-boton"; b.dataset.redes = "";
      b.textContent = "📣 Imagen para compartir en redes";
      b.setAttribute("aria-label", "Imagen para compartir en redes, de " + x.nombre + " " + x.apellidos);
      b.addEventListener("click", () => window.MetroImagenRedes.abrir([{ x, foto: null }], "es"));
      c.append(b);
    }
    // El certificado de participación (desde el 30 de diciembre): del jugador con su pago al día.
    if (x.rol === "jugador" && (x.torneos || []).length && (x.pago_estado === "verificado" || x.pago_estado === "no_aplica") && window.MetroCertificado && window.MetroCertificado.disponible()) {
      const b = document.createElement("button"); b.type = "button"; b.dataset.certificado = "";
      b.className = "bg-brand-800 hover:bg-brand-700 text-white text-sm font-semibold px-4 py-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
      b.textContent = "⬇ Certificado de participación (PDF)";
      b.setAttribute("aria-label", "Bajar el certificado de participación de " + x.nombre + " " + x.apellidos + " (PDF)");
      b.addEventListener("click", () => window.MetroCertificado.bajar(x, b).catch(() => window.Avisos.avisar("No se pudo armar el certificado. Intenta de nuevo.", { tipo: "error" })));
      c.append(b);
    }
    const g = document.createElement("div"); g.className = "grid sm:grid-cols-2 gap-4";
    const principal = k === 0;
    g.append(campo("Correo electrónico" + (principal ? " *" : " (opcional)"), Object.assign(entrada(id("correo"), x.correo, "email", 120), { autocomplete: "email" })),
      campo("Teléfono o WhatsApp" + (principal ? " *" : ""), Object.assign(entrada(id("tel"), x.telefono, "tel", 25), { autocomplete: "tel" })));
    // Al entrenador y al acompañante la emergencia no se les pide: aquí es opcional.
    const em = x.emergencia || {}, emOpc = x.rol === "entrenador" || x.rol === "acompanante";
    g.append(campo("Emergencia: nombre" + (emOpc ? " (opcional)" : " *"), entrada(id("enom"), em.nombre, "text", 100)), campo("Emergencia: parentesco", entrada(id("epar"), em.parentesco, "text", 40)),
      campo("Emergencia: teléfono" + (emOpc ? " (opcional)" : " *"), entrada(id("etel"), em.telefono, "tel", 25)));
    c.append(g);
    // El viaje: de quien viene de otro país y de los titulados invitados.
    // (El invitado de Costa Rica que se queda en otro lado no tiene días en el Estadio.)
    if (x.origen === "fuera" || (x.titulado && x.viaje && x.viaje.llegada)) {
      const v = x.viaje || {};
      const gv = document.createElement("div"); gv.className = "grid sm:grid-cols-3 gap-4";
      gv.append(campo(x.titulado && x.origen !== "fuera" ? "Llega al Estadio Nacional" : "Día de llegada", Object.assign(entrada(id("lleg"), v.llegada, "date"), { min: "2026-12-15", max: "2027-01-05" })),
        campo(x.titulado && x.origen !== "fuera" ? "Sale del Estadio Nacional" : "Día de salida", Object.assign(entrada(id("sal"), v.salida, "date"), { min: "2026-12-15", max: "2027-01-05" })));
      if (x.origen === "fuera") {
        // Cómo llega (la organización no da transporte del aeropuerto ni de la terminal).
        const sel = document.createElement("select"); sel.id = id("medio");
        sel.className = "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 text-sm";
        [["", "Elige…"], ...Object.entries(window.MetropolitanoReglas.MEDIOS)].forEach(([k, t]) => { const o = document.createElement("option"); o.value = k; o.textContent = t; sel.append(o); });
        sel.value = v.medio || "";
        gv.className = "grid sm:grid-cols-2 lg:grid-cols-4 gap-4";
        gv.append(campo("¿Cómo llega?", sel), campo("Vuelo, bus o placa", entrada(id("vuelo"), v.vuelo, "text", 60)));
      }
      const t = document.createElement("p"); t.className = "font-semibold"; t.textContent = "Viaje";
      c.append(t, gv);
    }
    // El hospedaje (las fechas; pedirlo o quitarlo, con la organización).
    if (x.hospedaje) {
      const gh = document.createElement("div"); gh.className = "grid sm:grid-cols-2 gap-4";
      gh.append(campo("Hospedaje desde (noche de llegada)", Object.assign(entrada(id("hdes"), x.hospedaje_desde, "date"), { min: "2026-12-25", max: "2027-01-02" })),
        campo("Hospedaje hasta (día de salida)", Object.assign(entrada(id("hhas"), x.hospedaje_hasta, "date"), { min: "2026-12-26", max: "2027-01-03" })));
      const t = document.createElement("p"); t.className = "font-semibold"; t.textContent = "Hospedaje en el Estadio Nacional" + (x.acompanantes ? " (con " + x.acompanantes + (x.acompanantes === 1 ? " acompañante)" : " acompañantes)") : "");
      c.append(t, gh);
    }
    // La habitación en el albergue: solo la que la organización ya confirmó
    // (metropolitano-albergue.html). Persona 0 es quien se inscribió; 1, 2… sus acompañantes.
    if (Array.isArray(x.albergue) && x.albergue.length) {
      const t = document.createElement("p"); t.className = "font-semibold"; t.textContent = "Dónde duerme en el albergue";
      const ul = document.createElement("ul"); ul.className = "text-sm list-disc pl-5"; ul.dataset.albergue = "";
      x.albergue.forEach((a) => {
        const li = document.createElement("li");
        // Una habitación del hotel deportivo, o una colchoneta en otro espacio del Estadio.
        li.textContent = (a.persona === 0 ? x.nombre + " " + x.apellidos : "Acompañante " + a.persona) + ": "
          + (a.tipo === "colchonetas" ? "colchoneta en «" + a.nombre + "»" : "habitación " + a.cuarto + " (" + (a.piso === 3 ? "3.er" : "4.º") + " piso de la gradería este)");
        ul.append(li);
      });
      c.append(t, ul);
    }
    // La alimentación (los titulados no la piden: se la da la organización).
    if (!x.titulado) {
      const t = document.createElement("p"); t.className = "font-semibold"; t.textContent = "Alimentación";
      const fila = document.createElement("div"); fila.className = "flex flex-wrap gap-4";
      ["desayuno", "almuerzo", "cena"].forEach((m) => {
        const l = document.createElement("label"); l.className = "flex items-center gap-2 text-sm";
        const cb = document.createElement("input"); cb.type = "checkbox"; cb.dataset.comida = m; cb.checked = (x.comidas || []).includes(m);
        l.append(cb, " " + m[0].toUpperCase() + m.slice(1)); fila.append(l);
      });
      const gc = document.createElement("div"); gc.className = "grid sm:grid-cols-2 gap-4";
      gc.append(campo("Desde", Object.assign(entrada(id("cdes"), x.comidas_desde || "2026-12-26", "date"), { min: "2026-12-26", max: "2027-01-03" })),
        campo("Hasta", Object.assign(entrada(id("chas"), x.comidas_hasta || "2026-12-30", "date"), { min: "2026-12-26", max: "2027-01-03" })),
        Object.assign(campo("Dieta especial o alergias", entrada(id("dieta"), x.dieta, "text", 300)), { className: "sm:col-span-2" }));
      c.append(t, fila, gc);
    }
    // El parqueo: las dos placas se corrigen; los días no (cambiarían el precio: con la organización).
    if (x.parqueo) {
      const t = document.createElement("p"); t.className = "font-semibold"; t.textContent = "Parqueo";
      const dias = document.createElement("p"); dias.className = "text-sm";
      dias.textContent = "Días con el espacio apartado: " + (x.parqueo_dias || []).map((d) => window.HoraCR.fecha(d, { weekday: "short", day: "numeric", month: "short" })).join(", ")
        + ". Para cambiar los días, escribe a metropolitano@fcacostarica.com.";
      const gp = document.createElement("div"); gp.className = "grid sm:grid-cols-2 gap-4";
      gp.append(campo("Placa del vehículo *", Object.assign(entrada(id("placa"), x.placa, "text", 12), { autocapitalize: "characters", spellcheck: false })),
        campo("Otra placa (opcional)", Object.assign(entrada(id("placa2"), x.placa2, "text", 12), { autocapitalize: "characters", spellcheck: false })));
      const ay = document.createElement("p"); ay.className = "text-xs"; ay.textContent = "Es un solo espacio por día: entra un vehículo a la vez.";
      c.append(t, dias, gp, ay);
    }
    // Otra foto para el gafete.
    const df = document.createElement("div"); df.className = "space-y-1";
    // Tomarla con la cámara (js/camara-foto.js; si no se abre en la página, la del aparato) o elegir una guardada.
    const botones = document.createElement("div"); botones.className = "flex flex-wrap gap-2";
    const bt = document.createElement("button"); bt.type = "button"; bt.className = "metro-boton"; bt.dataset.tomarFoto = ""; bt.textContent = "📸 Tomar otra foto con la cámara";
    const lf = document.createElement("label"); lf.htmlFor = id("foto"); lf.className = "metro-boton inline-block cursor-pointer"; lf.textContent = "📷 Elegir otra foto guardada";
    const inf = document.createElement("input"); inf.type = "file"; inf.id = id("foto"); inf.accept = "image/*"; inf.className = "sr-only"; lf.append(inf);
    const inc = document.createElement("input"); inc.type = "file"; inc.accept = "image/*"; inc.setAttribute("capture", "user"); inc.className = "sr-only"; inc.tabIndex = -1; inc.setAttribute("aria-hidden", "true");
    const ef = document.createElement("p"); ef.className = "text-xs"; ef.setAttribute("aria-live", "polite");
    const ponerFoto = (a, deCamara) => {
      if (!/^image\//.test(a.type)) { ef.textContent = "«" + a.name + "» no sirve: elige una foto (JPG o PNG)."; return; }
      fotos.set(x.id, { archivo: a, ruta: null });
      ef.textContent = (deCamara ? "Foto nueva tomada con la cámara" : "Foto nueva: " + a.name) + " (se sube al guardar).";
    };
    [inf, inc].forEach((inp) => inp.addEventListener("change", () => {
      const a = inp.files[0]; inp.value = "";
      if (a) ponerFoto(a, inp === inc);
    }));
    bt.addEventListener("click", async () => {
      const C = window.CamaraFoto;
      const r = C && C.disponible() ? await C.abrir({ titulo: "Foto del gafete" }) : { sin_camara: true, motivo: "" };
      if (r.archivo) { ponerFoto(r.archivo, true); return; }
      if (r.sin_camara) { ef.textContent = (r.motivo ? r.motivo + " " : "") + "Se abre la cámara del aparato."; inc.click(); }
    });
    botones.append(bt, lf, inc);
    df.append(botones, ef);
    // Al acompañante no se le pide foto (pedido del dueño, 5/12/2026).
    if (x.rol !== "acompanante") c.append(df);
    sec.append(h, c);
    return sec;
  }

  function agregarTorneo(x) {
    return window.MetropolitanoTorneosCambio.armar({
      persona: x, soloAgregar: true, conMotivo: false, hoy: window.HoraCR.hoy(),
      guardar: async (torneos) => {
        const { data, error } = await window.sb.rpc("metropolitano_cambiar_torneos_enlace", { p_token: token, p_id: x.id, p_torneos: torneos });
        if (error || !data) throw new Error("No se pudo agregar el torneo. Revisa la conexión e intenta de nuevo.");
        if (!data.ok) throw new Error(data.error);
        const cambio = data.cambio || {};
        datos = data;
        pintar();
        const aviso = "✓ " + x.nombre + " " + x.apellidos + " ahora juega " + (cambio.torneos || torneos).map((t) => R.TORNEOS[t].nombre).join(" + ") + ". "
          + window.MetropolitanoTorneosCambio.textoDelta(cambio.delta_usd, cambio.delta_crc)
          + (Number(cambio.delta_usd) > 0 ? ": la organización revisa el pago otra vez." + (datos.pago && datos.pago.metodo !== "sicop" ? " Sube el comprobante de lo que falta en «El pago»." : "") : ".");
        const msg = $("msg"); msg.className = "text-sm font-semibold"; msg.textContent = aviso;
        window.Avisos.avisar(aviso);
        return aviso;
      },
    });
  }

  const PAGO = {
    verificado: ["✓ Pago verificado. La inscripción quedó lista.", "bg-green-50 dark:bg-brand-950 border-2 border-green-700"],
    por_revisar: ["El pago está por revisar: la organización revisa el comprobante y te avisa por correo.", "bg-amber-50 dark:bg-brand-950 border-2 border-amber-500"],
    rechazado: ["No se pudo verificar el pago.", "bg-red-50 dark:bg-brand-950 border-2 border-red-700"],
    no_aplica: ["La inscripción no tiene costo.", "bg-brand-50 dark:bg-brand-950"],
  };
  function pintar() {
    $("estado").textContent = "";
    $("pedir").classList.add("hidden");
    $("ficha").classList.remove("hidden");
    $("ficha-sub").textContent = datos.grupo ? "La delegación " + (datos.delegacion || "") + ": " + datos.personas.length + " personas." : "Tu inscripción.";
    const p = datos.pago || {};
    const [texto, clase] = PAGO[p.estado] || PAGO.no_aplica;
    $("pago").className = "rounded-xl p-4 space-y-3 " + clase;
    $("pago-estado").textContent = texto + (Number(p.total) > 0 ? " Total: " + R.dinero(Number(p.total)) + (p.metodo && R.METODOS[p.metodo] ? " por " + R.METODOS[p.metodo].nombre : "") + "." : "")
      + (p.estado === "rechazado" && p.nota ? " El motivo: " + p.nota + "." : "");
    // Cuántos comprobantes tiene ya la organización (los nuevos se suman, no reemplazan).
    const nComp = Number(datos.comprobantes) || 0;
    $("pago-comprobantes").classList.toggle("hidden", !nComp);
    $("pago-comprobantes").textContent = nComp === 1 ? "La organización tiene 1 comprobante de este pago." : "La organización tiene " + nComp + " comprobantes de este pago.";
    $("pago-nuevo").classList.toggle("hidden", !datos.puede_corregir || !(p.estado === "rechazado" || p.estado === "por_revisar"));
    $("solo-ver").classList.toggle("hidden", !!datos.puede_corregir);
    $("guardar").classList.toggle("hidden", !datos.puede_corregir);
    // Agregar personas al grupo (un envío aparte, con su pago) y los que ya se agregaron.
    const agregados = (datos.agregados || []).filter((x) => x.estado === "activa");
    const puedeAgregar = !!datos.grupo && !!datos.puede_corregir;
    $("agregar-caja").classList.toggle("hidden", !puedeAgregar && !agregados.length);
    $("agregar-enlace").classList.toggle("hidden", !puedeAgregar);
    $("agregar-texto").classList.toggle("hidden", !puedeAgregar);
    $("agregar-enlace").href = "inscripcion-metropolitano.html#agregar=" + token;
    $("agregados").classList.toggle("hidden", !agregados.length);
    const ul = $("agregados-lista"); ul.textContent = "";
    const PAGO_CORTO = { por_revisar: "pago por revisar", verificado: "pago verificado", rechazado: "pago rechazado", no_aplica: "sin costo" };
    agregados.forEach((x) => { const li = document.createElement("li"); li.textContent = x.codigo + " — " + x.nombre + " " + x.apellidos + " (" + (R.rolDe(x.rol, x.sexo) || x.rol) + ", " + (PAGO_CORTO[x.pago_estado] || x.pago_estado) + ")"; ul.append(li); });
    const caja = $("personas"); caja.textContent = "";
    datos.personas.filter((x) => x.estado === "activa").forEach((x, k) => caja.append(tarjeta(x, k)));
    // (Los torneos que no se pueden agregar quedan apagados: los decide su control.)
    caja.querySelectorAll("input:not([data-torneo])").forEach((i) => { i.disabled = !datos.puede_corregir; });
  }

  async function leer() {
    if (!token) { mostrarPedir(""); return; }
    const { data, error } = await window.sb.rpc("metropolitano_mi_inscripcion", { p_token: token });
    if (error || !data) { $("estado").textContent = "No se pudo leer la inscripción. Revisa la conexión y vuelve a abrir el enlace."; return; }
    if (!data.ok) { mostrarPedir(data.error); return; }
    datos = data;
    pintar();
    encuesta();
  }

  /* ---------- la encuesta (desde el 30 de diciembre) ---------- */
  const PREGUNTAS = ["organizacion", "sede", "arbitraje", "horarios", "hospedaje", "alimentacion", "volveria"];
  async function encuesta() {
    if (!window.MetroCertificado || !window.MetroCertificado.disponible()) return;
    $("encuesta").classList.remove("hidden");
    const { data } = await window.sb.rpc("metropolitano_encuesta_mia", { p_token: token });
    if (data && data.respuestas) {
      PREGUNTAS.forEach((k) => { const r = document.querySelector('input[name="enc-' + k + '"][value="' + data.respuestas[k] + '"]'); if (r) r.checked = true; });
      $("enc-comentario").value = data.comentario || "";
      $("enc-msg").textContent = "Ya la respondiste: si quieres, cámbiala y vuelve a mandarla.";
    }
    if (/[#&]encuesta\b/.test(location.hash)) $("encuesta").scrollIntoView({ block: "start" });
  }
  $("encuesta-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const respuestas = {};
    PREGUNTAS.forEach((k) => { const r = document.querySelector('input[name="enc-' + k + '"]:checked'); if (r) respuestas[k] = r.value; });
    if (!respuestas.organizacion) { $("enc-msg").textContent = "Falta calificar la organización."; document.querySelector('input[name="enc-organizacion"]').focus(); return; }
    $("enc-enviar").disabled = true; $("enc-msg").textContent = "Mandando…";
    const { data, error } = await window.sb.rpc("metropolitano_encuesta_responder", { p_token: token, p_respuestas: respuestas, p_comentario: $("enc-comentario").value.trim() });
    $("enc-enviar").disabled = false;
    $("enc-msg").textContent = error || !data ? "No se pudo mandar. Revisa la conexión e intenta de nuevo." : data.ok ? "¡Gracias! Recibimos tu encuesta." : data.error;
  });

  /* ---------- subir y guardar ---------- */
  async function subir(x, carpeta) {
    if (x.ruta) return x.ruta;
    const listo = await window.Adjuntos.preparar(x.archivo, carpeta === "foto");
    const ext = (/\.([a-z0-9]+)$/.exec(listo.nombre) || [])[1];
    if (!["jpg", "png", "webp", "pdf"].includes(ext)) throw new Error("«" + x.archivo.name + "» no es una foto ni un PDF.");
    const id = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
    const ruta = carpeta + "/" + id + "/" + listo.nombre;
    const { error } = await window.sb.storage.from(BUCKET).upload(ruta, listo.blob, { contentType: listo.tipo, upsert: false });
    if (error) throw new Error("No se pudo subir «" + x.archivo.name + "». Revisa la conexión e intenta de nuevo.");
    x.ruta = ruta;
    return ruta;
  }
  // Hasta 5 por vez (pedido del dueño, 2/12/2026: «permitir a las personas
  // agregar varios comprobantes»). Se suman a los que ya tiene la organización.
  const MAX_POR_VEZ = 5;
  function pintarComprobantes() {
    const ul = $("comprobante-lista"); ul.textContent = "";
    comprobantes.forEach((c, i) => {
      const li = document.createElement("li"); li.className = "flex flex-wrap items-center gap-2"; li.dataset.comprobante = "";
      const s = document.createElement("span"); s.textContent = "📄 " + c.archivo.name; li.append(s);
      const q = document.createElement("button"); q.type = "button"; q.textContent = "Quitar";
      q.className = "text-xs underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
      q.setAttribute("aria-label", "Quitar el comprobante " + (i + 1) + ": " + c.archivo.name);
      q.addEventListener("click", () => { comprobantes.splice(comprobantes.indexOf(c), 1); pintarComprobantes(); $("comprobante").focus(); });
      li.append(q); ul.append(li);
    });
    $("comprobante-estado").textContent = comprobantes.length ? (comprobantes.length === 1 ? "1 comprobante elegido" : comprobantes.length + " comprobantes elegidos") + " (se suben al guardar)." : "";
    $("comprobante").disabled = comprobantes.length >= MAX_POR_VEZ;
  }
  $("comprobante").addEventListener("change", () => {
    const elegidos = [...$("comprobante").files]; $("comprobante").value = "";
    const malos = [];
    for (const a of elegidos) {
      if (!/^image\//.test(a.type) && !/\.pdf$/i.test(a.name)) { malos.push("«" + a.name + "» no sirve: sube una foto o un PDF."); continue; }
      if (comprobantes.length >= MAX_POR_VEZ) { malos.push("Se pueden subir hasta " + MAX_POR_VEZ + " comprobantes a la vez."); break; }
      comprobantes.push({ archivo: a, ruta: null });
    }
    pintarComprobantes();
    if (malos.length) $("comprobante-estado").textContent = malos.join(" ");
  });

  let guardando = false;
  $("guardar").addEventListener("click", async () => {
    if (guardando || !datos) return;
    guardando = true; $("guardar").disabled = true;
    const msg = $("msg"); msg.className = "text-sm"; msg.textContent = "Guardando…";
    try {
      const personas = [];
      for (const sec of $("personas").querySelectorAll("section[data-id]")) {
        const v = (s) => { const el = sec.querySelector('[id$="-' + s + '"]'); return el ? el.value.trim() : ""; };
        const x = { id: sec.dataset.id, correo: v("correo"), telefono: v("tel"), emergencia: { nombre: v("enom"), parentesco: v("epar"), telefono: v("etel") } };
        if (sec.querySelector('[id$="-lleg"]')) x.viaje = { llegada: v("lleg"), salida: v("sal"), medio: v("medio"), vuelo: v("vuelo"), traslado: false };
        if (sec.querySelector('[id$="-hdes"]')) { x.hospedaje_desde = v("hdes"); x.hospedaje_hasta = v("hhas"); }
        if (sec.querySelector("[data-comida]")) {
          x.comidas = [...sec.querySelectorAll("[data-comida]:checked")].map((c) => c.dataset.comida);
          x.comidas_desde = v("cdes"); x.comidas_hasta = v("chas"); x.dieta = v("dieta");
        }
        if (sec.querySelector('[id$="-placa"]')) x.placa = v("placa");
        if (sec.querySelector('[id$="-placa2"]')) x.placa2 = v("placa2");
        const f = fotos.get(x.id);
        if (f) { msg.textContent = "Subiendo la foto…"; x.foto = await subir(f, "foto"); }
        personas.push(x);
      }
      const cambio = { personas };
      if (comprobantes.length) {
        cambio.comprobantes = [];
        for (const [i, c] of comprobantes.entries()) {
          msg.textContent = comprobantes.length > 1 ? "Subiendo el comprobante " + (i + 1) + " de " + comprobantes.length + "…" : "Subiendo el comprobante…";
          cambio.comprobantes.push(await subir(c, "comprobante"));
        }
        cambio.pago_referencia = $("referencia").value.trim(); cambio.pago_fecha = $("pago_fecha").value || null;
      }
      msg.textContent = "Guardando…";
      const { data, error } = await window.sb.rpc("metropolitano_corregir", { p_token: token, p: cambio });
      if (error || !data || !data.ok) throw new Error((data && data.error) || "No se pudo guardar. Revisa la conexión e intenta de nuevo.");
      datos = data; fotos.clear(); comprobantes = []; pintarComprobantes();
      pintar();
      msg.className = "text-sm font-semibold"; msg.textContent = "✓ Listo: se guardaron los cambios" + (cambio.comprobantes ? ". El pago volvió a quedar por revisar." : ".");
    } catch (e) {
      msg.className = "text-sm text-red-700 dark:text-red-400"; msg.textContent = e.message || String(e);
    } finally {
      guardando = false; $("guardar").disabled = false;
    }
  });

  leer();
})();

/*! rev bfb5bbb0d2d82f9f */
