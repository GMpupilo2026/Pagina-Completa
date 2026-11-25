/* La clasificación de un torneo de «Torneos en Pareo Integral» para
   incrustar en la página de un club o una federación (un <iframe>).

   La página la arma el worker (/incrustar/<id>; ver worker.js): trae el
   torneo ya leído, como JSON que no se ejecuta, y se vuelve a pedir sola cada
   minuto (meta refresh), así que acá no se habla con ningún servidor. La
   clasificación se calcula con los mismos módulos de Pareo Integral
   (js/pareo/), como en torneos-pareo.html.

   En la dirección:  ?ver=ronda    las mesas de la última ronda en vez de la
                                   clasificación (solo individuales);
                     ?n=<1..200>   cuántos puestos (10 si no se dice);
                     ?tema=oscuro  fondo oscuro.

   /incrustar/evento/<id> trae en vez de un torneo todos los de su evento
   ({ancla, visitas, torneos}): van en pestañas (?t=<id>), y abajo el total
   de visitas de todos los sitios que muestran la página.

   Ver «La clasificación para incrustar en otra página» y «Los resultados de
   un evento en dos sitios, con las visitas juntas» en
   docs/decisiones/juegos-y-torneos.md. */
(function () {
  "use strict";
  const E = window.PareoEquipos;
  const V = window.PareoEvento;
  const T = window.PareoTorneo;
  const SITIO = "https://ajedrez-integral.com";
  const RESULTADO = { "1-0": "1 – 0", "0-1": "0 – 1", "=": "½ – ½", "+-": "+ – −", "-+": "− – +", "--": "− – −" };

  function el(tag, attrs, ...hijos) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "texto") n.textContent = v;
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const h of hijos.flat()) if (h != null) n.append(h.nodeType ? h : document.createTextNode(String(h)));
    return n;
  }
  const puntosTexto = (x) => {
    const n = Math.floor(x), m = x - n;
    return (n || !m ? String(n) : "") + (Math.abs(m - 0.5) < 1e-9 ? "½" : "");
  };
  const nombreDe = (t, id) => ((t.jugadores.find((j) => j.id === id) || {}).nombre || "?");

  const caja = document.getElementById("pi-inc");
  let datos;
  try { datos = JSON.parse(document.getElementById("pi-inc-datos").textContent); } catch (e) { datos = null; }
  if (!caja || !datos) return;
  const p = new URLSearchParams(location.search);
  const cuantos = Math.max(1, Math.min(200, Math.floor(Number(p.get("n"))) || 10));

  // Un torneo: la clasificación (o las mesas de la última ronda) y el enlace.
  // Con `titulo` falso no pone su nombre como título (en el evento ya lo dice
  // la pestaña).
  function pintarTorneo(fila, titulo) {
    const t = fila.datos;
    const ronda = p.get("ver") === "ronda" && !E.esDeEquipos(t);
    const k = V.rondasCompletas(t);
    const total = t.sistema === "todos" ? T.rondasTodos(t) : Number(t.rondasTotales) || 0;
    const completo = SITIO + "/torneos-pareo.html#t=" + encodeURIComponent(fila.id);
    const partes = [];
    if (titulo) partes.push(el("h1", { texto: fila.nombre }));
    const sub = [titulo && fila.evento && fila.evento !== fila.nombre ? fila.evento : "", titulo ? t.ciudad || fila.lugar || "" : "",
      !t.rondas.length ? "Próximamente" : "Ronda " + t.rondas.length + (total ? " de " + total : "")].filter(Boolean).join(" · ");
    partes.push(el(titulo ? "p" : "h2", { class: "sub", texto: titulo ? sub : fila.nombre + " · " + sub }));

    if (ronda) {
      const r = t.rondas.length - 1;
      if (r < 0) partes.push(el("p", { class: "nota", texto: "Todavía no hay rondas emparejadas." }));
      else {
        const filas = t.rondas[r].mesas.map((m, i) => el("tr", {},
          el("td", { class: "num", texto: V.mesaFisica(t, i) }),
          el("td", { texto: nombreDe(t, m.b) }),
          el("td", { class: "num", texto: m.n == null ? "Libre" : m.r ? RESULTADO[m.r] || m.r : "jugando" }),
          el("td", { texto: m.n == null ? "" : nombreDe(t, m.n) })));
        partes.push(el("table", { id: "pi-inc-tabla" },
          el("caption", { texto: "Ronda " + (r + 1) }),
          el("thead", {}, el("tr", {}, el("th", { class: "num", scope: "col", texto: "Mesa" }), el("th", { scope: "col", texto: "Blancas" }),
            el("th", { class: "num", scope: "col", texto: "Resultado" }), el("th", { scope: "col", texto: "Negras" }))),
          el("tbody", {}, filas)));
      }
    } else if (!k) {
      partes.push(el("p", { class: "nota", texto: "Todavía no hay una ronda completa." }));
    } else {
      const filas = V.aplicarDesempate(t, E.clasificacion(Object.assign({}, t, { rondas: t.rondas.slice(0, k) }), t.desempates));
      partes.push(el("table", { id: "pi-inc-tabla" },
        el("caption", { texto: "Clasificación tras la ronda " + k + (k < total ? " (provisional)" : "") }),
        el("thead", {}, el("tr", {}, el("th", { class: "num", scope: "col", texto: "Puesto" }), el("th", { scope: "col", texto: "Nombre" }),
          el("th", { class: "num", scope: "col", texto: "Pts" }))),
        el("tbody", {}, filas.slice(0, cuantos).map((f) => {
          const j = t.jugadores.find((x) => x.id === f.id) || {};
          return el("tr", { "data-id": f.id },
            el("td", { class: "num", texto: f.puesto }),
            el("td", {}, j.nombre + (j.titulo ? " (" + j.titulo + ")" : ""), j.institucion && !E.esDeEquipos(t) ? el("span", { class: "inst", texto: j.institucion }) : null),
            el("td", { class: "num fuerte", texto: puntosTexto(f.puntos) }));
        }))));
      if (filas.length > cuantos) partes.push(el("p", { class: "nota", texto: "Los primeros " + cuantos + " de " + filas.length + "." }));
    }
    partes.push(el("p", { class: "pie" },
      el("a", { href: completo, target: "_blank", rel: "noopener", texto: "Ver todo en Pareo Integral" }),
      el("span", { class: "oculto", texto: " (se abre en otra pestaña)" }),
      " · Se pone al día solo cada minuto."));
    return partes;
  }

  // ---- Un torneo solo (/incrustar/<id>): la fila tal cual ----
  if (!Array.isArray(datos.torneos)) {
    if (!datos.datos) return;
    caja.replaceChildren(...pintarTorneo(datos, true));
    return;
  }

  // ---- Un evento entero (/incrustar/evento/<id>): sus torneos en pestañas ----
  // Las pestañas son enlaces a la misma página con ?t=<id>: la página se
  // vuelve a pedir sola cada minuto y así se queda en la pestaña elegida.
  // Llevan &r=1 para que cambiar de pestaña no cuente como otra visita.
  const torneos = datos.torneos.filter((x) => x && x.datos);
  if (!torneos.length) return;
  const nombres = torneos.map((x) => String(x.nombre || ""));
  // Lo que comparten los nombres («Tacho Chess 2 (1er Ciclo)», «Tacho Chess 2
  // (2do Ciclo)»…) es el nombre del evento; lo demás, el de la pestaña.
  let comun = nombres.length > 1 ? nombres.reduce((a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(0, i); }) : "";
  comun = comun.replace(/[\s(–—-]+$/, "");
  if (comun.length < 4) comun = "";
  const etiqueta = (x) => {
    if (!comun) return x.nombre;
    const resto = String(x.nombre).slice(comun.length).replace(/^[\s(–—:-]+/, "").replace(/\)\s*$/, "").trim();
    return resto || x.nombre;
  };
  const elegido = torneos.find((x) => x.id === p.get("t")) || torneos.find((x) => x.id === datos.ancla) || torneos[0];
  const enlace = (cambios) => {
    const q = new URLSearchParams(location.search);
    for (const [k2, v] of Object.entries(cambios)) { if (v) q.set(k2, v); else q.delete(k2); }
    q.set("r", "1");
    return "?" + q.toString();
  };
  const partes = [];
  partes.push(el("h1", { texto: torneos[0].evento || comun || "Resultados en vivo" }));
  const lugar = elegido.datos.ciudad || elegido.lugar || "";
  if (lugar) partes.push(el("p", { class: "sub", texto: lugar }));
  if (torneos.length > 1) {
    partes.push(el("nav", { "aria-label": "Torneos del evento" },
      el("ul", { class: "pestanas" }, torneos.map((x) => el("li", {},
        el("a", { href: enlace({ t: x.id }), "aria-current": x === elegido ? "page" : null, texto: etiqueta(x) }))))));
  }
  if (!E.esDeEquipos(elegido.datos)) {
    const ver = p.get("ver") === "ronda" ? "ronda" : "";
    partes.push(el("nav", { "aria-label": "Qué mostrar" },
      el("ul", { class: "pestanas" },
        el("li", {}, el("a", { href: enlace({ t: elegido.id, ver: "" }), "aria-current": ver ? null : "page", texto: "Clasificación" })),
        el("li", {}, el("a", { href: enlace({ t: elegido.id, ver: "ronda" }), "aria-current": ver ? "page" : null, texto: "Mesas de la ronda" })))));
  }
  partes.push(...pintarTorneo(elegido, false));
  if (typeof datos.visitas === "number" && datos.visitas > 0) {
    const n = datos.visitas.toLocaleString("es-CR");
    partes.push(el("p", { class: "nota vistas", id: "pi-inc-visitas" },
      el("span", { "aria-hidden": "true", texto: "👁 " }),
      n + (datos.visitas === 1 ? " visita" : " visitas") + ", sumando todas las páginas que muestran estos resultados."));
  }
  caja.replaceChildren(...partes);
})();

/*! rev bfb5bbb0d2d82f9f */
