// Edge Function: metropolitano-dispositivos
//
// Los celulares de la organización del Metropolitano 2026: cada uno con su
// propia cuenta y UNA función (la guarda de dispositivos, la acreditación, el
// portón del parqueo o una cámara: ver metropolitano-camaras). Ver «Los celulares de la organización» en
// docs/decisiones/cuentas-y-formularios.md y la migración metropolitano_dispositivos.
//
// Acciones (POST, JSON):
//   "crear"    { nombre, funcion, numero? }  → { ok, fila }        (administración)
//   "crear"    { nombre, funcion, con_usuario: true }
//              → { ok, fila, usuario, clave }  (administración): una PERSONA que
//              entra desde su propio celular con usuario y contraseña, en vez
//              del código QR. La contraseña se devuelve UNA sola vez.
//   "clave"    { id }  → { ok, usuario, clave }  (administración): contraseña
//              nueva para uno de esos usuarios; la sesión que tenía abierta se
//              cierra.
//   "borrar"   { id }                        → { ok }              (administración)
//   "vincular" { codigo }                    → { ok, token_hash, numero, funcion }
//              (sin sesión: la llama el celular con el código del QR)
//
// QUIÉN DECIDE ES LA BASE. «crear» y «borrar» le preguntan soy_admin() con el
// token de quien llama, así pasa por antes_de_cada_pedido() (la verificación
// en dos pasos). «vincular» no tiene sesión: el código (64 símbolos, 15
// minutos, una sola vez, en la base solo su sha256) lo canjea
// metropolitano_dispositivo_canjear(), que solo puede llamar la clave de
// servicio; esa función borra las sesiones viejas de la cuenta y devuelve su
// correo. Con el correo se arma un enlace de ingreso (generateLink, que no
// manda ningún correo: el dominio no tiene buzón) y se le devuelve al celular
// solo el token_hash, que la página canjea con verifyOtp.
//
// La clave de servicio se usa SOLO para lo que la base no deja hacer desde
// afuera: crear y borrar la cuenta en Auth, ponerle el rol 'arbitro' (así no
// es un alumno de la Academia: el trigger de identidad no deja que nadie se
// cambie el rol), anotarla en metropolitano_dispositivos (sin política de
// escritura) y armar el enlace de ingreso.
//
// LA CUENTA NACE ENTERA O NO NACE: si falla el perfil o la fila, se borra.
//
// verify_jwt en false (por «vincular»); «crear» y «borrar» exigen sesión.

import { createClient } from "npm:@supabase/supabase-js@2";
import { contrasenaProvisional, DOMINIO_ALUMNO, usuarioLibre } from "./usuario-alumno.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE_URL = "https://ajedrez-integral.com";
const COLUMNAS = "id, numero, nombre, usuario, funcion, persona_id, activo, bloqueado, vinculo_vence, vinculado_en, ultimo_uso, aparato, creado_por, creado_en";
const FUNCIONES = ["guarda", "acreditacion", "porton", "camara"];

