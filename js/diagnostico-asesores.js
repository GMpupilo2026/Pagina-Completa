/* El código de diagnostico-asesores.html: el diagnóstico del curso de los
 * asesores (Formación Ajedrez), junto al reloj de práctica en «Para practicar».
 *
 * Treinta preguntas básicas, cinco de cada una de las seis clases virtuales,
 * de lo que se vio en cada una. Cada asesor lo hace solo, cuando quiera: elige
 * una respuesta en cada pregunta y al final ve cuántas acertó, cuántas de cada
 * clase (así sabe qué repasar) y, en cada pregunta, la buena con su porqué.
 *
 * El navegador lo corrige al instante para mostrarlo, y lo que eligió va a
 * la base: diagnostico_asesores_enviar() lo vuelve a corregir y lo guarda en
 * diagnostico_asesores, que el profe lee en la ficha Asesores de admin.html.
 * La nota que vale es la de la base (nadie se pone un 30 desde la consola).
 * El lugar de la buena es la fórmula lugarDe(), la misma que usa la función:
 * si se cambia acá, se cambia allá y sube VERSION. Una copia del último
 * resultado queda también en este aparato (`diagnostico_asesores_v1:<cuenta>`),
 * por si no se puede leer la base.
 *
 * La parte pura (DiagnosticoAsesores: el banco, el lugar de la buena y la
 * corrección) no toca la página, para poder probarla sola
 * (herramientas/verificar-diagnostico-asesores.js). Ver «El diagnóstico del
 * curso, junto al reloj» en docs/decisiones/clase-en-vivo.md.
 */
