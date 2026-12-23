/* El pedido de alimentación del Metropolitano 2026
   (metropolitano-alimentacion.html), del 26 al 30 de diciembre.

   Una persona pide para sí misma, o una madre, un padre o un entrenador pide
   para cada una de sus personas: cada una tiene su tarjeta, con sus alergias,
   sus desayunos, sus almuerzos y sus cenas. El menú y los precios son los que
   mandó la soda (2/12/2026) y están en MENU, PRECIO y DIAS: cambiar un plato o
   un precio es cambiarlo ahí.

   Al terminar se enseña el recibo del pedido, con el total a cancelar, que se
   puede imprimir o guardar en PDF (con la marca de agua de Ajedrez Integral).

   Guarda en el sistema de formularios, como campeones-cierre.html: manda a
   `responder_formulario()` con el slug de abajo. Las claves que se mandan
   tienen que ser los `id` de los `campos` de esa fila de `public.formularios`
   (ver «Los formularios»): están en CAMPOS. */
(function () {
    "use strict";

    const SLUG = "metropolitano-2026-alimentacion";
    const CAMPOS = ["responsable", "telefono", "correo", "personas", "alergias", "desayunos_detalle", "almuerzos_detalle", "cenas_detalle", "desayunos", "almuerzos", "cenas", "total_crc"];
    // Se reciben pedidos hasta el domingo 20 de diciembre, completo, en hora de
    // Costa Rica. La base cierra en el mismo minuto (`cierra_el` de la fila).
    const CIERRE = "2026-12-21T00:00:00-06:00";
    // Un pedido lleva a lo sumo 15 personas: la base guarda cada lista con un
    // tope (30 renglones de 300 letras, 20 KB en total). Una delegación más
    // grande manda dos pedidos.
    const MAX_PERSONAS = 15;

    const PRECIO = { desayuno: 1800, almuerzo: 2800, cena: 2800 };
    const NOMBRE_COMIDA = { desayuno: "Desayuno", almuerzo: "Almuerzo", cena: "Cena" };

    // Los dos casados de cada día. El 30 no hay cena.
    const DIAS = [
        { id: "2026-12-26", nombre: "Sábado 26", corto: "sáb 26", casados: ["Casado con tortas de carne", "Casado con fajitas de pollo"], cena: true },
        { id: "2026-12-27", nombre: "Domingo 27", corto: "dom 27", casados: ["Casado con chuleta a la barbacoa", "Casado con pollo en salsa roja"], cena: true },
        { id: "2026-12-28", nombre: "Lunes 28", corto: "lun 28", casados: ["Casado con carne mechada", "Casado con pollo al horno"], cena: true },
        { id: "2026-12-29", nombre: "Martes 29", corto: "mar 29", casados: ["Casado con pollo frito", "Casado con carne en salsa"], cena: true },
        { id: "2026-12-30", nombre: "Miércoles 30", corto: "mié 30", casados: ["Casado con chuleta ahumada", "Casado con pollo en salsa de hongos"], cena: false },
    ];
    const MENU = {
        desayunos: [
            { id: "tico", nombre: "Desayuno tico", detalle: "Pinto con maduros y pan, con 2 acompañamientos a elegir", acompanamientos: 2 },
            { id: "sandwich", nombre: "Sándwich de jamón y queso", detalle: "", acompanamientos: 0 },
        ],
        acompanamientos: ["Huevo", "Salchichón", "Salchicha", "Natilla", "Queso"],
        bebidas: ["Café", "Refresco"],
        cenas: ["Hamburguesa con papas", "Nachos de pollo"],
    };

    const CLASE_CAMPO = "block w-full rounded-lg border border-brand-300 dark:border-brand-600 bg-white dark:bg-brand-800 text-brand-800 dark:text-brand-100 px-3 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 mt-1";
    const CLASE_ETIQUETA = "block text-sm font-medium text-brand-700 dark:text-brand-200";
    const CLASE_OPCION = "flex items-start gap-3 rounded-lg border border-brand-200 dark:border-brand-700 px-3 py-2.5 cursor-pointer hover:bg-brand-50 dark:hover:bg-brand-800 has-[:checked]:border-accent-500 has-[:checked]:bg-accent-50 dark:has-[:checked]:bg-brand-800";
    const CLASE_MARCA = "mt-1 h-4 w-4 shrink-0 border-brand-300 text-accent-500 focus:ring-accent-400";
    const CLASE_PRECIO = "ma-precio inline-block rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap";
    const CLASE_ENLACE = "text-sm font-semibold text-accent-700 dark:text-accent-400 underline underline-offset-2 hover:no-underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400";

    const $ = (id) => document.getElementById(id);
    // «₡1 800»: con espacio que no se parte, como el resto del sitio.
    const colones = (n) => "₡" + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

    // Un elemento con sus atributos y sus hijos. El texto siempre entra como texto.
    function el(etiqueta, atributos, ...hijos) {
        const e = document.createElement(etiqueta);
        Object.entries(atributos || {}).forEach(([k, v]) => {
            if (v === false || v == null) return;
            if (k === "class") e.className = v;
            else if (k === "text") e.textContent = v;
            else if (v === true) e.setAttribute(k, "");
            else e.setAttribute(k, v);
        });
        hijos.forEach((h) => { if (h != null) e.append(h); });
        return e;
    }
    const asterisco = () => el("span", { class: "text-red-600 dark:text-red-400", text: " *" });
    const precio = (comida) => el("span", { class: CLASE_PRECIO, text: colones(PRECIO[comida]) + " cada uno" });

    /* ---------- La tarjeta de cada persona ---------- */

    let siguiente = 1;
    const tarjetas = () => [...document.querySelectorAll("[data-persona]")];

    // Una opción de marcar (radio o casilla). `k` es la clave con la que se copia un pedido a otra persona.
    function opcion(tipo, nombre, valor, k, texto, detalle) {
        const input = el("input", { type: tipo, name: nombre, value: valor, "data-k": k, class: CLASE_MARCA + (tipo === "checkbox" ? " rounded" : "") });
        const cuerpo = el("span", null, el("span", { class: "font-medium", text: texto || valor }));
        if (detalle) cuerpo.append(el("span", { class: "block text-xs text-brand-600 dark:text-brand-300", text: detalle }));
        return el("label", { class: CLASE_OPCION }, input, cuerpo);
    }

    function titulo(emoji, texto, comida, nota) {
        const h = el("h4", { class: "font-semibold text-brand-800 dark:text-white flex flex-wrap items-center gap-x-3 gap-y-1" },
            el("span", null, el("span", { "aria-hidden": "true", text: emoji + " " }), texto), precio(comida));
        const caja = el("div", null, h);
        if (nota) caja.append(el("p", { class: "text-xs text-brand-600 dark:text-brand-300 mt-1", text: nota }));
        return caja;
    }

    function selector(p, comida, dia, opciones, vacio) {
        const id = p + "-" + comida + "-" + dia.id;
        const sel = el("select", { id: id, "data-k": comida + "-" + dia.id, "data-comida": comida, "data-dia": dia.id, class: CLASE_CAMPO });
        sel.append(el("option", { value: "", text: vacio }));
        opciones.forEach((o) => sel.append(el("option", { value: o, text: o })));
        return el("div", null,
            el("label", { for: id, class: CLASE_ETIQUETA }, dia.nombre, el("span", { class: "sr-only", text: ": " + NOMBRE_COMIDA[comida].toLowerCase() })),
            sel);
    }

    function tarjetaPersona() {
        const n = siguiente++;
        const p = "p" + n;
        const tarjeta = el("section", { "data-persona": p, class: "ma-persona rounded-2xl border border-brand-200 dark:border-brand-700 p-4 sm:p-5 space-y-6", "aria-labelledby": p + "-titulo" });

        const quitar = el("button", { type: "button", "data-quitar": true, class: CLASE_ENLACE, text: "Quitar a esta persona" });
        tarjeta.append(el("div", { class: "flex flex-wrap items-center justify-between gap-2" },
            el("h3", { id: p + "-titulo", "data-titulo": true, tabindex: "-1", class: "font-serif text-lg font-bold text-brand-800 dark:text-white focus:outline-none" }),
            quitar));

        // Quién es y sus alergias.
        const nombre = el("input", { id: p + "-nombre", type: "text", maxlength: "60", autocomplete: "off", "data-nombre": true, class: CLASE_CAMPO });
        const alergiaCual = el("input", { id: p + "-alergia-cual", type: "text", maxlength: "200", "data-alergia-cual": true, class: CLASE_CAMPO, placeholder: "Por ejemplo: maní, lácteos, gluten, mariscos" });
        const cajaCual = el("div", { hidden: true, "data-caja-alergia": true },
            el("label", { for: p + "-alergia-cual", class: CLASE_ETIQUETA }, "¿A qué? Escríbelo con detalle", asterisco()), alergiaCual);
        tarjeta.append(el("div", { class: "space-y-4" },
            el("div", null, el("label", { for: p + "-nombre", class: CLASE_ETIQUETA }, "Nombre completo de quien va a comer", asterisco()), nombre),
            el("fieldset", null,
                el("legend", { class: CLASE_ETIQUETA }, "¿Tiene alguna alergia o restricción alimentaria?", asterisco()),
                el("div", { class: "mt-2 grid grid-cols-2 gap-2" },
                    opcion("radio", p + "-alergia", "No", null, "No"),
                    opcion("radio", p + "-alergia", "Sí", null, "Sí"))),
            cajaCual));

        // Desayunos: los días, y una sola vez qué desayuno.
        const diasDes = el("div", { class: "mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2" });
        DIAS.forEach((d) => diasDes.append(opcion("checkbox", p + "-des-dia", d.id, "des-dia-" + d.id, d.nombre)));
        const todos = el("button", { type: "button", "data-des-todos": true, class: CLASE_ENLACE + " mt-2", text: "Marcar los 5 días" });
        const tipos = el("div", { class: "mt-2 space-y-2" });
        MENU.desayunos.forEach((t) => tipos.append(opcion("radio", p + "-des-tipo", t.id, "des-tipo-" + t.id, t.nombre, t.detalle)));
        const acomp = el("div", { class: "mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2" });
        MENU.acompanamientos.forEach((a) => acomp.append(opcion("checkbox", p + "-des-acomp", a, "des-acomp-" + a, a)));
        const bebidas = el("div", { class: "mt-2 grid grid-cols-2 gap-2" });
        MENU.bebidas.forEach((b) => bebidas.append(opcion("radio", p + "-des-bebida", b, "des-bebida-" + b, b)));
        tarjeta.append(el("div", { class: "space-y-3" },
            titulo("🍳", "Desayunos", "desayuno", "Todos los días, del 26 al 30 de diciembre."),
            el("fieldset", null, el("legend", { class: CLASE_ETIQUETA, text: "¿Qué días quiere desayuno?" }), diasDes, todos),
            el("div", { hidden: true, "data-caja-desayuno": true, class: "space-y-3 rounded-xl bg-brand-50 dark:bg-brand-800/50 p-3" },
                el("fieldset", null, el("legend", { class: CLASE_ETIQUETA }, "¿Qué desayuno?", asterisco()), tipos),
                el("fieldset", { hidden: true, "data-caja-acomp": true },
                    el("legend", { class: CLASE_ETIQUETA }, "Elige 2 acompañamientos", asterisco()), acomp,
                    el("p", { class: "text-xs mt-1 text-brand-600 dark:text-brand-300", "data-cuenta-acomp": true, "aria-live": "polite" })),
                el("fieldset", null, el("legend", { class: CLASE_ETIQUETA }, "Bebida", asterisco()), bebidas),
                el("p", { class: "text-xs text-brand-600 dark:text-brand-300", text: "Es el mismo desayuno para todos los días que marcaste." }))));

        // Almuerzos: un casado por día.
        const almuerzos = el("div", { class: "grid sm:grid-cols-2 gap-3" });
        DIAS.forEach((d) => almuerzos.append(selector(p, "almuerzo", d, d.casados, "No quiero almuerzo")));
        tarjeta.append(el("div", { class: "space-y-3" },
            titulo("🍛", "Almuerzos", "almuerzo", "Todos los casados incluyen refresco."), almuerzos));

        // Cenas: el plato del día (uno de los dos casados), hamburguesa o nachos.
        const cenas = el("div", { class: "grid sm:grid-cols-2 gap-3" });
        DIAS.filter((d) => d.cena).forEach((d) => cenas.append(selector(p, "cena", d,
            d.casados.map((c) => "Plato del día: " + c.charAt(0).toLowerCase() + c.slice(1)).concat(MENU.cenas), "No quiero cena")));
        tarjeta.append(el("div", { class: "space-y-3" },
            titulo("🌙", "Cenas", "cena", "Del 26 al 29 de diciembre: el miércoles 30 no hay cena. El plato del día es el mismo casado del almuerzo."), cenas));

        // El subtotal, y copiar lo de la persona de arriba (para hermanos que comen lo mismo).
        tarjeta.append(el("div", { class: "flex flex-wrap items-center justify-between gap-3 border-t border-brand-100 dark:border-brand-800 pt-4" },
            el("button", { type: "button", "data-copiar": true, hidden: true, class: CLASE_ENLACE }),
            el("p", { class: "font-semibold text-brand-800 dark:text-white ml-auto", "data-subtotal": true, "aria-live": "polite" })));
        return tarjeta;
    }

    /* ---------- Leer lo que hay en una tarjeta ---------- */

    const marcado = (t, nombre) => { const e = t.querySelector('input[name="' + t.dataset.persona + "-" + nombre + '"]:checked'); return e ? e.value : ""; };
    const marcados = (t, nombre) => [...t.querySelectorAll('input[name="' + t.dataset.persona + "-" + nombre + '"]:checked')].map((e) => e.value);

    function leer(t) {
        const tipo = MENU.desayunos.find((x) => x.id === marcado(t, "des-tipo")) || null;
        const persona = {
            nombre: t.querySelector("[data-nombre]").value.trim().replace(/\s+/g, " "),
            alergia: marcado(t, "alergia"),
            alergiaCual: t.querySelector("[data-alergia-cual]").value.trim(),
            desayuno: { dias: marcados(t, "des-dia"), tipo: tipo, acompanamientos: marcados(t, "des-acomp"), bebida: marcado(t, "des-bebida") },
            almuerzos: {}, cenas: {},
        };
        t.querySelectorAll("select[data-comida]").forEach((s) => { if (s.value) persona[s.dataset.comida + "s"][s.dataset.dia] = s.value; });
        persona.cuenta = {
            desayuno: persona.desayuno.dias.length,
            almuerzo: Object.keys(persona.almuerzos).length,
            cena: Object.keys(persona.cenas).length,
        };
        persona.total = Object.keys(PRECIO).reduce((s, c) => s + persona.cuenta[c] * PRECIO[c], 0);
        return persona;
    }

    // «Desayuno tico con huevo y queso, y café».
    function textoDesayuno(d) {
        if (!d.tipo) return "";
        let s = d.tipo.nombre;
        if (d.tipo.acompanamientos) s += " con " + d.acompanamientos.map((a) => a.toLowerCase()).join(" y ");
        return s + (d.bebida ? ", y " + d.bebida.toLowerCase() : "");
    }

    // Las líneas del pedido de una persona: [{ comida, dias, plato, cantidad, monto }].
    function lineas(persona) {
        const out = [];
        const d = persona.desayuno;
        if (d.dias.length) {
            out.push({ comida: "desayuno", dias: DIAS.filter((x) => d.dias.includes(x.id)).map((x) => x.corto).join(", "),
                plato: textoDesayuno(d), cantidad: d.dias.length, monto: d.dias.length * PRECIO.desayuno });
        }
        ["almuerzo", "cena"].forEach((c) => DIAS.forEach((dia) => {
            const plato = persona[c + "s"][dia.id];
            if (plato) out.push({ comida: c, dias: dia.corto, plato: plato, cantidad: 1, monto: PRECIO[c] });
        }));
        return out;
    }

    /* ---------- Lo que se ve mientras se llena ---------- */

    function actualizar() {
        const ts = tarjetas();
        const total = { desayuno: 0, almuerzo: 0, cena: 0, crc: 0 };
        ts.forEach((t, i) => {
            const persona = leer(t);
            t.querySelector("[data-titulo]").textContent = persona.nombre || (ts.length > 1 ? "Persona " + (i + 1) : "Tu pedido");
            t.querySelector("[data-quitar]").hidden = ts.length < 2;
            t.querySelector("[data-caja-alergia]").hidden = persona.alergia !== "Sí";
            t.querySelector("[data-caja-desayuno]").hidden = !persona.desayuno.dias.length;
            const conAcomp = !!(persona.desayuno.tipo && persona.desayuno.tipo.acompanamientos);
            t.querySelector("[data-caja-acomp]").hidden = !conAcomp;
            // Con dos elegidos, los demás se apagan: no se pueden marcar tres.
            const llenos = persona.desayuno.acompanamientos.length >= 2;
            t.querySelectorAll('input[name="' + t.dataset.persona + '-des-acomp"]').forEach((c) => { c.disabled = llenos && !c.checked; });
            t.querySelector("[data-cuenta-acomp]").textContent = llenos ? "Listo: 2 de 2. Para cambiar uno, quita primero otro." : "Llevas " + persona.desayuno.acompanamientos.length + " de 2.";
            t.querySelector("[data-des-todos]").textContent = persona.desayuno.dias.length === DIAS.length ? "Quitar todos los días" : "Marcar los 5 días";
            const copiar = t.querySelector("[data-copiar]");
            copiar.hidden = i === 0;
            if (i > 0) copiar.textContent = "Copiar el pedido de " + (leer(ts[i - 1]).nombre || "la persona de arriba");
            t.querySelector("[data-subtotal]").textContent = "Subtotal: " + colones(persona.total);
            Object.keys(PRECIO).forEach((c) => { total[c] += persona.cuenta[c]; });
            total.crc += persona.total;
        });
        const cuerpo = $("total-lineas");
        cuerpo.textContent = "";
        Object.keys(PRECIO).forEach((c) => {
            if (!total[c]) return;
            cuerpo.append(el("div", { class: "flex justify-between gap-4" },
                el("dt", { text: total[c] + " " + NOMBRE_COMIDA[c].toLowerCase() + (total[c] === 1 ? "" : "s") + " × " + colones(PRECIO[c]) }),
                el("dd", { class: "font-medium", text: colones(total[c] * PRECIO[c]) })));
        });
        $("agregar").hidden = ts.length >= MAX_PERSONAS;
        $("agregar-tope").hidden = ts.length < MAX_PERSONAS;
        $("total-vacio").hidden = total.crc > 0;
        $("total-monto").textContent = colones(total.crc);
    }

    function agregarPersona(conFoco) {
        const t = tarjetaPersona();
        $("personas").append(t);
        actualizar();
        if (conFoco) { t.querySelector("[data-nombre]").focus(); t.scrollIntoView({ behavior: "smooth", block: "start" }); }
    }

    // Copia el pedido (no el nombre ni las alergias) de la tarjeta de arriba.
    function copiarPedido(t) {
        const ts = tarjetas();
        const origen = ts[ts.indexOf(t) - 1];
        if (!origen) return;
        origen.querySelectorAll("[data-k]").forEach((o) => {
            const d = [...t.querySelectorAll("[data-k]")].find((x) => x.dataset.k === o.dataset.k);
            if (!d) return;
            if (o.tagName === "SELECT") d.value = o.value; else d.checked = o.checked;
        });
        actualizar();
    }

    /* ---------- Revisar y enviar ---------- */

    function error(texto, foco) {
        const msg = $("msg");
        msg.textContent = texto;
        msg.className = "text-sm text-red-700 dark:text-red-300";
        if (foco) { foco.focus(); foco.scrollIntoView({ behavior: "smooth", block: "center" }); }
        return null;
    }

    // Arma el pedido o dice qué falta, en el campo que falta.
    function armar() {
        const responsable = $("responsable").value.trim().replace(/\s+/g, " ");
        const telefono = $("telefono").value.trim();
        const correo = $("correo").value.trim();
        if (!responsable) return error("Escribe el nombre de quien hace el pedido.", $("responsable"));
        if (telefono.replace(/\D/g, "").length < 8) return error("Escribe un teléfono de contacto de al menos 8 dígitos.", $("telefono"));
        if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return error("Revisa el correo: no parece completo.", $("correo"));

        const personas = [];
        for (const t of tarjetas()) {
            const persona = leer(t);
            const quien = persona.nombre || "esta persona";
            const primero = (nombre) => t.querySelector('input[name="' + t.dataset.persona + "-" + nombre + '"]');
            if (!persona.nombre) return error("Escribe el nombre completo de cada persona que va a comer.", t.querySelector("[data-nombre]"));
            if (personas.some((x) => x.nombre.toLowerCase() === persona.nombre.toLowerCase())) return error(persona.nombre + " está dos veces en el pedido. Quita una de las dos.", t.querySelector("[data-nombre]"));
            if (!persona.alergia) return error("Di si " + quien + " tiene alguna alergia o restricción alimentaria.", primero("alergia"));
            if (persona.alergia === "Sí" && !persona.alergiaCual) return error("Escribe a qué es alérgico o qué no puede comer " + quien + ".", t.querySelector("[data-alergia-cual]"));
            const d = persona.desayuno;
            if (d.dias.length) {
                if (!d.tipo) return error("Elige qué desayuno quiere " + quien + ".", primero("des-tipo"));
                if (d.tipo.acompanamientos && d.acompanamientos.length !== d.tipo.acompanamientos) return error("El desayuno tico de " + quien + " lleva 2 acompañamientos: elige los 2.", primero("des-acomp"));
                if (!d.bebida) return error("Elige la bebida del desayuno de " + quien + ".", primero("des-bebida"));
            }
            if (!persona.total) return error(quien + " no tiene ninguna comida elegida. Elige al menos una, o quita a esa persona del pedido.", t.querySelector("[data-titulo]"));
            personas.push(persona);
        }
        if (!$("acepto-datos").checked) return error("Para enviar el pedido hay que aceptar el uso de los datos.", $("acepto-datos"));

        const cuenta = { desayuno: 0, almuerzo: 0, cena: 0 };
        personas.forEach((x) => Object.keys(cuenta).forEach((c) => { cuenta[c] += x.cuenta[c]; }));
        return { responsable, telefono, correo, personas, cuenta, total: personas.reduce((s, x) => s + x.total, 0) };
    }

    // Lo que se guarda: un renglón por persona en cada lista (lo que la soda
    // necesita para cocinar) y las cuentas, para sumar en el CSV.
    function respuestas(p) {
        const dias = (persona, comida) => DIAS.filter((d) => persona[comida + "s"][d.id]).map((d) => d.corto + ": " + persona[comida + "s"][d.id]).join("; ");
        const lista = (f) => p.personas.map((x) => { const t = f(x); return t ? x.nombre + " — " + t : ""; }).filter(Boolean);
        const r = {
            responsable: p.responsable, telefono: p.telefono, personas: p.personas.length,
            alergias: lista((x) => (x.alergia === "Sí" ? x.alergiaCual : "")),
            desayunos_detalle: lista((x) => (x.desayuno.dias.length ? DIAS.filter((d) => x.desayuno.dias.includes(d.id)).map((d) => d.corto).join(" · ") + ": " + textoDesayuno(x.desayuno) : "")),
            almuerzos_detalle: lista((x) => dias(x, "almuerzo")),
            cenas_detalle: lista((x) => dias(x, "cena")),
            desayunos: p.cuenta.desayuno, almuerzos: p.cuenta.almuerzo, cenas: p.cuenta.cena, total_crc: p.total,
        };
        if (p.correo) r.correo = p.correo;
        return r;
    }

    /* ---------- El recibo ---------- */

    function pintarRecibo(p) {
        $("recibo-fecha").textContent = window.HoraCR.fechaHora(new Date(), { dateStyle: "long", timeStyle: "short" });
        $("recibo-responsable").textContent = p.responsable;
        $("recibo-telefono").textContent = p.telefono;
        const cuerpo = $("recibo-personas");
        cuerpo.textContent = "";
        p.personas.forEach((x) => {
            const tabla = el("table", { class: "w-full text-sm mt-2" },
                el("caption", { class: "sr-only", text: "Pedido de " + x.nombre }),
                el("thead", null, el("tr", { class: "text-left border-b border-brand-200" },
                    el("th", { scope: "col", class: "py-1 pr-2 font-semibold", text: "Comida" }),
                    el("th", { scope: "col", class: "py-1 pr-2 font-semibold text-right", text: "Cant." }),
                    el("th", { scope: "col", class: "py-1 pr-2 font-semibold text-right", text: "Precio" }),
                    el("th", { scope: "col", class: "py-1 font-semibold text-right", text: "Monto" }))));
            const tb = el("tbody");
            lineas(x).forEach((l) => tb.append(el("tr", { class: "border-b border-brand-100 align-top" },
                el("td", { class: "py-1 pr-2" }, el("span", { class: "font-medium", text: NOMBRE_COMIDA[l.comida] + " · " + l.dias }), el("span", { class: "block text-xs", text: l.plato })),
                el("td", { class: "py-1 pr-2 text-right", text: String(l.cantidad) }),
                el("td", { class: "py-1 pr-2 text-right whitespace-nowrap", text: colones(PRECIO[l.comida]) }),
                el("td", { class: "py-1 text-right whitespace-nowrap", text: colones(l.monto) }))));
            tabla.append(tb, el("tfoot", null, el("tr", null,
                el("th", { scope: "row", colspan: "3", class: "py-1 pr-2 text-right font-semibold", text: "Subtotal" }),
                el("td", { class: "py-1 text-right font-semibold whitespace-nowrap", text: colones(x.total) }))));
            cuerpo.append(el("div", { class: "mt-4" },
                el("h3", { class: "font-bold", text: x.nombre }),
                x.alergia === "Sí" ? el("p", { class: "text-sm font-semibold", text: "⚠ Alergias o restricciones: " + x.alergiaCual }) : null,
                tabla));
        });
        $("recibo-total").textContent = colones(p.total);
    }

    function mostrarListo(p) {
        pintarRecibo(p);
        $("formulario").hidden = true;
        const listo = $("listo");
        listo.hidden = false;
        listo.focus();
        listo.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    async function enviar(ev) {
        ev.preventDefault();
        $("msg").textContent = "";
        const p = armar();
        if (!p) return;
        const btn = $("enviar");
        btn.disabled = true;
        $("msg").className = "text-sm text-brand-600 dark:text-brand-300";
        $("msg").textContent = "Enviando…";
        let data = null, err = null;
        try {
            ({ data, error: err } = await window.sb.rpc("responder_formulario", {
                p_slug: SLUG,
                p_respuestas: respuestas(p),
                p_version_privacidad: window.LegalVersion.PRIVACIDAD,
            }));
        } catch (e) { err = e; }
        if (err || !data || !data.ok) {
            btn.disabled = false;
            error((data && data.error) || "No se pudo enviar. Revisa tu conexión y vuelve a intentarlo.");
            return;
        }
        mostrarListo(p);
    }

    /* ---------- Arranque ---------- */

    $("personas").addEventListener("click", (ev) => {
        const b = ev.target.closest("button");
        if (!b) return;
        const t = b.closest("[data-persona]");
        if (b.hasAttribute("data-quitar")) {
            t.remove();
            actualizar();
            const queda = tarjetas()[0];
            if (queda) queda.querySelector("[data-titulo]").focus();
        } else if (b.hasAttribute("data-copiar")) {
            copiarPedido(t);
        } else if (b.hasAttribute("data-des-todos")) {
            const casillas = [...t.querySelectorAll('input[name="' + t.dataset.persona + '-des-dia"]')];
            const poner = !casillas.every((c) => c.checked);
            casillas.forEach((c) => { c.checked = poner; });
            actualizar();
        }
    });
    $("agregar").addEventListener("click", () => agregarPersona(true));
    $("formulario").addEventListener("input", actualizar);
    $("formulario").addEventListener("change", actualizar);
    $("formulario").addEventListener("submit", enviar);
    $("imprimir").addEventListener("click", () => window.print());
    agregarPersona(false);

    // Pasada la fecha límite, el formulario no se enseña; a administración sí
    // (js/admin-siempre.js), y la base también se lo recibe.
    let admin = false;
    function revisarCierre() {
        if (admin || Date.now() < new Date(CIERRE).getTime() || $("formulario").hidden) return;
        $("formulario").hidden = true;
        $("aviso-limite").hidden = true;
        $("cerrado").hidden = false;
    }
    revisarCierre();
    setInterval(revisarCierre, 60000);
    window.AdminSiempre.soy().then((si) => {
        if (!si) return;
        admin = true;
        if (!$("cerrado").hidden) { $("cerrado").hidden = true; $("formulario").hidden = false; }
        if (Date.now() >= new Date(CIERRE).getTime()) $("aviso-admin").hidden = false;
    });

    // Para el verificador.
    window.MetropolitanoPedidoComida = { SLUG, CAMPOS, CIERRE, MAX_PERSONAS, PRECIO, DIAS, MENU, armar, respuestas, mostrarListo };
})();

/*! rev bfb5bbb0d2d82f9f */
