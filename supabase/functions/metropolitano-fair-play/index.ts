// metropolitano-fair-play: lo que hace el encargado de Fair Play del Metropolitano 2026 desde su pantalla
// (metropolitano-fair-play.html), sin cuenta, con el QR que le da quien administra. Etapa 1: los jugadores
// marcados para control y el número de emergencia (o de la persona responsable, si es menor) para avisarle.
// Ver «Fair Play del Metropolitano, etapa 1» en docs/decisiones/juegos-y-torneos.md.
//
// verify_jwt en FALSE: el encargado no trae JWT. La función valida el token de metropolitano_fp_enlaces
// (que no esté apagado ni vencido) y, con la clave de servicio, llama a las funciones de la base.
// El número de emergencia solo sale para un control PENDIENTE, a quien tiene un enlace vigente, y cada
// lectura anota cuándo se usó el enlace.
//
//   "leer"        {token}                       → el nombre del encargado y los controles pendientes con a quién avisar
//   "contactado"  {token, control, nota?}       → el encargado avisó a la persona: el control queda cerrado y anotado
//
// Lo que no sea una de estas acciones, o un token que no es de 64 caracteres hexadecimales, responde con error.

import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// deno-lint-ignore no-explicit-any
type Contacto = { nombre?: string; parentesco?: string; telefono?: string };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);

  let cuerpo: Record<string, unknown>;
  try { cuerpo = await req.json(); } catch { return json({ error: "El pedido no es válido." }, 400); }

  const token = String(cuerpo.token ?? "").trim();
  if (!/^[0-9a-f]{64}$/.test(token)) {
    return json({ error: "Este enlace no es válido. Pídele a quien administra el Metropolitano que te mande el QR de nuevo." }, 404);
  }

  const servicio = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data: e } = await servicio.from("metropolitano_fp_enlaces")
    .select("id, nombre, vence, revocada").eq("token", token).maybeSingle();
  if (!e) return json({ error: "Este enlace no es válido. Pídele a quien administra el Metropolitano que te mande el QR de nuevo." }, 404);
  if (e.revocada) return json({ error: "Quien administra apagó este enlace." }, 410);
  if (new Date(e.vence).getTime() <= Date.now()) return json({ error: "Este enlace venció. Pídele uno nuevo a quien administra." }, 410);

  await servicio.from("metropolitano_fp_enlaces").update({ ultimo_uso: new Date().toISOString() }).eq("id", e.id);

  const accion = String(cuerpo.action ?? "");

  if (accion === "leer") {
    const { data, error } = await servicio.rpc("metropolitano_fp_pendientes");
    if (error) return json({ error: "No se pudieron leer los controles: " + error.message }, 500);
    // deno-lint-ignore no-explicit-any
    const controles = ((data ?? []) as any[]).map((c) => {
      const emergencia = (c.emergencia ?? {}) as Contacto;
      const responsable = (c.responsable ?? null) as Contacto | null;
      return {
        control: c.control_id,
        torneo: c.torneo,
        motivo: c.motivo,
        marcado: c.marcado,
        jugador: c.jugador,
        fide_id: c.fide_id,
        menor: c.menor === true,
        // A un menor de edad se le avisa a su responsable; el de emergencia queda como segundo contacto.
        avisar: c.menor && responsable?.telefono
          ? { quien: "Responsable", nombre: responsable.nombre ?? "", parentesco: responsable.parentesco ?? "", telefono: responsable.telefono }
          : { quien: "Emergencia", nombre: emergencia.nombre ?? "", parentesco: emergencia.parentesco ?? "", telefono: emergencia.telefono ?? "" },
        emergencia: { nombre: emergencia.nombre ?? "", parentesco: emergencia.parentesco ?? "", telefono: emergencia.telefono ?? "" },
      };
    });
    return json({ ok: true, nombre: e.nombre, controles });
  }

  if (accion === "contactado") {
    const control = String(cuerpo.control ?? "");
    if (!/^[0-9a-f-]{36}$/.test(control)) return json({ error: "Falta el control." }, 400);
    const { data, error } = await servicio.rpc("metropolitano_fp_contactado", {
      p_id: control, p_quien: e.nombre, p_nota: String(cuerpo.nota ?? ""),
    });
    if (error) {
      const yaCerrado = error.code === "P0002";
      return json({ error: yaCerrado ? "Ese control ya no está pendiente." : "No se pudo anotar: " + error.message }, yaCerrado ? 409 : 500);
    }
    return json({ ok: true, control: data });
  }

  return json({ error: "Acción no conocida." }, 400);
});
