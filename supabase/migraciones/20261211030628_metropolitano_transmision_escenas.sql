-- La sala de control de las cámaras del Metropolitano 2026, como un OBS en la
-- web (pedido del dueño, 10/12/2026): escenas armadas a gusto (cámaras, el
-- marco del torneo, textos, imágenes, tableros dibujados con las partidas de
-- Lichess y la clasificación o el pareo de chess-results), una vista previa y
-- un programa, y «Pasar al aire» con corte o fundido.
--
-- Todo vive en la fila única de metropolitano_transmision:
--   - escenas: la biblioteca de escenas (lista JSON), la arma el editor;
--   - imagenes: las imágenes que usan las escenas ({id: data URL}), ya
--     achicadas en el navegador; aparte, para no mandarlas con cada escena;
--   - escena: la que está AL AIRE (el programa). Null = el mosaico automático
--     de siempre (las cámaras al aire repartidas en cuadros);
--   - escenas_en: cuándo cambió la biblioteca, para que la grabadora vuelva a
--     leer las imágenes solo cuando hace falta.
-- Cambiar de escena NO crea un tramo nuevo de la grabación: el lienzo es el
-- mismo, así que el público no ve ningún salto.
--
-- La forma de cada escena la valida la base (interno.metropolitano_escena_error),
-- no la página: lo que se guarda lo dibuja la computadora que graba, y lo que
-- sale al aire lo ve todo el mundo. Solo administración guarda o pone escenas
-- (soy_admin(), envuelto en coalesce). Lo que sale al aire y la biblioteca
-- quedan en la auditoría; las imágenes no (serían megas en la bitácora).
--
-- Ver «La sala de control como un OBS: escenas» en
-- docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_transmision
  add column escenas jsonb not null default '[]'::jsonb,
  add column imagenes jsonb not null default '{}'::jsonb,
  add column escena jsonb,
  add column escenas_en timestamptz;

comment on column public.metropolitano_transmision.escenas is
  'Las escenas de la sala de control (lista JSON). Las escribe solo metropolitano_transmision_escenas_guardar().';
comment on column public.metropolitano_transmision.imagenes is
  'Las imágenes de las escenas: {id: data URL png/jpeg/webp}, achicadas en el navegador. Las escribe metropolitano_transmision_escenas_guardar().';
comment on column public.metropolitano_transmision.escena is
  'La escena al aire (el programa), con su transición. Null: el mosaico automático de las cámaras al aire.';
comment on column public.metropolitano_transmision.escenas_en is
  'Cuándo cambió la biblioteca de escenas o sus imágenes.';

grant select (escenas, imagenes, escena, escenas_en) on public.metropolitano_transmision to authenticated;

-- Null si la escena está bien; si no, qué tiene mal (en español, para mostrarlo).
create or replace function interno.metropolitano_escena_error(e jsonb, al_aire boolean)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_k text;
  v_f jsonb;
  v_tipo text;
  v_permitidas text[];
  v_ids text[] := '{}';
  v_id text;
  v_n numeric;
