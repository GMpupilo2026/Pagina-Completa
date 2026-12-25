-- Los informes a la casa, en pausa hasta el 5 de enero de 2027 (pedido del dueño,
-- 24/12/2026: «No envíes informes hasta el 5 de enero, esos por ahora no se
-- necesitan»). Resend deja mandar 100 correos por día y esos días los necesita
-- el Metropolitano.
--
-- La tarea sigue encendida cada hora, pero no llama a la función hasta esa fecha
-- en hora de Costa Rica: así vuelve sola el 5 de enero, sin que nadie tenga que
-- acordarse. Cada encargado recibe entonces un solo informe, el de su último
-- período: los de la pausa no se acumulan.
--
-- Lo que se manda a mano desde informes.html («enviar ahora») no pasa por aquí.
select cron.alter_job(
  jobid,
  command := $cmd$select public.disparar_informes_encargados() where (now() at time zone 'America/Costa_Rica')::date >= date '2027-01-05';$cmd$
) from cron.job where jobname = 'informes-a-encargados';
