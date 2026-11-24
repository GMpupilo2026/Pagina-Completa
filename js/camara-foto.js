/* La cámara para la foto tamaño pasaporte (la inscripción del Metropolitano y
   «Corregir mi inscripción»).

   «📸 Tomar la foto» abre la cámara DENTRO de la página, con un marco vertical
   y el contorno de una cara para acomodarse, en la computadora, el celular o la
   tableta con que se llena el formulario. Arranca con la cámara de adelante
   (casi siempre la persona se toma la foto a sí misma); si el aparato tiene
   más de una, un botón cambia a la de atrás (para tomársela a otra persona).
   Se toma, se REVISA y se usa o se repite. Lo que se guarda es solo lo que
   queda dentro del marco (3 de ancho por 4 de alto), derecho aunque la vista
   previa de la cámara de adelante se vea como un espejo.

   LO QUE NUNCA HACE: dejar a alguien sin foto. Si el aparato no da la cámara
   aquí (no hay, no dio permiso, el navegador no la ofrece), `abrir()` lo dice
   con `sin_camara` y quien llama abre la cámara del aparato (un <input
   type="file" capture>) o deja elegir una foto guardada, como siempre.
   Ver «La foto con la cámara» en docs/decisiones/cuentas-y-formularios.md.

       window.CamaraFoto.disponible()          -> ¿se puede abrir la cámara aquí?
       window.CamaraFoto.abrir({ titulo })     -> Promise<{ archivo: File } | { cancelado } | { sin_camara, motivo }>
       (pura, para probarla sin navegador) recorte(anchoVideo, altoVideo) */
