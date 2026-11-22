/* ===== La historia del ajedrez (historia-ajedrez.html) =====
 *
 * Un resumen propio de la historia del ajedrez, ordenado como los cuatro tomos
 * de «Mis geniales predecesores» de Kasparov, con las 489 partidas del libro
 * (su numeración, solo las jugadas) para pasarlas en el tablero.
 *
 * - El contenido es material/historia-del-ajedrez/historia.json, que genera
 *   herramientas/historia-ajedrez/generar.js y está detrás del candado del
 *   worker: lo baja quien puede_bajar('historia-del-ajedrez') —administración,
 *   a quien se lo compartió administración (hoy el profe Oscar) y los alumnos a
 *   quienes se lo compartió su profe—. Sin permiso, el worker contesta 403 y
 *   la página lo dice; no hay nada que esconder en el navegador.
 * - «Compártela con tus alumnos» la ve quien tiene alumnos: los lista con
 *   alumnos_del_profesor_con_nombre() y marca a quiénes ya se les compartió
 *   con material_mis_alumnos(); compartir o quitar va por
 *   material_compartir_alumno(), que vuelve a comprobar todo en la base.
 * - El tablero es js/visor-linea.js: se recorre con botones, teclado, lector
 *   de pantalla y escribiendo («siguiente», «jugada 5»).
 *
 * Ver «La historia del ajedrez» en docs/decisiones/cursos-y-material.md.
 */
