/**
 * Ajedrez Integral — la cola de «Repasar fallados».
 *
 * Un ejercicio que se resolvió con un error o con una pista no queda sabido:
 * antes se marcaba resuelto igual y no volvía a salir nunca. Acá entra a una
 * cola de repaso espaciado (js/repaso-espaciado.js, el mismo de Aperturas):
 *
 *   con error      → "mal":     vuelve hoy mismo y el intervalo empieza de cero.
 *   solo con pista → "regular": vuelve pronto, y más seguido de ahí en adelante.
 *   limpio         → "bien":    el intervalo crece (1 día, 3, una semana…).
 *
 * Lo que se resolvió limpio a la primera NUNCA entra: la cola es de lo que
 * costó, no de todo lo hecho. Y lo que se repasa limpio tres veces seguidas
 * sale de la cola: ya aguanta solo. «Sale» es una marca (`fuera: true`), no
 * un borrado: la cola se funde entre aparatos sumando fichas (gana la de
 * `ultimo` más nuevo), y una ficha borrada acá volvería desde la cuenta.
 *
 * El estado es { id → ficha de RepasoEspaciado + lo que la página quiera
 * guardar al lado (el tema, por ejemplo) }. Cada página tiene su clave, y la
 * clave va en CLAVES de js/progreso-usuario.js con la fusión "srsPorLinea":
 * así la cola viaja con la cuenta, no con el aparato.
 *
 * No sabe de ajedrez ni de páginas: lo usan Ejercicios por tema, Mates,
 * Visualización, Practicar, Tipos de entrenamiento, Finales y el repaso de
 * la clase (anotar y repasar) y el hub de Entrenamiento (contar lo que toca hoy).
 */
