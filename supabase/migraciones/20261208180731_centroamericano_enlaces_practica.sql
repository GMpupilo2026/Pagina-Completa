-- Mesa del árbitro: los QR de práctica para los encargados de transmisión y de Fair Play.
--
-- Pedido del dueño (8/12/2026): «crear una versión de prueba […] lo de
-- transmisión y fair play, la idea es darle acceso a los encargados para que
-- puedan practicar antes de un evento». Eligió un QR de práctica aparte (no un
-- interruptor en el QR del evento), para poder darlo días antes sin riesgo.
--
-- 1. centroamericano_tx_enlaces.practica y centroamericano_fp_enlaces.practica:
--    un enlace de práctica nunca ve el torneo real.
--    - Transmisión: la Edge Function centroamericano-transmision le contesta
--      «leer» solo con {practica: true} y rechaza todo lo demás; la pantalla
--      juega tableros simulados (js/centroamericano-transmision-practica.js).
--    - Fair Play: la Edge Function centroamericano-fair-play le da solo los
--      torneos de prueba (centroamericano_torneos.prueba) y rechaza cualquier
--      acción sobre otro torneo, el análisis de partidas, las referencias y las
--      planillas.
--    Lo decide la función, no la pantalla.
-- 2. Las dos tablas ya llevan su trigger de auditoría (reparten acceso) y están
--    en VIGILADAS de verificar-auditoria.js: la columna nueva queda en la fila
--    anotada. Las políticas no cambian: crear un enlace de práctica pide lo
--    mismo que uno del evento.

alter table public.centroamericano_tx_enlaces add column if not exists practica boolean not null default false;
alter table public.centroamericano_fp_enlaces add column if not exists practica boolean not null default false;

comment on column public.centroamericano_tx_enlaces.practica is
  'QR de práctica: la pantalla juega tableros simulados y la función no le da nada del torneo real.';
comment on column public.centroamericano_fp_enlaces.practica is
  'QR de práctica: solo los torneos de prueba (centroamericano_torneos.prueba); la función rechaza lo demás.';
