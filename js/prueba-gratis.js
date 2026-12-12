/**
 * Ajedrez Integral — la prueba gratis de 5 días (prueba-gratis.html).
 *
 * Tiene dos altas, las dos con la misma duración (la base pone el vencimiento):
 *
 *  - Autoservicio (todo el mundo): la persona escribe su nombre y una
 *    contraseña, marca los Términos y la Política, y la Edge Function
 *    `prueba-autoservicio` le abre la cuenta sola. Al crearla enseña el
 *    usuario y la contraseña y un botón para entrar. Sin WhatsApp ni trámites.
 *  - Administración (lo pregunta `soy_admin()`): quien administra ve además el
 *    formulario de «Crear una prueba», para quien la pidió por WhatsApp. La
 *    Edge Function `prueba-gratis` —que solo acepta a quien administra— la crea
 *    y al final enseña un botón que abre el WhatsApp de la persona con su
 *    acceso ya escrito.
 *
 * Quien administra ve la cara de administración en lugar de la pública. Si
 * alguien fuerza la cara desde la consola, las funciones igual lo rechazan.
 *
 * Ver «La prueba gratis de 5 días» en docs/decisiones/cobros-acceso-y-tienda.md.
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const form = $("prueba-form");
  if (!form) return;
  const errorP = $("prueba-error");
  const boton = $("prueba-enviar");
  const TEXTO_BOTON = boton.textContent;
  const SITIO = "https://ajedrez-integral.com/";

  /* Una contraseña que se pueda dictar y escribir en un celular: dos
     palabras de ajedrez y dos cifras, sin letras que se confundan. */
  const PALABRAS = ["torre", "alfil", "rey", "dama", "peon", "caballo", "jaque", "enroque", "tablero", "gambito", "tabla", "casilla"];
  function azar(n) {
    const a = new Uint32Array(1);
    window.crypto.getRandomValues(a);
    return a[0] % n;
  }
  function claveNueva() {
    let c = "";
    while (c.length < 10) c = PALABRAS[azar(PALABRAS.length)] + PALABRAS[azar(PALABRAS.length)];
    return c + String(10 + azar(90));
  }

  function error(texto, campo) {
    errorP.textContent = texto;
    errorP.classList.remove("hidden");
    if (campo) {
      campo.setAttribute("aria-invalid", "true");
      campo.focus();
    }
  }

  function fechaHora(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleString("es-CR", {
      timeZone: "America/Costa_Rica", weekday: "long", day: "numeric", month: "long",
      hour: "numeric", minute: "2-digit",
    });
  }

  /** wa.me de la persona. 8 cifras es un número de Costa Rica; sin número,
   *  WhatsApp deja elegir el chat. */
  function waDe(telefono, texto) {
    const d = String(telefono || "").replace(/\D/g, "");
    const num = d.length === 8 ? "506" + d : d.length >= 10 ? d : "";
    return "https://wa.me/" + num + "?text=" + encodeURIComponent(texto);
  }

  function mensaje(nombre, usuario, clave, vence) {
    const primero = nombre.split(" ")[0];
    return `Hola ${primero}, ya tienes tu prueba gratis de 5 días de la Academia de Ajedrez Integral.\n\n` +
      `Entra en ${SITIO}login.html\n` +
      `Usuario: ${usuario}\n` +
      `Contraseña: ${clave}\n\n` +
      `Tu prueba dura hasta el ${fechaHora(vence)}. Anota el usuario y la contraseña: la cuenta no tiene correo.\n\n` +
      `Al usar la cuenta aceptas los Términos (${SITIO}terminos.html#prueba) y la Política de privacidad (${SITIO}privacidad.html).`;
  }

  /* El alta de autoservicio: la abre quien quiera, sola (Edge Function
     prueba-autoservicio). Al crearla enseña el usuario, la contraseña y un
     botón que entra con ellas. */
  const auto = $("auto-form");
  if (auto) {
    const autoNombre = $("auto-nombre");
    const autoClave = $("auto-clave");
    const autoAcepto = $("auto-acepto");
    const autoError = $("auto-error");
    const autoBoton = $("auto-enviar");
    const TEXTO_AUTO = autoBoton.textContent;
    let creada = null;

    const errorAuto = (texto, campo) => {
      autoError.textContent = texto;
      autoError.classList.remove("hidden");
      if (campo) {
        campo.setAttribute("aria-invalid", "true");
        campo.focus();
      }
    };

    autoClave.value = claveNueva();
    $("auto-otra-clave").addEventListener("click", () => { autoClave.value = claveNueva(); });

    auto.addEventListener("submit", async (e) => {
      e.preventDefault();
      autoError.classList.add("hidden");
      auto.querySelectorAll("[aria-invalid]").forEach((c) => c.removeAttribute("aria-invalid"));

      const nombre = autoNombre.value.replace(/\s+/g, " ").trim();
      const clave = autoClave.value.trim();
      if ((nombre.match(/\p{L}/gu) || []).length < 2) return errorAuto("Escribe tu nombre: con él se arma tu usuario.", autoNombre);
      if (clave.length < 8) return errorAuto("La contraseña tiene que tener al menos 8 caracteres.", autoClave);
      if (clave.length > 72) return errorAuto("La contraseña puede tener hasta 72 caracteres.", autoClave);
      if (!autoAcepto.checked) return errorAuto("Marca que aceptas los Términos y la Política de privacidad.", autoAcepto);

      autoBoton.disabled = true;
      autoBoton.textContent = "Abriendo tu prueba…";
      const legal = window.LegalVersion || {};
      let r = null;
      try {
        const { data, error: err } = await window.sb.functions.invoke("prueba-autoservicio", {
          body: { nombre, contrasena: clave, privacidad_version: legal.PRIVACIDAD, terminos_version: legal.TERMINOS },
        });
        r = data;
        if (err) { try { r = await err.context.json(); } catch (x) { r = null; } }
      } catch (x) { r = null; }
      autoBoton.disabled = false;
      autoBoton.textContent = TEXTO_AUTO;

      if (!r || !r.ok) return errorAuto((r && r.error) || "No se pudo abrir la prueba. Revisa la conexión e intenta de nuevo.");

      creada = { correo: r.correo, clave };
      $("auto-usuario").textContent = r.usuario;
      $("auto-clave-lista").textContent = clave;
      $("auto-vence").textContent = fechaHora(r.vence);
      auto.classList.add("hidden");
      $("auto-lista").classList.remove("hidden");
      $("auto-lista-titulo").focus();
    });

    $("auto-entrar").addEventListener("click", async () => {
      const boton = $("auto-entrar");
      const aviso = $("auto-aviso");
      boton.disabled = true;
      let ok = false;
      try {
        const { error } = await window.sb.auth.signInWithPassword({ email: creada.correo, password: creada.clave });
        ok = !error;
      } catch (x) { ok = false; }
      if (ok) { location.href = "clases.html"; return; }
      boton.disabled = false;
      aviso.textContent = "No pudimos entrar sola. Usa tu usuario y tu contraseña en Inicia sesión.";
      aviso.classList.remove("hidden");
    });
  }

  function limpiar() {
    form.reset();
    $("prueba-clave").value = claveNueva();
    errorP.classList.add("hidden");
    boton.disabled = false;
    boton.textContent = TEXTO_BOTON;
  }

  $("prueba-otra-clave").addEventListener("click", () => { $("prueba-clave").value = claveNueva(); });
  $("prueba-otra").addEventListener("click", () => {
    limpiar();
    $("prueba-lista").classList.add("hidden");
    $("prueba-admin").classList.remove("hidden");
    $("prueba-nombre").focus();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorP.classList.add("hidden");
    form.querySelectorAll("[aria-invalid]").forEach((c) => c.removeAttribute("aria-invalid"));

    const nombreCampo = $("prueba-nombre");
    const claveCampo = $("prueba-clave");
    const nombre = nombreCampo.value.replace(/\s+/g, " ").trim();
    const clave = claveCampo.value.trim();
    const telefono = $("prueba-telefono").value;

    if ((nombre.match(/\p{L}/gu) || []).length < 2) return error("Escribe el nombre: con él se arma el usuario.", nombreCampo);
    if (clave.length < 8) return error("La contraseña tiene que tener al menos 8 caracteres.", claveCampo);
    if (clave.length > 72) return error("La contraseña puede tener hasta 72 caracteres.", claveCampo);
    if (!$("prueba-acepto").checked) return error("Marca que la persona conoce y acepta los Términos y la Política de privacidad.", $("prueba-acepto"));

    boton.disabled = true;
    boton.textContent = "Creando la cuenta…";
    let r = null;
    try {
      const { data: ses } = await window.sb.auth.getSession();
      const token = ses && ses.session && ses.session.access_token;
      const resp = await fetch(window.SUPABASE_URL + "/functions/v1/prueba-gratis", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: window.SUPABASE_ANON_KEY,
          Authorization: "Bearer " + (token || ""),
        },
        body: JSON.stringify({
          nombre,
          contrasena: clave,
          privacidad_version: window.LegalVersion.PRIVACIDAD,
          terminos_version: window.LegalVersion.TERMINOS,
        }),
      });
      r = await resp.json().catch(() => null);
    } catch (_) { r = null; }

    if (!r || !r.ok || !r.usuario) {
      boton.disabled = false;
      boton.textContent = TEXTO_BOTON;
      return error((r && r.error) || "No se pudo crear la prueba. Revisa la conexión e intenta de nuevo.");
    }

    $("prueba-usuario").textContent = r.usuario;
    $("prueba-clave-lista").textContent = clave;
    $("prueba-vence").textContent = fechaHora(r.vence);
    $("prueba-mandar").href = waDe(telefono, mensaje(nombre, r.usuario, clave, r.vence));
    $("prueba-admin").classList.add("hidden");
    $("prueba-lista").classList.remove("hidden");
    $("prueba-lista-titulo").focus();
  });

  /* La cara de administración solo se enseña si la base dice que sí. */
  async function arrancar() {
    const sb = window.sb;
    if (!sb || !sb.auth || typeof sb.rpc !== "function") return;
    const { data: ses } = await sb.auth.getSession();
    if (!ses || !ses.session) return;
    const { data: admin, error: e } = await sb.rpc("soy_admin");
    if (e || admin !== true) return;
    $("prueba-clave").value = claveNueva();
    $("prueba-publico").classList.add("hidden");
    $("prueba-admin").classList.remove("hidden");
    invitados(sb).catch(() => {});
  }

  /* Las cuentas de invitado del Centroamericano: las que la gente se abrió
     sola (Edge Function cuenta-invitado). Quien administra las ve todas por la
     política de pruebas_gratis; el nombre y el usuario salen del perfil. Ver
     «Las cuentas de invitado del Centroamericano» en
     docs/decisiones/cobros-acceso-y-tienda.md. */
  async function invitados(sb) {
    const caja = $("invitados");
    if (!caja) return;
    const filas = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error: e } = await sb.from("pruebas_gratis")
        .select("alumno_id, empieza, vence, profiles(full_name, email)")
        .eq("origen", "centroamericano-2026").order("empieza", { ascending: false })
        .range(desde, desde + 999);
      if (e) throw e;
      filas.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    const ahora = Date.now();
    const abiertas = filas.filter((f) => new Date(f.vence).getTime() > ahora).length;
    $("invitados-resumen").textContent = filas.length
      ? filas.length + (filas.length === 1 ? " cuenta" : " cuentas") + " · " + abiertas + (abiertas === 1 ? " abierta" : " abiertas") + " · " + (filas.length - abiertas) + (filas.length - abiertas === 1 ? " cerrada" : " cerradas")
      : "Todavía nadie se ha abierto una cuenta desde el Centroamericano.";
    const lista = $("invitados-lista");
    lista.replaceChildren();
    filas.forEach((f) => {
      const p = f.profiles || {};
      const abierta = new Date(f.vence).getTime() > ahora;
      const li = document.createElement("li");
      li.className = "py-2 flex flex-wrap items-baseline gap-x-3 gap-y-1";
      const nombre = document.createElement("strong");
      nombre.className = "text-brand-800 dark:text-white";
      nombre.textContent = p.full_name || "(sin nombre)";
      const usuario = document.createElement("span");
      usuario.className = "font-mono text-brand-600 dark:text-brand-300";
      usuario.textContent = String(p.email || "").replace(/@alumno\.ajedrez-integral\.com$/, "");
      const fechas = document.createElement("span");
      fechas.className = "text-brand-600 dark:text-brand-300";
      fechas.textContent = "Se la abrió el " + fechaHora(f.empieza) + " · " + (abierta ? "se cierra" : "se cerró") + " el " + fechaHora(f.vence);
      const estado = document.createElement("span");
      // El estado va escrito, no solo en color.
      estado.className = "text-xs font-bold px-2 py-0.5 rounded-full " + (abierta ? "bg-green-100 text-green-900" : "bg-brand-100 text-brand-800");
      estado.textContent = abierta ? "Abierta" : "Cerrada";
      li.append(nombre, usuario, estado, fechas);
      lista.appendChild(li);
    });
    caja.classList.remove("hidden");
  }
  arrancar().catch(() => {});
})();

/*! rev bfb5bbb0d2d82f9f */
