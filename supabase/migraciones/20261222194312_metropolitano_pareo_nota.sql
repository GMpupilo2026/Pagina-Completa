-- «Cambios para el pareo»: una nota de la organización para quien hace el pareo.
--
-- Pedido del dueño (22/12/2026): un inscrito que ya estaba en el B queda solo
-- como delegado, y quien hace el pareo tiene que enterarse para sacarlo de
-- Swiss-Manager. Al dejar de ser jugador salía de la lista sin decir nada.
--
-- nota_pareo la lee quien tiene la lista para el pareo, también con el enlace
-- sin cuenta: ahí no va nada de pagos, contactos ni salud. nota_organizacion
-- sigue siendo solo de administración.
--
-- metropolitano_pareo_filas trae además a quien lleva nota aunque ya no juegue
-- (con torneos vacío no entra en ningún Excel) o tenga la inscripción anulada.
-- «juega» dice si es un jugador de la lista; los torneos de quien no, van vacíos.
-- Ver «Los cambios para el pareo» en docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_inscripciones
  add column nota_pareo text check (char_length(nota_pareo) <= 300),
  add column nota_pareo_en timestamptz;

create or replace function interno.metropolitano_pareo_filas()
returns jsonb
language sql
stable security definer
set search_path to ''
as $function$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
             'numero', m.numero,
             'nombre', m.nombre, 'apellidos', m.apellidos, 'nombre_fide', m.nombre_fide,
             'sexo', m.sexo, 'nacimiento_anio', extract(year from m.nacimiento)::int,
             'federacion', m.federacion, 'origen', m.origen,
             'fide_id', m.fide_id, 'titulo', m.titulo,
             'elo_estandar', m.elo_estandar, 'elo_blitz', m.elo_blitz,
             'delegacion', m.delegacion, 'club', m.club,
             'torneos', case when j.juega then to_jsonb(m.torneos) else '[]'::jsonb end,
             'pago_al_dia', m.pago_estado in ('verificado', 'no_aplica'),
             'juega', j.juega,
             'nota_pareo', m.nota_pareo, 'nota_pareo_en', m.nota_pareo_en)
           order by m.numero)
      from public.metropolitano_inscripciones m
      cross join lateral (select coalesce(m.estado = 'activa' and m.rol = 'jugador'
                                          and m.pago_estado is distinct from 'rechazado', false) as juega) j
     where j.juega or m.nota_pareo is not null), '[]'::jsonb);
$function$;
