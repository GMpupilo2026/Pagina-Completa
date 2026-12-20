#!/usr/bin/env node
/* Las capturas de la Mesa del árbitro que enseña el congresillo del
   Metropolitano (js/arbitro-seminario/metropolitano.js). Abre la pantalla de
   verdad (centroamericano-arbitro.html) con el doble de siempre —jugadores de
   ejemplo, nada de la base— y guarda cada paso en
   img/congresillo-metropolitano/. Si la Mesa cambia, se vuelve a correr.

   Uso:  python3 -m http.server 8777    (desde la raíz del sitio)
         node herramientas/congresillo-capturas.js [carpeta de salida]

   Ver «El congresillo del Metropolitano» en docs/decisiones/permisos-y-roles.md. */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("./lib/playwright-con-sesion");
const { TOKEN, dobleArbitro } = require("./lib/doble-centroamericano-arbitro");

const BASE = process.env.BASE_URL || "http://localhost:8777";
const SALIDA = process.argv[2] || path.join(__dirname, "..", "img", "congresillo-metropolitano");
const TORNEO = 'torneo: "Sub-10 Femenino", categoria: "Sub-10", rama: "Femenino"';

// Las mesas se ven con la vista «Tres toques» (los tres botones de resultado), la que va a usar el equipo: ?ficha=a.
// Nombres inventados: en una lámina no va el de ninguna persona de verdad.
const NOMBRES = { "Muñoz Feliz Alejandro": "Torres, Blanca", "Gramajo Tovar Marco": "Alfil, Andrés", "Harvey Ian": "Peón, Pedro",
    "Acuña Porras Fabio": "Reyes, Regina", "Hopkins John": "Caballo, Carla", "Baquero Graterol": "Enroque, Enzo" };

// El doble, con la cara y los nombres del Metropolitano.
function doble(blitz) {
    const d = dobleArbitro();
    if (!d.includes(TORNEO)) throw new Error("El doble del árbitro cambió: no se encontró el torneo.");
    return Object.entries(NOMBRES).reduce((t, [de, a]) => t.split(de).join(a), d).replace(TORNEO, 'marca: "ajedrez-integral", ritmo: "' + (blitz ? "blitz" : "clasico") + '", torneo: "Metropolitano ' + (blitz ? "Blitz" : "A") +
        '", categoria: "' + (blitz ? "Blitz" : "A") + '", rama: "Absoluto"').split('tnr: "1529737"').join('tnr: "' + (blitz ? 1559867 : 1559854) + '"');
}

