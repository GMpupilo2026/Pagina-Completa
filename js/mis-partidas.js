/* El código de mis-partidas.html: «Mis partidas».
 *
 * Las partidas de torneo de cada alumno que carga la academia, transcritas de
 * las planillas (public.partidas_alumno). El alumno las analiza y las comparte
 * con su profesor.
 *
 * - El análisis no vive acá: «Analizar» abre la partida en «Mis estudios»
 *   (entreno/mis-estudios.html), con sus variantes, comentarios y el motor. La
 *   primera vez la base crea el estudio con la partida como capítulo
 *   (partida_alumno_analizar) y deja el enlace; después lleva al mismo.
 * - Compartir es el «compartido» del estudio: una sola copia de ese permiso.
 * - Lo que se ve lo decide la RLS. El alumno, sus partidas y sus análisis. Su
 *   profe (?alumno=<id>), la lista de partidas y, de los análisis, solo los
 *   que el alumno compartió: un estudio sin compartir no le llega, y para él
 *   esa partida «todavía no la compartió». Quien da clase, sin ?alumno=: lo
 *   que le compartieron sus alumnos.
 * - Todo lo que escribe una persona (nombres, el torneo) va por textContent.
 *
 * Ver «Mis partidas» en docs/decisiones/entrenamiento.md.
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const ES_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const COLUMNAS = "id, alumno_id, torneo, fecha, ronda, mesa, color, blancas, negras, resultado, pgn, nota, estudio_id, estudios(id, compartido, created_at, updated_at)";
  let yo = null, alumno = null, propio = true, docente = false;

  function el(tag, clases, texto) {
    const n = document.createElement(tag);
    if (clases) n.className = clases;
    if (texto != null) n.textContent = texto;
    return n;
  }
  // «Apellidos, Nombre» → «Nombre Apellidos»
  const nombreLindo = (n) => { const p = String(n || "").split(","); return p.length === 2 ? p[1].trim() + " " + p[0].trim() : String(n || ""); };
  // Un día de calendario no se lee con new Date("AAAA-MM-DD"): se corre un día en Costa Rica.
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const dia = (f) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(f || "")); return m ? +m[3] + " de " + MESES[+m[2] - 1] + " de " + m[1] : ""; };

  // Cómo le fue a quien es dueño de la partida.
  function comoLeFue(f) {
    if (f.resultado === "1/2-1/2") return "Tablas";
    if (f.resultado === "*") return "Sin resultado";
    return (f.resultado === "1-0") === (f.color === "w") ? "Ganaste" : "Perdiste";
  }
  function comoLeFueAjeno(f) {
    if (f.resultado === "1/2-1/2") return "Tablas";
    if (f.resultado === "*") return "Sin resultado";
    return (f.resultado === "1-0") === (f.color === "w") ? "Ganó" : "Perdió";
  }

  // El estado del análisis, en palabras (el color nunca va solo).
  function estadoDe(f) {
    const e = f.estudios;
    if (propio) {
      if (!f.estudio_id || !e) return { clave: "sin", texto: "Sin analizar" };
      if (e.compartido) return { clave: "compartida", texto: "Compartida con tu profe" };
      return e.updated_at && e.created_at && e.updated_at !== e.created_at
        ? { clave: "analisis", texto: "En análisis · solo la ves tú" }
        : { clave: "abierta", texto: "Abierta, sin análisis todavía · solo la ves tú" };
    }
    return e && e.compartido ? { clave: "compartida", texto: "Compartió su análisis" } : { clave: "sin", texto: "Todavía no la compartió" };
  }
  const CHIP = {
    sin: "bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-100",
    abierta: "bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-brand-100",
    analisis: "bg-accent-100 text-brand-900 dark:bg-accent-900 dark:text-white",
    compartida: "bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-50",
  };
  const BOTON = "rounded-xl px-4 py-2 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 focus-visible:ring-offset-2 ";
  const BOTON_1 = BOTON + "bg-accent-500 text-brand-900 hover:bg-accent-400";
  const BOTON_2 = BOTON + "bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 text-brand-800 dark:text-white hover:bg-brand-50 dark:hover:bg-brand-800";

  function bajarPgn(f) {
    const blob = new Blob([f.pgn], { type: "application/x-chess-pgn" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = ("ronda-" + (f.ronda || "") + "-" + nombreLindo(f.blancas) + "-" + nombreLindo(f.negras)).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".pgn";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function analizar(f, boton) {
    boton.disabled = true;
    let id = f.estudio_id && f.estudios ? f.estudio_id : null;
    if (!id) {
      const { data, error } = await sb.rpc("partida_alumno_analizar", { p_partida: f.id });
      if (error || !data) {
        boton.disabled = false;
        const m = String((error && error.message) || "");
        Avisos.avisar(/acceso/i.test(m) ? "No se pudo abrir: revisa que tu acceso a la Academia esté al día."
          : /100 estudios/.test(m) ? "Ya tienes 100 estudios en «Mis estudios». Borra alguno para poder analizar esta partida."
          : "No se pudo abrir la partida para analizarla. Revisa tu conexión y vuelve a intentarlo.", { tipo: "error" });
        return;
      }
      id = data;
    }
    location.href = "entreno/mis-estudios.html?id=" + encodeURIComponent(id);
  }

  async function compartir(f, valor, boton) {
    boton.disabled = true;
    // Se vuelve a leer: es la base la que dice si quedó compartida.
    const { data, error } = await sb.from("estudios").update({ compartido: valor }).eq("id", f.estudio_id).select("id, compartido, created_at, updated_at").maybeSingle();
    boton.disabled = false;
    if (error || !data) {
      Avisos.avisar("No se pudo " + (valor ? "compartir" : "dejar de compartir") + " la partida. Revisa tu conexión y que tu acceso esté al día.", { tipo: "error" });
      return;
    }
    f.estudios = data;
    const vieja = document.getElementById("partida-" + f.id);
    const nueva = tarjeta(f, vieja && vieja.dataset.conNombre);
    if (vieja) vieja.replaceWith(nueva);
    const b = nueva.querySelector("[data-accion='compartir']");
    if (b) b.focus();
    Avisos.avisar(data.compartido ? "Listo: tu profe ya puede ver tu análisis de esta partida." : "Listo: esta partida vuelve a verla solo tú.", { tipo: "ok" });
  }

  function tarjeta(f, conNombre) {
    const li = el("li", "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-5");
    li.id = "partida-" + f.id;
    if (conNombre) li.dataset.conNombre = conNombre;
    const rival = nombreLindo(f.color === "w" ? f.negras : f.blancas);
    const h = el("h3", "font-semibold text-brand-800 dark:text-white", (f.ronda ? "Ronda " + f.ronda + " · " : "") + (conNombre ? conNombre + " contra " + rival : "contra " + rival));
    li.appendChild(h);
    li.appendChild(el("p", "text-sm text-brand-600 dark:text-brand-200 mt-1",
      "Con " + (f.color === "w" ? "blancas" : "negras") + " · " + (propio ? comoLeFue(f) : comoLeFueAjeno(f)) + " (" + f.resultado.replace("1/2-1/2", "½-½") + ")" + (conNombre ? " · " + f.torneo : "")));
    const est = estadoDe(f);
    const chip = el("p", "inline-block mt-3 rounded-full px-3 py-1 text-xs font-semibold " + CHIP[est.clave], est.texto);
    chip.dataset.estado = est.clave;
    li.appendChild(chip);
    if (f.nota) li.appendChild(el("p", "text-xs text-brand-600 dark:text-brand-200 mt-2", f.nota));
    const acciones = el("div", "flex flex-wrap gap-2 mt-4");
    if (propio) {
      const b = el("button", BOTON_1, est.clave === "sin" ? "Analizar esta partida" : "Seguir con el análisis");
      b.type = "button";
      b.dataset.accion = "analizar";
      b.addEventListener("click", () => analizar(f, b));
      acciones.appendChild(b);
      if (f.estudio_id && f.estudios) {
        const c = el("button", BOTON_2, f.estudios.compartido ? "Dejar de compartirla" : "Compartirla con mi profe");
        c.type = "button";
        c.dataset.accion = "compartir";
        c.addEventListener("click", () => compartir(f, !f.estudios.compartido, c));
        acciones.appendChild(c);
      }
    } else if (f.estudios && f.estudios.compartido) {
      const a = el("a", BOTON_1 + " inline-block", "Ver su análisis");
      a.href = "entreno/mis-estudios.html?id=" + encodeURIComponent(f.estudio_id) + "&alumno=" + encodeURIComponent(f.alumno_id);
      acciones.appendChild(a);
    }
    const p = el("button", BOTON_2, "Bajar el PGN");
    p.type = "button";
    p.dataset.accion = "pgn";
    p.addEventListener("click", () => bajarPgn(f));
    acciones.appendChild(p);
    li.appendChild(acciones);
    return li;
  }

  // Las partidas de un alumno, agrupadas por torneo.
  async function cargarDeAlumno() {
    const { data, error } = await sb.from("partidas_alumno").select(COLUMNAS)
      .eq("alumno_id", alumno).order("fecha", { ascending: false }).order("ronda", { ascending: true }).range(0, 499);
    const lista = $("mp-lista");
    lista.replaceChildren();
    if (error) { $("mp-estado").textContent = "No se pudieron leer las partidas. Revisa tu conexión y vuelve a intentarlo."; return; }
    const filas = data || [];
    if (!filas.length) {
      $("mp-estado").textContent = propio
        ? "Todavía no hay partidas tuyas acá. Aparecen cuando tu academia sube las de un torneo que jugaste."
        : "Todavía no hay partidas de torneo cargadas para esta cuenta.";
      return;
    }
    $("mp-estado").textContent = "";
    $("mp-estado").hidden = true;
    const hechas = filas.filter((f) => f.estudios && f.estudios.compartido).length;
    $("mp-cuenta").textContent = (filas.length === 1 ? "1 partida" : filas.length + " partidas") + " · " + hechas + (hechas === 1 ? " compartida" : " compartidas");
    const grupos = [];
    filas.forEach((f) => {
      let g = grupos.find((x) => x.torneo === f.torneo && x.fecha === f.fecha);
      if (!g) { g = { torneo: f.torneo, fecha: f.fecha, filas: [] }; grupos.push(g); }
      g.filas.push(f);
    });
    grupos.forEach((g) => {
      const sec = el("section", "mb-8");
      sec.appendChild(el("h2", "font-serif text-xl font-bold text-brand-800 dark:text-white", g.torneo));
      sec.appendChild(el("p", "text-sm text-brand-500 dark:text-brand-300 mb-3", dia(g.fecha)));
      const ul = el("ul", "grid gap-4 sm:grid-cols-2 list-none p-0");
      g.filas.forEach((f) => ul.appendChild(tarjeta(f)));
      sec.appendChild(ul);
      lista.appendChild(sec);
    });
  }

  // Quien da clase, sin elegir alumno: lo que le compartieron.
  async function cargarCompartidas() {
    const { data, error } = await sb.from("partidas_alumno").select(COLUMNAS.replace("estudios(", "estudios!inner("))
      .eq("estudios.compartido", true).neq("alumno_id", yo).order("fecha", { ascending: false }).order("ronda", { ascending: true }).range(0, 199);
    const lista = $("mp-lista");
    lista.replaceChildren();
    if (error) { $("mp-estado").textContent = "No se pudieron leer las partidas. Revisa tu conexión y vuelve a intentarlo."; return; }
    const filas = (data || []).filter((f) => f.estudios && f.estudios.compartido);
    if (!filas.length) { $("mp-estado").textContent = "Todavía nadie te compartió el análisis de una partida. Para ver las partidas de un alumno, entra por su informe («Sus partidas»)."; return; }
    $("mp-estado").hidden = true;
    $("mp-cuenta").textContent = filas.length === 1 ? "1 análisis compartido" : filas.length + " análisis compartidos";
    const ids = [...new Set(filas.map((f) => f.alumno_id))];
    const nombres = {};
    try {
      const { data: ps } = await sb.from("profiles").select("id, full_name").in("id", ids).range(0, ids.length - 1);
      (ps || []).forEach((p) => { nombres[p.id] = p.full_name; });
    } catch (e) { /* sin nombres, se sigue */ }
    const ul = el("ul", "grid gap-4 sm:grid-cols-2 list-none p-0");
    filas.forEach((f) => {
      const li = tarjeta(f, nombres[f.alumno_id] || nombreLindo(f.color === "w" ? f.blancas : f.negras));
      const a = el("a", "block text-sm mt-3 underline text-brand-700 dark:text-brand-100", "Todas sus partidas");
      a.href = "mis-partidas.html?alumno=" + encodeURIComponent(f.alumno_id);
      li.appendChild(a);
      ul.appendChild(li);
    });
    lista.appendChild(ul);
  }

  function titulo(texto) {
    $("mp-titulo").replaceChildren(document.createTextNode(texto + " "));
    const ic = el("span", null, "♟️");
    ic.setAttribute("aria-hidden", "true");
    $("mp-titulo").appendChild(ic);
    document.title = texto + " — Ajedrez Integral";
  }

  async function iniciar() {
    $("gate").classList.add("hidden");
    $("app").classList.remove("hidden");
    const pedido = params.get("alumno");
    alumno = pedido && ES_ID.test(pedido) ? pedido : yo;
    propio = alumno === yo;
    if (!propio) {
      let nombre = "tu alumno";
      try { const { data } = await sb.from("profiles").select("full_name").eq("id", alumno).maybeSingle(); if (data && data.full_name) nombre = data.full_name; } catch (e) { /* queda «tu alumno» */ }
      titulo("Las partidas de " + nombre);
      $("mp-intro").textContent = "Las partidas de torneo de " + nombre + ". De cada una ves si ya compartió su análisis; el análisis que todavía no compartió no se ve acá.";
      $("mp-estado").textContent = "Cargando sus partidas…";
      return cargarDeAlumno();
    }
    try {
      const { data } = await sb.from("profiles").select("role, is_admin").eq("id", yo).maybeSingle();
      docente = !!data && (data.role === "profesor" || !!data.is_admin);
    } catch (e) { docente = false; }
    // Quien da clase y además jugó (tiene partidas suyas) ve las suyas, con un enlace a lo que le compartieron.
    let mias = 0;
    if (docente && params.get("compartidas") === null) {
      try { const { count } = await sb.from("partidas_alumno").select("id", { count: "exact", head: true }).eq("alumno_id", yo); mias = count || 0; } catch (e) { mias = 0; }
    }
    if (docente && mias) {
      const a = el("a", "inline-block text-sm mb-4 underline text-brand-700 dark:text-brand-100", "Ver los análisis que te compartieron tus alumnos");
      a.href = "mis-partidas.html?compartidas=1";
      $("mp-intro").after(a);
    } else if (docente) {
      propio = false;
      titulo("Partidas de tus alumnos");
      $("mp-intro").textContent = "Los análisis de partidas de torneo que te compartieron. Las partidas de cada alumno, compartidas o no, están en su informe («Sus partidas»).";
      $("mp-estado").textContent = "Cargando lo que te compartieron…";
      return cargarCompartidas();
    }
    return cargarDeAlumno();
  }

  async function arrancar() {
    let sesion = null;
    try { const { data } = await sb.auth.getSession(); sesion = data && data.session; } catch (e) { sesion = null; }
    if (!sesion) {
      $("gate-checking").textContent = "Necesitas iniciar sesión para ver tus partidas. Redirigiendo a iniciar sesión…";
      location.href = "login.html?next=" + encodeURIComponent("mis-partidas.html" + location.search);
      return;
    }
    yo = sesion.user.id;
    iniciar();
  }

  arrancar();
})();

/*! rev bfb5bbb0d2d82f9f */
