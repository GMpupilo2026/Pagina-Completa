/* El código de torneos-en-vivo.html: pinta una ficha por sala de torneo
 * (tabla salas_torneo, que edita quien administra en admin.html#torneos). La
 * ficha la arma js/salas-torneo.js, la misma que ve el editor de vista previa.
 *
 * Si una sala visible tiene entre sus enlaces un torneo de Pareo Integral
 * (torneos-pareo.html#t=<id> o /incrustar/evento/<id>), arriba de las fichas
 * van sus resultados en vivo: el mismo <iframe> a /incrustar/evento/<id> que
 * pega la FCA en su página, así que se ven a la vez en los dos sitios y las
 * visitas de los dos suman al mismo contador. Ver «Los resultados de un
 * evento en dos sitios, con las visitas juntas» en
 * docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";
    const cargando = document.getElementById("loading");
    const lista = document.getElementById("salas-lista");
    const vacio = document.getElementById("salas-vacio");
    const resultados = document.getElementById("salas-resultados");
    const ID_PAREO = /(?:torneos-pareo\.html#t=|\/incrustar\/evento\/)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

    function torneoDePareo(sala) {
        for (const e of sala.enlaces || []) {
            const m = ID_PAREO.exec(String((e && e.url) || ""));
            if (m) return m[1].toLowerCase();
        }
        return null;
    }

    function seccionResultados(sala, id, n) {
        const titulo = document.createElement("h2");
        titulo.id = "salas-resultados-t" + n;
        titulo.className = "font-serif text-2xl font-bold text-brand-800 dark:text-white mb-3";
        titulo.textContent = "Resultados en vivo: " + sala.nombre;
        const marco = document.createElement("iframe");
        const oscuro = document.documentElement.classList.contains("dark");
        marco.src = "/incrustar/evento/" + id + (oscuro ? "?tema=oscuro" : "");
        marco.title = "Resultados de " + sala.nombre;
        marco.loading = "lazy";
        marco.className = "w-full rounded-xl border border-brand-200 dark:border-brand-700 bg-white dark:bg-brand-900";
        marco.style.height = "640px";
        const s = document.createElement("section");
        s.setAttribute("aria-labelledby", titulo.id);
        s.append(titulo, marco);
        return s;
    }

    SalasTorneo.listar().then((salas) => {
        const visibles = salas.filter((s) => s.visible);
        cargando.classList.add("hidden");
        if (!visibles.length) { vacio.classList.remove("hidden"); return; }
        visibles.forEach((s) => lista.appendChild(SalasTorneo.ficha(s)));
        let n = 0;
        visibles.forEach((s) => { const id = torneoDePareo(s); if (id) resultados.appendChild(seccionResultados(s, id, ++n)); });
        if (n) resultados.classList.remove("hidden");
        lista.classList.remove("hidden");
    }).catch((e) => {
        console.error(e);
        cargando.textContent = "No pudimos cargar los torneos ahora mismo. Vuelve a intentarlo en un rato.";
    });
})();

/*! rev bfb5bbb0d2d82f9f */
