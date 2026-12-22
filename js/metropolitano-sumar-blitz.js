/* Agregar el Blitz a quien ya está inscrito, desde inscripcion-metropolitano.html
 * (pedido del dueño, 22/12/2026: «puede volver a llenar el formulario»).
 *
 * Dos entradas, una sola caja (#sumar-blitz):
 * - quien ya sabe que está inscrito la abre y escribe su ID FIDE (o su
 *   documento) y su fecha de nacimiento;
 * - quien vuelve a llenar el formulario: en cuanto da esos dos datos,
 *   js/inscripcion-metropolitano.js llama a reconocer() y, si ya está
 *   inscrito, la caja reemplaza al formulario ANTES de que pague de más.
 *
 * public.metropolitano_blitz_ver dice el código, los torneos y cuánto se suma;
 * public.metropolitano_blitz_agregar lo agrega, con su comprobante. Quien
 * decide es la base. Ver «Agregar el Blitz desde el formulario» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = window.MetropolitanoReglas;
  const caja = $("sumar-blitz");
  if (!caja) return;
  const hoy = window.HoraCR.hoy();
  if (!R.abierto(hoy).blitz) return;   // cerrado: la caja sigue escondida
  caja.hidden = false;
  $("sb-fecha").value = hoy;

  const BUCKET = "metropolitano-2026";
  const SIN_CONEXION = "No se pudo revisar. Revisa la conexión e intenta de nuevo.";
  let actual = null;      // { id, nacimiento, datos } de la inscripción encontrada
  let archivos = [];      // { archivo, ruta }
  let alListo = null, ultimo = "";

  const nombres = (ts) => (ts || []).map((t) => R.TORNEOS[t] ? R.TORNEOS[t].nombre : t).join(" + ");
  const metodo = () => { const r = caja.querySelector('input[name="sb-metodo"]:checked'); return r ? r.value : null; };
  const conComprobante = (d) => Number(d.usd) > 0 && d.metodo !== "sicop";

  async function consultar(id, nacimiento) {
    const { data, error } = await window.sb.rpc("metropolitano_blitz_ver", { p_id: id, p_nacimiento: nacimiento });
    if (error || !data) throw new Error(SIN_CONEXION);
    if (!data.ok) throw new Error(data.error);
    return data;
  }

  function pintarDatosMetodo() {
    const d = $("sb-datos-metodo"), k = metodo(); d.textContent = ""; d.hidden = !k;
    if (!k) return;
    const M = R.METODOS[k];
    const t = document.createElement("p"); t.className = "font-semibold mb-1";
    t.textContent = "Paga " + (M.moneda === "CRC" ? R.colones(actual.datos.crc) : R.dinero(actual.datos.usd)) + " por " + M.nombre + ":";
    const ul = document.createElement("ul"); ul.className = "space-y-0.5";
    M.datos.forEach((x) => { const li = document.createElement("li"); li.textContent = x; ul.append(li); });
    d.append(t, ul);
  }

  function pintarArchivos() {
    const ul = $("sb-archivos"); ul.textContent = "";
    archivos.forEach((a, i) => {
      const li = document.createElement("li"); li.className = "flex flex-wrap items-center gap-2 text-sm";
      const s = document.createElement("span"); s.dataset.noTraducir = ""; s.textContent = a.archivo.name;
      const q = document.createElement("button"); q.type = "button"; q.className = "text-xs underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded";
      q.textContent = "Quitar"; q.setAttribute("aria-label", "Quitar el comprobante " + (i + 1) + ": " + a.archivo.name);
      q.addEventListener("click", () => { archivos.splice(archivos.indexOf(a), 1); pintarArchivos(); $("sb-comprobante").focus(); });
      li.append(s, q); ul.append(li);
    });
  }

  // La inscripción encontrada: reemplaza al formulario, para que nadie pague lo que ya pagó.
  function mostrar(id, nacimiento, datos) {
    actual = { id, nacimiento, datos };
    $("sb-detalle").open = true;
    $("sb-buscar").hidden = true; $("sb-listo").hidden = true;
    $("sb-encontrada").hidden = false;
    $("formulario").hidden = true;
    $("sb-quien").textContent = "Ya estás inscrito con el código " + datos.codigo + ", en " + nombres(datos.torneos) + ".";
    const agrega = !datos.ya_blitz;
    $("sb-agregar").hidden = !agrega;
    $("sb-ya").hidden = agrega;
    if (agrega) {
      $("sb-costo").textContent = Number(datos.usd) > 0
        ? "Agregar el Blitz cuesta " + R.dinero(datos.usd) + " (" + R.colones(datos.crc) + "). No pagas otra vez lo demás." : "Agregar el Blitz no tiene costo para ti.";
      $("sb-sicop").hidden = !(datos.metodo === "sicop" && Number(datos.usd) > 0);
      $("sb-pago").hidden = !conComprobante(datos);
      const m = $("sb-metodos"); m.textContent = "";
      // Con PayPal el precio lleva su comisión: quien se inscribió así paga así, y los demás, no.
      (datos.metodo === "paypal" ? ["paypal"] : ["colones", "sinpe", "dolares"]).forEach((k) => {
        const l = document.createElement("label"); l.className = "metro-opcion items-center";
        const r = document.createElement("input"); r.type = "radio"; r.name = "sb-metodo"; r.value = k; r.className = "h-5 w-5"; r.checked = datos.metodo === k;
        r.addEventListener("change", pintarDatosMetodo);
        const s = document.createElement("span"); s.className = "font-semibold"; s.textContent = R.METODOS[k].nombre;
        l.append(r, s); m.append(l);
      });
      pintarDatosMetodo();
    }
    $("sb-msg").textContent = "";
    caja.scrollIntoView({ block: "start" });
    $("sb-quien").focus({ preventScroll: true });
  }

  $("sb-buscar").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const id = $("sb-id").value.trim(), nac = $("sb-nacimiento").value, msg = $("sb-buscar-msg");
    if (id.length < 4) { msg.textContent = "Escribe tu ID FIDE o tu número de documento."; $("sb-id").focus(); return; }
    if (!nac) { msg.textContent = "Falta la fecha de nacimiento."; $("sb-nacimiento").focus(); return; }
    $("sb-buscar-boton").disabled = true; msg.textContent = "Revisando…";
    try {
      const d = await consultar(id, nac);
      msg.textContent = d.encontrado ? "" : "No encontramos una inscripción de jugador con esos datos. Prueba con el otro dato (ID FIDE o documento), o llena el formulario de abajo.";
      if (d.encontrado) mostrar(id, nac, d);
    } catch (e) { msg.textContent = e.message; }
    finally { $("sb-buscar-boton").disabled = false; }
  });

  $("sb-volver").addEventListener("click", () => {
    actual = null; archivos = []; pintarArchivos();
    $("sb-encontrada").hidden = true; $("sb-buscar").hidden = false; $("sb-detalle").open = false;
    $("formulario").hidden = false;
    $("sb-detalle").querySelector("summary").focus();
  });

  $("sb-comprobante").addEventListener("change", () => {
    const est = $("sb-comprobante-estado"); est.textContent = ""; $("sb-msg").textContent = "";
    [...$("sb-comprobante").files].forEach((a) => {
      if (!/^image\//.test(a.type) && !/\.pdf$/i.test(a.name)) est.textContent = "«" + a.name + "» no sirve: sube una foto o un PDF.";
      else if (a.size > 10 * 1024 * 1024 && !/^image\//.test(a.type)) est.textContent = "«" + a.name + "» pesa más de 10 MB.";
      else if (archivos.length < 5) archivos.push({ archivo: a, ruta: null });
    });
    $("sb-comprobante").value = "";
    pintarArchivos();
  });

  async function subir(a) {
    if (a.ruta) return a.ruta;
    const listo = await window.Adjuntos.preparar(a.archivo, false);
    const ruta = "comprobante/" + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12)) + "/" + listo.nombre;
    const { error } = await window.sb.storage.from(BUCKET).upload(ruta, listo.blob, { contentType: listo.tipo, upsert: false });
    if (error) throw new Error("No se pudo subir «" + a.archivo.name + "». Revisa la conexión e intenta de nuevo.");
    a.ruta = ruta;
    return ruta;
  }

  $("sb-agregar").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!actual || $("sb-enviar").disabled) return;
    const msg = $("sb-msg"), d = actual.datos, paga = conComprobante(d);
    if (paga && !metodo()) { msg.textContent = "Elige cómo pagaste."; $("sb-metodos").querySelector("input").focus(); return; }
    if (paga && !archivos.length) { msg.textContent = "Falta el comprobante de pago."; $("sb-comprobante").focus(); return; }
    if (paga && !$("sb-fecha").value) { msg.textContent = "Falta la fecha del depósito o la transferencia."; $("sb-fecha").focus(); return; }
    $("sb-enviar").disabled = true;
    try {
      const rutas = [];
      if (paga) for (const a of archivos) { msg.textContent = "Subiendo el comprobante…"; rutas.push(await subir(a)); }
      msg.textContent = "Agregando el Blitz…";
      const { data, error } = await window.sb.rpc("metropolitano_blitz_agregar", { p: { id: actual.id, nacimiento: actual.nacimiento,
        metodo: paga ? metodo() : null, referencia: paga ? $("sb-referencia").value.trim() : "", fecha: paga ? $("sb-fecha").value : null, comprobantes: rutas } });
      if (error || !data || !data.ok) throw new Error((data && data.error) || "No se pudo enviar. Revisa la conexión e intenta de nuevo.");
      $("sb-encontrada").hidden = true; $("sb-listo").hidden = false;
      $("sb-listo-texto").textContent = "¡Listo! El código " + data.codigo + " ahora juega " + nombres(data.torneos) + ".";
      $("sb-listo-pago").textContent = Number(data.usd) > 0
        ? (data.sicop ? "La organización coordina el pago por SICOP con el tesorero de la institución." : "La organización revisa el comprobante del Blitz. Tu código es el mismo de antes.")
        : "No tiene costo. Tu código es el mismo de antes.";
      $("sb-listo-texto").focus();
      if (alListo) alListo();
    } catch (e) { msg.textContent = e.message || String(e); }
    finally { $("sb-enviar").disabled = false; }
  });

  /* Quien vuelve a llenar el formulario. Una sola consulta por persona, y en
     silencio si falla: al mandar, la base igual rechaza la repetida. */
  let espera = null;
  function reconocer(id, nacimiento) {
    clearTimeout(espera);
    const clave = id + "|" + nacimiento;
    if (!id || id.length < 4 || !/^(19[2-9]|20[0-2])\d-\d\d-\d\d$/.test(nacimiento || "") || clave === ultimo) return;
    espera = setTimeout(async () => {
      ultimo = clave;
      try {
        const d = await consultar(id, nacimiento);
        if (ultimo === clave && d.encontrado && $("resumen").classList.contains("hidden")) mostrar(id, nacimiento, d);
      } catch (e) { /* lo dice la base al mandar */ }
    }, 700);
  }

  window.MetropolitanoSumarBlitz = { reconocer, cuandoListo: (f) => { alListo = f; } };
})();

/*! rev bfb5bbb0d2d82f9f */