begin
  if e is null or jsonb_typeof(e) <> 'object' then return 'Una escena no tiene la forma esperada.'; end if;
  for v_k in select jsonb_object_keys(e) loop
    if v_k not in ('id', 'nombre', 'fuentes') and not (al_aire and v_k = 'transicion') then
      return 'Una escena trae «' || v_k || '», que no se sabe qué es.';
    end if;
  end loop;
  if jsonb_typeof(e -> 'id') is distinct from 'string' or (e ->> 'id') !~ '^[a-z0-9]{4,24}$' then
    return 'Una escena no tiene un identificador válido.';
  end if;
  if jsonb_typeof(e -> 'nombre') is distinct from 'string' or char_length(e ->> 'nombre') not between 1 and 60 then
    return 'El nombre de una escena va de 1 a 60 letras.';
  end if;
  if al_aire and (e ->> 'transicion') is distinct from 'corte' and (e ->> 'transicion') is distinct from 'fundido' then
    return 'La transición es «corte» o «fundido».';
  end if;
  if jsonb_typeof(e -> 'fuentes') is distinct from 'array' or jsonb_array_length(e -> 'fuentes') > 40 then
    return 'La escena «' || (e ->> 'nombre') || '»: hasta 40 fuentes.';
  end if;

  for v_f in select value from jsonb_array_elements(e -> 'fuentes') loop
    if jsonb_typeof(v_f) <> 'object' then return 'Una fuente no tiene la forma esperada.'; end if;
    v_tipo := v_f ->> 'tipo';
    v_permitidas := array['id', 'tipo', 'x', 'y', 'w', 'h', 'oculto'] || case v_tipo
      when 'camara' then array['numero', 'ajuste', 'rotulo']
      when 'marco' then array[]::text[]
      when 'texto' then array['texto', 'tam', 'color', 'fondo', 'alinear', 'negrita']
      when 'imagen' then array['imagen', 'ajuste']
      when 'tablero' then array['torneo', 'mesa', 'nombres', 'girar']
      when 'tabla' then array['torneo', 'que', 'ronda', 'filas', 'desde']
      else null end;
    if v_permitidas is null then return 'Una fuente es de un tipo que no existe.'; end if;
    for v_k in select jsonb_object_keys(v_f) loop
      if not (v_k = any (v_permitidas)) then return 'Una fuente trae «' || v_k || '», que no se sabe qué es.'; end if;
      v_n := case when jsonb_typeof(v_f -> v_k) = 'number' then (v_f ->> v_k)::numeric end;
      if v_k in ('oculto', 'rotulo', 'negrita', 'nombres', 'girar') then
        if jsonb_typeof(v_f -> v_k) <> 'boolean' then return 'Una fuente tiene «' || v_k || '» que no es sí o no.'; end if;
      elsif v_k in ('id', 'tipo', 'ajuste', 'texto', 'color', 'fondo', 'alinear', 'imagen', 'torneo', 'que') then
        if jsonb_typeof(v_f -> v_k) <> 'string' then return 'Una fuente tiene «' || v_k || '» que no es un texto.'; end if;
      elsif v_n is null then
        return 'Una fuente tiene «' || v_k || '» que no es un número.';
      elsif (v_k = 'x' and v_n not between -1280 and 2560) or (v_k = 'y' and v_n not between -720 and 1440)
         or (v_k = 'w' and v_n not between 8 and 2560) or (v_k = 'h' and v_n not between 8 and 1440)
         or (v_k = 'numero' and (v_n not between 1 and 99 or v_n <> trunc(v_n)))
         or (v_k = 'tam' and v_n not between 8 and 200)
         or (v_k = 'mesa' and (v_n not between 1 and 99 or v_n <> trunc(v_n)))
         or (v_k = 'ronda' and (v_n not between 0 and 11 or v_n <> trunc(v_n)))
         or (v_k = 'filas' and (v_n not between 1 and 30 or v_n <> trunc(v_n)))
         or (v_k = 'desde' and (v_n not between 1 and 999 or v_n <> trunc(v_n))) then
        return 'Una fuente tiene «' || v_k || '» fuera de lo permitido.';
      end if;
    end loop;
    v_id := v_f ->> 'id';
    if v_id is null or v_id !~ '^[a-z0-9]{1,24}$' or v_id = any (v_ids) then
      return 'Una fuente no tiene un identificador válido (o se repite).';
    end if;
    v_ids := v_ids || v_id;
    if not (v_f ? 'x' and v_f ? 'y' and v_f ? 'w' and v_f ? 'h') then return 'Una fuente no dice dónde va.'; end if;
    if (v_f ->> 'ajuste') is not null and (v_f ->> 'ajuste') not in ('contener', 'cubrir') then
      return 'El ajuste de una fuente es «contener» o «cubrir».';
    end if;
    if char_length(coalesce(v_f ->> 'texto', '')) > 200 then return 'Un texto va hasta 200 letras.'; end if;
    if (v_f ->> 'color') is not null and (v_f ->> 'color') !~ '^#[0-9a-f]{6}$' then return 'Un color no es válido.'; end if;
    if (v_f ->> 'fondo') is not null and (v_f ->> 'fondo') !~ '^(#[0-9a-f]{6})?$' then return 'Un fondo no es válido.'; end if;
    if (v_f ->> 'alinear') is not null and (v_f ->> 'alinear') not in ('izquierda', 'centro', 'derecha') then
      return 'Un texto se alinea a la izquierda, al centro o a la derecha.';
    end if;
    if (v_f ->> 'imagen') is not null and (v_f ->> 'imagen') !~ '^([a-z0-9]{4,24})?$' then return 'Una imagen no es válida.'; end if;
    if (v_f ->> 'torneo') is not null and (v_f ->> 'torneo') not in ('A', 'B', 'U14', 'BLITZ') then
      return 'Ese torneo no es del Metropolitano.';
    end if;
    if (v_f ->> 'que') is not null and (v_f ->> 'que') not in ('clasificacion', 'ronda') then
      return 'Una tabla es la clasificación o una ronda.';
    end if;
    if v_tipo = 'camara' and not (v_f ? 'numero') then return 'Una cámara no dice cuál es.'; end if;
    if v_tipo = 'tablero' and not (v_f ? 'torneo' and v_f ? 'mesa') then return 'Un tablero no dice de qué torneo y mesa es.'; end if;
    if v_tipo = 'tabla' and not (v_f ? 'torneo' and v_f ? 'que') then return 'Una tabla no dice qué muestra.'; end if;
    if v_tipo = 'imagen' and not (v_f ? 'imagen') then return 'Una imagen no dice cuál es.'; end if;
  end loop;
  return null;
