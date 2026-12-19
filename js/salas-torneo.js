/* Las salas de torneos transmitidos: una sola copia de cómo se leen y cómo se
 * pinta su ficha. La usan torneos-en-vivo.html (las fichas), transmision.html
 * (la sala de cine busca su torneo por la clave) y admin.html#torneos (el
 * editor, que muestra la misma ficha como vista previa).
 *
 * Las salas viven en la tabla salas_torneo, la más reciente primero (ver
 * «Las salas, la más reciente primero»): la lee cualquiera (las visibles)
 * y la escribe solo quien administra. Ver «Las salas de torneos se editan en
 * administración» en docs/decisiones/juegos-y-torneos.md.
 *
 *   SalasTorneo.listar()            → las salas, en su orden (las visibles, o
 *                                     todas si quien pregunta administra)
 *   SalasTorneo.porClave(clave)     → una sala, o null
 *   SalasTorneo.ficha(sala)         → el <li> de la ficha (DOM, sin innerHTML)
 *   SalasTorneo.idDeLichess(texto)  → el id de 8 letras de una dirección de
 *                                     Lichess, y si es de torneo o de ronda
 *   SalasTorneo.claveDe(texto)      → la dirección de una sala sacada de un
 *                                     nombre (sin tildes, con guiones, 40 letras
 *                                     como mucho, lo que pide la base); con
 *                                     { final: true }, se guarda el final
 */
