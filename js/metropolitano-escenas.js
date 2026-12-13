/* Las escenas de la sala de control de las cámaras del Metropolitano 2026
 * (metropolitano-camaras.html), como en OBS (pedido del dueño, 10/12/2026):
 * administración arma escenas con cámaras, el marco del torneo, textos,
 * imágenes, tableros dibujados y la clasificación o el pareo; las acomoda
 * arrastrando y estirando cajas sobre la VISTA PREVIA, y con «Pasar al aire»
 * (corte o fundido) la escena pasa al PROGRAMA: lo que graba la computadora
 * que graba y ve el público, con el retraso de siempre.
 *
 * Las escenas y sus imágenes se guardan en la base con «Guardar las escenas»
 * (metropolitano_transmision_escenas_guardar, solo administración, que valida
 * la forma); la del aire va aparte (metropolitano_transmision_escena_poner),
 * así se puede poner al aire una escena aunque sus cambios no estén guardados.
 * Cambiar de escena no corta la grabación: el público no ve ningún salto.
 *
 * Esta página dibuja con js/metropolitano-escenas-motor.js y pide los datos
 * con js/metropolitano-escenas-datos.js. Lo que toca la transmisión (salir al
 * aire si no había nada, el retraso, la grabadora) lo hace
 * js/metropolitano-camaras.js, que le pasa a iniciar() su «api».
 *
 * Todo se puede hacer sin ratón: cada caja de la vista previa se alcanza con
 * Tab (flechas: mover; Mayúscula + flechas: estirar) y el panel de
 * propiedades trae la posición y el tamaño escritos.
 *
 * Ver «La sala de control como un OBS: escenas» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroEscenas = (function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const M = () => window.MetroEscenasMotor;
  const D = () => window.MetroEscenasDatos;
  const MAX_ESCENAS = 40, MAX_FUENTES = 40, MAX_IMAGENES = 16;
  const PASO = 8;
  const IMAGEN_MAX = 1400000;

  let api = null;
  let escenas = [];        // la biblioteca
  let imagenes = {};       // id → data URL
  const cargadas = {};     // id → Image (ya decodificada)
  let escenasEn = undefined;
  let elegida = null;      // id de la escena en la vista previa
  let seleccion = null;    // id de la fuente elegida
  let sucio = false;

  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  const BOTON = "bg-white dark:bg-brand-900 border border-brand-800 dark:border-brand-300 text-brand-800 dark:text-brand-100 text-sm font-semibold px-3 py-1.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 disabled:opacity-60";
  const CAMPO = "w-full bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

  const escena = () => escenas.find((e) => e.id === elegida) || null;
  const fuente = () => { const e = escena(); return e ? e.fuentes.find((f) => f.id === seleccion) || null : null; };

  function estado(texto, error) {
    const e = $("escenas-estado");
    e.textContent = texto;
    e.classList.toggle("text-red-800", !!error);
    e.classList.toggle("dark:text-red-300", !!error);
  }

  function marcarSucio() {
    sucio = true;
    $("escenas-guardar").disabled = false;
    $("escenas-sucio").classList.remove("hidden");
    pintarLista();
  }

  // ------------------------------------------------------------- las imágenes

  function imagen(id) {
    if (!id || !imagenes[id]) return null;
    let c = cargadas[id];
    if (!c || c.src !== imagenes[id]) {
      c = cargadas[id] = { src: imagenes[id], img: null };
      const img = new Image();
      img.onload = () => { if (cargadas[id] === c) c.img = img; };
      img.src = imagenes[id];
    }
    return c.img;
  }

  // Se achica en el navegador (hasta 1280 × 720) y se pasa a WebP, para que quepa.
  function leerImagen(archivo) {
    return new Promise((listo, mal) => {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(archivo.type)) { mal(new Error("Sube una imagen PNG, JPG o WebP.")); return; }
      const url = URL.createObjectURL(archivo);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const k = Math.min(1, 1280 / img.naturalWidth, 720 / img.naturalHeight);
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * k));
        c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        for (const [tipo, q] of [["image/webp", 0.9], ["image/webp", 0.75], ["image/jpeg", 0.8], ["image/jpeg", 0.6]]) {
          const datos = c.toDataURL(tipo, q);
          if (datos.startsWith("data:" + tipo) && datos.length <= IMAGEN_MAX) { listo(datos); return; }
        }
        mal(new Error("La imagen es demasiado pesada, incluso achicada."));
      };
      img.onerror = () => { URL.revokeObjectURL(url); mal(new Error("No se pudo leer esa imagen.")); };
      img.src = url;
    });
  }

  // ------------------------------------------------------------- la biblioteca

  async function leer() {
    const { data, error } = await window.sb.from("metropolitano_transmision").select("escenas, imagenes, escenas_en").maybeSingle();
    if (error || !data) { estado("No se pudieron leer las escenas: " + (error ? error.message : "sin datos"), true); return; }
    escenas = Array.isArray(data.escenas) ? data.escenas : [];
    imagenes = data.imagenes && typeof data.imagenes === "object" ? data.imagenes : {};
    escenasEn = data.escenas_en;
    sucio = false;
    $("escenas-guardar").disabled = true;
    $("escenas-sucio").classList.add("hidden");
    if (!escena()) elegida = escenas[0] ? escenas[0].id : null;
    seleccion = null;
    pintarTodo();
  }

  // La sala de control avisa cada vez que lee la transmisión: si la biblioteca
  // cambió en otra computadora y aquí no hay nada sin guardar, se vuelve a leer.
  function transmision(t) {
    if (escenasEn === undefined) return;
    if (t && t.escenas_en !== escenasEn && !sucio) leer();
    pintarPrograma();
    pintarLista();
  }

  async function guardar() {
    const usadas = new Set();
    for (const e of escenas) for (const f of e.fuentes) if (f.tipo === "imagen" && f.imagen) usadas.add(f.imagen);
    const imgs = {};
    for (const id of usadas) if (imagenes[id]) imgs[id] = imagenes[id];
    $("escenas-guardar").disabled = true;
    estado("Guardando las escenas…");
    try {
      const { data, error } = await window.sb.rpc("metropolitano_transmision_escenas_guardar", { p_escenas: escenas, p_imagenes: imgs });
      if (error) throw new Error(error.message);
      if (data && data.ok === false) throw new Error(data.error || "No se pudo.");
      imagenes = imgs;
      estado("Escenas guardadas.");
      await leer();
    } catch (e) {
      $("escenas-guardar").disabled = false;
      estado("No se guardaron: " + e.message, true);
      window.Avisos.avisar("No se guardaron las escenas: " + e.message, { tipo: "error" });
    }
  }

  // ------------------------------------------------------------- escenas

  function nombreLibre(base) {
    let n = base, i = 2;
    while (escenas.some((e) => e.nombre === n)) n = base + " " + i++;
    return n.slice(0, 60);
  }

  function nuevaEscena() {
    if (escenas.length >= MAX_ESCENAS) { window.Avisos.avisar("Caben hasta " + MAX_ESCENAS + " escenas.", { tipo: "error" }); return; }
    const k = $("escenas-plantilla").value;
    const nums = api.camaras().map((c) => c.numero).sort((a, b) => a - b);
    const p = k === "vacia" ? { nombre: "Escena vacía", fuentes: [M().fuenteNueva("marco")] } : M().plantillas(nums)[Number(k)];
    const e = { id: M().nuevoId(10), nombre: nombreLibre(p.nombre), fuentes: p.fuentes };
    escenas.push(e);
    elegida = e.id;
    seleccion = null;
    marcarSucio();
    pintarTodo();
  }

  function duplicar() {
    const e = escena();
    if (!e || escenas.length >= MAX_ESCENAS) return;
    const copia = JSON.parse(JSON.stringify(e));
    copia.id = M().nuevoId(10);
    copia.nombre = nombreLibre(e.nombre + " (copia)");
    escenas.splice(escenas.indexOf(e) + 1, 0, copia);
    elegida = copia.id;
    marcarSucio();
    pintarTodo();
  }

  async function borrarEscena() {
    const e = escena();
    if (!e) return;
    const sigue = await window.Avisos.confirmar("La escena «" + e.nombre + "» se borra de la lista (al guardar). Si está al aire, sigue al aire hasta que pongas otra.", { titulo: "¿Borrar la escena?", aceptar: "Borrar la escena", peligro: true });
    if (!sigue) return;
    const i = escenas.indexOf(e);
    escenas.splice(i, 1);
    elegida = escenas[Math.max(0, i - 1)] ? escenas[Math.max(0, i - 1)].id : null;
    seleccion = null;
    marcarSucio();
    pintarTodo();
  }

  function moverEscena(paso) {
    const e = escena();
    if (!e) return;
    const i = escenas.indexOf(e), j = i + paso;
    if (j < 0 || j >= escenas.length) return;
    escenas.splice(i, 1);
    escenas.splice(j, 0, e);
    marcarSucio();
    pintarLista();
  }

  // ------------------------------------------------------------- fuentes

  function nombreFuente(f) {
    switch (f.tipo) {
      case "camara": return "Cámara " + f.numero;
      case "marco": return "Marco del torneo";
      case "texto": return "Texto: " + (f.texto || "").slice(0, 30);
      case "imagen": return "Imagen";
      case "tablero": return "Tablero " + f.torneo + " · mesa " + f.mesa;
      case "tabla": return (f.que === "ronda" ? (f.ronda ? "Ronda " + f.ronda : "Última ronda") : "Clasificación") + " de " + f.torneo;
      default: return f.tipo;
    }
  }

  function agregarFuente() {
    const e = escena();
    if (!e) return;
    if (e.fuentes.length >= MAX_FUENTES) { window.Avisos.avisar("Una escena lleva hasta " + MAX_FUENTES + " fuentes.", { tipo: "error" }); return; }
    const tipo = $("escenas-tipo").value;
    const extra = {};
    if (tipo === "camara") { const c = api.camaras()[0]; if (c) extra.numero = c.numero; }
    const f = M().fuenteNueva(tipo, extra);
    // El marco va encima de todo; lo demás, debajo del marco si hay.
    const iMarco = e.fuentes.findIndex((x) => x.tipo === "marco");
    if (tipo !== "marco" && iMarco >= 0) e.fuentes.splice(iMarco, 0, f); else e.fuentes.push(f);
    seleccion = f.id;
    marcarSucio();
    pintarFuentes();
    pintarCajas();
    pintarPropiedades();
  }

  function moverFuente(f, paso) {
    const e = escena();
    const i = e.fuentes.indexOf(f), j = i + paso;
    if (j < 0 || j >= e.fuentes.length) return;
    e.fuentes.splice(i, 1);
    e.fuentes.splice(j, 0, f);
    marcarSucio();
    pintarFuentes();
    pintarCajas();
  }

  function borrarFuente(f) {
    const e = escena();
    e.fuentes.splice(e.fuentes.indexOf(f), 1);
    if (seleccion === f.id) seleccion = null;
    marcarSucio();
    pintarFuentes();
    pintarCajas();
    pintarPropiedades();
  }

  function elegirFuente(id, enfocar) {
    seleccion = id;
    pintarFuentes();
    pintarCajas();
    pintarPropiedades();
    if (enfocar) { const c = document.querySelector('#escenas-cajas [data-fuente="' + id + '"]'); if (c) c.focus(); }
  }

  // Los límites que acepta la base.
  function acotar(f) {
    f.w = Math.round(Math.min(2560, Math.max(8, f.w)));
    f.h = Math.round(Math.min(1440, Math.max(8, f.h)));
    f.x = Math.round(Math.min(2560, Math.max(-1280, f.x)));
    f.y = Math.round(Math.min(1440, Math.max(-720, f.y)));
  }

  // ------------------------------------------------------------- pintar

  function pintarTodo() {
    pintarLista();
    pintarFuentes();
    pintarCajas();
    pintarPropiedades();
    pintarPrograma();
    const hay = !!escena();
    for (const id of ["escenas-duplicar", "escenas-borrar", "escenas-subir", "escenas-bajar", "escenas-aire", "escenas-agregar"]) $(id).disabled = !hay;
    $("escenas-nombre").disabled = !hay;
    if (document.activeElement !== $("escenas-nombre")) $("escenas-nombre").value = hay ? escena().nombre : "";
    $("escenas-vacia").classList.toggle("hidden", hay);
  }

  function alAire() {
    const t = api.transmision();
    return t && t.escena ? t.escena : null;
  }

  function pintarLista() {
    const ul = $("escenas-lista");
    ul.replaceChildren();
    const aire = alAire();
    for (const e of escenas) {
      const li = el("li");
      const b = el("button", "w-full text-left rounded-lg px-3 py-2 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 " +
        (e.id === elegida ? "bg-brand-800 text-white" : "bg-white dark:bg-brand-900 hover:bg-brand-100 dark:hover:bg-brand-800"));
      b.type = "button";
      b.setAttribute("aria-pressed", e.id === elegida ? "true" : "false");
      b.append(document.createTextNode(e.nombre));
      if (aire && aire.id === e.id) {
        const s = el("span", "ml-2 rounded-full px-2 py-0.5 text-xs font-bold bg-red-700 text-white", "🔴 al aire");
        b.append(s);
      }
      b.addEventListener("click", () => { elegida = e.id; seleccion = null; pintarTodo(); });
      li.append(b);
      ul.append(li);
    }
  }

  function pintarFuentes() {
    const ul = $("escenas-fuentes");
    ul.replaceChildren();
    const e = escena();
    if (!e) return;
    // Como en OBS: arriba en la lista = encima en la pantalla.
    for (const f of e.fuentes.slice().reverse()) {
      const li = el("li", "flex items-center gap-1 rounded-lg px-2 py-1 " + (f.id === seleccion ? "bg-accent-100 dark:bg-brand-700" : "bg-white dark:bg-brand-900"));
      const nombre = el("button", "flex-1 text-left text-sm truncate rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400" + (f.oculto ? " line-through" : ""), nombreFuente(f));
      nombre.type = "button";
      nombre.setAttribute("aria-pressed", f.id === seleccion ? "true" : "false");
      nombre.addEventListener("click", () => elegirFuente(f.id));
      const ver = el("button", "w-8 h-8 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", f.oculto ? "🚫" : "👁");
      ver.type = "button";
      ver.setAttribute("aria-label", (f.oculto ? "Mostrar " : "Esconder ") + nombreFuente(f));
      ver.addEventListener("click", () => { f.oculto = !f.oculto; marcarSucio(); pintarFuentes(); pintarCajas(); });
      const arriba = el("button", "w-8 h-8 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "▲");
      arriba.type = "button";
      arriba.setAttribute("aria-label", "Pasar adelante " + nombreFuente(f));
      arriba.addEventListener("click", () => moverFuente(f, 1));
      const abajo = el("button", "w-8 h-8 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "▼");
      abajo.type = "button";
      abajo.setAttribute("aria-label", "Pasar atrás " + nombreFuente(f));
      abajo.addEventListener("click", () => moverFuente(f, -1));
      const quitar = el("button", "w-8 h-8 rounded text-red-800 dark:text-red-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "✕");
      quitar.type = "button";
      quitar.setAttribute("aria-label", "Quitar " + nombreFuente(f));
      quitar.addEventListener("click", () => borrarFuente(f));
      li.append(nombre, ver, arriba, abajo, quitar);
      ul.append(li);
    }
  }

  // Las cajas encima de la vista previa: se arrastran y se estiran.
  function pintarCajas() {
    const capa = $("escenas-cajas");
    capa.replaceChildren();
    const e = escena();
    if (!e) return;
    const L = M().LIENZO;
    for (const f of e.fuentes) {
      if (f.oculto) continue;
      const caja = el("div", "absolute border-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-accent-400 " +
        (f.id === seleccion ? "border-accent-400 bg-accent-400/10 z-10" : "border-white/40 hover:border-white/80"));
      caja.dataset.fuente = f.id;
      // El marco ocupa toda la pantalla: su caja deja pasar el ratón a lo de
      // abajo (se elige en la lista o con Tab, y se mueve con el teclado).
      if (f.tipo === "marco") caja.classList.add("pointer-events-none");
      caja.tabIndex = 0;
      caja.setAttribute("role", "button");
      caja.setAttribute("aria-label", nombreFuente(f) + ". Flechas: mover; Mayúscula y flechas: estirar.");
      caja.style.left = (f.x / L.w * 100) + "%";
      caja.style.top = (f.y / L.h * 100) + "%";
      caja.style.width = (f.w / L.w * 100) + "%";
      caja.style.height = (f.h / L.h * 100) + "%";
      if (f.id === seleccion) {
        const etiqueta = el("span", "absolute left-0 top-0 bg-accent-400 text-brand-900 text-xs font-semibold px-1 pointer-events-none", nombreFuente(f));
        const asa = el("span", "absolute -right-2 -bottom-2 w-4 h-4 bg-accent-400 border-2 border-brand-900 cursor-nwse-resize");
        asa.dataset.asa = "1";
        caja.append(etiqueta, asa);
      }
      caja.addEventListener("pointerdown", (ev) => arrastrar(ev, f, caja));
      caja.addEventListener("keydown", (ev) => teclas(ev, f));
      caja.addEventListener("focus", () => { if (seleccion !== f.id) elegirFuente(f.id, true); });
      capa.append(caja);
    }
  }

  function arrastrar(ev, f, caja) {
    if (ev.button !== 0) return;
    ev.preventDefault();
    if (seleccion !== f.id) { elegirFuente(f.id); }
    const capa = $("escenas-cajas");
    const r = capa.getBoundingClientRect();
    const L = M().LIENZO;
    const k = L.w / r.width;
    const estirar = ev.target && ev.target.dataset && ev.target.dataset.asa === "1";
    const inicio = { x: ev.clientX, y: ev.clientY, fx: f.x, fy: f.y, fw: f.w, fh: f.h };
    const pegar = (v) => Math.round(v / PASO) * PASO;
    let movio = false;
    const mover = (m) => {
      const dx = (m.clientX - inicio.x) * k, dy = (m.clientY - inicio.y) * k;
      if (Math.abs(dx) + Math.abs(dy) > 2) movio = true;
      if (estirar) {
        f.w = pegar(inicio.fw + dx);
        // Con Mayúscula, sin deformar.
        f.h = m.shiftKey ? Math.round(f.w * inicio.fh / inicio.fw) : pegar(inicio.fh + dy);
      } else {
        f.x = pegar(inicio.fx + dx);
        f.y = pegar(inicio.fy + dy);
      }
      acotar(f);
      const c = capa.querySelector('[data-fuente="' + f.id + '"]');
      if (c) {
        c.style.left = (f.x / L.w * 100) + "%"; c.style.top = (f.y / L.h * 100) + "%";
        c.style.width = (f.w / L.w * 100) + "%"; c.style.height = (f.h / L.h * 100) + "%";
      }
    };
    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      if (movio) { marcarSucio(); pintarPropiedades(); }
      const c = capa.querySelector('[data-fuente="' + f.id + '"]');
      if (c) c.focus({ preventScroll: true });
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
  }

  function teclas(ev, f) {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
    if (ev.key === "Delete") { ev.preventDefault(); borrarFuente(f); return; }
    if (!d) return;
    ev.preventDefault();
    if (ev.shiftKey) { f.w += d[0] * PASO; f.h += d[1] * PASO; } else { f.x += d[0] * PASO; f.y += d[1] * PASO; }
    acotar(f);
    marcarSucio();
    pintarCajas();
    pintarPropiedades();
    const c = document.querySelector('#escenas-cajas [data-fuente="' + f.id + '"]');
    if (c) c.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------- propiedades

  let campoN = 0;
  function campo(lugar, etiqueta, crear) {
    const id = "esc-campo-" + (++campoN);
    const caja = el("div");
    const l = el("label", "block text-xs font-semibold mb-0.5", etiqueta);
    l.htmlFor = id;
    const c = crear();
    c.id = id;
    caja.append(l, c);
    lugar.append(caja);
    return c;
  }

  function numero(lugar, etiqueta, f, k, min, max, alCambiar) {
    const i = campo(lugar, etiqueta, () => el("input", CAMPO));
    i.type = "text";
    i.inputMode = "numeric";
    i.autocomplete = "off";
    i.value = String(f[k]);
    i.addEventListener("change", () => {
      const v = Number(String(i.value).replace(",", "."));
      if (!isFinite(v)) { i.value = String(f[k]); return; }
      f[k] = Math.round(Math.min(max, Math.max(min, v)));
      i.value = String(f[k]);
      marcarSucio();
      pintarCajas();
      pintarFuentes();
      if (alCambiar) alCambiar();
    });
    return i;
  }

  function opciones(lugar, etiqueta, f, k, lista, comoNumero, alCambiar) {
    const s = campo(lugar, etiqueta, () => el("select", CAMPO));
    for (const [v, t] of lista) { const o = el("option", "", t); o.value = String(v); s.append(o); }
    s.value = String(f[k]);
    s.addEventListener("change", () => {
      f[k] = comoNumero ? Number(s.value) : s.value;
      marcarSucio();
      pintarFuentes();
      pintarCajas();
      if (alCambiar) alCambiar();
    });
    return s;
  }

  function casilla(lugar, etiqueta, f, k) {
    const l = el("label", "flex items-center gap-2 text-sm cursor-pointer");
    const c = el("input", "w-4 h-4");
    c.type = "checkbox";
    c.checked = !!f[k];
    c.addEventListener("change", () => { f[k] = c.checked; marcarSucio(); });
    l.append(c, document.createTextNode(etiqueta));
    lugar.append(l);
  }

  function color(lugar, etiqueta, f, k, conNinguno) {
    const fila = el("div", "flex items-end gap-2");
    const i = campo(fila, etiqueta, () => el("input", "h-9 w-16 rounded border border-brand-200 dark:border-brand-700"));
    i.type = "color";
    i.value = f[k] || "#1d134d";
    i.addEventListener("input", () => { f[k] = i.value.toLowerCase(); marcarSucio(); });
    if (conNinguno) {
      const l = el("label", "flex items-center gap-2 text-sm cursor-pointer pb-2");
      const c = el("input", "w-4 h-4");
      c.type = "checkbox";
      c.checked = !f[k];
      c.addEventListener("change", () => { f[k] = c.checked ? "" : i.value.toLowerCase(); i.disabled = c.checked; marcarSucio(); });
      i.disabled = !f[k];
      l.append(c, document.createTextNode("Sin fondo"));
      fila.append(l);
    }
    lugar.append(fila);
  }

  const TORNEOS = [["A", "Metropolitano A"], ["B", "Metropolitano B"], ["U14", "Metropolitano U14"], ["BLITZ", "Metropolitano Blitz"]];

  function pintarPropiedades() {
    const lugar = $("escenas-propiedades");
    lugar.replaceChildren();
    const f = fuente();
    if (!f) {
      lugar.append(el("p", "text-sm text-brand-600 dark:text-brand-300", "Elige una fuente (en la lista o tocando su caja en la vista previa) para cambiarla."));
      return;
    }
    lugar.append(el("p", "font-semibold", nombreFuente(f)));
    const rej = el("div", "grid grid-cols-2 sm:grid-cols-4 gap-2");
    numero(rej, "Izquierda (px)", f, "x", -1280, 2560);
    numero(rej, "Arriba (px)", f, "y", -720, 1440);
    numero(rej, "Ancho (px)", f, "w", 8, 2560);
    numero(rej, "Alto (px)", f, "h", 8, 1440);
    lugar.append(rej);
    const mas = el("div", "grid sm:grid-cols-2 gap-2");
    const L = M().LIENZO;
    const llenar = el("button", BOTON, "⛶ Toda la pantalla");
    llenar.type = "button";
    llenar.addEventListener("click", () => { Object.assign(f, { x: 0, y: 0, w: L.w, h: L.h }); marcarSucio(); pintarCajas(); pintarPropiedades(); });
    if (f.tipo === "camara") {
      const nums = api.camaras().map((c) => c.numero);
      const lista = [...new Set(nums.concat(f.numero))].sort((a, b) => a - b).map((n) => [n, "Cámara " + n + (nums.includes(n) ? "" : " (no conectada)")]);
      opciones(mas, "Cuál cámara", f, "numero", lista, true);
      opciones(mas, "Ajuste", f, "ajuste", [["contener", "Entera (con bandas)"], ["cubrir", "Llenar la caja (recorta)"]]);
      casilla(mas, "Con su rótulo («Cámara N»)", f, "rotulo");
    } else if (f.tipo === "texto") {
      const t = campo(mas, "Texto (hasta 200 letras)", () => el("textarea", CAMPO));
      t.maxLength = 200;
      t.rows = 2;
      t.value = f.texto || "";
      t.addEventListener("input", () => { f.texto = t.value.slice(0, 200); marcarSucio(); pintarFuentes(); });
      numero(mas, "Tamaño de la letra", f, "tam", 8, 200);
      opciones(mas, "Alineación", f, "alinear", [["izquierda", "Izquierda"], ["centro", "Centro"], ["derecha", "Derecha"]]);
      casilla(mas, "Negrita", f, "negrita");
      color(mas, "Color de la letra", f, "color");
      color(mas, "Color del fondo", f, "fondo", true);
      const nota = el("p", "text-xs text-brand-600 dark:text-brand-300 sm:col-span-2", "Escribe {blancas A 1} o {negras A 1} y sale el nombre de ese jugador (torneo A, mesa 1), de Lichess: cambia solo en cada ronda. {cuenta A} es la cuenta regresiva para la siguiente ronda del torneo A ({cuenta}, la más próxima de todos). Elige colores que se lean: blanco sobre el azul del torneo (#1d134d) da 16,8:1.");
      mas.append(nota);
    } else if (f.tipo === "imagen") {
      const i = campo(mas, f.imagen && imagenes[f.imagen] ? "Cambiar la imagen" : "Subir la imagen (PNG, JPG o WebP)", () => el("input", "text-sm"));
      i.type = "file";
      i.accept = "image/png,image/jpeg,image/webp";
      i.addEventListener("change", async () => {
        const a = i.files && i.files[0];
        if (!a) return;
        const usadas = new Set(Object.keys(imagenes));
        if (!f.imagen && usadas.size >= MAX_IMAGENES) { window.Avisos.avisar("Caben hasta " + MAX_IMAGENES + " imágenes.", { tipo: "error" }); return; }
        try {
          const datos = await leerImagen(a);
          const id = M().nuevoId(10);
          imagenes[id] = datos;
          f.imagen = id;
          marcarSucio();
          pintarPropiedades();
        } catch (e) {
          window.Avisos.avisar(e.message, { tipo: "error" });
        }
      });
      opciones(mas, "Ajuste", f, "ajuste", [["contener", "Entera"], ["cubrir", "Llenar la caja (recorta)"]]);
    } else if (f.tipo === "tablero") {
      opciones(mas, "Torneo", f, "torneo", TORNEOS);
      numero(mas, "Mesa", f, "mesa", 1, 99, () => D().usar([escena()]));
      casilla(mas, "Con los nombres de quienes juegan", f, "nombres");
      casilla(mas, "Girado (negras abajo)", f, "girar");
      mas.append(el("p", "text-xs text-brand-600 dark:text-brand-300 sm:col-span-2", "La partida sale de la transmisión de Lichess del torneo (la que pegaste en «Partidas, rondas y clasificación»), que ya va con su retraso; al aire, además, lleva el retraso del video."));
    } else if (f.tipo === "tabla") {
      opciones(mas, "Torneo", f, "torneo", TORNEOS, false, () => { D().usar([escena()]); });
      opciones(mas, "Qué muestra", f, "que", [["clasificacion", "La clasificación"], ["ronda", "El pareo y los resultados de una ronda"]], false, pintarPropiedades);
      if (f.que === "ronda") {
        const lista = [[0, "La última armada"]].concat(Array.from({ length: 11 }, (_, i) => [i + 1, "Ronda " + (i + 1)]));
        opciones(mas, "Ronda", f, "ronda", lista, true);
      }
      numero(mas, "Cuántas filas", f, "filas", 1, 30);
      numero(mas, "Desde la fila", f, "desde", 1, 999);
      mas.append(el("p", "text-xs text-brand-600 dark:text-brand-300 sm:col-span-2", "Sale de chess-results (se vuelve a leer cada minuto). Para mostrar todo en partes, arma dos escenas: filas 1 a 15 y desde la 16."));
    }
    lugar.append(mas, llenar);
  }

  // ------------------------------------------------------------- vista previa y programa

  function datos() {
    return { video: api.video, imagen, partida: D().partida, tabla: D().tabla, siguiente: D().siguiente };
  }

  function pintarPrograma() {
    const t = api.transmision();
    const e = alAire();
    const hay = t && ((Array.isArray(t.camaras) && t.camaras.length) || t.camara);
    $("escenas-programa-texto").textContent = !hay
      ? (e ? "Nada al aire ahora (la escena «" + e.nombre + "» queda lista para cuando salga)." : "Nada al aire ahora.")
      : e ? "Al aire: «" + e.nombre + "» (" + (e.transicion === "fundido" ? "entró con fundido" : "entró con corte") + ")."
        : "Al aire: el mosaico automático de las cámaras al aire.";
    $("escenas-auto").disabled = !e;
  }

  function cuadro() {
    const e = escena();
    D().usar([e, alAire()].filter(Boolean));
    const p = $("escenas-previa").getContext("2d");
    if (e) M().dibujar(p, e, datos());
    else { p.fillStyle = M().MARCO.fondo; p.fillRect(0, 0, M().LIENZO.w, M().LIENZO.h); }
    // Lo que sale al aire ya se dibuja 24 veces por segundo en el lienzo que
    // se graba: se copia (una sola imagen) en vez de dibujarlo de nuevo.
    const prog = $("escenas-programa").getContext("2d");
    const aire = api.lienzoAlAire && api.lienzoAlAire();
    if (aire) prog.drawImage(aire, 0, 0, M().LIENZO.w, M().LIENZO.h);
    else api.dibujarPrograma(prog);
  }

  async function pasar() {
    const e = escena();
    if (!e) return;
    const listo = JSON.parse(JSON.stringify({ id: e.id, nombre: e.nombre, fuentes: e.fuentes }));
    listo.transicion = $("escenas-transicion").value === "fundido" ? "fundido" : "corte";
    $("escenas-aire").disabled = true;
    try {
      await api.ponerEscena(listo);
      estado("«" + e.nombre + "» está al aire" + (sucio ? " (tal como se ve; los cambios de la lista todavía no están guardados)." : "."));
    } catch (err) {
      estado(err.message, true);
      window.Avisos.avisar(err.message, { tipo: "error" });
    }
    $("escenas-aire").disabled = false;
    pintarPrograma();
    pintarLista();
  }

  async function volverAlAuto() {
    $("escenas-auto").disabled = true;
    try {
      await api.ponerEscena(null);
      estado("Al aire vuelve el mosaico automático de las cámaras.");
    } catch (err) {
      estado(err.message, true);
    }
    pintarPrograma();
    pintarLista();
  }

  // ------------------------------------------------------------- arranque

  async function iniciar(laApi) {
    api = laApi;
    M().prepararMarco();
    $("escenas").classList.remove("hidden");
    const sel = $("escenas-plantilla");
    M().plantillas([1]).forEach((p, i) => { const o = el("option", "", p.nombre); o.value = String(i); sel.append(o); });
    const o = el("option", "", "Vacía (solo el marco)"); o.value = "vacia"; sel.append(o);
    const tipos = $("escenas-tipo");
    for (const [k, t] of Object.entries(M().TIPOS)) { const op = el("option", "", t); op.value = k; tipos.append(op); }
    $("escenas-nueva").addEventListener("click", nuevaEscena);
    $("escenas-duplicar").addEventListener("click", duplicar);
    $("escenas-borrar").addEventListener("click", borrarEscena);
    $("escenas-subir").addEventListener("click", () => moverEscena(-1));
    $("escenas-bajar").addEventListener("click", () => moverEscena(1));
    $("escenas-agregar").addEventListener("click", agregarFuente);
    $("escenas-guardar").addEventListener("click", guardar);
    $("escenas-aire").addEventListener("click", pasar);
    $("escenas-auto").addEventListener("click", volverAlAuto);
    $("escenas-nombre").addEventListener("input", () => {
      const e = escena();
      if (!e) return;
      e.nombre = $("escenas-nombre").value.slice(0, 60) || "Sin nombre";
      marcarSucio();
    });
    await leer();
    setInterval(cuadro, 100);
  }

  return { iniciar, transmision, imagen };
})();

/*! rev bfb5bbb0d2d82f9f */
