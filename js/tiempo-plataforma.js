/* ===== Tiempo activo en la plataforma =====
 *
 * Mismo mecanismo que class_presence_log en sesion.html (una fila por
 * ventana de conexión, con un heartbeat cada 20s que "toca" left_at en vez
 * de esperar a que el navegador avise al cerrarse) pero para ejercicios y
 * entrenamiento en vez de una clase en vivo — con una diferencia a
 * propósito: acá SÍ hace falta detectar inactividad. Estar conectado a una
 * clase con el profesor cuenta como "presente" aunque no se toque nada
 * (uno puede estar mirando y escuchando); tener la pestaña de ejercicios
 * abierta sin tocar nada, no.
 *
 * En cuanto pasan 60 segundos sin ningún clic, tecla, toque o scroll (o la
 * pestaña deja de estar visible), se deja de tocar la fila abierta — queda
 * con su último left_at real, sin seguir creciendo — y, si la actividad
 * vuelve, se abre una fila NUEVA en vez de estirar la vieja. Así el rato
 * inactivo nunca cuenta, y sumar filas con informes.html (misma fórmula
 * minutesFromPresenceRows que ya usa para class_presence_log, reutilizada
 * tal cual porque las columnas se llaman igual a propósito) da el tiempo
 * activo real, no "desde que abrió hasta que cerró".
 *
 * Desde el 21/11/2026 se ESCRIBE una vez por minuto, no cada 20 s: cada
 * toque es una escritura que Realtime tiene que leer, y este latido era de
 * lo que más se escribía en la base. La actividad se sigue MIRANDO cada
 * 20 s (sin escribir), y al quedar inactiva o al ocultarse la pestaña se
 * toca una última vez: la hora la pone el servidor
 * (proteger_tiempos_de_presencia), así que el corte queda a menos de 20 s
 * del de verdad, igual que antes. El primer toque sigue a los 20 s, porque
 * minutos_por_tramos() le da 20 s a la fila que nunca se tocó.
 *
 * Uso — una sola línea, en cualquier página de ejercicios, después de que
 * ya exista `sb` (ver js/supabase-client.js):
 *   <script src="js/tiempo-plataforma.js" data-activity="mates"></script>
 * No hace falta ninguna otra línea: se anota solo con la sesión ya
 * iniciada, si la hay (sin sesión, no hace nada). Si falla la red en algún
 * tramo, ese tramo simplemente no queda anotado — nunca rompe la página.
 */
(function () {
  "use strict";

  const IDLE_MS = 60000; // sin interacción por más de esto = inactivo
  const MIRAR_MS = 20000; // cada cuánto se mira si sigue activo (no escribe)
  const PRIMER_TOQUE_MS = 20000; // minutos_por_tramos() le da 20 s a la fila sin tocar
  const TOQUE_MS = 60000; // igual que class_presence_log en sesion.html
  const HOLGURA_MS = 2000; // un setInterval nunca llega exacto

  const scriptTag = document.currentScript;
  let activity = (scriptTag && scriptTag.getAttribute("data-activity")) || "otro";
  // Un curso cuenta aparte de los demás: "curso" se completa con el nombre
  // del archivo ("curso:el-mapa-de-los-finales"), así el informe puede decir
  // cuánto estudió de CADA curso y uno nuevo cuenta solo, sin tocar nada.
  // Cloudflare sirve la página con .html y sin él, por eso se le quita.
  if (activity === "curso") {
    const archivo = (window.location.pathname.split("/").pop() || "").replace(/\.html$/, "");
    if (/^[a-z0-9-]{1,80}$/.test(archivo)) activity = "curso:" + archivo;
  }

  let studentId = null;
  let rowId = null;
  let abiertaEn = 0;    // cuándo se abrió la fila de ahora
  let ultimoToque = 0;  // cuándo se tocó por última vez (0: todavía no)
  let lastActivityAt = Date.now();

  function marcarActividad() { lastActivityAt = Date.now(); }
  ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "click"].forEach((evt) => {
    document.addEventListener(evt, marcarActividad, { passive: true });
  });

  function activoAhora() {
    return document.visibilityState === "visible" && (Date.now() - lastActivityAt) < IDLE_MS;
  }

  async function abrirFila() {
    if (rowId || !studentId) return;
    try {
      const { data, error } = await sb.from("platform_activity_log")
        .insert({ student_id: studentId, activity: activity, pagina: window.location.pathname })
        .select().single();
      if (!error && data) { rowId = data.id; abiertaEn = Date.now(); ultimoToque = 0; }
    } catch (e) { /* sin red: este tramo no queda anotado, no rompe la página */ }
  }

  // left_at lo pone el servidor con su hora (proteger_tiempos_de_presencia):
  // lo que se manda acá se ignora, solo dispara la actualización.
  async function tocarFila(id) {
    if (!id) return;
    ultimoToque = Date.now();
    try { await sb.from("platform_activity_log").update({ left_at: new Date().toISOString() }).eq("id", id); }
    catch (e) {}
  }

  async function latido() {
    if (!studentId) return;
    if (activoAhora()) {
      if (!rowId) { await abrirFila(); return; }
      // Se mira cada 20 s, pero se escribe al cumplir el plazo: el primer
      // toque a los 20 s de abierta, después uno por minuto.
      const desde = ultimoToque || abiertaEn;
      const plazo = ultimoToque ? TOQUE_MS : PRIMER_TOQUE_MS;
      if (Date.now() - desde >= plazo - HOLGURA_MS) await tocarFila(rowId);
    } else if (rowId) {
      // Se acaba de quedar inactiva o se ocultó la pestaña: un último toque
      // cierra la fila con la hora de ahora (a menos de 20 s del corte de
      // verdad, porque se mira cada 20 s) y se deja de tocar. Si la actividad
      // vuelve, se abre una fila NUEVA: el rato inactivo nunca cuenta.
      const id = rowId;
      rowId = null;
      await tocarFila(id);
    }
  }

  async function init() {
    try {
      const { data } = await sb.auth.getSession();
      if (!data || !data.session) return;
      studentId = data.session.user.id;
    } catch (e) { return; }
    setInterval(latido, MIRAR_MS);
    latido();
    document.addEventListener("visibilitychange", latido);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();

/*! rev bfb5bbb0d2d82f9f */
