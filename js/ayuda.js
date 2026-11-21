/* ayuda.html — la ayuda de la Academia, una parte por rol.
 *
 * El texto está entero en el HTML y se lee sin este archivo: esto solo
 * agrega, arriba, a qué parte ir según la cuenta («Empieza por tu parte:
 * Profesor»). Si algo falla, no se dice nada y la página sigue igual: la
 * ayuda nunca puede quedar en «Cargando…».
 *
 * El rol sale del perfil (MiPerfil, la misma copia de todas las páginas).
 * Quien administra mirando «como estudiante» o «como profesor»
 * (js/modo-vista.js) recibe la parte de ese rol, porque está mirando lo que
 * ve esa persona. Quien coordina recibe dos enlaces: Coordinación y Profesor,
 * porque coordinar es una marca encima de profesor.
 *
 * La familia no tiene cuenta propia (le llega todo al correo), así que
 * nadie entra «como familia»: a quien entra con la cuenta del alumno se le
 * ofrece también esa parte.
 *
 * Ver «La ayuda de la Academia, una parte por rol» en
 * docs/decisiones/cuentas-y-formularios.md. Lo revisa verificar-ayuda.js.
 */
(function () {
    "use strict";

    var NOMBRES = {
        alumno: "Alumno", familia: "Familia", profesor: "Profesor",
        coordinacion: "Coordinación", supervision: "Supervisión"
    };

    /* Qué partes le tocan a un perfil, en orden. Vacío = no se dice nada. */
    function partesDe(p, vista) {
        if (!p) return [];
        // Un profesor también puede mirar «como estudiante».
        if (vista === "alumno" && (p.is_admin || p.role === "profesor")) return ["alumno", "familia"];
        if (p.is_admin) {
            if (vista === "alumno") return ["alumno", "familia"];
            if (vista === "profesor") return ["profesor"];
            if (vista === "supervisor") return ["supervision"];
            return [];               // administración: lo ve todo, no hay una parte suya
        }
        if (p.es_supervisor) return ["supervision"];
        if (p.role === "profesor") return p.es_coordinador ? ["coordinacion", "profesor"] : ["profesor"];
        if (p.role === "alumno") return ["alumno", "familia"];
        return [];
    }

    function pintar(partes) {
        var caja = document.getElementById("tu-parte");
        if (!caja || !partes.length) return;
        caja.replaceChildren();
        caja.append(document.createTextNode(partes.length > 1 ? "Empieza por tus partes: " : "Empieza por tu parte: "));
        partes.forEach(function (id, i) {
            if (i) caja.append(document.createTextNode(i === partes.length - 1 ? " y " : ", "));
            var a = document.createElement("a");
            a.href = "#" + id;
            a.className = "font-semibold underline underline-offset-2";
            a.textContent = NOMBRES[id];
            caja.append(a);
        });
        caja.append(document.createTextNode("."));
        caja.hidden = false;
    }

    async function arrancar() {
        try {
            var sb = window.sb;
            if (!sb) return;
            var s = await sb.auth.getSession();
            var uid = s && s.data && s.data.session ? s.data.session.user.id : null;
            if (!uid) return;
            var r = window.MiPerfil ? await window.MiPerfil.obtener(uid)
                : await sb.from("profiles").select("is_admin, role, es_coordinador, es_supervisor").eq("id", uid).maybeSingle();
            var vista = window.ModoVista && window.ModoVista.actual ? window.ModoVista.actual() : null;
            pintar(partesDe(r && r.data, vista));
        } catch (e) { /* sin la línea de arriba: la ayuda sigue entera */ }
    }

    window.AyudaAcademia = { partesDe: partesDe };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arrancar);
    else arrancar();
})();

/*! rev bfb5bbb0d2d82f9f */