(function (raiz) {
  "use strict";

  const ASPECTO = 3 / 4;     // la foto tamaño pasaporte: vertical, 3 de ancho por 4 de alto
  const ALTO_MARCO = 0.86;   // el marco ocupa este alto del cuadro (o lo que quepa a lo ancho)
  const LADO_FOTO = 1200;    // la foto se guarda con el lado largo en 1200 px como máximo

  // El marco, como fracciones del cuadro de la cámara (0 a 1): centrado, vertical
  // 3:4, tan alto como `ALTO_MARCO` si cabe a lo ancho; si no, tan ancho como quepa.
  function recorte(vw, vh) {
    const a = vw > 0 && vh > 0 ? vw / vh : 4 / 3;
    let h = ALTO_MARCO, w = (h * ASPECTO) / a;
    if (w > 0.94) { w = 0.94; h = (w * a) / ASPECTO; }
    return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  }

  if (typeof module !== "undefined" && module.exports) { module.exports = { recorte, ASPECTO }; return; }

  const disponible = () => !!(raiz.isSecureContext !== false && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  function h(etiqueta, atributos, ...hijos) {
    const e = document.createElement(etiqueta);
    for (const [k, v] of Object.entries(atributos || {})) {
      if (v == null || v === false) continue;
      if (k === "texto") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const x of hijos) if (x != null) e.append(x);
    return e;
  }

  // El motivo, sin tecnicismos, para quien llama.
  function motivoDe(e) {
    const n = e && e.name;
    if (n === "NotAllowedError" || n === "SecurityError") return "No diste permiso para usar la cámara en esta página.";
    if (n === "NotFoundError" || n === "OverconstrainedError") return "Este aparato no tiene una cámara que se pueda abrir aquí.";
    if (n === "NotReadableError") return "La cámara está ocupada por otra aplicación.";
    return "No se pudo abrir la cámara dentro de la página.";
  }

  function abrir(opciones) {
    const op = opciones || {};
    return new Promise((resolver) => {
      if (!disponible()) { resolver({ sin_camara: true, motivo: "Este navegador no deja usar la cámara dentro de la página." }); return; }

      const previoFoco = document.activeElement;
      let stream = null, termino = false, revisando = false, blob = null, urlFoto = null;
      let frente = true, camaras = 0;

      // --- la pantalla
      const video = h("video", { class: "cam-foto-video", playsinline: true, muted: true, autoplay: true, "aria-hidden": "true" });
      video.muted = true;
      const marco = h("div", { class: "cam-foto-marco", "aria-hidden": "true" }, h("span", { class: "cam-foto-cara" }));
      const estadoEl = h("p", { class: "cam-foto-estado", role: "status", "aria-live": "polite", texto: "Abriendo la cámara…" });
      const botonCerrar = h("button", { type: "button", class: "cam-foto-cerrar", "aria-label": "Cerrar la cámara sin tomar la foto", title: "Cerrar", onclick: () => cerrar({ cancelado: true }) }, "✕");
      const disparador = h("button", { type: "button", class: "cam-foto-disparador", "aria-label": "Tomar la foto", title: "Tomar la foto", disabled: true, onclick: tomar }, h("span", { class: "cam-foto-disparador-aro", "aria-hidden": "true" }));
      const botonCambiar = h("button", { type: "button", class: "cam-foto-aux", hidden: true, onclick: cambiar, texto: "🔄 Cambiar de cámara" });
      const arriba = h("div", { class: "cam-foto-arriba" },
        h("div", {}, h("strong", { id: "cam-foto-titulo", texto: op.titulo || "Foto tamaño pasaporte" }), estadoEl),
        botonCerrar);
      const vivo = h("div", { class: "cam-foto-vivo" }, video, marco);
      const abajo = h("div", { class: "cam-foto-abajo" }, botonCambiar, disparador);

      // --- la revisión
      const imagenEl = h("img", { class: "cam-foto-foto", alt: "La foto que tomaste" });
      const revisionEl = h("div", { class: "cam-foto-revision", hidden: true },
        h("div", { class: "cam-foto-arriba" }, h("div", {}, h("strong", { texto: "¿Quedó bien la foto?" }),
          h("span", { class: "cam-foto-sub", texto: "De frente, con la cara completa, buena luz y sin lentes oscuros ni gorra." }))),
        imagenEl,
        h("div", { class: "cam-foto-abajo" },
          h("button", { type: "button", class: "cam-foto-boton cam-foto-boton-claro", "data-accion": "repetir", onclick: repetir }, "Repetir la foto"),
          h("button", { type: "button", class: "cam-foto-boton cam-foto-boton-verde", "data-accion": "usar", onclick: usar }, "Usar esta foto")));

      const raizEl = h("div", { class: "cam-foto", role: "dialog", "aria-modal": "true", "aria-labelledby": "cam-foto-titulo", "data-listo": "no" }, arriba, vivo, abajo, revisionEl);
      document.body.append(raizEl);
      document.body.classList.add("cam-foto-abierta");
      raizEl.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") { ev.preventDefault(); cerrar({ cancelado: true }); return; }
        // El foco no se sale de la ventanita.
        if (ev.key === "Tab") {
          const xs = [...raizEl.querySelectorAll("button")].filter((b) => !b.disabled && b.offsetParent !== null);
          if (!xs.length) return;
          const i = xs.indexOf(document.activeElement);
          if (ev.shiftKey && i <= 0) { ev.preventDefault(); xs[xs.length - 1].focus(); }
          else if (!ev.shiftKey && i === xs.length - 1) { ev.preventDefault(); xs[0].focus(); }
        }
      });
      botonCerrar.focus();

      // El marco cae encima de la parte de la pantalla donde de verdad se ve el video.
      function acomodar() {
        const caja = vivo.getBoundingClientRect();
        const vw = video.videoWidth, vh = video.videoHeight;
        if (!vw || !vh || !caja.width) return;
        const esc = Math.min(caja.width / vw, caja.height / vh), ancho = vw * esc, alto = vh * esc;
        const ox = (caja.width - ancho) / 2, oy = (caja.height - alto) / 2;
        const r = recorte(vw, vh), s = marco.style;
        s.left = ox + r.x * ancho + "px"; s.top = oy + r.y * alto + "px"; s.width = r.w * ancho + "px"; s.height = r.h * alto + "px";
      }

      function tomar() {
        const vw = video.videoWidth, vh = video.videoHeight;
        if (!vw || !vh || termino) return;
        const r = recorte(vw, vh);
        const sx = Math.round(r.x * vw), sy = Math.round(r.y * vh), sw = Math.max(1, Math.round(r.w * vw)), sh = Math.max(1, Math.round(r.h * vh));
        const esc = Math.min(1, LADO_FOTO / Math.max(sw, sh));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(sw * esc)); c.height = Math.max(1, Math.round(sh * esc));
        // La vista previa de adelante es un espejo; la foto se guarda derecha, como la ven los demás.
        c.getContext("2d").drawImage(video, sx, sy, sw, sh, 0, 0, c.width, c.height);
        c.toBlob((b) => {
          if (!b || termino) return;
          blob = b;
          if (urlFoto) URL.revokeObjectURL(urlFoto);
          urlFoto = URL.createObjectURL(b);
          imagenEl.src = urlFoto;
          revisando = true;
          revisionEl.hidden = false; vivo.hidden = true; abajo.hidden = true; arriba.hidden = true;
          raizEl.dataset.revisando = "si";
          revisionEl.querySelector('[data-accion="usar"]').focus();
        }, "image/jpeg", 0.9);
      }

      function repetir() {
        revisando = false; blob = null; imagenEl.removeAttribute("src");
        revisionEl.hidden = true; vivo.hidden = false; abajo.hidden = false; arriba.hidden = false;
        raizEl.dataset.revisando = "no";
        acomodar();
        disparador.focus();
      }

      function usar() {
        if (!blob) return;
        const archivo = new File([blob], "foto-camara.jpg", { type: "image/jpeg", lastModified: Date.now() });
        cerrar({ archivo });
      }

      function apagar() { if (stream) for (const p of stream.getTracks()) p.stop(); stream = null; }

      function cerrar(resultado) {
        if (termino) return;
        termino = true;
        raiz.removeEventListener("resize", acomodar);
        apagar();   // la cámara se apaga: no queda encendida ni gasta batería
        video.srcObject = null;
        if (urlFoto) URL.revokeObjectURL(urlFoto);
        raizEl.remove();
        document.body.classList.remove("cam-foto-abierta");
        if (previoFoco && previoFoco.focus && document.contains(previoFoco)) previoFoco.focus();
        resolver(resultado);
      }

      async function encender() {
        disparador.disabled = true; raizEl.dataset.listo = "no";
        apagar();
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: frente ? "user" : "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
        if (termino) { for (const p of s.getTracks()) p.stop(); return; }
        stream = s;
        video.srcObject = s;
        // Espejo solo en la vista previa de la cámara de adelante (como un espejo de verdad).
        const pista = s.getVideoTracks()[0];
        const lado = pista && pista.getSettings ? pista.getSettings().facingMode : "";
        video.classList.toggle("cam-foto-espejo", lado ? lado === "user" : frente);
        try { await video.play(); } catch (e) { /* el navegador a veces ya la arrancó */ }
        const listo = () => {
          acomodar(); disparador.disabled = false; raizEl.dataset.listo = "si";
          estadoEl.textContent = "Acomoda la cara dentro del óvalo y toca el botón redondo.";
        };
        if (video.videoWidth) listo(); else video.addEventListener("loadedmetadata", listo, { once: true });
      }

      async function cambiar() {
        frente = !frente;
        estadoEl.textContent = "Cambiando de cámara…";
        try { await encender(); } catch (e) { frente = !frente; try { await encender(); } catch (e2) { cerrar({ sin_camara: true, motivo: motivoDe(e2) }); } }
      }

      raiz.addEventListener("resize", acomodar);
      video.addEventListener("resize", acomodar);

      encender().then(async () => {
        // ¿Hay más de una cámara? (Los nombres solo se saben con permiso, por eso se pregunta después.)
        try { camaras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput").length; } catch (e) { camaras = 0; }
        botonCambiar.hidden = camaras < 2;
      }).catch((e) => cerrar({ sin_camara: true, motivo: motivoDe(e) }));
    });
  }

  raiz.CamaraFoto = { disponible, abrir, recorte };
})(typeof self !== "undefined" ? self : this);

/*! rev bfb5bbb0d2d82f9f */
