/* centroamericano-apoyo.html: «Llamar al principal», el botón del personal de apoyo de un torneo (guardas de
 * dispositivos, acreditación, parqueos…).
 *
 * Sin cuenta: entra con el QR que le da la organización; el token va después del «#» (así no viaja en las visitas
 * ni queda en los registros del servidor) y lo valida la Edge Function centroamericano-apoyo. Con él solo se puede
 * llamar al principal y ver si ya viene. La llamada le llega al principal como notificación push en el celular (y el
 * reloj) y a la organización en «Ayuda y avisos». Ver «Llamar al principal: al celular y al reloj» en
 * docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";
    const $ = (id) => document.getElementById(id);
    const token = (location.hash || "").replace(/^#(t=)?/, "").trim();
    const LEER_MS = 10000;
    let llamada = null;
    let enviando = false;

    async function pedir(cuerpo) {
        const { data, error } = await window.sb.functions.invoke("centroamericano-apoyo", { body: Object.assign({ token }, cuerpo) });
        let d = data;
        if (error && error.context && typeof error.context.json === "function") {
            try { d = await error.context.json(); } catch (e) { /* sin cuerpo */ }
        }
        if (error || !d || d.error) {
            const e = new Error((d && typeof d.error === "string" && d.error) || "No hubo respuesta. Revisa tu conexión.");
            e.http = error && error.context && error.context.status;
            throw e;
        }
        return d;
    }

    function sinEnlace(texto) {
        $("sin-enlace").textContent = texto;
        $("sin-enlace").hidden = false;
        $("ap-app").hidden = true;
    }

    const hora = (iso) => window.HoraCR.hora(new Date(iso));

    function pintar() {
        const caja = $("ap-estado");
        const boton = $("ap-llamar");
        const abierta = llamada && llamada.estado === "abierto";
        boton.disabled = enviando || abierta;
        boton.setAttribute("aria-disabled", boton.disabled ? "true" : "false");
        if (!llamada) { caja.hidden = true; return; }
        caja.hidden = false;
        caja.dataset.estado = llamada.estado;
        caja.textContent = abierta
            ? "🆘 Llamaste al principal a las " + hora(llamada.creado) + ". Ya le llegó el aviso: espera, va para allá."
            : "✓ El principal ya atendió tu llamada de las " + hora(llamada.creado) + (llamada.atendido_en ? " (a las " + hora(llamada.atendido_en) + ")" : "") + ". Si lo necesitas otra vez, vuelve a llamar.";
    }

    async function leer() {
        try {
            const d = await pedir({ action: "leer" });
            $("ap-quien").textContent = d.nombre + " · " + d.puesto + (d.evento ? " · " + d.evento : "");
            $("ap-app").hidden = false;
            llamada = d.llamada;
            pintar();
            return true;
        } catch (e) {
            if (e.http === 401 || e.http === 403 || e.http === 404) { sinEnlace(e.message); return false; }
            return true; // sin señal: se reintenta en la siguiente vuelta
        }
    }

    async function llamar() {
        if (enviando) return;
        enviando = true;
        pintar();
        try {
            const d = await pedir({ action: "llamar", texto: $("ap-texto").value });
            llamada = d.llamada;
            $("ap-texto").value = "";
            try { if (navigator.vibrate) navigator.vibrate(150); } catch (e) { /* sin vibración */ }
        } catch (e) {
            await window.Avisos.alerta(e.message, { titulo: "No se pudo llamar", aceptar: "Entendido" });
        } finally {
            enviando = false;
            pintar();
        }
    }

    async function iniciar() {
        if (!/^[0-9a-f]{64}$/.test(token)) {
            sinEnlace("Esta página se abre con el QR que te da la organización del torneo. Escanéalo otra vez o pide uno nuevo.");
            return;
        }
        $("ap-llamar").addEventListener("click", llamar);
        if (!(await leer())) return;
        // Mientras esté abierta, se pone al día sola (para saber si el principal ya viene).
        const vuelta = setInterval(async () => { if (!document.hidden && !(await leer())) clearInterval(vuelta); }, LEER_MS);
        document.addEventListener("visibilitychange", () => { if (!document.hidden) leer(); });
    }

    iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