(function () {
  "use strict";

  const PRODUCTO = "historia-del-ajedrez";
  const RUTA = "material/historia-del-ajedrez/historia.json";
  const $ = (id) => document.getElementById(id);

  function el(tag, clase, texto) {
    const n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto != null) n.textContent = texto;
    return n;
  }

  /* ---------- Bajar el contenido, con la sesión de ahora ---------- */
  const renovar = (forzar) => (window.SesionCursos && SesionCursos.renovar ? SesionCursos.renovar(forzar) : Promise.resolve(null));
  async function bajar() {
    const pedir = (s) => fetch(RUTA, { credentials: "same-origin", cache: "no-cache",
      headers: s && s.access_token ? { Authorization: "Bearer " + s.access_token } : {} });
    let r = await pedir(await renovar());
    if (r.status === 401) {
      const nueva = await renovar(true);
      if (nueva) r = await pedir(nueva);
    }
    if (!r.ok) throw new Error(r.status === 403 ? "sin_acceso" : r.status === 401 ? "sin_sesion" : "error");
    return r.json();
  }

  /* ---------- El tablero: uno solo para toda la página ---------- */
  let visor = null;
  const caja = el("div", "historia-visor");
  caja.id = "historia-visor";
  const renglon = el("li", "historia-visor-renglon");
  const anchoGrande = window.matchMedia ? window.matchMedia("(min-width: 1024px)") : { matches: true };

  function nombrePartida(p) {
    return p.n + ". " + p.blancas + " – " + p.negras;
  }
  function detallePartida(p) {
    return [p.lugar, p.anio, p.resultado ? p.resultado.replace("1/2-1/2", "½–½").replace("-", "–") : null]
      .filter(Boolean).join(" · ");
  }

  function abrirPartida(p, tomo, boton) {
    // En la computadora el tablero queda fijo al costado; en el celular se
    // pone justo debajo de la partida elegida, para no tener que buscarlo.
    // En la lista va dentro de su propio <li>: un <div> suelto en un <ul> no
    // es una lista válida y el lector de pantalla cuenta mal los elementos.
    if (anchoGrande.matches) { $("historia-lado").appendChild(caja); renglon.remove(); }
    else { renglon.appendChild(caja); boton.closest("li").after(renglon); }
    caja.hidden = false;
    if (!visor) visor = VisorLinea.montar(caja, { nombre: "Tablero de la partida" });
    visor.cargar(p.jugadas.split(" "), {
      titulo: "Tomo " + tomo + " · partida " + nombrePartida(p) + " (" + detallePartida(p) + ")",
      desde: p.fen || null,
      en: 0,
    });
    document.querySelectorAll(".historia-partida[aria-pressed='true']").forEach((b) => b.setAttribute("aria-pressed", "false"));
    boton.setAttribute("aria-pressed", "true");
    if (!anchoGrande.matches) caja.scrollIntoView({ behavior: "smooth", block: "start" });
    visor.enfocar();
  }

  /* ---------- Pintar ---------- */
  function pintarCampeones(lista) {
    const ol = $("historia-campeones");
    ol.textContent = "";
    lista.forEach((c) => {
      const li = el("li", "historia-campeon");
      li.appendChild(el("span", "historia-campeon-n", c.n + "."));
      const t = el("span");
      t.appendChild(el("strong", "", c.nombre));
      t.appendChild(document.createTextNode(" — " + c.anos + " (" + c.pais + ")"));
      li.appendChild(t);
      ol.appendChild(li);
    });
  }

  function pintarIndice(datos) {
    const nav = $("historia-indice-lista");
    nav.textContent = "";
    const intro = el("li");
    const a0 = el("a", "historia-enlace", datos.introduccion.titulo);
    a0.href = "#introduccion";
    intro.appendChild(a0);
    nav.appendChild(intro);
    datos.tomos.forEach((t) => {
      const li = el("li", "mt-3");
      li.appendChild(el("p", "font-semibold text-brand-800 dark:text-brand-100", t.titulo + " (" + t.periodo + ")"));
      const ol = el("ol", "list-decimal pl-6 mt-1 space-y-1");
      t.capitulos.forEach((c) => {
        const it = el("li");
        const a = el("a", "historia-enlace", c.titulo);
        a.href = "#" + c.id;
        it.appendChild(a);
        ol.appendChild(it);
      });
      li.appendChild(ol);
      nav.appendChild(li);
    });
  }

  function pintarCapitulo(c, tomo) {
    const s = el("section", "historia-capitulo");
    s.id = c.id;
    s.setAttribute("aria-labelledby", c.id + "-titulo");
    const h = el("h3", "font-serif text-2xl font-bold text-brand-800 dark:text-white", c.titulo);
    h.id = c.id + "-titulo";
    s.appendChild(h);
    s.appendChild(el("p", "historia-figura", c.figura + " · " + c.periodo));
    c.resumen.forEach((p) => s.appendChild(el("p", "historia-parrafo", p)));

    const rec = el("div", "historia-recordar");
    rec.appendChild(el("p", "historia-recordar-titulo", "Para recordar"));
    const ul = el("ul", "list-disc pl-5 space-y-1");
    c.recordar.forEach((r) => ul.appendChild(el("li", "", r)));
    rec.appendChild(ul);
    s.appendChild(rec);

    const total = c.secciones.reduce((a, x) => a + x.partidas.length, 0);
    const det = el("details", "historia-partidas");
    const sum = el("summary", "historia-partidas-resumen", "Las partidas del capítulo (" + total + ")");
    det.appendChild(sum);
    c.secciones.forEach((sec) => {
      if (sec.titulo) det.appendChild(el("h4", "historia-seccion", sec.titulo));
      const ol = el("ul", "historia-lista");
      sec.partidas.forEach((p) => {
        const li = el("li");
        const b = el("button", "historia-partida");
        b.type = "button";
        b.setAttribute("aria-pressed", "false");
        b.appendChild(el("span", "historia-partida-nombre", nombrePartida(p)));
        b.appendChild(el("span", "historia-partida-detalle", detallePartida(p) + (p.fen ? " · desde una posición del libro" : "")));
        b.addEventListener("click", () => abrirPartida(p, tomo, b));
        li.appendChild(b);
        ol.appendChild(li);
      });
      det.appendChild(ol);
    });
    s.appendChild(det);
    return s;
  }

  function pintar(datos) {
    $("historia-fuente").textContent = datos.fuente;
    pintarCampeones(datos.campeones);
    pintarIndice(datos);
    const intro = $("introduccion");
    intro.querySelector("h2").textContent = datos.introduccion.titulo;
    const cuerpo = $("introduccion-texto");
    cuerpo.textContent = "";
    datos.introduccion.parrafos.forEach((p) => cuerpo.appendChild(el("p", "historia-parrafo", p)));

    const cont = $("historia-tomos");
    cont.textContent = "";
    datos.tomos.forEach((t) => {
      const sec = el("section", "historia-tomo");
      sec.setAttribute("aria-labelledby", "tomo-" + t.tomo);
      const h = el("h2", "font-serif text-3xl font-bold text-brand-800 dark:text-white", t.titulo);
      h.id = "tomo-" + t.tomo;
      sec.appendChild(h);
      sec.appendChild(el("p", "text-brand-500 dark:text-brand-300 text-sm mt-1", t.periodo + " · " + t.total + " partidas"));
      t.capitulos.forEach((c) => sec.appendChild(pintarCapitulo(c, t.tomo)));
      cont.appendChild(sec);
    });
    $("historia-cargando").hidden = true;
    $("historia-contenido").hidden = false;
  }

  /* ---------- Compártela con tus alumnos ---------- */
  async function pintarCompartir(session) {
    const caja = $("historia-compartir");
    let alumnos = [];
    try {
      const { data, error } = await sb.rpc("alumnos_del_profesor_con_nombre", { p_profesor: session.user.id });
      if (error) throw error;
      alumnos = data || [];
    } catch (e) { console.error(e); return; }
    if (!alumnos.length) return;

    let ya = new Map();
    async function cargarYa() {
      const { data, error } = await sb.rpc("material_mis_alumnos", { p_producto: PRODUCTO });
      if (error) throw error;
      ya = new Map((data || []).map((f) => [f.alumno_id, !!f.lo_di_yo]));
    }
    try { await cargarYa(); } catch (e) {
      console.error(e);
      caja.hidden = false;
      $("historia-compartir-estado").textContent = "No se pudo saber a quién ya se la compartiste. Recarga la página para intentar de nuevo.";
      return;
    }
    caja.hidden = false;
    const lista = $("historia-compartir-lista");
    const estado = $("historia-compartir-estado");
    const filtro = $("historia-compartir-filtro");

    function contar() {
      const n = alumnos.filter((a) => ya.has(a.id)).length;
      estado.textContent = n === 0 ? "Todavía no se la compartiste a ningún alumno."
        : n === 1 ? "La tiene 1 de tus " + alumnos.length + " alumnos."
          : "La tienen " + n + " de tus " + alumnos.length + " alumnos.";
    }

    function pintarLista() {
      const q = (filtro.value || "").trim().toLowerCase();
      lista.textContent = "";
      alumnos.filter((a) => !q || ((a.full_name || "") + " " + (a.grupo || "")).toLowerCase().includes(q)).forEach((a) => {
        const li = el("li", "historia-alumno");
        li.dataset.alumno = a.id;
        const nombre = el("span", "historia-alumno-nombre", a.full_name || a.email || "Sin nombre");
        if (a.grupo) nombre.appendChild(el("span", "historia-alumno-grupo", " · " + a.grupo));
        li.appendChild(nombre);
        const tiene = ya.has(a.id);
        const b = el("button", tiene ? "historia-boton-quitar" : "historia-boton-dar",
          tiene ? "Dejar de compartir" : "Compartir");
        b.type = "button";
        b.setAttribute("aria-label", (tiene ? "Dejar de compartir la historia del ajedrez con " : "Compartir la historia del ajedrez con ") + (a.full_name || "este alumno"));
        if (tiene && !ya.get(a.id)) {
          // Se la dio administración u otro profe: aquí no se le quita.
          b.disabled = true;
          b.textContent = "Ya la tiene";
          b.title = "Se la compartió administración u otro profesor";
        }
        b.addEventListener("click", async () => {
          b.disabled = true;
          const { error } = await sb.rpc("material_compartir_alumno", { p_producto: PRODUCTO, p_alumno: a.id, p_compartir: !tiene });
          if (error) {
            b.disabled = false;
            Avisos.avisar("No se pudo: " + (error.message || "inténtalo de nuevo."), { tipo: "error" });
            return;
          }
          try { await cargarYa(); } catch (e) { console.error(e); }
          pintarLista();
          contar();
          const nuevo = lista.querySelector('li[data-alumno="' + a.id + '"] button');
          if (nuevo && !nuevo.disabled) nuevo.focus();
        });
        li.appendChild(b);
        lista.appendChild(li);
      });
      if (!lista.children.length) lista.appendChild(el("li", "text-sm text-brand-500 dark:text-brand-300", "Ningún alumno coincide con la búsqueda."));
    }

    $("historia-compartir-todos").addEventListener("click", async (ev) => {
      const faltan = alumnos.filter((a) => !ya.has(a.id));
      if (!faltan.length) { Avisos.avisar("Todos tus alumnos ya la tienen."); return; }
      const ok = await Avisos.confirmar("¿Compartir «La historia del ajedrez» con tus " + faltan.length + " alumnos que todavía no la tienen?", { titulo: "Compartir con tus alumnos", aceptar: "Compartir con " + faltan.length });
      if (!ok) return;
      ev.currentTarget.disabled = true;
      let fallos = 0;
      for (const a of faltan) {
        const { error } = await sb.rpc("material_compartir_alumno", { p_producto: PRODUCTO, p_alumno: a.id, p_compartir: true });
        if (error) fallos++;
      }
      try { await cargarYa(); } catch (e) { console.error(e); }
      pintarLista();
      contar();
      $("historia-compartir-todos").disabled = false;
      if (fallos) Avisos.avisar("No se pudo compartir con " + fallos + (fallos === 1 ? " alumno." : " alumnos."), { tipo: "error" });
    });
    filtro.addEventListener("input", pintarLista);
    pintarLista();
    contar();
  }

  /* ---------- Arranque ---------- */
  async function iniciar() {
    let session = null;
    try { ({ data: { session } } = await sb.auth.getSession()); } catch (e) { console.error(e); }
    try {
      const datos = await bajar();
      pintar(datos);
    } catch (e) {
      $("historia-cargando").hidden = true;
      const aviso = $("historia-sin-acceso");
      aviso.hidden = false;
      if (e.message !== "sin_acceso") {
        aviso.querySelector("p").textContent = e.message === "sin_sesion"
          ? "Tu sesión venció. Vuelve a iniciar sesión para leer la historia del ajedrez."
          : "No se pudo cargar el contenido. Revisa tu conexión y recarga la página.";
      }
      return;
    }
    if (session) pintarCompartir(session);
    try {
      const { data } = await sb.rpc("soy_admin");
      if (data === true) $("historia-admin").hidden = false;
    } catch (e) { /* sin el aviso de administración no pasa nada */ }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
