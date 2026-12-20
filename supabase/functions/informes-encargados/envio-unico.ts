// Uno solo por destinatario y período: la reserva de cada envío de la tanda.
//
// POR QUÉ HACE FALTA
// El 19 y el 20/12/2026 los informes a la casa salieron DOS veces a cada
// destinatario, con milisegundos de diferencia: la tanda llega dos veces por
// hora (dos POST de pg_net con una sola tarea en cron.job), y las dos corridas
// leían la misma lista antes de que alguna marcara `ultimo_envio_at`. Un `if`
// no lo frena: las dos lo pasan a la vez. Lo frena el índice único de
// `informes_casa_envios` (alumno, correo, período): se RESERVA antes de llamar
// a Resend, y la corrida que choca con el índice lo salta.
//
// Ver «Uno solo por destinatario y período» en docs/decisiones/informes.md.

/** El cliente mínimo que hace falta (el de supabase-js con la service role). */
// deno-lint-ignore no-explicit-any
type Cliente = { from: (tabla: string) => any };

export const TABLA_ENVIOS = "informes_casa_envios";
/** Código de Postgres para «viola un índice único». */
const DUPLICADO = "23505";

/** El día de calendario de Costa Rica (AAAA-MM-DD). */
export function diaCostaRica(ahora: Date): string {
  return ahora.toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" });
}

/**
 * La clave del período de un envío: '<frecuencia>:<día de Costa Rica en que
 * sale>' para el informe y 'bienvenida:<día>' para la bienvenida. Dos corridas
 * de la misma tanda caen siempre en la misma clave; la tanda del período
 * siguiente, en otra. La bienvenida también lleva el día: si a un encargado lo
 * quitan y lo vuelven a apuntar meses después, recibe su bienvenida otra vez
 * (con una clave de una vez en la vida, chocaría para siempre y nunca le
 * marcaría el primer envío).
 */
export function periodoDe(tipo: "bienvenida" | "informe", frecuencia: string, ahora: Date): string {
  return `${tipo === "bienvenida" ? "bienvenida" : frecuencia}:${diaCostaRica(ahora)}`;
}

export type Reserva = { estado: "reservado"; id: number } | { estado: "ya-estaba" } | { estado: "error"; error: string };

/** Reserva el envío ANTES de mandarlo. Solo una corrida obtiene «reservado». */
export async function reservarEnvio(
  cliente: Cliente,
  e: { id: string; student_id: string; email: string },
  periodo: string,
): Promise<Reserva> {
  const { data, error } = await cliente
    .from(TABLA_ENVIOS)
    .insert({ encargado_id: e.id, student_id: e.student_id, email: String(e.email).trim().toLowerCase(), periodo })
    .select("id")
    .single();
  if (error) {
    if (error.code === DUPLICADO) return { estado: "ya-estaba" };
    return { estado: "error", error: error.message ?? String(error) };
  }
  return { estado: "reservado", id: data.id };
}

/** Resend lo aceptó: queda anotado como enviado. */
export async function confirmarEnvio(cliente: Cliente, id: number, ahora: Date) {
  await cliente.from(TABLA_ENVIOS).update({ enviado_at: ahora.toISOString() }).eq("id", id);
}

/** Resend lo rechazó: se suelta la reserva para que la próxima tanda lo vuelva a intentar. */
export async function soltarEnvio(cliente: Cliente, id: number) {
  await cliente.from(TABLA_ENVIOS).delete().eq("id", id);
}

/** La misma clave, para que Resend tampoco acepte dos veces el mismo correo (24 h). */
export function claveIdempotencia(e: { student_id: string; email: string }, periodo: string): string {
  return `informe-casa/${e.student_id}/${String(e.email).trim().toLowerCase()}/${periodo}`;
}

export type Resultado = { estado: "mandado" } | { estado: "saltado" } | { estado: "fallo"; error: string };

/**
 * Reserva, manda y anota: lo que hace la tanda con cada correo. `mandar` recibe
 * la clave de idempotencia y devuelve lo que contestó Resend. Si otra corrida
 * ya lo reservó, no se manda nada («saltado»).
 */
export async function enviarUnaVez(
  cliente: Cliente,
  e: { id: string; student_id: string; email: string },
  periodo: string,
  ahora: Date,
  mandar: (clave: string) => Promise<{ ok: boolean; error?: string }>,
): Promise<Resultado> {
  const reserva = await reservarEnvio(cliente, e, periodo);
  if (reserva.estado === "ya-estaba") return { estado: "saltado" };
  if (reserva.estado === "error") return { estado: "fallo", error: `no se pudo reservar el envío: ${reserva.error}` };
  let r: { ok: boolean; error?: string };
  try {
    r = await mandar(claveIdempotencia(e, periodo));
  } catch (err) {
    r = { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  if (!r.ok) {
    await soltarEnvio(cliente, reserva.id);
    return { estado: "fallo", error: r.error ?? "Resend no lo aceptó" };
  }
  await confirmarEnvio(cliente, reserva.id, ahora);
  return { estado: "mandado" };
}
