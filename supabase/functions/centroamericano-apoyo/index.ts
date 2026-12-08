// centroamericano-apoyo: «Llamar al principal» para el personal de apoyo de un evento de la Mesa del árbitro.
//
// Guardas de dispositivos, acreditación, parqueos… entran SIN CUENTA con el QR que les da quien organiza
// (centroamericano_apoyo_enlaces, con su nombre y su puesto) a centroamericano-apoyo.html#<token>, y con él lo único
// que pueden hacer es llamar al principal y ver si ya viene. La llamada queda en centroamericano_apoyo_llamadas (la
// organización la ve en «Ayuda y avisos») y sale como notificación push al celular —y con él al reloj— de quien
// encendió «Recibir las llamadas en este celular» y organiza ese evento (_compartido/llamar-principal.ts).
// Ver «Llamar al principal: al celular y al reloj» en docs/decisiones/juegos-y-torneos.md.
//
// verify_jwt en FALSE: el personal no trae JWT. La función decide sola con el token: un enlace que no se apagó ni
// venció. El token va en el cuerpo, nunca en la dirección, y nunca se imprime.
//
//   "leer"    {token}          → {nombre, puesto, evento, llamada: {estado, creado, atendido_en} | null}
//   "llamar"  {token, texto?}  → guarda la llamada (una abierta por QR: si ya hay una, contesta {ya: true}) y la
//                                manda al celular del principal. Freno: 12 por hora por QR.

import { createClient } from "npm:@supabase/supabase-js@2";
import { llamarAlPrincipal } from "./llamar-principal.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const POR_HORA = 12;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  let cuerpo: Record<string, unknown>;
  try { cuerpo = await req.json(); } catch { return json({ error: "Pedido no válido." }, 400); }

  const token = String(cuerpo.token ?? "");
  if (!/^[0-9a-f]{64}$/.test(token)) return json({ error: "Este enlace no es válido. Pídele a la organización tu QR." }, 401);

  const servicio = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data: e } = await servicio.from("centroamericano_apoyo_enlaces")
    .select("id, evento, nombre, puesto, vence, revocada, ultimo_uso").eq("token", token).maybeSingle();
  if (!e) return json({ error: "Este enlace no existe. Pídele a la organización tu QR." }, 404);
  if (e.revocada) return json({ error: "La organización apagó este enlace. Si todavía te toca, pídele uno nuevo." }, 403);
  if (new Date(e.vence).getTime() < Date.now()) return json({ error: "Este enlace ya venció. Si todavía te toca, pídele uno nuevo a la organización." }, 403);

  // Cuándo entró por última vez (la organización ve quién lo tiene abierto), a lo sumo cada 20 s.
  if (!e.ultimo_uso || Date.now() - new Date(e.ultimo_uso).getTime() > 20_000) {
    await servicio.from("centroamericano_apoyo_enlaces").update({ ultimo_uso: new Date().toISOString() }).eq("id", e.id);
  }

  const ultima = async () => {
    const { data } = await servicio.from("centroamericano_apoyo_llamadas").select("id, estado, creado, atendido_en")
      .eq("enlace_id", e.id).order("creado", { ascending: false }).limit(1);
    return data?.[0] ?? null;
  };

  try {
    if (cuerpo.action === "leer") {
      return json({ nombre: e.nombre, puesto: e.puesto, evento: e.evento, llamada: await ultima() });
    }

    if (cuerpo.action === "llamar") {
      const texto = String(cuerpo.texto ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
      const { data: abierta } = await servicio.from("centroamericano_apoyo_llamadas").select("id, estado, creado, atendido_en")
        .eq("enlace_id", e.id).eq("estado", "abierto").maybeSingle();
      if (abierta) return json({ ok: true, ya: true, llamada: abierta });
      const { count } = await servicio.from("centroamericano_apoyo_llamadas").select("id", { count: "exact", head: true })
        .eq("enlace_id", e.id).gte("creado", new Date(Date.now() - 3600_000).toISOString());
      if ((count ?? 0) >= POR_HORA) return json({ error: "Ya llamaste " + POR_HORA + " veces en la última hora. Si es urgente, busca al principal en persona." }, 429);
      const { data: nueva, error } = await servicio.from("centroamericano_apoyo_llamadas").insert({ enlace_id: e.id, texto })
        .select("id, estado, creado, atendido_en").single();
      // El índice único (una abierta por QR) gana una carrera de dos toques: se contesta como «ya».
      if (error?.code === "23505") return json({ ok: true, ya: true, llamada: await ultima() });
      if (error || !nueva) { console.error("centroamericano-apoyo: llamar", error?.code); return json({ error: "No se pudo llamar. Intenta de nuevo." }, 500); }
      const { mandados } = await llamarAlPrincipal(servicio, e.evento, {
        titulo: "📣 " + e.puesto + " te llama",
        cuerpo: e.nombre + (texto ? ": " + texto : ""),
        etiqueta: "llamada-apoyo-" + nueva.id,
      });
      return json({ ok: true, llamada: nueva, alCelular: mandados > 0 });
    }

    return json({ error: "Acción desconocida." }, 400);
  } catch (err) {
    console.error("centroamericano-apoyo:", err instanceof Error ? err.message : String(err));
    return json({ error: "No se pudo completar. Intenta de nuevo." }, 500);
  }
});
