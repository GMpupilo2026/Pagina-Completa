/* «Llamar al principal», el lado de la organización (pestaña «Ayuda y avisos» de centroamericano-mesas.html).
 *
 * Tres cosas, del evento elegido arriba de la página:
 *  1. «Recibir las llamadas en este celular»: enciende los avisos push de ESTE aparato (js/notificaciones.js, la misma
 *     suscripción de la Academia) y anota a la persona en centroamericano_llamadas_destino. Desde ahí, los pedidos de
 *     ayuda de los árbitros y las llamadas del personal de apoyo de los eventos que organiza le llegan como
 *     notificación al celular —y al reloj, que repite las del celular— aunque la página esté cerrada. Las manda el
 *     servidor (_compartido/llamar-principal.ts), no esta página.
 *  2. Las llamadas abiertas del personal de apoyo, con «Voy» (la marca atendida: quién y cuándo lo pone la base).
 *  3. Los QR del personal de apoyo (guardas de dispositivos, acreditación, parqueos…): uno por persona, con su
 *     puesto; abren centroamericano-apoyo.html#<token>, sin cuenta.
 * Ver «Llamar al principal: al celular y al reloj» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";
    const sb = window.sb;
    const $ = (id) => document.getElementById(id);
    const LEER_MS = 6000;
    const VENCE_DIAS = 10;
    const PUESTOS = ["Guarda de dispositivos", "Acreditación", "Parqueos"];
    let evento = () => "";
    let vistas = null;      // ids de llamadas ya vistas (para vibrar solo con lo nuevo; la primera lectura no vibra)
    let enlaces = [];

    function el(tag, attrs, ...hijos) {
        const n = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs || {})) {
            if (v == null || v === false) continue;
            if (k === "texto") n.textContent = v;
            else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
            else n.setAttribute(k, v === true ? "" : v);
        }
        for (const h of hijos) if (h != null && h !== false) n.append(h);
        return n;
    }
    const avisar = (t, error) => (error ? window.Avisos.alerta(t, { titulo: "No se pudo", aceptar: "Entendido" }) : window.Avisos.avisar ? window.Avisos.avisar(t) : null);
    const hora = (iso) => window.HoraCR.hora(new Date(iso));

    // ------------------------------------------------------------ 1. recibir en este celular
    async function estadoCelular() {
        const N = window.Notificaciones;
        const { data } = await sb.from("centroamericano_llamadas_destino").select("user_id").limit(1);
        const anotado = !!(data && data.length);
        const aparato = N ? await N.estado() : "no-se-puede";
        return { anotado, aparato };
    }
    async function pintarCelular() {
        const caja = $("ll-celular");
        if (!caja) return;
        const { anotado, aparato } = await estadoCelular();
        const encendido = anotado && aparato === "encendido";
        const nota = aparato === "no-se-puede" ? "Este navegador no puede recibir notificaciones. En el celular, ábrelo en Chrome (en iPhone, instala primero la app)."
            : aparato === "bloqueado" ? "Las notificaciones de este sitio están bloqueadas en este navegador: permítelas en su configuración (el candado junto a la dirección → Notificaciones → Permitir) y vuelve a tocar el botón."
            : encendido ? "Encendido: los pedidos de ayuda de los árbitros y las llamadas del personal de tus eventos te llegan a este celular, y con él al reloj, aunque cierres esta página."
            : anotado ? "Recibes las llamadas en otro aparato, pero no en este. Tócalo en este celular para recibirlas aquí también."
            : "Apagado: las llamadas solo se ven en esta pantalla.";
        caja.replaceChildren(
            el("div", { class: "cam-acciones cam-acciones-sin-margen" },
                el("button", { type: "button", class: "cam-btn" + (encendido ? " cam-btn-claro" : ""), id: "ll-celular-boton", "aria-pressed": encendido ? "true" : "false", disabled: aparato === "no-se-puede", onclick: () => (encendido ? apagarCelular() : encenderCelular()) },
                    el("span", { "aria-hidden": "true", texto: encendido ? "🔔 " : "🔕 " }), encendido ? "Dejar de recibir las llamadas" : "Recibir las llamadas en este celular (y el reloj)"),
                encendido ? el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", onclick: probar }, "Mandarme una de prueba") : null),
            el("p", { class: "cam-herramientas-nota", id: "ll-celular-nota", role: "status", texto: nota }));
    }
    async function encenderCelular() {
        try {
            const { data: { session } } = await sb.auth.getSession();
            if (!session) throw new Error("Tu sesión venció: vuelve a entrar.");
            await window.Notificaciones.encender(session);
            const { error } = await sb.from("centroamericano_llamadas_destino").upsert({ user_id: session.user.id }, { onConflict: "user_id", ignoreDuplicates: true });
            if (error) throw new Error(error.message);
            avisar("Listo: las llamadas te llegan a este celular. Para el reloj, revisa en la app Galaxy Wearable que Chrome tenga permitidas las notificaciones.");
        } catch (e) { await avisar(e.message || String(e), true); }
        await pintarCelular();
    }
    async function apagarCelular() {
        const ok = await window.Avisos.confirmar("Dejas de recibir en tus aparatos los pedidos de ayuda y las llamadas del personal. Se siguen viendo en esta pantalla.", { titulo: "Dejar de recibir las llamadas", aceptar: "Dejar de recibirlas" });
        if (!ok) return;
        const { data: { session } } = await sb.auth.getSession();
        const { error } = await sb.from("centroamericano_llamadas_destino").delete().eq("user_id", session && session.user.id);
        if (error) await avisar(error.message, true);
        await pintarCelular();
    }
    async function probar() {
        try {
            const { data: { session } } = await sb.auth.getSession();
            await window.Notificaciones.probar(session, { llamada: true });
            avisar("Mandada: en unos segundos te llega una notificación de prueba a tus aparatos.");
        } catch (e) { await avisar(e.message || String(e), true); }
    }

    // ------------------------------------------------------------ 2. las llamadas del personal
    async function cargarLlamadas() {
        const caja = $("ll-llamadas");
        if (!caja) return;
        const ids = enlaces.map((x) => x.id);
        let filas = [];
        if (ids.length) {
            const { data, error } = await sb.from("centroamericano_apoyo_llamadas").select("id, enlace_id, texto, creado, estado, atendido_en")
                .in("enlace_id", ids).order("creado", { ascending: false }).range(0, 99);
            if (error) return;
            filas = data || [];
        }
        const abiertas = filas.filter((f) => f.estado === "abierto");
        const nuevas = vistas ? abiertas.filter((f) => !vistas.has(f.id)) : [];
        if (nuevas.length) { try { if (navigator.vibrate) navigator.vibrate([300, 120, 300]); } catch (e) { /* sin vibración */ } }
        vistas = new Set(filas.map((f) => f.id));
        const quien = (f) => enlaces.find((x) => x.id === f.enlace_id) || { nombre: "¿?", puesto: "Personal de apoyo" };
        $("ll-sin-llamadas").hidden = abiertas.length > 0;
        caja.replaceChildren(...abiertas.map((f) => {
            const q = quien(f);
            return el("article", { class: "cam-pedido", "data-estado": "abierto", "data-tipo": "apoyo", "data-id": f.id },
                el("p", { class: "font-bold", texto: "📣 " + q.puesto + " te llama: " + q.nombre }),
                el("p", { class: "text-sm", texto: "A las " + hora(f.creado) + (f.texto ? " · «" + f.texto + "»" : "") }),
                el("div", { class: "cam-acciones cam-acciones-sin-margen" },
                    el("button", { type: "button", class: "cam-btn cam-btn-chico", onclick: () => atender(f) }, "Voy (ya lo atiendo)")));
        }));
        const hechas = filas.filter((f) => f.estado === "atendido").slice(0, 10);
        $("ll-atendidas-caja").hidden = !hechas.length;
        $("ll-atendidas").replaceChildren(...hechas.map((f) => {
            const q = quien(f);
            return el("li", { texto: "✓ " + q.puesto + " (" + q.nombre + "), " + hora(f.creado) + (f.atendido_en ? ", atendida a las " + hora(f.atendido_en) : "") + (f.texto ? " · «" + f.texto + "»" : "") });
        }));
    }
    async function atender(f) {
        const { error } = await sb.from("centroamericano_apoyo_llamadas").update({ estado: "atendido" }).eq("id", f.id);
        if (error) await avisar(error.message, true);
        await cargarLlamadas();
    }

    // ------------------------------------------------------------ 3. los QR del personal
    async function cargarEnlaces() {
        const ev = evento();
        if (!ev) { enlaces = []; pintarEnlaces(); return; }
        const { data, error } = await sb.from("centroamericano_apoyo_enlaces").select("id, token, nombre, puesto, vence, revocada, creada, ultimo_uso")
            .eq("evento", ev).eq("revocada", false).gt("vence", new Date().toISOString()).order("creada", { ascending: true }).range(0, 199);
        if (error) return;
        enlaces = data || [];
        pintarEnlaces();
    }
    function pintarEnlaces() {
        const caja = $("ll-enlaces");
        if (!caja) return;
        const ev = evento();
        $("ll-evento").textContent = ev ? "Evento: " + ev : "Primero elige o crea un evento con sus torneos.";
        $("ll-form").hidden = !ev;
        $("ll-enlaces-vacio").hidden = enlaces.length > 0 || !ev;
        const base = location.origin + location.pathname.replace(/[^/]*$/, "") + "centroamericano-apoyo.html#";
        caja.replaceChildren(...enlaces.map((x) => {
            const url = base + x.token;
            return el("article", { class: "cam-fp-enlace", "data-id": x.id },
                el("div", {},
                    el("p", { class: "font-bold", texto: x.nombre + " · " + x.puesto }),
                    el("p", { class: "cam-fp-detalle", texto: (x.ultimo_uso ? "Entró por última vez a las " + hora(x.ultimo_uso) : "Todavía no ha entrado") + " · vence el " + window.HoraCR.fecha(new Date(x.vence)) }),
                    el("div", { class: "cam-fp-acciones mt-1" },
                        el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", onclick: () => { navigator.clipboard.writeText(url).then(() => avisar("Enlace de " + x.nombre + " copiado.")).catch(() => avisar(url)); } }, "Copiar el enlace"),
                        el("a", { class: "cam-btn cam-btn-claro cam-btn-chico", href: "https://wa.me/?text=" + encodeURIComponent("Tu botón para llamar al árbitro principal en " + ev + " (" + x.puesto + "; no lo compartas): " + url), target: "_blank", rel: "noopener" }, "Mandar por WhatsApp"),
                        el("button", { type: "button", class: "cam-btn cam-btn-claro cam-btn-chico", "data-accion": "apagar", onclick: () => apagarEnlace(x) }, "Apagar"))),
                window.QrSvg ? window.QrSvg.dibujar(url, "QR para llamar al principal de " + x.nombre + " (" + x.puesto + ")", { marca: true }) : null);
        }));
    }
    async function crearEnlace(e) {
        e.preventDefault();
        const ev = evento();
        const nombre = $("ll-nombre").value.trim();
        const elegido = $("ll-puesto").value;
        const puesto = elegido === "otro" ? $("ll-puesto-otro").value.trim() : elegido;
        if (!ev || !nombre) return;
        if (!puesto) { $("ll-puesto-otro").focus(); return; }
        const { error } = await sb.from("centroamericano_apoyo_enlaces").insert({ evento: ev, nombre, puesto, vence: new Date(Date.now() + VENCE_DIAS * 864e5).toISOString() });
        if (error) { await avisar("No se pudo crear: " + error.message, true); return; }
        $("ll-nombre").value = "";
        avisar("Listo: el QR de " + nombre + " está abajo. Con él llama al principal, sin cuenta.");
        await cargarEnlaces();
    }
    async function apagarEnlace(x) {
        const ok = await window.Avisos.confirmar("El QR de " + x.nombre + " deja de funcionar ya. Sus llamadas quedan en el registro.", { titulo: "Apagar el QR de " + x.nombre, aceptar: "Apagar", peligro: true });
        if (!ok) return;
        const { error } = await sb.from("centroamericano_apoyo_enlaces").update({ revocada: true }).eq("id", x.id);
        if (error) await avisar("No se pudo apagar: " + error.message, true);
        await cargarEnlaces();
        await cargarLlamadas();
    }

    function armar(raiz) {
        raiz.replaceChildren(
            el("h2", { id: "t-llamadas", class: "cam-subtitulo" }, el("span", { "aria-hidden": "true", texto: "📣 " }), "Llamadas al principal"),
            el("p", { class: "cam-herramientas-nota", texto: "Los árbitros te llaman con «Principal en esta mesa» o «Necesito ayuda» desde su tablet; el personal de apoyo (guardas de dispositivos, acreditación, parqueos), con su propio QR. Enciende esto en tu celular y te llegan como notificación, también al reloj, aunque la página esté cerrada. Solo a quien lo encienda." }),
            el("div", { id: "ll-celular", class: "mt-2" }),
            el("h3", { class: "cam-subtitulo mt-4", texto: "Llamadas del personal de apoyo" }),
            el("div", { id: "ll-llamadas", class: "grid gap-2 mt-2" }),
            el("p", { id: "ll-sin-llamadas", class: "cam-nota-vacia", texto: "Nadie del personal te está llamando." }),
            el("details", { class: "cam-detalle mt-2", id: "ll-atendidas-caja", hidden: true }, el("summary", { texto: "Ya atendidas" }), el("ul", { id: "ll-atendidas", class: "text-sm mt-2" })),
            el("details", { class: "cam-detalle mt-3", id: "ll-personal" },
                el("summary", { texto: "QR del personal de apoyo" }),
                el("p", { id: "ll-evento", class: "cam-herramientas-nota mt-2" }),
                el("p", { class: "cam-herramientas-nota", texto: "Un QR por persona, con su puesto. Al abrirlo ve un botón grande «Llamar al principal» y nada más del torneo. Dura " + VENCE_DIAS + " días; lo puedes apagar cuando quieras." }),
                el("form", { id: "ll-form", class: "cam-herramientas mt-2", onsubmit: crearEnlace },
                    el("label", { class: "cam-herramientas-campo" }, el("span", { texto: "Nombre" }), el("input", { id: "ll-nombre", class: "cam-select", maxlength: "80", required: true, autocomplete: "off" })),
                    el("label", { class: "cam-herramientas-campo" }, el("span", { texto: "Puesto" }),
                        el("select", { id: "ll-puesto", class: "cam-select", onchange: () => { const o = $("ll-puesto").value === "otro"; $("ll-puesto-otro-caja").hidden = !o; if (o) $("ll-puesto-otro").focus(); } },
                            ...PUESTOS.map((p) => el("option", { value: p, texto: p })), el("option", { value: "otro", texto: "Otro…" }))),
                    el("label", { class: "cam-herramientas-campo", id: "ll-puesto-otro-caja", hidden: true }, el("span", { texto: "¿Cuál puesto?" }), el("input", { id: "ll-puesto-otro", class: "cam-select", maxlength: "60", autocomplete: "off" })),
                    el("button", { type: "submit", class: "cam-btn cam-btn-chico" }, "Crear su QR")),
                el("p", { id: "ll-enlaces-vacio", class: "cam-herramientas-nota", texto: "Todavía no hay QR del personal de apoyo en este evento." }),
                el("div", { id: "ll-enlaces", class: "cam-fp-enlaces" })));
    }

    async function leer() {
        await cargarEnlaces();
        await cargarLlamadas();
    }

    function iniciar(o) {
        const raiz = o.raiz;
        if (!raiz) return;
        evento = o.evento || evento;
        armar(raiz);
        if (window.Notificaciones && window.Notificaciones.atenderRenovaciones) window.Notificaciones.atenderRenovaciones();
        pintarCelular();
        leer();
        setInterval(() => { if (!document.hidden) cargarLlamadas(); }, LEER_MS);
        // Los QR (y el evento elegido) cambian poco: cada minuto, o al volver a la pestaña.
        setInterval(() => { if (!document.hidden) cargarEnlaces(); }, 60000);
        document.addEventListener("visibilitychange", () => { if (!document.hidden) { leer(); pintarCelular(); } });
    }

    window.CentroamericanoApoyoOrg = { iniciar, recargar: leer };
})();

/*! rev bfb5bbb0d2d82f9f */
