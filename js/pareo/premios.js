/* ===== Pareo Integral — los premios especiales =====
 *
 * Lógica pura (sin DOM): la usan pareo.html, el informe de premiación del
 * evento (js/pareo/evento.js) y los verificadores en Node.
 *
 * Además del podio, un torneo individual puede repartir premios por franja de
 * Elo, por categoría (el campo libre de cada jugador, como «Sub-10»), a la
 * mejor mujer y al mejor sin Elo. Se guardan en el torneo:
 *
 *   t.premiosEspeciales = [{ tipo: "elo", desde, hasta, cuantos }
 *                         | { tipo: "categoria", valor, cuantos }
 *                         | { tipo: "mujer", cuantos }
 *                         | { tipo: "sinElo", cuantos }]
 *
 * La regla, como en las bases de casi todos los torneos: NADIE SE LLEVA DOS
 * PREMIOS. Primero el podio (los puestos 1 a 3 de la clasificación), después
 * cada premio especial en el orden en que está anotado, y cada uno se lo lleva
 * el mejor clasificado que todavía no tiene premio. Ver «Los premios
 * especiales» en docs/decisiones/juegos-y-torneos.md.
 */
(function (raiz) {
  "use strict";

  const TIPOS = ["elo", "categoria", "mujer", "sinElo"];
  const GENERALES = 3;
  const MAX_POR_PREMIO = 3;

  const eloDe = (j) => (Number(j && j.elo) > 0 ? Number(j.elo) : 0);
  const clave = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

  // Un premio bien formado, o null (lo que llega de un archivo se limpia acá).
  function normalizar(p) {
    if (!p || TIPOS.indexOf(p.tipo) < 0) return null;
    const cuantos = Math.min(MAX_POR_PREMIO, Math.max(1, Math.floor(Number(p.cuantos) || 1)));
    const m = p.montos == null ? [] : leerMontos(p.montos) || [];
    const conMontos = (x) => (m.length ? Object.assign(x, { montos: m.slice(0, cuantos) }) : x);
    if (p.tipo === "elo") {
      const desde = Number(p.desde) > 0 ? Math.floor(Number(p.desde)) : 0;
      const hasta = Number(p.hasta) > 0 ? Math.floor(Number(p.hasta)) : 0;
      if (!desde && !hasta) return null;
      if (desde && hasta && hasta < desde) return null;
      return conMontos({ tipo: "elo", desde, hasta, cuantos });
    }
    if (p.tipo === "categoria") {
      const valor = String(p.valor || "").trim().slice(0, 30);
      return valor ? conMontos({ tipo: "categoria", valor, cuantos }) : null;
    }
    return conMontos({ tipo: p.tipo, cuantos });
  }

  function puedeGanar(p, j) {
    if (!j) return false;
    if (p.tipo === "elo") { const e = eloDe(j); return e > 0 && (!p.desde || e >= p.desde) && (!p.hasta || e <= p.hasta); }
    if (p.tipo === "categoria") return clave(j.categoria) === clave(p.valor);
    if (p.tipo === "mujer") return j.sexo === "w" || j.sexo === "f";
    if (p.tipo === "sinElo") return !eloDe(j);
    return false;
  }

  // El nombre del premio, en el idioma de la página ("es" o "en").
  function etiqueta(p, idioma) {
    const en = idioma === "en";
    if (p.tipo === "elo") {
      if (p.desde && p.hasta) return en ? "Rating " + p.desde + "–" + p.hasta : "Elo de " + p.desde + " a " + p.hasta;
      if (p.desde) return en ? "Rating " + p.desde + " and over" : "Elo de " + p.desde + " o más";
      return en ? "Rating up to " + p.hasta : "Elo hasta " + p.hasta;
    }
    if (p.tipo === "categoria") return (en ? "Category " : "Categoría ") + p.valor;
    if (p.tipo === "mujer") return en ? "Best woman" : "Mejor mujer";
    return en ? "Best unrated" : "Mejor sin Elo";
  }

  // filas: la clasificación ya ordenada ([{ id, puesto, puntos }]).
  // jugadorDe(id) devuelve al jugador. Devuelve el podio y, por cada premio
  // especial, quién se lo lleva (con su lugar dentro del premio).
  function asignar(t, filas, jugadorDe) {
    const ya = new Set();
    // El podio es el de la premiación (V.podio): los puestos 1 a 3, con los
    // empatados que los desempates no separaron.
    const generales = filas.filter((f) => f.puesto <= GENERALES).map((f) => { ya.add(f.id); return { lugar: f.puesto, id: f.id, puesto: f.puesto, puntos: f.puntos }; });
    for (const x of repartirDinero(t, filas)) ya.add(x.id);
    const especiales = [];
    for (const crudo of t.premiosEspeciales || []) {
      const p = normalizar(crudo);
      if (!p) continue;
      const ganadores = [];
      for (const f of filas) {
        if (ganadores.length >= p.cuantos) break;
        if (ya.has(f.id) || !puedeGanar(p, jugadorDe(f.id))) continue;
        ya.add(f.id);
        ganadores.push({ lugar: ganadores.length + 1, id: f.id, puesto: f.puesto, puntos: f.puntos, monto: (p.montos || [])[ganadores.length] || 0 });
      }
      // Cuántos podían ganarlo, contando a los que ya tenían otro premio:
      // si nadie podía, el premio dice por qué quedó vacío.
      const candidatos = filas.filter((f) => puedeGanar(p, jugadorDe(f.id))).length;
      especiales.push({ premio: p, ganadores, candidatos });
    }
    return { generales, especiales };
  }

  // ---------- Los premios en dinero ----------
  // t.premiosDinero = { montos: [primero, segundo, …], moneda: "₡",
  //   modo: "desempate" | "iguales" | "hort", hort: 50 }
  // y cada premio especial puede llevar `montos: [lugar 1, lugar 2, …]`.
  // Los empatados se reparten lo de los puestos que ocupan juntos, como en
  // Swiss-Manager:
  //   desempate: cada uno lo de su puesto; solo se reparte entre los que los
  //              desempates no separaron (el mismo puesto);
  //   iguales:   entre todos los empatados en puntos, en partes iguales;
  //   hort:      el sistema Hort: `hort` % de cada premio se reparte en
  //              partes iguales entre los empatados en puntos y el resto va
  //              por desempate.
  // Nadie se lleva dos premios: quien cobra dinero de la clasificación
  // general no entra en los especiales (asignar).
  const MODOS = ["desempate", "iguales", "hort"];
  const MAX_MONTOS = 30;
  const MAX_MONTO = 1e9;
  const centimos = (x) => Math.round(x * 100) / 100;

  // «100000, 60 000; 40.000» → [100000, 60000, 40000]. Separa con coma,
  // punto y coma o salto de línea; «40.000» y «60 000» son miles.
  function leerMontos(texto) {
    if (Array.isArray(texto)) return texto.map(Number).filter((n) => n >= 0 && n <= MAX_MONTO).slice(0, MAX_MONTOS);
    const out = [];
    for (let x of String(texto || "").split(/[,;\n]+/)) {
      x = x.trim().replace(/\s+/g, "");
      if (!x) continue;
      if (/^\d{1,3}(\.\d{3})+$/.test(x)) x = x.replace(/\./g, "");
      const n = Number(x);
      if (!(n >= 0) || n > MAX_MONTO) return null;
      out.push(centimos(n));
    }
    return out.slice(0, MAX_MONTOS);
  }

  function normalizarDinero(d) {
    if (!d) return null;
    const montos = leerMontos(d.montos);
    if (!montos) return null;
    const modo = MODOS.indexOf(d.modo) >= 0 ? d.modo : "desempate";
    const hort = Math.min(100, Math.max(0, Math.round(Number(d.hort == null ? 50 : d.hort))));
    return { montos, moneda: String(d.moneda == null ? "₡" : d.moneda).trim().slice(0, 5), modo, hort };
  }

  // Reparte una lista de montos sobre filas ya ordenadas: cada grupo (los que
  // tienen la misma `claveGrupo`, seguidos) se lleva la suma de los puestos que
  // ocupa, en partes iguales. Devuelve un monto por fila.
  function repartirPorGrupo(filas, montos, claveGrupo) {
    const out = filas.map(() => 0);
    for (let i = 0; i < filas.length;) {
      let k = i + 1;
      while (k < filas.length && claveGrupo(filas[k]) === claveGrupo(filas[i])) k++;
      let suma = 0;
      for (let p = i; p < k; p++) suma += montos[p] || 0;
      for (let p = i; p < k; p++) out[p] = suma / (k - i);
      i = k;
    }
    return out;
  }

  // filas: la clasificación ya ordenada ([{ id, puesto, puntos }]).
  // → [{ id, puesto, puntos, monto }] solo de quienes cobran algo.
  function repartirDinero(t, filas) {
    const d = normalizarDinero(t.premiosDinero);
    if (!d || !d.montos.length) return [];
    const porDesempate = repartirPorGrupo(filas, d.montos, (f) => f.puesto);
    const iguales = repartirPorGrupo(filas, d.montos, (f) => f.puntos);
    const h = d.modo === "iguales" ? 1 : d.modo === "hort" ? d.hort / 100 : 0;
    return filas.map((f, i) => ({ id: f.id, puesto: f.puesto, puntos: f.puntos, monto: centimos(h * iguales[i] + (1 - h) * porDesempate[i]) }))
      .filter((x) => x.monto > 0);
  }

  // Lo que suma todo lo anotado (la clasificación y los especiales).
  function totalDinero(t) {
    const d = normalizarDinero(t.premiosDinero);
    const general = d ? d.montos.reduce((a, b) => a + b, 0) : 0;
    const esp = (t.premiosEspeciales || []).map(normalizar).filter(Boolean).reduce((a, p) => a + (p.montos || []).reduce((x, y) => x + y, 0), 0);
    return centimos(general + esp);
  }

  // 125000 → "₡125 000"; con céntimos, "₡62 500,50".
  function textoMonto(x, moneda) {
    const n = centimos(Number(x) || 0);
    const entero = Math.trunc(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    const dec = Math.round((n - Math.trunc(n)) * 100);
    return (moneda == null ? "₡" : moneda) + entero + (dec ? "," + String(dec).padStart(2, "0") : "");
  }

  // Las categorías que tienen los jugadores, para ofrecerlas en la lista.
  function categorias(t) {
    const vistas = new Map();
    for (const j of t.jugadores || []) {
      const c = String(j.categoria || "").trim();
      if (c && !vistas.has(clave(c))) vistas.set(clave(c), c);
    }
    return [...vistas.values()].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  }

  const api = { TIPOS, GENERALES, MAX_POR_PREMIO, MODOS, normalizar, puedeGanar, etiqueta, asignar, categorias,
    leerMontos, normalizarDinero, repartirDinero, totalDinero, textoMonto };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.PareoPremios = api;
})(typeof self !== "undefined" ? self : this);

/*! rev bfb5bbb0d2d82f9f */
