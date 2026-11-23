-- La partida aprobada por la organización llega a Pareo Integral y, de ahí, a la página pública del
-- torneo (ver «Aprobar el PGN: a Pareo Integral y a la página del torneo» en
-- docs/decisiones/juegos-y-torneos.md).
--
-- Pedido del dueño (22 de noviembre de 2026, Eliminatoria Cantonal JDN de Pérez Zeledón): en «Planillas
-- y Drive» la organización lee la partida de la foto de las planillas y la corrige a mano; al aprobarla,
-- que se cargue en Pareo Integral y la vea el público en la página del torneo.
--
-- Pareo Integral no tiene tabla de partidas: el PGN vive dentro del torneo (`m.pgn` de cada mesa), en la
-- computadora del árbitro principal, y lo publicado se reemplaza entero en cada publicación. Escribirlo
-- directo en pareo_publicados lo borraría la publicación siguiente. Por eso viaja por pareo_cola, como
-- los resultados de la Mesa del árbitro: el Pareo del principal lo toma, lo comprueba con chess.js, lo
-- guarda en su torneo y la publicación automática lo lleva a torneos-pareo.html.
--
-- La cola gana una TERCERA vía: la organización del evento (`organizacion`, quién la aprobó), solo para
-- el evento nuevo «partida». La escribe únicamente public.centroamericano_partida_aprobar(), que
-- comprueba la licencia, que el torneo es de un evento de quien llama, que es de Pareo Integral y que
-- esa mesa existe en esa ronda de lo publicado. La mesa llega física y se guarda en índice de Pareo.
-- Una mesa no tiene dos partidas esperando: lo garantiza un índice único (aprobar otra vez reemplaza).
--
-- La Edge Function pareo-publicar solo le da (y le deja borrar) las filas «partida» a un Pareo que dice
-- que las entiende (`partidas: true`): uno cargado antes de este cambio las ignoraría y las borraría.

alter table public.pareo_cola
  add column organizacion uuid references auth.users (id) on delete cascade;
comment on column public.pareo_cola.organizacion is
  'La partida la aprobó la organización del evento de la Mesa del árbitro (quién), en «Planillas y Drive». Solo con evento = partida; la escribe centroamericano_partida_aprobar().';
create index pareo_cola_organizacion_idx on public.pareo_cola (organizacion);

alter table public.pareo_cola drop constraint pareo_cola_una_via;
alter table public.pareo_cola add constraint pareo_cola_una_via
  check (num_nonnulls(codigo, asignacion_id, organizacion) = 1
         and (asignacion_id is null or (desde is not null and hasta is not null and desde <= hasta)));

alter table public.pareo_cola drop constraint pareo_cola_evento_check;
alter table public.pareo_cola add constraint pareo_cola_evento_check
  check (evento in ('resultado', 'nota', 'partida') and ((evento = 'partida') = (organizacion is not null)));

-- Un PGN (hasta 12000 caracteres) no cabe en los 4000 bytes de un resultado o una nota.
alter table public.pareo_cola drop constraint pareo_cola_datos_check;
alter table public.pareo_cola add constraint pareo_cola_datos_check
  check (jsonb_typeof(datos) = 'object' and pg_column_size(datos) <= case when evento = 'partida' then 20000 else 4000 end);

create unique index pareo_cola_partida_una on public.pareo_cola (publicado_id, ronda, ((datos ->> 'mesa')))
  where evento = 'partida';

comment on table public.pareo_cola is
  'Lo que espera a que el árbitro principal de Pareo Integral lo pase a su torneo, en orden; entonces se borra: lo que mandó cada árbitro adjunto o de la Mesa (resultado o incidencia) y la partida que aprobó la organización (PGN). La lee y la borra solo la Edge Function pareo-publicar. Ver docs/decisiones/juegos-y-torneos.md.';

