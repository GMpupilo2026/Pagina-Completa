-- Los confirmados 2027 de la proyección JDN se revisan cada hora de 8 a. m. a
-- 5 p. m. de Costa Rica (antes, una vez a las 5 p. m.), y la función le
-- escribe a administración la lista de inscritos nuevos cuando los hay. Ver
-- «Los confirmados 2027 se ponen al día solos» en
-- docs/decisiones/juegos-y-torneos.md.

-- 14:00 a 23:00 UTC = 8 a. m. a 5 p. m. en Costa Rica (UTC-6 todo el año):
-- diez revisiones al día, en punto.
select cron.unschedule('jdn-2027-diario') where exists (select 1 from cron.job where jobname = 'jdn-2027-diario');
select cron.schedule('jdn-2027-diario', '0 14-23 * * *', 'select public.disparar_jdn_2027();');

comment on function public.disparar_jdn_2027() is
  'Cada hora de 8 a. m. a 5 p. m. de Costa Rica (pg_cron jdn-2027-diario): le pide a la Edge Function jdn-2027-diario que ponga al día los confirmados 2027 de la proyección JDN y avise si hay inscritos nuevos.';
