/* «Imágenes de la ronda» (sección 5 de pareo-dgt.html): para las redes.

   Lo pidió el dueño el 10/12/2026, en la sexta tanda de la transmisión del
   Metropolitano. Al terminar una ronda, una imagen por mesa con la posición
   final, los nombres, el Elo y el resultado, y otra con la clasificación, todas
   con la marca de agua de Ajedrez Integral (TablaImagen.marcar, la misma de
   los PDF). Listas para Instagram o Facebook (1080 × 1350, el formato vertical
   que no se recorta en el celular).

   - Solo las mesas que TERMINARON: la de una partida que se sigue jugando
     sería la posición en vivo, publicada sin el retraso. La hoja dice cuáles
     faltan.
   - La clasificación, con los puntos de chess-results más lo terminado: si
     queda alguna partida, dice «provisional».
   - Se dibujan en esta ventana (tiene chess.js y la letra de la página) y se
     muestran en otra, cada una con su texto alternativo y su botón de bajar.

   Ver «La sexta tanda» en docs/decisiones/juegos-y-torneos.md.

     PareoDGTImagenes.abrir(datos)  → Promise<{ imagenes } | { error }>
     PareoDGTImagenes.mesa(m, d)    → Promise<HTMLCanvasElement> (para las pruebas)
       datos: { categoria, ronda, mesas: [{ mesa, blancas, negras, eloB, eloN,
                resultado, fen, ultima, jugadas }], pendientes: [mesa…],
                clasificacion: { filas: [{ pos, nombre, puntos }], enJuego } | null } */
