/* El código de reloj-practica.html: el reloj de práctica fuera de la clase.
 *
 * El mismo reloj digital que el profe pone en la clase en vivo
 * (js/clase-reloj.js, RelojPractica.montar): acá cada asesor lo maneja solo,
 * cuando quiera, con la guía, los escenarios, los retos y las situaciones de
 * jugada ilegal. No hay una segunda copia del reloj. Arranca con el ritmo de
 * la Etapa Regional de los JDE (10 min + 2 s) y desde ahí se configura otro.
 *
 * Nada va a la base: los retos cumplidos se guardan en este aparato, aparte
 * de los de cada clase (clave `reloj_practica_v1:<cuenta>`).
 *
 * La ficha que lleva hasta acá está en el panel de los asesores (clases.html,
 * panel de taller). Ver «El reloj de práctica, fuera de la clase» en
 * docs/decisiones/clase-en-vivo.md.
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  // 10 min + 2 s: el ritmo mínimo de las etapas Regional e Interregional de los JDE.
  const CONTROL_INICIAL = { modo: "fischer", base: 600, inc: 2, dly: 0, mv: 40, add: 0 };

  function abrir(cuenta) {
    $("gate").classList.add("hidden");
    $("app").classList.remove("hidden");
    const reloj = RelojPractica.montar($("reloj-host"), { clave: "reloj_practica_v1:" + cuenta });
    reloj.cargar(CONTROL_INICIAL);
    window.addEventListener("pagehide", () => reloj.destruir());
  }

  async function arrancar() {
    let sesion = null;
    try { const { data } = await sb.auth.getSession(); sesion = data && data.session; } catch (e) { sesion = null; }
    if (!sesion) {
      $("gate-checking").textContent = "Necesitas iniciar sesión para usar el reloj de práctica. Redirigiendo a iniciar sesión…";
      location.href = "login.html?next=" + encodeURIComponent("reloj-practica.html");
      return;
    }
    abrir(sesion.user.id);
  }

  arrancar();
})();

/*! rev bfb5bbb0d2d82f9f */
