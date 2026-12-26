/* El código de metropolitano-dispositivos.html: los celulares de la
 * organización del Metropolitano 2026, para administración.
 *
 * Cada celular es una cuenta con UNA tarea (metropolitano_dispositivos): la
 * guarda de dispositivos, la acreditación, el portón del parqueo o una cámara. Aquí se
 * agregan (la Edge Function metropolitano-dispositivos crea la cuenta), se
 * vinculan con un QR que dura 15 minutos, se les cambia la tarea, se apagan,
 * se desvinculan y se borran. Lo que se
 * puede, lo decide la base: cada botón llama a una función que pregunta
 * soy_admin().
 *
 * También crea los USUARIOS del portón: una persona que entra desde su propio
 * celular con usuario y contraseña (la misma tabla, con «usuario») o, sin
 * escribir nada, con el mismo código QR de 15 minutos: sale al crearlo y en
 * «Entrar con QR» de su tarjeta.
 *
 * La tarjeta de cada celular dice, con palabras, si está en línea, si está
 * abierto como app (la que se fija con Android, el paso que impide salir a
 * otras apps), si la pantalla se queda encendida y la batería, con lo que el
 * propio celular le cuenta a la base (js/metropolitano-dispositivo.js).
 *
 * Ver «Los celulares de la organización» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const D = window.MetroDispositivo;
  const COLUMNAS = "id, numero, nombre, usuario, funcion, persona_id, activo, vinculo_vence, vinculado_en, ultimo_uso, aparato, creado_en";
  const EN_LINEA_MS = 60 * 1000;
  let filas = [];
  let relojQr = null;

  const dos = (n) => String(n).padStart(2, "0");
  const titulo = (x) => x.usuario ? x.nombre : "Celular " + dos(x.numero) + " · " + x.nombre;

  async function funcion(body) {
    const { data, error } = await window.sb.functions.invoke("metropolitano-dispositivos", { body });
    if (error) {
      let m = error.message;
      try { const j = await error.context.json(); if (j && j.error) m = j.error; } catch (e) { /* sin cuerpo */ }
      throw new Error(m);
    }
    if (data && data.error) throw new Error(data.error);
    return data;
  }

  async function rpc(nombre, args) {
    const { data, error } = await window.sb.rpc(nombre, args);
    if (error) throw new Error(error.message);
    if (data && data.ok === false) throw new Error(data.error || "No se pudo.");
    return data;
  }

  async function cargar() {
    const { data, error } = await window.sb.from("metropolitano_dispositivos").select(COLUMNAS).order("numero").range(0, 999);
    if (error) return false;
    filas = data || [];
    pintar();
    return true;
  }

  function hace(iso) {
    const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
    if (s < 60) return "hace " + s + " s";
    return "el " + window.HoraCR.fechaHora(iso);
  }

  function linea(texto, clase) { const p = document.createElement("p"); p.className = "text-sm " + (clase || ""); p.textContent = texto; return p; }

  function boton(texto, clase, alTocar, etiqueta) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = (clase || "metro-boton border border-brand-300 dark:border-brand-600") + " text-sm font-semibold px-3 py-1.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    b.textContent = texto;
    if (etiqueta) b.setAttribute("aria-label", etiqueta);
    b.addEventListener("click", async () => {
      b.disabled = true;
      try { await alTocar(); } catch (e) { window.Avisos.avisar(e.message || "No se pudo.", { tipo: "error" }); }
      b.disabled = false;
    });
    return b;
  }

  // Lo que el celular le contó a la base, dicho con palabras.
  function lineasDelAparato(x) {
    const out = [];
    const enLinea = x.ultimo_uso && Date.now() - new Date(x.ultimo_uso).getTime() < EN_LINEA_MS;
    if (x.usuario) out.push(!x.ultimo_uso ? linea("Todavía no ha entrado.", "text-brand-600 dark:text-brand-300")
      : linea((enLinea ? "🟢 En línea (se vio " : "⚪ Sin conexión (se vio por última vez ") + hace(x.ultimo_uso) + ").", enLinea ? "font-semibold text-green-800 dark:text-green-300" : "text-brand-600 dark:text-brand-300"));
    else if (!x.vinculado_en) out.push(linea("Sin vincular: todavía no se ha abierto en ningún celular.", "text-brand-600 dark:text-brand-300"));
    else if (!x.ultimo_uso) out.push(linea("Vinculado el " + window.HoraCR.fechaHora(x.vinculado_en) + ", pero todavía no se ha visto en línea.", "text-brand-600 dark:text-brand-300"));
    else out.push(linea((enLinea ? "🟢 En línea (se vio " : "⚪ Sin conexión (se vio por última vez ") + hace(x.ultimo_uso) + ").", enLinea ? "font-semibold text-green-800 dark:text-green-300" : "text-brand-600 dark:text-brand-300"));
    const a = x.aparato || null;
    // De una persona no se pide que lo fije: es su propio celular.
    if (a && x.vinculado_en && !x.usuario) {
      // Abierta en el navegador, se puede salir a otra página por la barra: hay que instalarla y fijarla.
      if (a.app === false) out.push(linea("⚠ Abierto en el navegador, no como app: instálalo y fíjalo (los pasos están al final).", "font-semibold text-red-800 dark:text-red-300"));
      else if (a.app === true) {
        const partes = ["📲 Abierto como app"];
        if (a.despierto) partes.push("la pantalla se queda encendida");
        if (typeof a.bateria === "number") partes.push("batería " + a.bateria + " %" + (a.cargando ? " (cargando)" : ""));
        out.push(linea(partes.join(" · ") + "."));
      }
    }
    return out;
  }

  function tarjeta(x) {
    const li = document.createElement("li");
    li.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 space-y-2" + (x.activo ? "" : " opacity-90");
    li.dataset.celular = String(x.numero);
    const h = document.createElement("h3");
    h.className = "font-bold text-lg text-brand-800 dark:text-white";
    h.textContent = titulo(x);
    li.append(h);
    if (x.usuario) li.append(linea("👤 Usuario: " + x.usuario, "font-semibold"));

    const filaFn = document.createElement("div");
    filaFn.className = "flex flex-wrap items-center gap-2";
    const id = "funcion-" + x.id;
    const lab = document.createElement("label");
    lab.htmlFor = id; lab.className = "text-sm font-semibold"; lab.textContent = "Qué hace:";
    const sel = document.createElement("select");
    sel.id = id;
    sel.className = "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-2 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    Object.keys(D.NOMBRES).forEach((k) => { const o = document.createElement("option"); o.value = k; o.textContent = D.NOMBRES[k]; sel.append(o); });
    sel.value = x.funcion;
    sel.addEventListener("change", async () => {
      try {
        await rpc("metropolitano_dispositivo_cambiar", { p_id: x.id, p_nombre: x.nombre, p_funcion: sel.value, p_activo: null });
        $("estado").textContent = titulo(x) + " ahora es para " + D.NOMBRES[sel.value].toLowerCase() + ".";
        await cargar();
      } catch (e) { sel.value = x.funcion; window.Avisos.avisar(e.message, { tipo: "error" }); }
    });
    filaFn.append(lab, sel);
    if (!x.usuario) li.append(filaFn);   // una persona, solo el portón

    li.append(linea(x.activo ? "Encendido: puede usar " + D.NOMBRES[x.funcion].toLowerCase() + "." : "📴 Apagado: no puede leer ni anotar nada.", x.activo ? "" : "font-semibold text-red-800 dark:text-red-300"));
    li.append(...lineasDelAparato(x));

    const acciones = document.createElement("div");
    acciones.className = "flex flex-wrap gap-2 pt-1";
    if (x.usuario) acciones.append(boton("Entrar con QR", "bg-brand-800 hover:bg-brand-700 text-white", () => vincular(x), "Mostrar el código QR para que entre " + titulo(x)));
    acciones.append(
      x.usuario ? boton("Contraseña nueva", null, async () => {
        if (!(await window.Avisos.confirmar("La contraseña de ahora deja de servir y, si " + x.nombre + " tiene el portón abierto, se le cierra.", { titulo: "¿Darle una contraseña nueva?", aceptar: "Dar una contraseña nueva" }))) return;
        const r = await funcion({ accion: "clave", id: x.id });
        await mostrarClave(x, r);
        await cargar();
      }, "Dar una contraseña nueva a " + titulo(x))
      : boton(x.vinculado_en ? "Vincular otro aparato" : "Vincular", "bg-brand-800 hover:bg-brand-700 text-white", () => vincular(x), (x.vinculado_en ? "Vincular otro aparato en lugar de " : "Vincular ") + titulo(x)),
      boton(x.activo ? "Apagar" : "Encender", null, async () => {
        if (x.activo && !(await window.Avisos.confirmar("Al apagar " + titulo(x) + ", deja de poder leer y anotar en el acto. Lo puedes volver a encender cuando quieras.", { aceptar: x.usuario ? "Apagar el usuario" : "Apagar el celular", peligro: true }))) return;
        await rpc("metropolitano_dispositivo_cambiar", { p_id: x.id, p_nombre: x.nombre, p_funcion: x.funcion, p_activo: !x.activo });
        $("estado").textContent = titulo(x) + (x.activo ? " quedó apagado." : " quedó encendido.");
        await cargar();
      }, (x.activo ? "Apagar " : "Encender ") + titulo(x)),
      boton("Cambiar el nombre", null, async () => {
        const nuevo = await window.Avisos.pedir("Nombre de " + titulo(x) + ":", { valor: x.nombre, etiqueta: "Nombre", aceptar: "Guardar el nombre" });
        if (nuevo == null || nuevo.trim() === x.nombre) return;
        await rpc("metropolitano_dispositivo_cambiar", { p_id: x.id, p_nombre: nuevo, p_funcion: x.funcion, p_activo: null });
        await cargar();
      }, "Cambiar el nombre de " + titulo(x)));
    if (x.vinculado_en) {
      acciones.append(boton(x.usuario ? "Cerrar su sesión" : "Desvincular", null, async () => {
        if (!(await window.Avisos.confirmar(x.usuario
          ? "El celular donde " + x.nombre + " tiene abierto el portón queda afuera en el acto. Para volver, entra con su usuario y contraseña o con otro código QR."
          : "Al desvincular " + titulo(x) + ", el aparato que lo tiene abierto queda afuera en el acto. Para volver a usarlo hay que vincularlo otra vez.", { aceptar: x.usuario ? "Cerrar su sesión" : "Desvincular", peligro: true }))) return;
        await rpc("metropolitano_dispositivo_desvincular", { p_id: x.id });
        $("estado").textContent = x.usuario ? "La sesión de " + x.nombre + " se cerró." : titulo(x) + " quedó desvinculado.";
        await cargar();
      }, (x.usuario ? "Cerrar la sesión de " : "Desvincular ") + titulo(x)));
    }
    acciones.append(boton("Borrar", "border border-red-700 text-red-800 dark:text-red-300 dark:border-red-400", async () => {
      if (!(await window.Avisos.confirmar("Se borra " + titulo(x) + " y su cuenta. Lo que anotó se queda, pero ya no dirá quién lo anotó. Si solo quieres que no se use, mejor apágalo.", { aceptar: x.usuario ? "Borrar el usuario" : "Borrar el celular", peligro: true }))) return;
      await funcion({ accion: "borrar", id: x.id });
      $("estado").textContent = titulo(x) + " se borró.";
      await cargar();
    }, "Borrar " + titulo(x)));
    li.append(acciones);
    return li;
  }

  function pintar() {
    const ul = $("lista");
    // No se repinta mientras alguien elige una tarea: se le cerraría el desplegable.
    if (ul.contains(document.activeElement) && document.activeElement.tagName === "SELECT") return;
    const foco = document.activeElement && ul.contains(document.activeElement) ? document.activeElement.getAttribute("aria-label") : null;
    ul.textContent = "";
    filas.forEach((x) => ul.append(tarjeta(x)));
    if (!filas.length) ul.append(linea("Todavía no hay celulares: agrega el primero arriba.", "text-brand-600 dark:text-brand-300"));
    if (foco) { const b = [...ul.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === foco); if (b) b.focus(); }
  }

  /* ---------- vincular: el QR que dura 15 minutos ---------- */
  // Pide un código nuevo (el anterior deja de servir), lo dibuja en «caja» y
  // cuenta en «cuenta» lo que le queda. Devuelve el enlace que lleva dentro.
  async function dibujarCodigo(x, caja, cuenta, alVencer) {
    clearInterval(relojQr);
    caja.textContent = "";
    const r = await rpc("metropolitano_dispositivo_codigo", { p_id: x.id });
    const enlace = location.origin + "/metropolitano-dispositivo.html#v=" + r.codigo;
    const svg = window.QrSvg && window.QrSvg.dibujar(enlace, (x.usuario ? "Código para que entre " : "Código para vincular ") + titulo(x));
    if (svg) caja.append(svg);
    const vence = new Date(r.vence).getTime();
    const contar = () => {
      const s = Math.round((vence - Date.now()) / 1000);
      if (s <= 0) { cuenta.textContent = alVencer; caja.textContent = ""; clearInterval(relojQr); return; }
      cuenta.textContent = "Vence en " + Math.floor(s / 60) + ":" + dos(s % 60) + ". Sirve una sola vez.";
    };
    contar();
    relojQr = setInterval(contar, 1000);
    return enlace;
  }

  async function vincular(x) {
    const enlace = await dibujarCodigo(x, $("qr-imagen"), $("qr-vence"), "El código venció: cierra y toca «" + (x.usuario ? "Entrar con QR" : "Vincular") + "» otra vez.");
    $("qr-titulo").textContent = (x.usuario ? "Entrar como " : "Vincular ") + titulo(x);
    $("qr-ayuda-celular").classList.toggle("hidden", !!x.usuario);
    $("qr-ayuda-persona").classList.toggle("hidden", !x.usuario);
    $("qr-copiar").onclick = async () => {
      try { await navigator.clipboard.writeText(enlace); window.Avisos.avisar("Enlace copiado. Dura lo mismo que el código.", { tipo: "ok" }); }
      catch (e) { window.Avisos.avisar("No se pudo copiar el enlace.", { tipo: "error" }); }
    };
    $("qr-dialogo").showModal();
    $("qr-cerrar").focus();
  }
  $("qr-cerrar").addEventListener("click", () => $("qr-dialogo").close());
  $("qr-dialogo").addEventListener("close", () => { clearInterval(relojQr); $("qr-imagen").textContent = ""; cargar(); });

  /* ---------- agregar ---------- */
  Object.keys(D.NOMBRES).forEach((k) => { const o = document.createElement("option"); o.value = k; o.textContent = D.NOMBRES[k]; $("funcion").append(o); });
  $("agregar").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const nombre = $("nombre").value.trim();
    if (nombre.length < 2) { window.Avisos.avisar("Escribe el nombre del celular (por ejemplo, «Guarda 1»).", { tipo: "error" }); $("nombre").focus(); return; }
    $("agregar-boton").disabled = true;
    try {
      const r = await funcion({ accion: "crear", nombre, funcion: $("funcion").value, numero: $("numero").value ? Number($("numero").value) : null });
      $("estado").textContent = "Listo: " + titulo(r.fila) + ". Ahora tócale «Vincular».";
      $("nombre").value = ""; $("numero").value = "";
      await cargar();
    } catch (e) {
      window.Avisos.avisar(e.message || "No se pudo agregar.", { tipo: "error" });
    }
    $("agregar-boton").disabled = false;
  });

  /* ---------- una persona, con usuario y contraseña ---------- */
  // La contraseña llega una sola vez: se muestra ya escrita para mandarla.
  // Con el QR al lado: si la persona está ahí, lo escanea y no escribe nada.
  async function mostrarClave(x, r) {
    const nombre = x.nombre;
    const texto = "Hola, " + nombre + ". Este es tu usuario para el portón del parqueo del Metropolitano 2026:\n\n"
      + "1. En tu celular, abre " + location.origin + "/metropolitano-porton.html\n"
      + "2. Usuario: " + r.usuario + "\n    Contraseña: " + r.clave + "\n"
      + "3. Toca «Instalar» para tenerla como app («Más» dice cómo, si no te sale).";
    $("clave-titulo").textContent = "Usuario de " + nombre;
    $("clave-texto").value = texto;
    $("clave-whatsapp").href = "https://wa.me/?text=" + encodeURIComponent(texto);
    $("clave-dialogo").showModal();
    $("clave-copiar").focus();
    // Sin el código, la contraseña igual se ve: no se vuelve a mostrar.
    try { await dibujarCodigo(x, $("clave-qr"), $("clave-vence"), "El código venció: en su tarjeta, toca «Entrar con QR» para otro."); }
    catch (e) { $("clave-vence").textContent = "No salió el código QR: en su tarjeta, toca «Entrar con QR»."; }
    if (!$("clave-dialogo").open) { clearInterval(relojQr); $("clave-qr").textContent = ""; }
  }
  $("clave-copiar").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("clave-texto").value); $("clave-copiar").textContent = "✓ Copiado"; }
    catch (e) { $("clave-texto").focus(); $("clave-texto").select(); }
  });
  $("clave-cerrar").addEventListener("click", () => $("clave-dialogo").close());
  $("clave-dialogo").addEventListener("close", () => { clearInterval(relojQr); $("clave-qr").textContent = ""; $("clave-vence").textContent = ""; $("clave-texto").value = ""; $("clave-whatsapp").removeAttribute("href"); $("clave-copiar").textContent = "Copiar"; });
  $("agregar-persona").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const nombre = $("persona").value.trim().replace(/\s+/g, " ");
    if (nombre.split(" ").length < 2) { window.Avisos.avisar("Escribe el nombre y el apellido de la persona.", { tipo: "error" }); $("persona").focus(); return; }
    $("persona-boton").disabled = true;
    try {
      const r = await funcion({ accion: "crear", nombre, funcion: "porton", con_usuario: true });
      // Sin la contraseña no hay nada que mandarle: se dice, no se muestra un diálogo a medias.
      if (!r || !r.clave) throw new Error("El usuario se creó sin contraseña: tócale «Contraseña nueva».");
      $("persona").value = "";
      $("estado").textContent = "Listo: el usuario de " + nombre + " es " + r.usuario + ".";
      await mostrarClave(r.fila, r);
      await cargar();
    } catch (e) { window.Avisos.avisar(e.message || "No se pudo crear el usuario.", { tipo: "error" }); await cargar(); }
    $("persona-boton").disabled = false;
  });

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html"; return; }
    const { data: perfil } = await window.sb.from("profiles").select("is_admin").eq("id", data.session.user.id).maybeSingle();
    $("loading").classList.add("hidden");
    if (!perfil || !perfil.is_admin || !(await cargar())) { $("denegado").classList.remove("hidden"); return; }
    $("app").classList.remove("hidden");
    setInterval(() => { if (!document.hidden && !$("qr-dialogo").open && !$("clave-dialogo").open) cargar(); }, 10000);
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