(async () => {
    fs.mkdirSync(SALIDA, { recursive: true });
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
    async function abrir(blitz, hash, camara) {
        const ctx = await (camara || browser).newContext({ serviceWorkers: "block", viewport: { width: 820, height: 1180 }, deviceScaleFactor: 1.5, reducedMotion: "reduce" });
        await ctx.addInitScript(() => { try { localStorage.setItem("ajedrez_modo_adaptado_preguntado", "1"); } catch (e) { /* sin almacenamiento */ } });
        await ctx.route("**/js/supabase-client.js", (r) => r.fulfill({ contentType: "application/javascript", body: doble(blitz) }));
        if (camara) await ctx.grantPermissions(["camera"]);
        // La página le pregunta a Fair Play cada 20 s: acá, cada segundo, para no esperar.
        await ctx.addInitScript(() => { const si = window.setInterval; window.setInterval = (f, t, ...a) => si(f, t === 20000 ? 1000 : t, ...a); });
        await ctx.route("**/js/vendor/supabase.js", (r) => r.fulfill({ contentType: "application/javascript", body: "" }));
        await ctx.route(/supabase\.co|sentry|googletagmanager|cloudflareinsights/, (r) => r.abort());
        const p = await ctx.newPage();
        p.setDefaultTimeout(8000);
        p.on("pageerror", (e) => { console.log("  ✗ error de la página: " + e.message); process.exitCode = 1; });
        // Si el servidor local no entregó un archivo (una hoja de estilos), la captura saldría desarmada y nadie se enteraría: se abre otra vez.
        let faltan = [];
        const perdido = (url) => { if (url.startsWith(BASE) && /\.(css|js)(\?|$)/.test(url)) faltan.push(url); };
        p.on("requestfailed", (q) => perdido(q.url()));
        p.on("response", (x) => { if (x.status() >= 400) perdido(x.url()); });
        for (let i = 1; ; i++) {
            faltan = [];
            await p.goto(BASE + "/centroamericano-arbitro.html" + (hash ? "?ficha=a&vez=" + i + "#" + hash : "?vez=" + i), { waitUntil: "load" });
            if (!faltan.length) break;
            if (i === 4) throw new Error("No cargaron: " + faltan.join(", "));
        }
        await p.waitForFunction((h) => (h ? !document.getElementById("app").hidden : !document.getElementById("entrada").hidden), !!hash);
        // La pregunta del modo adaptado y el botón flotante no son parte de lo que se enseña.
        await p.addStyleTag({ content: "#donde-juega,#avisos-zona{display:none!important}" });
        const no = p.getByRole("button", { name: "No, gracias" });
        if (await no.count()) await no.first().click();
        return p;
    }
    // Todas se guardan en WebP (pesan una cuarta parte del PNG): las convierte el propio navegador.
    const medidas = {};
    const conversor = await browser.newPage();
    const guardarImagen = async (nombre, png) => {
        const [b64, ancho, alto] = await conversor.evaluate(async (datos) => {
            const i = new Image(); i.src = "data:image/png;base64," + datos; await i.decode();
            const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext("2d").drawImage(i, 0, 0);
            return [c.toDataURL("image/webp", 0.9).split(",")[1], c.width, c.height];
        }, png.toString("base64"));
        fs.writeFileSync(path.join(SALIDA, nombre + ".webp"), Buffer.from(b64, "base64"));
        medidas[nombre] = [ancho, alto];
        console.log("  ✓ " + nombre);
    };
    const foto = async (p, sel, nombre) => guardarImagen(nombre, await p.locator(sel).first().screenshot());
    // Varias cajas seguidas en una sola imagen.
    const tramo = async (p, sels, nombre, margen = 10) => {
        await p.evaluate(() => scrollTo(0, 0));
        const c = await p.evaluate((ss) => { const rs = ss.map((s) => document.querySelector(s).getBoundingClientRect());
            return { x: Math.min(...rs.map((r) => r.left)), y: Math.min(...rs.map((r) => r.top)), r: Math.max(...rs.map((r) => r.right)), b: Math.max(...rs.map((r) => r.bottom)) }; }, sels);
        const x = Math.max(0, c.x - margen), y = Math.max(0, c.y - margen);
        await guardarImagen(nombre, await p.screenshot({ fullPage: true, clip: { x, y, width: Math.min(820, c.r + margen) - x, height: c.b + margen - y } }));
    };
    const M2 = (p, n, accion, valor) => p.locator("#mesa-" + n + ' [data-accion="' + accion + '"]' + (valor ? '[data-valor="' + valor + '"]' : "")).first();
    const dialogo = (p) => p.locator("dialog[open]").last();

    // Lo que se usa en cada página: aceptar su ventana, retratarla y tocar un botón de una mesa.
    const ayudas = (p) => {
        const aceptar = async (nombre) => {
            const d = await dialogo(p).elementHandle();
            await dialogo(p).getByRole("button", { name: nombre }).click();
            await p.waitForFunction((x) => !x.isConnected || !x.open, d);
        };
        const ventana = async (nombre) => { await p.waitForSelector("dialog[open]"); await p.evaluate(() => document.activeElement && document.activeElement.blur());
            await guardarImagen(nombre, await dialogo(p).screenshot()); };
        const M = (n, accion) => p.locator("#mesa-" + n + ' [data-accion="' + accion + '"]').first();
        return { aceptar, ventana, M };
    };

    // El botón «Vista»: dónde se elige «Tres toques».
    const vista = async () => {
        const p = await abrir(false, TOKEN);
        await p.click("#vista-boton");
        await p.waitForSelector("#vista-menu:not([hidden])");
        await p.evaluate(() => document.activeElement.blur());
        await tramo(p, ["#vista-boton", "#vista-menu"], "vista", 24);
    };

    const entrada = async () => {
        const p = await abrir(false, null);
        await foto(p, "#entrada", "entrar");
    };

    const clasico = async () => {
        const p = await abrir(false, TOKEN), { aceptar, ventana, M } = ayudas(p);
        await tramo(p, [".cam-portada", ".cam-barra"], "inicio", 0);
        await foto(p, "#lista-previa", "relojes");
        await p.click("#aprobar-paso");
        await p.waitForSelector('#aprobar-paso[data-paso="tableros"]');
        await foto(p, "#lista-previa", "tableros");
        await p.click("#aprobar-paso");
        await p.waitForFunction(() => document.getElementById("lista-previa").hidden || !document.getElementById("aprobar-paso"));
        await foto(p, "#inicio-ronda", "inicio-ronda");
        await foto(p, "#mesa-1", "mesa");
        await p.locator('#mesa-1 [data-accion="presente"]').first().click();
        await p.waitForTimeout(300);
        await foto(p, "#mesa-1", "llego");
        await p.click("#presencia-todos");
        await p.waitForSelector("dialog[open]");
        await aceptar(/llegaron/i);

        // La jugada ilegal: elegir cuál fue, el aviso de la primera y el de la segunda.
        await M(1, "ilegal").click();
        await p.waitForSelector("dialog[open] select");
        await dialogo(p).locator("select").selectOption({ index: 1 });
        await ventana("ilegal");
        await aceptar(/Anotar la ilegal/);
        await ventana("ilegal-primera");
        await aceptar(/Entendido/);
        await M(1, "ilegal").click();
        await p.waitForSelector("dialog[open] select");
        await dialogo(p).locator("select").selectOption({ index: 1 });
        await ventana("ilegal-segunda");
        await aceptar(/Cancelar/);

        await M(1, "irregularidad").click();
        await p.waitForSelector("dialog[open] select");
        await dialogo(p).locator("select").first().selectOption({ index: 1 });
        await ventana("irregularidad");
        await aceptar(/Cancelar/);

        // El control de tiempos de la mesa 2.
        await M(2, "tiempo").click();
        await p.waitForSelector("#control-tiempos:not([hidden])");
        await p.type("#lt-tb", "4510"); await p.fill("#lt-jb", "24"); await p.type("#lt-tn", "3820"); await p.fill("#lt-jn", "23");
        await foto(p, "#control-tiempos", "tiempos");
        await p.locator('[data-accion="cerrar-tiempos"]').click();

        // Pedir al principal en una mesa, y el aviso que manda la organización.
        await M(2, "ayuda").click();
        await p.waitForSelector("#estado-ayuda:not([hidden])");
        await foto(p, "#estado-ayuda", "ayuda");
        await p.evaluate(() => { window.__avisos.mensajes = [{ id: 1, creado: new Date().toISOString(), texto: "El principal va para tu sector. No dejes que se mueva nada en la mesa.", mesa: 2, tipo: "mensaje" }]; });
        await p.click("#actualizar");
        await p.waitForSelector("#mensajes:not([hidden]) .cam-mensaje");
        await foto(p, "#mensajes", "aviso");
        await p.locator('[data-accion="entendido"]').first().click();
        await p.evaluate(() => { window.__avisos.mensajes = []; });
        await p.waitForFunction(() => document.getElementById("mensajes").hidden);

        // El resultado: elegir y guardar (en el clásico siempre se confirma).
        await M2(p, 1, "rapido", "1").click();
        await foto(p, "#mesa-1", "resultado");
        await M(1, "guardar").click();
        await p.waitForFunction(() => /1-0/.test((document.querySelector("#mesa-1") || {}).textContent) && !document.querySelector("dialog[open]"));
        await M2(p, 2, "rapido", "3").click();
        await M(2, "guardar").click();
        await p.waitForSelector("#revision:not([hidden])");
        for (const c of ["rev-resultados", "rev-planillas", "rev-firmadas"]) await p.check("#" + c);
        await foto(p, "#revision", "finalizar");
        await p.click("#finalizar");
        await p.waitForSelector("dialog[open]");
        await aceptar(/Sí, finalizar/);
        await p.waitForTimeout(400);
        while (await p.locator("dialog[open]").count()) { await dialogo(p).locator("button").last().click(); await p.waitForTimeout(250); }
        await p.locator("#anotado > summary").click();
        await foto(p, "#anotado", "anotado");
        await p.click("#concluir");
        await p.waitForSelector("#terminar-ronda");
        await p.locator(".cam-terminar-radio").first().check();
        for (const c of await p.locator(".cam-terminar-casilla").all()) await c.check();
        await ventana("terminar");
        await p.locator('[data-accion="confirmar-terminar"]').click();
        await p.waitForSelector("#concluido:not([hidden])");
    };

    const blitz = async () => {
        const p = await abrir(true, TOKEN), { M } = ayudas(p);
        await p.click("#lista-previa button");
        await p.waitForFunction(() => document.getElementById("lista-previa").hidden || !document.querySelector("#lista-previa #aprobar-paso"));
        await foto(p, "#mesa-1", "blitz-mesa");
        await M(1, "ilegal").click();
        await p.waitForSelector("#aviso-ilegal");
    };

    // Los avisos que le pueden llegar: el tiempo de espera, Fair Play y la transmisión (con el ensayo de la propia página).
    const avisos = async () => {
        const p = await abrir(false, TOKEN);
        await p.click("#aprobar-paso");
        await p.waitForSelector('#aprobar-paso[data-paso="tableros"]');
        await p.click("#aprobar-paso");
        await p.waitForFunction(() => !document.getElementById("aprobar-paso"));
        await p.evaluate(() => { window.__inicioRonda = { ronda: 3, inicio: new Date(Date.now() - 31 * 60000).toISOString(), arbitro: "Ana Árbitra" }; });
        await p.click("#actualizar");
        await p.waitForSelector("#espera-alerta:not([hidden])", { timeout: 20000 });
        await foto(p, "#espera-alerta", "aviso-espera");
        await p.click("#presencia-todos");
        await p.waitForSelector("dialog[open]");
        await dialogo(p).locator("[data-avisos-aceptar]").click();
        await p.waitForFunction(() => document.getElementById("espera-alerta").hidden);
        // Fair Play: lo que contesta su función cuando el encargado aprueba la mesa 1, y el mensaje que escribe la base.
        await p.evaluate(() => {
            const antes = window.sb.functions.invoke.bind(window.sb.functions);
            window.__fp = { mesa: 1, estado: "aprobada", color_si_tablas: "blancas", aplica_blancas: true, aplica_negras: true, revisar_color: null, revisar_fijo: null, resultado_mesa: null, retenido_en: null };
            window.sb.functions.invoke = (f, o) => {
                if (f !== "centroamericano-fair-play") return antes(f, o);
                if (o.body.action === "retener") { window.__fp.retenido_en = new Date().toISOString(); return Promise.resolve({ data: { ok: true, mesa: window.__fp }, error: null }); }
                return Promise.resolve({ data: { ok: true, mesas: [Object.assign({}, window.__fp)] }, error: null });
            };
            window.__avisos.mensajes = [{ id: "fp", creado: new Date().toISOString(), mesa: 1, texto: "🛡 FAIR PLAY · Ronda 3, mesa 1: cuando TERMINE la partida, retén al GANADOR (si es tablas, a quien jugó con BLANCAS) y no lo dejes salir del local: el árbitro de Fair Play pasa a revisarlo. No le digas nada a nadie antes de que la partida termine." }];
        });
        await p.click("#actualizar");
        await p.waitForSelector("#mensajes:not([hidden]) .cam-mensaje");
        await foto(p, "#mensajes", "fp-aviso");
        await p.locator('[data-accion="entendido"]').first().click();
        await p.evaluate(() => { window.__avisos.mensajes = []; });
        await p.waitForSelector("#mesa-1 .cam-fp-banda", { timeout: 40000 });
        await foto(p, "#mesa-1", "fp-mesa");
        await M2(p, 1, "rapido", "1").click();
        await p.locator('#mesa-1 [data-accion="guardar"]').click();
        await p.evaluate(() => { Object.assign(window.__fp, { revisar_color: "blancas", resultado_mesa: "1-0" }); });
        await p.waitForSelector('#mesa-1 [data-accion="retener"]', { timeout: 40000 });
        await foto(p, "#mesa-1", "fp-retener");
        await p.locator('#mesa-1 [data-accion="retener"]').click();
        await p.waitForSelector("#mesa-1 .cam-fp-retenido");
        await foto(p, "#mesa-1 .cam-fp-banda", "fp-retenido");
        // Un aviso que manda el encargado de la transmisión a esa mesa: arriba, y la ficha en rojo.
        await p.evaluate(() => { window.__avisos.mensajes = [{ id: "tx", creado: new Date().toISOString(), mesa: 2, texto: "📡 Transmisión, mesa 2: el reloj está detenido hace más de 5 minutos. Revisa que esté andando." }]; });
        await p.click("#actualizar");
        await p.waitForSelector('#mesa-2[data-aviso="si"]');
        await foto(p, "#mensajes", "tx-aviso");
        await foto(p, "#mesa-2", "tx-mesa");
        await p.locator('[data-accion="entendido"]').first().click();
        await p.evaluate(() => { window.__avisos.mensajes = []; });
    };

    // El ensayo de la propia página: cinco mesas que corren solas (4 minutos) y terminan cada una en un aviso.
    const ensayo = async () => {
        const p = await abrir(false, TOKEN);
        await p.locator("#ensayo-vivo > summary").click();
        await foto(p, "#ensayo-vivo", "ensayo");
        await p.click("#ensayar-vivo");
        await p.waitForSelector("dialog[open]");
        await dialogo(p).getByRole("button", { name: "Empezar el ensayo" }).click();
        for (const [sel, nombre] of [['[data-tipo="fin"]', "tx-fin"], ['[data-tipo="triple"]', "tx-triple"], ['[data-tipo="bandera"]', "tx-bandera"], ['[data-tipo="ilegal"][data-mesa="4"]', "tx-ilegal"], ['[data-tipo="ilegal"][data-mesa="5"]', "tx-noregistrada"]]) {
            await p.waitForSelector("#alertas-vivo " + sel, { state: "attached", timeout: 150000 });
            while (await p.locator("dialog[open]").count()) { await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector("dialog[open]")); }
            await foto(p, "#alertas-vivo " + sel, nombre);
        }
    };

    // La foto de las planillas: la cámara con guía, con dos planillas dibujadas como video de la cámara.
    const planillas = async () => {
        const G = require("../js/guia-planillas.js");
        const W = 1280, H = 720, marcos = G.marcosGuia(W / H);
        const lienzo = await browser.newPage({ viewport: { width: W, height: H } });
        const lum = Buffer.from(await lienzo.evaluate(([w, h, ms]) => {
            const c = document.createElement("canvas"); c.width = w; c.height = h;
            const x = c.getContext("2d"); x.fillStyle = "#3a3a3a"; x.fillRect(0, 0, w, h);
            ms.forEach((m, k) => {
                const X = m.x * w + 4, Y = m.y * h + 4, A = m.w * w - 8, B = m.h * h - 8, fila = (B - 92) / 24;
                x.fillStyle = "#f4f4f4"; x.fillRect(X, Y, A, B); x.fillStyle = "#222"; x.strokeStyle = "#999"; x.font = "bold 18px sans-serif";
                x.fillText("METROPOLITANO 2026", X + 18, Y + 26); x.font = "14px sans-serif";
                x.fillText("Ronda 3   Mesa 1   " + (k ? "Negras: Alfil, Andrés" : "Blancas: Torres, Blanca"), X + 18, Y + 48);
                const sans = ["e4", "e5", "Cf3", "Cc6", "Ab5", "a6", "Aa4", "Cf6", "0-0", "Ae7", "Te1", "b5", "Ab3", "d6", "c3", "0-0", "h3", "Ca5", "Ac2", "c5", "d4", "Dc7"];
                for (let i = 0; i < 24; i++) { const y = Y + 62 + i * fila; x.strokeRect(X + 14, y, A - 28, fila);
                    x.font = "12px sans-serif"; x.fillText(String(i + 1), X + 20, y + fila - 7);
                    x.font = "italic 15px cursive"; if (sans[i * 2]) { x.fillText(sans[i * 2], X + 60, y + fila - 6); x.fillText(sans[i * 2 + 1], X + A / 2 + 14, y + fila - 6); } }
                x.beginPath(); x.moveTo(X + A / 2, Y + 62); x.lineTo(X + A / 2, Y + 62 + 24 * fila); x.moveTo(X + 48, Y + 62); x.lineTo(X + 48, Y + 62 + 24 * fila); x.stroke();
                x.font = "13px sans-serif"; x.fillText("Resultado: 1-0     Firmas: ______  ______", X + 18, Y + B - 10);
            });
            const d = x.getImageData(0, 0, w, h).data, l = new Array(w * h);
            for (let i = 0; i < l.length; i++) l[i] = Math.round(d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114);
            return l;
        }, [W, H, marcos]));
        await lienzo.close();
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "congresillo-")), video = path.join(dir, "camara.y4m");
        const cuadro = Buffer.concat([Buffer.from("FRAME\n"), lum, Buffer.alloc(W * H / 2, 128)]);
        fs.writeFileSync(video, Buffer.concat([Buffer.from("YUV4MPEG2 W" + W + " H" + H + " F10:1 Ip A1:1 C420jpeg\n"), ...Array(6).fill(cuadro)]));
        const conCamara = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
            args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-video-capture=" + video, "--autoplay-policy=no-user-gesture-required"] });
        try {
            const p = await abrir(false, TOKEN, conCamara);
            await p.setViewportSize({ width: 1180, height: 820 });   // la tablet de lado, como conviene tomarla
            await foto(p, "#mesa-1 .cam-iconos", "planilla-iconos");
            await M2(p, 1, "planilla").click();
            await p.waitForSelector('.cam-guia[data-verde="si"]', { timeout: 20000 });
            await guardarImagen("planilla-camara", await p.screenshot());
            await p.click(".cam-guia-disparador");
            await p.waitForSelector(".cam-guia-revision:not([hidden])");
            await p.evaluate(() => document.querySelector(".cam-guia-foto").decode());
            await guardarImagen("planilla-revision", await p.screenshot());
            await p.click('.cam-guia-revision [data-accion="usar"]');
            await p.waitForSelector('#mesa-1 [data-accion="planilla"][data-hecho="si"]');
            await foto(p, "#mesa-1 .cam-iconos", "planilla-lista");
        } finally { await conCamara.close(); fs.rmSync(dir, { recursive: true, force: true }); }
    };

    // Cada recorrido va en su propia página, uno tras otro.
    // Con CONGRESILLO_SOLO=ensayo,avisos se repiten solo esos.
    const todos = { vista, entrada, clasico, blitz, avisos, planillas, ensayo }, solo = (process.env.CONGRESILLO_SOLO || "").split(",").filter(Boolean);
    for (const k of Object.keys(todos)) if (!solo.length || solo.includes(k)) await todos[k]();
    await browser.close();
    // Las medidas de cada captura, en el módulo que las muestra (solo al escribir en la carpeta del sitio).
    if (!process.argv[2]) {
        const ruta = path.join(__dirname, "..", "js", "arbitro-seminario", "metropolitano.js"), t = fs.readFileSync(ruta, "utf8");
        const marca = /(\/\* medidas: inicio \*\/)([\s\S]*?)(\/\* medidas: fin \*\/)/, m = t.match(marca);
        if (!m) throw new Error("No se encontraron las marcas de las medidas en " + ruta);
        const todas = Object.assign(JSON.parse(m[2]), medidas);
        fs.writeFileSync(ruta, t.replace(marca, (x, a, b, c) => a + JSON.stringify(Object.fromEntries(Object.entries(todas).sort((p, q) => (p[0] < q[0] ? -1 : 1)))) + c));
    }
})().catch((e) => { console.error(e); process.exit(1); });

/*! rev bfb5bbb0d2d82f9f */
