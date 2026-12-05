/* ===== De dónde salen las preguntas de un examen =====
 *
 * Un examen se arma con preguntas que YA existen y YA están verificadas.
 * No se inventa ninguna, que es la regla de este repositorio desde la
 * "Lucena" que no era Lucena: las posiciones salen de bancos que se
 * comprobaron con chess.js y con motor.
 *
 * Varios bancos, y cada uno trae de fábrica lo que un examen necesita:
 *
 *  - El banco del diagnóstico (centenares de preguntas en 9 áreas) — de acá salen
 *    las preguntas "sobre un tema de un curso": cada curso apunta a sus
 *    áreas en AREAS_DEL_CURSO. Ya no viaja al navegador (ver «Diagnóstico»
 *    en docs/decisiones/entrenamiento.md): `items()` lee el catálogo
 *    público y SIN respuestas de `js/diagnostico-catalogo.js` —alcanza
 *    para sortear y para la previsión de tiempo, que solo necesitan
 *    `área`, `peso` y `tipo`— y el contenido de verdad (enunciado,
 *    opciones, clave) lo entrega `diagnostico_items_para_examen()` por
 *    las pocas preguntas que de verdad se van a usar, recién al poner el
 *    examen (`completar()`, abajo). `js/diagnostico-items.js` —el banco
 *    entero, con las respuestas— no se publica.
 *  - `js/arbitraje-items.js` — 200 preguntas de reglamento, con su
 *    escalón y su cita del Handbook.
 *  - `js/aperturas-lineas.js` — 40 líneas, para "ejecuta esta apertura
 *    de una vez", sin pistas y sin deshacer.
 *  - `material/ponte-a-prueba/banco.js` — las 180 posiciones del libro «Ponte a
 *    prueba», en seis pruebas de 30, comprobadas con Stockfish. Cada una
 *    trae dos preguntas (cómo queda y cuál es la jugada) con crédito
 *    parcial para el papel; acá se toma la de la jugada, que es la que
 *    tiene una sola respuesta buena.
 *  - `material/mide-tu-fuerza/banco.js` y sus volúmenes (`mide-tu-fuerza-2` a `-10`) — los diez volúmenes del libro de
 *    tests «Mide tu fuerza» (45 tests de 8 cada uno), comprobados con
 *    Stockfish. Se pide la jugada que gana, como en el libro, con el tiempo
 *    del libro. Cada volumen se baja recién cuando el profesor elige esa
 *    fuente, y solo los que puede bajar (`cargarMideTuFuerza()`).
 *  - `entreno/data/temas.json` — los ejercicios de táctica de Entrenamiento
 *    («Ejercicios por tema»), de la base abierta de Lichess, tema por tema:
 *    clavada, tenedor, desviación, mate del pasillo… Se pide la PRIMERA
 *    jugada de la solución, que en un ejercicio de Lichess es la única que
 *    gana (ver «La táctica de Entrenamiento como fuente de examen» en
 *    docs/decisiones/seguimiento-del-alumno.md). Pesa casi 2 MB, así que se
 *    baja recién cuando el profesor elige esa fuente (`cargarTactica()`).
 *
 * Estos cuatro últimos SÍ viajan enteros al navegador de quien da clase,
 * con su respuesta: es la misma fuga que tenía el diagnóstico, pendiente
 * para otra vez.
 *
 * LO QUE ESTE ARCHIVO SEPARA, y es su razón de ser: cada pregunta se
 * parte en `visible` (lo que el alumno ve) y `clave` (la respuesta). La
 * clave viaja a `examen_items.clave`, una columna que el alumno no
 * puede leer — su examen se lo sirve `examen_para_alumno()`, que elige
 * columna por columna. Si `visible` se llevara la respuesta por
 * descuido, no fallaría nada: el examen se vería igual y se podría
 * aprobar mirando el código.
 *
 * Las opciones se barajan al armar el examen (acá para arbitraje/libro,
 * en diagnostico_items_para_examen() para el diagnóstico), y la clave
 * guarda el índice ya barajado. Así dos alumnos reciben el mismo examen
 * con las opciones en otro orden, y el número que queda guardado no dice
 * nada por sí solo.
 */
