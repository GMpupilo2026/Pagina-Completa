/* Comprueba los exámenes: que el alumno no pueda ver las respuestas, que
   una oportunidad sea una, que el reloj y los avisos sean del servidor, y
   que la nota pondere por dificultad.

   Dos partes, por dos peligros distintos:

   1. EL BANCO, sin navegador. Que al pasar una pregunta del banco al
      examen la clave siga apuntando a la respuesta correcta DESPUÉS de
      barajar las opciones, y que lo que el alumno va a ver no traiga la
      respuesta escondida. Un barajado que mueva el texto y no el índice
      califica mal TODO el examen sin dar ningún error: los alumnos
      reprueban y nadie sabe por qué.

   2. LAS PÁGINAS, en un navegador de verdad. Que el ejecutor no pinte la
      respuesta, que responder pase a la siguiente sin dejar volver, que
      el reloj salga de la hora del servidor y no de la computadora, y
      que salir de la ventana se le cuente al servidor.

   Lo que NO se comprueba acá: que la base califique bien y que el alumno
   no pueda hacerse trampa. Eso se comprobó impersonando roles en SQL
   contra el proyecto de verdad — el alumno no puede leer examen_items,
   no puede regalarse tiempo, el segundo intento sobre la misma pregunta
   se rechaza y pasado el tiempo el examen se cierra solo.

   Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
         node herramientas/verificar-examenes.js                            */
const { chromium } = require("playwright");
const { contestarAvisos } = require("./lib/avisos-prueba.js");
const fs = require("fs");
const path = require("path");

const CHROME = process.env.CHROME_PATH || "/opt/pw-browsers/chromium";
const BASE = process.env.BASE_URL || "http://localhost:8777";
const RAIZ = path.join(__dirname, "..");

const PROFE = { id: "u-profe", role: "profesor", is_admin: false, full_name: "Karina Rojas", email: "k@x.cr" };
const ALUMNA = { id: "u-ana", role: "alumno", is_admin: false, full_name: "Ana Rojas", email: "a@x.cr" };

/* Un examen de tres preguntas, tal como lo devolvería examen_para_alumno():
   CON lo visible y SIN ninguna clave. Que el doble no tenga las respuestas
   es parte de la prueba: si la página las necesitara para algo, se caería. */
const EXAMEN = {
  id: "ex-1",
  titulo: "Examen de finales",
  instrucciones: "Sin ayuda.",
  minutos: 3,
  estado: "asignado",
  vence_at: new Date(Date.now() + 2 * 86400000).toISOString(),
  iniciado_at: null,
  termina_at: null,
  ahora: new Date().toISOString(),
  salidas: 0,
  items: [
    { id: "it-1", orden: 0, tipo: "opcion", area: "finales", peso: 1,
      visible: { enunciado: "¿Qué es un peón pasado?",
                 opciones: ["El que no tiene peones rivales delante ni al lado.",
                            "El que quedó clavado por un alfil.",
                            "El que ya coronó.",
                            "El que está en su casilla inicial."], fen: null } },
    { id: "it-2", orden: 1, tipo: "casilla", area: "finales", peso: 3,
      visible: { enunciado: "Haz clic en la casilla de la oposición.",
                 fen: "8/8/4k3/8/8/4K3/8/8 w - - 0 1" } },
    { id: "it-3", orden: 2, tipo: "jugada", area: "reglas", peso: 2,
      visible: { enunciado: "Enroca corto con las blancas.",
                 fen: "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5" } },
  ],
  respondidas: [],
};

function clienteFalso(usuario, examen, opts) {
  return `
window.__llamadas = [];
(function () {
  const YO = ${JSON.stringify(usuario)};
  const PERFILES = ${JSON.stringify([PROFE, ALUMNA])};
  let EX = ${JSON.stringify(examen)};
  const OPTS = ${JSON.stringify(opts || {})};

  function tabla(nombre) {
    const anotado = { tabla: nombre, eq: {}, update: null, delete: false };
    window.__llamadas.push(anotado);
    // OPTS.tablas: filas de otras tablas (examen_items, examen_respuestas).
    let filas = nombre === "profiles" ? PERFILES.slice() : ((OPTS.tablas || {})[nombre] || []).map((r) => JSON.parse(JSON.stringify(r)));
    let unica = false;
    // Las columnas pedidas, como PostgREST: «alias:col->>clave» saca una
    // clave de un jsonb (como texto). Se aplica al final: los filtros van
    // sobre las columnas de verdad.
    let columnas = null;
    const proyectar = (r) => {
      if (!columnas) return r;
      const o = {};
      columnas.forEach((c) => {
        const m = /^(?:([A-Za-z0-9_]+):)?([A-Za-z0-9_]+)(?:->>([A-Za-z0-9_]+))?$/.exec(c.trim());
        if (!m) return;
        const v = m[3] ? (r[m[2]] && r[m[2]][m[3]] != null ? String(r[m[2]][m[3]]) : null) : r[m[2]];
        o[m[1] || m[3] || m[2]] = v;
      });
      return o;
    };
    const b = {
      select(cols) { if (typeof cols === "string" && cols.trim() !== "*") columnas = cols.split(","); return b; },
      eq(c, v) { anotado.eq[c] = v; filas = filas.filter((r) => String(r[c]) === String(v)); return b; },
      in(c, vs) { anotado.in = { c, vs }; filas = filas.filter((r) => (vs || []).map(String).includes(String(r[c]))); return b; },
      order() { return b; },
      // La página pide de mil en mil (traerTodo): el doble corta igual que PostgREST.
      range(desde, hasta) { filas = filas.slice(desde, hasta + 1); return b; },
      single() { unica = true; return b; },
      then(res) { const f = filas.map(proyectar); res({ data: unica ? (f[0] || null) : f, error: null }); },
      update(c) { anotado.update = c; return { eq(k, v) { anotado.updateEq = { k, v }; return Promise.resolve({ data: null, error: null }); } }; },
      delete() { anotado.delete = true; return { eq() { return Promise.resolve({ data: null, error: null }); } }; },
    };
    return b;
  }

  window.sb = {
    auth: {
      getSession: () => Promise.resolve({ data: { session: { user: { id: YO.id } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: () => Promise.resolve({ error: null }),
    },
    from: (n) => tabla(n),
    functions: { invoke: (n, o) => {
      window.__llamadas.push({ fn: n, body: o && o.body });
      // examen-mate: lo que contestaría el servidor, en orden, por acción.
      if (n === "examen-mate" && OPTS.mate) {
        const cola = OPTS.mate[o.body.accion] || [];
        const r = cola.shift() || cola.ultimo;
        cola.ultimo = r;
        return Promise.resolve({ data: JSON.parse(JSON.stringify(r)), error: null });
      }
      return Promise.resolve({ data: { enviados: 1 }, error: null });
    } },
    rpc: function (nombre, args) {
      window.__llamadas.push({ rpc: nombre, args: args });
      if (nombre === "diagnostico_items_para_examen") {
        // El doble de diagnostico_items_para_examen(): a quien da clase le
        // entrega esas pocas preguntas ya armadas como visible/clave —el
        // mismo trabajo que antes hacía deOpcion() en el navegador—, nunca
        // el banco entero. Acá no hace falta que la clave sea la posta (de
        // eso se encarga la parte 1, sin navegador): alcanza con que tenga
        // la forma correcta y que lo visible no delate la respuesta.
        const items = (args.p_ids || []).map((id, i) => ({
          tipo: "opcion", banco: "diagnostico", item_id: id, area: "finales", peso: (i % 5) + 1,
          visible: { enunciado: "Pregunta " + id, opciones: ["a", "b", "c", "d"], fen: null, explica: "" },
          clave: { correcta: "0" },
        }));
        return Promise.resolve({ data: items, error: null });
      }
      if (nombre === "examen_para_alumno") {
        return Promise.resolve({ data: JSON.parse(JSON.stringify(EX)), error: null });
      }
      if (nombre === "iniciar_examen") {
        // El servidor manda: la hora y el fin salen de acá, no del reloj
        // de la computadora. OPTS.desfase deja simularlo corrido.
        const ahora = new Date(Date.now() + (OPTS.desfase || 0));
        EX.estado = "en_curso";
        EX.termina_at = new Date(ahora.getTime() + (OPTS.segundos != null ? OPTS.segundos * 1000 : EX.minutos * 60000)).toISOString();
        EX.iniciado_at = ahora.toISOString();
        return Promise.resolve({ data: { estado: "en_curso", termina_at: EX.termina_at, ahora: ahora.toISOString() }, error: null });
      }
      if (nombre === "responder_examen") {
        EX.respondidas.push({ item_id: args.p_item });
        return Promise.resolve({ data: { guardada: true }, error: null });
      }
      if (nombre === "registrar_salida_examen") {
        EX.salidas += 1;
        const congelado = EX.salidas >= 3;
        if (congelado) EX.estado = "congelado";
        return Promise.resolve({ data: { salidas: EX.salidas, congelado: congelado,
          avisos_restantes: Math.max(0, 3 - EX.salidas), estado: EX.estado }, error: null });
      }
      if (nombre === "cerrar_examen") {
        EX.estado = "entregado";
        return Promise.resolve({ data: { nota: 5 }, error: null });
      }
      if (nombre === "examen_informe") {
        return Promise.resolve({ data: OPTS.informe || {
          id: EX.id, titulo: EX.titulo, alumno: "Ana Rojas", alumno_id: "u-ana",
          estado: "entregado", motivo_cierre: "entregado",
          nota: 6.67, puntos: 4, puntos_posibles: 6, porcentaje: 66.67,
          respondidas: 2, total_items: 3, salidas: 2, segundos_fuera: 45,
          areas: [{ area: "finales", preguntas: 2, aciertos: 1, puntos: 1, posibles: 4, porcentaje: 25 },
                  { area: "reglas", preguntas: 1, aciertos: 1, puntos: 2, posibles: 2, porcentaje: 100 }],
          preguntas: [
            { orden: 0, area: "finales", peso: 1, tipo: "opcion", enunciado: "¿Qué es un peón pasado?",
              respondida: true, correcta: true, puntos: 1, segundos: 12, respuesta: { opcion: "0" }, clave: null, explica: null },
            { orden: 1, area: "finales", peso: 3, tipo: "casilla", enunciado: "Oposición",
              respondida: true, correcta: false, puntos: 0, segundos: 30, respuesta: { casilla: "e5" }, clave: null, explica: null },
            { orden: 2, area: "reglas", peso: 2, tipo: "jugada", enunciado: "Enroca",
              respondida: false, correcta: false, puntos: 0, segundos: null, respuesta: null, clave: null, explica: null },
          ],
        }, error: null });
      }
      if (nombre === "examenes_con_nota") {
        return Promise.resolve({ data: OPTS.lista || [], error: null });
      }
      if (nombre === "crear_examen") {
        return Promise.resolve({ data: (args.p_alumnos || []).length, error: null });
      }
      if (nombre === "puede_bajar") {
        // OPTS.materiales: los materiales que «puede bajar» esta cuenta.
        return Promise.resolve({ data: (OPTS.materiales || []).includes(args.p_producto), error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
  };
})();
`;
}

