/* El código de metropolitano-dispositivo.html: vincular un celular de la
 * organización del Metropolitano 2026 con su cuenta.
 *
 * Administración toca «Vincular» en «Celulares de la organización» y la
 * computadora muestra un QR con metropolitano-dispositivo.html#v=<código>
 * (64 símbolos, 15 minutos, una sola vez). El celular lo escanea desde esta
 * página —con el lector del navegador (js/metropolitano-lector-qr.js)— o
 * lo abre directamente con la cámara del celular. La Edge Function metropolitano-dispositivos lo canjea:
 * borra las sesiones viejas de esa cuenta y devuelve el token_hash de un
 * enlace de ingreso, que aquí se canjea con verifyOtp. Así nadie escribe ni
 * conoce una contraseña.
 *
 * Instalada como app (manifest-metropolitano-celular.json), arranca aquí: al
 * abrirla, el celular vuelve aquí y de aquí a su página. Ya vinculado, esta
 * página ofrece instalarla, el paso antes de fijarla.
 *
 * Con el QR de una PERSONA (un usuario del portón) no hay nada que instalar ni
 * fijar aquí: se le saluda por su nombre y sigue derecho a su página.
 *
 * Ver «Los celulares de la organización» en docs/decisiones/cuentas-y-formularios.md.
 */
