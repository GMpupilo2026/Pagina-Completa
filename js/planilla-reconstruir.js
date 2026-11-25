/* La partida entera a partir de la foto de las DOS planillas de una mesa.

   Lo usa «Generar PGN» de «Planillas y Drive» en la organización de la
   Mesa del árbitro (centroamericano-mesas.html), en su propio hilo
   (js/planilla-reconstruir-worker.js). Ver «Leer la partida de las planillas»
   en docs/decisiones/juegos-y-torneos.md.

   - hojasDeLaFoto(palabras): las palabras que devuelve Google Vision (texto y
     caja) → lo escrito en cada celda de cada planilla, en orden de media
     jugada. Se guía por los NÚMEROS IMPRESOS de la planilla (1 a 60, en tres
     bloques): cada columna de números da la altura de cada renglón y dónde
     empiezan Blancas y Negras, también con la foto torcida. Si no encuentra
     números, cae al orden por filas de js/planilla-ocr.js (una sola hoja).
   - reconstruir(Chess, hojas, opciones): la partida LEGAL que mejor explica lo
     escrito en todas las hojas a la vez. No decide jugada por jugada: lleva
     muchas continuaciones en paralelo (búsqueda en haz) y al final se queda
     con la que menos se aparta de lo escrito. Aguanta que una planilla se
     salte o repita un renglón y una celda que no se entiende, si lo que viene
     después confirma el camino. Cuando varias jugadas seguidas no encajan con
     NINGUNA continuación legal, corta: lo de ahí en adelante es «ilegible» y
     no se sigue buscando.
   - encadenar(porFoto): la partida larga que SIGUE en otra planilla. Recibe las
     hojas de la planilla 1, de la 2 y de la 3 (en ese orden) y las pega: el
     renglón 1 de la planilla 2 es la jugada 61, no otra copia de la jugada 1.
   - aPgn(Chess, resultado, cabecera): el PGN de lo que se pudo salvar; si se
     cortó, la partida termina en «*» y un comentario dice desde dónde.
   - lectura(que, extra, datos): lo que baja «Descargar la lectura» (el
     Centroamericano y el Lector de planilla): las palabras de Vision tal cual,
     las celdas y la partida que salió, para revisar por qué se leyó mal.
   - enHilo(hojas, alProgresar): reconstruir() en su propio hilo
     (js/planilla-reconstruir-worker.js), solo en una página. Una sola copia
     para el Centroamericano, el Lector de planilla y «Anota tu partida».

   Pura (sin navegador): la prueba herramientas/verificar-planilla-reconstruir.js. */
