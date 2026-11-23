/* «Generar PGN» de cada foto en «Planillas y Drive» (centroamericano-mesas.html): la partida
   de esa mesa, ahí mismo, en una fila debajo de la foto, con su vista previa en un tablero y
   la descarga del PGN.

   De dónde sale la partida:
   - **Si la mesa se transmite en vivo** (la sala de Lichess del Centroamericano), de la
     transmisión: sus jugadas son las del tablero electrónico, no hace falta leer la letra de
     nadie y no se gasta el lector. Se averigua sola al pintar la tabla (por los dos nombres
     y la ronda, CentroamericanoTransmisionReloj.buscarPartida) y la fila lo dice.
   - **Si no se transmite**, de la foto de las dos planillas: Google Vision por la Edge
     Function ocr-scoresheet (gasta un uso del tope diario del lector) y
     js/planilla-reconstruir.js en su propio hilo (js/planilla-reconstruir-worker.js), que
     salva todo lo que puede y deja «Ilegible desde la jugada N» lo que ya no tiene salida,
     sin inventarle jugadas. Cada jugada dice si se leyó tal cual, se corrigió o es dudosa.

   Lo leído de una foto se guarda en este navegador (por foto): volver a abrirla no gasta otra
   lectura; «Volver a leer la foto» sí. «Corregir a mano» deja cambiar, agregar o quitar jugadas en un
   cuadro (cada una se comprueba con chess.js; la que no es legal no se guarda): lo corregido queda en este
   navegador, marcado ✎, va al PGN y otra vez a Fair Play. En un torneo de Pareo Integral, ahí mismo, en el
   cuadro de corregir, «Aprobar y publicar» guarda lo corregido y manda la partida revisada a Pareo Integral y, de ahí, a la página pública del torneo. «Descargar la lectura» baja lo que devolvió Vision y lo que
   salió de eso, para afinar el corrector con lecturas de verdad. Una partida de la transmisión que ya terminó también se
   guarda; la que sigue en juego se vuelve a pedir. Nada de esto anota ni cambia ningún
   resultado: es para revisar. Ver «Leer la partida de las planillas» en
   docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";

    const CLAVE = "cam-partida-leida:";
    const ESTADO_TXT = { leida: "leída tal cual", corregida: "corregida", dudosa: "dudosa", mano: "puesta a mano" };
    const MARCA = { leida: "", corregida: " *", dudosa: " ?", mano: " ✎" };
    const ES = { K: "R", Q: "D", R: "T", B: "A", N: "C" };
    const enEspanol = (san) => String(san).replace(/^[KQRBN]/, (p) => ES[p]).replace(/=([QRBN])/, (m, p) => "=" + ES[p]);
    const EN = { R: "K", D: "Q", T: "R", A: "B", C: "N" };
    const enIngles = (san) => String(san).replace(/^[RDTAC]/, (p) => EN[p]).replace(/=([DTAC])/, (m, p) => "=" + EN[p]);
    const numero = (i) => Math.floor(i / 2) + 1 + (i % 2 ? "…" : ".");
    const deQuien = (i) => "jugada " + (Math.floor(i / 2) + 1) + (i % 2 ? " de las negras" : " de las blancas");
    const FUENTE_MS = 10 * 60 * 1000;  // cada cuánto se vuelve a preguntar si una mesa está en la transmisión
    const FUENTE_ERROR_MS = 60 * 1000;  // si Lichess no contestó, se vuelve a probar al minuto

    const fuentes = new Map();   // ruta → { estado: "buscando" | "transmision" | "foto" | "error", h, cuando, texto }
    const fallosAprobar = new Map();   // ruta → por qué no se pudo aprobar (se dice una vez, al repintar la fila)
    const abiertos = new Map();  // ruta → la fila de debajo, con la partida (se conserva al repintar la tabla)

    /* La partida larga: la foto de la planilla 1 trae en `p.siguen` las de la planilla 2 y la 3 (las arma la página). Lo
       guardado vale solo mientras sean las mismas fotos: si se agrega o se cambia una planilla que sigue, se vuelve a leer. */
    const firmaDeSiguen = (p) => (p.siguen || []).map((x) => x.ruta + "@" + x.subida).join("|");
    function guardado(p) {
        try { const x = JSON.parse(localStorage.getItem(CLAVE + p.ruta) || "null"); return x && x.subida === p.subida && (x.sigue || "") === firmaDeSiguen(p) ? x : null; } catch (e) { return null; }
    }
    function guardar(p, datos) {
        const texto = JSON.stringify(Object.assign({ subida: p.subida, sigue: firmaDeSiguen(p) }, datos));
        try { localStorage.setItem(CLAVE + p.ruta, texto); return; } catch (e) { /* sin espacio: se hace lugar abajo */ }
        // sin espacio: se borran las lecturas guardadas de las otras fotos (se pueden volver a leer) y se prueba otra vez
        try {
            Object.keys(localStorage).filter((k) => k.indexOf(CLAVE) === 0 && k !== CLAVE + p.ruta).forEach((k) => localStorage.removeItem(k));
            localStorage.setItem(CLAVE + p.ruta, texto);
        } catch (e) { /* tampoco: esta se volverá a leer */ }
    }

    // ------------------------------------------------------------------ de dónde sale

    function fuenteDe(p, ctx) {
        const f = fuentes.get(p.ruta);
        if (f && (f.promesa || Date.now() - f.cuando < (f.estado === "error" ? FUENTE_ERROR_MS : FUENTE_MS))) return f.promesa || Promise.resolve(f);
        const [blancas, negras] = ctx.enfrentamiento(p).split(" vs ");
        const nueva = { estado: "buscando", cuando: Date.now() };
        fuentes.set(p.ruta, nueva);
        const TX = window.CentroamericanoTransmisionReloj;
        nueva.promesa = (TX ? TX.buscarPartida({ blancas, negras, ronda: p.ronda, torneo: ctx.nombreTorneo(p.tnr) }) : Promise.resolve({ error: "Esta página no puede leer la transmisión.", noSeTransmite: true }))
            .then((h) => {
                const f2 = { cuando: Date.now(), h };
                if (!h.error) f2.estado = "transmision";
                else if (h.noSeTransmite || h.alReves) { f2.estado = "foto"; f2.texto = h.alReves ? h.error : ""; }
                else { f2.estado = "error"; f2.texto = h.error; }
                fuentes.set(p.ruta, f2);
                return f2;
            });
        return nueva.promesa;
    }

    const ROTULO = {
        buscando: "Buscando si se transmite…",
        transmision: "📡 Se transmite: sale de Lichess",
        foto: "📷 Sin transmisión: sale de la foto",
        error: "No se pudo ver la transmisión",
    };

    function pintarRotulo(p) {
        const f = fuentes.get(p.ruta);
        document.querySelectorAll(".cam-lp-fuente").forEach((s) => {
            if (s.dataset.fuenteDe !== p.ruta) return;
            s.textContent = f ? ROTULO[f.estado] : "";
            s.dataset.fuente = f ? f.estado : "";
            s.title = f && f.texto ? f.texto : "";
        });
    }

    /* Se llama después de pintar la tabla: averigua, de a una (todas comparten la misma ronda de
       Lichess, que queda guardada), cuáles mesas se transmiten. */
    let revisando = false;
    async function revisarFuentes(lista, ctx) {
        lista.forEach(pintarRotulo);
        if (revisando) return;
        revisando = true;
        try {
            for (const p of lista) {
                const f = fuentes.get(p.ruta);
                if (f && f.estado !== "buscando" && Date.now() - f.cuando < (f.estado === "error" ? FUENTE_ERROR_MS : FUENTE_MS)) continue;
                const promesa = fuenteDe(p, ctx);
                pintarRotulo(p);
                await promesa;
                pintarRotulo(p);
            }
        } finally { revisando = false; }
    }

    // ------------------------------------------------------------------ leer

    // La partida de la transmisión, con sus relojes: primero el PGN de esa sola partida (el mismo bloque, 5 KB contra
    // los 27 KB de la ronda entera) y, si no sale, el de la ronda. En la organización salió «Failed to fetch» con el
    // de la ronda (Sub-12 R4 M6, 5/11) justo después de que Lichess contestara si la mesa se transmitía; desde aquí
    // no se pudo repetir (Lichess contesta 200 con «Access-Control-Allow-Origin: *»), así que la defensa es pedir
    // menos, probar cada pedido dos veces y, si aun así no contesta, decirlo en palabras.
    const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
    async function conOtraVez(pedido) {
        try { return await pedido(); } catch (e) { await esperar(1500); return pedido(); }
    }
    async function textoDeLaTransmision(f) {
        const L = window.LichessTransmision;
        const id = f.h.g && f.h.g.id;
        let error = null;
        if (id && L.pgnDePartida) {
            try { return await conOtraVez(() => L.pgnDePartida(f.h.idRonda, id)); } catch (e) { error = e; }
        }
        try { return await conOtraVez(() => L.pgn(f.h.idRonda)); } catch (e) { error = e; }
        if (/failed to fetch|networkerror|load failed/i.test(String(error && error.message))) {
            throw new Error("Lichess no contestó (se cortó la conexión o está frenando por muchas consultas seguidas). Vuelve a intentarlo en un minuto.");
        }
        throw error;
    }

    async function deLaTransmision(f) {
        const L = window.LichessTransmision, TX = window.CentroamericanoTransmisionReloj;
        const texto = await textoDeLaTransmision(f);
        const bloques = String(texto || "").replace(/\r/g, "").split(/\n\s*\n(?=\[)/).filter((b) => /\[\w+\s+"/.test(b));
        const id = f.h.g.id;
        const pl = f.h.g.players || [];
        const bloque = bloques.find((b) => id && new RegExp("\\[(?:GameURL|Site) \"[^\"]*/" + id + "\"\\]").test(b))
            || bloques.find((b) => { const t = L.leerPgn(b, window.Chess)[0]; return t && pl[0] && pl[1] && TX.mismoJugador(t.blancas.nombre, pl[0].name) && TX.mismoJugador(t.negras.nombre, pl[1].name); });
        if (!bloque) throw new Error("La transmisión no trae las jugadas de esta partida todavía.");
        const partida = L.leerPgn(bloque, window.Chess)[0];
        const enCurso = !partida.tags.Result || partida.tags.Result === "*";
        return {
            fuente: "transmision", url: partida.url || f.h.url, enCurso, resultadoTxt: partida.tags.Result || "*",
            pgnTexto: bloque.trim() + "\n",
            resultado: { jugadas: partida.jugadas.map((j) => ({ san: j.san, estado: "leida", escrito: [] })), ilegibleDesde: null, resto: [], hojas: 0 },
            leida: new Date().toISOString(),
        };
    }

    /* Las palabras de UNA foto del bucket, como las devuelve Google Vision. `cual`: «» o « de la planilla 2». */
    async function palabrasDeLaFoto(ruta, decir, cual) {
        decir("Bajando la foto" + cual + "…");
        const { data, error } = await window.sb.storage.from("centroamericano-planillas").createSignedUrl(ruta, 120);
        if (error || !data) throw new Error("No se pudo abrir la foto" + cual + (error ? ": " + error.message : "."));
        const res = await fetch(data.signedUrl);
        if (!res.ok) throw new Error("No se pudo bajar la foto" + cual + ".");
        const foto = await res.blob();
        decir("Leyendo la letra de las planillas" + cual + "…");
        try {
            return (await window.PlanillaOcr.leerFoto(foto, await window.tokenDeSesion(), { maxLado: 2600 })).words;
        } catch (e) {
            // «Failed to fetch» no le dice nada a quien organiza: la función no contestó (no está desplegada, se cayó o
            // no hay conexión). El error con su texto (el tope del día, la sesión vencida) se muestra tal cual.
            if (/failed to fetch|networkerror|load failed/i.test(String(e && e.message)))
                throw new Error("el lector de planillas no contestó. Puede que el servicio de lectura (Google Vision) no esté configurado o se haya caído: avísale a administración. Las partidas que se transmiten salen igual de Lichess.");
            throw e;
        }
    }

    /* De la foto de las planillas y, si la partida fue larga, de las fotos de la planilla 2 y la 3 (`p.siguen`): cada una
       se lee aparte y se pegan en orden (PlanillaReconstruir.encadenar): el renglón 1 de la planilla 2 es la jugada 61. */
    async function deLaFoto(p, decir) {
        const fotos = [p].concat(p.siguen || []);
        const porFoto = [], palabrasDe = [];
        let metodo = "numeros";
        for (let k = 0; k < fotos.length; k++) {
            const words = await palabrasDeLaFoto(fotos[k].ruta, decir, fotos.length > 1 ? " de la planilla " + (k + 1) : "");
            const h = window.PlanillaReconstruir.hojasDeLaFoto(words);
            if (h.metodo === "filas") metodo = "filas";
            porFoto.push(h.hojas);
            // Las palabras de Vision, para «Descargar la lectura» y para afinar el lector con fotos de verdad. Van
            // compactas ([texto, x0, y0, x1, y1]): se guardan en el navegador con la lectura, y así caben cien fotos
            palabrasDe.push((words || []).filter((w) => w && w.text && w.bbox).map((w) => [w.text, w.bbox.x0, w.bbox.y0, w.bbox.x1, w.bbox.y1]));
        }
        if (!porFoto[0].length) throw new Error("No se encontró nada escrito en la foto.");
        const hojas = window.PlanillaReconstruir.encadenar(porFoto);
        decir("Armando la partida…");
        const resultado = await window.PlanillaReconstruir.enHilo(hojas, (x) => decir("Armando la partida… " + Math.round(x * 100) + " %"));
        const datos = { fuente: "foto", hojas, metodo, resultado, palabras: palabrasDe[0], leida: new Date().toISOString() };
        // cuántas planillas seguidas se leyeron (1, 2 o 3) y lo que dijo Vision de las que siguen
        if (fotos.length > 1) { datos.planillas = porFoto.filter((h) => h.length).length; datos.palabrasSiguen = palabrasDe.slice(1); }
        return datos;
    }

    /* La partida leída de la foto va también a Fair Play (Edge Function centroamericano-fair-play, «planilla_guardar»): así
       se miden también las mesas sin tablero electrónico. Las dudosas (?) no se miden. Ver «Las mesas sin tablero
       electrónico: de la foto de las planillas» en docs/decisiones/juegos-y-torneos.md. */
    const MIN_FAIR_PLAY = 20;
    async function mandarAFairPlay(p, datos) {
        const js = datos.resultado.jugadas;
        if (js.length < MIN_FAIR_PLAY) return { ok: false, corta: true, texto: "Fair Play: muy corta para medirla (hacen falta " + MIN_FAIR_PLAY + " medias jugadas legibles)." };
        try {
            let { data, error } = await window.sb.functions.invoke("centroamericano-fair-play", { body: {
                action: "planilla_guardar", tnr: p.tnr, ronda: Number(p.ronda), mesa: Number(p.mesa),
                jugadas: js.map((j) => j.san), dudosas: js.map((j, i) => (j.estado === "dudosa" ? i : -1)).filter((i) => i >= 0) } });
            if (error && error.context && typeof error.context.json === "function") {
                try { const j = await error.context.json(); if (j && j.error) error = new Error(j.error); } catch (e) { /* sin cuerpo */ }
            }
            if (error) throw error;
            if (data && data.error) throw new Error(data.error);
            return { ok: true, texto: data && data.tablero
                ? "Fair Play: esta mesa es un tablero electrónico, se mide de LiveChess."
                : "Enviada a Fair Play: se analiza con las demás partidas" + (data && data.dudosas ? " (las " + data.dudosas + " dudosas no se miden)." : ".") };
        } catch (e) {
            return { ok: false, texto: "No se pudo mandar a Fair Play: " + (e.message || e) };
        }
    }

    // ------------------------------------------------------------------ corregir a mano

    const RESULTADOS = { "1-0": "1-0", "0-1": "0-1", "1/2-1/2": "1/2-1/2", "½-½": "1/2-1/2", "1/2": "1/2-1/2" };

    /* Lo que va en el cuadro de «Corregir a mano»: las jugadas en español, como se ven en la lista, sin las marcas. */
    function textoParaCorregir(datos) {
        let t = "";
        datos.resultado.jugadas.forEach((j, i) => { t += (i % 2 ? "" : (i / 2 + 1) + ". ") + enEspanol(j.san) + (i % 2 ? "\n" : " "); });
        return t.trim() + (datos.resultadoMano ? "\n" + datos.resultadoMano : "");
    }

    /* Lee lo escrito en el cuadro: jugadas en español (R D T A C) o en inglés (K Q R B N), con o sin números, y al
       final, si se quiere, el resultado. Cada jugada se comprueba con chess.js en su posición: la primera que no es
       legal corta, y no se guarda nada. «Rd1» se prueba primero como rey (español) y después como torre (inglés). */
    function leerCorreccion(texto) {
        const palabras = String(texto || "").replace(/\{[^}]*\}/g, " ").replace(/\$\d+/g, " ")
            .replace(/\d+\s*(?:\.+|…)/g, " ").split(/\s+/).filter((x) => x && !/^[*?✎…]+$/.test(x));
        let resultado = null;
        if (palabras.length && RESULTADOS[palabras[palabras.length - 1]]) resultado = RESULTADOS[palabras.pop()];
        const g = new window.Chess();
        const sans = [];
        for (const palabra of palabras) {
            const limpia = palabra.replace(/[!?*✎]+$/, "").replace(/^[0o]-[0o]-[0o]/i, "O-O-O").replace(/^[0o]-[0o]/i, "O-O");
            const m = g.move(enIngles(limpia), { sloppy: true }) || g.move(limpia, { sloppy: true });
            if (!m) return { error: "La " + deQuien(sans.length) + " («" + palabra + "») no es legal en esa posición. No se guardó nada: corrígela y vuelve a guardar." };
            sans.push(m.san);
        }
        if (!sans.length) return { error: "No hay ninguna jugada escrita." };
        return { sans, resultado };
    }

    /* Pone la partida corregida en lugar de la leída. La jugada que quedó igual en su lugar conserva cómo se leyó; la
       que cambió (o es nueva) queda «puesta a mano». Lo leído de la foto se guarda aparte, para poder volver. */
    function aplicarCorreccion(datos, c) {
        const r = datos.resultado;
        if (!datos.original) datos.original = JSON.parse(JSON.stringify(r));
        const antes = r.jugadas;
        const jugadas = c.sans.map((san, i) => (antes[i] && antes[i].san === san ? antes[i] : { san, estado: "mano", escrito: [] }));
        // una partida que estaba cortada y se completó a mano (más jugadas, o con su resultado) deja de ser ilegible
        let ilegibleDesde = r.ilegibleDesde;
        if (ilegibleDesde !== null) ilegibleDesde = jugadas.length > antes.length || c.resultado ? null : jugadas.length;
        datos.resultado = Object.assign({}, r, { jugadas, ilegibleDesde });
        datos.resultadoMano = c.resultado;
    }

    // ------------------------------------------------------------------ aprobar y publicar

    /* Solo los torneos de Pareo Integral: la partida aprobada viaja por la cola de Pareo (la función de la base
       centroamericano_partida_aprobar comprueba que el torneo es de quien aprueba), el Pareo del árbitro principal la
       pasa a su torneo y la publicación automática la lleva a la página pública. Los de chess-results no tienen dónde.
       Ver «Aprobar el PGN: a Pareo Integral y a la página del torneo» en docs/decisiones/juegos-y-torneos.md. */
    const pareoDe = (p, ctx) => { const t = ctx.torneoDe ? ctx.torneoDe(p.tnr) : null; return t && t.fuente === "pareo" && t.pareo_id ? t.pareo_id : null; };
    // lo que ve el público: sin las marcas de «dudosa» (quien aprueba ya la revisó)
    const pgnParaPublicar = (p, datos, ctx) => pgnDe(p, datos, ctx).replace(/\s*\{dudosa\}/g, "").trim();

    /* ¿Ya está en el torneo publicado? Se mira la mesa (la física menos la inicial del torneo) en lo publicado. */
    async function yaPublicada(p, pareoId, pgn) {
        const { data, error } = await window.sb.from("pareo_publicados").select("datos").eq("id", pareoId).maybeSingle();
        if (error || !data) return null;
        const d = data.datos || {};
        const base = Number(d.mesaInicial) > 1 ? Math.floor(Number(d.mesaInicial)) : 1;
        const R = (Array.isArray(d.rondas) ? d.rondas : [])[Number(p.ronda) - 1];
        const m = R && Array.isArray(R.mesas) ? R.mesas[Number(p.mesa) - base] : null;
        return !!m && typeof m.pgn === "string" && m.pgn.trim() === pgn;
    }

    function pgnDe(p, datos, ctx) {
        if (datos.fuente === "transmision") return datos.pgnTexto;
        const enfrentamiento = ctx.enfrentamiento(p).split(" vs ");
        const g = new window.Chess();
        datos.resultado.jugadas.forEach((j) => g.move(j.san));
        let resultado = "*";
        if (datos.resultado.ilegibleDesde === null && g.in_checkmate()) resultado = g.turn() === "w" ? "0-1" : "1-0";
        else if (datos.resultadoMano) resultado = datos.resultadoMano;   // el que se escribió al corregir a mano
        return window.PlanillaReconstruir.aPgn(window.Chess, datos.resultado, {
            Event: ctx.nombreTorneo(p.tnr), Site: "Centroamericano 2026", Round: String(p.ronda),
            // el día de la foto, en hora de Costa Rica (AAAA.MM.DD)
            Date: new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(new Date(p.subida)).replace(/-/g, "."),
            White: enfrentamiento[0] || "?", Black: enfrentamiento[1] || "?", Result: resultado,
            Annotator: "Leída de la foto de las planillas (mesa " + p.mesa + ")" + (datos.original ? " y corregida a mano" : ""),
        });
    }

    // ------------------------------------------------------------------ la vista previa

    function pintar(caja, p, datos, ctx, acciones) {
        const { el } = ctx;
        const r = datos.resultado;
        const js = r.jugadas;
        const deFoto = datos.fuente !== "transmision";
        const cuenta = (e) => js.filter((j) => j.estado === e).length;
        caja.replaceChildren();

        const resumen = el("div", { class: "cam-lp-resumen" });
        // append() escribe «null» si le llega uno: lo que no va se saca antes
        const agregar = (...hijos) => resumen.append(...hijos.filter(Boolean));
        if (deFoto) {
            agregar(
                el("p", { class: "cam-lp-titular", texto: r.ilegibleDesde === null
                    ? "Leída de la foto: la partida entera, " + js.length + " medias jugadas."
                    : js.length ? "Leída de la foto: se pudieron salvar " + js.length + " medias jugadas, hasta la " + deQuien(js.length - 1) + "." : "Leída de la foto: no se pudo reproducir ninguna jugada." }),
                el("p", { texto: cuenta("leida") + " leídas tal cual · " + cuenta("corregida") + " corregidas (*) · " + cuenta("dudosa") + " dudosas (?)" + (cuenta("mano") ? " · " + cuenta("mano") + " puestas a mano (✎)" : "") + (r.hojas === 2 ? " · se leyeron las dos planillas" : r.hojas === 1 ? " · se leyó una sola planilla" : "") 
                    + (datos.planillas > 1 ? " · " + datos.planillas + " planillas seguidas: la partida continúa de una a la otra" : "") }),
                datos.metodo === "filas" ? el("p", { texto: "No se encontraron los números impresos de la planilla: se leyó por filas, que es menos seguro." }) : null);
            const fp = el("p", { class: "cam-lp-fair-play", "data-ok": datos.fairPlay && datos.fairPlay.ok ? "si" : "no", texto: datos.fairPlay ? datos.fairPlay.texto : "Fair Play todavía no tiene esta partida." });
            const otraVez = datos.fairPlay && (datos.fairPlay.ok || datos.fairPlay.corta) ? null : el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "mandar-fair-play", onclick: async (e) => {
                e.currentTarget.disabled = true;
                fp.textContent = "Mandando la partida a Fair Play…";
                datos.fairPlay = await mandarAFairPlay(p, datos);
                guardar(p, datos);
                pintar(caja, p, datos, ctx, acciones);
            } }, "Mandar a Fair Play");
            agregar(fp, otraVez);
        } else {
            agregar(
                el("p", { class: "cam-lp-titular", texto: "De la transmisión en vivo de Lichess: " + js.length + " medias jugadas" + (datos.enCurso ? "." : " · " + datos.resultadoTxt + ".") }),
                datos.enCurso ? el("p", { texto: "La partida sigue en juego: llega hasta donde va la transmisión (que va con atraso). «Actualizar desde la transmisión» trae lo que siga." }) : null,
                datos.url ? el("p", {}, el("a", { href: datos.url, target: "_blank", rel: "noopener", class: "cam-lp-enlace" }, "Verla en Lichess")) : null);
        }
        caja.append(resumen);

        if (deFoto && r.ilegibleDesde !== null) {
            const resto = (r.resto || []).map((h, k) => h.length ? el("li", { texto: (r.hojas === 2 ? "Planilla " + (k + 1) + ": " : "") + h.join(" · ") }) : null).filter(Boolean);
            caja.append(el("div", { class: "cam-lp-ilegible", role: "note" },
                el("strong", { texto: "⚠ Ilegible desde la " + deQuien(r.ilegibleDesde) + "." }),
                el("p", { texto: "Desde ahí ninguna continuación legal se parece a lo escrito, así que no se le inventan jugadas. Lo que dice la planilla de ahí en adelante:" }),
                resto.length ? el("ul", {}, ...resto) : el("p", { texto: "(nada legible)" })));
        }

        // El tablero y los botones para recorrerla
        let pos = js.length;
        const tablero = el("div", { class: "cine-tablero cam-lp-tablero", role: "img" });
        const linea = el("p", { class: "cam-lp-linea", "aria-live": "polite" });
        const lista = el("ol", { class: "cam-lp-lista", "aria-label": "Jugadas de la partida" });
        const g = new window.Chess();
        const fens = [g.fen()], ucis = [null];
        js.forEach((j) => { const m = g.move(j.san); fens.push(g.fen()); ucis.push(m.from + m.to); });
        const botonesJ = js.map((j, i) => el("button", {
            type: "button", class: "cam-lp-jugada cam-lp-" + j.estado, "data-ply": String(i),
            title: deFoto ? ESTADO_TXT[j.estado] + (j.escrito && j.escrito.length ? " · escrito: " + j.escrito.join(" | ") : "") : null,
            onclick: () => ir(i + 1),
        }, enEspanol(j.san) + MARCA[j.estado], j.estado === "mano" ? el("span", { class: "sr-only", texto: " puesta a mano" }) : null));
        for (let i = 0; i < botonesJ.length; i += 2) {
            lista.append(el("li", {}, el("span", { class: "cam-lp-num", texto: (i / 2 + 1) + "." }), botonesJ[i], botonesJ[i + 1] || null));
        }
        function ir(n) {
            pos = Math.max(0, Math.min(js.length, n));
            window.TableroFen.dibujar(tablero, fens[pos], ucis[pos], {});
            tablero.setAttribute("aria-label", "Tablero. " + window.TableroFen.describir(fens[pos]));
            botonesJ.forEach((b, i) => b.setAttribute("aria-current", i === pos - 1 ? "true" : "false"));
            if (pos) botonesJ[pos - 1].scrollIntoView({ block: "nearest" });
            if (!pos) { linea.textContent = "Posición inicial."; return; }
            const j = js[pos - 1];
            linea.textContent = numero(pos - 1) + " " + enEspanol(j.san)
                + (deFoto ? " — " + ESTADO_TXT[j.estado]
                    + (j.escrito && j.escrito.length ? ". En la planilla: «" + j.escrito.join("» y «") + "»" : "")
                    + (j.alternativa ? ". También podría ser " + enEspanol(j.alternativa) : "") : "") + ".";
        }
        const ctl = (texto, etiqueta, f) => el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "aria-label": etiqueta, onclick: f }, texto);
        const controles = el("div", { class: "cam-lp-controles" },
            ctl("⏮", "Al inicio", () => ir(0)), ctl("◀", "Jugada anterior", () => ir(pos - 1)),
            ctl("▶", "Jugada siguiente", () => ir(pos + 1)), ctl("⏭", "Al final", () => ir(js.length)));
        const zona = el("div", { class: "cam-lp-zona" },
            el("div", { class: "cam-lp-izq" }, el("div", { class: "cine-tablero-marco cam-lp-marco" }, tablero), controles, linea),
            el("div", { class: "cam-lp-der" }, deFoto ? el("p", { class: "cam-lp-leyenda", texto: "Sin marca: leída tal cual · * corregida · ? dudosa (revísala en la foto) · ✎ puesta a mano" }) : null, lista));
        zona.addEventListener("keydown", (e) => {
            if (e.key === "ArrowLeft") { e.preventDefault(); ir(pos - 1); }
            if (e.key === "ArrowRight") { e.preventDefault(); ir(pos + 1); }
        });
        caja.append(zona);

        // «Corregir a mano»: las jugadas en un cuadro, para arreglar lo que el lector leyó mal o completar lo ilegible.
        // En un torneo de Pareo Integral, ahí mismo se aprueba: «Aprobar y publicar» guarda lo corregido y manda la
        // partida a Pareo Integral y a la página pública del torneo (lo pidió así el dueño: se aprueba donde se corrige).
        const pareoId = deFoto ? pareoDe(p, ctx) : null;
        const idMano = "lp-mano-" + p.ruta.replace(/[^A-Za-z0-9]/g, "-");
        const cuadro = el("textarea", { class: "cam-campo cam-lp-mano-cuadro", id: idMano + "-cuadro", rows: "8", spellcheck: "false", autocapitalize: "off", autocomplete: "off", "aria-describedby": idMano + "-ayuda" });
        const falloMano = el("p", { class: "cam-fallo", role: "alert" });
        // lo escrito en el cuadro, comprobado; si una jugada no es legal lo dice y devuelve null
        const leerCuadro = () => {
            const c = leerCorreccion(cuadro.value);
            if (!c.error) return c;
            falloMano.textContent = c.error; cuadro.setAttribute("aria-invalid", "true"); cuadro.focus();
            return null;
        };
        const editor = el("div", { class: "cam-lp-mano-editor", id: idMano, hidden: true },
            el("label", { for: idMano + "-cuadro", class: "cam-lp-mano-rotulo", texto: "Las jugadas de la partida" }),
            cuadro,
            el("p", { class: "cam-lp-nota", id: idMano + "-ayuda", texto: "Cambia, agrega o quita jugadas. Las piezas, en español (R D T A C) o en inglés (K Q R B N); los números son opcionales. Al final puedes poner el resultado: 1-0, 0-1 o 1/2-1/2. Cada jugada se comprueba en el tablero: si una no es legal, se dice cuál y no se guarda."
                + (pareoId ? " «Aprobar y publicar» guarda lo que está en el cuadro y lo manda a Pareo Integral y a la página pública del torneo." : "") }),
            falloMano,
            el("div", { class: "cam-acciones" },
                pareoId ? el("button", { type: "button", class: "cam-btn cam-btn-chico", "data-accion": "aprobar-pgn", onclick: async (e) => {
                    const c = leerCuadro();
                    if (!c) return;
                    const boton = e.currentTarget;
                    // lo que está en el cuadro es lo que se aprueba: si cambió algo, primero queda guardado como corrección
                    const cambio = c.sans.join(" ") !== js.map((x) => x.san).join(" ") || (c.resultado || null) !== (datos.resultadoMano || null);
                    if (cambio) { aplicarCorreccion(datos, c); guardar(p, datos); }
                    const rr = datos.resultado;
                    const dudosas = rr.jugadas.filter((x) => x.estado === "dudosa").length;
                    const si = await window.Avisos.confirmar(
                        "La partida de la mesa " + p.mesa + " (" + ctx.enfrentamiento(p) + ", ronda " + p.ronda + ") se carga en Pareo Integral y queda a la vista del público en la página del torneo."
                        + (dudosas ? " Todavía tiene " + dudosas + (dudosas === 1 ? " jugada dudosa" : " jugadas dudosas") + " (?): revísala en la foto antes de publicarla." : "")
                        + (rr.ilegibleDesde !== null ? " Está incompleta: llega hasta la " + deQuien(rr.jugadas.length - 1) + "." : ""),
                        { titulo: "¿Aprobar y publicar esta partida?", aceptar: "Aprobar y publicar", cancelar: "Todavía no" });
                    if (si) {
                        boton.disabled = true;
                        const paraPublicar = pgnParaPublicar(p, datos, ctx);
                        const { data, error } = await window.sb.rpc("centroamericano_partida_aprobar", { p_tnr: p.tnr, p_ronda: Number(p.ronda), p_mesa: Number(p.mesa), p_pgn: paraPublicar });
                        if (error || !data || !data.ok) {
                            fallosAprobar.set(p.ruta, "No se pudo aprobar: " + ((error && error.message) || "la base no contestó") + ". No se publicó nada" + (cambio ? "; la corrección sí quedó guardada." : "."));
                        } else {
                            datos.aprobada = { cuando: new Date().toISOString(), pgn: paraPublicar };
                            guardar(p, datos);
                        }
                    }
                    // «Todavía no» sin haber cambiado nada: el cuadro sigue abierto, como estaba
                    if (!si && !cambio) return;
                    if (cambio) await trasCorregir(); else pintar(caja, p, datos, ctx, acciones);
                } }, "Aprobar y publicar") : null,
                el("button", { type: "button", class: "cam-btn cam-btn-chico" + (pareoId ? " cam-btn-claro" : ""), "data-accion": "guardar-mano", onclick: async (e) => {
                    const c = leerCuadro();
                    if (!c) return;
                    e.currentTarget.disabled = true;
                    aplicarCorreccion(datos, c);
                    await trasCorregir();
                } }, pareoId ? "Guardar sin publicar" : "Guardar la corrección"),
                el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "cancelar-mano", onclick: () => abrirEditor(false) }, "Cancelar")));
        const botonMano = deFoto ? el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "corregir-a-mano", "aria-expanded": "false", "aria-controls": idMano, onclick: () => abrirEditor(editor.hidden) }, pareoId ? "Corregir y aprobar" : "Corregir a mano") : null;
        function abrirEditor(abrir) {
            editor.hidden = !abrir;
            botonMano.setAttribute("aria-expanded", abrir ? "true" : "false");
            if (!abrir) { botonMano.focus(); return; }
            cuadro.value = textoParaCorregir(datos);
            cuadro.removeAttribute("aria-invalid");
            falloMano.textContent = "";
            cuadro.focus();
        }
        // la partida cambió a mano: se guarda en este navegador, va otra vez a Fair Play (la que mide es la corregida) y se repinta
        async function trasCorregir() {
            guardar(p, datos);
            if (datos.resultado.jugadas.length >= MIN_FAIR_PLAY || !(datos.fairPlay && datos.fairPlay.ok)) datos.fairPlay = await mandarAFairPlay(p, datos);
            guardar(p, datos);
            pintar(caja, p, datos, ctx, acciones);
        }

        // En qué va la aprobación (escrito, no solo en color) y el enlace a la página pública. El botón está en el cuadro de corregir.
        let zonaAprobar = null;
        if (pareoId && js.length) {
            const paraPublicar = pgnParaPublicar(p, datos, ctx);
            const vigente = !!datos.aprobada && datos.aprobada.pgn === paraPublicar;
            const fallo = fallosAprobar.get(p.ruta);
            fallosAprobar.delete(p.ruta);
            const estadoAp = el("p", { class: "cam-lp-aprobada-estado", role: "status", "data-estado": fallo ? "fallo" : vigente ? "enviada" : datos.aprobada ? "cambio" : "sin-aprobar",
                texto: fallo || (vigente ? "✓ Aprobada " + window.HoraCR.fechaHora(datos.aprobada.cuando) + " · Comprobando si ya está en la página del torneo…"
                    : datos.aprobada ? "⚠ La partida cambió después de aprobarla: lo que ve el público es la versión anterior. Para publicar esta, apruébala otra vez en «Corregir y aprobar»."
                        : "Todavía no está aprobada: el público no la ve. Se aprueba en «Corregir y aprobar», con las jugadas a la vista.") });
            zonaAprobar = el("div", { class: "cam-lp-aprobar" }, estadoAp,
                el("div", { class: "cam-acciones" },
                    el("a", { class: "cam-lp-enlace", href: "torneos-pareo.html#t=" + encodeURIComponent(pareoId) + "&v=rondas", target: "_blank", rel: "noopener", "data-accion": "ver-pagina-torneo" }, "Ver la página pública del torneo")));
            if (vigente && !fallo) {
                yaPublicada(p, pareoId, paraPublicar).then((ya) => {
                    estadoAp.dataset.estado = ya ? "publicada" : "enviada";
                    estadoAp.textContent = "✓ Aprobada " + window.HoraCR.fechaHora(datos.aprobada.cuando) + " · " + (ya
                        ? "Ya está en Pareo Integral y en la página pública del torneo."
                        : "Va en camino: Pareo Integral la toma cuando la computadora del árbitro principal tiene el torneo abierto, y de ahí sale sola a la página del torneo.");
                }).catch(() => { estadoAp.textContent = "✓ Aprobada " + window.HoraCR.fechaHora(datos.aprobada.cuando) + " · No se pudo comprobar si ya está en la página del torneo."; });
            }
        }

        const pgn = pgnDe(p, datos, ctx);
        // sin tildes ni eñes en el NOMBRE del archivo (algunos navegadores lo cambian por «download»); dentro, tal cual
        const nombre = ("Mesa " + String(p.mesa).padStart(2, "0") + " - Ronda " + p.ronda + " - " + ctx.enfrentamiento(p))
            .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w .,()-]/g, "") + ".pgn";
        // el enlace va DENTRO de la fila (con un modal abierto en la página, lo de afuera queda inerte)
        const bajar = (texto, tipo, archivo) => {
            const a = el("a", { href: URL.createObjectURL(new Blob([texto], { type: tipo })), download: archivo, hidden: true });
            caja.append(a); a.click(); a.remove();
        };
        caja.append(el("div", { class: "cam-acciones cam-lp-acciones" },
            el("button", { type: "button", class: "cam-btn cam-btn-chico", "data-accion": "bajar-pgn", onclick: () => bajar(pgn, "application/x-chess-pgn", nombre) }, "Descargar el PGN"),
            el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", onclick: async (e) => {
                const b = e.currentTarget;
                try { await navigator.clipboard.writeText(pgn); b.textContent = "PGN copiado ✓"; } catch (err) { ctx.avisar("No se pudo copiar: bájalo con «Descargar el PGN».", true); }
            } }, "Copiar el PGN"),
            botonMano,
            deFoto && datos.original ? el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "deshacer-mano", onclick: async (e) => {
                e.currentTarget.disabled = true;
                datos.resultado = datos.original;
                delete datos.original;
                delete datos.resultadoMano;
                await trasCorregir();
            } }, "Volver a lo leído de la foto") : null,
            deFoto ? el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "bajar-lectura", onclick: () => {
                if (!datos.palabras) { ctx.avisar("Esta lectura se guardó antes de que se pudiera descargar: toca «Volver a leer la foto» y después descárgala.", true); return; }
                bajar(JSON.stringify(lecturaParaRevisar(p, datos, ctx), null, 1), "application/json", "lectura-mesa-" + String(p.mesa).padStart(2, "0") + "-ronda-" + p.ronda + "-" + p.tnr + ".json");
            } }, "Descargar la lectura") : null,
            deFoto
                ? el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "volver-a-leer", onclick: acciones.leerFoto }, "Volver a leer la foto")
                : el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "actualizar-transmision", onclick: acciones.generar }, "Actualizar desde la transmisión")),
            deFoto ? editor : null,
            zonaAprobar,
            el("p", { class: "cam-lp-nota", texto: deFoto
                ? "Leída " + window.HoraCR.fechaHora(datos.leida) + ". Es una ayuda para revisar: nada de esto cambia ningún resultado. «Volver a leer» gasta otra lectura" + (datos.original ? " y borra lo corregido a mano, que queda guardado solo en este navegador." : ".")
                : "Traída " + window.HoraCR.fechaHora(datos.leida) + " de la transmisión: son las jugadas del tablero electrónico, sin leer ninguna planilla." }));
        ir(js.length);
    }

    /* «Descargar la lectura»: lo arma PlanillaReconstruir.lectura() (una sola copia con el Lector de planilla).
       Trae lo que está escrito en la planilla, también los nombres del encabezado: es para quien organiza y para
       revisar, nunca para el repositorio. */
    function lecturaParaRevisar(p, datos, ctx) {
        // `partida` es siempre lo que salió del lector; si se corrigió a mano, `corregidaAMano` trae cómo quedó (sirve de
        // respuesta buena para afinar el corrector)
        return window.PlanillaReconstruir.lectura("Lectura de la foto de las planillas («Generar PGN», Centroamericano 2026)",
            Object.assign({ torneo: ctx.nombreTorneo(p.tnr), tnr: p.tnr, ronda: p.ronda, mesa: p.mesa, subida: p.subida,
                corregidaAMano: datos.original ? { jugadas: datos.resultado.jugadas.map((j) => j.san), resultado: datos.resultadoMano || null } : null },
                // la partida larga: lo que leyó Vision de la planilla 2 y de la 3, cada una por separado (se pueden pasar a hojasDeLaFoto())
                datos.palabrasSiguen ? { planillas: datos.planillas, continuacion: datos.palabrasSiguen.map((ws) => ws.map((w) => ({ text: w[0], bbox: { x0: w[1], y0: w[2], x1: w[3], y1: w[4] } }))) } : {}),
            datos.original ? Object.assign({}, datos, { resultado: datos.original }) : datos);
    }

    async function generar(p, caja, ctx, opciones) {
        const o = opciones || {};
        const { el } = ctx;
        const estado = el("p", { class: "cam-lp-estado", role: "status" });
        caja.replaceChildren(estado);
        const decir = (t) => { estado.textContent = t; };
        const acciones = { generar: () => generar(p, caja, ctx, { sinGuardado: true }), leerFoto: () => generar(p, caja, ctx, { foto: true, sinGuardado: true }) };
        try {
            const ya = !o.sinGuardado && guardado(p);
            if (ya) { pintar(caja, p, ya, ctx, acciones); return; }
            let datos;
            if (!o.foto) {
                decir("Buscando la mesa en la transmisión de Lichess…");
                if (o.sinGuardado) fuentes.delete(p.ruta);
                const f = await fuenteDe(p, ctx);
                pintarRotulo(p);
                if (f.estado === "transmision") {
                    decir("Trayendo la partida de la transmisión…");
                    datos = await deLaTransmision(f);
                    if (!datos.enCurso) guardar(p, datos);
                } else if (f.estado === "error") {
                    // no se sabe si se transmite: no se gasta una lectura sin preguntar
                    caja.replaceChildren(el("p", { class: "cam-lp-estado", role: "status", texto: f.texto }),
                        el("div", { class: "cam-acciones" },
                            el("button", { type: "button", class: "cam-btn cam-btn-chico", onclick: () => { fuentes.delete(p.ruta); generar(p, caja, ctx, o); } }, "Probar otra vez"),
                            el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "leer-foto", onclick: acciones.leerFoto }, "Leer la foto de todos modos")));
                    return;
                }
            }
            if (!datos) {
                // lo que ya se aprobó sigue publicado aunque se vuelva a leer la foto: se conserva para decirlo
                const previa = guardado(p);
                datos = await deLaFoto(p, decir);
                if (previa && previa.aprobada) datos.aprobada = previa.aprobada;
                decir("Mandando la partida a Fair Play…");
                datos.fairPlay = await mandarAFairPlay(p, datos);
                guardar(p, datos);
            }
            pintar(caja, p, datos, ctx, acciones);
        } catch (e) {
            decir("No se pudo generar el PGN: " + (e.message || e));
        }
    }

    // ------------------------------------------------------------------ en la tabla

    /* El botón de la fila y su rótulo de dónde sale la partida. */
    function botones(p, ctx, columnas) {
        const { el } = ctx;
        const abierto = abiertos.has(p.ruta);
        const id = "lp-" + p.ruta.replace(/[^A-Za-z0-9]/g, "-");
        const b = el("button", {
            type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "generar-pgn",
            "aria-expanded": abierto ? "true" : "false", "aria-controls": id,
            onclick: () => alternar(p, ctx, columnas, b, id),
        }, abierto ? "Ocultar la partida" : "Generar PGN");
        const rotulo = el("span", { class: "cam-lp-fuente" });
        rotulo.dataset.fuenteDe = p.ruta;
        return [b, rotulo];
    }

    function alternar(p, ctx, columnas, b, id) {
        if (abiertos.has(p.ruta)) {
            abiertos.get(p.ruta).remove();
            abiertos.delete(p.ruta);
            b.setAttribute("aria-expanded", "false");
            b.textContent = "Generar PGN";
            return;
        }
        const caja = ctx.el("div", { class: "cam-lp" });
        const fila = ctx.el("tr", { class: "cam-lp-fila", id }, ctx.el("td", { colspan: String(columnas) }, caja));
        b.closest("tr").after(fila);
        abiertos.set(p.ruta, fila);
        b.setAttribute("aria-expanded", "true");
        b.textContent = "Ocultar la partida";
        generar(p, caja, ctx);
    }

    /* El enlace directo al PGN de todas las partidas transmitidas de una categoría y una ronda, para recolectarlas de
       una vez: va en el encabezado de cada torneo y ronda de la tabla (`.cam-pl-tx`, con data-tnr y data-ronda). */
    const rondas = new Map();   // "tnr|ronda" → { cuando, r } (r: la ronda transmitida o null)
    let revisandoGrupos = false;
    async function revisarGrupos(ctx) {
        if (revisandoGrupos || !window.CentroamericanoTransmisionReloj) return;
        revisandoGrupos = true;
        try {
            for (const s of [...document.querySelectorAll(".cam-pl-tx")]) {
                const clave = s.dataset.tnr + "|" + s.dataset.ronda;
                let x = rondas.get(clave);
                if (!x || Date.now() - x.cuando > FUENTE_MS) {
                    let r = null;
                    try { r = await window.CentroamericanoTransmisionReloj.rondaTransmitida({ torneo: ctx.nombreTorneo(s.dataset.tnr), ronda: Number(s.dataset.ronda) }); } catch (e) { r = null; }
                    x = { cuando: Date.now(), r };
                    rondas.set(clave, x);
                }
                document.querySelectorAll('.cam-pl-tx[data-tnr="' + CSS.escape(s.dataset.tnr) + '"][data-ronda="' + CSS.escape(s.dataset.ronda) + '"]').forEach((t) => {
                    t.replaceChildren();
                    if (!x.r) return;
                    t.append(" · ", ctx.el("a", { href: x.r.pgn, class: "cam-pl-tx-enlace", rel: "noopener", "data-accion": "pgn-ronda" },
                        "📡 PGN de las " + x.r.partidas + " partidas transmitidas"), " · ",
                        ctx.el("a", { href: x.r.url, class: "cam-pl-tx-enlace", target: "_blank", rel: "noopener" }, "verlas en Lichess"));
                });
            }
        } finally { revisandoGrupos = false; }
    }

    /* La fila abierta de esta foto (la misma, con lo que ya tenía), para volver a ponerla al repintar. */
    const detalle = (p) => abiertos.get(p.ruta) || null;

    window.CentroamericanoLeerPartida = { botones, detalle, revisarFuentes, revisarGrupos };
})();

/*! rev bfb5bbb0d2d82f9f */
