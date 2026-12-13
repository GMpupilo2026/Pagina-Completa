/* «Llamar al árbitro de esta mesa» (panel de la mesa, sección 5 de pareo-dgt.html).

   Lo pidió el dueño el 10/12/2026 (séptima tanda de la transmisión del
   Metropolitano): quien mira los tableros ve algo raro en una mesa —una
   jugada que parece ilegal, un reloj que no cuadra, un tablero que dejó de
   transmitir— y el árbitro de esa mesa está en la sala, lejos. Antes solo se
   podía llamar al principal (js/pareo-dgt-reloj.js).

   El árbitro de la mesa es el del enlace (QR) de la Mesa del árbitro que
   cubre esa mesa en ese torneo y está vigente (centroamericano_asignaciones:
   mesa_desde..mesa_hasta, ni vencido ni apagado). Se le manda un aviso de la
   organización (centroamericano_avisos, de = 'organizacion'), el mismo que
   ya le sale en su tablet arriba, pegado, con vibración, hasta que toca
   «Entendido». Lo deja escribir la RLS de esa tabla: solo a quien organiza
   el evento. Si la mesa no tiene árbitro con enlace vigente, el aviso va al
   reloj del principal (Edge Function pareo-dgt, accion «reloj»), y se dice.

   Solo con la herramienta abierta desde la Mesa del árbitro (?evento=), y
   nunca en el ensayo de la sala (js/pareo-dgt-simulador.js).

   Ver «La séptima tanda» en docs/decisiones/juegos-y-torneos.md. */