(function () {
  "use strict";

  var SALE_CON = 3; // repasos limpios seguidos para salir de la cola

  var CLAVES = {
    temas: "entreno_temas_repaso_v1",
    mates: "entreno_mates_repaso_v1",
    visualizacion: "entreno_visualizacion_repaso_v1",
    practicas: "entreno_practicas_repaso_v1",
    tipos: "entreno_tipos_repaso_v1",
    finales: "entreno_finales_repaso_v1",
    // Las preguntas de clase en las que el alumno VIO la respuesta en su
    // repaso personal (repasar-clases.html): vuelven a la semana.
    clase: "clase_repaso_v1",
  };

  // La actividad con que cada cola anota sus repasos en entreno_repasos (la
  // misma de training_progress). La de la clase no: esas preguntas no son
  // ejercicios de Entrenamiento y no cuentan para la racha.
  var ACTIVIDAD = {};
  ACTIVIDAD[CLAVES.temas] = "temas";
  ACTIVIDAD[CLAVES.mates] = "mates";
  ACTIVIDAD[CLAVES.visualizacion] = "visualizacion";
  ACTIVIDAD[CLAVES.practicas] = "practicar";
  ACTIVIDAD[CLAVES.tipos] = "tipos";
  ACTIVIDAD[CLAVES.finales] = "finales";

  /* Repasar uno que estaba en la cola es entrenar: cuenta para la racha, la
     meta y la semana (EntrenoProgress.repaso → entreno_repasos). No vuelve a
     training_progress (ya contó la primera vez). Si en ese mismo acierto la
     página lo registra por primera vez (Finales, Tipos y Visualización lo
     hacen con lo que había fallado), la base no lo cuenta dos veces. */
  function anotarRepasoEnLaBase(clave, id, limpio) {
    var act = ACTIVIDAD[clave];
    var EP = typeof window !== "undefined" ? window.EntrenoProgress : null;
    if (!act || !EP || typeof EP.repaso !== "function") return;
    try { EP.repaso(act, id, limpio); } catch (e) { /* sin red: el repaso igual quedó en la cola */ }
  }

  function leer(clave) {
    try {
      var o = JSON.parse(localStorage.getItem(clave) || "{}");
      return o && typeof o === "object" && !Array.isArray(o) ? o : {};
    } catch (e) { return {}; }
  }
  function guardar(clave, estado) {
    try { localStorage.setItem(clave, JSON.stringify(estado)); } catch (e) {}
  }

  function notaDe(conError, conPista) {
    return conError ? "mal" : conPista ? "regular" : "bien";
  }

  /* Anota cómo salió un ejercicio. `extra` se guarda junto a la ficha (lo que
     la página necesite para volver a mostrarlo). Devuelve la ficha nueva, o
     null si el ejercicio no está (o ya no está) en la cola.
     `o.entraLimpio`: la PRIMERA vez que se ve, entra a la cola aunque salga
     limpio (vuelve al día siguiente y a los tres días, y sale con la racha de
     siempre). Es para Tus propios errores: un error que se cometió en una
     partida ya se falló una vez, aunque el ejercicio salga bien a la primera.
     Uno que ya salió de la cola no vuelve a entrar si se vuelve a hacer limpio. */
  function anotar(clave, id, conError, conPista, extra, o) {
    var SRS = window.RepasoEspaciado;
    if (!SRS) return null;
    var estado = leer(clave);
    var antes = estado[id];
    var nota = notaDe(conError, conPista);
    var afuera = !antes || antes.fuera;
    var entraLimpio = !!(o && o.entraLimpio) && !antes;
    if (afuera && nota === "bien" && !entraLimpio) return null;     // limpio y no estaba en la cola: nada que hacer
    // Uno que ya había salido y se vuelve a fallar entra de nuevo, desde cero.
    var f = Object.assign(SRS.calificar(afuera ? null : antes, nota), extra || {});
    // Racha de repasos limpios: "mal" o "regular" la cortan.
    f.limpiosSeguidos = nota === "bien" ? ((antes && antes.limpiosSeguidos) || 0) + 1 : 0;
    f.fuera = f.limpiosSeguidos >= SALE_CON;
    estado[id] = f;
    guardar(clave, estado);
    if (!afuera) anotarRepasoEnLaBase(clave, id, nota === "bien");
    return f.fuera ? null : f;
  }

  /* Vuelve en `dias`, aunque se haya resuelto: para lo que se resolvió
     después de VER la respuesta. Jugarla recién vista no prueba nada; una
     semana después, sí. Entra como "regular" (la facilidad baja) y la racha
     de limpios empieza de cero. Devuelve la ficha. */
  function volverEn(clave, id, dias, extra) {
    var SRS = window.RepasoEspaciado;
    if (!SRS) return null;
    var estado = leer(clave);
    var antes = estado[id];
    var f = Object.assign(SRS.calificar(antes && !antes.fuera ? antes : null, "regular"), extra || {});
    f.intervalo = dias;
    f.vence = SRS.sumarDias(SRS.hoy(), dias);
    f.limpiosSeguidos = 0;
    f.fuera = false;
    estado[id] = f;
    guardar(clave, estado);
    return f;
  }

  /* Los ids que toca repasar hoy, en el orden de RepasoEspaciado (lo más
     atrasado primero). `existe` descarta los que la página ya no tiene. */
  function pendientes(clave, existe) {
    var SRS = window.RepasoEspaciado;
    if (!SRS) return [];
    var estado = leer(clave);
    var ids = Object.keys(estado).filter(function (id) { return !estado[id].fuera && (!existe || existe(id)); });
    return SRS.pendientes(ids, estado);
  }

  function enLaCola(clave) {
    var estado = leer(clave);
    return Object.keys(estado).filter(function (id) { return !estado[id].fuera; }).length;
  }

  var api = { CLAVES: CLAVES, ACTIVIDAD: ACTIVIDAD, SALE_CON: SALE_CON, leer: leer, anotar: anotar, volverEn: volverEn, pendientes: pendientes, enLaCola: enLaCola, notaDe: notaDe };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.RepasoFallados = api;
})();

/*! rev bfb5bbb0d2d82f9f */
