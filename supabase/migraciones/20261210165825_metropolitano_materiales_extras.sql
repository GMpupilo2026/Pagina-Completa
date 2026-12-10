-- Los materiales del Metropolitano: cantidades de más, a mano, con su motivo.
--
-- Pedido del dueño (10/12/2026): «poder agregar más sillas manual que se
-- necesitan, por ejemplo para arbitraje, público, etc.». Las sillas se cuentan
-- solas (4 por mesa), y encima de eso hacen falta las de la mesa de arbitraje,
-- las del público, las de la prensa… Cada material lleva ahora una lista de
-- «además»: [{"para": "Arbitraje", "cantidad": 12}, …], que se suman tal cual
-- a lo calculado (el repuesto no les toca: son cantidades exactas).
--
-- Es una columna de la misma fila y no filas aparte («Sillas de arbitraje»)
-- para que el total de sillas, lo que hay y lo que falta se lean en un solo
-- renglón. Lo que hace falta se sigue calculando en la página: no se guarda.
--
-- Ver «Los materiales del Metropolitano» en docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_materiales
  add column extras jsonb not null default '[]'::jsonb
  check (jsonb_typeof(extras) = 'array' and jsonb_array_length(extras) <= 20
         -- Cada uno: un motivo de 1 a 60 letras, no en blanco, y una cantidad entera de 0 a 100 000.
         and not jsonb_path_exists(extras, '$[*] ? (@.type() != "object" || !(@.para.type() == "string") || !(@.para like_regex "^.{1,60}$") || !(@.para like_regex "[^ ]") || !(@.cantidad.type() == "number") || @.cantidad < 0 || @.cantidad > 100000 || @.cantidad != @.cantidad.floor())'));
comment on column public.metropolitano_materiales.extras is
  'Cantidades de más, a mano, con su motivo: [{"para": "Arbitraje", "cantidad": 12}]. Se suman a lo calculado, sin repuesto.';

-- Lo que pintan las dos páginas, ahora con los extras.
create or replace function interno.metropolitano_materiales_datos()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'al_dia', now(),
    'inscritos', (
      select jsonb_object_agg(t.torneo, (
               select count(*) from public.metropolitano_inscripciones i
                where i.estado = 'activa' and i.rol = 'jugador' and t.torneo = any(i.torneos)))
        from unnest(array['A', 'B', 'U14', 'BLITZ']) as t(torneo)),
    'materiales', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'nombre', m.nombre, 'detalle', m.detalle, 'calculo', m.calculo,
               'por_mesa', m.por_mesa, 'cantidad', m.cantidad, 'repuesto', m.repuesto,
               'extras', m.extras, 'tenemos', m.tenemos, 'orden', m.orden, 'editado', m.editado)
             order by m.orden, m.id)
        from public.metropolitano_materiales m), '[]'::jsonb));
$$;
revoke execute on function interno.metropolitano_materiales_datos() from public, anon, authenticated;
