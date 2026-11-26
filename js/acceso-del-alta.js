/* El aviso de «quedó sin acceso» al crear la cuenta de un alumno.

   POR QUÉ EXISTE
   Con el acceso exigido (`acceso_config.exigido`), un alumno que no está en
   ningún paquete, ni en una cuenta de cobro, ni tiene cuenta temporal, entra
   a la Academia y la ve TAPADA, y la base le rechaza todo lo que guarda. Crear
   la cuenta no lo suma a ningún paquete, y ninguna pantalla lo decía: el
   23/11/2026 seis alumnos creados desde el 18/11 llevaban días así, y lo que
   llegó fue «algunos alumnos no pueden ingresar». Ver «Crear la cuenta no da
   acceso: la pantalla lo avisa» en docs/decisiones/cobros-acceso-y-tienda.md.

   LA REGLA
   Una cuenta recién creada no tiene paquete ni cuenta de cobro: esas dos se
   ponen después. Lo único que puede traer de nacimiento es la fecha de cierre
   de una cuenta temporal (`vence`, solo desde «Crear cuenta nueva» de
   administración). Así que: acceso exigido + alumno + sin `vence` = sin acceso.
   Desde el 25/11 la caja de alumnos (js/alta-alumno.js) exige elegir el
   paquete y la Edge Function contesta `paquete`: con eso no hay nada que
   avisar. Queda para «Crear cuenta nueva» de administración, que no lo pide.
   No se copia acá `acceso_vigente()`: solo se le pregunta a la base si el
   acceso se exige, con `mi_acceso()`, que eso lo contesta a cualquiera.

   Si la pregunta FALLA no se avisa nada, igual que js/acceso-vigente.js no tapa
   nada si su consulta falla: un aviso falso diría que hay que arreglar algo
   que está bien. */
(function (global) {
    "use strict";

    const TEXTO = "Ojo: todavía no tiene acceso a la Academia. Hasta que esté en un paquete " +
        "(en Accesos) o en una cuenta de cobro, va a entrar y verá todo tapado. " +
        "Súmalo antes de darle sus datos, o pídeselo a administración.";

    let exigido = null;   // se pregunta una vez por página: no cambia de un alta a otra

    async function accesoExigido() {
        if (exigido !== null) return exigido;
        try {
            const cliente = global.sb;
            if (!cliente || typeof cliente.rpc !== "function") return false;
            const { data, error } = await cliente.rpc("mi_acceso");
            if (error || !data) return false;
            exigido = data.exigido === true;
            return exigido;
        } catch (e) {
            return false;
        }
    }

    /**
     * El aviso para la cuenta que se acaba de crear, o "" si no hace falta.
     * `out` es lo que contestó la función de alta; `rol` el de la cuenta
     * ("alumno" si no se dice: las dos cajas de alta de alumnos no lo mandan).
     */
    async function aviso(out, rol) {
        if ((rol || "alumno") !== "alumno") return "";
        if (!out || out.ya_tenia_cuenta) return "";   // una cuenta vieja pudo tener su paquete
        if (out.vence) return "";                     // cuenta temporal: entra hasta esa fecha
        if (out.paquete) return "";                   // la caja de alumnos ya lo metió en un paquete
        return (await accesoExigido()) ? TEXTO : "";
    }

    global.AccesoDelAlta = { aviso, TEXTO };
})(window);

/*! rev bfb5bbb0d2d82f9f */