create function public.centroamericano_partida_aprobar(p_tnr text, p_ronda integer, p_mesa integer, p_pgn text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_t record;
  v_datos jsonb;
  v_base integer;
  v_indice integer;
  v_mesa jsonb;
  v_pgn text := btrim(coalesce(p_pgn, ''));
begin
  if not coalesce((select public.tengo_herramienta('mesa-arbitro')), false) then
    raise exception 'Hace falta la licencia de la Mesa del árbitro' using errcode = '42501';
  end if;
  if not coalesce(p_tnr in (select interno.ca_mis_tnr()), false) then
    raise exception 'Ese torneo no es de tu evento' using errcode = '42501';
  end if;
  if p_ronda is null or p_ronda not between 1 and 99 or p_mesa is null or p_mesa not between 1 and 9999 then
    raise exception 'Falta la ronda o la mesa' using errcode = '22023';
  end if;
  if length(v_pgn) not between 1 and 12000 then
    raise exception 'Falta la partida, o pasa de 12000 caracteres' using errcode = '22023';
  end if;

  select t.fuente, t.pareo_id into v_t from public.centroamericano_torneos t where t.tnr = p_tnr;
  if not found or v_t.fuente <> 'pareo' or v_t.pareo_id is null then
    raise exception 'Ese torneo no es de Pareo Integral (o ya no está publicado)' using errcode = '22023';
  end if;
  select p.datos into v_datos from public.pareo_publicados p where p.id = v_t.pareo_id;
  if not found then raise exception 'Ese torneo de Pareo Integral ya no está publicado' using errcode = 'P0002'; end if;
  if v_datos ->> 'tipo' = 'equipos' then
    raise exception 'Los torneos por equipos todavía no reciben partidas desde la Mesa del árbitro' using errcode = '22023';
  end if;

  -- La mesa llega física (la del enlace del árbitro y la foto); Pareo las cuenta desde su mesa inicial.
  v_base := case when v_datos ->> 'mesaInicial' ~ '^[0-9]{1,4}$' then greatest((v_datos ->> 'mesaInicial')::integer, 1) else 1 end;
  v_indice := p_mesa - v_base + 1;
  if v_indice < 1 then raise exception 'Esa mesa no está en el torneo publicado' using errcode = 'P0002'; end if;
  v_mesa := v_datos #> array['rondas', (p_ronda - 1)::text, 'mesas', (v_indice - 1)::text];
  if v_mesa is null or v_mesa ->> 'n' is null then
    raise exception 'Esa mesa no tiene partida en esa ronda del torneo publicado' using errcode = 'P0002';
  end if;

  -- Aprobar otra vez la misma mesa reemplaza a la que seguía esperando (con un id nuevo: el Pareo que ya
  -- leyó hasta el anterior no la borra sin haberla visto).
  delete from public.pareo_cola c
   where c.publicado_id = v_t.pareo_id and c.evento = 'partida' and c.ronda = p_ronda and c.datos ->> 'mesa' = v_indice::text;
  insert into public.pareo_cola (publicado_id, organizacion, evento, ronda, datos)
  values (v_t.pareo_id, (select auth.uid()), 'partida', p_ronda, jsonb_build_object('mesa', v_indice, 'pgn', v_pgn));

  return jsonb_build_object('ok', true, 'pareo_id', v_t.pareo_id, 'ronda', p_ronda, 'indice', v_indice);
end;
$function$;

comment on function public.centroamericano_partida_aprobar(text, integer, integer, text) is
  'La organización del evento aprueba la partida (PGN) de una mesa de un torneo de Pareo Integral: queda en pareo_cola hasta que el Pareo del árbitro principal la pasa a su torneo y la publica. Ver docs/decisiones/juegos-y-torneos.md.';

revoke execute on function public.centroamericano_partida_aprobar(text, integer, integer, text) from public, anon;
grant execute on function public.centroamericano_partida_aprobar(text, integer, integer, text) to authenticated;