(function () {
    "use strict";

    const ANCHO = 1080, ALTO = 1350;
    // Los colores de TablaImagen (medidos: blanco sobre la banda 11,4; el
    // título sobre blanco 14,6), y las casillas de siempre del sitio.
    const COLOR = { banda: "#1c3870", sobreBanda: "#ffffff", fondo: "#ffffff", texto: "#102a43", secundario: "#4b5563",
        clara: "#f0d9b5", oscura: "#b58863", ultima: "rgba(250,204,21,.5)" };
    const PIEZA = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
    const LETRA = "system-ui, \"Segoe UI\", sans-serif";
    const SIMBOLOS = "\"Segoe UI Symbol\", \"DejaVu Sans\", \"Noto Sans Symbols 2\", serif";
    const TEXTO_RES = { "1-0": "1–0: ganan las blancas", "0-1": "0–1: ganan las negras", "1/2-1/2": "½–½: tablas" };

    function filasDeFen(fen) {
        const filas = String(fen || "").split(" ")[0].split("/");
        if (filas.length !== 8) return null;
        return filas.map((f) => {
            const out = [];
            for (const ch of f) { if (/[1-8]/.test(ch)) for (let i = 0; i < Number(ch); i++) out.push(null); else out.push(ch); }
            return out.length === 8 ? out : null;
        });
    }

    // Un texto que no pasa del ancho: se achica la letra hasta que entra.
    function texto(x, s, px, y, ancho, tam, peso, color, alinear) {
        let t = tam;
        x.font = peso + " " + t + "px " + LETRA;
        while (x.measureText(s).width > ancho && t > 18) { t -= 2; x.font = peso + " " + t + "px " + LETRA; }
        x.fillStyle = color;
        x.textAlign = alinear || "left";
        x.fillText(s, px, y, ancho);
    }

    function tablero(x, filas, ultima, bx, by, lado) {
        const c = lado / 8;
        const marcadas = ultima && /^[a-h][1-8][a-h][1-8]/.test(ultima) ? [ultima.slice(0, 2), ultima.slice(2, 4)] : [];
        x.textBaseline = "middle";
        for (let fi = 0; fi < 8; fi++) {
            for (let co = 0; co < 8; co++) {
                const casilla = "abcdefgh"[co] + (8 - fi);
                x.fillStyle = (fi + co) % 2 ? COLOR.oscura : COLOR.clara;
                x.fillRect(bx + co * c, by + fi * c, c + 0.5, c + 0.5);
                if (marcadas.includes(casilla)) { x.fillStyle = COLOR.ultima; x.fillRect(bx + co * c, by + fi * c, c + 0.5, c + 0.5); }
                const p = filas[fi][co];
                if (!p) continue;
                const blanca = p === p.toUpperCase();
                const px = bx + co * c + c / 2, py = by + fi * c + c * 0.54;
                x.font = Math.round(c * 0.82) + "px " + SIMBOLOS;
                x.textAlign = "center";
                x.lineWidth = Math.max(2, c * 0.05);
                x.strokeStyle = blanca ? "#111827" : "#f9fafb";
                x.strokeText(PIEZA[p.toLowerCase()] + "︎", px, py);
                x.fillStyle = blanca ? "#ffffff" : "#111827";
                x.fillText(PIEZA[p.toLowerCase()] + "︎", px, py);
            }
        }
        // Las coordenadas, chicas, en el borde de cada casilla.
        x.font = "600 " + Math.round(c * 0.17) + "px " + LETRA;
        for (let i = 0; i < 8; i++) {
            x.textAlign = "left"; x.textBaseline = "top";
            x.fillStyle = i % 2 ? COLOR.clara : COLOR.oscura;
            x.fillText(String(8 - i), bx + 4, by + i * c + 4);
            x.textAlign = "right"; x.textBaseline = "bottom";
            x.fillStyle = i % 2 ? COLOR.oscura : COLOR.clara;
            x.fillText("abcdefgh"[i], bx + (i + 1) * c - 4, by + lado - 4);
        }
        x.textBaseline = "alphabetic";
    }

    async function mesa(m, d) {
        const c = document.createElement("canvas");
        c.width = ANCHO; c.height = ALTO;
        const x = c.getContext("2d");
        x.fillStyle = COLOR.fondo; x.fillRect(0, 0, ANCHO, ALTO);
        // Arriba: la categoría, la ronda y la mesa.
        x.fillStyle = COLOR.banda; x.fillRect(0, 0, ANCHO, 150);
        texto(x, d.categoria, 48, 70, ANCHO - 96, 50, "800", COLOR.sobreBanda);
        texto(x, "Ronda " + d.ronda + " · Mesa " + m.mesa, 48, 124, ANCHO - 96, 36, "600", COLOR.sobreBanda);
        const lado = 900, bx = (ANCHO - lado) / 2, by = 236;
        const conElo = (n, e) => n + (e ? " (" + e + ")" : "");
        texto(x, "♚ " + conElo(m.negras, m.eloN), bx, 214, lado, 40, "700", COLOR.texto);
        const filas = filasDeFen(m.fen);
        if (filas) tablero(x, filas, m.ultima, bx, by, lado);
        texto(x, "♔ " + conElo(m.blancas, m.eloB), bx, by + lado + 52, lado, 40, "700", COLOR.texto);
        // Abajo: el resultado, escrito entero (no solo «1-0»).
        x.fillStyle = COLOR.banda; x.fillRect(0, ALTO - 124, ANCHO, 124);
        texto(x, TEXTO_RES[m.resultado] || m.resultado, ANCHO / 2, ALTO - 66, ANCHO - 96, 48, "800", COLOR.sobreBanda, "center");
        texto(x, (m.jugadas ? Math.ceil(m.jugadas / 2) + " jugadas · " : "") + "Ajedrez Integral", ANCHO / 2, ALTO - 22, ANCHO - 96, 26, "600", COLOR.sobreBanda, "center");
        if (window.TablaImagen) await TablaImagen.marcar(c);
        return c;
    }

    const blobDe = (c) => new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error("No se pudo armar la imagen."))), "image/png"));
    const archivo = (s) => PareoDGT.quitarTildes(String(s)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

    const ESTILO = "body{margin:0;font-family:system-ui,sans-serif;color:#0b1a2b;background:#fff}" +
        "header{padding:16px 20px 4px}h1{margin:0;font-size:1.5rem}header p{margin:4px 0;font-size:1rem}" +
        "button,a.bajar{font:inherit;font-weight:700;padding:8px 14px;border:2px solid #0b1a2b;border-radius:8px;background:#fde68a;color:#0b1a2b;cursor:pointer;text-decoration:none;display:inline-block}" +
        "button:focus-visible,a.bajar:focus-visible{outline:3px solid #0b1a2b;outline-offset:2px}" +
        "main{display:grid;grid-template-columns:repeat(auto-fill,minmax(16rem,1fr));gap:14px;padding:12px 20px 20px}" +
        "figure{margin:0;border:2px solid #0b1a2b;border-radius:12px;padding:10px;text-align:center}figure img{width:100%;height:auto;display:block;border-radius:6px}" +
        "figcaption{margin:8px 0;font-weight:600}";

    async function abrir(datos) {
        const w = window.open("", "pareo-dgt-imagenes", "width=1100,height=850");
        if (!w) return { error: "El navegador no dejó abrir la ventana: permite las ventanas emergentes de esta página." };
        const d = w.document;
        d.documentElement.lang = "es";
        d.title = "Imágenes para redes · " + datos.categoria + " · Ronda " + datos.ronda;
        const st = d.createElement("style");
        st.textContent = ESTILO;
        d.head.append(st);
        d.body.textContent = "";
        const header = d.createElement("header"), h1 = d.createElement("h1"), nota = d.createElement("p"), estado = d.createElement("p");
        estado.id = "estado";
        estado.setAttribute("role", "status");
        const todas = d.createElement("button");
        todas.type = "button"; todas.id = "bajar-todas"; todas.textContent = "Bajar todas las imágenes"; todas.hidden = true;
        header.append(h1, nota, estado, todas);
        const main = d.createElement("main");
        d.body.append(header, main);
        h1.textContent = "Imágenes para redes · " + datos.categoria + " · Ronda " + datos.ronda;
        nota.textContent = "Una por cada partida terminada, con la posición final, y la clasificación. Llevan la marca de agua de Ajedrez Integral.";
        estado.textContent = "Dibujando las imágenes…";
        const hechas = [];
        const agregar = (blob, nombre, alt, pie) => {
            const url = URL.createObjectURL(blob);
            const fig = d.createElement("figure"), img = d.createElement("img"), cap = d.createElement("figcaption"), a = d.createElement("a");
            img.src = url; img.alt = alt;
            cap.textContent = pie;
            a.href = url; a.download = nombre; a.className = "bajar"; a.textContent = "Bajar la imagen";
            a.setAttribute("aria-label", "Bajar la imagen: " + pie);
            fig.append(img, cap, a);
            main.append(fig);
            hechas.push({ url, nombre });
        };
        const base = archivo(datos.categoria) + "-ronda-" + datos.ronda;
        try {
            for (const m of datos.mesas) {
                const blob = await blobDe(await mesa(m, datos));
                const res = TEXTO_RES[m.resultado] || m.resultado;
                agregar(blob, base + "-mesa-" + m.mesa + ".png",
                    "Mesa " + m.mesa + ": " + m.blancas + " (blancas) contra " + m.negras + " (negras), " + res + ". Posición final.",
                    "Mesa " + m.mesa + " · " + m.blancas + " – " + m.negras + " · " + res);
            }
            const cl = datos.clasificacion;
            if (cl && cl.filas && cl.filas.length && window.TablaImagen) {
                const provisional = cl.enJuego > 0;
                const blob = await TablaImagen.armar({
                    titulo: "Clasificación · " + datos.categoria,
                    subtitulo: "Después de la ronda " + datos.ronda + (provisional ? " · provisional: " + cl.enJuego + " partida" + (cl.enJuego === 1 ? "" : "s") + " en juego" : "") + " · sin desempates",
                    pie: "Los desempates los da chess-results al cerrar la ronda.",
                    encabezados: ["Pos.", "Jugador", "Pts."], derecha: [0, 2], celular: true,
                    filas: cl.filas.map((f) => [String(f.pos), f.nombre, f.puntosTexto]),
                });
                agregar(blob, base + "-clasificacion.png", "Clasificación de " + datos.categoria + " después de la ronda " + datos.ronda + (provisional ? ", provisional" : "") + ".",
                    "Clasificación" + (provisional ? " (provisional)" : ""));
            }
        } catch (e) {
            estado.textContent = "No se pudieron dibujar todas: " + e.message;
            return { error: e.message };
        }
        const falta = datos.pendientes || [];
        estado.textContent = hechas.length + (hechas.length === 1 ? " imagen" : " imágenes") + " lista" + (hechas.length === 1 ? "" : "s") + "." +
            (falta.length ? " Sin imagen todavía (se siguen jugando o no tienen tablero): " + (falta.length === 1 ? "la mesa " : "las mesas ") + falta.join(", ") + "." : "");
        todas.hidden = !hechas.length;
        todas.addEventListener("click", async () => {
            // De a una, con una pausa: el navegador no deja bajar muchas a la vez.
            for (const h of hechas) {
                const a = d.createElement("a");
                a.href = h.url; a.download = h.nombre;
                d.body.append(a); a.click(); a.remove();
                await new Promise((ok) => setTimeout(ok, 400));
            }
        });
        return { imagenes: hechas.map((h) => h.nombre) };
    }

    window.PareoDGTImagenes = { abrir, mesa };
})();

/*! rev bfb5bbb0d2d82f9f */
