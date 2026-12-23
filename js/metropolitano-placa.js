/* La regla de «¿esta placa entra?» del Metropolitano 2026, en una sola copia.
 *
 * La usan el portón (js/metropolitano-porton.js: se escribe la placa y contesta
 * sí o no) y la lista del acceso vehicular (js/metropolitano-parqueo.js): si
 * cada una tuviera la suya, un día dirían cosas distintas del mismo carro.
 *
 * Las placas que no pagan (los proveedores) llegan en la misma lista con
 * «libre»: entran todos los días de parqueo y traen sus propias entradas.
 *
 * Tiene derecho quien apartó ese día y tiene el pago verificado, que es la
 * regla de la base (metropolitano_parqueo_entrada): aquí solo se pinta, y al
 * anotar la entrada decide ella.
 *
 *   MetroPlaca.limpia("bcd-123")        → "BCD123"
 *   MetroPlaca.placas(x)                → las placas de una inscripción
 *   MetroPlaca.nombre(x)                → el nombre completo
 *   MetroPlaca.entradas(filas, ent, dia) → id → su entrada de ese día
 *   MetroPlaca.derecho(x, dia)          → true si entra ese día
 *   MetroPlaca.motivo(x, dia)           → por qué no entra, con palabras
 *   MetroPlaca.diaDeParqueo(hoy)        → hoy, o el próximo día con parqueo
 *   MetroPlaca.revisar(texto, filas, entradas, dia)
 *       → { estado, placa, x, entrada }, con estado:
 *         entra | misma_placa | ya_ingreso | sin_verificar | otro_dia | no_esta
 *   MetroPlaca.parecidas(placa, filas)  → las que se diferencian en un carácter
 *
 * Ver «El portón: la placa y sí o no» en docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroPlaca = (function () {
  "use strict";
  const limpia = (t) => String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const placas = (x) => [x.placa, x.placa2].filter(Boolean);
  const nombre = (x) => [x.nombre, x.apellidos].filter(Boolean).join(" ");
  // Las de las inscripciones salen de su tabla; las de los que no pagan, de su fila.
  const entradas = (filas, ent, dia) => new Map((ent || []).concat(filas.flatMap((x) => x.entradas || []).filter((e) => e.dia === dia)).map((e) => [e.inscripcion, e]));
  const aparto = (x, dia) => (x.parqueo_dias || []).includes(dia);
  const derecho = (x, dia) => x.pago_verificado === true && aparto(x, dia);
  const diaCorto = (d) => window.HoraCR.fecha(d, { weekday: "short", day: "numeric", month: "short" });

  function motivo(x, dia) {
    if (!x.pago_verificado) return aparto(x, dia) ? "El pago no está verificado: no tiene el espacio apartado." : "No apartó este día y el pago no está verificado.";
    const dias = x.parqueo_dias || [];
    return "No apartó este día. Sus días: " + (dias.length ? dias.map(diaCorto).join(", ") : "—") + ".";
  }

  function diaDeParqueo(hoy) {
    const dias = window.MetropolitanoReglas.DIAS_PARQUEO;
    return dias.includes(hoy) ? hoy : (dias.find((d) => d > hoy) || dias[dias.length - 1]);
  }

  function revisar(texto, filas, entradas, dia) {
    const placa = limpia(texto);
    const x = filas.find((f) => placas(f).some((p) => limpia(p) === placa));
    if (!x) return { estado: "no_esta", placa };
    if (!x.pago_verificado) return { estado: "sin_verificar", placa, x };
    if (!aparto(x, dia)) return { estado: "otro_dia", placa, x };
    const entrada = entradas.get(x.id);
    if (!entrada) return { estado: "entra", placa, x };
    return { estado: limpia(entrada.placa) === placa ? "misma_placa" : "ya_ingreso", placa, x, entrada };
  }

  // Un carácter cambiado, de más o de menos: lo que pasa al escribir de prisa.
  function aUno(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
    let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    return Math.max(a.length, b.length) - i - j <= 1;
  }
  function parecidas(placa, filas) {
    if (placa.length < 4) return [];
    return filas.flatMap(placas).map(limpia).filter((p) => aUno(p, placa)).sort();
  }

  return { limpia, placas, nombre, entradas, aparto, derecho, motivo, diaCorto, diaDeParqueo, revisar, parecidas };
})();

/*! rev bfb5bbb0d2d82f9f */