const corsHeaders = {
  "Access-Control-Allow-Origin": SITE_URL,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function aleatorio(n: number): string {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Cuerpo JSON inválido" }, 400);
  }
  const accion = String(body.accion ?? "");
  const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

  // ------------------------------------------------------------ vincular (sin sesión)
  if (accion === "vincular") {
    const codigo = String(body.codigo ?? "").trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(codigo)) return json({ ok: false, error: "Ese código no es de un celular de la organización." }, 400);
    const { data: canje, error: errCanje } = await adminClient.rpc("metropolitano_dispositivo_canjear", { p_codigo: codigo });
    if (errCanje) return json({ ok: false, error: "No se pudo vincular: " + errCanje.message }, 500);
    if (!canje || !canje.ok) return json({ ok: false, error: (canje && canje.error) || "No se pudo vincular." }, 400);
    const { data: enlace, error: errEnlace } = await adminClient.auth.admin.generateLink({ type: "magiclink", email: canje.correo });
    const tokenHash = enlace?.properties?.hashed_token;
    if (errEnlace || !tokenHash) return json({ ok: false, error: "No se pudo abrir la sesión del celular: " + (errEnlace?.message ?? "sin enlace") }, 500);
    return json({ ok: true, token_hash: tokenHash, numero: canje.numero, funcion: canje.funcion });
  }

  // ------------------------------------------------------------ lo demás: administración
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "Falta token de autorización" }, 401);
  const comoQuienLlama = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await comoQuienLlama.auth.getUser(jwt);
  if (userError || !userData?.user) return json({ error: "Token inválido" }, 401);
  const yo = userData.user.id;
  // Con el token de quien llama: pasa por la verificación en dos pasos.
  const { data: esAdmin, error: errAdmin } = await comoQuienLlama.rpc("soy_admin");
  if (errAdmin) return json({ error: errAdmin.message }, 403);
  if (esAdmin !== true) return json({ error: "Solo administración maneja los celulares de la organización." }, 403);

  if (accion === "crear") {
    const nombre = String(body.nombre ?? "").trim().replace(/\s+/g, " ");
    const funcion = String(body.funcion ?? "");
    const conUsuario = body.con_usuario === true;
    if (conUsuario && nombre.split(" ").length < 2) return json({ error: "Escribe el nombre y el apellido de la persona." }, 400);
    if (nombre.length < 2 || nombre.length > 60) return json({ error: conUsuario ? "Escribe el nombre de la persona (de 2 a 60 letras)." : "Escribe el nombre del celular (de 2 a 60 letras)." }, 400);
    if (!FUNCIONES.includes(funcion)) return json({ error: "Elige qué hace el celular." }, 400);

    const { data: hay, error: errHay } = await adminClient.from("metropolitano_dispositivos").select("numero");
    if (errHay) return json({ error: errHay.message }, 500);
    const usados = new Set((hay ?? []).map((x: { numero: number }) => x.numero));
    let numero = body.numero == null || body.numero === "" ? 0 : Number(body.numero);
    if (numero) {
      if (!Number.isInteger(numero) || numero < 1 || numero > 99) return json({ error: "El número del celular va de 1 a 99." }, 400);
      if (usados.has(numero)) return json({ error: `Ya hay un celular con el número ${numero}.` }, 409);
    } else {
      numero = 1;
      while (usados.has(numero) && numero <= 99) numero++;
      if (numero > 99) return json({ error: "Ya hay 99 celulares." }, 409);
    }

    const nn = String(numero).padStart(2, "0");
    let correo = `met-celular-${nn}-${aleatorio(3)}@${DOMINIO_ALUMNO}`;
    // De un celular nadie conoce la contraseña: entra con el código del QR. La
    // de una persona se le dicta a administración, una sola vez.
    let clave = aleatorio(24);
    if (conUsuario) {
      const libre = await usuarioLibre(nombre, async (c: string) => {
        const { data, error } = await adminClient.from("profiles").select("id").ilike("email", c).limit(1);
        return !!error || (data ?? []).length > 0;
      });
      if (!libre) return json({ error: "No se pudo armar un usuario con ese nombre: escríbelo con letras." }, 400);
      correo = libre;
      clave = contrasenaProvisional();
    }
    const usuario = conUsuario ? correo.split("@")[0] : null;
    const nombreCuenta = conUsuario ? nombre : `Celular ${nn} · ${nombre}`;
    const { data: creada, error: errCrear } = await adminClient.auth.admin.createUser({
      email: correo, password: clave, email_confirm: true,
      user_metadata: { full_name: nombreCuenta, celular_metropolitano: true },
    });
    if (errCrear || !creada?.user) return json({ error: "No se pudo crear la cuenta del celular: " + (errCrear?.message ?? "") }, 500);
    const id = creada.user.id;
    const deshacer = async (motivo: string) => {
      await adminClient.auth.admin.deleteUser(id);
      return json({ error: motivo }, 500);
    };
    const { error: errPerfil } = await adminClient.from("profiles").update({ role: "arbitro", full_name: nombreCuenta }).eq("id", id);
    if (errPerfil) return await deshacer("No se pudo preparar la cuenta: " + errPerfil.message);
    const { data: fila, error: errFila } = await adminClient.from("metropolitano_dispositivos")
      .insert({ numero, nombre, usuario, funcion, persona_id: id, creado_por: yo })
      .select(COLUMNAS)
      .single();
    if (errFila || !fila) return await deshacer("No se pudo anotar el celular: " + (errFila?.message ?? ""));
    return json(conUsuario ? { ok: true, fila, usuario, clave } : { ok: true, fila });
  }

  if (accion === "clave") {
    const id = String(body.id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Ese usuario no se entiende." }, 400);
    const { data: fila, error: errFila } = await adminClient.from("metropolitano_dispositivos").select("persona_id, usuario").eq("id", id).maybeSingle();
    if (errFila) return json({ error: errFila.message }, 500);
    if (!fila || !fila.usuario) return json({ error: "Ese usuario ya no existe, o es un celular que se vincula con el código QR." }, 404);
    const clave = contrasenaProvisional();
    const { error: errClave } = await adminClient.auth.admin.updateUserById(fila.persona_id, { password: clave });
    if (errClave) return json({ error: "No se pudo cambiar la contraseña: " + errClave.message }, 500);
    // La sesión que tenía abierta se cierra: quien tenía la contraseña vieja queda afuera.
    const { error: errSesiones } = await comoQuienLlama.rpc("metropolitano_dispositivo_desvincular", { p_id: id });
    if (errSesiones) return json({ error: "La contraseña cambió, pero no se cerraron sus sesiones: " + errSesiones.message }, 500);
    return json({ ok: true, usuario: fila.usuario, clave });
  }

  if (accion === "borrar") {
    const id = String(body.id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Ese celular no se entiende." }, 400);
    const { data: fila, error: errFila } = await adminClient.from("metropolitano_dispositivos").select("persona_id").eq("id", id).maybeSingle();
    if (errFila) return json({ error: errFila.message }, 500);
    if (!fila) return json({ error: "Ese celular ya no existe." }, 404);
    // Borrar la cuenta borra la fila (on delete cascade) y sus sesiones.
    const { error: errBorrar } = await adminClient.auth.admin.deleteUser(fila.persona_id);
    if (errBorrar) return json({ error: "No se pudo borrar: " + errBorrar.message }, 500);
    return json({ ok: true });
  }

  return json({ error: "Acción desconocida" }, 400);
});
