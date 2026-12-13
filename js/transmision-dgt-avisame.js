/* «Avísame cuando termine» en «Sigue a tu jugador» (transmision-dgt.html).

   La familia toca el botón en la ficha de su jugador y le llega un aviso al
   celular (Web Push, con el service worker del sitio, sw.js) cuando termina
   cada partida suya, con el resultado. Lo guarda y lo manda la Edge Function
   pareo-publicar (acciones dgt_avisame y dgt_avisame_baja; dgt_avisar lo llama
   la computadora de los tableros al publicar, js/pareo-dgt-publicar.js), con
   las mismas llaves que «Avisarme en este celular» de Pareo Integral.

   El permiso se pide solo al tocar el botón (el navegador deja preguntar una
   vez). Qué jugadores sigue ESTE celular se recuerda en este navegador, solo
   para pintar el botón: lo que vale es lo que guardó la función. Ver
   «"Avísame cuando termine"» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";
    const LOCAL = "transmision-dgt-avisame";
    const $ = (id) => document.getElementById(id);
    const hayPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const seguidos = () => { try { const l = JSON.parse(localStorage.getItem(LOCAL) || "[]"); return Array.isArray(l) ? l : []; } catch (_) { return []; } };
    const guardar = (l) => { try { localStorage.setItem(LOCAL, JSON.stringify(l.slice(-50))); } catch (_) { /* solo es para el botón */ } };
    const clave = (j) => j.slug + "|" + j.tnr + "|" + j.nombre;
    let actual = null, ocupado = false;

    const llaveBytes = (b64) => {
        const s = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
        return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    };
    function registro() {
        const tarde = new Promise((r) => setTimeout(() => r(null), 8000));
        return Promise.race([navigator.serviceWorker.ready, tarde]);
    }
    // Nunca lanza: lo que conteste la función, o { ok: false, error } (error null si no hubo respuesta).
    async function llamar(cuerpo) {
        try {
            const { data, error } = await window.sb.functions.invoke("pareo-publicar", { body: cuerpo });
            if (!error) return data && typeof data === "object" ? data : { ok: false, error: null };
            const r = error.context && typeof error.context.json === "function" ? await error.context.json().catch(() => null) : null;
            return r && typeof r === "object" ? r : { ok: false, error: null };
        } catch (_) { return { ok: false, error: null }; }
    }

    function pintar() {
        const caja = $("td-avisame");
        caja.hidden = !actual || !hayPush();
        if (caja.hidden) return;
        const si = seguidos().includes(clave(actual));
        const b = $("td-avisame-boton");
        b.setAttribute("aria-pressed", si ? "true" : "false");
        const icono = document.createElement("span");
        icono.setAttribute("aria-hidden", "true");
        icono.textContent = "🔔";
        b.replaceChildren(icono, si ? "Avisos de " + actual.nombre + ": encendidos" : "Avísame cuando termine");
        b.disabled = ocupado;
    }

    async function tocar() {
        if (!actual || ocupado) return;
        const j = actual, estado = $("td-avisame-estado");
        ocupado = true;
        pintar();
        try {
            if (seguidos().includes(clave(j))) {
                const reg = await registro();
                const sub = reg && (await reg.pushManager.getSubscription());
                if (sub) await llamar({ accion: "dgt_avisame_baja", slug: j.slug, tnr: j.tnr, jugador: j.nombre, suscripcion: { endpoint: sub.endpoint } });
                guardar(seguidos().filter((x) => x !== clave(j)));
                estado.textContent = "Listo: este celular ya no recibe los avisos de " + j.nombre + ".";
                return;
            }
            estado.textContent = "Pidiendo el permiso del navegador…";
            const permiso = await Notification.requestPermission();
            if (permiso !== "granted") {
                estado.textContent = "Sin el permiso de notificaciones no se pueden mandar avisos a este celular. Se puede cambiar en la configuración del navegador.";
                return;
            }
            const reg = await registro();
            if (!reg) { estado.textContent = "Este navegador no dejó preparar los avisos. Recarga la página e intenta de nuevo."; return; }
            const llave = await llamar({ accion: "push_llave" });
            if (!llave.ok) { estado.textContent = llave.error || "No se pudo. Revisa la conexión e intenta de nuevo."; return; }
            const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llaveBytes(llave.llave) }));
            const r = await llamar({ accion: "dgt_avisame", slug: j.slug, tnr: j.tnr, jugador: j.nombre, suscripcion: sub.toJSON() });
            if (!r.ok) { estado.textContent = r.error || "No se pudo. Revisa la conexión e intenta de nuevo."; return; }
            guardar([...new Set([...seguidos(), clave(j)])]);
            estado.textContent = "✓ Listo: te llegó un primer aviso de prueba. Te avisaremos cuando termine cada partida de " + j.nombre + ".";
        } catch (_) {
            estado.textContent = "No se pudo preparar los avisos en este celular. Intenta de nuevo.";
        } finally {
            ocupado = false;
            pintar();
        }
    }

    document.addEventListener("transmision-dgt:ficha", (ev) => {
        const d = ev.detail || {};
        const nuevo = d.slug && d.tnr && d.nombre ? { slug: d.slug, tnr: d.tnr, nombre: d.nombre } : null;
        if (!nuevo || !actual || clave(nuevo) !== clave(actual)) $("td-avisame-estado").textContent = "";
        actual = nuevo;
        pintar();
    });
    $("td-avisame-boton").addEventListener("click", tocar);
})();

/*! rev bfb5bbb0d2d82f9f */
