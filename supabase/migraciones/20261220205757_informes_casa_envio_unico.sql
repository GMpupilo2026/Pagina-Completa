-- Informes a la casa: uno solo por destinatario y período, garantizado por la base.
--
-- Qué pasaba (19 y 20/12/2026): los «Informe de la semana de … — …» y el
-- «Informe del día … — CENFOTEC» salieron DOS veces a cada destinatario, con
-- milisegundos de diferencia. En cron.job hay una sola tarea
-- (`informes-a-encargados`, cada hora) y una sola corrida por hora en
-- cron.job_run_details, pero los registros de la Edge Function muestran DOS
-- POST de pg_net a `informes-encargados` cada hora desde hace días (dos
-- request_id distintos, salidas distintas, la misma ejecución), mientras
-- net._http_response guarda una sola respuesta: el pedido se entrega dos veces
-- más abajo de nuestro código. Las dos corridas leían la misma lista ANTES de
-- que alguna marcara `ultimo_envio_at`, y las dos mandaban.
--
-- La tanda era «inofensiva de correr de más» solo si las corridas iban una
-- detrás de otra. Lo que no puede pasar dos veces lo garantiza un índice único,
-- no un `if`: cada envío de la tanda se RESERVA aquí antes de llamar a Resend.
-- Si la reserva choca con el índice, otra corrida ya lo tiene y esta lo salta.
--
-- - (student_id, lower(email), periodo) es único: el destinatario es la
--   dirección, no la fila de `encargados`, así que dos filas con el mismo correo
--   para el mismo alumno también reciben uno solo.
-- - `periodo` lo arma la Edge Function: '<frecuencia>:<día de Costa Rica en
--   que sale>' (p. ej. 'semanal:2026-12-20') o 'bienvenida:<día>'.
-- - Si Resend rechaza el correo, la función borra su reserva: la próxima tanda
--   lo vuelve a intentar, como antes (`ultimo_envio_at` se sigue marcando
--   después de que Resend acepte). Si la función se cae entre reservar y mandar,
--   ese período se pierde: es preferible a mandarlo dos veces.
-- - «Enviar ahora» desde Informes no reserva: lo pide una persona a propósito.
--
-- La escribe y la lee solo la Edge Function, con la service role: RLS activa y
-- sin políticas. No reparte permisos ni dinero (no va en la auditoría).
--
-- Ver «Uno solo por destinatario y período» en docs/decisiones/informes.md.
create table public.informes_casa_envios (
  id bigint generated always as identity primary key,
  encargado_id uuid references public.encargados(id) on delete set null,
  student_id uuid not null,
  email text not null,
  periodo text not null,
  reservado_at timestamptz not null default now(),
  enviado_at timestamptz
);
comment on table public.informes_casa_envios is
  'Cada correo de la tanda de informes a la casa, reservado ANTES de mandarlo: el índice único (alumno, correo, período) impide que dos corridas simultáneas manden el mismo. La escribe la Edge Function informes-encargados con la service role.';
comment on column public.informes_casa_envios.periodo is
  '''<frecuencia>:<AAAA-MM-DD de Costa Rica>'' o ''bienvenida:<AAAA-MM-DD>'', lo arma periodoDe() en envio-unico.ts.';

create unique index informes_casa_envios_unico
  on public.informes_casa_envios (student_id, lower(email), periodo);
create index informes_casa_envios_encargado on public.informes_casa_envios (encargado_id);

alter table public.informes_casa_envios enable row level security;
revoke all on public.informes_casa_envios from public, anon, authenticated;
