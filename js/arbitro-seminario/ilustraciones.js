/* Las imágenes del examen de práctica de la sala de seminario (arbitro.html).

   Cada pregunta del banco (contenido.js, `examen`) lleva su `imagen`:
   { tipo, alt, … }. Son dibujos SVG de acá mismo —un reloj, una planilla, una
   tabla de cruces…— o un tablero con una posición legal. Dos reglas:
   - la imagen AMBIENTA la pregunta y nunca contesta: un reloj no enseña los
     minutos de la sanción, ni una lista marca quién va primero;
   - `alt` dice lo mismo que se ve, para quien usa lector de pantalla.
   Lo comprueba herramientas/verificar-seminario-ejercicios.js. */
(function (raiz) {
    "use strict";
    const AZUL = "#1d5c99", TINTA = "#14233a", CELESTE = "#e3edf8", ORO = "#f2b632", GRIS = "#3b4a5e", BLANCO = "#ffffff";
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const r = (x, y, w, h, rx, f, extra) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}" ${extra || ""}/>`;
    const t = (x, y, tam, f, txt, extra) => `<text x="${x}" y="${y}" font-size="${tam}" fill="${f}" text-anchor="middle" font-weight="700" ${extra || ""}>${esc(txt)}</text>`;
    const MONO = 'font-family="Consolas, Menlo, monospace"';

    // El fondo: el azul de las láminas con un tablero apenas marcado.
    function fondo() {
        let s = r(0, 0, 400, 300, 0, AZUL);
        for (let f = 0; f < 6; f++) for (let c = 0; c < 8; c++) if ((f + c) % 2) s += r(c * 50, f * 50, 50, 50, 0, BLANCO, 'opacity=".06"');
        return s;
    }
    const DIBUJOS = {
        reloj(o) {
            const pantalla = (x, hora) => r(x, 118, 128, 74, 8, "#c9d8c4") + t(x + 64, 166, hora.length > 5 ? 29 : 40, TINTA, hora, MONO);
            return r(48, 206, 304, 12, 6, "#0d2f52") + r(40, 88, 320, 124, 18, TINTA) + r(66, 66, 110, 24, 8, ORO) + r(224, 76, 110, 14, 7, ORO) +
                pantalla(62, o.izq) + pantalla(210, o.der) + (o.inc ? r(140, 232, 120, 38, 19, BLANCO) + t(200, 258, 22, TINTA, o.inc) : "");
        },
        planilla(o) {
            let s = `<g transform="rotate(-4 200 150)">` + r(86, 24, 228, 252, 8, BLANCO) + r(86, 24, 228, 36, 8, CELESTE) + t(200, 49, 17, TINTA, "Planilla");
            for (let i = 0; i < 6; i++) {
                const y = 70 + i * 34, j = o.jugadas[i] || [];
                s += `<line x1="98" y1="${y + 26}" x2="302" y2="${y + 26}" stroke="#b9c8da" stroke-width="1.5"/>` + t(114, y + 19, 15, GRIS, (o.desde || 1) + i) + t(176, y + 20, 19, TINTA, j[0] || "") + t(258, y + 20, 19, TINTA, j[1] || "");
            }
            return s + "</g>";
        },
        cruces(o) {
            const n = o.n, lado = Math.min(228 / (n + 1), 32), x0 = 200 - lado * (n + 1) / 2, y0 = 150 - lado * (n + 1) / 2;
            let s = r(x0 - 12, y0 - 12, lado * (n + 1) + 24, lado * (n + 1) + 24, 10, BLANCO);
            for (let f = 0; f <= n; f++) for (let c = 0; c <= n; c++) {
                const x = x0 + c * lado, y = y0 + f * lado, cab = !f || !c;
                s += r(x + 1, y + 1, lado - 2, lado - 2, 3, f && f === c ? TINTA : cab ? CELESTE : "#f4f7fb");
                if (cab && f + c) s += t(x + lado / 2, y + lado * 0.68, lado * 0.5, TINTA, f + c);
            }
            return s;
        },
        lista(o) {
            const n = o.filas.length, col = n > 5 ? 3 : 1, porCol = Math.ceil(n / col), w = col === 1 ? 250 : 92, h = Math.min(50, 220 / porCol - 8);
            const x0 = 200 - (w * col + 10 * (col - 1)) / 2, y0 = 150 - (porCol * (h + 8) - 8) / 2;
            return o.filas.map((f, i) => { const x = x0 + (i % col) * (w + 10), y = y0 + Math.floor(i / col) * (h + 8); return r(x, y, w, h, 9, BLANCO) + t(x + w / 2, y + h / 2 + 8, Math.min(23, 2 * w / Math.max(6, f.length)), TINTA, f); }).join("");
        },
        colores(o) {
            return o.rondas.map((c, i) => { const x = 200 - o.rondas.length * 55 + i * 110 + 8; return r(x, 92, 94, 94, 14, c === "B" ? BLANCO : c === "N" ? TINTA : ORO, `stroke="${BLANCO}" stroke-width="4"`) + t(x + 47, 158, 54, c === "N" ? BLANCO : TINTA, c === "?" ? "?" : "♟\uFE0E") + t(x + 47, 222, 20, BLANCO, "Ronda " + (i + 1)); }).join("");
        },
        grafica(o) {
            return r(60, 34, 280, 232, 12, BLANCO) + [0, 1, 2, 3].map((i) => `<line x1="84" y1="${80 + i * 46}" x2="316" y2="${80 + i * 46}" stroke="#d5e0ec" stroke-width="2"/>`).join("") +
                `<polyline points="${o.puntos.map((p, i) => (92 + i * 216 / (o.puntos.length - 1)) + "," + (222 - p * 1.4)).join(" ")}" fill="none" stroke="${AZUL}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>` +
                r(130, 46, 140, 40, 20, ORO) + t(200, 74, 24, TINTA, o.texto);
        },
        medalla(o) {
            return `<path d="M150 20 L190 130 L160 140 L112 30Z" fill="#d9534f"/><path d="M250 20 L210 130 L240 140 L288 30Z" fill="#f4f7fb"/><circle cx="200" cy="180" r="84" fill="${ORO}"/><circle cx="200" cy="180" r="68" fill="none" stroke="#a97405" stroke-width="3" stroke-dasharray="4 6"/>` +
                t(200, o.sub ? 190 : 200, 54, TINTA, o.texto) + (o.sub ? t(200, 220, 17, TINTA, o.sub) : "");
        },
        hoja(o) {
            return `<g transform="rotate(3 200 150)">` + r(104, 24, 192, 252, 10, BLANCO) + r(104, 24, 192, 44, 10, ORO) + t(200, 54, o.texto.length > 14 ? 17 : 21, TINTA, o.texto) + [0, 1, 2, 3, 4].map((i) => r(124, 92 + i * 26, i % 2 ? 120 : 152, 9, 4, "#c5d3e2")).join("") +
                `<path d="M128 252 q16 -26 30 -6 t30 -6 t26 2" fill="none" stroke="${AZUL}" stroke-width="4" stroke-linecap="round"/></g>`;
        },
        telefono() {
            return [0, 1, 2].map((i) => `<path d="M${286 + i * 18} ${104 - i * 12} q${16 + i * 8} ${46 + i * 12} 0 ${92 + i * 24}" fill="none" stroke="${ORO}" stroke-width="7" stroke-linecap="round"/><path d="M${114 - i * 18} ${104 - i * 12} q-${16 + i * 8} ${46 + i * 12} 0 ${92 + i * 24}" fill="none" stroke="${ORO}" stroke-width="7" stroke-linecap="round"/>`).join("") +
                r(138, 34, 124, 232, 18, TINTA) + r(148, 56, 104, 178, 6, CELESTE) + `<circle cx="200" cy="250" r="8" fill="${CELESTE}"/>` + `<circle cx="200" cy="136" r="34" fill="${AZUL}"/>` + t(200, 151, 40, BLANCO, "♪");
        },
        numero(o) { return `<circle cx="200" cy="150" r="106" fill="${BLANCO}"/><circle cx="200" cy="150" r="92" fill="none" stroke="${ORO}" stroke-width="8"/>` + t(200, 176, 88, TINTA, o.texto) + (o.sub ? t(200, 212, 21, GRIS, o.sub) : ""); },
        escena(o) {
            const n = o.figuras.length, w = Math.min(112, 350 / n);
            return o.figuras.map((f, i) => { const x = 200 - n * w / 2 + i * w + 5; return r(x, 150 - w / 2, w - 10, w, 18, BLANCO) + t(x + (w - 10) / 2, 150 + w * 0.19, w * 0.54, TINTA, f, 'font-family="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif"'); }).join("");
        },
        libro(o) {
            return `<path d="M200 74 q-60 -30 -140 -12 v168 q80 -18 140 12z" fill="${BLANCO}"/><path d="M200 74 q60 -30 140 -12 v168 q-80 -18 -140 12z" fill="${CELESTE}"/><path d="M200 74 v168" stroke="${GRIS}" stroke-width="3"/>` +
                t(130, 150, 21, TINTA, o.ingles[0]) + t(130, 178, 21, TINTA, o.ingles[1] || "") + t(270, 168, 46, AZUL, "?") + r(92, 94, 76, 26, 13, ORO) + t(130, 113, 15, TINTA, "Inglés") + r(232, 94, 76, 26, 13, ORO) + t(270, 113, 15, TINTA, "Español");
        },
    };
    const conoce = (im) => !!im && (im.tipo === "tablero" ? !!im.fen : Object.prototype.hasOwnProperty.call(DIBUJOS, im.tipo));
    // Todo sale de contenido.js (del repositorio), y aun así cada texto va escapado.
    function svg(im) {
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" role="img" aria-label="${esc(im.alt)}" font-family="Atkinson Hyperlegible, Segoe UI, sans-serif">${fondo()}${DIBUJOS[im.tipo](im)}</svg>`;
    }
    raiz.SeminarioIlustraciones = { conoce, svg };
})(window);

/*! rev bfb5bbb0d2d82f9f */
