/* El código de metropolitano-guarda.html: la guarda de dispositivos en la
 * entrada de la sala de juego del Torneo Metropolitano 2026.
 *
 * En la sala no se entra con celulares ni otros aparatos: una persona con una
 * mesa y una bodega los guarda. El sistema es el del guardarropa:
 *   - cada persona deja TODO en UNA bolsa numerada, con una ficha partida en
 *     dos (una mitad pegada a la bolsa, la otra para la persona); la planilla
 *     de fichas la baja esta misma página en PDF;
 *   - al entregar, se escanea el QR del gafete (js/metropolitano-lector-qr.js,
 *     la misma copia de la acreditación) o se busca por el nombre o el código
 *     MET-…, y se anota la bolsa y qué deja; quien no tiene inscripción (un
 *     papá, el público) se anota con su nombre y su teléfono;
 *   - al retirar, se vuelve a buscar (QR, nombre o número de bolsa), la
 *     tarjeta dice qué bolsa y qué había adentro, y se anota cómo se comprobó
 *     que era su dueño (gafete, ficha o identificación) y quién la retiró si
 *     no fue la misma persona (el responsable de un menor).
 *
 * Quién entra y qué se anota lo decide la base: administración y el equipo
 * organizador (metropolitano_guarda_personas / _entregar / _devolver /
 * _deshacer). Que una bolsa no esté dos veces, ni una persona con dos bolsas,
 * lo cuidan dos índices únicos. La lista se vuelve a leer cada 20 segundos:
 * varios celulares en la mesa ven lo mismo.
 *
 * Ver «La guarda de dispositivos» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = window.MetropolitanoReglas;
  const Q = window.MetroLectorQr;
  const BUCKET = "metropolitano-2026";
  const COSAS = ["Celular", "Reloj inteligente", "Audífonos", "Tableta", "Computadora", "Cargador"];
  const COMPROBO = { gafete: "con el gafete", ficha: "con la ficha", identificacion: "con una identificación" };
  let personas = [];          // los inscritos activos, lo justo (metropolitano_guarda_personas)
  let guarda = [];            // lo guardado ahora, y lo de hoy
  let elegidos = null;        // ids que encontró el QR, o null (se busca con el texto)
  let porQr = false;          // si se encontró con el gafete (así se marca «con el gafete» al devolver)
  let sinInscripcion = false; // el formulario de quien no tiene inscripción, abierto
  const fotos = new Map();    // ruta → URL del blob (se baja una vez)

  const plano = Q.plano;
  const hora = (t) => window.HoraCR.hora(t);
  const inicioDeHoy = () => window.HoraCR.hoy() + "T00:00:00-06:00";   // Costa Rica no tiene horario de verano
  const guardadas = () => guarda.filter((g) => g.estado === "guardado");
  const bolsaDe = (id) => guardadas().find((g) => g.inscripcion === id);
  const hoy = (t) => !!t && new Date(t) >= new Date(inicioDeHoy());

  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto !== undefined && texto !== null) e.textContent = texto;
    return e;
  }
  const linea = (texto, clase) => el("p", "text-sm " + (clase || ""), texto);
  const BOTON = "font-semibold px-3 py-1.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
  const BOTON_BORDE = "metro-boton text-sm border border-brand-300 dark:border-brand-600 " + BOTON;
  const CAMPO = "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

  // La bolsa libre más chica: la que se sugiere al entregar.
  function siguienteLibre() {
    const usadas = new Set(guardadas().map((g) => g.bolsa));
    let n = 1;
    while (usadas.has(n)) n++;
    return n;
  }

  /* ---------- leer ---------- */
  async function cargarGuarda() {
    const todas = [];
    const desde = inicioDeHoy();
    for (let i = 0; ; i += 1000) {
      const { data, error } = await window.sb.from("metropolitano_guarda").select("*")
        .or("estado.eq.guardado,entregado.gte." + desde + ",devuelto.gte." + desde)
        .order("entregado", { ascending: false }).range(i, i + 999);
      if (error) { $("estado").textContent = "No se pudo leer la guarda: " + error.message; return false; }
      todas.push(...data);
      if (data.length < 1000) break;
    }
    guarda = todas;
    return true;
  }
  async function cargar() {
    const { data, error } = await window.sb.rpc("metropolitano_guarda_personas");
    if (error) throw error;
    personas = Array.isArray(data) ? data : [];
    await cargarGuarda();
  }
  async function refrescar() {
    // Mientras alguien escribe en un formulario, no se repinta (se le borraría lo escrito).
    const a = document.activeElement;
    if (a && a.closest && a.closest("#resultados form")) return;
    if (await cargarGuarda()) pintar();
  }

  /* ---------- las cifras ---------- */
  function cifras() {
    const caja = $("cifras"); caja.textContent = "";
    const ahora = guardadas().length;
    const entregadasHoy = guarda.filter((g) => g.estado !== "anulado" && hoy(g.entregado)).length;
    const devueltasHoy = guarda.filter((g) => g.estado === "devuelto" && hoy(g.devuelto)).length;
    [["Guardadas ahora", String(ahora)], ["Entregadas hoy", String(entregadasHoy)], ["Devueltas hoy", String(devueltasHoy)], ["Siguiente bolsa libre", String(siguienteLibre())]].forEach(([k, v]) => {
      const d = el("div", "bg-white dark:bg-brand-900 rounded-xl shadow p-3");
      d.append(el("p", "text-xs text-brand-500 dark:text-brand-300", k), el("p", "text-xl font-bold text-brand-800 dark:text-white", v));
      caja.append(d);
    });
  }

  /* ---------- buscar ---------- */
  // Un número solo: el código MET-… de alguien Y la bolsa con ese número.
  function encontrados() {
    if (elegidos) return { gente: personas.filter((x) => elegidos.includes(x.id)), bolsas: [] };
    const crudo = $("buscar").value.trim();
    const q = plano(crudo);
    if (q.length < 1 || (q.length < 2 && !/^\d$/.test(q))) return { gente: [], bolsas: [] };
    const num = /^(met|bolsa)?\s*0*(\d{1,6})$/i.exec(crudo.replace(/[-#]/g, "").trim());
    const n = num ? Number(num[2]) : null;
    const quiereBolsa = num && !/^met/i.test(num[1] || "");
    const quiereMet = num && !/^bolsa/i.test(num[1] || "");
    const gente = personas.filter((x) => (quiereMet && x.numero === n)
      || (!num && q.length >= 2 && plano([x.nombre, x.apellidos, x.nombre_fide, x.delegacion].join(" ")).includes(q))).slice(0, 20);
    // Las bolsas guardadas: la de ese número, o las de quien no tiene inscripción con ese nombre.
    const bolsas = guardadas().filter((g) => (quiereBolsa && g.bolsa === n) || (!num && !g.inscripcion && q.length >= 2 && plano(g.nombre).includes(q)));
    // La bolsa de una persona que ya sale en su tarjeta no se repite.
    return { gente, bolsas: bolsas.filter((g) => !g.inscripcion || !gente.some((x) => x.id === g.inscripcion)) };
  }

  /* ---------- la tarjeta de una persona inscrita ---------- */
  function foto(x) {
    const img = el("img", "w-16 h-24 object-cover rounded-lg border border-brand-200 dark:border-brand-700 bg-brand-50 dark:bg-brand-800 shrink-0");
    img.alt = "";   // sin foto, un recuadro vacío: nada que leer
    if (!x.foto) return img;
    img.alt = "Foto de " + x.nombre + " " + x.apellidos;
    if (fotos.has(x.foto)) { img.src = fotos.get(x.foto); return img; }
    window.sb.storage.from(BUCKET).download(x.foto).then(({ data }) => {
      if (data) { const u = URL.createObjectURL(data); fotos.set(x.foto, u); img.src = u; }
    }).catch(() => { /* sin foto: el equipo puede no tener permiso de verla */ });
    return img;
  }

  function tarjetaPersona(x) {
    const g = bolsaDe(x.id);
    const li = el("li", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 flex gap-4" + (g ? " ring-2 ring-accent-500" : ""));
    li.dataset.persona = x.id;
    const cuerpo = el("div", "grow space-y-1 min-w-0");
    const queEs = x.es_delegado ? "Delegado" + (x.rol === "delegado" ? "" : " y " + R.rolDe(x.rol, x.sexo).toLowerCase()) : R.rolDe(x.rol, x.sexo);
    cuerpo.append(el("p", "font-bold text-lg text-brand-800 dark:text-white", x.codigo + " · " + (x.titulo ? x.titulo + " " : "") + x.nombre + " " + x.apellidos));
    cuerpo.append(linea(queEs + ((x.torneos || []).length ? " · " + x.torneos.map((k) => (R.TORNEOS[k] || { nombre: k }).nombre).join(" + ") : "") + (x.delegacion ? " · " + x.delegacion : "")));
    if (x.documento4) cuerpo.append(linea("Documento terminado en " + x.documento4, "text-brand-600 dark:text-brand-300"));
    if (x.menor) cuerpo.append(linea("Menor de edad" + (x.responsable && x.responsable.nombre ? " · también puede retirar su responsable: " + [x.responsable.nombre, x.responsable.telefono].filter(Boolean).join(" · ") : ""), "font-semibold"));
    if (g) cuerpo.append(bloqueBolsa(g, x));
    else cuerpo.append(formEntregar(x));
    li.append(foto(x), cuerpo);
    return li;
  }

  /* ---------- la bolsa guardada: qué hay y devolverla ---------- */
  function bloqueBolsa(g, x) {
    const caja = el("div", "metro-bolsa space-y-2");
    caja.dataset.bolsa = String(g.bolsa);
    caja.append(el("p", "metro-bolsa-numero", "🛍️ Bolsa " + g.bolsa));
    caja.append(linea("Adentro: " + g.que, "font-semibold"));
    caja.append(linea("La dejó " + g.nombre + (g.telefono ? " (" + g.telefono + ")" : "") + " a las " + hora(g.entregado)
      + (hoy(g.entregado) ? "" : ", el " + window.HoraCR.fecha(g.entregado, { weekday: "short", day: "numeric", month: "short" }) + ".")));   // «p. m.» ya trae su punto

    const f = el("form", "space-y-2 pt-1");
    f.noValidate = true;
    const fs = el("fieldset", "space-y-1");
    fs.append(el("legend", "text-sm font-semibold", "¿Cómo se comprobó que es su dueño?"));
    const nombre = "comprobo-" + g.id;
    const porDefecto = porQr ? "gafete" : "ficha";
    [["gafete", "Mostró el gafete"], ["ficha", "Trajo la ficha " + g.bolsa], ["identificacion", "Mostró una identificación (sin gafete ni ficha)"]].forEach(([v, t]) => {
      if (v === "gafete" && !g.inscripcion) return;   // quien no tiene inscripción no tiene gafete
      const l = el("label", "flex items-center gap-2 text-sm");
      const r = el("input"); r.type = "radio"; r.name = nombre; r.value = v; r.checked = v === (g.inscripcion ? porDefecto : "ficha");
      l.append(r, document.createTextNode(t)); fs.append(l);
    });
    f.append(fs);
    const idRetira = "retira-" + g.id, idNota = "nota-" + g.id;
    const lr = el("label", "block text-sm font-semibold", "La retira otra persona (opcional)"); lr.htmlFor = idRetira;
    const retira = el("input", CAMPO); retira.id = idRetira; retira.type = "text"; retira.maxLength = 120; retira.autocomplete = "off";
    if (x && x.menor && x.responsable && x.responsable.nombre) retira.placeholder = "Por ejemplo, " + x.responsable.nombre;
    const ln = el("label", "block text-sm font-semibold", "Nota (obligatoria con identificación: cuál mostró y cómo describió lo que había)"); ln.htmlFor = idNota;
    const nota = el("input", CAMPO); nota.id = idNota; nota.type = "text"; nota.maxLength = 300; nota.autocomplete = "off";
    f.append(lr, retira, ln, nota);
    const filaB = el("div", "flex flex-wrap gap-2 items-center");
    const b = el("button", "bg-green-700 hover:bg-green-800 text-white " + BOTON.replace("px-3 py-1.5", "px-5 py-2.5"), "✓ Devolver la bolsa " + g.bolsa);
    b.type = "submit"; b.dataset.devolver = g.id;
    const anular = el("button", BOTON_BORDE, "Anular: se anotó por error"); anular.type = "button"; anular.dataset.anular = g.id;
    anular.setAttribute("aria-label", "Anular la entrega de la bolsa " + g.bolsa + " (se anotó por error)");
    anular.addEventListener("click", () => deshacer(g, anular));
    filaB.append(b, anular);
    f.append(filaB);
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const marcado = f.querySelector("input[name='" + nombre + "']:checked");
      devolver(g, marcado ? marcado.value : null, retira.value, nota.value, b);
    });
    caja.append(f);
    return caja;
  }

  async function devolver(g, comprobo, retira, nota, boton) {
    if (comprobo === "identificacion" && !nota.trim()) {
      window.Avisos.avisar("Sin gafete ni ficha, anota en la nota qué identificación mostró y cómo describió lo que había en la bolsa.", { tipo: "error" });
      return;
    }
    const quien = retira.trim() || g.nombre;
    const ok = await window.Avisos.confirmar("Entrégale la bolsa " + g.bolsa + " a " + quien + " y que revise que está todo: " + g.que + ".", { titulo: "Devolver la bolsa " + g.bolsa, aceptar: "Ya la entregué", cancelar: "Todavía no" });
    if (!ok) return;
    boton.disabled = true;
    const { data, error } = await window.sb.rpc("metropolitano_guarda_devolver", { p_id: g.id, p_comprobo: comprobo, p_retiro: retira, p_nota: nota });
    boton.disabled = false;
    if (error || !data) { window.Avisos.avisar("No se pudo anotar: " + ((error && error.message) || "sin respuesta"), { tipo: "error" }); return; }
    if (data.fila) reemplazar(data.fila);
    if (!data.ok) { window.Avisos.avisar(data.error, { tipo: "error" }); pintar(); return; }
    pintar();
    $("estado").textContent = "✓ Bolsa " + g.bolsa + " devuelta a " + quien + ". La ficha " + g.bolsa + " vuelve a la mesa.";
    window.Avisos.avisar("Bolsa " + g.bolsa + " devuelta.", { deshacer: () => deshacer(data.fila, null) });
  }

  async function deshacer(g, boton) {
    if (g.estado === "guardado") {
      const ok = await window.Avisos.confirmar("La entrega de la bolsa " + g.bolsa + " (" + g.nombre + ") queda anulada, como si no se hubiera anotado. Hazlo solo si se anotó por error: la bolsa tiene que estar vacía.", { titulo: "Anular la entrega", aceptar: "Anular la entrega", cancelar: "No, dejarla", peligro: true });
      if (!ok) return;
    }
    if (boton) boton.disabled = true;
    const { data, error } = await window.sb.rpc("metropolitano_guarda_deshacer", { p_id: g.id });
    if (boton) boton.disabled = false;
    if (error || !data) { window.Avisos.avisar("No se pudo deshacer: " + ((error && error.message) || "sin respuesta"), { tipo: "error" }); return; }
    if (!data.ok) { window.Avisos.avisar(data.error, { tipo: "error" }); return; }
    reemplazar(data.fila);
    pintar();   // primero: si ya no aparece nada, pintar diría «no hay…»
    $("estado").textContent = data.fila.estado === "guardado" ? "La bolsa " + g.bolsa + " vuelve a estar guardada." : "Se anuló la entrega de la bolsa " + g.bolsa + ".";
  }

  function reemplazar(fila) {
    const i = guarda.findIndex((g) => g.id === fila.id);
    if (i >= 0) guarda[i] = fila; else guarda.unshift(fila);
  }

  /* ---------- entregar ---------- */
  // x: la persona inscrita, o null para quien no tiene inscripción.
  function formEntregar(x) {
    const f = el("form", "metro-entregar space-y-2 pt-1");
    f.noValidate = true;
    const sufijo = x ? x.id : "libre";
    const campo = (id, etiqueta, tipo, extra) => {
      const l = el("label", "block text-sm font-semibold", etiqueta); l.htmlFor = id + "-" + sufijo;
      const i = el("input", CAMPO); i.id = id + "-" + sufijo; i.type = tipo; i.autocomplete = "off";
      Object.assign(i, extra || {});
      f.append(l, i);
      return i;
    };
    let nombre = null, tel = null;
    if (!x) {
      nombre = campo("g-nombre", "Nombre de quien deja la bolsa", "text", { maxLength: 120 });
      tel = campo("g-tel", "Teléfono (para avisarle si se va sin retirarla)", "tel", { maxLength: 40, inputMode: "tel" });
    }
    const bolsa = campo("g-bolsa", "Número de la bolsa", "number", { min: 1, max: 9999, inputMode: "numeric", value: String(siguienteLibre()) });
    bolsa.classList.add("max-w-[10rem]");
    const que = campo("g-que", "Qué deja en la bolsa", "text", { maxLength: 300, placeholder: "Por ejemplo: celular negro Samsung y reloj" });
    const chips = el("div", "flex flex-wrap gap-1.5");
    chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Agregar rápido a lo que deja");
    COSAS.forEach((c) => {
      const b = el("button", "text-xs border border-brand-300 dark:border-brand-600 rounded-full px-2.5 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "+ " + c);
      b.type = "button";
      b.setAttribute("aria-label", "Agregar «" + c + "» a lo que deja");
      b.addEventListener("click", () => { que.value = (que.value.trim() ? que.value.trim().replace(/[,\s]+$/, "") + ", " : "") + c.toLowerCase(); que.focus(); });
      chips.append(b);
    });
    f.append(chips);
    const enviar = el("button", "bg-brand-800 hover:bg-brand-700 text-white " + BOTON.replace("px-3 py-1.5", "px-5 py-2.5"));
    enviar.type = "submit"; enviar.dataset.entregar = sufijo;
    const rotulo = () => { enviar.textContent = "🛍️ Guardar en la bolsa " + (bolsa.value || "…"); };
    rotulo(); bolsa.addEventListener("input", rotulo);
    f.append(enviar);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      enviar.disabled = true;
      const { data, error } = await window.sb.rpc("metropolitano_guarda_entregar", {
        p_bolsa: Number(bolsa.value) || null, p_inscripcion: x ? x.id : null,
        p_nombre: nombre ? nombre.value : null, p_telefono: tel ? tel.value : null, p_que: que.value });
      enviar.disabled = false;
      if (error || !data) { window.Avisos.avisar("No se pudo anotar: " + ((error && error.message) || "sin respuesta"), { tipo: "error" }); return; }
      if (!data.ok) {
        window.Avisos.avisar(data.error, { tipo: "error" });
        if (data.ocupada) { await cargarGuarda(); bolsa.value = String(siguienteLibre()); rotulo(); cifras(); }
        return;
      }
      reemplazar(data.fila);
      sinInscripcion = false;
      const g = data.fila;
      pintar();
      $("estado").textContent = "✓ Guardado en la bolsa " + g.bolsa + ": " + g.que + ". Entrégale a " + g.nombre + " la mitad de la ficha " + g.bolsa + " y pega la otra en la bolsa.";
    });
    return f;
  }

  /* ---------- pintar ---------- */
  function pintar() {
    cifras();
    const { gente, bolsas } = encontrados();
    const ul = $("resultados"); ul.textContent = "";
    bolsas.forEach((g) => {
      const li = el("li", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 ring-2 ring-accent-500");
      const x = g.inscripcion ? personas.find((p) => p.id === g.inscripcion) : null;
      if (!x) li.append(el("p", "font-bold text-lg text-brand-800 dark:text-white", g.nombre + (g.inscripcion ? "" : " · sin inscripción")));
      else li.append(el("p", "font-bold text-lg text-brand-800 dark:text-white", x.codigo + " · " + x.nombre + " " + x.apellidos));
      li.append(bloqueBolsa(g, x));
      ul.append(li);
    });
    gente.forEach((x) => ul.append(tarjetaPersona(x)));
    const crudo = $("buscar").value.trim();
    if (elegidos && !gente.length) $("estado").textContent = "Ese QR no es de ninguna inscripción activa.";
    else if (!elegidos && crudo.length >= 1 && !gente.length && !bolsas.length && plano(crudo).length >= 1)
      $("estado").textContent = /^\D*\d+$/.test(crudo) ? "No hay ninguna bolsa guardada con ese número ni nadie con ese código." : "No aparece nadie con eso. Si no tiene inscripción, usa «Alguien sin inscripción».";
    // Quien no tiene inscripción
    const libre = $("sin-inscripcion");
    libre.textContent = "";
    $("abrir-sin-inscripcion").setAttribute("aria-expanded", String(sinInscripcion));
    libre.classList.toggle("hidden", !sinInscripcion);
    if (sinInscripcion) libre.append(formEntregar(null));
    pintarListas();
  }

  function pintarListas() {
    // Lo que sigue guardado, por número de bolsa (como en los estantes).
    const g = guardadas().slice().sort((a, b) => a.bolsa - b.bolsa);
    $("guardadas-titulo").textContent = "Lo que sigue guardado (" + g.length + ")";
    const ul = $("guardadas"); ul.textContent = "";
    if (!g.length) ul.append(el("li", "text-sm text-brand-500 dark:text-brand-300", "No hay nada guardado."));
    g.forEach((x) => {
      const li = el("li");
      const b = el("button", "w-full text-left bg-white dark:bg-brand-900 rounded-lg shadow px-3 py-2 text-sm hover:bg-brand-100 dark:hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
      b.type = "button";
      b.append(el("span", "font-bold", "Bolsa " + x.bolsa), document.createTextNode(" · " + x.nombre + " · " + x.que + " · desde las " + hora(x.entregado)
        + (hoy(x.entregado) ? "" : " del " + window.HoraCR.fecha(x.entregado, { day: "numeric", month: "short" }))));
      b.addEventListener("click", () => { elegidos = null; porQr = false; $("buscar").value = "bolsa " + x.bolsa; $("estado").textContent = ""; pintar(); $("buscar").scrollIntoView({ block: "start" }); });
      li.append(b); ul.append(li);
    });
    // Lo devuelto hoy, con «Deshacer» por si se marcó por error.
    const d = guarda.filter((x) => x.estado === "devuelto" && hoy(x.devuelto)).sort((a, b) => String(b.devuelto).localeCompare(String(a.devuelto)));
    $("devueltas-titulo").textContent = "Devueltas hoy (" + d.length + ")";
    const ud = $("devueltas"); ud.textContent = "";
    if (!d.length) ud.append(el("li", "text-sm text-brand-500 dark:text-brand-300", "Todavía no se ha devuelto nada hoy."));
    d.forEach((x) => {
      const li = el("li", "bg-white dark:bg-brand-900 rounded-lg shadow px-3 py-2 text-sm flex flex-wrap items-center gap-2 justify-between");
      li.append(el("span", "", "Bolsa " + x.bolsa + " · " + x.nombre + " · " + x.que + " · a las " + hora(x.devuelto) + ", " + (COMPROBO[x.comprobo] || "")
        + (x.retiro ? " · la retiró " + x.retiro : "") + (x.nota ? " · " + x.nota : "")));
      const b = el("button", BOTON_BORDE, "Deshacer"); b.type = "button"; b.dataset.deshacer = x.id;
      b.setAttribute("aria-label", "Deshacer la devolución de la bolsa " + x.bolsa);
      b.addEventListener("click", () => deshacer(x, b));
      li.append(b); ud.append(li);
    });
  }

  /* ---------- buscar y escanear ---------- */
  $("buscar").addEventListener("input", () => { elegidos = null; porQr = false; $("estado").textContent = ""; pintar(); });
  $("abrir-sin-inscripcion").addEventListener("click", () => {
    sinInscripcion = !sinInscripcion; pintar();
    if (sinInscripcion) { const i = $("sin-inscripcion").querySelector("input"); if (i) i.focus(); }
  });

  let camara = null;
  function apagarCamara() {
    if (camara) camara.apagar();
    camara = null;
    $("camara").classList.add("hidden"); $("escanear").setAttribute("aria-expanded", "false");
    $("escanear").lastChild.textContent = " Escanear el QR del gafete";
  }
  $("escanear").addEventListener("click", async () => {
    if (camara) { apagarCamara(); return; }
    const leido = (texto) => {
      const ids = Q.buscar(texto, personas);
      if (ids && ids.length) {
        elegidos = ids; porQr = true; $("buscar").value = "";
        $("estado").textContent = ids.length === 1 ? "Encontrado con el QR." : "El QR coincide con " + ids.length + " personas: elige la correcta.";
        camara = null; apagarCamara(); pintar();
        const i = $("resultados").querySelector("input[type=text], button[type=submit]"); if (i) i.focus();
        return true;
      }
      $("camara-estado").textContent = ids ? "Ese QR no es de ninguna inscripción activa: busca por el nombre." : "Ese no es el QR del gafete: busca por el nombre, el código MET-… o el número de bolsa.";
      return false;
    };
    $("camara").classList.remove("hidden");
    $("camara-estado").textContent = "Apunta al QR del dorso del gafete.";
    const c = await Q.camara($("video"), leido);
    if (c.error) {
      $("camara").classList.add("hidden");
      if (c.error === "sin-lector") { window.Avisos.avisar("Este navegador no lee códigos QR. Busca a la persona por su nombre, el código MET-… o el número de la bolsa."); $("buscar").focus(); }
      else window.Avisos.avisar("No se pudo abrir la cámara: revisa el permiso del navegador, o busca por el nombre o el número de bolsa.", { tipo: "error" });
      return;
    }
    if ($("camara").classList.contains("hidden")) { c.apagar(); return; }   // ya leyó y se apagó
    camara = c;
    $("escanear").setAttribute("aria-expanded", "true");
    $("escanear").lastChild.textContent = " Apagar la cámara";
  });

  /* ---------- las fichas para imprimir ---------- */
  // Cada ficha, partida en dos: la mitad de la bolsa y la de la persona, cada
  // una con su marca de agua (TablaImagen.marcar), para que la lleve también
  // después de recortarla. A4 a 300 ppp, 2 columnas × 8 filas.
  const PAGINA = { ancho: 2480, alto: 3508, margen: 110, columnas: 2, filas: 8 };
  function letra() { return getComputedStyle(document.body).fontFamily || "system-ui, sans-serif"; }

  async function mitad(n, deLaBolsa, ancho, alto) {
    const c = document.createElement("canvas"); c.width = ancho; c.height = alto;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, ancho, alto);
    ctx.fillStyle = "#102a43"; ctx.fillRect(0, 0, ancho, 62);
    ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.font = "700 30px " + letra();
    ctx.fillText(deLaBolsa ? "PARA LA BOLSA" : "PARA QUIEN DEJA SUS APARATOS", ancho / 2, 43);
    ctx.fillStyle = "#102a43"; ctx.font = "800 150px " + letra();
    ctx.fillText(String(n), ancho / 2, 230);
    ctx.fillStyle = "#334e68"; ctx.font = "600 23px " + letra();
    ctx.fillText("Metropolitano 2026 · Guarda de dispositivos", ancho / 2, 290);
    ctx.font = "400 23px " + letra();
    ctx.fillText(deLaBolsa ? "Pegar o engrapar a la bolsa " + n : "Presenta esta ficha y tu gafete para retirar", ancho / 2, 334);
    await window.TablaImagen.marcar(c);
    return c;
  }

  async function paginaFichas(numeros) {
    const P = PAGINA;
    const c = document.createElement("canvas"); c.width = P.ancho; c.height = P.alto;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, P.ancho, P.alto);
    const anchoF = (P.ancho - 2 * P.margen) / P.columnas, altoF = (P.alto - 2 * P.margen) / P.filas;
    for (let i = 0; i < numeros.length; i++) {
      const col = i % P.columnas, fila = Math.floor(i / P.columnas);
      const x = P.margen + col * anchoF, y = P.margen + fila * altoF;
      const m = anchoF / 2;
      ctx.drawImage(await mitad(numeros[i], true, Math.round(m), Math.round(altoF)), x, y);
      ctx.drawImage(await mitad(numeros[i], false, Math.round(m), Math.round(altoF)), x + m, y);
      // El borde de recorte (línea fina) y el corte entre las dos mitades (punteado, con la tijera).
      ctx.strokeStyle = "#9fb3c8"; ctx.lineWidth = 2; ctx.setLineDash([]);
      ctx.strokeRect(x + 1, y + 1, anchoF - 2, altoF - 2);
      ctx.strokeStyle = "#486581"; ctx.lineWidth = 3; ctx.setLineDash([18, 12]);
      ctx.beginPath(); ctx.moveTo(x + m, y + 8); ctx.lineTo(x + m, y + altoF - 8); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#486581"; ctx.font = "400 34px " + letra(); ctx.textAlign = "center";
      ctx.fillText("✂", x + m, y + altoF / 2 + 12);
    }
    return c;
  }

  async function bajarFichas() {
    const desde = Math.floor(Number($("fichas-desde").value)), hasta = Math.floor(Number($("fichas-hasta").value));
    if (!(desde >= 1 && hasta <= 9999 && hasta >= desde)) { window.Avisos.avisar("Revisa los números: del 1 al 9999, y el primero no mayor que el último.", { tipo: "error" }); return; }
    if (hasta - desde + 1 > 400) { window.Avisos.avisar("De a 400 fichas como mucho por PDF (25 páginas): baja el resto en otro PDF.", { tipo: "error" }); return; }
    const b = $("fichas-bajar"); b.disabled = true;
    $("fichas-estado").textContent = "Armando las fichas…";
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const porPagina = PAGINA.columnas * PAGINA.filas, paginas = [];
      for (let n = desde; n <= hasta; n += porPagina) {
        const numeros = [];
        for (let k = n; k < n + porPagina && k <= hasta; k++) numeros.push(k);
        const c = await paginaFichas(numeros);
        const jpeg = await new Promise((ok, mal) => c.toBlob((x) => (x ? ok(x) : mal(new Error("sin imagen"))), "image/jpeg", 0.88));
        paginas.push({ jpeg: new Uint8Array(await jpeg.arrayBuffer()), ancho: c.width, alto: c.height });
      }
      const blob = window.ReportePDF.deImagen({ paginas, horizontal: false, titulo: "Fichas de la guarda de dispositivos " + desde + "–" + hasta + " · Metropolitano 2026", autor: "Ajedrez Integral" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
      a.download = "Metropolitano 2026 - fichas de la guarda " + desde + "-" + hasta + ".pdf";
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      $("fichas-estado").textContent = "Listo: " + (hasta - desde + 1) + " fichas en " + paginas.length + (paginas.length === 1 ? " página." : " páginas.") + " Imprímelas al 100 %, sin ajustar a la página.";
    } catch (e) {
      $("fichas-estado").textContent = "No se pudieron armar las fichas: " + (e && e.message ? e.message : e);
    } finally { b.disabled = false; }
  }
  $("fichas-bajar").addEventListener("click", bajarFichas);

  /* ---------- entrar ---------- */
  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html"; return; }
    try { await cargar(); } catch (e) {
      $("loading").classList.add("hidden");
      $("denegado").classList.remove("hidden");
      return;
    }
    $("loading").classList.add("hidden");
    $("app").classList.remove("hidden");
    pintar();
    window.MetroLlaves.iniciar(() => personas);   // las llaves de las habitaciones (js/metropolitano-llaves.js)
    setInterval(() => { if (!document.hidden) refrescar(); }, 20000);
    $("buscar").focus();
  }
  window.MetroGuarda = { _paginaFichas: paginaFichas };   // para el verificador
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
