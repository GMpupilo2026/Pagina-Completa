/* Los gráficos de las respuestas de un formulario (formularios.html).
 *
 * La pestaña «Resumen» (y el gráfico de «Por pregunta»): una tarjeta por
 * pregunta que se puede contar, como en Google Forms. Las de una sola
 * respuesta van en pastel con su leyenda y el porcentaje dentro de cada
 * porción grande; «Varias opciones» también, si nadie marcó más de una (si
 * alguien marcó dos, barras: un pastel diría que suman el todo). El dato
 * va siempre escrito (cuántos y qué porcentaje): el dibujo es de adorno, así
 * que el color nunca carga la información solo, y el lector de pantalla lee
 * cada fila como texto.
 *
 * Qué preguntas tienen gráfico:
 *   - «Una opción», «Varias opciones» y «Sí o no», siempre.
 *   - Un texto corto cuando las respuestas se repiten (a lo sumo
 *     MAX_DISTINTAS valores distintos y alguno dicho por dos o más): así sale
 *     «Dirección regional» si la gente escribió lo mismo, y no salen nombres,
 *     cédulas ni placas, que son todos distintos. Se agrupa sin tildes ni
 *     mayúsculas, y la fila lleva la forma más escrita.
 *   Nada de fechas, correos, teléfonos, párrafos, números ni archivos.
 *
 * Se cuenta sobre las filas que se le pasan: en la página, las que deja el
 * buscador, así que buscar «Cartago» enseña los gráficos de esa gente.
 *
 *   FormularioResumen.contar(campos, filas) → [{ campo, total, sinContestar, opciones: [{ nombre, n }] }]
 *   FormularioResumen.pintar(caja, campos, filas)
 *   FormularioResumen.imagenDe(tarjeta, resultado) → Promise<Blob> (el PNG del botón «Copiar gráfico»)
 */