(function (raiz) {
    "use strict";

    const MOTIVOS = {
        mirar: "Te piden que vayas a mirar la mesa",
        ilegal: "Parece que hubo una jugada ilegal",
        reloj: "Algo raro con el reloj",
        tablero: "El tablero no transmite: revisa las piezas y el cable",
        resultado: "Parece que terminó: confirma el resultado",
        arranque: "La partida no arrancó: revisa si falta un jugador o si el reloj está andando",
        bandera: "Cayó la bandera: revisa el reloj",
        "no-cuadra": "El resultado anotado no cuadra con el tablero: revísalo",
    };

    // El enlace vigente que cubre esa mesa de ese torneo (el más nuevo, si hay dos).
    function arbitroDe(asignaciones, tnr, mesa, ahora) {
        const t = (ahora instanceof Date ? ahora : new Date(ahora || Date.now())).getTime();
        return (asignaciones || [])
            .filter((a) => String(a.tnr) === String(tnr) && !a.revocada && new Date(a.vence).getTime() > t && mesa >= a.mesa_desde && mesa <= a.mesa_hasta)
            .sort((x, y) => String(y.creada || "").localeCompare(String(x.creada || "")))[0] || null;
    }

    // «Mesa 4 · Parece que hubo una jugada ilegal (Ana Pérez – Luis Mora). Lo vio la transmisión de los tableros.»
    function texto(m, motivo) {
        const jugadores = m.blancas || m.negras ? " (" + (m.blancas || "Blancas") + " – " + (m.negras || "Negras") + ")" : "";
        return ("Mesa " + m.mesa + " · " + (MOTIVOS[motivo] || MOTIVOS.mirar) + jugadores + ". Lo vio la transmisión de los tableros.").slice(0, 500);
    }

    const api = { MOTIVOS, arbitroDe, texto };
    if (typeof module === "object" && module.exports) { module.exports = api; return; }

    const $ = (id) => document.getElementById(id);
    const EVENTO = (new URLSearchParams(location.search).get("evento") || "").trim().slice(0, 120);
    let ocupado = false;

    function decir(t) { $("directo-llamar-msg").textContent = t; }

    // Llama al árbitro de la mesa m ({ tnr, mesa, categoria, blancas, negras }) y devuelve qué pasó, para decirlo.
    // La usa también el aviso de la partida que no arrancó (js/pareo-dgt-directo.js) y los
    // avisos que van solos a cada sector (js/pareo-dgt-sectores.js), estos con
    // { soloArbitro: true }: si la mesa no tiene árbitro, no se molesta al principal.
    // Cada llamada queda en el acta de incidentes (js/pareo-dgt-acta.js).
    async function llamarA(m, motivo, opciones) {
        const o = opciones || {};
        if (!m) return "Este tablero no tiene categoría ni mesa: asígnaselas primero.";
        if (window.PareoDGTSimulador && window.PareoDGTSimulador.activo()) return "Es el ensayo de la sala: no se llama a nadie.";
        if (!EVENTO || !window.sb) return "Para llamar a los árbitros, abre esta herramienta desde la Mesa del árbitro de tu evento.";
        try {
            const { data, error } = await sb.from("centroamericano_asignaciones")
                .select("id, tnr, arbitro, mesa_desde, mesa_hasta, vence, revocada, creada")
                .eq("tnr", m.tnr).lte("mesa_desde", m.mesa).gte("mesa_hasta", m.mesa);
            if (error) throw new Error(error.message);
            const a = arbitroDe(data, m.tnr, m.mesa, new Date());
            const t = texto(m, motivo);
            if (a) {
                const { error: e } = await sb.from("centroamericano_avisos").insert({ de: "organizacion", asignacion_id: a.id, mesa: m.mesa, texto: t });
                if (e) throw new Error(e.message);
                const dicho = "Listo: le llegó a " + (a.arbitro || "el árbitro") + " (mesas " + a.mesa_desde + " a " + a.mesa_hasta + " de " + m.categoria + "). Le suena en su tablet hasta que toque «Entendido»; en la Mesa del árbitro ves si lo leyó.";
                window.PareoDGTPagina && PareoDGTPagina.anotar("Se llamó a " + (a.arbitro || "el árbitro") + " a la mesa " + m.mesa + " de " + m.categoria + ": " + (MOTIVOS[motivo] || "") + ".");
                incidente("Se llamó a " + (a.arbitro || "el árbitro") + (o.soloArbitro ? " (aviso automático a su sector)" : "") + ": " + (MOTIVOS[motivo] || MOTIVOS.mirar) + ".", m);
                return dicho;
            } else if (o.soloArbitro) {
                return "La mesa " + m.mesa + " de " + m.categoria + " no tiene un árbitro con enlace vigente: el aviso queda solo en esta pantalla.";
            } else {
                const r = await PareoDGTPagina.funcion({ accion: "reloj", evento: EVENTO, titulo: "Mesa " + m.mesa + " de " + m.categoria + ": sin árbitro", cuerpo: t, etiqueta: "llamar-" + m.tnr + "-" + m.mesa });
                const n = Number(r && r.mandados) || 0;
                const dicho = "La mesa " + m.mesa + " de " + m.categoria + " no tiene un árbitro con enlace vigente en la Mesa del árbitro: " +
                    (n ? "se le avisó al reloj del principal." : "tampoco hay un celular del principal que reciba las llamadas. Ve tú o manda a alguien.");
                window.PareoDGTPagina && PareoDGTPagina.anotar("Mesa " + m.mesa + " de " + m.categoria + " sin árbitro con enlace: la llamada fue al principal (" + n + " aparato" + (n === 1 ? "" : "s") + ").", n ? {} : { error: true });
                incidente((n ? "Se llamó al principal (la mesa no tiene árbitro con enlace): " : "Se quiso llamar, pero no había árbitro de la mesa ni celular del principal: ") + (MOTIVOS[motivo] || MOTIVOS.mirar) + ".", m);
                return dicho;
            }
        } catch (e) {
            return "No se pudo llamar: " + (e && e.message ? e.message : e) + ". Llama por radio o ve a la mesa.";
        }
    }

    function incidente(texto, m) {
        document.dispatchEvent(new CustomEvent("pareo-dgt:incidente", { detail: { tipo: "llamada", texto, donde: m.categoria + ", mesa " + m.mesa } }));
    }

    async function llamar(ev) {
        ev.preventDefault();
        if (ocupado) return;
        const D = window.PareoDGTDirecto;
        ocupado = true;
        $("directo-llamar-boton").disabled = true;
        decir("Llamando…");
        decir(await llamarA(D && D.elegida ? D.elegida() : null, $("directo-llamar-motivo").value));
        ocupado = false;
        $("directo-llamar-boton").disabled = false;
    }

    document.addEventListener("DOMContentLoaded", () => {
        if (!$("directo-llamar")) return;
        $("directo-llamar").addEventListener("submit", llamar);
    });

    raiz.PareoDGTLlamar = Object.assign({}, api, { llamarA });
})(typeof window !== "undefined" ? window : globalThis);

/*! rev bfb5bbb0d2d82f9f */
