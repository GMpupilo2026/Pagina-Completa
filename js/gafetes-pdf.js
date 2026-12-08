/* Ajedrez Integral — el PDF de los gafetes, escrito a mano (gafetes.html).
 *
 * Es el formato que aprobó la imprenta después de que el primero no le sirvió
 * (ver «Creación de gafetes» en docs/decisiones/paneles.md):
 *
 *   - cada página mide EXACTO lo del gafete, sin marcas de corte;
 *   - el fondo es UNA imagen JPEG a 450 dpi (DCTDecode: los bytes del JPEG
 *     tal cual), puesta con un solo `Do`, sin máscaras, sin grupos ni formas
 *     anidadas: Illustrator la abre como una imagen y nada más;
 *   - las letras van como trazos rellenos (m, l, c, h, f): ninguna fuente
 *     incrustada que la imprenta tenga que tener o que se reemplace sola.
 *
 * Las páginas con el mismo fondo apuntan a la misma imagen: un PDF de 500
 * gafetes de un mismo país y tres roles lleva unas pocas imágenes, no 1000.
 * El contenido de cada página va comprimido (FlateDecode, CompressionStream).
 */
(function () {
  "use strict";

  const MM = 72 / 25.4;   // milímetros → puntos
  const num = (v) => (Math.round(v * 100) / 100).toString();

  async function comprimir(texto) {
    const flujo = new Blob([texto]).stream().pipeThrough(new CompressionStream("deflate"));
    return new Uint8Array(await new Response(flujo).arrayBuffer());
  }

  /* Los trazos de una cara (milímetros, y hacia abajo) en el lenguaje del PDF
     (puntos, y hacia arriba). Las curvas cuadráticas de las letras TrueType
     pasan a cúbicas, que es la única que el PDF conoce. */
  function trazos(textos, altoPt, dx, dy) {
    const ox = dx || 0, oy = dy || 0;   // dónde va la cara en la hoja (mm)
    const p = (x, y) => num((x + ox) * MM) + " " + num(altoPt - (y + oy) * MM);
    const partes = [];
    let colorActual = null;
    for (const t of textos) {
      if (t.color !== colorActual) {
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(t.color.slice(i, i + 2), 16) / 255);
        partes.push(`${num(r)} ${num(g)} ${num(b)} rg`);
        colorActual = t.color;
      }
      let x0 = 0, y0 = 0;
      const ops = [];
      for (const c of t.comandos) {
        if (c.type === "M") { ops.push(p(c.x, c.y) + " m"); x0 = c.x; y0 = c.y; }
        else if (c.type === "L") { ops.push(p(c.x, c.y) + " l"); x0 = c.x; y0 = c.y; }
        else if (c.type === "C") { ops.push(`${p(c.x1, c.y1)} ${p(c.x2, c.y2)} ${p(c.x, c.y)} c`); x0 = c.x; y0 = c.y; }
        else if (c.type === "Q") {
          const ax = x0 + (2 / 3) * (c.x1 - x0), ay = y0 + (2 / 3) * (c.y1 - y0);
          const bx = c.x + (2 / 3) * (c.x1 - c.x), by = c.y + (2 / 3) * (c.y1 - c.y);
          ops.push(`${p(ax, ay)} ${p(bx, by)} ${p(c.x, c.y)} c`); x0 = c.x; y0 = c.y;
        } else if (c.type === "Z") ops.push("h");
      }
      if (ops.length) partes.push(ops.join("\n") + "\nf");
    }
    return partes.join("\n");
  }

  /* Arma el PDF de a poco. `agregar` recibe una página: el JPEG de su fondo
     (con su clave, para no repetirlo), sus medidas y sus textos. */
  function nuevo(anchoMm, altoMm, titulo) {
    const W = anchoMm * MM, H = altoMm * MM;
    const objetos = [];                     // índice → Uint8Array del objeto
    const imagenes = new Map();             // clave del fondo → número de objeto
    const paginas = [];
    const enc = new TextEncoder();
    const reservar = () => { objetos.push(null); return objetos.length; };
    const poner = (n, cuerpo, flujo) => {
      const cab = enc.encode(`${n} 0 obj\n${cuerpo}\n`);
      if (!flujo) { objetos[n - 1] = concatenar([cab, enc.encode("endobj\n")]); return; }
      objetos[n - 1] = concatenar([cab, enc.encode("stream\n"), flujo, enc.encode("\nendstream\nendobj\n")]);
    };
    const catalogo = reservar(), arbol = reservar(), info = reservar();

    async function agregar(pagina) {
      let im = imagenes.get(pagina.clave);
      if (!im) {
        im = reservar();
        poner(im, `<< /Type /XObject /Subtype /Image /Width ${pagina.anchoPx} /Height ${pagina.altoPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pagina.jpeg.length} >>`, pagina.jpeg);
        imagenes.set(pagina.clave, im);
      }
      const contenido = `q ${num(W)} 0 0 ${num(H)} 0 0 cm /F Do Q\n` + trazos(pagina.textos, H);
      const flujo = await comprimir(contenido);
      const c = reservar();
      poner(c, `<< /Length ${flujo.length} /Filter /FlateDecode >>`, flujo);
      const pg = reservar();
      const caja = `[0 0 ${num(W)} ${num(H)}]`;
      poner(pg, `<< /Type /Page /Parent ${arbol} 0 R /MediaBox ${caja} /TrimBox ${caja} /Resources << /XObject << /F ${im} 0 R >> >> /Contents ${c} 0 R >>`);
      paginas.push(pg);
    }

    /* Una hoja con varias caras (la hoja carta para imprimir en casa): cada
       cara con su fondo y sus letras en su lugar (`x`, `y`, `w`, `h` en mm,
       desde arriba a la izquierda), y las marcas de corte como líneas finas
       (`lineas`: [x1, y1, x2, y2] en mm). Los fondos iguales se comparten
       igual que en las páginas sueltas. */
    async function agregarHoja(caras, lineas, finas, sangrado) {
      const recursos = [];
      const partes = [];
      for (const [k, cara] of caras.entries()) {
        let im = imagenes.get(cara.clave);
        if (!im) {
          im = reservar();
          poner(im, `<< /Type /XObject /Subtype /Image /Width ${cara.anchoPx} /Height ${cara.altoPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${cara.jpeg.length} >>`, cara.jpeg);
          imagenes.set(cara.clave, im);
        }
        recursos.push(`/F${k} ${im} 0 R`);
        // El sangrado: las franjas que tocan el borde (`cara.bordes`) se
        // prolongan `sangrado` mm hacia afuera, en la calle, debajo de la cara.
        if (sangrado > 0) for (const b of cara.bordes || []) {
          const rgb = /^#([0-9a-f]{6})$/i.exec(b.color || "");
          if (!rgb) continue;
          const n = parseInt(rgb[1], 16), col = [n >> 16, (n >> 8) & 255, n & 255].map((v) => num(v / 255)).join(" ");
          const arriba = b.y <= 0.01, abajo = b.y + b.h >= cara.h - 0.01;
          const ya = cara.y + b.y - (arriba ? sangrado : 0), yb = cara.y + b.y + b.h + (abajo ? sangrado : 0);
          const xa = cara.x - sangrado, xb = cara.x + cara.w + sangrado;
          partes.push(`${col} rg ${num(xa * MM)} ${num(H - yb * MM)} ${num((xb - xa) * MM)} ${num((yb - ya) * MM)} re f`);
        }
        partes.push(`q ${num(cara.w * MM)} 0 0 ${num(cara.h * MM)} ${num(cara.x * MM)} ${num(H - (cara.y + cara.h) * MM)} cm /F${k} Do Q`);
        const t = trazos(cara.textos, H, cara.x, cara.y);
        if (t) partes.push(t);
      }
      if (lineas && lineas.length) {
        // Las de lado a lado (`finas`), en gris y más delgadas: pasan sobre el corte.
        partes.push(finas ? "0.5 0.5 0.5 RG 0.3 w" : "0 0 0 RG 0.25 w");
        for (const [x1, y1, x2, y2] of lineas) partes.push(`${num(x1 * MM)} ${num(H - y1 * MM)} m ${num(x2 * MM)} ${num(H - y2 * MM)} l S`);
      }
      const flujo = await comprimir(partes.join("\n"));
      const c = reservar();
      poner(c, `<< /Length ${flujo.length} /Filter /FlateDecode >>`, flujo);
      const pg = reservar();
      const caja = `[0 0 ${num(W)} ${num(H)}]`;
      poner(pg, `<< /Type /Page /Parent ${arbol} 0 R /MediaBox ${caja} /Resources << /XObject << ${recursos.join(" ")} >> >> /Contents ${c} 0 R >>`);
      paginas.push(pg);
    }

    function cerrar() {
      poner(catalogo, `<< /Type /Catalog /Pages ${arbol} 0 R >>`);
      poner(arbol, `<< /Type /Pages /Kids [${paginas.map((p) => p + " 0 R").join(" ")}] /Count ${paginas.length} >>`);
      poner(info, `<< /Title ${cadena(titulo || "Gafetes")} /Producer (Ajedrez Integral - Creacion de gafetes) >>`);
      const partes = [enc.encode("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")];
      let pos = partes[0].length;
      const desde = [];
      for (const o of objetos) { desde.push(pos); partes.push(o); pos += o.length; }
      let xref = `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
      for (const d of desde) xref += String(d).padStart(10, "0") + " 00000 n \n";
      xref += `trailer\n<< /Size ${objetos.length + 1} /Root ${catalogo} 0 R /Info ${info} 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
      partes.push(enc.encode(xref));
      return concatenar(partes);
    }

    return { agregar, agregarHoja, cerrar, cuantasImagenes: () => imagenes.size, cuantasPaginas: () => paginas.length };
  }

  // Un texto del PDF entre paréntesis, en UTF-16 para que no se coma las tildes.
  function cadena(t) {
    let hex = "FEFF";
    for (const ch of String(t)) {
      const c = ch.codePointAt(0);
      if (c > 0xffff) continue;
      hex += c.toString(16).padStart(4, "0").toUpperCase();
    }
    return "<" + hex + ">";
  }

  function concatenar(partes) {
    const total = partes.reduce((a, p) => a + p.length, 0);
    const out = new Uint8Array(total);
    let i = 0;
    for (const p of partes) { out.set(p, i); i += p.length; }
    return out;
  }

  /* La hoja carta para imprimir en casa (pedido del dueño para la Brother
     T530): cuántos gafetes caben derechos con 5 mm de margen (lo que una
     impresora de casa no alcanza a imprimir), pegados entre sí (cada corte
     sirve para dos) y centrados. Los dorsos van en ESPEJO por columnas: al
     imprimir por ambos lados volteando por el borde largo, la columna de la
     izquierda del frente queda a la derecha del dorso. `dorsoX`/`dorsoY`
     corren los dorsos (mm) por si la impresora no calza exacto. Las marcas
     de corte van en los márgenes del frente, nunca encima de un gafete. */
  const CARTA_V = { w: 215.9, h: 279.4 }, MARGEN_CASA = 5;
  function hojaCarta(d) {
    const w = d.tamano.ancho, h = d.tamano.alto;
    // `salida.horizontal`: la hoja acostada (27,94 × 21,59). Los dorsos van en
    // espejo igual (columna al revés): se imprime volteando por el borde CORTO.
    const CARTA = d.salida.horizontal ? { w: CARTA_V.h, h: CARTA_V.w } : CARTA_V;
    // `salida.calle`: los mm de papel entre gafete y gafete. Sin calle, los
    // gafetes van pegados y un solo corte separa dos; con calle, cada uno
    // tiene sus cuatro cortes y las franjas del borde se prolongan media
    // calle (el sangrado): así, si la impresora corre el dorso, el corte cae
    // todavía sobre el color y no deja una raya blanca (lo pidió el dueño:
    // en la Brother de la Eliminatoria PZ las franjas de atrás no coincidían).
    const g = Math.max(0, Number(d.salida.calle) || 0);
    const cuantos = (lado, total) => { let n = 0; while ((n + 1) * lado + n * g <= total - 2 * MARGEN_CASA) n++; return n; };
    const cols = cuantos(w, CARTA.w), filas = cuantos(h, CARTA.h);
    if (cols < 1 || filas < 1) return null;
    const pasoX = w + g, pasoY = h + g;
    const x0 = (CARTA.w - (cols * pasoX - g)) / 2, y0 = (CARTA.h - (filas * pasoY - g)) / 2;
    const x1 = CARTA.w - x0, y1 = CARTA.h - y0;
    const dx = Number(d.salida.dorsoX) || 0, dy = Number(d.salida.dorsoY) || 0;
    // Los bordes de corte: sin calle, uno entre cada par; con calle, dos.
    const bordes = (n, ini, lado) => {
      const l = [ini];
      for (let i = 0; i < n; i++) { const fin = ini + i * (lado + g) + lado; l.push(fin); if (g && i < n - 1) l.push(fin + g); }
      return l;
    };
    const xs = bordes(cols, x0, w), ys = bordes(filas, y0, h);
    const marcas = [];
    xs.forEach((x) => marcas.push([x, 3, x, y0 - 2], [x, y1 + 2, x, CARTA.h - 3]));
    ys.forEach((y) => marcas.push([3, y, x0 - 2, y], [x1 + 2, y, CARTA.w - 3, y]));
    // `salida.cortesCompletos`: las líneas de corte de lado a lado de la hoja,
    // en las dos caras, una por cada borde de cada gafete (para cortar con
    // guillotina; lo pidió el dueño). Van justo sobre el corte, en gris fino:
    // lo que queda en el borde casi no se ve. Las del dorso se corren con el
    // dorso (el ajuste en mm), para seguir encima de su corte.
    const completas = !!d.salida.cortesCompletos;
    const lineas = (ox, oy) => [
      ...xs.map((x) => [x + ox, 2, x + ox, CARTA.h - 2]),
      ...ys.map((y) => [2, y + oy, CARTA.w - 2, y + oy]),
    ];
    return {
      hoja: CARTA, cols, filas, porHoja: cols * filas, completas, sangrado: g / 2,
      marcas: completas ? lineas(0, 0) : marcas,
      marcasDorso: completas ? lineas(dx, dy) : [],
      frente: (k) => ({ x: x0 + (k % cols) * pasoX, y: y0 + Math.floor(k / cols) * pasoY, w, h }),
      dorso: (k) => ({ x: x0 + (cols - 1 - (k % cols)) * pasoX + dx, y: y0 + Math.floor(k / cols) * pasoY + dy, w, h }),
    };
  }

  window.GafetesPdf = { nuevo, hojaCarta, _trazos: trazos };
})();

/*! rev bfb5bbb0d2d82f9f */
