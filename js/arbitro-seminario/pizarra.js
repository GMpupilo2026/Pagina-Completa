/* La pizarra del seminario: trazos encima de la diapositiva.

   El instructor raya la lámina con el dedo, el lápiz o el ratón; los trazos
   se guardan en la sala (seminario_pizarra) y cada árbitro los ve llegar por
   el Realtime de la sala. El instructor puede darle la pizarra a UN árbitro
   (seminario_pizarra_permiso): ese agrega sus trazos de a uno
   (seminario_pizarra_trazo) y solo deshace los suyos. Ver «La pizarra del
   seminario» en docs/decisiones/permisos-y-roles.md.

   - Los puntos van de 0 a 1000 sobre la lámina (ancho y alto), así un trazo
     cae en el mismo lugar en cualquier pantalla.
   - En el celular la lámina se apila (otra forma), y un trazo hecho sobre la
     lámina 16:9 caería en otro lado. Por eso, mientras haya trazos o se esté
     dibujando, la lámina se arma con su ancho de proyector (ANCHO) y se
     achica con `zoom` hasta caber: se ve igual que en el proyector.
   - El grosor va en unidades de la lámina: se ve igual de grueso en el
     proyector y en el celular.
   - Solo se dibujan los colores de la lista: otro llega en rojo. */