(function () {
  "use strict";

  const COLUMNAS = "id, clave, nombre, descripcion, emoji, tipo, lichess_id, enlaces, pizarras, video_url, quiniela, tema, visible, orden, created_at";

  // La más reciente primero: la sala que se acaba de crear va arriba, sin
  // ordenar nada a mano (lo pidió el dueño el 12/11/2026). Dos creadas en el
  // mismo instante (CENFOTEC y UTN) desempatan por su `orden` de antes, y eso
  // deja igual la sala que transmision.js abre por defecto (la primera de
  // Lichess). Ver «Las salas, la más reciente primero».
  async function listar() {
    const { data, error } = await sb.from("salas_torneo").select(COLUMNAS)
      .order("created_at", { ascending: false }).order("orden", { ascending: true }).order("nombre", { ascending: true });
    if (error) throw error;
    return data || [];
  }

  async function porClave(clave) {
    const { data, error } = await sb.from("salas_torneo").select(COLUMNAS).eq("clave", clave).maybeSingle();
    if (error) throw error;
    return data || null;
  }

  // lichess.org/broadcast/<torneo>/<id>          → el id del torneo
  // lichess.org/broadcast/<torneo>/<ronda>/<id>  → el id de UNA ronda (hay que
  //                                               preguntarle a Lichess de qué torneo es)
  // o el id suelto, de 8 letras y números.
  function idDeLichess(texto) {
    const t = String(texto || "").trim();
    if (/^[A-Za-z0-9]{8}$/.test(t)) return { id: t, es: "torneo" };
    let u;
    try { u = new URL(t); } catch (e) { return null; }
    if (!/(^|\.)lichess\.org$/.test(u.hostname)) return null;
    const partes = u.pathname.split("/").filter(Boolean);
    if (partes[0] !== "broadcast") return null;
    const ultimo = partes[partes.length - 1];
    if (!/^[A-Za-z0-9]{8}$/.test(ultimo)) return null;
    if (partes.length === 3) return { id: ultimo, es: "torneo" };
    if (partes.length === 4) return { id: ultimo, es: "ronda", ruta: "/" + partes.map(encodeURIComponent).join("/") };
    return null;
  }

  const CLASE_BOTON = "block text-center bg-accent-500 hover:bg-accent-600 text-brand-900 font-semibold px-4 py-2.5 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 focus-visible:ring-offset-2";
  const CLASE_SECUNDARIO = "block text-center text-sm text-brand-500 dark:text-brand-300 underline underline-offset-2 hover:text-accent-700 dark:hover:text-accent-400 mt-3 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  }

  // Una dirección del propio sitio (con el dominio o sin él) queda en la misma
  // pestaña: nombrar ajedrez-integral.com no es irse.
  function delSitio(url) {
    let u;
    try { u = new URL(url, location.href); } catch (e) { return null; }
    if (u.origin !== location.origin && !/(^|\.)ajedrez-integral\.com$/.test(u.hostname)) return null;
    return u.pathname + u.search + u.hash;
  }

  function enlaceAfuera(enlace, clase, nombreSala, portada) {
    const destino = portada && portada.fichas ? adentro(portada, enlace.url) : delSitio(enlace.url);
    if (destino) {
      const a = el("a", clase, enlace.texto);
      a.href = destino;
      a.appendChild(el("span", "sr-only", " de " + nombreSala));
      a.appendChild(document.createTextNode(" →"));
      return a;
    }
    const a = el("a", clase, enlace.texto);
    a.href = enlace.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.appendChild(el("span", "sr-only", " de " + nombreSala + " (se abre en otra pestaña)"));
    a.appendChild(document.createTextNode(" ↗"));
    return a;
  }

  // Las salas con portada propia: la ficha se viste con la cara de su torneo
  // (sus colores, su mascota) en vez de la blanca de siempre. El estilo vive
  // en la hoja de la página del torneo, que cargan torneos-en-vivo.html y
  // admin.html. Ver «La ficha del Centroamericano en Torneos».
  // Cada portada pone su `clase` en la ficha y de ella salen las demás:
  // `<clase>-imagen`, `<clase>-boton` y `<clase>-principal` (el primer botón).
  // `tema` es una clase más, con los colores (la de cada universidad).
  //
  // Con `pagina` y `fichas`, sus botones nunca sacan a nadie del sitio: lo que
  // es de afuera (los resultados en chess-results, las bases) lleva a la ficha
  // de esa misma cosa en la página del torneo, que la abre encima (`#<id>` de
  // un a[data-ventana], js/ventana-enlace.js); lo que no tiene ficha, a la
  // página entera.
  const PORTADAS = {
    "centroamericano-2026": {
      clase: "cac-sala", imagen: "/img/centroamericano-2026/mascota-trofeo.png", ancho: 124, alto: 120,
      pagina: "/centroamericano-2026.html",
      // La marca de agua de Ajedrez Integral, suave en el centro de la ficha
      // (`<clase>-marca`): lo pidió el dueño. La misma de los PDF.
      marca: true,
      // chess-results lleva a la elección de categoría (un torneo por cada
      // una): «#resultados», que la página abre encima.
      fichas: [[/chess-results\.com\//i, "resultados", "Resultados en vivo"], [/bases-cac-2026\.pdf$/i, "ficha-bases"]],
    },
    // El Metropolitano, con el diseño de sus bases: las hojas arriba y abajo,
    // el logo con el Estadio Nacional y su azul (`metro-sala` en
    // css/styles.css). Las bases y chess-results llevan a la página del
    // torneo, que los abre encima (`#bases` y `#resultados`). Ver «La página
    // del Metropolitano 2026» en docs/decisiones/cuentas-y-formularios.md.
    "metropolitano-2026": {
      clase: "metro-sala", imagen: "/img/metropolitano-2026/logo.png", ancho: 900, alto: 397,
      pagina: "/metropolitano-2026.html",
      marca: true,
      // Abierta desde el 24/11/2026 (estuvo con «🔒 Próximamente» desde el
      // 12/11). Para volver a cerrarla: `proximamente: true`.
      fichas: [[/chess-results\.com\//i, "resultados", "Resultados en vivo"], [/bases-metropolitano-2026(-2)?\.pdf$/i, "bases"]],
    },
    // Las universidades, con su azul y su logo (css/universidades.css). Lo
    // de afuera (chess-results, el enlace directo a Lichess) lleva a su ficha
    // en la página del torneo, que lo abre encima. Ver «Las páginas de los
    // torneos universitarios».
    "cenfotec": {
      clase: "u-sala", tema: "u-sala-cft", imagen: "/img/cenfotec/logo.png", ancho: 566, alto: 256,
      pagina: "/cenfotec-2026.html",
      fichas: [[/chess-results\.com\//i, "ficha-resultados"], [/lichess\.org\//i, "ficha-partidas"], [/youtube\.com\/|youtu\.be\//i, "ficha-video"]],
    },
    "utn": {
      clase: "u-sala", tema: "u-sala-utn", imagen: "/img/utn/logo.png", ancho: 410, alto: 313,
      pagina: "/utn-2026.html",
      fichas: [[/chess-results\.com\/tnr1498221\b/i, "ficha-femenino"], [/chess-results\.com\/tnr1498218\b/i, "ficha-masculino"], [/lichess\.org\//i, "ficha-partidas"]],
    },
    // La Eliminatoria Cantonal JDN de Pérez Zeledón: la misma cara, con el
    // azul y el logo redondo de la ADAPZ. Sin chess-results: los resultados
    // son de Pareo Integral, y un enlace a sus torneos lleva a las fichas de
    // la página; la inscripción, a su formulario.
    "jdn-pz-2026": {
      clase: "u-sala", tema: "u-sala-pz", imagen: "/img/adapz/logo.jpg", ancho: 349, alto: 349,
      pagina: "/jdn-pz-2026.html",
      fichas: [[/torneos-pareo\.html/i, "fichas", "Resultados en Pareo Integral"], [/bases-eliminatoria-cantonal-jdn-pz-2026\.pdf$/i, "ficha-bases"], [/inscrib/i, "inscribirme"]],
    },
    // El Torneo Intereducativo Tacho Chess 2 del Liceo Anastasio Alfaro: la
    // misma cara, con el azul y el rojo de su afiche y Tacho, su mascota. Las
    // bases llevan a su ficha; el formulario de inscripción (forms.gle) y lo
    // que diga «inscrib», a la ventana «Inscribirme» de la página; Pareo
    // Integral (los resultados), a las fichas.
    "tacho-chess-2": {
      clase: "u-sala", tema: "u-sala-tacho", imagen: "/img/tacho-chess-2/mascota.png", ancho: 450, alto: 755,
      pagina: "/tacho-chess-2.html",
      fichas: [[/torneos-pareo\.html/i, "fichas", "Resultados en Pareo Integral"], [/bases-tacho-chess-2\.pdf$/i, "ficha-bases"], [/forms\.gle\/|inscrib/i, "inscribirme"]],
    },
  };

  // Con un torneo por categoría, la sala tiene un enlace de chess-results por
  // cada una (de ahí lee la página los datos): en la ficha van todos al mismo
  // lugar, así que se muestran como UN botón, con el nombre de su ficha (el
  // tercer dato de `fichas`). Solo se juntan los de una ficha con nombre: dos
  // transmisiones que llevan a la misma página (las de la UTN) siguen siendo
  // dos botones. Ver «Un torneo por categoría».
  function juntar(enlaces, portada) {
    if (!portada || !portada.fichas) return enlaces;
    const donde = new Map();
    const out = [];
    enlaces.forEach((e) => {
      const f = portada.fichas.find(([patron]) => patron.test(String((e && e.url) || "")));
      if (!f || !f[2]) { out.push(e); return; }
      if (!donde.has(f[1])) { donde.set(f[1], out.length); out.push(e); return; }
      out[donde.get(f[1])] = { ...out[donde.get(f[1])], texto: f[2] };
    });
    return out;
  }

  function adentro(portada, url) {
    const ficha = portada.fichas.find(([patron]) => patron.test(String(url || "")));
    if (ficha) return portada.pagina + "#" + ficha[1];
    return delSitio(url) || portada.pagina;
  }

  // La ficha, igual en la página pública y en la vista previa del editor (que
  // la pone dentro de una caja `inert`: se ve, pero no se sigue ni se enfoca).
  function ficha(sala) {
    const portada = PORTADAS[sala.clave] || null;
    const li = el("li", portada
      ? portada.clase + (portada.tema ? " " + portada.tema : "") + " rounded-2xl shadow-md p-6 flex flex-col"
      : "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-6 flex flex-col");
    li.dataset.sala = sala.clave || "";
    if (portada) {
      const img = el("img", portada.clase + "-imagen");
      img.src = portada.imagen;
      img.alt = "";
      img.width = portada.ancho;
      img.height = portada.alto;
      img.setAttribute("aria-hidden", "true");
      li.appendChild(img);
      if (portada.marca) {
        const marca = el("img", portada.clase + "-marca");
        marca.src = "/img/marca-agua-ajedrez-integral.png";
        marca.alt = "";
        marca.width = 760;
        marca.height = 564;
        marca.setAttribute("aria-hidden", "true");
        li.appendChild(marca);
      }
    }
    const emoji = el("p", "text-4xl mb-3", sala.emoji || "🏆");
    emoji.setAttribute("aria-hidden", "true");
    if (!portada) li.appendChild(emoji);
    li.appendChild(el("h2", "font-serif text-xl font-bold text-brand-800 dark:text-white", sala.nombre || "Sin nombre"));
    li.appendChild(el("p", "text-brand-500 dark:text-brand-300 mt-2 mb-5 flex-1", sala.descripcion || ""));
    const enlaces = juntar(Array.isArray(sala.enlaces) ? sala.enlaces : [], portada);
    const boton = (principal) => CLASE_BOTON + (portada ? " " + portada.clase + "-boton" + (principal ? " " + portada.clase + "-principal" : "") : "");
    if (sala.tipo === "lichess") {
      const a = el("a", boton(true), "Entrar a la sala");
      a.href = "transmision.html?torneo=" + encodeURIComponent(sala.clave || "");
      a.appendChild(el("span", "sr-only", " de " + sala.nombre));
      a.appendChild(document.createTextNode(" →"));
      li.appendChild(a);
      // Sobre el fondo de una portada, el enlace subrayado no se lee: va de botón.
      enlaces.forEach((e) => li.appendChild(enlaceAfuera(e, portada ? boton(false) + " mt-3" : CLASE_SECUNDARIO, sala.nombre, portada)));
    } else {
      const caja = el("div", "grid grid-cols-1 " + (enlaces.length > 1 ? "sm:grid-cols-2 " : "") + "gap-3");
      enlaces.forEach((e, i) => caja.appendChild(enlaceAfuera(e, boton(i === 0), sala.nombre, portada)));
      li.appendChild(caja);
    }
    if (portada && portada.proximamente) bloquear(li, sala.nombre);
    return li;
  }

  // Una ficha que todavía no se abre (`proximamente` en su portada): se ve
  // entera, con «🔒 Próximamente» escrito arriba, y cada enlace pasa a ser un
  // botón que no lleva a ningún lado y, al tocarlo, dice «Próximamente» (en el
  // botón y para el lector de pantalla). Sigue alcanzándose con Tab: una
  // ficha apagada no lleva href, pero se puede llegar a ella.
  function bloquear(li, nombre) {
    li.dataset.bloqueada = "si";
    const aviso = el("p", "sala-proximamente", "🔒 Próximamente");
    li.insertBefore(aviso, li.querySelector("h2"));
    const estado = el("p", "sr-only");
    estado.setAttribute("role", "status");
    li.querySelectorAll("a").forEach((a) => {
      const b = el("button", a.className + " sala-bloqueada", a.textContent.replace(/\s*[→↗]\s*$/, "").replace(" de " + nombre, "").replace(/ \(se abre en otra pestaña\)/, "").trim());
      b.type = "button";
      b.setAttribute("aria-disabled", "true");
      b.setAttribute("aria-label", b.textContent + " de " + nombre + ": todavía no está disponible");
      const texto = b.textContent;
      b.addEventListener("click", () => {
        b.textContent = "Próximamente";
        estado.textContent = texto + ": próximamente.";
        clearTimeout(b._vuelta);
        b._vuelta = setTimeout(() => { b.textContent = texto; }, 2500);
      });
      a.replaceWith(b);
    });
    li.appendChild(estado);
  }

  // La usan el editor de administración y Pareo para DGT (que crea la sala
  // sola al crear la transmisión): una sola copia. Con { final: true }, si no
  // cabe, se guarda el final y no el principio: los torneos de un festival
  // empiezan todos igual y se distinguen por la categoría, al final.
  function claveDe(texto, opciones) {
    const todo = String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (todo.length <= 40) return todo;
    if (opciones && opciones.final) return todo.slice(-40).replace(/^[^-]*-/, "");
    return todo.slice(0, 40).replace(/-+$/, "");
  }

  window.SalasTorneo = { listar, porClave, ficha, idDeLichess, claveDe };
})();

/*! rev bfb5bbb0d2d82f9f */
