-- Las condiciones del hospedaje del Metropolitano 2026 pasan a la versión 2
-- (27/11/2026): suman dos del oficio del INS Estadio (ENCR-GG-377-2026), el
-- gafete visible siempre dentro del albergue y nada colgado en las ventanas ni
-- cosas personales en las zonas comunes. El texto vive en
-- js/metropolitano-hospedaje.js (VERSION); la base anota la versión que se
-- aceptó en cada inscripción nueva, y las viejas conservan la suya.
--
-- Como en 20261127191452_metropolitano_albergue_oficio: se reemplaza solo ese
-- texto en la función que ya existe, y el reemplazo tiene que encontrarlo.
--
-- Ver «El oficio del INS Estadio» en docs/decisiones/cuentas-y-formularios.md.

do $migracion$
declare
  f constant text := 'public.metropolitano_inscribir(jsonb)';
  d text;
begin
  d := pg_get_functiondef(f::regprocedure);
  if position('metropolitano-2026-hospedaje-v1' in d) = 0 then
    raise exception 'No encontré la versión 1 de las condiciones en %', f;
  end if;
  execute replace(d, 'metropolitano-2026-hospedaje-v1', 'metropolitano-2026-hospedaje-v2');
end
$migracion$;
