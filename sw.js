/* Service worker de Ajedrez Integral.
 *
 * Está para dos cosas y para nada más: que el sitio se pueda instalar como app
 * y que, sin red, diga algo con sentido en vez de la pantalla de dinosaurio.
 *
 * ES DELIBERADAMENTE TONTO, y esa es la decisión de fondo. Un service worker
 * que sirve de la caché primero hace que el sitio arranque más rápido, pero
 * abre la puerta a la peor falla que tiene este sitio: HTML nuevo con CSS
 * viejo. Como el CSS se compila y los archivos no llevan huella en el nombre
 * (ver "El CSS va compilado" en CLAUDE.md), una hoja vieja en caché deja la
 * página sin la mitad de sus clases — y eso NO da error: simplemente se ve
 * mal. Así que acá la red va SIEMPRE primero y la caché es solo la red de
 * seguridad para cuando no hay señal.
 *
 * Lo que nunca toca:
 *   - nada que no sea de este dominio (Supabase, los CDN): ni se mira;
 *   - nada que no sea GET;
 *   - cursos/protegido/ y cursos/recursos/, que son el contenido de la
 *     Academia y el material de uso docente. Guardarlos en la caché del
 *     teléfono sería dejarlos ahí después de cerrar sesión;
 *   - las respuestas que no vengan bien (un 404 o un 500 no se guardan).
 */
const VERSION = "ai-2026-11-2";
const CACHE = "ajedrez-integral-" + VERSION;
/* La de «Ejercicios sin internet» (entreno/sin-internet.html): la llena esa
   página, con ella misma y sus scripts, cuando el alumno guarda una tanda. No
   se borra al cambiar de versión —si no, la tanda que preparó ayer no abriría
   hoy sin señal— y la página la renueva cada vez que se abre con señal. */
const CACHE_SIN_RED = "ajedrez-integral-sin-red";

/* El mínimo para que la app abra sin red y explique qué pasa. */
const CASCARON = [
  "/offline.html",
  "/js/offline.js",
  "/css/tailwind.css",
  "/css/styles.css",
  "/js/main.js",
  "/manifest.json",
  "/img/app/icon-192.png",
  "/img/favicon.svg",
];

/* Lo que jamás se guarda, ni aunque venga bien. */
const NUNCA = [
  /^\/cursos\/protegido\//,
  /^\/cursos\/recursos\//,
  // Lo que se vende suelto (ver «La tienda con permiso por producto»): el
  // candado es por compra y lo pone el worker; una copia guardada acá se
  // seguiría abriendo después de quitar la compra.
  /^\/material\//,
  // El código de las herramientas con licencia (CODIGO_CON_LICENCIA en
  // worker.js): a quien no la tiene el worker le manda un aviso en su lugar, y
  // ni el aviso ni el código se guardan en el teléfono.
  /^\/js\/(bases-torneo|bases-torneo-pagina|inscripcion-jde|inscripcion-jde-reglas|normas-titulo|ajedrez-estudiantil|estadisticas-colegios|historial-jugador|ranking-estudiantil|ranking-estudiantil-pagina)\.js$/,
  /^\/js\/aula-arbitraje\/examen-seminario-215\.js$/,
  // Los archivos que se bajan con la licencia (ARCHIVOS_CON_LICENCIA en worker.js).
  /^\/descargas\//,
  /^\/api\//,
  /^\/\.well-known\//,
  // El libro de aperturas (2,9 MB) y la procedencia de cada jugada (4,2 MB).
  // Son los datos del bot y solo se piden cuando alguien juega contra él;
  // guardarlos sería dejarle 7 MB en el teléfono a quien probó el tablero una
  // vez. Jugar sin red no es algo que este sitio prometa: sin señal se cae en
  // offline.html, como todo lo demás.
  /^\/data\/oscar-book/,
];

