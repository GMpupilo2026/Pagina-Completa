// «Llamar al principal»: la notificación push al celular (y, con él, al reloj) de quien organiza el evento.
//
// La usan centroamericano-mesa (el pedido de ayuda de un árbitro) y centroamericano-apoyo (la llamada del
// personal de apoyo: guardas de dispositivos, acreditación, parqueos…). Va a los aparatos de push_suscripciones
// de quienes encendieron «Recibir las llamadas en este celular» Y organizan ese evento (dueño o equipo): lo decide
// la base, ca_llamadas_destinos(). Ver «Llamar al principal: al celular y al reloj» en
// docs/decisiones/juegos-y-torneos.md.
//
// Con urgencia alta (Urgency: high): con la normal, Android en reposo (Doze) puede guardar el aviso varios minutos,
// y una llamada que llega tarde no sirve. Nunca hace fallar el pedido: si no hay a quién o el servicio de push no
// contesta, el pedido ya quedó guardado y la organización lo ve en su pantalla como siempre.

import { mandar, type LlavesVapid, type Suscripcion } from "./webpush.ts";

const CONTACTO = "mailto:info@ajedrezintegral.com";
const MAX_APARATOS = 20;

// Con esto empieza el texto de un pedido de ayuda que es para Fair Play (el escudo de la tablet del árbitro). La misma
// copia, para las páginas, en js/centroamericano-mesas.js (LLAMA_FAIR_PLAY): la compara verificar-llamar-principal.js.
export const LLAMA_FAIR_PLAY = "🛡 Llama a Fair Play";

// deno-lint-ignore no-explicit-any
type Cliente = any;

export type Llamada = { titulo: string; cuerpo: string; etiqueta: string; url?: string };

async function llaves(servicio: Cliente): Promise<LlavesVapid | null> {
  // Solo se leen: las genera `notificar` la primera vez. Sin llaves no hay nadie suscrito a quien mandarle.
  const { data } = await servicio.rpc("push_llaves_leer");
  const fila = Array.isArray(data) ? data[0] : data;
  return fila?.publica && fila?.privada ? { publica: fila.publica, privada: fila.privada } : null;
}

export async function llamarAlPrincipal(servicio: Cliente, evento: string | null | undefined, llamada: Llamada): Promise<{ mandados: number }> {
  try {
    if (!evento) return { mandados: 0 };
    const { data: ids, error } = await servicio.rpc("ca_llamadas_destinos", { p_evento: evento });
    const personas = (Array.isArray(ids) ? ids : []).map((x: unknown) => (typeof x === "string" ? x : (x as Record<string, string>)?.ca_llamadas_destinos)).filter(Boolean);
    if (error || !personas.length) return { mandados: 0 };
    const { data: aparatos } = await servicio.from("push_suscripciones").select("id, endpoint, p256dh, auth")
      .in("user_id", personas).eq("activa", true).limit(MAX_APARATOS);
    if (!aparatos?.length) return { mandados: 0 };
    const k = await llaves(servicio);
    if (!k) return { mandados: 0 };
    const mensaje = {
      titulo: llamada.titulo.slice(0, 80),
      cuerpo: llamada.cuerpo.slice(0, 200),
      etiqueta: llamada.etiqueta.slice(0, 60),
      url: llamada.url ?? "/centroamericano-mesas.html",
      // sw.js: vibra fuerte (el reloj sigue al celular) y se queda en pantalla hasta que la toquen.
      vibrar: [400, 150, 400, 150, 400],
      insistir: true,
    };
    let mandados = 0;
    await Promise.all(aparatos.map(async (a: Suscripcion & { id: string }) => {
      const r = await mandar(a, mensaje, k, CONTACTO, { urgencia: "high", ttl: 600 });
      if (r.ok) { mandados += 1; await servicio.from("push_suscripciones").update({ usada_at: new Date().toISOString() }).eq("id", a.id); }
      else if (r.caduca) await servicio.from("push_suscripciones").update({ activa: false, ultimo_error: `${r.estado}: ya no existe` }).eq("id", a.id);
      else await servicio.from("push_suscripciones").update({ ultimo_error: `${r.estado ?? "?"}` }).eq("id", a.id);
    }));
    return { mandados };
  } catch (e) {
    console.error("llamar-principal:", e instanceof Error ? e.message : String(e));
    return { mandados: 0 };
  }
}
