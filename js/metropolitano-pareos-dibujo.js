/* Lo que comparten «Pareos y partidas» (metropolitano-pareos.html, pública) y
 * «Publicar pareos y partidas» (metropolitano-publicar.html, administración):
 * cómo se escribe un jugador y un resultado, y la ventana con el tablero de una
 * partida. Todo lo que viene de afuera va por textContent.
 *
 *   MetroPareos.el(tag, clase, texto)
 *   MetroPareos.pintarTorneo(nodo, t)      el color de sus bases (--mp-color)
 *   MetroPareos.resultado(texto)           «1 - 0» → «1 – 0»; "" si no hay
 *   MetroPareos.lado(jugador, "b" | "n")   nombre, título, federación y Elo
 *   MetroPareos.abrirPartida(partida, alCerrar)
 *
 * La partida: { id, torneo, ronda, mesa, blancas, negras, elo_blancas,
 * elo_negras, resultado, jugadas («e4 e5 Nf3», ya comprobadas), nota }.
 *
 * Ver «Pareos y partidas del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroPareos = (function () {
  "use strict";
  const R = window.MetropolitanoReglas;
  const ORDEN = ["A", "B", "U14", "BLITZ"];

  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto !== undefined && texto !== null) e.textContent = texto;
    return e;
  }

  function pintarTorneo(nodo, t) {
    nodo.dataset.torneo = t;
    nodo.style.setProperty("--mp-color", R.TORNEOS[t].color);
    return nodo;
  }

  // chess-results: «1 - 0», «½ - ½», «+ - -» (incomparecencia), «-» o vacío sin jugar.
  function resultado(texto) {
    const s = String(texto || "").replace(/\s+/g, " ").trim();
    if (!s || s === "*" || /^[-–]$/.test(s)) return "";
    if (s === "1/2-1/2") return "½ – ½";
    return s.replace(/^(\S+)\s*-\s*(\S+)$/, "$1 – $2");
  }

  function lado(j, color) {
    const caja = el("span", "mp-lado mp-" + (color === "b" ? "blancas" : "negras"));
    const nombre = el("span", "mp-nombre");
    const cuadro = el("span", "mp-color");
    cuadro.dataset.color = color;
    cuadro.setAttribute("aria-hidden", "true");
    nombre.append(cuadro, el("span", "sr-only", color === "b" ? "Blancas: " : "Negras: "));
    if (j.titulo) nombre.append(el("span", "mp-titulo", j.titulo), " ");
    nombre.append(j.nombre || "");
    caja.append(nombre);
    const datos = [j.fed, j.elo ? "Elo " + j.elo : ""].filter(Boolean).join(" · ");
    if (datos) caja.append(el("span", "mp-dato", datos));
    return caja;
  }

  const donde = (p) => R.TORNEOS[p.torneo].nombre + " · Ronda " + p.ronda + (p.mesa ? " · Mesa " + p.mesa : "");

  // El PGN para copiar. Las comillas y las barras se quitan de los nombres: cerrarían la etiqueta.
  function pgn(p) {
    const limpio = (x) => String(x == null ? "" : x).replace(/["\\\r\n]/g, "");
    const san = String(p.jugadas).split(" ");
    const cuerpo = san.map((s, i) => (i % 2 ? s : i / 2 + 1 + ". " + s)).join(" ") + " " + (p.resultado || "*");
    const tags = [["Event", "XLVII Torneo Internacional Metropolitano 2026, " + R.TORNEOS[p.torneo].nombre], ["Site", "San José, Costa Rica"],
      ["Date", "2026.12.??"], ["Round", p.ronda], ["White", p.blancas], ["Black", p.negras], ["Result", p.resultado || "*"]];
    const r = R.rondas(p.torneo).find((x) => x.numero === p.ronda) || (p.torneo === "BLITZ" ? R.rondas("BLITZ")[0] : null);
    if (r) tags[2][1] = r.inicio.slice(0, 10).replace(/-/g, ".");
    if (p.mesa) tags.push(["Board", p.mesa]);
    if (p.elo_blancas) tags.push(["WhiteElo", p.elo_blancas]);
    if (p.elo_negras) tags.push(["BlackElo", p.elo_negras]);
    return tags.map(([k, v]) => "[" + k + ' "' + limpio(v) + '"]').join("\n") + "\n\n" + cuerpo + "\n";
  }

  /* Pantalla completa, para proyectar los pareos o ver una partida en grande. La
     clase .mp-completa quita lo que sobra y usa todo el ancho; aparte se le pide
     la pantalla al navegador. Donde no la da (el iPhone), queda llenando la
     ventana. Se sale con el botón o con Escape. */
  const raiz = document.documentElement;
  const enCompleta = () => raiz.classList.contains("mp-completa");
  const botones = new Set();
  const nativa = () => document.fullscreenElement || document.webkitFullscreenElement;

  function ponerCompleta(si) {
    raiz.classList.toggle("mp-completa", si);
    botones.forEach((b) => { if (b.isConnected) b.textContent = si ? "Salir de pantalla completa" : "Pantalla completa"; else botones.delete(b); });
    document.dispatchEvent(new Event("mp-completa"));   // la lista de mesas se vuelve a medir
  }
  async function completa(si) {
    ponerCompleta(si);
    try {
      if (si && !nativa()) await (raiz.requestFullscreen || raiz.webkitRequestFullscreen).call(raiz);
      else if (!si && nativa()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } catch (e) { /* sin pantalla del navegador: llena la ventana igual */ }
  }
  function alCambiar() {
    if (!nativa()) { ponerCompleta(false); return; }
    // La página entra a la capa de arriba DESPUÉS que la ventana y la taparía: se vuelve a abrir encima.
    const d = document.getElementById("mp-ventana");
    if (d && d.open) { const foco = document.activeElement; d.close(); d.showModal(); if (foco && d.contains(foco)) foco.focus(); }
  }
  document.addEventListener("fullscreenchange", alCambiar);
  document.addEventListener("webkitfullscreenchange", alCambiar);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && enCompleta() && !nativa() && !document.querySelector("dialog[open]")) completa(false); });

  function botonCompleta(b) {
    b.addEventListener("click", () => completa(!enCompleta()));
    botones.add(b);
    b.textContent = enCompleta() ? "Salir de pantalla completa" : "Pantalla completa";
    return b;
  }

  function abrirPartida(p, alCerrar) {
    const yaEstaba = enCompleta();
    const previo = document.activeElement;
    const d = el("dialog", "metro-ventana");
    d.id = "mp-ventana";
    d.setAttribute("aria-labelledby", "mp-ventana-titulo");
    const cab = el("div", "metro-ventana-cabeza");
    const h2 = el("h2", "", donde(p));
    h2.id = "mp-ventana-titulo";
    const cerrar = el("button", "metro-boton", "Cerrar");
    cerrar.type = "button";
    cerrar.addEventListener("click", () => d.close());
    const grande = el("button", "metro-boton");
    grande.type = "button";
    grande.id = "mp-ventana-pantalla";
    const acciones = el("div", "mp-fila justify-end");
    acciones.append(grande, cerrar);
    cab.append(h2, acciones);
    const cuerpo = el("div", "metro-ventana-cuerpo mp");
    pintarTorneo(cuerpo, p.torneo);
    const quienes = el("div", "mp-visor-cabeza");
    quienes.append(lado({ nombre: p.blancas, elo: p.elo_blancas }, "b"), el("span", "mp-res", resultado(p.resultado) || "–"), lado({ nombre: p.negras, elo: p.elo_negras }, "n"));
    cuerpo.append(quienes);
    if (p.nota) cuerpo.append(el("p", "mp-nota", p.nota));
    const tablero = el("div");
    tablero.id = "mp-tablero";
    const pie = el("div", "mp-fila justify-center mt-4");
    const copiar = el("button", "metro-boton", "Copiar la partida (PGN)");
    copiar.type = "button";
    const dicho = el("p", "text-sm text-center mt-2");
    dicho.setAttribute("role", "status");
    copiar.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(pgn(p)); dicho.textContent = "Partida copiada."; }
      catch (e) { dicho.textContent = "El navegador no dejó copiar la partida."; }
    });
    pie.append(copiar);
    cuerpo.append(tablero, pie, dicho);
    d.append(cab, cuerpo);
    document.body.append(d);
    botonCompleta(grande);
    d.addEventListener("close", () => {
      if (d.open) return;   // se volvió a abrir encima de la pantalla completa
      d.remove();
      if (!yaEstaba && enCompleta()) completa(false);   // la abrió la partida: se va con ella
      if (alCerrar) alCerrar(); if (previo && previo.isConnected) previo.focus(); });
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
    d.showModal();
    window.VisorLinea.montar(tablero, { nombre: "Tablero de la partida" }).cargar(String(p.jugadas).split(" "), { en: 0 });
    cerrar.focus();
  }

  return { ORDEN, el, pintarTorneo, resultado, lado, donde, pgn, abrirPartida, botonCompleta, completa };
})();

/*! rev bfb5bbb0d2d82f9f */