window.MetroVincular = (function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const D = window.MetroDispositivo;
  let camara = null;
  let ocupado = false;
  let instalacion = null;   // el aviso de Chrome para instalar, guardado para el botón
  const comoApp = () => !!(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);

  // El botón propio, cada vez que Chrome deja instalar: el de js/pwa.js sale una sola vez,
  // y aquí instalarla es un paso de la puesta a punto, no una sugerencia.
  window.addEventListener("beforeinstallprompt", (ev) => {
    ev.preventDefault();
    instalacion = ev;
    $("instalar-boton").classList.remove("hidden");
  });
  window.addEventListener("appinstalled", () => {
    instalacion = null;
    $("instalar-boton").classList.add("hidden");
    $("instalar-estado").textContent = "✓ Instalada. Ábrela desde el ícono «Celular Metropolitano» y fíjala.";
  });
  $("instalar-boton").addEventListener("click", async () => {
    if (!instalacion) return;
    const ev = instalacion;
    instalacion = null;
    $("instalar-boton").classList.add("hidden");
    ev.prompt();
    try { await ev.userChoice; } catch (e) { /* lo cerró */ }
  });

  const codigoDe = (texto) => {
    const m = /[#&]v=([0-9a-f]{64})\b/i.exec(String(texto || ""));
    return m ? m[1].toLowerCase() : null;
  };

  function mostrar(id) {
    ["cargando", "vincular", "listo"].forEach((x) => $(x).classList.toggle("hidden", x !== id));
  }

  function listo(e, recien) {
    const nombre = D.NOMBRES[e.funcion] || e.funcion;
    if (e.usuario) {
      $("listo-titulo").textContent = (recien ? "✓ Entraste: " : "") + e.nombre;
      $("listo-texto").textContent = e.activo ? "Te llevamos a " + nombre.toLowerCase() + "." : "La organización tiene apagado tu usuario: por ahora no puedes leer ni anotar nada.";
      $("ir").href = D.PAGINAS[e.funcion];
      $("ir").textContent = "Ir a " + nombre.toLowerCase();
      $("instalar").classList.add("hidden");
      mostrar("listo");
      if (e.activo) setTimeout(() => location.replace(D.PAGINAS[e.funcion]), recien ? 1500 : 300);
      return;
    }
    $("listo-titulo").textContent = (recien ? "✓ Vinculado: " : "") + "Celular " + String(e.numero).padStart(2, "0") + " · " + nombre;
    $("listo-texto").textContent = e.activo
      ? "Este celular solo puede usar " + nombre.toLowerCase() + "." + (comoApp() ? " Te llevamos ahí." : "")
      : "La organización lo tiene apagado: por ahora no puede leer ni anotar nada.";
    $("ir").href = D.PAGINAS[e.funcion];
    $("ir").textContent = "Ir a " + nombre.toLowerCase();
    // En el navegador, antes de ir a su página se instala como app (y se fija); ya
    // abierta como app, sigue derecho a su página.
    const app = comoApp();
    $("instalar").classList.toggle("hidden", app || !e.activo);
    mostrar("listo");
    if (e.activo && app) setTimeout(() => location.replace(D.PAGINAS[e.funcion]), recien ? 1500 : 300);
  }

  async function vincular(codigo) {
    if (ocupado) return;
    ocupado = true;
    apagarCamara();
    $("estado").textContent = "Vinculando…";
    try {
      const r = await fetch(window.SUPABASE_URL + "/functions/v1/metropolitano-dispositivos", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: window.SUPABASE_ANON_KEY, Authorization: "Bearer " + window.SUPABASE_ANON_KEY },
        body: JSON.stringify({ accion: "vincular", codigo }),
      });
      const res = await r.json().catch(() => ({}));
      if (!r.ok || !res.ok || !res.token_hash) throw new Error(res.error || "No se pudo vincular.");
      // La sesión anterior de este navegador (si había) se cierra solo aquí.
      await window.sb.auth.signOut({ scope: "local" }).catch(() => {});
      const { error } = await window.sb.auth.verifyOtp({ token_hash: res.token_hash, type: "magiclink" });
      if (error) throw new Error("No se pudo abrir la sesión del celular: " + error.message);
      history.replaceState(null, "", location.pathname);
      $("estado").textContent = "";
      const e = await D.consultar();
      if (!e) throw new Error("La cuenta quedó abierta, pero la base no la reconoce como un celular. Pide otro código.");
      listo(e, true);
    } catch (e) {
      history.replaceState(null, "", location.pathname);
      $("estado").textContent = "";
      mostrar("vincular");
      window.Avisos.avisar((e && e.message) || "No se pudo vincular.", { tipo: "error" });
    } finally {
      ocupado = false;
    }
  }

  function apagarCamara() {
    if (camara) camara.apagar();
    camara = null;
    $("camara").classList.add("hidden");
    $("escanear").setAttribute("aria-expanded", "false");
    $("escanear").lastChild.textContent = " Escanear el código";
  }

  function leido(texto) {
    const c = codigoDe(texto);
    if (c) { vincular(c); return true; }
    window.Avisos.avisar("Ese no es un código de vinculación: en «Celulares de la organización», toca «Vincular» en este celular.", { tipo: "info" });
    return false;
  }

  $("escanear").addEventListener("click", async () => {
    if (camara) { apagarCamara(); return; }
    $("camara").classList.remove("hidden");
    const c = await window.MetroLectorQr.camara($("video"), (texto) => {
      if (!codigoDe(texto)) return false;
      leido(texto);
      return true;
    });
    if (c.error) {
      $("camara").classList.add("hidden");
      window.Avisos.avisar(c.error === "sin-lector"
        ? "Este navegador no lee códigos QR. Abre esta página en Chrome, o escanea el código con la cámara del celular."
        : "No se pudo abrir la cámara: revisa el permiso de la cámara para esta página.", { tipo: "error" });
      return;
    }
    if (!c.apagar) return;
    if ($("camara").classList.contains("hidden")) { c.apagar(); return; }
    camara = c;
    $("escanear").setAttribute("aria-expanded", "true");
    $("escanear").lastChild.textContent = " Apagar la cámara";
  });

  async function iniciar() {
    const codigo = codigoDe(location.hash);
    const { data } = await window.sb.auth.getSession();
    const sesion = data && data.session;
    let e = null;
    if (sesion) e = await D.consultar();
    if (codigo) {
      // Con otra cuenta abierta (no la de un celular), se pregunta antes de cerrarla.
      // La cuenta vieja de un celular (su vínculo ya no vale: se generó otro
      // código o se desvinculó) no es «otra persona»: se vincula de nuevo sin preguntar.
      const vieja = sesion && /^met-celular-/.test(sesion.user.email || "");
      if (sesion && e === null && !vieja) {
        const si = await window.Avisos.confirmar("Este navegador tiene abierta la cuenta de " + (sesion.user.email || "otra persona") + ". Si lo vinculas como celular de la organización, esa sesión se cierra aquí.", { aceptar: "Vincular como celular", cancelar: "No vincular" });
        if (!si) { history.replaceState(null, "", location.pathname); mostrar("vincular"); return; }
      }
      vincular(codigo);
      return;
    }
    if (e) { listo(e, false); return; }
    mostrar("vincular");
    if (sesion && e === null) {
      $("otra-cuenta").textContent = "Este navegador tiene abierta la cuenta de " + (sesion.user.email || "otra persona") + ", que no es la de un celular de la organización. Al vincularlo, esa sesión se cierra aquí.";
      $("otra-cuenta").classList.remove("hidden");
    }
  }
  iniciar();

  return { leido };
})();

/*! rev bfb5bbb0d2d82f9f */
