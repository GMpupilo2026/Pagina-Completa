/*
 * El usuario de un alumno que no tiene correo propio — la parte del navegador.
 *
 * Un niño pequeño no tiene correo, y una familia con dos hijos tiene UNO solo
 * para los dos. No se puede repetir: el correo es la llave con la que se inicia
 * sesión y Supabase Auth lo exige único. Así que esos alumnos entran con un
 * USUARIO del dominio de la academia, que no recibe correo; todo lo que el
 * sitio le escribe a esa familia va al correo de la persona encargada.
 *
 * LO QUE ESTE ARCHIVO RESUELVE ES QUE EL NIÑO NO TENGA QUE ESCRIBIR EL DOMINIO.
 * Su usuario es `sofia.munoz@alumno.ajedrez-integral.com`, pero lo que escribe
 * para entrar es `sofia.munoz`: `completar()` le pega el resto. Pedirle a un
 * niño de siete años que escriba un correo largo cada vez que entra es pedirle
 * justo lo que esto vino a evitar — y dictárselo por teléfono a la mamá, peor.
 * Lo que sí tiene que seguir funcionando es escribirlo entero, porque es lo que
 * dice el correo que recibió la casa.
 *
 * EL DOMINIO ESTÁ ESCRITO EN TRES LUGARES, A LA FUERZA
 * Acá, en `supabase/functions/_compartido/usuario-alumno.ts` y en
 * `public.es_correo_interno()` de la base. Son tres tiempos de ejecución
 * distintos —navegador, Deno, Postgres— y ninguno puede leer al otro al vuelo.
 * `herramientas/verificar-alumno-sin-correo.js` falla si los tres no dicen lo
 * mismo: separados, alguien entraría por una puerta que la base no reconoce
 * como interna y el sitio volvería a mandarle correo a un buzón que no existe,
 * sin dar ningún error.
 */
(function (global) {
    "use strict";

    var DOMINIO = "alumno.ajedrez-integral.com";

    /** Si eso es un usuario de la academia y no una dirección que reciba correo. */
    function esInterno(valor) {
        return !!valor && String(valor).toLowerCase().endsWith("@" + DOMINIO);
    }

    /**
     * Lo que se manda a Supabase a partir de lo que se escribió. Un correo de
     * verdad se deja tal cual; un usuario pelado ("sofia.munoz") sale con el
     * dominio pegado.
     *
     * Se decide por el arroba y no por "¿tiene punto?": "sofia.munoz" tiene
     * punto y no es un correo, y "ana@gmail.com" tiene arroba y sí lo es.
     */
    function completar(valor) {
        var limpio = String(valor == null ? "" : valor).trim();
        if (!limpio) return "";
        // Se escribió el usuario entero, o un correo de verdad: no se toca más
        // que las mayúsculas, que en un correo no significan nada.
        if (limpio.indexOf("@") !== -1) return limpio.toLowerCase();
        return limpio.toLowerCase() + "@" + DOMINIO;
    }

    /** Cómo se le enseña a la gente: sin el dominio, que es ruido. */
    function soloUsuario(valor) {
        var limpio = String(valor == null ? "" : valor).trim();
        return esInterno(limpio) ? limpio.slice(0, limpio.lastIndexOf("@")) : limpio;
    }

    /**
     * El usuario que se PROPONE para ese nombre: la misma regla que
     * `baseDeUsuario()` de _compartido/usuario-alumno.ts —primer nombre y
     * primer apellido, sin tildes—. Solo se propone: quien decide es el
     * servidor, que además desempata si ya está tomado. Que las dos coincidan
     * lo comprueba verificar-alumno-sin-correo.js. La usan las dos pantallas de
     * alta (alta-alumno.js y «Crear cuenta nueva» de admin.html).
     */
    function base(nombre) {
        var pedazos = String(nombre || "")
            .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ñ/gi, "n")
            .toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim().split(/\s+/).filter(Boolean);
        if (!pedazos.length) return "";
        var apellido = pedazos.length >= 4 ? pedazos[2] : pedazos[1];
        return [pedazos[0], apellido].filter(Boolean).join(".").slice(0, 40);
    }

    /*
     * La pista que da login.html cuando Supabase rechaza el ingreso.
     *
     * Lo que más se repite no es la contraseña: es no saber CON QUÉ se entra.
     * El 23/11/2026 una alumna probó nueve veces con un usuario que no existe
     * —su cuenta es el correo de su mamá— antes de pedir una contraseña nueva.
     * El «Correo, usuario o contraseña incorrectos» de siempre no la orientaba.
     *
     * LA PISTA SALE DE LO QUE SE ESCRIBIÓ, NUNCA DE SI LA CUENTA EXISTE.
     * Decir «ese usuario no existe» le serviría a cualquiera para averiguar qué
     * cuentas hay. Por eso la misma entrada da siempre la misma pista, exista o
     * no la cuenta. Ver «La pista del ingreso» en
     * docs/decisiones/cuentas-y-formularios.md.
     */
    var DOMINIOS_COMUNES = {
        "gmail.com": ["gmial.com", "gmal.com", "gamil.com", "gmai.com", "gnail.com", "gmail.co", "gmail.con", "gmail.cm", "gmaill.com", "gimail.com"],
        "hotmail.com": ["hotmial.com", "hotmal.com", "hotmai.com", "hotmail.co", "hotmail.con", "hotmil.com", "hotamil.com"],
        "yahoo.com": ["yaho.com", "yahoo.con", "yahoo.co", "yhoo.com"],
        "outlook.com": ["outlok.com", "outlook.con", "outllok.com", "otlook.com"],
        "icloud.com": ["iclod.com", "icloud.con", "icoud.com"],
    };

    function pista(valor) {
        var limpio = String(valor == null ? "" : valor).trim().toLowerCase();
        if (!limpio) return "";
        if (/\s/.test(limpio)) {
            return "Lo que escribiste tiene un espacio en medio: un correo o un usuario van todo junto.";
        }
        var arroba = limpio.lastIndexOf("@");
        if (arroba === -1) {
            return "Escribiste un usuario. Si tu cuenta es con un correo —el tuyo o el de tu casa—, " +
                "escríbelo completo, con la @. Si te dieron un usuario, revisa que esté igual que en el " +
                "correo de bienvenida.";
        }
        var dominio = limpio.slice(arroba + 1);
        if (dominio === DOMINIO) {
            return "Revisa que el usuario esté igual que en el correo de bienvenida, y la contraseña.";
        }
        var bueno = null;
        Object.keys(DOMINIOS_COMUNES).forEach(function (d) {
            if (DOMINIOS_COMUNES[d].indexOf(dominio) !== -1) bueno = d;
        });
        if (!bueno && /\.con$/.test(dominio)) bueno = dominio.replace(/\.con$/, ".com");
        if (bueno) {
            return "¿Quisiste decir " + limpio.slice(0, arroba) + "@" + bueno + "? Revisa cómo escribiste el correo.";
        }
        return "Si te dieron un usuario de la Academia (como sofia.munoz), escríbelo sin la @. " +
            "Si entras con este correo, revisa la contraseña o usa «¿Olvidaste tu contraseña?».";
    }

    global.UsuarioAlumno = {
        DOMINIO: DOMINIO,
        base: base,
        esInterno: esInterno,
        completar: completar,
        soloUsuario: soloUsuario,
        pista: pista,
    };
})(window);

/*! rev bfb5bbb0d2d82f9f */
