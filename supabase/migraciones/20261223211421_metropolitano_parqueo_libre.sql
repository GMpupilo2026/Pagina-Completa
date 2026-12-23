-- Metropolitano 2026: placas que entran al parqueo sin pagar (los proveedores).
--
-- Pedido del dueño (23/12/2026), con cuatro placas: «Placas de Proveedores […]
-- Agregar estas placas, ellos no pagan».
--
-- Hasta ahora una placa solo entraba si estaba en una inscripción con el pago
-- verificado, y un proveedor no se inscribe. metropolitano_parqueo_libre es la
-- lista de esas placas: la placa y de quién es. Entran todos los días de
-- parqueo, sin monto: no van al balance, ni a «por cobrar», ni a los cupos.
-- Las placas NO van en esta migración: son datos, y se agregan aparte.
--
--   - metropolitano_parqueo_libre_entradas: una entrada por placa y por día
--     (clave primaria), aparte de metropolitano_parqueo_entradas, que cuelga
--     de una inscripción.
--   - metropolitano_parqueo_lista las da junto con las inscripciones, con
--     «libre» y sus entradas.
--   - metropolitano_parqueo_entrada las anota, si la placa no está en una
--     inscripción (si está, manda la inscripción).
--   - metropolitano_parqueo_manual_anotar no deja cobrarles.
--
-- Nadie lee ni escribe las dos tablas directo. Reparten acceso: llevan la
-- bitácora y van en VIGILADAS.
--
-- Ver «Las placas que no pagan» en docs/decisiones/cuentas-y-formularios.md.

create table public.metropolitano_parqueo_libre (
  id uuid primary key default gen_random_uuid(),
  placa text not null unique check (placa ~ '^[A-Z0-9]{2,10}$'),
  nombre text not null check (char_length(btrim(nombre)) between 2 and 80),
  creado_en timestamptz not null default now()
);
comment on table public.metropolitano_parqueo_libre is
  'Placas que entran al parqueo todos los días sin pagar (proveedores). Solo se lee por las funciones del portón.';
create table public.metropolitano_parqueo_libre_entradas (
  libre uuid not null references public.metropolitano_parqueo_libre (id) on delete cascade,
  dia date not null,
  entro timestamptz not null default now(),
  por uuid references public.profiles (id) on delete set null,
  primary key (libre, dia)
);
comment on table public.metropolitano_parqueo_libre_entradas is
  'La entrada de cada día de una placa que no paga. Solo la escribe metropolitano_parqueo_entrada.';
alter table public.metropolitano_parqueo_libre enable row level security;
alter table public.metropolitano_parqueo_libre_entradas enable row level security;
revoke all on public.metropolitano_parqueo_libre, public.metropolitano_parqueo_libre_entradas from public, anon, authenticated;
create trigger auditar after insert or delete or update on public.metropolitano_parqueo_libre
  for each row execute function interno.auditar();

-- La lista del portón: las inscripciones, como antes, y al final estas.
create or replace function public.metropolitano_parqueo_lista()
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
begin
  if not coalesce((select interno.metropolitano_puede('porton')), false) then
    raise exception 'Solo administración y el equipo organizador usan el control de acceso vehicular.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'numero', m.numero,
             'nombre', m.nombre, 'apellidos', m.apellidos, 'nombre_fide', m.nombre_fide,
             'rol', m.rol, 'sexo', m.sexo, 'es_delegado', m.es_delegado, 'delegacion', m.delegacion,
             'parqueo', true, 'placa', m.placa, 'placa2', m.placa2, 'parqueo_dias', to_jsonb(m.parqueo_dias),
             'pago_verificado', m.pago_estado = 'verificado')
           order by m.numero)
      from public.metropolitano_inscripciones m
     where m.estado = 'activa' and m.parqueo), '[]'::jsonb)
  || coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', l.id, 'numero', null, 'libre', true,
             'nombre', l.nombre, 'apellidos', '', 'nombre_fide', null,
             'rol', 'proveedor', 'sexo', null, 'es_delegado', false, 'delegacion', 'Proveedor',
             'parqueo', true, 'placa', l.placa, 'placa2', null,
             'parqueo_dias', (select jsonb_agg(d.dia order by d.dia) from interno.metropolitano_parqueo_dias() as d(dia)),
             'pago_verificado', true,
             'entradas', coalesce((select jsonb_agg(jsonb_build_object('inscripcion', e.libre, 'dia', e.dia, 'placa', l.placa, 'entro', e.entro) order by e.dia)
                                     from public.metropolitano_parqueo_libre_entradas e where e.libre = l.id), '[]'::jsonb))
           order by l.nombre)
      from public.metropolitano_parqueo_libre l), '[]'::jsonb);
