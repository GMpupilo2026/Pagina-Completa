/* La sala de control de las cámaras del Metropolitano 2026
 * (metropolitano-camaras.html): qué partidas, rondas y clasificación ve el
 * público junto con la transmisión, debajo del video de
 * metropolitano-en-vivo.html.
 *
 * Solo administración (la base lo exige: metropolitano_transmision_publico_poner()
 * contesta 42501 a cualquier otra cuenta); al equipo no se le muestra.
 *
 * Por torneo:
 *   - el enlace de la transmisión pública de Lichess (la que arma Pareo para
 *     DGT, ya con su retraso): «Revisar» trae las partidas de la ronda en
 *     curso (js/metropolitano-lichess.js) para elegir mesas;
 *   - qué mesas se ven: ninguna, todas o solo algunas (hasta 12), por NÚMERO
 *     DE MESA, así la elección sigue valiendo en la ronda siguiente;
 *   - qué rondas se publican (pareo y resultados de chess-results);
 *   - si se publica la clasificación.
 * «Publicar» manda todo junto y la base lo deja EXACTAMENTE así. El número de
 * chess-results de cada torneo lo pone esta página desde
 * MetropolitanoReglas.TORNEOS (su única copia): con él lee la Edge Function.
 *
 * Ver «Partidas, rondas y clasificación junto con las cámaras» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroCamarasPublico = (function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MAX_MESAS = 12;
  const R = () => window.MetropolitanoReglas;
  const torneos = () => Object.keys(R().TORNEOS).filter((t) => ["A", "B", "U14", "BLITZ"].includes(t));
  // Los clásicos dicen sus rondas en las reglas; del blitz no está el número: hasta 11.
  const cuantasRondas = (t) => (R().TORNEOS[t].clasico ? R().rondas(t).length : 11);
  const campos = {};   // t → { lichess, modo, mesas, lista, rondas: [input], clasif, nota }

  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  // «1, 2, 5» → [1, 2, 5] (sin repetir, en orden); null si algo no es una mesa.
  function leerMesas(texto) {
    const partes = String(texto || "").split(/[\s,;]+/).filter(Boolean);
    const out = [];
    for (const p of partes) {
      if (!/^\d{1,2}$/.test(p) || Number(p) < 1) return null;
      if (!out.includes(Number(p))) out.push(Number(p));
    }
    return out.sort((a, b) => a - b);
  }

  function tarjeta(t) {
    const info = R().TORNEOS[t];
    const caja = el("fieldset", "bg-brand-50 dark:bg-brand-950 rounded-xl p-3 space-y-3");
    caja.dataset.torneo = t;
    caja.append(el("legend", "font-semibold px-1", info.nombre));

    // Lichess
    const fila = el("div", "flex flex-wrap items-end gap-2");
    const etq = el("label", "block text-sm font-semibold w-full");
    etq.htmlFor = "pub-lichess-" + t;
    etq.textContent = "Enlace de la transmisión pública de Lichess (de Pareo para DGT)";
    const lichess = el("input", "flex-1 min-w-[16rem] bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
    lichess.id = "pub-lichess-" + t;
    lichess.type = "url";
    lichess.autocomplete = "off";
    lichess.placeholder = "https://lichess.org/broadcast/…";
    const revisar = el("button", "revisar bg-white dark:bg-brand-900 border border-brand-800 dark:border-brand-300 text-sm font-semibold px-3 py-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 disabled:opacity-60", "Revisar las partidas");
    revisar.type = "button";
    fila.append(etq, lichess, revisar);

    // Mesas
    const grupo = el("div", "space-y-2");
    grupo.setAttribute("role", "radiogroup");
    grupo.setAttribute("aria-label", "Qué partidas de " + info.nombre + " ve el público");
    grupo.append(el("p", "text-sm font-semibold", "Qué partidas ve el público"));
    const opciones = el("div", "flex flex-wrap gap-x-4 gap-y-1 text-sm");
    const radios = {};
    for (const [valor, texto] of [["ninguna", "Ninguna"], ["todas", "Todas las mesas"], ["estas", "Solo estas mesas"]]) {
      const l = el("label", "flex items-center gap-2 cursor-pointer");
      const r = el("input", "w-4 h-4 accent-brand-800");
      r.type = "radio";
      r.name = "pub-modo-" + t;
      r.value = valor;
      radios[valor] = r;
      l.append(r, document.createTextNode(texto));
      opciones.append(l);
    }
    const etqMesas = el("label", "block text-sm");
    etqMesas.htmlFor = "pub-mesas-" + t;
    etqMesas.textContent = "Mesas (separadas por comas, hasta " + MAX_MESAS + "; por ejemplo 1, 2, 5)";
    const mesas = el("input", "w-full sm:w-64 bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400");
    mesas.id = "pub-mesas-" + t;
    mesas.inputMode = "numeric";
    mesas.autocomplete = "off";
    const lista = el("ul", "grid sm:grid-cols-2 gap-1 text-sm");
    lista.setAttribute("aria-label", "Las partidas de la ronda en curso de " + info.nombre);
    const nota = el("p", "text-sm text-brand-700 dark:text-brand-200");
    nota.setAttribute("role", "status");
    grupo.append(opciones, etqMesas, mesas, nota, lista);

    // Rondas
    const rondasCaja = el("div", "space-y-1");
    rondasCaja.append(el("p", "text-sm font-semibold", "Qué rondas se publican (el pareo y los resultados de chess-results)"));
    const filaR = el("div", "flex flex-wrap items-center gap-x-3 gap-y-1 text-sm");
    const rondas = [];
    for (let n = 1; n <= cuantasRondas(t); n++) {
      const l = el("label", "flex items-center gap-1 cursor-pointer");
      const c = el("input", "w-4 h-4 accent-brand-800");
      c.type = "checkbox";
      c.value = String(n);
      c.className += " ronda";
      rondas.push(c);
      l.append(c, document.createTextNode("Ronda " + n));
      filaR.append(l);
    }
    const todas = el("button", "underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "Todas");
    todas.type = "button";
    todas.addEventListener("click", () => rondas.forEach((c) => { c.checked = true; }));
    const ninguna = el("button", "underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400", "Ninguna");
    ninguna.type = "button";
    ninguna.addEventListener("click", () => rondas.forEach((c) => { c.checked = false; }));
    filaR.append(todas, ninguna);
    rondasCaja.append(filaR);
    if (!info.clasico) rondasCaja.append(el("p", "text-sm text-brand-700 dark:text-brand-200", "Marca solo las rondas que tenga el blitz: una sin jugar no muestra nada."));

    // Clasificación
    const lc = el("label", "flex items-center gap-2 text-sm font-semibold cursor-pointer");
    const clasif = el("input", "clasif w-4 h-4 accent-brand-800");
    clasif.type = "checkbox";
    lc.append(clasif, document.createTextNode("Publicar la clasificación"));

    caja.append(fila, grupo, rondasCaja, lc);
    const c = { lichess, radios, mesas, lista, rondas, clasif, nota, revisar };
    campos[t] = c;

    const pintarModo = () => {
      const estas = radios.estas.checked;
      mesas.disabled = !estas;
      etqMesas.classList.toggle("opacity-60", !estas);
      lista.querySelectorAll("input").forEach((x) => { x.disabled = !estas; });
    };
    Object.values(radios).forEach((r) => r.addEventListener("change", pintarModo));
    mesas.addEventListener("input", () => marcarLista(t));
    revisar.addEventListener("click", () => revisarPartidas(t));
    c.pintarModo = pintarModo;
    return caja;
  }

  function marcarLista(t) {
    const c = campos[t];
    const elegidas = leerMesas(c.mesas.value) || [];
    c.lista.querySelectorAll("input").forEach((x) => { x.checked = elegidas.includes(Number(x.value)); });
  }

  async function revisarPartidas(t) {
    const c = campos[t];
    c.lista.textContent = "";
    if (!c.lichess.value.trim()) { c.nota.textContent = "Pega primero el enlace de la transmisión de Lichess."; return; }
    c.revisar.disabled = true;
    c.nota.textContent = "Preguntando a Lichess…";
    try {
      const tour = await window.MetroLichess.tourDe(c.lichess.value);
      const ronda = await window.MetroLichess.rondaActual(tour);
      if (!ronda) { c.nota.textContent = "Esa transmisión todavía no tiene rondas."; return; }
      const ps = await window.MetroLichess.partidas(ronda.id);
      c.nota.textContent = ps.length
        ? ronda.nombre + ": " + ps.length + (ps.length === 1 ? " partida." : " partidas.") + " Marca las que ve el público (o escribe sus mesas)."
        : ronda.nombre + ": todavía sin partidas. Puedes escribir las mesas igual.";
      for (const p of ps) {
        const li = el("li");
        const l = el("label", "flex items-center gap-2 cursor-pointer");
        const x = el("input", "w-4 h-4 accent-brand-800");
        x.type = "checkbox";
        x.value = String(p.mesa);
        x.addEventListener("change", () => {
          const actual = leerMesas(c.mesas.value) || [];
          const nuevo = x.checked ? actual.concat(p.mesa) : actual.filter((n) => n !== p.mesa);
          c.mesas.value = [...new Set(nuevo)].sort((a, b) => a - b).join(", ");
          c.radios.estas.checked = true;
          c.pintarModo();
        });
        l.append(x, document.createTextNode("Mesa " + p.mesa + " · " + p.blancas + " – " + p.negras + (p.resultado && p.resultado !== "*" ? " (" + p.resultado + ")" : "")));
        li.append(l);
        c.lista.append(li);
      }
      marcarLista(t);
      c.pintarModo();
    } catch (e) {
      c.nota.textContent = e.message || "No se pudo preguntar a Lichess.";
    } finally {
      c.revisar.disabled = false;
    }
  }

  function llenar(publico) {
    for (const t of torneos()) {
      const c = campos[t];
      const o = (publico && publico[t]) || {};
      c.lichess.value = o.lichess ? "https://lichess.org/broadcast/-/" + o.lichess : "";
      const modo = o.mesas === "todas" ? "todas" : Array.isArray(o.mesas) && o.mesas.length ? "estas" : "ninguna";
      c.radios[modo].checked = true;
      c.mesas.value = Array.isArray(o.mesas) ? o.mesas.join(", ") : "";
      const rs = Array.isArray(o.rondas) ? o.rondas : [];
      c.rondas.forEach((x) => { x.checked = rs.includes(Number(x.value)); });
      c.clasif.checked = o.clasificacion === true;
      c.pintarModo();
    }
  }

  // Lo que se manda: todo, de todos los torneos (la base lo deja exactamente así).
  async function armar() {
    const p = {};
    for (const t of torneos()) {
      const c = campos[t];
      const nombre = R().TORNEOS[t].nombre;
      const o = { chess: R().TORNEOS[t].chessResults };
      if (c.lichess.value.trim()) {
        try { o.lichess = await window.MetroLichess.tourDe(c.lichess.value); } catch (e) { throw new Error(nombre + ": " + e.message); }
      }
      if (c.radios.todas.checked) o.mesas = "todas";
      else if (c.radios.estas.checked) {
        const m = leerMesas(c.mesas.value);
        if (!m || !m.length) throw new Error(nombre + ": escribe las mesas con números separados por comas (por ejemplo 1, 2, 5).");
        if (m.length > MAX_MESAS) throw new Error(nombre + ": caben hasta " + MAX_MESAS + " mesas.");
        o.mesas = m;
      } else o.mesas = [];
      if (o.mesas !== "todas" && o.mesas.length === 0) { /* ninguna */ } else if (!o.lichess) throw new Error(nombre + ": para mostrar partidas falta el enlace de Lichess.");
      o.rondas = c.rondas.filter((x) => x.checked).map((x) => Number(x.value));
      o.clasificacion = c.clasif.checked;
      p[t] = o;
    }
    return p;
  }

  async function publicar(ev) {
    ev.preventDefault();
    const b = $("publico-guardar");
    const estado = $("publico-estado");
    b.disabled = true;
    estado.textContent = "Publicando…";
    try {
      const p = await armar();
      const { data, error } = await window.sb.rpc("metropolitano_transmision_publico_poner", { p });
      if (error) throw new Error(error.message);
      if (data && data.ok === false) throw new Error(data.error || "No se pudo.");
      llenar(p);
      estado.textContent = "Listo: la página de la transmisión ya lo muestra (las partidas, con el retraso de Lichess).";
    } catch (e) {
      estado.textContent = "";
      window.Avisos.avisar(e.message || "No se pudo publicar.", { tipo: "error" });
    } finally {
      b.disabled = false;
    }
  }

  async function iniciar() {
    if (!R() || !window.MetroLichess) return;
    const lugar = $("publico-torneos");
    for (const t of torneos()) lugar.append(tarjeta(t));
    $("publico").classList.remove("hidden");
    $("publico-form").addEventListener("submit", publicar);
    const { data, error } = await window.sb.rpc("metropolitano_transmision_publico");
    if (error) { $("publico-estado").textContent = "No se pudo leer lo que está publicado: " + error.message; llenar({}); return; }
    llenar(data || {});
  }

  return { iniciar, leerMesas };
})();

/*! rev bfb5bbb0d2d82f9f */
