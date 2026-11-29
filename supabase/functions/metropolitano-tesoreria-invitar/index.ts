// Edge Function: metropolitano-tesoreria-invitar
//
// Le da acceso a la página de tesorería del Metropolitano 2026
// (metropolitano-tesoreria.html) a un correo, tenga o no cuenta, y le manda la
// invitación para entrar directo. Pedido del dueño (28/11/2026): «que pueda
// agregar correos sin cuentas, que le llegue una invitación al correo para
// ingresar directo».
//
// QUIÉN LA LLAMA: quien administra, con su sesión. El permiso se pregunta con
// `soy_admin()` por PostgREST con el JWT de quien llama, así que pasa por
// `antes_de_cada_pedido()` (la verificación en dos pasos) antes de usar la
// clave de servicio para nada. La persona se agrega a la lista con
// `metropolitano_tesoreria_agregar()`, también con la sesión de quien llama:
// la bitácora anota quién la agregó.
//
// SI NO TIENE CUENTA se le crea, confirmada y con una contraseña provisional
// («torre-alfil-4821», como el correo de bienvenida de la Academia), y la
// invitación trae su usuario (el correo), esa contraseña y el botón a la
// página. No es un enlace mágico, a propósito: esos se usan una vez, se vencen
// y los filtros de correo los abren antes que la persona (ver la cabecera de
// reenviar-acceso). Al entrar, el login la pasa por bienvenida.html a cambiar
// la contraseña y la devuelve a la tesorería (el `next`). Si ya tenía cuenta
// pero nunca entró (sigue con la contraseña provisional), se le pone una nueva
// y se le vuelve a mandar; si ya tiene la suya, la invitación solo trae el
// botón.
//
// La cuenta queda de rol «alumno» (el que pone la base a toda cuenta nueva):
// no ve nada de la Academia que no tenga, y la página de tesorería está en
// FUERA_DE_LA_ACADEMIA de js/acceso-vigente.js (su acceso lo decide su tabla,
// no el paquete).
//
// Ver «La página de tesorería» en docs/decisiones/cuentas-y-formularios.md.

import { createClient } from "npm:@supabase/supabase-js@2";
import { contrasenaProvisional, esCorreoInterno, sinContrasenaPropia } from "./usuario-alumno.ts";
import { envioFallido, motivoNoLlego } from "./envio-resend.ts";
import { cabeceraCorreo } from "./marca-correo.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE_URL = "https://ajedrez-integral.com";
const PAGINA = `${SITE_URL}/metropolitano-tesoreria.html`;

const corsHeaders = {
  "Access-Control-Allow-Origin": SITE_URL,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "Falta token de autorización" }, 401);
  const callerClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: userData, error: userError } = await callerClient.auth.getUser(jwt);
  if (userError || !userData?.user) return json({ error: "Token inválido" }, 401);

  // Por PostgREST con el JWT de quien llama: pasa por la verificación en dos pasos.
  const { data: admin, error: adminError } = await callerClient.rpc("soy_admin");
  if (adminError) return json({ error: adminError.message }, 403);
  if (admin !== true) return json({ error: "Solo administración agrega a alguien a tesorería" }, 403);

  let body: { correo?: string; nombre?: string };
  try { body = await req.json(); } catch { return json({ error: "Cuerpo JSON inválido" }, 400); }
  const correo = String(body.correo || "").trim().toLowerCase();
  const nombre = String(body.nombre || "").trim().slice(0, 100);
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(correo)) return json({ error: "Revisa el correo" }, 400);
  if (esCorreoInterno(correo)) return json({ error: "Ese es un usuario de la Academia, no un correo: la invitación necesita un correo de verdad" }, 400);

  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return json({ error: "Falta configurar el correo (RESEND_API_KEY)" }, 500);

  const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { data: perfil } = await adminClient.from("profiles").select("id, full_name, is_admin").ilike("email", correo).maybeSingle();

  let clave: string | null = null;
  let nueva = false;
  let quien = nombre || (perfil?.full_name ?? "");
  if (!perfil) {
    clave = contrasenaProvisional();
    const { data: creada, error: crearError } = await adminClient.auth.admin.createUser({
      email: correo, password: clave, email_confirm: true,
      user_metadata: { full_name: nombre || null, contrasena_provisional: true },
    });
    if (crearError || !creada?.user) return json({ error: "No se pudo crear la cuenta: " + (crearError?.message ?? "") }, 400);
    nueva = true;
    if (nombre) await adminClient.from("profiles").update({ full_name: nombre }).eq("id", creada.user.id);
  } else if (!perfil.is_admin) {
    // Ya tenía cuenta: si nunca entró, se le pone otra contraseña provisional y se le manda.
    const { data: cuenta } = await adminClient.auth.admin.getUserById(perfil.id);
    if (cuenta?.user && sinContrasenaPropia(cuenta.user)) {
      clave = contrasenaProvisional();
      const { error: e } = await adminClient.auth.admin.updateUserById(perfil.id, { password: clave, email_confirm: true, user_metadata: { contrasena_provisional: true } });
      if (e) return json({ error: "No se pudo poner la contraseña provisional: " + e.message }, 500);
    }
  }

  // A la lista, con la sesión de quien llama (la bitácora anota quién la agregó).
  const { error: agregarError } = await callerClient.rpc("metropolitano_tesoreria_agregar", { p_correo: correo });
  if (agregarError) {
    if (nueva) {
      const { data: c } = await adminClient.from("profiles").select("id").ilike("email", correo).maybeSingle();
      if (c) await adminClient.auth.admin.deleteUser(c.id);
    }
    return json({ error: "No se pudo agregar a tesorería: " + agregarError.message }, 400);
  }

  const enviado = await mandar(apiKey, correo, quien, clave);
  if (!enviado.ok) return json({ ok: true, nueva, correo_enviado: false, error_correo: "El correo no se pudo mandar" });
  const fallo = await envioFallido(apiKey, enviado.id);
  if (fallo) return json({ ok: true, nueva, correo_enviado: false, error_correo: motivoNoLlego(fallo, correo) });
  return json({ ok: true, nueva, correo_enviado: true, con_contrasena: clave !== null });
});

