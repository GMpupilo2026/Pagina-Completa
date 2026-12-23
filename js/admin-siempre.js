/* «Que admin tenga acceso a todo siempre» (pedido del dueño, 23/12/2026):
 * ¿quien mira esta página pública administra la plataforma?
 *
 * Lo usan las páginas públicas que se cierran por fecha o piden un enlace
 * (la alimentación, las conferencias y el avance del Metropolitano 2026) para
 * no cerrarle la puerta a administración. Sin sesión contesta que no sin
 * pedirle nada a la base. Esto solo decide qué se PINTA: quien deja pasar de
 * verdad es la base, que pregunta soy_admin() por su cuenta en
 * responder_formulario(), formulario_acepta_adjuntos() y
 * metropolitano_org_avance().
 *
 * Ver «Administración entra siempre» en
 * docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";
  let promesa = null;
  async function preguntar() {
    try {
      const { data } = await window.sb.auth.getSession();
      if (!data || !data.session) return false;
      const r = await window.sb.rpc("soy_admin");
      return !r.error && r.data === true;
    } catch (e) { return false; }
  }
  window.AdminSiempre = {
    soy: () => (promesa = promesa || preguntar()),
    // El avance de la organización, sin el enlace secreto: con la sesión.
    avance: async () => {
      const { data, error } = await window.sb.rpc("metropolitano_org_avance", { p_token: null });
      if (error) throw new Error(error.message);
      return data;
    },
  };
})();

/*! rev bfb5bbb0d2d82f9f */
