/* El portón del Metropolitano 2026, sin internet: lo que queda en el celular.
 *
 * Tres cosas, y ninguna decide nada (la regla es js/metropolitano-placa.js y
 * quien manda es la base):
 *   - la LISTA de placas, con la hora en que se leyó y de quién es la cuenta.
 *     Solo lo que el portón necesita, y se borra al cerrar la sesión, si la
 *     base dice que esa cuenta ya no puede usarlo o al pasar el torneo;
 *   - la COLA: lo que se anotó sin señal (la entrada, o el carro que se dejó
 *     pasar para cobrarle), con la hora en que pasó. Sale de aquí solo cuando
 *     la base contestó. Mandar dos veces lo mismo no repite nada: lo
 *     garantizan las claves únicas de la base;
 *   - la PÁGINA con sus scripts, en la caché que no se borra al cambiar de
 *     versión (la de «Ejercicios sin internet», ver sw.js).
 *
 *   PortonSinRed.leerLista(cuenta)      → { filas, crudas, manuales, leida } o null
 *   PortonSinRed.guardarLista(cuenta, x) → true si quedó guardada
 *   PortonSinRed.borrarLista()
 *   PortonSinRed.cola()                 → lo pendiente, en orden
 *   PortonSinRed.agregar(x)             → true si quedó en el celular
 *   PortonSinRed.quitar(clave), .rechazar(clave, error)
 *   await PortonSinRed.guardarPagina()  → true si la página abre sin internet
 *   PortonSinRed.paginaGuardada()
 *   PortonSinRed.cuentaGuardada()       → el id de quien entró, sin usar la red
 *
 * Ver «El portón, sin internet» en docs/decisiones/cuentas-y-formularios.md.
 */
window.PortonSinRed = (function () {
  "use strict";
  const LISTA = "metro_porton_lista_v1", COLA = "metro_porton_cola_v1", PAGINA = "metro_porton_pagina_v1";
  const CACHE = "ajedrez-integral-sin-red";
  const CAMPOS = ["id", "libre", "nombre", "apellidos", "delegacion", "placa", "placa2", "parqueo_dias", "pago_verificado", "entradas"];

  function leer(clave) { try { return JSON.parse(localStorage.getItem(clave) || "null"); } catch (e) { return null; } }
  function escribir(clave, x) { try { localStorage.setItem(clave, JSON.stringify(x)); return true; } catch (e) { return false; } }
  function borrar(clave) { try { localStorage.removeItem(clave); } catch (e) { /* sin almacenamiento no hay nada que borrar */ } }

  // supabase-js, sin señal y con el token vencido, contesta «sin sesión» (y
  // tarda): quién entró se lee de lo que él mismo dejó guardado.
  function cuentaGuardada() {
    const s = leer("sb-" + window.SUPABASE_URL.replace(/^https:\/\/([^.]+)\..*$/, "$1") + "-auth-token");
    return s && s.user && s.user.id || null;
  }

  function leerLista(cuenta) {
    const x = leer(LISTA);
    if (!x) return null;
    const dias = window.MetropolitanoReglas.DIAS_PARQUEO;
    if (!cuenta || x.cuenta !== cuenta || !Array.isArray(x.filas) || window.HoraCR.hoy() > dias[dias.length - 1]) { borrarLista(); return null; }
    return x;
  }
  function guardarLista(cuenta, x) {
    if (!cuenta) return false;
    const filas = x.filas.map((f) => Object.fromEntries(CAMPOS.filter((c) => f[c] !== undefined).map((c) => [c, f[c]])));
    return escribir(LISTA, { cuenta, filas, crudas: x.crudas, manuales: x.manuales, leida: x.leida });
  }
  const borrarLista = () => borrar(LISTA);

  const cola = () => { const c = leer(COLA); return Array.isArray(c) ? c : []; };
  const clave = (x) => x.tipo + "|" + x.dia + "|" + x.placa;
  function agregar(x) {
    const c = cola();
    // La misma placa el mismo día, una vez: vale la primera hora.
    if (c.some((y) => clave(y) === clave(x) && !y.error)) return true;
    return escribir(COLA, c.filter((y) => clave(y) !== clave(x)).concat(Object.assign({ clave: clave(x) }, x)));
  }
  function quitar(k) { const c = cola().filter((x) => x.clave !== k); if (c.length) escribir(COLA, c); else borrar(COLA); }
  // La base dijo que no: se deja a la vista hasta que la persona lo quite, sin
  // el celular del dueño del carro, que ya no hace falta.
  function rechazar(k, error) {
    escribir(COLA, cola().map((x) => {
      if (x.clave !== k) return x;
      const y = Object.assign({}, x, { error }); delete y.telefono; return y;
    }));
  }

  async function guardarPagina() {
    if (!window.caches || !("serviceWorker" in navigator)) return false;
    try {
      const rutas = new Set(["/img/favicon.svg"]);
      document.querySelectorAll("script[src], link[rel='stylesheet'][href], link[rel='manifest'][href], link[rel='apple-touch-icon'][href], img[src]").forEach((n) => {
        const u = new URL(n.getAttribute("src") || n.getAttribute("href"), location.href);
        if (u.origin === location.origin) rutas.add(u.pathname);
      });
      // no-cache: pregunta si cambió, y si no, no lo baja otra vez.
      const pedir = async (ruta) => {
        const r = await fetch(ruta, { cache: "no-cache" });
        if (!r.ok) throw new Error(ruta);
        // Sin la marca de «redirigida»: una así no sirve para abrir una página.
        return [ruta, await r.blob(), r.headers];
      };
      const letras = await (await fetch("/css/fuentes.css", { cache: "no-cache" })).text();
      for (const m of letras.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)) rutas.add(new URL(m[1], location.origin + "/css/").pathname);
      const pagina = "/metropolitano-porton";
      // Todo o nada: media página nueva y media vieja no se guarda.
      const todo = await Promise.all([pagina + ".html", ...rutas].map(pedir));
      const cache = await caches.open(CACHE);
      for (const [ruta, cuerpo, headers] of todo) {
        for (const n of ruta === pagina + ".html" ? [ruta, pagina] : [ruta]) await cache.put(n, new Response(cuerpo, { status: 200, headers }));
      }
      await navigator.serviceWorker.ready;
      // Que el navegador no lo borre por falta de espacio. Puede decir que no.
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      escribir(PAGINA, Date.now());
      return true;
    } catch (e) { return false; }
  }
  const paginaGuardada = () => !!leer(PAGINA);

  return { cuentaGuardada, leerLista, guardarLista, borrarLista, cola, agregar, quitar, rechazar, guardarPagina, paginaGuardada };
})();

/*! rev bfb5bbb0d2d82f9f */
