/* «Códigos QR de la ronda» (pareo-dgt.html, «Transmitir sin LiveChess»): una
   hoja para imprimir con un código por mesa, para que la familia o el
   entrenador siga esa partida desde el celular.

   El código lleva a la partida en Lichess, a la transmisión PÚBLICA: la que
   va con el retraso que se eligió (nunca a la copia privada de los árbitros,
   que va en vivo). Lichess dice qué partidas tiene la ronda en
   GET /api/broadcast/-/-/{id de la ronda} (los nombres de la dirección son
   solo para leerla; con «-» contesta igual), y cada una se busca por el
   nombre de las blancas. Si Lichess no contesta, o la partida todavía no
   está, el código lleva a la ronda entera: se elige la mesa ahí.

   Es una hoja que sale del sitio: lleva la marca de agua de Ajedrez Integral.
   Ver «La quinta tanda» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";
    const API = () => window.PareoDGTPagina;
    const MARCA = "img/marca-agua-ajedrez-integral.png";

    let cargaQr = null;
    function cargarQr() {
        if (window.qrcode) return Promise.resolve();
        if (!cargaQr) {
            cargaQr = new Promise((listo, fallo) => {
                const s = document.createElement("script");
                s.src = "js/vendor/qrcode.js";
                s.addEventListener("load", listo);
                s.addEventListener("error", () => { cargaQr = null; fallo(new Error("no cargó la librería del código QR")); });
                document.head.append(s);
            });
        }
        return cargaQr;
    }

    // El código como SVG (sin innerHTML: cada cuadrito es un <rect>).
    function svgQr(d, texto) {
        const qr = window.qrcode(0, "M");
        qr.addData(texto);
        qr.make();
        const n = qr.getModuleCount(), borde = 2, ns = "http://www.w3.org/2000/svg";
        const svg = d.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", "0 0 " + (n + 2 * borde) + " " + (n + 2 * borde));
        svg.setAttribute("class", "qr");
        svg.setAttribute("aria-hidden", "true");
        const fondo = d.createElementNS(ns, "rect");
        fondo.setAttribute("width", n + 2 * borde); fondo.setAttribute("height", n + 2 * borde); fondo.setAttribute("fill", "#fff");
        svg.append(fondo);
        let camino = "";
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) camino += "M" + (x + borde) + " " + (y + borde) + "h1v1h-1z";
        const p = d.createElementNS(ns, "path");
        p.setAttribute("d", camino); p.setAttribute("fill", "#000");
        svg.append(p);
        return svg;
    }

    const normal = (s) => PareoDGT.quitarTildes(String(s || "")).toLowerCase().replace(/[^a-z0-9]/g, "");

    // Cada mesa con su enlace: la partida si Lichess la tiene, si no la ronda.
    async function enlaces(r) {
        const base = String(r.lichess.url || "").replace(/\/+$/, "");
        let partidas = [];
        try {
            const d = await API().lichessGet("/api/broadcast/-/-/" + r.lichess.id);
            partidas = (d && Array.isArray(d.games)) ? d.games : [];
        } catch (_) { /* sin Lichess: a la ronda */ }
        const mesas = PareoDGT.partidas(r.pareo, { mesas: r.mesas });
        return mesas.map((m, i) => {
            const g = partidas.find((x) => x && x.id && Array.isArray(x.players) && x.players[0] && normal(x.players[0].name) === normal(m.blancas.nombre)) ||
                (partidas.length === mesas.length && partidas[i] && partidas[i].id ? partidas[i] : null);
            return { mesa: m.mesa, blancas: m.blancas.nombre, negras: m.negras.nombre, url: g ? base + "/" + g.id : base, partida: !!g };
        });
    }

    const ESTILO = "body{margin:0;font-family:system-ui,sans-serif;color:#0b1a2b;background:#fff}" +
        "header{padding:16px 20px 4px}h1{margin:0;font-size:1.5rem}header p{margin:4px 0;font-size:1rem}" +
        "#imprimir{margin:8px 0;font:inherit;font-weight:700;padding:8px 16px;border:2px solid #0b1a2b;border-radius:8px;background:#fde68a;color:#0b1a2b;cursor:pointer}" +
        "#imprimir:focus-visible{outline:3px solid #0b1a2b;outline-offset:2px}" +
        "main{display:grid;grid-template-columns:repeat(auto-fill,minmax(15rem,1fr));gap:12px;padding:12px 20px 20px}" +
        "article{position:relative;overflow:hidden;border:2px solid #0b1a2b;border-radius:12px;padding:12px;text-align:center;break-inside:avoid;page-break-inside:avoid}" +
        "article h2{margin:0;font-size:1.3rem}.jug{margin:4px 0;font-size:.95rem;font-weight:600}.qr{width:10rem;height:10rem;display:block;margin:6px auto}" +
        ".como{font-size:.85rem;margin:2px 0}.marca{position:absolute;inset:auto 0 6px auto;width:5.5rem;opacity:.12;pointer-events:none}" +
        "@media print{#imprimir,#estado{display:none}main{grid-template-columns:repeat(3,1fr)}}";

    async function abrir(tnr) {
        const r = API() ? API().ronda(tnr) : null;
        const w = window.open("", "pareo-dgt-qr-" + tnr, "width=1000,height=800");
        if (!w) return { error: "El navegador no dejó abrir la ventana: permite las ventanas emergentes de esta página." };
        const d = w.document;
        d.documentElement.lang = "es";
        d.title = "Códigos QR · " + (r ? r.nombre + " · Ronda " + r.ronda : "Pareo para DGT");
        const st = d.createElement("style");
        st.textContent = ESTILO;
        d.head.append(st);
        d.body.textContent = "";
        const header = d.createElement("header");
        const h1 = d.createElement("h1");
        const nota = d.createElement("p");
        const estado = d.createElement("p");
        estado.id = "estado";
        estado.setAttribute("role", "status");
        header.append(h1, nota, estado);
        const main = d.createElement("main");
        d.body.append(header, main);
        if (!r) { h1.textContent = "Todavía no hay ronda"; nota.textContent = "Lee la ronda de chess-results en el paso 1 y vuelve a tocar el botón."; return { error: "sin ronda" }; }
        h1.textContent = "Sigue la partida · " + r.nombre + " · Ronda " + r.ronda;
        if (!r.lichess || !r.lichess.url) {
            nota.textContent = "Esta ronda todavía no está en Lichess: se crea sola al leer el pareo con Lichess conectado. Después vuelve a tocar «Códigos QR».";
            return { error: "sin Lichess" };
        }
        const min = API().retraso ? Number(API().retraso()) || 0 : 0;
        nota.textContent = "Escanea el código de tu mesa con la cámara del celular: abre la partida en Lichess. " +
            (min ? "Las jugadas se ven con " + min + " minuto" + (min === 1 ? "" : "s") + " de retraso." : "Las jugadas se ven en vivo.");
        estado.textContent = "Preparando los códigos…";
        try { await cargarQr(); } catch (e) { estado.textContent = "No se pudieron hacer los códigos: " + e.message + "."; return { error: e.message }; }
        const xs = await enlaces(r);
        const sinPartida = xs.filter((x) => !x.partida).length;
        for (const x of xs) {
            const art = d.createElement("article");
            const h2 = d.createElement("h2"); h2.textContent = "Mesa " + x.mesa;
            const jb = d.createElement("p"); jb.className = "jug"; jb.textContent = "♔ " + x.blancas;
            const jn = d.createElement("p"); jn.className = "jug"; jn.textContent = "♚ " + x.negras;
            const como = d.createElement("p"); como.className = "como"; como.textContent = x.partida ? "La partida de esta mesa en Lichess" : "La ronda en Lichess: elige la mesa " + x.mesa;
            const marca = d.createElement("img"); marca.className = "marca"; marca.alt = ""; marca.src = new URL(MARCA, document.baseURI).href;
            const a = d.createElement("a"); a.href = x.url; a.textContent = "Abrir el enlace"; a.className = "como"; a.dataset.mesa = x.mesa;
            art.append(h2, jb, jn, svgQr(d, x.url), como, a, marca);
            main.append(art);
        }
        const btn = d.createElement("button");
        btn.id = "imprimir"; btn.type = "button"; btn.textContent = "Imprimir los códigos";
        btn.addEventListener("click", () => w.print());
        header.append(btn);
        estado.textContent = xs.length + " código" + (xs.length === 1 ? "" : "s") + (sinPartida ? "; " + sinPartida + (sinPartida === 1 ? " lleva" : " llevan") + " a la ronda entera (Lichess todavía no tenía esa partida)." : ", cada uno a su partida.");
        return { codigos: xs.length, aLaRonda: sinPartida };
    }

    window.PareoDGTQR = { abrir, enlaces };
})();

/*! rev bfb5bbb0d2d82f9f */
