// Edge Function: metropolitano-materiales-usuario
//
// Crea la cuenta de quien ayuda con los materiales del Metropolitano 2026
// (metropolitano-materiales.html) y lo agrega a la lista de ayudantes. Pedido
// del dueño (18/12/2026): «hacer usuarios para que puedan llevar el control
// del check list», con un botón en la misma página.
//
// QUIÉN LA LLAMA: quien coordina el Metropolitano (o administración), con su
// sesión. El permiso se pregunta con metropolitano_materiales_equipo() por
// PostgREST con el JWT de quien llama, así que pasa por
// `antes_de_cada_pedido()` (la verificación en dos pasos) antes de usar la
// clave de servicio para nada. La persona entra a la lista con
// metropolitano_materiales_ayudante_agregar(), también con la sesión de quien
// llama: la bitácora anota quién la agregó.
//
// DOS COSAS:
//   · { accion: "crear", nombre }: una cuenta SIN correo, con un usuario del
//     dominio sin buzón (nombre.apellido@alumno.ajedrez-integral.com, con el
//     desempate de usuarioLibre) y una contraseña provisional
//     («torre-alfil-4821») que se devuelve UNA vez para que quien coordina se
//     la dé a la persona. Al entrar, el sitio le pide cambiarla. Si no se
//     puede agregar a la lista, la cuenta se borra: no queda una cuenta suelta.
//   · { accion: "clave", persona_id }: una contraseña provisional nueva, para
//     quien la olvidó. SOLO a un ayudante con usuario sin correo, que no sea
//     del equipo ni administre: una cuenta con correo propio recupera la suya
//     sola, y la de alguien del equipo no la cambia otro.
//
// La cuenta queda de rol «alumno» (el que pone la base a toda cuenta nueva):
// no ve nada de la Academia, y la página de materiales está en
// FUERA_DE_LA_ACADEMIA de js/acceso-vigente.js. Qué puede hacer adentro lo
// decide la base (interno.metropolitano_materiales_ayuda()).
//
// Ver «Los ayudantes de los materiales» en docs/decisiones/cuentas-y-formularios.md.

import { createClient } from "npm:@supabase/supabase-js@2";
import { contrasenaProvisional, crearConContrasena, esCorreoInterno, usuarioLibre } from "./usuario-alumno.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE_URL = "https://ajedrez-integral.com";

const corsHeaders = {
  "Access-Control-Allow-Origin": SITE_URL,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

const soloUsuario = (email: string) => email.split("@")[0];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "Falta token de autorización" }, 401);
  const callerClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: userData, error: userError } = await callerClient.auth.getUser(jwt);
  if (userError || !userData?.user) return json({ error: "Token inválido" }, 401);

  // Por PostgREST con el JWT de quien llama: pasa por la verificación en dos pasos.
  const { data: yo, error: yoError } = await callerClient.rpc("metropolitano_materiales_equipo");
  if (yoError) return json({ error: yoError.message }, 403);
  if (!yo || yo.coordina !== true) return json({ error: "Solo quien coordina el Metropolitano crea usuarios de los materiales" }, 403);

  let body: { accion?: string; nombre?: string; persona_id?: string };
  try { body = await req.json(); } catch { return json({ error: "Cuerpo JSON inválido" }, 400); }
  const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  if (body.accion === "crear") {
    const nombre = String(body.nombre || "").replace(/\s+/g, " ").trim();
    if (nombre.length < 3 || nombre.length > 100 || nombre.split(" ").length < 2) {
      return json({ error: "Escribe el nombre y el apellido de la persona" }, 400);
    }
    const tomado = async (correo: string) => {
      const { data } = await adminClient.from("profiles").select("id").ilike("email", correo).maybeSingle();
      return !!data;
    };
    const usuario = await usuarioLibre(nombre, tomado);
    if (!usuario) return json({ error: "No se pudo armar un usuario con ese nombre: escríbelo con letras" }, 400);
    const clave = contrasenaProvisional();
    const creada = await crearConContrasena(adminClient, usuario, clave, nombre, true);
    if (creada.error || !creada.user) return json({ error: "No se pudo crear la cuenta: " + (creada.error ?? "") }, 400);
    await adminClient.from("profiles").update({ full_name: nombre }).eq("id", creada.user.id);

    const { error: agregarError } = await callerClient.rpc("metropolitano_materiales_ayudante_agregar", { p_persona: creada.user.id });
    if (agregarError) {
      await adminClient.auth.admin.deleteUser(creada.user.id);
      return json({ error: "No se pudo agregar a los materiales: " + agregarError.message }, 400);
    }
    return json({ ok: true, nombre, usuario: soloUsuario(usuario), clave });
  }

  if (body.accion === "clave") {
    const persona = String(body.persona_id || "");
    if (!/^[0-9a-f-]{36}$/i.test(persona)) return json({ error: "Falta a quién" }, 400);
    const [{ data: ayudante }, { data: equipo }, { data: perfil }] = await Promise.all([
      adminClient.from("metropolitano_materiales_ayudantes").select("persona_id").eq("persona_id", persona).maybeSingle(),
      adminClient.from("metropolitano_equipo").select("persona_id").eq("persona_id", persona).maybeSingle(),
      adminClient.from("profiles").select("email, full_name, is_admin").eq("id", persona).maybeSingle(),
    ]);
    if (!ayudante || !perfil) return json({ error: "Esa persona no es ayudante de los materiales" }, 400);
    if (equipo || perfil.is_admin || !esCorreoInterno(perfil.email)) {
      return json({ error: "Esa cuenta tiene su propio correo o es del equipo: la contraseña la recupera ella con «¿Olvidaste tu contraseña?»" }, 400);
    }
    const clave = contrasenaProvisional();
    const { error } = await adminClient.auth.admin.updateUserById(persona, { password: clave, user_metadata: { contrasena_provisional: true } });
    if (error) return json({ error: "No se pudo cambiar la contraseña: " + error.message }, 500);
    return json({ ok: true, nombre: perfil.full_name, usuario: soloUsuario(perfil.email), clave });
  }

  return json({ error: "No sé qué hacer con eso" }, 400);
});
