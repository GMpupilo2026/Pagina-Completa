/* «Pasar la transmisión a otra computadora» (sección 5 de pareo-dgt.html).

   Lo pidió el dueño el 10/12/2026: si la computadora de los tableros se daña
   a media jornada, que otra siga sin armar todo de nuevo.

   - La copia: un .json con lo que esta página guarda en el navegador (las
     categorías y sus rondas en Lichess, los tableros con su mesa, las
     partidas, el archivo de rondas viejas y los avisos al reloj). La clave de
     Lichess NO va (vive aparte, en sessionStorage o localStorage
     «pareo-dgt-token»): en la otra computadora se conecta otra vez.
     Cargarla reemplaza lo de esa computadora (se pregunta antes) y recarga.
   - Traer de la Mesa: lo que la computadora dañada alcanzó a publicar en la
     Mesa del árbitro (centroamericano_dgt_usb, cada pocos segundos). Lo lee
     la Edge Function pareo-dgt (accion «traer»), que comprueba que el evento
     es de quien llama. Solo con ?evento= (abierta desde la Mesa).
   - El respaldo en la nube (public.pareo_dgt_respaldo, una fila por cuenta,
     que solo ve su dueño): la misma copia se guarda sola cada 2 minutos si
     algo cambió, SOLO en la computadora que tiene tableros conectados. Así
     una computadora nueva, que todavía no conectó nada, no pisa el respaldo
     bueno antes de traerlo. «Traer el respaldo de la nube» lo carga como una
     copia (se pregunta antes, con la hora en que se guardó).
   - Que no se dupliquen las rondas en Lichess lo resuelve js/pareo-dgt.js:
     antes de crear una ronda busca si ya existe con ese nombre.

   Ver «Pasar la transmisión a otra computadora» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";

    const $ = (id) => document.getElementById(id);
    const EVENTO = (new URLSearchParams(location.search).get("evento") || "").trim().slice(0, 120);
    const CLAVES = ["pareo-dgt", "pareo-dgt-directo", "pareo-dgt-directo-archivo", "pareo-dgt-reloj", "pareo-dgt-acta", "pareo-dgt-cortes", "pareo-dgt-cierre"];
    const TIPO = "pareo-dgt-copia";
    const API = () => window.PareoDGTPagina;
    const hora = (ms) => window.HoraCR ? HoraCR.hora(new Date(ms), { hour: "2-digit", minute: "2-digit", hour12: false }) : "";

    function estadoOtra(texto, malo) {
        const p = $("directo-otra-estado");
        p.textContent = texto;
        p.dataset.error = malo ? "1" : "";
        p.classList.toggle("text-red-700", !!malo);
        p.classList.toggle("dark:text-red-300", !!malo);
    }

    function copiaActual() {
        const claves = {};
        for (const k of CLAVES) { try { const v = localStorage.getItem(k); if (v != null) claves[k] = v; } catch (_) { /* nada */ } }
        return { tipo: TIPO, version: 1, hecha: new Date().toISOString(), claves };
    }

    function bajarCopia() {
        const ahora = new Date();
        const copia = copiaActual();
        const claves = copia.claves;
        const fecha = window.HoraCR && HoraCR.hoy ? HoraCR.hoy() : ahora.toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
        API().bajar("transmision-dgt-copia-" + fecha + ".json", JSON.stringify(copia));
        const n = (() => { try { return Object.keys(JSON.parse(claves["pareo-dgt"] || "{}").torneos || []).length; } catch (_) { return 0; } })();
        estadoOtra("Copia bajada a las " + hora(ahora) + " (" + n + " categoría" + (n === 1 ? "" : "s") + "). Guárdala fuera de esta computadora.");
        API().anotar("Copia para otra computadora bajada.");
    }

    async function cargarCopia(ev) {
        const archivo = ev.target.files && ev.target.files[0];
        ev.target.value = "";
        if (!archivo) return;
        let copia;
        try { copia = JSON.parse(await archivo.text()); } catch (_) { copia = null; }
        if (!copia || copia.tipo !== TIPO || !copia.claves || typeof copia.claves !== "object") {
            estadoOtra("«" + archivo.name + "» no es una copia de la transmisión: es el archivo que baja «Bajar la copia para otra computadora».", true);
            return;
        }
        const cuando = Date.parse(copia.hecha || "");
        await aplicarCopia(copia, "la copia" + (cuando ? " del " + (window.HoraCR ? HoraCR.fecha(new Date(cuando), { day: "numeric", month: "long" }) + " a las " + hora(cuando) : copia.hecha) : ""),
            { titulo: "¿Cargar la copia?", aceptar: "Cargar la copia" });
    }

    async function aplicarCopia(copia, cual, textos) {
        const ok = await Avisos.confirmar("Lo que esta computadora tiene de la transmisión (categorías, tableros y partidas) se reemplaza por " + cual + ", y la página se recarga.",
            { titulo: textos.titulo, aceptar: textos.aceptar, peligro: true });
        if (!ok) return;
        try {
            for (const k of CLAVES) {
                if (typeof copia.claves[k] === "string") localStorage.setItem(k, copia.claves[k]);
                else localStorage.removeItem(k);
            }
            sessionStorage.setItem("pareo-dgt-copia-cargada", String(Date.now()));
        } catch (e) {
            estadoOtra("No se pudo guardar la copia en este navegador: " + ((e && e.message) || e) + ".", true);
            return;
        }
        location.reload();
    }

    async function traer() {
        const b = $("directo-traer");
        b.disabled = true;
        estadoOtra("Trayendo las partidas de la Mesa…");
        try {
            const r = await API().funcion({ accion: "traer", evento: EVENTO });
            const filas = (r && r.tableros) || [];
            if (!filas.length) { estadoOtra("La Mesa no tiene tableros publicados en «" + EVENTO + "»: la otra computadora no alcanzó a publicar nada (o se desconectaron sus puertos)."); return; }
            const x = window.PareoDGTDirecto.importar(filas);
            const partes = [x.tableros + " tablero" + (x.tableros === 1 ? "" : "s") + " con su mesa", x.partidas + " partida" + (x.partidas === 1 ? "" : "s") + " más al día que las de aquí"];
            estadoOtra("Traído de la Mesa: " + partes.join(" y ") + (x.hasta ? ", hasta las " + hora(x.hasta) : "") + "." +
                (x.faltan.length ? " Falta agregar en el paso 1: " + x.faltan.join(", ") + " (o cargar primero la copia)." : " Ahora conecta los puertos."), x.faltan.length > 0);
            API().anotar("Traído de la Mesa del árbitro: " + partes.join(" y ") + "." + (x.faltan.length ? " Sin la categoría en el paso 1: " + x.faltan.join(", ") + "." : ""), x.faltan.length ? { error: true } : {});
        } catch (e) {
            estadoOtra("No se pudo traer de la Mesa: " + ((e && e.message) || e) + ".", true);
        } finally {
            b.disabled = false;
        }
    }

    // ------------------------------------------------------------ el respaldo en la nube
    const CADA_MS = window.PAREO_DGT_NUBE_MS || 2 * 60 * 1000;
    let ultimaFirma = null, subiendo = false;
    function estadoNube(texto, malo) {
        const p = $("directo-nube-estado");
        p.textContent = texto;
        p.dataset.error = malo ? "1" : "";
        p.classList.toggle("text-red-700", !!malo);
        p.classList.toggle("dark:text-red-300", !!malo);
    }
    const computadora = () => String((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "").slice(0, 120);
    const cuandoTexto = (ms) => (window.HoraCR ? HoraCR.fecha(new Date(ms), { day: "numeric", month: "long" }) + " a las " : "") + hora(ms);
    // Lo que cuenta como «algo cambió»: todo menos el tiempo leyendo tableros del informe de cierre (js/pareo-dgt-cierre.js), que sube
    // solo cada pocos segundos mientras haya tableros: por él no se vuelve a subir el respaldo (sí va en la copia que se sube).
    function firmaDe(claves) {
        const c = Object.assign({}, claves);
        try { if (c["pareo-dgt-cierre"]) c["pareo-dgt-cierre"] = JSON.stringify(Object.assign({}, JSON.parse(c["pareo-dgt-cierre"]), { encendida: null })); } catch (_) { /* tal cual */ }
        return JSON.stringify(c);
    }
    async function respaldar() {
        if (subiendo || !window.sb || !window.PareoDGTDirecto || !PareoDGTDirecto.puertos()) return;   // solo la computadora de los tableros
        if (window.PareoDGTSimulador && window.PareoDGTSimulador.activo()) return;   // el ensayo de la sala no se respalda
        const copia = copiaActual();
        const firma = firmaDe(copia.claves);
        if (firma === ultimaFirma) return;
        subiendo = true;
        try {
            const { data: ses } = await sb.auth.getSession();
            const uid = ses && ses.session && ses.session.user && ses.session.user.id;
            if (!uid) { estadoNube("El respaldo en la nube necesita la sesión iniciada.", true); return; }
            const { data, error } = await sb.from("pareo_dgt_respaldo").upsert({ dueno_id: uid, copia, computadora: computadora() }, { onConflict: "dueno_id" }).select("actualizado").single();
            if (error) throw new Error(error.message || "error");
            ultimaFirma = firma;
            const ms = Date.parse((data && data.actualizado) || "") || Date.now();
            estadoNube("Respaldo en la nube guardado a las " + hora(ms) + ". Se guarda solo cada " + (CADA_MS >= 120000 ? Math.round(CADA_MS / 60000) + " minutos" : "poco") + " si algo cambió.");
        } catch (e) {
            estadoNube("No se pudo guardar el respaldo en la nube (" + ((e && e.message) || e) + "): se vuelve a intentar solo. Mientras, «Bajar la copia» sigue sirviendo.", true);
        } finally {
            subiendo = false;
        }
    }
    async function traerNube() {
        const b = $("directo-nube-traer");
        b.disabled = true;
        estadoNube("Buscando el respaldo en la nube…");
        try {
            const { data, error } = await sb.from("pareo_dgt_respaldo").select("copia, computadora, actualizado").maybeSingle();
            if (error) throw new Error(error.message || "error");
            if (!data || !data.copia || data.copia.tipo !== TIPO || !data.copia.claves) {
                estadoNube("No hay respaldo en la nube con esta cuenta: la computadora de los tableros tiene que haber entrado con la misma cuenta y tener los puertos conectados.", true);
                return;
            }
            const ms = Date.parse(data.actualizado || "");
            estadoNube("Respaldo encontrado: del " + cuandoTexto(ms) + (data.computadora ? " (" + data.computadora + ")" : "") + ".");
            await aplicarCopia(data.copia, "el respaldo en la nube del " + cuandoTexto(ms), { titulo: "¿Traer el respaldo de la nube?", aceptar: "Traer el respaldo" });
        } catch (e) {
            estadoNube("No se pudo traer el respaldo: " + ((e && e.message) || e) + ".", true);
        } finally {
            b.disabled = false;
        }
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("directo-otra")) return;
        $("directo-nube-traer").addEventListener("click", traerNube);
        setInterval(respaldar, CADA_MS);
        $("directo-copia-bajar").addEventListener("click", bajarCopia);
        $("directo-copia-cargar").addEventListener("change", cargarCopia);
        if (EVENTO) { $("directo-traer").hidden = false; $("directo-traer").addEventListener("click", traer); }
        let cargada = null;
        try { cargada = sessionStorage.getItem("pareo-dgt-copia-cargada"); sessionStorage.removeItem("pareo-dgt-copia-cargada"); } catch (_) { /* nada */ }
        if (cargada) {
            $("directo-otra").open = true;
            estadoOtra("Copia cargada. Conecta Lichess en el paso 3" + (EVENTO ? ", toca «Traer las partidas de la Mesa»" : "") + " y conecta los puertos.");
            setTimeout(() => API() && API().anotar("Copia de otra computadora cargada."), 0);
        }
    });

    window.PareoDGTOtra = { CLAVES, TIPO };
})();

/*! rev bfb5bbb0d2d82f9f */
