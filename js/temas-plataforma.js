/* ===== Ajedrez Integral — Temas de TODA la plataforma =====
 *
 * Los temas que ya tenía el sitio (js/board-themes.js, js/board-color-themes.js,
 * js/piece-color-themes.js, js/piece-style-themes.js) cambian el TABLERO. Este
 * cambia la plataforma entera: el color del encabezado, de las tarjetas, de los
 * botones, de los textos y de los enlaces en las 100 páginas, más el color de
 * las casillas y la decoración. "Princesas" no es un tablero rosado: es el
 * sitio rosado.
 *
 * Se pudo hacer porque la paleta dejó de estar compilada a mano dentro de cada
 * clase de Tailwind y pasó a ser VARIABLES CSS (ver herramientas/css-construir.js):
 * `bg-brand-800` vale `rgb(var(--c-brand-800))`, así que un tema solo redefine
 * esa variable y cambian de una vez las 2.628 veces que esa clase aparece
 * escrita en el sitio. Sin eso habría que editar las 100 páginas por tema.
 *
 * ESTE ARCHIVO ES LA ÚNICA FUENTE, y corre en los dos lados: lo lee
 * herramientas/css-construir.js con `require` para escribir las variables de
 * cada tema dentro de css/tailwind.css, y lo lee el navegador para pintar la
 * rejilla de Configuración. Escrito dos veces se separarían a la primera
 * corrección, y el síntoma sería de los callados: la vista previa de
 * Configuración enseñando un rosa y la plataforma pintando otro.
 *
 * NINGUNA PALETA SE ELIGIÓ A OJO. Cada tono tiene EXACTAMENTE la misma
 * luminancia WCAG que el tono equivalente del tema Clásico, así que los 49
 * pares de color que el sitio usa de verdad (texto brand-600 sobre blanco,
 * brand-300 sobre brand-900, brand-900 sobre accent-500…) dan el mismo
 * contraste en todos los temas: ninguno puede quedar por debajo de AA "porque
 * quedaba más bonito". Lo comprueba herramientas/verificar-temas-plataforma.js,
 * y es la razón por la que acá van los hex escritos y no una cuenta en tiempo
 * de ejecución: el número que se verificó es el que se pinta.
 *
 * Es una preferencia POR NAVEGADOR (localStorage), como el modo claro/oscuro,
 * el Modo Adaptado y los temas de tablero: es de dónde se está mirando, no de
 * quién mira. No se sincroniza con la cuenta a propósito — la misma decisión
 * que ya toma js/progreso-usuario.js con el tema.
 */
