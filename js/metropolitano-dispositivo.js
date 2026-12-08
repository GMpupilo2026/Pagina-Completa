/* Los celulares de la organización del Metropolitano 2026: lo que hace la
 * página cuando la abre la cuenta de un celular (metropolitano_dispositivos).
 *
 * Va en las tres páginas que puede usar un celular —la guarda de
 * dispositivos, la acreditación y el portón del parqueo— y en la de vincular
 * (metropolitano-dispositivo.html). Con una cuenta que no es de un celular
 * no hace nada.
 *
 * Con la de un celular, cada 10 segundos le pregunta a la base
 * (metropolitano_dispositivo_yo) qué le toca y si está bloqueado, y:
 *   - si está en otra página, lo lleva a la de su función;
 *   - si la organización lo apagó o lo desvinculó, tapa la página y lo dice
 *     (la base, además, ya no le deja leer ni anotar nada: lo de la pantalla
 *     es solo para que se entienda);
 *   - esconde la barra de las páginas del Metropolitano y las migas, y pone
 *     arriba una franja con su número, su función y si está bloqueado;
 *   - con Fully Kiosk (y su interfaz de JavaScript encendida), bloquea o
 *     desbloquea el aparato de verdad: fully.lockKiosk() / unlockKiosk().
 *     Sin Fully, una página no puede bloquear un aparato: la franja lo dice
 *     y la página de administración lo avisa.
 * Le cuenta a la base cómo está el aparato (si tiene Fully, si el quiosco
 * está bloqueado, la batería), para que administración lo vea.
 *
 *   MetroDispositivo.PAGINAS[funcion], MetroDispositivo.NOMBRES[funcion]
 *   await MetroDispositivo.consultar()  → el estado, null (no es un celular)
 *                                         o undefined (no se pudo preguntar)
 *   MetroDispositivo.vigilar()          → arranca la vigilancia (las tres
 *                                         páginas la arrancan solas)
 *
 * Ver «Los celulares de la organización» en docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroDispositivo = (function () {
  "use strict";
  const PAGINAS = { guarda: "metropolitano-guarda.html", acreditacion: "metropolitano-acreditacion.html", porton: "metropolitano-parqueo.html" };
  const NOMBRES = { guarda: "Guarda de dispositivos", acreditacion: "Acreditación", porton: "Portón del parqueo" };
  const CADA = 10000;
  const script = document.currentScript;
  let ultimo = null;
  let reloj = null;

  const pagina = () => (location.pathname.split("/").pop() || "index.html").replace(/(\.html)?$/, ".html");

  function fully() {
    const f = window.fully;
    return f && typeof f.lockKiosk === "function" && typeof f.unlockKiosk === "function" ? f : null;
  }

  function aparato() {
    const f = fully();
    const a = { fully: !!f };
    if (!f) return a;
    try { a.kiosko = typeof f.isKioskLocked === "function" ? !!f.isKioskLocked() : null; } catch (e) { a.kiosko = null; }
    try { a.bateria = typeof f.getBatteryLevel === "function" ? Math.round(Number(f.getBatteryLevel())) : null; } catch (e) { a.bateria = null; }
    try { a.cargando = typeof f.isPlugged === "function" ? !!f.isPlugged() : null; } catch (e) { a.cargando = null; }
    try { a.version = typeof f.getFullyVersion === "function" ? String(f.getFullyVersion()).slice(0, 20) : null; } catch (e) { a.version = null; }
    return a;
  }

  async function consultar() {
    if (!window.sb) return undefined;
    const { data, error } = await window.sb.rpc("metropolitano_dispositivo_yo", { p_aparato: aparato() });
    if (error) return undefined;
    // Solo un objeto con su función es un celular: cualquier otra respuesta, no.
    return data && typeof data === "object" && !Array.isArray(data) && data.funcion ? data : null;
  }

  // El bloqueo de verdad: solo con Fully Kiosk.
  function bloquearAparato(bloqueado) {
    const f = fully();
    if (!f) return;
    try {
      const ya = typeof f.isKioskLocked === "function" ? !!f.isKioskLocked() : null;
      if (bloqueado && ya !== true) f.lockKiosk();
      else if (!bloqueado && ya !== false) f.unlockKiosk();
    } catch (e) { /* Fully sin la interfaz de JavaScript encendida */ }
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
    quien.textContent = "📱 Celular " + String(e.numero).padStart(2, "0") + " · " + (NOMBRES[e.funcion] || e.funcion);
    const bloqueo = document.createElement("span");
    if (e.bloqueado) bloqueo.textContent = fully() ? "🔒 Bloqueado por la organización" : "🔒 La organización encendió el bloqueo, pero este celular no tiene Fully Kiosk: no se puede bloquear desde la página.";
    else bloqueo.textContent = "🔓 Sin bloqueo";
    f.append(quien, bloqueo);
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
    h.textContent = e.sesion ? "📴 Este celular está apagado" : "🔗 Este celular ya no está vinculado";
    const p = document.createElement("p");
    p.textContent = e.sesion
      ? "La organización lo apagó: por ahora no puede leer ni anotar nada. Cuando lo encienda, vuelve solo."
      : "La organización lo desvinculó o vinculó otro aparato en su lugar. Para volver a usarlo, pide un código nuevo y vincúlalo otra vez.";
    caja.append(h, p);
    if (!e.sesion) {
      const a = document.createElement("a");
      a.href = "metropolitano-dispositivo.html";
      a.className = "inline-block bg-accent-500 text-brand-900 font-bold px-5 py-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-white";
      a.textContent = "Vincular este celular";
      caja.append(a);
    }
    t.append(caja);
    if (main) main.inert = true;
  }

  function aplicar(e) {
    ultimo = e;
    document.documentElement.classList.add("metro-celular");
    const destino = PAGINAS[e.funcion];
    // En otra página: a la de su función (la de vincular la lleva ella misma).
    if (e.activo && destino && pagina() !== destino && pagina() !== "metropolitano-dispositivo.html") {
      location.replace(destino);
      return;
    }
    franja(e);
    tapar(e.activo ? null : e);
    bloquearAparato(!!e.bloqueado);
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
  }

  if (!(script && script.hasAttribute("data-sin-vigilar"))) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => { vigilar(); });
    else vigilar();
  }

  return { PAGINAS, NOMBRES, consultar, vigilar, aparato, ultimo: () => ultimo, _aplicar: aplicar };
})();

/*! rev bfb5bbb0d2d82f9f */
