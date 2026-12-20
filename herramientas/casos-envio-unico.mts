/* Corre los casos de `verificar-informe-casa-unico.js` contra
   `supabase/functions/informes-encargados/envio-unico.ts` y los escribe en
   stdout como JSON. Vive aparte porque envio-unico.ts es TypeScript (se
   despliega a Deno) y esto se corre con `--experimental-strip-types`.

   El doble de la base filtra de verdad: guarda las filas y hace cumplir el
   índice único (alumno, lower(correo), período) con el código 23505, como
   Postgres. Cada consulta tarda unos milisegundos, para que dos tandas se
   pisen como el 19 y el 20/12/2026. */
import { enviarUnaVez, periodoDe, diaCostaRica, claveIdempotencia } from "../supabase/functions/informes-encargados/envio-unico.ts";

const espera = () => new Promise((r) => setTimeout(r, 1 + Math.random() * 4));

function base() {
  const filas: any[] = [];
  let sig = 1;
  const clave = (f: any) => `${f.student_id}|${String(f.email).toLowerCase()}|${f.periodo}`;
  const cliente = {
    from(tabla: string) {
      if (tabla !== "informes_casa_envios") throw new Error("tabla inesperada: " + tabla);
      return {
        insert(fila: any) {
          const resolver = async () => {
            await espera();
            if (filas.some((f) => clave(f) === clave(fila))) {
              return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
            }
            const nueva = { ...fila, id: sig++, enviado_at: null };
            filas.push(nueva);
            return { data: { id: nueva.id }, error: null };
          };
          return { select: () => ({ single: resolver }) };
        },
        update(cambio: any) {
          return { eq: async (col: string, v: any) => { await espera(); filas.filter((f) => f[col] === v).forEach((f) => Object.assign(f, cambio)); return { error: null }; } };
        },
        delete() {
          return { eq: async (col: string, v: any) => { await espera(); for (let i = filas.length - 1; i >= 0; i--) if (filas[i][col] === v) filas.splice(i, 1); return { error: null }; } };
        },
      };
    },
  };
  return { filas, cliente };
}

const ahora = new Date("2026-12-20T13:00:00Z");
const encargados = [
  { id: "e1", student_id: "a1", email: "mama@ejemplo.com", frecuencia: "semanal", ultimo_envio_at: "2026-12-13T13:00:00Z" },
  { id: "e2", student_id: "a1", email: "papa@ejemplo.com", frecuencia: "semanal", ultimo_envio_at: "2026-12-13T13:00:00Z" },
  // La misma dirección dos veces para el mismo alumno: es UN destinatario.
  { id: "e3", student_id: "a2", email: "Casa@Ejemplo.com", frecuencia: "diario", ultimo_envio_at: "2026-12-19T13:00:00Z" },
  { id: "e4", student_id: "a2", email: "casa@ejemplo.com ", frecuencia: "diario", ultimo_envio_at: "2026-12-19T13:00:00Z" },
  { id: "e5", student_id: "a3", email: "nueva@ejemplo.com", frecuencia: "semanal", ultimo_envio_at: null },
];

// Lo mismo que hace la tanda con cada encargado (index.ts).
async function tanda(cliente: any, mandados: string[], falla?: (e: any) => boolean) {
  const res = { mandados: 0, saltados: 0, fallos: 0 };
  for (const e of encargados) {
    const periodo = periodoDe(e.ultimo_envio_at ? "informe" : "bienvenida", e.frecuencia, ahora);
    const r = await enviarUnaVez(cliente, e, periodo, ahora, async (clave) => {
      await espera();
      if (falla?.(e)) return { ok: false, error: "Resend respondió 500" };
      mandados.push(`${e.email.trim().toLowerCase()}|${periodo}|${clave}`);
      return { ok: true };
    });
    if (r.estado === "mandado") res.mandados += 1; else if (r.estado === "saltado") res.saltados += 1; else res.fallos += 1;
  }
  return res;
}

const salida: Record<string, unknown> = {};

// 1) Dos tandas a la vez (lo del 19 y 20/12): cada destinatario, uno solo.
{
  const { filas, cliente } = base();
  const mandados: string[] = [];
  const [a, b] = await Promise.all([tanda(cliente, mandados), tanda(cliente, mandados)]);
  salida.dobles = { mandados, a, b, filas: filas.length, enviados: filas.filter((f) => f.enviado_at).length };
}

// 2) Resend falla: la reserva se suelta y la siguiente tanda lo manda.
{
  const { filas, cliente } = base();
  const mandados: string[] = [];
  const primera = await tanda(cliente, mandados, (e) => e.id === "e1");
  const filasTrasFallo = filas.length;
  const segunda = await tanda(cliente, mandados);
  salida.reintento = { primera, segunda, filasTrasFallo, mandados };
}

// 3) Las claves.
salida.claves = {
  dia: diaCostaRica(new Date("2026-12-21T05:59:00Z")),       // aún 20 en Costa Rica
  diaSig: diaCostaRica(new Date("2026-12-21T06:00:00Z")),
  semanal: periodoDe("informe", "semanal", ahora),
  bienvenida: periodoDe("bienvenida", "semanal", ahora),
  idem: claveIdempotencia({ student_id: "a2", email: " Casa@Ejemplo.com " }, "diario:2026-12-20"),
};

process.stdout.write(JSON.stringify(salida));

/*! rev bfb5bbb0d2d82f9f */