/* Lo que pasa por acá pero NO se suma a la caché general. Sin esta lista, la
   caché guardaba toda respuesta que llegara bien y crecía sin tope hasta el
   próximo cambio de VERSION: el visor de PDF (1,5 MB), three.js (0,6 MB), los
   bancos de entreno/data (4 MB), cada PDF que se abría y las tarjetas que arma
   el worker. No va en NUNCA porque sin señal TIENE que seguir buscando en las
   cachés: Pareo Integral y el Centroamericano guardan PDF y scripts así en
   «ajedrez-integral-sin-red», y si el pedido no pasara por acá no los
   encontraría. */
const NO_GUARDAR = [
  /^\/entreno\/data\//,
  /\.pdf$/i,
  /^\/js\/(vendor\/)?(pdf|pdf\.worker|three)\.min\.js$/,
  // Las que arma el worker (tarjetas, calendario, la tabla para incrustar):
  // cambian con cada ronda y no sirven guardadas.
  /^\/(t|o|calendario|incrustar)\//,
];

self.addEventListener("install", (evento) => {
  evento.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Uno por uno: si un archivo falla, no tumba la instalación entera.
    await Promise.all(CASCARON.map((u) => cache.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres.filter((n) => n !== CACHE && n !== CACHE_SIN_RED).map((n) => caches.delete(n)));
    // Navigation preload: al abrir una página, el navegador pide el HTML a la
    // red A LA VEZ que despierta este service worker, en vez de esperar a que
    // arranque para recién ahí pedirlo. Un service worker dormido tarda de 50
    // a varios cientos de milisegundos en despertar en un celular, y eso se
    // sumaba a CADA clic. No cambia nada de lo de arriba: la red sigue yendo
    // primero; solo sale antes.
    if (self.registration.navigationPreload) {
      try { await self.registration.navigationPreload.enable(); } catch (e) {}
    }
    await self.clients.claim();
  })());
});

// La misma página con o sin .html: el enlace puede venir de cualquiera de
// las dos y la copia guardada, de la otra.
async function otraForma(url) {
  const p = url.pathname;
  const otra = /\.html$/.test(p) ? p.replace(/\.html$/, "") : (/\/[^./]+$/.test(p) ? p + ".html" : null);
  return otra ? caches.match(otra) : null;
}

function seGuarda(url) {
  return !NUNCA.some((re) => re.test(url.pathname));
}

function vaALaCache(url) {
  return !NO_GUARDAR.some((re) => re.test(url.pathname));
}

self.addEventListener("fetch", (evento) => {
  const pedido = evento.request;
  if (pedido.method !== "GET") return;

  const url = new URL(pedido.url);
  // Supabase, los CDN y cualquier otro dominio: que pasen de largo. El service
  // worker no tiene nada que hacer con datos de sesión ni con la base.
  if (url.origin !== self.location.origin) return;
  if (!seGuarda(url)) return;

  evento.respondWith((async () => {
    try {
      // La que ya salió con navigation preload, si salió; si no, se pide.
      // Si la adelantada falló, se intenta una vez más con fetch: si de verdad
      // no hay red, ese también falla y se cae abajo, al aviso sin red.
      const adelantada = pedido.mode === "navigate" ? await Promise.resolve(evento.preloadResponse).catch(() => null) : null;
      const respuesta = adelantada || await fetch(pedido);
      // Solo se guardan respuestas propias y buenas.
      if (respuesta && respuesta.ok && respuesta.type === "basic" && vaALaCache(url)) {
        const cache = await caches.open(CACHE);
        cache.put(pedido, respuesta.clone());
      }
      return respuesta;
    } catch (e) {
      const guardada = await caches.match(pedido)
        || (pedido.mode === "navigate" ? await otraForma(url) : null);
      if (guardada) {
        // Una respuesta que llegó por una redirección (Cloudflare manda
        // /x.html a /x) no sirve para abrir una página: se rearma.
        return pedido.mode === "navigate" && guardada.redirected
          ? new Response(guardada.body, { status: 200, headers: guardada.headers }) : guardada;
      }
      // Sin red y sin copia: si iba a una página, se explica; si era un
      // archivo suelto, se deja fallar, que es lo honesto.
      if (pedido.mode === "navigate") {
        // Se rearma: /offline.html se guardó siguiendo el 307 de Cloudflare a
        // /offline, y una respuesta marcada como redirigida no sirve para una
        // navegación (Chrome la cambia por su propio error de red).
        const aviso = await caches.match("/offline.html");
        if (aviso) return new Response(aviso.body, { status: 200, headers: aviso.headers });
      }
      throw e;
    }
  })());
});

