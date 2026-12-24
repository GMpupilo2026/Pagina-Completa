/* Las llaves de las habitaciones del albergue del Metropolitano 2026, en la
 * mesa de la guarda (metropolitano-guarda.html): cada habitación dice si su
 * llave la tenemos nosotros, quién la tiene o si está sin anotar.
 *
 * Todo sale de la base (metropolitano_llaves_ver / _anotar / _recibir), con el
 * mismo permiso de la guarda. Cada cambio es un movimiento nuevo: quién la
 * tiene es el último, y los anteriores quedan de historial. Al anotar se manda
 * el último movimiento que se vio (p_visto): si otro celular anotó algo
 * mientras tanto, la base no deja pisarlo. Aquí NO sale quién duerme en cada
 * habitación: eso es de la página del albergue.
 *
 * Ver «Las llaves de las habitaciones» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const plano = window.MetroLectorQr.plano;
  const FOCO = "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
  const BOTON = "font-semibold px-3 py-2 rounded-lg text-sm " + FOCO;
  const CAMPO = "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 " + FOCO;
  const ROTULO = { nosotros: "La tenemos nosotros", persona: "La tiene alguien", nada: "Sin anotar" };
  let personas = () => [];
  let cuartos = [];
  let abierta = null;   // la habitación con el formulario «¿Quién se la lleva?» abierto

  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto !== undefined && texto !== null) e.textContent = texto;
    return e;
  }
  const ultimo = (c) => c.movimientos[0] || null;
  const estadoDe = (c) => { const m = ultimo(c); return !m ? "nada" : m.nosotros ? "nosotros" : "persona"; };
  const decir = (t) => { $("llaves-estado").textContent = t; };
  const cuando = (t) => window.HoraCR.fecha(t, { day: "numeric", month: "short" }) + ", " + window.HoraCR.hora(t);
  const etiqueta = (x) => x.codigo + " · " + x.nombre + " " + x.apellidos;
  function deQuien(m) {
    if (m.nosotros) return "la tenemos nosotros";
    const x = m.inscripcion && personas().find((p) => p.id === m.inscripcion);
    return "la tiene " + m.nombre + (x ? " (" + x.codigo + ")" : "");
  }

  /* ---------- leer ---------- */
  async function cargar() {
    const { data, error } = await window.sb.rpc("metropolitano_llaves_ver");
    if (error || !Array.isArray(data)) { decir("No se pudieron leer las llaves: " + ((error && error.message) || "sin respuesta")); return false; }
    cuartos = data;
    return true;
  }
  async function refrescar() {
    // Con un formulario abierto no se repinta: se borraría lo escrito.
    if ($("llaves").classList.contains("hidden") || abierta) return;
    if (await cargar() && !abierta) pintar();
  }

  /* ---------- anotar ---------- */
  async function anotar(cuarto, datos) {
    const c = cuartos.find((x) => x.cuarto === cuarto), m = ultimo(c);
    const { data, error } = await window.sb.rpc("metropolitano_llaves_anotar", {
      p_cuarto: cuarto, p_nosotros: datos.nosotros, p_inscripcion: datos.inscripcion || null,
      p_nombre: datos.nombre || null, p_nota: datos.nota || null, p_visto: m ? m.id : null });
    if (error || !data) { window.Avisos.avisar("No se pudo anotar: " + ((error && error.message) || "sin respuesta"), { tipo: "error" }); return false; }
    if (!data.ok) {
      window.Avisos.avisar(data.error, { tipo: "error" });
      if (data.cambio) { abierta = null; if (await cargar()) pintar(); }
      return false;
    }
    abierta = null;
    if (await cargar()) {
      pintar();
      const ahora = ultimo(cuartos.find((x) => x.cuarto === cuarto));
      if (ahora) decir("✓ Llave de la " + cuarto + ": " + deQuien(ahora) + ".");
    }
    enfocar(cuarto);
    return true;
  }
  function enfocar(cuarto) {
    const b = $("llaves-lista").querySelector('[data-llave="' + cuarto + '"] button');
    if (b) b.focus();
  }

  async function laTenemos(c, boton) {
    const antes = ultimo(c);
    boton.disabled = true;
    const ok = await anotar(c.cuarto, { nosotros: true });
    boton.disabled = false;
    if (ok && antes && !antes.nosotros) {
      window.Avisos.avisar("La llave de la " + c.cuarto + " la tenemos nosotros.", { deshacer: () => anotar(c.cuarto, { nosotros: false, inscripcion: antes.inscripcion, nombre: antes.nombre, nota: antes.nota }) });
    }
  }

  // Lo escrito, ¿es alguien inscrito? Por su código MET-… o por su nombre completo si no se repite.
  function reconocer(texto) {
    const met = /^\s*met[-\s]*0*(\d+)/i.exec(texto);
    if (met) return personas().find((x) => x.numero === Number(met[1])) || "sin-codigo";
    const iguales = personas().filter((x) => plano(x.nombre + " " + x.apellidos) === plano(texto));
    return iguales.length === 1 ? iguales[0] : null;
  }

  function formulario(c) {
    const f = el("form", "space-y-2 pt-2 w-full");
    f.noValidate = true;
    const lq = el("label", "block text-sm font-semibold", "¿Quién se lleva la llave de la " + c.cuarto + "? (nombre o código MET-…)");
    const quien = el("input", CAMPO); quien.id = "llave-quien"; quien.type = "text"; quien.maxLength = 120; quien.autocomplete = "off";
    quien.setAttribute("list", "llaves-personas"); lq.htmlFor = quien.id;
    const ln = el("label", "block text-sm font-semibold", "Nota (opcional)");
    const nota = el("input", CAMPO); nota.id = "llave-nota"; nota.type = "text"; nota.maxLength = 300; nota.autocomplete = "off";
    nota.placeholder = "Por ejemplo: su teléfono, o si se llevó dos copias"; ln.htmlFor = nota.id;
    const fila = el("div", "flex flex-wrap gap-2");
    const ok = el("button", "bg-brand-800 hover:bg-brand-700 text-white " + BOTON, "🔑 Anotar que se la lleva"); ok.type = "submit";
    const no = el("button", "metro-boton border border-brand-300 dark:border-brand-600 " + BOTON, "Cancelar"); no.type = "button";
    no.addEventListener("click", () => { abierta = null; pintar(); enfocar(c.cuarto); });
    fila.append(ok, no);
    f.append(lq, quien, ln, nota, fila);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const texto = quien.value.trim();
      if (texto.length < 2) { window.Avisos.avisar("Escribe el nombre de quien se lleva la llave.", { tipo: "error" }); quien.focus(); return; }
      const x = reconocer(texto);
      if (x === "sin-codigo") { window.Avisos.avisar("Nadie tiene ese código: revísalo o escribe el nombre.", { tipo: "error" }); quien.focus(); return; }
      ok.disabled = true;
      await anotar(c.cuarto, { nosotros: false, inscripcion: x ? x.id : null, nombre: x ? null : texto, nota: nota.value.trim() });
      ok.disabled = false;
    });
    return f;
  }

  /* ---------- pintar ---------- */
  function fila(c) {
    const m = ultimo(c), est = estadoDe(c);
    const li = el("li", "bg-white dark:bg-brand-900 rounded-lg shadow px-3 py-2 text-sm" + (est === "persona" ? " ring-2 ring-accent-500" : ""));
    li.dataset.llave = c.cuarto; li.dataset.estado = est;
    const arriba = el("div", "flex flex-wrap items-center gap-2 justify-between");
    const texto = el("p", "min-w-0 break-words");
    texto.append(el("span", "font-bold", "Habitación " + c.cuarto), document.createTextNode(" · " + (m ? deQuien(m) + " · desde el " + cuando(m.anotado) + (m.nota ? " · " + m.nota : "") : "sin anotar")));
    const botones = el("div", "flex flex-wrap gap-2");
    if (est !== "nosotros") {
      const b = el("button", "bg-green-700 hover:bg-green-800 text-white " + BOTON, est === "persona" ? "La devolvió" : "La tenemos nosotros");
      b.type = "button"; b.dataset.nosotros = c.cuarto;
      b.setAttribute("aria-label", b.textContent + ": llave de la habitación " + c.cuarto);
      b.addEventListener("click", () => laTenemos(c, b));
      botones.append(b);
    }
    const b2 = el("button", "metro-boton border border-brand-300 dark:border-brand-600 " + BOTON, est === "persona" ? "La tiene otra persona" : est === "nosotros" ? "Se la lleva alguien" : "La tiene alguien");
    b2.type = "button"; b2.dataset.alguien = c.cuarto;
    b2.setAttribute("aria-expanded", String(abierta === c.cuarto));
    b2.setAttribute("aria-label", b2.textContent + ": llave de la habitación " + c.cuarto);
    b2.addEventListener("click", () => {
      abierta = abierta === c.cuarto ? null : c.cuarto; pintar();
      if (abierta) $("llave-quien").focus(); else enfocar(c.cuarto);
    });
    botones.append(b2);
    arriba.append(texto, botones);
    li.append(arriba);
    if (abierta === c.cuarto) li.append(formulario(c));
    if (c.movimientos.length > 1) {
      const d = el("details", "mt-1");
      d.append(el("summary", "cursor-pointer text-xs text-brand-600 dark:text-brand-300", "Antes"));
      const ol = el("ul", "text-xs mt-1 space-y-0.5");
      c.movimientos.slice(1).forEach((x) => ol.append(el("li", "", cuando(x.anotado) + " · " + deQuien(x).replace("la tiene ", "se la llevó ").replace("la tenemos nosotros", "la teníamos nosotros") + (x.nota ? " · " + x.nota : ""))));
      d.append(ol); li.append(d);
    }
    return li;
  }

  function pintar() {
    const cuantas = { nosotros: 0, persona: 0, nada: 0 };
    cuartos.forEach((c) => cuantas[estadoDe(c)]++);
    $("llaves-cuenta").textContent = ["nosotros", "persona", "nada"].map((k) => ROTULO[k] + ": " + cuantas[k]).join(" · ");
    const r = $("llaves-recibir");
    r.classList.toggle("hidden", !cuantas.nada);
    r.textContent = "Las " + cuantas.nada + " sin anotar las tenemos nosotros";
    const q = plano($("llaves-buscar").value.trim()), filtro = $("llaves-filtro").value;
    const vistas = cuartos.filter((c) => {
      const m = ultimo(c);
      return c.cuarto === abierta || ((!filtro || estadoDe(c) === filtro) && (!q || plano(c.cuarto + " " + (m ? deQuien(m) + " " + (m.nota || "") : "")).includes(q)));
    });
    const caja = $("llaves-lista"); caja.textContent = "";
    [...new Set(vistas.map((c) => c.piso))].forEach((piso) => {
      caja.append(el("h3", "font-semibold mt-3 mb-1.5", piso + ".º piso"));
      const ul = el("ul", "space-y-1.5");
      vistas.filter((c) => c.piso === piso).forEach((c) => ul.append(fila(c)));
      caja.append(ul);
    });
    if (!vistas.length) caja.append(el("p", "text-sm text-brand-600 dark:text-brand-300", "Ninguna llave coincide con eso."));
  }

  async function recibir() {
    const n = cuartos.filter((c) => estadoDe(c) === "nada").length;
    const ok = await window.Avisos.confirmar("Las " + n + " llaves que están sin anotar quedan como que las tenemos nosotros. Las que ya tienen a alguien no cambian.", { titulo: "Recibir las llaves", aceptar: "Sí, las tenemos", cancelar: "Todavía no" });
    if (!ok) return;
    const { data, error } = await window.sb.rpc("metropolitano_llaves_recibir");
    if (error || !data || !data.ok) { window.Avisos.avisar("No se pudo anotar: " + ((error && error.message) || (data && data.error) || "sin respuesta"), { tipo: "error" }); return; }
    if (await cargar()) { pintar(); decir("✓ Se anotaron " + data.cuantas + " llaves: las tenemos nosotros."); }
  }

  function iniciar(darPersonas) {
    personas = darPersonas;
    const lista = $("llaves-personas");
    personas().forEach((x) => { const o = el("option"); o.value = etiqueta(x); lista.append(o); });
    $("abrir-llaves").addEventListener("click", async () => {
      const abrir = $("llaves").classList.contains("hidden");
      $("llaves").classList.toggle("hidden", !abrir);
      $("abrir-llaves").setAttribute("aria-expanded", String(abrir));
      if (!abrir) { abierta = null; return; }
      decir("Cargando…");
      if (await cargar()) { decir(""); pintar(); }
    });
    $("llaves-buscar").addEventListener("input", pintar);
    $("llaves-filtro").addEventListener("change", pintar);
    $("llaves-recibir").addEventListener("click", recibir);
    setInterval(() => { if (!document.hidden) refrescar(); }, 20000);
  }
  window.MetroLlaves = { iniciar, refrescar };
})();

/*! rev bfb5bbb0d2d82f9f */
