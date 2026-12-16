/* Confirmación de asistencia al torneo presencial de cierre de Campeones
   Colegiales 2026 (campeones-cierre.html), el martes 15 de diciembre en el
   albergue del Estadio Nacional.

   La página es propia porque el armador de formularios no sabe de ramas
   (sí / tal vez / no piden cosas distintas) ni de buscar al estudiante en una
   lista, pero GUARDA en el sistema de formularios: manda a
   `responder_formulario()` con el slug de abajo, y las respuestas se ven y se
   bajan en CSV en formularios.html, como las de cualquier otro. Las claves
   que se mandan tienen que ser los `id` de los `campos` de esa fila de
   `public.formularios`: una clave que no esté ahí, la base la descarta sin
   avisar (ver «Los formularios»). La lista de claves está en CAMPOS.

   Al terminar: quien viene recibe el enlace al grupo de WhatsApp; quien tiene
   dudas, el WhatsApp de María (la encargada) con el mensaje ya escrito. */
(function () {
    "use strict";

    const SLUG = "campeones-colegiales-cierre-2026";
    const GRUPO_WHATSAPP = "https://chat.whatsapp.com/FGSfxMCsM239iN5oBR3Grs";
    const WHATSAPP_MARIA = "50686521516";
    const OTRO = "__otro__";

    // Los `id` de los campos del formulario en la base, en el orden en que
    // salen en el CSV. Si se agrega uno acá, va también en `campos`.
    const CAMPOS = [
        "estudiante", "en_lista", "dr", "colegio", "estado_proyecto",
        "encargado", "telefono", "asistencia",
        "hospedaje", "adulto_nombre", "adulto_parentesco", "adulto_telefono",
        "personas_hospedaje", "parqueo", "placa", "alimentacion", "acepta_bases",
        "necesita", "detalle_necesita", "razon_no", "detalle_no",
    ];

    const NECESIDADES = [
        "Transporte para llegar a San José",
        "Ayuda con el costo del pasaje",
        "Una persona mayor de edad que me acompañe",
        "Permiso o una carta para el colegio",
        "Más información sobre el hospedaje",
        "Más información sobre el torneo",
        "Otra cosa",
    ];
    // Las razones que pueden tener arreglo: a esas se les ofrece hablar con María.
    const RAZONES = [
        { texto: "Tengo otro compromiso ese día", ayuda: false },
        { texto: "No tengo cómo llegar (transporte)", ayuda: true },
        { texto: "No tengo una persona mayor de edad que me acompañe", ayuda: true },
        { texto: "Por el costo del viaje", ayuda: true },
        { texto: "Mi familia no me da permiso", ayuda: true },
        { texto: "Por salud", ayuda: false },
        { texto: "Voy a estar fuera del país o de vacaciones", ayuda: false },
        { texto: "Otra razón", ayuda: false },
    ];

    const CLASE_OPCION = "flex items-start gap-3 rounded-lg border border-brand-200 dark:border-brand-700 px-3 py-2.5 cursor-pointer hover:bg-brand-50 dark:hover:bg-brand-800 has-[:checked]:border-accent-500 has-[:checked]:bg-accent-50 dark:has-[:checked]:bg-brand-800";
    const CLASE_MARCA = "mt-1 h-4 w-4 shrink-0 border-brand-300 text-accent-500 focus:ring-accent-400";

    const $ = (id) => document.getElementById(id);
    const { ESTUDIANTES, DIRECCIONES_REGIONALES } = window.CampeonesCierreLista;

    /* ---------- La lista de estudiantes ---------- */

    const sinTildes = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

    // El filtro por DR trae solo las DR que tienen a alguien en la lista (no
    // las 27 del MEP: una DR sin nadie daría un filtro vacío).
    function pintarFiltroDr() {
        const sel = $("filtro-dr");
        const todas = document.createElement("option");
        todas.value = "";
        todas.textContent = "Todas las Direcciones Regionales";
        sel.appendChild(todas);
        [...new Set(ESTUDIANTES.map((e) => e.dr))]
            .sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }))
            .forEach((dr) => {
                const op = document.createElement("option");
                op.value = dr;
                op.textContent = dr;
                sel.appendChild(op);
            });
    }

    function pintarLista() {
        const sel = $("estudiante");
        const previo = sel.value;
        const q = sinTildes($("buscar").value.trim());
        const dr = $("filtro-dr").value;
        sel.textContent = "";
        let n = 0;
        ESTUDIANTES.forEach((e, i) => {
            if (dr && e.dr !== dr) return;
            if (q && !sinTildes(e.nombre).includes(q)) return;
            const op = document.createElement("option");
            op.value = String(i);
            op.textContent = e.nombre;
            sel.appendChild(op);
            n++;
        });
        const otro = document.createElement("option");
        otro.value = OTRO;
        otro.textContent = "No estoy en la lista (escribir mis datos)";
        sel.appendChild(otro);
        if ([...sel.options].some((o) => o.value === previo)) {
            sel.value = previo;
        } else if (previo) {
            // A quien estaba elegida la filtró: sus datos ya no corresponden a
            // ninguna selección visible, así que se esconden hasta elegir otra.
            $("caja-manual").hidden = true;
            $("caja-datos").hidden = true;
            $("caja-asistencia").hidden = true;
        }
        if (q || dr) {
            $("estudiante-cuantos").textContent = (n === 1 ? "1 estudiante coincide" : n + " estudiantes coinciden")
                + (dr ? " en " + dr : "") + ". Si no te encuentras, elige «No estoy en la lista».";
        } else {
            $("estudiante-cuantos").textContent = ESTUDIANTES.length + " estudiantes. Si no te encuentras, elige «No estoy en la lista» (al final).";
        }
    }

    function pintarDirecciones() {
        const sel = $("dr");
        const vacia = document.createElement("option");
        vacia.value = "";
        vacia.textContent = "Elige tu Dirección Regional";
        sel.appendChild(vacia);
        DIRECCIONES_REGIONALES.forEach((dr) => {
            const op = document.createElement("option");
            op.value = dr;
            op.textContent = dr;
            sel.appendChild(op);
        });
        const otra = document.createElement("option");
        otra.value = OTRO;
        otra.textContent = "Otra (escribirla)";
        sel.appendChild(otra);
    }

    function alElegirEstudiante() {
        const v = $("estudiante").value;
        if (!v) return;
        const manual = v === OTRO;
        $("caja-manual").hidden = !manual;
        $("caja-datos").hidden = false;
        $("caja-asistencia").hidden = false;
        if (manual) {
            $("dr").value = "";
            $("colegio").value = "";
        } else {
            const e = ESTUDIANTES[Number(v)];
            $("dr").value = DIRECCIONES_REGIONALES.includes(e.dr) ? e.dr : "";
            $("colegio").value = e.colegio;
        }
        alCambiarDr();
    }

    function alCambiarDr() {
        $("caja-dr-otra").hidden = $("dr").value !== OTRO;
    }

    /* ---------- Opciones armadas ---------- */

    function opcion(tipo, nombre, valor) {
        const label = document.createElement("label");
        label.className = CLASE_OPCION;
        const input = document.createElement("input");
        input.type = tipo;
        input.name = nombre;
        input.value = valor;
        input.className = CLASE_MARCA + (tipo === "checkbox" ? " rounded" : "");
        const span = document.createElement("span");
        span.textContent = valor;
        label.append(input, span);
        return label;
    }

    const elegido = (nombre) => {
        const el = document.querySelector('input[name="' + nombre + '"]:checked');
        return el ? el.value : "";
    };
    const marcados = (nombre) => [...document.querySelectorAll('input[name="' + nombre + '"]:checked')].map((el) => el.value);

    /* ---------- Las ramas ---------- */

    function actualizar() {
        const a = elegido("asistencia");
        $("caja-si").hidden = a !== "Sí";
        $("caja-talvez").hidden = a !== "Tal vez";
        $("caja-no").hidden = a !== "No";
        $("caja-enviar").hidden = !a;
        $("nota-baja").hidden = elegido("estado") !== "Me di de baja";
        $("caja-hospedaje").hidden = elegido("hospedaje") !== "Sí";
        $("caja-placa").hidden = elegido("parqueo") !== "Sí";
        const razon = RAZONES.find((r) => r.texto === elegido("razon_no"));
        $("nota-no-ayuda").hidden = !(razon && razon.ayuda);
        $("detalle-no-req").hidden = elegido("razon_no") !== "Otra razón";
    }

    /* ---------- Enviar ---------- */

    function error(texto, foco) {
        const msg = $("msg");
        msg.textContent = texto;
        msg.className = "text-sm text-red-700 dark:text-red-300";
        if (foco) foco.focus();
        return null;
    }

    // Arma las respuestas o dice qué falta, en el campo que falta.
    function armarRespuestas() {
        const r = {};
        const val = (id) => $(id).value.trim();
        const sel = $("estudiante").value;
        if (!sel) return error("Falta buscarte y elegirte en la lista.", $("estudiante"));
        if (sel === OTRO) {
            if (val("nombre-manual").split(/\s+/).length < 2) return error("Falta tu nombre completo (nombre y apellidos).", $("nombre-manual"));
            r.estudiante = val("nombre-manual");
            r.en_lista = "No (lo escribió)";
        } else {
            r.estudiante = ESTUDIANTES[Number(sel)].nombre;
            r.en_lista = "Sí";
        }
        const dr = $("dr").value === OTRO ? val("dr-otra") : $("dr").value;
        if (!dr) return error("Falta tu Dirección Regional.", $("dr").value === OTRO ? $("dr-otra") : $("dr"));
        r.dr = dr;
        if (!val("colegio")) return error("Falta tu colegio.", $("colegio"));
        r.colegio = val("colegio");
        if (!elegido("estado")) return error("Falta decir si sigues en las clases del proyecto.", document.querySelector('input[name="estado"]'));
        r.estado_proyecto = elegido("estado");
        if (!val("encargado")) return error("Falta el nombre de tu madre, padre o persona encargada.", $("encargado"));
        r.encargado = val("encargado");
        if (val("telefono").replace(/\D/g, "").length < 8) return error("Falta un teléfono de contacto (8 números).", $("telefono"));
        r.telefono = val("telefono");

        const a = elegido("asistencia");
        if (!a) return error("Falta decir si vas a venir.", document.querySelector('input[name="asistencia"]'));
        r.asistencia = a;

        if (a === "Sí") {
            if (!elegido("hospedaje")) return error("Falta decir si necesitas hospedaje el lunes 14.", document.querySelector('input[name="hospedaje"]'));
            r.hospedaje = elegido("hospedaje");
            if (r.hospedaje === "Sí") {
                if (!val("adulto-nombre")) return error("Falta el nombre de la persona mayor de edad que se queda contigo.", $("adulto-nombre"));
                if (!val("adulto-parentesco")) return error("Falta decir qué es tuyo la persona que se queda contigo.", $("adulto-parentesco"));
                if (val("adulto-telefono").replace(/\D/g, "").length < 8) return error("Falta el teléfono de la persona que se queda contigo.", $("adulto-telefono"));
                const n = Number($("personas").value);
                if (!Number.isInteger(n) || n < 2 || n > 6) return error("Las personas que se quedan, contándote, son entre 2 y 6.", $("personas"));
                r.adulto_nombre = val("adulto-nombre");
                r.adulto_parentesco = val("adulto-parentesco");
                r.adulto_telefono = val("adulto-telefono");
                r.personas_hospedaje = n;
            }
            if (!elegido("parqueo")) return error("Falta decir si necesitan parqueo.", document.querySelector('input[name="parqueo"]'));
            r.parqueo = elegido("parqueo");
            if (r.parqueo === "Sí") {
                const placa = val("placa").toUpperCase().replace(/\s+/g, "");
                if (!/^[A-Z0-9-]{3,10}$/.test(placa)) return error("Falta el número de placa: sin la placa, el carro no puede ingresar.", $("placa"));
                r.placa = placa;
            }
            if (val("alimentacion")) r.alimentacion = val("alimentacion");
            if (!$("acepto-bases").checked) return error("Falta aceptar las bases del torneo.", $("acepto-bases"));
            r.acepta_bases = true;
        } else if (a === "Tal vez") {
            const necesita = marcados("necesita");
            if (!necesita.length) return error("Falta marcar qué necesitarías para poder venir.", document.querySelector('input[name="necesita"]'));
            r.necesita = necesita;
            if (necesita.includes("Otra cosa") && !val("detalle-necesita")) return error("Cuéntanos qué otra cosa necesitas.", $("detalle-necesita"));
            if (val("detalle-necesita")) r.detalle_necesita = val("detalle-necesita");
        } else {
            if (!elegido("razon_no")) return error("Falta decir por qué no puedes asistir.", document.querySelector('input[name="razon_no"]'));
            r.razon_no = elegido("razon_no");
            if (r.razon_no === "Otra razón" && !val("detalle-no")) return error("Cuéntanos la razón.", $("detalle-no"));
            if (val("detalle-no")) r.detalle_no = val("detalle-no");
        }

        if (!$("acepto-datos").checked) return error("Falta aceptar el uso de los datos (la casilla de la Política de privacidad).", $("acepto-datos"));
        return r;
    }

    function enlaceMaria(r) {
        const partes = ["Hola, María. Soy " + r.estudiante + " (" + r.colegio + ", DR " + r.dr + ")."];
        if (r.necesita) {
            partes.push("Quiero ir al torneo de Campeones Colegiales del 15 de diciembre, pero necesito: " + r.necesita.join(", ") + ".");
            if (r.detalle_necesita) partes.push(r.detalle_necesita);
        } else {
            partes.push("Sobre el torneo de Campeones Colegiales del 15 de diciembre: " + r.razon_no + ".");
        }
        return "https://wa.me/" + WHATSAPP_MARIA + "?text=" + encodeURIComponent(partes.join(" "));
    }

    function mostrarListo(r) {
        const boton = $("listo-boton");
        if (r.asistencia === "Sí") {
            $("listo-emoji").textContent = "🏆";
            $("listo-titulo").textContent = "¡Nos vemos el martes 15 de diciembre!";
            $("listo-texto").textContent = "Tu asistencia quedó confirmada. Entra al grupo de WhatsApp: ahí van los avisos del torneo, el hospedaje y la llegada.";
            boton.textContent = "Entrar al grupo de WhatsApp";
            boton.href = GRUPO_WHATSAPP;
            $("listo-extra").textContent = r.hospedaje === "Sí"
                ? "La entrada al albergue es el lunes 14 a partir de las 4:00 p. m., con la persona mayor de edad que se queda contigo. No olviden su ropa de cama: solo se da la cama con el colchón, sin sábanas, cobijas ni almohadas."
                : "La ronda 1 empieza a las 9:00 a. m.: llega con tiempo y ya desayunado (el desayuno es solo para quienes se quedan en el albergue desde el lunes; el almuerzo es para todos).";
        } else if (r.asistencia === "Tal vez") {
            $("listo-emoji").textContent = "🤝";
            $("listo-titulo").textContent = "¡Queremos que vengas!";
            $("listo-texto").textContent = "Escríbele a María, la encargada del proyecto, para ver cómo te puede ayudar. El mensaje ya va escrito con lo que necesitas.";
            boton.textContent = "Escribirle a María por WhatsApp";
            boton.href = enlaceMaria(r);
            $("listo-extra").textContent = "Su número es +506 8652 1516.";
        } else {
            $("listo-emoji").textContent = "💛";
            $("listo-titulo").textContent = "Gracias por avisarnos";
            $("listo-texto").textContent = "Te vamos a extrañar. Si algo cambia o hay algo que te ayude a venir, escríbele a María, la encargada del proyecto.";
            boton.textContent = "Escribirle a María por WhatsApp";
            boton.href = enlaceMaria(r);
            $("listo-extra").textContent = "Su número es +506 8652 1516.";
        }
        $("formulario").hidden = true;
        const listo = $("listo");
        listo.hidden = false;
        listo.focus();
        listo.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    async function enviar(ev) {
        ev.preventDefault();
        $("msg").textContent = "";
        const r = armarRespuestas();
        if (!r) return;
        const btn = $("enviar");
        btn.disabled = true;
        $("msg").className = "text-sm text-brand-600 dark:text-brand-300";
        $("msg").textContent = "Enviando…";
        let data = null, err = null;
        try {
            ({ data, error: err } = await window.sb.rpc("responder_formulario", {
                p_slug: SLUG,
                p_respuestas: r,
                p_version_privacidad: window.LegalVersion.PRIVACIDAD,
            }));
        } catch (e) { err = e; }
        if (err || !data || !data.ok) {
            btn.disabled = false;
            error((data && data.error) || "No se pudo enviar. Revisa tu conexión y vuelve a intentarlo.");
            return;
        }
        mostrarListo(r);
    }

    /* ---------- Arranque ---------- */

    NECESIDADES.forEach((t) => $("lista-necesita").appendChild(opcion("checkbox", "necesita", t)));
    RAZONES.forEach((x) => $("lista-razones").appendChild(opcion("radio", "razon_no", x.texto)));
    pintarDirecciones();
    pintarFiltroDr();
    pintarLista();
    $("buscar").addEventListener("input", pintarLista);
    $("filtro-dr").addEventListener("change", pintarLista);
    $("estudiante").addEventListener("change", alElegirEstudiante);
    $("dr").addEventListener("change", alCambiarDr);
    $("formulario").addEventListener("change", actualizar);
    $("formulario").addEventListener("submit", enviar);
    actualizar();

    // Para el verificador.
    window.CampeonesCierre = { SLUG, CAMPOS };
})();

/*! rev bfb5bbb0d2d82f9f */