(function () {
  "use strict";

  const KEY = "plataforma_tema_v1";
  // Antes se guardaba aparte la fuente del tema, para que el <head> la pidiera
  // a Google. Ya no hace falta (Quicksand está en css/fuentes.css, servida por
  // el sitio, y el navegador la baja solo cuando el tema la usa): la clave
  // vieja se borra al aplicar, para no dejar basura en el navegador de nadie.
  const KEY_FUENTE_VIEJA = "plataforma_tema_fuente_v1";
  const POR_OMISION = "clasico";

  const TEMAS = {
    clasico: {
      label: "Clásico",
      icono: "♟️",
      descripcion: "El azul y el ámbar de siempre.",
      brand: { 50: "#f0f4f8", 100: "#d9e2ec", 200: "#bcccdc", 300: "#9fb3c8", 350: "#8aa1b8", 400: "#627d98", 450: "#55708a", 500: "#486581", 600: "#334e68", 700: "#243b53", 800: "#102a43", 900: "#0a1f33", 950: "#071527" },
      accent: { 50: "#fffbea", 100: "#fdf3c7", 300: "#f7c948", 400: "#f0b429", 500: "#de911d", 600: "#cb6e17", 700: "#a85a0d", 900: "#7a3f06" },
      casillas: "clasico",
    },
    princesas: {
      label: "Princesas",
      icono: "👑",
      descripcion: "Rosados y dorados, con corazones de fondo y letra redondeada.",
      brand: { 50: "#fbf0f5", 100: "#f6dae6", 200: "#efbcd3", 300: "#e69abb", 350: "#de82a9", 400: "#c84f83", 450: "#bd3c74", 500: "#aa3668", 600: "#832c51", 700: "#63213e", 800: "#47172c", 900: "#371021", 950: "#280b17" },
      accent: { 50: "#fefaf2", 100: "#fcf1d9", 300: "#f8c959", 400: "#f5b317", 500: "#d19811", 600: "#ac7e13", 700: "#8e6811", 900: "#654a0b" },
      casillas: "rosado",
      casillasAdaptado: "rosadonegro",
      fuente: "Quicksand",
      decorado: "corazones",
    },
    unicornio: {
      label: "Unicornios",
      icono: "🦄",
      descripcion: "Lilas y turquesa, con estrellitas y letra redondeada.",
      brand: { 50: "#f7f1fb", 100: "#ebdbf6", 200: "#ddc0f0", 300: "#cba0e7", 350: "#bd89e0", 400: "#9f5dcc", 450: "#954ac6", 500: "#8a3cbd", 600: "#6a3090", 700: "#50256e", 800: "#3a194f", 900: "#2b123d", 950: "#1f0c2b" },
      accent: { 50: "#eefefd", 100: "#cffbf8", 300: "#0ae6d8", 400: "#09d5c7", 500: "#0fb5a9", 600: "#11968e", 700: "#0f7c74", 900: "#0a5953" },
      casillas: "lila",
      casillasAdaptado: "moradoclaro",
      fuente: "Quicksand",
      decorado: "estrellas",
    },
    sirenas: {
      label: "Sirenas",
      icono: "🧜‍♀️",
      descripcion: "Turquesas y coral, con burbujas y letra redondeada.",
      brand: { 50: "#e8f6f8", 100: "#c0e8ef", 200: "#8cd6e4", 300: "#53bfd4", 350: "#34adc5", 400: "#2f8596", 450: "#2a7686", 500: "#266a78", 600: "#1f535d", 700: "#173f46", 800: "#102d32", 900: "#0b2125", 950: "#07171a" },
      accent: { 50: "#fef9f8", 100: "#fdefeb", 300: "#fcc2b0", 400: "#faab92", 500: "#f28361", 600: "#e7562a", 700: "#c54018", 900: "#8f2d10" },
      casillas: "turquesa",
      fuente: "Quicksand",
      decorado: "burbujas",
    },
    galaxia: {
      label: "Galaxia",
      icono: "🌌",
      descripcion: "Violetas de noche, con cohetes cruzando el fondo.",
      brand: { 50: "#f5f2fb", 100: "#e5ddf7", 200: "#d1c3f1", 300: "#baa7e9", 350: "#aa92e2", 400: "#8767cf", 450: "#7a57ca", 500: "#6f49c6", 600: "#5636a1", 700: "#41297a", 800: "#2f1c5a", 900: "#231445", 950: "#190d33" },
      accent: { 50: "#fefaee", 100: "#fbf3d0", 300: "#f6cb1e", 400: "#e5b90a", 500: "#c19e10", 600: "#a08412", 700: "#836c10", 900: "#5e4d0a" },
      casillas: "morado",
      decorado: "estrellas",
      vuelan: "cohetes",
    },
    bosque: {
      label: "Bosque",
      icono: "🌳",
      descripcion: "Verdes y ámbar, con hojas de fondo.",
      brand: { 50: "#e5f8ee", 100: "#b7edd0", 200: "#74dea6", 300: "#32c878", 350: "#30b36d", 400: "#2c8b58", 450: "#277b4e", 500: "#237047", 600: "#1d5637", 700: "#16412a", 800: "#0f2f1e", 900: "#0a2315", 950: "#07180f" },
      accent: { 50: "#fefaf5", 100: "#fcf1e0", 300: "#f9c67a", 400: "#f7b046", 500: "#e28f12", 600: "#ba7815", 700: "#996313", 900: "#6d470c" },
      casillas: "verde",
      decorado: "hojas",
    },
    dragones: {
      label: "Dragones",
      icono: "🐉",
      descripcion: "Rojos y naranjas, con dragones tirando fuego al fondo.",
      brand: { 50: "#fbf1f0", 100: "#f5dbd9", 200: "#efbeb9", 300: "#e59f98", 350: "#dd887e", 400: "#c7584c", 450: "#ba483b", 500: "#a84035", 600: "#80332b", 700: "#622721", 800: "#461b16", 900: "#361310", 950: "#270d0a" },
      accent: { 50: "#fefbf7", 100: "#fdf1e4", 300: "#fac58f", 400: "#f9ae64", 500: "#ed8924", 600: "#c96f16", 700: "#a45c14", 900: "#76410d" },
      casillas: "fuego",
      decorado: "escamas",
      vuelan: "dragones",
    },
    magia: {
      label: "Magia",
      icono: "🪄",
      descripcion: "Añil y verde esmeralda, con magos lanzando hechizos al fondo.",
      brand: { 50: "#f2f3fb", 100: "#dfdff4", 200: "#c6c7eb", 300: "#abace1", 350: "#9699da", 400: "#6e71cc", 450: "#5f62c7", 500: "#5256c2", 600: "#3b3ea7", 700: "#2d2f7f", 800: "#20225a", 900: "#171943", 950: "#10112f" },
      accent: { 50: "#f0fef9", 100: "#d4fbee", 300: "#13eba3", 400: "#11d896", 500: "#0fb87f", 600: "#0c996a", 700: "#0a7e57", 900: "#075a3e" },
      casillas: "azul",
      fuente: "Cinzel",
      decorado: "lunas",
      vuelan: "magos",
    },
    /* El aspecto de tablero de control (turquesa y oscuro, como el que el dueño
     * trajo de muestra el 20/11/2026): fondo gris claro, encabezado blanco,
     * tarjetas con borde fino, botones de píldora y todo en Inter; en el panel,
     * el menú lateral oscuro, un banner con degradado, tarjetas de color y
     * gráficos (css/panel-jornada.css). Reemplazó al de Chessgora (crema y
     * dorado). NO se ofrece en Configuración (`oculto`) salvo a las cuentas
     * de la prueba del panel jornada, a las que js/panel-jornada.js se lo
     * enciende mientras no hayan elegido otro (y que pueden volver a él). Los tonos tienen la misma luminancia que el Clásico,
     * como todos: gris azulado en 50 y 100, turquesa del 200 en adelante y
     * rosado de acento. Las formas (`estilo`) las escribe
     * herramientas/css-construir.js. */
    jornada: {
      label: "Tablero de control",
      icono: "📊",
      descripcion: "Turquesa y rosado, con tarjetas de borde fino.",
      brand: { 50: "#eff4f6", 100: "#d8e3e6", 200: "#add0d7", 300: "#7ebac5", 350: "#59aab8", 400: "#368591", 450: "#2c7783", 500: "#236b77", 600: "#16535d", 700: "#0f3f48", 800: "#092d35", 900: "#072128", 950: "#04171d" },
      accent: { 50: "#fefafb", 100: "#fdeff3", 300: "#f7c0cd", 400: "#f3aabb", 500: "#e8849b", 600: "#d95d78", 700: "#cf2d4e", 900: "#961f33" },
      casillas: "turquesa",
      estilo: "jornada",
      oculto: true,
    },
  };

  /* La LETRA es una preferencia aparte del tema: quien quiere los colores de
   * Princesas puede querer otra letra, y quien lee con dificultad necesita una
   * letra clara con cualquier tema. «Como el tema» es la que trae quien nunca
   * eligió: los títulos con la letra del tema (Merriweather en el Clásico) y
   * el texto en Inter.
   *
   * `titulos` cambia lo que va en .font-serif (todos los títulos del sitio);
   * `texto`, todo lo demás. Solo cambian el texto las que se eligieron por
   * legibilidad: una letra decorativa en una tarea de veinte minutos cansa.
   * Las fuentes están en css/fuentes.css, servidas por el sitio, y el navegador
   * baja una solo si alguien la eligió. Las reglas las escribe
   * herramientas/css-construir.js bajo :root[data-letra="<id>"]. */
  const KEY_LETRA = "plataforma_letra_v1";
  const LETRA_POR_OMISION = "tema";

  const LETRAS = {
    tema: { label: "Como el tema", descripcion: "La que trae el tema que elegiste." },
    clasica: { label: "Clásica", descripcion: "Títulos con serifa y texto de siempre.", titulos: "Merriweather", texto: "Inter" },
    redondeada: { label: "Redondeada", descripcion: "Títulos suaves y redondos.", titulos: "Quicksand" },
    legible: { label: "Fácil de leer", descripcion: "Letras bien distintas entre sí, en todo el texto.", titulos: "Atkinson Hyperlegible", texto: "Atkinson Hyperlegible" },
    escolar: { label: "Escolar", descripcion: "Como escrita a mano, en todo el texto.", titulos: "Comic Neue", texto: "Comic Neue" },
    magica: { label: "Mágica", descripcion: "Títulos de libro antiguo de hechizos.", titulos: "Cinzel" },
  };

  function getPreference() {
    let id = POR_OMISION;
    try {
      id = localStorage.getItem(KEY) || POR_OMISION;
    } catch (e) {}
    return TEMAS[id] ? id : POR_OMISION;
  }

  /* Pone el atributo en <html>, que es lo único que decide qué paleta pinta:
   * las variables de cada tema viven en css/tailwind.css bajo
   * :root[data-tema="<id>"]. Un id que no exista no pinta nada y la plataforma
   * se ve como siempre, así que un valor raro en localStorage no rompe nada. */
  function aplicar() {
    const id = getPreference();
    const tema = TEMAS[id];
    const html = document.documentElement;
    if (id === POR_OMISION) html.removeAttribute("data-tema");
    else html.setAttribute("data-tema", id);

    try { localStorage.removeItem(KEY_FUENTE_VIEJA); } catch (e) {}
    pintarBarra(tema);
    aplicarLetra();
    return id;
  }

  function getLetra() {
    let id = LETRA_POR_OMISION;
    try {
      id = localStorage.getItem(KEY_LETRA) || LETRA_POR_OMISION;
    } catch (e) {}
    return LETRAS[id] ? id : LETRA_POR_OMISION;
  }

  function aplicarLetra() {
    if (typeof document === "undefined") return LETRA_POR_OMISION;
    const id = getLetra();
    const html = document.documentElement;
    if (id === LETRA_POR_OMISION) html.removeAttribute("data-letra");
    else html.setAttribute("data-letra", id);
    return id;
  }

  function setLetra(id) {
    if (!LETRAS[id]) id = LETRA_POR_OMISION;
    try {
      if (id === LETRA_POR_OMISION) localStorage.removeItem(KEY_LETRA);
      else localStorage.setItem(KEY_LETRA, id);
    } catch (e) {}
    aplicarLetra();
    return id;
  }

  /* El color de la barra del sistema en el celular (la app instalada) lo pone
   * herramientas/pwa-cabecera.py con el azul de siempre escrito a mano: con un
   * tema puesto quedaría una barra azul encima de un encabezado rosado. */
  function pintarBarra(tema) {
    if (typeof document === "undefined") return;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", tema.brand[800]);
  }

  /* Quien elige un tema en Configuración lo eligió: el panel jornada
   * (js/panel-jornada.js) ya no le pone el suyo encima. */
  const KEY_ELEGIDO = "plataforma_tema_elegido_v1";

  function setPreference(id) {
    if (!TEMAS[id]) id = POR_OMISION;
    try {
      localStorage.setItem(KEY, id);
      localStorage.setItem(KEY_ELEGIDO, "1");
    } catch (e) {}
    aplicar();
    return id;
  }

  const API = {
    TEMAS, POR_OMISION, KEY, KEY_ELEGIDO, getPreference, setPreference, aplicar,
    LETRAS, LETRA_POR_OMISION, KEY_LETRA, getLetra, setLetra,
  };

  // Corre en el navegador Y en Node (herramientas/css-construir.js y su
  // verificador lo cargan con require para no volver a escribir las paletas).
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof window !== "undefined") {
    window.TemasPlataforma = API;
    if (typeof document !== "undefined") aplicar();
  }
})();

/*! rev bfb5bbb0d2d82f9f */