(function () {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const COLORES = [
    { id: "rojo", nombre: "Rojo", c: "#dc2626" },
    { id: "azul", nombre: "Azul", c: "#1d4ed8" },
    { id: "verde", nombre: "Verde", c: "#15803d" },
    { id: "negro", nombre: "Negro", c: "#111827" },
    { id: "resaltador", nombre: "Resaltador amarillo", c: "#facc15", resalta: true },
  ];
  const GROSORES = [{ id: 3, nombre: "Fino" }, { id: 7, nombre: "Grueso" }];
  const MAX_TRAZOS = 400, MAX_PUNTOS = 400;
  // Bajo este ancho la lámina se apila (la regla @container de arbitro-seminario.css).
  const APILA = 600, ANCHO = 960;
  const colorDe = (id) => COLORES.find((x) => x.id === id) || COLORES[0];

  function trazosValidos(t) {
    return (Array.isArray(t) ? t : []).filter((x) => x && Array.isArray(x.p) && x.p.length)
      .map((x) => {
        const v = { c: colorDe(x.c).id, g: Number(x.g) > 0 && Number(x.g) <= 30 ? Number(x.g) : 3,
          p: x.p.filter((q) => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1])).slice(0, MAX_PUNTOS).map((q) => [Number(q[0]), Number(q[1])]) };
        if (typeof x.a === "string") v.a = x.a;
        return v;
      })
      .filter((x) => x.p.length);
  }

  function camino(tr, k) {
    const col = colorDe(tr.c);
    const path = document.createElementNS(NS, "path");
    const p = tr.p;
    let d = "M" + p[0][0] + " " + p[0][1];
    if (p.length === 1) d += " l0.1 0";
    for (let i = 1; i < p.length; i++) d += " L" + p[i][0] + " " + p[i][1];
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", col.c);
    path.setAttribute("stroke-width", String(Math.max(1, (col.resalta ? tr.g * 3 : tr.g) * k)));
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    path.setAttribute("vector-effect", "non-scaling-stroke");
    if (col.resalta) path.setAttribute("stroke-opacity", "0.45");
    return path;
  }

  /* La capa encima de una lámina (el .sem-l-marco). */
  function capa(marco) {
    const art = marco.closest(".sem-lamina") || marco;
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "sem-pizarra");
    svg.setAttribute("viewBox", "0 0 1000 1000");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    // Quien no ve la lámina sabe que hay algo dibujado encima.
    const dice = document.createElement("p");
    dice.className = "sem-sr";
    marco.append(svg, dice);
    // En el celular: el aviso de que la lámina se ve como en el proyector.
    const nota = document.createElement("p");
    nota.className = "sem-nota sem-pizarra-nota";
    nota.textContent = "Hay dibujos en la pizarra: la lámina se ve como en el proyector. Gira el celular o usa «⛶ Pantalla completa» para verla más grande.";
    nota.hidden = true;
    art.after(nota);
    let trazos = [], vivo = null, forzar = false;
    const caja = () => art.parentElement;
    // La lámina 16:9 en pequeño, o como viene, según haga falta.
    const ajustar = () => {
      const fijo = forzar || trazos.length > 0;
      const ancho = caja() ? caja().clientWidth : 0;
      const achicar = fijo && ancho > 0 && ancho <= APILA;
      art.classList.toggle("sem-l-fija", achicar);
      art.style.width = achicar ? ANCHO + "px" : "";
      art.style.zoom = achicar ? String(ancho / ANCHO) : "";
      nota.hidden = !achicar || forzar;
    };
    const dibujar = () => {
      // clientWidth no cuenta el zoom: el grosor queda en unidades de la lámina.
      const k = (svg.clientWidth || svg.getBoundingClientRect().width || 1000) / 1000;
      const nodos = trazos.map((t) => camino(t, k));
      if (vivo && vivo.p.length) nodos.push(camino(vivo, k));
      svg.replaceChildren(...nodos);
    };
    if (window.ResizeObserver) {
      new ResizeObserver(() => dibujar()).observe(svg);
      if (caja()) new ResizeObserver(() => ajustar()).observe(caja());
    }
    return {
      svg,
      pintar(t) {
        trazos = trazosValidos(t);
        const n = trazos.length;
        dice.textContent = n ? (n === 1 ? "Hay 1 trazo" : "Hay " + n + " trazos") + " dibujados en la pizarra sobre esta diapositiva." : "";
        ajustar();
        dibujar();
      },
      vivo(t) { vivo = t; dibujar(); },
      forzar(si) { forzar = !!si; ajustar(); dibujar(); },
    };
  }

  /* El editor: la barra y el dibujo con el puntero.
     - Instructor: opts.alCambiar(trazos) con la lista entera al terminar cada
       trazo, deshacer o borrar.
     - Árbitro (opts.yo): opts.alTrazo(trazo) por cada trazo y opts.alDeshacer()
       para quitar el último suyo; sin «Borrar todo». La barra sale solo con
       el permiso (permitir). */
  function editor(opts) {
    const deArbitro = !!opts.yo;
    let activa = false, permiso = !deArbitro, color = "rojo", grosor = 3, trazos = [], hoja = null, actual = null;
    const barra = document.createElement("div");
    barra.className = "sem-fila sem-pizarra-barra";
    barra.setAttribute("role", "toolbar");
    barra.setAttribute("aria-label", "Pizarra");
    const btn = (txt, clase, fn) => { const b = document.createElement("button"); b.type = "button"; b.className = clase; b.textContent = txt; b.addEventListener("click", fn); return b; };
    const prender = btn("✏️ Pizarra", "sem-btn sem-btn-sec", () => { activa = !activa; aplicar(); });
    const grupo = document.createElement("div");
    grupo.className = "sem-fila sem-pizarra-herr";
    const colores = COLORES.map((x) => {
      const b = btn("", "sem-pizarra-color", () => { color = x.id; aplicar(); });
      b.style.setProperty("--color", x.c);
      b.setAttribute("aria-label", x.nombre);
      b.title = x.nombre;
      return b;
    });
    const grosores = GROSORES.map((x) => btn(x.nombre, "sem-btn sem-btn-sec sem-btn-chico", () => { grosor = x.id; aplicar(); }));
    const mios = () => (deArbitro ? trazos.filter((t) => t.a === opts.yo) : trazos);
    const deshacer = btn(deArbitro ? "↶ Deshacer mi último trazo" : "↶ Deshacer", "sem-btn sem-btn-sec sem-btn-chico", () => {
      if (deArbitro) {
        const i = trazos.map((t) => t.a).lastIndexOf(opts.yo);
        if (i >= 0) trazos = trazos.slice(0, i).concat(trazos.slice(i + 1));
        repintar();
        opts.alDeshacer();
      } else { trazos = trazos.slice(0, -1); repintar(); opts.alCambiar(trazos); }
    });
    const borrar = btn("🗑️ Borrar todo", "sem-btn sem-btn-sec sem-btn-chico", () => { trazos = []; repintar(); opts.alCambiar(trazos); });
    grupo.append(...colores, ...grosores, deshacer);
    if (!deArbitro) grupo.append(borrar);
    barra.append(prender, grupo);

    function aplicar() {
      if (!permiso) activa = false;
      barra.hidden = !permiso;
      prender.setAttribute("aria-pressed", String(activa));
      prender.textContent = activa ? "✏️ Pizarra: dibujando" : "✏️ Pizarra";
      grupo.hidden = !activa;
      colores.forEach((b, i) => b.setAttribute("aria-pressed", String(COLORES[i].id === color)));
      grosores.forEach((b, i) => b.setAttribute("aria-pressed", String(GROSORES[i].id === grosor)));
      deshacer.disabled = !mios().length;
      borrar.disabled = !trazos.length;
      if (hoja) { hoja.svg.classList.toggle("sem-pizarra-activa", activa); hoja.forzar(activa); }
    }
    function repintar() { if (hoja) hoja.pintar(trazos); aplicar(); }
    const punto = (ev) => {
      const r = hoja.svg.getBoundingClientRect();
      return [Math.round(Math.min(1000, Math.max(0, (ev.clientX - r.left) * 1000 / r.width))),
        Math.round(Math.min(1000, Math.max(0, (ev.clientY - r.top) * 1000 / r.height)))];
    };
    function enganchar(svg) {
      svg.addEventListener("pointerdown", (ev) => {
        if (!activa || trazos.length >= MAX_TRAZOS) return;
        ev.preventDefault();
        try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* sin captura */ }
        actual = { c: color, g: grosor, p: [punto(ev)] };
        hoja.vivo(actual);
      });
      svg.addEventListener("pointermove", (ev) => {
        if (!actual) return;
        const q = punto(ev), u = actual.p[actual.p.length - 1];
        if (Math.abs(q[0] - u[0]) + Math.abs(q[1] - u[1]) < 4 || actual.p.length >= MAX_PUNTOS) return;
        actual.p.push(q);
        hoja.vivo(actual);
      });
      const soltar = () => {
        if (!actual) return;
        const t = actual;
        actual = null;
        if (deArbitro) t.a = opts.yo;
        trazos = trazos.concat([t]);
        hoja.vivo(null);
        repintar();
        if (deArbitro) opts.alTrazo({ c: t.c, g: t.g, p: t.p }); else opts.alCambiar(trazos);
      };
      svg.addEventListener("pointerup", soltar);
      svg.addEventListener("pointercancel", soltar);
    }
    aplicar();
    return {
      barra,
      // Cada vez que se pinta la diapositiva: la capa nueva y sus trazos.
      poner(marco, t) {
        hoja = capa(marco);
        enganchar(hoja.svg);
        trazos = trazosValidos(t);
        actual = null;
        repintar();
      },
      // Lo que llegó de la sala (lo de otro que dibuja), sin cortar un trazo a medias.
      actualizar(t) {
        if (actual) return;
        trazos = trazosValidos(t);
        repintar();
      },
      permitir(si) { permiso = !!si; aplicar(); },
      trazos: () => trazos,
    };
  }

  window.SeminarioPizarra = { capa, editor, COLORES, trazosValidos };
})();

/*! rev bfb5bbb0d2d82f9f */