window.DiagnosticoAsesores = (function () {
  "use strict";

  // [pregunta, la buena, tres que tientan, por qué]: la buena se escribe PRIMERO
  // (así se revisa de un vistazo) y `armar` le da su lugar entre A, B, C y D.
  const Q = (texto, buena, otras, porque) => ({ texto, buena, otras, porque });

  const CLASES = [
    { n: 1, titulo: "Clase 1: encuadre y reglas básicas", preguntas: [
      Q("Al colocar el tablero, ¿qué casilla queda en la esquina de la derecha de cada jugador?", "Una casilla clara",
        ["Una casilla oscura", "La casilla de la dama", "Cualquiera, si las piezas están bien puestas"],
        "Cada jugador tiene una casilla clara en su esquina derecha (art. 2.1). Si el tablero está mal colocado, se corrige."),
      Q("En la notación algebraica en español, ¿con qué letra se anota el caballo?", "C",
        ["N", "A", "K"],
        "En español: R rey, D dama, T torre, A alfil y C caballo. La N es la del inglés (knight)."),
      Q("¿Qué signo se anota después de una jugada que da jaque mate?", "#",
        ["+", "x", "="],
        "El # es el mate; el + es el jaque, la x la captura y el = la coronación."),
      Q("Un jugador no tiene ninguna jugada legal y su rey no está en jaque. ¿Qué es?", "Ahogado: la partida termina en tablas",
        ["Jaque mate: pierde", "Pierde por no poder mover", "Pasa su turno y juega el rival"],
        "Es ahogado y la partida termina en tablas en ese momento (art. 5.2.1)."),
      Q("Quedan rey y caballo contra rey solo. ¿Qué corresponde?", "Tablas en el acto: es una posición muerta",
        ["Gana quien tiene el caballo", "Se siguen jugando 50 jugadas", "Son tablas solo si alguien las reclama"],
        "Ningún jugador puede dar mate con ninguna serie de jugadas legales: es posición muerta y la partida termina en tablas (art. 5.2.2)."),
    ] },
    { n: 2, titulo: "Clase 2: reglas de competición", preguntas: [
      Q("Un jugador toca a propósito una pieza suya que tiene jugada legal. ¿Qué debe hacer?", "Mover esa pieza",
        ["Mover cualquier pieza, si todavía no la soltó", "Decir «compongo» y elegir otra", "Nada, mientras no presione el reloj"],
        "Pieza tocada: si toca a propósito una pieza suya, debe moverla si tiene una jugada legal (art. 4.3)."),
      Q("¿En qué momento queda completada una jugada ilegal, para sancionarla?", "Cuando el jugador presiona el reloj",
        ["Cuando suelta la pieza", "Cuando el rival la reclama", "Cuando el rival hace su jugada"],
        "La jugada ilegal queda completada al presionar el reloj (art. 7.5.1)."),
      Q("Ritmo clásico: es la primera jugada ilegal completada de un jugador. ¿Qué recibe el rival?", "Dos minutos más en su reloj",
        ["Un minuto más en su reloj", "La victoria", "Nada: solo se corrige la posición"],
        "Se restablece la posición y, en la primera ilegal, el rival recibe dos minutos más (art. 7.5.5). En rápidas y relámpago es un minuto."),
      Q("Un jugador completa su segunda jugada ilegal y su rival puede dar mate. ¿Cuál es el resultado?", "Pierde quien hizo la segunda ilegal",
        ["Tablas", "El rival recibe otros dos minutos", "Se vuelve a jugar la partida"],
        "La segunda jugada ilegal completada pierde la partida, salvo que el rival no pueda dar mate: entonces son tablas (art. 7.5.5)."),
      Q("Sin otra regla en el reglamento del torneo, a un jugador le suena el celular durante la partida. ¿Qué corresponde?", "Pierde la partida",
        ["Una advertencia, y sigue jugando", "Se le restan dos minutos", "Lo apaga y la partida sigue"],
        "Un aparato electrónico que suena o se usa en la zona de juego hace perder la partida, salvo que el reglamento fije algo menos severo (art. 11.3)."),
    ] },
    { n: 3, titulo: "Clase 3: apéndices, JDE y emparejamiento", preguntas: [
      Q("Un torneo se juega a 10 minutos + 2 segundos por jugada. ¿Qué ritmo es para la FIDE?", "Rápidas",
        ["Relámpago", "Clásico", "Ninguno: con incremento no se clasifica"],
        "Se cuenta el tiempo base más 60 veces el incremento: 10 + 60 × 2 s = 12 minutos, que es ritmo rápido (Apéndice A)."),
      Q("Etapa Regional de la JDE con 8 estudiantes o menos en una modalidad. ¿Qué sistema se juega?", "Todos contra todos",
        ["Suizo a cinco rondas", "Eliminación directa", "El que elija cada delegación"],
        "Con 8 o menos, la Normativa JDE fija todos contra todos; con más de 8, suizo de al menos cinco rondas."),
      Q("¿Cuál es la regla que nunca se rompe en un sistema suizo?", "Dos jugadores no se enfrentan más de una vez",
        ["Todos juegan contra todos", "Los colores se alternan siempre", "El que va primero siempre lleva blancas"],
        "En el suizo nadie repite rival. Los colores se equilibran, pero no siempre se alternan."),
      Q("¿Cuántas rondas tiene un todos contra todos de 6 jugadores?", "5",
        ["6", "3", "15"],
        "Cada uno juega contra los otros 5: son 5 rondas. Las partidas en total sí son 15 (6 × 5 ÷ 2)."),
      Q("¿Qué suma el desempate Buchholz?", "Los puntos de todos los rivales del jugador",
        ["Los puntos de los rivales a los que les ganó", "Las partidas que ganó con negras", "Los puntos que hizo en las últimas rondas"],
        "El Buchholz suma los puntos de todos sus rivales. Los de los rivales vencidos (y la mitad de los empatados) son el Sonneborn-Berger."),
    ] },
    { n: 4, titulo: "Clase 4: el reloj de ajedrez", preguntas: [
      Q("¿Con qué mano se presiona el reloj?", "Con la misma con la que movió",
        ["Siempre con la derecha", "Con cualquiera de las dos", "Con la contraria a la que movió"],
        "El jugador presiona el reloj con la misma mano con la que hizo la jugada (art. 6.2.3)."),
      Q("¿Qué es el incremento o «tiempo Fischer»?", "Tiempo que se suma después de cada jugada",
        ["Unos segundos de espera antes de que empiece a bajar el tiempo", "Tiempo extra al llegar a la jugada 40", "Tiempo que se le quita a quien hace una ilegal"],
        "El incremento se suma en cada jugada y se acumula. Los segundos de espera antes de descontar son la demora (delay)."),
      Q("En el modo de demora (delay), ¿cuándo empieza a bajar el tiempo principal?", "Cuando se acaba el tiempo fijo de esa jugada",
        ["En cuanto el rival presiona el reloj", "Al completar la jugada 40", "Nunca: la demora no descuenta"],
        "En cada jugada corre primero la demora; el tiempo principal baja solo cuando esa demora se agota. Y no se acumula."),
      Q("Es la hora de empezar y el jugador de blancas no está en la mesa. ¿Qué se hace?", "Se pone en marcha el reloj de las blancas",
        ["Se espera a que llegue para encender el reloj", "Pierde de inmediato", "Se pone en marcha el reloj de las negras"],
        "A la hora fijada se pone en marcha el reloj de las blancas (art. 6.5); el tiempo que tarde en llegar corre en su contra."),
      Q("Cae la bandera de un jugador y a su rival solo le queda el rey. ¿Cuál es el resultado?", "Tablas",
        ["Gana el rival", "Pierde quien tiene el rey solo", "Se juega una partida de desempate"],
        "Quien no completa sus jugadas a tiempo pierde, salvo que el rival no pueda dar mate con ninguna serie de jugadas legales: entonces son tablas (art. 6.9)."),
    ] },
    { n: 5, titulo: "Clase 5: casos y logística de un torneo", preguntas: [
      Q("¿Cuáles son los cuatro pasos para resolver un caso arbitral?", "Hechos, artículo, decisión y registro",
        ["Reclamo, sanción, apelación y acta", "Escuchar, votar, decidir y anunciar", "Detener el reloj, sancionar, reanudar y firmar"],
        "Primero se averiguan los hechos, se busca el artículo que aplica, se decide y se deja registrado."),
      Q("¿Cómo comunica la persona árbitra una decisión?", "A los dos jugadores, en voz baja y lejos de otras mesas",
        ["En voz alta, para que toda la sala aprenda", "Solo a quien reclamó", "Por escrito, al terminar la ronda"],
        "Se les explica a los dos, con calma y sin molestar a las demás partidas. Una decisión bien tomada pero mal comunicada genera conflicto."),
      Q("Un familiar le señala una jugada a su hija desde el público. ¿Qué haces?", "Retiras al familiar y evalúas si hubo ayuda",
        ["Das por perdida la partida de la estudiante en el acto", "Nada: el público puede hablar", "Detienes todas las partidas de la sala"],
        "Primero se corta la ayuda (el familiar sale de la zona de juego) y después se decide, con los hechos, si hubo ayuda y qué corresponde."),
      Q("¿Qué se revisa antes de emparejar la ronda siguiente?", "Que todos los resultados estén firmados e ingresados",
        ["Que todos los relojes tengan baterías nuevas", "Que todos los jugadores estén sentados", "Que el público haya salido de la sala"],
        "Con un resultado que falta o está mal, el emparejamiento sale mal: se revisan todos antes de emparejar."),
      Q("Al anotar una incidencia en el acta, ¿qué no puede faltar?", "Ronda, mesa, hechos, artículo y decisión",
        ["Solo el nombre de quien reclamó", "La opinión de cada jugador", "La firma de las familias"],
        "El acta tiene que dejar claro qué pasó, dónde, con qué artículo se resolvió y qué se decidió."),
    ] },
    { n: 6, titulo: "Clase 6: simulacros y lista de cotejo", preguntas: [
      Q("¿Qué roles hay en cada sala de trabajo del simulacro?", "Árbitro, dos jugadores y una persona observadora",
        ["Árbitro y dos jugadores", "Dos árbitros y un jugador", "Un jugador y una persona observadora"],
        "En cada sala hay quien arbitra, dos que juegan y quien observa con la lista de cotejo; después se rotan."),
      Q("¿Con qué se documenta lo que hizo bien o mal la persona árbitra en el simulacro?", "Con la lista de cotejo",
        ["Con la planilla de la partida", "Con la tabla de emparejamientos", "Con el reglamento del torneo"],
        "La persona observadora marca Sí o No en cada ítem de la lista de cotejo, con observaciones concretas."),
      Q("¿En qué orden se ofrecen tablas correctamente?", "Hacer la jugada, ofrecer tablas y después presionar el reloj",
        ["Ofrecer tablas, hacer la jugada y presionar el reloj", "Presionar el reloj y después ofrecer tablas", "En cualquier orden, mientras se ofrezcan"],
        "La oferta se hace después de mover y antes de presionar el reloj (art. 9.1.2.1)."),
      Q("Un jugador reclama tablas por triple repetición y el reclamo es correcto. ¿Qué pasa?", "La partida termina en tablas en el acto",
        ["El rival recibe dos minutos", "Se juegan tres jugadas más para comprobarlo", "Son tablas solo si el rival acepta"],
        "Si el reclamo es correcto, la partida es tablas en ese momento (art. 9.2); no hace falta que el rival acepte."),
      Q("Al terminar cada incidencia del simulacro, ¿qué se hace?", "Se rotan los roles",
        ["Se repite con las mismas personas", "Se termina el simulacro", "Se vota quién lo hizo mejor"],
        "Así cada persona pasa por arbitrar, jugar y observar."),
    ] },
  ];

  /* El lugar de la buena (0 = A … 3 = D), PAREJO y siempre igual: en cada grupo
     de cuatro preguntas seguidas cae una vez en cada letra, en un orden que
     cambia de grupo en grupo. Al azar, con 30 preguntas una letra salía 11 veces
     y se aprendía «es la C». */
  const lugarDe = (i) => (i * 3 + Math.floor(i / 4)) % 4;

  // Las preguntas listas para pintar: cada una con su id, sus cuatro opciones y cuál es la buena.
  function armar() {
    let i = 0;
    return CLASES.map((c) => ({
      n: c.n,
      titulo: c.titulo,
      preguntas: c.preguntas.map((q, k) => {
        const buena = lugarDe(i++);
        const opciones = q.otras.slice();
        opciones.splice(buena, 0, q.buena);
        return { id: "c" + c.n + "p" + (k + 1), texto: q.texto, opciones, buena, porque: q.porque };
      }),
    }));
  }

  /* Cómo le fue: `elegidas` es { id: índice de la opción }. Las que no contestó
     cuentan como no acertadas. */
  function corregir(clases, elegidas) {
    const e = elegidas || {};
    const porClase = clases.map((c) => {
      const aciertos = c.preguntas.filter((q) => e[q.id] === q.buena).length;
      return { n: c.n, titulo: c.titulo, aciertos, total: c.preguntas.length };
    });
    const total = porClase.reduce((s, c) => s + c.total, 0);
    const aciertos = porClase.reduce((s, c) => s + c.aciertos, 0);
    const contestadas = clases.reduce((s, c) => s + c.preguntas.filter((q) => Number.isInteger(e[q.id])).length, 0);
    return { aciertos, total, contestadas, porClase };
  }

  // Lo que se le dice de cada clase: escrito, no solo en un color.
  function notaDeClase(c) {
    if (c.aciertos === c.total) return "Dominada";
    if (c.aciertos >= c.total - 1) return "Bien";
    if (c.aciertos >= Math.ceil(c.total / 2)) return "Para repasar";
    return "Para estudiar de nuevo";
  }

  return { CLASES, lugarDe, armar, corregir, notaDeClase };
})();

