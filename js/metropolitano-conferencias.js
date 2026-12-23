/* Las conferencias magistrales del Metropolitano 2026
   (metropolitano-conferencias.html): tres charlas presenciales en el Estadio
   Nacional, con su formulario para inscribirse.

   Guarda en el sistema de formularios, como js/metropolitano-pedido-comida.js:
   manda a `responder_formulario()` con el slug de abajo. Las claves que se
   mandan tienen que ser los `id` de los `campos` de esa fila de
   `public.formularios` (copia en herramientas/metropolitano-conferencias-campos.json).

   Cada conferencia se cierra sola a la hora en que empieza; con todas
   cerradas, el formulario no se enseña (la base cierra en el mismo minuto que
   la última, `cierra_el` de la fila). Ver «Las conferencias del Metropolitano»
   en docs/decisiones/cuentas-y-formularios.md. */
(function () {
    "use strict";

    const SLUG = "metropolitano-2026-conferencias";
    const CAMPOS = ["nombre", "correo", "telefono", "conferencias", "personas", "vinculo", "encargado", "pregunta", "total_crc", "comprobante"];
    // El `id` de la fila: la carpeta del comprobante en el bucket formulario-adjuntos.
    const FORMULARIO = "3cf4cef6-d767-47bd-8c87-00946c14a19f";
    /* Colones por persona: cada conferencia trae su `precio`, y las de
       `cuales` juntas salen en promoción. La 2 se suma aparte. */
    const PROMOCION = { cuales: ["1", "3"], precio: 10000 };
    const LUGAR = "Estadio Nacional de Costa Rica, La Sabana, San José";
    const MAX_PERSONAS = 10;
    /* `nombre` es lo que se guarda en la respuesta. La duración no está
       anunciada: en el calendario se aparta una hora. */
    const CONFERENCIAS = [
        { id: "1", precio: 7500, inicio: "2026-12-25T15:00:00-06:00", titulo: "Leyendo las intenciones del rival", quien: "Maestro FIDE David Girón", nombre: "Conferencia 1 · 25 de diciembre, 3:00 p. m." },
        { id: "2", precio: 5000, inicio: "2026-12-27T15:30:00-06:00", titulo: "Cómo acompañar a tu hijo ajedrecista", quien: "WIM Tania Hernández", nombre: "Conferencia 2 · 27 de diciembre, 3:30 p. m." },
        { id: "3", precio: 7500, inicio: "2026-12-31T10:00:00-06:00", titulo: "Puntos críticos de la partida", quien: "Maestro Internacional Jorge Girón Rendón", nombre: "Conferencia 3 · 31 de diciembre, 10:00 a. m." },
    ];

    const $ = (id) => document.getElementById(id);
    const CAMPO = "w-full bg-brand-50 dark:bg-brand-950 border border-brand-200 dark:border-brand-700 rounded-lg px-3 py-2.5 text-sm text-brand-800 dark:text-brand-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";
    document.querySelectorAll("[data-campo]").forEach((x) => { x.className = CAMPO; });

    // Administración inscribe también a una que ya empezó (js/admin-siempre.js).
    let admin = false;
    const abierta = (c) => admin || Date.now() < new Date(c.inicio).getTime();
    const casilla = (c) => $("conferencia-" + c.id);
    const elegidas = () => CONFERENCIAS.filter((c) => abierta(c) && casilla(c).checked);
    const valor = (id) => $(id).value.trim();
    const personas = () => { const n = Number(valor("personas")); return Number.isInteger(n) && n >= 1 && n <= MAX_PERSONAS ? n : 0; };

    /* ---------- El total a pagar ---------- */

    const colones = (n) => "₡" + String(n).replace(/\B(?=(\d{3})+$)/g, "\u00a0");
    const enPromocion = (cs) => PROMOCION.cuales.every((id) => cs.some((c) => c.id === id));
    function porPersona(cs) {
        const promo = enPromocion(cs);
        return cs.reduce((s, c) => s + (promo && PROMOCION.cuales.includes(c.id) ? 0 : c.precio), promo ? PROMOCION.precio : 0);
    }
    const total = () => personas() * porPersona(elegidas());
    function pintarTotal() {
        const n = personas(), c = elegidas();
        $("total").textContent = n && c.length
            ? "Total a pagar: " + colones(total()) + " (" + (n === 1 ? "1 persona" : n + " personas") + " × " + colones(porPersona(c)) + (enPromocion(c) ? ", con la 1 y la 3 en promoción)" : ")")
            : "Marca la conferencia y cuántas personas van para ver el total.";
    }
    const comprobante = window.Adjuntos.montarSelector($("comprobante"), $("comprobante-lista"), $("comprobante-estado"), {
        alError: (t) => { $("error-comprobante").textContent = t; },
    });

    /* ---------- Lo que falta, junto a su campo ---------- */

    function limpiarErrores() {
        document.querySelectorAll("[data-error]").forEach((e) => { e.textContent = ""; });
        document.querySelectorAll("#formulario [aria-invalid]").forEach((e) => e.removeAttribute("aria-invalid"));
        $("msg").textContent = "";
    }
    function faltas() {
        const f = [];
        if (!elegidas().length) f.push(["conferencias", "Marca al menos una conferencia."]);
        if (valor("nombre").length < 3) f.push(["nombre", "Escribe tu nombre completo."]);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor("correo"))) f.push(["correo", "Escribe un correo válido, como nombre@ejemplo.com."]);
        if (!personas()) f.push(["personas", "Escribe un número del 1 al " + MAX_PERSONAS + "."]);
        if (!$("vinculo").value) f.push(["vinculo", "Elige una opción."]);
        if (!comprobante.cantidad()) f.push(["comprobante", "Sube la foto o el PDF del comprobante de pago."]);
        if (!$("acepta").checked) f.push(["acepta", "Falta aceptar el uso de los datos."]);
        return f;
    }
    function mostrarFaltas(f) {
        f.forEach(([id, texto]) => {
            $("error-" + id).textContent = texto;
            if (id === "conferencias") CONFERENCIAS.forEach((c) => casilla(c).setAttribute("aria-invalid", "true"));
            else $(id).setAttribute("aria-invalid", "true");
        });
        $("msg").textContent = f.length === 1 ? "Falta un dato: " + f[0][1] : "Faltan " + f.length + " datos: están marcados arriba.";
        const id = f[0][0];
        (id === "conferencias" ? casilla(CONFERENCIAS.find(abierta)) : $(id)).focus();
    }

    function respuestas() {
        return {
            nombre: valor("nombre"),
            correo: valor("correo"),
            telefono: valor("telefono"),
            conferencias: elegidas().map((c) => c.nombre),
            personas: Number(valor("personas")),
            vinculo: $("vinculo").value,
            encargado: valor("encargado"),
            pregunta: valor("pregunta"),
            total_crc: total(),
        };
    }

    /* ---------- La pantalla final ---------- */

    let anotadas = [];
    function mostrarListo(r, cuales) {
        anotadas = cuales;
        $("listo-nombre").textContent = r.nombre + (r.personas > 1 ? " · " + r.personas + " personas" : "");
        $("listo-total").textContent = "Total: " + colones(r.total_crc) + ". La organización revisa el comprobante.";
        $("listo-lista").replaceChildren(...cuales.map((c) => {
            const li = document.createElement("li");
            li.textContent = c.nombre + (c.titulo ? " — «" + c.titulo + "», " + c.quien : "");
            return li;
        }));
        $("formulario").hidden = true;
        $("listo").hidden = false;
        $("listo").focus();
        $("listo").scrollIntoView({ block: "start" });
    }

    function calendario() {
        return window.CalendarioIcs.armarHoras({
            nombre: "Conferencias del Metropolitano 2026",
            eventos: anotadas.map((c) => ({
                uid: "metropolitano-2026-conferencia-" + c.id + "@ajedrez-integral.com",
                inicio: c.inicio,
                fin: new Date(new Date(c.inicio).getTime() + 3600000).toISOString(),
                resumen: "Conferencia " + c.id + " del Metropolitano" + (c.titulo ? ": " + c.titulo : ""),
                lugar: LUGAR,
                descripcion: (c.quien ? c.quien + ". " : "") + "Presencial. La hora de cierre es aproximada.",
                url: "https://ajedrez-integral.com/metropolitano-conferencias",
                aviso: "-PT1H",
            })),
        }).texto;
    }

    async function enviar(ev) {
        ev.preventDefault();
        limpiarErrores();
        revisarCierre();
        if ($("formulario").hidden) return;
        const f = faltas();
        if (f.length) { mostrarFaltas(f); return; }
        const r = respuestas(), cuales = elegidas();
        $("enviar").disabled = true;
        $("msg").textContent = "Enviando…";
        try {
            r.comprobante = await comprobante.subirTodo(window.sb.storage.from("formulario-adjuntos"), FORMULARIO, (t) => { $("msg").textContent = t; });
        } catch (e) {
            $("enviar").disabled = false;
            $("msg").textContent = e.message;
            return;
        }
        $("msg").textContent = "Enviando…";
        let data = null, err = null;
        try {
            ({ data, error: err } = await window.sb.rpc("responder_formulario", {
                p_slug: SLUG,
                p_respuestas: r,
                p_version_privacidad: window.LegalVersion.PRIVACIDAD,
            }));
        } catch (e) { err = e; }
        $("enviar").disabled = false;
        if (err || !data || !data.ok) {
            $("msg").textContent = (data && data.error) || "No se pudo enviar. Revisa tu conexión y vuelve a intentarlo.";
            return;
        }
        $("msg").textContent = "";
        mostrarListo(r, cuales);
    }

    /* ---------- La ventana ----------
       El formulario no se ve en la página: se abre encima con «Inscribirme» o
       con la dirección …#inscribirme. «Atrás» del celular la cierra sin salir
       de la página, y un clic afuera NO: se perdería de vista a medio llenar. */
    const ventana = $("inscribirme");
    function abrir(conferencia) {
        const c = CONFERENCIAS.find((x) => x.id === conferencia);
        if (c && abierta(c) && !$("formulario").hidden) { casilla(c).checked = true; pintarTotal(); }
        if (!ventana.open) ventana.showModal();
    }
    document.addEventListener("click", (ev) => {
        const a = ev.target.closest('a[href="#inscribirme"]');
        if (!a) return;
        ev.preventDefault();
        if (!ventana.open) history.pushState({ conferencias: true }, "", "#inscribirme");
        abrir(a.dataset.conferencia);
    });
    $("cerrar").addEventListener("click", () => ventana.close());
    ventana.addEventListener("close", () => {
        if (history.state && history.state.conferencias) history.back();
        else if (location.hash === "#inscribirme") history.replaceState(null, "", location.pathname + location.search);
    });
    window.addEventListener("popstate", () => {
        if (location.hash === "#inscribirme") abrir();
        else if (ventana.open) ventana.close();
    });

    // La conferencia que ya empezó no se puede marcar; con todas cerradas, no hay formulario.
    function revisarCierre() {
        CONFERENCIAS.forEach((c) => {
            if (abierta(c)) return;
            casilla(c).checked = false;
            casilla(c).disabled = true;
            $("cerrada-" + c.id).hidden = false;
            $("abrir-" + c.id).hidden = true;
        });
        pintarTotal();
        if (CONFERENCIAS.some(abierta) || !$("listo").hidden) return;
        $("formulario").hidden = true;
        $("cerrado").hidden = false;
    }

    $("formulario").addEventListener("submit", enviar);
    $("formulario").addEventListener("input", pintarTotal);
    $("calendario").addEventListener("click", () => window.CalendarioIcs.bajar(calendario(), "conferencias-metropolitano-2026.ics"));
    $("otra").addEventListener("click", () => {
        $("formulario").reset();
        comprobante.limpiar();
        limpiarErrores();
        $("listo").hidden = true;
        $("formulario").hidden = false;
        revisarCierre();
        if (!$("formulario").hidden) $("nombre").focus();
    });
    revisarCierre();
    setInterval(revisarCierre, 30000);
    window.AdminSiempre.soy().then((si) => {
        if (!si) return;
        admin = true;
        CONFERENCIAS.forEach((c) => {
            casilla(c).disabled = false;
            $("cerrada-" + c.id).hidden = true;
            $("abrir-" + c.id).hidden = false;
        });
        if (!$("cerrado").hidden) { $("cerrado").hidden = true; $("formulario").hidden = false; }
    });
    if (location.hash === "#inscribirme") abrir();

    // Para el verificador.
    window.MetropolitanoConferencias = { SLUG, CAMPOS, FORMULARIO, PROMOCION, CONFERENCIAS, calendario };
})();

/*! rev bfb5bbb0d2d82f9f */