window.ExamenBanco = (function () {
  "use strict";

  /* Qué áreas del banco cubren cada curso. Es una decisión editorial y
     por eso está escrita, no deducida: el mismo criterio que
     AREA_DEL_CURSO de herramientas/curso-material.js, pero contra las
     nueve áreas del diagnóstico, que son las que tienen preguntas.
     Un curso que no esté acá no se puede examinar por curso — y se
     dice, en vez de devolver cero preguntas en silencio. */
  const AREAS_DEL_CURSO = {
    "fundamentos-del-ajedrez": ["reglas", "material"],
    "aperturas-y-defensas": ["apertura"],
    "calculo-y-visualizacion": ["calculo", "tactica"],
    "finales-practicos": ["finales"],
    "partidas-modelo": ["estrategia"],
    "estrategia-y-tactica": ["estrategia", "tactica"],
    "el-mapa-de-los-finales": ["finales"],
    "estrategia-en-el-final": ["finales", "estrategia"],
    "desequilibrios-de-material": ["material", "estrategia"],
    "preparacion-para-torneos": ["maestria", "calculo"],
    "rompe-el-estancamiento": ["estrategia", "calculo", "tactica"],
    "ganar-con-poco": ["estrategia", "finales"],
    "cambiar-o-no-cambiar": ["estrategia", "material"],
    "ideas-que-ganan-partidas": ["estrategia", "tactica", "finales"],
    "los-cimientos-del-ajedrez": ["tactica", "finales", "estrategia", "calculo", "apertura"],
    "una-clase-al-dia": ["estrategia", "tactica", "finales"],
  };

  /* Un sorteo que se puede repetir: con la misma semilla sale el mismo
     examen. Sirve para poder rearmar el examen de alguien y para que la
     comprobación no dependa del azar. */
  function azar(semilla) {
    let s = semilla >>> 0 || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5;  s >>>= 0;
      return s / 4294967296;
    };
  }

  function barajar(lista, rnd) {
    const a = lista.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* El catálogo público —solo id, área, peso y tipo, sin enunciado ni
     respuesta— alcanza para sortear cuáles preguntas tocan y para calcular
     cuántas hay y cuánto tiempo piden (minutosRecomendados solo mira `tipo` y
     `peso`). El contenido de verdad lo entrega el servidor, y solo para las
     pocas que de verdad se van a usar: ver completar(), más abajo. */
  function items() {
    return (window.DIAGNOSTICO_CATALOGO || []).slice();
  }

  function itemsArbitraje() {
    return (window.ARBITRAJE_ITEMS || []).slice();
  }

  function itemsLibro() {
    return (window.LIBRO_EXAMEN_ITEMS || []).slice();
  }

  function lineas() {
    const A = window.AperturasLineas;
    return (A && A.LINEAS) ? A.LINEAS.slice() : [];
  }

  /* ---------- La táctica de Entrenamiento ---------- */

  /* Qué grupos de «Ejercicios por tema» entran. Son los de táctica y mate;
     quedan fuera las fases, los objetivos, la duración y el origen, que no
     son un tema que se examine sino otra forma de cortar los mismos
     ejercicios. Y queda fuera el grupo `tactica` («Táctica de ataque»):
     esos 148 son de la casa, no traen rating y su dificultad habría que
     ponerla a ojo. */
  const TACTICA_GRUPOS = ["recommended", "motifs", "advanced", "mates", "mateThemes"];

  let tactica = null;          // { temas: [{key, nombre, grupo, ids}], ejercicios: {id: {...}} }
  let tacticaPromesa = null;

  /* El rating de Lichess pasado a la dificultad 1-5 del examen, en tramos
     de 400 desde 1000. No es un número a ojo: es el rating del ejercicio
     (lo calcula Lichess con quienes lo resolvieron), solo agrupado en los
     cinco escalones que el profesor elige y que ponderan la nota. */
  function pesoDeRating(r) {
    if (!r) return 0;
    if (r < 1000) return 1;
    if (r < 1400) return 2;
    if (r < 1800) return 3;
    if (r < 2200) return 4;
    return 5;
  }

  function cargarScript(src) {
    return new Promise((ok, mal) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => ok();
      s.onerror = () => mal(new Error("No se pudo cargar " + src));
      document.head.appendChild(s);
    });
  }

  /* Baja los ejercicios y lo que hace falta para pasarlos a pregunta
     (chess.js para la jugada, ComandosTablero para escribirla en español).
     `datos` es para la comprobación, que ya los tiene en la mano. */
  function cargarTactica(datos) {
    if (datos) { tactica = prepararTactica(datos); return Promise.resolve(tactica); }
    if (tactica) return Promise.resolve(tactica);
    if (!tacticaPromesa) {
      tacticaPromesa = Promise.all([
        window.Chess ? null : cargarScript("js/vendor/chess.js"),
        window.ComandosTablero ? null : cargarScript("js/comandos-tablero.js"),
        fetch("entreno/data/temas.json").then((r) => {
          if (!r.ok) throw new Error("No se pudieron bajar los ejercicios de táctica (" + r.status + ").");
          return r.json();
        }),
      ]).then(([, , d]) => { tactica = prepararTactica(d); return tactica; })
        .catch((e) => { tacticaPromesa = null; throw e; });
    }
    return tacticaPromesa;
  }

  function prepararTactica(d) {
    const temas = [];
    (d.groups || []).forEach((g) => {
      const grupo = g.id.replace(/^puzzle:/, "");
      if (!TACTICA_GRUPOS.includes(grupo)) return;
      (g.themes || []).forEach((t) => {
        // «Jaque mate» está en dos grupos (Mates y Objetivos): una vez basta.
        if (temas.some((x) => x.key === t.key)) return;
        const ids = ((d.themes || {})[t.key] || []).filter((id) => {
          const e = (d.puzzles || {})[id];
          // Una subpromoción no entra: la base califica la jugada por su
          // casilla de salida y de llegada, así que coronar dama donde había
          // que coronar caballo contaría como buena.
          return e && e.fen && e.solution && e.solution.length && pesoDeRating(e.rating) &&
                 !/=[RBN]/.test(e.solution[0]);
        });
        if (ids.length) temas.push({ key: t.key, nombre: t.name, grupo: g.title.replace(/M[aá]s »$/, "").trim(), ids });
      });
    });
    return { temas, ejercicios: d.puzzles || {} };
  }

  function tacticaCargada() { return !!tactica; }

  /* Los temas para el selector: [{valor, texto, grupo}]. Vacío mientras no
     se cargó. */
  function temasDeTactica() {
    return tactica ? tactica.temas.map((t) => ({ valor: t.key, texto: `${t.nombre} (${t.ids.length})`, grupo: t.grupo })) : [];
  }

  function nombreDeTema(key) {
    const t = tactica && tactica.temas.find((x) => x.key === key);
    return t ? t.nombre : key;
  }

  function candidatosTactica(op, min, max) {
    if (!tactica) return [];
    const t = tactica.temas.find((x) => x.key === op.tema) || tactica.temas[0];
    if (!t) return [];
    return t.ids.map((id) => ({ id, peso: pesoDeRating(tactica.ejercicios[id].rating), tema: t }))
      .filter((c) => c.peso >= min && c.peso <= max);
  }

  /* Un ejercicio de Entrenamiento como pregunta de jugada. Vale la primera
     jugada de la solución y, además, cualquier jugada que dé mate: un mate
     nunca es una respuesta mala, y en Entrenamiento también se acepta
     (EjercicioTablero.esAcierto). Si la jugada guardada no fuera legal en
     su posición, el ejercicio no entra (devuelve null) en vez de entrar con
     una clave que nadie puede acertar. */
  function deTactica(c) {
    const e = tactica.ejercicios[c.id];
    const g = new window.Chess(e.fen);
    const mov = g.move(e.solution[0], { sloppy: true });
    if (!mov) return null;
    g.undo();
    const jugadas = [{ from: mov.from, to: mov.to }];
    g.moves({ verbose: true }).forEach((m) => {
      g.move(m);
      const mate = g.in_checkmate();
      g.undo();
      if (mate && !jugadas.some((j) => j.from === m.from && j.to === m.to)) jugadas.push({ from: m.from, to: m.to });
    });
    const color = g.turn() === "w" ? "blancas" : "negras";
    const es = (window.ComandosTablero && window.ComandosTablero.sanEspanol) || ((x) => x);
    return {
      tipo: "jugada",
      banco: "tactica",
      item_id: c.id,
      area: c.tema.nombre,
      peso: c.peso,
      visible: {
        enunciado: `Juegan las ${color}: ${e.mate ? "encuentra el mate" : "encuentra la mejor jugada"}.`,
        fen: e.fen,
        explica: `${c.tema.nombre}. La solución: ${e.solution.map(es).join(" ")}` +
                 ` — Ejercicio de Lichess de dificultad ${e.rating}.`,
      },
      clave: { jugadas },
    };
  }

  /* Un ejercicio dado (por id y tema) como pregunta: la misma deTactica().
     La usa herramientas/rangos-examen-banco.js, que arma el banco de los
     exámenes de rango; así la conversión sigue siendo una sola. Devuelve null
     si el ejercicio no está entre los de examen (subpromoción, sin rating…). */
  function preguntaDeTactica(id, temaKey) {
    if (!tactica) throw new Error("Los ejercicios de táctica todavía no están cargados.");
    const t = tactica.temas.find((x) => x.key === temaKey);
    if (!t || !t.ids.includes(id)) return null;
    return deTactica({ id, peso: pesoDeRating(tactica.ejercicios[id].rating), tema: t });
  }

  /* ---------- Pasar una pregunta del banco al examen ---------- */

  /* Las preguntas del diagnóstico que ya se sortearon (por item_id) con su
     contenido real y su clave, listas para crear_examen() — exactamente el
     mismo formato que armaban antes deOpcion/deJugada/deCasilla, ahora
     construido en el servidor (diagnostico_items_para_examen) para que su
     respuesta no pase por este navegador. Se llama una sola vez, al poner el
     examen: ver completar(), más abajo. */

  function deArbitraje(it, rnd) {
    const conIndice = it.opciones.map((texto, i) => ({ texto, i }));
    const mezcladas = barajar(conIndice, rnd);
    const correcta = mezcladas.findIndex((o) => o.i === it.correcta);
    return {
      tipo: "opcion",
      banco: "arbitraje",
      item_id: it.id,
      area: it.area,
      peso: it.peso || it.escalon || 1,
      visible: {
        enunciado: it.enunciado,
        opciones: mezcladas.map((o) => o.texto),
        fen: null,
        // La cita del Handbook es parte de la corrección, no del
        // enunciado: va donde va la explicación.
        explica: (it.explica || "") + (it.fuente ? " — Fuente: " + it.fuente : ""),
      },
      clave: { correcta: String(correcta) },
    };
  }

  /* Una posición del libro «Ponte a prueba»: la pregunta de la jugada, con
     sus cuatro opciones barajadas. En el libro una opción mala resta y una
     aceptable suma 1; el examen de la plataforma califica bien o mal, así
     que acá vale la buena y nada más. */
  function deLibro(it, rnd) {
    const conIndice = it.jugada.opciones.map((texto, i) => ({ texto, i }));
    const mezcladas = barajar(conIndice, rnd);
    const correcta = mezcladas.findIndex((o) => o.i === it.jugada.correcta);
    return {
      tipo: "opcion_tablero",
      banco: "libro",
      item_id: it.id,
      area: it.grupo,
      peso: it.peso,
      visible: {
        enunciado: "Las negras acaban de jugar …" + it.ultima + ". Juegan las blancas: ¿cuál es la mejor jugada?",
        opciones: mezcladas.map((o) => o.texto),
        fen: it.fen,
        explica: it.explica || "",
      },
      clave: { correcta: String(correcta) },
    };
  }

  function candidatosLibro(op, min, max) {
    const prueba = parseInt(op.prueba, 10) || 0;
    return itemsLibro().filter((it) =>
      it.peso >= min && it.peso <= max && (!prueba || it.prueba === prueba));
  }

  /* ---------- El banco de tests «Mide tu fuerza» ---------- */

  /* Diez volúmenes de 45 tests de 8 posiciones (ver «El banco de ejercicios
     "Mide tu fuerza"» en docs/decisiones/cursos-y-material.md). Cada volumen
     es su propio material, detrás del candado del worker: el banco de cada uno
     se baja de material/<producto>/banco.js, y solo le llega a quien puede
     bajar ESE volumen. Los diez usan el mismo nombre global
     (MIDE_TU_FUERZA / MIDE_TU_FUERZA_ITEMS), así que se bajan de a uno y cada
     uno se guarda aparte antes de pedir el siguiente: cargados juntos, uno
     pisaría al otro. */
  const MTF_VOLUMENES = 10;
  function productoMtf(v) { return v === 1 ? "mide-tu-fuerza" : "mide-tu-fuerza-" + v; }

  let mtf = null;              // { volumenes: [{ v, libro, items }] }
  let mtfPromesa = null;

  function cargarScriptMtf(src) {
    return new Promise((ok) => {
      window.MIDE_TU_FUERZA = undefined;
      window.MIDE_TU_FUERZA_ITEMS = undefined;
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => {
        const libro = window.MIDE_TU_FUERZA, items = window.MIDE_TU_FUERZA_ITEMS;
        window.MIDE_TU_FUERZA = undefined;
        window.MIDE_TU_FUERZA_ITEMS = undefined;
        s.remove();
        ok(libro && Array.isArray(items) ? { libro, items } : null);
      };
      // El worker le contesta 403 a quien no tiene ese volumen: no es un
      // error, es que ese volumen no se ofrece.
      s.onerror = () => { s.remove(); ok(null); };
      document.head.appendChild(s);
    });
  }

  /* Baja los volúmenes pedidos (los que puede bajar quien arma el examen) y
     chess.js, que hace falta para aceptar también cualquier mate. `datos` es
     para la comprobación: [{ libro, items }] ya leídos. */
  function cargarMideTuFuerza(volumenes, datos) {
    if (datos) { mtf = prepararMtf(datos); return Promise.resolve(mtf); }
    if (mtf) return Promise.resolve(mtf);
    if (!mtfPromesa) {
      mtfPromesa = (async () => {
        if (!window.Chess) await cargarScript("js/vendor/chess.js");
        const leidos = [];
        for (const v of volumenes) {
          const d = await cargarScriptMtf("material/" + productoMtf(v) + "/banco.js");
          if (d) leidos.push(d);
        }
        if (!leidos.length) throw new Error("No se pudo bajar ningún volumen de «Mide tu fuerza».");
        mtf = prepararMtf(leidos);
        return mtf;
      })().catch((e) => { mtfPromesa = null; throw e; });
    }
    return mtfPromesa;
  }

  function prepararMtf(leidos) {
    const volumenes = leidos.map((d) => ({ v: d.libro.VOLUMEN, libro: d.libro, items: d.items }))
      .sort((a, b) => a.v - b.v);
    return { volumenes };
  }

  function mtfCargado() { return !!mtf; }

  /* El test, con su tema y su nivel. El tema de cada test es el de su lugar
     en la lista de temas del volumen (los volúmenes 7 en adelante cambian
     tres temas), y el nivel, el tramo de quince al que pertenece. */
  function testMtf(vol, t) {
    const temas = vol.libro.TEMAS;
    const tema = temas[(t - 1) % temas.length];
    const nivel = vol.libro.NIVELES[Math.ceil(t / temas.length) - 1];
    return { tema, nivel };
  }

  /* Las opciones del selector: por volumen, el volumen entero, cada nivel
     entero y cada uno de los 45 tests. El valor es «v» (todo el volumen),
     «v:n1» (un nivel) o «v:7» (un test). */
  function testsDeMideTuFuerza() {
    if (!mtf) return [];
    const salida = [];
    mtf.volumenes.forEach((vol) => {
      const grupo = "Volumen " + vol.v;
      const n = vol.items.length;
      const tests = Math.max(...vol.items.map((it) => it.test));
      salida.push({ valor: String(vol.v), texto: `Volumen ${vol.v} entero (${n} posiciones)`, grupo });
      vol.libro.NIVELES.forEach((nv) => {
        const cuantas = vol.items.filter((it) => it.nivel === nv.n).length;
        salida.push({ valor: `${vol.v}:n${nv.n}`, texto: `${nv.nombre} entero (${cuantas} posiciones)`, grupo });
      });
      for (let t = 1; t <= tests; t++) {
        const { tema, nivel } = testMtf(vol, t);
        salida.push({ valor: `${vol.v}:${t}`, texto: `Test ${t} · ${tema.nombre} · ${nivel.nombre.toLowerCase()} (${nivel.minutos} min)`, grupo });
      }
    });
    return salida;
  }

  /* Cómo se llama lo elegido, para el título del examen. */
  function nombreDeMideTuFuerza(valor) {
    const m = /^(\d+)(?::(n?)(\d+))?$/.exec(String(valor || ""));
    if (!m || !mtf) return "Mide tu fuerza";
    const vol = mtf.volumenes.find((x) => x.v === +m[1]);
    if (!vol) return "Mide tu fuerza";
    const base = "Mide tu fuerza " + vol.v;
    if (!m[3]) return base;
    if (m[2]) {
      const nv = vol.libro.NIVELES.find((x) => x.n === +m[3]);
      return base + ", " + (nv ? nv.nombre.toLowerCase() : "nivel " + m[3]);
    }
    return base + ", test " + m[3] + " (" + testMtf(vol, +m[3]).tema.nombre.toLowerCase() + ")";
  }

  function candidatosMtf(op, min, max) {
    if (!mtf) return [];
    const m = /^(\d+)(?::(n?)(\d+))?$/.exec(String(op.mtf || ""));
    const vol = m ? mtf.volumenes.find((x) => x.v === +m[1]) : mtf.volumenes[0];
    if (!vol) return [];
    return vol.items.filter((it) => {
      if (m && m[3]) {
        if (m[2] ? it.nivel !== +m[3] : it.test !== +m[3]) return false;
      }
      const peso = pesoDeRating(it.rating);
      return peso >= min && peso <= max;
    }).map((it) => ({ it, vol, peso: pesoDeRating(it.rating) }));
  }

  /* Una posición del libro como pregunta de jugada, igual que la táctica de
     Entrenamiento: vale la jugada del libro —la única que gana, comprobada
     con Stockfish— y, además, cualquier jugada que dé mate. El enunciado dice
     el tema, como el título del test en el libro, y la última jugada del
     rival, como el recuadro de cada diagrama. La solución y la línea van en
     `explica`, que el alumno no ve: solo el informe del profesor. Si la
     jugada guardada no fuera legal, la posición no entra (null). */
  function deMideTuFuerza(c) {
    const it = c.it;
    const g = new window.Chess(it.fen);
    // Se busca entre las legales, no se juega: la base califica por casillas,
    // así que alcanza con que de esa casilla a esa haya una jugada legal (y
    // así no se corona en dama escrita a mano: ver verificar-coronacion.js).
    const mov = g.moves({ verbose: true }).find((m) => m.from === it.solucion.from && m.to === it.solucion.to);
    if (!mov) return null;
    const jugadas = [{ from: mov.from, to: mov.to }];
    g.moves({ verbose: true }).forEach((m) => {
      g.move(m);
      const mate = g.in_checkmate();
      g.undo();
      if (mate && !jugadas.some((j) => j.from === m.from && j.to === m.to)) jugadas.push({ from: m.from, to: m.to });
    });
    const { tema, nivel } = testMtf(c.vol, it.test);
    const juegan = it.juegan === "w" ? "blancas" : "negras";
    const rival = it.juegan === "w" ? "negras" : "blancas";
    const ultima = it.ultima ? ` Las ${rival} acaban de jugar ${it.juegan === "w" ? "…" : ""}${it.ultima}.` : "";
    return {
      tipo: "jugada",
      banco: "mide-tu-fuerza",
      item_id: it.id,
      area: tema.nombre,
      peso: c.peso,
      // El rating de la posición (el de Lichess): la clase en vivo lo usa
      // para los puntos, como en la ronda de Táctica. La base no lo guarda.
      rating: it.rating,
      // El tiempo que el libro le da a cada posición de su nivel (el test de
      // 8 dura 30, 40 o 50 minutos). Lo lee minutosRecomendados(); la base
      // no lo guarda (crear_examen() solo lee sus columnas).
      segundos_libro: Math.round(nivel.minutos * 60 / (c.vol.libro.POR_TEST || 8)),
      visible: {
        enunciado: `${tema.nombre}.${ultima} Juegan las ${juegan}: encuentra la jugada que gana.`,
        fen: it.fen,
        explica: `La solución: ${it.linea}. ${it.explica || ""} — «Mide tu fuerza», volumen ${c.vol.v}, test ${it.test}, posición ${it.n}.`.replace(/\s+/g, " ").trim(),
      },
      // La dificultad de la posición (su `elo`) va en la clave, que el alumno
      // no lee: con ella y lo que acertó sale su fuerza con la tabla del libro
      // (js/mtf-fuerza.js). El alumno no la necesita, y en `visible` le
      // diría cuáles son las difíciles.
      clave: { jugadas, elo: it.elo },
    };
  }

  /* Ejecutar una apertura: se le pide la línea entera de su color, de
     una vez. La dificultad sale del `nivel` de la línea y de cuántas
     jugadas le tocan — memorizar diez es más que memorizar cuatro. */
  function deLinea(linea) {
    const A = window.AperturasLineas;
    const mias = A && A.jugadasDelAlumno ? A.jugadasDelAlumno(linea) : [];
    const cuantas = mias.length || linea.jugadas.length;
    const peso = Math.max(1, Math.min(5, (linea.nivel || 1) + (cuantas >= 8 ? 2 : cuantas >= 5 ? 1 : 0)));
    return {
      tipo: "linea",
      banco: "aperturas",
      item_id: linea.id,
      area: "apertura",
      peso: peso,
      visible: {
        enunciado: "Ejecuta " + linea.nombre + (linea.apertura ? " (" + linea.apertura + ")" : "") +
          ". Juegas con " + (linea.color === "w" ? "blancas" : "negras") +
          ": da todas tus jugadas, sin pistas y sin deshacer.",
        linea_id: linea.id,
        color: linea.color,
        jugadas_rival: linea.jugadas,
        explica: linea.clave || linea.idea || "",
      },
      // La línea entera, en orden. O la da completa o no la da.
      clave: { jugadas: linea.jugadas },
    };
  }

  /* ---------- Armar el examen ---------- */

  /* Reparte `cantidad` preguntas entre los pesos pedidos lo más parejo
     posible, y si un peso no tiene suficientes tira del resto: un
     examen que pide 10 y devuelve 6 porque un escalón estaba flaco es
     peor que uno con la mezcla corrida. */
  function sortear(candidatos, cantidad, rnd) {
    const porPeso = new Map();
    candidatos.forEach((it) => {
      if (!porPeso.has(it.peso)) porPeso.set(it.peso, []);
      porPeso.get(it.peso).push(it);
    });
    const pesos = [...porPeso.keys()].sort((a, b) => a - b);
    pesos.forEach((p) => porPeso.set(p, barajar(porPeso.get(p), rnd)));

    const salida = [];
    let i = 0;
    while (salida.length < cantidad) {
      let sumo = false;
      for (const p of pesos) {
        if (salida.length >= cantidad) break;
        const lista = porPeso.get(p);
        if (lista.length) { salida.push(lista.shift()); sumo = true; }
      }
      if (!sumo) break;   // se acabaron las preguntas que cumplen
      if (++i > 1000) break;
    }
    return salida;
  }

  /* opciones:
       { fuente: 'curso' | 'areas' | 'arbitraje' | 'linea' | 'libro' | 'tactica' | 'mide-tu-fuerza',
         curso, areas: [], linea_id, prueba, tema, mtf, cantidad, dificultad: {min, max}, semilla }
     `prueba` (1 a 6) es solo del libro; vacía, las seis. `tema` es solo de
     la táctica, y exige haber llamado antes a cargarTactica(). `mtf` es solo
     de «Mide tu fuerza» («3», «3:n2» o «3:17»: el volumen, un nivel o un
     test), y exige haber llamado antes a cargarMideTuFuerza(). */
  function armar(op) {
    const rnd = azar(op.semilla || Math.floor(Math.random() * 1e9));
    const min = Math.max(1, (op.dificultad && op.dificultad.min) || 1);
    const max = Math.min(5, (op.dificultad && op.dificultad.max) || 5);
    const cantidad = Math.max(1, Math.min(100, op.cantidad || 10));

    if (op.fuente === "linea") {
      const l = lineas().find((x) => x.id === op.linea_id);
      if (!l) throw new Error("Esa línea de apertura ya no está en el banco.");
      return [deLinea(l)];
    }

    if (op.fuente === "arbitraje") {
      const cand = itemsArbitraje().filter((it) => {
        const p = it.peso || it.escalon || 1;
        return p >= min && p <= max && (!op.areas || !op.areas.length || op.areas.includes(it.area));
      });
      return sortear(cand, cantidad, rnd).map((it) => deArbitraje(it, rnd));
    }

    if (op.fuente === "libro") {
      return sortear(candidatosLibro(op, min, max), cantidad, rnd).map((it) => deLibro(it, rnd));
    }

    if (op.fuente === "tactica") {
      if (!tactica) throw new Error("Los ejercicios de táctica todavía se están cargando.");
      return sortear(candidatosTactica(op, min, max), cantidad, rnd).map(deTactica).filter(Boolean);
    }

    if (op.fuente === "mide-tu-fuerza") {
      if (!mtf) throw new Error("El banco de «Mide tu fuerza» todavía se está cargando.");
      // Un test entero sale en el orden del libro (de la posición 1 a la 8):
      // es el test, no un sorteo. Uno más ancho (un nivel, el volumen) se
      // sortea por dificultad como las demás fuentes.
      const cand = candidatosMtf(op, min, max);
      const elegidas = /:\d+$/.test(String(op.mtf || "")) && cantidad >= cand.length
        ? cand.slice().sort((a, b) => a.it.n - b.it.n)
        : sortear(cand, cantidad, rnd);
      return elegidas.map(deMideTuFuerza).filter(Boolean);
    }

    let areas = op.areas || [];
    if (op.fuente === "curso") {
      areas = AREAS_DEL_CURSO[op.curso] || [];
      if (!areas.length) {
        // Se dice, no se devuelve un examen vacío: un curso sin áreas
        // daría cero preguntas y el profesor no sabría por qué.
        throw new Error("De ese curso todavía no hay preguntas de examen.");
      }
    }

    const cand = items().filter((it) =>
      it.peso >= min && it.peso <= max && (!areas.length || areas.includes(it.area)));
    // Todavía sin `visible`/`clave`: eso lo entrega el servidor, y solo para
    // estas pocas (completar(), más abajo) — nunca el banco entero.
    return sortear(cand, cantidad, rnd).map((it) => ({
      tipo: it.tipo, banco: "diagnostico", item_id: it.id, area: it.area, peso: it.peso,
    }));
  }

  /* De las preguntas que armar() devolvió, completa con su contenido real y
     su clave las que todavía no lo tienen —las del diagnóstico, sorteadas
     sobre el catálogo sin respuestas—. Arbitraje, apertura y libro ya las
     traen completas desde armar(), así que no se tocan. Se llama una sola
     vez, al poner el examen: resortear acá mandaría un examen distinto del
     que se le mostró al profesor (ver el comentario de refrescarPrevision()
     en js/examenes.js). */
  async function completar(items) {
    const faltan = items.filter((it) => it.banco === "diagnostico" && !it.visible);
    if (!faltan.length) return items;
    const ids = faltan.map((it) => it.item_id);
    const { data, error } = await sb.rpc("diagnostico_items_para_examen", { p_ids: ids });
    if (error) throw new Error(error.message);
    const porId = {};
    (data || []).forEach((it) => { porId[it.item_id] = it; });
    return items.map((it) => {
      if (it.banco !== "diagnostico" || it.visible) return it;
      const it2 = porId[it.item_id];
      if (!it2) throw new Error("Una pregunta del banco ya no está disponible: vuelve a armar el examen.");
      return it2;
    });
  }

  /* Cuántas preguntas hay de verdad para lo que se está pidiendo. La
     pantalla lo usa para no dejar pedir 40 cuando hay 12: pedir más de
     las que existen daría un examen más corto sin decir por qué. */
  function disponibles(op) {
    const min = Math.max(1, (op.dificultad && op.dificultad.min) || 1);
    const max = Math.min(5, (op.dificultad && op.dificultad.max) || 5);
    if (op.fuente === "linea") return 1;
    if (op.fuente === "arbitraje") {
      return itemsArbitraje().filter((it) => {
        const p = it.peso || it.escalon || 1;
        return p >= min && p <= max && (!op.areas || !op.areas.length || op.areas.includes(it.area));
      }).length;
    }
    if (op.fuente === "libro") return candidatosLibro(op, min, max).length;
    if (op.fuente === "tactica") return candidatosTactica(op, min, max).length;
    if (op.fuente === "mide-tu-fuerza") return candidatosMtf(op, min, max).length;
    let areas = op.areas || [];
    if (op.fuente === "curso") areas = AREAS_DEL_CURSO[op.curso] || [];
    return items().filter((it) =>
      it.peso >= min && it.peso <= max && (!areas.length || areas.includes(it.area))).length;
  }

  function cursosConPreguntas() {
    return Object.keys(AREAS_DEL_CURSO);
  }

  /* ---------- Cuánto tiempo pedir ---------- */

  /* Cuánto lleva cada tipo de pregunta, en segundos y a dificultad media.
     No son números inventados al aire: salen de lo que hay que HACER en
     cada una. Leer un enunciado y elegir entre cuatro frases no es lo
     mismo que mirar una posición, y mirarla no es lo mismo que calcular
     la jugada que la resuelve. */
  const SEGUNDOS_BASE = {
    opcion: 60,          // se lee y se elige
    opcion_tablero: 90,  // + hay que leer la posición
    casilla: 75,         // mirar el tablero y señalar una casilla
    jugada: 120,         // hay que calcular, no reconocer
  };
  const SEGUNDOS_POR_JUGADA_DE_LINEA = 30;
  const MINIMO_DE_UNA_LINEA = 90;

  /* Que una pregunta de opción de dificultad media dé justo 60 s no es
     casualidad ni se puede bajar sin pensarlo: es el mismo minuto por
     pregunta que exige crear_examen(). Con bases más cortas el mínimo
     tapaba el cálculo casi siempre y el "recomendado" devolvía la
     cantidad de preguntas y nada más — o sea, no recomendaba nada, y se
     veía igual de bien en pantalla. */

  /* La dificultad estira o encoge ese rato, centrada en el peso 3: una
     de peso 1 se contesta en el 70 % del tiempo y una de peso 5 pide un
     30 % más. */
  function factorDePeso(peso) {
    const p = Math.max(1, Math.min(5, peso || 3));
    return 1 + 0.15 * (p - 3);
  }

  /* Cuántas jugadas le tocan DE VERDAD al alumno en esa línea. La línea
     guardada incluye las del rival, así que contarlas todas doblaría el
     tiempo. Se lee de AperturasLineas, que es donde vive esa cuenta. */
  function jugadasDelAlumnoDe(item) {
    const clave = (item.clave && item.clave.jugadas) || [];
    const l = lineas().find((x) => x.id === item.item_id);
    if (!l) return Math.max(1, Math.ceil(clave.length / 2));
    const A = window.AperturasLineas;
    const mias = A && A.jugadasDelAlumno ? A.jugadasDelAlumno(l) : [];
    return mias.length || Math.max(1, Math.ceil((l.jugadas || []).length / 2));
  }

  /* El tiempo que se le recomienda al profesor, calculado sobre las
     preguntas que de verdad le tocaron al examen — no sobre "cuántas
     pidió". Diez de opción fáciles y diez de jugada difíciles no duran
     lo mismo, y proponer el mismo número para las dos sería proponer
     cualquier cosa.

     El `Math.max` contra `minimo` NO es una precaución de más: es lo que
     impide que el sitio le proponga al profesor un número que su propio
     servidor va a rechazar. `crear_examen()` exige un minuto por
     pregunta, y diez preguntas de opción fáciles suman 5 minutos de
     cálculo — o sea que sin ese tope el botón fallaría con el número que
     la misma pantalla acababa de recomendar. */
  function minutosRecomendados(items) {
    const lista = items || [];
    const porTipo = {};
    let segundos = 0;
    lista.forEach((it) => {
      porTipo[it.tipo] = (porTipo[it.tipo] || 0) + 1;
      if (it.tipo === "linea") {
        // Acá NO se multiplica por el peso: el peso de una línea ya se
        // calcula a partir de cuántas jugadas tiene (ver deLinea), así
        // que aplicarlo otra vez sería contar lo mismo dos veces.
        segundos += Math.max(MINIMO_DE_UNA_LINEA,
          jugadasDelAlumnoDe(it) * SEGUNDOS_POR_JUGADA_DE_LINEA);
      } else if (it.segundos_libro) {
        // «Mide tu fuerza» trae el tiempo de su libro (un test de 8 en 30, 40
        // o 50 minutos, según el nivel): el método del libro es ese reloj, y
        // la tabla de fuerza se calculó con él. Acá tampoco se multiplica por
        // el peso, que ya está en el tiempo del nivel.
        segundos += it.segundos_libro;
      } else {
        segundos += (SEGUNDOS_BASE[it.tipo] || SEGUNDOS_BASE.opcion) * factorDePeso(it.peso);
      }
    });
    const minimo = Math.max(1, lista.length);
    return {
      minutos: Math.max(minimo, Math.ceil(segundos / 60), 1),
      minimo: minimo,
      porTipo: porTipo,
    };
  }

  return { AREAS_DEL_CURSO, armar, completar, disponibles, cursosConPreguntas, minutosRecomendados,
           cargarTactica, tacticaCargada, temasDeTactica, nombreDeTema, preguntaDeTactica,
           MTF_VOLUMENES, productoMtf, cargarMideTuFuerza, mtfCargado, testsDeMideTuFuerza, nombreDeMideTuFuerza,
           _barajar: barajar, _azar: azar };
})();

/*! rev bfb5bbb0d2d82f9f */
