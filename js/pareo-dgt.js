/* El código de pareo-dgt.html: «Pareo para DGT», herramienta con licencia
   (tengo_herramienta('pareo-dgt'); quien administra la tiene sin licencia).

   Se sube la ronda a chess-results como siempre; esta página la ve salir
   (Edge Function pareo-dgt, cada 30 s mientras vigila) y:
   - arma el PGN de la ronda para importar en DGT LiveChess (js/pareo/dgt.js),
     solo con las mesas que se transmiten («1-2» de 100), y lo guarda en la
     carpeta elegida, o lo baja a Descargas;
   - le da a quien llena la pestaña «Tournament» de LiveChess (que no se puede
     escribir desde afuera) cada dato listo para copiar: «Datos para
     LiveChess», en la tarjeta de cada torneo;
   - si hay un token de Lichess, crea el torneo de la transmisión (uno por
     torneo de chess-results) y cada ronda, y le empuja el mismo PGN para
     que el pareo se vea antes de la primera jugada. Las jugadas las sube
     Lichess Broadcaster desde la carpeta de LiveChess;
   - si quien la usa administra, publica cada torneo en «Torneos» de la
     página, con su sala de cine (js/pareo-dgt-sala.js).

   Lo que ya se hizo con cada torneo (qué rondas tienen archivo, sus ids en
   Lichess) queda en localStorage de esta computadora: al recargar no se
   repite nada ni se crea una ronda dos veces en Lichess. El token de
   Lichess va en sessionStorage, o en localStorage si se pide recordarlo. La
   página habla con lichess.org directo en lo que está bajo /api/; crear el
   torneo y la ronda pasa por la Edge Function, que usa el token para ese
   pedido y no lo guarda (ver lichess() abajo).

   Ver «Pareo para DGT» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";

    const CLAVE = "pareo-dgt";
    const CLAVE_TOKEN = "pareo-dgt-token";
    const CADA_MS = 30_000;
    const LICHESS = "https://lichess.org";
    const FUNCION = window.SUPABASE_URL + "/functions/v1/pareo-dgt";
    const $ = (id) => document.getElementById(id);

    // ------------------------------------------------------------ estado

    function leerEstado() {
        try {
            const e = JSON.parse(localStorage.getItem(CLAVE) || "{}");
            const torneos = (Array.isArray(e.torneos) ? e.torneos : []).map((t) => {
                // Antes eran «Desde la mesa» y «Hasta la mesa».
                if (t.mesas === undefined) t.mesas = t.desde > 1 || t.hasta ? PareoDGT.leerMesas((t.desde || 1) + "-" + (t.hasta || 999)).mesas : "";
                delete t.desde;
                delete t.hasta;
                return t;
            });
            return { torneos, sinTildes: !!e.sinTildes, ritmo: e.ritmo || "blitz",
                     visibilidad: e.visibilidad || "public", lugar: e.lugar || "", crearRondas: e.crearRondas !== false, copiaPrivada: !!e.copiaPrivada,
                     retraso: PareoDGT.minutosDeRetraso(e.retraso) };
        } catch (_) {
            return { torneos: [], sinTildes: false, ritmo: "blitz", visibilidad: "public", lugar: "", crearRondas: true, copiaPrivada: false, retraso: 0 };
        }
    }
    const estado = leerEstado();
    function guardar() {
        try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch (_) { /* sin almacenamiento: sigue en memoria */ }
    }

    function leerToken() {
        try { return sessionStorage.getItem(CLAVE_TOKEN) || localStorage.getItem(CLAVE_TOKEN) || ""; } catch (_) { return ""; }
    }
    let token = leerToken();
    let usuarioLichess = "";
    let carpeta = null;          // FileSystemDirectoryHandle: no sobrevive a recargar
    let vigilando = null;        // el setInterval
    let revisando = false;
    const abiertos = new Set();  // los «Datos para LiveChess» que se dejaron abiertos: pintarTorneos() rehace la lista en cada revisión

    // ------------------------------------------------------------ la bitácora

    function anotar(texto, opciones) {
        const o = opciones || {};
        const li = document.createElement("li");
        li.className = "rounded-lg px-3 py-2 " + (o.importante ? "bg-accent-100 text-brand-900 dark:bg-brand-800 dark:text-white font-semibold" : o.error ? "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200" : "bg-brand-50 text-brand-800 dark:bg-brand-950 dark:text-brand-100");
        const hora = document.createElement("span");
        hora.className = "font-mono mr-2";
        hora.textContent = HoraCR.hora(new Date(), { hour: "numeric", minute: "2-digit", second: "2-digit" });
        li.append(hora, document.createTextNode(texto));
        for (const b of o.botones || []) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "ml-2 underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            btn.textContent = b.texto;
            btn.addEventListener("click", b.accion);
            li.append(btn);
        }
        for (const e of o.enlaces || []) {
            const a = document.createElement("a");
            a.href = e.href;
            a.target = "_blank";
            a.rel = "noopener";
            a.className = "ml-2 underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            a.textContent = e.texto;
            li.append(a);
        }
        $("bitacora").prepend(li);
        $("bitacora-vacia").hidden = true;
        while ($("bitacora").children.length > 200) $("bitacora").lastElementChild.remove();
    }

    // ------------------------------------------------------------ chess-results

    async function funcion(cuerpo) {
        const res = await fetch(FUNCION, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": "Bearer " + await window.tokenDeSesion(), "apikey": window.SUPABASE_ANON_KEY },
            body: JSON.stringify(cuerpo),
        });
        const r = await res.json().catch(() => ({}));
        if (!res.ok || r.error) throw new Error(window.errorDeFuncion(res, r));
        return r;
    }
    const leerPareo = (tnr, rd) => funcion(rd ? { tnr, rd } : { tnr });

    // ------------------------------------------------------------ los archivos

    async function elegirCarpeta() {
        if (!window.showDirectoryPicker) {
            await Avisos.alerta("Este navegador no deja elegir una carpeta. Los archivos se bajan a Descargas: ábrela desde LiveChess al importar. Para elegir la carpeta, usa Chrome o Edge en la computadora.", { titulo: "Sin carpeta" });
            return;
        }
        try {
            carpeta = await window.showDirectoryPicker({ id: "pareo-dgt", mode: "readwrite" });
            $("carpeta-texto").textContent = "Los archivos se guardan en la carpeta «" + carpeta.name + "». Al recargar la página hay que volver a elegirla.";
            anotar("Carpeta elegida: «" + carpeta.name + "».");
        } catch (e) {
            if (e && e.name !== "AbortError") anotar("No se pudo usar esa carpeta: " + e.message, { error: true });
        }
    }

    // El nombre del archivo de una ronda, con el nombre de hoy: el guardado
    // (r.archivo) puede ser de antes de que cada categoría llevara el suyo.
    const archivoDe = (t, n) => PareoDGT.nombreArchivo(t.nombre, n, estado.torneos.map((x) => x.nombre));

    // Otra vez el PGN de la última ronda de cada torneo, uno detrás del otro.
    function bajarTodos() {
        const hechos = [];
        for (const t of estado.torneos) {
            const n = Math.max(0, ...Object.keys(t.rondas || {}).filter((k) => t.rondas[k].pgn).map(Number));
            if (!n) continue;
            bajar(archivoDe(t, n), t.rondas[String(n)].pgn);
            hechos.push(archivoDe(t, n));
        }
        $("bajar-todos-estado").textContent = hechos.length ? "En Descargas: " + hechos.join(", ") + "." : "Todavía no hay ninguna ronda para bajar.";
        if (hechos.length) anotar("Bajados otra vez: " + hechos.join(", ") + ".");
    }

    function bajar(nombre, textoPgn) {
        const url = URL.createObjectURL(new Blob([textoPgn], { type: "application/x-chess-pgn" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = nombre;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }

    // Lo deja en la carpeta (reemplazando el que se llame igual) o lo baja.
    async function guardarArchivo(nombre, textoPgn) {
        if (carpeta) {
            try {
                if ((await carpeta.queryPermission({ mode: "readwrite" })) !== "granted") throw new Error("sin permiso");
                const f = await carpeta.getFileHandle(nombre, { create: true });
                const w = await f.createWritable();
                await w.write(textoPgn);
                await w.close();
                return "en la carpeta «" + carpeta.name + "»";
            } catch (e) {
                anotar("No se pudo escribir en la carpeta (" + e.message + "): se baja a Descargas.", { error: true });
            }
        }
        bajar(nombre, textoPgn);
        return "en Descargas";
    }

    // ------------------------------------------------------------ Lichess

    // Lo que Lichess contestó, o el error escrito para la bitácora.
    function respuestaLichess(status, r) {
        if (status >= 200 && status < 300) return r;
        if (status === 401) throw new Error("Lichess no aceptó el token (¿lo copiaste entero? ¿tiene el permiso de transmisiones?)");
        if (status === 429) throw new Error("Lichess pide esperar un minuto antes de seguir");
        const err = typeof r.error === "string" ? r.error : r.error ? JSON.stringify(r.error) : "respondió " + status;
        throw new Error("Lichess: " + err);
    }

    // Las direcciones de Lichess que empiezan con /api/ (la cuenta, empujar el
    // pareo) aceptan pedidos de otra página y se llaman directo. Crear el
    // torneo y la ronda (/broadcast/new, /broadcast/{id}/new) no: su consulta
    // previa de CORS da 403 y el navegador corta con «Failed to fetch». Esas
    // dos las hace la Edge Function pareo-dgt con el token, que no lo guarda.
    async function lichess(ruta, opciones) {
        const o = opciones || {};
        if (!/^\/api\//.test(ruta)) {
            const res = await fetch(FUNCION, {
                method: "POST",
                headers: { "Content-Type": "application/json", "Authorization": "Bearer " + await window.tokenDeSesion(), "apikey": window.SUPABASE_ANON_KEY },
                body: JSON.stringify({ accion: "lichess", token, ruta, form: o.form || [] }),
            });
            const r = await res.json().catch(() => ({}));
            if (!res.ok || r.error) throw new Error(window.errorDeFuncion(res, r));
            return respuestaLichess(r.status, r.datos || {});
        }
        const headers = { Authorization: "Bearer " + token };
        let body;
        if (o.form) { body = new URLSearchParams(o.form); }
        else if (o.texto !== undefined) { body = o.texto; headers["Content-Type"] = "text/plain; charset=utf-8"; }
        const res = await fetch(LICHESS + ruta, { method: o.method || (body ? "POST" : "GET"), headers, body });
        return respuestaLichess(res.status, await res.json().catch(() => ({})));
    }

    async function conectar(nuevo) {
        token = nuevo;
        try {
            const cuenta = await lichess("/api/account");
            usuarioLichess = cuenta.username || cuenta.id || "";
            try {
                sessionStorage.setItem(CLAVE_TOKEN, token);
                if ($("recordar-token").checked) localStorage.setItem(CLAVE_TOKEN, token);
                else localStorage.removeItem(CLAVE_TOKEN);
            } catch (_) { /* sin almacenamiento: queda en memoria */ }
            pintarLichess();
            return true;
        } catch (e) {
            token = "";
            usuarioLichess = "";
            pintarLichess(e.message);
            return false;
        }
    }

    function desconectar() {
        token = "";
        usuarioLichess = "";
        try { sessionStorage.removeItem(CLAVE_TOKEN); localStorage.removeItem(CLAVE_TOKEN); } catch (_) { /* nada */ }
        $("token").value = "";
        pintarLichess();
    }

    function pintarLichess(error) {
        const conectado = !!(token && usuarioLichess);
        document.dispatchEvent(new CustomEvent("pareo-dgt:cambio"));
        $("lichess-estado").textContent = error ? "No se conectó: " + error + "." : conectado ? "Conectado a Lichess como " + usuarioLichess + "." : "Sin conectar.";
        $("lichess-estado").className = "text-sm font-semibold mt-2 " + (error ? "text-red-700 dark:text-red-300" : "text-brand-700 dark:text-brand-200");
        $("btn-desconectar").hidden = !conectado;
        $("btn-crear-torneos").disabled = !conectado || !estado.torneos.length;
    }

    // El torneo en Lichess, si todavía no está. Devuelve su id, o null.
    async function torneoLichess(t) {
        if (t.lichess && t.lichess.id) return t.lichess.id;
        if (!token || !usuarioLichess) return null;
        const r = await lichess("/broadcast/new", { form: PareoDGT.formTorneo({
            nombre: t.nombre, ritmo: estado.ritmo, visibilidad: estado.visibilidad, lugar: estado.lugar, tnr: t.tnr,
            descripcion: "Pareo y clasificación oficiales en [chess-results](https://chess-results.com/tnr" + t.tnr + ".aspx?lan=2).",
        }) });
        t.lichess = { id: r.tour.id, url: r.tour.url };
        guardar();
        pintarTorneos();
        anotar("«" + t.nombre + "»: torneo creado en Lichess.", { enlaces: [{ href: r.tour.url, texto: "Verlo en Lichess" }] });
        salaEnTorneos(t);
        return t.lichess.id;
    }

    // La sala del torneo en «Torneos» de la página (js/pareo-dgt-sala.js: solo
    // quien administra, con la casilla marcada y la transmisión pública). Nunca
    // frena a Lichess: si falla, se anota y se crea a mano.
    async function salaEnTorneos(t) {
        if (!window.PareoDGTSala) return;
        try {
            const s = await PareoDGTSala.publicar(t, estado.visibilidad);
            if (!s) return;
            t.sala = { clave: s.clave };
            guardar();
            anotar("«" + t.nombre + "»: " + (s.yaEstaba ? "ya tenía su sala en Torneos de la página." : "publicado en Torneos de la página, con su sala de cine."),
                { enlaces: [{ href: "transmision.html?torneo=" + encodeURIComponent(s.clave), texto: "Ver la sala" }] });
        } catch (e) {
            anotar("«" + t.nombre + "»: no se pudo publicar su sala en Torneos (" + e.message + "). Créala a mano en Administración, Torneos.", { error: true });
        }
    }

    // La copia privada y sin atraso para los árbitros (si está marcada): el mismo torneo, otra vez, privado. Se crea
    // aparte del público (puede que el público ya existiera) y nunca lo frena: si falla, se anota y se reintenta.
    // Con retraso, la copia sin atraso va siempre: lo nuestro (la Mesa de
    // árbitros, sus tablets) lee en vivo aunque el público vea con atraso.
    const copiaPrivada = () => estado.copiaPrivada || estado.retraso > 0;
    function pintarRetraso() {
        const m = estado.retraso;
        $("copia-privada").checked = copiaPrivada();
        $("copia-privada").disabled = m > 0;
        $("copia-privada-nota").textContent = m > 0 ? "Con retraso va siempre." : "";
        if (!$("retraso-estado").dataset.fijo) $("retraso-estado").textContent = m ? "El público ve cada jugada " + m + " minuto" + (m === 1 ? "" : "s") + " después." : "En vivo.";
    }
    // Cambiar el retraso: las rondas nuevas lo llevan, y la ronda actual de
    // cada torneo que ya está en Lichess se edita (Lichess pide todos los
    // campos de la ronda: el nombre y la hora van otra vez).
    async function cambiarRetraso() {
        const m = PareoDGT.minutosDeRetraso($("retraso").value);
        $("retraso").value = String(m);
        if (m === estado.retraso) return;
        estado.retraso = m;
        guardar();
        pintarRetraso();
        document.dispatchEvent(new CustomEvent("pareo-dgt:retraso"));   // la sala con retraso usa el mismo
        const actuales = estado.torneos.map((t) => [t, t.ultima && t.rondas && t.rondas[String(t.ultima.ronda)]]).filter(([, r]) => r && r.lichess);
        if (!actuales.length || !token) return;
        const el = $("retraso-estado");
        el.dataset.fijo = "1";
        el.textContent = "Cambiando el retraso en Lichess…";
        const fallas = [];
        for (const [t, r] of actuales) {
            try {
                const pareo = r.pareo || {};
                await lichess("/broadcast/round/" + r.lichess.id + "/edit", { form: PareoDGT.formRonda({ ronda: t.ultima.ronda, inicio: PareoDGT.inicioRonda(pareo.fecha, pareo.hora), retraso: m }) });
            } catch (e) { fallas.push(t.nombre + " (" + e.message + ")"); }
        }
        delete el.dataset.fijo;
        pintarRetraso();
        const hecho = actuales.length - fallas.length;
        anotar("Retraso de la transmisión pública: " + (m ? m + " min" : "en vivo") + (hecho ? "; cambiado en la ronda actual de " + hecho + " torneo" + (hecho === 1 ? "" : "s") : "") + "." +
            (fallas.length ? " No se pudo cambiar en: " + fallas.join(", ") + ". Ponlo a mano en Lichess, en la ronda (Retraso)." : ""), fallas.length ? { error: true } : {});
        // La copia privada de las rondas que ya estaban, en la próxima revisión de chess-results.
    }

    async function torneoPrivado(t) {
        if (!copiaPrivada()) return null;
        if (t.privada && t.privada.id) return t.privada.id;
        if (!token || !usuarioLichess) return null;
        const r = await lichess("/broadcast/new", { form: PareoDGT.formTorneo({
            nombre: (t.nombre + " · árbitros").slice(0, 80), ritmo: estado.ritmo, visibilidad: "private", lugar: estado.lugar, tnr: t.tnr,
            descripcion: "Copia privada y sin atraso para los árbitros. No se comparte.",
        }) });
        t.privada = { id: r.tour.id, url: r.tour.url };
        guardar();
        pintarPrivadas();
        anotar("«" + t.nombre + "»: copia privada para los árbitros creada en Lichess.", { enlaces: [{ href: r.tour.url, texto: "Verla en Lichess" }] });
        return t.privada.id;
    }
    async function rondaPrivada(t, datos, pgn) {
        try {
            const idTorneo = await torneoPrivado(t);
            if (!idTorneo) return;
            const r = t.rondas[String(datos.ronda)];
            if (!r.privada) r.privada = await rondaQueYaEsta(idTorneo, datos.ronda) || undefined;
            if (!r.privada) {
                const nueva = await lichess("/broadcast/" + idTorneo + "/new", { form: PareoDGT.formRonda({ ronda: datos.ronda, inicio: PareoDGT.inicioRonda(datos.fecha, datos.hora) }) });
                r.privada = { id: nueva.round.id, url: nueva.round.url };
                guardar();
            }
            if (!r.privadaEmpujada) { await lichess("/api/broadcast/round/" + r.privada.id + "/push", { texto: pgn }); r.privadaEmpujada = true; guardar(); }
        } catch (e) {
            anotar("«" + t.nombre + "», ronda " + datos.ronda + ": no se pudo preparar la copia privada para los árbitros. " + e.message + ". Se vuelve a intentar.", { error: true });
        }
    }
    function pintarPrivadas() {
        const urls = estado.torneos.filter((t) => t.privada && t.privada.url).map((t) => t.privada.url);
        $("privadas").hidden = !urls.length;
        $("privadas-enlaces").value = urls.join("\n");
    }

    async function crearTorneos() {
        $("btn-crear-torneos").disabled = true;
        for (const t of estado.torneos) {
            try {
                if (t.lichess && t.lichess.id) { anotar("«" + t.nombre + "» ya estaba en Lichess.", { enlaces: [{ href: t.lichess.url, texto: "Verlo en Lichess" }] }); await salaEnTorneos(t); continue; }
                await torneoLichess(t);
            } catch (e) {
                anotar("«" + t.nombre + "»: no se pudo crear en Lichess. " + e.message + ".", { error: true });
            }
        }
        pintarLichess();
        // La ronda que ya estaba leída se crea ahora, sin esperar la revisión de dentro de 30 s.
        revisar();
    }

    // ------------------------------------------------------------ borrar en Lichess

    // Los torneos de transmisión de la cuenta, de Lichess mismo (no solo los
    // que esta página anotó: un intento que falló a medias pudo dejar uno).
    let deLichess = [];
    async function verMisTorneos() {
        const estadoTxt = $("borrar-estado");
        if (!token || !usuarioLichess) { estadoTxt.textContent = "Primero conecta Lichess (arriba)."; return; }
        $("btn-ver-lichess").disabled = true;
        estadoTxt.textContent = "Buscando tus torneos en Lichess…";
        try {
            deLichess = [];
            for (let pag = 1; pag <= 10; pag++) {
                const d = await lichess("/api/broadcast/by/" + encodeURIComponent(usuarioLichess) + "?page=" + pag);
                for (const x of d.currentPageResults || []) {
                    const t = x.tour || x;
                    if (t && t.id) deLichess.push({ id: t.id, nombre: t.name || t.id, url: t.url || "", creado: t.createdAt || null });
                }
                if (!d.nextPage) break;
            }
            pintarBorrar();
            estadoTxt.textContent = deLichess.length ? deLichess.length + " torneo" + (deLichess.length === 1 ? "" : "s") + " en tu cuenta de Lichess." : "No tienes torneos de transmisión en Lichess.";
        } catch (e) {
            estadoTxt.textContent = "No se pudo leer la lista de Lichess. " + e.message + ".";
        }
        $("btn-ver-lichess").disabled = false;
    }

    function pintarBorrar() {
        const ul = $("borrar-items");
        ul.textContent = "";
        const deAqui = new Set(estado.torneos.filter((t) => t.lichess && t.lichess.id).map((t) => t.lichess.id));
        for (const t of deLichess) {
            const li = document.createElement("li");
            const label = document.createElement("label");
            label.className = "inline-flex items-start gap-2 cursor-pointer";
            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.className = "w-4 h-4 mt-0.5 accent-brand-700";
            cb.value = t.id;
            cb.addEventListener("change", contarMarcados);
            const txt = document.createElement("span");
            txt.textContent = t.nombre + (t.creado ? " · creado el " + HoraCR.fecha(new Date(t.creado)) : "") + (deAqui.has(t.id) ? " · de esta lista" : "");
            label.append(cb, txt);
            li.append(label);
            if (t.url) {
                const a = document.createElement("a");
                a.href = t.url;
                a.target = "_blank";
                a.rel = "noopener";
                a.className = "ml-2 underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                a.textContent = "Verlo";
                li.append(a);
            }
            ul.append(li);
        }
        $("borrar-lista").hidden = !deLichess.length;
        contarMarcados();
    }

    const marcados = () => [...document.querySelectorAll("#borrar-items input:checked")].map((c) => c.value);
    function contarMarcados() {
        const n = marcados().length;
        $("btn-borrar-marcados").disabled = !n;
        $("btn-borrar-marcados").textContent = n ? "Borrar los marcados (" + n + ")" : "Borrar los marcados";
        const todos = document.querySelectorAll("#borrar-items input");
        $("btn-marcar-todos").textContent = todos.length && n === todos.length ? "Desmarcar todos" : "Marcar todos";
    }

    async function borrarMarcados() {
        const ids = marcados();
        if (!ids.length) return;
        const nombres = ids.map((id) => (deLichess.find((t) => t.id === id) || {}).nombre || id);
        const ok = await Avisos.confirmar("Se borran en Lichess, con todas sus rondas y partidas: " + nombres.map((n) => "«" + n + "»").join(", ") + ". No se puede deshacer.",
            { titulo: ids.length === 1 ? "Borrar 1 torneo en Lichess" : "Borrar " + ids.length + " torneos en Lichess", aceptar: ids.length === 1 ? "Borrar el torneo" : "Borrar los " + ids.length, peligro: true });
        if (!ok) return;
        $("btn-borrar-marcados").disabled = true;
        let borrados = 0;
        const fallidos = [];
        for (const [i, id] of ids.entries()) {
            $("borrar-estado").textContent = "Borrando " + (i + 1) + " de " + ids.length + "…";
            try {
                await lichess("/broadcast/" + id + "/delete");
                // Lichess contesta igual aunque no lo borre (si no es tuyo): se comprueba.
                let sigue = true;
                try { await lichess("/api/broadcast/" + id); } catch (_) { sigue = false; }
                if (sigue) throw new Error("Lichess no lo borró (¿es de otra cuenta?)");
                borrados += 1;
                olvidarEnLichess(id);
                anotar("«" + nombres[i] + "»: borrado en Lichess.");
            } catch (e) {
                fallidos.push(nombres[i]);
                anotar("«" + nombres[i] + "»: no se pudo borrar en Lichess. " + e.message + ".", { error: true });
            }
        }
        deLichess = deLichess.filter((t) => !ids.includes(t.id) || fallidos.includes(t.nombre));
        pintarBorrar();
        $("borrar-estado").textContent = (borrados ? "Borrado" + (borrados === 1 ? "" : "s") + " en Lichess: " + borrados + "." : "") +
            (fallidos.length ? " No se pudo borrar: " + fallidos.join(", ") + "." : "");
    }

    // Un torneo borrado en Lichess deja de estar «en Lichess» aquí: «Crear los
    // torneos en Lichess» lo vuelve a crear, con sus rondas.
    function olvidarEnLichess(id) {
        for (const t of estado.torneos) {
            if (!t.lichess || t.lichess.id !== id) continue;
            t.lichess = null;
            for (const r of Object.values(t.rondas || {})) { delete r.lichess; delete r.empujada; }
        }
        guardar();
        pintarTorneos();
        pintarLichess();
    }

    // ¿La ronda ya está creada en ese torneo de Lichess? Pasa si otra
    // computadora la creó («Pasar la transmisión a otra computadora», con una
    // copia de antes de esa ronda): se sigue en ella, en vez de crear otra con
    // el mismo nombre. Si Lichess no contesta, se crea como siempre.
    async function rondaQueYaEsta(idTorneo, ronda) {
        try {
            const d = await lichess("/api/broadcast/" + idTorneo);
            const nombre = PareoDGT.formRonda({ ronda })[0][1];
            const x = ((d && d.rounds) || []).find((r) => r && r.name === nombre && r.id);
            return x ? { id: x.id, url: x.url || "" } : null;
        } catch (_) { return null; }
    }

    // La ronda en Lichess, con el pareo empujado. Una sola vez por ronda.
    async function rondaLichess(t, datos, pgn) {
        const r = t.rondas[String(datos.ronda)];
        if (copiaPrivada()) await rondaPrivada(t, datos, pgn);
        if (r.lichess && r.empujada) return;
        if (r.lichess) {
            // La ronda se creó pero el pareo no llegó: solo falta empujarlo.
            await lichess("/api/broadcast/round/" + r.lichess.id + "/push", { texto: pgn });
            r.empujada = true;
            anotar("«" + t.nombre + "», ronda " + datos.ronda + ": pareo mandado a Lichess.", { enlaces: [{ href: r.lichess.url, texto: "Ver la ronda" }] });
            return;
        }
        const idTorneo = await torneoLichess(t);
        if (!idTorneo) return;
        const ya = await rondaQueYaEsta(idTorneo, datos.ronda);
        if (ya) {
            r.lichess = ya;
            guardar();
            await lichess("/api/broadcast/round/" + ya.id + "/push", { texto: pgn });
            r.empujada = true;
            anotar("«" + t.nombre + "», ronda " + datos.ronda + ": ya estaba en Lichess (la creó otra computadora); se sigue en ella.", ya.url ? { enlaces: [{ href: ya.url, texto: "Ver la ronda" }] } : {});
            return;
        }
        // Solo la pública lleva el retraso; la copia privada de los árbitros, nunca.
        const nueva = await lichess("/broadcast/" + idTorneo + "/new", { form: PareoDGT.formRonda({ ronda: datos.ronda, inicio: PareoDGT.inicioRonda(datos.fecha, datos.hora), retraso: estado.retraso }) });
        r.lichess = { id: nueva.round.id, url: nueva.round.url };
        guardar();
        await lichess("/api/broadcast/round/" + nueva.round.id + "/push", { texto: pgn });
        r.empujada = true;
        anotar("«" + t.nombre + "», ronda " + datos.ronda + ": creada en Lichess con su pareo. En Lichess Broadcaster, elige esta ronda.", { enlaces: [{ href: nueva.round.url, texto: "Ver la ronda" }] });
    }

    // Si Lichess falla (sin red, el límite de pedidos), la ronda queda
    // pendiente y se vuelve a intentar en la revisión siguiente.
    async function intentarLichess(t, datos, pgn) {
        const r = t.rondas[String(datos.ronda)];
        try {
            await rondaLichess(t, datos, pgn);
            delete r.lichessPendiente;
        } catch (e) {
            r.lichessPendiente = true;
            anotar("«" + t.nombre + "», ronda " + datos.ronda + ": no se pudo crear en Lichess. " + e.message + ". Se vuelve a intentar en la próxima revisión.", { error: true });
        }
        guardar();
    }

    async function reenviarPareo(t, ronda) {
        const r = t.rondas[String(ronda)];
        if (!r || !r.lichess || !token) return;
        const ok = await Avisos.confirmar("Se le manda a Lichess el pareo corregido de la ronda " + ronda + ". Si las partidas ya empezaron, lo que se ve en Lichess puede volver al principio hasta que llegue la jugada siguiente.", { titulo: "Mandar el pareo corregido", aceptar: "Mandarlo a Lichess" });
        if (!ok) return;
        try {
            await lichess("/api/broadcast/round/" + r.lichess.id + "/push", { texto: r.pgn });
            if (r.privada) await lichess("/api/broadcast/round/" + r.privada.id + "/push", { texto: r.pgn });
            anotar("«" + t.nombre + "», ronda " + ronda + ": pareo corregido mandado a Lichess.");
        } catch (e) {
            anotar("«" + t.nombre + "», ronda " + ronda + ": no se pudo mandar a Lichess. " + e.message + ".", { error: true });
        }
    }

    // ------------------------------------------------------------ una revisión

    // Lo del pareo que hace falta para volver a armar el PGN con las jugadas
    // («Transmitir sin LiveChess», js/pareo-dgt-directo.js).
    function pareoDe(datos) {
        return { torneo: datos.torneo, fecha: datos.fecha, hora: datos.hora, ronda: datos.ronda, mesas: datos.mesas };
    }
    const resultados = (datos) => ((datos && datos.mesas) || []).map((m) => m.mesa + ":" + (m.resultado || "")).join("|");

    // Al salir la ronda nueva, la anterior se lee una vez más: sus últimos
    // resultados se anotaron justo antes de emparejar y quizá no se vieron.
    async function cerrarAnterior(t, ronda) {
        const anterior = t.rondas[String(ronda - 1)];
        if (!anterior || !anterior.pareo) return;
        try {
            const datos = await leerPareo(t.tnr, ronda - 1);
            if (datos && Number(datos.ronda) === ronda - 1 && resultados(datos) !== resultados(anterior.pareo)) { anterior.pareo = pareoDe(datos); guardar(); }
        } catch (_) { /* se queda con lo que tenía */ }
    }

    // La última ronda que tiene partidas. chess-results da como «la última
    // emparejada» una ronda en la que solo hay jugadores «sin emparejar» cuando
    // Swiss-Manager ya marcó a alguien para rondas que todavía no se juegan (un
    // retiro, un bye pedido). Pasó el 19/12/2026 en «Jaque en Pijamas II»: se
    // jugaba la 2 y chess-results decía la 5, con 4 jugadores sin rival y
    // ninguna partida. La página se quedaba esperando la 5 y los tableros, sin
    // nombres. Se baja ronda por ronda hasta la que tiene partidas.
    async function leerUltimaConPartidas(tnr) {
        const datos = await leerPareo(tnr);
        if (!datos || !datos.ronda || PareoDGT.partidas(datos).length) return datos;
        for (let rd = datos.ronda - 1; rd >= 1 && rd >= datos.ronda - 10; rd--) {
            const antes = await leerPareo(tnr, rd);
            if (antes && Number(antes.ronda) === rd && PareoDGT.partidas(antes).length) return antes;
        }
        return datos;
    }

    async function revisarTorneo(t, opciones) {
        const datos = await leerUltimaConPartidas(t.tnr);
        if (datos.torneo && (!t.nombre || t.nombre === "tnr" + t.tnr)) { t.nombre = datos.torneo; guardar(); pintarTorneos(); }
        const ficha = PareoDGT.unirFicha(t.ficha, datos.ficha);
        if (JSON.stringify(ficha) !== JSON.stringify(t.ficha || {})) { t.ficha = ficha; guardar(); }
        // Una lectura sin número de ronda (chess-results contestó a medias) no
        // borra la que ya se sabía: «Transmitir sin LiveChess» la usa para saber
        // en qué ronda está cada tablero.
        t.ultima = { ronda: datos.ronda || (t.ultima && t.ultima.ronda), leido: datos.leido_en, viejo: !!datos.viejo };
        t.rondas = t.rondas || {};
        const que = PareoDGT.decidir(t, datos, t.mesas);
        const yaHecha = t.rondas[String(datos.ronda)];
        // Las rondas guardadas antes de «Transmitir sin LiveChess» no tienen el
        // pareo, y los resultados que el árbitro va anotando en chess-results
        // llegan solos a Lichess («Transmitir sin LiveChess» los toma de acá).
        if (yaHecha && que === "igual" && (!yaHecha.pareo || resultados(yaHecha.pareo) !== resultados(datos))) { yaHecha.pareo = pareoDe(datos); guardar(); }
        // También si falta la copia privada de los árbitros (se marcó después, o Lichess falló esa vez),
        // y si la ronda se leyó antes de conectar Lichess o de crear el torneo: no quedó pendiente porque
        // nunca se intentó, y sin esto se quedaba para siempre «esperando que se cree en Lichess».
        if (que === "igual" && (yaHecha.lichessPendiente || !yaHecha.lichess || (copiaPrivada() && yaHecha.lichess && !yaHecha.privadaEmpujada)) && estado.crearRondas && token && usuarioLichess) {
            await intentarLichess(t, datos, yaHecha.pgn);
        }
        if (que === "esperar" || que === "igual") {
            if (opciones && opciones.contar) anotar("«" + t.nombre + "»: " + (que === "esperar" ? "todavía no hay ronda emparejada." : "nada nuevo (ronda " + datos.ronda + ")."));
            pintarTorneos();
            return;
        }
        const pgn = PareoDGT.pgn(datos, { mesas: t.mesas, sinTildes: estado.sinTildes, sitio: estado.lugar || undefined });
        const n = PareoDGT.partidas(datos, { mesas: t.mesas }).length;
        const nombre = PareoDGT.nombreArchivo(t.nombre, datos.ronda, estado.torneos.map((x) => x.nombre));
        const anterior = t.rondas[String(datos.ronda)];
        const otrasMesas = !!anterior && anterior.firma === PareoDGT.firma(datos);
        t.rondas[String(datos.ronda)] = Object.assign({}, anterior, { firma: PareoDGT.firma(datos), mesasElegidas: t.mesas || "", pgn, archivo: nombre, mesas: n, pareo: pareoDe(datos) });
        guardar();
        if (!n) anotar("«" + t.nombre + "», ronda " + datos.ronda + ": ninguna de las mesas elegidas (" + t.mesas + ") tiene partida en esta ronda. El archivo sale vacío: revisa las mesas del torneo.", { error: true });
        const donde = await guardarArchivo(nombre, pgn);
        const bajarOtra = { texto: "Bajarlo otra vez", accion: () => bajar(nombre, pgn) };
        if (que === "nueva") await cerrarAnterior(t, Number(datos.ronda));
        if (que === "nueva") {
            anotar("«" + t.nombre + "», ronda " + datos.ronda + ": " + n + " partida" + (n === 1 ? "" : "s") + " en " + nombre + ", " + donde + ". Con los tableros conectados aquí no tienes que hacer nada; si usas LiveChess, impórtalo ahí.", { importante: true, botones: [bajarOtra] });
            document.title = "Ronda " + datos.ronda + " lista — Pareo para DGT";
            if (estado.crearRondas && token && usuarioLichess) await intentarLichess(t, datos, pgn);
        } else {
            const botones = [bajarOtra];
            if (anterior && anterior.lichess) botones.push({ texto: "Mandarlo a Lichess", accion: () => reenviarPareo(t, datos.ronda) });
            anotar("«" + t.nombre + "», ronda " + datos.ronda + ": " + (otrasMesas ? "con las mesas nuevas (" + (t.mesas || "todas") + ")" : "el pareo cambió en chess-results") + ". Se volvió a armar " + nombre + " (" + donde + "). Si usas LiveChess, vuelve a importarlo ahí.", { importante: true, botones });
            document.title = "Pareo cambiado — Pareo para DGT";
        }
        pintarTorneos();
    }

    async function revisar(opciones) {
        if (revisando || !estado.torneos.length) return;
        revisando = true;
        $("btn-revisar").disabled = true;
        try {
            for (const t of estado.torneos) {
                try { await revisarTorneo(t, opciones); }
                catch (e) { anotar("«" + (t.nombre || t.tnr) + "»: " + e.message, { error: true }); }
            }
            $("vigilar-estado").textContent = (vigilando ? "Vigilando. " : "Detenido. ") + "Última revisión: " + HoraCR.hora(new Date(), { hour: "numeric", minute: "2-digit", second: "2-digit" }) + ".";
        } finally {
            revisando = false;
            $("btn-revisar").disabled = false;
        }
    }

    function vigilar(encender) {
        clearInterval(vigilando);
        vigilando = encender ? setInterval(() => revisar(), CADA_MS) : null;
        $("btn-vigilar").setAttribute("aria-pressed", encender ? "true" : "false");
        $("btn-vigilar").textContent = encender ? "Dejar de vigilar" : "Empezar a vigilar";
        $("vigilar-estado").textContent = encender ? "Vigilando: revisa cada 30 segundos." : "Detenido.";
        if (encender) revisar();
    }

    // ------------------------------------------------------------ copiar para LiveChess

    // Al portapapeles; si el navegador no deja (sin https, sin permiso), con
    // un textarea escondido. Devuelve si se pudo.
    async function copiar(texto) {
        try {
            await navigator.clipboard.writeText(texto);
            return true;
        } catch (_) { /* se prueba con el textarea */ }
        const foco = document.activeElement;
        const area = document.createElement("textarea");
        area.value = texto;
        area.setAttribute("readonly", "");
        area.style.cssText = "position:fixed;top:0;left:0;opacity:0";
        document.body.append(area);
        area.select();
        let ok = false;
        try { ok = document.execCommand("copy"); } catch (_) { /* nada */ }
        area.remove();
        if (foco && foco.focus) foco.focus();
        return ok;
    }

    // La pestaña «Tournament» de LiveChess no se escribe desde afuera: cada
    // campo sale con su botón para copiarlo y pegarlo allá.
    function tarjetaLiveChess(t) {
        const datos = PareoDGT.datosLiveChess(t.nombre, t.ficha);
        const det = document.createElement("details");
        det.className = "mt-3 rounded-lg border border-brand-200 dark:border-brand-700";
        det.open = abiertos.has(t.tnr);
        det.addEventListener("toggle", () => { if (det.open) abiertos.add(t.tnr); else abiertos.delete(t.tnr); });
        const resumen = document.createElement("summary");
        resumen.className = "cursor-pointer px-3 py-2 text-sm font-semibold text-brand-800 dark:text-brand-100 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        resumen.dataset.foco = t.tnr + ":resumen";
        resumen.textContent = "Si usas LiveChess: datos para su pestaña Tournament";
        const cuerpo = document.createElement("div");
        cuerpo.className = "px-3 pb-3";
        const ayuda = document.createElement("p");
        ayuda.className = "text-xs text-brand-600 dark:text-brand-300 mb-2";
        ayuda.textContent = "Copia cada dato y pégalo en el campo que se llama igual. «Laws of chess» y «Starting position» ya vienen bien: déjalos como están.";
        const estadoCopia = document.createElement("p");
        estadoCopia.setAttribute("role", "status");
        estadoCopia.className = "text-sm font-semibold text-brand-700 dark:text-brand-200 mt-2";

        const lista = document.createElement("ul");
        lista.className = "space-y-2";
        for (const d of datos) {
            const li = document.createElement("li");
            const rotulo = document.createElement("p");
            rotulo.className = "text-xs text-brand-700 dark:text-brand-200";
            rotulo.textContent = d.campo + " · " + d.etiqueta;
            const fila = document.createElement("div");
            fila.className = "flex items-center gap-2";
            const valor = document.createElement("span");
            valor.className = (d.valor ? "font-mono text-sm text-brand-800 dark:text-white" : "text-sm text-brand-600 dark:text-brand-300") + " min-w-0 flex-1 break-words";
            valor.textContent = d.valor || "chess-results no lo dice: escríbelo a mano";
            fila.append(valor);
            li.append(rotulo, fila);
            if (d.valor) {
                const b = document.createElement("button");
                b.type = "button";
                b.className = "shrink-0 bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 text-brand-800 dark:text-brand-100 font-semibold px-3 py-1 rounded-lg text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                b.dataset.foco = t.tnr + ":" + d.campo;
                b.textContent = "Copiar";
                b.setAttribute("aria-label", "Copiar " + d.campo + ": " + d.valor);
                b.addEventListener("click", async () => {
                    estadoCopia.textContent = (await copiar(d.valor)) ? "Copiado: " + d.campo + "." : "No se pudo copiar. Selecciona el texto y cópialo con Ctrl + C.";
                });
                fila.append(b);
            }
            lista.append(li);
        }

        const todo = document.createElement("button");
        todo.type = "button";
        todo.className = "mt-3 bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 text-brand-800 dark:text-brand-100 font-semibold px-3 py-1 rounded-lg text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
        todo.dataset.foco = t.tnr + ":todo";
        todo.textContent = "Copiar todo (una línea por dato)";
        todo.disabled = !PareoDGT.textoDatos(datos);
        todo.addEventListener("click", async () => {
            estadoCopia.textContent = (await copiar(PareoDGT.textoDatos(datos))) ? "Copiados todos los datos." : "No se pudo copiar. Selecciona el texto y cópialo con Ctrl + C.";
        });
        cuerpo.append(ayuda, lista, todo, estadoCopia);
        det.append(resumen, cuerpo);
        return det;
    }

    // ------------------------------------------------------------ los torneos

    function pintarTorneos() {
        const ul = $("torneos");
        const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.foco : "";
        ul.textContent = "";
        $("torneos-vacio").hidden = estado.torneos.length > 0;
        for (const t of estado.torneos) {
            const li = document.createElement("li");
            li.className = "rounded-xl border border-brand-200 dark:border-brand-700 p-3";
            const arriba = document.createElement("div");
            arriba.className = "flex flex-wrap items-center justify-between gap-2";
            const nombre = document.createElement("p");
            nombre.className = "font-semibold text-brand-800 dark:text-white";
            nombre.textContent = t.nombre || "tnr" + t.tnr;
            const acciones = document.createElement("div");
            acciones.className = "flex flex-wrap gap-2";
            const quitar = document.createElement("button");
            quitar.type = "button";
            quitar.className = "bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 text-brand-800 dark:text-brand-100 font-semibold px-3 py-1 rounded-lg text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            quitar.textContent = "Quitar";
            quitar.setAttribute("aria-label", "Quitar " + (t.nombre || "el torneo"));
            quitar.addEventListener("click", () => quitarTorneo(t));
            acciones.append(quitar);
            arriba.append(nombre, acciones);

            const datos = document.createElement("p");
            datos.className = "text-sm text-brand-600 dark:text-brand-300 mt-1";
            const rango = t.mesas ? "mesas " + t.mesas : "todas las mesas";
            const ult = t.ultima ? (t.ultima.ronda ? "en chess-results va la ronda " + t.ultima.ronda : "sin ronda emparejada todavía") + (t.ultima.viejo ? " (chess-results no contesta: es lo último que se leyó)" : "") : "sin revisar todavía";
            datos.textContent = "tnr" + t.tnr + " · " + rango + " · " + ult + ".";

            const enlaces = document.createElement("p");
            enlaces.className = "text-sm mt-1 flex flex-wrap gap-x-4";
            const cr = document.createElement("a");
            cr.href = "https://chess-results.com/tnr" + t.tnr + ".aspx?lan=2&art=2";
            cr.target = "_blank";
            cr.rel = "noopener";
            cr.className = "text-brand-800 dark:text-white underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            cr.textContent = "Pareo en chess-results";
            enlaces.append(cr);
            if (t.lichess && t.lichess.url) {
                const li2 = cr.cloneNode(false);
                li2.href = t.lichess.url;
                li2.textContent = "Transmisión en Lichess";
                enlaces.append(li2);
            }

            // Las mesas se cambian sin quitar el torneo: la ronda en curso se
            // vuelve a armar con las nuevas.
            const formMesas = document.createElement("form");
            formMesas.noValidate = true;
            formMesas.className = "mt-2 flex flex-wrap items-center gap-2";
            const idMesas = "mesas-" + t.tnr;
            const etiqueta = document.createElement("label");
            etiqueta.htmlFor = idMesas;
            etiqueta.className = "text-sm text-brand-700 dark:text-brand-200";
            etiqueta.textContent = "Mesas que van al PGN";
            const campo = document.createElement("input");
            campo.id = idMesas;
            campo.type = "text";
            campo.autocomplete = "off";
            campo.spellcheck = false;
            campo.placeholder = "Todas";
            campo.value = t.mesas || "";
            campo.className = "w-40 bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            const cambiar = document.createElement("button");
            cambiar.type = "submit";
            cambiar.className = "bg-white dark:bg-brand-900 border border-brand-200 dark:border-brand-700 text-brand-800 dark:text-brand-100 font-semibold px-3 py-1 rounded-lg text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
            cambiar.textContent = "Cambiar las mesas";
            const errorMesas = document.createElement("p");
            errorMesas.setAttribute("role", "alert");
            errorMesas.className = "w-full text-sm text-red-700 dark:text-red-300";
            formMesas.append(etiqueta, campo, cambiar, errorMesas);
            formMesas.addEventListener("submit", (ev) => { ev.preventDefault(); cambiarMesas(t, campo, errorMesas); });

            li.append(arriba, datos, enlaces, formMesas, tarjetaLiveChess(t));
            const rondas = Object.keys(t.rondas || {}).map(Number).sort((a, b) => b - a);
            if (rondas.length) {
                const lista = document.createElement("ul");
                lista.className = "mt-2 flex flex-wrap gap-2";
                for (const n of rondas) {
                    const r = t.rondas[String(n)];
                    if (!r.pgn) continue;
                    const item = document.createElement("li");
                    const b = document.createElement("button");
                    b.type = "button";
                    b.className = "bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 text-brand-800 dark:text-brand-100 px-3 py-1 rounded-lg text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
                    b.textContent = "⬇ Bajar ronda " + n + " (" + r.mesas + " partida" + (r.mesas === 1 ? "" : "s") + ")" + (r.lichess ? " · en Lichess" : "");
                    b.setAttribute("aria-label", "Bajar otra vez el PGN de la ronda " + n + " de " + t.nombre);
                    b.addEventListener("click", () => { bajar(archivoDe(t, n), r.pgn); anotar("«" + t.nombre + "», ronda " + n + ": bajado otra vez (" + archivoDe(t, n) + ")."); });
                    item.append(b);
                    lista.append(item);
                }
                li.append(lista);
            }
            ul.append(li);
        }
        $("btn-crear-torneos").disabled = !(token && usuarioLichess) || !estado.torneos.length;
        $("bajar-todos-caja").hidden = !estado.torneos.some((t) => Object.values(t.rondas || {}).some((r) => r.pgn));
        // La lista se rehace en cada revisión: quien estaba en un botón lo sigue estando.
        if (foco) { const otra = [...ul.querySelectorAll("[data-foco]")].find((e) => e.dataset.foco === foco); if (otra) otra.focus(); }
        document.dispatchEvent(new CustomEvent("pareo-dgt:cambio"));
    }

    async function agregarTorneo(ev) {
        ev.preventDefault();
        const tnr = PareoDGT.tnrDe($("tnr").value);
        const elegidas = PareoDGT.leerMesas($("mesas").value);
        $("torneo-error").textContent = "";
        if (!tnr) { $("torneo-error").textContent = "Pega la dirección del torneo en chess-results (…chess-results.com/tnr123456.aspx) o solo su número."; $("tnr").focus(); return; }
        if (estado.torneos.some((t) => t.tnr === tnr)) { $("torneo-error").textContent = "Ese torneo ya está en la lista."; $("tnr").focus(); return; }
        if (elegidas.error) { $("torneo-error").textContent = elegidas.error; $("mesas").focus(); return; }
        const t = { tnr, nombre: "tnr" + tnr, mesas: elegidas.mesas, rondas: {} };
        estado.torneos.push(t);
        guardar();
        $("tnr").value = "";
        $("mesas").value = "";
        pintarTorneos();
        anotar("Torneo agregado: tnr" + tnr + ".");
        try { await revisarTorneo(t, { contar: true }); }
        catch (e) { anotar("tnr" + tnr + ": " + e.message, { error: true }); }
    }

    async function cambiarMesas(t, campo, errorMesas) {
        const elegidas = PareoDGT.leerMesas(campo.value);
        errorMesas.textContent = "";
        if (elegidas.error) { errorMesas.textContent = elegidas.error; campo.focus(); return; }
        if (elegidas.mesas === (t.mesas || "")) { campo.value = elegidas.mesas; return; }
        t.mesas = elegidas.mesas;
        guardar();
        anotar("«" + t.nombre + "»: desde ahora van al PGN " + (t.mesas ? "las mesas " + t.mesas : "todas las mesas") + ".");
        pintarTorneos();
        const nuevo = document.getElementById("mesas-" + t.tnr);
        if (nuevo) nuevo.focus();
        try { await revisarTorneo(t); }
        catch (e) { anotar("«" + t.nombre + "»: " + e.message, { error: true }); }
    }

    async function quitarTorneo(t) {
        const ok = await Avisos.confirmar("Se deja de vigilar «" + t.nombre + "» y se olvidan sus rondas en esta computadora. En chess-results y en Lichess no se borra nada.", { titulo: "Quitar el torneo", aceptar: "Quitarlo de la lista", peligro: true });
        if (!ok) return;
        estado.torneos = estado.torneos.filter((x) => x !== t);
        guardar();
        pintarTorneos();
    }

    // ------------------------------------------------------------ arranque

    function enlazar() {
        $("form-torneo").addEventListener("submit", agregarTorneo);
        $("btn-carpeta").addEventListener("click", elegirCarpeta);
        $("sin-tildes").checked = estado.sinTildes;
        $("sin-tildes").addEventListener("change", () => { estado.sinTildes = $("sin-tildes").checked; guardar(); });
        $("ritmo").value = estado.ritmo;
        $("ritmo").addEventListener("change", () => { estado.ritmo = $("ritmo").value; guardar(); });
        $("visibilidad").value = estado.visibilidad;
        $("visibilidad").addEventListener("change", () => { estado.visibilidad = $("visibilidad").value; guardar(); });
        $("lugar").value = estado.lugar;
        $("lugar").addEventListener("change", () => { estado.lugar = $("lugar").value.trim(); guardar(); });
        $("crear-rondas").checked = estado.crearRondas;
        $("crear-rondas").addEventListener("change", () => { estado.crearRondas = $("crear-rondas").checked; guardar(); });
        $("copia-privada").addEventListener("change", () => { estado.copiaPrivada = $("copia-privada").checked; guardar(); });
        $("retraso").value = String(estado.retraso);
        $("retraso").addEventListener("change", cambiarRetraso);
        pintarRetraso();
        pintarPrivadas();
        try { $("recordar-token").checked = !!localStorage.getItem(CLAVE_TOKEN); } catch (_) { /* nada */ }
        $("recordar-token").addEventListener("change", () => {
            try {
                if ($("recordar-token").checked && token) localStorage.setItem(CLAVE_TOKEN, token);
                if (!$("recordar-token").checked) localStorage.removeItem(CLAVE_TOKEN);
            } catch (_) { /* nada */ }
        });
        $("form-lichess").addEventListener("submit", async (ev) => {
            ev.preventDefault();
            const nuevo = $("token").value.trim();
            if (!nuevo) { pintarLichess("falta pegar el token"); $("token").focus(); return; }
            $("lichess-estado").textContent = "Conectando…";
            if (await conectar(nuevo)) { $("token").value = ""; anotar("Conectado a Lichess como " + usuarioLichess + "."); }
        });
        $("btn-desconectar").addEventListener("click", desconectar);
        $("btn-crear-torneos").addEventListener("click", crearTorneos);
        $("btn-bajar-todos").addEventListener("click", bajarTodos);
        $("btn-ver-lichess").addEventListener("click", verMisTorneos);
        $("btn-borrar-marcados").addEventListener("click", borrarMarcados);
        $("btn-marcar-todos").addEventListener("click", () => {
            const todos = [...document.querySelectorAll("#borrar-items input")];
            const marcar = !todos.every((c) => c.checked);
            for (const c of todos) c.checked = marcar;
            contarMarcados();
        });
        $("btn-vigilar").addEventListener("click", () => vigilar(!vigilando));
        $("btn-revisar").addEventListener("click", () => revisar({ contar: true }));
        if (!window.showDirectoryPicker) $("carpeta-texto").textContent = "Este navegador baja cada archivo a Descargas. Con Chrome o Edge en la computadora se puede elegir una carpeta.";
        window.addEventListener("focus", () => { if (/^(Ronda|Pareo cambiado)/.test(document.title)) document.title = "Pareo para DGT — Ajedrez Integral"; });
        window.addEventListener("beforeunload", (ev) => { if (vigilando) { ev.preventDefault(); ev.returnValue = ""; } });
        pintarTorneos();
        pintarLichess();
        if (token) conectar(token);
    }

    // Lo que usa «Transmitir sin LiveChess» (js/pareo-dgt-directo.js): los
    // torneos, la ronda de cada uno con su pareo y su ronda en Lichess, y
    // empujarle el PGN. Una sola copia del estado y del token.
    window.PareoDGTPagina = {
        torneos: () => estado.torneos.map((t) => ({ tnr: t.tnr, nombre: t.nombre, mesas: t.mesas || "" })),
        // La ronda que se está jugando (la última que salió), u otra por su número.
        ronda(tnr, numero) {
            const t = estado.torneos.find((x) => x.tnr === tnr);
            const n = numero || (t && t.ultima && t.ultima.ronda);
            // Con un tnr que ya no está en la lista (un tablero asignado a un
            // torneo quitado), t no existe: sin esto, la página se cae al pintar.
            const r = n && t && t.rondas && t.rondas[String(n)];
            if (!r || !r.pareo) return null;
            return { ronda: Number(n), pareo: r.pareo, mesas: t.mesas || "", lichess: r.lichess || null, privada: r.privada || null, nombre: t.nombre };
        },
        vigilando: () => !!vigilando,
        vigilar: () => { if (!vigilando && estado.torneos.length) vigilar(true); },
        lichessListo: () => !!(token && usuarioLichess),
        // Una consulta a Lichess (lo que está bajo /api/): las partidas de una ronda para los códigos QR.
        lichessGet: (ruta) => { if (!/^\/api\//.test(ruta)) return Promise.reject(new Error("solo /api/")); return lichess(ruta); },
        // Una partida de la ronda (para Lichess, la ronda es un estudio y la partida un capítulo). Es definitivo.
        borrarPartida: (idRonda, idPartida) => lichess("/api/study/" + idRonda + "/" + idPartida, { method: "DELETE" }),
        empujar: (idRonda, pgn) => lichess("/api/broadcast/round/" + idRonda + "/push", { texto: pgn }),
        retraso: () => estado.retraso,   // minutos del público de Lichess (la sala con retraso usa el mismo)
        opcionesPgn: () => ({ sinTildes: estado.sinTildes, sitio: estado.lugar || undefined }),
        bajar,
        anotar,
        funcion,   // la Edge Function pareo-dgt (el aviso al reloj del principal: js/pareo-dgt-reloj.js)
    };

    // Con licencia, como las demás herramientas de arbitraje: la página
    // pregunta tengo_herramienta() solo para decidir qué pinta; el candado de
    // verdad es la Edge Function, que pregunta lo mismo con el token de quien
    // llama. Quien administra la tiene sin licencia.
    async function init() {
        const { data } = await sb.auth.getSession();
        $("loading").classList.add("hidden");
        if (!data.session) { window.location.href = "login.html?next=pareo-dgt.html"; return; }
        const { data: puede, error } = await sb.rpc("tengo_herramienta", { p_herramienta: "pareo-dgt" });
        if (error || puede !== true) { $("denegado").classList.remove("hidden"); return; }
        $("app").classList.remove("hidden");
        enlazar();
    }

    init();
})();

/*! rev bfb5bbb0d2d82f9f */
