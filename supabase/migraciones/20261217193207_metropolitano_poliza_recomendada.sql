-- Metropolitano 2026: la póliza de gastos médicos y de accidentes se
-- RECOMIENDA, ya no se exige (decisión del dueño, 17/12/2026).
--
-- Un jugador inscrito (MET-0437) escribió que no tenía la póliza y que no
-- quería que su declaración se tomara como válida; la organización le
-- permitió jugar sin ella. Para tratar a todos igual, el texto de
-- «Seguro y responsabilidad» cambia: la póliza se recomienda y no es
-- obligatoria; el seguro de viaje de quien viene de otro país sigue siendo
-- obligatorio. La casilla sigue siendo obligatoria (es la exoneración, con
-- su «salvo en lo que la ley no permita renunciar»).
--
-- El texto lo arma js/inscripcion-metropolitano.js (pintarSeguro). Como
-- cambió, se sube la versión que guarda la base: v2 → v3. Las inscripciones
-- viejas conservan su v2 (aceptaron el texto de entonces).
--
-- Ver «La póliza se recomienda, no se exige» en
-- docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  cambios constant jsonb := jsonb_build_array(
    jsonb_build_array('public.metropolitano_inscribir(jsonb)',
      $a$then 'metropolitano-2026-v2-con-extranjeros' else 'metropolitano-2026-v2-nacionales' end;$a$,
      $a$then 'metropolitano-2026-v3-con-extranjeros' else 'metropolitano-2026-v3-nacionales' end;$a$)
  );
  c jsonb;
  defs jsonb := '{}';
  f text;
  d text;
begin
  for c in select * from jsonb_array_elements(cambios) loop
    f := c->>0;
    d := coalesce(defs->>f, pg_get_functiondef(f::regprocedure));
    if position(c->>1 in d) = 0 then
      raise exception 'No encontré en % el texto «%»', f, c->>1;
    end if;
    defs := defs || jsonb_build_object(f, replace(d, c->>1, c->>2));
  end loop;
  for f, d in select key, value from jsonb_each_text(defs) loop
    execute d;
  end loop;
end
$migracion$;
