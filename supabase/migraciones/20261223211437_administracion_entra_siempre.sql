-- «Que admin tenga acceso a todo siempre» (pedido del dueño, 23/12/2026).
-- Quien administra:
--   · manda un formulario aunque ya cerró (la alimentación y las conferencias
--     del Metropolitano, y cualquier otro), con sus archivos;
--   · mira el avance de la organización sin el enlace secreto.
-- Para todos los demás no cambia nada: el cierre y el enlace siguen igual.
-- Solo se reemplaza la línea del permiso de cada función, y se detiene si no
-- la encuentra exactamente una vez: el resto queda como estaba.
do $mig$
declare
  c record;
  v_def text;
begin
  for c in select * from (values
    ('public.responder_formulario(text,jsonb,text)'::regprocedure,
     $a$where slug = p_slug and abierto and (cierra_el is null or cierra_el > now());$a$,
     $b$where slug = p_slug
     and ((abierto and (cierra_el is null or cierra_el > now())) or coalesce((select public.soy_admin()), false));$b$),
    ('public.metropolitano_org_avance(text)'::regprocedure,
     $a$  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then$a$,
     $b$  if p_token is null and coalesce((select public.soy_admin()), false) then
    v_para := 'Administración';
  elsif p_token is null or p_token !~ '^[0-9a-f]{64}$' then$b$),
    ('public.metropolitano_org_avance(text)'::regprocedure,
     $a$  if not found then return jsonb_build_object('ok', false); end if;$a$,
     $b$  if not found and p_token is not null then return jsonb_build_object('ok', false); end if;$b$)
  ) as x(fn, antes, despues) loop
    v_def := pg_get_functiondef(c.fn);
    if (length(v_def) - length(replace(v_def, c.antes, ''))) <> length(c.antes) then
      raise exception 'En % la línea del permiso no está exactamente una vez', c.fn;
    end if;
    execute replace(v_def, c.antes, c.despues);
  end loop;
end;
$mig$;

create or replace function public.formulario_acepta_adjuntos(p_carpeta text)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.formularios f
     where f.id::text = p_carpeta
       and ((f.abierto and (f.cierra_el is null or f.cierra_el > now())) or coalesce((select public.soy_admin()), false))
       and exists (select 1 from jsonb_array_elements(f.campos) c where c->>'tipo' in ('imagen', 'archivo')));
$$;