(function (raiz) {
  "use strict";

  const PO = raiz.PlanillaOcr || (typeof require === "function" ? require("./planilla-ocr.js") : null);

  // --------------------------------------------------------------- distancia
  // Las confusiones de la letra a mano (y del lector) cuestan menos que un
  // cambio cualquiera: un «5» por una «s» es casi la misma jugada.
  const PARECIDAS = ["0O", "0o", "oO", "0D", "1l", "1I", "lI", "1i", "5s", "5S", "2z", "2Z", "6b", "8B", "9g", "gq", "4A", "ce", "ft", "hb", "nh", "7f", "38", "aA", "cC", "tT", "dD", "rR", "bB", "4a", "eC", "5f", "4u", "4y", "7z", "7t",
    // de las dos lecturas de verdad de Pareo (17 y 18/11): «Od» por Dd7, «CFB» por Cf6, «96» por a6, «Tas» por Ta8,
    // «Te%» por Te8, «43» por d3
    "OD", "6B", "9a", "8s", "8S", "8%", "4d",
    // de la primera foto de verdad de la Eliminatoria de Pérez Zeledón (22/11): «£3» por f3, «TdG» por Td6,
    // «AcH» y «Act» por Ac4, «Jh6» por Dh6, «Q5» por a5
    "£f", "6G", "4H", "4t", "JD", "Qa"];
  const CASI = new Set();
  PARECIDAS.forEach((p) => { CASI.add(p[0] + p[1]); CASI.add(p[1] + p[0]); });
  // La misma letra en mayúscula o minúscula casi no cuesta: hay planillas enteras con las piezas en minúscula
  // («bxe5» por el alfil, «rf1» por la torre; Centroamericano 2026). Si las dos lecturas son legales, gana la exacta.
  // Al revés no: una pieza escrita en MAYÚSCULA («C6») leída como el peón de esa columna (c6) cuesta casi
  // una letra entera. En español la C mayúscula es el caballo; con 0,15 la primera planilla de verdad de
  // Pareo (17/11) leía 1… Cf6 como c6, nunca sacaba ese caballo y se cortaba en la jugada 12 (Cxe5).
  const PIEZA_MAYUSCULA = new Set("CATDRNBQK");
  const sustitucion = (a, b) => (a === b ? 0 : a.toLowerCase() === b.toLowerCase() ? (PIEZA_MAYUSCULA.has(a) && b === b.toLowerCase() ? 0.7 : 0.15) : CASI.has(a + b) ? 0.4 : 1);

  function distancia(a, b) {
    const m = a.length, n = b.length;
    let fila = new Array(n + 1);
    for (let j = 0; j <= n; j++) fila[j] = j;
    for (let i = 1; i <= m; i++) {
      const nueva = new Array(n + 1);
      nueva[0] = i;
      for (let j = 1; j <= n; j++) {
        nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + sustitucion(a[i - 1], b[j - 1]));
      }
      fila = nueva;
    }
    return fila[n];
  }

  /* Lo escrito, sin lo que no distingue una jugada de otra: el número de
     jugada, la «x», el jaque, los signos, los espacios. El enroque con ceros o
     letras queda «OO»/«OOO»; la «P» de peón del Caribe («Pe4») se va. */
  function normalizar(s) {
    let t = String(s || "").trim();
    t = t.replace(/^\d{1,2}\s*[.)]+\s*(\.\.)?/, "");
    t = t.replace(/e\.?p\.?$/i, "");
    // Un «+» antes de un número no es un jaque (ese va al final): es una f de mano, con la raya
    // cruzada. La segunda planilla de verdad de Pareo (18/11) traía «+4» por 1.f4, y sin la f
    // empataba con «E4» de la otra hoja: salía 1.e4, y el «e3» de las dos planillas en la jugada 3
    // se volvía c3.
    t = t.replace(/\+(?=[1-8])/g, "f");
    // una «k» en medio es la «x» de la captura mal leída («CKC» por CxC, «Dkf6» por Dxf6); al principio es el rey
    t = t.replace(/(.)[kK](?=.)/g, "$1x");
    t = t.replace(/[\s+#!?:=xX×*·.,'"\-–—]/g, "");
    if (/^[0oOD]{2,3}$/.test(t)) return t.length === 3 ? "OOO" : "OO";
    t = t.replace(/^P(?=[a-h])/, "");
    return t;
  }

  /* Cómo se puede haber escrito una jugada legal: en inglés y en español, con
     o sin la letra o el número que la desambigua (muchos escriben «Cd2»
     aunque sean dos los caballos que pueden ir). */
  const LETRA_EN = { n: "N", b: "B", r: "R", q: "Q", k: "K", p: "P" };
  const LETRA_ES = { n: "C", b: "A", r: "T", q: "D", k: "R", p: "P" };

  // mov (opcional): la jugada de chess.js con { piece, captured, from } para las capturas anotadas con la PIEZA
  // capturada en vez de la casilla («AxA», «CxC+», «DxA», «cxA», «PxP»), como anotan muchos niños.
  // cortas (opcional): un Set donde quedan las formas que solo salen de quitar la letra o el número que desambigua.
  function formasDe(san, mov, cortas) {
    const formas = new Set();
    if (mov && mov.captured) {
      [LETRA_EN, LETRA_ES].forEach((L) => {
        const quien = mov.piece === "p" ? mov.from[0] : L[mov.piece];
        formas.add(normalizar(quien + "x" + L[mov.captured]));
        if (mov.piece === "p") formas.add(normalizar("Px" + L[mov.captured]));
      });
    }
    // La forma larga de los niños, con la casilla de salida y hasta la pieza que se captura («Cg1f3», «Ce7xAd5»,
    // «Db6xAe3+», «b5xc6», «e2-e4»). Con todo adentro no se parecía a ninguna jugada y la partida se perdía ahí
    // (Eliminatoria de Pérez Zeledón, 22/11: U12, ronda 1, mesa 4). Va como una forma más de la jugada, con su
    // casilla de salida: así «Cb1d2» no se confunde con el otro caballo.
    if (mov && mov.from && mov.to && !/[kq]/.test(mov.flags || "")) {
      [LETRA_EN, LETRA_ES].forEach((L) => {
        const quien = mov.piece === "p" ? "" : L[mov.piece], corona = mov.promotion ? L[mov.promotion] : "";
        const largas = [quien + mov.from + mov.to + corona];
        if (mov.captured && mov.captured !== "p") largas.push(quien + mov.from + L[mov.captured] + mov.to + corona);
        // también cuestan un poco (cortas): son largas y se parecen a cualquier garabato largo («Tadlab» quedaba
        // tan cerca de «Ta1a2» como de Tad1)
        largas.forEach((f) => { formas.add(f); if (cortas) cortas.add(f); });
      });
    }
    const en = normalizar(san), es = normalizar(PO.sanEnEspanol(san));
    const completas = new Set(formas);
    [en, es].forEach((f) => {
      formas.add(f);
      completas.add(f);
      const corta = f.replace(/^([KQRBNTCAD])[a-h1-8]([a-h][1-8])/, "$1$2");
      formas.add(corta);
      if (cortas && !completas.has(corta)) cortas.add(corta);
      // la captura de peón escrita solo con la casilla de llegada («d5» por «exd5»)
      const peon = f.match(/^[a-h]([a-h][1-8].*)$/);
      if (peon) formas.add(peon[1]);
    });
    if (cortas) completas.forEach((f) => { if (f.length < 5) cortas.delete(f); });
    return [...formas].filter(Boolean);
  }

  // --------------------------------------------------------------- reconstruir
  const TOPE = 3;            // lo más que cuesta una celda: más lejos ya es «no se parece»
  const SALTO = 1.5;         // la planilla tiene una celda de más (repitió o escribió otra cosa)
  const FALTA = 1.5;         // la planilla no anotó esta jugada
  const VENTANA = 6;         // medias jugadas que se miran para decidir si ya no se puede seguir
  const UMBRAL = 1.5;        // costo medio por media jugada a partir del cual es ilegible
  const ESTADO_LEIDA = 0.2, ESTADO_CORREGIDA = 1.0;
  // Escribir «Te8» cuando podían ir las dos torres es de todos los días y se acepta, pero cuesta un poco: con «fe8» en
  // la planilla (Vision se comió la T de Tfe8), Tfe8 y Tde8 empataban, porque «fe8» está a una letra de «Te8», y salía
  // cualquiera de las dos. No pasa de ESTADO_LEIDA: «Cd2» sigue siendo una jugada leída tal cual.
  const SIN_DESAMBIGUAR = 0.2;
  const MARGEN_MATE = 2;       // cuánto más puede costar la partida que termina en mate, si la planilla lo anota
  const MIRAR = 6;             // celdas de cada hoja que se comparan hacia adelante para ordenar el haz
  // cuánto pesa esa comparación al ordenar: con 0,5 la segunda lectura real de Pareo perdía dos jugadas del final
  // (donde una hoja ya no dice nada parecido a la otra); con 0,25 quedan las dos lecturas como estaban
  const PESO_DESALINEO = 0.25;

  function reconstruir(Chess, hojasCrudas, opciones) {
    const opt = Object.assign({ haz: 150, mirar: MIRAR, peso: PESO_DESALINEO, alProgresar: null }, opciones || {});
    // las celdas vacías del final no cuentan
    const hojas = (hojasCrudas || []).map((h) => {
      const celdas = (h || []).map((x) => String(x || "").trim());
      while (celdas.length && !celdas[celdas.length - 1]) celdas.pop();
      // El pie impreso de la hoja (la imprenta, un teléfono, «negro») cae en los últimos renglones, lejos de la última
      // jugada. Leído como jugadas, una partida completa terminaba en «ilegible» y perdía su última jugada (segunda
      // lectura real de Pareo, 18/11: 28 jugadas y el pie en el renglón 60). Nadie deja dos renglones en blanco en
      // medio de la partida: lo que viene después de ese hueco y no se parece a ninguna jugada, o son unas pocas
      // celdas después de cinco renglones en blanco, no es de la partida.
      let vacias = 0;
      for (let i = 0; i < celdas.length; i++) {
        if (!celdas[i]) { vacias++; continue; }
        const cola = celdas.slice(i).filter(Boolean);
        if (i - vacias > 0 && ((vacias >= 4 && cola.every((c) => !forma(c))) || (vacias >= 10 && cola.length < 8))) { celdas.length = i - vacias; break; }
        vacias = 0;
      }
      return celdas;
    }).filter((h) => h.length);
    const lecturas = hojas.map((h) => h.map(normalizar));
    // Con dos planillas: qué tan distinto es lo que viene en una y en la otra, por dónde va cada una. Solo ORDENA
    // el haz (no entra al costo de la partida): cuando una hoja tiene un renglón de más o de menos, el camino que
    // se lo salta paga el salto ya y recién gana varias jugadas después; para entonces se había caído del haz.
    // Si saltándolo las dos hojas vuelven a decir lo mismo, vale la pena llevarlo. No sabe de ajedrez: compara lo
    // escrito, sin la letra de la pieza (una hoja puede ir en inglés y la otra en español).
    const colas = lecturas.map((h) => h.map((t) => (t.length >= 3 ? t.replace(/^[KQRBNTCAD]/, "") : t).toLowerCase()));
    const cacheDesalineo = new Map();
    function desalineo(ptr) {
      if (hojas.length < 2 || !opt.peso) return 0;
      const clave = ptr.join(",");
      let d = cacheDesalineo.get(clave);
      if (d === undefined) {
        d = 0;
        for (let a = 0; a < hojas.length; a++) for (let b = a + 1; b < hojas.length; b++) {
          for (let i = 0; i < opt.mirar; i++) {
            const x = colas[a][ptr[a] + i], y = colas[b][ptr[b] + i];
            if (x && y && !sinDato(x) && !sinDato(y)) d += Math.min(2, distancia(x, y));
          }
        }
        cacheDesalineo.set(clave, d);
      }
      return d;
    }
    const largo = Math.max(0, ...hojas.map((h) => h.length));
    if (!hojas.length) return { jugadas: [], ilegibleDesde: 0, resto: [], hojas: 0, motivo: "No se encontró nada escrito en la planilla." };

    const cacheMov = new Map();
    const cacheDist = new Map();
    function movimientos(fen) {
      let m = cacheMov.get(fen);
      if (!m) {
        const g = new Chess(fen);
        m = g.moves({ verbose: true }).map((v) => {
          const cortas = new Set();
          const formas = formasDe(v.san, v, cortas);
          return { san: v.san, ir: { from: v.from, to: v.to, promotion: v.promotion }, formas, extras: formas.map((f) => (cortas.has(f) ? SIN_DESAMBIGUAR : 0)), clave: formas.join(",") + "|" + cortas.size };
        });
        cacheMov.set(fen, m);
        if (cacheMov.size > 20000) cacheMov.clear();
      }
      return m;
    }
    // Una celda vacía o sin ninguna letra ni número de ajedrez (un borrón, «~») no dice nada:
    // no castiga ninguna jugada (si no, saltarse jugadas para esquivarla saldría más barato),
    // pero tampoco respalda ninguna (ver «qd» abajo).
    const sinDato = (leido) => !leido || !/[a-hA-H1-8KQRBNTCADO]/.test(leido);
    // La posición que deja cada jugada, una vez: el haz vuelve a la misma jugada de la misma posición con cada
    // forma de repartir las celdas, y jugarla de nuevo en chess.js era la mitad del tiempo.
    const cacheHijo = new Map();
    function hijoDe(fen, mov) {
      const clave = fen + "|" + mov.san;
      let f = cacheHijo.get(clave);
      if (!f) {
        const g = new Chess(fen);
        // con las casillas y no con la SAN: para entender una SAN, chess.js escribe la de todas las jugadas legales
        g.move(mov.ir);
        f = g.fen();
        cacheHijo.set(clave, f);
        if (cacheHijo.size > 60000) cacheHijo.clear();
      }
      return f;
    }
    function costoCelda(leido, mov) {
      if (sinDato(leido)) return 1;
      // la clave lleva las formas, no solo la jugada: «Txf6» captura una torre en una posición y un caballo en otra
      // («TxT» o «TxC»), y con solo la jugada se reusaba la distancia de la otra
      const clave = leido + "|" + mov.clave;
      let d = cacheDist.get(clave);
      if (d === undefined) {
        d = TOPE;
        for (let i = 0; i < mov.formas.length; i++) { d = Math.min(d, distancia(leido, mov.formas[i]) + mov.extras[i]); if (!d) break; }
        cacheDist.set(clave, d);
        if (cacheDist.size > 400000) cacheDist.clear();
      }
      return d;
    }

    // Un estado: la posición, por dónde va cada hoja y cómo viene la partida.
    // Las jugadas se guardan encadenadas (prev) para no copiar listas.
    const inicial = new Chess();
    let haz = [{ fen: inicial.fen(), ptr: hojas.map(() => 0), total: 0, prev: null, san: null, q: 0, ventana: [], fin: false, ply: 0 }];
    const terminado = (e) => e.ptr.every((p, k) => p >= hojas[k].length);
    let atascado = null;
    const limitePly = largo + 12;

    for (let ply = 0; ply < limitePly; ply++) {
      if (haz.every((e) => e.fin)) break;
      const hijos = [];
      for (const e of haz) {
        if (e.fin) { hijos.push(e); continue; }
        // lo que puede hacer cada hoja con esta media jugada
        const opcionesHoja = hojas.map((h, k) => {
          const p = e.ptr[k];
          const o = [];
          if (p < h.length) o.push({ leer: p, ptr: p + 1, extra: 0 });
          if (p + 1 < h.length) o.push({ leer: p + 1, ptr: p + 2, extra: SALTO });
          if (p + 2 < h.length) o.push({ leer: p + 2, ptr: p + 3, extra: SALTO * 1.4 });
          o.push({ leer: -1, ptr: p, extra: p < h.length ? FALTA : 0 });
          return o;
        });
        for (const mov of movimientos(e.fen)) {
          // cada hoja por separado: la mejor de sus opciones y las que quedan cerca
          const porHoja = opcionesHoja.map((ops, k) => ops.map((o) => {
            const d = o.leer >= 0 ? Math.min(TOPE, costoCelda(lecturas[k][o.leer], mov)) : null;
            // qd: cuánto respalda esta celda la jugada (una sin dato, nada)
            const qd = d === null ? null : sinDato(lecturas[k][o.leer]) ? TOPE : d;
            return { ptr: o.ptr, d: qd, leida: d !== null && qd < TOPE ? d : null, costo: (d === null ? 0 : d) + o.extra, extra: o.extra };
          }).sort((a, b) => a.costo - b.costo));
          let combos = [{ ptr: [], costo: 0, ds: [], extra: 0, dmax: 0 }];
          porHoja.forEach((ops) => {
            const mejor = ops[0].costo;
            const sirven = ops.filter((o) => o.costo <= mejor + SALTO + 0.01);
            const nuevos = [];
            combos.forEach((c) => sirven.forEach((o) => nuevos.push({ ptr: c.ptr.concat(o.ptr), costo: c.costo + o.costo, ds: o.d === null ? c.ds : c.ds.concat(o.d), extra: c.extra + o.extra, dmax: Math.max(c.dmax, o.leida || 0) })));
            combos = nuevos;
          });
          for (const c of combos) {
            if (!c.ds.length) continue; // ninguna hoja dice nada de esta jugada
            // qué tan bien se lee esta jugada: la hoja que mejor la respalda, más lo que costó acomodar
            const q = Math.min(...c.ds) + c.extra / 3;
            hijos.push({ padre: e, mov, ptr: c.ptr, total: e.total + c.costo, q, dmax: c.dmax });
          }
        }
      }
      if (!hijos.length) { atascado = { ply, haz }; break; }
      hijos.forEach((h) => { h.orden = h.fin ? h.total : h.total + opt.peso * desalineo(h.ptr); });
      hijos.sort((a, b) => a.orden - b.orden);
      const vistos = new Set();
      const siguiente = [];
      for (const h of hijos) {
        if (siguiente.length >= opt.haz) break;
        if (h.fin) { const k = "fin|" + h.fen + "|" + h.ptr.join(","); if (vistos.has(k)) continue; vistos.add(k); siguiente.push(h); continue; }
        const fen = hijoDe(h.padre.fen, h.mov);
        const clave = fen.split(" ").slice(0, 4).join(" ") + "|" + h.ptr.join(",");
        if (vistos.has(clave)) continue;
        vistos.add(clave);
        const ventana = h.padre.ventana.concat(h.q).slice(-VENTANA);
        const e = { fen, ptr: h.ptr, total: h.total, prev: h.padre, san: h.mov.san, q: h.q, dmax: h.dmax, ventana, ply: h.padre.ply + 1, fin: false };
        e.fin = terminado(e);
        siguiente.push(e);
      }
      haz = siguiente;
      if (opt.alProgresar) opt.alProgresar(Math.min(1, (ply + 1) / Math.max(1, largo)));
      // ¿Ya no hay salida? Si TODAS las continuaciones vienen mal en las últimas jugadas, se corta.
      const vivos = haz.filter((e) => !e.fin);
      if (vivos.length && vivos.every((e) => e.ventana.length >= VENTANA && e.ventana.reduce((a, b) => a + b, 0) / VENTANA > UMBRAL)) {
        atascado = { ply: ply + 1, haz };
        break;
      }
    }

    // La mejor: entre las terminadas, la de menor costo; si se cortó, la mejor de las que había.
    const candidatas = atascado ? atascado.haz.filter((e) => e.prev || e.ply === 0) : haz;
    const orden = candidatas.slice().sort((a, b) => (b.fin - a.fin) || (a.total - b.total));
    let mejor = orden[0];
    // Si la planilla termina en mate («#» o «++» en su última celda), entre las partidas terminadas que quedan casi
    // empatadas se prefiere la que SÍ termina en mate: «Td1» escrito cuando podían ir las dos torres decide, tres
    // jugadas después, si «Td8#» es mate o solo jaque (Eliminatoria de Pérez Zeledón, 22/11: U12, ronda 2, mesa 7).
    if (!atascado && mejor.fin && hojas.some((h) => /#|\+\+/.test(h[h.length - 1]))) {
      const esMate = (e) => new Chess(e.fen).in_checkmate();
      if (!esMate(mejor)) {
        const conMate = orden.find((e) => e.fin && e.total <= mejor.total + MARGEN_MATE && esMate(e));
        if (conMate) mejor = conMate;
      }
    }
    const cadena = (e) => { const out = []; for (let x = e; x && x.san; x = x.prev) out.push(x); return out.reverse(); };
    let pasos = cadena(mejor);

    let ilegibleDesde = null;
    if (atascado || !mejor.fin) {
      // se vuelve atrás hasta la última jugada que sí se leía bien
      while (pasos.length && pasos[pasos.length - 1].q > 0.75) pasos.pop();
      ilegibleDesde = pasos.length;
    }

    // Las jugadas en las que otra partida casi igual de buena dice otra cosa: dudosas.
    const alternativas = new Map();
    if (!ilegibleDesde && ilegibleDesde !== 0) {
      orden.filter((e) => e !== mejor && e.fin && e.total <= mejor.total + 1).slice(0, 5).forEach((otra) => {
        const p = cadena(otra);
        p.forEach((x, i) => { if (pasos[i] && x.san !== pasos[i].san && !alternativas.has(i)) alternativas.set(i, x.san); });
      });
    }

    const jugadas = pasos.map((x, i) => {
      // corregida también si una de las planillas decía otra cosa (aunque la otra la respalde)
      const estado = alternativas.has(i) || x.q > ESTADO_CORREGIDA ? "dudosa" : x.q > ESTADO_LEIDA || x.dmax > ESTADO_LEIDA ? "corregida" : "leida";
      return { san: x.san, q: Math.round(x.q * 100) / 100, estado, alternativa: alternativas.get(i) || null };
    });
    // lo escrito en cada celda que corresponde a cada jugada (para mostrarlo al lado)
    const escritoPorPly = [];
    {
      // se rehace el recorrido de punteros con la cadena elegida
      const ptrs = cadena(mejor).map((x) => x.ptr);
      let antes = hojas.map(() => 0);
      ptrs.slice(0, jugadas.length).forEach((p, i) => {
        escritoPorPly[i] = hojas.map((h, k) => (p[k] > antes[k] ? h[p[k] - 1] : "")).filter(Boolean);
        antes = p;
      });
      jugadas.forEach((j, i) => { j.escrito = escritoPorPly[i] || []; });
      var resto = ilegibleDesde === null ? [] : hojas.map((h, k) => h.slice(antes[k]).filter(Boolean));
    }
    return {
      jugadas,
      ilegibleDesde,
      resto,
      hojas: hojas.length,
      costo: Math.round(mejor.total * 100) / 100,
      motivo: ilegibleDesde === null ? null : "Desde aquí ninguna continuación legal se parece a lo escrito.",
    };
  }

  // --------------------------------------------------------------- PGN
  function aPgn(Chess, r, cabecera) {
    const g = new Chess();
    r.jugadas.forEach((j) => g.move(j.san));
    const cab = Object.assign({ Event: "?", Site: "?", Date: "????.??.??", Round: "?", White: "?", Black: "?", Result: "*" }, cabecera || {});
    if (r.ilegibleDesde !== null) cab.Result = "*";
    const pares = Object.keys(cab).map((k) => `[${k} "${String(cab[k]).replace(/[\\"]/g, "")}"]`);
    let cuerpo = "";
    r.jugadas.forEach((j, i) => {
      if (i % 2 === 0) cuerpo += (i / 2 + 1) + ". ";
      cuerpo += j.san + (j.estado === "dudosa" ? " {dudosa}" : "") + " ";
    });
    if (r.ilegibleDesde !== null) {
      const n = Math.floor(r.ilegibleDesde / 2) + 1;
      cuerpo += `{Desde aquí la planilla es ilegible (jugada ${n}${r.ilegibleDesde % 2 ? " de las negras" : ""}).} `;
    }
    return pares.join("\n") + "\n\n" + (cuerpo + cab.Result).replace(/(.{1,79})(\s|$)/g, "$1\n").trim() + "\n";
  }

  // --------------------------------------------------------------- la foto
  // Dónde empieza la celda de las Negras dentro del bloque (0: el número, 1: el bloque siguiente).
  const NEGRAS_DESDE = 0.565;

  /* Cuánto se parece un pedazo de texto a una jugada: 2 si es una jugada completa
     (con las confusiones de siempre: «s» por 5 detrás de una columna, «o» por 0), 1 si
     es el comienzo de una («Tfd», «Cx»), 0 si no. Solo sirve para decidir dónde partir
     una palabra que Vision juntó entre dos celdas. */
  function forma(s) {
    const t = String(s).replace(/\+(?=[1-8])/g, "f").replace(/([a-h])[sS]/g, "$15").replace(/[oO]/g, "0").replace(/[+#!?.]+$/, "");
    // la coronación solo en la fila 1 o la 8: si no, «CeSC» (Ce5 + la C de la jugada de al lado) pasaba por «e5=C»
    if (/^(?:[KQRBNDTACP]?[a-h]?[1-8]?x?[a-h](?:[18]=?[QRBNDTAC]|[1-8])|0-?0(?:-?0)?)$/i.test(t)) return 2;
    if (/^(?:[KQRBNDTAC][a-hx1-8]{1,3}|[a-h]x?[a-h1-8]{0,2}|0-0?-?)$/i.test(t)) return 1;
    return 0;
  }

  /* Vision a veces junta en UNA palabra lo de varias celdas: el número impreso con la
     jugada («1d4», «60-06»), la jugada de las Blancas con la de las Negras («CeSCxes»:
     Ce5 y Cxe5) o la jugada con el número del bloque de al lado («Axde45»). Metida entera
     en una celda, la planilla se corre un renglón (pasó con la primera planilla de verdad
     de Pareo, 17/11: se saltó la fila 6, «0-0 Cc6»). Aquí se le quita el número del
     renglón (o del renglón del bloque siguiente) que trae pegado y, si cruza de las
     Blancas a las Negras, se parte donde las dos mitades parezcan jugadas. La x de cada
     pedazo se reparte por letras: la letra a mano no tiene ancho fijo, por eso decide
     la forma y no la x. */
  function partirPalabra(w, u) {
    let t = w.t, x0 = w.x0, x1 = w.x1;
    const anchoLetra = () => (x1 - x0) / Math.max(1, t.length);
    const rel = (x) => (x - u.xNum) / u.ancho;
    const num = String(u.fila), sig = String(u.fila + 20);
    // el número se quita solo si lo que queda (dos letras o más) se parece igual o más a una jugada:
    // «24» en el renglón 2 era «c4» mal leído, no el 2 impreso con un «4»
    const sinNumero = (resto) => resto.length >= 2 && forma(resto) >= forma(t);
    if (rel(x0) < 0.1 && t.startsWith(num) && sinNumero(t.slice(num.length))) { const a = anchoLetra(); t = t.slice(num.length); x0 += a * num.length; }
    if (u.fila + 20 <= 60 && rel(x1) > 0.95 && t.endsWith(sig) && sinNumero(t.slice(0, -sig.length))) { const a = anchoLetra(); t = t.slice(0, -sig.length); x1 -= a * sig.length; }
    const pieza = (s, a, b) => ({ t: s, x0: a, x1: b, cx: (a + b) / 2, cy: w.cy, alto: w.alto });
    const borde = u.xNum + NEGRAS_DESDE * u.ancho;
    if (!u.negras && t.length >= 3 && x0 < borde - 0.05 * u.ancho && x1 > borde + 0.1 * u.ancho) {
      const a = anchoLetra();
      let mejor = null;
      for (let k = 1; k < t.length; k++) {
        const izq = forma(t.slice(0, k)), der = forma(t.slice(k));
        const vale = (izq >= 1 && der >= 1 && izq + der >= 3) || (Math.max(izq, der) === 2 && izq + der >= 2);
        if (!vale) continue;
        const puntos = izq + der - Math.abs(x0 + a * k - borde) / u.ancho;
        if (!mejor || puntos > mejor.puntos) mejor = { k, puntos };
      }
      if (mejor) {
        const xs = x0 + a * mejor.k;
        // cada pedazo se ubica por su centro: lo que cae del lado de las Negras va a las Negras
        return [pieza(t.slice(0, mejor.k), x0, Math.min(xs, borde - 1)), pieza(t.slice(mejor.k), Math.max(xs, borde + 1), x1)];
      }
    }
    return t === w.t ? [w] : t ? [pieza(t, x0, x1)] : [];
  }

  /* De las palabras de Vision a las celdas de cada planilla. */
  function hojasDeLaFoto(palabras) {
    const ws = (palabras || []).filter((w) => w && w.text && w.bbox).map((w) => ({
      t: String(w.text).trim(), cx: (w.bbox.x0 + w.bbox.x1) / 2, cy: (w.bbox.y0 + w.bbox.y1) / 2,
      x0: w.bbox.x0, x1: w.bbox.x1, alto: Math.max(1, w.bbox.y1 - w.bbox.y0),
    })).filter((w) => w.t);
    const numeros = ws.filter((w) => /^\d{1,2}$/.test(w.t) && +w.t >= 1 && +w.t <= 60);
    const columnas = columnasDeNumeros(numeros);
    if (!columnas.length) {
      const fichas = PO.reconstructMoveTokens(palabras || []);
      return { metodo: "filas", hojas: fichas.length ? [fichas] : [] };
    }
    // Las hojas: columnas ordenadas de izquierda a derecha; cuando el bloque no avanza (1-20 después de 41-60), empieza otra hoja.
    columnas.sort((a, b) => a.xMedio - b.xMedio);
    const grupos = [];
    columnas.forEach((c) => {
      const ultimo = grupos[grupos.length - 1];
      if (!ultimo || c.bloque <= ultimo[ultimo.length - 1].bloque) grupos.push([c]); else ultimo.push(c);
    });
    // Ancho de un bloque (número + Blancas + Negras): la distancia a la columna siguiente de la misma hoja,
    // o, si no la hay, la mediana de las demás; sin ninguna, unas 7 veces el alto de un renglón.
    const anchos = [];
    grupos.forEach((g) => g.forEach((c, i) => { if (g[i + 1] && g[i + 1].bloque === c.bloque + 1) anchos.push(g[i + 1].xMedio - c.xMedio); }));
    const mediana = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
    const anchoTipico = mediana(anchos);
    const usadas = new Set(columnas.flatMap((c) => c.fichas));
    const hojas = grupos.map((g) => {
      g.forEach((c, i) => {
        c.ancho = g[i + 1] && g[i + 1].bloque === c.bloque + 1 ? g[i + 1].xMedio - c.xMedio : anchoTipico || c.paso * 7.2;
        // la columna del bloque de al lado en la misma hoja: su renglón n ± 20 es el MISMO renglón de la hoja
        c.sig = g[i + 1] && g[i + 1].bloque === c.bloque + 1 ? g[i + 1] : null;
        c.ant = g[i - 1] && g[i - 1].bloque === c.bloque - 1 ? g[i - 1] : null;
      });
      return { columnas: g, celdas: [] };
    });
    // En qué hoja, renglón y lado cae un punto (cx, cy); con la x del número de ese renglón y el
    // ancho del bloque, para saber dónde empieza y termina cada celda.
    // Hacia dónde corre un renglón al ir a la derecha. Con la columna de al lado se MIDE: su número n ± 20 está
    // en el mismo renglón. Sin ella se supone la foto girada (lo que la columna se corre en x al bajar, el renglón
    // lo sube al ir a la derecha). No es lo mismo: en una foto en perspectiva la columna se inclina y los renglones
    // siguen derechos, y suponiéndola girada las Negras caían medio renglón arriba, o en ninguno (22/11).
    const pendienteDeRenglon = (c, n) => {
      const socia = c.sig || c.ant;
      if (socia) {
        const m = n + (socia.bloque - c.bloque) * 20, dx = xDe(socia, m) - xDe(c, n);
        if (Math.abs(dx) > 1) return (yDe(socia, m) - yDe(c, n)) / dx;
      }
      return -pendienteDe(c.x, n - c.n0) / pendienteDe(c.y, n - c.n0);
    };
    // El ancho del bloque en ese renglón (en perspectiva, abajo es más ancho que arriba).
    const anchoEn = (c, n) => {
      const a = c.sig ? xDe(c.sig, n + 20) - xDe(c, n) : c.ant ? xDe(c, n) - xDe(c.ant, n - 20) : c.ancho;
      return a > c.ancho * 0.5 && a < c.ancho * 2 ? a : c.ancho;
    };
    // En qué hoja, renglón y lado cae un punto (cx, cy); con la x del número de ese renglón y el
    // ancho del bloque, para saber dónde empieza y termina cada celda.
    const enColumna = (c, cx, cy) => {
      let n = filaDeY(c, cy);
      for (let vuelta = 0; vuelta < 3; vuelta++) n = filaDeY(c, cy - pendienteDeRenglon(c, n) * (cx - xDe(c, n)), n);
      const xNum = xDe(c, n), ancho = anchoEn(c, n);
      return { n, xNum, ancho, rel: (cx - xNum) / ancho };   // rel: 0 el número, 1 la columna siguiente
    };
    const ubicar = (cx, cy) => {
      let mejor = null;
      hojas.forEach((h, hi) => h.columnas.forEach((c) => {
        const { n, xNum, ancho, rel } = enColumna(c, cx, cy);
        const desde = c.bloque * 20 + 1, hasta = desde + 19;
        if (n < desde - 0.6 || n > hasta + 0.6 || rel < 0.08 || rel > 0.99) return;
        const fila = Math.round(n);
        const dist = Math.abs(n - fila);
        if (dist > 0.45) return;
        if (!mejor || dist < mejor.dist) mejor = { hi, fila, negras: rel >= NEGRAS_DESDE, dist, xNum, ancho };
      }));
      return mejor;
    };
    // Un número suelto que está EN una columna de números es un número impreso (repetido por el lector, o mal
    // leído: un 21 como «24»), no una jugada: metido en la celda de al lado daba «e522».
    const esImpreso = (w) => /^\d{1,2}$/.test(w.t) && hojas.some((h) => h.columnas.some((c) => {
      const { n, rel } = enColumna(c, w.cx, w.cy);
      return Math.abs(rel) < 0.05 && n > c.bloque * 20 + 0.4 && n < c.bloque * 20 + 20.6;
    }));
    const poner = (w, u) => {
      const i = (u.fila - 1) * 2 + (u.negras ? 1 : 0);
      // dónde empieza y termina la palabra dentro del bloque (0: el número, 1: el bloque siguiente)
      const p = Object.assign({}, w, { rx0: (w.x0 - u.xNum) / u.ancho, rx1: (w.x1 - u.xNum) / u.ancho });
      (hojas[u.hi].celdas[i] = hojas[u.hi].celdas[i] || []).push(p);
    };
    ws.forEach((w) => {
      if (usadas.has(w) || esImpreso(w)) return;
      const u = ubicar(w.cx, w.cy);
      if (!u) return;
      partirPalabra(w, u).forEach((p) => { const up = p === w ? u : ubicar(p.cx, p.cy); if (up) poner(p, up); });
    });
    return {
      metodo: "numeros",
      hojas: hojas.map((h) => {
        const out = [];
        // Una jugada corta de las Negras escrita pegada a la raya («d5») tiene el centro antes de
        // NEGRAS_DESDE y caía en las Blancas («Cf3d5»), con las Negras vacías. Si la casilla de las
        // Negras quedó vacía y la última palabra de las Blancas va aparte y empieza pasada la mitad
        // del bloque (donde ya están las Negras en cualquier planilla), es de las Negras. Pasó al
        // hacer la planilla imprimible con Blancas y Negras del mismo ancho (19/11). También en la
        // última casilla de la hoja, la de las Negras de la última jugada, que todavía no existe en
        // la lista (pasó con la planilla de 40 jugadas, 21/11).
        for (let i = 0; i < h.celdas.length; i += 2) {
          const bl = (h.celdas[i] || []).sort((a, b) => a.cx - b.cx);
          if (bl.length < 2 || (h.celdas[i + 1] || []).length) continue;
          const ult = bl[bl.length - 1], ant = bl[bl.length - 2];
          if (ult.rx0 >= 0.48 && ult.rx0 - ant.rx1 >= 0.005) h.celdas[i + 1] = [bl.pop()];
        }
        const largo = h.celdas.length;
        for (let i = 0; i < largo; i++) out.push((h.celdas[i] || []).sort((a, b) => a.cx - b.cx).map((w) => w.t).join(""));
        // El número del final de las Blancas que Vision le pegó a las Negras: «De» | «20-0» era
        // «De2» | «0-0» (segunda planilla de verdad de Pareo, 18/11). Se devuelve solo si las
        // dos celdas quedan más parecidas a una jugada.
        for (let i = 0; i + 1 < out.length; i += 2) {
          const b = out[i], n = out[i + 1];
          // (o igual de parecida la de las negras, si la de las blancas pasa de no ser nada a ser una jugada:
          // «D+» | «3D7» era «Df3» | «Dd7», con la f leída como «+»)
          if (b && /^[1-8]./.test(n) && forma(b + n[0]) > forma(b) && (forma(n.slice(1)) > forma(n) || (forma(b + n[0]) === 2 && forma(n.slice(1)) === 2))) { out[i] = b + n[0]; out[i + 1] = n.slice(1); }
        }
        return out;
      }).filter((h) => h.some(Boolean)),
    };
  }

  /* Dónde cae cada renglón de una columna de números: por mínimos cuadrados (así un número que el lector no vio
     no estorba), y con CURVA cuando hay bastantes números. Una foto tomada de lado sale en perspectiva: los
     renglones de abajo son más altos que los de arriba (de 50 a 57 px en la primera foto de verdad de la
     Eliminatoria de Pérez Zeledón, 22/11). Con una recta, los de arriba se apartaban más de 0,4 renglones, se
     quitaban como si fueran números a mano, y la hoja entera quedaba corrida un renglón (el encabezado
     «BLANCAS / NEGRAS» salía como la jugada 1). La curva es a + b·u + c·u², con u = renglón − n0. */
  function curva(fichas, f, n0) {
    const us = fichas.map((w) => +w.t - n0), vs = fichas.map(f), n = us.length;
    const media = (l) => l.reduce((a, b) => a + b, 0) / n;
    const recta = () => {
      const mu = media(us), mv = media(vs);
      let suv = 0, suu = 0;
      for (let i = 0; i < n; i++) { suv += (us[i] - mu) * (vs[i] - mv); suu += (us[i] - mu) ** 2; }
      const b = suu ? suv / suu : 0;
      return [mv - b * mu, b, 0];
    };
    if (n < 6 || Math.max(...us) - Math.min(...us) < 8) return recta();
    // ecuaciones normales de 1, u, u²
    let s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
    for (let i = 0; i < n; i++) { const u = us[i], v = vs[i], u2 = u * u; s1 += u; s2 += u2; s3 += u2 * u; s4 += u2 * u2; t0 += v; t1 += u * v; t2 += u2 * v; }
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const M = [[n, s1, s2], [s1, s2, s3], [s2, s3, s4]], T = [t0, t1, t2];
    const d = det(M);
    if (!d) return recta();
    const col = (k) => det(M.map((fila, i) => fila.map((x, j) => (j === k ? T[i] : x)))) / d;
    const r = [col(0), col(1), col(2)];
    // una curva exagerada (el renglón cambiaría de alto a más del doble de un extremo a otro) es ruido: la recta
    return Math.abs(r[2]) * 20 > Math.abs(r[1]) * 0.35 ? recta() : r;
  }
  const valor = (k, u) => k[0] + k[1] * u + k[2] * u * u;
  const pendienteDe = (k, u) => k[1] + 2 * k[2] * u;
  // de una columna: la altura y la x del número del renglón n, y el renglón (con decimales) de una altura
  const yDe = (c, n) => valor(c.y, n - c.n0);
  const xDe = (c, n) => valor(c.x, n - c.n0);
  function filaDeY(c, y, desde) {
    let n = desde === undefined ? c.n0 + (y - c.y[0]) / c.y[1] : desde;
    for (let v = 0; v < 4; v++) { const p = pendienteDe(c.y, n - c.n0); if (p <= 0) break; n -= (yDe(c, n) - y) / p; }
    return n;
  }

  /* Las columnas de números impresos: números alineados en vertical, del mismo
     bloque (1-20, 21-40 o 41-60), con la altura de cada renglón ajustada por
     mínimos cuadrados (así un número que el lector no vio no estorba). */
  function columnasDeNumeros(numeros) {
    if (numeros.length < 4) return [];
    const altoMedio = numeros.reduce((s, w) => s + w.alto, 0) / numeros.length;
    // Cada número se encadena con los que siguen justo debajo (el 7 con el 8, el 9…), aunque
    // la foto torcida los corra a un lado: así una columna inclinada no se parte en dos.
    const padre = numeros.map((_, i) => i);
    const raizDe = (i) => (padre[i] === i ? i : (padre[i] = raizDe(padre[i])));
    for (let i = 0; i < numeros.length; i++) {
      for (let j = 0; j < numeros.length; j++) {
        const a = numeros[i], b = numeros[j], dn = +b.t - +a.t;
        if (dn < 1 || dn > 3 || Math.floor((+a.t - 1) / 20) !== Math.floor((+b.t - 1) / 20)) continue;
        const dy = (b.cy - a.cy) / dn, dx = Math.abs(b.cx - a.cx);
        if (dy < altoMedio * 0.8 || dy > altoMedio * 4 || dx > Math.abs(b.cy - a.cy) * 0.2 + altoMedio * 0.6) continue;
        padre[raizDe(j)] = raizDe(i);
      }
    }
    const porRaiz = new Map();
    numeros.forEach((w, i) => { const r = raizDe(i); if (!porRaiz.has(r)) porRaiz.set(r, { fichas: [] }); porRaiz.get(r).fichas.push(w); });
    const grupos = [...porRaiz.values()];
    const columnas = [];
    grupos.forEach((g) => {
      const cuenta = [0, 0, 0];
      g.fichas.forEach((w) => cuenta[Math.floor((+w.t - 1) / 20)]++);
      const bloque = cuenta.indexOf(Math.max(...cuenta));
      let fichas = g.fichas.filter((w) => Math.floor((+w.t - 1) / 20) === bloque);
      const n0 = bloque * 20 + 10.5;
      // Un número escrito a mano que cayó en la columna, o uno impreso mal leído (un 9 como «6»), no debe torcer
      // el ajuste: se quita el que más se aparta, de a uno, mientras se aparte más de 0,4 renglones.
      let y = null;
      for (let vuelta = 0; vuelta < 8 && fichas.length >= 4; vuelta++) {
        y = curva(fichas, (w) => w.cy, n0);
        if (y[1] <= 0) { fichas = []; break; }
        let peor = null;
        fichas.forEach((w) => { const d = Math.abs(w.cy - valor(y, +w.t - n0)) / Math.max(1, pendienteDe(y, +w.t - n0)); if (d > 0.4 && (!peor || d > peor.d)) peor = { w, d }; });
        if (!peor) break;
        fichas = fichas.filter((w) => w !== peor.w);
      }
      if (fichas.length < 4) return;
      y = curva(fichas, (w) => w.cy, n0);
      if (y[1] <= 0) return;
      const c = { bloque, fichas, n0, y, x: curva(fichas, (w) => w.cx, n0), paso: y[1] };
      c.xMedio = c.x[0];
      columnas.push(c);
    });
    return columnas;
  }

  // --------------------------------------------------------------- la partida que sigue en otra planilla
  /* Una partida de más de 60 jugadas sigue en una segunda planilla (y a veces en una tercera), que
     vuelve a empezar en el renglón 1. Leídas sueltas, reconstruir() las tomaría por otra copia de la
     misma partida desde la jugada 1 y lo echaría todo a perder. Aquí se pegan: lo de la planilla 2 va
     DESPUÉS de lo de la 1 (su renglón 1 es la jugada 61) y lo de la 3 después de la 2.

     porFoto: [hojas de la planilla 1, hojas de la planilla 2, hojas de la planilla 3], cada una como
     las devuelve hojasDeLaFoto() (una hoja por jugador). La hoja de la izquierda sigue a la de la
     izquierda: las dos son copias de la misma partida, así que si el árbitro las acomodó al revés la
     lectura sale igual. Devuelve las copias enteras, listas para reconstruir().

     - Una planilla casi llena (de la jugada 50 en adelante) se completa hasta la 60 con celdas vacías:
       si el lector no vio las últimas, la que sigue no se corre de lugar. Una más corta se deja como
       está: quien cambió de hoja antes de llenarla sigue donde lo dejó.
     - Si de la continuación hay más hojas que de la planilla 1 (se vio una sola al principio y dos
       después), la que sobra se acomoda a la misma altura con celdas vacías delante. */
  const CELDAS_PLANILLA = 120;   // 60 jugadas, Blancas y Negras
  const CASI_LLENA = 100;        // de la jugada 50 en adelante se da por llena
  function encadenar(porFoto) {
    const sinCola = (h) => { const c = (h || []).map((x) => String(x || "").trim()); while (c.length && !c[c.length - 1]) c.pop(); return c; };
    const copias = [];
    (porFoto || []).forEach((hojas) => {
      const estas = (hojas || []).map(sinCola).filter((h) => h.length);
      if (!estas.length) return;
      if (!copias.length) { estas.forEach((h) => copias.push(h)); return; }
      // hasta dónde llega cada copia antes de pegarle la planilla que sigue
      const largos = copias.map((c) => (c.length >= CASI_LLENA && c.length % CELDAS_PLANILLA ? Math.ceil(c.length / CELDAS_PLANILLA) * CELDAS_PLANILLA : c.length));
      const base = Math.max(...largos);
      estas.forEach((h, i) => {
        if (!copias[i]) copias[i] = [];
        const desde = i < largos.length ? largos[i] : base;
        while (copias[i].length < desde) copias[i].push("");
        copias[i] = copias[i].concat(h);
      });
    });
    return copias;
  }

  // --------------------------------------------------------------- la lectura para revisar
  /* Lo que leyó Google Vision de la foto (cada palabra con su caja) y lo que salió de eso (las
     celdas de cada planilla y la partida), para revisar con datos de verdad por qué una partida se
     leyó mal y afinar este archivo. Trae lo que está escrito en la planilla, también los nombres del
     encabezado: es para quien lee la planilla y para revisar, nunca para el repositorio.
     datos: { leida, metodo, hojas, resultado, palabras } (las palabras como las devuelve
     ocr-scoresheet, o compactas: [texto, x0, y0, x1, y1]). extra: lo propio de quien la baja
     (el torneo, la ronda, la mesa…). */
  function lectura(que, extra, datos) {
    const r = datos.resultado;
    return Object.assign({ que, version: 1 }, extra || {}, {
      leida: datos.leida,
      metodo: datos.metodo,
      hojas: datos.hojas,
      partida: {
        jugadas: r.jugadas.map((j) => ({ san: j.san, estado: j.estado, escrito: j.escrito || [], alternativa: j.alternativa || null })),
        ilegibleDesde: r.ilegibleDesde, resto: r.resto || [], costo: r.costo,
      },
      // como las devuelve ocr-scoresheet: se pueden pasar tal cual a hojasDeLaFoto()
      palabras: (datos.palabras || []).map((w) => (Array.isArray(w) ? { text: w[0], bbox: { x0: w[1], y0: w[2], x1: w[3], y1: w[4] } } : { text: w.text, bbox: w.bbox })),
    });
  }

  // --------------------------------------------------------------- el hilo
  /* reconstruir() prueba miles de continuaciones y tarda varios segundos: en el
     hilo de la página, la página se congelaría. El hilo se busca al lado de este
     archivo (document.currentScript, leído al cargar), así sirve igual desde
     una página de la raíz que desde entreno/. */
  const urlHilo = raiz.document && raiz.document.currentScript && raiz.document.currentScript.src
    ? new URL("planilla-reconstruir-worker.js", raiz.document.currentScript.src).href : null;
  let hilo = null, pedido = 0;
  function enHilo(hojas, alProgresar) {
    if (!hilo) hilo = new raiz.Worker(urlHilo || "js/planilla-reconstruir-worker.js");
    const id = ++pedido;
    return new Promise((resolve, reject) => {
      const oir = (e) => {
        if (e.data.id !== id) return;
        if (e.data.progreso !== undefined) { if (alProgresar) alProgresar(e.data.progreso); return; }
        hilo.removeEventListener("message", oir);
        if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.resultado);
      };
      hilo.addEventListener("message", oir);
      hilo.postMessage({ id, hojas });
    });
  }

  const PlanillaReconstruir = { normalizar, distancia, formasDe, reconstruir, aPgn, hojasDeLaFoto, encadenar, lectura, enHilo };
  if (typeof module !== "undefined" && module.exports) module.exports = PlanillaReconstruir;
  else raiz.PlanillaReconstruir = PlanillaReconstruir;
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
