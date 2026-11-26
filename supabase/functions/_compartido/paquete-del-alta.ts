// En qué paquete de acceso entra un alumno nuevo. Lo usan las dos puertas de
// alta: create-student («＋ Alumno nuevo», alumno-nuevo.html) e
// inscribir-alumno (una respuesta de formulario).
//
// POR QUÉ
// Crear la cuenta no daba acceso: con el acceso exigido, el alumno nuevo
// entraba y veía la Academia tapada hasta que alguien lo sumaba a un paquete
// en Accesos (Luis Angel León, 25/11). Ahora quien da de alta ELIGE el
// paquete, entre los suyos, y si está lleno la cuenta no se crea.
//
// DOS PASOS, LOS DOS EN LA BASE
// `revisarPaquete()` va ANTES de gastar la invitación y de crear la cuenta:
// un paquete lleno o ajeno se rechaza sin dejar nada a medias.
// `meterEnPaquete()` va DESPUÉS, con el id del alumno. Las dos llaman a
// public.paquete_alta_meter(), que bloquea la fila del paquete antes de
// contar: entre una y otra pudo entrar otra alta, y la segunda revisión es la
// que cuenta. Quién puede usar cada paquete lo decide la base
// (interno.paquetes_de_alta), no este archivo.

// deno-lint-ignore no-explicit-any
type Cliente = any;

export type Paquete = { paquete: string; vigente_hasta: string; usados: number; cupos: number };

async function llamar(
  admin: Cliente, paqueteId: string | null, alumnoId: string | null, quien: string,
): Promise<{ ok: Paquete; error?: undefined; lleno?: boolean } | { ok?: undefined; error: string; lleno?: boolean }> {
  const { data, error } = await admin.rpc("paquete_alta_meter", {
    p_paquete: paqueteId, p_alumno: alumnoId, p_quien: quien,
  });
  if (error || !data) return { error: "No se pudo comprobar el paquete de acceso." };
  if (!data.ok) return { error: data.error || "Ese paquete no se puede usar.", lleno: data.motivo === "lleno" };
  return { ok: { paquete: data.paquete, vigente_hasta: data.vigente_hasta, usados: data.usados, cupos: data.cupos } };
}

/** El id que viene en el cuerpo, o null. */
export function paquetePedido(v: unknown): string | null {
  return typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v.trim()) ? v.trim().toLowerCase() : null;
}

/** Antes de crear nada: ¿puede usar ese paquete y le queda cupo? */
export function revisarPaquete(admin: Cliente, paqueteId: string | null, quien: string) {
  return llamar(admin, paqueteId, null, quien);
}

/** Con la cuenta ya creada: lo mete (si ya estaba, no gasta otro cupo). */
export function meterEnPaquete(admin: Cliente, paqueteId: string, alumnoId: string, quien: string) {
  return llamar(admin, paqueteId, alumnoId, quien);
}
