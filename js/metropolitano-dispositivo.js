/* Los celulares de la organización del Metropolitano 2026: lo que hace la
 * página cuando la abre la cuenta de un celular (metropolitano_dispositivos).
 *
 * Va en las tres páginas que puede usar un celular —la guarda de
 * dispositivos, la acreditación y el portón del parqueo— y en la de vincular
 * (metropolitano-dispositivo.html). Con una cuenta que no es de un celular
 * no hace nada.
 *
 * Con la de un celular, cada 10 segundos le pregunta a la base
 * (metropolitano_dispositivo_yo) qué le toca y si sigue encendido, y:
 *   - si está en otra página, lo lleva a la de su función;
 *   - si la organización lo apagó o lo desvinculó, tapa la página y lo dice
 *     (la base, además, ya no le deja leer ni anotar nada: lo de la pantalla
 *     es solo para que se entienda);
 *   - esconde la barra de las páginas del Metropolitano y las migas, y pone
 *     arriba una franja con su número y su función;
 *   - no deja que la pantalla se apague mientras está en su página (Screen
 *     Wake Lock), para la mesa de la guarda o la entrada.
 * Que no se salga a otras apps no lo puede hacer una página: lo hace Android,
 * con la app fijada («Fijar apps», con PIN para soltarla). Ver los pasos en
 * metropolitano-dispositivos.html.
 * Una cuenta con «usuario» es la de una persona (el portón, desde su propio
 * celular): igual, pero dice su nombre y vuelve a entrar con su contraseña o con otro código QR.
 * Le cuenta a la base cómo está el aparato (si está abierto como app, si la
 * pantalla se queda encendida, la batería), para que administración lo vea.
 *
 *   MetroDispositivo.PAGINAS[funcion], MetroDispositivo.NOMBRES[funcion]
 *   await MetroDispositivo.consultar()  → el estado, null (no es un celular)
 *                                         o undefined (no se pudo preguntar)
 *   MetroDispositivo.vigilar()          → arranca la vigilancia (las tres
 *                                         páginas la arrancan solas)
 *   MetroDispositivo.pantalla()         → { despierto, puede, fallo }: si la
 *                                         pantalla se queda encendida y, si no,
 *                                         por qué (el celular cámara lo muestra)
 *   await MetroDispositivo.despertar()  → la pide otra vez (con un toque,
 *                                         Chrome la da más fácil)
 *
 * Ver «Los celulares de la organización» en docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroDispositivo = (function () {
  "use strict";
  const PAGINAS = { guarda: "metropolitano-guarda.html", acreditacion: "metropolitano-acreditacion.html", porton: "metropolitano-porton.html", camara: "metropolitano-camara.html" };
  // Otras páginas que esa función también puede abrir: el portón, la lista completa.
  const TAMBIEN = { porton: ["metropolitano-parqueo.html"] };
  const NOMBRES = { guarda: "Guarda de dispositivos", acreditacion: "Acreditación", porton: "Portón del parqueo", camara: "Cámara" };
  const CADA = 10000;
  const script = document.currentScript;
  let ultimo = null;
  let reloj = null;

  const pagina = () => (location.pathname.split("/").pop() || "index.html").replace(/(\.html)?$/, ".html");

  let bateria = null;      // BatteryManager de Chrome, si lo da
  let despierto = null;    // el WakeLockSentinel, mientras la pantalla se queda encendida
  let fallo = null;        // por qué no se pudo (el nombre del error), o null

  if (navigator.getBattery) navigator.getBattery().then((b) => { bateria = b; }).catch(() => {});

  // Abierta como app: sin barra de direcciones. El portón se instala en pantalla
  // completa (display_override); la pantalla completa que pide una página en
  // el navegador (document.fullscreenElement) no cuenta.
  function comoApp() {
    if (!window.matchMedia) return false;
    return !!window.matchMedia("(display-mode: standalone)").matches || (!document.fullscreenElement && !!window.matchMedia("(display-mode: fullscreen)").matches) || window.navigator.standalone === true;
  }

  // Cómo está el aparato: lo que una página puede saber de verdad.
  function aparato() {
    const a = {
      app: comoApp(),
      despierto: !!(despierto && !despierto.released),
    };
    if (bateria) {
      a.bateria = Math.round(bateria.level * 100);
      a.cargando = !!bateria.charging;
    }
    return a;
  }

  // Que la pantalla no se apague mientras el celular está en su tarea. El
  // navegador lo suelta solo al esconderse la página: se pide otra vez al volver.
  async function mantenerDespierto(si) {
    if (!si) {
      if (despierto) { try { await despierto.release(); } catch (e) { /* ya estaba suelto */ } }
      despierto = null;
      return;
    }
    if (!navigator.wakeLock || document.visibilityState !== "visible" || (despierto && !despierto.released)) return;
    try {
      despierto = await navigator.wakeLock.request("screen");
      fallo = null;
      // Android lo suelta solo (otra app adelante, el ahorro de batería): se pide otra vez.
      if (despierto.addEventListener) despierto.addEventListener("release", () => { if (document.visibilityState === "visible" && ultimo && ultimo.activo) setTimeout(() => mantenerDespierto(true), 1000); });
    } catch (e) { despierto = null; fallo = e && e.name || "Error"; }
  }

  const pantalla = () => ({ despierto: !!(despierto && !despierto.released), puede: !!navigator.wakeLock, fallo });
  async function despertar() { await mantenerDespierto(true); return pantalla(); }

  async function consultar() {
    if (!window.sb) return undefined;
    const { data, error } = await window.sb.rpc("metropolitano_dispositivo_yo", { p_aparato: aparato() });
    if (error) return undefined;
    // Solo un objeto con su función es un celular: cualquier otra respuesta, no.
    return data && typeof data === "object" && !Array.isArray(data) && data.funcion ? data : null;
  }

  function franja(e) {
    let f = document.getElementById("metro-celular");
    if (!f) {
      f = document.createElement("div");
      f.id = "metro-celular";
      f.setAttribute("role", "status");
      f.className = "bg-brand-900 text-white text-sm px-4 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center";
      const main = document.getElementById("main-content");
      if (main && main.parentNode) main.parentNode.insertBefore(f, main);
      else document.body.prepend(f);
    }
    f.textContent = "";
    const quien = document.createElement("span");
    quien.className = "font-semibold";
    quien.textContent = e.usuario ? "👤 " + e.nombre + " · " + (NOMBRES[e.funcion] || e.funcion) : "📱 Celular " + String(e.numero).padStart(2, "0") + " · " + (NOMBRES[e.funcion] || e.funcion);
    f.append(quien);
  }

  function tapar(e) {
    let t = document.getElementById("metro-celular-apagado");
    const main = document.getElementById("main-content");
    if (!e) {
      if (t) t.remove();
      if (main) main.inert = false;
      return;
    }
    if (!t) {
      t = document.createElement("div");
      t.id = "metro-celular-apagado";
      t.setAttribute("role", "alertdialog");
      t.setAttribute("aria-modal", "true");
      t.setAttribute("aria-labelledby", "metro-celular-apagado-titulo");
      t.className = "fixed inset-0 z-[90] bg-brand-950/95 text-white flex items-center justify-center p-6 text-center";
      document.body.append(t);
    }
    t.textContent = "";
    const caja = document.createElement("div");
    caja.className = "max-w-md space-y-3";
    const h = document.createElement("h2");
    h.id = "metro-celular-apagado-titulo";
    h.className = "font-serif text-2xl font-bold";
    h.textContent = e.usuario
      ? (e.sesion ? "📴 Tu usuario está apagado" : "🔑 Tu sesión se cerró")
      : e.sesion ? "📴 Este celular está apagado" : "🔗 Este celular ya no está vinculado";
    const p = document.createElement("p");
    p.textContent = e.sesion
      ? "La organización lo apagó: por ahora no puede leer ni anotar nada. Cuando lo encienda, vuelve solo."
      : e.usuario ? "La organización cerró esta sesión o te dio una contraseña nueva. Vuelve a entrar con tu usuario, o pide otro código QR."
      : "La organización lo desvinculó o vinculó otro aparato en su lugar. Para volver a usarlo, pide un código nuevo y vincúlalo otra vez.";
    caja.append(h, p);
    if (!e.sesion) {
      const a = document.createElement("a");
      a.href = "metropolitano-dispositivo.html";
      a.className = "inline-block bg-accent-500 text-brand-900 font-bold px-5 py-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-white";
      a.textContent = "Vincular este celular";
      if (e.usuario) {
        // Se cierra aquí antes de ir: con la sesión vieja guardada, el ingreso la mandaría de vuelta.
        a.href = "login.html?next=" + PAGINAS[e.funcion];
        a.textContent = "Entrar otra vez";
        a.addEventListener("click", async (ev) => {
          ev.preventDefault();
          try { await window.sb.auth.signOut({ scope: "local" }); } catch (err) { /* ya no estaba */ }
          location.href = a.href;
        });
      }
      caja.append(a);
    }
    t.append(caja);
    if (main) main.inert = true;
  }

  function aplicar(e) {
    ultimo = e;
    document.documentElement.classList.add("metro-celular");
    const destino = PAGINAS[e.funcion];
    const enLaSuya = pagina() === destino || (TAMBIEN[e.funcion] || []).includes(pagina());
    // En otra página: a la de su función (la de vincular la lleva ella misma).
    if (e.activo && destino && !enLaSuya && pagina() !== "metropolitano-dispositivo.html") {
      location.replace(destino);
      return;
    }
    franja(e);
    tapar(e.activo ? null : e);
    mantenerDespierto(!!e.activo && enLaSuya);
  }

  async function paso() {
    const e = await consultar();
    if (e === null) {
      // Ya no es la cuenta de un celular (se cerró la sesión o es otra cuenta).
      if (reloj) { clearInterval(reloj); reloj = null; }
      return;
    }
    if (e) aplicar(e);
  }

  async function vigilar() {
    if (!window.sb || !window.sb.auth) return;
    const { data } = await window.sb.auth.getSession();
    if (!data || !data.session) return;
    const e = await consultar();
    if (!e) return;   // no es un celular (o no se pudo saber: no se tapa nada)
    aplicar(e);
    if (!reloj) reloj = setInterval(paso, CADA);
    document.addEventListener("visibilitychange", () => { if (ultimo && document.visibilityState === "visible") aplicar(ultimo); });
  }

  if (!(script && script.hasAttribute("data-sin-vigilar"))) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => { vigilar(); });
    else vigilar();
  }

  return { PAGINAS, NOMBRES, comoApp, consultar, vigilar, aparato, pantalla, despertar, ultimo: () => ultimo, _aplicar: aplicar };
})();

/*! rev bfb5bbb0d2d82f9f */
