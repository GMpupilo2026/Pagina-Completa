/* El código de metropolitano-dispositivos.html: los celulares de la
 * organización del Metropolitano 2026, para administración.
 *
 * Cada celular es una cuenta con UNA tarea (metropolitano_dispositivos): la
 * guarda de dispositivos, la acreditación o el portón del parqueo. Aquí se
 * agregan (la Edge Function metropolitano-dispositivos crea la cuenta), se
 * vinculan con un QR que dura 15 minutos, se les cambia la tarea, se apagan,
 * se desvinculan, se borran y se bloquean (de a uno o todos). Lo que se
 * puede, lo decide la base: cada botón llama a una función que pregunta
 * soy_admin().
 *
 * La tarjeta de cada celular dice, con palabras, si está en línea, si tiene
 * Fully Kiosk (sin él, el bloqueo no se aplica) y si el aparato ya obedeció
 * el bloqueo, con lo que el propio celular le cuenta a la base
 * (js/metropolitano-dispositivo.js).
 *
 * Ver «Los celulares de la organización» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const D = window.MetroDispositivo;
  const COLUMNAS = "id, numero, nombre, funcion, persona_id, activo, bloqueado, vinculo_vence, vinculado_en, ultimo_uso, aparato, creado_en";
  const EN_LINEA_MS = 60 * 1000;
  let filas = [];
  let relojQr = null;

  const dos = (n) => String(n).padStart(2, "0");
  const titulo = (x) => "Celular " + dos(x.numero) + " · " + x.nombre;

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
    if (!x.vinculado_en) out.push(linea("Sin vincular: todavía no se ha abierto en ningún celular.", "text-brand-600 dark:text-brand-300"));
    else if (!x.ultimo_uso) out.push(linea("Vinculado el " + window.HoraCR.fechaHora(x.vinculado_en) + ", pero todavía no se ha visto en línea.", "text-brand-600 dark:text-brand-300"));
    else out.push(linea((enLinea ? "🟢 En línea (se vio " : "⚪ Sin conexión (se vio por última vez ") + hace(x.ultimo_uso) + ").", enLinea ? "font-semibold text-green-800 dark:text-green-300" : "text-brand-600 dark:text-brand-300"));
    const a = x.aparato || null;
    if (a && x.vinculado_en) {
      if (!a.fully) out.push(linea("⚠ Sin Fully Kiosk: el bloqueo no se aplica en este celular.", "font-semibold text-red-800 dark:text-red-300"));
      else {
        const partes = ["Fully Kiosk: sí"];
        if (a.kiosko === true) partes.push("el aparato está bloqueado");
        else if (a.kiosko === false) partes.push("el aparato está libre");
        if (typeof a.bateria === "number") partes.push("batería " + a.bateria + " %" + (a.cargando ? " (cargando)" : ""));
        out.push(linea(partes.join(" · ") + "."));
        if (enLinea && typeof a.kiosko === "boolean" && a.kiosko !== !!x.bloqueado) {
          out.push(linea(x.bloqueado ? "⏳ Todavía no se bloqueó: lo hace en los próximos segundos." : "⏳ Todavía no se desbloqueó: lo hace en los próximos segundos.", "text-brand-600 dark:text-brand-300"));
        }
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
    li.append(filaFn);

    li.append(linea(x.activo ? "Encendido: puede usar " + D.NOMBRES[x.funcion].toLowerCase() + "." : "📴 Apagado: no puede leer ni anotar nada.", x.activo ? "" : "font-semibold text-red-800 dark:text-red-300"));
    li.append(linea(x.bloqueado ? "🔒 Bloqueado: solo su página, sin salir a otras apps." : "🔓 Sin bloqueo.", x.bloqueado ? "font-semibold" : ""));
    li.append(...lineasDelAparato(x));

    const acciones = document.createElement("div");
    acciones.className = "flex flex-wrap gap-2 pt-1";
    acciones.append(
      boton(x.vinculado_en ? "Vincular otro aparato" : "Vincular", "bg-brand-800 hover:bg-brand-700 text-white", () => vincular(x), (x.vinculado_en ? "Vincular otro aparato en lugar de " : "Vincular ") + titulo(x)),
      boton(x.bloqueado ? "🔓 Desbloquear" : "🔒 Bloquear", null, async () => {
        await rpc("metropolitano_dispositivo_bloquear", { p_ids: [x.id], p_bloqueado: !x.bloqueado });
        $("estado").textContent = titulo(x) + (x.bloqueado ? ": se desbloquea en los próximos segundos." : ": se bloquea en los próximos segundos.");
        await cargar();
      }, (x.bloqueado ? "Desbloquear " : "Bloquear ") + titulo(x)),
      boton(x.activo ? "Apagar" : "Encender", null, async () => {
        if (x.activo && !(await window.Avisos.confirmar("Al apagar " + titulo(x) + ", deja de poder leer y anotar en el acto. Lo puedes volver a encender cuando quieras.", { aceptar: "Apagar el celular", peligro: true }))) return;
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
      acciones.append(boton("Desvincular", null, async () => {
        if (!(await window.Avisos.confirmar("Al desvincular " + titulo(x) + ", el aparato que lo tiene abierto queda afuera en el acto. Para volver a usarlo hay que vincularlo otra vez.", { aceptar: "Desvincular", peligro: true }))) return;
        await rpc("metropolitano_dispositivo_desvincular", { p_id: x.id });
        $("estado").textContent = titulo(x) + " quedó desvinculado.";
        await cargar();
      }, "Desvincular " + titulo(x)));
    }
    acciones.append(boton("Borrar", "border border-red-700 text-red-800 dark:text-red-300 dark:border-red-400", async () => {
      if (!(await window.Avisos.confirmar("Se borra " + titulo(x) + " y su cuenta. Lo que anotó se queda, pero ya no dirá qué celular lo anotó. Si solo quieres que no se use, mejor apágalo.", { aceptar: "Borrar el celular", peligro: true }))) return;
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
    const bloq = filas.filter((x) => x.bloqueado).length;
    $("bloqueo-estado").textContent = !filas.length ? "Todavía no hay celulares." : bloq === filas.length ? "🔒 Los " + filas.length + " celulares están bloqueados." : bloq === 0 ? "🔓 Ningún celular está bloqueado." : "🔒 " + bloq + " de " + filas.length + " celulares están bloqueados.";
  }

  /* ---------- vincular: el QR que dura 15 minutos ---------- */
  async function vincular(x) {
    const r = await rpc("metropolitano_dispositivo_codigo", { p_id: x.id });
    const enlace = location.origin + "/metropolitano-dispositivo.html#v=" + r.codigo;
    $("qr-titulo").textContent = "Vincular " + titulo(x);
    const caja = $("qr-imagen");
    caja.textContent = "";
    const svg = window.QrSvg && window.QrSvg.dibujar(enlace, "Código para vincular " + titulo(x));
    if (svg) caja.append(svg);
    $("qr-copiar").onclick = async () => {
      try { await navigator.clipboard.writeText(enlace); window.Avisos.avisar("Enlace copiado. Dura lo mismo que el código.", { tipo: "ok" }); }
      catch (e) { window.Avisos.avisar("No se pudo copiar el enlace.", { tipo: "error" }); }
    };
    const vence = new Date(r.vence).getTime();
    const contar = () => {
      const s = Math.round((vence - Date.now()) / 1000);
      if (s <= 0) { $("qr-vence").textContent = "El código venció: cierra y toca «Vincular» otra vez."; caja.textContent = ""; clearInterval(relojQr); return; }
      $("qr-vence").textContent = "Vence en " + Math.floor(s / 60) + ":" + dos(s % 60) + ". Sirve una sola vez.";
    };
    clearInterval(relojQr);
    contar();
    relojQr = setInterval(contar, 1000);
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

  /* ---------- bloquear todos ---------- */
  $("bloquear-todos").addEventListener("click", async () => {
    if (!filas.length) return;
    if (!(await window.Avisos.confirmar("Se bloquean los " + filas.length + " celulares: cada uno se queda solo en su página, sin salir a otras apps, hasta que lo desbloquees.", { aceptar: "Bloquear todos" }))) return;
    try { await rpc("metropolitano_dispositivo_bloquear", { p_ids: null, p_bloqueado: true }); $("estado").textContent = "Se bloquean todos en los próximos segundos."; await cargar(); }
    catch (e) { window.Avisos.avisar(e.message, { tipo: "error" }); }
  });
  $("desbloquear-todos").addEventListener("click", async () => {
    if (!filas.length) return;
    try { await rpc("metropolitano_dispositivo_bloquear", { p_ids: null, p_bloqueado: false }); $("estado").textContent = "Se desbloquean todos en los próximos segundos."; await cargar(); }
    catch (e) { window.Avisos.avisar(e.message, { tipo: "error" }); }
  });

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html"; return; }
    const { data: perfil } = await window.sb.from("profiles").select("is_admin").eq("id", data.session.user.id).maybeSingle();
    $("loading").classList.add("hidden");
    if (!perfil || !perfil.is_admin || !(await cargar())) { $("denegado").classList.remove("hidden"); return; }
    $("app").classList.remove("hidden");
    setInterval(() => { if (!document.hidden && !$("qr-dialogo").open) cargar(); }, 10000);
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