(function () {
  "use strict";
  if (!document.getElementById("diagnostico-host")) return;

  const $ = (id) => document.getElementById(id);
  const LETRAS = "ABCD";
  const D = window.DiagnosticoAsesores;
  const CLASES = D.armar();
  const TOTAL = CLASES.reduce((s, c) => s + c.preguntas.length, 0);
  let cuenta = null;         // el id de quien hace el diagnóstico
  let clave = null;          // dónde se guarda el último resultado en este aparato
  let corregido = false;

  const el = (tag, cls, texto) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texto != null) n.textContent = texto;
    return n;
  };

  function leerUltimo() {
    try { const x = JSON.parse(localStorage.getItem(clave) || "null"); return x && Number.isInteger(x.aciertos) ? x : null; } catch (e) { return null; }
  }
  function guardarUltimo(r) {
    try { localStorage.setItem(clave, JSON.stringify({ fecha: new Date().toISOString(), aciertos: r.aciertos, total: r.total, porClase: r.porClase.map((c) => c.aciertos) })); } catch (e) { /* sin almacenamiento: no pasa nada */ }
  }

  /* La última vez: primero la de la base (vale en cualquier aparato); si no se
     puede leer, la que quedó guardada en este. Se filtra por la cuenta propia:
     a quien administra la RLS le deja ver las de todos. */
  async function pintarUltimo() {
    let u = null;
    try {
      const { data, error } = await sb.from("diagnostico_asesores").select("aciertos, hecho_en")
        .eq("persona_id", cuenta).order("hecho_en", { ascending: false }).limit(1);
      if (error) throw error;
      if (data && data.length) u = { fecha: data[0].hecho_en, aciertos: data[0].aciertos, total: TOTAL };
    } catch (e) {
      console.error(e);
    }
    if (!u) u = leerUltimo();
    const p = $("diagnostico-ultimo");
    p.hidden = !u;
    if (u) p.textContent = "La última vez que lo hiciste (" + HoraCR.fecha(u.fecha) + ") acertaste " + u.aciertos + " de " + u.total + ".";
  }

  /* Lo que eligió, en el orden de la prueba (null = no la contestó): eso es lo
     que corrige la base, diagnostico_asesores_enviar(). La nota de la página
     se muestra al instante; la de la base es la que ve el profe. */
  const VERSION = 1;
  function respuestasEnOrden(e) {
    const r = [];
    CLASES.forEach((c) => c.preguntas.forEach((q) => r.push(Number.isInteger(e[q.id]) ? e[q.id] : null)));
    return r;
  }
  async function guardarEnBase(e, local) {
    const p = $("diagnostico-guardado");
    p.className = "text-sm mt-3 text-brand-600 dark:text-brand-200";
    p.textContent = "Guardando tu resultado para tu profe…";
    p.hidden = false;
    try {
      const { data, error } = await sb.rpc("diagnostico_asesores_enviar", { p_version: VERSION, p_respuestas: respuestasEnOrden(e) });
      if (error) throw error;
      const fila = Array.isArray(data) ? data[0] : data;
      if (!fila || fila.aciertos !== local.aciertos) throw new Error("La base corrigió distinto. Vuelve a cargar la página.");
      p.className = "text-sm mt-3 font-semibold text-green-800 dark:text-green-300";
      p.textContent = "✓ Guardado: tu profe ya puede ver este resultado.";
      pintarUltimo();
    } catch (err) {
      console.error(err);
      p.className = "text-sm mt-3 font-semibold text-red-800 dark:text-red-300";
      p.textContent = "✗ No se pudo guardar el resultado para tu profe (" + ((err && err.message) || "sin conexión") + "). Lo que ves aquí sigue valiendo; puedes hacerlo de nuevo más tarde.";
    }
  }

  function elegidas() {
    const e = {};
    CLASES.forEach((c) => c.preguntas.forEach((q) => {
      const r = document.querySelector('input[name="' + q.id + '"]:checked');
      if (r) e[q.id] = parseInt(r.value, 10);
    }));
    return e;
  }

  function pintarCuenta() {
    const n = Object.keys(elegidas()).length;
    $("diagnostico-cuenta").textContent = "Llevas " + n + " de " + TOTAL + " contestadas.";
  }

  function pintarPreguntas() {
    const host = $("diagnostico-host");
    host.replaceChildren();
    let num = 0;
    CLASES.forEach((c) => {
      const sec = el("section", "mb-8");
      sec.setAttribute("aria-labelledby", "clase-" + c.n);
      const h = el("h2", "font-serif text-xl font-bold text-brand-800 dark:text-white mb-3", c.titulo);
      h.id = "clase-" + c.n;
      sec.appendChild(h);
      c.preguntas.forEach((q) => {
        num++;
        const fs = el("fieldset", "mb-4 rounded-xl border border-brand-200 dark:border-brand-700 bg-white dark:bg-brand-900 p-4");
        fs.id = "q-" + q.id;
        const lg = el("legend", "px-1 font-semibold text-brand-800 dark:text-white");
        lg.textContent = num + ". " + q.texto;
        fs.appendChild(lg);
        const lista = el("div", "mt-2 space-y-2");
        q.opciones.forEach((t, k) => {
          const lab = el("label", "flex items-start gap-2 rounded-lg px-2 py-1.5 cursor-pointer hover:bg-brand-50 dark:hover:bg-brand-800");
          const inp = document.createElement("input");
          inp.type = "radio";
          inp.name = q.id;
          inp.value = String(k);
          inp.className = "mt-1 accent-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
          inp.addEventListener("change", pintarCuenta);
          lab.appendChild(inp);
          lab.appendChild(el("span", "text-brand-700 dark:text-brand-100", LETRAS[k] + ") " + t));
          lista.appendChild(lab);
        });
        fs.appendChild(lista);
        const fb = el("div", "diagnostico-fb mt-3 text-sm");
        fb.hidden = true;
        fs.appendChild(fb);
        sec.appendChild(fs);
      });
      host.appendChild(sec);
    });
    pintarCuenta();
  }

  function mostrarResultado() {
    const e = elegidas();
    const r = D.corregir(CLASES, e);
    corregido = true;
    // Cada pregunta: lo que eligió, si estuvo bien y por qué (escrito, no solo en color).
    CLASES.forEach((c) => c.preguntas.forEach((q) => {
      const fs = $("q-" + q.id);
      fs.querySelectorAll("input").forEach((i) => { i.disabled = true; });
      const fb = fs.querySelector(".diagnostico-fb");
      fb.replaceChildren();
      const elegida = e[q.id];
      const bien = elegida === q.buena;
      const marca = el("p", "font-semibold " + (bien ? "text-green-800 dark:text-green-300" : "text-red-800 dark:text-red-300"),
        !Number.isInteger(elegida) ? "— No la contestaste. Era la " + LETRAS[q.buena] + ": " + q.opciones[q.buena] + "."
          : bien ? "✓ Correcta."
          : "✗ Elegiste la " + LETRAS[elegida] + ". Era la " + LETRAS[q.buena] + ": " + q.opciones[q.buena] + ".");
      fb.appendChild(marca);
      fb.appendChild(el("p", "mt-1 text-brand-600 dark:text-brand-200", q.porque));
      fb.hidden = false;
    }));
    const res = $("diagnostico-resultado");
    res.replaceChildren();
    const h = el("h2", "font-serif text-xl font-bold text-brand-800 dark:text-white", "Tu resultado: " + r.aciertos + " de " + r.total);
    h.id = "diagnostico-resultado-titulo";
    h.tabIndex = -1;
    res.appendChild(h);
    res.appendChild(el("p", "text-sm text-brand-600 dark:text-brand-200 mt-1",
      "Abajo, en cada pregunta, está la respuesta buena y por qué. Las clases con menos aciertos son las que conviene repasar."));
    const tabla = el("table", "mt-3 w-full text-sm");
    const cap = el("caption", "sr-only", "Aciertos por clase");
    tabla.appendChild(cap);
    const tb = el("tbody");
    r.porClase.forEach((c) => {
      const tr = el("tr", "border-t border-brand-100 dark:border-brand-800");
      const th = el("th", "py-1.5 pr-2 text-left font-normal text-brand-700 dark:text-brand-100", c.titulo);
      th.scope = "row";
      tr.appendChild(th);
      tr.appendChild(el("td", "py-1.5 px-2 text-right font-semibold whitespace-nowrap", c.aciertos + " de " + c.total));
      tr.appendChild(el("td", "py-1.5 pl-2 whitespace-nowrap text-brand-600 dark:text-brand-200", D.notaDeClase(c)));
      tb.appendChild(tr);
    });
    tabla.appendChild(tb);
    res.appendChild(tabla);
    const guardado = el("p", "text-sm mt-3");
    guardado.id = "diagnostico-guardado";
    guardado.setAttribute("role", "status");
    guardado.hidden = true;
    res.appendChild(guardado);
    res.hidden = false;
    $("diagnostico-ver").hidden = true;
    $("diagnostico-otra").hidden = false;
    guardarUltimo(r);
    guardarEnBase(e, r);
    res.scrollIntoView({ block: "start" });
    h.focus({ preventScroll: true });
  }

  async function verResultado() {
    if (corregido) return;
    const r = D.corregir(CLASES, elegidas());
    const faltan = r.total - r.contestadas;
    if (faltan > 0) {
      const ok = await Avisos.confirmar("Te " + (faltan === 1 ? "falta 1 pregunta" : "faltan " + faltan + " preguntas") + " por contestar. Las que no contestes cuentan como no acertadas.",
        { titulo: "¿Ver el resultado ya?", aceptar: "Ver el resultado igual", cancelar: "Seguir contestando" });
      if (!ok) return;
    }
    mostrarResultado();
  }

  function otraVez() {
    corregido = false;
    $("diagnostico-resultado").hidden = true;
    $("diagnostico-ver").hidden = false;
    $("diagnostico-otra").hidden = true;
    pintarPreguntas();
    window.scrollTo({ top: 0 });
    $("diagnostico-titulo").focus({ preventScroll: true });
  }

  function abrir(id) {
    cuenta = id;
    clave = "diagnostico_asesores_v1:" + id;
    $("gate").classList.add("hidden");
    $("app").classList.remove("hidden");
    pintarUltimo();
    pintarPreguntas();
    $("diagnostico-ver").addEventListener("click", verResultado);
    $("diagnostico-otra").addEventListener("click", otraVez);
  }

  async function arrancar() {
    let sesion = null;
    try { const { data } = await sb.auth.getSession(); sesion = data && data.session; } catch (e) { sesion = null; }
    if (!sesion) {
      $("gate-checking").textContent = "Necesitas iniciar sesión para hacer el diagnóstico. Redirigiendo a iniciar sesión…";
      location.href = "login.html?next=" + encodeURIComponent("diagnostico-asesores.html");
      return;
    }
    abrir(sesion.user.id);
  }

  arrancar();
})();

/*! rev bfb5bbb0d2d82f9f */