async function mandar(apiKey: string, correo: string, nombre: string, clave: string | null): Promise<{ ok: boolean; id: string | null }> {
  const saludo = nombre ? "Hola, " + nombre.split(/\s+/)[0] : "Hola";
  const datos = clave
    ? `<p style="margin:0 0 8px">Te creamos una cuenta en Ajedrez Integral para entrar:</p>
       <table role="presentation" style="border-collapse:collapse;font-size:15px;margin:0 0 14px">
         <tr><td style="padding:2px 12px 2px 0;color:#486581">Usuario</td><td style="padding:2px 0;font-weight:bold">${esc(correo)}</td></tr>
         <tr><td style="padding:2px 12px 2px 0;color:#486581">Contraseña provisional</td><td style="padding:2px 0;font-weight:bold;font-family:monospace">${esc(clave)}</td></tr>
       </table>
       <p style="margin:0 0 14px">Al entrar te pide cambiarla por una tuya, y después te lleva a la tesorería.</p>`
    : `<p style="margin:0 0 14px">Entra con tu cuenta de Ajedrez Integral de siempre (${esc(correo)}). Si no recuerdas la contraseña, en la página de entrada toca «¿Olvidaste tu contraseña?».</p>`;
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#f0f4f8;font-family:Arial,Helvetica,sans-serif;color:#243b53">
  <table role="presentation" width="100%" style="border-collapse:collapse"><tr><td style="padding:20px 12px">
  <table role="presentation" style="max-width:600px;width:100%;margin:0 auto;border-collapse:collapse;background:#ffffff;border-radius:12px;overflow:hidden">
    ${cabeceraCorreo(null, "Tesorería del Metropolitano 2026")}
    <tr><td style="padding:22px 24px;font-size:15px;line-height:1.5">
      <p style="margin:0 0 12px">${esc(saludo)}:</p>
      <p style="margin:0 0 12px">La organización del Torneo Internacional Metropolitano 2026 te dio acceso a la página de <strong>tesorería</strong>: los pagos de las inscripciones con el comprobante, el monto, el método, la fecha y la hora del depósito y la información de cada persona, para revisarlos contra el estado de cuenta y descargarlos.</p>
      ${datos}
      <p style="margin:0 0 16px"><a href="${PAGINA}" style="display:inline-block;background:#102a43;color:#ffffff;font-weight:bold;text-decoration:none;padding:12px 18px;border-radius:8px">Entrar a la tesorería</a></p>
      <p style="margin:0;font-size:13px;color:#486581">Si el botón no abre, copia esta dirección en el navegador: ${PAGINA}</p>
    </td></tr>
  </table></td></tr></table></body></html>`;
  const texto = saludo + ":\n\nLa organización del Torneo Internacional Metropolitano 2026 te dio acceso a la página de tesorería: los pagos de las inscripciones, para revisarlos y descargarlos.\n\n"
    + (clave ? "Usuario: " + correo + "\nContraseña provisional: " + clave + "\nAl entrar te pide cambiarla por una tuya.\n\n" : "Entra con tu cuenta de Ajedrez Integral de siempre (" + correo + ").\n\n")
    + "Entrar a la tesorería: " + PAGINA + "\n";
  try {
    const from = Deno.env.get("RESEND_FROM") || "Ajedrez Integral <informes@ajedrez-integral.com>";
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [correo], subject: "Tu acceso a la tesorería del Metropolitano 2026", html, text: texto }),
    });
    const r = await res.json().catch(() => ({}));
    return { ok: res.ok, id: (r && r.id) || null };
  } catch (e) {
    console.error("metropolitano-tesoreria-invitar: no salió el correo", e);
    return { ok: false, id: null };
  }
}