end;
$$;

revoke execute on function interno.metropolitano_escena_error(jsonb, boolean) from public, anon;

-- Guarda la biblioteca de escenas y sus imágenes, tal cual llegan.
create or replace function public.metropolitano_transmision_escenas_guardar(p_escenas jsonb, p_imagenes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e jsonb;
  v_error text;
  v_k text;
  v_v jsonb;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración arma las escenas.' using errcode = '42501';
  end if;
  if p_escenas is null or jsonb_typeof(p_escenas) <> 'array' or jsonb_array_length(p_escenas) > 40 then
    return jsonb_build_object('ok', false, 'error', 'Caben hasta 40 escenas.');
  end if;
  if octet_length(p_escenas::text) > 400000 then
    return jsonb_build_object('ok', false, 'error', 'Las escenas ocupan demasiado.');
  end if;
  if (select count(distinct x ->> 'id') from jsonb_array_elements(p_escenas) x) <> jsonb_array_length(p_escenas) then
    return jsonb_build_object('ok', false, 'error', 'Dos escenas tienen el mismo identificador.');
  end if;
  for v_e in select value from jsonb_array_elements(p_escenas) loop
    v_error := interno.metropolitano_escena_error(v_e, false);
    if v_error is not null then return jsonb_build_object('ok', false, 'error', v_error); end if;
  end loop;
  if p_imagenes is null or jsonb_typeof(p_imagenes) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'Las imágenes no tienen la forma esperada.');
  end if;
  if (select count(*) from jsonb_object_keys(p_imagenes)) > 16 then
    return jsonb_build_object('ok', false, 'error', 'Caben hasta 16 imágenes.');
  end if;
  for v_k, v_v in select key, value from jsonb_each(p_imagenes) loop
    if v_k !~ '^[a-z0-9]{4,24}$' or jsonb_typeof(v_v) <> 'string'
       or char_length(v_v #>> '{}') > 1400000
       or (v_v #>> '{}') !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$' then
      return jsonb_build_object('ok', false, 'error', 'Una imagen no es válida (PNG, JPG o WebP, de hasta 1 MB).');
    end if;
  end loop;
  if octet_length(p_imagenes::text) > 8000000 then
    return jsonb_build_object('ok', false, 'error', 'Las imágenes juntas pasan de 8 MB.');
  end if;
  update public.metropolitano_transmision
     set escenas = p_escenas, imagenes = p_imagenes, escenas_en = now(),
         cambiado_por = (select auth.uid()), cambiado_en = now()
   where id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.metropolitano_transmision_escenas_guardar(jsonb, jsonb) from public, anon;
grant execute on function public.metropolitano_transmision_escenas_guardar(jsonb, jsonb) to authenticated;

-- Pone una escena al aire (con su transición), o vuelve al mosaico automático (null).
create or replace function public.metropolitano_transmision_escena_poner(p_escena jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text;
begin
  if not coalesce((select public.soy_admin()), false) then
    raise exception 'Solo administración decide qué sale al aire.' using errcode = '42501';
  end if;
  if p_escena is not null and jsonb_typeof(p_escena) <> 'null' then
    if octet_length(p_escena::text) > 60000 then
      return jsonb_build_object('ok', false, 'error', 'La escena ocupa demasiado.');
    end if;
    v_error := interno.metropolitano_escena_error(p_escena, true);
    if v_error is not null then return jsonb_build_object('ok', false, 'error', v_error); end if;
  else
    p_escena := null;
  end if;
  update public.metropolitano_transmision
     set escena = p_escena, cambiado_por = (select auth.uid()), cambiado_en = now()
   where id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.metropolitano_transmision_escena_poner(jsonb) from public, anon;
grant execute on function public.metropolitano_transmision_escena_poner(jsonb) to authenticated;

drop trigger auditar on public.metropolitano_transmision;
create trigger auditar after update on public.metropolitano_transmision
  for each row execute function interno.auditar('camara', 'camaras', 'retraso_s', 'publico', 'escena', 'escenas');
