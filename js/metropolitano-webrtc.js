/* Lo que comparten el celular cámara (metropolitano-camara.html) y la sala de
 * control (metropolitano-camaras.html) para hablar con Cloudflare Realtime: el
 * pedido a la Edge Function metropolitano-camaras (con el mensaje de error que
 * ella da, no el genérico de supabase-js) y la conexión WebRTC con el STUN de
 * Cloudflare, esperando los candidatos antes de mandar la descripción (el SFU
 * no recibe candidatos sueltos).
 *
 * Ver «Las cámaras del torneo» en docs/decisiones/cuentas-y-formularios.md.
 */
(function () {
  "use strict";

  async function funcion(cuerpo, opciones) {
    const { data, error } = await window.sb.functions.invoke("metropolitano-camaras", Object.assign({ body: cuerpo }, opciones || {}));
    if (error) {
      let m = error.message;
      let extra = {};
      try { extra = (await error.context.json()) || {}; if (extra.error) m = extra.error; } catch (e) { /* sin cuerpo */ }
      const err = new Error(m);
      Object.assign(err, extra);
      throw err;
    }
    if (data && data.error) throw Object.assign(new Error(data.error), data);
    return data;
  }

  function conexion() {
    return new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }], bundlePolicy: "max-bundle" });
  }

  // Espera a que termine de juntar candidatos (o 3 segundos, lo que pase antes).
  function candidatos(pc, ms) {
    if (pc.iceGatheringState === "complete") return Promise.resolve();
    return new Promise((listo) => {
      const fin = () => { pc.removeEventListener("icegatheringstatechange", mira); clearTimeout(t); listo(); };
      const mira = () => { if (pc.iceGatheringState === "complete") fin(); };
      const t = setTimeout(fin, ms || 3000);
      pc.addEventListener("icegatheringstatechange", mira);
    });
  }

  window.MetropolitanoWebrtc = { funcion, conexion, candidatos };
})();

/*! rev bfb5bbb0d2d82f9f */