(function (raiz) {
  "use strict";

  const MAX_DISTINTAS = 12;
  const TIPOS_TEXTO = ["texto"];
  const numero = new Intl.NumberFormat("es-CR");

  const sinTildes = (t) => String(t == null ? "" : t).normalize("NFD")
    .replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

  // Cada respuesta como una lista de opciones (vacía si no contestó).
  function elegidas(c, v) {
    if (v === null || v === undefined || v === "") return [];
    if (c.tipo === "si_no") return v === true ? ["Sí"] : v === false ? ["No"] : [];
    if (Array.isArray(v)) return v.map(String).filter((x) => x.trim());
    return String(v).trim() ? [String(v).trim()] : [];
  }

  function contarCampo(c, filas) {
    const grupos = new Map();   // clave sin tildes → { n, formas: Map(texto → n) }
    let contestaron = 0, masDeUna = false;
    filas.forEach((r) => {
      const lista = elegidas(c, (r.respuestas || {})[c.id]);
      if (!lista.length) return;
      contestaron += 1;
      if (new Set(lista.map(sinTildes)).size > 1) masDeUna = true;
      new Set(lista).forEach((t) => {
        const clave = sinTildes(t);
        const g = grupos.get(clave) || { n: 0, formas: new Map() };
        g.n += 1;
        g.formas.set(t, (g.formas.get(t) || 0) + 1);
        grupos.set(clave, g);
      });
    });

    // El orden: el de las opciones del formulario (Sí antes que No); lo que no
    // está entre ellas, de más a menos.
    const fijas = c.tipo === "si_no" ? ["Sí", "No"] : (c.tipo === "opcion" || c.tipo === "varias") ? (c.opciones || []) : [];
    const opciones = fijas.map((o) => {
      const g = grupos.get(sinTildes(o));
      grupos.delete(sinTildes(o));
      return { nombre: o, n: g ? g.n : 0 };
    });
    const resto = [...grupos.values()].map((g) => ({
      nombre: [...g.formas.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"))[0][0],
      n: g.n,
    })).sort((a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre, "es"));

    return { campo: c, total: filas.length, contestaron, sinContestar: filas.length - contestaron, masDeUna, opciones: opciones.concat(resto) };
  }

  function seCuenta(c, filas) {
    if (c.tipo === "opcion" || c.tipo === "varias" || c.tipo === "si_no") return true;
    if (!TIPOS_TEXTO.includes(c.tipo)) return false;
    const r = contarCampo(c, filas);
    return r.opciones.length > 0 && r.opciones.length <= MAX_DISTINTAS && r.opciones.some((o) => o.n >= 2);
  }

  function contar(campos, filas) {
    return (campos || []).filter((c) => c && c.id && seCuenta(c, filas)).map((c) => contarCampo(c, filas));
  }

  const porcentaje = (n, de) => (de ? Math.round(n / de * 100) : 0) + " %";

  const SVG = "http://www.w3.org/2000/svg";
  const MAX_PORCIONES = 8;   // los ocho colores de css/styles.css (--serie-1…8)

  // Más de ocho porciones: las siete mayores y el resto junto en «Otras».
  // Nunca se inventa un noveno color.
  function porciones(opciones) {
    const conDatos = opciones.filter((o) => o.n > 0);
    if (conDatos.length <= MAX_PORCIONES) return conDatos;
    const orden = conDatos.slice().sort((a, b) => b.n - a.n);
    const otras = orden.slice(MAX_PORCIONES - 1);
    return orden.slice(0, MAX_PORCIONES - 1).concat([{ nombre: `Otras (${otras.length})`, n: otras.reduce((t, o) => t + o.n, 0) }]);
  }

  // Un gráfico de pastel, como el de Google Forms. Cada porción lleva su
  // <title> (el globito al pasar el mouse); el dato escrito está en la leyenda.
  function pastel(partes, total) {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "-1.05 -1.05 2.1 2.1");
    svg.setAttribute("class", "resumen-pastel w-36 h-36 shrink-0");
    svg.setAttribute("aria-hidden", "true");
    let angulo = -Math.PI / 2;
    partes.forEach((o, i) => {
      const fraccion = o.n / total;
      let el;
      if (fraccion >= 0.9999) {
        el = document.createElementNS(SVG, "circle");
        el.setAttribute("r", "1");
      } else {
        const fin = angulo + fraccion * 2 * Math.PI;
        const x1 = Math.cos(angulo), y1 = Math.sin(angulo), x2 = Math.cos(fin), y2 = Math.sin(fin);
        el = document.createElementNS(SVG, "path");
        el.setAttribute("d", `M0 0 L${x1.toFixed(4)} ${y1.toFixed(4)} A1 1 0 ${fraccion > 0.5 ? 1 : 0} 1 ${x2.toFixed(4)} ${y2.toFixed(4)} Z`);
        angulo = fin;
      }
      el.setAttribute("class", "resumen-porcion");
      el.style.fill = `var(--serie-${i + 1})`;
      // El hueco de 2 px entre porciones, del color de la tarjeta.
      el.style.stroke = "var(--serie-hueco)";
      el.style.strokeWidth = "0.03";
      el.style.strokeLinejoin = "round";
      const t = document.createElementNS(SVG, "title");
      t.textContent = `${o.nombre}: ${numero.format(o.n)} (${porcentaje(o.n, total)})`;
      el.appendChild(t);
      svg.appendChild(el);
      if (fraccion >= MIN_ROTULO) {
        const medio = angulo - (fraccion >= 0.9999 ? 0 : fraccion * Math.PI);
        const rr = fraccion >= 0.9999 ? 0 : 0.6;
        const rot = document.createElementNS(SVG, "text");
        rot.setAttribute("class", "resumen-rotulo");
        rot.setAttribute("x", (Math.cos(medio) * rr).toFixed(3));
        rot.setAttribute("y", (Math.sin(medio) * rr).toFixed(3));
        rot.setAttribute("text-anchor", "middle");
        rot.setAttribute("dominant-baseline", "central");
        // 0,28 del viewBox de 2,1 en un pastel de 144 px: unos 19 px.
        rot.setAttribute("font-size", "0.28");
        rot.setAttribute("font-weight", "700");
        rot.setAttribute("visibility", "hidden");
        rot.textContent = porcentaje(o.n, total);
        svg.appendChild(rot);
      }
    });
    return svg;
  }

  /* Pastel cuando las porciones suman el todo: toda pregunta de una sola
     respuesta, y también una de «Varias opciones» en la que NADIE marcó más de
     una (pasa mucho: «Sí» y «No» armados como varias opciones). Si alguien
     marcó dos, barras: un pastel diría que suman el todo y no suman. */
  const enPastel = (res) => res.contestaron > 0 && (res.campo.tipo !== "varias" || !res.masDeUna);

  /* El porcentaje escrito dentro de cada porción grande, como en Google Forms
     (el «92 %»). Va en blanco o en tinta oscura, el que más contraste dé
     contra el color REAL de la porción. Es texto grande y en negrita (~19 px
     en la página, 20 en la imagen), así que WCAG AA pide 3:1; si no llega,
     se queda sin rótulo (el dato igual está en la leyenda). Las porciones de
     menos del 15 % no lo llevan: el número no cabe adentro. */
  const MIN_ROTULO = 0.15;
  const MIN_CONTRASTE_ROTULO = 3;
  const TINTA_OSCURA = "#0b1726";
  function rgbDe(color) {
    const m = String(color).match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
    if (m) return [+m[1], +m[2], +m[3]];
    const h = String(color).replace("#", "");
    if (/^[0-9a-f]{6}$/i.test(h)) return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    return null;
  }
  function luminancia([r, g, b]) {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function contraste(a, b) {
    const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  }
  function tintaSobre(color) {
    const rgb = rgbDe(color);
    if (!rgb) return null;
    const opciones = [["#ffffff", contraste(rgb, [255, 255, 255])], [TINTA_OSCURA, contraste(rgb, rgbDe(TINTA_OSCURA))]].sort((a, b) => b[1] - a[1]);
    return opciones[0][1] >= MIN_CONTRASTE_ROTULO ? opciones[0][0] : null;
  }
  // Se corre ya puesto en la página: el color de cada porción sale de su CSS.
  function rotularPorciones(raizEl) {
    raizEl.querySelectorAll(".resumen-rotulo").forEach((t) => {
      const porcion = t.previousElementSibling;
      const tinta = porcion ? tintaSobre(getComputedStyle(porcion).fill) : null;
      if (tinta) { t.style.fill = tinta; t.removeAttribute("visibility"); } else t.setAttribute("visibility", "hidden");
    });
  }

  function encabezado(art, res) {
    const fila = document.createElement("div");
    fila.className = "flex items-start justify-between gap-2 mb-1";
    const h = document.createElement("h3");
    h.className = "text-sm font-semibold text-brand-800 dark:text-white";
    h.textContent = res.campo.etiqueta;
    const copiar = document.createElement("button");
    copiar.type = "button";
    copiar.className = "resumen-copiar shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-200 hover:text-brand-800 dark:hover:text-white px-2 py-1 -mt-1 -mr-1 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    copiar.innerHTML = '<span aria-hidden="true">📋</span> Copiar gráfico';
    copiar.setAttribute("aria-label", "Copiar el gráfico de «" + res.campo.etiqueta + "» como imagen");
    copiar.addEventListener("click", () => copiarGrafico(art, res, copiar));
    fila.append(h, copiar);
    const sub = document.createElement("p");
    sub.className = "text-xs text-brand-500 dark:text-brand-300 mb-3";
    sub.textContent = `${numero.format(res.contestaron)} de ${numero.format(res.total)} contestaron`
      + (res.campo.tipo === "varias" && !enPastel(res) ? " · se podía marcar más de una" : "");
    art.append(fila, sub);
  }

  function filaDeDato(o, res) {
    const fila = document.createElement("div");
    fila.className = "flex items-baseline justify-between gap-3 text-sm";
    const nombre = document.createElement("span");
    nombre.className = "resumen-nombre text-brand-700 dark:text-brand-200 break-words min-w-0";
    nombre.textContent = o.nombre;
    const dato = document.createElement("span");
    dato.className = "resumen-dato text-brand-800 dark:text-white font-semibold whitespace-nowrap tabular-nums";
    // El porcentaje es sobre quienes contestaron esa pregunta.
    dato.textContent = `${numero.format(o.n)} · ${porcentaje(o.n, res.contestaron)}`;
    fila.append(nombre, dato);
    return fila;
  }

  /* Una opción sola («Varias opciones») se dibuja con barras: las porciones
     de un pastel suman el todo, y ahí una persona cuenta en varias. Las demás,
     con pastel y su leyenda. */
  function tarjeta(res) {
    const art = document.createElement("article");
    art.className = "bg-white dark:bg-brand-900 rounded-2xl shadow-md p-4 resumen-tarjeta";
    encabezado(art, res);

    const usarPastel = enPastel(res);
    if (usarPastel) {
      const partes = porciones(res.opciones);
      const caja = document.createElement("div");
      caja.className = "flex flex-wrap items-center gap-4";
      caja.appendChild(pastel(partes, res.contestaron));
      const leyenda = document.createElement("ul");
      leyenda.className = "resumen-leyenda space-y-1.5 flex-1 min-w-[10rem]";
      partes.forEach((o, i) => {
        const li = document.createElement("li");
        li.className = "resumen-fila flex items-baseline gap-2";
        const muestra = document.createElement("span");
        muestra.className = "resumen-muestra inline-block w-3 h-3 rounded-full shrink-0 translate-y-0.5";
        muestra.style.background = `var(--serie-${i + 1})`;
        muestra.setAttribute("aria-hidden", "true");
        const f = filaDeDato(o, res);
        f.classList.add("flex-1", "min-w-0");
        li.append(muestra, f);
        leyenda.appendChild(li);
      });
      // Las opciones que nadie eligió se dicen, sin porción.
      const nadie = res.opciones.filter((o) => o.n === 0);
      caja.appendChild(leyenda);
      art.appendChild(caja);
      if (nadie.length) {
        const p = document.createElement("p");
        p.className = "text-xs text-brand-500 dark:text-brand-300 mt-3";
        p.textContent = "Nadie eligió: " + nadie.map((o) => o.nombre).join(", ") + ".";
        art.appendChild(p);
      }
    } else {
      const lista = document.createElement("ul");
      lista.className = "space-y-2";
      const max = Math.max(1, ...res.opciones.map((o) => o.n));
      res.opciones.forEach((o) => {
        const li = document.createElement("li");
        li.className = "resumen-fila";
        const pista = document.createElement("div");
        pista.className = "h-2.5 mt-1 rounded-full bg-brand-100 dark:bg-brand-800 overflow-hidden";
        pista.setAttribute("aria-hidden", "true");
        const barra = document.createElement("div");
        barra.className = "resumen-barra h-full rounded-full bg-brand-600 dark:bg-accent-400";
        barra.style.width = (o.n / max * 100) + "%";
        pista.appendChild(barra);
        li.append(filaDeDato(o, res), pista);
        lista.appendChild(li);
      });
      art.appendChild(lista);
    }

    if (res.sinContestar && res.contestaron) {
      const nota = document.createElement("p");
      nota.className = "text-xs text-brand-500 dark:text-brand-300 mt-3";
      nota.textContent = `${numero.format(res.sinContestar)} la dejaron en blanco.`;
      art.appendChild(nota);
    }
    return art;
  }

  /* ------------------------------------------------ copiar el gráfico
     El botón «Copiar gráfico» (como el de Google Forms) dibuja la tarjeta en
     un <canvas>: título, cuántos contestaron, el pastel o las barras, la
     leyenda con cuántos y el porcentaje, y las notas. Los colores se leen de
     la tarjeta tal como se ve (claro u oscuro, y el tema de la plataforma):
     una sola copia de la paleta, la de css/styles.css. Lleva la marca de agua
     de Ajedrez Integral (TablaImagen.marcar, la de las tablas que se bajan),
     como todo documento que sale del sitio. Se copia como PNG; si el
     navegador no deja copiar imágenes, se baja el archivo. */
  const ANCHO_IMAGEN = 720;

  function colorDe(el, prop) { return getComputedStyle(el)[prop]; }

  function cortarTexto(ctx, texto, ancho) {
    let t = String(texto);
    if (ctx.measureText(t).width <= ancho) return t;
    while (t.length > 1 && ctx.measureText(t + "…").width > ancho) t = t.slice(0, -1);
    return t + "…";
  }

  function renglonesDe(ctx, texto, ancho) {
    const palabras = String(texto).split(/\s+/);
    const lineas = [];
    let actual = "";
    palabras.forEach((p) => {
      const prueba = actual ? actual + " " + p : p;
      if (ctx.measureText(prueba).width > ancho && actual) { lineas.push(actual); actual = p; } else actual = prueba;
    });
    if (actual) lineas.push(actual);
    return lineas.map((l) => cortarTexto(ctx, l, ancho));
  }

  /* Dibuja (o, con ctx de medir, solo mide) y devuelve el alto. */
  function dibujar(ctx, art, res, dibujarDeVerdad) {
    const letra = getComputedStyle(art).fontFamily || "system-ui, sans-serif";
    const h3 = art.querySelector("h3");
    const sub = art.querySelector("p");
    const c = {
      fondo: colorDe(art, "backgroundColor"),
      titulo: colorDe(h3, "color"),
      secundario: colorDe(sub, "color"),
      texto: art.querySelector(".resumen-nombre") ? colorDe(art.querySelector(".resumen-nombre"), "color") : colorDe(h3, "color"),
      dato: art.querySelector(".resumen-dato") ? colorDe(art.querySelector(".resumen-dato"), "color") : colorDe(h3, "color"),
      pista: art.querySelector(".resumen-barra") ? colorDe(art.querySelector(".resumen-barra").parentElement, "backgroundColor") : "",
      barra: art.querySelector(".resumen-barra") ? colorDe(art.querySelector(".resumen-barra"), "backgroundColor") : "",
    };
    const series = [...art.querySelectorAll(".resumen-porcion")].map((p) => colorDe(p, "fill"));
    const pad = 32, ancho = ANCHO_IMAGEN - pad * 2;
    let y = pad;
    const t = (texto, x, yy, opc) => {
      if (!dibujarDeVerdad) return;
      ctx.font = opc.font; ctx.fillStyle = opc.color; ctx.textAlign = opc.align || "left";
      ctx.fillText(texto, x, yy);
    };
    if (dibujarDeVerdad) { ctx.fillStyle = c.fondo; ctx.fillRect(0, 0, ANCHO_IMAGEN, ctx.canvas.height); }
    ctx.textBaseline = "middle";

    ctx.font = `600 22px ${letra}`;
    renglonesDe(ctx, res.campo.etiqueta, ancho).forEach((l) => { y += 14; t(l, pad, y, { font: `600 22px ${letra}`, color: c.titulo }); y += 16; });
    y += 6;
    const subTexto = `${numero.format(res.contestaron)} de ${numero.format(res.total)} contestaron` + (res.campo.tipo === "varias" && !enPastel(res) ? " · se podía marcar más de una" : "");
    t(subTexto, pad, y + 8, { font: `14px ${letra}`, color: c.secundario });
    y += 32;

    const valor = (o) => `${numero.format(o.n)} · ${porcentaje(o.n, res.contestaron)}`;
    if (enPastel(res)) {
      const partes = porciones(res.opciones);
      const r = 110, cx = pad + r, filaAlto = 32;
      const altoLeyenda = partes.length * filaAlto;
      const alto = Math.max(r * 2, altoLeyenda);
      const cy = y + alto / 2;
      if (dibujarDeVerdad) {
        let a = -Math.PI / 2;
        partes.forEach((o, i) => {
          const f = o.n / res.contestaron;
          ctx.beginPath();
          if (f >= 0.9999) ctx.arc(cx, cy, r, 0, Math.PI * 2);
          else { ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, a, a + f * Math.PI * 2); ctx.closePath(); }
          a += f * Math.PI * 2;
          ctx.fillStyle = series[i] || c.barra;
          ctx.fill();
          ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.strokeStyle = c.fondo; ctx.stroke();
        });
        // Los porcentajes dentro de las porciones grandes, como en la página.
        a = -Math.PI / 2;
        partes.forEach((o, i) => {
          const f = o.n / res.contestaron;
          const medio = a + f * Math.PI;
          a += f * Math.PI * 2;
          const tinta = f >= MIN_ROTULO ? tintaSobre(series[i] || c.barra) : null;
          if (!tinta) return;
          const rr = f >= 0.9999 ? 0 : r * 0.6;
          ctx.font = `700 20px ${letra}`; ctx.fillStyle = tinta; ctx.textAlign = "center";
          ctx.fillText(porcentaje(o.n, res.contestaron), cx + Math.cos(medio) * rr, cy + Math.sin(medio) * rr);
        });
      }
      const lx = pad + r * 2 + 36, ly0 = y + (alto - altoLeyenda) / 2;
      partes.forEach((o, i) => {
        const yy = ly0 + i * filaAlto + filaAlto / 2;
        if (dibujarDeVerdad) { ctx.beginPath(); ctx.arc(lx + 7, yy, 7, 0, Math.PI * 2); ctx.fillStyle = series[i] || c.barra; ctx.fill(); }
        ctx.font = `600 16px ${letra}`;
        const v = valor(o), anchoValor = ctx.measureText(v).width;
        t(v, ANCHO_IMAGEN - pad, yy, { font: `600 16px ${letra}`, color: c.dato, align: "right" });
        ctx.font = `16px ${letra}`;
        t(cortarTexto(ctx, o.nombre, ANCHO_IMAGEN - pad - anchoValor - 16 - (lx + 24)), lx + 24, yy, { font: `16px ${letra}`, color: c.texto });
      });
      y += alto + 16;
      const nadie = res.opciones.filter((o) => o.n === 0);
      if (nadie.length) {
        ctx.font = `13px ${letra}`;
        renglonesDe(ctx, "Nadie eligió: " + nadie.map((o) => o.nombre).join(", ") + ".", ancho).forEach((l) => { y += 10; t(l, pad, y, { font: `13px ${letra}`, color: c.secundario }); y += 10; });
        y += 4;
      }
    } else {
      const max = Math.max(1, ...res.opciones.map((o) => o.n));
      res.opciones.forEach((o) => {
        ctx.font = `600 16px ${letra}`;
        const v = valor(o), anchoValor = ctx.measureText(v).width;
        t(v, ANCHO_IMAGEN - pad, y + 10, { font: `600 16px ${letra}`, color: c.dato, align: "right" });
        ctx.font = `16px ${letra}`;
        t(cortarTexto(ctx, o.nombre, ancho - anchoValor - 16), pad, y + 10, { font: `16px ${letra}`, color: c.texto });
        if (dibujarDeVerdad) {
          ctx.fillStyle = c.pista; redondo(ctx, pad, y + 26, ancho, 10); ctx.fill();
          if (o.n) { ctx.fillStyle = c.barra; redondo(ctx, pad, y + 26, Math.max(10, ancho * o.n / max), 10); ctx.fill(); }
        }
        y += 50;
      });
    }
    if (res.sinContestar && res.contestaron) {
      t(`${numero.format(res.sinContestar)} la dejaron en blanco.`, pad, y + 10, { font: `13px ${letra}`, color: c.secundario });
      y += 24;
    }
    y += 8;
    t("Ajedrez Integral", ANCHO_IMAGEN - pad, y + 8, { font: `12px ${letra}`, color: c.secundario, align: "right" });
    return y + 16 + pad;
  }

  function redondo(ctx, x, y, w, h) {
    const r = Math.min(h / 2, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  async function imagenDe(art, res) {
    const medir = document.createElement("canvas").getContext("2d");
    const alto = Math.ceil(dibujar(medir, art, res, false));
    const lienzo = document.createElement("canvas");
    const escala = 2;   // nítida en una pantalla buena y al pegarla en un documento
    lienzo.width = ANCHO_IMAGEN * escala; lienzo.height = alto * escala;
    const ctx = lienzo.getContext("2d");
    ctx.scale(escala, escala);
    dibujar(ctx, art, res, true);
    if (raiz.TablaImagen) { try { await raiz.TablaImagen.marcar(lienzo); } catch (e) { /* sin la marca, la imagen igual */ } }
    return new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error("No se pudo armar la imagen."))), "image/png"));
  }

  const nombreArchivo = (res) => "grafico-" + (String(res.campo.etiqueta).normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "pregunta") + ".png";

  function avisar(texto, tipo) {
    if (raiz.Avisos) raiz.Avisos.avisar(texto, { tipo });
  }

  async function copiarGrafico(art, res, boton) {
    boton.disabled = true;
    // La promesa va directo al ClipboardItem: Safari exige que la copia se
    // pida en el mismo clic, antes de esperar a que se dibuje.
    const blob = imagenDe(art, res);
    try {
      if (!navigator.clipboard || !navigator.clipboard.write || typeof ClipboardItem === "undefined") throw new Error("sin portapapeles de imágenes");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      avisar("Gráfico copiado. Pégalo donde lo necesites (Ctrl+V).", "ok");
    } catch (e) {
      // El navegador no deja copiar imágenes (o no dio permiso): se baja.
      try {
        const url = URL.createObjectURL(await blob);
        const a = document.createElement("a");
        a.href = url; a.download = nombreArchivo(res);
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        avisar("Este navegador no deja copiar imágenes: el gráfico se bajó como archivo.", "ok");
      } catch (e2) {
        avisar("No se pudo copiar el gráfico: " + (e2 && e2.message ? e2.message : e2), "error");
      }
    } finally {
      boton.disabled = false;
    }
  }

  function pintar(caja, campos, filas) {
    const resultados = filas.length ? contar(campos, filas) : [];
    caja.replaceChildren(...resultados.map(tarjeta));
    // Los rótulos miden el color real de cada porción, que solo existe ya en
    // la página: «Por pregunta» pinta en una caja suelta y la pone después.
    if (caja.isConnected) rotularPorciones(caja); else queueMicrotask(() => rotularPorciones(caja));
    caja.hidden = !resultados.length;
    return resultados.length;
  }

  const api = { contar, pintar, imagenDe, MAX_DISTINTAS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.FormularioResumen = api;
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
