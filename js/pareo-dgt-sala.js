/* Pareo para DGT: la sala de cada torneo en «Torneos» de la página
   (torneos-en-vivo.html y la sala de cine, transmision.html?torneo=<clave>).

   Antes, que las partidas de un torneo con tableros DGT se vieran en la
   página pedía crear la sala a mano en admin.html#torneos, pegando la
   dirección de cada transmisión (una por categoría). Ahora, al crear la
   transmisión en Lichess, esta página crea también la sala, si:
   - quien la usa administra: salas_torneo la escribe solo soy_admin() (la
     RLS), y la casilla ni se muestra a quien tiene solo la licencia;
   - la casilla «Publicar también en Torneos» está marcada (se recuerda en
     esta computadora);
   - la transmisión es pública: una «solo con el enlace» no se anuncia en una
     página que ve cualquiera.

   La sala lleva la transmisión de Lichess (con el mismo retraso: la sala de
   cine lee lo público), el botón «Verlo directo en Lichess» y la pizarra de
   chess-results: se transmiten unas pocas mesas, y sumar esas daría una
   clasificación que no es la del torneo (ver «Las posiciones oficiales vienen
   de chess-results»). Si ya hay una sala con esa transmisión, no se crea otra.

     PareoDGTSala.publicar(t, visibilidad) → { clave, yaEstaba } o null
     (null: no tocaba; un error, con su mensaje)

   Ver «La sala en Torneos, sola» en docs/decisiones/juegos-y-torneos.md. */
(function () {
    "use strict";

    const CLAVE = "pareo-dgt-sala";
    const $ = (id) => document.getElementById(id);
    let esAdmin = false;

    function marcada() {
        try { return localStorage.getItem(CLAVE) !== "0"; } catch (_) { return true; }
    }

    function pintarNota() {
        const v = $("visibilidad") && $("visibilidad").value;
        $("sala-publicar-nota").textContent = v && v !== "public" ? "Con «Solo quien tiene el enlace» no se publica: la transmisión tiene que ser pública." : "";
    }

    async function iniciar() {
        if (!$("sala-publicar-caja")) return;
        const { data, error } = await sb.rpc("soy_admin");
        esAdmin = !error && data === true;
        $("sala-publicar-caja").hidden = !esAdmin;
        if (!esAdmin) return;
        $("sala-publicar").checked = marcada();
        $("sala-publicar").addEventListener("change", () => {
            try { localStorage.setItem(CLAVE, $("sala-publicar").checked ? "1" : "0"); } catch (_) { /* queda en la pantalla */ }
        });
        $("visibilidad").addEventListener("change", pintarNota);
        pintarNota();
    }

    function fila(t, clave) {
        const nombre = String(t.nombre || "").trim().slice(0, 120);
        return {
            clave,
            nombre: nombre.length >= 2 ? nombre : "Torneo " + t.tnr,
            descripcion: "Las partidas en vivo desde los tableros electrónicos, con la clasificación oficial de chess-results.",
            emoji: "♟️",
            tipo: "lichess",
            lichess_id: t.lichess.id,
            enlaces: [{ texto: "Verlo directo en Lichess", url: t.lichess.url }],
            pizarras: [{ titulo: "Clasificación", url: "https://chess-results.com/tnr" + t.tnr + ".aspx?lan=2" }],
            visible: true,
        };
    }

    // La dirección sale del nombre; si ya la usa otra sala (23505, el índice
    // único de la clave), se prueba con -2, -3…
    async function publicar(t, visibilidad) {
        if (!esAdmin || !$("sala-publicar").checked || visibilidad !== "public") return null;
        if (!t.lichess || !/^[A-Za-z0-9]{8}$/.test(t.lichess.id || "") || (t.sala && t.sala.clave)) return null;
        const ya = await sb.from("salas_torneo").select("id, clave").eq("lichess_id", t.lichess.id).maybeSingle();
        if (ya.error) throw new Error(ya.error.message);
        if (ya.data) return { clave: ya.data.clave, yaEstaba: true };
        const base = SalasTorneo.claveDe(t.nombre, { final: true }) || "torneo-" + t.tnr;
        for (let i = 1; i <= 9; i++) {
            const clave = i === 1 ? base : base.slice(0, 38).replace(/-+$/, "") + "-" + i;
            const r = await sb.from("salas_torneo").insert(fila(t, clave)).select("id");
            if (r.error && r.error.code === "23505") continue;
            if (r.error) throw new Error(r.error.code === "42501" ? "tu cuenta no tiene permiso para crear salas" : r.error.message);
            // Un insert que la RLS no deja pasar puede no devolver nada.
            if (!r.data || !r.data.length) throw new Error("la base no la guardó");
            return { clave, yaEstaba: false };
        }
        throw new Error("ya hay salas con la dirección «" + base + "»");
    }

    window.PareoDGTSala = { publicar };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
    else iniciar();
})();

/*! rev bfb5bbb0d2d82f9f */