/* ---------------------------------------------------------------------------
 * Los avisos push.
 *
 * El texto llega YA CIFRADO para este aparato: ni el servidor de push de Google
 * ni nadie más lo puede leer por el camino. Acá se descifra solo y se enseña.
 *
 * Si el mensaje viniera roto o vacío, igual hay que enseñar ALGO: los
 * navegadores castigan al sitio que recibe un push y no muestra nada — pueden
 * llegar a quitarle el permiso. Por eso el catch no se queda callado.
 * ------------------------------------------------------------------------- */
self.addEventListener("push", (evento) => {
  let aviso = {};
  try { aviso = evento.data ? evento.data.json() : {}; } catch (e) { aviso = {}; }
  const titulo = aviso.titulo || "Ajedrez Integral";
  evento.waitUntil(self.registration.showNotification(titulo, {
    body: aviso.cuerpo || "Tienes algo nuevo en la Academia.",
    icon: "/img/app/icon-192.png",
    badge: "/img/app/icon-192.png",
    lang: "es",
    // La etiqueta hace que un aviso del mismo tipo REEMPLACE al anterior en vez
    // de amontonarse: tres "te retaron" seguidos son una sola notificación.
    tag: aviso.etiqueta || "ajedrez-integral",
    renotify: !!aviso.etiqueta,
    // Las llamadas al principal (_compartido/llamar-principal.ts) vibran fuerte —el reloj sigue al celular— y se
    // quedan en pantalla hasta que las toquen. Un patrón raro o enorme no pasa.
    vibrate: Array.isArray(aviso.vibrar) ? aviso.vibrar.filter((x) => Number.isFinite(x) && x >= 0 && x <= 2000).slice(0, 9) : undefined,
    requireInteraction: aviso.insistir === true,
    data: { url: aviso.url || "/clases.html" },
  }));
});

/* Al tocar el aviso: si la Academia ya está abierta en alguna ventana, se usa
   esa y se la lleva a donde toca. Abrir una segunda copia de la app sería la
   forma más rápida de perder lo que el alumno tenía a medias. */
self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  // Solo se abre algo del propio sitio: el aviso lleva la marca de la Academia,
  // y un enlace de afuera ahí sería la puerta perfecta para un engaño.
  let destino = (evento.notification.data && evento.notification.data.url) || "/clases.html";
  try { if (new URL(destino, self.location.origin).origin !== self.location.origin) destino = "/clases.html"; }
  catch (e) { destino = "/clases.html"; }
  evento.waitUntil((async () => {
    const abiertas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const ventana of abiertas) {
      if (new URL(ventana.url).origin === self.location.origin) {
        await ventana.focus();
        // navigate() falla con una ventana que este service worker no controla;
        // en ese caso se abre el destino aparte en vez de dejar el toque en nada.
        if ("navigate" in ventana) {
          try { await ventana.navigate(destino); return; } catch (e) {}
        }
        await self.clients.openWindow(destino);
        return;
      }
    }
    await self.clients.openWindow(destino);
  })());
});

/* El navegador puede renovar la suscripción por su cuenta (pasa cada tanto).
   Si no se vuelve a guardar la nueva, el aparato deja de recibir en silencio:
   nadie se entera hasta que alguien pregunta por qué no le llegan los avisos. */
self.addEventListener("pushsubscriptionchange", (evento) => {
  evento.waitUntil((async () => {
    const clientes = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    clientes.forEach((c) => c.postMessage({ tipo: "push-renovar" }));
  })());
});

/*! rev bfb5bbb0d2d82f9f */
