/* ===== Ajedrez Integral — «¿Qué campeón mundial juega como tú?» (estilo-campeon.html y entreno/campeon.html) =====
 *
 * Pinta el test de js/estilo-campeones.js: treinta preguntas de a una, con
 * «volver a la anterior», y al final el estilo, el campeón o la campeona más
 * parecidos y los cinco temas.
 *
 * Dos páginas, un solo código:
 *   - estilo-campeon.html, pública: no guarda nada ni manda nada a ninguna
 *     parte (no carga el cliente de la base).
 *   - entreno/campeon.html, en la Academia (la que tiene #gate): pide sesión
 *     y al terminar guarda las respuestas en public.estilo_campeon, para que
 *     el profe vea en Informes qué le tocó a cada uno. Si no se pudo guardar,
 *     lo dice: el resultado igual queda en pantalla.
 *
 * Se contesta con el ratón o escribiendo la letra (A a D) o el número en el
 * cuadro de comandos del Modo Adaptado. Cada barra del resultado lleva su
 * dato escrito: el color nunca va solo.
 *
 * Lo comprueba herramientas/verificar-estilo-campeon.js.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  if (!$("start-btn") || !window.EstiloCampeones) return;
  const C = window.EstiloCampeones;
  const LETRAS = ["A", "B", "C", "D"];
  let k = 0, respuestas = [], comandos = null;
  const ACADEMIA = !!$("gate");
  let usuario = null;

  function irA(vista, foco) {
    ["intro-view", "pregunta-view", "resultado-view"].forEach((id) => $(id).classList.toggle("hidden", id !== vista));
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (foco) { try { foco.focus({ preventScroll: true }); } catch (e) {} }
  }
  function anunciar(texto) {
    const r = $("ca-anuncio");
    if (r) { r.textContent = ""; setTimeout(() => { r.textContent = texto; }, 40); }
    if (window.BlindNotation && BlindNotation.speak) BlindNotation.speak(texto);
  }
  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  }
  const preguntaDicha = (p) => `Pregunta ${k + 1} de ${C.PREGUNTAS.length}. ${p.texto} `
    + p.respuestas.map((r, i) => `${LETRAS[i]}: ${r[0]}`).join(" ");

  function empezar() {
    k = 0;
    respuestas = [];
    irA("pregunta-view", $("q-text"));
    pintar();
  }

  function pintar() {
    const p = C.PREGUNTAS[k];
    $("q-counter").textContent = `Pregunta ${k + 1} de ${C.PREGUNTAS.length}`;
    $("q-bar").style.width = (k / C.PREGUNTAS.length) * 100 + "%";
    $("q-text").textContent = p.texto;
    $("back-btn").classList.toggle("hidden", k === 0);
    const caja = $("q-options");
    caja.textContent = "";
    p.respuestas.forEach((r, i) => {
      const b = document.createElement("button");
      b.type = "button";
      const elegida = respuestas[k] === i;
      b.className = "w-full text-left px-4 py-3 rounded-xl border-2 "
        + (elegida ? "border-accent-500 " : "border-brand-100 dark:border-brand-700 ")
        + "hover:border-accent-400 text-brand-700 dark:text-brand-200 text-sm md:text-base transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
      b.dataset.respuesta = String(i);
      if (elegida) b.setAttribute("aria-pressed", "true");
      const letra = el("span", "font-bold text-brand-800 dark:text-white mr-2", LETRAS[i] + ".");
      b.appendChild(letra);
      b.appendChild(document.createTextNode(r[0]));
      b.addEventListener("click", () => elegir(i));
      caja.appendChild(b);
    });
    prepararComandos();
    if (comandos && window.CuadroComandos && CuadroComandos.activo()) comandos.decir(preguntaDicha(p));
  }

  function elegir(i) {
    respuestas[k] = i;
    k++;
    if (k < C.PREGUNTAS.length) { pintar(); $("q-text").focus({ preventScroll: true }); return; }
    mostrar();
  }

  function volver() {
    if (k === 0) return;
    k--;
    pintar();
    $("q-text").focus({ preventScroll: true });
  }

  function prepararComandos() {
    if (!window.CuadroComandos) return;
    if (!comandos) {
      comandos = CuadroComandos.montar($("q-comandos"), {
        etiqueta: "Escribe la letra de tu respuesta (A, B, C o D)",
        onEnviar: (texto, api) => {
          const t = CuadroComandos.normalizar(texto);
          if (/^(repetir|repite|pregunta|la pregunta)$/.test(t)) { api.limpiar(); api.decir(preguntaDicha(C.PREGUNTAS[k])); return; }
          if (/^(volver|anterior|atras)$/.test(t)) { api.limpiar(); volver(); return; }
          const i = CuadroComandos.opcionPedida(texto, C.PREGUNTAS[k].respuestas.length);
          if (i != null) { api.limpiar(); elegir(i); return; }
          api.decir("Escribe A, B, C o D para responder, «repetir» para volver a oír la pregunta o «volver» para ir a la anterior.");
        },
      });
    }
    comandos.ayuda("«repetir» vuelve a decir la pregunta; «volver» va a la anterior.");
  }

  /* Una barra de -1 a 1 que sale del centro, con su texto al lado. */
  function barra(valor) {
    const caja = el("div", "relative w-full h-2.5 bg-brand-100 dark:bg-brand-800 rounded-full overflow-hidden my-2");
    caja.setAttribute("aria-hidden", "true");
    const medio = el("div", "absolute top-0 bottom-0 w-px bg-brand-400 dark:bg-brand-500");
    medio.style.left = "50%";
    const lleno = el("div", "absolute top-0 bottom-0 bg-accent-500 rounded-full");
    const ancho = Math.abs(valor) * 50;
    lleno.style.width = Math.max(ancho, 1.5) + "%";
    lleno.style.left = (valor >= 0 ? 50 : 50 - ancho) + "%";
    caja.appendChild(lleno);
    caja.appendChild(medio);
    return caja;
  }

  function tarjetaCampeon(c, grande) {
    const div = el("div", grande ? "" : "bg-white dark:bg-brand-900 rounded-xl shadow-md p-4");
    div.setAttribute("data-campeon", c.id);
    if (grande) {
      div.appendChild(el("p", "text-accent-400 text-xs font-semibold uppercase tracking-wide",
        `${c.genero === "f" ? "La campeona" : "El campeón"} mundial que más se parece a ti`));
      div.appendChild(el("p", "font-serif text-3xl font-bold mt-1", c.nombre));
      div.appendChild(el("p", "text-brand-200 text-sm mb-3", `${c.pais} · ${c.genero === "f" ? "Campeona" : "Campeón"} mundial ${c.anios} · ${c.afinidad} % de afinidad`));
      div.appendChild(el("p", "text-brand-100 mb-2", c.estilo));
      div.appendChild(el("p", "text-brand-200 text-sm", "¿Sabías que…? " + c.dato));
    } else {
      div.appendChild(el("p", "font-serif font-bold text-brand-800 dark:text-white", c.nombre));
      div.appendChild(el("p", "text-xs text-brand-500 dark:text-brand-300 mb-1", `${c.genero === "f" ? "Campeona" : "Campeón"} mundial ${c.anios} · ${c.afinidad} % de afinidad`));
      div.appendChild(el("p", "text-sm text-brand-700 dark:text-brand-200", c.estilo));
    }
    return div;
  }

  function mostrar() {
    const r = C.resultado(respuestas);
    $("q-bar").style.width = "100%";
    $("r-titulo").textContent = "Tu estilo: " + r.estilo.nombre;
    $("r-resumen").textContent = r.estilo.resumen;

    const caja = $("r-campeon");
    caja.textContent = "";
    caja.appendChild(tarjetaCampeon(r.campeon, true));

    const ul = $("r-ejes");
    ul.textContent = "";
    for (const x of r.estilo.rasgos) {
      const E = C.EJES[x.eje];
      const li = el("li", "bg-white dark:bg-brand-900 rounded-xl shadow-md p-4");
      li.setAttribute("data-eje", x.eje);
      li.appendChild(el("p", "font-semibold text-brand-800 dark:text-white text-sm", E.nombre));
      li.appendChild(barra(x.valor));
      const extremos = el("div", "flex justify-between text-xs text-brand-500 dark:text-brand-300");
      extremos.appendChild(el("span", "", E.menos));
      extremos.appendChild(el("span", "text-right", E.mas));
      li.appendChild(extremos);
      li.appendChild(el("p", "text-sm text-brand-700 dark:text-brand-200 mt-1", x.frase + "."));
      ul.appendChild(li);
    }

    // El segundo y el tercero, y si entre los tres no hay nadie del otro
    // género, la campeona o el campeón más cercanos.
    const otros = r.parecidos.slice();
    const vistos = new Set([r.campeon.id, ...otros.map((c) => c.id)]);
    for (const c of [r.campeona, r.campeonHombre]) if (c && !vistos.has(c.id)) { otros.push(c); vistos.add(c.id); }
    const caja2 = $("r-otros");
    caja2.textContent = "";
    for (const c of otros) caja2.appendChild(tarjetaCampeon(c, false));

    irA("resultado-view", $("r-titulo"));
    if (ACADEMIA) guardar(respuestas.slice());
    anunciar(`Listo. Tu estilo: ${r.estilo.nombre}. ${r.estilo.resumen} Te pareces a ${r.campeon.nombre}, con ${r.campeon.afinidad} por ciento de afinidad.`);
  }

  async function guardar(lista) {
    const aviso = $("r-guardado");
    if (!usuario || !window.sb) { if (aviso) aviso.textContent = "No se pudo guardar en tu cuenta; el resultado quedó solo en esta pantalla."; return; }
    if (aviso) aviso.textContent = "Guardando el resultado…";
    const { error } = await sb.from("estilo_campeon").insert({ alumno_id: usuario, version: C.VERSION, respuestas: lista });
    if (aviso) aviso.textContent = error
      ? "No se pudo guardar en tu cuenta; el resultado quedó solo en esta pantalla."
      : "Resultado guardado en tu cuenta: tu profe también lo ve.";
  }

  async function entrar() {
    let sesion = null;
    try { const { data } = await sb.auth.getSession(); sesion = data && data.session; } catch (e) { sesion = null; }
    if (!sesion) { window.location.href = "../login.html?next=" + encodeURIComponent("entreno/campeon.html"); return; }
    usuario = sesion.user.id;
    $("gate").classList.add("hidden");
    $("app").classList.remove("hidden");
  }

  $("start-btn").addEventListener("click", empezar);
  $("back-btn").addEventListener("click", volver);
  $("repeat-btn").addEventListener("click", () => irA("intro-view", $("intro-titulo")));
  if (ACADEMIA) entrar();
})();

/*! rev bfb5bbb0d2d82f9f */
