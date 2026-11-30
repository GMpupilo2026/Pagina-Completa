/* Ajedrez Integral — el lector del QR del gafete del Metropolitano 2026.
 *
 * Una sola copia para las dos mesas de la entrada que leen el gafete: la
 * acreditación (metropolitano-acreditacion.html) y la guarda de dispositivos
 * (metropolitano-guarda.html). Escrito dos veces, el día que cambie el QR una
 * de las dos dejaría de encontrar a la gente.
 *
 * Lo que lleva el QR (js/metropolitano-gafete.js, qrDe):
 *   - el de un jugador: …/metropolitano-2026#mi-ronda=Apellidos, Nombre
 *     (como en FIDE, sin tildes; desde el 30/12 con &t=…);
 *   - el de quien no juega y tiene parqueo: …#parqueo=Apellidos, Nombre&p=….
 * Las placas y los días que trae el QR no se creen: se lee la inscripción.
 *
 *   MetroLectorQr.plano(texto)           → sin tildes ni signos, en minúscula.
 *   MetroLectorQr.buscar(texto, filas)   → los id de las filas que calzan con
 *       el QR, [] si es un QR del torneo que no calza con nadie, o null si no
 *       es un QR del gafete. Cada fila trae nombre, apellidos, nombre_fide y
 *       rol (y parqueo, si se sabe: sin el dato, no se descarta a nadie).
 *   await MetroLectorQr.camara(video, alLeer) → { apagar } con la cámara
 *       encendida, o { error: "sin-lector" | "sin-camara" }. alLeer(texto) se
 *       llama con cada QR leído; si devuelve true, la cámara se apaga sola.
 *
 * Lee con BarcodeDetector, el lector del navegador. Sin él (Safari en iPhone,
 * por ahora), se busca a mano.
 */
window.MetroLectorQr = (function () {
  "use strict";
  const plano = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/gi, " ").trim().toLowerCase();

  function buscar(texto, filas) {
    const m = /#(mi-ronda|parqueo)=([^&]+)/.exec(String(texto || ""));
    if (!m) return null;
    let n = "";
    try { n = plano(decodeURIComponent(m[2])); } catch (e) { return null; }
    const esEl = (x) => (m[1] === "mi-ronda" ? x.rol === "jugador" : x.rol !== "jugador" && x.parqueo !== false);
    return filas.filter((x) => esEl(x) && (plano(x.nombre_fide) === n || plano(x.apellidos + ", " + x.nombre) === n)).map((x) => x.id);
  }

  async function camara(video, alLeer) {
    if (!("BarcodeDetector" in window)) return { error: "sin-lector" };
    let lector;
    try { lector = new window.BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { return { error: "sin-lector" }; }
    let flujo;
    try { flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }); }
    catch (e) { return { error: "sin-camara" }; }
    let vivo = true;
    const apagar = () => { vivo = false; flujo.getTracks().forEach((t) => t.stop()); };
    video.srcObject = flujo;
    await video.play().catch(() => {});
    const paso = async () => {
      if (!vivo) return;
      try {
        const res = await lector.detect(video);
        if (res.length && alLeer(res[0].rawValue) === true) { apagar(); return; }
      } catch (e) { /* un cuadro que no se pudo leer */ }
      setTimeout(paso, 300);
    };
    paso();
    return { apagar };
  }

  return { plano, buscar, camara };
})();

/*! rev bfb5bbb0d2d82f9f */