async function contexto(navegador, initScript) {
  const ctx = await navegador.newContext({ serviceWorkers: "block" });
  await ctx.route("**/fonts.googleapis.com/**", (r) =>
    r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await ctx.route("**/fonts.gstatic.com/**", (r) => r.abort());
  await ctx.addInitScript(initScript);
  return ctx;
}

async function main() {
  const fallos = [];
  const ok = (cond, msg) => { if (!cond) fallos.push(msg); };

  // ---------- 1) El banco: la clave sigue apuntando a la respuesta ----------
  {
    const win = {};
    const cargar = (f) => new Function("window", fs.readFileSync(path.join(RAIZ, f), "utf8"))(win);
    cargar("js/plan-entrenamiento.js");
    // js/diagnostico-items.js (con las respuestas) ya no se publica — ver
    // «Diagnóstico» en docs/decisiones/entrenamiento.md. examen-banco.js
    // sortea sobre el catálogo público (sin respuestas) y completa esas
    // pocas preguntas pidiéndoselas al servidor (diagnostico_items_para_examen,
    // SECURITY DEFINER). Acá se carga igual el banco entero —con sus
    // respuestas— porque esta comprobación SÍ necesita saber cuál era la
    // correcta para verificar que el servidor no la pierda al barajar; pero
    // se usa solo como la "base de verdad" del test, nunca como lo que
    // recibiría un navegador real.
    cargar("js/diagnostico-items.js");
    cargar("js/arbitraje-items.js");
    cargar("js/aperturas-lineas.js");
    cargar("js/examen-banco.js");
    const B = win.ExamenBanco;
    win.DIAGNOSTICO_CATALOGO = (win.DIAGNOSTICO_ITEMS || []).map((i) => ({ id: i.id, area: i.area, peso: i.peso, tipo: i.tipo }));
    const porId = {};
    (win.DIAGNOSTICO_ITEMS || []).forEach((i) => { porId[i.id] = i; });

    /* examen-banco.js llama a la función SQL diagnostico_items_para_examen()
       por `sb.rpc(...)` para completar las preguntas del diagnóstico (ver
       completar() en js/examen-banco.js). Sin una base de verdad delante,
       se simula acá con el MISMO algoritmo que la función SQL: barajar las
       opciones y decir dónde quedó la correcta. Si alguno de los dos
       cambia y el otro no, esta comprobación es la que tiene que notarlo. */
    function azarSimple() {
      let s = 1;
      return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    }
    global.sb = {
      rpc: (nombre, args) => {
        if (nombre !== "diagnostico_items_para_examen") return Promise.resolve({ data: null, error: { message: "rpc no simulada: " + nombre } });
        const rnd = azarSimple();
        const salida = (args.p_ids || []).map((id) => {
          const it = porId[id];
          if (it.tipo === "opcion" || it.tipo === "opcion_tablero") {
            const conIndice = it.opciones.map((texto, i) => ({ texto, i }));
            const mezcladas = B._barajar(conIndice, rnd);
            const correcta = mezcladas.findIndex((o) => o.i === it.correcta);
            return { tipo: it.tipo, banco: "diagnostico", item_id: it.id, area: it.area, peso: it.peso,
              visible: { enunciado: it.enunciado, opciones: mezcladas.map((o) => o.texto), fen: it.fen || null, explica: it.explica || "" },
              clave: { correcta: String(correcta) } };
          }
          if (it.tipo === "jugada") {
            const todas = [it.solucion].concat(it.alternas || []);
            return { tipo: "jugada", banco: "diagnostico", item_id: it.id, area: it.area, peso: it.peso,
              visible: { enunciado: it.enunciado, fen: it.fen, explica: it.explica || "" },
              clave: { jugadas: todas.map((j) => ({ from: j.from, to: j.to })) } };
          }
          const todas = [it.solucion].concat(it.alternas || []);
          return { tipo: "casilla", banco: "diagnostico", item_id: it.id, area: it.area, peso: it.peso,
            visible: { enunciado: it.enunciado, fen: it.fen, explica: it.explica || "" },
            clave: { casillas: todas } };
        });
        return Promise.resolve({ data: salida, error: null });
      },
    };

    let revisadas = 0, malClave = 0, filtradas = 0;
    for (let s = 1; s <= 40; s++) {
      const armadas = B.armar({ fuente: "areas", areas: [], cantidad: 40, dificultad: { min: 1, max: 5 }, semilla: s });
      const ex = await B.completar(armadas);
      ex.forEach((e) => {
        const orig = porId[e.item_id];
        revisadas++;
        // Lo que el alumno va a ver NO puede traer la respuesta. Si se
        // colara, el examen se vería igual y se aprobaría mirando el
        // código — exactamente el fallo que no avisa.
        const visible = JSON.stringify(e.visible);
        if (/"correcta"|"solucion"|"casillas"|"jugadas"/.test(visible)) filtradas++;

        if (e.tipo === "opcion" || e.tipo === "opcion_tablero") {
          // Después de barajar, la clave tiene que seguir señalando el
          // MISMO TEXTO que era correcto en el banco.
          if (orig.opciones[orig.correcta] !== e.visible.opciones[Number(e.clave.correcta)]) malClave++;
        } else if (e.tipo === "jugada") {
          if (!e.clave.jugadas.some((j) => j.from === orig.solucion.from && j.to === orig.solucion.to)) malClave++;
        } else if (e.tipo === "casilla") {
          if (!e.clave.casillas.includes(orig.solucion)) malClave++;
        }
      });
    }
    ok(revisadas > 1000, `esperaba revisar más de mil preguntas, revisé ${revisadas}`);
    ok(malClave === 0, `${malClave} claves NO apuntan a la respuesta correcta después de barajar`);
    ok(filtradas === 0, `${filtradas} preguntas llevan la respuesta dentro de lo que ve el alumno`);

    // La misma semilla da el mismo examen: si no, no se podría rearmar
    // el examen de alguien ni comprobar nada dos veces.
    const a = JSON.stringify(B.armar({ fuente: "curso", curso: "finales-practicos", cantidad: 5, semilla: 7 }));
    const b = JSON.stringify(B.armar({ fuente: "curso", curso: "finales-practicos", cantidad: 5, semilla: 7 }));
    ok(a === b, "con la misma semilla el examen sale distinto");

    // Un curso sin preguntas se DICE, no devuelve un examen vacío.
    let aviso = null;
    try { B.armar({ fuente: "curso", curso: "curso-que-no-existe", cantidad: 5 }); }
    catch (e) { aviso = e.message; }
    ok(!!aviso, "un curso sin preguntas devolvió un examen en vez de decirlo");

    // La dificultad se respeta: es lo que después vale cada pregunta.
    const duras = B.armar({ fuente: "areas", areas: [], cantidad: 10, dificultad: { min: 4, max: 5 }, semilla: 3 });
    ok(duras.every((d) => d.peso >= 4), `pidiendo dificultad 4-5 salieron pesos ${duras.map((d) => d.peso).join(",")}`);

    // ---- La táctica de Entrenamiento ----
    // Cada ejercicio de «Ejercicios por tema» pasa a pregunta de jugada.
    // Lo que no puede pasar, y no avisaría: que la clave no lleve la
    // primera jugada de la solución (el alumno acierta y le sale mal), que
    // la jugada no sea legal en su posición, que lo visible traiga la
    // solución, o que el examen salga más corto de lo pedido.
    {
      win.Chess = require(path.join(RAIZ, "js/vendor/chess.js")).Chess;
      const datos = JSON.parse(fs.readFileSync(path.join(RAIZ, "entreno/data/temas.json"), "utf8"));
      await B.cargarTactica(datos);
      const temas = B.temasDeTactica();
      ok(temas.length >= 40, `esperaba más de 40 temas de táctica, hay ${temas.length}`);
      ok(temas.some((t) => t.valor === "pin") && temas.some((t) => t.valor === "fork"),
        "entre los temas de táctica faltan la clavada o el tenedor");
      ok(!temas.some((t) => ["opening", "endgame", "short", "master"].includes(t.valor)),
        "entre los temas de táctica se colaron fases, duraciones u orígenes");
      let revisadasT = 0, malT = 0, ilegales = 0, visiblesT = 0, cortos = 0, fueraDeTema = 0;
      for (const t of temas) {
        const hay = B.disponibles({ fuente: "tactica", tema: t.valor, dificultad: { min: 1, max: 5 } });
        const ex = B.armar({ fuente: "tactica", tema: t.valor, cantidad: hay, dificultad: { min: 1, max: 5 }, semilla: 5 });
        if (ex.length !== hay) cortos++;
        ex.forEach((e) => {
          revisadasT++;
          const orig = datos.puzzles[e.item_id];
          if (!(datos.themes[t.valor] || []).includes(e.item_id)) fueraDeTema++;
          const g = new win.Chess(orig.fen);
          const m = g.move(orig.solution[0], { sloppy: true });
          if (!m) { ilegales++; return; }
          if (!e.clave.jugadas.some((j) => j.from === m.from && j.to === m.to)) malT++;
          // Ninguna jugada de la clave puede ser ilegal: sería una respuesta
          // que nadie puede dar.
          g.undo();
          const legales = g.moves({ verbose: true });
          if (!e.clave.jugadas.every((j) => legales.some((l) => l.from === j.from && l.to === j.to))) ilegales++;
          if (/"jugadas"|"solution"|"correcta"/.test(JSON.stringify(e.visible))) visiblesT++;
          if (e.tipo !== "jugada" || e.banco !== "tactica" || !(e.peso >= 1 && e.peso <= 5)) malT++;
        });
      }
      ok(revisadasT > 5000, `esperaba revisar más de 5000 ejercicios de táctica, revisé ${revisadasT}`);
      ok(malT === 0, `${malT} preguntas de táctica no llevan en la clave la primera jugada de la solución`);
      ok(ilegales === 0, `${ilegales} preguntas de táctica tienen una jugada ilegal en la clave`);
      ok(visiblesT === 0, `${visiblesT} preguntas de táctica llevan la solución en lo que ve el alumno`);
      ok(cortos === 0, `en ${cortos} temas el examen salió más corto de lo que decía «Hay N para elegir»`);
      ok(fueraDeTema === 0, `${fueraDeTema} preguntas de táctica no son del tema pedido`);
      // La dificultad pedida se respeta.
      const durasT = B.armar({ fuente: "tactica", tema: "pin", cantidad: 10, dificultad: { min: 4, max: 5 }, semilla: 2 });
      ok(durasT.length > 0 && durasT.every((d) => d.peso >= 4),
        `pidiendo clavadas de dificultad 4-5 salieron pesos ${durasT.map((d) => d.peso).join(",")}`);
      // Un mate en uno acepta cualquier mate: marcar mal un mate sería
      // marcar mal una respuesta perfecta.
      const m1 = B.armar({ fuente: "tactica", tema: "mateIn1", cantidad: 200, dificultad: { min: 1, max: 5 }, semilla: 3 });
      let mateMal = 0;
      m1.forEach((e) => {
        const g = new win.Chess(e.visible.fen);
        g.moves({ verbose: true }).forEach((mv) => {
          g.move(mv); const mate = g.in_checkmate(); g.undo();
          if (mate && !e.clave.jugadas.some((j) => j.from === mv.from && j.to === mv.to)) mateMal++;
        });
      });
      ok(m1.length > 50 && mateMal === 0, `en los mates en uno, ${mateMal} jugadas que dan mate se marcarían mal`);
    }

    // ---- El tiempo recomendado ----
    // LO QUE MÁS IMPORTA: nunca puede quedar por debajo del minuto por
    // pregunta que exige crear_examen(). Si quedara, el sitio le estaría
    // proponiendo al profesor un número que su propio servidor rechaza —y
    // no es hipotético: diez preguntas de opción fáciles suman 5 minutos
    // de cálculo contra un mínimo de 10.
    let bajoElMinimo = 0, sinNumero = 0, medidos = 0;
    for (let s2 = 1; s2 <= 30; s2++) {
      for (const cuantas of [1, 5, 10, 25, 40]) {
        for (const dif of [{ min: 1, max: 1 }, { min: 1, max: 5 }, { min: 5, max: 5 }]) {
          const ex = B.armar({ fuente: "areas", areas: [], cantidad: cuantas, dificultad: dif, semilla: s2 });
          const r = B.minutosRecomendados(ex);
          medidos++;
          if (r.minutos < ex.length) bajoElMinimo++;
          if (!Number.isFinite(r.minutos) || r.minutos < 1) sinNumero++;
        }
      }
    }
    ok(medidos > 400, `esperaba medir más de 400 exámenes, medí ${medidos}`);
    ok(bajoElMinimo === 0,
      `${bajoElMinimo} exámenes recomiendan MENOS del minuto por pregunta que exige crear_examen()`);
    ok(sinNumero === 0, `${sinNumero} exámenes no devolvieron un número de minutos usable`);

    // El cálculo tiene que MIRAR las preguntas, no ser una constante
    // disfrazada: diez de jugada difíciles no duran lo mismo que diez de
    // opción fáciles. Si diera lo mismo, el "recomendado" no recomendaría
    // nada y nadie se enteraría.
    // (a) Sobre exámenes REALES del banco: 20 de lo más fácil contra 20
    // de lo más difícil. La fórmula tiene que separarlos de verdad, no
    // quedarse las dos veces en el mínimo. «Lo más difícil» son los
    // escalones 4 y 5: desde la versión 7 del diagnóstico casi no quedan
    // preguntas de escalón 5 (dos en todo el banco).
    const tFacil = B.minutosRecomendados(
      B.armar({ fuente: "areas", areas: [], cantidad: 20, dificultad: { min: 1, max: 1 }, semilla: 11 })).minutos;
    const tDuro = B.minutosRecomendados(
      B.armar({ fuente: "areas", areas: [], cantidad: 20, dificultad: { min: 4, max: 5 }, semilla: 11 })).minutos;
    ok(tDuro > tFacil,
      `20 preguntas difíciles (${tDuro} min) deberían pedir más que 20 fáciles (${tFacil} min)`);

    // (b) Sobre la fórmula sola, con preguntas de mentira, porque el
    // banco no tiene de todos los tipos en todas las dificultades y una
    // prueba que dependa de eso falla el día que se agregue una pregunta.
    const falsa = (tipo, peso) => ({ tipo, peso });
    const min5 = (lista) => B.minutosRecomendados(lista).minutos;
    const cinco = (tipo, peso) => [0, 0, 0, 0, 0].map(() => falsa(tipo, peso));
    ok(min5(cinco("jugada", 3)) > min5(cinco("opcion", 3)),
      "calcular una jugada debería pedir más tiempo que elegir entre cuatro frases");
    ok(min5(cinco("opcion_tablero", 3)) > min5(cinco("opcion", 3)),
      "una pregunta con tablero debería pedir más que una de solo texto");
    ok(min5(cinco("jugada", 5)) > min5(cinco("jugada", 1)),
      "la misma pregunta en dificultad 5 debería pedir más que en dificultad 1");

    // Una línea de apertura se mide por las jugadas que le tocan al
    // alumno, no por el largo entero de la línea (que incluye las del
    // rival) ni por un número fijo.
    const linea = B.armar({ fuente: "linea", linea_id: win.AperturasLineas.LINEAS[0].id });
    const rl = B.minutosRecomendados(linea);
    ok(linea.length === 1 && rl.minutos >= 2,
      `una línea de apertura debería pedir al menos 2 minutos, pidió ${rl.minutos}`);
    ok(rl.minimo === 1, `el mínimo de un examen de una sola pregunta debería ser 1, fue ${rl.minimo}`);

    // El desglose por tipo tiene que cuadrar con las preguntas: es lo que
    // la pantalla le enseña al profesor para explicarle el número.
    const mezcla = B.armar({ fuente: "areas", areas: [], cantidad: 20, dificultad: { min: 1, max: 5 }, semilla: 5 });
    const rm = B.minutosRecomendados(mezcla);
    const sumaTipos = Object.values(rm.porTipo).reduce((a, b) => a + b, 0);
    ok(sumaTipos === mezcla.length,
      `el desglose suma ${sumaTipos} y el examen tiene ${mezcla.length} preguntas`);
  }

  const navegador = await chromium.launch({ executablePath: CHROME });

  // ---------- 2) El ejecutor: una oportunidad y ninguna respuesta ----------
  {
    const ctx = await contexto(navegador, clienteFalso(ALUMNA, EXAMEN));
    const p = await ctx.newPage();
    await p.goto(`${BASE}/examen.html?id=ex-1`, { waitUntil: "networkidle" });
    await p.waitForSelector("#antesala:not(.hidden)", { timeout: 10000 });

    // La antesala dice las reglas ANTES de empezar: enterarse de que era
    // una sola oportunidad después de contestar es tarde.
    const reglas = (await p.textContent("#antesala")).replace(/\s+/g, " ");
    ok(/una sola oportunidad/i.test(reglas), "la antesala no avisa que es una sola oportunidad");
    // El aviso dice el tope de ESTE examen, no un "a la tercera" escrito a
    // mano: el profesor lo elige examen por examen. Este doble no trae el
    // campo a propósito —es lo que devolvería una versión vieja de la
    // función— y ahí se asume el tope de siempre, que es el lado seguro:
    // avisar de más no cuesta nada, avisar de menos le cuesta el examen.
    ok(/vez número 3/i.test(reglas), "la antesala no avisa qué pasa si sale de la ventana: " + reglas.slice(0, 200));
    ok(/3 preguntas y 3 minutos/i.test(reglas), `la antesala no dice cuántas preguntas y cuánto tiempo: ${reglas.slice(0, 200)}`);

    await p.click("#empezar-btn");
    await p.waitForSelector("#prueba:not(.hidden)", { timeout: 10000 });

    // Ninguna respuesta pintada: la página no las tiene ni las inventa.
    const q1 = await p.textContent("#q-opciones");
    ok(!/correcta|✔|✅/i.test(q1), "el ejecutor está marcando la respuesta correcta");
    const opciones = await p.$$eval("#q-opciones button", (e) => e.map((b) => b.textContent.trim()));
    ok(opciones.length === 4, `esperaba 4 opciones, salieron ${opciones.length}`);
    // Cada opción dice su letra, ESCRITA: con un ::before el lector de
    // pantalla no la diría y quien contesta por el cuadro no sabría cuál.
    ok(/^Opción A\./.test(opciones[0]), `la primera opción no dice su letra: ${opciones[0]}`);

    ok(await p.isDisabled("#responder-btn"), "se puede responder sin haber elegido nada");
    await p.click("#q-opciones button >> nth=1");
    ok(!(await p.isDisabled("#responder-btn")), "después de elegir sigue sin poder responder");

    await p.click("#responder-btn");
    await p.waitForFunction(() => /Pregunta 2 de 3/.test(document.getElementById("q-num").textContent), { timeout: 5000 });

    // Lo que se mandó es la opción que se tocó, y va por el RPC (que es
    // quien califica): si esto se calculara acá, se podría saltar.
    const llamadas = await p.evaluate(() => window.__llamadas.filter((l) => l.rpc === "responder_examen"));
    ok(llamadas.length === 1, `esperaba una llamada a responder_examen, hubo ${llamadas.length}`);
    ok(llamadas[0].args.p_respuesta.opcion === "1",
      `mandó otra opción que la que se tocó: ${JSON.stringify(llamadas[0].args.p_respuesta)}`);
    ok(llamadas[0].args.p_segundos != null, "no manda cuánto tardó en contestar");

    // No hay forma de volver atrás: una oportunidad es una.
    const volver = await p.$("#prueba button:has-text('Anterior')");
    ok(!volver, "el ejecutor deja volver a la pregunta anterior");

    // Segunda pregunta: es de casilla y el tablero tiene que estar.
    ok(await p.isVisible("#q-board"), "la pregunta de casilla no muestra el tablero");
    // Cada casilla dice qué hay, con la columna hablada: es lo que lee el
    // lector de pantalla y de donde «Activar voz» saca la jugada.
    const rotulos = await p.$$eval("#q-board [data-square]", (cs) => cs.map((c) => c.getAttribute("aria-label") || ""));
    ok(rotulos.length === 64 && rotulos.every((t) => /^[a-z]+ [1-8], /.test(t)),
      `hay casillas que no dicen qué hay (o dicen «e4» a secas): ${rotulos.filter((t) => !/^[a-z]+ [1-8], /.test(t)).slice(0, 3).join(" | ")}`);
    ok(rotulos.includes("eva 3, rey blanco"), `la casilla del rey no lo dice: ${rotulos.find((t) => /^eva 3/.test(t))}`);
    await p.click("#q-board button[data-square='e4']");
    ok(/^Elegiste eva 4\./.test(await p.textContent("#q-pista")), `la pista no dice la casilla en palabras: ${await p.textContent("#q-pista")}`);
    await p.click("#responder-btn");
    await p.waitForFunction(() => /Pregunta 3 de 3/.test(document.getElementById("q-num").textContent), { timeout: 5000 });
    const l2 = await p.evaluate(() => window.__llamadas.filter((l) => l.rpc === "responder_examen"));
    ok(l2[1].args.p_respuesta.casilla === "e4", `la casilla que mandó no es la que se tocó: ${JSON.stringify(l2[1].args.p_respuesta)}`);

    // Tercera, de jugada: quien ve la lee en algebraica española («O-O»); en
    // palabras («enroque corto») va solo para quien no ve (Modo Adaptado o
    // cuenta ciega), que es ComandosTablero.jugadaParaMostrar.
    await p.click("#q-board button[data-square='e1']");
    await p.click("#q-board button[data-square='g1']");
    ok(/^Jugaste O-O\./.test(await p.textContent("#q-pista")), `la pista no dice la jugada en algebraica española: ${await p.textContent("#q-pista")}`);
    ok(await p.evaluate(() => { document.documentElement.classList.add("adaptive-mode"); const r = ComandosTablero.jugadaParaMostrar("O-O"); document.documentElement.classList.remove("adaptive-mode"); return /enroque corto/i.test(r); }),
      "con Modo Adaptado la jugada no se dice en palabras");

    await ctx.close();
  }

  // ---------- 2b) Todo el examen se contesta ESCRIBIENDO (Modo Adaptado) ----------
  // Quien no ve el tablero contesta desde el recuadro: la letra, la casilla,
  // la jugada y «responder». Antes no había recuadro, la posición no estaba
  // escrita en ninguna parte y las casillas de la segunda pregunta decían lo
  // que había en la PRIMERA (el tablero accesible se quedaba con la
  // configuración del primer montaje).
  {
    const ctx = await contexto(navegador, clienteFalso(ALUMNA, EXAMEN));
    await ctx.addInitScript(() => { try { localStorage.setItem("oscarBlindMode_v1", "1"); } catch (e) {} });
    const p = await ctx.newPage();
    await p.goto(`${BASE}/examen.html?id=ex-1`, { waitUntil: "networkidle" });
    await p.waitForSelector("#antesala:not(.hidden)", { timeout: 10000 });
    await p.click("#empezar-btn");
    await p.waitForSelector("#prueba:not(.hidden)", { timeout: 10000 });
    const escribir = async (t) => { await p.fill("#q-comandos .cc-input", t); await p.press("#q-comandos .cc-input", "Enter"); await p.waitForTimeout(150); };
    ok(await p.evaluate(() => { const c = document.querySelector("#q-comandos .cc-caja"); return !!c && getComputedStyle(c).display !== "none"; }),
      "en Modo Adaptado el examen no muestra el recuadro para contestar escribiendo");
    ok(/Pregunta 1 de 3/.test(await p.textContent("#q-comandos .cc-msg")), "el recuadro no dice la pregunta al empezar");
    // Las opciones que ya terminan en punto no quedan «..», y sin tablero lo
    // primero que se oye es la pregunta, no «Esta pregunta no tiene tablero».
    ok(!/\.\./.test(await p.textContent("#q-comandos .cc-msg")), `las opciones se dicen con dos puntos seguidos: ${await p.textContent("#q-comandos .cc-msg")}`);
    ok(!(await p.textContent("#q-comandos .cc-pos")).trim(), `sin tablero, la región de la posición dice algo antes de la pregunta: ${await p.textContent("#q-comandos .cc-pos")}`);
    await escribir("posición");
    ok(/no tiene tablero/.test(await p.textContent("#q-comandos .cc-msg")), "«posición» en una pregunta sin tablero no contesta que no hay tablero");
    // «tiempo»: el reloj de arriba no es región viva; escrito, se dice cuánto queda.
    await escribir("tiempo");
    const quedaDicho = await p.textContent("#q-comandos .cc-msg");
    ok(/^Te quedan (3 minutos|2 minutos y \d+ segundos?|2 minutos) para terminar el examen\.$/.test(quedaDicho), `«tiempo» no dice cuánto queda: ${quedaDicho}`);
    ok(!(await p.evaluate(() => document.querySelector("#q-opciones [aria-pressed='true']"))), "«tiempo» se tomó como una opción");
    // «hola» en una de opciones: no se entendió, con lo escrito.
    await escribir("hola");
    const holaOp = await p.textContent("#q-comandos .cc-msg");
    ok(/^No entendí «hola»\. Escribe la letra de una opción, de la A a la D/.test(holaOp), `«hola» en una pregunta de opciones no dice «No entendí «hola»»: ${holaOp}`);
    await escribir("E");
    const opE = await p.textContent("#q-comandos .cc-msg");
    ok(opE === "No hay opción E: las opciones son A, B, C y D.", `una letra que no es opción no dice cuáles hay: ${opE}`);
    /* «siguiente» sin nada elegido no entrega vacía: lo dice. Con algo elegido
       entrega y dice QUÉ entregó (antes pasaba callado). */
    await escribir("siguiente");
    const vacia = await p.textContent("#q-comandos .cc-msg");
    ok(/^Todavía no elegiste ninguna respuesta, así que no se entrega\./.test(vacia), `«siguiente» sin elegir no avisa: ${vacia}`);
    ok((await p.evaluate(() => window.__llamadas.filter((l) => l.rpc === "responder_examen").length)) === 0, "«siguiente» sin elegir entregó igual");
    await escribir("B");
    ok((await p.getAttribute("#q-opciones button >> nth=1", "aria-pressed")) === "true", "escribir «B» no marca la segunda opción (aria-pressed)");
    await escribir("siguiente");
    await p.waitForFunction(() => /Pregunta 2 de 3/.test(document.getElementById("q-num").textContent), { timeout: 5000 });
    let ll = await p.evaluate(() => window.__llamadas.filter((l) => l.rpc === "responder_examen"));
    ok(ll.length === 1 && ll[0].args.p_respuesta.opcion === "1", `«B» + «responder» no mandó la opción 1: ${JSON.stringify(ll.map((l) => l.args.p_respuesta))}`);
    ok(/Pregunta 2 de 3/.test(await p.textContent("#q-comandos .cc-msg")), "la pregunta nueva no se dice sola en el recuadro");
    ok(/^Entregada: la opción B, El que quedó clavado por un alfil\. Pregunta 2 de 3/.test(await p.textContent("#q-comandos .cc-msg")),
      `«siguiente» no dice qué entregó: ${await p.textContent("#q-comandos .cc-msg")}`);
    // Las casillas dicen lo de ESTA pregunta.
    ok((await p.getAttribute("#q-board [data-square='e3']", "aria-label")) === "eva 3, rey blanco",
      `en la segunda pregunta la casilla e3 no dice lo que hay: ${await p.getAttribute("#q-board [data-square='e3']", "aria-label")}`);
    await escribir("posición");
    ok(/rey/.test(await p.textContent("#q-comandos .cc-msg")), "«posición» no contesta en el examen");
    // Lo que se contesta escribiendo se dice UNA vez, en el recuadro: la pista
    // (región viva) cambia callada y la posición no se vuelve a leer.
    await p.evaluate(() => {
      window.__dichos = [];
      new MutationObserver((ms) => ms.forEach((m) => {
        const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
        const r = el && el.closest && el.closest("[role=status],[aria-live]");
        if (r && r.getAttribute("aria-live") !== "off" && r.textContent.trim()) window.__dichos.push(r.id || r.className);
      })).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await escribir("eva 4");
    ok(/^Elegiste eva 4\./.test(await p.textContent("#q-pista")), `escribir «eva 4» no eligió la casilla: ${await p.textContent("#q-pista")}`);
    ok(/^Elegiste eva 4\. Escribe «responder»/.test(await p.textContent("#q-comandos .cc-msg")), `el recuadro no dice lo elegido: ${await p.textContent("#q-comandos .cc-msg")}`);
    const dichos = await p.evaluate(() => window.__dichos);
    ok(!dichos.includes("q-pista"), `«Elegiste…» se dice dos veces (también la pista): ${dichos.join(", ")}`);
    ok(!dichos.some((d) => /cc-pos/.test(d)), `después de contestar se vuelve a leer la posición entera: ${dichos.join(", ")}`);
    await escribir("responder");
    await p.waitForFunction(() => /Pregunta 3 de 3/.test(document.getElementById("q-num").textContent), { timeout: 5000 });
    // En la segunda pregunta cesar 4 estaba vacía; en esta hay un alfil.
    ok((await p.getAttribute("#q-board [data-square='c4']", "aria-label")) === "cesar 4, alfil blanco",
      `en la tercera pregunta la casilla c4 dice lo de la pregunta anterior: ${await p.getAttribute("#q-board [data-square='c4']", "aria-label")}`);
    // Lo que no es una jugada no es «ilegal»: no se entendió.
    await escribir("hola");
    const holaDicho = await p.textContent("#q-comandos .cc-msg");
    ok(/^No entendí «hola»/.test(holaDicho) && !/legal|posible/.test(holaDicho), `«hola» en una pregunta de jugada no dice que no se entendió: ${holaDicho}`);
    await escribir("enroque corto");
    ok(/^Jugaste enroque corto\./.test(await p.textContent("#q-pista")), `escribir «enroque corto» no jugó: ${await p.textContent("#q-pista")}`);
    await escribir("responder");
    await p.waitForTimeout(400);
    ll = await p.evaluate(() => window.__llamadas.filter((l) => l.rpc === "responder_examen"));
    ok(ll[1] && ll[1].args.p_respuesta.casilla === "e4", "la casilla escrita no se mandó");
    ok(ll[2] && ll[2].args.p_respuesta.san === "O-O", `la jugada escrita no se mandó: ${JSON.stringify(ll[2] && ll[2].args.p_respuesta)}`);
    // Al entregar, el recuadro desaparece: el foco va al título del resultado
    // y la nota se anuncia (antes caía al <body> y no se oía nada).
    await p.waitForSelector("#resultado:not(.hidden)", { timeout: 8000 });
    // La nota llega después (examen_informe): se espera a que se diga, con margen.
    await p.waitForFunction(() => /Tu nota/.test((document.getElementById("r-anuncio") || {}).textContent || ""), null, { timeout: 5000 }).catch(() => {});
    ok(await p.evaluate(() => document.activeElement && document.activeElement.id === "r-titulo"),
      `al entregar, el foco no va al título del resultado: ${await p.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.tagName))}`);
    const anuncio = await p.evaluate(() => { const r = document.getElementById("r-anuncio"); return r && r.getAttribute("role") === "status" ? r.textContent : ""; });
    ok(/Examen entregado/.test(anuncio) && /Tu nota: \d/.test(anuncio), `al entregar, la nota no se anuncia en una región viva: «${anuncio}»`);
    /* Entregado, el recuadro sigue ahí y contesta: antes se iba con la pantalla
       de preguntas y «tiempo» o «acciones» no le llegaban a nadie. */
    ok(await p.evaluate(() => { const i = document.querySelector("#resultado #q-comandos .cc-input"); return !!i && i.checkVisibility(); }),
      "con el examen entregado no queda recuadro para escribir");
    await escribir("tiempo");
    const tiempoFin = await p.textContent("#q-comandos .cc-msg");
    ok(/^El examen ya está entregado/.test(tiempoFin), `«tiempo» con el examen entregado no contesta: ${tiempoFin}`);
    await escribir("acciones");
    const accionesFin = await p.textContent("#q-comandos .cc-msg");
    ok(/^El examen ya está entregado/.test(accionesFin) && /«mis exámenes»/.test(accionesFin), `«acciones» con el examen entregado no contesta: ${accionesFin}`);
    await escribir("nota");
    ok(/Tu nota: \d/.test(await p.textContent("#q-comandos .cc-msg")), `«nota» no repite el resultado: ${await p.textContent("#q-comandos .cc-msg")}`);
    await ctx.close();
  }

  // ---------- 3) El reloj sale del SERVIDOR ----------
  // Con el reloj de la computadora adelantado una hora, la cuenta atrás
  // tiene que seguir siendo la del servidor. Si la página restara con
  // Date.now() a secas, el examen empezaría ya vencido.
  {
    const ctx = await contexto(navegador, clienteFalso(ALUMNA, EXAMEN, { desfase: -3600000, segundos: 180 }));
    const p = await ctx.newPage();
    await p.goto(`${BASE}/examen.html?id=ex-1`, { waitUntil: "networkidle" });
    await p.waitForSelector("#antesala:not(.hidden)", { timeout: 10000 });
    await p.click("#empezar-btn");
    await p.waitForSelector("#prueba:not(.hidden)", { timeout: 10000 });
    const reloj = await p.textContent("#reloj");
    const [mm, ss] = reloj.split(":").map(Number);
    const seg = mm * 60 + ss;
    ok(seg > 150 && seg <= 180,
      `con la hora de la computadora corrida una hora el reloj debería marcar ~3:00, marcó ${reloj}`);
    await ctx.close();
  }

  // ---------- 4) Salir de la ventana se le cuenta al servidor ----------
  {
    const ctx = await contexto(navegador, clienteFalso(ALUMNA, EXAMEN));
    const p = await ctx.newPage();
    await p.addInitScript(contestarAvisos);
    await p.goto(`${BASE}/examen.html?id=ex-1`, { waitUntil: "networkidle" });
    await p.waitForSelector("#antesala:not(.hidden)", { timeout: 10000 });
    await p.click("#empezar-btn");
    await p.waitForSelector("#prueba:not(.hidden)", { timeout: 10000 });

    // Se simula salir y volver dos veces.
    for (let i = 0; i < 2; i++) {
      await p.evaluate(() => {
        Object.defineProperty(document, "hidden", { value: true, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await p.waitForTimeout(120);
      await p.evaluate(() => {
        Object.defineProperty(document, "hidden", { value: false, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await p.waitForTimeout(250);
    }
    const salidas = await p.evaluate(() => window.__llamadas.filter((l) => l.rpc === "registrar_salida_examen"));
    ok(salidas.length === 2, `esperaba 2 avisos al servidor, hubo ${salidas.length}`);
    ok(salidas.every((s) => s.args.p_examen === "ex-1"), "el aviso no dice de qué examen es");
    // Y se le dice a la persona en pantalla, no solo al servidor.
    const avisos = await p.textContent("#q-avisos");
    ok(/2/.test(avisos) && /congela/i.test(avisos), `el aviso en pantalla no dice cuántas salidas van: ${avisos}`);

    // La tercera congela y el examen se cierra.
    await p.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await p.waitForTimeout(120);
    await p.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await p.waitForSelector("#resultado:not(.hidden)", { timeout: 8000 });
    ok(true, "");
    await ctx.close();
  }

  // ---------- 5) Lo que ve el alumno al terminar: nota sí, respuestas no ----------
  {
    const ctx = await contexto(navegador, clienteFalso(ALUMNA,
      Object.assign({}, EXAMEN, { estado: "entregado" })));
    const p = await ctx.newPage();
    await p.goto(`${BASE}/examen.html?id=ex-1`, { waitUntil: "networkidle" });
    await p.waitForSelector("#resultado:not(.hidden)", { timeout: 10000 });
    const texto = (await p.textContent("#resultado")).replace(/\s+/g, " ");
    ok(/6\.67/.test(texto), `no muestra la nota: ${texto.slice(0, 200)}`);
    ok(/4 de 6 puntos/.test(texto), `no explica de dónde sale la nota: ${texto.slice(0, 250)}`);
    ok(/respondiste 2 de 3/.test(texto), "no dice cuántas alcanzó a responder");
    // Por área sí; la respuesta de cada pregunta NO — el banco se reutiliza.
    ok(/finales/.test(texto) && /reglas/.test(texto), "no muestra el desglose por área");
    ok(!/peón pasado/i.test(texto), "le está mostrando al alumno el enunciado con su corrección");
    await ctx.close();
  }

  // ---------- «Mide tu fuerza»: solo los volúmenes que puede bajar ----------
  // Sin ningún volumen, la fuente no aparece. Con el 1 y el 7 aparece, baja
  // SOLO esos dos bancos (el worker le negaría los demás) y elegir un test da
  // sus 8 posiciones con el tiempo del libro. Que cada posición pase bien a
  // pregunta lo revisa verificar-mide-tu-fuerza-examen.js, sin navegador.
  {
    const ctx0 = await contexto(navegador, clienteFalso(PROFE, EXAMEN, { lista: [] }));
    const p0 = await ctx0.newPage();
    await p0.goto(`${BASE}/examenes.html`, { waitUntil: "networkidle" });
    await p0.waitForSelector("#app:not(.hidden)", { timeout: 10000 });
    const fuentes0 = await p0.$$eval("#b1-fuente option", (os) => os.map((o) => o.value));
    ok(!fuentes0.includes("mide-tu-fuerza"), "sin ningún volumen de «Mide tu fuerza», la fuente se ofrece igual");
    await ctx0.close();

    const ctx = await contexto(navegador, clienteFalso(PROFE, EXAMEN, { lista: [], materiales: ["mide-tu-fuerza", "mide-tu-fuerza-7"] }));
    const bancos = [];
    ctx.on("request", (r) => { const m = /material\/(mide-tu-fuerza[^/]*)\/banco\.js/.exec(r.url()); if (m) bancos.push(m[1]); });
    const p = await ctx.newPage();
    await p.goto(`${BASE}/examenes.html`, { waitUntil: "networkidle" });
    await p.waitForSelector("#app:not(.hidden)", { timeout: 10000 });
    ok(bancos.length === 0, `los bancos de «Mide tu fuerza» se bajaron al abrir la página: ${bancos.join(", ")}`);
    await p.selectOption("#b1-fuente", "mide-tu-fuerza");
    await p.waitForSelector('#b1-cual option[value="7:33"]', { state: "attached", timeout: 15000 });
    ok(bancos.slice().sort().join() === "mide-tu-fuerza,mide-tu-fuerza-7",
      `debería bajar solo los volúmenes 1 y 7, bajó: ${bancos.join(", ")}`);
    const grupos = await p.$$eval("#b1-cual optgroup", (gs) => gs.map((g) => g.label));
    ok(grupos.join() === "Volumen 1,Volumen 7", `ofrece ${grupos.join(", ")}`);
    await p.selectOption("#b1-cual", "1:5");
    await p.waitForTimeout(300);
    ok(/Hay 8 para elegir/.test(await p.textContent("#b1-hay")), `el test 5 debería ofrecer 8 posiciones: «${await p.textContent("#b1-hay")}»`);
    ok((await p.inputValue("#b1-cantidad")) === "8", `el test pide ${await p.inputValue("#b1-cantidad")} preguntas, no 8`);
    ok((await p.inputValue("#e-minutos")) === "30", `un test del primer nivel dura 30 minutos en el libro, y propone ${await p.inputValue("#e-minutos")}`);
    const prev = await p.evaluate(() => prevision.items.map((i) => ({ b: i.banco, t: i.tipo, a: i.area, v: Object.keys(i.visible).sort().join() })));
    ok(prev.length === 8 && prev.every((i) => i.b === "mide-tu-fuerza" && i.t === "jugada" && i.a === "La enfilada" && i.v === "enunciado,explica,fen"),
      `las 8 del test 5 no son jugadas de la enfilada: ${JSON.stringify(prev.slice(0, 2))}`);
    await p.selectOption("#b1-cual", "7:33");
    await p.waitForTimeout(300);
    ok((await p.inputValue("#e-minutos")) === "50", `un test del tercer nivel dura 50 minutos, y propone ${await p.inputValue("#e-minutos")}`);
    const titulo = await p.inputValue("#e-titulo");
    ok(titulo === "Examen de Mide tu fuerza 7, test 33 (mate en dos)", `el título propuesto es «${titulo}»`);
    await ctx.close();
  }

  // ---------- Desde el informe de un alumno: ?alumno= lo deja marcado ----------
  {
    const ctx = await contexto(navegador, clienteFalso(PROFE, EXAMEN, { lista: [] }));
    const p = await ctx.newPage();
    await p.goto(`${BASE}/examenes.html?alumno=u-ana`, { waitUntil: "networkidle" });
    await p.waitForSelector("#app:not(.hidden)", { timeout: 10000 });
    const marcados = await p.evaluate(() => [...document.querySelectorAll(".alumno-check:checked")].map((c) => c.value));
    ok(marcados.length === 1 && marcados[0] === "u-ana", `?alumno=u-ana debería dejar marcada solo a Ana, quedaron: ${marcados.join(",")}`);
    await p.goto(`${BASE}/examenes.html?alumno=alguien-ajeno`, { waitUntil: "networkidle" });
    await p.waitForSelector("#app:not(.hidden)", { timeout: 10000 });
    const ninguno = await p.evaluate(() => document.querySelectorAll(".alumno-check:checked").length);
    ok(ninguno === 0, `un alumno que no está en la lista no debería marcar nada (${ninguno})`);
    await ctx.close();
  }

  // ---------- 6) El profesor: arma, manda y ve el informe ----------
  {
    const lista = [{
      id: "ex-1", profesor_id: "u-profe", profesor_nombre: "Karina Rojas",
      alumno_id: "u-ana", alumno_nombre: "Ana Rojas", titulo: "Examen de finales",
      instrucciones: "", minutos: 10, vence_at: new Date(Date.now() + 86400000).toISOString(),
      estado: "entregado", iniciado_at: null, termina_at: null,
      entregado_at: new Date().toISOString(), motivo_cierre: "entregado",
      salidas: 2, nota: 6.67, porcentaje: 66.67, respondidas: 2, total_items: 3,
      preguntas: 3, created_at: new Date().toISOString(),
    }];
    const ctx = await contexto(navegador, clienteFalso(PROFE, EXAMEN, { lista }));
    const p = await ctx.newPage();
    await p.goto(`${BASE}/examenes.html`, { waitUntil: "networkidle" });
    await p.waitForSelector("#app:not(.hidden)", { timeout: 10000 });
    ok(await p.isVisible("#vista-profesor"), "no se muestra la vista de profesor");

    // El mínimo de un minuto por pregunta se propone antes de mandar.
    await p.selectOption("#b1-fuente", "curso");
    await p.waitForTimeout(400);
    await p.fill("#b1-cantidad", "12");
    await p.dispatchEvent("#b1-cantidad", "input");
    await p.waitForTimeout(200);
    const minMinutos = await p.getAttribute("#e-minutos", "min");
    ok(minMinutos === "12", `con 12 preguntas el mínimo debería ser 12 minutos, es ${minMinutos}`);
    const hay = await p.textContent("#b1-hay");
    ok(/Hay \d+/.test(hay), `no dice cuántas preguntas hay para elegir: ${hay}`);

    // ---- El tiempo ----
    // Arranca en "Recomendado" y el campo SE VE, de solo lectura: el
    // profesor tiene que poder leer el número que se va a mandar, no
    // confiar en que hay uno.
    ok(await p.isChecked("#e-tiempo-reco"), "el tiempo no arranca en Recomendado");
    ok(await p.isVisible("#e-minutos"), "en modo Recomendado el campo de minutos no se ve");
    ok(await p.evaluate(() => document.getElementById("e-minutos").readOnly),
      "en modo Recomendado el campo de minutos debería ser de solo lectura");
    const recoVal = parseInt(await p.inputValue("#e-minutos"), 10);
    const recoTxt = await p.textContent("#e-minimo");
    ok(recoVal >= 12, `el recomendado para 12 preguntas (${recoVal}) no llega al mínimo de 12`);
    ok(recoTxt.includes(String(recoVal)),
      `la explicación no dice el número que se va a mandar (${recoVal}): "${recoTxt}"`);

    // El número sale de las PREGUNTAS y no de cuántas son: las mismas
    // doce en dificultad 5 tienen que pedir más rato que en la 1. Se
    // compara por pregunta, porque al filtrar por dificultad el banco
    // puede quedarse corto y recortar la cantidad.
    const porPregunta = async () => {
      const m = parseInt(await p.inputValue("#e-minutos"), 10);
      const n = parseInt(await p.inputValue("#b1-cantidad"), 10);
      return n > 0 ? m / n : 0;
    };
    await p.selectOption("#b1-fuente", "areas");
    await p.waitForTimeout(300);
    await p.fill("#b1-cantidad", "12");
    await p.dispatchEvent("#b1-cantidad", "input");
    await p.selectOption("#b1-dif-min", "1"); await p.selectOption("#b1-dif-max", "1");
    await p.waitForTimeout(300);
    const ritmoFacil = await porPregunta();
    await p.selectOption("#b1-dif-min", "5"); await p.selectOption("#b1-dif-max", "5");
    await p.waitForTimeout(300);
    const ritmoDuro = await porPregunta();
    ok(ritmoDuro > ritmoFacil,
      `en pantalla, las preguntas difíciles (${ritmoDuro.toFixed(2)} min c/u) deberían pedir más que las fáciles (${ritmoFacil.toFixed(2)})`);

    // "Lo elijo yo" devuelve el campo, y volver a "Recomendado" lo
    // vuelve a poner en el número calculado: el profesor no se queda con
    // un número suyo escondido detrás de una etiqueta que dice otra cosa.
    await p.check("#e-tiempo-mio");
    await p.waitForTimeout(200);
    ok(!(await p.evaluate(() => document.getElementById("e-minutos").readOnly)),
      "con «Lo elijo yo» el campo de minutos debería quedar editable");
    await p.fill("#e-minutos", "99");
    await p.check("#e-tiempo-reco");
    await p.waitForTimeout(200);
    const vuelta = parseInt(await p.inputValue("#e-minutos"), 10);
    ok(vuelta !== 99, "al volver a Recomendado el campo se quedó con el número escrito a mano");

    // Se deja el formulario como estaba para el envío de abajo —la
    // dificultad incluida: con el 5-5 puesto, del curso salen cuatro
    // preguntas y no doce.
    await p.selectOption("#b1-dif-min", "1"); await p.selectOption("#b1-dif-max", "5");
    await p.selectOption("#b1-fuente", "curso");
    await p.waitForTimeout(400);
    await p.fill("#b1-cantidad", "12");
    await p.dispatchEvent("#b1-cantidad", "input");
    await p.waitForTimeout(300);

    // ---- Varios bloques que se suman ----
    // Un examen se arma sumando bloques, como los renglones de una tarea.
    // Con un solo bloque no se ofrece quitarlo: un examen sin preguntas no
    // existe y un botón que va a fallar es peor que no tenerlo.
    ok((await p.$$(".quitar-bloque")).length === 0,
      "con un solo bloque no debería ofrecerse quitarlo");
    const soloUno = parseInt(await p.inputValue("#b1-cantidad"), 10);
    await p.click("#e-agregar-bloque");
    await p.waitForSelector("#b2-fuente", { timeout: 4000 });
    // El banco de arbitraje (387 KB) no viene con la página: se pide al
    // elegirlo, y con él las preguntas tienen que aparecer igual.
    ok(await p.evaluate(() => !window.ARBITRAJE_ITEMS && !document.querySelector('script[src*="arbitraje-items"]')),
      "el banco de arbitraje no debería bajarse antes de elegirlo");
    await p.selectOption("#b2-fuente", "arbitraje");
    await p.waitForFunction(() => Array.isArray(window.ARBITRAJE_ITEMS), null, { timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(300);
    await p.fill("#b2-cantidad", "4");
    await p.dispatchEvent("#b2-cantidad", "input");
    await p.waitForTimeout(300);
    ok((await p.$$(".quitar-bloque")).length === 2,
      "con dos bloques cada uno debería poder quitarse");
    const total = await p.textContent("#e-total");
    ok(total.includes(String(soloUno + 4)),
      `el total debería ser ${soloUno + 4} y dice "${total}"`);
    // Las preguntas de los dos bloques viajan en el MISMO examen, cada una
    // de su banco. Antes esto pedía dos exámenes, o sea dos relojes y dos
    // notas de lo que para el profesor era una sola prueba.
    const bancos = await p.evaluate(() => [...new Set(prevision.items.map((i) => i.banco))].sort());
    ok(bancos.length === 2 && bancos.includes("arbitraje"),
      `esperaba preguntas de dos bancos, salieron de ${JSON.stringify(bancos)}`);

    // Quitar un bloque lo quita de verdad: el total baja.
    await p.click("#b2-fuente");
    await p.evaluate(() => {
      const caja = document.querySelector('[data-bloque="2"]');
      caja.querySelector(".quitar-bloque").click();
    });
    await p.waitForTimeout(300);
    ok((await p.textContent("#e-total")).includes(String(soloUno)),
      "al quitar el segundo bloque el total no volvió a lo que era");

    // DOS BLOQUES DEL MISMO BANCO NO PUEDEN REPETIR PREGUNTA. Sin esto el
    // alumno la contestaría dos veces y valdría doble en la nota, y el
    // examen se vería perfecto.
    await p.click("#e-agregar-bloque");
    await p.waitForSelector("#b3-fuente", { timeout: 4000 });
    await p.selectOption("#b3-fuente", "areas");
    await p.waitForTimeout(300);
    await p.fill("#b3-cantidad", "30");
    await p.dispatchEvent("#b3-cantidad", "input");
    await p.selectOption("#b1-fuente", "areas");
    await p.waitForTimeout(300);
    /* El primer bloque pide TODAS las que hay en esas áreas, así que cada
       una de las 30 del otro bloque sale repetida sí o sí. Con 30 y 30
       sorteadas de un banco grande, que coincidiera alguna era cosa de
       suerte: a veces no coincidía ninguna y la prueba fallaba sin que nada
       estuviera roto. */
    const todasLasDelArea = await p.getAttribute("#b1-cantidad", "max");
    await p.fill("#b1-cantidad", todasLasDelArea);
    await p.dispatchEvent("#b1-cantidad", "input");
    await p.waitForTimeout(400);
    const llaves = await p.evaluate(() => prevision.items.map((i) => i.banco + "/" + i.item_id));
    ok(llaves.length === new Set(llaves).size,
      `el examen lleva ${llaves.length - new Set(llaves).size} pregunta(s) repetida(s)`);
    ok(await p.evaluate(() => prevision.repetidas > 0),
      "pidiendo todas las de esas áreas y 30 más de las mismas, deberían haberse descartado repetidas");
    ok(/repetida/.test(await p.textContent("#e-minimo")),
      "cuando se quitan repetidas hay que decirlo, no dejar el examen más corto en silencio");

    // EL LIBRO «PONTE A PRUEBA» es una fuente más, entera o prueba por
    // prueba. Pidiendo la prueba 4, todas las preguntas tienen que ser de
    // esa prueba: si el filtro se perdiera, el examen saldría igual de
    // largo y con posiciones de otras pruebas, sin ningún aviso.
    await p.click("#e-agregar-bloque");
    await p.waitForSelector("#b4-fuente", { timeout: 4000 });
    await p.selectOption("#b4-fuente", "libro");
    await p.waitForSelector("#b4-cual", { timeout: 4000 });
    await p.selectOption("#b4-cual", "4");
    await p.waitForTimeout(300);
    ok(/Hay 30 para elegir/.test(await p.textContent("#b4-hay")),
      `la prueba 4 del libro debería ofrecer 30 posiciones y dice "${await p.textContent("#b4-hay")}"`);
    await p.fill("#b4-cantidad", "6");
    await p.dispatchEvent("#b4-cantidad", "input");
    await p.waitForTimeout(300);
    const delLibro = await p.evaluate(() => prevision.items.filter((i) => i.banco === "libro")
      .map((i) => (window.LIBRO_EXAMEN_ITEMS.find((x) => x.id === i.item_id) || {}).prueba));
    ok(delLibro.length === 6 && delLibro.every((n) => n === 4),
      `del libro se pidieron 6 de la prueba 4 y salieron de ${JSON.stringify(delLibro)}`);
    await p.evaluate(() => {
      document.querySelector('[data-bloque="4"] .quitar-bloque').click();
    });
    await p.waitForTimeout(200);

    // LA TÁCTICA DE ENTRENAMIENTO, tema por tema. Se baja al elegirla (pesa
    // casi 2 MB) y, con «Clavada», todas las preguntas tienen que ser
    // clavadas de verdad: si el tema se perdiera, el examen saldría igual
    // de largo con ejercicios de cualquier cosa.
    await p.click("#e-agregar-bloque");
    await p.waitForSelector("#b5-fuente", { timeout: 4000 });
    await p.selectOption("#b5-fuente", "tactica");
    await p.waitForSelector("#b5-cual option[value='pin']", { state: "attached", timeout: 15000 });
    await p.selectOption("#b5-cual", "pin");
    await p.waitForTimeout(300);
    ok(/Hay \d+ para elegir/.test(await p.textContent("#b5-hay")),
      `con «Clavada» debería decir cuántas hay y dice "${await p.textContent("#b5-hay")}"`);
    ok(await p.evaluate(() => document.querySelectorAll("#b5-cual optgroup").length >= 4),
      "los temas de táctica deberían ir agrupados (táctica, mates…)");
    await p.fill("#b5-cantidad", "7");
    await p.dispatchEvent("#b5-cantidad", "input");
    await p.waitForTimeout(300);
    const deTactica = await p.evaluate(async () => {
      const d = await (await fetch("entreno/data/temas.json")).json();
      return prevision.items.filter((i) => i.banco === "tactica")
        .map((i) => ({ enTema: d.themes.pin.includes(i.item_id), tipo: i.tipo, area: i.area }));
    });
    ok(deTactica.length === 7 && deTactica.every((i) => i.enTema && i.tipo === "jugada" && i.area === "Clavada"),
      `se pidieron 7 clavadas y salieron ${JSON.stringify(deTactica)}`);
    await p.evaluate(() => {
      document.querySelector('[data-bloque="5"] .quitar-bloque').click();
    });
    await p.waitForTimeout(200);

    // Se deja un solo bloque para el envío de abajo.
    await p.evaluate(() => {
      document.querySelector('[data-bloque="3"] .quitar-bloque').click();
    });
    await p.waitForTimeout(200);
    await p.selectOption("#b1-dif-min", "1"); await p.selectOption("#b1-dif-max", "5");
    await p.selectOption("#b1-fuente", "curso");
    await p.waitForTimeout(400);
    await p.fill("#b1-cantidad", "12");
    await p.dispatchEvent("#b1-cantidad", "input");
    await p.waitForTimeout(300);

    // ---- Cuántas salidas se perdonan ----
    ok(await p.isVisible("#e-salidas"), "no se puede elegir cuántas salidas se perdonan");
    await p.selectOption("#e-salidas", "0");
    await p.waitForTimeout(150);
    ok(/primera/.test(await p.textContent("#e-salidas-nota")),
      "con cero perdonadas la nota debería decir que se congela a la primera");
    await p.selectOption("#e-salidas", "");
    await p.waitForTimeout(150);
    ok(/no se cierra|no congela/i.test(await p.textContent("#e-salidas-nota")),
      "sin tope la nota debería decir que el examen no se cierra solo");
    await p.selectOption("#e-salidas", "3");
    await p.waitForTimeout(150);
    ok(/4/.test(await p.textContent("#e-salidas-nota")),
      "perdonando 3, la nota debería decir que se congela en la cuarta");

    // Lo que la pantalla ENSEÑA justo antes de apretar el botón.
    const enPantalla = parseInt(await p.inputValue("#e-minutos"), 10);
    const previstas = await p.evaluate(() => prevision.items.map((i) => i.item_id));

    // Manda el examen y se comprueba QUÉ manda.
    await p.check(".alumno-check >> nth=0");
    await p.fill("#e-vence", new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 16));
    await p.click("#poner-btn");
    await p.waitForFunction(() => /puesto a/.test(document.getElementById("form-status").textContent || ""), { timeout: 8000 });
    const creados = await p.evaluate(() => window.__llamadas.filter((l) => l.rpc === "crear_examen"));
    ok(creados.length === 1, `esperaba una llamada a crear_examen, hubo ${creados.length}`);
    if (creados.length) {
      const a = creados[0].args;
      ok(a.p_items.length === 12, `mandó ${a.p_items.length} preguntas en vez de 12`);
      ok(a.p_minutos >= a.p_items.length, "mandó menos minutos que preguntas");
      // LO QUE SE ENSEÑA ES LO QUE SE MANDA, en las dos mitades: el
      // tiempo que el profesor leyó y las preguntas sobre las que ese
      // tiempo se calculó. Si al apretar el botón se volvieran a sortear
      // las preguntas, el número seguiría viéndose bien en pantalla y
      // estaría medido sobre un examen que nadie va a rendir.
      ok(a.p_minutos === enPantalla,
        `mandó ${a.p_minutos} minutos y la pantalla decía ${enPantalla}`);
      ok(JSON.stringify(a.p_items.map((i) => i.item_id)) === JSON.stringify(previstas),
        "mandó preguntas distintas de las que se usaron para calcular el tiempo");
      // CADA pregunta viaja con su clave separada de lo visible: es lo
      // que permite que el alumno reciba una sin la otra.
      ok(a.p_items.every((i) => i.clave && i.visible && i.peso >= 1 && i.peso <= 5),
        "alguna pregunta va sin clave, sin enunciado o sin dificultad");
      ok(a.p_items.every((i) => !/"correcta"|"casillas"/.test(JSON.stringify(i.visible))),
        "alguna pregunta lleva la respuesta dentro de lo visible");
      // El tope de salidas viaja con el examen: es lo que el profesor acaba
      // de elegir, no la constante que había antes dentro de la función.
      ok(a.p_salidas_permitidas === 3,
        `mandó ${a.p_salidas_permitidas} salidas permitidas y en pantalla había 3`);
    }

    // El informe: el profesor SÍ ve pregunta por pregunta.
    await p.click(".informe-btn >> nth=0");
    await p.waitForSelector("#dlg-informe[open]", { timeout: 5000 });
    const inf = (await p.textContent("#inf-cuerpo")).replace(/\s+/g, " ");
    ok(/6\.67/.test(inf), "el informe no trae la nota");
    ok(/dificultad/.test(inf), "el informe no dice la dificultad de cada pregunta");
    ok(/peón pasado/i.test(inf), "el informe no lista las preguntas una por una");
    ok(/No alcanzó a contestarla/.test(inf), "el informe no distingue lo fallado de lo que no llegó a contestar");
    ok(/Salió de la ventana 2 veces/.test(inf), "el informe no dice que salió de la ventana");
    await ctx.close();
  }

  // ---------- La lista del alumno: cada examen, un encabezado y un enlace con nombre ----------
  // Con lector de pantalla, la lista de enlaces era «Empezar, Empezar» y la
  // nota suelta («6.67») no decía qué era.
  {
    const lista = [
      { id: "ex-1", titulo: "Examen de finales", profesor_nombre: "Karina Rojas", preguntas: 3, minutos: 3, estado: "asignado", vence_at: new Date(Date.now() + 86400000).toISOString(), nota: null },
      { id: "ex-2", titulo: "Examen de aperturas", profesor_nombre: "Karina Rojas", preguntas: 5, minutos: 10, estado: "entregado", vence_at: new Date(Date.now() - 86400000).toISOString(), nota: 6.67 },
    ];
    const ctx = await contexto(navegador, clienteFalso(ALUMNA, EXAMEN, { lista }));
    const p = await ctx.newPage();
    await p.goto(`${BASE}/examenes.html`, { waitUntil: "networkidle" });
    await p.waitForFunction(() => document.querySelectorAll("#mios-pendientes h3, #mios-hechos h3").length === 2, null, { timeout: 10000 }).catch(() => {});
    const v = await p.evaluate(() => ({
      titulos: Array.from(document.querySelectorAll("#mios-pendientes h3, #mios-hechos h3")).map((h) => h.textContent.trim()),
      enlace: (document.querySelector("#mios-pendientes a") || { getAttribute: () => null }).getAttribute("aria-label"),
      nota: (document.querySelector("#mios-hechos .sr-only") || {}).textContent || "",
    }));
    ok(v.titulos.join(" | ") === "Examen de finales | Examen de aperturas", `el título de cada examen no es un encabezado: ${JSON.stringify(v.titulos)}`);
    ok(v.enlace === "Empezar el examen: Examen de finales", `el enlace «Empezar» no dice qué examen abre: ${v.enlace}`);
    ok(/^Nota: 6\.67$/.test(v.nota), `la nota no se dice como nota: «${v.nota}»`);
    await ctx.close();
  }

  // ---------- La lista del profesor: los congelados que esperan, primero ----------
  // «Lo urgente» del panel cuenta los congelados que todavía no vencen y trae
  // con #puestos. La lista va de la base por vencimiento: sin reordenar, el
  // congelado quedaba debajo de los demás.
  {
    const dia = 86400000;
    const fila = (id, titulo, estado, vence) => ({ id, titulo, alumno_nombre: "Ana Rojas", preguntas: 3, minutos: 10,
      estado, vence_at: new Date(Date.now() + vence).toISOString(), nota: estado === "asignado" ? null : 5, salidas: 0 });
    const lista = [
      fila("ex-a", "Sin empezar", "asignado", 5 * dia),
      fila("ex-b", "Entregado", "entregado", 3 * dia),
      fila("ex-c", "Congelado que espera", "congelado", 2 * dia),
      fila("ex-d", "Congelado vencido", "congelado", -2 * dia),
    ];
    const ctx = await contexto(navegador, clienteFalso(PROFE, EXAMEN, { lista }));
    const p = await ctx.newPage();
    await p.setViewportSize({ width: 1280, height: 700 });
    await p.goto(`${BASE}/examenes.html#puestos`, { waitUntil: "networkidle" });
    await p.waitForFunction(() => document.querySelectorAll("#puestos-lista > div").length === 4, null, { timeout: 10000 }).catch(() => {});
    const v = await p.evaluate(() => ({
      orden: Array.from(document.querySelectorAll("#puestos-lista > div > div:first-child > p:first-child")).map((x) => x.textContent),
      arriba: Math.round(document.getElementById("puestos").getBoundingClientRect().top),
      foco: document.activeElement && document.activeElement.id,
    }));
    ok(v.orden.join(" | ") === "Congelado que espera | Sin empezar | Entregado | Congelado vencido",
      `el congelado que espera no va primero: ${JSON.stringify(v.orden)}`);
    ok(v.arriba >= 0 && v.arriba < 200, `con #puestos la lista no queda a la vista (arriba a ${v.arriba} px)`);
    ok(v.foco === "puestos", `con #puestos el foco no va al título de la lista: ${v.foco}`);
    await ctx.close();
  }


  // ---------- La fuerza en Elo de «Mide tu fuerza» ----------
  // Un examen de «Mide tu fuerza» da la fuerza con la tabla del libro, de
  // lo que acertó y la dificultad de cada posición (en la clave). Se ve en
  // la tarjeta, en el informe y en «Ver el grupo», con la jugada de cada uno.
  {
    const F = require("../js/mtf-fuerza.js");
    const libro = (() => { const c = { window: {} }; require("vm").runInNewContext(fs.readFileSync(path.join(RAIZ, "material/mide-tu-fuerza/banco.js"), "utf8"), c); return c.window; })();
    const delTest = libro.MIDE_TU_FUERZA_ITEMS.filter((it) => it.test === 40).sort((a, b) => a.n - b.n);
    const creado = "2026-12-04T15:00:00+00:00";
    const fila = (id, alumno, estado) => ({ id, titulo: "Examen de Mide tu fuerza 1, test 40", alumno_nombre: alumno, preguntas: 8, minutos: 50,
      estado, vence_at: new Date(Date.now() + 86400000).toISOString(), nota: estado === "entregado" ? 4.1 : null, salidas: 0, created_at: creado });
    const lista = [fila("mx-ana", "Ana Rojas", "entregado"), fila("mx-beto", "Beto Mora", "entregado"), fila("mx-caro", "Caro Solís", "asignado"),
      Object.assign(fila("otro", "Ana Rojas", "entregado"), { titulo: "Otro examen", created_at: "2026-12-01T10:00:00+00:00" })];
    const items = [], respuestas = [];
    ["mx-ana", "mx-beto", "mx-caro"].forEach((ex) => delTest.forEach((it, i) => items.push({
      id: ex + "-" + i, examen_id: ex, orden: i, banco: "mide-tu-fuerza", item_id: it.id,
      visible: { fen: it.fen, enunciado: "x" }, clave: { jugadas: [it.solucion], elo: it.elo } })));
    // Ana resuelve las 3 primeras y falla la 4.ª con otra jugada legal; Beto,
    // ninguna; lo demás, sin contestar.
    const { Chess } = require("chess.js");
    const otra = (it) => new Chess(it.fen).moves({ verbose: true }).find((m) => !(m.from === it.solucion.from && m.to === it.solucion.to));
    delTest.slice(0, 3).forEach((it, i) => respuestas.push({ id: "r" + i, item_id: "mx-ana-" + i, examen_id: "mx-ana", correcta: true, respuesta: it.solucion }));
    respuestas.push({ id: "r3", item_id: "mx-ana-3", examen_id: "mx-ana", correcta: false, respuesta: { from: otra(delTest[3]).from, to: otra(delTest[3]).to } });
    respuestas.push({ id: "r9", item_id: "mx-beto-0", examen_id: "mx-beto", correcta: false, respuesta: { from: otra(delTest[0]).from, to: otra(delTest[0]).to } });
    const fAna = F.fuerza(delTest.map((it, i) => ({ elo: it.elo, buena: i < 3 })));
    const fBeto = F.fuerza(delTest.map((it) => ({ elo: it.elo, buena: false })));
    const informe = { id: "mx-ana", titulo: "Examen de Mide tu fuerza 1, test 40", alumno: "Ana Rojas", alumno_id: "u-ana", estado: "entregado", motivo_cierre: "tiempo",
      nota: 4.1, puntos: 9, puntos_posibles: 22, respondidas: 4, total_items: 8, salidas: 0, segundos_fuera: 0, areas: [],
      preguntas: delTest.map((it, i) => ({ orden: i, area: "Desviación", peso: 3, tipo: "jugada", enunciado: "Desviación.", respondida: i < 4, correcta: i < 3,
        puntos: i < 3 ? 3 : 0, segundos: 20, respuesta: i < 3 ? it.solucion : i === 3 ? { from: otra(it).from, to: otra(it).to } : null,
        clave: { jugadas: [it.solucion], elo: it.elo }, explica: "La solución." })) };
    const ctx = await contexto(navegador, clienteFalso(PROFE, EXAMEN, { lista, informe, tablas: { examen_items: items, examen_respuestas: respuestas } }));
    const p = await ctx.newPage();
    await p.goto(`${BASE}/examenes.html#puestos`, { waitUntil: "networkidle" });
    await p.waitForFunction(() => document.querySelectorAll("#puestos-lista > div").length === 4, null, { timeout: 10000 }).catch(() => {});
    const elos = await p.$$eval("#puestos-lista > div", (ds) => ds.map((d) => [d.querySelector("p").textContent, (d.querySelector(".mtf-elo") || {}).textContent || "", !!d.querySelector(".grupo-btn")]));
    const de = (alumno, titulo) => elos.filter((e) => e[0] === titulo)[["Ana Rojas", "Beto Mora", "Caro Solís"].indexOf(alumno)] || [];
    ok(de("Ana Rojas", "Examen de Mide tu fuerza 1, test 40")[1] === F.textoCorto(fAna), `la tarjeta de Ana no dice su fuerza (${F.textoCorto(fAna)}): ${JSON.stringify(elos)}`);
    ok(de("Beto Mora", "Examen de Mide tu fuerza 1, test 40")[1] === F.textoCorto(fBeto), `la tarjeta de Beto no dice ${F.textoCorto(fBeto)}: ${JSON.stringify(elos)}`);
    ok(elos.filter((e) => e[0] === "Otro examen").every((e) => e[1] === "" && !e[2]), `un examen que no es de «Mide tu fuerza» trae Elo o «Ver el grupo»: ${JSON.stringify(elos)}`);
    ok(elos.filter((e) => e[2]).length === 2, `«Ver el grupo» no está en las dos tarjetas entregadas del test: ${JSON.stringify(elos)}`);

    // El grupo: los tres del test, con la jugada de cada uno en notación del libro.
    await p.locator("#puestos-lista > div").filter({ hasText: "Beto Mora" }).getByRole("button", { name: "Ver el grupo" }).click();
    await p.waitForFunction(() => document.getElementById("dlg-informe").open, null, { timeout: 5000 });
    const g = await p.evaluate(() => ({
      titulo: document.getElementById("inf-titulo").textContent,
      filas: [...document.querySelectorAll("#inf-cuerpo tbody tr")].map((tr) => [...tr.children].map((c) => c.textContent.replace(/\s+/g, " ").trim())),
      casa: document.getElementById("inf-encargado").checkVisibility(),
    }));
    ok(g.titulo === "Examen de Mide tu fuerza 1, test 40 — el grupo", `el título del grupo es «${g.titulo}»`);
    ok(g.filas.map((f) => f[0]).join() === "Ana Rojas,Beto Mora,Caro Solís", `el grupo no son los tres, por fuerza: ${JSON.stringify(g.filas.map((f) => f[0]))}`);
    const ana = g.filas[0] || [];
    ok(ana[1] === "✅ " + delTest[0].primera + " , buena" || ana[1] === "✅ " + delTest[0].primera + ", buena", `la jugada de Ana en la 1 no es la del libro escrita como en el libro: «${ana[1]}»`);
    ok(/^❌ /.test(ana[4] || "") && /mala$/.test(ana[4] || "") && /sin contestar/.test(ana[5] || ""), `la 4 y la 5 de Ana no dicen mala y sin contestar: ${JSON.stringify(ana)}`);
    ok(ana.slice(-3).join("|") === `15/40|4.10|${F.textoCorto(fAna).replace(/^Elo /, "")}`, `los puntos, la nota y el Elo de Ana: ${JSON.stringify(ana.slice(-3))}`);
    ok((g.filas[2] || [])[1] === "Sin empezar", `a Caro no se le dice que no empezó: ${JSON.stringify(g.filas[2])}`);
    ok(!g.casa, "en el grupo se ofrece «Mandarlo a la casa», que es de un alumno");
    await p.click("#inf-cerrar");

    // El informe de Ana: su fuerza y la jugada que hizo.
    await p.locator("#puestos-lista > div").filter({ hasText: "Ana Rojas" }).filter({ hasText: "test 40" }).getByRole("button", { name: "Ver informe" }).click();
    await p.waitForFunction(() => document.getElementById("dlg-informe").open, null, { timeout: 5000 });
    const inf = await p.textContent("#inf-cuerpo");
    ok(inf.includes("Fuerza estimada: " + F.textoCorto(fAna)) && inf.includes("15 de 40 puntos del libro"), `el informe no dice la fuerza: ${inf.slice(0, 300)}`);
    ok(inf.includes("jugó " + delTest[0].primera), `el informe no dice la jugada que hizo (${delTest[0].primera})`);
    ok(await p.isVisible("#inf-encargado"), "en el informe de un alumno desaparece «Mandarlo a la casa»");
    await ctx.close();
  }

  // ---------- 7) Que las dos páginas SE VEAN ----------
  // Las dos se armaron clonando la cabecera de tareas.html, y clonar una
  // cabecera ya salió mal más de una vez en este sitio: se cuela el
  // `</style>` de la original y el navegador imprime el resto del CSS como
  // texto, o se queda fuera el script del tema y la página sale siempre
  // clara. Ninguna de las dos cosas da error: la página "funciona".
  {
    for (const caso of [
      { ruta: "examenes.html", listo: "#app:not(.hidden)", quien: PROFE },
      { ruta: "examen.html?id=ex-1", listo: "#antesala:not(.hidden)", quien: ALUMNA },
    ]) {
      const ctx = await contexto(navegador, clienteFalso(caso.quien, EXAMEN, { lista: [] }));
      const p = await ctx.newPage();
      await p.emulateMedia({ colorScheme: "dark" });
      await p.goto(`${BASE}/${caso.ruta}`, { waitUntil: "networkidle" });
      await p.waitForSelector(caso.listo, { timeout: 10000 });

      const cssComoTexto = await p.evaluate(() =>
        Array.from(document.querySelectorAll("body *")).some((el) =>
          el.children.length === 0 && /^\s*[.#]?[\w-]+\s*\{/.test(el.textContent || "")));
      ok(!cssComoTexto, `${caso.ruta}: hay CSS impreso como texto`);

      const estilos = await p.$$eval("style", (e) => e.length);
      ok(estilos <= 1, `${caso.ruta}: debería haber a lo sumo un <style> suelto, hay ${estilos}`);

      const fondo = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
      const [r, g, b] = fondo.match(/\d+/g).map(Number);
      ok(r + g + b < 300, `${caso.ruta}: con el tema oscuro el fondo debería ser oscuro, salió ${fondo}`);

      await ctx.close();
    }
  }

  // ---------- Los finales de rango: 3 intentos, y el reloj del examen se corre ----------
  /* La base decide el intento (mate_finalizar); la página solo tiene que
     notarlo: decir cómo terminó el anterior, volver a la posición inicial,
     correr el reloj del examen al nuevo termina_at y, al tercer fallo, decir
     que el final era obligatorio. Sin esto, el alumno ve el tablero volver
     al principio sin saber por qué, o un reloj que no coincide con el de la
     base. */
  {
    const FEN = "8/8/8/4k3/8/8/8/4K2Q w - - 0 1";
    const exMate = Object.assign({}, EXAMEN, {
      items: [{ id: "it-m", orden: 0, tipo: "mate", area: "finales", peso: 2,
        visible: { enunciado: "Da mate con la dama y el rey en menos de 2 minutos.", fen: FEN } }],
      respondidas: [],
    });
    const lejos = new Date(Date.now() + 20 * 60000).toISOString();
    const base = { fen: FEN, final: "q", segundos: 120, restantes: 120, terminado: false, intentos: 3, posiciones: [], jugadas: [] };
    const mate = {
      estado: [Object.assign({}, base, { intento: 1 })],
      jugar: [
        Object.assign({}, base, { intento: 2, anterior: "tablas", termina_at: lejos, mia: { from: "h1", to: "h5", san: "Qh5+" }, rival: null }),
        Object.assign({}, base, { intento: 3, terminado: true, resultado: "tablas", mia: { from: "h1", to: "h5", san: "Qh5+" }, rival: null }),
      ],
    };
    const ctx = await contexto(navegador, clienteFalso(ALUMNA, exMate, { mate }));
    const p = await ctx.newPage();
    await p.goto(`${BASE}/examen.html?id=ex-1`, { waitUntil: "networkidle" });
    await p.waitForSelector("#antesala:not(.hidden)", { timeout: 10000 });
    await p.click("#empezar-btn");
    await p.waitForFunction(() => /3 intentos/.test(document.getElementById("q-pista").textContent), { timeout: 10000 });
    ok(/obligatorio ganarlo: tienes 3 intentos/.test(await p.textContent("#q-pista")), "el final no avisa que es obligatorio y que tiene 3 intentos");
    await p.click("#q-board button[data-square='h1']");
    await p.click("#q-board button[data-square='h5']");
    await p.waitForFunction(() => /Intento 2 de 3/.test(document.getElementById("q-pista").textContent), { timeout: 5000 })
      .catch(() => {});
    const pista2 = await p.textContent("#q-pista");
    ok(/quedó en tablas/.test(pista2) && /Intento 2 de 3/.test(pista2), "al perder con intentos de sobra no dice cómo terminó ni en qué intento va: " + pista2);
    const reloj = await p.textContent("#reloj");
    ok(/^(19|20):/.test(reloj), "el reloj del examen no se corrió al nuevo fin que dio la base: " + reloj);
    ok(await p.evaluate(() => document.getElementById("responder-btn").disabled), "con otro intento por jugar ya deja pasar a la siguiente");
    await p.click("#q-board button[data-square='h1']");
    await p.click("#q-board button[data-square='h5']");
    await p.waitForFunction(() => /Responde para pasar/.test(document.getElementById("q-pista").textContent), { timeout: 5000 })
      .catch(() => {});
    const pista3 = await p.textContent("#q-pista");
    ok(/Se acabaron tus 3 intentos/.test(pista3) && /el examen no se aprueba/.test(pista3), "al tercer fallo no dice que el final era obligatorio: " + pista3);
    await ctx.close();
  }

  await navegador.close();

  if (fallos.length) {
    console.error(`❌ ${fallos.length} fallo(s):\n` + fallos.filter(Boolean).map((f) => "  - " + f).join("\n"));
    process.exit(1);
  }
  console.log("✅ Exámenes: todo bien.");
}

main().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
