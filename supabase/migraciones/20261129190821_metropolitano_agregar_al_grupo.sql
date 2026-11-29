-- Metropolitano 2026: agregar personas a un grupo ya enviado.
--
-- Pedido del dueño (29/11/2026): un jugador que se suma tarde entra al mismo
-- grupo, con el mismo delegado y el pago aparte, en vez de una inscripción
-- suelta. Desde «Mi inscripción» (con el enlace secreto del grupo) se abre el
-- formulario con #agregar=<token>.
--
-- Es un ENVÍO APARTE, con su propio grupo (gen_random_uuid), su propio pago y
-- su propio enlace para corregir, atado al grupo de antes por agregado_a. No
-- va en el mismo grupo porque metropolitano_revisar() aplica el estado del
-- pago a todo el grupo: rechazar el comprobante nuevo rechazaría también a
-- las personas que ya estaban pagadas. Nadie del envío nuevo es delegado: lo
-- es el del grupo de antes (su contacto de emergencia, el que recibe los
-- correos).
--
-- - metropolitano_inscripciones.agregado_a: el grupo al que se agregó (el de
--   la raíz si se agrega desde el enlace de otro agregado).
-- - metropolitano_inscribir(): con p.agregar_a (el token del enlace) toma la
--   delegación y el grupo del enlace, no pide delegado, y a la primera persona
--   no le exige correo (como a cualquier integrante de un grupo).
-- - metropolitano_mi_inscripcion(): devuelve el delegado del grupo (para el
--   formulario y para un envío agregado, que no lo tiene) y los agregados.
--
-- Ver «Agregar personas a un grupo ya enviado» en docs/decisiones/cuentas-y-formularios.md.

alter table public.metropolitano_inscripciones
  add column agregado_a uuid;

comment on column public.metropolitano_inscripciones.agregado_a is
  'Envío agregado después a un grupo: el grupo de antes (su delegado responde). NULL en los demás.';

create index metropolitano_inscripciones_agregado_a on public.metropolitano_inscripciones (agregado_a) where agregado_a is not null;

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$  v_enlace text;
$a$,
      $a$  v_enlace text;
  v_agregado uuid;
$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$  if v_grupo_modo then
    if v_delegacion is null then$a$,
      $a$  -- Agregar personas a un grupo ya enviado (desde el 29/11/2026): con el enlace secreto del
  -- grupo. Es un envío aparte (su propio pago), atado al grupo de antes; sin delegado propio.
  if coalesce(p->>'agregar_a', '') <> '' then
    if p->>'agregar_a' !~ '^[0-9a-f]{64}$' then
      return jsonb_build_object('ok', false, 'error', 'Este enlace no es válido. Pide uno nuevo con tu código y tu correo.');
    end if;
    select coalesce(m.agregado_a, m.grupo), m.delegacion into v_agregado, v_delegacion
      from public.metropolitano_enlaces e join public.metropolitano_inscripciones m on m.id = e.inscripcion
     where e.token = p->>'agregar_a' and m.grupo is not null and m.estado = 'activa';
    if v_agregado is null then
      return jsonb_build_object('ok', false, 'error', 'Solo se agregan personas a un grupo, con el enlace de su inscripción. Pide uno nuevo con tu código y tu correo.');
    end if;
    v_grupo_modo := true;
  end if;
  if v_grupo_modo then
    if v_delegacion is null then$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$    if not coalesce((v_personas->0->>'es_delegado')::boolean, false) then$a$,
      $a$    if v_agregado is null and not coalesce((v_personas->0->>'es_delegado')::boolean, false) then$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$interno.metropolitano_persona(x, hoy, v_metodo, i = 1)$a$,
      $a$interno.metropolitano_persona(x, hoy, v_metodo, i = 1 and v_agregado is null)$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$if (i = 1 or not v_grupo_modo) and ($a$,
      $a$if ((i = 1 and v_agregado is null) or not v_grupo_modo) and ($a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$r->>'rol', v_grupo_modo and i = 1, v_grupo,$a$,
      $a$r->>'rol', v_grupo_modo and i = 1 and v_agregado is null, v_grupo,$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        hospedaje_espera, iva_usd,$a$,
      $a$        agregado_a, hospedaje_espera, iva_usd,$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        not coalesce((r->>'hospedaje')::boolean, false) and coalesce((x->>'hospedaje_espera')::boolean, false),$a$,
      $a$        v_agregado,
        not coalesce((r->>'hospedaje')::boolean, false) and coalesce((x->>'hospedaje_espera')::boolean, false),$a$),
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$  return jsonb_build_object('ok', true, 'grupo', v_grupo, 'personas', salida, 'enlace', v_enlace,$a$,
      $a$  return jsonb_build_object('ok', true, 'grupo', v_grupo, 'agregado', v_agregado is not null, 'personas', salida, 'enlace', v_enlace,$a$),
    -- El teléfono de un integrante sin el suyo es el del delegado; en un envío agregado, el del grupo de antes.
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$        btrim(coalesce(nullif(x->>'telefono', ''), p#>>'{personas,0,telefono}', '')),$a$,
      $a$        btrim(coalesce(nullif(x->>'telefono', ''), nullif(p#>>'{personas,0,telefono}', ''),
          (select d.telefono from public.metropolitano_inscripciones d where v_agregado is not null and d.grupo = v_agregado and d.es_delegado limit 1), '')),$a$),
    -- «Mi inscripción»: el delegado del grupo (el de la raíz) y los envíos agregados.
    jsonb_build_array('public.metropolitano_mi_inscripcion(text)',
      $a$  return jsonb_build_object('ok', true, 'delegacion', v_p.delegacion, 'grupo', v_p.grupo is not null,$a$,
      $a$  return jsonb_build_object('ok', true, 'delegacion', v_p.delegacion, 'grupo', v_p.grupo is not null,
    'agregado', v_p.agregado_a is not null,
    'delegado', (select jsonb_build_object('nombre', d.nombre, 'apellidos', d.apellidos, 'telefono', d.telefono, 'sexo', d.sexo)
                   from public.metropolitano_inscripciones d
                  where d.grupo = coalesce(v_p.agregado_a, v_p.grupo) and d.es_delegado limit 1),
    'agregados', (select jsonb_agg(jsonb_build_object('codigo', 'MET-' || lpad(a.numero::text, 4, '0'), 'nombre', a.nombre, 'apellidos', a.apellidos,
                    'rol', a.rol, 'sexo', a.sexo, 'estado', a.estado, 'pago_estado', a.pago_estado) order by a.numero)
                    from public.metropolitano_inscripciones a
                   where v_p.grupo is not null and v_p.agregado_a is null and a.agregado_a = v_p.grupo),$a$)
  );
  c jsonb;
  defs jsonb := '{}';
  f text;
  d text;
begin
  for c in select * from jsonb_array_elements(cambios) loop
    f := c->>0;
    d := coalesce(defs->>f, pg_get_functiondef(f::regprocedure));
    if (length(d) - length(replace(d, c->>1, ''))) / length(c->>1) <> 1 then
      raise exception 'En % el texto «%» no está una sola vez', f, c->>1;
    end if;
    defs := defs || jsonb_build_object(f, replace(d, c->>1, c->>2));
  end loop;
  for f, d in select key, value from jsonb_each_text(defs) loop
    execute d;
  end loop;
end
$migracion$;
