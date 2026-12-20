/* El código de metropolitano-materiales.html: los materiales del Torneo
 * Metropolitano 2026, para el equipo organizador.
 *
 * Todo llega de una vez de public.metropolitano_materiales_equipo() (los
 * jugadores de cada torneo, solo números, y la lista). La cuenta de cuántos
 * hacen falta la hace js/metropolitano-materiales-calculo.js, la misma que ve
 * quien tiene el enlace de solo mirar. Se vuelve a leer apenas alguien cambia
 * algo (Realtime) y, de respaldo, cada minuto, salvo mientras alguien escribe
 * en el formulario.
 *
 * Cualquiera del equipo agrega, cambia y quita materiales (la RLS de
 * metropolitano_materiales lo decide, no esta página). Los enlaces de solo
 * mirar los crea y los apaga quien coordina.
 *
 * Quien AYUDA con los materiales sin ser del equipo (datos.edita = false) solo
 * marca las listas, les escribe observaciones y anota cuántos hay: van por funciones de
 * la base (metropolitano_materiales_marcar / _hay), que es la que decide. Sus
 * cuentas las crea quien coordina, en «Quién ayuda con los materiales», con la
 * Edge Function metropolitano-materiales-usuario.
 *
 * Ver «Los materiales del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const H = window.HoraCR;
  const M = window.MetroMateriales;
  let datos = null;

  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  }
  function boton(texto, clase, alClic, etiqueta) {
    const b = el("button", clase || "mo-enlace", texto);
    b.type = "button";
    if (etiqueta) b.setAttribute("aria-label", etiqueta);
    b.addEventListener("click", alClic);
    return b;
  }

  async function cargar() {
    const { data, error } = await window.sb.rpc("metropolitano_materiales_equipo");
    if (error) throw error;
    return data && data.ok ? data : null;
  }

  function pintar() {
    const r = M.pintarResumen($("cifras"), datos);
    $("cuando").textContent = r.texto;
    M.pintarTabla($("tabla"), datos, datos.edita
      ? (m, td) => {
          td.append(boton("Editar", null, () => abrirForm(m), "Editar " + m.nombre),
            boton("Quitar", "mo-enlace mo-peligro", () => quitar(m), "Quitar " + m.nombre));
        }
      : (m, td) => { td.append(boton("Anotar cuántos hay", null, () => anotarHay(m), "Anotar cuántos " + m.nombre + " hay")); });
    $("al-dia").textContent = "Al día: " + H.fechaHora(datos.al_dia, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  }

  /* ===================== Agregar y cambiar ===================== */
  /* «Además, a mano»: renglones de motivo y cantidad (12 para arbitraje). */
  let nExtra = 0;
  function renglonExtra(e) {
    const n = ++nExtra;
    const li = el("li", "mo-extra");
    const para = el("input", "mo-caja mo-extra-para"); para.id = "extra-para-" + n; para.maxLength = 60;
    para.placeholder = "Para qué (arbitraje, público…)"; para.value = e ? e.para : "";
    const lp = el("label", "sr-only", "Para qué"); lp.htmlFor = para.id;
    const cant = el("input", "mo-caja mo-extra-cantidad"); cant.id = "extra-cantidad-" + n; cant.type = "number";
    cant.min = "0"; cant.max = "100000"; cant.step = "1"; cant.inputMode = "numeric"; cant.value = e ? e.cantidad : "";
    const lc = el("label", "sr-only", "Cuántos"); lc.htmlFor = cant.id;
    const quitarlo = boton("Quitar", "mo-enlace mo-peligro", () => {
      const sig = li.nextElementSibling || li.previousElementSibling;
      li.remove();
      (sig ? sig.querySelector("input") : $("extra-nuevo")).focus();
    }, "Quitar esta cantidad de más");
    li.append(lp, para, lc, cant, quitarlo);
    $("extras").append(li);
    return para;
  }
  function leerExtras() {
    const lista = [];
    for (const li of $("extras").children) {
      const para = li.querySelector(".mo-extra-para").value.trim();
      const txt = li.querySelector(".mo-extra-cantidad").value.trim();
      if (!para && !txt) continue;   // renglón vacío: no cuenta
      const cantidad = Number(txt);
      if (!para) return { error: "Escribe para qué son las " + (txt || "") + " de más.", foco: li.querySelector(".mo-extra-para") };
      if (!Number.isInteger(cantidad) || cantidad < 0 || cantidad > 100000) return { error: "«" + para + "»: la cantidad es un número entero, de 0 en adelante.", foco: li.querySelector(".mo-extra-cantidad") };
      lista.push({ para, cantidad });
    }
    return lista.length > 20 ? { error: "Hasta 20 cantidades de más por material.", foco: $("extra-nuevo") } : { lista };
  }
  const calculoElegido = () => (document.querySelector('input[name="mat-calculo"]:checked') || {}).value || "por_mesa";
  function mostrarCampos() {
    const porMesa = calculoElegido() === "por_mesa";
    $("campo-por-mesa").classList.toggle("hidden", !porMesa);
    $("campo-cantidad").classList.toggle("hidden", porMesa);
  }
  function abrirForm(m) {
    $("mat-id").value = m ? m.id : "";
    $("mat-nombre").value = m ? m.nombre : "";
    $("mat-detalle").value = m ? m.detalle || "" : "";
    document.querySelectorAll('input[name="mat-calculo"]').forEach((r) => { r.checked = r.value === (m ? m.calculo : "por_mesa"); });
    $("mat-por-mesa").value = m ? m.por_mesa : 1;
    $("mat-cantidad").value = m ? m.cantidad : 1;
    $("mat-repuesto").value = m ? m.repuesto : 0;
    $("mat-tenemos").value = m ? m.tenemos : 0;
    $("extras").textContent = "";
    ((m && Array.isArray(m.extras)) ? m.extras : []).forEach((e) => renglonExtra(e));
    $("form-titulo").textContent = m ? "Cambiar «" + m.nombre + "»" : "Agregar un material";
    $("mat-guardar").textContent = m ? "Guardar los cambios" : "Agregar";
    $("mat-msg").textContent = "";
    mostrarCampos();
    $("form-material").classList.remove("hidden");
    $("nuevo").setAttribute("aria-expanded", "true");
    $("form-material").scrollIntoView({ block: "nearest" });
    $("mat-nombre").focus();
  }
  function cerrarForm() {
    $("form-material").classList.add("hidden");
    $("nuevo").setAttribute("aria-expanded", "false");
    $("nuevo").focus();
  }
  function entero(id, min, max) {
    const v = Number($(id).value);
    return Number.isInteger(v) && v >= min && v <= max ? v : null;
  }
  async function guardar(ev) {
    ev.preventDefault();
    const msg = $("mat-msg");
    const nombre = $("mat-nombre").value.trim();
    const calculo = calculoElegido();
    const porMesa = Number($("mat-por-mesa").value);
    const cantidad = entero("mat-cantidad", 0, 100000);
    const repuesto = entero("mat-repuesto", 0, 100);
    const tenemos = entero("mat-tenemos", 0, 100000);
    if (!nombre) { msg.textContent = "Escribe qué material es."; $("mat-nombre").focus(); return; }
    if (calculo === "por_mesa" && !(porMesa > 0 && porMesa <= 100)) { msg.textContent = "Cuántos por mesa: un número mayor que 0 y hasta 100 (0,5 si uno sirve para dos mesas)."; $("mat-por-mesa").focus(); return; }
    if (calculo === "fijo" && cantidad === null) { msg.textContent = "Cuántos: un número entero, de 0 en adelante."; $("mat-cantidad").focus(); return; }
    if (repuesto === null) { msg.textContent = "El repuesto es un porcentaje entero, de 0 a 100."; $("mat-repuesto").focus(); return; }
    if (tenemos === null) { msg.textContent = "Cuántos hay ya: un número entero, de 0 en adelante."; $("mat-tenemos").focus(); return; }
    const ex = leerExtras();
    if (ex.error) { msg.textContent = ex.error; ex.foco.focus(); return; }
    const fila = {
      nombre, detalle: $("mat-detalle").value.trim() || null, calculo,
      por_mesa: calculo === "por_mesa" ? Math.round(porMesa * 100) / 100 : 1,
      cantidad: calculo === "fijo" ? cantidad : 0, repuesto, tenemos, extras: ex.lista,
    };
    const id = $("mat-id").value;
    $("mat-guardar").disabled = true;
    let r;
    if (id) r = await window.sb.from("metropolitano_materiales").update(fila).eq("id", Number(id));
    else {
      fila.orden = (datos.materiales || []).reduce((x, m) => Math.max(x, Number(m.orden) || 0), 0) + 10;
      r = await window.sb.from("metropolitano_materiales").insert(fila);
    }
    $("mat-guardar").disabled = false;
    if (r.error) { msg.textContent = "No se pudo guardar: " + r.error.message; return; }
    $("estado").textContent = id ? "Cambios guardados: «" + nombre + "»." : "Agregado: «" + nombre + "».";
    cerrarForm();
    await refrescar();
  }

  /* Quien ayuda: solo cuántos hay, por la función que toca esa columna. */
  async function anotarHay(m) {
    const txt = await window.Avisos.pedir("¿Cuántos " + m.nombre + " hay ya, en total?", { titulo: "Anotar cuántos hay", etiqueta: "Cuántos hay", valor: String(m.tenemos || 0), inputmode: "numeric", aceptar: "Guardar" });
    if (txt === null) return;
    const n = Number(String(txt).trim());
    if (!Number.isInteger(n) || n < 0 || n > 100000) { window.Avisos.avisar("Cuántos hay: un número entero, de 0 en adelante.", { tipo: "error" }); return; }
    const r = await window.sb.rpc("metropolitano_materiales_hay", { p_id: m.id, p_tenemos: n });
    if (r.error) { window.Avisos.avisar("No se pudo guardar: " + r.error.message, { tipo: "error" }); return; }
    $("estado").textContent = "Anotado: hay " + n + " de «" + m.nombre + "».";
    await refrescar();
  }

  async function quitar(m) {
    const ok = await window.Avisos.confirmar("«" + m.nombre + "» sale de la lista para todo el equipo y del enlace de solo mirar. Si después hace falta, se vuelve a agregar.", { titulo: "Quitar un material", aceptar: "Quitar «" + m.nombre + "»", peligro: true });
    if (!ok) return;
    const r = await window.sb.from("metropolitano_materiales").delete().eq("id", m.id);
    if (r.error) { window.Avisos.avisar("No se pudo quitar: " + r.error.message, { tipo: "error" }); return; }
    $("estado").textContent = "Quitado: «" + m.nombre + "».";
    await refrescar();
  }

  /* ===================== Compartir solo para mirar ===================== */
  const enlaceDe = (token) => new URL("metropolitano-materiales-ver.html#k=" + token, location.href).href;
  async function pintarEnlaces() {
    const ul = $("enlaces"); ul.textContent = "";
    const { data, error } = await window.sb.rpc("metropolitano_materiales_enlaces_ver");
    if (error) { ul.append(el("li", "mo-det", error.message)); return; }
    if (!(data || []).length) { ul.append(el("li", "mo-persona-dato", "Todavía no hay ningún enlace.")); return; }
    data.forEach((e) => {
      const li = el("li", "mo-enlace-compartido");
      li.append(el("p", "mo-persona-nombre", e.para),
        el("p", "mo-persona-dato", e.visitas ? "Lo abrieron " + e.visitas + (e.visitas === 1 ? " vez" : " veces") + "; la última, el " + H.fechaHora(e.visto_at, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) + "." : "Todavía nadie lo ha abierto."));
      const inp = el("input", "mo-caja mo-url"); inp.readOnly = true; inp.value = enlaceDe(e.token);
      inp.setAttribute("aria-label", "Enlace para " + e.para);
      inp.addEventListener("focus", () => inp.select());
      li.append(inp);
      const acc = el("div", "mo-acciones");
      acc.append(boton("Copiar el enlace", null, async () => {
        try { await navigator.clipboard.writeText(inp.value); $("estado").textContent = "Enlace copiado: pégalo en el correo o el WhatsApp."; }
        catch (x) { inp.focus(); inp.select(); $("estado").textContent = "Selecciónalo y cópialo con Ctrl+C."; }
      }));
      const abrir = el("a", "mo-enlace", "Abrir la vista");
      abrir.href = inp.value; abrir.target = "_blank"; abrir.rel = "noopener";
      acc.append(abrir);
      acc.append(boton("Apagar", "mo-enlace mo-peligro", async () => {
        const ok = await window.Avisos.confirmar("Quien tenga el enlace de «" + e.para + "» deja de ver los materiales. Si después lo necesitan, creas otro.", { titulo: "Apagar el enlace", aceptar: "Apagar el enlace", peligro: true });
        if (!ok) return;
        const r = await window.sb.rpc("metropolitano_materiales_enlace_apagar", { p_token: e.token });
        if (r.error) { window.Avisos.avisar(r.error.message, { tipo: "error" }); return; }
        $("estado").textContent = "Enlace apagado.";
        pintarEnlaces();
      }, "Apagar el enlace de " + e.para));
      li.append(acc);
      ul.append(li);
    });
  }
  async function crearEnlace(ev) {
    ev.preventDefault();
    const { error } = await window.sb.rpc("metropolitano_materiales_enlace_crear", { p_para: $("enlace-para").value });
    if (error) { window.Avisos.avisar(error.message, { tipo: "error" }); return; }
    $("enlace-para").value = "";
    $("estado").textContent = "Enlace creado: cópialo y mándalo.";
    pintarEnlaces();
  }

  /* ===================== Las listas: lo que lleva el equipo, la limpieza y Fair Play ===================== */
  /* Una sola tabla (metropolitano_equipo_checklist) con su columna «lista», y un
     solo código para pintarlas: marcar, quitar, las observaciones y los
     permisos son los mismos. Cada lista tiene sus elementos en la página. */
  const LISTAS = {
    equipo: { cuenta: "checklist-cuenta", lista: "checklist-lista", form: "form-checklist", nombre: "chk-nombre", cantidad: "chk-cantidad", cual: "la lista del equipo" },
    limpieza: { cuenta: "limpieza-cuenta", lista: "limpieza-lista", form: "form-limpieza", nombre: "limp-nombre", cantidad: "limp-cantidad", cual: "la lista de limpieza" },
    fair_play: { cuenta: "fair-play-cuenta", lista: "fair-play-lista", form: "form-fair-play", nombre: "fp-nombre", cantidad: "fp-cantidad", cual: "la lista de Fair Play" },
  };
  let checklist = [];
  const deLista = (l) => checklist.filter((i) => (i.lista || "equipo") === l);
  async function cargarChecklist() {
    const { data, error } = await window.sb.from("metropolitano_equipo_checklist").select("id,nombre,cantidad,listo,orden,lista,nota").order("orden", { ascending: true }).order("id", { ascending: true });
    if (error) throw error;
    checklist = data || [];
  }
  function pintarCuenta(l) {
    const items = deLista(l), hechas = items.filter((i) => i.listo).length;
    const texto = items.length ? hechas + " de " + items.length + (items.length === 1 ? " lista" : " listas") : "Todavía no hay nada en la lista.";
    // Es aria-live: solo se toca si cambió, para que el lector no la repita.
    if ($(LISTAS[l].cuenta).textContent !== texto) $(LISTAS[l].cuenta).textContent = texto;
  }
  function pintarChecklist() {
    Object.keys(LISTAS).forEach((l) => {
      const ul = $(LISTAS[l].lista); ul.textContent = "";
      deLista(l).forEach((it) => {
        const li = el("li", "mo-check");
        const cb = el("input", "mo-check-casilla"); cb.type = "checkbox"; cb.id = "chk-" + it.id; cb.checked = !!it.listo;
        const lab = el("label", "mo-check-texto"); lab.htmlFor = cb.id;
        lab.append(el("span", "mo-persona-nombre", it.nombre));
        if (it.cantidad) lab.append(el("span", "mo-det", " · " + it.cantidad));
        cb.addEventListener("change", () => marcarItem(it, cb));
        li.append(cb, lab);
        const obs = boton(it.nota ? "Cambiar la observación" : "Observación", null, () => anotarItem(it), (it.nota ? "Cambiar la observación de " : "Escribir una observación para ") + it.nombre);
        obs.id = "obs-" + it.id;   // su nombre cambia al anotar: el foco se busca por id
        li.append(obs);
        if (datos.edita) li.append(boton("Quitar", "mo-enlace mo-peligro", () => quitarItem(it), "Quitar " + it.nombre));
        if (it.nota) {
          const n = el("p", "mo-nota");
          n.append(el("span", "sr-only", "Observación: "), document.createTextNode(it.nota));
          li.append(n);
        }
        ul.append(li);
      });
      pintarCuenta(l);
    });
  }
  async function marcarItem(it, cb) {
    const listo = cb.checked;
    // Por la función: la usan el equipo y quien ayuda, y solo toca «listo».
    const r = await window.sb.rpc("metropolitano_materiales_marcar", { p_id: it.id, p_listo: listo });
    if (r.error) { cb.checked = !listo; window.Avisos.avisar("No se pudo marcar: " + r.error.message, { tipo: "error" }); return; }
    it.listo = listo;
    pintarCuenta(it.lista || "equipo");
    $("estado").textContent = (listo ? "Listo: " : "Pendiente: ") + "«" + it.nombre + "».";
  }
  /* Las observaciones: las escriben el equipo y quien ayuda; vacía, se borra. */
  async function anotarItem(it) {
    const txt = await window.Avisos.pedir("Lo que el resto tiene que saber de «" + it.nombre + "»: quién lo trae, dónde está, qué falta. Déjala vacía para borrarla.", { titulo: "Observación", etiqueta: "Observación (hasta 300 letras)", valor: it.nota || "", aceptar: "Guardar la observación" });
    if (txt === null) return;
    const nota = String(txt).trim();
    if (nota.length > 300) { window.Avisos.avisar("La observación va hasta 300 letras (tiene " + nota.length + ").", { tipo: "error" }); return; }
    const r = await window.sb.rpc("metropolitano_materiales_nota", { p_id: it.id, p_nota: nota });
    if (r.error) { window.Avisos.avisar("No se pudo guardar: " + r.error.message, { tipo: "error" }); return; }
    $("estado").textContent = nota ? "Observación guardada: «" + it.nombre + "»." : "Observación borrada: «" + it.nombre + "».";
    await refrescarChecklist();
  }
  async function quitarItem(it) {
    const ok = await window.Avisos.confirmar("«" + it.nombre + "» sale de " + LISTAS[it.lista || "equipo"].cual + ".", { titulo: "Quitar de la lista", aceptar: "Quitar «" + it.nombre + "»", peligro: true });
    if (!ok) return;
    const r = await window.sb.from("metropolitano_equipo_checklist").delete().eq("id", it.id);
    if (r.error) { window.Avisos.avisar("No se pudo quitar: " + r.error.message, { tipo: "error" }); return; }
    $("estado").textContent = "Quitado de la lista: «" + it.nombre + "».";
    await refrescarChecklist();
  }
  async function refrescarChecklist() {
    try { await cargarChecklist(); sinPerderElFoco(pintarChecklist); } catch (e) { /* la próxima vez */ }
  }
  async function agregarItem(l, ev) {
    ev.preventDefault();
    const L = LISTAS[l];
    const nombre = $(L.nombre).value.trim();
    const cantidad = $(L.cantidad).value.trim();
    if (!nombre) { $(L.nombre).focus(); return; }
    const orden = deLista(l).reduce((x, i) => Math.max(x, Number(i.orden) || 0), 0) + 10;
    const r = await window.sb.from("metropolitano_equipo_checklist").insert({ nombre, cantidad: cantidad || null, orden, lista: l });
    if (r.error) { window.Avisos.avisar("No se pudo agregar: " + r.error.message, { tipo: "error" }); return; }
    $(L.nombre).value = ""; $(L.cantidad).value = "";
    $("estado").textContent = "Agregado a " + L.cual + ": «" + nombre + "».";
    await refrescarChecklist();
    $(L.nombre).focus();
  }

  /* ===================== Quién ayuda con los materiales ===================== */
  const PAGINA = () => new URL("metropolitano-materiales.html", location.href).href;
  async function llamarUsuario(body) {
    const { data, error } = await window.sb.functions.invoke("metropolitano-materiales-usuario", { body });
    let msg = data && data.error;
    if (error && !msg) { try { msg = (await error.context.json()).error; } catch (e) { msg = error.message; } }
    if (msg || !data || !data.ok) { window.Avisos.avisar("No se pudo: " + (msg || "intenta de nuevo en un momento"), { tipo: "error" }); return null; }
    return data;
  }
  /* Usuario y contraseña se ven UNA vez: la base no la guarda en claro. */
  function mostrarDatos(d, nueva) {
    const caja = $("ayudante-datos"); caja.textContent = "";
    const texto = "Hola, " + String(d.nombre || "").split(" ")[0] + ". Para llevar la lista de materiales del Metropolitano 2026:\n"
      + "1. Entra a " + PAGINA() + "\n2. Usuario: " + d.usuario + "\n3. Contraseña: " + d.clave + "\n"
      + "La primera vez te pide cambiar la contraseña por una tuya.";
    caja.append(el("p", "mo-persona-nombre", (nueva ? "Usuario creado para " : "Contraseña nueva para ") + d.nombre + "."),
      el("p", "mo-persona-dato", "Dáselos ahora: la contraseña no se vuelve a ver. Si la pierde, toca «Nueva contraseña»."));
    const dl = el("dl", "mo-ayudante-dl");
    dl.append(el("dt", null, "Usuario"), el("dd", "mo-clave", d.usuario), el("dt", null, "Contraseña"), el("dd", "mo-clave", d.clave));
    caja.append(dl);
    const ta = el("textarea", "mo-caja mo-ayudante-texto"); ta.readOnly = true; ta.rows = 5; ta.value = texto; ta.id = "ayudante-texto";
    const lt = el("label", "sr-only", "Mensaje para mandarle"); lt.htmlFor = ta.id;
    caja.append(lt, ta, boton("Copiar el mensaje", null, async () => {
      try { await navigator.clipboard.writeText(texto); $("estado").textContent = "Mensaje copiado: pégalo en el WhatsApp."; }
      catch (x) { ta.focus(); ta.select(); $("estado").textContent = "Selecciónalo y cópialo con Ctrl+C."; }
    }));
    caja.classList.remove("hidden");
    caja.focus();
  }
  async function pintarAyudantes() {
    const ul = $("ayudantes"); ul.textContent = "";
    const { data, error } = await window.sb.rpc("metropolitano_materiales_ayudantes_ver");
    if (error) { ul.append(el("li", "mo-det", error.message)); return; }
    if (!(data || []).length) { ul.append(el("li", "mo-persona-dato", "Todavía nadie: crea el primer usuario abajo.")); return; }
    data.forEach((a) => {
      const li = el("li", "mo-ayudante");
      const quien = el("div");
      quien.append(el("p", "mo-persona-nombre", a.nombre),
        el("p", "mo-persona-dato", "Usuario: " + a.usuario + " · " + (a.entro ? "ya entró" : "todavía no ha entrado")));
      const acc = el("div", "mo-acciones");
      if (!/@/.test(a.usuario)) {
        acc.append(boton("Nueva contraseña", null, async (ev) => {
          const ok = await window.Avisos.confirmar("La contraseña de " + a.nombre + " deja de servir y se le pone una nueva, que ves una sola vez.", { titulo: "Nueva contraseña", aceptar: "Ponerle otra contraseña" });
          if (!ok) return;
          ev.target.disabled = true;
          const d = await llamarUsuario({ accion: "clave", persona_id: a.persona_id });
          ev.target.disabled = false;
          if (d) mostrarDatos(d, false);
        }, "Nueva contraseña para " + a.nombre));
      }
      acc.append(boton("Quitar", "mo-enlace mo-peligro", async () => {
        const ok = await window.Avisos.confirmar(a.nombre + " deja de ver los materiales y de marcar la lista. Su cuenta sigue existiendo: si vuelve a ayudar, la agregas otra vez.", { titulo: "Quitar a un ayudante", aceptar: "Quitar a " + a.nombre, peligro: true });
        if (!ok) return;
        const r = await window.sb.rpc("metropolitano_materiales_ayudante_quitar", { p_persona: a.persona_id });
        if (r.error) { window.Avisos.avisar(r.error.message, { tipo: "error" }); return; }
        $("estado").textContent = a.nombre + " ya no ayuda con los materiales.";
        pintarAyudantes();
      }, "Quitar a " + a.nombre));
      li.append(quien, acc);
      ul.append(li);
    });
  }
  async function crearAyudante(ev) {
    ev.preventDefault();
    const nombre = $("ayudante-nombre").value.replace(/\s+/g, " ").trim();
    if (nombre.split(" ").length < 2) { $("ayudante-msg").textContent = "Escribe el nombre y el apellido."; $("ayudante-nombre").focus(); return; }
    $("ayudante-msg").textContent = "";
    const b = $("ayudante-crear"); b.disabled = true; b.textContent = "Creando…";
    const d = await llamarUsuario({ accion: "crear", nombre });
    b.disabled = false; b.textContent = "Crear el usuario";
    if (!d) return;
    $("ayudante-nombre").value = "";
    mostrarDatos(d, true);
    pintarAyudantes();
  }

  /* Repintar borra y vuelve a hacer las filas: si el foco estaba en una (quien
     va con teclado o lector), se le devuelve al mismo control. */
  function sinPerderElFoco(pintarlo) {
    const a = document.activeElement;
    const enFila = a && a.closest && a.closest("#tabla, .mo-checklist");
    const id = enFila && a.id, nombre = enFila && a.getAttribute("aria-label");
    pintarlo();
    if (!enFila || document.contains(a)) return;
    const otra = id ? $(id) : nombre && [...document.querySelectorAll("#tabla button, .mo-checklist button")].find((b) => b.getAttribute("aria-label") === nombre);
    if (otra) otra.focus({ preventScroll: true });
  }
  async function refrescar() {
    try { const d = await cargar(); if (d) { datos = d; sinPerderElFoco(pintar); } } catch (e) { /* la próxima vez */ }
    await refrescarChecklist();
  }

  /* ===================== Al instante ===================== */
  /* Realtime solo avisa que algo cambió: se vuelve a leer todo por la vía de
     siempre. Los avisos seguidos se juntan en una lectura; con la pestaña
     escondida o un recuadro abierto, espera. */
  let espera = null, leyendo = false, pendiente = false;
  function avisado() {
    pendiente = true;
    if (!espera) espera = setTimeout(ponerseAlDia, 250);
  }
  async function ponerseAlDia() {
    espera = null;
    if (!pendiente || leyendo || document.hidden) return;
    if (document.querySelector("dialog[open]")) { espera = setTimeout(ponerseAlDia, 500); return; }
    pendiente = false; leyendo = true;
    try { await refrescar(); } finally { leyendo = false; }
    if (pendiente && !espera) espera = setTimeout(ponerseAlDia, 250);
  }
  function escuchar() {
    window.sb.channel("metropolitano-materiales")
      .on("postgres_changes", { event: "*", schema: "public", table: "metropolitano_materiales" }, avisado)
      .on("postgres_changes", { event: "*", schema: "public", table: "metropolitano_equipo_checklist" }, avisado)
      // Al conectarse (y al volver de un corte) se lee una vez: lo de en medio no llega.
      .subscribe((estado) => { if (estado === "SUBSCRIBED") avisado(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) avisado(); });
  }
  const escribiendo = () => !$("form-material").classList.contains("hidden") || [$("enlace-para"), $("ayudante-nombre")].includes(document.activeElement);

  async function iniciar() {
    const { data } = await window.sb.auth.getSession();
    if (!data.session) { window.location.href = "login.html?next=metropolitano-materiales.html"; return; }
    try { datos = await cargar(); } catch (e) { datos = null; }
    $("loading").classList.add("hidden");
    if (!datos) { $("denegado").classList.remove("hidden"); return; }
    $("app").classList.remove("hidden");
    pintar();
    await refrescarChecklist();
    if (!datos.edita) {
      // Quien ayuda: marca y anota; agregar y quitar es del equipo (y la base no lo deja).
      $("nuevo").classList.add("hidden");
      $("form-checklist").classList.add("hidden");
      $("form-limpieza").classList.add("hidden");
      $("form-fair-play").classList.add("hidden");
      ["checklist-ayuda", "limpieza-ayuda", "fair-play-ayuda"].forEach((id) => { $(id).textContent = "Marca lo que ya esté listo y deja en «Observación» lo que el resto tiene que saber. Agregar o quitar cosas de la lista lo hace el equipo organizador."; });
      // La barra de las páginas del Metropolitano le llevaría a candados: esta es la única suya.
      // La pone un script «defer»: puede no estar todavía.
      const sinBarra = () => { const barra = $("metro-paginas"); if (barra) barra.remove(); };
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sinBarra); else sinBarra();
    }
    Object.keys(LISTAS).forEach((l) => $(LISTAS[l].form).addEventListener("submit", (ev) => agregarItem(l, ev)));
    $("nuevo").addEventListener("click", () => ($("form-material").classList.contains("hidden") ? abrirForm(null) : cerrarForm()));
    $("mat-cancelar").addEventListener("click", cerrarForm);
    $("extra-nuevo").addEventListener("click", () => renglonExtra(null).focus());
    $("form-material").addEventListener("submit", guardar);
    document.querySelectorAll('input[name="mat-calculo"]').forEach((r) => r.addEventListener("change", mostrarCampos));
    if (datos.coordina) {
      $("compartir").classList.remove("hidden");
      $("form-enlace").addEventListener("submit", crearEnlace);
      pintarEnlaces();
      $("quien-ayuda").classList.remove("hidden");
      $("form-ayudante").addEventListener("submit", crearAyudante);
      pintarAyudantes();
    }
    escuchar();
    // De respaldo, y para los inscritos nuevos (esos no van por Realtime).
    setInterval(() => { if (!document.hidden && !escribiendo()) avisado(); }, 60000);
  }
  iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
