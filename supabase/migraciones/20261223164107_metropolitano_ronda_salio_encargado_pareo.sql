-- El descanso del Metropolitano: la ronda se cierra sola cuando sale su pareo (23/12/2026).
--
-- Pedido del dueño: «que el de pareo sea quien bloquee ese espacio de ronda en
-- su herramienta». Su botón cierra la ronda que SIGUE, y tiene que ser así:
-- antes de publicar. Si publicaba primero, la herramienta ya había pasado a la
-- otra ronda, y la que salió seguía abierta en el formulario.
--
-- interno.metropolitano_ronda_salio() mira ahora también
-- public.centroamericano_ep_rondas, donde la función centroamericano-encargado-pareo
-- anota cada ronda que ve publicada: al abrir la herramienta y, si su QR se usó
-- en las últimas 24 horas, cada minuto. Lo demás queda igual: la que se marcó a
-- mano y la que leyó la mesa del árbitro.
-- Ver «El descanso pedido» en docs/decisiones/cuentas-y-formularios.md.

create or replace function interno.metropolitano_ronda_salio(p_torneo text, p_ronda int)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.metropolitano_descanso_cierres c where c.torneo = p_torneo and c.ronda = p_ronda)
      or exists (select 1 from public.centroamericano_torneos t
                  where t.evento = 'Metropolitano 2026' and not coalesce(t.prueba, false) and not coalesce(t.archivado, false)
                    and t.categoria = case p_torneo when 'U14' then 'Sub-14' else p_torneo end
                    and (exists (select 1 from public.centroamericano_ep_rondas e where e.tnr = t.tnr and e.ronda >= p_ronda)
                      or exists (select 1 from public.centroamericano_lecturas l
                                  where l.tnr = t.tnr
                                    and (l.ronda > p_ronda
                                         or (l.ronda = p_ronda and case when jsonb_typeof(l.mesas) = 'array' then jsonb_array_length(l.mesas) > 0 else false end)))));
$$;
revoke execute on function interno.metropolitano_ronda_salio(text, int) from public, anon, authenticated;
