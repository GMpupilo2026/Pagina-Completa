/* La pestaña «Por persona» de un pedido de comida (formularios.html).
 *
 * El pedido de alimentación (js/metropolitano-pedido-comida.js) guarda cada
 * lista como un renglón por persona: «Ana — sáb 26: Casado…; dom 27: …». En la
 * tabla, un pedido de tres personas quedaba en celdas larguísimas y mezcladas.
 * Acá se separa: una ficha por persona, en orden alfabético, con una fila por
 * día y una columna por comida; y abajo cuántos platos hay que preparar cada
 * día. No guarda nada: se arma con las respuestas que ya están.
 *
 * Un renglón que no tenga esa forma NO se bota: sale tal cual en la ficha.
 *
 *   FormularioComidas.es(campos) → ¿es un pedido de comida?
 *   FormularioComidas.personas(filas) → [{ nombre, responsable, telefono, alergias, dias, sueltos… }]
 *   FormularioComidas.platos(personas) → [{ dia, desayuno: [[plato, n]…], almuerzo, cena }]
 *   FormularioComidas.pintar(caja, filas, palabras)
 *   FormularioComidas.csv(filas) → texto
 */
(function (raiz) {
  "use strict";

  const COMIDAS = [["desayuno", "Desayuno"], ["almuerzo", "Almuerzo"], ["cena", "Cena"]];
  const campoDe = (comida) => comida + "s_detalle";
  const DIA = /^[a-záéíóú]{3} \d{1,2}$/i;

  const sinTildes = (t) => String(t == null ? "" : t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const lista = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(String);
  const colones = (n) => "₡" + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  const numeroDeDia = (d) => Number(d.replace(/\D/g, ""));
  const plural = (n, uno, varios) => n + " " + (n === 1 ? uno : varios);

  const es = (campos) => COMIDAS.every(([c]) => (campos || []).some((x) => x.id === campoDe(c)));

  // El plato del día de la cena es el mismo casado del almuerzo.
  function corto(plato) {
    const p = plato.trim().replace(/^Plato del día:\s*/i, "").replace(/^Desayuno tico/i, "Tico");
    return p.charAt(0).toUpperCase() + p.slice(1);
  }

  // «sáb 26 · dom 27: X» o «sáb 26: X; dom 27: Y» → [[día, plato]…]; null si no tiene esa forma.
  function leerDias(texto) {
    const out = [];
    for (const parte of texto.split(/;\s*/)) {
      const i = parte.indexOf(":");
      if (i < 0) return null;
      const dias = parte.slice(0, i).split("·").map((d) => d.trim());
      const plato = parte.slice(i + 1).trim();
      if (!plato || !dias.every((d) => DIA.test(d))) return null;
      dias.forEach((d) => out.push([d, corto(plato)]));
    }
    return out;
  }

  function personas(filas) {
    const todas = [];
    filas.forEach((r) => {
      const x = r.respuestas || {};
      const delPedido = new Map();
      const persona = (nombre) => {
        const clave = sinTildes(nombre);
        if (!delPedido.has(clave)) {
          delPedido.set(clave, { pedido: r.id, nombre, responsable: String(x.responsable || ""), telefono: String(x.telefono || ""),
            total: Number(x.total_crc) || 0, alergias: [], dias: {}, sueltos: [] });
        }
        return delPedido.get(clave);
      };
      const partir = (renglon) => {
        const i = renglon.indexOf(" — ");
        return i < 0 ? [String(x.responsable || "Sin nombre"), renglon] : [renglon.slice(0, i).trim(), renglon.slice(i + 3).trim()];
      };
      COMIDAS.forEach(([comida, rotulo]) => lista(x[campoDe(comida)]).forEach((renglon) => {
        const [nombre, resto] = partir(renglon);
        const p = persona(nombre);
        const dias = leerDias(resto);
        if (!dias) { p.sueltos.push(rotulo + ": " + resto); return; }
        dias.forEach(([d, plato]) => { (p.dias[d] = p.dias[d] || {})[comida] = plato; });
      }));
      lista(x.alergias).forEach((renglon) => { const [nombre, cual] = partir(renglon); persona(nombre).alergias.push(cual); });
      delPedido.forEach((p) => { p.enElPedido = delPedido.size; todas.push(p); });
    });
    return todas.sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));
  }

  const diasDe = (gente) => [...new Set(gente.flatMap((p) => Object.keys(p.dias)))].sort((a, b) => numeroDeDia(a) - numeroDeDia(b));

  function platos(gente) {
    return diasDe(gente).map((dia) => {
      const fila = { dia };
      COMIDAS.forEach(([c]) => {
        const n = new Map();
        gente.forEach((p) => { const plato = (p.dias[dia] || {})[c]; if (plato) n.set(plato, (n.get(plato) || 0) + 1); });
        fila[c] = [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"));
      });
      return fila;
    });
  }

  /* El buscador deja pedidos enteros; acá se afina a la persona. Si lo buscado
     no es de una persona sola (un correo, por ejemplo), sale todo el pedido. */
  function afinar(gente, palabras) {
    if (!palabras || !palabras.length) return gente;
    const texto = (p) => sinTildes([p.nombre, p.responsable, p.telefono].concat(p.alergias, p.sueltos, Object.values(p.dias).flatMap((d) => Object.values(d))).join(" "));
    // Primero por el nombre: el responsable se llama parecido a su familia.
    for (const f of [(p) => sinTildes(p.nombre), texto]) {
      const quedan = gente.filter((p) => { const t = f(p); return palabras.every((w) => t.includes(w)); });
      if (quedan.length) return quedan;
    }
    return gente;
  }

  function el(etiqueta, clase, texto) {
    const e = document.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  // Una tabla de días por comidas; `celda(día, comida)` llena cada td.
  function tabla(rotulo, dias, celda) {
    const t = el("table", "w-full text-xs sm:text-sm table-fixed");
    t.appendChild(el("caption", "sr-only", rotulo));
    const cab = el("tr", "text-left text-brand-600 dark:text-brand-300 border-b border-brand-200 dark:border-brand-700");
    ["Día"].concat(COMIDAS.map((c) => c[1])).forEach((n, i) => {
      const th = el("th", "py-2 pr-2 font-semibold" + (i ? "" : " w-14 sm:w-20"), n);
      th.scope = "col";
      cab.appendChild(th);
    });
    const thead = el("thead"); thead.appendChild(cab);
    const tbody = el("tbody");
    dias.forEach((dia) => {
      const tr = el("tr", "border-b border-brand-100 dark:border-brand-800 last:border-0 align-top");
      const th = el("th", "py-2 pr-2 text-left font-semibold text-brand-800 dark:text-white", dia);
      th.scope = "row";
      tr.appendChild(th);
      COMIDAS.forEach(([c]) => {
        const td = el("td", "py-2 pr-2 text-brand-700 dark:text-brand-200 break-words");
        celda(td, dia, c);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    t.append(thead, tbody);
    return t;
  }

  const TARJETA = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4";

  function ficha(p) {
    const art = el("article", TARJETA + " comidas-persona");
    art.appendChild(el("h4", "text-lg font-bold text-brand-800 dark:text-white break-words", p.nombre));
    art.appendChild(el("p", "text-sm text-brand-600 dark:text-brand-300 break-words",
      ["Pide: " + p.responsable, p.telefono && "Tel. " + p.telefono,
        p.total && `Total del pedido${p.enElPedido > 1 ? ` (${p.enElPedido} personas)` : ""}: ${colones(p.total)}`].filter(Boolean).join(" · ")));
    if (p.alergias.length) art.appendChild(el("p", "comidas-alergia mt-1 text-sm font-semibold text-red-700 dark:text-red-300 break-words", "⚠ Alergias o restricciones: " + p.alergias.join("; ")));
    const dias = diasDe([p]);
    if (dias.length) {
      const caja = el("div", "mt-2");
      caja.appendChild(tabla("Comidas de " + p.nombre, dias, (td, dia, c) => { td.textContent = p.dias[dia][c] || "—"; }));
      art.appendChild(caja);
    }
    p.sueltos.forEach((s) => art.appendChild(el("p", "mt-2 text-sm text-brand-700 dark:text-brand-200 break-words", s)));
    return art;
  }

  function pintar(caja, filas, palabras) {
    const gente = afinar(personas(filas), palabras);
    const titulo = (t) => el("h3", "text-lg font-bold text-brand-800 dark:text-white mb-3", t);

    const uno = el("section");
    uno.appendChild(titulo(plural(gente.length, "persona", "personas")));
    const rejilla = el("div", "grid gap-4 xl:grid-cols-2 items-start");
    gente.forEach((p) => rejilla.appendChild(ficha(p)));
    uno.appendChild(rejilla);

    const dos = el("section", "comidas-platos mt-8");
    dos.appendChild(titulo("Cuántos platos por día"));
    if (palabras && palabras.length) dos.appendChild(el("p", "text-sm text-brand-600 dark:text-brand-300 mb-3", "Cuenta solo a las personas que deja la búsqueda."));
    const porDia = platos(gente);
    const marco = el("div", TARJETA);
    marco.appendChild(tabla("Cuántos platos por día", porDia.map((d) => d.dia), (td, dia, c) => {
      const lineas = porDia.find((d) => d.dia === dia)[c];
      if (!lineas.length) { td.textContent = "—"; return; }
      td.appendChild(el("p", "font-semibold text-brand-800 dark:text-white", plural(lineas.reduce((s, l) => s + l[1], 0), "plato", "platos")));
      const ul = el("ul", "mt-1 space-y-1");
      lineas.forEach(([plato, n]) => ul.appendChild(el("li", "", n + " × " + plato)));
      td.appendChild(ul);
    }));
    dos.appendChild(marco);
    caja.replaceChildren(uno, dos);
  }

  // Una fila por persona y día, para filtrar u ordenar en Excel.
  function csv(filas) {
    const celda = (t) => '"' + String(t == null ? "" : t).replace(/"/g, '""') + '"';
    const out = [["Persona", "Día", "Desayuno", "Almuerzo", "Cena", "Alergias", "Quién hace el pedido", "Teléfono", "Otros"]];
    personas(filas).forEach((p) => {
      const dias = diasDe([p]);
      (dias.length ? dias : [""]).forEach((d) => out.push([p.nombre, d].concat(COMIDAS.map(([c]) => (p.dias[d] || {})[c] || ""),
        [p.alergias.join("; "), p.responsable, p.telefono, p.sueltos.join("; ")])));
    });
    return out.map((f) => f.map(celda).join(";")).join("\r\n");
  }

  raiz.FormularioComidas = { es, personas, platos, pintar, csv };
})(window);

/*! rev bfb5bbb0d2d82f9f */
