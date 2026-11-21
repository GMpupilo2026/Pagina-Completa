/* El código de sesion.html.

   La clase en vivo: las otras ventanas de la clase. El modo proyector,
   «Ver como alumno» y el control remoto desde el celular del profe.
   Salió de js/sesion.js tal cual (ver «sesion.js en partes» en
   docs/decisiones/clase-en-vivo.md). Es un script clásico que sesion.html carga
   ANTES de sesion.js, y SOLO DECLARA: funciones y variables con un valor fijo.
   Lo que sesion.js hacía suelto en medio de estas funciones (enganchar
   botones, arrancar un setInterval) va en las funciones conectar…(), y
   sesion.js las llama en el mismo punto donde estaba ese código: el orden en
   que corre todo es el de antes. Usa lo de sesion.js (board, sb, profile,
   isTeacher, setStatus…) solo dentro de funciones, que corren cuando
   sesion.js ya cargó. */

/* Lo que sesion.js hacía suelto en este punto, tal cual y en el mismo orden:
   sesion.js llama a conectarProyectorYControl() en ese mismo lugar. */
function conectarProyectorYControl() {

    /* ---------- El modo proyector ----------
       Otra ventana con el tablero solo (sesion.html?proyector=1), para la
       tele o el proyector del aula: lo que se esconde lo decide el CSS
       (lista blanca .proyector-se-ve, en css/styles.css). */
    if (document.getElementById("proyector-btn")) {
        document.getElementById("proyector-btn").addEventListener("click", () => {
            window.open("sesion.html?proyector=1", "ajedrez-proyector");
        });
    }
    if (document.getElementById("vista-alumno-btn")) {
        document.getElementById("vista-alumno-btn").addEventListener("click", () => window.open("sesion.html?como=alumno", "ajedrez-vista-alumno"));
    }

    /* ---------- El control remoto ----------
       sesion.html?control=1, en el celular del profe con su misma cuenta:
       cada botón escribe en game_state lo mismo que su botón de siempre, así
       que la clase y el proyector lo siguen. La partida votada no: vive en
       la ventana donde se empezó (ver «La clase juega votando»). */
    if (document.getElementById("control-btn")) {
        const enlace = new URL("sesion.html?control=1", location.href).href;
        document.getElementById("control-enlace-url").textContent = enlace;
        document.getElementById("control-btn").addEventListener("click", (e) => {
            const caja = document.getElementById("control-enlace");
            caja.hidden = !caja.hidden;
            e.currentTarget.setAttribute("aria-expanded", caja.hidden ? "false" : "true");
        });
        document.getElementById("control-copiar-btn").addEventListener("click", async () => {
            try { await navigator.clipboard.writeText(enlace); setStatus("Copiaste la dirección del control remoto."); }
            catch (e) { setStatus("No se pudo copiar: escríbela en tu celular tal como se ve."); }
        });
    }
    document.getElementById("control-inicio-btn").addEventListener("click", clicEn("move-nav-first"));
    document.getElementById("control-anterior-btn").addEventListener("click", clicEn("move-nav-prev"));
    document.getElementById("control-siguiente-btn").addEventListener("click", clicEn("move-nav-next"));
    document.getElementById("control-final-btn").addEventListener("click", clicEn("move-nav-last"));
    document.getElementById("control-pensar-btn").addEventListener("click", async () => {
        if (await guardarPensar({ at: new Date().toISOString(), segundos: 60, texto: null })) setStatus("⏳ 1 minuto para pensar: toda la clase ve la cuenta regresiva.");
    });
    document.getElementById("control-elegir-btn").addEventListener("click", () => elegirAlAzar());
    document.getElementById("control-mapa-btn").addEventListener("click", () => {
        if (!currentQuestion || currentQuestion.closed_at) { setStatus("No hay una pregunta abierta para pasar su mapa."); return; }
        pasarEncuestaAlTablero();
    });
    document.getElementById("control-podio-btn").addEventListener("click", () => {
        const cb = document.getElementById("podio-con-nombres");
        mostrarPodio(cb ? cb.checked : true);
    });
    document.getElementById("control-flechas-btn").addEventListener("click", () => board.clearMarks());

    document.getElementById("proyector-completa-btn").addEventListener("click", () => {
        const el = document.documentElement;
        if (document.fullscreenElement) document.exitFullscreen();
        else if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
    });
}
/* ---------- «Ver como alumno» ----------
   sesion.html?como=alumno: el profe ve su propia clase como la ve un
   alumno (la pregunta, el calentamiento, el podio, los equipos…), para
   revisar antes de mostrar algo, sin otra cuenta. NADA se manda desde
   acá: se cortan en el cliente de Supabase todos los insert, upsert,
   update y delete, y las funciones que no son de lectura. La presencia
   entra con su propio rol («vista-previa»), que no cuenta como alumno:
   ni asistencia, ni turno, ni aviso de quién no contesta. */
const RPC_DE_LECTURA = new Set(["mis_clases", "premios_de_alumno", "trofeos_de", "resultados_de_la_pregunta",
    "nombres_de_jugadores", "alumnos_del_profesor", "resumen_de_la_clase", "salida_de_la_clase", "resumen_del_mes",
    "puntos_de_la_clase", "puntos_del_mes", "puntos_de_tandas", "puntos_de_tandas_del_mes",
    "puntos_de_habilidades", "puntos_de_habilidades_del_mes", "ventajas_perdidas", "ventajas_perdidas_del_mes"]);
function nadaQueMandar() {
    const p = Promise.resolve({ data: null, error: null });
    const cadena = new Proxy({}, { get: (_, k) => (k === "then" ? p.then.bind(p) : k === "catch" ? p.catch.bind(p) : () => cadena) });
    return cadena;
}
function prepararVistaPrevia() {
    document.documentElement.classList.add("vista-previa");
    document.getElementById("vista-previa-barra").hidden = false;
    const from = sb.from.bind(sb), rpc = sb.rpc.bind(sb);
    sb.from = (tabla) => {
        const q = from(tabla);
        ["insert", "upsert", "update", "delete"].forEach((m) => { q[m] = () => nadaQueMandar(); });
        return q;
    };
    sb.rpc = (nombre, args, opciones) => (RPC_DE_LECTURA.has(nombre) ? rpc(nombre, args, opciones) : nadaQueMandar());
}
const clicEn = (id) => () => document.getElementById(id).click();

/*! rev bfb5bbb0d2d82f9f */