end;
$function$;

-- Anotar la entrada y no cobrarles: se cambia solo el pedazo que toca de cada
-- función, y si ese pedazo no está una sola vez, no se toca nada.
do $bloque$
declare
  v_def text;
  v_viejo text;
begin
  v_def := pg_get_functiondef('public.metropolitano_parqueo_entrada(text, date)'::regprocedure);
  v_viejo := $t$  if not found then
    return jsonb_build_object('ok', false, 'estado', 'sin_parqueo', 'placa', v_placa, 'error', 'La placa ' || v_placa || ' no tiene parqueo en ninguna inscripción.');$t$;
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'metropolitano_parqueo_entrada no trae el pedazo esperado una sola vez: no se toca';
  end if;
  v_def := replace(v_def, v_viejo, $t$  if not found then
    -- Las placas que no pagan (proveedores): cualquier día de parqueo.
    select * into v_l from public.metropolitano_parqueo_libre l where l.placa = v_placa;
    if found then
      v_quien := jsonb_build_object('id', v_l.id, 'nombre', v_l.nombre, 'placa', v_l.placa, 'dia', v_dia, 'placa_leida', v_placa, 'libre', true);
      if not exists (select 1 from interno.metropolitano_parqueo_dias() as d(dia) where d.dia = v_dia) then
        return v_quien || jsonb_build_object('ok', false, 'estado', 'otro_dia', 'error', 'Hoy no hay parqueo del torneo: no se anota nada.');
      end if;
      insert into public.metropolitano_parqueo_libre_entradas (libre, dia, por) values (v_l.id, v_dia, auth.uid())
      on conflict (libre, dia) do nothing;
      v_nueva := found;
      return v_quien || jsonb_build_object('ok', true, 'estado', case when v_nueva then 'entra' else 'misma_placa' end, 'entro_placa', v_l.placa,
        'entro', (select e.entro from public.metropolitano_parqueo_libre_entradas e where e.libre = v_l.id and e.dia = v_dia));
    end if;
    return jsonb_build_object('ok', false, 'estado', 'sin_parqueo', 'placa', v_placa, 'error', 'La placa ' || v_placa || ' no tiene parqueo en ninguna inscripción.');$t$);
  v_viejo := $t$  v_quien jsonb;
begin$t$;
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'metropolitano_parqueo_entrada no trae las variables esperadas: no se toca';
  end if;
  execute replace(v_def, v_viejo, $t$  v_quien jsonb;
  v_l public.metropolitano_parqueo_libre;
  v_nueva boolean;
begin$t$);

  v_def := pg_get_functiondef('public.metropolitano_parqueo_manual_anotar(text, text, text)'::regprocedure);
  v_viejo := $t$  insert into public.metropolitano_parqueo_manual ($t$;
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'metropolitano_parqueo_manual_anotar no trae el pedazo esperado una sola vez: no se toca';
  end if;
  execute replace(v_def, v_viejo, $t$  if v_r.id is null and exists (select 1 from public.metropolitano_parqueo_libre l where l.placa = v_placa) then
    return jsonb_build_object('ok', false, 'estado', 'tiene_acceso', 'error', 'La placa ' || v_placa || ' no paga parqueo: no hay que cobrarle.');
  end if;
$t$ || v_viejo);
end;
$bloque$;
